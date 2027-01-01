// «Обзор», последний блок: сколько времени и денег сбережёт банк. Минуты вписывает сам аналитик.
(function (Trace) {
  const { state, $ } = Trace.ui;
  const { number, money, plural } = Trace.helpers;
  // Сколько минут уходит на одну операцию и на одно дело. Это предположение, его можно поменять на странице.
  const minutes = { row: 5, case: 10 };

  const time = (m) => (m < 60 ? `${number.format(m)} мин` : `${number.format(Math.round(m / 6) / 10)} ч`);

  function timeHtml() {
    const { rows, cases } = Trace.effect(state.result),
      before = rows * minutes.row,
      after = cases * minutes.case,
      most = Math.max(before, after);
    const line = (name, m) => `<li><span>${name}</span><b>${time(m)}</b><i style="width:${(m / most) * 100}%"></i></li>`;
    return `<ul class="money-rows">${line('Разбирать по одной операции', before)}${line('Разбирать по делам', after)}</ul>
      <p>${before > after ? `Аналитик сэкономит ${time(before - after)} на этом файле.` : 'С такими числами выигрыша во времени нет.'}</p>`;
  }

  function cardHtml() {
    const { rows, cases, lostWhileWaiting } = Trace.effect(state.result);
    if (!rows) return '';
    const field = (name, label) =>
      `<label>${label} <input type="number" inputmode="numeric" min="1" max="999" id="effect-${name}" data-effect="${name}" value="${minutes[name]}"></label>`;
    return `<section class="box effect-card"><div><h2>Что это даёт банку</h2>
      <p>${number.format(rows)} ${plural(rows, 'операция собрана', 'операции собраны', 'операций собраны')} в ${number.format(cases)} ${plural(cases, 'дело', 'дела', 'дел')}.</p>
      <div class="effect-minutes">${field('row', 'Минут на одну операцию')}${field('case', 'Минут на одно дело')}</div>
      ${lostWhileWaiting > 0 ? `<p>Если банк узнаёт о переводе за час, а не через 3 часа, со счетов не успевают уйти ${money(lostWhileWaiting)}.</p>` : ''}
      <p class="muted">Минуты это предположение, впишите свои.${lostWhileWaiting > 0 ? ' Деньги посчитаны по этому файлу.' : ''}</p></div>
      <div id="effect-time" aria-live="polite">${timeHtml()}</div></section>`;
  }

  // Пустое поле, ноль или буквы не считаем: остаётся прошлое число.
  function change(input) {
    const typed = Math.round(Number(input.value));
    if (!(typed >= 1 && typed <= 999)) return;
    minutes[input.dataset.effect] = typed;
    $('effect-time').innerHTML = timeHtml();
  }
  const settle = (input) => (input.value = minutes[input.dataset.effect]);

  Trace.effectView = { cardHtml, change, settle };
})((globalThis.Trace ??= {}));
