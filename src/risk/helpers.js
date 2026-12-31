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

  const FIRM = 100;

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
    // Когда счёт a впервые перевёл счёту b, и сколько разных людей платили счёту. Считаем один раз и только если спросят.
    let firsts = null;
    const payers = new Map();
    function met(a, b, time) {
      if (!firsts) {
        firsts = new Map();
        for (const t of sorted) {
          if (!firsts.has(t.from)) firsts.set(t.from, new Map());
          if (!firsts.get(t.from).has(t.to)) firsts.get(t.from).set(t.to, t.time);
        }
      }
      return (firsts.get(a)?.get(b) ?? Infinity) < time;
    }
    const payersOf = (id) =>
      payers.get(id) ?? payers.set(id, new Set((into.get(id) ?? []).map((t) => t.from)).size).get(id);
    // Больше ста разных получателей бывает у фирмы, а не у человека. Правила про украденный доступ к ней не относятся.
    const firms = new Map();
    const isFirm = (id) =>
      firms.get(id) ??
      firms.set(id, (out.get(id)?.length ?? 0) > FIRM && new Set(out.get(id).map((t) => t.to)).size > FIRM).get(id);
    // Если ночью в файле платят почти так же часто, как днём, ночь здесь обычное время и подозрений не добавляет.
    let nightly = null;
    function nightIsUsual(cfg) {
      if (nightly === null) {
        const night = sorted.filter((t) => hour(t.time) >= cfg.fromHour || hour(t.time) < cfg.untilHour);
        nightly =
          night.length >= sorted.length * cfg.usual.share && new Set(night.map((t) => t.from)).size >= cfg.usual.minPeople;
      }
      return nightly;
    }
    return {
      sorted,
      met,
      payersOf,
      isFirm,
      nightIsUsual,
      allBetween: (a, b) => between(sorted, a, b),
      senders: [...out.keys()],
      receivers: [...into.keys()],
      sent: (acc) => out.get(acc) ?? [],
      received: (acc) => into.get(acc) ?? [],
      sentBetween: (acc, a, b) => between(out.get(acc) ?? [], a, b),
      receivedBetween: (acc, a, b) => between(into.get(acc) ?? [], a, b)
    };
  }

  // Переводы, которыми счёт id отправил дальше почти все полученные деньги. Если деньги остались, список пустой.
  function passedOn(index, id, got, { hold, keep, parts = 3 }) {
    const total = got.reduce((a, t) => a + t.amount, 0),
      senders = new Set(got.map((t) => t.from)),
      list = [];
    let away = 0;
    for (const t of index.sentBetween(id, got[0].time, got[got.length - 1].time + hold)) {
      if (t.time <= got[0].time || senders.has(t.to) || t.to === id || away + t.amount > total * 1.05) continue;
      list.push(t);
      away += t.amount;
      if (away >= total * keep || list.length >= parts) break;
    }
    return away >= total * keep ? list : [];
  }

  Trace.helpers = { number, money, clock, manyDays, stamp, hour, plural, duration, buildIndex, passedOn, csvCell };
})((globalThis.Trace ??= {}));
