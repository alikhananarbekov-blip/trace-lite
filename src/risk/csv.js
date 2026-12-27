// Чтение CSV: проверка колонок и каждой строки. Плохие строки пропускаются и попадают в список замечаний.
// Если в файле есть колонка с разметкой, она читается отдельно и на оценку риска не влияет.
(function (Trace) {
  const COLUMNS = ['transaction_id', 'timestamp', 'sender_account', 'receiver_account', 'amount', 'channel', 'city', 'sender_account_age_days'];

  const LABEL_COLUMNS = ['is_suspicious', 'is_fraud', 'is_mule', 'suspicious', 'fraud', 'label'];
  const YES = ['1', 'true', 'yes', 'да', 'fraud', 'suspicious', 'mule'], NO = ['0', 'false', 'no', 'нет', 'normal', 'legit', 'ok'];

  function splitRows(text, delimiter) {
    const rows = [];
    let row = [], field = '', quoted = false;
    const endRow = () => {
      row.push(field);
      if (row.some((v) => v.trim() !== '')) rows.push(row);
      row = []; field = '';
    };
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (quoted) {
        if (c !== '"') field += c;
        else if (text[i + 1] === '"') { field += '"'; i++; }
        else quoted = false;
      } else if (c === '"' && field === '') quoted = true;
      else if (c === delimiter) { row.push(field); field = ''; }
      else if (c === '\n') endRow();
      else if (c !== '\r') field += c;
    }
    endRow();
    return rows;
  }

  // Время храним как UTC, чтобы часы не сдвигались из-за часового пояса компьютера.
  function parseTime(value) {
    const m = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})(?::(\d{2}))?$/.exec(value);
    if (!m) return NaN;
    const [y, mo, d, h, mi, s] = m.slice(1).map((v) => Number(v || 0));
    const date = new Date(Date.UTC(y, mo - 1, d, h, mi, s));
    const same = date.getUTCMonth() === mo - 1 && date.getUTCDate() === d && h < 24 && mi < 60 && s < 60;
    return same ? date.getTime() : NaN;
  }

  // Заголовок и строки любого CSV. Разделитель определяется сам: запятая, точка с запятой или табуляция.
  function readTable(text) {
    text = String(text).replace(/^\uFEFF/, '');
    if (!text.trim()) return null;
    const firstLine = text.split(/\r?\n/, 1)[0];
    const delimiter = [',', ';', '\t'].sort((a, b) => firstLine.split(b).length - firstLine.split(a).length)[0];
    const rows = splitRows(text, delimiter);
    const header = rows.shift().map((h) => h.trim().toLowerCase());
    return { header, rows };
  }

  function parseAmount(value) {
    const text = value.replace(/\s/g, '').replace(',', '.');
    return text === '' ? NaN : Number(text);
  }

  function parseCsv(text) {
    const table = readTable(text);
    if (!table) return { error: 'Файл пустой.', transactions: [], problems: [] };
    const { header, rows } = table;
    const missing = COLUMNS.filter((c) => !header.includes(c));
    if (missing.length) return { error: `В файле не хватает колонок: ${missing.join(', ')}.`, transactions: [], problems: [] };

    const at = Object.fromEntries(COLUMNS.map((c) => [c, header.indexOf(c)]));
    const labelColumn = LABEL_COLUMNS.find((c) => header.includes(c)) ?? null, labelAt = header.indexOf(labelColumn);
    const transactions = [], problems = [], ids = new Set();
    rows.forEach((row, i) => {
      const get = (c) => (row[at[c]] ?? '').trim();
      const id = get('transaction_id'), from = get('sender_account'), to = get('receiver_account');
      const time = parseTime(get('timestamp'));
      const amount = parseAmount(get('amount'));
      const ageText = get('sender_account_age_days');
      const age = ageText === '' ? NaN : Number(ageText);
      const bad = [];
      if (!id) bad.push('нет номера операции');
      else if (ids.has(id)) bad.push(`номер ${id} уже встречался`);
      if (!Number.isFinite(time)) bad.push('непонятная дата');
      if (!from || !to) bad.push('не указан счёт');
      if (!Number.isFinite(amount) || amount <= 0) bad.push('неверная сумма');
      if (bad.length) { problems.push({ row: i + 2, id, text: bad.join(', ') }); return; }
      ids.add(id);
      const label = labelColumn ? (row[labelAt] ?? '').trim().toLowerCase() : '';
      transactions.push({
        id, time, timestamp: get('timestamp').replace('T', ' '), from, to, amount,
        channel: get('channel'), city: get('city'), age: Number.isFinite(age) && age >= 0 ? age : null,
        ...(YES.includes(label) ? { label: true } : NO.includes(label) ? { label: false } : {}),
      });
    });
    if (!transactions.length) return { error: 'В файле нет ни одной правильной операции.', transactions, problems };
    return { error: null, transactions, problems, labelColumn };
  }

  Trace.parseCsv = parseCsv;
  Trace.csv = { readTable, parseTime, parseAmount };
})((globalThis.Trace ??= {}));
