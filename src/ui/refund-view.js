// Вкладка «Возврат»: человек пожаловался на перевод. Где его деньги, сколько ещё можно вернуть и кто ещё пострадал.
(function (Trace) {
  const { state, $, esc, when, link, accountLink, narrow } = Trace.ui;
  const { money, number, plural, duration } = Trace.helpers;
  const { refund } = Trace;
  const START = 30, // с какой минуты открывается страница
    SMALL = 0.02, // счета, где меньше двух сотых всех денег, показываем одной строкой
    ROWS = 5;
  const WORDS = { moved: 'уйдут дальше', cash: 'снимут наличными', spent: 'потратят', back: 'вернутся отправителю' };
  let one = null,
    moments = [],
    at = 0,
    exact = null; // точное время жалобы, если его ввели вместо ползунка

  const short = (m) =>
    m.minutes === null
      ? 'конец'
      : m.minutes < 60
        ? `${m.minutes} мин`
        : m.minutes < 1440
          ? `${number.format(m.minutes / 60)} ч`
          : `${m.minutes / 1440} дн.`;
  const after = (m) => (m.minutes === null ? 'к концу файла' : `через ${m.exact ? duration(m.time - one.start) : short(m)}`);
  const now = () => exact ?? moments[at];
  // Время в файле без часового пояса, поэтому и в поле пишем его как есть.
  const forInput = (time) => new Date(time).toISOString().slice(0, 16);
  const people = (n) => `${number.format(n)} ${plural(n, 'человек', 'человека', 'человек')}`;
  const nameOf = (c) =>
    c.schemes.length ? c.schemes[0].title : 'Перевод из жалобы';

  // Открываем самое крупное дело, где часть денег успели снять или потратить: там видно, сколько было времени.
  const main = (list) => list.find((c) => c.flow.some((e) => (e.kind === 'cash' || e.kind === 'spent') && e.amount >= c.total * 0.5)) ?? list[0];

  // ---------- Список слева ----------
  function listHtml() {
    const list = refund.all(state.result);
    if (!list.length)
      return '<p class="muted">Переводов, похожих на обман, в файле нет. Можно проверить любую операцию по номеру.</p>';
    const all = refund.overall(state.result);
    return `<p class="progress">${people(all.people)}, возможно, потеряли ${money(all.total)}. К концу файла на счетах ещё ${money(all.reach)}.</p>${list
      .map(
        (c) =>
          `<a class="case" href="${esc(link.refund(c.id))}" aria-current="${c.id === one?.id}"><span>${when(c.start)}</span><b>${money(c.total)}</b><small>${esc(nameOf(c))}${c.people.length > 1 ? `, ${people(c.people.length)}` : ''}</small></a>`
      )
      .join('')}`;
  }

  // ---------- Лента времени ----------
  function barsHtml() {
    const part = (v) => `style="height:${(Math.max(0, v) / one.total) * 100}%"`;
    return `<ol class="time-bars" aria-hidden="true" style="--n:${moments.length}">${moments
      .map((m, i) => {
        const s = refund.at(one, m.time);
        return `<li data-moment="${i}"><div><i class="wait" ${part(s.later.amount)}></i><i class="gone" ${part(s.cash + s.spent)}></i><i class="here" ${part(s.reach)}></i></div><span>${short(m)}</span></li>`;
      })
      .join('')}</ol>
      <input type="range" id="refund-time" min="0" max="${moments.length - 1}" step="1" value="${at}" style="--n:${moments.length}" aria-label="Когда банк узнал о переводе">`;
  }

  // ---------- Что видно в выбранный момент ----------
  function verdict(s) {
    const part = s.sent ? Math.round((s.reach / s.sent) * 100) : 0;
    const { loss } = s;
    const gone = [
      [s.cash, 'сняли наличными'],
      [s.spent, 'потратили']
    ]
      .filter(([x]) => x >= one.total * SMALL)
      .map(([x, name]) => `${money(x)} уже ${name}. `)
      .join('');
    const next = loss
      ? `Ещё ${duration(loss.time - s.time)}, и ${money(Math.round(loss.amount))} ${WORDS[loss.kind]}.`
      : s.reach
        ? now().minutes === null
          ? 'Что было потом, по файлу не видно.'
          : gone ? '' : 'До конца файла крупных потерь нет.'
        : '';
    const late = s.later.people
      ? ` Если предупредить людей сейчас, ещё ${people(s.later.people)} не ${plural(s.later.people, 'потеряет', 'потеряют', 'потеряют')} ${money(s.later.amount)}.`
      : '';
    return `<p class="refund-sum"><b>${money(s.reach)}</b><span>ещё на счетах, это ${part}% от ${money(s.sent)}</span></p>
      <p>${gone}${next}${late}</p>`;
  }

  function whereHtml(s) {
    const big = s.where.filter((w) => w.amount >= one.total * SMALL).slice(0, ROWS),
      small = s.where.length - big.length,
      rest = s.reach - big.reduce((a, w) => a + w.amount, 0);
    const lost = [
      [s.cash, 'Сняли наличными'],
      [s.spent, 'Потратили в магазинах']
    ].filter(([v]) => v);
    const plan = ({ id, next }) =>
      one.people.length === 1 && id === one.people[0].id
        ? 'деньги вернулись отправителю'
        : next
        ? `через ${duration(next.time - s.time)} ${money(Math.round(next.amount))} ${WORDS[next.kind]}`
        : 'до конца файла эти деньги не тронули';
    const line = (title, amount, small, cls = '') =>
      `<li class="${cls}"><span>${title}</span><b>${money(amount)}</b><i style="width:${(amount / one.total) * 100}%"></i>${small ? `<small>${small}</small>` : ''}</li>`;
    const marked = big.length && big.every((w) => state.marks.has(w.id));
    return `<h3>Кого проверить первым</h3>
      ${big.length ? '' : '<p class="muted">На счетах этих денег уже нет.</p>'}
      <ul class="money-rows">${big.map((w) => line(accountLink(w.id), w.amount, plan(w))).join('')}${
        small ? line(`Ещё ${number.format(small)} ${plural(small, 'счёт', 'счёта', 'счетов')}`, rest, '') : ''
      }${lost.map(([v, name]) => line(name, v, '', 'lost')).join('')}</ul>
      ${big.length ? `<button type="button" class="button mark" data-action="mark-where" aria-pressed="${marked}">${marked ? 'Отмечено для проверки' : 'Отметить эти счета для проверки'}</button>` : ''}`;
  }

  function peopleHtml(s) {
    const sentBy = new Map();
    for (const t of one.paid) if (t.time <= s.time) sentBy.set(t.from, (sentBy.get(t.from) ?? 0) + t.amount);
    const paid = one.people.filter((p) => sentBy.has(p.id)).map((p) => ({ id: p.id, amount: sentBy.get(p.id) })),
      rows = refund.split(paid, s.reach).map(
        (p) => `<tr><td>${accountLink(p.id)}</td><td class="num">${money(p.amount)}</td><td class="num">${money(p.back)}</td></tr>`
      );
    const table = (list) =>
      `<table><thead><tr><th>Счёт</th><th class="num">Отправлено</th><th class="num">Можно вернуть</th></tr></thead><tbody>${list.join('')}</tbody></table>`;
    return `<h3>Кому вернуть</h3>${table(rows.slice(0, ROWS))}${
      rows.length > ROWS
        ? `<details class="more"><summary>Остальные: ${rows.length - ROWS}</summary>${table(rows.slice(ROWS))}</details>`
        : ''
    }
      <p class="muted">${paid.length > 1 ? 'Остаток делим честно: каждый получает одинаковую долю своего перевода, кто бы ни заплатил первым.' : 'Это предположение. Сначала нужно спросить самого человека.'}</p>`;
  }

  function update() {
    const m = now(),
      s = refund.at(one, m.time);
    state.refundSeen = s;
    $('refund-when').textContent = after(m);
    if (document.activeElement !== $('refund-exact')) $('refund-exact').value = forInput(m.time);
    $('refund-time').setAttribute('aria-valuetext', `${after(m)}, на счетах ${money(s.reach)}`);
    $('refund-chart')
      .querySelectorAll('li')
      .forEach((li, i) => li.classList.toggle('now', i === at));
    $('refund-verdict').innerHTML = verdict(s);
    $('refund-where').innerHTML = whereHtml(s);
    $('refund-people').innerHTML = peopleHtml(s);
    for (const lang of ['ru', 'kk']) $(`letter-${lang}`).textContent = Trace.refundLetter(one, s, lang);
    $('letter-copy').textContent = 'Скопировать';
  }

  // ---------- Страница ----------
  function render(id) {
    const list = refund.all(state.result),
      next = (id && refund.forTransfer(state.result, id)) || main(list) || null,
      same = one && next && one.id === next.id && one.paid === next.paid;
    one = next;
    $('refund-note').textContent = '';
    $('refund-list').innerHTML = listHtml();
    $('refund-main').hidden = !one;
    if (!one) return;
    if (id && id !== one.id) history.replaceState(history.state, '', link.refund(one.id));
    moments = refund.moments(state.result, one);
    if (!same) {
      at = Math.max(0, moments.findIndex((m) => m.minutes === START));
      exact = null;
    }
    const [first] = one.paid,
      many = one.paid.length > 1,
      moved = id && !one.paid.some((t) => t.id === id),
      scheme = one.schemes[0];
    $('refund-title').textContent = many && one.people.length === 1
      ? `Со счёта ${first.from} ушло ${money(one.total)}`
      : many
      ? `${people(one.people.length)} ${plural(one.people.length, 'отправил', 'отправили', 'отправили')} ${money(one.total)}`
      : `Перевод на ${money(one.total)}`;
    $('refund-about').innerHTML =
      `${when(first.time)}, ${esc(first.from)} → ${esc(first.to)}${many ? ` и ещё ${number.format(one.paid.length - 1)} ${plural(one.paid.length - 1, 'перевод', 'перевода', 'переводов')}` : ''}. ${
        scheme
          ? `<a href="${link.scheme(scheme.id)}">${esc(scheme.title)}</a>`
          : `Программа не видит здесь схемы. <a href="${esc(link.path(first.id))}">Путь этого перевода</a>`
      }${moved ? `<br>Переводом ${esc(id)} эти деньги увели дальше. Открыли дело, с которого они начались.` : ''}`;
    $('refund-chart').innerHTML = barsHtml();
    $('refund-time').addEventListener('input', (e) => pick(Number(e.target.value)));
    $('refund-exact').min = forInput(one.start);
    $('refund-exact').max = forInput(moments.at(-1).time);
    update();
    const current = $('refund-list').querySelector('[aria-current=true]'),
      box = $('refund-list');
    if (current)
      box.scrollTop += current.getBoundingClientRect().top - box.getBoundingClientRect().top - box.clientHeight / 2;
  }

  function pick(moment) {
    at = moment;
    exact = null;
    $('refund-time').value = at;
    update();
  }

  // Жалоба пришла в точное время. Ползунок встаёт на ближайший момент до него.
  function pickTime(value) {
    const typed = Date.parse(`${value}Z`);
    if (Number.isNaN(typed)) return;
    const end = moments.at(-1).time,
      time = Math.min(end, Math.max(one.start, typed));
    at = Math.max(0, moments.findLastIndex((m) => m.time <= time));
    exact = time === end ? null : { exact: true, minutes: (time - one.start) / 60000, time };
    $('refund-time').value = at;
    update();
  }

  // Номер операции из жалобы. Если ввели счёт, открываем дело, где этот счёт платил.
  function find(typed) {
    const ids = Trace.search.findIds(typed, state.transactions.keys());
    if (ids.length === 1) return ids[0];
    const payers = refund.all(state.result).filter((c) => Trace.search.findIds(typed, c.people.map((p) => p.id)).length);
    if (payers.length) return payers[0].id;
    $('refund-note').textContent = ids.length
      ? 'Подходят несколько операций. Введите номер целиком.'
      : 'Такой операции в файле нет. Проверьте номер.';
    return null;
  }

  async function copy() {
    const text = $(`letter-${document.documentElement.lang === 'kk' ? 'kk' : 'ru'}`);
    try {
      await navigator.clipboard.writeText(text.textContent);
      $('letter-copy').textContent = 'Скопировано';
    } catch {
      getSelection().selectAllChildren(text);
      $('letter-copy').textContent = 'Текст выделен, скопируйте его';
    }
  }

  // ---------- Карточка на Обзоре ----------
  function cardHtml() {
    const list = refund.all(state.result);
    if (!list.length) return '';
    const all = refund.overall(state.result),
      steps = refund.curve(list, [15, 30, 60, 90, 180, 1440]),
      hour = Math.round(steps[2].share * 100),
      later = Math.round(steps[4].share * 100);
    return `<section class="box refund-card"><div><h2>Что ещё можно вернуть</h2><p>${people(all.people)}, возможно, потеряли ${money(all.total)}. К концу файла на счетах ещё лежит ${money(all.reach)}.</p>
      <p>${later < hour ? `Если банк узнал за час, на счетах ${hour}% денег. Через 3 часа уже ${later}%.` : `Через 3 часа после перевода на счетах ${later}% денег.`}</p>
      <a class="button primary" href="${esc(link.refund(main(list).id))}">Открыть возврат</a></div>
      <ol class="time-bars small" style="--n:${steps.length}">${steps.map((x) => `<li><div><i class="gone" style="height:${(1 - x.share) * 100}%"></i><i class="here" style="height:${x.share * 100}%"></i></div><b>${Math.round(x.share * 100)}%</b><span>${short(x)}</span></li>`).join('')}</ol></section>`;
  }

  const has = (id) => refund.all(state.result).some((c) => c.paid.some((t) => t.id === id));
  const bringUp = () => {
    if (narrow.matches) $('refund-main').scrollIntoView({ block: 'start', behavior: 'instant' });
  };
  const where = () => state.refundSeen.where.filter((w) => w.amount >= one.total * SMALL).slice(0, ROWS).map((w) => w.id);

  Trace.refundView = { render, pick, pickTime, find, copy, cardHtml, has, bringUp, where, update };
})((globalThis.Trace ??= {}));
