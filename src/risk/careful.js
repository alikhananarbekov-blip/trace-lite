// Осторожный мошенник: берём быстрые цепочки файла, растягиваем паузы или увеличиваем долю посредников
// и считаем риск заново. На оценки в файле это не влияет.
(function (Trace) {
  const HOUR = 3600000;
  const MAX_OPERATIONS = 10000; // в файлах крупнее пересчёт заметно тормозит страницу
  const ready = new WeakMap();

  function chainsOf(transactions, config) {
    if (!ready.has(transactions)) {
      const { schemes } = Trace.scoreAll(transactions, config);
      ready.set(
        transactions,
        schemes
          .filter((s) => s.type === 'chain' && !s.slow)
          .map((s) => s.transactions.map((h) => h.tx).sort((a, b) => a.time - b.time))
      );
    }
    return ready.get(transactions);
  }

  // pause: сколько часов деньги лежат на каждом счёте, fee: какую долю оставляет себе посредник. 0: как в файле.
  Trace.careful = function (transactions, { pause = 0, fee = 0 } = {}, config = Trace.config) {
    const empty = { chains: [], levels: { high: 0, medium: 0, low: 0 }, sent: 0, arrived: 0 };
    if (transactions.length > MAX_OPERATIONS) return empty;
    const changed = new Map();
    const lists = chainsOf(transactions, config).map((list) => {
      let { time, amount } = list[0];
      return list.map((tx, i) => {
        if (i) {
          time = pause ? time + pause * HOUR : tx.time;
          amount = fee ? Math.round(amount * (1 - fee)) : tx.amount;
        }
        changed.set(tx.id, { ...tx, time, amount });
        return tx.id;
      });
    });
    if (!lists.length) return empty;
    const scored = new Map();
    for (const t of Trace.scoreAll(transactions.map((t) => changed.get(t.id) ?? t), config).transactions)
      if (changed.has(t.id)) scored.set(t.id, t);
    const result = structuredClone(empty);
    for (const t of scored.values()) result.levels[t.level]++;
    result.chains = lists.map((ids) => {
      const list = ids.map((id) => scored.get(id)),
        last = list[list.length - 1];
      result.sent += list[0].amount;
      result.arrived += last.amount;
      return { list, sent: list[0].amount, arrived: last.amount, time: last.time - list[0].time };
    });
    return result;
  };
})((globalThis.Trace ??= {}));
