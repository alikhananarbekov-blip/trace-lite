// Общие мелочи: форматы и быстрый поиск операций по счёту.
(function (Trace) {
  const number = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 2 });
  const money = (v) => `${number.format(v)}\u00a0₸`; // неразрывный пробел, чтобы ₸ не уезжал на новую строку
  const clock = (time) => new Date(time).toISOString().slice(11, 16);
  // Если операции идут не один день, рядом со временем нужна дата: 05.11 18:20.
  const manyDays = (list) => list.some((t) => Math.floor(t.time / 86400000) !== Math.floor(list[0].time / 86400000));
  const stamp = (time, dated) =>
    dated ? `${new Date(time).toISOString().slice(5, 10).split('-').reverse().join('.')} ${clock(time)}` : clock(time);
  const hour = (time) => new Date(time).getUTCHours();

  // Значение для CSV. Текст, похожий на формулу, получает апостроф: иначе Excel её выполнит.
  function csvCell(value, quoted = false) {
    const text = String(value),
      safe = /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
    return quoted || /[",;\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
  }

  function plural(n, one, few, many) {
    const a = n % 10,
      b = n % 100;
    if (a === 1 && b !== 11) return one;
    return a >= 2 && a <= 4 && (b < 12 || b > 14) ? few : many;
  }

  function duration(ms) {
    const min = Math.max(1, Math.round(ms / 60000));
    if (min < 120) return `${min} мин`;
    const hours = Math.round(min / 60);
    return hours < 48 ? `${hours} ч` : `${Math.round(hours / 24)} дн.`;
  }

  function buildIndex(transactions) {
    const sorted = [...transactions].sort((a, b) => a.time - b.time);
    const out = new Map(),
      into = new Map();
    const add = (map, key, tx) => (map.has(key) ? map.get(key).push(tx) : map.set(key, [tx]));
    for (const tx of sorted) {
      add(out, tx.from, tx);
      add(into, tx.to, tx);
    }
    // Операции списка с временем от start до end включительно. Список отсортирован по времени.
    const between = (list, start, end) => {
      let lo = 0,
        hi = list.length;
      while (lo < hi) {
        const mid = (lo + hi) >> 1;
        if (list[mid].time < start) lo = mid + 1;
        else hi = mid;
      }
      const found = [];
      for (let i = lo; i < list.length && list[i].time <= end; i++) found.push(list[i]);
      return found;
    };
    return {
      sorted,
      allBetween: (a, b) => between(sorted, a, b),
      senders: [...out.keys()],
      receivers: [...into.keys()],
      sent: (acc) => out.get(acc) ?? [],
      received: (acc) => into.get(acc) ?? [],
      sentBetween: (acc, a, b) => between(out.get(acc) ?? [], a, b),
      receivedBetween: (acc, a, b) => between(into.get(acc) ?? [], a, b)
    };
  }

  Trace.helpers = { number, money, clock, manyDays, stamp, hour, plural, duration, buildIndex, csvCell };
})((globalThis.Trace ??= {}));
