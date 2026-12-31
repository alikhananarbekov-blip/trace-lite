// Одиночные признаки одной операции. Возвращают [{ points, text, code, value }].
(function (Trace) {
  const { money, number, clock, hour, plural, duration, buildIndex } = Trace.helpers;

  // Обычная сумма счёта: медиана остальных его операций.
  function usualAmount(sortedAmounts, amount) {
    const rest = [...sortedAmounts];
    rest.splice(rest.indexOf(amount), 1);
    const mid = rest.length >> 1;
    return rest.length % 2 ? rest[mid] : (rest[mid - 1] + rest[mid]) / 2;
  }

  Trace.findSignals = function (transactions, config = Trace.config) {
    const index = buildIndex(transactions),
      c = config.signals,
      pay = config.calming.payroll;
    const allAmounts = transactions.map((t) => t.amount).sort((a, b) => a - b);
    const common = allAmounts[allAmounts.length >> 1]; // обычная сумма по всему файлу
    const result = new Map(),
      payers = new Map();
    const payersOf = (id) =>
      payers.get(id) ?? payers.set(id, new Set(index.received(id).map((t) => t.from)).size).get(id);
    const met = (a, b, time) => index.sent(a).some((t) => t.to === b && t.time < time);

    for (const acc of index.senders) {
      const sent = index.sent(acc),
        amounts = sent.map((t) => t.amount).sort((a, b) => a - b);
      const knownReceivers = new Set();
      sent.forEach((tx) => {
        const list = [],
          add = (points, text, code, value) => list.push({ points, text, code, value });

        const hasHistory = sent.length > c.amount.minHistory;
        const usual = hasHistory ? usualAmount(amounts, tx.amount) : common;
        const times = tx.amount / usual;
        if (tx.amount >= c.amount.min) {
          const step = hasHistory && c.amount.steps.find(([min]) => times >= min);
          if (step) {
            add(
              step[1],
              `сумма в ${number.format(Math.round(times))} ${plural(Math.round(times), 'раз', 'раза', 'раз')} выше обычной для счёта (${money(usual)})`,
              'amount',
              Math.round(times)
            );
          } else if (!hasHistory && times >= c.amount.noHistoryTimes)
            add(
              c.amount.noHistoryPoints,
              `сумма в ${number.format(Math.round(times))} ${plural(Math.round(times), 'раз', 'раза', 'раз')} выше обычной по файлу (${money(usual)}), а своей истории у счёта почти нет`,
              'noHistory'
            );
        }

        const source =
          tx.amount >= c.transit.minAmount &&
          index
            .receivedBetween(acc, tx.time - c.transit.maxGap, tx.time)
            .filter((t) => t.time < tx.time && tx.amount <= t.amount && tx.amount >= t.amount * c.transit.keep)
            .pop();
        if (source) {
          add(
            c.transit.points,
            `деньги пришли от ${source.from} и через ${duration(tx.time - source.time)} почти полностью ушли дальше`,
            'transit'
          );
        }

        const { window } = c.dayBurst;
        const near = index.sentBetween(acc, tx.time - window, tx.time + window);
        const inBurst = near.some(
          (start) =>
            start.time <= tx.time &&
            tx.time - start.time <= window &&
            near.filter((t) => t.time >= start.time && t.time - start.time <= window).length >= c.dayBurst.minCount
        );
        if (inBurst)
          add(
            c.dayBurst.points,
            `серия переводов: не меньше ${c.dayBurst.minCount} за ${duration(window)}`,
            'dayBurst'
          );

        if (hour(tx.time) < c.night.untilHour) add(c.night.points, `операция в ${clock(tx.time)} ночи`, 'night');
        if (
          times >= c.newReceiver.timesUsual &&
          tx.amount >= c.amount.min &&
          knownReceivers.size &&
          !knownReceivers.has(tx.to)
        )
          add(c.newReceiver.points, 'новый получатель', 'newReceiver');
        const big = c.bigStranger;
        if (
          hasHistory &&
          !inBurst &&
          tx.channel !== 'card' &&
          tx.amount >= big.minAmount &&
          times >= big.times &&
          payersOf(tx.to) < big.popular &&
          !met(acc, tx.to, tx.time) &&
          !met(tx.to, acc, tx.time)
        )
          add(
            big.points,
            `крупная сумма ушла на незнакомый счёт, которому всего ${plural(payersOf(tx.to), 'платил', 'платили', 'платили')} ${payersOf(tx.to)} ${plural(payersOf(tx.to), 'счёт', 'счёта', 'счетов')}`,
            'bigStranger'
          );
        if (tx.age !== null && tx.age < c.youngAccount.days && tx.amount >= c.youngAccount.minAmount) {
          add(c.youngAccount.points, `счёту всего ${tx.age} дн., а сумма крупная`, 'youngAccount');
        }

        const h = hour(tx.time);
        if (inBurst && h >= pay.fromHour && h < pay.toHour && (tx.age ?? 0) >= pay.minAge) {
          const receivers = new Set(
            index.sentBetween(acc, tx.time - pay.window, tx.time + pay.window).map((t) => t.to)
          );
          if (receivers.size >= pay.minReceivers) {
            add(
              pay.points,
              'похоже на массовые выплаты, например зарплату: рабочее время, старый счёт, много получателей',
              'payroll'
            );
          }
        }
        knownReceivers.add(tx.to);
        result.set(tx.id, list);
      });
    }
    return result;
  };
})((globalThis.Trace ??= {}));
