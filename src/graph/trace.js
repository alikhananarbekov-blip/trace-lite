// Путь одного перевода: откуда взялись его деньги и куда они ушли потом.
// На счёте деньги смешиваются, поэтому это предположение: считаем, что первыми уходят деньги, которые пришли последними.
(function (Trace) {
  const saved = new WeakMap();

  // Раскладывает каждый исходящий перевод по поступлениям, из которых он сложился.
  function ledger(result, window) {
    if (saved.has(result)) return saved.get(result);
    const purse = new Map(),
      sources = new Map(),
      uses = new Map();
    const push = (map, key, value) => (map.has(key) ? map.get(key).push(value) : map.set(key, [value]));
    for (const tx of [...result.transactions].sort((a, b) => a.time - b.time)) {
      const own = purse.get(tx.from) ?? [];
      let need = tx.amount;
      while (own.length && need > 0) {
        const lot = own[own.length - 1];
        // Остальные поступления ещё старше.
        if (tx.time - lot.tx.time > window) {
          own.length = 0;
          break;
        }
        const amount = Math.min(need, lot.left);
        push(sources, tx.id, { tx: lot.tx, amount });
        push(uses, lot.tx.id, { tx, amount });
        lot.left -= amount;
        need -= amount;
        if (lot.left <= 0) own.pop();
      }
      if (tx.to !== tx.from) push(purse, tx.to, { tx, left: tx.amount });
    }
    saved.set(result, { sources, uses });
    return saved.get(result);
  }

  // before и after: переводы до и после выбранного. amount показывает, сколько в них денег с этого пути.
  // rest: на каких счетах деньги остались.
  Trace.graph.follow = function (result, id, config = Trace.config.trace) {
    const start = result.transactions.find((t) => t.id === id),
      { sources, uses } = ledger(result, config.window);
    let hidden = 0;
    const walk = (links) => {
      const found = new Map();
      let front = [{ tx: start, amount: start.amount }];
      for (let depth = 1; depth <= config.steps && front.length; depth++) {
        const next = new Map();
        for (const from of front) {
          for (const link of links.get(from.tx.id) ?? []) {
            const part = next.get(link.tx.id) ?? { tx: link.tx, amount: 0, depth };
            part.amount += link.amount * (from.amount / from.tx.amount);
            next.set(link.tx.id, part);
          }
        }
        const list = [...next.values()]
          .filter((x) => x.amount >= start.amount * config.minShare)
          .sort((a, b) => b.amount - a.amount);
        front = list.slice(0, config.perStep);
        hidden += next.size - front.length;
        for (const x of front) {
          const known = found.get(x.tx.id);
          if (known) known.amount += x.amount;
          else found.set(x.tx.id, { ...x });
        }
      }
      return [...found.values()].sort((a, b) => a.tx.time - b.tx.time);
    };
    const before = walk(sources),
      after = walk(uses);
    const rest = new Map([[start.to, start.amount]]),
      add = (account, amount) => rest.set(account, (rest.get(account) ?? 0) + amount);
    for (const x of after) {
      add(x.tx.from, -x.amount);
      add(x.tx.to, x.amount);
    }
    return {
      tx: start,
      before,
      after,
      hidden,
      rest: [...rest]
        .map(([account, amount]) => ({ account, amount: Math.round(amount) }))
        .filter((x) => x.amount > 0)
        .sort((a, b) => b.amount - a.amount)
    };
  };

  // Столбец счёта: 0 у отправителя, 1 у получателя, левее то, что было раньше, правее то, что было потом.
  Trace.graph.followLayout = function (path, vertical = false, width = 1000) {
    const column = new Map([
        [path.tx.from, 0],
        [path.tx.to, 1]
      ]),
      columns = new Map(),
      positions = Object.create(null);
    const place = (id, c) => {
      if (!column.has(id)) column.set(id, c);
    };
    [...path.after].sort((a, b) => a.depth - b.depth).forEach((x) => place(x.tx.to, x.depth + 1));
    [...path.before].sort((a, b) => a.depth - b.depth).forEach((x) => place(x.tx.from, -x.depth));
    for (const [id, c] of column) columns.set(c, [...(columns.get(c) ?? []), id]);
    const order = [...columns.keys()].sort((a, b) => a - b),
      most = Math.max(...[...columns.values()].map((x) => x.length));
    // На телефоне путь идёт сверху вниз, но широкий сбор от многих людей понятнее слева направо.
    const down = vertical && most <= 2;
    // На узком поле счета стоят ближе, иначе граф сжимается и подписи становятся мелкими.
    const gap = vertical
      ? 120
      : Math.max(most > 1 ? 130 : 92, Math.min(190, (width - 130) / Math.max(1, order.length - 1)));
    order.forEach((c, step) =>
      columns.get(c).forEach((id, i, list) => {
        const shift = i - (list.length - 1) / 2;
        positions[id] = down
          ? { x: shift * 150, y: step * 92, side: 'beside' }
          : { x: step * gap, y: shift * (most > 5 ? 48 : 74) };
      })
    );
    return { positions, down };
  };
})((globalThis.Trace ??= {}));
