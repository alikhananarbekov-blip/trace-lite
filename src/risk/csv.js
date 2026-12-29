// Чтение CSV: проверка колонок и каждой строки. Плохие строки пропускаются и попадают в список замечаний.
// Если в файле есть колонка с разметкой, она читается отдельно и на оценку риска не влияет.
(function (Trace) {
  const COLUMNS = [
    'transaction_id',
    'timestamp',
    'sender_account',
    'receiver_account',
    'amount',
    'channel',
    'city',
    'sender_account_age_days'
  ];

  const LABEL_COLUMNS = ['is_suspicious', 'is_fraud', 'is_mule', 'suspicious', 'fraud', 'label'];
  const YES = ['1', 'true', 'yes', 'да', 'fraud', 'suspicious', 'mule'],
    NO = ['0', 'false', 'no', 'нет', 'normal', 'legit', 'ok'];

  // Строки и поля по правилам CSV. Если кавычки стоят неправильно, возвращает null.
  function scan(text, delimiter) {
    const rows = [];
    let cells = [],
      field = '',
      quoted = false,
      line = 1,
      start = 1;
    const endRow = () => {
      cells.push(field);
      if (cells.some((v) => v.trim() !== '')) rows.push({ line: start, cells });
      cells = [];
      field = '';
      start = line;
    };
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (c === '\n') line++;
      if (quoted) {
        if (c !== '"') field += c;
        else if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else if (i + 1 < text.length && ![delimiter, '\n', '\r'].includes(text[i + 1])) return null;
        else quoted = false;
      } else if (c === '"' && field === '') quoted = true;
      else if (c === delimiter) {
        cells.push(field);
        field = '';
      } else if (c === '\n') endRow();
      else if (c !== '\r') field += c;
    }
    if (quoted) return null;
    endRow();
    return rows;
  }

  // Одна забытая кавычка не должна проглотить строки после неё: тогда каждая строка читается отдельно.
  function splitRows(text, delimiter) {
    return (
      scan(text, delimiter) ??
      text
        .split('\n')
        .flatMap((line, i) =>
          (scan(line, delimiter) ?? scan(line.replace(/"/g, ''), delimiter)).map((row) => ({ ...row, line: i + 1 }))
        )
    );
  }

  // Время храним как UTC, чтобы часы не сдвигались из-за часового пояса компьютера.
  // Подходят 2026-11-25 13:14, 2026-11-25T13:14:00Z и 25.11.2026 13:14, как сохраняет Excel.
  const CLOCK = '[ T]+(\\d{1,2}):(\\d{2})(?::(\\d{2})(?:[.,]\\d+)?)?\\s*(?:Z|[+-]\\d{2}:?\\d{2})?$';
  const ISO = new RegExp(`^(\\d{4})-(\\d{1,2})-(\\d{1,2})${CLOCK}`),
    DOTS = new RegExp(`^(\\d{1,2})\\.(\\d{1,2})\\.(\\d{4})${CLOCK}`);
  function parseTime(value) {
    const iso = ISO.exec(value),
      dots = iso ? null : DOTS.exec(value);
    if (!iso && !dots) return NaN;
    const parts = (iso ?? dots).slice(1).map((v) => Number(v || 0));
    const [y, mo, d] = iso ? parts : [parts[2], parts[1], parts[0]],
      [h, mi, s] = parts.slice(3);
    const date = new Date(Date.UTC(y, mo - 1, d, h, mi, s));
    const same = date.getUTCMonth() === mo - 1 && date.getUTCDate() === d && h < 24 && mi < 60 && s < 60;
    return same ? date.getTime() : NaN;
  }

  // Заголовок и строки любого CSV. Разделитель определяется сам: запятая, точка с запятой или табуляция.
  function readTable(text) {
    text = String(text).replace(/^\uFEFF/, '');
    if (!text.trim()) return null;
    const firstLine = text.trimStart().split(/\r?\n/, 1)[0];
    const delimiter = [',', ';', '\t'].sort((a, b) => firstLine.split(b).length - firstLine.split(a).length)[0];
    const rows = splitRows(text, delimiter);
    const header = rows.shift().cells.map((h) => h.trim().toLowerCase());
    return { header, rows };
  }

  // 1 234,50 и 1234.50 это тысяча, 12,345.67 и 12,345 это двенадцать тысяч.
  function parseAmount(value) {
    let text = value.replace(/\s/g, '');
    if (/^\d{1,3}(,\d{3})+(\.\d+)?$/.test(text)) text = text.replace(/,/g, '');
    text = text.replace(',', '.');
    return text === '' ? NaN : Number(text);
  }

  // Файл из Excel узнаём по первым байтам, кодировку тоже определяем сами.
  function decode(buffer) {
    const bytes = new Uint8Array(buffer),
      starts = (...codes) => codes.every((c, i) => bytes[i] === c);
    if (starts(0x50, 0x4b, 3, 4) || starts(0xd0, 0xcf, 0x11, 0xe0)) {
      return { error: 'Это файл Excel. Откройте его в Excel, выберите «Сохранить как» и формат CSV.' };
    }
    if (starts(0xff, 0xfe)) return { text: new TextDecoder('utf-16le').decode(bytes) };
    if (starts(0xfe, 0xff)) return { text: new TextDecoder('utf-16be').decode(bytes) };
    try {
      return { text: new TextDecoder('utf-8', { fatal: true }).decode(bytes) };
    } catch {
      return { text: new TextDecoder('windows-1251').decode(bytes) };
    }
  }

  // Значение в замечании, чтобы было видно, что именно не понравилось.
  const shown = (value) => (value ? ` «${value.length > 30 ? `${value.slice(0, 30)}…` : value}»` : ': пусто');

  function parseCsv(text) {
    const table = readTable(text);
    if (!table) return { error: 'Файл пустой.', transactions: [], problems: [] };
    const { header, rows } = table;
    const missing = COLUMNS.filter((c) => !header.includes(c));
    if (missing.length) {
      return {
        error:
          missing.length === COLUMNS.length
            ? `Это не похоже на файл с переводами. Нужны колонки: ${COLUMNS.join(', ')}.`
            : `В файле не хватает колонок: ${missing.join(', ')}.`,
        transactions: [],
        problems: []
      };
    }

    const at = Object.fromEntries(COLUMNS.map((c) => [c, header.indexOf(c)]));
    const labelColumn = LABEL_COLUMNS.find((c) => header.includes(c)) ?? null,
      labelAt = header.indexOf(labelColumn);
    const transactions = [],
      problems = [],
      ids = new Set();
    rows.forEach(({ cells, line }) => {
      const get = (c) => (cells[at[c]] ?? '').trim();
      const id = get('transaction_id'),
        from = get('sender_account'),
        to = get('receiver_account');
      const time = parseTime(get('timestamp'));
      const amount = parseAmount(get('amount'));
      const ageText = get('sender_account_age_days');
      const age = ageText === '' ? NaN : Number(ageText);
      const bad = [];
      if (!id) bad.push('нет номера операции');
      else if (ids.has(id)) bad.push(`номер ${id} уже встречался`);
      if (!Number.isFinite(time)) bad.push(`непонятная дата${shown(get('timestamp'))}`);
      if (!from || !to) bad.push('не указан счёт');
      if (!Number.isFinite(amount) || amount <= 0) bad.push(`неверная сумма${shown(get('amount'))}`);
      if (bad.length) {
        problems.push({ row: line, id, text: bad.join(', ') });
        return;
      }
      ids.add(id);
      const label = labelColumn ? (cells[labelAt] ?? '').trim().toLowerCase() : '';
      transactions.push({
        id,
        time,
        timestamp: get('timestamp').replace('T', ' '),
        from,
        to,
        amount,
        channel: get('channel'),
        city: get('city'),
        age: Number.isFinite(age) && age >= 0 ? age : null,
        ...(YES.includes(label) ? { label: true } : NO.includes(label) ? { label: false } : {})
      });
    });
    if (!transactions.length) {
      return {
        error: `В файле нет ни одной правильной операции.${problems.length ? ` Строка ${problems[0].row}: ${problems[0].text}.` : ''}`,
        transactions,
        problems
      };
    }
    return { error: null, transactions, problems, labelColumn };
  }

  Trace.parseCsv = parseCsv;
  const labels = { columns: LABEL_COLUMNS, yes: YES, no: NO };
  Trace.csv = { readTable, parseTime, parseAmount, decode, shown, labels };
})((globalThis.Trace ??= {}));
