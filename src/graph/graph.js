// Граф: соседи счёта, группы связанных счетов и расположение узлов. Рисует его src/ui/graph-view.js.
(function (Trace) {
  // Переводы между одной парой счетов складываются в одну стрелку.
  function mergeEdges(transactions) {
    const edges = new Map();
    for (const tx of transactions) {
      const key = `${tx.from}>${tx.to}`;
      const e = edges.get(key) ?? { id: key, from: tx.from, to: tx.to, count: 0, amount: 0, score: 0, first: tx.time };
      e.count++;
      e.amount += tx.amount;
      e.score = Math.max(e.score, tx.score);
      e.first = Math.min(e.first, tx.time);
      edges.set(key, e);
    }
    return [...edges.values()];
  }

  // Счёт и его соседи на 1–2 шага. Если узлов слишком много, остаются самые рискованные.
  function neighbourhood(result, center, steps, limit = 45) {
    const score = new Map(result.accounts.map((a) => [a.id, a.score]));
    const links = new Map();
    const link = (a, b) => (links.has(a) ? links.get(a).add(b) : links.set(a, new Set([b])));
    result.transactions.forEach((t) => {
      link(t.from, t.to);
      link(t.to, t.from);
    });
    const depth = new Map([[center, 0]]);
    let hidden = 0,
      ring = [center];
    for (let step = 1; step <= steps; step++) {
      const next = [...new Set(ring.flatMap((id) => [...(links.get(id) ?? [])]))]
        .filter((id) => !depth.has(id))
        .sort((a, b) => score.get(b) - score.get(a));
      const shown = next.slice(0, Math.max(0, limit - depth.size));
      hidden += next.length - shown.length;
      shown.forEach((id) => depth.set(id, step));
      ring = shown;
    }
    const edges = mergeEdges(result.transactions.filter((t) => depth.has(t.from) && depth.has(t.to)));
    return { nodes: [...depth].map(([id, d]) => ({ id, depth: d, score: score.get(id) ?? 0 })), edges, hidden };
  }

  // Счета схемы стоят слева направо по ходу денег, на узком экране сверху вниз. Круг рисуется кругом.
  // side и note нужны счетам, у которых подпись с суммой стоит сбоку, а не под кружком.
  // plain: переводы с этого счёта идут слишком тесно, поэтому суммы на линиях не пишем, они есть в таблице шагов.
  // width: ширина поля. Чем оно уже, тем ближе стоят счета, иначе граф сжимается и подписи становятся мелкими.
  function schemeLayout(scheme, vertical = false, width = 1000) {
    const { money, stamp, manyDays, plural } = Trace.helpers;
    const list = scheme.transactions.map((h) => h.tx).sort((a, b) => a.time - b.time);
    // без служебных полей: счёт могут звать и constructor
    const ids = [...new Set(list.flatMap((t) => [t.from, t.to]))],
      positions = Object.create(null);
    const row = (i, n, gap) => (i - (n - 1) / 2) * gap;
    const tight = width < 760;
    const gapFor = (columns, min, max) => Math.max(min, Math.min(max, (width - 130) / Math.max(1, columns - 1)));
    if (scheme.type === 'loop') {
      ids.forEach((id, i) => {
        const angle = (i / ids.length) * 2 * Math.PI - Math.PI / 2;
        positions[id] = {
          x: (vertical ? 110 : 190) * Math.cos(angle),
          y: 120 * Math.sin(angle),
          plain: ids.length > 6 // в длинном круге подписи закрыли бы стрелки
        };
      });
      return positions;
    }
    if (scheme.type === 'chain' || scheme.type === 'stranger' || scheme.type === 'pingPong') {
      ids.forEach((id, i) => {
        positions[id] = vertical ? { x: 0, y: i * 92, side: 'beside' } : { x: i * gapFor(ids.length, 88, 148), y: 0 };
      });
      return positions;
    }
    // Много отправителей слева, сборщик в середине, справа счёт, куда ушли деньги.
    if (['collector', 'relay', 'pyramid'].includes(scheme.type)) {
      const middle =
          scheme.type === 'collector'
            ? list[list.length - 1].from
            : scheme.accounts.reduce((a, b) => (b.points > a.points ? b : a)).id,
        incoming = list.filter((t, i) => t.from !== middle && list.findIndex((x) => x.from === t.from) === i);
      const paid = (id) => list.reduce((a, t) => (t.from === id && t.to === middle ? a + t.amount : a), 0);
      const got = (id) => list.reduce((a, t) => (t.from === middle && t.to === id ? a + t.amount : a), 0);
      incoming.forEach((t, i) => {
        positions[t.from] = { x: 0, y: row(i, incoming.length, 34), side: 'left', note: money(paid(t.from)) };
      });
      positions[middle] = { x: vertical ? 130 : tight ? 190 : 260, y: 0 };
      const ends = ids.filter((id) => !positions[id]);
      ends.forEach((id, i) => {
        positions[id] = {
          x: vertical ? 230 : tight ? 340 : 440,
          y: row(i, ends.length, ends.length > 1 ? 52 : 78),
          // Когда деньги ушли на несколько счетов, суммы на линиях закрыли бы друг друга.
          // На телефоне линия короткая, поэтому единственную сумму пишем над ней.
          ...(ends.length > 1 ? { side: 'right', note: money(got(id)) } : { above: vertical })
        };
      });
      return positions;
    }
    // Кто платил, посредники, сборщики и вывод: четыре столбца. Деньги идут слева направо.
    if (scheme.type === 'network') {
      const x = vertical ? [0, 90, 165, 295] : tight ? [0, 180, 330, 480] : [0, 250, 450, 660],
        gap = [30, 62, 110, 78];
      const paid = (id) => list.reduce((a, t) => (t.from === id ? a + t.amount : a), 0);
      scheme.columns.forEach((ids, c) =>
        ids.forEach((id, i) => {
          positions[id] = {
            x: x[c],
            y: row(i, ids.length, gap[c]),
            plain: c === 1,
            ...(c ? {} : { side: 'left', note: money(paid(id)) })
          };
        })
      );
      return positions;
    }
    // Один счёт слева, получатели столбиком справа.
    if (['nightBurst', 'cardJump', 'spread', 'drain', 'probes', 'safeAccount'].includes(scheme.type)) {
      const from = list[0].from,
        own = list.filter((t) => t.from === from),
        to = [...new Set(own.map((t) => t.to))],
        next = ids.filter((id) => id !== from && !to.includes(id));
      const x = next.length ? (vertical ? [0, 105, 215] : tight ? [0, 150, 320] : [0, 220, 440]) : [0, vertical ? 130 : tight ? 190 : 260];
      const note = (part) =>
        part.length > 1
          ? `${money(part.reduce((a, t) => a + t.amount, 0))}, ${part.length} ${plural(part.length, 'перевод', 'перевода', 'переводов')}`
          : `${money(part[0].amount)}, ${stamp(part[0].time, scheme.type === 'spread' && manyDays(list))}${scheme.type === 'cardJump' ? `, ${part[0].city}` : ''}`;
      positions[from] = { x: 0, y: 0 };
      // Если получатели отправили деньги дальше, справа от них стоит ещё один столбец, и суммы пишем на линиях.
      to.forEach((id, i) => {
        positions[id] = {
          x: x[1],
          y: row(i, to.length, next.length ? 78 : 52),
          ...(next.length ? {} : { side: 'right', note: note(own.filter((t) => t.to === id)) })
        };
      });
      next.forEach((id, i) => {
        positions[id] = {
          x: x[2],
          y: row(i, next.length, 52),
          side: 'right',
          note: note(list.filter((t) => t.to === id))
        };
      });
      return positions;
    }
    // Дробление на несколько счетов: у каждого получателя написано, сколько пришло и за сколько переводов.
    if (scheme.type === 'splitting' && ids.length > 2) {
      const from = list[0].from,
        to = ids.filter((id) => id !== from);
      positions[from] = { x: 0, y: 0 };
      to.forEach((id, i) => {
        const part = list.filter((t) => t.to === id),
          amount = part.reduce((a, t) => a + t.amount, 0);
        positions[id] = {
          x: vertical ? 130 : tight ? 190 : 260,
          y: row(i, to.length, 52),
          side: 'right',
          note: `${money(amount)}, ${part.length} ${plural(part.length, 'перевод', 'перевода', 'переводов')}`
        };
      });
      return positions;
    }
    const column = new Map();
    for (const t of list) {
      if (!column.has(t.from)) column.set(t.from, 0);
      column.set(t.to, Math.max(column.get(t.to) ?? 0, column.get(t.from) + 1));
    }
    const columns = new Map();
    ids.forEach((id) => {
      const c = column.get(id);
      columns.set(c, [...(columns.get(c) ?? []), id]);
    });
    for (const [c, members] of columns)
      members.forEach((id, i) => {
        positions[id] = vertical
          ? { x: row(i, members.length, 150), y: c * 112, side: 'beside' }
          : { x: c * gapFor(columns.size, 146, 196), y: row(i, members.length, 100) };
      });
    return positions;
  }

  // Группы: счета, связанные между собой операциями высокого риска (связные компоненты).
  function findGroups(result) {
    const parent = new Map();
    const root = (id) => {
      while (parent.get(id) !== id) id = parent.get(id);
      return id;
    };
    const risky = result.transactions.filter((t) => t.level === 'high');
    for (const t of risky) {
      for (const id of [t.from, t.to]) if (!parent.has(id)) parent.set(id, id);
      parent.set(root(t.from), root(t.to));
    }
    const groups = new Map();
    for (const t of risky) {
      const key = root(t.from);
      const g = groups.get(key) ?? { accounts: new Set(), schemes: new Set(), transactions: [], amount: 0 };
      g.accounts.add(t.from).add(t.to);
      t.schemes.forEach((s) => g.schemes.add(s));
      g.transactions.push(t);
      g.amount += t.amount;
      groups.set(key, g);
    }
    return [...groups.values()]
      .filter((g) => g.accounts.size > 2)
      .sort((a, b) => b.accounts.size - a.accounts.size)
      .map((g, i) => ({
        id: `G${i + 1}`,
        accounts: [...g.accounts],
        schemes: [...g.schemes],
        shared: sharedAccounts(result, g.schemes),
        transactions: g.transactions,
        amount: g.amount
      }));
  }

  // Счета, которые встречаются хотя бы в двух схемах группы. Первым стоит тот, через который связано больше всего схем.
  function sharedAccounts(result, schemes) {
    const count = new Map(),
      score = new Map(result.accounts.map((a) => [a.id, a.score]));
    for (const s of result.schemes.filter((x) => schemes.has(x.id))) {
      for (const id of new Set(s.transactions.flatMap((h) => [h.tx.from, h.tx.to])))
        count.set(id, (count.get(id) ?? 0) + 1);
    }
    return [...count]
      .filter(([, n]) => n > 1)
      .map(([id, n]) => ({ id, count: n }))
      .sort((a, b) => b.count - a.count || score.get(b.id) - score.get(a.id));
  }

  // Где может стоять номер счёта относительно кружка: сдвиг середины подписи шириной w. Снизу привычнее всего.
  const SPOTS = {
    bottom: () => [0, 28],
    'at-right': (w) => [22 + w / 2, 0],
    'at-left': (w) => [-22 - w / 2, 0],
    'at-top': () => [0, -28],
    'at-bottom-right': (w) => [14 + w / 2, 23],
    'at-bottom-left': (w) => [-14 - w / 2, 23],
    'at-top-right': (w) => [14 + w / 2, -23],
    'at-top-left': (w) => [-14 - w / 2, -23]
  };
  const overlap = (a, b) => Math.abs(a.x - b.x) < (a.w + b.w) / 2 && Math.abs(a.y - b.y) < (a.h + b.h) / 2;

  // Выбирает место подписи так, чтобы она не закрывала стрелки, линии, суммы и другие счета.
  // points: { id, x, y, text }, lines: { from, to, label: { x, y, w, h } или null }. Возвращает id → место из SPOTS.
  function labelSpots(points, lines) {
    const at = new Map(points.map((p) => [p.id, p])),
      taken = [];
    // Линия как ряд точек через каждые 6 пикселей. Последние 40 пикселей у получателя это наконечник, он важнее.
    const dots = lines.flatMap(({ from, to }) => {
      const a = at.get(from),
        b = at.get(to),
        length = Math.hypot(b.x - a.x, b.y - a.y) || 1;
      return Array.from({ length: Math.floor(length / 6) }, (_, i) => {
        const k = (i * 6) / length;
        const head = length - i * 6 < 40;
        return {
          x: a.x + (b.x - a.x) * k,
          y: a.y + (b.y - a.y) * k,
          w: head ? 16 : 6,
          h: head ? 16 : 6,
          cost: head ? 10 : 1
        };
      });
    });
    const sums = lines.flatMap((l) => (l.label ? [{ ...l.label, cost: 8 }] : []));
    const circles = points.map((p) => ({ x: p.x, y: p.y, w: 26, h: 26, cost: 8 }));
    const result = new Map();
    for (const p of points) {
      const w = p.text.length * 8.6;
      const options = Object.entries(SPOTS).map(([name, shift], order) => {
        const [dx, dy] = shift(w),
          box = { x: p.x + dx, y: p.y + dy, w, h: 18, cost: 8 };
        const cost = [...dots, ...sums, ...circles, ...taken].reduce(
          (sum, o) => sum + (overlap(box, o) ? o.cost : 0),
          0
        );
        return { name, box, cost: cost + order / 100 };
      });
      const best = options.reduce((a, b) => (b.cost < a.cost ? b : a));
      taken.push(best.box);
      result.set(p.id, best.name);
    }
    return result;
  }

  Trace.graph = { mergeEdges, neighbourhood, schemeLayout, findGroups, labelSpots };
})((globalThis.Trace ??= {}));
