// Точность по разметке: сколько подозрительных операций нашли, сколько пропустили и сколько отметили зря.
(function (Trace) {
  const percent = (a, b) => (b ? Math.round((a / b) * 1000) / 10 : null);

  // Операция считается отмеченной, если у неё высокий риск. Операции без понятной разметки не учитываются.
  Trace.measure = function (transactions) {
    const labelled = transactions.filter((t) => typeof t.label === 'boolean');
    if (!labelled.length) return null;
    const found = labelled.filter((t) => t.label && t.level === 'high');
    const missed = labelled.filter((t) => t.label && t.level !== 'high').sort((a, b) => b.score - a.score);
    const falseAlarm = labelled.filter((t) => !t.label && t.level === 'high').sort((a, b) => b.score - a.score);
    return {
      total: labelled.length,
      found,
      missed,
      falseAlarm,
      precision: percent(found.length, found.length + falseAlarm.length),
      recall: percent(found.length, found.length + missed.length)
    };
  };
})((globalThis.Trace ??= {}));
