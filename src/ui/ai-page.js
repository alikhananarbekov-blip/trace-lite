// Вкладка «Справка ИИ»: слева счета с повышенным риском, справа черновик справки и то, что уходит в запрос.
(function (Trace) {
  const { state, $, esc, link, risk, scoreLine } = Trace.ui;
  const SHOWN = 60;

  // Сначала самые рискованные. Набранный номер ищет среди всех счетов файла.
  function choices() {
    const typed = $('ai-search').value.trim(),
      all = [...state.result.accounts].sort((a, b) => b.score - a.score || b.sentTotal - a.sentTotal);
    if (!typed) return all.filter((a) => a.level !== 'low');
    const exact = new Set(Trace.search.findIds(typed, state.accounts.keys())),
      found = Trace.search.matcher(typed);
    return all.filter((a) => exact.has(a.id) || found(a.id));
  }

  function renderList() {
    const list = choices();
    $('ai-list').innerHTML =
      list
        .slice(0, SHOWN)
        .map(
          (a) =>
            `<a class="case" href="${esc(link.ai(a.id))}" aria-current="${a.id === state.aiAccount}"><b>${esc(a.id)}</b>${risk(a)}</a>`
        )
        .join('') +
      (list.length > SHOWN ? `<p class="muted">Ещё ${list.length - SHOWN}. Введите номер счёта, чтобы найти его.</p>` : '') +
      (list.length ? '' : '<p class="muted">Такого счёта нет в файле. Проверьте номер.</p>');
  }

  function render(id) {
    const known = state.accounts.has(id) ? id : null,
      top = [...state.result.accounts].sort((a, b) => b.score - a.score || b.sentTotal - a.sentTotal)[0].id;
    // Без номера в адресе остаётся счёт, который смотрели последним.
    state.aiAccount = known ?? (state.accounts.has(state.aiAccount) ? state.aiAccount : top);
    renderList();
    const account = state.accounts.get(state.aiAccount),
      brief = Trace.briefing(state.result, account.id);
    $('ai-main').innerHTML = `<header><h2><span>Счёт</span> ${esc(account.id)}</h2><a class="button" href="${esc(link.account(account.id))}">Показать на графе</a></header>
      ${scoreLine(account)}
      <p>${brief.flow}</p>
      ${
        !brief.facts.length
          ? '<p class="muted">Заметных признаков риска у этого счёта нет, поэтому ИИ нечего объяснять. Выберите другой счёт.</p>'
          : `${brief.weak ? '<p class="muted">Оценка маленькая, поэтому справка от ИИ не нужна.</p>' : Trace.aiView.html(account.id) + Trace.aiView.previewHtml(account.id)}
            <h3>Что уже нашли правила</h3><ul class="facts">${Trace.investigation.factsHtml(brief)}</ul>`
      }`;
    const box = $('ai-list'),
      current = box.querySelector('[aria-current=true]');
    if (current)
      box.scrollTop += current.getBoundingClientRect().top - box.getBoundingClientRect().top - box.clientHeight / 2 + 18;
  }

  Trace.aiPage = { render, renderList };
})((globalThis.Trace ??= {}));
