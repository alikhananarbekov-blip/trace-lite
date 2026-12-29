// Кнопка «Объяснить счёт с ИИ» в справке: ожидание, черновик и ошибки.
(function (Trace) {
  const { state, esc, link, accountLink, transactionLink } = Trace.ui;
  let jobs = new Map(); // счёт → { status: 'loading' | 'done' | 'error', ... }

  const factsOf = (id) => Trace.aiFacts(state.result, id, state.crypto?.links);
  const sent = (facts, title) =>
    `<details><summary>${title}</summary><pre>${esc(facts.text)}</pre><p class="muted">Номера счетов и операций, города и даты в запрос не попадают. Соответствие меток номерам остаётся на этой странице.</p></details>`;

  // ---------- Черновик ----------
  function part(p, labels) {
    // Сумма не должна разрываться между строками.
    if (!p.label) return esc(p.text.replace(/(\d) (?=\d{3}(?!\d)|₸)/g, '$1\u00a0'));
    const { kind, id } = labels.get(p.label);
    return kind === 'account'
      ? accountLink(id)
      : kind === 'operation'
        ? transactionLink(id)
        : `<a href="${esc(link.wallet(id))}">${esc(id)}</a>`;
  }
  const doubts = (list) =>
    list.length
      ? ` <span class="doubt">${list.length > 1 ? 'Этих чисел' : 'Этого числа'} нет в расчёте: ${list.map(esc).join(', ')}</span>`
      : '';
  const say = (item, labels) => item.parts.map((p) => part(p, labels)).join('') + doubts(item.doubts);

  function draftHtml({ answer, facts }) {
    const { labels } = facts;
    return `${answer.summary ? `<p>${say(answer.summary, labels)}</p>` : ''}
      <ul class="facts">${answer.facts.map((f) => `<li>${say(f, labels)} <span class="sources">Операции: ${f.operations.map((o) => transactionLink(labels.get(o).id)).join(', ')}</span></li>`).join('')}</ul>
      ${answer.checks.length ? `<h4>Что проверить</h4><ul class="checks">${answer.checks.map((c) => `<li>${say(c, labels)}</li>`).join('')}</ul>` : ''}
      ${answer.honest ? `<h4>Возможное честное объяснение</h4><p>${say(answer.honest, labels)}</p>` : ''}
      ${answer.unknown ? `<h4>Чего данные не показывают</h4><p>${say(answer.unknown, labels)}</p>` : ''}
      <p class="muted">Черновик написал ИИ (${esc(answer.model)}), он может ошибаться.${answer.saved ? ' Этот ответ уже был написан раньше для таких же данных.' : ''} Оценку риска ИИ не меняет, решение принимает аналитик.${answer.dropped ? ` Скрыто фраз, которые не прошли проверку: ${answer.dropped}.` : ''}</p>`;
  }

  // ---------- Состояния ----------
  // В карточке операции счетов два, поэтому пишем, чей это счёт: side равен «отправителя» или «получателя».
  function body(id, side) {
    const title = `Объяснить счёт ${side ? `${side} ${esc(id)} ` : ''}с ИИ`;
    const job = jobs.get(id),
      button = (action, text) =>
        `<button type="button" class="button" data-action="${action}" data-id="${esc(id)}">${text}</button>`;
    if (!job) return button('ai-ask', title);
    if (job.status === 'loading') {
      return `<h3>${title}</h3><p>ИИ читает признаки и пишет справку…</p><div class="writing" aria-hidden="true"><i></i><i></i><i></i></div><div class="row">${button('ai-close', 'Остановить')}</div>${sent(job.facts, 'Что отправлено')}`;
    }
    if (job.status === 'error') {
      return `<h3>${title}</h3><p class="ai-error" role="alert">${esc(job.error)}</p><p>${side ? `Справка по правилам работает без ИИ: ${accountLink(id)}.` : 'Справка по правилам ниже, она работает без ИИ.'}</p><div class="row">${button('ai-ask', 'Попробовать ещё раз')}${button('ai-close', 'Закрыть')}</div>`;
    }
    return `<h3>Черновик от ИИ${side ? ` по счёту ${side} ${esc(id)}` : ''}</h3>${draftHtml(job)}<div class="row">${button('ai-close', 'Убрать')}</div>${sent(job.facts, 'Что было отправлено')}`;
  }

  // Пока адрес сервера не указан в настройках, кнопки нет.
  const html = (id, side = '') =>
    !Trace.config.ai.server
      ? ''
      : `<section class="ai${jobs.has(id) ? ' open' : ''}" data-ai="${esc(id)}"${side ? ` data-side="${side}"` : ''} aria-live="polite">${body(id, side)}</section>`;
  function show(id, job) {
    if (job) jobs.set(id, job);
    else jobs.delete(id);
    document.querySelectorAll('[data-ai]').forEach((box) => {
      if (box.dataset.ai === id) {
        box.classList.toggle('open', jobs.has(id));
        box.innerHTML = body(id, box.dataset.side);
        Trace.motion.arrive(box);
      }
    });
  }

  // ---------- Действия ----------
  async function ask(id) {
    jobs.get(id)?.stop?.abort();
    const job = { status: 'loading', stop: new AbortController(), facts: factsOf(id) },
      current = () => jobs.get(id) === job;
    show(id, job);
    try {
      const answer = await Trace.aiExplain(job.facts, job.stop.signal);
      if (answer && current()) show(id, { status: 'done', answer, facts: job.facts });
    } catch (error) {
      if (current()) show(id, { status: 'error', error: error.message });
    }
  }
  function close(id) {
    jobs.get(id)?.stop?.abort();
    show(id, null);
  }
  // Новый файл: старые черновики относятся к другим данным.
  function reset() {
    jobs.forEach((job) => job.stop?.abort());
    jobs = new Map();
  }

  const printHtml = (id) =>
    jobs.get(id)?.status === 'done' ? `<h2>Черновик от ИИ</h2>${draftHtml(jobs.get(id))}` : '';

  // До нажатия можно прочитать весь запрос целиком.
  const previewHtml = (id) => (Trace.config.ai.server ? sent(factsOf(id), 'Посмотреть, что уйдёт в запрос') : '');

  Trace.aiView = { html, previewHtml, ask, close, reset, printHtml };
})((globalThis.Trace ??= {}));
