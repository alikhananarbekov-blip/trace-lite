// Вкладка «Крипта» на странице «Граф»: загрузка второго CSV, связи счетов с кошельками и справка по кошельку.
(function (Trace) {
  const { state, $, esc, when, link, risk, transactionLink, accountLink, closeButton } = Trace.ui;
  const { number, money, plural, duration } = Trace.helpers;
  const { investigation } = Trace;
  const percent = (v) => `${number.format(Math.round(v * 1000) / 10)}%`;
  const accountsWord = (n) => `${n} ${plural(n, 'счёт', 'счёта', 'счетов')}`;
  const walletLink = (id) => `<a href="${esc(link.wallet(id))}">${esc(id)}</a>`;
  const sum = (list) => list.reduce((a, t) => a + t.amount, 0);

  // Находки сравниваются с тем, сколько связей нашлось бы случайно.
  function trust({ links, random }) {
    if (random === null || !links.length) return '';
    const text = `Связей: ${links.length}. Если сдвинуть крипто-файл на другие дни, в среднем находится ${number.format(Math.round(random * 10) / 10)}.`;
    return `${text} ${random * 2 >= links.length ? 'Разница мала, поэтому этим связям верить нельзя.' : 'Значит, большинство совпадений не случайны, но лишние могут быть.'}`;
  }

  function casesHtml() {
    const c = state.crypto;
    if (!c)
      return `<div class="crypto-start"><p>Загрузите второй CSV: кошелёк, сумма в тенге и время. Программа поищет, на какие кошельки могли уйти деньги со счетов.</p>
      <button type="button" class="button primary" data-action="pick-crypto">Выбрать крипто-CSV</button>
      ${state.demo ? '<button type="button" class="button" data-action="demo-crypto">Открыть учебный пример</button>' : ''}</div>`;
    const list = c.cases
      .map(
        (x) =>
          `<a class="case" href="${esc(link.wallet(x.id))}" aria-current="${state.caseId === x.id}"><span>${esc(x.wallet)}, ${accountsWord(x.accounts.length)}</span><b>${money(x.amount)}</b></a>`
      )
      .join('');
    return `${list || '<p class="muted">Совпадений по сумме и времени не нашлось.</p>'}
      <div class="crypto-start"><p class="muted">${trust(c)}</p><p class="muted">${esc(c.name)}: ${number.format(c.transfers.length)} ${plural(c.transfers.length, 'перевод', 'перевода', 'переводов')}</p>
      <button type="button" class="button" data-action="pick-crypto">Другой крипто-CSV</button></div>`;
  }

  // Слева счета, дальше кошельки по ходу денег, последним стоит кошелёк, где деньги остановились.
  function layout(item, vertical) {
    const positions = Object.create(null),
      column = new Map(),
      last = Math.max(1, ...item.links.map((l) => l.path.length / l.transfers.length + 1));
    for (const l of item.links) {
      if (l.wallet !== item.wallet) column.set(l.wallet, 1);
      l.path.forEach((t) => {
        if (t.to !== item.wallet) column.set(t.to, Math.max(column.get(t.to) ?? 0, (column.get(t.from) ?? 0) + 1));
      });
    }
    column.set(item.wallet, Math.max(Math.ceil(last), ...[...column.values()].map((v) => v + 1)));
    const width = vertical ? 100 : 190,
      gap = 58;
    const place = (ids, x, extra) =>
      ids.forEach((id, i) => {
        positions[id] = { x, y: (i - (ids.length - 1) / 2) * gap, ...extra?.(id) };
      });
    place(item.accounts, 0, (id) => ({ side: 'left', note: money(sum(item.links.filter((l) => l.account === id))) }));
    const columns = new Map();
    for (const [id, c] of column) columns.set(c, [...(columns.get(c) ?? []), id]);
    for (const [c, ids] of columns) place(ids, c * width);
    return positions;
  }

  function draw(id) {
    const item = state.crypto.cases.find((c) => c.id === id);
    state.cases = 'crypto';
    state.caseId = id;
    investigation.begin('crypto');
    const steps = item.links
      .flatMap((l) => [
        ...l.transfers.map((t) => ({ ...t, from: l.account, score: 0, guess: l })),
        ...l.path.map((t) => ({ ...t, score: 0 }))
      ])
      .sort((a, b) => a.time - b.time);
    const n = item.accounts.length;
    $('graph-title').textContent = `Кошелёк ${item.wallet}`;
    $('graph-caption').textContent =
      `Сюда могли уйти ${money(item.amount)} ${n === 1 ? `со счёта ${item.accounts[0]}` : `с ${n} счетов`}. Связь найдена по сумме и времени, это предположение.`;
    const positions = layout(item, $('graph-box').clientWidth < 560);
    const guessed = new Set(steps.filter((t) => t.guess).map((t) => `${t.from}>${t.to}`));
    Trace.graphView.draw({
      nodes: Object.keys(positions).map((x) =>
        state.accounts.has(x) ? { id: x, score: state.accounts.get(x).score } : { id: x, wallet: true }
      ),
      edges: Trace.graph.mergeEdges(steps).map((e) => ({ ...e, crypto: guessed.has(e.id) ? 'guess' : 'known' })),
      positions,
      labels: false,
      onSelect: investigation.pick
    });
    $('trail').innerHTML =
      `<thead><tr><th>Шаг</th><th>Время</th><th>Откуда и куда</th><th class="num">Сумма</th><th>На чём основана связь</th></tr></thead><tbody>${steps.map((t, i) => `<tr><td>${i + 1}</td><td class="nowrap">${when(t.time)}</td><td class="nowrap">${esc(t.from)} → ${esc(t.to)}</td><td class="num">${money(t.amount)}</td><td class="why-link">${t.guess ? reason(t.guess) : `Записано в крипто-файле, ${esc(t.id)}`}</td></tr>`).join('')}</tbody>`;
    investigation.showPath(steps);
    investigation.selectAccount(item.wallet);
  }

  const parts = (l) =>
    l.transfers.length > 1
      ? `, ${l.transfers.length}\u00a0${plural(l.transfers.length, 'частью', 'частями', 'частями')}`
      : '';
  const reason = (l) =>
    `Через ${duration(l.gap)} после ${l.received
      .slice(0, 3)
      .map((t) => transactionLink(t.id))
      .join(
        ', '
      )}, ${Math.round(l.share * 100)}% суммы${parts(l)}. Случайно так совпало бы в\u00a0${percent(l.chance)} случаев`;

  // Раздел в справке по счёту. plain нужен для отчётов, там ссылки не работают.
  function accountLinks(id) {
    return state.crypto?.links.filter((l) => l.account === id) ?? [];
  }
  function describe(l, plain) {
    const wallet = plain ? String : walletLink,
      tx = plain ? String : transactionLink;
    return `Через ${duration(l.gap)} после ${l.received.map((t) => tx(t.id)).join(', ')} на кошелёк ${wallet(l.wallet)} пришло ${money(l.amount)}${parts(l)}. Это ${Math.round(l.share * 100)}% денег, которые были на счёте.${l.end === l.wallet ? '' : ` Дальше похожая сумма ушла на ${wallet(l.end)}.`}`;
  }
  function accountHtml(id) {
    const own = accountLinks(id);
    return own.length
      ? `<h3>Возможная связь с криптой</h3><ul class="facts">${own.map((l) => `<li>${describe(l)}</li>`).join('')}</ul><p class="muted">Совпали сумма и время. На оценку риска это не влияет.</p>`
      : '';
  }

  function walletHtml(id) {
    const { transfers, links } = state.crypto;
    const received = transfers.filter((t) => t.to === id),
      sent = transfers.filter((t) => t.from === id);
    const own = links.filter((l) => l.wallet === id || l.path.some((t) => t.to === id)),
      accounts = new Set(own.map((l) => l.account));
    const count = (list) => `${list.length} ${plural(list.length, 'перевод', 'перевода', 'переводов')}`;
    return `${closeButton}<h2>${esc(id)}</h2><p>Крипто-кошелёк. Получил ${money(sum(received))} (${count(received)})${sent.length ? ` и отправил ${money(sum(sent))} (${count(sent)})` : ', ничего не отправлял'}.</p>
      ${own.length ? `<h3>${accounts.size > 1 ? 'Сюда могли прийти деньги со счетов' : 'Сюда могли прийти деньги со счёта'}</h3><ul class="wallet-accounts">${own.map((l) => `<li><span>${accountLink(l.account)} ${risk(state.accounts.get(l.account))}</span><b>${money(l.amount)}</b><small>${reason(l)}</small></li>`).join('')}</ul>` : ''}
      <h3>Что проверить</h3><ul class="checks"><li>Узнать у владельца счёта, покупал ли он криптовалюту</li><li>Запросить у обменника, кому принадлежит кошелёк</li>${accounts.size > 1 ? '<li>Проверить, связаны ли владельцы этих счетов между собой</li>' : ''}</ul>
      <h3>Возможное честное объяснение</h3><p>Возможно, владелец купил криптовалюту для себя или сумма и время совпали случайно.</p>
      <p class="muted">Кошелёк не получает оценку риска: в крипто-файле для неё мало данных. Черновик для аналитика, составлен программой.</p>`;
  }

  Trace.cryptoView = { casesHtml, draw, accountLinks, describe, accountHtml, walletHtml };
})((globalThis.Trace ??= {}));
