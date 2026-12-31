// Что изменило бы оценку: меняем в файле один факт и считаем заново по тем же правилам.
// Аналитик видит, на чём держится подозрение и что проверить первым.
(function (Trace) {
  const DAY = 24 * 3600000;
  const MAX_OPERATIONS = 10000; // в файлах крупнее пересчёт заметно тормозит страницу

  // Правка: какие поля поменять у каких операций и какие операции добавить.
  const edit = (list, patch) => ({ edits: new Map(list.map((tx, i) => [tx.id, patch(tx, i)])), added: [] });
  const wait = (list, days) => edit(list, (tx, i) => ({ time: tx.time + i * days * DAY }));
  const scale = (list, part) => edit(list, (tx, i) => ({ amount: Math.round(tx.amount * part(i)) }));
  const apart = (list) => edit(list, (tx, i) => ({ to: `${tx.to}, другой ${i + 1}` }));
  const earlier = (list, days, amount) => ({
    edits: new Map(),
    added: list.map((tx, i) => ({ ...tx, id: `раньше ${i + 1}`, time: tx.time - days * DAY, amount: amount(tx) }))
  });
  const middleAmount = (all) => all.map((tx) => tx.amount).sort((a, b) => a - b)[all.length >> 1];
  const lastRole = (scheme) => scheme.accounts[scheme.accounts.length - 1].id;

  // Первый счёт схемы и всё, что его получатели сделали с деньгами потом.
  const split = (list) => ({
    first: list.filter((tx) => tx.from === list[0].from),
    next: list.filter((tx) => tx.from !== list[0].from)
  });
  const hub = (scheme) => scheme.accounts.reduce((a, b) => (b.points > a.points ? b : a)).id;

  // Долгая схема и так ждёт днями, поэтому для неё пауза больше.
  const longer = (list, scheme) =>
    scheme.slow
      ? ['деньги лежали на каждом счёте по неделе', wait(list, 7)]
      : ['деньги лежали на каждом счёте по два дня', wait(list, 2)];

  // Для каждого вида схемы: один факт, без которого картина выглядела бы иначе.
  const FACTS = {
    chain: (list, scheme) => [
      longer(list, scheme),
      ['каждый посредник оставлял себе половину', scale(list, (i) => 0.5 ** i)]
    ],
    scatter: (list, scheme) => {
      const collected = list.filter((tx) => tx.to === lastRole(scheme));
      return [
        ['посредники ждали неделю, прежде чем передать деньги', edit(collected, (tx) => ({ time: tx.time + 7 * DAY }))],
        ['каждый посредник передал только половину', scale(collected, () => 0.5)]
      ];
    },
    loop: (list, scheme) => [
      longer(list, scheme),
      ['каждый участник круга оставлял себе половину', scale(list, (i) => 0.5 ** i)]
    ],
    collector: (list, scheme) => {
      const outs = list.filter((tx) => list.some((t) => t.to === tx.from)),
        incoming = list.filter((tx) => !outs.includes(tx));
      const stayed = ['почти все деньги остались на счёте', scale(outs, () => 0.1)];
      if (scheme.fresh) return [stayed, ['счёт открыли год назад', edit(outs, (tx) => ({ age: tx.age + 365 }))]];
      return [
        stayed,
        ['эти люди платили сюда и раньше', earlier(incoming, 20, (tx) => tx.amount)]
      ];
    },
    // Шесть похожих сумм подозрительны и вдали от порога, поэтому при длинной серии суммы делаем разными.
    splitting: (list, scheme) => [
      ['переводы шли раз в неделю', wait(list, 7)],
      scheme.series
        ? ['суммы отличались в несколько раз', scale(list, (i) => (i % 2 ? 0.2 : 1))]
        : list.length < Trace.config.schemes.splitting.series.minCount
          ? ['суммы были заметно меньше порога', scale(list, () => 0.8)]
          : ['суммы были разными и заметно меньше порога', scale(list, (i) => (i % 2 ? 0.4 : 0.8))]
    ],
    nightBurst: (list) => [
      ['это было днём', edit(list, (tx) => ({ time: tx.time + DAY / 2 }))],
      ['переводы шли раз в день', wait(list, 1)]
    ],
    cardJump: (list) => [
      ['вторая оплата была через сутки', edit(list.slice(1), (tx) => ({ time: tx.time + DAY }))],
      ['обе оплаты были в одном городе', edit(list.slice(1), () => ({ city: list[0].city }))]
    ],
    stranger: (list, scheme, all) => [
      ['отправитель и раньше платил этому получателю', earlier(list, 20, (tx) => Math.round(tx.amount / 20))],
      [
        `сумма была обычной для этого файла, ${Trace.helpers.money(middleAmount(all))}`,
        edit(list, () => ({ amount: middleAmount(all) }))
      ]
    ],
    spread: (list) => [
      ['отправитель и раньше платил этим людям', earlier(list, 20, (tx) => Math.round(tx.amount / 20))],
      ['каждая сумма была в десять раз меньше', scale(list, () => 0.1)]
    ],
    safeAccount: (list) => {
      const { first, next } = split(list);
      return [
        ['отправитель и раньше платил этому получателю', earlier(first.slice(0, 1), 20, (tx) => Math.round(tx.amount / 20))],
        ['получатель оставил деньги у себя', scale(next, () => 0.1)]
      ];
    },
    drain: (list) => {
      const { first } = split(list);
      return [
        ['переводы шли раз в день', wait(first, 1)],
        ['владелец и раньше платил этим людям', earlier(first, 20, (tx) => Math.round(tx.amount / 20))]
      ];
    },
    probes: (list) => {
      const { maxAmount } = Trace.config.schemes.probes;
      const big = list.filter((tx) => tx.amount > maxAmount),
        small = list.filter((tx) => !big.includes(tx));
      return [
        ['крупная сумма ушла через сутки', edit(big, (tx) => ({ time: tx.time + DAY }))],
        ['мелкие суммы были обычными покупками', scale(small, () => 10)]
      ];
    },
    relay: (list, scheme) => {
      const outs = list.filter((tx) => tx.from === hub(scheme));
      return [
        ['деньги лежали на счёте по два дня', edit(outs, (tx) => ({ time: tx.time + 2 * DAY }))],
        ['почти все деньги остались на счёте', scale(outs, () => 0.1)]
      ];
    },
    pyramid: (list, scheme) => {
      const outs = list.filter((tx) => tx.from === hub(scheme)),
        put = list.filter((tx) => !outs.includes(tx));
      return [
        ['выплаты ушли другим людям, а не вкладчикам', apart(outs)],
        ['взносы были в десять раз меньше', scale(put, () => 0.1)]
      ];
    },
    pingPong: (list) => [
      ['переводы шли раз в неделю', wait(list, 7)],
      ['суммы отличались в несколько раз', scale(list, (i) => (i % 2 ? 0.2 : 1))]
    ],
    network: (list, scheme) => {
      const passed = list.filter((tx) => scheme.columns[2].includes(tx.to));
      return [
        ['посредники держали деньги по два дня', edit(passed, (tx) => ({ time: tx.time + 2 * DAY }))],
        ['посредники платили разным людям', apart(passed)]
      ];
    },
    piling: (list) => {
      const outs = list.filter((tx) => tx.from !== list[0].from),
        put = list.filter((tx) => !outs.includes(tx));
      return [
        ['почти все деньги остались на счёте', scale(outs, () => 0.1)],
        ['взносы отличались в несколько раз', scale(put, (i) => (i % 2 ? 0.2 : 1))]
      ];
    }
  };

  function change(transactions, { edits, added }) {
    const changed = transactions.map((tx) => (edits.has(tx.id) ? { ...tx, ...edits.get(tx.id) } : tx));
    return [...changed, ...added];
  }

  // Схема, из-за которой риск операции остался бы высоким и после правки.
  function reasonLeft(schemes, id, config) {
    const strong = (h) => h.tx.id === id && !h.medium && h.points >= config.levels.high;
    return schemes.find((s) => !s.slow && s.transactions.some(strong))?.title ?? '';
  }

  // Для каждого факта: новая оценка операции txId и сколько операций схемы осталось бы с высоким риском.
  Trace.whatIf = function (transactions, scheme, txId, config = Trace.config) {
    if (transactions.length > MAX_OPERATIONS) return [];
    const list = scheme.transactions.map((h) => h.tx).sort((a, b) => a.time - b.time);
    const ids = new Set(list.map((tx) => tx.id));
    return FACTS[scheme.type](list, scheme, transactions).map(([text, changes]) => {
      const result = Trace.scoreAll(change(transactions, changes), config);
      const scored = result.transactions.filter((tx) => ids.has(tx.id));
      const { id, score, level } = scored.find((tx) => tx.id === txId) ?? scored[0];
      const left = level === 'high' ? reasonLeft(result.schemes, id, config) : '';
      return { text, score, level, left, high: scored.filter((tx) => tx.level === 'high').length };
    });
  };
})((globalThis.Trace ??= {}));
