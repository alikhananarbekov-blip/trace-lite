// Общее состояние страницы и мелкие кусочки разметки.
(function (Trace) {
  const { number, clock, plural } = Trace.helpers;
  const LEVELS = { high: 'высокий риск', medium: 'средний риск', low: 'низкий риск' };
  const CHANNELS = { card: 'карта', mobile: 'приложение', web: 'сайт', atm: 'банкомат' };
  const PAGE = 50;

  const state = {
    fileName: '',
    result: null,
    problems: [],
    groups: [],
    accounts: new Map(),
    transactions: new Map(),
    schemes: new Map(),
    crypto: null,
    quality: null,
    answers: null,
    demo: false,
    view: 'start',
    kind: 'transactions',
    level: 'all',
    selected: null,
    riskPage: 0,
    dataPage: 0,
    riskSort: { key: 'score', dir: -1 },
    dataSort: { key: 'time', dir: 1 },
    cases: 'schemes',
    caseId: null,
    account: null,
    aiAccount: null,
    marks: new Set(),
    work: new Map()
  };

  const $ = (id) => document.getElementById(id);
  const esc = (v) =>
    String(v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const cap = (text) => text.charAt(0).toUpperCase() + text.slice(1);
  const dayFormat = new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'long', timeZone: 'UTC' });
  const day = (time) => dayFormat.format(time);
  const when = (time) => `${day(time)}, ${clock(time)}`;
  const channel = (name) => (Object.hasOwn(CHANNELS, name) ? CHANNELS[name] : name);
  // Порядок схем в списках: сначала схемы из нескольких операций, потом одиночные крупные переводы, в конце возможные схемы.
  const schemeRank = (s) => (s.slow || s.type === 'spread' ? 2 : s.type === 'stranger' ? 1 : 0);
  const bySize = (a, b) => schemeRank(a) - schemeRank(b) || b.amount - a.amount;
  // Крупный перевод незнакомцу это одна операция, поэтому схемой он не считается и стоит в счёте отдельно.
  const isScheme = (s) => s.type !== 'stranger';
  const count = (n, ...words) => `${number.format(n)} ${plural(n, ...words)}`;
  function countFound(list) {
    const schemes = list.filter(isScheme).length,
      single = list.length - schemes;
    return [
      schemes || !single ? count(schemes, 'схема', 'схемы', 'схем') : '',
      single ? count(single, 'крупный перевод', 'крупных перевода', 'крупных переводов') : ''
    ]
      .filter(Boolean)
      .join(' и ');
  }
  const byNumber = (id) => id.replace(/\d+/g, (d) => d.padStart(12, '0'));

  const PATHS = {
    up: '<path d="m6 11 4-4 4 4"/>',
    down: '<path d="m6 9 4 4 4-4"/>',
    left: '<path d="m12 5-5 5 5 5"/>',
    right: '<path d="m8 5 5 5-5 5"/>',
    plus: '<path d="M10 4v12M4 10h12"/>',
    close: '<path d="m5 5 10 10M15 5 5 15"/>',
    play: '<path d="M7 5v10l8-5z"/>',
    pause: '<path d="M7.5 5v10M12.5 5v10"/>'
  };
  const icon = (name) => `<svg class="icon" viewBox="0 0 20 20" aria-hidden="true">${PATHS[name]}</svg>`;

  // Адреса страниц: кнопка «Назад» в браузере и обновление страницы работают благодаря им.
  const link = {
    account: (id) => `#graph/account/${encodeURIComponent(id)}`,
    scheme: (id, play) => `#graph/scheme/${id}${play ? '/play' : ''}`,
    group: (id) => `#graph/group/${id}`,
    wallet: (id) => `#graph/crypto/${encodeURIComponent(id)}`,
    path: (id) => `#graph/path/${encodeURIComponent(id)}`,
    refund: (id) => `#refund/${encodeURIComponent(id)}`,
    risk: (id) => `#risks/${encodeURIComponent(id)}`,
    ai: (id) => `#ai/${encodeURIComponent(id)}`
  };

  // Цвета для графа и карты месяца берутся из styles.css, поэтому они меняются вместе с темой.
  const color = (name) => getComputedStyle(document.documentElement).getPropertyValue(`--${name}`).trim();

  // Кольцо повторяет станцию на графе: цвет всегда означает только риск.
  const risk = (item) => `<span class="risk ${item.level}" title="${LEVELS[item.level]}">${item.score}</span>`;
  const accountLink = (id) => `<a href="${esc(link.account(id))}">${esc(id)}</a>`;
  const transactionLink = (id) => `<a href="${esc(link.risk(id))}">${esc(id)}</a>`;
  // Сразу видны три главные причины, остальные открываются по нажатию.
  const whyRows = (details) =>
    `<ul class="why">${details.map((d) => `<li><b>${d.points > 0 ? '+' : '−'}${Math.abs(d.points)}</b><span>${esc(cap(d.text))}</span></li>`).join('')}</ul>`;
  const whyList = (details) => {
    if (details.every((d) => !d.points)) return `<p>${esc(cap(details[0].text))}.</p>`;
    const more = details.slice(3);
    return (
      whyRows(details.slice(0, 3)) +
      (more.length
        ? `<details class="more"><summary>Ещё причины: ${more.length}</summary>${whyRows(more)}</details>`
        : '')
    );
  };
  const markButton = (id) =>
    `<button type="button" class="button mark" data-action="mark" data-id="${esc(id)}" aria-pressed="${state.marks.has(id)}">${state.marks.has(id) ? 'Отмечено для проверки' : 'Отметить для проверки'}</button>`;

  // Шкала от 0 до 100 с границами уровней показывает, насколько оценка далеко от порога.
  const scoreLine = (
    item
  ) => `<div class="score ${item.level}"><p><b>${item.score}</b> из 100, ${LEVELS[item.level]}</p>
    <div class="scale" aria-hidden="true"><i style="left:${item.score}%"></i><span style="left:40%">40</span><span style="left:70%">70</span></div></div>`;

  // Заголовок столбца, по которому можно сортировать.
  function sortHead(key, label, sort, action, number) {
    const active = sort.key === key;
    return `<th class="${number ? 'num' : ''}" aria-sort="${active ? (sort.dir > 0 ? 'ascending' : 'descending') : 'none'}"><button type="button" data-action="${action}" data-key="${key}">${label}${active ? icon(sort.dir > 0 ? 'up' : 'down') : ''}</button></th>`;
  }
  function nextSort(sort, key) {
    const textual = ['id', 'from', 'to', 'channel', 'city', 'time'].includes(key);
    return sort.key === key ? { key, dir: -sort.dir } : { key, dir: textual ? 1 : -1 };
  }
  function compare(a, b, { key, dir }) {
    const x = a[key],
      y = b[key];
    if (x == null || y == null) return (x == null) - (y == null);
    return dir * (typeof x === 'number' ? x - y : byNumber(x).localeCompare(byNumber(y), 'ru'));
  }

  function pager(id, page, total, action) {
    const pages = Math.max(1, Math.ceil(total / PAGE));
    $(id).innerHTML =
      total <= PAGE
        ? `Всего: ${number.format(total)}`
        : `
      <button type="button" class="button" data-action="${action}" data-step="-1" ${page === 0 ? 'disabled' : ''}>${icon('left')}Назад</button>
      <span>${number.format(page * PAGE + 1)}–${number.format(Math.min(total, (page + 1) * PAGE))} из ${number.format(total)}</span>
      <button type="button" class="button" data-action="${action}" data-step="1" ${page >= pages - 1 ? 'disabled' : ''}>Дальше${icon('right')}</button>`;
  }

  function download(name, text) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8' }));
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  // На телефоне карточка с объяснением открывается поверх страницы и закрывается кнопкой «Назад».
  const narrow = matchMedia('(max-width: 900px)');
  let opener = null; // Куда вернуть фокус, когда карточку закроют.
  function closed() {
    if (!document.body.classList.contains('sheet')) return;
    document.body.classList.remove('sheet');
    if (opener?.isConnected) opener.focus({ preventScroll: true });
  }
  const sheet = {
    open() {
      if (!narrow.matches || document.body.classList.contains('sheet')) return;
      opener = document.activeElement;
      history.pushState({ sheet: true }, '');
      document.body.classList.add('sheet');
      const card = document.querySelector('main > :not([hidden]) .card');
      card.scrollTop = 0;
      card.focus({ preventScroll: true });
    },
    close() {
      if (history.state?.sheet) history.back();
      else closed();
    }
  };
  window.addEventListener('popstate', (e) => {
    if (!e.state?.sheet) closed();
  });
  const closeButton = `<button type="button" class="button sheet-close" data-action="close-sheet">${icon('close')}Закрыть</button>`;

  Trace.ui = {
    state,
    $,
    esc,
    cap,
    day,
    when,
    channel,
    icon,
    color,
    link,
    risk,
    scoreLine,
    accountLink,
    transactionLink,
    whyList,
    markButton,
    sortHead,
    nextSort,
    compare,
    bySize,
    isScheme,
    countFound,
    pager,
    download,
    sheet,
    narrow,
    closeButton,
    LEVELS,
    PAGE
  };
})((globalThis.Trace ??= {}));
