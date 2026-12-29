// Ход проверки: статус и заметка у каждой схемы. Хранится только в этом браузере, отдельно для каждого файла.
(function (Trace) {
  const { state, $, esc } = Trace.ui;
  const STATUS = { new: 'Новая', doing: 'В работе', done: 'Проверена' };
  // Чем закончилась проверка. Вывод делает аналитик, на оценку он не влияет.
  const OUTCOME = { bad: 'Подозрительно', fine: 'Всё в порядке', unclear: 'Неясно' };
  let place = '';

  // Номер схемы может измениться после обновления программы, а вид и первая операция останутся.
  const key = (s) => `${s.type}:${s.transactions[0].tx.id}`;
  const of = (s) => ({ status: 'new', note: '', outcome: '', ...state.work.get(key(s)) });
  const doneCount = () => state.result.schemes.filter((s) => of(s).status === 'done').length;

  function load(storageKey) {
    place = storageKey;
    try {
      state.work = new Map(JSON.parse(localStorage.getItem(place)) ?? []);
    } catch {
      state.work = new Map();
    }
  }
  function change(s, part) {
    const now = { ...of(s), ...part };
    if (now.status !== 'done') now.outcome = ''; // вывод есть только у законченной проверки
    if (now.status === 'new' && !now.note) state.work.delete(key(s));
    else state.work.set(key(s), now);
    try {
      localStorage.setItem(place, JSON.stringify([...state.work]));
    } catch {
      /* останется до закрытия страницы */
    }
  }

  // Строка под графом: на каком этапе проверка и что уже узнали.
  function render(s) {
    $('case-work').hidden = !s;
    if (!s) return;
    const now = of(s);
    $('case-work').innerHTML = `<div class="switch" role="group" aria-label="Ход проверки">${Object.entries(STATUS)
      .map(
        ([id, name]) => `<button type="button" data-status="${id}" aria-pressed="${now.status === id}">${name}</button>`
      )
      .join('')}</div>
      ${
        now.status === 'done'
          ? `<div class="switch outcome" role="group" aria-label="Вывод аналитика">${Object.entries(OUTCOME)
              .map(
                ([id, name]) =>
                  `<button type="button" data-outcome="${id}" aria-pressed="${now.outcome === id}">${name}</button>`
              )
              .join('')}</div>`
          : ''
      }
      <button type="button" class="button" data-action="print-scheme">Отчёт в PDF</button>
      <textarea id="case-note" rows="1" maxlength="500" placeholder="Заметка: что узнали" aria-label="Заметка к схеме. Сохраняется только в этом браузере">${esc(now.note)}</textarea>`;
    fitNote();
  }
  // Поле растёт вместе с текстом.
  function fitNote() {
    const note = $('case-note');
    note.style.height = 'auto';
    note.style.height = `${note.scrollHeight + 2}px`;
  }

  const label = (s) => {
    const { status, note, outcome } = of(s);
    if (status === 'new') return note ? 'есть заметка' : '';
    return (STATUS[status] + (outcome ? `: ${OUTCOME[outcome]}` : '')).toLowerCase();
  };
  // Для отчётов: «Проверена. Вывод: всё в порядке».
  const describe = (s) => {
    const { status, outcome } = of(s);
    return STATUS[status] + (outcome ? `. Вывод: ${OUTCOME[outcome].toLowerCase()}` : '');
  };
  // Сколько каких выводов: «подозрительно 2, всё в порядке 1».
  const outcomes = () =>
    Object.entries(OUTCOME)
      .map(([id, name]) => [name.toLowerCase(), state.result.schemes.filter((s) => of(s).outcome === id).length])
      .filter(([, n]) => n)
      .map(([name, n]) => `${name} ${n}`)
      .join(', ');
  const progress = () => `<p class="progress">Проверено ${doneCount()} из ${state.result.schemes.length}</p>`;

  Trace.work = { of, load, change, render, fitNote, label, describe, outcomes, progress, doneCount };
})((globalThis.Trace ??= {}));
