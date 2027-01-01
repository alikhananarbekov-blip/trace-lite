// Возврат: кто мог пострадать, где его деньги в каждую минуту и сколько из них ещё можно вернуть. На оценку не влияет.
// Баланса счёта в файле нет, поэтому это предположение. Считаем двумя способами: последние деньги уходят первыми
// (last) или каждый перевод забирает поровну от всех пришедших денег (share).
(function (Trace) {
  const sum = (list) => list.reduce((a, t) => a + t.amount, 0);

  // Чьи деньги попали в схему. В круге деньги вернулись, покупку картой в другом городе догонять негде,
  // а при дроблении владелец чаще всего отправляет деньги сам.
  const PAID = {
    chain: (list) => [list[0]],
    scatter: (list) => list.filter((t) => t.from === list[0].from),
    stranger: (list) => list,
    safeAccount: (list) => list.filter((t) => t.from === list[0].from),
    drain: (list) => list.filter((t) => t.from === list[0].from),
    nightBurst: (list) => list.filter((t) => t.from === list[0].from),
    collector: paidIn,
    relay: paidIn,
    pyramid: paidIn,
    piling: paidIn,
    network: paidIn
  };
  // Деньги внесли те, кому в этой схеме никто не платил.
  function paidIn(list) {
    const got = new Set(list.map((t) => t.to));
    return list.filter((t) => !got.has(t.from));
  }

  // Переводы возможных пострадавших.
  function paidBy(scheme) {
    const list = scheme.transactions.map((h) => h.tx).sort((a, b) => a.time - b.time);
    return [...(PAID[scheme.type]?.(list) ?? [])];
  }

  const known = new WeakMap();
  const all = (result) => known.get(result) ?? known.set(result, cases(result)).get(result);

  // Дела, где есть кому возвращать. Берём только схемы с высоким риском: сбор на подарок с обманом не путаем. Один перевод попадает только в одно дело. Если разные люди заплатили на один
  // и тот же счёт, это общее дело: они могут не знать друг о друге.
  function cases(result) {
    // Счёт, который в другой схеме передаёт чужие деньги, своих там не терял.
    const middlemen = new Map(),
      high = new Set(result.transactions.filter((t) => t.level === 'high').map((t) => t.id)),
      schemes = result.schemes.filter((s) => s.transactions.some((h) => high.has(h.tx.id)));
    for (const s of schemes) {
      const paid = new Set(paidBy(s).map((t) => t.id));
      if (!paid.size) continue;
      for (const { tx } of s.transactions) if (!paid.has(tx.id) && !middlemen.has(tx.from)) middlemen.set(tx.from, tx.time);
    }
    const taken = new Set(),
      found = [],
      byAccount = new Map();
    for (const s of [...schemes].sort((a, b) => b.transactions.length - a.transactions.length)) {
      const paid = paidBy(s).filter((t) => !taken.has(t.id) && !(middlemen.get(t.from) <= t.time));
      if (!paid.length) continue;
      paid.forEach((t) => taken.add(t.id));
      const one = { schemes: [s], paid };
      for (const id of new Set(paid.map((t) => t.to))) {
        const known = byAccount.get(id);
        if (known && known !== one) {
          one.schemes.push(...known.schemes);
          one.paid.push(...known.paid);
          for (const [k, v] of byAccount) if (v === known) byAccount.set(k, one);
          found.splice(found.indexOf(known), 1);
        }
        byAccount.set(id, one);
      }
      found.push(one);
    }
    return own(result, found.map((x) => build(result, x))).sort((a, b) => b.total - a.total);
  }

  // Отправитель получил деньги из другого дела и отдал дальше почти их все: он их передал, а не потерял.
  // Такой перевод остаётся только в том деле, откуда деньги пришли.
  function own(result, list) {
    const passed = new Set(),
      { share } = Trace.config.refund;
    for (const c of [...list].sort((a, b) => a.start - b.start)) {
      if (c.paid.every((t) => passed.has(t.id))) continue;
      const got = new Map();
      for (const e of c.flow) {
        if (!e.paid && e.amount >= e.tx.amount * share && e.amount >= got.get(e.tx.from) * share) passed.add(e.tx.id);
        got.set(e.tx.to, (got.get(e.tx.to) ?? 0) + e.amount);
      }
    }
    return list
      .map((c) => {
        const paid = c.paid.filter((t) => !passed.has(t.id));
        return paid.length === c.paid.length ? c : paid.length ? build(result, { schemes: c.schemes, paid }) : null;
      })
      .filter(Boolean);
  }

  // Итог по всему файлу считаем одним проходом, чтобы одни и те же деньги не попали в сумму дважды.
  const totals = new WeakMap();
  function overall(result) {
    if (totals.has(result)) return totals.get(result);
    const list = all(result),
      paid = list.flatMap((c) => c.paid).sort((a, b) => a.time - b.time),
      last = paid.length ? follow(result, paid).at(-1) : null,
      reach = last ? [...last.held.values()].reduce((a, v) => a + v, 0) : 0,
      lost = last ? last.cash + last.spent : 0;
    const total = {
      cases: list.length,
      people: new Set(paid.map((t) => t.from)).size,
      total: Math.round(reach + lost),
      reach: Math.round(reach),
      accounts: last?.held.size ?? 0
    };
    totals.set(result, total);
    return total;
  }

  function build(result, { schemes, paid }) {
    const people = new Map();
    paid.sort((a, b) => a.time - b.time);
    for (const t of paid) people.set(t.from, (people.get(t.from) ?? 0) + t.amount);
    return {
      id: paid[0].id,
      schemes,
      paid,
      people: [...people].map(([id, amount]) => ({ id, amount })).sort((a, b) => b.amount - a.amount),
      total: sum(paid),
      start: paid[0].time,
      flow: follow(result, paid)
    };
  }

  // Человек может пожаловаться на любой перевод, даже если программа в нём ничего не заметила.
  // Если этим переводом чужие деньги увели дальше, открываем дело, с которого они начались.
  function forTransfer(result, id) {
    const list = all(result),
      one = list.find((c) => c.paid.some((t) => t.id === id));
    if (one) return one;
    const tx = result.transactions.find((t) => t.id === id);
    if (!tx) return null;
    const schemes = result.schemes.filter((s) => s.transactions.some((h) => h.tx.id === id)),
      least = tx.amount * Trace.config.refund.share,
      passedOn = (c) => c.flow.some((e) => e.tx.id === id && e.amount >= least);
    return (schemes.length && list.find(passedOn)) || build(result, { schemes, paid: [tx] });
  }

  // Ведёт деньги переводов paid по файлу. Каждое событие хранит, сколько этих денег лежит на каждом счёте после него.
  const indexes = new WeakMap();
  function shops(result) {
    if (!indexes.has(result)) {
      const index = Trace.helpers.buildIndex(result.transactions);
      indexes.set(result, { sorted: index.sorted, shop: (id) => index.payersOf(id) >= Trace.config.refund.popular });
    }
    return indexes.get(result);
  }

  function follow(result, paid, method = 'last') {
    // Если отправитель один и деньги пришли к нему обратно, они вернулись. Если людей несколько, это могут быть чужие деньги.
    const payer = paid.every((t) => t.from === paid[0].from) ? paid[0].from : null;
    const { sorted, shop } = shops(result),
      seeds = new Set(paid.map((t) => t.id)),
      ends = new Set(paid.map((t) => t.to)),
      back = new Map(),
      purse = new Map(),
      events = [];
    let cash = 0,
      spent = 0;
    const held = (id) => (purse.get(id) ?? []).reduce((a, lot) => a + (lot.ours ? lot.left : 0), back.get(id) ?? 0);
    let from = 0,
      to = sorted.length;
    while (from < to) {
      const mid = (from + to) >> 1;
      if (sorted[mid].time < paid[0].time) from = mid + 1;
      else to = mid;
    }
    for (let i = from; i < sorted.length; i++) {
      const tx = sorted[i],
        ours = seeds.has(tx.id);
      let moved = purse.has(tx.from) ? take(purse.get(tx.from), tx.amount, method) : 0;
      if (ours) moved = tx.amount;
      if (moved < 1 && !purse.has(tx.to)) continue;
      const atm = tx.channel === 'atm',
        // Сам сборщик тоже получает деньги от многих, но это не магазин.
        bought = !atm && !ends.has(tx.to) && shop(tx.to),
        // Дальше это траты самого отправителя, за ними не следим.
        returned = !atm && !ours && moved >= 1 && tx.to === payer;
      if (returned) {
        back.set(tx.to, (back.get(tx.to) ?? 0) + moved);
        if (!purse.has(tx.to)) purse.set(tx.to, []);
        purse.get(tx.to).push({ left: tx.amount, ours: false });
      } else if (moved >= 1 && atm) cash += moved;
      else if (moved >= 1 && bought) spent += moved;
      else {
        if (!purse.has(tx.to)) purse.set(tx.to, []);
        if (moved >= 1) purse.get(tx.to).push({ left: moved, ours: true });
        if (tx.amount - moved >= 1) purse.get(tx.to).push({ left: tx.amount - moved, ours: false });
      }
      if (moved < 1) continue;
      events.push({
        tx,
        time: tx.time,
        amount: moved,
        paid: ours,
        kind: returned ? 'back' : atm ? 'cash' : bought ? 'spent' : 'moved',
        held: new Map([...purse.keys()].map((id) => [id, held(id)]).filter(([, v]) => v >= 1)),
        cash,
        spent
      });
    }
    return events;
  }

  // Сколько денег этого пути уходит с переводом. Меняет остатки.
  function take(lots, amount, method) {
    let need = amount,
      ours = 0;
    if (method === 'share') {
      const all = lots.reduce((a, l) => a + l.left, 0),
        part = all ? Math.min(1, amount / all) : 0;
      for (const l of lots) {
        if (l.ours) ours += l.left * part;
        l.left -= l.left * part;
      }
      return ours;
    }
    while (lots.length && need > 0) {
      const lot = lots[lots.length - 1],
        part = Math.min(need, lot.left);
      if (lot.ours) ours += part;
      lot.left -= part;
      need -= part;
      if (lot.left < 1) lots.pop();
    }
    return ours;
  }

  // Через сколько минут после первого перевода банк узнал о нём. Последний момент это конец файла.
  const MINUTES = [5, 15, 30, 45, 60, 90, 120, 180, 360, 720, 1440, 4320, 10080];
  function moments(result, one) {
    const { sorted } = shops(result),
      end = sorted[sorted.length - 1].time;
    const list = MINUTES.map((m) => ({ minutes: m, time: one.start + m * 60000 })).filter((m) => m.time < end);
    return [...list, { minutes: null, time: end }];
  }

  // Что видно в момент time: где лежат деньги, сколько уже не догнать и что по файлу случится дальше.
  function at(one, time) {
    const { flow } = one,
      later = flow.filter((e) => e.time > time && !e.paid),
      now = flow.filter((e) => e.time <= time).at(-1);
    const sent = one.paid.filter((t) => t.time <= time),
      unpaid = one.paid.filter((t) => t.time > time);
    const where = [...(now?.held ?? [])]
      .map(([id, amount]) => ({ id, amount: Math.round(amount), next: later.find((e) => e.tx.from === id) ?? null }))
      .sort((a, b) => b.amount - a.amount);
    return {
      time,
      sent: sum(sent),
      where,
      reach: sum(where),
      cash: Math.round(now?.cash ?? 0),
      spent: Math.round(now?.spent ?? 0),
      // Первая заметная потеря: наличные или покупки хотя бы на двадцатую часть денег.
      loss: later.find((e) => (e.kind === 'cash' || e.kind === 'spent') && e.amount >= one.total * 0.05) ?? null,
      later: { people: new Set(unpaid.map((t) => t.from)).size, amount: sum(unpaid) }
    };
  }

  // Делим то, что осталось, поровну по доле: каждый теряет одинаковый процент, кто бы ни заплатил первым.
  function split(people, left) {
    const total = people.reduce((a, p) => a + p.amount, 0);
    let rest = left;
    return people.map((p, i) => {
      const back = i === people.length - 1 ? rest : Math.round((left * p.amount) / total);
      rest -= back;
      return { ...p, back };
    });
  }

  // Какая доля отправленных денег ещё на счетах через столько минут после первого перевода. По всем делам сразу.
  function curve(list, minutes) {
    return minutes.map((m) => {
      const seen = list.map((c) => at(c, c.start + m * 60000)),
        sent = seen.reduce((a, x) => a + x.sent, 0);
      return { minutes: m, share: sent ? seen.reduce((a, x) => a + x.reach, 0) / sent : 0 };
    });
  }

  // Совпадает ли главный счёт, если считать другим способом.
  function agrees(result, one) {
    const top = (events) => [...(events.at(-1)?.held ?? [])].sort((a, b) => b[1] - a[1])[0];
    return top(one.flow)?.[0] === top(follow(result, one.paid, 'share'))?.[0];
  }

  Trace.refund = { all, overall, forTransfer, follow, moments, at, split, curve, agrees, paidBy };
})((globalThis.Trace ??= {}));
