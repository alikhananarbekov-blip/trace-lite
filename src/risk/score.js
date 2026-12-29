// Складывает схемы и одиночные признаки в оценку 0–100 для операций и счетов.
(function (Trace) {
  const NOTHING = 'заметных признаков риска нет';
  const clamp = (v) => Math.max(0, Math.min(100, Math.round(v)));
  const push = (map, key, value) => (map.has(key) ? map.get(key).push(value) : map.set(key, [value]));
  const byPoints = (a, b) => Math.abs(b.points) - Math.abs(a.points);

  Trace.levelOf = (score, config = Trace.config) =>
    score >= config.levels.high ? 'high' : score >= config.levels.medium ? 'medium' : 'low';

  function scoreTransaction(tx, hits, allSignals, config) {
    // Цепочка, раздача и круг уже учитывают быстрый транзит, второй раз его не считаем.
    // Крупная сумма и новый получатель уже входят в «Крупный перевод незнакомцу».
    const counted = [
      ...(hits.some((h) => ['chain', 'scatter', 'loop'].includes(h.type)) ? ['transit'] : []),
      ...(hits.some((h) => h.type === 'stranger') ? ['amount', 'noHistory', 'newReceiver'] : [])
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
    if (worst && worst.score >= 20) {
      worst.details
        .filter((d) => d.points > 0)
        .slice(0, 2)
        .forEach((d) => details.push({ points: d.points, text: `${worst.id}: ${d.text}` }));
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
    return { transactions: scored, schemes, roles };
  };

  Trace.analyze = function (transactions, config = Trace.config) {
    const { transactions: rated, schemes, roles } = Trace.scoreAll(transactions, config);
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
    return { transactions: scored, accounts, schemes, total: scored.reduce((a, t) => a + t.amount, 0) };
  };

  Trace.resultsCsv = (transactions) =>
    ['transaction_id,risk_score', ...transactions.map((t) => `${Trace.helpers.csvCell(t.id)},${t.score}`)].join('\n') +
    '\n';
})((globalThis.Trace ??= {}));
