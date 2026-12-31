// Конец пути денег: что стало с ними на последних счетах схемы до конца файла. На оценку не влияет.
(function (Trace) {
  // В круге деньги вернулись, у карты в двух городах и пробных сумм это покупки, у одного перевода есть свой путь.
  const SKIP = ['loop', 'cardJump', 'stranger', 'pingPong', 'probes'];

  Trace.pathEnd = function (transactions, scheme) {
    if (SKIP.includes(scheme.type)) return null;
    const { money, plural } = Trace.helpers;
    const list = scheme.transactions.map((h) => h.tx),
      senders = new Set(list.map((t) => t.from));
    // Последний счёт получил деньги схемы, но внутри схемы их не передавал.
    const ends = new Map();
    for (const t of list) {
      if (senders.has(t.to)) continue;
      const e = ends.get(t.to) ?? { id: t.to, got: 0, since: t.time, left: 0, cash: new Set() };
      e.got += t.amount;
      if (t.channel === 'atm') e.cash.add(t.city);
      e.since = Math.min(e.since, t.time);
      ends.set(t.to, e);
    }
    if (!ends.size) return null;
    const inside = new Set(list.map((t) => t.id));
    for (const t of transactions) {
      const e = ends.get(t.from);
      if (e && t.time >= e.since && !inside.has(t.id)) e.left += t.amount;
    }
    const all = [...ends.values()],
      got = all.reduce((a, e) => a + e.got, 0),
      left = all.reduce((a, e) => a + e.left, 0),
      still = all.filter((e) => !e.left).length;
    const n = all.length,
      where = n === 1 ? `На ${all[0].id}` : `На ${n} ${plural(n, 'счёт', 'счёта', 'счетов')}`,
      from = n === 1 ? 'с него' : 'с них';
    const next = !left
      ? `До конца файла ${from} ничего не ушло, поэтому деньги ещё могут быть там.`
      : `Потом до конца файла ${from} ушло ${money(left)}.${
          still ? ` ${still === 1 ? 'Один счёт' : `${still} ${plural(still, 'счёт', 'счёта', 'счетов')}`} ничего не отправлял.` : ''
        } Остаток точно не виден: баланса в файле нет.`;
    // Перевод через банкомат: деньги могли сразу снять наличными.
    const cities = [...new Set(all.flatMap((e) => [...e.cash]))].filter(Boolean);
    const cash = all.some((e) => e.cash.size)
      ? `Перевод прошёл через банкомат${cities.length ? ` (${cities.join(', ')})` : ''}, поэтому деньги могли уже снять наличными.`
      : '';
    return { ends: all, got, left, cash, text: `${where} пришло ${money(got)}. ${cash && !left ? cash : `${next}${cash && ` ${cash}`}`}` };
  };
})((globalThis.Trace ??= {}));
