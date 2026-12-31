// Когда можно было заметить схему: считаем заново только по операциям, которые к этому шагу уже прошли.
(function (Trace) {
  const ready = new WeakMap();

  // На большом файле пересчёт долгий. Если не успели за полсекунды, ничего не показываем.
  Trace.firstAlarm = function (transactions, scheme, config = Trace.config, limit = 500) {
    if (scheme.slow || scheme.transactions.length < 2) return null;
    if (!ready.has(scheme)) ready.set(scheme, find(transactions, scheme, config, limit));
    return ready.get(scheme);
  };

  function find(transactions, scheme, config, limit) {
    const steps = scheme.transactions.map((h) => h.tx).sort((a, b) => a.time - b.time),
      last = steps[steps.length - 1].time;
    const started = Date.now(),
      passed = new Set();
    for (let i = 0; i < steps.length; i++) {
      const now = steps[i].time;
      passed.add(steps[i].id);
      if (steps[i + 1]?.time === now) continue;
      const known = Trace.scoreAll(
        transactions.filter((t) => t.time <= now),
        config
      );
      if (known.transactions.some((t) => passed.has(t.id) && t.level === 'high')) {
        const by = known.schemes.find((s) => !s.slow && s.transactions.some((h) => passed.has(h.tx.id)));
        return describe(i + 1, steps.length, last - now, by && by.type !== scheme.type ? by.title : '');
      }
      if (Date.now() - started > limit) return null;
    }
    return null;
  }

  function describe(step, steps, left, as) {
    const text = left
      ? `Если считать только по уже прошедшим операциям, высокий риск появился бы на шаге ${step} из ${steps}${as ? ` как «${as}»` : ''}. До последнего перевода оставалось ${Trace.helpers.duration(left).replace(/\.$/, '')}.`
      : 'Если считать только по уже прошедшим операциям, высокий риск появился бы лишь на последнем шаге. Заранее программа эту схему не увидела бы.';
    return { step, steps, left, text };
  }
})((globalThis.Trace ??= {}));
