// Поиск схем. Каждая функция возвращает список схем одного вида:
// { type, title, summary, amount, transactions: [{ tx, points, text }], accounts: [{ id, points, role }] }
(function (Trace) {
  const { money, clock, hour, plural, duration, buildIndex } = Trace.helpers;
  const HOUR = 3600000;
  const sum = (list) => list.reduce((a, tx) => a + tx.amount, 0);
  const unique = (list) => [...new Set(list)];

  // Деньги идут по цепочке счетов, на каждом задерживаются меньше часа и почти не уменьшаются.
  function findChains(index, cfg) {
    const follows = (a, b) => b.time > a.time && b.time - a.time <= cfg.maxGap && b.amount <= a.amount && b.amount >= a.amount * cfg.keep;
    const longest = (path) => {
      const last = path[path.length - 1];
      const visited = new Set([path[0].from, ...path.map((t) => t.to)]);
      let best = path;
      if (path.length >= 12) return best;
      for (const next of index.sentBetween(last.to, last.time, last.time + cfg.maxGap)) {
        if (!follows(last, next) || visited.has(next.to)) continue;
        const candidate = longest([...path, next]);
        if (candidate.length > best.length) best = candidate;
      }
      return best;
    };
    const used = new Set(), found = [];
    for (const tx of index.sorted) {
      if (used.has(tx.id) || tx.amount < cfg.minAmount) continue;
      const path = longest([tx]);
      if (path.length < cfg.minHops) continue;
      path.forEach((t) => used.add(t.id));
      const accounts = [path[0].from, ...path.map((t) => t.to)];
      const time = duration(path[path.length - 1].time - path[0].time);
      found.push({
        type: 'chain', title: 'Цепочка посредников', amount: path[0].amount,
        summary: `${money(path[0].amount)} прошли через ${accounts.length} ${plural(accounts.length, 'счёт', 'счёта', 'счетов')} за ${time}: ${accounts.join(' → ')}.`,
        transactions: path.map((t, i) => ({
          tx: t, points: cfg.points,
          text: i === 0
            ? `начало цепочки посредников: деньги ушли дальше через ${duration(path[1].time - t.time)}`
            : `шаг ${i + 1} из ${path.length} в цепочке: деньги пришли и через ${duration(t.time - path[i - 1].time)} ушли дальше`,
        })),
        accounts: accounts.map((id, i) => {
          if (i === 0) return { id, points: 50, role: 'с этого счёта началась цепочка, возможно, владелец пострадал' };
          if (i === accounts.length - 1) return { id, points: 78, role: 'на этом счёте цепочка закончилась' };
          return { id, points: 88, role: `посредник: получил ${money(path[i - 1].amount)} и через ${duration(path[i].time - path[i - 1].time)} отправил ${money(path[i].amount)}` };
        }),
      });
    }
    return found;
  }

  // Один счёт раздал деньги нескольким, а они собрали их на другом счёте.
  function findScatters(index, cfg) {
    const found = [], used = new Set();
    for (const collector of index.receivers) {
      const groups = new Map();
      for (const second of index.received(collector)) {
        if (second.amount < cfg.minAmount) continue;
        const first = index.receivedBetween(second.from, second.time - cfg.maxGap, second.time)
          .find((t) => t.from !== collector && t.time < second.time && second.amount <= t.amount && second.amount >= t.amount * cfg.keep);
        if (!first) continue;
        if (!groups.has(first.from)) groups.set(first.from, new Map());
        const pairs = groups.get(first.from);
        if (!pairs.has(second.from)) pairs.set(second.from, [first, second]);
      }
      for (const [source, map] of groups) {
        const all = [...map.values()].sort((a, b) => a[0].time - b[0].time);
        const pairs = all.filter((p) => p[1].time - all[0][0].time <= cfg.maxGap);
        if (pairs.length < cfg.minMiddle || pairs.some((p) => used.has(p[0].id))) continue;
        const firsts = pairs.map((p) => p[0]), seconds = pairs.map((p) => p[1]);
        [...firsts, ...seconds].forEach((t) => used.add(t.id));
        const start = firsts[0].time, total = sum(firsts);
        const origin = index.receivedBetween(source, start - cfg.maxGap, start).filter((t) => t.time < start && t.amount >= total * 0.95).pop();
        found.push({
          type: 'scatter', title: 'Раздали и собрали', amount: total,
          summary: `${source} раздал ${money(total)} на ${pairs.length} ${plural(pairs.length, 'счёт', 'счёта', 'счетов')}, и они перевели ${money(sum(seconds))} на ${collector}.`,
          transactions: [
            ...(origin ? [{ tx: origin, points: cfg.points, text: `деньги пришли и через ${duration(start - origin.time)} были разделены между счетами` }] : []),
            ...firsts.map((t) => ({ tx: t, points: cfg.points, text: `сумму разделили на ${pairs.length} ${plural(pairs.length, 'часть', 'части', 'частей')}, и все они сошлись на ${collector}` })),
            ...seconds.map((t) => ({ tx: t, points: cfg.points, text: `часть разделённой суммы собрана на ${collector}` })),
          ],
          accounts: [
            ...(origin ? [{ id: origin.from, points: 50, role: 'отсюда пришли деньги, которые потом разделили' }] : []),
            { id: source, points: 88, role: `разделил ${money(total)} между ${pairs.length} счетами` },
            ...pairs.map(([a, b]) => ({ id: b.from, points: 85, role: `посредник: получил ${money(a.amount)} и передал ${money(b.amount)}` })),
            { id: collector, points: 88, role: `собрал ${money(sum(seconds))} от ${pairs.length} посредников` },
          ],
        });
      }
    }
    return found;
  }

  // Свой признак: деньги прошли по кругу и вернулись на исходный счёт.
  function findLoops(index, cfg) {
    const found = [], used = new Set();
    const search = (path) => {
      const last = path[path.length - 1];
      for (const next of index.sentBetween(last.to, last.time, last.time + cfg.maxGap)) {
        if (used.has(next.id) || next.time <= last.time || next.amount > last.amount || next.amount < last.amount * cfg.keep) continue;
        if (next.to === path[0].from) { if (path.length + 1 >= cfg.minHops) return [...path, next]; continue; }
        if (path.length + 1 >= cfg.maxHops || path.some((t) => t.from === next.to || t.to === next.to)) continue;
        const result = search([...path, next]);
        if (result) return result;
      }
      return null;
    };
    for (const tx of index.sorted) {
      if (used.has(tx.id) || tx.amount < cfg.minAmount || tx.from === tx.to) continue;
      const path = search([tx]);
      if (!path) continue;
      path.forEach((t) => used.add(t.id));
      const last = path[path.length - 1], time = duration(last.time - tx.time);
      const back = Math.round((last.amount / tx.amount) * 100);
      found.push({
        type: 'loop', title: 'Деньги по кругу', amount: tx.amount,
        summary: `${money(tx.amount)} за ${time} прошли круг и вернулись на ${tx.from} (${back}% суммы).`,
        transactions: path.map((t, i) => ({ tx: t, points: cfg.points, text: `шаг ${i + 1} из ${path.length} в круге: деньги вернулись на ${tx.from} через ${time}` })),
        accounts: path.map((t, i) => ({ id: t.from, points: i === 0 ? 80 : 76, role: i === 0 ? `отправил ${money(tx.amount)} и получил обратно ${money(last.amount)}` : 'участник круга, по которому деньги вернулись к отправителю' })),
      });
    }
    return found;
  }

  // Много разных людей перевели на один счёт, затем почти всё ушло одной операцией.
  function findCollectors(index, cfg) {
    const found = [], used = new Set();
    for (const acc of index.receivers) {
      for (const out of index.sent(acc)) {
        const incoming = index.receivedBetween(acc, out.time - cfg.window, out.time).filter((t) => t.time < out.time && !used.has(t.id));
        const senders = unique(incoming.map((t) => t.from)), total = sum(incoming);
        if (senders.length < cfg.minSenders || out.amount < total * cfg.keep || out.amount > total * 1.05) continue;
        incoming.forEach((t) => used.add(t.id));
        found.push({
          type: 'collector', title: 'Сборщик переводов', amount: total,
          summary: `${acc} собрал ${money(total)} от ${senders.length} разных людей, затем отправил ${money(out.amount)} на ${out.to}.`,
          transactions: [
            ...incoming.map((t) => ({ tx: t, points: cfg.points, text: `один из ${incoming.length} переводов от разных людей на ${acc}, затем почти все деньги ушли дальше` })),
            { tx: out, points: cfg.cashOutPoints, text: `вывод ${Math.round((out.amount / total) * 100)}% денег, собранных от ${senders.length} разных людей` },
          ],
          accounts: [
            ...senders.map((id) => ({ id, points: 42, role: `перевёл деньги на счёт-сборщик ${acc}, возможно, пострадал` })),
            { id: acc, points: 90, role: `собрал ${money(total)} от ${senders.length} людей и сразу вывел` },
            { id: out.to, points: 74, role: `получил собранные деньги: ${money(out.amount)}` },
          ],
        });
      }
    }
    return found;
  }

  // Несколько переводов за день чуть ниже круглой суммы.
  function findSplitting(index, cfg) {
    const found = [];
    for (const acc of index.senders) {
      for (const limit of cfg.limits) {
        const near = index.sent(acc).filter((t) => t.amount < limit && t.amount >= limit * cfg.near);
        for (let i = 0; i < near.length;) {
          const group = near.filter((t, j) => j >= i && t.time - near[i].time <= cfg.window);
          if (group.length < cfg.minCount) { i++; continue; }
          i += group.length;
          const receivers = unique(group.map((t) => t.to));
          found.push({
            type: 'splitting', title: 'Дробление суммы', amount: sum(group),
            summary: `${acc} отправил ${group.length} ${plural(group.length, 'перевод', 'перевода', 'переводов')} чуть меньше ${money(limit)}, всего ${money(sum(group))}.`,
            transactions: group.map((t, k) => ({ tx: t, points: cfg.points, text: `перевод ${k + 1} из ${group.length} за день чуть ниже ${money(limit)}` })),
            accounts: [
              { id: acc, points: 78, role: `разбил ${money(sum(group))} на части чуть ниже ${money(limit)}` },
              ...receivers.map((id) => ({ id, points: 72, role: `получил сумму, разбитую на части чуть ниже ${money(limit)}` })),
            ],
          });
        }
      }
    }
    return found;
  }

  // Серия ночных переводов разным людям за несколько минут.
  function findNightBursts(index, cfg) {
    const found = [];
    for (const acc of index.senders) {
      const night = index.sent(acc).filter((t) => hour(t.time) < cfg.untilHour);
      for (let i = 0; i < night.length;) {
        const group = night.filter((t, j) => j >= i && t.time - night[i].time <= cfg.window);
        const receivers = unique(group.map((t) => t.to));
        if (group.length < cfg.minCount || receivers.length < cfg.minCount) { i++; continue; }
        i += group.length;
        const time = duration(group[group.length - 1].time - group[0].time);
        found.push({
          type: 'nightBurst', title: 'Ночная серия', amount: sum(group),
          summary: `${acc} ночью, с ${clock(group[0].time)}, отправил ${money(sum(group))} на ${receivers.length} разных счетов за ${time}.`,
          transactions: group.map((t, k) => ({ tx: t, points: cfg.points, text: `перевод в ${clock(t.time)} ночи, ${k + 1} из ${group.length} за ${time} разным людям` })),
          accounts: [
            { id: acc, points: 78, role: `${group.length} ночных переводов за ${time}, возможно, доступ к счёту украден` },
            ...receivers.map((id) => ({ id, points: 40, role: `получил ночной перевод из серии от ${acc}` })),
          ],
        });
      }
    }
    return found;
  }

  const CITIES = {
    'актобе': [50.28, 57.17], 'астана': [51.13, 71.43], 'алматы': [43.24, 76.89], 'караганда': [49.8, 73.1],
    'атырау': [47.11, 51.92], 'шымкент': [42.34, 69.59], 'уральск': [51.23, 51.37], 'актау': [43.65, 51.16],
    'костанай': [53.21, 63.63], 'павлодар': [52.29, 76.97], 'тараз': [42.9, 71.37], 'кызылорда': [44.85, 65.51],
  };
  function distance(a, b) {
    const p = CITIES[a.toLowerCase()], q = CITIES[b.toLowerCase()];
    if (!p || !q) return null;
    const rad = (d) => (d * Math.PI) / 180;
    const h = Math.sin(rad(q[0] - p[0]) / 2) ** 2 + Math.cos(rad(p[0])) * Math.cos(rad(q[0])) * Math.sin(rad(q[1] - p[1]) / 2) ** 2;
    return Math.round(2 * 6371 * Math.asin(Math.sqrt(h)));
  }

  // Свой признак: одной картой заплатили в двух городах быстрее, чем можно доехать или долететь.
  function findCardJumps(index, cfg) {
    const found = [];
    for (const acc of index.senders) {
      const card = index.sent(acc).filter((t) => (t.channel === 'card' || t.channel === 'atm') && t.city);
      for (let i = 1; i < card.length; i++) {
        const a = card[i - 1], b = card[i];
        if (a.city.toLowerCase() === b.city.toLowerCase()) continue;
        const km = distance(a.city, b.city), gap = b.time - a.time;
        const impossible = km === null ? gap <= cfg.unknownGap : gap / HOUR < Math.min(km / cfg.carSpeed, cfg.airportHours + km / cfg.planeSpeed);
        if (!impossible) continue;
        const way = km === null ? '' : `, между ними ${Trace.helpers.number.format(km)} км`;
        found.push({
          type: 'cardJump', title: 'Карта в двух городах', amount: b.amount,
          summary: `Картой ${acc} заплатили в городе ${a.city}, а через ${duration(gap)} в городе ${b.city}${way}.`,
          transactions: [
            { tx: a, points: 45, text: `через ${duration(gap)} той же картой заплатили в другом городе: ${b.city}` },
            { tx: b, points: cfg.points, text: `карта «переместилась»: ${a.city} → ${b.city} за ${duration(gap)}${way}` },
          ],
          accounts: [{ id: acc, points: 72, role: `карта сработала в двух городах за ${duration(gap)}, возможно, её данные украдены` }],
        });
      }
    }
    return found;
  }

  Trace.findSchemes = function (transactions, config = Trace.config) {
    const index = buildIndex(transactions), c = config.schemes;
    const all = [
      ...findChains(index, c.chain), ...findScatters(index, c.scatter), ...findLoops(index, c.loop),
      ...findCollectors(index, c.collector), ...findSplitting(index, c.splitting),
      ...findNightBursts(index, c.nightBurst), ...findCardJumps(index, c.cardJump),
    ];
    return all.map((s, i) => ({ id: `S${i + 1}`, ...s }));
  };
})((globalThis.Trace ??= {}));
