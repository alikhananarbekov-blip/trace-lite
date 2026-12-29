// Крипто-модуль: читает второй CSV и ищет, на какие кошельки могли уйти деньги с банковских счетов.
// Номера счёта в крипто-файле нет, поэтому связь ищется по сумме и времени. Это предположение, а не доказательство.
(function (Trace) {
  const HOUR = 60 * 60 * 1000,
    DAY = 24 * HOUR;
  // Обязательны только кошелёк, сумма и время. Названия колонок могут быть разными.
  const NAMES = {
    to: ['to_wallet', 'receiver_wallet', 'wallet_to', 'wallet', 'кошелёк', 'кошелек'],
    amount: ['amount_kzt', 'amount', 'sum', 'сумма'],
    time: ['timestamp', 'datetime', 'time', 'date', 'время', 'дата'],
    from: ['from_wallet', 'sender_wallet', 'wallet_from'],
    id: ['transfer_id', 'transaction_id', 'tx_hash', 'hash', 'id']
  };
  const RU = { to: 'кошелёк (to_wallet)', amount: 'сумма в тенге (amount_kzt)', time: 'время (timestamp)' };
  const total = (list) => list.reduce((a, t) => a + t.amount, 0);

  const columnsOf = (header) =>
    Object.fromEntries(
      Object.entries(NAMES).map(([key, names]) => [key, header.indexOf(names.find((n) => header.includes(n)))])
    );

  function parse(text) {
    const table = Trace.csv.readTable(text);
    if (!table) return { error: 'Файл пустой.', transfers: [], problems: [] };
    const at = columnsOf(table.header),
      missing = Object.keys(RU).filter((key) => at[key] < 0);
    if (missing.length) {
      return {
        error: `В крипто-файле не хватает колонок: ${missing.map((key) => RU[key]).join(', ')}.`,
        transfers: [],
        problems: []
      };
    }
    const transfers = [],
      problems = [],
      ids = new Set();
    table.rows.forEach(({ cells, line }, i) => {
      const get = (key) => (at[key] < 0 ? '' : (cells[at[key]] ?? '')).trim();
      const id = get('id') || `C${i + 1}`,
        to = get('to'),
        time = Trace.csv.parseTime(get('time')),
        amount = Trace.csv.parseAmount(get('amount'));
      const bad = [];
      if (ids.has(id)) bad.push(`номер ${id} уже встречался`);
      if (!to) bad.push('не указан кошелёк');
      if (!Number.isFinite(time)) bad.push(`непонятная дата${Trace.csv.shown(get('time'))}`);
      if (!Number.isFinite(amount) || amount <= 0) bad.push(`неверная сумма${Trace.csv.shown(get('amount'))}`);
      if (bad.length) {
        problems.push({ row: line, id, text: bad.join(', ') });
        return;
      }
      ids.add(id);
      transfers.push({ id, time, from: get('from'), to, amount });
    });
    if (!transfers.length) return { error: 'В крипто-файле нет ни одного правильного перевода.', transfers, problems };
    return { error: null, transfers: transfers.sort((a, b) => a.time - b.time), problems };
  }

  // Похож ли файл на крипто-переводы: тогда его можно просто перетащить на страницу.
  function looksLike(text) {
    const table = Trace.csv.readTable(text);
    return Boolean(table) && NAMES.to.concat(NAMES.from).some((n) => table.header.includes(n));
  }

  // Счета, на которых к моменту time лежала подходящая сумма. Деньги могли прийти несколькими переводами подряд.
  function candidates(index, amount, time, config) {
    const start = time - config.window,
      found = [];
    for (const account of new Set(index.allBetween(start, time).map((t) => t.to))) {
      const received = index.receivedBetween(account, start, time);
      let best = null;
      for (let i = received.length - 1; i >= 0; i--) {
        const part = received.slice(i),
          spent = total(index.sentBetween(account, part[0].time, time));
        const share = amount / (total(part) - spent);
        if (share >= config.keep && share <= 1 && (!best || share > best.share)) {
          best = { account, received: part, share, gap: time - part[part.length - 1].time };
        }
      }
      if (best) found.push(best);
    }
    return found.sort((a, b) => b.share - a.share || a.gap - b.gap);
  }

  // Как часто такая же сумма подошла бы случайно: сдвигаем перевод по часу через весь файл и считаем совпадения.
  function chanceOf(index, amount, time, span, config) {
    let hits = 0;
    for (let i = 0; i < span.hours; i++) {
      const moved =
        span.start +
        ((((time - span.start + i * HOUR) % (span.hours * HOUR)) + span.hours * HOUR) % (span.hours * HOUR));
      if (candidates(index, amount, moved, config).length) hits++;
    }
    return hits / span.hours;
  }

  // Куда деньги пошли дальше: похожая сумма с того же кошелька в течение суток.
  function follow(transfer, bySender, rules) {
    const path = [],
      seen = new Set([transfer.to]);
    let last = transfer;
    while (path.length < rules.maxHops) {
      const next = (bySender.get(last.to) ?? []).find(
        (t) =>
          t.time > last.time &&
          t.time - last.time <= rules.window &&
          t.amount <= last.amount &&
          t.amount >= last.amount * rules.keep &&
          !seen.has(t.to)
      );
      if (!next) break;
      path.push(next);
      seen.add(next.to);
      last = next;
    }
    return path;
  }

  // Покупка: один перевод на кошелёк или два-три подряд, если сумму купили частями.
  function purchasesOf(transfers, config) {
    const byWallet = new Map(),
      list = [];
    for (const t of transfers) byWallet.set(t.to, [...(byWallet.get(t.to) ?? []), t]);
    for (const own of byWallet.values())
      own.forEach((t, i) => {
        for (let n = 1; n <= 3 && i + n <= own.length && own[i + n - 1].time - t.time <= config.partsWindow; n++) {
          const parts = own.slice(i, i + n),
            amount = total(parts);
          if (amount >= config.minAmount) list.push({ parts, amount, time: t.time, wallet: t.to });
        }
      });
    return list.sort((x, y) => x.time - y.time || x.parts.length - y.parts.length);
  }

  function findLinks(transactions, transfers, all = Trace.config) {
    const config = all.crypto,
      index = Trace.helpers.buildIndex(transactions);
    const start = Math.floor(index.sorted[0].time / DAY) * DAY,
      days = Math.max(1, Math.ceil((index.sorted[index.sorted.length - 1].time + 1 - start) / DAY));
    const span = { start, hours: days * 24 };
    const bySender = new Map();
    for (const t of transfers) if (t.from) bySender.set(t.from, [...(bySender.get(t.from) ?? []), t]);

    const purchases = purchasesOf(transfers, config);
    const chance = (p) => (p.chance ??= chanceOf(index, p.amount, p.time, span, config));
    // move сдвигает крипто-файл на несколько дней, чтобы проверить, сколько связей нашлось бы случайно.
    function search(move) {
      const links = [],
        used = new Set();
      for (const p of purchases) {
        if (p.parts.some((t) => used.has(t.id))) continue;
        const time = start + ((((p.time - start + move * DAY) % (days * DAY)) + days * DAY) % (days * DAY));
        const fits = candidates(index, p.amount, move ? time : p.time, config);
        // Если подходят сразу несколько счетов, выбирать наугад нельзя.
        if (fits.length !== 1 || chance(p) > config.maxChance) continue;
        const paths = p.parts.map((t) => follow(t, bySender, config.follow));
        // Те же деньги дальше по кошелькам не считаются новой связью.
        [...p.parts, ...paths.flat()].forEach((t) => used.add(t.id));
        links.push({
          ...fits[0],
          wallet: p.wallet,
          amount: p.amount,
          time: p.time,
          chance: p.chance,
          transfers: p.parts,
          path: paths.flat(),
          end: paths[0].length ? paths[0][paths[0].length - 1].to : p.wallet
        });
      }
      return links;
    }
    const links = search(0);
    let random = 0;
    for (let d = 1; d < days; d++) random += search(d).length;

    // Связи собраны по кошельку, на котором деньги остановились.
    const ends = new Map();
    for (const link of links) ends.set(link.end, [...(ends.get(link.end) ?? []), link]);
    const cases = [...ends]
      .map(([wallet, list]) => ({
        id: wallet,
        wallet,
        links: list,
        accounts: [...new Set(list.map((l) => l.account))],
        amount: total(list)
      }))
      .sort((a, b) => b.accounts.length - a.accounts.length || b.amount - a.amount);
    return { links, cases, random: days > 1 ? random / (days - 1) : null };
  }

  Trace.crypto = { parse, looksLike, findLinks };
})((globalThis.Trace ??= {}));
