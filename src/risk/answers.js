// Отдельный файл с правильными ответами: номер операции и метка. На оценку риска ответы не влияют.
(function (Trace) {
  const { readTable, labels } = Trace.csv;
  const key = (id) => id.trim().toLowerCase();

  // Подходит таблица «номер, метка» и простой список номеров, которые нужно было найти.
  Trace.readAnswers = function (text, transactions) {
    const table = readTable(text);
    if (!table) return { error: 'Файл пустой.' };
    const ids = new Set(transactions.map((t) => key(t.id)));
    let { header, rows } = table;
    if (header.includes('risk_score')) {
      return { error: 'Это файл с оценками. Нужен файл с ответами: номер операции и метка 1 или 0.' };
    }
    // Если уже в первой строке стоит номер операции, заголовка в файле нет.
    const bare = header.some((h) => ids.has(h));
    if (bare) rows = [{ cells: header }, ...rows];
    const idAt = bare ? header.findIndex((h) => ids.has(h)) : Math.max(0, header.indexOf('transaction_id'));
    const named = bare ? -1 : header.findIndex((h) => labels.columns.includes(h)),
      labelAt = named >= 0 ? named : header.length === 2 ? 1 - idAt : -1;
    if (header.length > 1 && labelAt < 0) {
      return { error: `Не нашли колонку с ответами. Назовите её label: 1 подозрительная, 0 обычная.` };
    }

    const answers = new Map();
    let unknown = 0;
    for (const { cells } of rows) {
      const id = key(cells[idAt] ?? ''),
        label = labelAt < 0 ? '1' : key(cells[labelAt] ?? '');
      if (!id) continue;
      if (!ids.has(id)) unknown++;
      else if (labels.yes.includes(label)) answers.set(id, true);
      else if (labels.no.includes(label)) answers.set(id, false);
    }
    if (!answers.size) {
      return { error: 'Ни один ответ не подошёл к открытому файлу. Проверьте номера операций и метки 1 и 0.' };
    }
    // В списке только подозрительные номера, значит, остальные операции обычные.
    const onlyYes = [...answers.values()].every(Boolean);
    const quality = Trace.measure(
      transactions.map(({ label, ...t }) => {
        const answer = answers.get(key(t.id)) ?? (onlyYes ? false : undefined);
        return answer === undefined ? t : { ...t, label: answer };
      })
    );
    return { quality, unknown, onlyYes };
  };
})((globalThis.Trace ??= {}));
