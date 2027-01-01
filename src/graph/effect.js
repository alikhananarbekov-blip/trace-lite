// Что программа даёт банку на этом файле: сколько дел вместо отдельных операций и сколько денег уходит, пока банк ждёт.
(function (Trace) {
  const HOUR = 60;

  Trace.effect = function (result) {
    const high = result.transactions.filter((t) => t.level === 'high'),
      ids = new Set(high.map((t) => t.id)),
      cases = result.schemes.filter((s) => s.transactions.some((h) => ids.has(h.tx.id))),
      inCases = new Set(cases.flatMap((s) => s.transactions.map((h) => h.tx.id)));
    // Сколько денег пострадавших сняли или потратили за столько минут после первого перевода.
    const gone = (minutes) =>
      Trace.refund.all(result).reduce((a, c) => {
        const seen = Trace.refund.at(c, c.start + minutes * 60000);
        return a + seen.cash + seen.spent;
      }, 0);
    return {
      rows: high.length,
      cases: cases.length + high.filter((t) => !inCases.has(t.id)).length,
      lostWhileWaiting: gone(3 * HOUR) - gone(HOUR)
    };
  };
})((globalThis.Trace ??= {}));
