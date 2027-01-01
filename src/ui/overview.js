// Первый экран с живым примером и вкладка «Обзор»: главный вывод и три схемы, с которых начать.
(function (Trace) {
  const { state, $, esc, day, link, icon, bySize, isScheme } = Trace.ui;
  const { number, money, plural } = Trace.helpers;

  // С чего начать: самая крупная схема каждого вида, не больше трёх.
  function firstCases(schemes) {
    const byType = new Map();
    for (const s of [...schemes].sort(bySize)) if (!byType.has(s.title)) byType.set(s.title, s);
    return [...byType.values()].slice(0, 3);
  }

  const year = (time) => new Date(time).getUTCFullYear(),
    dayYear = (time) => `${day(time)} ${year(time)}`;
  function period(transactions) {
    const times = transactions.map((t) => t.time),
      first = times.reduce((a, b) => Math.min(a, b)),
      last = times.reduce((a, b) => Math.max(a, b));
    if (year(first) !== year(last)) return `${dayYear(first)} – ${dayYear(last)}`;
    const a = day(first),
      b = day(last),
      sameMonth = a.split(' ')[1] === b.split(' ')[1];
    return `${a === b ? a : sameMonth ? `${a.split(' ')[0]}–${b}` : `${a} – ${b}`} ${year(last)}`;
  }

  const LEVELS = [
    ['high', 'высокий риск'],
    ['medium', 'средний'],
    ['low', 'низкий']
  ];
  const countBy = (list, level) => list.filter((x) => x.level === level).length;

  function totalsHtml() {
    const { transactions, total } = state.result,
      schemes = state.result.schemes.filter(isScheme);
    return `<section class="box feature totals"><h2>Операции</h2>
      <dl><div><dt>всего</dt><dd>${number.format(transactions.length)}</dd></div><div><dt>${plural(schemes.length, 'схема', 'схемы', 'схем')} найдено</dt><dd>${number.format(schemes.length)}</dd></div><div><dt>общая сумма</dt><dd>${number.format(Math.round(total / 1e5) / 10)} млн ₸</dd></div></dl>
      <div class="tiles">${LEVELS.map(([level, name]) => `<button type="button" data-action="show-level" data-of="transactions" data-name="${level}"><span class="risk ${level}">${number.format(countBy(transactions, level))}</span>${name}</button>`).join('')}</div></section>`;
  }

  // Столбик это день. Если файл длинный, в столбик попадает несколько дней.
  function daysHtml() {
    const DAY = 86400000,
      list = state.result.transactions,
      days = list.map((t) => Math.floor(t.time / DAY));
    const first = days.reduce((a, b) => Math.min(a, b)),
      last = days.reduce((a, b) => Math.max(a, b)),
      size = Math.ceil((last - first + 1) / 31);
    const bars = Array.from({ length: Math.ceil((last - first + 1) / size) }, (_, i) => ({
      from: first + i * size,
      all: 0,
      hot: 0
    }));
    list.forEach((t, i) => {
      const bar = bars[Math.floor((days[i] - first) / size)];
      bar.all++;
      if (t.level === 'high') bar.hot++;
    });
    const top = Math.max(...bars.map((b) => b.all)),
      peak = bars.reduce((a, b) => (b.hot > a.hot ? b : a));
    const date = year(first * DAY) === year(last * DAY) ? day : dayYear; // год нужен, только если их несколько
    const name = (b) =>
      size === 1 ? date(b.from * DAY) : `${date(b.from * DAY)} – ${date(Math.min(last, b.from + size - 1) * DAY)}`;
    const height = (n) => `style="height:${(n / top) * 100}%"`;
    return `<section class="box days"><h2>Операции по дням</h2><ol class="bars-row">${bars.map((b, i) => `<li style="--i:${i}" class="${b === peak && b.hot ? 'peak ' : ''}${i < bars.length / 3 ? 'first' : i > (bars.length * 2) / 3 ? 'last' : ''}">${b.all > b.hot ? `<i ${height(b.all - b.hot)}></i>` : ''}${b.hot ? `<i class="hot" ${height(b.hot)}></i>` : ''}<span>${name(b)}: ${b.hot} из ${b.all}</span></li>`).join('')}</ol>
      <div class="axis"><span>${date(first * DAY)}</span><span>${date(last * DAY)}</span></div><div class="legend"><span class="hot">высокий риск</span><span>остальные</span></div></section>`;
  }

  function levelsHtml() {
    const { accounts } = state.result,
      R = 60,
      length = 2 * Math.PI * R,
      GAP = 4;
    let from = 0;
    const arcs = LEVELS.map(([level]) => {
      const part = (countBy(accounts, level) / accounts.length) * length,
        at = from;
      from += part;
      return part
        ? `<circle cx="74" cy="74" r="${R}" stroke="var(--${level})" stroke-dasharray="${Math.max(1, part - GAP)} ${length}" stroke-dashoffset="${-at}"/>`
        : '';
    }).join('');
    const high = countBy(accounts, 'high');
    return `<section class="box levels"><h2>Счета по риску</h2><div class="ring"><svg viewBox="0 0 148 148" role="img" aria-label="${LEVELS.map(([l, n]) => `${n}: ${countBy(accounts, l)}`).join(', ')}">${arcs}</svg><p><b>${number.format(high)}</b>из ${number.format(accounts.length)}<br>высокий</p></div><div class="legend" aria-hidden="true">${LEVELS.map(([l, n]) => `<span class="risk ${l}" title="${n}: ${number.format(countBy(accounts, l))}">${{ high: 'высокий', medium: 'средний', low: 'низкий' }[l]}</span>`).join('')}</div>
      <button type="button" class="button" data-action="show-level" data-of="accounts" data-name="${high ? 'high' : 'all'}">Открыть счета</button></section>`;
  }

  // Сколько операций с высоким риском входит в схемы, а сколько это отдельные крупные переводы.
  function highParts({ transactions, schemes }) {
    const single = new Set(schemes.filter((s) => !isScheme(s)).map((s) => s.transactions[0].tx.id));
    const alone = transactions.filter((t) => t.level === 'high' && single.has(t.id)).length,
      inSchemes = countBy(transactions, 'high') - alone;
    if (!alone || !inSchemes) return '';
    const n = schemes.filter(isScheme).length;
    return `Из них ${number.format(inSchemes)} в ${number.format(n)} ${plural(n, 'схеме', 'схемах', 'схемах')} и ${number.format(alone)} ${plural(alone, 'крупный перевод незнакомцу', 'крупных перевода незнакомцам', 'крупных переводов незнакомцам')}. `;
  }

  function render() {
    const { transactions, accounts, schemes, total } = state.result;
    const high = transactions.filter((t) => t.level === 'high').length;
    $('verdict').textContent = high
      ? `${number.format(high)} ${plural(high, 'операцию', 'операции', 'операций')} из ${number.format(transactions.length)} стоит проверить`
      : 'Операций с высоким риском не найдено';
    $('verdict-text').textContent =
      `${highParts(state.result)}${number.format(accounts.length)} ${plural(accounts.length, 'счёт', 'счёта', 'счетов')}, ${money(total)}, ${period(transactions)}`;
    const q = state.quality;
    $('verdict-quality').hidden = !q;
    if (q) {
      $('verdict-quality').innerHTML =
        `По разметке в файле: найдено ${q.found.length} из ${q.found.length + q.missed.length} подозрительных, отмечено зря ${q.falseAlarm.length}. <a href="#method/check">Подробнее</a>`;
    }
    const [main, ...rest] = firstCases(schemes);
    $('board-cards').innerHTML =
      totalsHtml() +
      daysHtml() +
      levelsHtml() +
      Trace.refundView.cardHtml() +
      (!main
        ? ''
        : `
      <article class="box lead-case">
        <header><div><h2>${esc(main.title)}</h2><p>${esc(main.summary)}</p></div><a class="button primary" href="${link.scheme(main.id, true)}">Показать путь денег</a></header>
        <div id="lead-route"></div>
      </article>
      ${rest.map((s) => `<a class="box next-case" href="${link.scheme(s.id)}">${Trace.glyph(s)}<h2>${esc(s.title)}</h2><p>${esc(Trace.adviceOf(s).about)}</p><p><span>${day(s.transactions[0].tx.time)}</span><strong>${money(s.amount)}</strong></p></a>`).join('')}
      <a class="box next-case add" href="#graph/crypto">${icon('plus')}<h2>Связь с криптой</h2><p>Добавьте файл с крипто-переводами, чтобы увидеть, на какие кошельки могли уйти деньги.</p></a>`) +
      Trace.effectView.cardHtml();
    if (main) Trace.routeMap($('lead-route'), main);
  }

  // Демо-данные считаются один раз: и для первого экрана, и для кнопки «Открыть демо-данные».
  let demoReady = null;
  function demo() {
    if (!demoReady) {
      const parsed = Trace.parseCsv(Trace.demoCsv);
      demoReady = { parsed, result: Trace.analyze(parsed.transactions) };
    }
    return demoReady;
  }

  // На первом экране настоящая цепочка из демо-данных, посчитанная той же программой.
  function renderExample() {
    if ($('example').dataset.ready) return;
    const { result } = demo();
    const chain = result.schemes.filter((s) => s.type === 'chain').sort((a, b) => b.amount - a.amount)[0];
    if (!chain) return;
    $('example').dataset.ready = '1';
    const high = result.transactions.filter((t) => t.level === 'high').length,
      found = result.schemes.filter(isScheme).length;
    $('example-title').textContent = `Пример: ${chain.title.toLowerCase()}`;
    $('example-text').textContent = chain.summary.split(':')[0] + '.';
    $('example-stats').innerHTML = [
      ['операций в демо-данных', result.transactions.length],
      ['с высоким риском', high],
      [`${plural(found, 'схема', 'схемы', 'схем')} найдено`, found]
    ]
      .map(([k, v]) => `<div><dt>${k}</dt><dd>${number.format(v)}</dd></div>`)
      .join('');
    Trace.motion.countUp('#example-stats dd');
    Trace.routeMap($('example'), chain, { accounts: new Map(result.accounts.map((a) => [a.id, a])), big: true });
  }

  Trace.overview = { render, renderExample, demo };
})((globalThis.Trace ??= {}));
