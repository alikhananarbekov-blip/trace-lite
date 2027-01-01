// Вкладки «Риски» и «Данные».
(function (Trace) {
  const {
    state,
    $,
    esc,
    cap,
    when,
    channel,
    link,
    isScheme,
    risk,
    scoreLine,
    accountLink,
    whyList,
    markButton,
    sortHead,
    compare,
    pager,
    sheet,
    closeButton,
    PAGE
  } = Trace.ui;
  const { money, number } = Trace.helpers;
  const { matcher } = Trace.search;
  const UNUSUAL = 95;
  const FILTERS = [
    ['all', 'Все'],
    ['high', 'Высокий'],
    ['medium', 'Средний'],
    ['low', 'Низкий'],
    ['unusual', 'Заметила модель'],
    ['marked', 'Отмеченные']
  ];
  const FITS = {
    all: () => true,
    marked: (x) => state.marks.has(x.id),
    unusual: (x) => x.unusual >= UNUSUAL && x.level !== 'high'
  };
  const fits = (level) => FITS[level] ?? ((x) => x.level === level);

  // ---------- Данные ----------
  function renderData() {
    const { transactions, accounts, total } = state.result,
      p = state.problems,
      sort = state.dataSort;
    $('stats').innerHTML = [
      ['операций', number.format(transactions.length)],
      ['счетов', number.format(accounts.length)],
      ['общая сумма', money(total)]
    ]
      .map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`)
      .join('');
    $('problems').innerHTML = p.length
      ? `<details class="problems" open><summary>Пропущено строк с ошибками: ${p.length}</summary>${p
          .slice(0, 20)
          .map((x) => `<div>Строка ${x.row}: ${esc(x.text)}</div>`)
          .join('')}${p.length > 20 ? `<div>И ещё ${p.length - 20}</div>` : ''}</details>`
      : '';
    // В коротком файле долгие схемы обрезаны. Насколько это мешает, посчитано в npm run evaluate.
    const times = transactions.map((t) => t.time),
      days = (times.reduce((a, x) => Math.max(a, x), 0) - times.reduce((a, x) => Math.min(a, x), Infinity)) / 86400000;
    $('short-file').innerHTML =
      transactions.length && days < 6.5
        ? 'В файле меньше недели. Долгие схемы, например сбор денег, видно не целиком, и часть подозрительных переводов программа пропустит. Если можно, загрузите файл хотя бы за неделю. <a href="#method/short">Насколько это мешает</a>'
        : '';
    const found = matcher($('data-search').value);
    const list = transactions
      .filter((t) => found(`${t.id} ${t.from} ${t.to} ${t.city} ${channel(t.channel)}`, t.amount))
      .sort((a, b) => compare(a, b, sort));
    const rows = list.slice(state.dataPage * PAGE, (state.dataPage + 1) * PAGE);
    const head = (key, label, numeric) => sortHead(key, label, sort, 'sort-data', numeric);
    $('data-table').innerHTML =
      `<thead><tr>${head('id', 'Операция')}${head('time', 'Время')}${head('from', 'Отправитель')}${head('to', 'Получатель')}${head('amount', 'Сумма', true)}${head('channel', 'Канал')}${head('city', 'Город')}${head('age', 'Возраст счёта, дней', true)}${head('score', 'Риск', true)}</tr></thead><tbody>${
        rows
          .map(
            (t, i) => `
      <tr style="--i:${Math.min(i, 14)}"><td><a href="${esc(link.risk(t.id))}">${esc(t.id)}</a></td><td class="nowrap" title="${esc(t.timestamp)}">${when(t.time)}</td><td>${accountLink(t.from)}</td><td>${accountLink(t.to)}</td><td class="num">${money(t.amount)}</td><td>${esc(channel(t.channel))}</td><td>${esc(t.city)}</td><td class="num">${t.age == null ? 'нет данных' : number.format(t.age)}</td><td class="num">${risk(t)}</td></tr>`
          )
          .join('') || '<tr><td colspan="9">Ничего не найдено. Попробуйте другой номер или город.</td></tr>'
      }</tbody>`;
    pager('data-pager', state.dataPage, list.length, 'data-page');
  }

  // ---------- Риски ----------
  function riskList() {
    const found = matcher($('risk-search').value),
      byModel = state.level === 'unusual' && state.riskSort.key === 'score';
    return state.result[state.kind]
      .filter(fits(state.level))
      .filter((x) => found(`${x.id} ${x.from ?? ''} ${x.to ?? ''}`, x.amount, x.receivedTotal, x.sentTotal))
      .sort(
        (a, b) =>
          (byModel ? b.unusual - a.unusual : compare(a, b, state.riskSort)) ||
          b.score - a.score ||
          (b.amount ?? b.sentTotal) - (a.amount ?? a.sentTotal)
      );
  }

  function rowHtml(x, isTx, i) {
    const chosen = x.id === state.selected;
    return `<tr style="--i:${Math.min(i, 14)}" data-row="${esc(x.id)}" class="${chosen ? 'selected' : ''}" tabindex="${chosen ? 0 : -1}" aria-current="${chosen}">
      <td class="c-mark"><input type="checkbox" data-mark="${esc(x.id)}" ${state.marks.has(x.id) ? 'checked' : ''} aria-label="Отметить ${esc(x.id)} для проверки" title="Отметить для проверки"></td>
      <td class="c-risk">${risk(x)}</td>
      <td class="c-id"><b>${esc(x.id)}</b>${isTx ? `<span>${when(x.time)}</span>` : ''}</td>
      ${isTx ? `<td class="c-route">${esc(x.from)} → ${esc(x.to)}</td><td class="num c-sum">${money(x.amount)}</td>` : `<td class="num c-route">${money(x.receivedTotal)}</td><td class="num c-sum">${money(x.sentTotal)}</td>`}
      <td class="c-why">${esc(cap(x.reasons[0]))}${x.reasons.length > 1 ? ` <span>и ещё ${x.reasons.length - 1}</span>` : ''}</td></tr>`;
  }

  // showId: перейти на страницу, где лежит эта запись.
  function renderRisks(showId) {
    const isTx = state.kind === 'transactions',
      all = state.result[state.kind],
      sort = state.riskSort;
    if (!isTx && state.level === 'unusual') state.level = 'all'; // Модель оценивает только операции.
    document
      .querySelectorAll('#risk-kind button')
      .forEach((b) => b.setAttribute('aria-pressed', b.dataset.kind === state.kind));
    $('risk-level').innerHTML = FILTERS.filter(([key]) => isTx || key !== 'unusual')
      .map(
        ([key, name]) =>
          `<button type="button" data-level="${key}" aria-pressed="${state.level === key}">${name} <span>${number.format(all.filter(fits(key)).length)}</span></button>`
      )
      .join('');
    const list = riskList(),
      index = showId ? list.findIndex((x) => x.id === showId) : -1;
    if (index >= 0) {
      state.riskPage = Math.floor(index / PAGE);
      state.selected = showId;
    }
    state.riskPage = Math.min(state.riskPage, Math.max(0, Math.ceil(list.length / PAGE) - 1));
    const rows = list.slice(state.riskPage * PAGE, (state.riskPage + 1) * PAGE);
    if (!rows.some((x) => x.id === state.selected)) state.selected = rows[0]?.id ?? null;
    const head = (key, label, numeric) => sortHead(key, label, sort, 'sort-risk', numeric);
    $('risk-table').innerHTML =
      `<thead><tr><th><span class="hidden">Отметка</span></th>${head('score', 'Риск')}${isTx ? `${head('time', 'Операция')}<th>Откуда и куда</th>${head('amount', 'Сумма', true)}` : `${head('id', 'Счёт')}${head('receivedTotal', 'Получил', true)}${head('sentTotal', 'Отправил', true)}`}<th>Почему</th></tr></thead>
      <tbody>${rows.map((x, i) => rowHtml(x, isTx, i)).join('') || `<tr class="empty"><td colspan="6">${state.level === 'marked' ? 'Пока ничего не отмечено. Поставьте галочку в строке, и запись появится здесь.' : 'Ничего не найдено. Измените фильтр или запрос.'}</td></tr>`}</tbody>`;
    pager('risk-pager', state.riskPage, list.length, 'risk-page');
    renderCard();
    if (index >= 0) document.querySelector('#risk-table tr.selected')?.scrollIntoView({ block: 'center' });
  }

  function select(id, { focus = false, open = false } = {}) {
    state.selected = id;
    document.querySelectorAll('#risk-table tr[data-row]').forEach((row) => {
      const chosen = row.dataset.row === id;
      row.classList.toggle('selected', chosen);
      row.tabIndex = chosen ? 0 : -1;
      row.setAttribute('aria-current', chosen);
      if (chosen && focus) row.focus();
    });
    renderCard();
    history.replaceState(history.state, '', link.risk(id));
    if (open) sheet.open();
  }

  // Стрелки двигают выбор по строкам, на краю страницы открывают соседнюю.
  function move(step) {
    const rows = [...document.querySelectorAll('#risk-table tr[data-row]')],
      i = rows.findIndex((r) => r.dataset.row === state.selected),
      next = rows[i + step];
    if (next) {
      select(next.dataset.row, { focus: true });
      return;
    }
    const page = state.riskPage + step;
    if (page < 0 || page * PAGE >= riskList().length) return;
    state.riskPage = page;
    state.selected = null;
    renderRisks();
    const fresh = document.querySelectorAll('#risk-table tr[data-row]');
    select(fresh[step > 0 ? 0 : fresh.length - 1].dataset.row, { focus: true });
  }

  // Крупный перевод незнакомцу уже открывается вместе со своим путём, вторая кнопка вела бы туда же.
  const single = (tx) => tx.schemes.length > 0 && !isScheme(state.schemes.get(tx.schemes[0]));

  function secondOpinion(tx) {
    const text =
      tx.level === 'high'
        ? tx.unusual >= 85
          ? 'Модель согласна с правилами.'
          : single(tx)
            ? 'Для модели операция не самая необычная, правило сработало на три факта сразу.'
            : 'Сама по себе операция выглядит обычной, схема видна только по связям с другими.'
        : tx.unusual >= UNUSUAL
          ? 'Правила схему не нашли, но операция выделяется. На неё стоит взглянуть.'
          : 'Модель не видит ничего особенного.';
    return `<h3>Второе мнение</h3><p>Модель считает операцию необычнее, чем ${tx.unusual}% остальных. ${text}</p><p>${netOpinion(tx)}</p>`;
  }

  // Нейросеть считает ответ только для открытой операции, поэтому большие файлы не замедляются.
  function netOpinion(tx) {
    const like = Trace.netOpinion(state.result.transactions, tx);
    if (tx.level === 'high')
      return like >= 50
        ? `Нейросеть тоже видит сходство со схемой: ${like} из 100.`
        : `Нейросеть сомневается: сходство со схемой ${like} из 100. Города она не знает, решайте по причинам оценки.`;
    return like >= 50
      ? `Нейросеть видит сходство со схемой: ${like} из 100. Проверьте операцию сами.`
      : `Нейросеть схемы не видит: ${like} из 100.`;
  }

  // ИИ объясняет счёт, поэтому из двух счетов операции берём более рискованный.
  function explain(tx) {
    const [top] = [tx.from, tx.to].map((id) => state.accounts.get(id)).sort((a, b) => b.score - a.score);
    const { facts, weak } = Trace.briefing(state.result, top.id);
    return facts.length && !weak ? Trace.aiView.html(top.id, top.id === tx.from ? 'отправителя' : 'получателя') : '';
  }

  function renderCard() {
    Trace.motion.card($('risk-card'), state.selected ?? '');
    if (!state.selected) {
      $('risk-card').innerHTML = `${closeButton}<p>Выберите строку, чтобы увидеть объяснение.</p>`;
      return;
    }
    if (state.kind === 'accounts') {
      $('risk-card').innerHTML = Trace.investigation.accountHtml(state.selected, true);
      return;
    }
    const tx = state.transactions.get(state.selected),
      side = (id) => state.accounts.get(id).level;
    $('risk-card').innerHTML = `${closeButton}<h2>${esc(tx.id)}</h2>${scoreLine(tx)}
      <div class="actions">${tx.schemes.length ? `<a class="button primary" href="${link.scheme(tx.schemes[0], true)}">Показать путь денег</a>` : ''}${single(tx) ? '' : Trace.pathView.button(tx.id, !tx.schemes.length)}${Trace.refundView.has(tx.id) ? `<a class="button" href="${esc(link.refund(tx.id))}">Что ещё можно вернуть</a>` : ''}${markButton(tx.id)}</div>
      <div class="hop"><i class="${side(tx.from)}"></i>${accountLink(tx.from)}<p><b>${money(tx.amount)}</b> ${when(tx.time)}<br>${esc(cap(channel(tx.channel)))}, ${esc(tx.city)}</p><i class="${side(tx.to)}"></i>${accountLink(tx.to)}</div>
      <h3>Почему такая оценка</h3>${whyList(tx.details)}
      ${tx.schemes.length && tx.details.length > 1 ? `<p class="muted">К баллам схемы добавляется 30% от одиночных признаков. <a href="#method/points">Почему 30%</a>${tx.score === Trace.config.signals.cap ? ` Совпадение может быть случайным, поэтому оценка не выше ${Trace.config.signals.cap}.` : ''}</p>` : ''}
      ${Trace.whatIfView.forOperation(tx)}
      ${explain(tx)}
      ${secondOpinion(tx)}`;
  }

  Trace.tables = { renderData, renderRisks, renderCard, select, move };
})((globalThis.Trace ??= {}));
