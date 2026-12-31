// Схемы, где видно не только путь денег, но и как обманули владельца: уговорили перевести на «безопасный счёт»,
// проверили украденную карту мелкими суммами, собрали деньги под видом вклада. Вид результата такой же, как в schemes.js.
(function (Trace) {
  const { money, plural, duration, hour, passedOn } = Trace.helpers;
  const HOUR = 3600000;
  const sum = (list) => list.reduce((a, tx) => a + tx.amount, 0);
  const unique = (list) => [...new Set(list)];
  const middle = (list) => [...list].sort((a, b) => a - b)[list.length >> 1] ?? 0;
  const times = (n) => `${n} ${plural(n, 'перевод', 'перевода', 'переводов')}`;

  // Человек отправил незнакомому счёту сумму намного больше своей обычной, одним переводом или несколькими подряд,
  // а получатель за несколько часов отправил эти деньги дальше. Так уводят деньги на «безопасный счёт».
  function findSafeAccounts(index, used, cfg) {
    const found = [],
      common = middle(index.sorted.map((t) => t.amount));
    for (const acc of index.senders) {
      const sent = index.sent(acc),
        groups = new Map();
      for (const t of sent) {
        if (!groups.has(t.to)) groups.set(t.to, []);
        groups.get(t.to).push(t);
      }
      for (const [to, all] of groups) {
        const first = all[0];
        if (to === acc || index.met(to, acc, first.time) || index.payersOf(to) >= cfg.popular) continue;
        const series = all.filter((t) => t.time - first.time <= cfg.window),
          total = sum(series);
        if (total < cfg.minTotal || !index.sentBetween(to, first.time, series[series.length - 1].time + cfg.hold).length) continue;
        const own = sent.filter((t) => !series.includes(t)).map((t) => t.amount),
          usual = own.length >= cfg.minHistory ? middle(own) : Math.max(middle(own), common);
        if (total < usual * cfg.times) continue;
        const last = series[series.length - 1];
        const outs = index
          .sentBetween(to, first.time, last.time + cfg.hold)
          .filter((t) => t.time > first.time && t.to !== acc && t.to !== to && t.amount >= total * cfg.minPart);
        const income = sum(index.receivedBetween(to, first.time, last.time + cfg.hold));
        const away = sum(outs);
        if (!outs.length || away < total * cfg.keep || away > income * 1.05 || income > total * cfg.quiet) continue;
        if ([...series, ...outs].every((t) => used.has(t.id))) continue;
        // Один перевод через старый счёт бывает и у честных людей: вернули долг и сразу купили что-то нужное.
        const n = series.length,
          young = (outs[0].age ?? Infinity) <= cfg.young;
        if (n === 1 && (!young || away > total * 1.05)) continue;
        const wait = duration(outs[0].time - first.time),
          ratio = Math.round(total / usual),
          more = `в ${ratio} ${plural(ratio, 'раз', 'раза', 'раз')} больше обычной для счёта (${money(usual)})`;
        found.push({
          type: 'safeAccount',
          title: 'Перевод на «безопасный счёт»',
          amount: total,
          summary: `${acc} отправил ${money(total)} незнакомому счёту ${to}${n > 1 ? ` за ${times(n)}` : ''}, это ${more}. Через ${wait} деньги начали уходить дальше: ${money(away)}.`,
          transactions: [
            ...series.map((t, i) => ({
              tx: t,
              points: cfg.points,
              text: `${n > 1 ? `перевод ${i + 1} из ${n} незнакомому счёту, вместе ${money(total)}` : 'перевод незнакомому счёту'}, ${more}, и получатель почти сразу отправил деньги дальше`
            })),
            ...outs.map((t) => ({
              tx: t,
              points: cfg.points,
              text: `${Math.round((t.amount / total) * 100)}% денег, которые ${acc} отправил незнакомому счёту, ушли дальше через ${duration(t.time - first.time)}`
            }))
          ],
          accounts: [
            { id: acc, points: 45, role: `отправил незнакомому счёту сумму ${more}, возможно, владельца обманули` },
            { id: to, points: cfg.points, role: `получил ${money(total)} от незнакомого счёта и почти сразу отправил дальше` },
            ...unique(outs.map((t) => t.to)).map((id) => ({
              id,
              points: 60,
              role: `получил ${money(sum(outs.filter((t) => t.to === id)))}, которые прошли через ${to}`
            }))
          ]
        });
      }
    }
    return found;
  }

  // Со счёта за час уходит несколько крупных сумм людям, которым владелец раньше не платил. Днём так бывает и у честных,
  // поэтому нужен ещё один факт: это ночь, чужой город или получатели тоже сразу отправили деньги дальше.
  function findDrains(index, used, cfg, tooFast) {
    const found = [],
      common = middle(index.sorted.map((t) => t.amount)),
      usualNight = index.nightIsUsual({ ...cfg, usual: Trace.config.schemes.nightBurst.usual });
    for (const acc of index.senders) {
      if (index.isFirm(acc)) continue;
      const sent = index.sent(acc);
      const fresh = sent.filter(
        (t) =>
          t.to !== acc &&
          t.amount >= cfg.clash.minAmount &&
          !used.has(t.id) &&
          index.payersOf(t.to) < cfg.popular &&
          !index.met(t.to, acc, t.time)
      );
      for (let i = 0; i < fresh.length; i++) {
        let end = i;
        while (end < fresh.length && fresh[end].time - fresh[i].time <= cfg.window) end++;
        const near = fresh.slice(i, end),
          start = near[0].time;
        if (near.length < cfg.clash.minCount || sum(near) < cfg.clash.minTotal) continue;
        const inside = new Set(near),
          own = sent.filter((t) => !inside.has(t)),
          mine = middle(own.map((t) => t.amount)),
          usual = own.length >= cfg.minHistory ? mine : Math.max(mine, common);
        const big = near.filter((t) => t.amount >= usual * cfg.times && !index.met(acc, t.to, start));
        // Владелец платил в другом городе, пока с его счёта уходили эти деньги. Доехать за это время нельзя.
        const clash = own.find((t) => big.length && big.every((x) => tooFast(t, x)));
        const min = clash ? cfg.clash : cfg,
          list = big.filter((t) => t.amount >= min.minAmount);
        if (list.length < min.minCount || sum(list) < min.minTotal) continue;
        const night = !usualNight && list.every((t) => hour(t.time) >= cfg.fromHour || hour(t.time) < cfg.untilHour);
        const visits = (city) => own.filter((t) => t.city === city).length,
          home = unique(own.map((t) => t.city)).sort((a, b) => visits(b) - visits(a))[0],
          away = Boolean(home) && list.every((t) => t.city && t.city !== home);
        const to = unique(list.map((t) => t.to));
        const next = new Map(to.map((id) => [id, passedOn(index, id, list.filter((t) => t.to === id), cfg.after)])),
          onward = [...next.values()].flat(),
          moved = to.filter((id) => next.get(id).length).length >= to.length * cfg.passShare;
        // Старый счёт долго молчал, вдруг получил деньги от незнакомых людей и сразу их раздал.
        const before = index.receivedBetween(acc, start - cfg.woke.window, start),
          first = before[0]?.time ?? start,
          fileStart = index.sorted[0].time;
        // Пять и больше переводов в рабочее время это скорее зарплата или расчёт с поставщиками.
        const work = Trace.config.calming.payroll,
          pays = list.length >= cfg.woke.payouts && list.every((t) => hour(t.time) >= work.fromHour && hour(t.time) < work.toHour);
        const woke =
          !pays &&
          before.length > 0 &&
          (list[0].age ?? 0) >= cfg.woke.minAge &&
          first - fileStart >= cfg.woke.silence &&
          !index.sentBetween(acc, first - cfg.woke.silence, first).length &&
          !index.receivedBetween(acc, first - cfg.woke.silence, first - 1).length &&
          sum(list) >= sum(before) * cfg.after.keep;
        if (!night && !away && !moved && !clash && !woke) continue;
        const n = list.length,
          time = duration(list[n - 1].time - start),
          why = [
            night && 'это было ночью',
            clash
              ? `это было в городе ${list[0].city}, а владелец в то же время платил в городе ${clash.city}`
              : away && `это было в городе ${list[0].city}, где владелец обычно не бывает`,
            woke && `до этого счёт ${duration(first - fileStart < cfg.woke.silence * 2 ? cfg.woke.silence : first - fileStart)} молчал, а потом сразу раздал полученные деньги`,
            moved && 'получатели почти сразу отправили деньги дальше'
          ]
            .filter(Boolean)
            .join(', ');
        found.push({
          type: 'drain',
          title: 'Счёт опустошают',
          amount: sum(list),
          summary: `${acc} за ${time} отправил ${money(sum(list))} за ${times(n)} тем, кому раньше не платил: ${why}.`,
          transactions: [
            ...list.map((t, k) => ({
              tx: t,
              points: cfg.points,
              text: `крупный перевод ${k + 1} из ${n} за ${time} тем, кому раньше не платили: ${why}`
            })),
            ...onward.map((t) => ({
              tx: t,
              points: cfg.afterPoints,
              text: `${t.from} получил деньги с опустошённого счёта и через ${duration(t.time - list.find((x) => x.to === t.from).time)} отправил их дальше`
            }))
          ],
          accounts: [
            {
              id: acc,
              points: cfg.points,
              role: `за ${time} со счёта ушло ${money(sum(list))} незнакомым людям, возможно, доступ украден`
            },
            ...to.map((id) => ({
              id,
              points: next.get(id).length ? 72 : 50,
              role: `получил ${money(sum(list.filter((t) => t.to === id)))} с опустошённого счёта${next.get(id).length ? ' и сразу отправил дальше' : ''}`
            })),
            ...unique(onward.map((t) => t.to))
              .filter((id) => id !== acc && !to.includes(id))
              .map((id) => ({
                id,
                points: 60,
                role: `получил деньги с опустошённого счёта: ${money(sum(onward.filter((t) => t.to === id)))}`
              }))
          ]
        });
        i = fresh.indexOf(near[near.length - 1]);
      }
    }
    return found;
  }

  // Новый счёт собирает деньги от незнакомых людей и по частям, раз за разом, отправляет их одному и тому же получателю.
  // «Сборщик переводов» ждёт один большой вывод, а здесь выводов много. Так работают магазины-однодневки.
  function findFreshCollectors(index, used, cfg) {
    const found = [];
    for (const acc of index.receivers) {
      const sent = index.sent(acc);
      if (sent.length < cfg.minOuts || (sent[0].age ?? Infinity) > cfg.maxAge) continue;
      const income = index.received(acc).filter((t) => t.from !== acc),
        payers = unique(income.map((t) => t.from)),
        total = sum(income);
      if (payers.length < cfg.minSenders || total < cfg.minTotal) continue;
      const to = unique(sent.map((t) => t.to)).sort(
        (a, b) => sum(sent.filter((t) => t.to === b)) - sum(sent.filter((t) => t.to === a))
      );
      const main = to.slice(0, cfg.maxEnds),
        outs = sent.filter((t) => main.includes(t.to) && t.amount >= total * cfg.minPart);
      if (to.length > cfg.maxPeople) continue;
      if (outs.length < cfg.minOuts || sum(outs) < total * cfg.keep || sum(outs) > total * 1.05) continue;
      if (sum(outs) < sum(sent) * cfg.share) continue;
      const list = [...income.filter((t) => t.time < outs[outs.length - 1].time), ...outs].sort((a, b) => a.time - b.time);
      if (list.filter((t) => used.has(t.id)).length > list.length / 2) continue;
      const ends = unique(outs.map((t) => t.to)),
        n = payers.length,
        days = sent[0].age;
      found.push({
        type: 'collector',
        title: 'Сборщик переводов',
        fresh: true,
        amount: total,
        summary: `Новый счёт ${acc} собрал ${money(total)} от ${n} разных людей и за ${times(outs.length)} отправил ${money(sum(outs))} на ${ends.join(', ')}.`,
        transactions: list.map((t) => ({
          tx: t,
          points: cfg.points,
          text: outs.includes(t)
            ? `вывод денег, которые новый счёт собрал от ${n} разных людей`
            : `один из переводов от ${n} разных людей на новый счёт ${acc}, деньги с него по частям уходят дальше`
        })),
        accounts: [
          ...payers.map((id) => ({ id, points: 42, role: `перевёл деньги на новый счёт ${acc}, возможно, пострадал` })),
          { id: acc, points: 88, role: `счёту ${days} дн., собрал ${money(total)} от ${n} людей и по частям вывел` },
          ...ends.map((id) => ({ id, points: 74, role: `получил собранные деньги: ${money(sum(outs.filter((t) => t.to === id)))}` }))
        ]
      });
    }
    return found;
  }

  // Несколько совсем мелких операций подряд, а потом крупная. Так проверяют, работает ли украденная карта.
  function findProbes(index, cfg) {
    const found = [];
    for (const acc of index.senders) {
      const sent = index.isFirm(acc) ? [] : index.sent(acc);
      for (let i = 0; i < sent.length; i++) {
        if (sent[i].amount > cfg.maxAmount) continue;
        const near = sent.filter((t, j) => j >= i && t.time - sent[i].time <= cfg.window),
          small = near.filter((t) => t.amount <= cfg.maxAmount);
        if (small.length < cfg.minCount) continue;
        const lastSmall = small[small.length - 1],
          known = new Set(sent.slice(0, i).map((t) => t.to));
        const big = sent.filter(
          (t) =>
            t.time >= small[cfg.minCount - 1].time &&
            t.time - lastSmall.time <= cfg.wait &&
            t.amount >= cfg.minAmount &&
            !known.has(t.to)
        );
        if (!big.length) continue;
        const list = [...small, ...big].sort((a, b) => a.time - b.time),
          n = small.length,
          to = unique(list.map((t) => t.to)),
          time = duration(big[0].time - small[0].time);
        found.push({
          type: 'probes',
          title: 'Пробные суммы, потом крупная',
          amount: sum(big),
          summary: `${acc} сделал ${n} ${plural(n, 'мелкую операцию', 'мелкие операции', 'мелких операций')} до ${money(Math.max(...small.map((t) => t.amount)))}, а через ${time} после первой отправил ${money(sum(big))}.`,
          transactions: list.map((t) => ({
            tx: t,
            points: cfg.points,
            text: big.includes(t)
              ? `крупная сумма сразу после ${n} пробных операций до ${money(Math.max(...small.map((x) => x.amount)))}`
              : `одна из ${n} пробных операций, после них ушло ${money(sum(big))}`
          })),
          accounts: [
            { id: acc, points: cfg.points, role: `${n} ${plural(n, 'пробная операция', 'пробные операции', 'пробных операций')} и сразу крупная сумма, возможно, данные карты украдены` },
            ...to.map((id) => ({
              id,
              points: big.some((t) => t.to === id) ? 72 : 45,
              role: big.some((t) => t.to === id)
                ? `получил ${money(sum(big.filter((t) => t.to === id)))} сразу после пробных операций`
                : 'получил пробные мелкие операции'
            }))
          ]
        });
        i = sent.indexOf(list[list.length - 1]);
      }
    }
    return found;
  }

  // Один и тот же счёт раз за разом получает деньги от разных людей и за пару часов отправляет их дальше.
  function findRelays(index, used, cfg) {
    const found = [];
    for (const acc of index.receivers) {
      const income = index.received(acc).filter((t) => t.from !== acc),
        sent = index.sent(acc);
      if (!sent.length || index.payersOf(acc) >= cfg.popular) continue;
      const spent = new Set(),
        passes = [];
      for (const out of sent) {
        if (out.amount < cfg.minAmount || out.to === acc) continue;
        // Деньги, которые пришли за последние часы и ещё не ушли. Берём их от новых к старым, пока сумма не сойдётся.
        const into = [];
        for (const t of income.filter((x) => x.time < out.time && out.time - x.time <= cfg.maxGap).reverse()) {
          if (spent.has(t.id) || t.from === out.to || t.amount < cfg.minAmount) continue;
          if ((sum(into) + t.amount) * cfg.keep > out.amount) break;
          into.unshift(t);
        }
        if (!into.length || out.amount > sum(into)) continue;
        into.forEach((t) => spent.add(t.id));
        passes.push({ into, out });
      }
      const payers = unique(passes.flatMap((p) => p.into.map((t) => t.from))),
        total = sum(passes.flatMap((p) => p.into)),
        young = (sent[0].age ?? Infinity) <= cfg.young;
      const need = young ? cfg.youngCount : cfg.minCount;
      if (passes.length < need || payers.length < need || total < sum(income) * cfg.share) continue;
      const list = passes.flatMap((p) => [...p.into, p.out]).sort((a, b) => a.time - b.time);
      if (list.every((t) => used.has(t.id))) continue;
      const n = passes.length,
        slowest = duration(Math.max(...passes.map((p) => p.out.time - p.into[0].time))),
        into = new Set(passes.flatMap((p) => p.into));
      found.push({
        type: 'relay',
        title: 'Счёт-транзит',
        amount: total,
        summary: `${acc} ${n} ${plural(n, 'раз', 'раза', 'раз')} получил деньги от разных людей, всего ${money(total)}, и каждый раз отправил почти всё дальше не позже чем через ${slowest}.`,
        transactions: list.map((t) => ({
          tx: t,
          points: cfg.points,
          text: into.has(t)
            ? `деньги пришли на ${acc}, который ${n} ${plural(n, 'раз', 'раза', 'раз')} быстро отправлял чужие деньги дальше`
            : `${acc} отправил дальше только что полученные деньги, так было ${n} ${plural(n, 'раз', 'раза', 'раз')}`
        })),
        accounts: [
          ...payers.map((id) => ({ id, points: 45, role: `перевёл деньги на счёт-транзит ${acc}, возможно, пострадал` })),
          { id: acc, points: 84, role: `${n} ${plural(n, 'раз', 'раза', 'раз')} получил деньги от разных людей и сразу отправил их дальше` },
          ...unique(passes.map((p) => p.out.to)).map((id) => ({ id, points: 62, role: `получил деньги, которые прошли через ${acc}` }))
        ]
      });
    }
    return found;
  }

  // Счёт собирает крупные суммы, а первым вкладчикам возвращает понемногу: всем поровну или один и тот же процент.
  // Так держится пирамида. У обычной торговли возвраты разные, а клиенты платят много раз.
  function findPyramids(index, cfg) {
    const found = [];
    const alike = (list) => Math.max(...list) <= Math.min(...list) * cfg.alike;
    for (const acc of index.receivers) {
      const all = index.received(acc).filter((t) => t.amount >= cfg.minAmount && t.from !== acc);
      if (all.length < cfg.minPayers) continue;
      const income = all.filter((t) => t.time - all[0].time <= cfg.window),
        payers = unique(income.map((t) => t.from));
      if (payers.length < cfg.minPayers || income.length > payers.length * cfg.perPayer) continue;
      if (sum(income) < sum(index.received(acc)) * cfg.share) continue;
      const back = [];
      for (const id of payers) {
        const first = income.find((t) => t.from === id);
        const list = index
          .sent(acc)
          .filter((t) => t.to === id && t.time > first.time && t.amount <= first.amount * cfg.maxBack);
        if (list.length) back.push({ id, list, part: list[0].amount / first.amount });
      }
      if (back.length < cfg.minBack || back.length < payers.length * cfg.backShare) continue;
      if (!alike(back.map((b) => b.list[0].amount)) && !alike(back.map((b) => b.part))) continue;
      const returned = back.flatMap((b) => b.list),
        total = sum(income);
      const outs = index
        .sent(acc)
        .filter((t) => t.time > income[0].time && t.amount >= total * cfg.minOut && !returned.includes(t));
      const list = [...income, ...returned, ...outs].sort((a, b) => a.time - b.time);
      const n = payers.length,
        m = back.length;
      found.push({
        type: 'pyramid',
        title: 'Похоже на пирамиду',
        amount: total,
        summary: `${acc} собрал ${money(total)} от ${n} человек, а ${m} из них вернул по небольшой части, всего ${money(sum(returned))}.`,
        transactions: list.map((t) => ({
          tx: t,
          points: cfg.points,
          text: returned.includes(t)
            ? `небольшая выплата тому, кто раньше внёс деньги на ${acc}`
            : outs.includes(t)
              ? `вывод ${money(t.amount)} из денег, собранных с ${n} человек`
              : `взнос на ${acc}, который собирает деньги и ${m} людям уже вернул по небольшой части`
        })),
        accounts: [
          { id: acc, points: 86, role: `собрал ${money(total)} от ${n} человек и вернул лишь часть, похоже на пирамиду` },
          ...payers.map((id) => ({ id, points: 45, role: `внёс деньги на ${acc}, возможно, обманут обещанием выплат` })),
          ...unique(outs.map((t) => t.to)).filter((id) => !payers.includes(id)).map((id) => ({ id, points: 66, role: `получил вывод собранных денег: ${money(sum(outs.filter((t) => t.to === id)))}` }))
        ]
      });
    }
    return found;
  }

  // Два или три счёта много раз за день переводят друг другу почти одну и ту же сумму: оборот есть, а смысла нет.
  function findPingPong(index, cfg) {
    const found = [],
      used = new Set();
    const alike = (a, b) => Math.abs(a - b) <= b * cfg.spread;
    for (const first of index.sorted) {
      if (used.has(first.id) || first.amount < cfg.minAmount || first.from === first.to) continue;
      const group = new Set([first.from, first.to]);
      const near = (id) =>
        index
          .sentBetween(id, first.time, first.time + cfg.window)
          .filter((t) => !used.has(t.id) && t.to !== t.from && alike(t.amount, first.amount));
      const both = (a, b) => near(a).some((t) => t.to === b) && near(b).some((t) => t.to === a);
      if (!both(first.from, first.to)) continue;
      for (const id of [...group])
        for (const t of near(id))
          if (group.size < cfg.maxAccounts && !group.has(t.to) && both(id, t.to)) group.add(t.to);
      const list = [...group]
        .flatMap(near)
        .filter((t) => group.has(t.to))
        .sort((a, b) => a.time - b.time);
      if (list.length < cfg.minCount) continue;
      list.forEach((t) => used.add(t.id));
      const n = list.length,
        ids = [...group],
        time = duration(list[n - 1].time - list[0].time),
        between = `${ids.length} ${plural(ids.length, 'счёт', 'счёта', 'счетов')}`;
      found.push({
        type: 'pingPong',
        title: 'Одни и те же деньги туда и обратно',
        amount: sum(list),
        summary: `${ids.join(', ')} за ${time} ${n} ${plural(n, 'раз', 'раза', 'раз')} перевели друг другу почти одинаковую сумму, около ${money(middle(list.map((t) => t.amount)))}.`,
        transactions: list.map((t, i) => ({
          tx: t,
          points: cfg.points,
          text: `перевод ${i + 1} из ${n} за ${time}: ${between} гоняют друг другу почти одну и ту же сумму`
        })),
        accounts: ids.map((id) => ({ id, points: 78, role: `за ${time} много раз отправлял и получал почти одну и ту же сумму` }))
      });
    }
    return found;
  }

  Trace.victimSchemes = { findSafeAccounts, findDrains, findFreshCollectors, findProbes, findRelays, findPyramids, findPingPong };
})((globalThis.Trace ??= {}));
