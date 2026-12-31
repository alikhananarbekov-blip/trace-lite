// Поиск схем. Каждая функция возвращает список схем одного вида:
// { type, title, summary, amount, transactions: [{ tx, points, text }], accounts: [{ id, points, role }] }
(function (Trace) {
  const { money, clock, hour, plural, duration, buildIndex, passedOn } = Trace.helpers;
  const HOUR = 3600000;
  const sum = (list) => list.reduce((a, tx) => a + tx.amount, 0);
  const unique = (list) => [...new Set(list)];

  // Сколько переводов просматривать в поиске от одной операции. Обычному файлу хватает двух десятков,
  // а без предела сотни встречных переводов за час подвесили бы страницу.
  const MAX_LOOKS = 5000;

  // Деньги идут по цепочке счетов, на каждом задерживаются не больше двух часов и почти не уменьшаются.
  // all: переводы всего файла. По ним видно, занимались ли посредники чем-то ещё.
  function findChains(index, cfg, inLoops, all = index) {
    const quiet = (path) => {
      if (!cfg.quiet) return true;
      const from = path[0].time - 24 * HOUR,
        to = path[path.length - 1].time + 24 * HOUR;
      return path
        .slice(1)
        .every(
          (out, i) =>
            sum(all.receivedBetween(out.from, from, to)) <= path[i].amount * cfg.quiet &&
            sum(all.sentBetween(out.from, from, to)) <= out.amount * cfg.quiet
        );
    };
    let looks = 0;
    const longest = (path) => {
      const last = path[path.length - 1];
      const visited = new Set([path[0].from, ...path.map((t) => t.to)]);
      let best = path;
      if (path.length >= 12) return best;
      for (const next of index.sentBetween(last.to, last.time, last.time + cfg.maxGap)) {
        if (best.length >= 12 || ++looks > MAX_LOOKS) break;
        if (next.amount > last.amount || next.amount < last.amount * cfg.keep || visited.has(next.to)) continue;
        const candidate = longest([...path, next]);
        if (candidate.length > best.length) best = candidate;
      }
      return best;
    };
    // Сначала самые длинные пути, чтобы середина цепочки не считалась ещё одной цепочкой.
    // Круг находит своя проверка, второй раз те же деньги не показываем.
    const paths = index.sorted
      .filter((t) => t.amount >= cfg.minAmount && t.from !== t.to)
      .map((t) => {
        looks = 0;
        return longest([t]);
      })
      .filter((path) => path.length >= cfg.minHops && !path.every((t) => inLoops.has(t.id)) && quiet(path))
      .sort((a, b) => b.length - a.length || a[0].time - b[0].time);
    const used = new Set(),
      chosen = [],
      found = [];
    for (const path of paths)
      if (!used.has(path[0].id)) {
        path.forEach((t) => used.add(t.id));
        chosen.push(path);
      }
    for (const path of chosen.sort((a, b) => a[0].time - b[0].time)) {
      const accounts = [path[0].from, ...path.map((t) => t.to)];
      const time = duration(path[path.length - 1].time - path[0].time);
      found.push({
        type: 'chain',
        title: 'Цепочка посредников',
        amount: path[0].amount,
        summary: `${money(path[0].amount)} прошли через ${accounts.length} ${plural(accounts.length, 'счёт', 'счёта', 'счетов')} за ${time}: ${accounts.join(' → ')}.`,
        transactions: path.map((t, i) => ({
          tx: t,
          points: cfg.points,
          text:
            i === 0
              ? `начало цепочки посредников: деньги ушли дальше через ${duration(path[1].time - t.time)}`
              : `шаг ${i + 1} из ${path.length} в цепочке: деньги пришли и через ${duration(t.time - path[i - 1].time)} ушли дальше`
        })),
        accounts: accounts.map((id, i) => {
          if (i === 0) return { id, points: 50, role: 'с этого счёта началась цепочка, возможно, владелец пострадал' };
          if (i === accounts.length - 1) return { id, points: 78, role: 'на этом счёте цепочка закончилась' };
          return {
            id,
            points: 88,
            role: `посредник: получил ${money(path[i - 1].amount)} и через ${duration(path[i].time - path[i - 1].time)} отправил ${money(path[i].amount)}`
          };
        })
      });
    }
    return found;
  }

  // Один счёт раздал деньги нескольким, а они собрали их на другом счёте.
  function findScatters(index, cfg) {
    const found = [],
      used = new Set();
    for (const collector of index.receivers) {
      // Пары «пришло посреднику, ушло сборщику», отдельно для каждого, кто раздавал.
      const groups = new Map(),
        taken = new Set();
      for (const second of index.received(collector)) {
        if (second.amount < cfg.minAmount) continue;
        const first = index
          .receivedBetween(second.from, second.time - cfg.maxGap, second.time)
          .filter(
            (t) =>
              t.from !== collector &&
              t.id !== second.id &&
              !taken.has(t.id) &&
              second.amount <= t.amount &&
              second.amount >= t.amount * cfg.keep
          )
          .pop();
        if (!first) continue;
        taken.add(first.id);
        if (!groups.has(first.from)) groups.set(first.from, []);
        groups.get(first.from).push([first, second]);
      }
      for (const [source, all] of groups) {
        all.sort((a, b) => a[0].time - b[0].time);
        for (let i = 0; i < all.length;) {
          const start = all[i][0].time;
          const pairs = all.filter((p, j) => j >= i && p[1].time - start <= cfg.window && !used.has(p[0].id));
          const middle = unique(pairs.map((p) => p[1].from));
          if (middle.length < cfg.minMiddle) {
            i++;
            continue;
          }
          i += pairs.length;
          // Схема уже видна. Теперь добавляем посредников, которые передали деньги позже остальных.
          const taken = new Set(pairs.flatMap((p) => p.map((t) => t.id)));
          for (const t of cfg.late ? index.sentBetween(source, start - cfg.window, start + cfg.window) : []) {
            if (t.amount < cfg.minAmount || t.to === collector || taken.has(t.id) || used.has(t.id)) continue;
            const second = index
              .sentBetween(t.to, t.time, t.time + cfg.late)
              .find((x) => x.to === collector && !taken.has(x.id) && x.amount <= t.amount && x.amount >= t.amount * cfg.keep);
            if (!second) continue;
            pairs.push([t, second]);
            middle.push(...(middle.includes(t.to) ? [] : [t.to]));
            [t, second].forEach((x) => taken.add(x.id));
          }
          pairs.sort((a, b) => a[0].time - b[0].time);
          const firsts = pairs.map((p) => p[0]),
            seconds = pairs.map((p) => p[1]),
            total = sum(firsts);
          [...firsts, ...seconds].forEach((t) => used.add(t.id));
          const origin = index
            .receivedBetween(source, start - cfg.maxGap, start)
            .filter((t) => t.amount >= total * 0.95)
            .pop();
          const of = (id, n) => sum(pairs.filter((p) => p[1].from === id).map((p) => p[n]));
          found.push({
            type: 'scatter',
            title: 'Раздали и собрали',
            amount: total,
            summary: `${source} раздал ${money(total)} на ${middle.length} ${plural(middle.length, 'счёт', 'счёта', 'счетов')}, и они перевели ${money(sum(seconds))} на ${collector}.`,
            transactions: [
              ...(origin
                ? [
                    {
                      tx: origin,
                      points: cfg.points,
                      text: `деньги пришли и через ${duration(start - origin.time)} были разделены между счетами`
                    }
                  ]
                : []),
              ...firsts.map((t) => ({
                tx: t,
                points: cfg.points,
                text: `сумму разделили на ${pairs.length} ${plural(pairs.length, 'часть', 'части', 'частей')}, и все они сошлись на ${collector}`
              })),
              ...seconds.map((t) => ({
                tx: t,
                points: cfg.points,
                text: `часть разделённой суммы собрана на ${collector}`
              }))
            ],
            accounts: [
              ...(origin
                ? [{ id: origin.from, points: 50, role: 'отсюда пришли деньги, которые потом разделили' }]
                : []),
              { id: source, points: 88, role: `разделил ${money(total)} между ${middle.length} счетами` },
              ...middle.map((id) => ({
                id,
                points: 85,
                role: `посредник: получил ${money(of(id, 0))} и передал ${money(of(id, 1))}`
              })),
              { id: collector, points: 88, role: `собрал ${money(sum(seconds))} от ${middle.length} посредников` }
            ]
          });
        }
      }
    }
    return found;
  }

  // Свой признак: деньги прошли по кругу и вернулись на исходный счёт.
  function findLoops(index, cfg) {
    const found = [],
      used = new Set();
    let looks = 0;
    const search = (path) => {
      const last = path[path.length - 1];
      for (const next of index.sentBetween(last.to, last.time, last.time + cfg.maxGap)) {
        if (++looks > MAX_LOOKS) return null;
        if (used.has(next.id) || next.amount > last.amount || next.amount < last.amount * cfg.keep) continue;
        if (next.to === path[0].from) {
          if (path.length + 1 >= cfg.minHops) return [...path, next];
          continue;
        }
        if (path.length + 1 >= cfg.maxHops || path.some((t) => t.from === next.to || t.to === next.to)) continue;
        const result = search([...path, next]);
        if (result) return result;
      }
      return null;
    };
    for (const tx of index.sorted) {
      if (used.has(tx.id) || tx.amount < cfg.minAmount || tx.from === tx.to) continue;
      looks = 0;
      const path = search([tx]);
      if (!path) continue;
      path.forEach((t) => used.add(t.id));
      const last = path[path.length - 1],
        time = duration(last.time - tx.time);
      const back = Math.round((last.amount / tx.amount) * 100);
      found.push({
        type: 'loop',
        title: 'Деньги по кругу',
        amount: tx.amount,
        summary: `${money(tx.amount)} за ${time} прошли круг и вернулись на ${tx.from} (${back}% суммы).`,
        transactions: path.map((t, i) => ({
          tx: t,
          points: cfg.points,
          text: `шаг ${i + 1} из ${path.length} в круге: деньги вернулись на ${tx.from} через ${time}`
        })),
        accounts: path.map((t, i) => ({
          id: t.from,
          points: i === 0 ? 80 : 76,
          role:
            i === 0
              ? `отправил ${money(tx.amount)} и получил обратно ${money(last.amount)}`
              : 'участник круга, по которому деньги вернулись к отправителю'
        }))
      });
    }
    return found;
  }

  // Много разных людей перевели на один счёт, затем почти всё ушло: одним переводом или несколькими подряд.
  // hold, share и minTotal есть только у сбора от трёх-пяти человек, taken это переводы из уже найденных схем.
  function findCollectors(index, cfg, taken = []) {
    const found = [],
      used = new Set(taken);
    for (const acc of index.receivers) {
      const sent = index.sent(acc);
      for (let i = 0; i < sent.length; i++) {
        for (let n = 1; n <= cfg.maxParts && n <= i + 1; n++) {
          const outs = sent.slice(i - n + 1, i + 1),
            start = outs[0].time;
          if (sent[i].time - start > cfg.partsWindow) break;
          const incoming = index
            .receivedBetween(acc, start - cfg.window, start)
            .filter((t) => t.time < start && !used.has(t.id));
          const senders = unique(incoming.map((t) => t.from)),
            total = sum(incoming);
          if (senders.length < cfg.minSenders || sum(outs) < total * ((sent[i].age ?? Infinity) <= cfg.young ? cfg.youngKeep : cfg.keep) || sum(outs) > total * cfg.over) continue;
          if (cfg.hold) {
            const waited = start - incoming[incoming.length - 1].time;
            if (waited > cfg.hold || total < cfg.minTotal || outs.some((t) => used.has(t.id))) continue;
            if (total < sum(index.received(acc)) * cfg.share) continue;
          }
          // Сборщик копит деньги до вывода. Если их тратили по ходу, это обычный активный счёт.
          if (sum(index.sentBetween(acc, incoming[0].time, start).filter((t) => t.time < start)) > total * cfg.maxSpent)
            continue;
          // Остаток могли вывести следом.
          for (const next of sent.slice(i + 1)) {
            if (
              outs.length >= cfg.maxParts ||
              next.time - start > cfg.partsWindow ||
              next.amount < total * cfg.minPart ||
              sum(outs) + next.amount > total * cfg.over
            )
              break;
            outs.push(next);
            i++;
          }
          incoming.forEach((t) => used.add(t.id));
          const repeats = Math.max(...incoming.map((t) => incoming.filter((x) => x.amount === t.amount).length));
          const gift =
            (outs[0].age ?? 0) >= cfg.calm.minAge &&
            (repeats >= incoming.length * cfg.calm.sameAmounts ||
              incoming.filter((t) => t.amount % cfg.calm.round === 0).length >= incoming.length * cfg.calm.roundShare ||
              outs.every((t) => t.channel === 'card'));
          const now = new Set(incoming.map((t) => t.id));
          const known = new Set(
            index
              .received(acc)
              .filter((t) => !now.has(t.id))
              .map((t) => t.from)
          );
          const regulars = senders.filter((id) => known.has(id)).length >= senders.length * cfg.calm.regulars;
          const busy = known.size >= senders.length * cfg.calm.busy;
          const calm = gift || regulars || busy;
          const part = (t) => (t.amount > total ? 'всех' : `${Math.round((t.amount / total) * 100)}%`);
          const points = (value) => (calm ? Math.min(value, cfg.calm.points) : value),
            away = money(sum(outs)),
            to = unique(outs.map((t) => t.to));
          const maybe = gift
            ? '. Похоже и на обычный сбор: счёт старый'
            : regulars
              ? '. Похоже и на обычную торговлю: эти люди платили сюда не один раз'
              : busy
                ? '. Похоже и на обычную торговлю: в другие дни сюда платят много других людей'
                : '';
          found.push({
            type: 'collector',
            title: 'Сборщик переводов',
            few: Boolean(cfg.hold),
            amount: total,
            summary: `${acc} собрал ${money(total)} от ${senders.length} разных людей, затем ${outs.length > 1 ? `за ${outs.length} ${plural(outs.length, 'перевод', 'перевода', 'переводов')} ` : ''}отправил ${away} на ${to.join(', ')}${maybe}.`,
            transactions: [
              ...incoming.map((t) => ({
                tx: t,
                points: points(cfg.points),
                medium: calm,
                text: `один из ${incoming.length} переводов от разных людей на ${acc}, затем почти все деньги ушли дальше${maybe}`
              })),
              ...outs.map((t) => ({
                tx: t,
                points: points(cfg.cashOutPoints),
                medium: calm,
                text: `вывод ${part(t)} денег, собранных от ${senders.length} разных людей${maybe}`
              }))
            ],
            accounts: [
              ...senders.map((id) => ({
                id,
                points: points(42),
                medium: calm,
                role: `перевёл деньги на счёт-сборщик ${acc}, возможно, пострадал`
              })),
              {
                id: acc,
                points: points(cfg.accountPoints),
                medium: calm,
                role: `собрал ${money(total)} от ${senders.length} людей и сразу вывел${maybe}`
              },
              ...to.map((id) => ({
                id,
                points: points(cfg.endPoints),
                medium: calm,
                role: `получил собранные деньги: ${money(sum(outs.filter((t) => t.to === id)))}`
              }))
            ]
          });
          break;
        }
      }
    }
    return found;
  }

  // Хотя бы пять частей одному или двум получателям, и каждая ниже порога не больше чем на 16%.
  function looseGroup(sent, first, limit, { window, loose }) {
    const list = sent.filter(
      (t) =>
        Math.abs(t.time - first.time) <= window &&
        t.time - first.time > -window / 2 &&
        t.amount < limit &&
        t.amount >= limit * loose.near
    );
    const to = unique(list.map((t) => t.to));
    return list.length >= loose.minCount && to.length <= loose.maxReceivers ? list : [];
  }

  // Несколько переводов за день чуть ниже круглой суммы. Если рядом платили ещё многим людям, это похоже на зарплату, её пропускаем.
  function findSplitting(index, cfg) {
    const found = [];
    for (const acc of index.senders) {
      for (const limit of cfg.limits) {
        const near = index.sent(acc).filter((t) => t.amount < limit && t.amount >= limit * cfg.wide.near);
        const close = (t) => t.amount >= limit * cfg.near;
        for (let i = 0; i < near.length;) {
          const day = near.filter((t, j) => j >= i && t.time - near[i].time <= cfg.window);
          const alike = day.length >= cfg.wide.minCount && day.every((t) => t.to === day[0].to);
          let group = alike ? day : close(near[i]) ? day.filter(close) : [];
          if (group.length < cfg.minCount && !alike) group = looseGroup(index.sent(acc), near[i], limit, cfg);
          if (group.length < cfg.minCount) {
            i++;
            continue;
          }
          i += day.length;
          const receivers = unique(group.map((t) => t.to));
          // К серии относятся и части поменьше, если они ушли тем же получателям в эти же сутки.
          const inside = new Set(group),
            rest = index
              .sentBetween(acc, group[0].time - cfg.window, group[group.length - 1].time + cfg.window)
              .filter(
                (t) =>
                  !inside.has(t) && t.amount < limit && t.amount >= limit * cfg.loose.near && receivers.includes(t.to)
              );
          group = [...group, ...rest].sort((a, b) => a.time - b.time);
          const around = index.sentBetween(acc, group[0].time - HOUR, group[group.length - 1].time + HOUR);
          if (unique(around.map((t) => t.to)).length > cfg.maxReceivers) continue;
          found.push({
            type: 'splitting',
            title: 'Дробление суммы',
            amount: sum(group),
            summary: `${acc} отправил ${group.length} ${plural(group.length, 'перевод', 'перевода', 'переводов')} чуть меньше ${money(limit)}, всего ${money(sum(group))}.`,
            transactions: group.map((t, k) => ({
              tx: t,
              points: cfg.points,
              text: `перевод ${k + 1} из ${group.length} за день чуть ниже ${money(limit)}`
            })),
            accounts: [
              { id: acc, points: 78, role: `разбил ${money(sum(group))} на части чуть ниже ${money(limit)}` },
              ...receivers.map((id) => ({
                id,
                points: 72,
                role: `получил сумму, разбитую на части чуть ниже ${money(limit)}`
              }))
            ]
          });
        }
      }
    }
    return found;
  }

  // Второй вид дробления: суммы не у круглого порога, но за сутки одним и тем же людям ушло много похожих частей.
  function findSeries(index, used, { points, window, series: cfg }) {
    const found = [];
    for (const acc of index.senders) {
      const sent = index.sent(acc).filter((t) => t.channel !== 'card' && t.amount >= cfg.minAmount && !used.has(t.id));
      for (let i = 0; i + cfg.minCount <= sent.length;) {
        // Берём переводы подряд, пока самый большой не больше самого маленького в полтора раза.
        const group = [],
          last = Math.min(sent.length, i + cfg.maxCount);
        let min = Infinity,
          max = 0;
        for (let j = i; j < last && sent[j].time - sent[i].time <= window; j++) {
          min = Math.min(min, sent[j].amount);
          max = Math.max(max, sent[j].amount);
          if (max > min * cfg.spread) break;
          group.push(sent[j]);
        }
        const receivers = unique(group.map((t) => t.to)),
          n = group.length;
        if (n < cfg.minCount || n < receivers.length * cfg.perReceiver) {
          i++;
          continue;
        }
        i += n;
        const amounts = group.map((t) => t.amount),
          time = duration(group[n - 1].time - group[0].time),
          range = `от ${money(Math.min(...amounts))} до ${money(Math.max(...amounts))}`,
          to =
            receivers.length === 1
              ? `на ${receivers[0]}`
              : `на одни и те же ${receivers.length} ${plural(receivers.length, 'счёт', 'счёта', 'счетов')}`,
          alike = plural(n, 'похожий перевод', 'похожих перевода', 'похожих переводов'),
          parts = plural(n, 'похожую часть', 'похожие части', 'похожих частей');
        found.push({
          type: 'splitting',
          title: 'Дробление суммы',
          series: true,
          amount: sum(group),
          summary: `${acc} за ${time} отправил ${n} ${alike} ${range} ${to}, всего ${money(sum(group))}.`,
          transactions: group.map((t, k) => ({
            tx: t,
            points,
            text: `перевод ${k + 1} из ${n} за ${time}: похожие суммы ${range} ${to}`
          })),
          accounts: [
            { id: acc, points: 78, role: `разбил ${money(sum(group))} на ${n} ${parts}` },
            ...receivers.map((id) => ({
              id,
              points: 72,
              role: `получил похожими частями ${money(sum(group.filter((t) => t.to === id)))}`
            }))
          ]
        });
      }
    }
    return found;
  }

  // Признак для этого файла обычный: риск только средний, и в тексте написано почему.
  const soften = (found, points, why) =>
    found.map((s) => ({
      ...s,
      often: true,
      summary: s.summary.replace(/\.$/, `${why}.`),
      transactions: s.transactions.map((h) => ({ ...h, points, medium: true, text: h.text + why })),
      accounts: s.accounts.map((a) => ({ ...a, points: Math.min(a.points, points), medium: true }))
    }));

  // Серия ночных переводов разным людям за несколько минут. Мелочь не считаем: так ночью делят счёт за ужин.
  function findNightBursts(index, cfg) {
    const found = [],
      usual = index.nightIsUsual(cfg);
    for (const acc of index.senders) {
      if (index.isFirm(acc)) continue;
      const night = index.sent(acc).filter((t) => hour(t.time) < cfg.untilHour || hour(t.time) >= cfg.fromHour);
      for (let i = 0; i < night.length;) {
        const group = night.filter((t, j) => j >= i && t.time - night[i].time <= cfg.window);
        const receivers = unique(group.map((t) => t.to));
        if (receivers.length < cfg.minCount || sum(group) < cfg.minTotal) {
          i++;
          continue;
        }
        i += group.length;
        const time = duration(group[group.length - 1].time - group[0].time);
        // Получатели, которые почти сразу отправили эти деньги дальше, скорее всего помогают вору.
        const next = new Map(
          receivers.map((id) => [id, passedOn(index, id, group.filter((t) => t.to === id), cfg.after)])
        );
        const onward = [...next.values()].flat();
        found.push({
          type: 'nightBurst',
          title: 'Ночная серия',
          amount: sum(group),
          summary: `${acc} ночью, с ${clock(group[0].time)}, отправил ${money(sum(group))} на ${receivers.length} разных счетов за ${time}.`,
          transactions: group.map((t, k) => ({
            tx: t,
            points: cfg.points,
            text: `перевод в ${clock(t.time)} ночи, ${k + 1} из ${group.length} за ${time} разным людям`
          })).concat(
            onward.map((t) => ({
              tx: t,
              points: cfg.afterPoints,
              text: `${t.from} получил деньги из ночной серии и через ${duration(t.time - group.find((x) => x.to === t.from).time)} отправил их дальше`
            }))
          ),
          accounts: [
            {
              id: acc,
              points: 78,
              role: `${group.length} ночных переводов за ${time}, возможно, доступ к счёту украден`
            },
            ...receivers.map((id) => ({
              id,
              points: next.get(id).length ? 72 : 40,
              role: `получил ночной перевод из серии от ${acc}${next.get(id).length ? ' и сразу отправил деньги дальше' : ''}`
            })),
            ...unique(onward.map((t) => t.to))
              .filter((id) => id !== acc && !receivers.includes(id))
              .map((id) => ({ id, points: 60, role: `получил деньги из ночной серии: ${money(sum(onward.filter((t) => t.to === id)))}` }))
          ]
        });
      }
    }
    if (!usual) return found;
    return soften(found, cfg.usual.points, '. В этом файле ночью платят почти так же часто, как днём, поэтому риск только средний');
  }

  const CITIES = {
    актобе: [50.28, 57.17],
    астана: [51.13, 71.43],
    алматы: [43.24, 76.89],
    караганда: [49.8, 73.1],
    атырау: [47.11, 51.92],
    шымкент: [42.34, 69.59],
    уральск: [51.23, 51.37],
    актау: [43.65, 51.16],
    костанай: [53.21, 63.63],
    павлодар: [52.29, 76.97],
    тараз: [42.9, 71.37],
    кызылорда: [44.85, 65.51],
    петропавловск: [54.87, 69.15],
    семей: [50.41, 80.23],
    'усть-каменогорск': [49.95, 82.61],
    кокшетау: [53.28, 69.39],
    талдыкорган: [45.02, 78.37],
    туркестан: [43.3, 68.27],
    жезказган: [47.8, 67.71],
    экибастуз: [51.72, 75.32],
    темиртау: [50.05, 72.96],
    жанаозен: [43.34, 52.86],
    москва: [55.75, 37.62],
    ташкент: [41.3, 69.24],
    бишкек: [42.87, 74.59]
  };
  // Один город пишут по-разному: по-английски, по-казахски, старым именем или с «г.».
  const NAMES = {
    'нур-султан': 'астана',
    astana: 'астана',
    'nur-sultan': 'астана',
    'алма-ата': 'алматы',
    almaty: 'алматы',
    aktobe: 'актобе',
    ақтөбе: 'актобе',
    shymkent: 'шымкент',
    karaganda: 'караганда',
    karagandy: 'караганда',
    қарағанды: 'караганда',
    atyrau: 'атырау',
    uralsk: 'уральск',
    oral: 'уральск',
    орал: 'уральск',
    aktau: 'актау',
    ақтау: 'актау',
    kostanay: 'костанай',
    қостанай: 'костанай',
    pavlodar: 'павлодар',
    taraz: 'тараз',
    kyzylorda: 'кызылорда',
    қызылорда: 'кызылорда',
    semey: 'семей',
    өскемен: 'усть-каменогорск',
    oskemen: 'усть-каменогорск',
    turkistan: 'туркестан',
    түркістан: 'туркестан',
    moscow: 'москва',
    tashkent: 'ташкент',
    bishkek: 'бишкек'
  };
  const cityName = (text) => {
    const name = text
      .trim()
      .toLowerCase()
      .replace(/^(г\.\s*|город\s+|қ\.\s*)/, '');
    return NAMES[name] ?? name;
  };
  function distance(a, b) {
    const p = CITIES[cityName(a)],
      q = CITIES[cityName(b)];
    if (!p || !q) return null;
    const rad = (d) => (d * Math.PI) / 180;
    const h =
      Math.sin(rad(q[0] - p[0]) / 2) ** 2 +
      Math.cos(rad(p[0])) * Math.cos(rad(q[0])) * Math.sin(rad(q[1] - p[1]) / 2) ** 2;
    return Math.round(2 * 6371 * Math.asin(Math.sqrt(h)));
  }

  // Успел бы человек попасть из одного города в другой между двумя операциями. Если города нет в списке, km пустое.
  function tooFast(a, b, cfg) {
    if (!a.city || !b.city || cityName(a.city) === cityName(b.city)) return null;
    const km = distance(a.city, b.city),
      gap = Math.abs(b.time - a.time);
    const fast =
      km === null
        ? gap <= cfg.unknownGap
        : gap / HOUR < Math.min(km / cfg.carSpeed, cfg.airportHours + km / cfg.planeSpeed);
    return fast ? { km, gap } : null;
  }

  // Свой признак: одной картой заплатили в двух городах быстрее, чем можно доехать или долететь.
  function findCardJumps(index, cfg) {
    const found = [];
    for (const acc of index.senders) {
      const sent = index.sent(acc),
        card = sent.filter((t) => (t.channel === 'card' || t.channel === 'atm') && t.city),
        seen = new Set();
      const visits = (t) => sent.filter((x) => x.city && cityName(x.city) === cityName(t.city)).length;
      for (let i = 1; i < card.length; i++) {
        const a = card[i - 1],
          b = card[i],
          jump = tooFast(a, b, cfg);
        if (!jump) continue;
        const { km, gap } = jump;
        // Чужой город тот, где владелец бывает реже. Если поровну, подозрительна вторая оплата.
        const far = visits(a) < visits(b) ? a : b,
          home = far === a ? b : a;
        if (seen.has(far.id)) continue;
        const own = sent.filter((t) => cityName(t.city ?? '') !== cityName(far.city)).map((t) => t.amount);
        const usual = own.sort((x, y) => x - y)[own.length >> 1];
        const near = sent.filter(
          (t) =>
            t !== far &&
            t.city &&
            cityName(t.city) === cityName(far.city) &&
            Math.abs(t.time - far.time) <= cfg.near &&
            t.amount >= usual * cfg.times
        );
        [far, ...near].forEach((t) => seen.add(t.id));
        // Незнакомое название может быть пригородом, поэтому без расстояния это только средний уровень.
        const small = [far, ...near].every((t) => t.amount < usual * cfg.times),
          medium = km === null || small;
        const way =
          km === null ? ', расстояние между ними неизвестно' : `, между ними ${Trace.helpers.number.format(km)} км`;
        const maybe =
          small && km !== null ? '. Но сумма обычная, поэтому магазин мог быть просто записан в другом городе' : '';
        const points = medium ? cfg.unknownPoints : cfg.points,
          order = [far, home, ...near].sort((x, y) => x.time - y.time);
        const text = (t) =>
          t === home
            ? `${home === a ? 'через' : 'за'} ${duration(gap)} ${home === a ? '' : 'до этого '}той же картой заплатили в другом городе: ${far.city}`
            : t === far
              ? far === b
                ? `карта «переместилась»: ${a.city} → ${b.city} за ${duration(gap)}${way}${maybe}`
                : `карта сработала в городе ${far.city}, а через ${duration(gap)} уже в городе ${home.city}${way}${maybe}`
              : `ещё один крупный перевод из города ${far.city}, пока карта была в другом городе`;
        found.push({
          type: 'cardJump',
          title: 'Карта в двух городах',
          amount: far.amount + near.reduce((x, t) => x + t.amount, 0),
          summary: `Картой ${acc} заплатили в городе ${a.city}, а через ${duration(gap)} в городе ${b.city}${way}${maybe}.`,
          transactions: order.map((t) => ({
            tx: t,
            points: t === home ? 45 : points,
            medium: medium || t === home,
            text: text(t)
          })),
          accounts: [
            {
              id: acc,
              points,
              medium,
              role: `карта сработала в двух городах за ${duration(gap)}, возможно, её данные украдены`
            }
          ]
        });
      }
    }
    return found;
  }

  // Свой признак из трёх фактов: сумма намного больше привычной, эти счета раньше не переводили друг другу,
  // а получатель не похож на магазин. Так выглядит перевод, на который человека уговорили мошенники.
  function findStrangers(index, used, cfg) {
    const amounts = (list) => list.map((t) => t.amount).sort((a, b) => a - b);
    const common = amounts(index.sorted)[index.sorted.length >> 1],
      found = [],
      known = new Map();
    const payersOf = (id) =>
      known.get(id) ?? known.set(id, new Set(index.received(id).map((x) => x.from)).size).get(id);
    for (const acc of index.senders) {
      const sent = index.sent(acc),
        sorted = amounts(sent);
      for (const t of sent) {
        if (t.amount < cfg.minAmount || used.has(t.id) || sent.length < 2) continue;
        // Когда своих операций мало, сравниваем и с обычной суммой по файлу.
        // Обычная сумма это середина остальных операций счёта. Из двух средних берём большую, так строже.
        const others = sent.length - 1,
          few = others < cfg.minHistory,
          mid = others >> 1;
        const usual = Math.max(sorted[mid] < t.amount ? sorted[mid] : (sorted[mid + 1] ?? 0), few ? common : 0);
        if (t.amount < usual * cfg.times) continue;
        const payers = payersOf(t.to);
        if (payers >= cfg.popular) continue;
        const met = (a, b) => index.sent(a).some((x) => x.to === b && x.time < t.time);
        if (met(acc, t.to) || met(t.to, acc)) continue;
        const times = Math.round(t.amount / usual);
        const more = `в ${times} ${plural(times, 'раз', 'раза', 'раз')} больше ${few ? 'обычной суммы по файлу' : 'обычной для счёта'}`;
        found.push({
          type: 'stranger',
          title: 'Крупный перевод незнакомцу',
          amount: t.amount,
          summary: `${acc} отправил ${money(t.amount)} на ${t.to}. Это ${more} (${money(usual)}), и раньше эти счета не переводили друг другу.`,
          transactions: [
            {
              tx: t,
              points: cfg.points,
              text: `сумма ${more} (${money(usual)}), раньше эти счета не переводили друг другу, получателю за всё время ${plural(payers, 'платил', 'платили', 'платили')} ${payers} ${plural(payers, 'счёт', 'счёта', 'счетов')}`
            }
          ],
          accounts: [
            { id: acc, points: 45, role: `отправил незнакомому счёту сумму ${more}, возможно, владельца обманули` },
            { id: t.to, points: 60, role: `получил ${money(t.amount)} от счёта, с которым раньше не было переводов` }
          ]
        });
      }
    }
    // Один такой перевод на сотню операций это редкость. Если их больше, для файла это обычное дело: риск средний.
    if (found.length <= Math.max(cfg.rare, index.sorted.length * cfg.rareShare)) return found;
    return soften(found, cfg.oftenPoints, `. В этом файле таких переводов много, ${found.length}, поэтому риск только средний`);
  }

  // Сеть посредников: разные люди платят посредникам, а те за несколько часов передают деньги одним и тем же счетам.
  // Общего отправителя, как в «Раздали и собрали», здесь нет, и всё растянуто на недели.
  function findNetworks(index, used, cfg) {
    const free = (t) => !used.has(t.id) && t.channel !== 'card';
    const passes = [],
      taken = new Set();
    for (const middle of index.senders) {
      for (const first of index.received(middle)) {
        if (first.amount < cfg.minAmount || used.has(first.id) || first.from === middle) continue;
        const outs = index
          .sentBetween(middle, first.time, first.time + cfg.maxGap)
          .filter(
            (t) => free(t) && !taken.has(t.id) && t.to !== first.from && t.to !== middle && t.amount <= first.amount
          );
        const fits = (list) => sum(list) >= first.amount * cfg.keep && sum(list) <= first.amount;
        // Сначала один перевод, потом две или три части подряд.
        let parts = outs.filter((t) => fits([t])).slice(0, 1);
        const large = outs.filter((t) => t.amount >= first.amount * cfg.minPart);
        for (let n = 2; !parts.length && n <= cfg.maxParts; n++) {
          for (let i = 0; !parts.length && i + n <= large.length; i++)
            if (fits(large.slice(i, i + n))) parts = large.slice(i, i + n);
        }
        if (!parts.length) continue;
        parts.forEach((t) => taken.add(t.id));
        passes.push({ middle, first, parts });
      }
    }
    // Счета, на которых сходятся деньги от нескольких посредников.
    const byCollector = new Map(),
      groups = [];
    for (const p of passes) {
      for (const to of unique(p.parts.map((t) => t.to)))
        byCollector.has(to) ? byCollector.get(to).push(p) : byCollector.set(to, [p]);
    }
    for (const [collector, all] of byCollector) {
      all.sort((a, b) => a.first.time - b.first.time);
      const runs = [];
      all.forEach((p, i) =>
        i && p.first.time - all[i - 1].first.time <= cfg.pause ? runs[runs.length - 1].push(p) : runs.push([p])
      );
      const payers = unique(index.received(collector).map((t) => t.from)).length;
      for (const run of runs) {
        const middle = unique(run.map((p) => p.middle)).length;
        if (middle >= cfg.minMiddle && middle >= payers * cfg.ownShare)
          groups.push({ collectors: [collector], passes: new Set(run) });
      }
    }
    // Сборщики с общими посредниками это одна сеть.
    const nets = [];
    for (const g of groups) {
      const same = nets.filter((n) => [...n.passes].some((p) => g.passes.has(p)));
      for (const n of same) {
        nets.splice(nets.indexOf(n), 1);
        g.collectors = unique([...n.collectors, ...g.collectors]);
        n.passes.forEach((p) => g.passes.add(p));
      }
      nets.push(g);
    }
    return nets.map(({ collectors, passes: set }) => {
      // Из частей оставляем только те, что пришли сборщикам: остальное могло быть обычной тратой.
      const list = [...set]
        .sort((a, b) => a.first.time - b.first.time)
        .map((p) => ({ ...p, parts: p.parts.filter((t) => collectors.includes(t.to)) }));
      const middles = unique(list.map((p) => p.middle)),
        passesOf = (id) => list.filter((p) => p.middle === id);
      const incoming = list.map((p) => p.first),
        parts = list.flatMap((p) => p.parts),
        end = parts.reduce((a, t) => Math.max(a, t.time), 0);
      const payers = new Map(
        collectors.map((id) => [id, unique(parts.filter((t) => t.to === id).map((t) => t.from)).length])
      );
      // Вывод: сборщик одним переводом отправил почти всё, что накопил от посредников.
      const exits = collectors.flatMap((id) => {
        let saved = 0,
          count = 0;
        const steps = [
          ...parts.filter((t) => t.to === id),
          ...index.sentBetween(id, incoming[0].time, end + cfg.pause).filter(free)
        ];
        return steps
          .sort((a, b) => a.time - b.time)
          .filter((t) => {
            if (t.to === id) {
              saved += t.amount;
              count++;
              return false;
            }
            if (count < cfg.minMiddle || t.amount < saved * cfg.exit || t.amount > saved * 1.05) return false;
            saved = 0;
            count = 0;
            return true;
          });
      });
      const total = sum(incoming),
        n = middles.length,
        last = [...parts, ...exits].reduce((a, t) => Math.max(a, t.time), 0);
      const time = duration(last - incoming[0].time);
      // Один перевод или счёт может подойти на две роли, берём первую.
      const once = (items, key) => [...new Map([...items].reverse().map((x) => [key(x), x])).values()].reverse();
      // Столбцы для графа: кто платил, посредники, сборщики, куда ушёл вывод.
      const ends = unique(exits.map((t) => t.to)).filter((id) => !middles.includes(id) && !collectors.includes(id));
      const middleOnly = middles.filter((id) => !collectors.includes(id));
      const first = unique(incoming.map((t) => t.from)).filter(
        (id) => ![...middles, ...collectors, ...ends].includes(id)
      );
      return {
        type: 'network',
        title: 'Переводы через посредников',
        amount: total,
        columns: [first, middleOnly, collectors, ends],
        summary: `${n} ${plural(n, 'посредник', 'посредника', 'посредников')} за ${time} получили ${money(total)} от разных людей и каждый раз быстро передавали деньги на ${collectors.join(', ')}.`,
        transactions: once(
          [
            ...list.map((p) => ({
              tx: p.first,
              points: cfg.points,
              text: `деньги пришли посреднику и через ${duration(p.parts[0].time - p.first.time)} ушли на ${unique(p.parts.map((t) => t.to)).join(', ')}`
            })),
            ...list.flatMap((p) =>
              p.parts.map((t) => ({
                tx: t,
                points: cfg.points,
                text: `посредник передал деньги через ${duration(t.time - p.first.time)} после получения, так на ${t.to} платят ${payers.get(t.to)} ${plural(payers.get(t.to), 'посредник', 'посредника', 'посредников')}`
              }))
            ),
            ...exits.map((t) => ({
              tx: t,
              points: cfg.points,
              text: `вывод денег, которые пришли на ${t.from} через посредников`
            }))
          ],
          (h) => h.tx.id
        ),
        accounts: once(
          [
            ...collectors.map((id) => ({
              id,
              points: 88,
              role: `собрал ${money(sum(parts.filter((t) => t.to === id)))} от посредников`
            })),
            ...middles.map((id) => ({
              id,
              points: 85,
              role: `посредник: ${passesOf(id).length} ${plural(passesOf(id).length, 'раз', 'раза', 'раз')} получил деньги и быстро передал дальше, всего ${money(sum(passesOf(id).map((p) => p.first)))}`
            })),
            ...unique(exits.map((t) => t.to)).map((id) => ({
              id,
              points: 74,
              role: 'получил деньги, собранные через посредников'
            })),
            ...unique(incoming.map((t) => t.from)).map((id) => ({
              id,
              points: 42,
              role: 'перевёл деньги посреднику, возможно, пострадал'
            }))
          ],
          (a) => a.id
        )
      };
    });
  }

  // Счёт пополняют по несколько раз в день, хотя хватило бы одного перевода, а потом почти всё уходит дальше.
  function findPilings(index, used, cfg) {
    const found = [],
      day = (t) => Math.floor(t.time / (24 * HOUR));
    for (const acc of index.receivers) {
      const bySender = new Map(),
        sent = index.sent(acc).filter((t) => t.channel !== 'card' && !used.has(t.id));
      if (!sent.length) continue;
      for (const t of index.received(acc)) {
        if (t.amount < cfg.minAmount || t.from === acc || used.has(t.id)) continue;
        bySender.has(t.from) ? bySender.get(t.from).push(t) : bySender.set(t.from, [t]);
      }
      for (const [sender, all] of bySender) {
        let from = 0,
          left = 0; // прошлый вывод и остаток после него
        for (let i = 0; i < sent.length && all.length >= cfg.minCount; i++) {
          const start = sent[i].time,
            put = all.filter((t) => t.time > from && t.time < start && start - t.time <= cfg.window);
          if (put.length < cfg.minCount) continue;
          const sizes = put.map((t) => t.amount).sort((a, b) => a - b),
            total = sum(put);
          if (sizes[sizes.length - 1] > sizes[0] * cfg.spread) continue;
          const busy = put.filter((t, k) => k && day(t) === day(put[k - 1])).map(day);
          if (unique(busy).length < cfg.busyDays) continue;
          const outs = [];
          for (const t of sent.slice(i, i + cfg.maxParts)) {
            if (t.time - start > cfg.partsWindow || sum(outs) + t.amount > (total + left) * 1.05) break;
            if (t.amount >= total * cfg.minPart) outs.push(t);
          }
          if (sum(outs) < total * cfg.keep) continue;
          from = start;
          left = Math.max(0, total + left - sum(outs));
          i = sent.indexOf(outs[outs.length - 1]);
          const time = duration(put[put.length - 1].time - put[0].time),
            to = unique(outs.map((t) => t.to)),
            n = put.length;
          found.push({
            type: 'piling',
            title: 'Много переводов подряд',
            amount: total,
            summary: `${acc} за ${time} получил ${n} ${plural(n, 'похожий перевод', 'похожих перевода', 'похожих переводов')} от ${sender}, всего ${money(total)}, затем${sum(outs) > total ? ' вместе с прошлым остатком' : ''} отправил ${money(sum(outs))} на ${to.join(', ')}.`,
            transactions: [
              ...put.map((t, k) => ({
                tx: t,
                points: cfg.points,
                text: `перевод ${k + 1} из ${n} за ${time}: похожие суммы по несколько раз в день, затем деньги вывели`
              })),
              ...outs.map((t) => ({
                tx: t,
                points: cfg.points,
                text: `вывод денег, которые пришли на ${acc} ${n} похожими переводами`
              }))
            ],
            accounts: [
              {
                id: acc,
                points: 80,
                role: `накопил ${money(total)} за ${n} ${plural(n, 'похожий перевод', 'похожих перевода', 'похожих переводов')} и вывел`
              },
              {
                id: sender,
                points: 45,
                role: `отправил ${n} ${plural(n, 'похожий перевод', 'похожих перевода', 'похожих переводов')} вместо одного крупного`
              },
              ...to.map((id) => ({
                id,
                points: 60,
                role: `получил накопленные деньги: ${money(sum(outs.filter((t) => t.to === id)))}`
              }))
            ]
          });
        }
      }
    }
    return found;
  }

  // Раздача новым людям: за три дня счёт отправил крупные для себя суммы тем, кому раньше не платил.
  // В отличие от «Раздали и собрали», деньги потом нигде не сошлись, поэтому риск средний.
  function findSpreads(index, used, cfg, payroll) {
    const found = [],
      payers = new Map();
    const payersOf = (id) =>
      payers.get(id) ?? payers.set(id, new Set(index.received(id).map((t) => t.from)).size).get(id);
    for (const acc of index.senders) {
      const sent = index.sent(acc);
      if (sent.length < cfg.minCount) continue;
      const met = new Map(); // счёт → когда с ним впервые были переводы
      for (const t of index.received(acc)) if (!met.has(t.from)) met.set(t.from, t.time);
      const parts = [];
      for (const t of sent) {
        const isNew = !(met.get(t.to) < t.time);
        if (isNew) met.set(t.to, t.time);
        if (isNew && t.to !== acc && t.channel !== 'card' && t.amount >= cfg.minAmount && !used.has(t.id))
          if (payersOf(t.to) < cfg.popular) parts.push(t);
      }
      if (parts.length > cfg.maxNew) continue;
      for (let i = 0; i + cfg.minCount <= parts.length;) {
        let end = i;
        while (end < parts.length && parts[end].time - parts[i].time <= cfg.window) end++;
        const near = parts.slice(i, end);
        if (near.length < cfg.minCount || sum(near) < cfg.minTotal) {
          i++;
          continue;
        }
        const inside = new Set(near),
          others = sent.filter((t) => !inside.has(t)).map((t) => t.amount);
        others.sort((a, b) => a - b);
        const known = others.length >= cfg.minHistory,
          usual = known ? others[others.length >> 1] : 0;
        const list = known ? near.filter((t) => t.amount >= usual * cfg.times) : near;
        const total = sum(list);
        // Без своей истории сравнивать не с чем, поэтому смотрим, раздал ли счёт то, что сам только что получил.
        const last = list[list.length - 1],
          income = last ? sum(index.receivedBetween(acc, list[0].time - cfg.window, last.time)) : 0;
        const fresh = total >= income * cfg.keep && total <= income * 1.05;
        const passed = known || fresh;
        // Похоже на зарплату: рабочий день, старый счёт, всё за два часа и не с только что пришедших денег.
        const work = (t) => hour(t.time) >= payroll.fromHour && hour(t.time) < payroll.toHour;
        const salary =
          !fresh &&
          list.length >= cfg.salaryFrom &&
          last.time - list[0].time <= payroll.window &&
          list.every((t) => work(t) && (t.age ?? 0) >= payroll.minAge);
        if (list.length < cfg.minCount || total < cfg.minTotal || !passed || salary) {
          i++;
          continue;
        }
        i = parts.indexOf(last) + 1;
        const time = duration(last.time - list[0].time),
          n = list.length,
          people = `${n} ${plural(n, 'новому получателю', 'новым получателям', 'новым получателям')}`;
        const why = known
          ? `каждая сумма хотя бы в ${cfg.times} раз больше обычной для счёта (${money(usual)})`
          : `это ${Math.round((total / income) * 100)}% денег, которые счёт сам только что получил`;
        found.push({
          type: 'spread',
          title: 'Раздали разным людям',
          amount: total,
          summary: `${acc} за ${time} отправил ${money(total)} ${people}: ${why}.`,
          transactions: list.map((t, k) => ({
            tx: t,
            points: cfg.points,
            medium: true,
            text: `перевод ${k + 1} из ${n} новым получателям за ${time}, ${why}`
          })),
          accounts: [
            { id: acc, points: cfg.points, medium: true, role: `за ${time} раздал ${money(total)} ${people}` },
            ...list.map((t) => ({
              id: t.to,
              points: 40,
              medium: true,
              role: `получил ${money(t.amount)} при раздаче денег с ${acc}`
            }))
          ]
        });
      }
    }
    return found;
  }

  // Схемы, растянутые на несколько дней или с большими потерями по дороге. Ищем среди переводов, которые не вошли в быстрые схемы.
  const SLOW = {
    chain: { title: 'Возможная цепочка' },
    scatter: { title: 'Возможная раздача' },
    loop: { title: 'Возможный круг' }
  };
  const idsOf = (schemes) => new Set(schemes.flatMap((s) => s.transactions.map((h) => h.tx.id)));
  function findSlow(transactions, index, fast, cfg) {
    const found = [],
      rest = () => {
        const used = idsOf([...fast, ...found]);
        return buildIndex(transactions.filter((t) => !used.has(t.id)));
      };
    found.push(...findLoops(rest(), cfg.loop));
    found.push(...findScatters(rest(), cfg.scatter));
    found.push(...findChains(rest(), cfg.chain, new Set(), index));
    // Большая сумма прошла через несколько счетов почти без потерь: это уже не совпадение.
    const exact = (s) => {
      const amounts = s.transactions.map((h) => h.tx.amount),
        min = Math.min(...amounts);
      return s.type === 'chain' && min >= cfg.chain.exact.minAmount && min >= Math.max(...amounts) * cfg.chain.exact.keep;
    };
    return found.map((s) =>
      exact(s)
        ? {
            ...s,
            days: true,
            transactions: s.transactions.map((h) => ({ ...h, points: cfg.chain.exact.points })),
            accounts: s.accounts.map((a) => ({ ...a, points: Math.min(a.points, cfg.chain.exact.points) }))
          }
        : slowed(s)
    );
    function slowed(s) {
      return {
        ...s,
        ...SLOW[s.type],
        slow: true,
        transactions: s.transactions.map((h) => ({ ...h, points: cfg.points })),
        accounts: s.accounts.map((a) => ({ ...a, points: a.points < 60 ? cfg.senderPoints : cfg.points }))
      };
    }
  }

  Trace.findSchemes = function (transactions, config = Trace.config) {
    const index = buildIndex(transactions),
      c = config.schemes;
    const loops = findLoops(index, c.loop),
      inLoops = idsOf(loops);
    const fast = [
      ...findChains(index, c.chain, inLoops),
      ...findScatters(index, c.scatter),
      ...loops,
      ...findCollectors(index, c.collector),
      ...findSplitting(index, c.splitting),
      ...findNightBursts(index, c.nightBurst),
      ...findCardJumps(index, c.cardJump)
    ];
    const more = Trace.victimSchemes;
    fast.push(
      ...more.findProbes(index, c.probes),
      ...more.findPingPong(index, c.pingPong),
      ...more.findPyramids(index, c.pyramid),
      ...more.findRelays(index, idsOf(fast), c.relay)
    );
    fast.push(...more.findFreshCollectors(index, idsOf(fast), c.collector.fresh));
    fast.push(...more.findSafeAccounts(index, idsOf(fast), c.safeAccount));
    fast.push(...more.findDrains(index, idsOf(fast), c.drain, (a, b) => tooFast(a, b, c.cardJump)?.km));
    // Долгие схемы ищем среди переводов, которые не объяснились быстрыми.
    fast.push(...findNetworks(index, idsOf(fast), c.network));
    fast.push(...findPilings(index, idsOf(fast), c.piling));
    fast.push(...findSeries(index, idsOf(fast), c.splitting));
    fast.push(...findCollectors(index, { ...c.collector, ...c.collector.few }, idsOf(fast)));
    const slow = findSlow(transactions, index, fast, c.slow);
    // Перевод, который уже получил высокий риск в другой схеме, второй раз не считаем.
    const strong = (h) => !h.medium && h.points >= config.levels.high;
    const high = new Set(fast.flatMap((s) => s.transactions.filter(strong).map((h) => h.tx.id)));
    const strangers = findStrangers(index, high, c.stranger);
    const used = idsOf([...fast, ...slow, ...strangers]);
    const all = [...fast, ...strangers, ...slow, ...findSpreads(index, used, c.spread, config.calming.payroll)];
    return all.map((s, i) => ({ id: `S${i + 1}`, ...s }));
  };
})((globalThis.Trace ??= {}));
