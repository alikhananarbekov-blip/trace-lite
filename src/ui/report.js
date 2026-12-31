// Отчёты: по счёту (PDF и CSV), по одной схеме и по всему файлу. PDF сохраняет сам браузер через окно печати.
(function (Trace) {
  const { state, $, esc, cap, day, when, download, LEVELS, bySize, countFound } = Trace.ui;
  const { number, money, plural, duration, csvCell } = Trace.helpers;
  const NOTE = 'Оценка не доказывает вину, решение принимает аналитик.';
  const percent = (list, level) => list.filter((x) => x.level === level).length;

  const ownTransactions = (id) =>
    state.result.transactions
      .filter((t) => t.from === id || t.to === id)
      .sort((a, b) => b.score - a.score || a.time - b.time);

  function accountCsv(id) {
    const b = Trace.briefing(state.result, id),
      crypto = Trace.cryptoView.accountLinks(id);
    const rows = [
      ['Отчёт по счёту', id],
      ['Оценка риска', b.account.score, LEVELS[b.account.level]],
      ['Важно', 'Оценка не доказывает вину. Решение принимает аналитик.'],
      [],
      ...(b.note ? [['Пояснение', b.note.text, b.note.transactions.join(', ')], []] : []),
      ['Что произошло'],
      ...b.facts.map((f) => [f.title, f.text, f.transactions.join(', ')]),
      [],
      ...(crypto.length
        ? [['Возможная связь с криптой'], ...crypto.map((l) => [Trace.cryptoView.describe(l, true)]), []]
        : []),
      ['Что проверить'],
      ...b.checks.map((c) => [c]),
      [],
      ['Операция', 'Время', 'Отправитель', 'Получатель', 'Сумма', 'Риск', 'Причины'],
      ...ownTransactions(id).map((t) => [t.id, t.timestamp, t.from, t.to, t.amount, t.score, t.reasons.join('; ')])
    ];
    download(
      `report-${id.replace(/[^\w-]/g, '_')}.csv`,
      '\uFEFF' + rows.map((r) => r.map((v) => csvCell(v, true)).join(';')).join('\r\n')
    );
  }

  // ---------- Печать ----------
  function print(html) {
    $('print-report').innerHTML = html;
    const image = $('print-report').querySelector('img');
    (image ? image.decode().catch(() => {}) : Promise.resolve()).then(() => window.print());
  }
  const list = (items) => `<ul>${items.map((x) => `<li>${x}</li>`).join('')}</ul>`;
  const table = (head, rows) =>
    `<table><thead><tr>${head.map((x) => `<th>${x}</th>`).join('')}</tr></thead><tbody>${rows.map((r) => `<tr>${r.map((x) => `<td>${x}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
  const operations = (rows) =>
    table(
      ['Операция', 'Время', 'Откуда и куда', 'Сумма', 'Риск'],
      rows.map((t) => [esc(t.id), esc(t.timestamp), `${esc(t.from)} → ${esc(t.to)}`, money(t.amount), t.score])
    );
  const graph = () => {
    const picture = Trace.graphView.image();
    return picture ? `<img alt="Граф переводов" src="${picture}">` : '';
  };
  const workLine = (s) => {
    const { note } = Trace.work.of(s);
    return `Ход проверки: ${Trace.work.describe(s).replace(/^./, (c) => c.toLowerCase())}.${note ? ` Заметка: ${esc(note)}` : ''}`;
  };

  function printAccount(id) {
    const b = Trace.briefing(state.result, id),
      crypto = Trace.cryptoView.accountLinks(id);
    print(`<h1>Счёт ${esc(id)}</h1><p><b>Оценка ${b.account.score} из 100, ${LEVELS[b.account.level]}.</b> ${b.flow}${b.note ? ` ${esc(b.note.text)}` : ''}</p>
      <p>Файл: ${esc(state.fileName)}. ${NOTE}</p>
      ${b.facts.length ? `<h2>Что произошло</h2>${list(b.facts.map((f) => `<b>${esc(f.title)}.</b> ${esc(cap(f.text).replace(/\.$/, ''))}. Операции: ${f.transactions.map(esc).join(', ')}.`))}` : ''}
      ${crypto.length ? `<h2>Возможная связь с криптой</h2>${list(crypto.map((l) => esc(Trace.cryptoView.describe(l, true))))}<p>Совпали сумма и время, это предположение. На оценку риска оно не влияет.</p>` : ''}
      ${b.checks.length ? `<h2>Что проверить</h2>${list(b.checks.map(esc))}` : ''}
      ${b.honest.length ? `<p>Возможное честное объяснение: ${b.honest.map(esc).join('; ')}.</p>` : ''}
      ${Trace.aiView.printHtml(id)}
      <h2>${esc($('graph-title').textContent)}</h2><p>${esc($('graph-caption').textContent)}</p>${graph()}
      <h2>Операции</h2>${operations(ownTransactions(id).slice(0, 25))}`);
  }

  function printScheme(id) {
    const s = state.schemes.get(id),
      advice = Trace.adviceOf(s),
      now = Trace.pathEnd(state.result.transactions, s),
      alarm = Trace.firstAlarm(state.result.transactions, s);
    const steps = s.transactions.map((h) => state.transactions.get(h.tx.id)).sort((a, b) => a.time - b.time);
    const people = [...s.accounts].sort((a, b) => b.points - a.points);
    print(`<h1>${esc(s.title)}</h1><p><b>${esc(s.summary)}</b></p><p>${esc(advice.about)}</p>
      ${now ? `<p>Конец пути. ${esc(now.text)}</p>` : ''}${alarm ? `<p>Когда можно было заметить. ${esc(alarm.text)}</p>` : ''}<p>${workLine(s)}</p><p>Файл: ${esc(state.fileName)}. ${NOTE}</p>
      <h2>Путь денег</h2>${graph()}
      <h2>Операции</h2>${operations(steps)}
      <h2>Счета</h2>${table(
        ['Счёт', 'Роль', 'Риск счёта'],
        people.map((a) => [esc(a.id), esc(cap(a.role)), state.accounts.get(a.id).score])
      )}
      <h2>Что проверить</h2>${list(advice.check.map(esc))}
      <p>Возможное честное объяснение: ${esc(advice.honest)}.</p>`);
  }

  function printFile() {
    const { transactions, accounts, schemes, total } = state.result,
      q = state.quality;
    const marked = [...state.marks].map((id) => state.transactions.get(id) ?? state.accounts.get(id)).filter(Boolean);
    const top = accounts
      .filter((a) => a.level === 'high')
      .sort((a, b) => b.score - a.score || b.receivedTotal - a.receivedTotal);
    const counts = (all) =>
      Object.entries(LEVELS)
        .map(([level, name]) => `${name} ${number.format(percent(all, level))}`)
        .join(', ');
    print(`<h1>Отчёт по файлу ${esc(state.fileName)}</h1>
      <p><b>${number.format(transactions.length)} ${plural(transactions.length, 'операция', 'операции', 'операций')} на ${money(total)}, ${number.format(accounts.length)} ${plural(accounts.length, 'счёт', 'счёта', 'счетов')}.</b> ${NOTE}</p>
      ${table(
        ['', 'Сколько'],
        [
          ['Операции', counts(transactions)],
          ['Счета', counts(accounts)],
          ['Найдено', `${countFound(schemes)}, проверено ${Trace.work.doneCount()} из ${schemes.length}`],
          ...(Trace.work.outcomes() ? [['Выводы аналитика', Trace.work.outcomes()]] : [])
        ]
      )}
      ${q ? `<p>По разметке в файле найдено ${q.found.length} из ${q.found.length + q.missed.length} подозрительных операций, отмечено зря ${q.falseAlarm.length}.</p>` : ''}
      <h2>Что найдено</h2>${
        schemes.length
          ? table(
              ['Когда', 'Что нашли', 'Подробно', 'Ход проверки'],
              [...schemes]
                .sort(bySize)
                .map((s) => [
                  day(s.transactions[0].tx.time),
                  esc(s.title),
                  esc(s.summary),
                  `${Trace.work.describe(s)}${Trace.work.of(s).note ? `. ${esc(Trace.work.of(s).note)}` : ''}`
                ])
            )
          : '<p>Схем не найдено.</p>'
      }
      ${
        top.length
          ? `<h2>Счета с высоким риском</h2>${table(
              ['Счёт', 'Риск', 'Получил', 'Отправил', 'Главная причина'],
              top
                .slice(0, 50)
                .map((a) => [esc(a.id), a.score, money(a.receivedTotal), money(a.sentTotal), esc(cap(a.reasons[0]))])
            )}${top.length > 50 ? `<p>Ещё ${top.length - 50} в таблице на сайте.</p>` : ''}`
          : ''
      }
      ${
        marked.length
          ? `<h2>Отмечено для проверки</h2>${table(
              ['Запись', 'Риск', 'Главная причина'],
              marked.map((x) => [esc(x.id), x.score, esc(cap(x.reasons[0]))])
            )}`
          : ''
      }`);
  }

  Trace.report = { accountCsv, printAccount, printScheme, printFile };
})((globalThis.Trace ??= {}));
