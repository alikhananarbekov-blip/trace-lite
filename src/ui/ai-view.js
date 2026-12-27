// Кнопка «Объяснить счёт с ИИ» в справке: ввод ключа, ожидание, черновик и ошибки.
// Ключ живёт только в переменной этой страницы: его нет ни в хранилище браузера, ни в файлах проекта.
(function (Trace) {
  const { state, esc, link, accountLink, transactionLink } = Trace.ui;
  let key = '', jobs = new Map(); // счёт → { status: 'form' | 'loading' | 'done' | 'error', ... }

  const factsOf = (id) => Trace.aiFacts(state.result, id, state.crypto?.links);
  const sent = (facts, title) => `<details><summary>${title}</summary><pre>${esc(facts.text)}</pre><p class="muted">Номера счетов и операций, города и даты в запрос не попадают. Соответствие меток номерам остаётся на этой странице.</p></details>`;

  // ---------- Черновик ----------
  function part(p, labels) {
    // Сумма не должна разрываться между строками.
    if (!p.label) return esc(p.text.replace(/(\d) (?=\d{3}(?!\d)|₸)/g, '$1\u00a0'));
    const { kind, id } = labels.get(p.label);
    return kind === 'account' ? accountLink(id) : kind === 'operation' ? transactionLink(id) : `<a href="${esc(link.wallet(id))}">${esc(id)}</a>`;
  }
  const doubts = (list) => (list.length ? ` <span class="doubt">${list.length > 1 ? 'Этих чисел' : 'Этого числа'} нет в расчёте: ${list.map(esc).join(', ')}</span>` : '');
  const say = (item, labels) => item.parts.map((p) => part(p, labels)).join('') + doubts(item.doubts);

  function draftHtml({ answer, facts }) {
    const { labels } = facts;
    return `${answer.summary ? `<p>${say(answer.summary, labels)}</p>` : ''}
      <ul class="facts">${answer.facts.map((f) => `<li>${say(f, labels)} <span class="sources">Операции: ${f.operations.map((o) => transactionLink(labels.get(o).id)).join(', ')}</span></li>`).join('')}</ul>
      ${answer.checks.length ? `<h4>Что проверить</h4><ul class="checks">${answer.checks.map((c) => `<li>${say(c, labels)}</li>`).join('')}</ul>` : ''}
      ${answer.honest ? `<h4>Возможное честное объяснение</h4><p>${say(answer.honest, labels)}</p>` : ''}
      ${answer.unknown ? `<h4>Чего данные не показывают</h4><p>${say(answer.unknown, labels)}</p>` : ''}
      <p class="muted">Черновик написал ИИ (${esc(answer.model)}), он может ошибаться. Оценку риска ИИ не меняет, решение принимает аналитик.${answer.dropped ? ` Скрыто фраз, которые не прошли проверку: ${answer.dropped}.` : ''}</p>`;
  }

  // ---------- Состояния ----------
  function formHtml(id, error) {
    return `<h3>Объяснить счёт с ИИ</h3>${error ? `<p class="ai-error" role="alert">${esc(error)}</p>` : ''}
      <form class="ai-form" data-ai-form="${esc(id)}">
        <label>Ключ Claude API<input type="password" name="key" autocomplete="off" spellcheck="false" placeholder="sk-ant-…" required></label>
        <p class="muted">Ключ останется только на этой странице и пропадёт, когда вы её обновите. Запросы платные, их оплачивает владелец ключа. <a href="https://platform.claude.com/keys/api-keys" target="_blank" rel="noopener noreferrer">Где взять ключ</a></p>
        <div class="row"><button type="submit" class="button primary">Отправить</button><button type="button" class="button" data-action="ai-close" data-id="${esc(id)}">Отмена</button></div>
      </form>${sent(factsOf(id), 'Что будет отправлено')}`;
  }

  function body(id) {
    const job = jobs.get(id), button = (action, text) => `<button type="button" class="button" data-action="${action}" data-id="${esc(id)}">${text}</button>`;
    if (!job) return button('ai-ask', 'Объяснить счёт с ИИ');
    if (job.status === 'form') return formHtml(id, job.error);
    if (job.status === 'loading') return `<h3>Объяснить счёт с ИИ</h3><p>ИИ читает признаки и пишет справку…</p><div class="writing" aria-hidden="true"><i></i><i></i><i></i></div><div class="row">${button('ai-close', 'Остановить')}</div>`;
    if (job.status === 'error') return `<h3>Объяснить счёт с ИИ</h3><p class="ai-error" role="alert">${esc(job.error)}</p><div class="row">${button('ai-ask', 'Попробовать ещё раз')}${button('ai-close', 'Закрыть')}</div>`;
    return `<h3>Черновик от ИИ</h3>${draftHtml(job)}<div class="row">${button('ai-ask', 'Написать заново')}${button('ai-close', 'Убрать')}</div>${sent(job.facts, 'Что было отправлено')}`;
  }

  const html = (id) => `<section class="ai${jobs.has(id) ? ' open' : ''}" data-ai="${esc(id)}" aria-live="polite">${body(id)}</section>`;
  function show(id, job) {
    if (job) jobs.set(id, job); else jobs.delete(id);
    document.querySelectorAll('[data-ai]').forEach((box) => { if (box.dataset.ai === id) { box.classList.toggle('open', jobs.has(id)); box.innerHTML = body(id); Trace.motion.arrive(box); } });
  }

  // ---------- Действия ----------
  // Библиотека весит полмегабайта, поэтому загружается только при первом вопросе.
  let library = null;
  const loadLibrary = () => (library ??= new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = 'vendor/anthropic-sdk.min.js';
    script.onload = () => resolve(globalThis.Anthropic);
    script.onerror = () => { library = null; script.remove(); reject(new Error('Не открылся файл vendor/anthropic-sdk.min.js. Проверьте, что папка проекта скопирована целиком.')); };
    document.head.append(script);
  }));

  async function ask(id) {
    if (!key) {
      show(id, { status: 'form' });
      [...document.querySelectorAll('.ai-form input')].find((x) => x.offsetParent)?.focus();
      return;
    }
    jobs.get(id)?.stop?.abort();
    const job = { status: 'loading', stop: new AbortController(), facts: factsOf(id) }, current = () => jobs.get(id) === job;
    show(id, job);
    try {
      const answer = await Trace.aiExplain(await loadLibrary(), { apiKey: key }, job.facts, job.stop.signal);
      if (answer && current()) show(id, { status: 'done', answer, facts: job.facts });
    } catch (error) {
      if (!current()) return;
      if (error.badKey) key = '';
      show(id, { status: error.badKey ? 'form' : 'error', error: error.message });
    }
  }
  function close(id) { jobs.get(id)?.stop?.abort(); show(id, null); }
  function submit(form) {
    const value = form.elements.key.value.trim();
    // В заголовок запроса нельзя положить русские буквы или пробелы, значит, скопировано что-то другое.
    if (!/^[\x21-\x7e]+$/.test(value)) { show(form.dataset.aiForm, { status: 'form', error: 'Это не похоже на ключ. Он начинается с sk-ant- и состоит из латинских букв и цифр.' }); return; }
    key = value;
    ask(form.dataset.aiForm);
  }
  // Новый файл: старые черновики относятся к другим данным.
  function reset() { jobs.forEach((job) => job.stop?.abort()); jobs = new Map(); }

  const printHtml = (id) => (jobs.get(id)?.status === 'done' ? `<h2>Черновик от ИИ</h2>${draftHtml(jobs.get(id))}` : '');

  Trace.aiView = { html, ask, close, submit, reset, printHtml };
})((globalThis.Trace ??= {}));
