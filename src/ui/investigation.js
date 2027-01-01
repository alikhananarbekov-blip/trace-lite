// Вкладка «Граф»: граф, путь денег по шагам и справка по счёту.
(function (Trace) {
  const {
    state,
    $,
    esc,
    cap,
    day,
    when,
    icon,
    link,
    risk,
    scoreLine,
    transactionLink,
    whyList,
    markButton,
    narrow,
    closeButton,
    bySize,
    countFound
  } = Trace.ui;
  const { number, money, clock, plural, duration, manyDays } = Trace.helpers;
  let steps = [],
    playing = false,
    depth = 1,
    centre = null;

  // ---------- Список слева ----------
  // Схемы собраны по видам, внутри вида сначала самые крупные.
  function schemeGroups() {
    const byType = new Map();
    for (const s of [...state.result.schemes].sort(bySize)) byType.set(s.title, [...(byType.get(s.title) ?? []), s]);
    return [...byType.values()];
  }

  const groupName = (g) =>
    g.shared.length ? `Вокруг ${esc(g.shared[0].id)}` : esc(state.schemes.get(g.schemes[0]).title);
  const groupSize = (g) =>
    `${g.accounts.length} ${plural(g.accounts.length, 'счёт', 'счёта', 'счетов')}${g.schemes.length > 1 ? `, ${countFound(g.schemes.map((id) => state.schemes.get(id)))}` : ''}`;

  function renderCases() {
    document
      .querySelectorAll('#case-kind button')
      .forEach((b) => b.setAttribute('aria-pressed', b.dataset.cases === state.cases));
    const item = (href, id, text, amount, small) =>
      `<a class="case" href="${href}" aria-current="${state.caseId === id}"><span>${text}</span><b>${money(amount)}</b>${small ? `<small>${small}</small>` : ''}</a>`;
    const groups = (title, list) =>
      list.length
        ? `<section><h3>${title}</h3>${list.map((g) => item(link.group(g.id), g.id, groupName(g), g.amount, groupSize(g))).join('')}</section>`
        : '';
    $('case-list').innerHTML =
      state.cases === 'crypto'
        ? Trace.cryptoView.casesHtml()
        : (state.cases === 'schemes'
            ? schemeGroups().map(
                (list, i) =>
                  `${i ? '' : Trace.work.progress()}<section><h3>${Trace.glyph(list[0])}${esc(list[0].title)}</h3>${list.map((s) => item(link.scheme(s.id), s.id, when(s.transactions[0].tx.time), s.amount, Trace.work.label(s))).join('')}</section>`
              )
            : [
                groups(
                  'Схемы с общими счетами',
                  state.groups.filter((g) => g.schemes.length > 1)
                ),
                groups(
                  'Отдельные схемы',
                  state.groups.filter((g) => g.schemes.length === 1)
                )
              ]
          ).join('') || '<p class="muted">Ничего не найдено. Можно открыть любой счёт по номеру.</p>';
    const current = $('case-list').querySelector('[aria-current=true]'),
      box = $('case-list');
    if (current)
      box.scrollTop += current.getBoundingClientRect().top - box.getBoundingClientRect().top - box.clientHeight / 2;
  }

  // На телефоне список стоит над графом. Когда выбрана схема или счёт, экран сам переходит к графу.
  function bringUp(atOnce) {
    if (!narrow.matches || document.body.classList.contains('sheet')) return;
    const still = atOnce || matchMedia('(prefers-reduced-motion: reduce)').matches;
    document.querySelector('.graph-main').scrollIntoView({ block: 'start', behavior: still ? 'instant' : 'smooth' });
  }

  // ---------- Справка справа ----------
  // Объясняет, как из ролей и операций получилась оценка счёта. Правило то же, что в risk/score.js.
  function scoreRule(acc) {
    const { account, signals } = Trace.config,
      part = `${Math.round(account.ownShare * 100)}%`;
    if (!acc.schemes.length) {
      return `Счёт не участвует в схемах, поэтому берётся ${part} оценки самой рискованной операции, которую он отправил.`;
    }
    const next = `${account.nextScheme} ${plural(account.nextScheme, 'балл', 'балла', 'баллов')}`;
    const limit =
      acc.score === signals.cap ? ` Совпадение может быть случайным, поэтому оценка не выше ${signals.cap}.` : '';
    return `Берётся самая высокая роль, за каждую следующую схему добавляется ${next}. Если ${part} оценки отправленной операции вне схем больше, берётся это число.${limit}`;
  }

  const factsHtml = (b) =>
    b.facts
      .map(
        (f) =>
          `<li><b>${f.scheme ? `<a href="${link.scheme(f.scheme)}">${esc(f.title)}</a>` : esc(f.title)}</b><br>${esc(cap(f.text).replace(/\.$/, ''))}. <span class="sources">Операции: ${f.transactions.slice(0, 4).map(transactionLink).join(', ')}${f.transactions.length > 4 ? ` и ещё ${f.transactions.length - 4}` : ''}</span></li>`
      )
      .join('');

  function accountHtml(id, withGraph) {
    const b = Trace.briefing(state.result, id),
      acc = b.account;
    const facts = factsHtml(b);
    return `${closeButton}<h2>${esc(id)}</h2>${scoreLine(acc)}
      <div class="actions">${withGraph ? `<a class="button primary" href="${esc(link.account(id))}">Показать на графе</a>` : ''}${markButton(id)}
        ${withGraph ? '' : `<button type="button" class="button" data-action="print" data-id="${esc(id)}">Отчёт в PDF</button>`}<button type="button" class="button" data-action="report" data-id="${esc(id)}">${withGraph ? 'Скачать CSV' : 'В CSV'}</button></div>
      <p>${b.flow}</p>
      ${b.note ? `<p>${esc(b.note.text)}</p>` : ''}
      ${facts && !b.weak ? Trace.aiView.html(id) : ''}
      ${facts ? `<h3>Что произошло</h3><ul class="facts">${facts}</ul>` : '<p>Заметных признаков риска нет.</p>'}
      ${Trace.cryptoView.accountHtml(id)}
      ${b.checks.length ? `<h3>Что проверить</h3><ul class="checks">${b.checks.map((c) => `<li>${esc(c)}</li>`).join('')}</ul>` : ''}
      ${b.honest.length ? `<h3>Возможное честное объяснение</h3><p>Возможно, ${b.honest.slice(0, 2).map(esc).join('. Или ')}.</p>` : ''}
      ${b.facts.length ? `<details><summary>Как посчитана оценка</summary>${whyList(acc.details)}<p class="muted">${scoreRule(acc)}</p></details>` : ''}
      <p class="muted">Черновик для аналитика. Составлен программой по данным файла.</p>`;
  }

  function selectAccount(id) {
    state.account = id;
    Trace.motion.card($('account-card'), id);
    const known = state.accounts.has(id);
    $('account-card').innerHTML = known ? accountHtml(id, false) : Trace.cryptoView.walletHtml(id);
    $('open-card').textContent = `Справка по ${known ? 'счёту' : 'кошельку'} ${id}`;
    Trace.graphView.focus(id);
  }

  // ---------- Путь денег ----------
  function setPlaying(value) {
    playing = value;
    $('play').innerHTML = value ? `${icon('pause')}Пауза` : `${icon('play')}Показать путь денег`;
  }

  function showStep(n) {
    $('step').value = n;
    const tx = steps[n - 1];
    $('step-text').textContent = tx
      ? `Шаг ${n} из ${steps.length}: ${tx.from} → ${tx.to}, ${money(tx.amount)}`
      : 'Начало';
    document.querySelectorAll('#trail tbody tr').forEach((row, i) => {
      row.classList.toggle('now', i === n - 1);
      row.classList.toggle('ahead', i >= n);
    });
  }
  // Пока показ не запущен, схема видна целиком и ни один шаг не выделен.
  function showAll() {
    showStep(steps.length);
    document.querySelector('#trail tr.now')?.classList.remove('now');
    const time = steps[steps.length - 1].time - steps[0].time;
    $('step-text').textContent =
      `${steps.length} ${plural(steps.length, 'операция', 'операции', 'операций')}${steps.length > 1 ? ` за ${duration(time)}` : ''}`;
  }

  // Включает проигрыватель для списка переводов по порядку.
  function showPath(list) {
    steps = list;
    Trace.graphView.setSteps(steps);
    $('step').max = steps.length;
    $('player').hidden = steps.length < 2; // один перевод показывать по шагам незачем
    showAll();
  }

  function renderTrail(scheme) {
    const passing = ['chain', 'scatter', 'loop'].includes(scheme.type);
    const oneDay = day(steps[0].time) === day(steps[steps.length - 1].time);
    $('trail').innerHTML =
      `<thead><tr><th>Шаг</th><th>Время</th><th>Откуда и куда</th><th class="num">Сумма</th>${passing ? '<th class="num">Посредник оставил</th>' : ''}<th class="num">Риск</th></tr></thead><tbody>${steps
        .map((t, i) => {
          const source = passing
            ? steps
                .slice(0, i)
                .filter((p) => p.to === t.from)
                .pop()
            : null;
          // При раздаче остаток считаем один раз, у последнего перевода с этого счёта.
          const siblings = steps.filter((p) => p.from === t.from),
            last = siblings[siblings.length - 1] === t;
          const kept = source && last ? source.amount - siblings.reduce((a, p) => a + p.amount, 0) : null;
          return `<tr><td>${i + 1}</td><td class="nowrap">${oneDay ? clock(t.time) : when(t.time)}</td><td class="nowrap">${esc(t.from)} → ${esc(t.to)}</td><td class="num">${money(t.amount)}</td>${passing ? `<td class="num">${kept === null ? '' : `${money(kept)} <span class="muted">(${number.format(Math.round((kept / source.amount) * 1000) / 10)}%)</span>`}</td>` : ''}<td class="num">${risk(t)}</td></tr>`;
        })
        .join('')}</tbody>`;
  }

  async function togglePlay() {
    if (playing) {
      Trace.graphView.stop();
      setPlaying(false);
      return;
    }
    let from = Number($('step').value);
    if (from >= steps.length) {
      from = 0;
      showStep(0);
    }
    setPlaying(true);
    if (await Trace.graphView.play(from, showStep)) setPlaying(false);
  }

  function scrub() {
    Trace.graphView.stop();
    setPlaying(false);
    const n = Number($('step').value);
    Trace.graphView.showStep(n);
    showStep(n);
  }

  // ---------- Что нарисовать ----------
  const nodeOf = (id) => ({ id, score: state.accounts.get(id).score });
  function setHeading(title, text) {
    $('graph-title').textContent = title;
    $('graph-caption').textContent = text;
  }
  function begin(kind) {
    Trace.graphView.stop();
    setPlaying(false);
    $('player').hidden = kind === 'group' || kind === 'account';
    $('trail-wrap').hidden = kind === 'account';
    $('money-now').hidden = true;
    $('first-alarm').hidden = true;
    Trace.work.render(kind === 'scheme' ? state.schemes.get(state.caseId) : null);
    $('what-if').innerHTML = kind === 'scheme' ? Trace.whatIfView.forScheme(state.schemes.get(state.caseId)) : '';
    $('what-if').hidden = !$('what-if').innerHTML;
    $('case-nav').hidden = kind !== 'scheme';
    document.querySelectorAll('[data-crypto]').forEach((x) => {
      x.hidden = kind !== 'crypto';
    });
    $('graph-steps').hidden = kind !== 'account';
    $('account-note').textContent = '';
    $('graph-box').classList.remove('flat');
    if (kind !== 'account') $('account-input').value = '';
    renderCases();
  }

  const order = () =>
    schemeGroups()
      .flat()
      .map((s) => s.id);
  const nextScheme = (step) => {
    const ids = order();
    return ids[(ids.indexOf(state.caseId) + step + ids.length) % ids.length];
  };

  function drawScheme(id) {
    const s = state.schemes.get(id);
    state.cases = 'schemes';
    state.caseId = id;
    begin('scheme');
    $('case-place').textContent = `${order().indexOf(id) + 1} из ${state.result.schemes.length}`;
    // Один перевод сам по себе короткий, поэтому сразу показываем, откуда пришли деньги и куда ушли.
    if (s.type === 'stranger') {
      $('graph-title').textContent = s.title;
      Trace.pathView.draw(s.transactions[0].tx.id, s);
      return;
    }
    steps = s.transactions.map((h) => state.transactions.get(h.tx.id)).sort((a, b) => a.time - b.time);
    const width = $('graph-box').clientWidth,
      vertical = width < 560,
      positions = Trace.graph.schemeLayout(s, vertical, width);
    const line = s.type === 'chain' || s.type === 'stranger';
    // Схемам в одну строку и дроблению до четырёх получателей хватает низкого поля, тогда таблица шагов видна
    // без прокрутки.
    $('graph-box').classList.toggle(
      'flat',
      s.type === 'cardJump' ||
        (s.type === 'splitting' && s.accounts.length < 6) ||
        ((line || s.type === 'piling') && !vertical)
    );
    setHeading(s.title, `${day(steps[0].time)}. ${s.summary}`);
    const now = Trace.pathEnd(state.result.transactions, s);
    $('money-now').hidden = !now;
    const paid = s.transactions.find((h) => Trace.refundView.has(h.tx.id));
    $('money-now').innerHTML = now
      ? `<b>Конец пути.</b> ${esc(now.text)}${paid ? ` <a href="${esc(link.refund(paid.tx.id))}">Что ещё можно вернуть</a>` : ''}`
      : '';
    Trace.graphView.draw({
      nodes: Object.keys(positions).map(nodeOf),
      edges: Trace.graph.mergeEdges(steps),
      positions,
      labels: true,
      dated: manyDays(steps),
      labelAt: !line && s.type !== 'splitting' ? '' : vertical ? 'right' : 'above',
      onSelect: pick
    });
    renderTrail(s);
    showPath(steps);
    // Пересчёт по шагам не должен задерживать граф, поэтому он идёт следом.
    setTimeout(() => {
      if (state.caseId !== s.id || state.schemes.get(id) !== s) return;
      const alarm = Trace.firstAlarm(state.result.transactions, s);
      $('first-alarm').hidden = !alarm;
      $('first-alarm').innerHTML = alarm ? `<b>Когда можно было заметить.</b> ${esc(alarm.text)}` : '';
    }, 60);
    selectAccount([...s.accounts].sort((a, b) => b.points - a.points)[0].id);
  }

  function drawGroup(id) {
    const g = state.groups.find((x) => x.id === id);
    state.cases = 'groups';
    state.caseId = id;
    begin('group');
    const top =
      g.shared[0]?.id ?? [...g.accounts].sort((a, b) => state.accounts.get(b).score - state.accounts.get(a).score)[0];
    const list = g.schemes
      .map((s) => state.schemes.get(s))
      .sort((a, b) => a.transactions[0].tx.time - b.transactions[0].tx.time);
    const common = new Set(g.shared.map((x) => x.id));
    const near = new Set(g.transactions.flatMap((t) => (t.from === top ? [t.to] : t.to === top ? [t.from] : [])));
    setHeading(
      g.shared.length ? `Группа вокруг ${top}` : list[0].title,
      `${g.accounts.length} ${plural(g.accounts.length, 'счёт связан', 'счёта связаны', 'счетов связаны')} операциями высокого риска на ${money(g.amount)}. ${
        g.shared.length
          ? `${top} встречается чаще других: в ${g.shared[0].count} ${plural(g.shared[0].count, 'случае', 'случаях', 'случаях')} из ${list.length}. Общий счёт ещё не значит, что люди знакомы: это может быть магазин или пострадавший.`
          : 'Общих счетов с другими схемами нет.'
      }`
    );
    Trace.graphView.draw({
      nodes: g.accounts.map((a) => ({ ...nodeOf(a), depth: a === top ? 0 : near.has(a) ? 1 : 2 })),
      edges: Trace.graph.mergeEdges(g.transactions),
      labels: false,
      onSelect: pick
    });
    $('trail').innerHTML =
      `<thead><tr><th>Когда</th><th>Схема</th><th class="num">Сумма</th><th>Общие счета с другими схемами</th></tr></thead><tbody>${list
        .map((s) => {
          const own = [...new Set(s.transactions.flatMap((h) => [h.tx.from, h.tx.to]))].filter((a) => common.has(a));
          return `<tr><td class="nowrap">${when(s.transactions[0].tx.time)}</td><td><a href="${link.scheme(s.id)}">${esc(s.title)}</a></td><td class="num">${money(s.amount)}</td><td>${own.map((a) => `<a href="${esc(link.account(a))}">${esc(a)}</a>`).join(', ') || 'нет'}</td></tr>`;
        })
        .join('')}</tbody>`;
    selectAccount(top);
  }

  function drawAccount(id) {
    state.caseId = null;
    centre = id;
    begin('account');
    const data = Trace.graph.neighbourhood(state.result, id, depth),
      n = data.nodes.length - 1;
    $('account-input').value = id;
    document
      .querySelectorAll('#graph-steps button')
      .forEach((b) => b.setAttribute('aria-pressed', Number(b.dataset.depth) === depth));
    setHeading(
      `Счёт ${id} и соседи`,
      `${n} ${plural(n, 'счёт', 'счёта', 'счетов')} на графе.${data.hidden ? ` Ещё ${data.hidden} с меньшим риском не показаны.` : ''}`
    );
    // Двух счетов хватает на одну строку: отправитель слева, получатель справа.
    const pair = data.nodes.length === 2 && data.edges.length === 1 ? data.edges[0] : null;
    $('graph-box').classList.toggle('flat', Boolean(pair));
    const positions = pair ? { __proto__: null, [pair.from]: { x: 0, y: 0 }, [pair.to]: { x: 200, y: 0 } } : undefined;
    Trace.graphView.draw({
      ...data,
      positions,
      focus: id,
      labels: data.nodes.length <= 9,
      labelAt: pair ? 'above' : '',
      onSelect: pick
    });
    selectAccount(id);
  }
  function setDepth(value) {
    depth = value;
    drawAccount(centre);
  }

  // Нажатие на счёт в графе: на телефоне справка открывается поверх страницы.
  function pick(id) {
    selectAccount(id);
    if (narrow.matches) Trace.ui.sheet.open();
  }

  Trace.investigation = {
    begin,
    bringUp,
    showPath,
    pick,
    accountHtml,
    factsHtml,
    selectAccount,
    drawScheme,
    drawGroup,
    drawAccount,
    setDepth,
    nextScheme,
    firstScheme: () => [...state.result.schemes].sort(bySize)[0]?.id,
    renderCases,
    togglePlay,
    scrub
  };
})((globalThis.Trace ??= {}));
