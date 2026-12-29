// Путь любого перевода на вкладке «Граф»: откуда пришли деньги и куда ушли дальше.
(function (Trace) {
  const { state, $, esc, day, when, link, risk, transactionLink } = Trace.ui;
  const { money, clock, plural, duration, manyDays } = Trace.helpers;
  const { investigation } = Trace;
  const RULE =
    'На счёте деньги смешиваются, поэтому это предположение: первыми считаем потраченными деньги, которые пришли последними.';

  function describe(path) {
    const { tx, before, after, rest, hidden } = path,
      time = duration(Trace.config.trace.window);
    const near = (list) => list.filter((x) => x.depth === 1),
      sum = (list) => Math.round(list.reduce((a, x) => a + x.amount, 0));
    const from = near(before),
      to = near(after),
      payers = new Set(from.map((x) => x.tx.from));
    const source = from.length
      ? `Перед этим ${tx.from} получил ${sum(from) >= tx.amount * 0.95 ? 'эти деньги' : `${money(sum(from))} из них`} от ${payers.size === 1 ? [...payers][0] : `${payers.size} счетов`}.`
      : `Откуда у ${tx.from} эти деньги, по файлу не видно.`;
    const target = to.length
      ? `Потом с ${tx.to} ушло ${money(sum(to))}, больше всего осталось на ${rest[0].account}: ${money(rest[0].amount)}.`
      : `За ${time} после перевода ${tx.to} не отправил дальше ни одной крупной части этих денег.`;
    const small = hidden
      ? ` ${hidden} ${plural(hidden, 'перевод с мелкой частью суммы не показан', 'перевода с мелкими частями суммы не показаны', 'переводов с мелкими частями суммы не показаны')}.`
      : '';
    return `${source} ${target}${small}`;
  }

  // scheme передаётся, когда путь открыт из схемы «Крупный перевод незнакомцу».
  function draw(id, scheme) {
    const path = Trace.graph.follow(state.result, id),
      { tx } = path;
    if (!scheme) {
      state.caseId = null;
      investigation.begin('path');
    }
    const parts = new Map([...path.before, { tx, amount: tx.amount }, ...path.after].map((x) => [x.tx.id, x.amount]));
    const steps = [...path.before, { tx }, ...path.after].map((x) => state.transactions.get(x.tx.id));
    const width = $('graph-box').clientWidth,
      { positions, down } = Trace.graph.followLayout(path, width < 560, width);
    const rows = Object.values(positions),
      flat = !down && rows.every((p) => p.y === 0);
    $('graph-box').classList.toggle('flat', flat);
    if (!scheme) $('graph-title').textContent = `Путь перевода ${tx.id}`;
    $('graph-caption').textContent =
      `${scheme ? `${day(tx.time)}. ${scheme.summary}` : `${money(tx.amount)}, ${when(tx.time)}.`} ${describe(path)}`;
    Trace.graphView.draw({
      nodes: Object.keys(positions).map((x) => ({ id: x, score: state.accounts.get(x).score })),
      edges: Trace.graph.mergeEdges(steps).map((e) => ({ ...e, main: e.from === tx.from && e.to === tx.to })),
      positions,
      labels: rows.length <= 9,
      labelAt: down ? 'right' : flat ? 'above' : '',
      dated: manyDays(steps),
      onSelect: investigation.pick
    });
    // У одного перевода номер шага и доля суммы ничего не добавляют.
    const oneDay = !manyDays(steps),
      many = steps.length > 1;
    $('trail').innerHTML =
      `<caption><span>${RULE} На оценку риска путь не влияет.</span></caption><thead><tr>${many ? '<th>Шаг</th>' : ''}<th>Время</th><th>Операция</th><th>Откуда и куда</th><th class="num">Сумма</th>${many ? '<th class="num">Из них на этом пути</th>' : ''}<th class="num">Риск</th></tr></thead><tbody>${steps.map((t, i) => `<tr class="${t.id === id ? 'main' : ''}">${many ? `<td>${i + 1}</td>` : ''}<td class="nowrap">${oneDay ? clock(t.time) : when(t.time)}</td><td>${transactionLink(t.id)}</td><td class="nowrap">${esc(t.from)} → ${esc(t.to)}</td><td class="num">${money(t.amount)}</td>${many ? `<td class="num">${money(Math.round(parts.get(t.id)))}</td>` : ''}<td class="num">${risk(t)}</td></tr>`).join('')}</tbody>`;
    investigation.showPath(steps);
    investigation.selectAccount(scheme ? tx.from : tx.to);
  }

  const button = (id, main) =>
    `<a class="button${main ? ' primary' : ''}" href="${esc(link.path(id))}">${main ? 'Показать путь денег' : 'Путь этого перевода'}</a>`;

  Trace.pathView = { draw, button };
})((globalThis.Trace ??= {}));
