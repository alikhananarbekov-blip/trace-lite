// Короткий показ: семь остановок по открытому файлу, от находки до возврата денег и решения человека. Ничего в файле не меняет.
(function (Trace) {
  const { state, $, link, bySize, narrow } = Trace.ui;
  const { number, plural } = Trace.helpers;
  let stops = [],
    at = -1;

  // Для примера берём самую крупную схему с высоким риском, лучше цепочку: по ней проще всего понять путь денег.
  function example() {
    const list = [...state.result.schemes]
      .sort(bySize)
      .filter((s) => s.transactions.some((h) => state.transactions.get(h.tx.id).level === 'high'));
    return list.find((s) => s.type === 'chain') ?? list.find((s) => s.transactions.length > 1) ?? list[0];
  }

  function plan() {
    const { transactions } = state.result,
      high = transactions.filter((t) => t.level === 'high').length,
      scheme = example();
    const found = {
      hash: '#overview',
      spot: '#verdict',
      title: 'Сначала главное',
      text: high
        ? `Из ${number.format(transactions.length)} ${plural(transactions.length, 'операции', 'операций', 'операций')} проверить стоит ${number.format(high)}. С них аналитик и начинает.`
        : 'В этом файле операций с высоким риском нет.'
    };
    const honest = {
      hash: '#method',
      spot: '#method-check .table-wrap',
      title: 'Где программа ошибается',
      text: 'Точность проверена на данных с известными ответами. Здесь же показано, что она пропускает и что отмечает зря.'
    };
    if (!scheme) return [found, honest];
    const paid = scheme.transactions.find((h) => Trace.refundView.has(h.tx.id)),
      page = link.scheme(scheme.id),
      top = scheme.transactions.map((h) => state.transactions.get(h.tx.id)).sort((a, b) => b.score - a.score)[0];
    return [
      found,
      {
        hash: link.risk(top.id),
        spot: '#risk-card .score',
        title: 'Почему такая оценка',
        text: `У операции ${top.id} оценка ${top.score}. Под ней причины словами и баллами: из чего она сложилась.`
      },
      {
        hash: `${page}/play`,
        spot: '#graph-box',
        title: 'Куда ушли деньги',
        text: 'Счета стоят по ходу денег, стрелка это перевод. Под графом каждый шаг: когда, сколько и кому.'
      },
      ...(paid
        ? [
            {
              hash: link.refund(paid.tx.id),
              spot: '#refund-main .box',
              title: 'Что ещё можно вернуть',
              text: 'Подвиньте ползунок: видно, сколько денег ещё на счетах, если банк узнал раньше или позже.'
            }
          ]
        : []),
      {
        hash: page,
        spot: '#what-if',
        title: 'На чём держится подозрение',
        text: 'Программа меняет один факт и считает заново. Так видно, что проверить первым.'
      },
      {
        hash: page,
        spot: '#case-work',
        title: 'Решает человек',
        text: 'Аналитик ведёт проверку, пишет заметку, выбирает вывод и сохраняет отчёт в PDF. Кнопки «заблокировать» здесь нет.'
      },
      honest
    ].filter((s) => s.spot !== '#what-if' || Trace.whatIfView.forScheme(scheme));
  }

  const clear = () => document.querySelectorAll('.tour-spot').forEach((el) => el.classList.remove('tour-spot'));

  // Место показа встаёт над панелью. Если оно выше экрана, видно его начало.
  function place() {
    const spot = document.querySelector(stops[at]?.spot);
    clear();
    if (!spot) return;
    spot.classList.add('tour-spot');
    if (!spot.closest('.sheet .card')) {
      const box = spot.getBoundingClientRect(),
        free = innerHeight - $('tour').offsetHeight - 48;
      const top = box.height > free ? 24 : Math.max(24, (free - box.height) / 2);
      scrollBy({ top: box.top - top, behavior: 'instant' });
    }
    $('tour-next').focus({ preventScroll: true });
  }

  function show(n, waiting = false) {
    at = n;
    const { hash, title, text } = stops[n];
    $('tour').hidden = false;
    document.body.classList.add('touring');
    $('tour-place').textContent = `${n + 1} из ${stops.length}`;
    $('tour-title').textContent = title;
    $('tour-text').textContent = text;
    $('tour-back').hidden = !n;
    $('tour-next').textContent = n === stops.length - 1 ? 'Закончить' : 'Дальше';
    if (waiting) return; // адрес уже меняется, место покажет arrived
    if (location.hash === hash) {
      if (narrow.matches) document.body.classList.remove('sheet');
      place();
    } else location.hash = hash;
  }

  function end() {
    if (at < 0) return;
    at = -1;
    clear();
    $('tour').hidden = true;
    document.body.classList.remove('touring');
  }
  function move(step) {
    if (at + step >= stops.length) end();
    else show(Math.max(0, at + step));
  }
  function start(waiting) {
    stops = plan();
    show(0, waiting);
  }

  // Страница уже нарисована: app.js слушает адрес раньше, показ ждёт следующий кадр.
  function arrived() {
    if (at < 0) return;
    // Когда путь начал проигрываться, адрес сам теряет «/play».
    const { hash } = stops[at];
    if ([hash, hash.replace(/\/play$/, '')].includes(location.hash)) requestAnimationFrame(place);
    else end(); // человек сам перешёл на другую страницу
  }
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') end();
  });

  Trace.tour = { start, move, end, arrived };
})((globalThis.Trace ??= {}));
