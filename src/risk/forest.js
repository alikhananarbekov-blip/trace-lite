// Второе мнение: Isolation Forest. Модель не знает наших правил и просто ищет операции, непохожие на остальные.
// Идея: случайными делениями необычную точку отделить от других проще, поэтому путь до неё в дереве короче.
(function (Trace) {
  const { hour, buildIndex } = Trace.helpers;
  const HOUR = 3600000;

  // Генератор с постоянным началом: на одном файле модель всегда даёт один ответ.
  function seeded(seed) {
    return () => {
      seed = (seed + 0x6d2b79f5) | 0;
      let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // Описание операции числами. Город и канал модели не передаём, чтобы она не судила по ним.
  function features(transactions) {
    const index = buildIndex(transactions);
    const median = new Map(
      index.senders.map((id) => {
        const list = index
          .sent(id)
          .map((t) => t.amount)
          .sort((a, b) => a - b);
        return [id, list[list.length >> 1]];
      })
    );
    return transactions.map((t) => {
      const before = index
        .receivedBetween(t.from, t.time - 24 * HOUR, t.time)
        .filter((x) => x.time < t.time && x.amount >= t.amount * 0.95 && x.amount <= t.amount * 1.2);
      const wait = before.length ? (t.time - before[before.length - 1].time) / HOUR : 24;
      return [
        Math.log10(t.amount),
        Math.log10(t.amount / median.get(t.from)),
        Math.abs(hour(t.time) - 14),
        Math.log10((t.age ?? 365) + 1),
        Math.log2(wait + 0.25),
        index.sentBetween(t.from, t.time - HOUR / 4, t.time + HOUR / 4).length,
        new Set(index.receivedBetween(t.to, t.time - 24 * HOUR, t.time + 24 * HOUR).map((x) => x.from)).size
      ];
    });
  }

  const averagePath = (n) => (n <= 1 ? 0 : n === 2 ? 1 : 2 * (Math.log(n - 1) + 0.5772156649) - (2 * (n - 1)) / n);

  function growTree(rows, depth, limit, random) {
    if (depth >= limit || rows.length <= 1) return { size: rows.length };
    const usable = rows[0].map((_, f) => f).filter((f) => rows.some((r) => r[f] !== rows[0][f]));
    if (!usable.length) return { size: rows.length };
    const feature = usable[Math.floor(random() * usable.length)];
    let min = Infinity,
      max = -Infinity;
    for (const r of rows) {
      min = Math.min(min, r[feature]);
      max = Math.max(max, r[feature]);
    }
    const split = min + random() * (max - min);
    return {
      feature,
      split,
      left: growTree(
        rows.filter((r) => r[feature] < split),
        depth + 1,
        limit,
        random
      ),
      right: growTree(
        rows.filter((r) => r[feature] >= split),
        depth + 1,
        limit,
        random
      )
    };
  }

  function pathLength(node, row) {
    let depth = 0;
    while (node.left) {
      node = row[node.feature] < node.split ? node.left : node.right;
      depth++;
    }
    return depth + averagePath(node.size);
  }

  // Возвращает Map: номер операции → место среди остальных, 0–100 (99 = необычнее 99% операций).
  Trace.isolationForest = function (transactions, { trees = 150, sample = 256, seed = 2027 } = {}) {
    const rows = features(transactions),
      random = seeded(seed);
    const size = Math.min(sample, rows.length),
      limit = Math.ceil(Math.log2(Math.max(2, size)));
    const forest = Array.from({ length: trees }, () =>
      growTree(
        Array.from({ length: size }, () => rows[Math.floor(random() * rows.length)]),
        0,
        limit,
        random
      )
    );
    const raw = rows.map(
      (row) => 2 ** (-forest.reduce((a, tree) => a + pathLength(tree, row), 0) / trees / (averagePath(size) || 1))
    );
    const order = raw.map((value, i) => [value, i]).sort((a, b) => a[0] - b[0]);
    const rank = new Map();
    order.forEach(([, i], place) => rank.set(transactions[i].id, Math.floor((place / rows.length) * 100)));
    return rank;
  };
  Trace.seeded = seeded;
})((globalThis.Trace ??= {}));
