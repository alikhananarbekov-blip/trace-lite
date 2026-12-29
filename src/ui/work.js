// Ход проверки: статус и заметка у каждой схемы. Хранится только в этом браузере, отдельно для каждого файла.
(function (Trace) {
  const { state, $, esc } = Trace.ui;
  const STATUS = { new: 'Новая', doing: 'В работе', done: 'Проверена' };
  let place = '';

  // Номер схемы может измениться после обновления программы, а вид и первая операция останутся.
  const key = (s) => `${s.type}:${s.transactions[0].tx.id}`;
  const of = (s) => ({ status: 'new', note: '', ...state.work.get(key(s)) });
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
    const { status, note } = of(s);
    return status === 'new' ? (note ? 'есть заметка' : '') : STATUS[status].toLowerCase();
  };
  const progress = () => `<p class="progress">Проверено ${doneCount()} из ${state.result.schemes.length}</p>`;

  Trace.work = { STATUS, of, load, change, render, fitNote, label, progress, doneCount };
})((globalThis.Trace ??= {}));
