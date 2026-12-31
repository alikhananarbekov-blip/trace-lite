// Складывает схемы и одиночные признаки в оценку 0–100 для операций и счетов.
(function (Trace) {
  const NOTHING = 'заметных признаков риска нет';
  const clamp = (v) => Math.max(0, Math.min(100, Math.round(v)));
  const push = (map, key, value) => (map.has(key) ? map.get(key).push(value) : map.set(key, [value]));
  const byPoints = (a, b) => Math.abs(b.points) - Math.abs(a.points);

  Trace.levelOf = (score, config = Trace.config) =>
    score >= config.levels.high ? 'high' : score >= config.levels.medium ? 'medium' : 'low';

  // Во сколько раз уменьшить пороги в тенге, чтобы они подходили к суммам этого файла. 1: ничего не менять.
  Trace.fitScale = function (transactions, { usual, minOperations } = Trace.config.fit) {
    if (transactions.length < minOperations) return 1;
    const amounts = transactions.map((t) => t.amount).sort((a, b) => a - b);
    return Math.min(1, amounts[amounts.length >> 1] / usual);
  };

  // Меняются только наименьшие суммы. Круглые пороги дробления, проценты, часы и баллы остаются прежними.
  const MONEY = ['min', 'minAmount', 'minTotal'];
  function fitted(node, scale) {
    if (!node || typeof node !== 'object' || Array.isArray(node)) return node;
    return Object.fromEntries(
      Object.entries(node).map(([k, v]) => [k, MONEY.includes(k) ? v * scale : fitted(v, scale)])
    );
  }

  function scoreTransaction(tx, hits, allSignals, config) {
    // Цепочка, раздача и круг уже учитывают быстрый транзит, второй раз его не считаем.
    // Крупная сумма и новый получатель уже входят в «Крупный перевод незнакомцу».
    const counted = [
      ...(hits.some((h) => ['chain', 'scatter', 'loop'].includes(h.type)) ? ['transit'] : []),
      ...(hits.some((h) => h.type === 'stranger') ? ['amount', 'noHistory', 'newReceiver'] : []),
      // Перевод незнакомцу считаем только вне схем, и тогда нового получателя второй раз не добавляем.
      ...(hits.length ? ['bigStranger'] : allSignals.some((s) => s.code === 'bigStranger') ? ['newReceiver'] : [])
    ];
    const signals = allSignals.filter((s) => !counted.includes(s.code));
    const single = signals.reduce((a, s) => a + s.points, 0);
    const best = hits.length ? Math.max(...hits.map((h) => h.points)) : 0;
    // Одиночные признаки и сомнительные находки (medium) сами по себе не поднимают риск выше среднего.
    const top = hits.every((h) => h.medium) ? config.signals.cap : 100;
    const score = clamp(
      Math.min(top, best ? best + Math.max(0, single) * config.signals.addToScheme + (hits.length - 1) * 5 : single)
    );
    const all = [...hits].sort(byPoints).concat([...signals].sort(byPoints));
    const details = all.length ? all : [{ points: 0, text: NOTHING }];
    return {
      ...tx,
      score,
      level: Trace.levelOf(score, config),
      schemes: hits.map((h) => h.scheme),
      details,
      reasons: details.slice(0, 3).map((d) => d.text)
    };
  }

  function scoreAccount(id, roles, sent, received, config) {
    const best = roles.length ? Math.max(...roles.map((r) => r.points)) : 0;
    const extra = new Set(roles.map((r) => r.scheme)).size - 1;
    // Без роли в схеме счёт получает часть оценки своей самой рискованной операции.
    const worst = sent.filter((t) => !t.schemes.length).reduce((a, t) => (!a || t.score > a.score ? t : a), null);
    const own = worst ? worst.score * config.account.ownShare : 0;
    const top = roles.every((r) => r.medium) ? config.signals.cap : 100;
    const score = clamp(Math.min(top, Math.max(best + Math.max(0, extra) * config.account.nextScheme, own)));
    const details = [...roles].sort(byPoints).map((r) => ({ points: r.points, text: r.role, scheme: r.scheme }));
    // Причина нужна у любой оценки больше нуля. Показываем все слагаемые, чтобы сумма сходилась с оценкой.
    // У участника схемы слабые признаки других операций только мешают.
    if (worst && worst.score >= (roles.length ? 20 : 1)) {
      worst.details.forEach((d) => details.push({ points: d.points, text: `${worst.id}: ${d.text}` }));
    }
    if (!details.length) details.push({ points: 0, text: NOTHING });
    const total = (list) => list.reduce((a, t) => a + t.amount, 0);
    return {
      id,
      score,
      level: Trace.levelOf(score, config),
      schemes: [...new Set(roles.map((r) => r.scheme))],
      details,
      reasons: details.slice(0, 3).map((d) => d.text),
      sentCount: sent.length,
      receivedCount: received.length,
      sentTotal: total(sent),
      receivedTotal: total(received)
    };
  }

  // Только правила, без второго мнения модели. Этого хватает, чтобы пересчитать оценку в whatif.js.
  Trace.scoreAll = function (transactions, config = Trace.config) {
    const scale = Trace.fitScale(transactions, config.fit);
    if (scale < 1) config = { ...config, schemes: fitted(config.schemes, scale), signals: fitted(config.signals, scale) };
    const schemes = Trace.findSchemes(transactions, config);
    const signals = Trace.findSignals(transactions, config);
    const hits = new Map(),
      roles = new Map();
    for (const s of schemes) {
      s.transactions.forEach((h) =>
        push(hits, h.tx.id, {
          points: h.points,
          text: h.text,
          scheme: s.id,
          type: s.type,
          medium: s.slow || h.medium
        })
      );
      s.accounts.forEach((a) =>
        push(roles, a.id, { points: a.points, role: a.role, scheme: s.id, medium: s.slow || a.medium })
      );
    }
    const scored = transactions.map((tx) =>
      scoreTransaction(tx, hits.get(tx.id) ?? [], signals.get(tx.id) ?? [], config)
    );
    return { transactions: scored, schemes, roles, scale };
  };

  Trace.analyze = function (transactions, config = Trace.config) {
    const { transactions: rated, schemes, roles, scale } = Trace.scoreAll(transactions, config);
    const unusual = Trace.isolationForest(transactions);
    const scored = rated.map((tx) => ({ ...tx, unusual: unusual.get(tx.id) }));
    const sent = new Map(),
      received = new Map();
    scored.forEach((tx) => {
      push(sent, tx.from, tx);
      push(received, tx.to, tx);
    });
    const ids = [...new Set(scored.flatMap((t) => [t.from, t.to]))];
    const accounts = ids.map((id) =>
      scoreAccount(id, roles.get(id) ?? [], sent.get(id) ?? [], received.get(id) ?? [], config)
    );
    return { transactions: scored, accounts, schemes, scale, total: scored.reduce((a, t) => a + t.amount, 0) };
  };

  Trace.resultsCsv = (transactions) =>
    ['transaction_id,risk_score', ...transactions.map((t) => `${Trace.helpers.csvCell(t.id)},${t.score}`)].join('\n') +
    '\n';
})((globalThis.Trace ??= {}));
