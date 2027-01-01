// Загрузка файла, адреса страниц и все события.
(function (Trace) {
  const { state, $, esc, download, nextSort, sheet, narrow, link } = Trace.ui;
  const { tables, overview, investigation } = Trace;
  const VIEWS = ['overview', 'risks', 'graph', 'refund', 'ai', 'data', 'method'];
  const { number } = Trace.helpers;

  // ---------- Файл ----------
  function showMessage(text, more = false) {
    $('message-text').textContent = text;
    $('message-link').hidden = !more;
    $('message').hidden = !text;
  }

  async function openFile(file, crypto = false) {
    if (!file) return;
    try {
      const { text, error } = Trace.csv.decode(await file.arrayBuffer());
      if (error) showMessage(`${file.name}: ${error}`);
      else if (crypto || Trace.crypto.looksLike(text)) openCrypto(text, file.name);
      else openText(text, file.name);
    } catch (e) {
      console.error(e);
      showMessage('Не получилось прочитать файл. Проверьте, что это CSV.');
    }
  }

  // Файл остаётся в памяти этой вкладки, чтобы обновление страницы его не сбрасывало.
  // Слишком большой файл не запоминается. Прежний тоже стираем, иначе после обновления открылся бы он.
  function remember(key, name, text) {
    try {
      sessionStorage.removeItem(key);
      sessionStorage.setItem(key, JSON.stringify({ name, text }));
    } catch {
      /* места не хватило */
    }
  }
  const recall = (key) => {
    try {
      return JSON.parse(sessionStorage.getItem(key));
    } catch {
      return null;
    }
  };

  function openText(text, name, restored = false) {
    const demo = text === Trace.demoCsv ? overview.demo() : null; // Уже посчитано для первого экрана.
    const parsed = demo?.parsed ?? Trace.parseCsv(text);
    if (parsed.error) {
      showMessage(`${name}: ${parsed.error}`);
      return;
    }
    const p = parsed.problems.length;
    showMessage(p && !restored ? `Пропущено строк с ошибками: ${p}.` : '', true);
    const result = demo?.result ?? Trace.analyze(parsed.transactions);
    Object.assign(state, {
      fileName: name,
      result,
      crypto: null,
      answers: null,
      quality: Trace.measure(result.transactions),
      demo: text.replace(/\r/g, '') === Trace.demoCsv.replace(/\r/g, ''),
      problems: parsed.problems,
      groups: Trace.graph.findGroups(result),
      accounts: new Map(result.accounts.map((a) => [a.id, a])),
      transactions: new Map(result.transactions.map((t) => [t.id, t])),
      schemes: new Map(result.schemes.map((s) => [s.id, s])),
      dataPage: 0,
      riskPage: 0,
      selected: null,
      caseId: null,
      account: null,
      aiAccount: null,
      cases: 'schemes',
      kind: 'transactions',
      level: 'all',
      riskSort: { key: 'score', dir: -1 },
      dataSort: { key: 'time', dir: 1 }
    });
    state.marks = loadMarks();
    Trace.work.load(marksKey().replace('trace-marks', 'trace-work'));
    Trace.aiView.reset();
    for (const id of ['data-search', 'risk-search', 'account-input', 'ai-search', 'refund-input']) $(id).value = '';
    $('file-name').textContent = name;
    $('tabs').hidden = false;
    document.querySelector('[data-tab=ai]').hidden = !Trace.config.ai.server;
    $('top-side').hidden = false;
    $('method-link').hidden = false;
    $('account-list').replaceChildren(...[...state.accounts.keys()].sort().map((id) => new Option('', id)));
    $('month').open = false;
    showMarks();
    if (restored) return;
    remember('trace-file', name, text);
    try {
      sessionStorage.removeItem('trace-crypto');
    } catch {
      /* хранилище недоступно */
    }
    go('#overview');
  }

  // Второй файл: переводы между крипто-кошельками.
  function openCrypto(text, name, restored = false) {
    if (!state.result) {
      showMessage(`${name}: это файл с крипто-переводами. Сначала откройте CSV с банковскими операциями.`);
      return;
    }
    const { error, transfers, problems } = Trace.crypto.parse(text);
    if (error) {
      showMessage(`${name}: ${error}`);
      return;
    }
    if (!restored) {
      showMessage(
        problems.length
          ? `${name}: пропущено строк с ошибками: ${problems.length}. Первая ошибка в строке ${problems[0].row}: ${problems[0].text}.`
          : ''
      );
    }
    state.crypto = { name, transfers, problems, ...Trace.crypto.findLinks(state.result.transactions, transfers) };
    Trace.aiView.reset();
    if (restored) return;
    remember('trace-crypto', name, text);
    go(state.crypto.cases.length ? link.wallet(state.crypto.cases[0].id) : '#graph/crypto');
  }

  // ---------- Отметки для проверки ----------
  // Число операций и сумма в ключе отличают разные файлы с одинаковым именем.
  const marksKey = () =>
    `trace-marks:${state.fileName}:${state.result.transactions.length}:${Math.round(state.result.total)}`;
  function loadMarks() {
    try {
      return new Set(JSON.parse(localStorage.getItem(marksKey())) ?? []);
    } catch {
      return new Set();
    }
  }
  function showMarks() {
    $('marked').hidden = !state.marks.size;
    $('marked').textContent = `Отмечено: ${number.format(state.marks.size)}`;
  }
  function saveMarks() {
    try {
      localStorage.setItem(marksKey(), JSON.stringify([...state.marks]));
    } catch {
      /* отметки останутся до закрытия страницы */
    }
    showMarks();
  }
  function toggleMark(id) {
    if (!state.marks.delete(id)) state.marks.add(id);
    saveMarks();
    Trace.motion.finish();
    if (state.view === 'risks') tables.renderRisks();
    else investigation.selectAccount(id);
  }
  // Все счета, где по расчёту лежат деньги пострадавших. Второе нажатие снимает отметки.
  function markWhere() {
    const ids = Trace.refundView.where(),
      add = ids.some((id) => !state.marks.has(id));
    for (const id of ids) add ? state.marks.add(id) : state.marks.delete(id);
    saveMarks();
    Trace.refundView.update();
    document.querySelector('[data-action=mark-where]')?.focus();
  }
  function showMarked() {
    const own = [...state.marks];
    Object.assign(state, {
      kind: own.some((id) => state.transactions.has(id)) ? 'transactions' : 'accounts',
      level: 'marked',
      riskPage: 0,
      selected: null
    });
    $('risk-search').value = '';
    go('#risks');
  }

  // ---------- Адреса ----------
  function go(hash) {
    if (location.hash === hash) route();
    else location.hash = hash;
  }

  function show(view) {
    const changed = state.view !== view;
    state.view = view;
    document.body.classList.remove('sheet');
    document.body.dataset.view = view;
    for (const name of ['start', ...VIEWS]) $(`panel-${name}`).hidden = name !== view;
    document.title = 'TRACE Lite: путь денег';
    document.querySelectorAll('#tabs a').forEach((a) => {
      if (a.dataset.tab === view) {
        a.setAttribute('aria-current', 'page');
        document.title = `${a.textContent.trim()}, TRACE Lite`;
      } else a.removeAttribute('aria-current');
    });
    if (view !== 'graph') Trace.graphView.stop();
    if (changed) {
      window.scrollTo(0, 0);
      Trace.motion.arrive($(`panel-${view}`));
    }
    return changed;
  }

  function openGraph(kind, id, play) {
    const draw = {
      scheme: [state.schemes, investigation.drawScheme],
      account: [state.accounts, investigation.drawAccount],
      group: [new Map(state.groups.map((g) => [g.id, g])), investigation.drawGroup],
      path: [state.transactions, Trace.pathView.draw],
      crypto: [new Map((state.crypto?.cases ?? []).map((c) => [c.id, c])), Trace.cryptoView.draw]
    }[kind];
    if (draw?.[0].has(id)) {
      draw[1](id);
      if (play) {
        history.replaceState(history.state, '', link.scheme(id));
        investigation.togglePlay();
      }
      return;
    }
    const crypto = kind === 'crypto';
    // Кошелёк в середине пути открывает ту схему, через которую он проходит.
    const through =
      crypto &&
      state.crypto?.cases.find((c) => c.links.some((l) => l.wallet === id || l.path.some((t) => t.to === id)));
    if (through) {
      Trace.cryptoView.draw(through.id);
      investigation.selectAccount(id);
      return;
    }
    if (crypto && !id && state.crypto?.cases.length) {
      history.replaceState(history.state, '', link.wallet(state.crypto.cases[0].id));
      Trace.cryptoView.draw(state.crypto.cases[0].id);
      return;
    }
    const first = investigation.firstScheme(),
      risky = [...state.result.accounts].sort((a, b) => b.score - a.score)[0].id;
    if (!crypto) history.replaceState(history.state, '', first ? link.scheme(first) : link.account(risky));
    if (first) investigation.drawScheme(first);
    else investigation.drawAccount(risky);
    if (crypto) {
      state.cases = 'crypto';
      investigation.renderCases();
    }
  }

  function openRisk(id) {
    const kind = state.transactions.has(id) ? 'transactions' : state.accounts.has(id) ? 'accounts' : null;
    if (!kind) {
      tables.renderRisks();
      return;
    }
    if (kind !== state.kind || state.selected !== id)
      Object.assign(state, { kind, level: 'all', riskSort: { key: 'score', dir: -1 } });
    $('risk-search').value = '';
    tables.renderRisks(id);
    sheet.open();
  }

  function route() {
    let parts = [];
    try {
      parts = location.hash.slice(1).split('/').map(decodeURIComponent);
    } catch {
      /* испорченный адрес откроет начало */
    }
    const [view, a, b, play] = parts;
    if (!state.result || !VIEWS.includes(view)) {
      show('start');
      overview.renderExample();
      Trace.motion.slideMenu();
      return;
    }
    const changed = show(view);
    if (view === 'overview') {
      overview.render();
      Trace.motion.countUp('.totals dd, .tiles .risk, .ring b');
    }
    if (view === 'risks') {
      if (a) openRisk(a);
      else tables.renderRisks();
    }
    if (view === 'graph') {
      openGraph(a, b, play === 'play');
      if (b) investigation.bringUp(changed);
    }
    if (view === 'refund') {
      Trace.refundView.render(a);
      if (a && !changed) Trace.refundView.bringUp();
    }
    if (view === 'ai') Trace.aiPage.render(a);
    if (view === 'data') {
      tables.renderData();
      Trace.motion.countUp('#stats dd');
    }
    if (view === 'method') {
      Trace.renderMethod();
      const place = a && document.getElementById(`method/${a}`);
      if (place?.matches('details')) place.open = true;
      if (place) place.scrollIntoView({ block: 'start' });
      else if (!changed) scrollTo({ top: 0 });
    }
    Trace.motion.slideMenu();
  }

  // ---------- Тема ----------
  function setTheme(name) {
    document.documentElement.dataset.theme = name;
    $('theme-name').textContent = name === 'dark' ? 'Светлая тема' : 'Тёмная тема';
    try {
      localStorage.setItem('trace-theme', name);
    } catch {
      /* тема останется до закрытия страницы */
    }
    Trace.graphView.repaint();
    Trace.monthMap.repaint();
  }

  // Можно ввести номер целиком в любом регистре или только цифры: 137 найдёт ACC0137. Номер операции открывает её путь.
  function findAccount(typed) {
    const found = Trace.search.findIds(typed, state.accounts.keys());
    if (found.length === 1) {
      if (narrow.matches) $('account-input').blur(); // клавиатура телефона не закрывает граф
      go(link.account(found[0]));
      return;
    }
    const operations = found.length ? [] : Trace.search.findIds(typed, state.transactions.keys());
    if (operations.length === 1 && /\D/.test(typed)) {
      if (narrow.matches) $('account-input').blur();
      go(link.path(operations[0]));
      return;
    }
    $('account-note').innerHTML = found.length
      ? `Подходят несколько счетов: ${found.slice(0, 4).map(esc).join(', ')}. Введите номер целиком.`
      : `Счёта ${esc(typed)} нет в файле. Проверьте номер.`;
  }

  // Для карты месяца.
  Object.assign(Trace.ui, { openScheme: (id) => go(link.scheme(id)), openTransaction: (id) => go(link.risk(id)) });

  // Без своего файла показ идёт на демо-данных. Если при этом сменился адрес, страница ещё не нарисована.
  function startTour() {
    const before = location.hash;
    if (!state.result) openText(Trace.demoCsv, 'transactions.csv');
    Trace.tour.start(location.hash !== before);
  }

  // ---------- События ----------
  const actions = {
    'pick-file': () => $('file-input').click(),
    demo: () => openText(Trace.demoCsv, 'transactions.csv'),
    'new-month': () => {
      const seed = 1000 + Math.floor(Math.random() * 9000);
      openText(Trace.monthCsv(seed), `uchebnyi-mesyac-${seed}.csv`);
    },
    'pick-crypto': () => $('crypto-input').click(),
    'pick-answers': () => $('answers-input').click(),
    'demo-crypto': () => openCrypto(Trace.demoCrypto, 'crypto-demo.csv'),
    'download-results': () => download('results.csv', Trace.resultsCsv(state.result.transactions)),
    'close-message': () => showMessage(''),
    tour: startTour,
    'tour-step': (b) => Trace.tour.move(Number(b.dataset.step)),
    'tour-end': () => Trace.tour.end(),
    language: () => Trace.language.toggle(),
    theme: (b) =>
      Trace.motion.reveal(b, () => setTheme(document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark')),
    'show-level': (b) => {
      Object.assign(state, {
        kind: b.dataset.of,
        level: b.dataset.name,
        riskPage: 0,
        selected: null,
        riskSort: { key: 'score', dir: -1 }
      });
      $('risk-search').value = '';
      go('#risks');
    },
    'close-sheet': () => sheet.close(),
    'open-card': () => sheet.open(),
    marked: showMarked,
    'data-page': (b) => {
      state.dataPage += Number(b.dataset.step);
      tables.renderData();
      $('data-table').scrollIntoView({ block: 'start' });
    },
    'risk-page': (b) => {
      state.riskPage += Number(b.dataset.step);
      state.selected = null;
      tables.renderRisks();
      window.scrollTo(0, 0);
    },
    'sort-risk': (b) => {
      Trace.motion.finish();
      state.riskSort = nextSort(state.riskSort, b.dataset.key);
      state.riskPage = 0;
      state.selected = null;
      tables.renderRisks();
      $('risk-table').querySelector(`[data-key="${b.dataset.key}"]`).focus();
    },
    'sort-data': (b) => {
      Trace.motion.finish();
      state.dataSort = nextSort(state.dataSort, b.dataset.key);
      state.dataPage = 0;
      tables.renderData();
      $('data-table').querySelector(`[data-key="${b.dataset.key}"]`).focus();
    },
    'next-case': (b) => go(link.scheme(investigation.nextScheme(Number(b.dataset.step)))),
    play: () => investigation.togglePlay(),
    report: (b) => Trace.report.accountCsv(b.dataset.id),
    print: (b) => Trace.report.printAccount(b.dataset.id),
    'print-scheme': () => Trace.report.printScheme(state.caseId),
    'print-file': () => Trace.report.printFile(),
    mark: (b) => toggleMark(b.dataset.id),
    'mark-where': markWhere,
    'copy-letter': () => Trace.refundView.copy(),
    'ai-ask': (b) => Trace.aiView.ask(b.dataset.id),
    'ai-close': (b) => Trace.aiView.close(b.dataset.id)
  };

  document.addEventListener('click', (event) => {
    // Раздел, который уже стоит в адресе, событие hashchange не вызовет, поэтому открываем его сами.
    const same = event.target.closest('a[href^="#method/"]');
    if (same?.getAttribute('href') === location.hash) route();
    const button = event.target.closest('button');
    if (button?.dataset.action) {
      actions[button.dataset.action](button);
      return;
    }
    if (button?.dataset.kind) {
      Object.assign(state, {
        kind: button.dataset.kind,
        riskPage: 0,
        selected: null,
        riskSort: { key: 'score', dir: -1 }
      });
      tables.renderRisks();
      Trace.motion.arrive($('risk-table'));
      return;
    }
    if (button?.dataset.level) {
      Object.assign(state, { level: button.dataset.level, riskPage: 0, selected: null });
      tables.renderRisks();
      Trace.motion.arrive($('risk-table'));
      return;
    }
    if (button?.dataset.cases) {
      state.cases = button.dataset.cases;
      investigation.renderCases();
      Trace.motion.arrive($('case-list'));
      return;
    }
    if (button?.dataset.status) {
      const scheme = state.schemes.get(state.caseId);
      Trace.work.change(scheme, { status: button.dataset.status });
      Trace.work.render(scheme);
      investigation.renderCases();
      document.querySelector(`[data-status="${button.dataset.status}"]`).focus();
      return;
    }
    if (button?.dataset.outcome) {
      const scheme = state.schemes.get(state.caseId),
        { outcome } = button.dataset;
      // Повторное нажатие снимает вывод.
      Trace.work.change(scheme, { outcome: Trace.work.of(scheme).outcome === outcome ? '' : outcome });
      Trace.work.render(scheme);
      investigation.renderCases();
      document.querySelector(`[data-outcome="${outcome}"]`).focus();
      return;
    }
    if (button?.dataset.depth) {
      investigation.setDepth(Number(button.dataset.depth));
      return;
    }
    const moment = event.target.closest('[data-moment]');
    if (moment) {
      Trace.refundView.pick(Number(moment.dataset.moment));
      return;
    }
    // Промах рядом с галочкой ставит отметку, а не открывает справку.
    const near = event.target.closest('.c-mark');
    if (near) {
      if (event.target.tagName !== 'INPUT') near.querySelector('input').click();
      return;
    }
    const row = event.target.closest('tr[data-row]');
    if (row) tables.select(row.dataset.row, { open: true });
  });
  $('case-work').addEventListener('input', (e) => {
    Trace.work.change(state.schemes.get(state.caseId), { note: e.target.value.trim() });
    Trace.work.fitNote();
  });
  $('case-work').addEventListener('change', () => investigation.renderCases());
  document.addEventListener('change', (e) => {
    const id = e.target.dataset.mark;
    if (id) {
      toggleMark(id);
      document.querySelector(`[data-mark="${CSS.escape(id)}"]`)?.focus();
    }
  });
  $('risk-table').addEventListener('keydown', (e) => {
    if (e.target.tagName !== 'TR') return;
    const step = { ArrowDown: 1, ArrowUp: -1 }[e.key];
    if (step) {
      e.preventDefault();
      tables.move(step);
    }
    if (e.key === ' ') {
      e.preventDefault();
      toggleMark(state.selected);
      document.querySelector('#risk-table tr.selected')?.focus();
    }
    if (e.key === 'Enter') {
      const main = $('risk-card').querySelector('a.primary');
      if (main) main.click();
      else sheet.open();
    }
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && document.body.classList.contains('sheet')) sheet.close();
  });
  $('month').addEventListener('toggle', (e) => {
    if (e.target.open) Trace.monthMap.reveal();
  });
  $('file-input').addEventListener('change', (e) => {
    openFile(e.target.files[0]);
    e.target.value = '';
  });
  $('crypto-input').addEventListener('change', (e) => {
    openFile(e.target.files[0], true);
    e.target.value = '';
  });
  $('answers-input').addEventListener('change', async (e) => {
    const file = e.target.files[0];
    e.target.value = '';
    if (file) Trace.openAnswers(file);
  });
  $('board-cards').addEventListener('input', (e) => e.target.dataset.effect && Trace.effectView.change(e.target));
  $('board-cards').addEventListener('change', (e) => e.target.dataset.effect && Trace.effectView.settle(e.target));
  $('data-search').addEventListener('input', () => {
    Trace.motion.finish();
    state.dataPage = 0;
    tables.renderData();
  });
  $('risk-search').addEventListener('input', () => {
    Trace.motion.finish();
    state.riskPage = 0;
    tables.renderRisks();
  });
  $('step').addEventListener('input', () => investigation.scrub());
  $('ai-search').addEventListener('input', () => {
    Trace.motion.finish();
    Trace.aiPage.renderList();
  });
  $('ai-form').addEventListener('submit', (e) => {
    e.preventDefault();
    $('ai-list').querySelector('a')?.click();
  });
  $('refund-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const typed = $('refund-input').value.trim(),
      id = typed && Trace.refundView.find(typed);
    if (!id) return;
    if (narrow.matches) $('refund-input').blur();
    go(link.refund(id));
  });
  $('refund-exact').addEventListener('change', (e) => Trace.refundView.pickTime(e.target.value));
  $('refund-exact').addEventListener('blur', () => Trace.refundView.update());
  // Счёт из подсказки открывается сразу, без отдельной кнопки.
  $('account-input').addEventListener('input', (e) => {
    $('account-note').textContent = '';
    if (state.accounts.has(e.target.value.trim())) findAccount(e.target.value.trim());
  });
  $('account-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const id = $('account-input').value.trim();
    if (id) findAccount(id);
  });
  document.addEventListener('dragover', (e) => {
    e.preventDefault();
    document.body.classList.add('dropping');
  });
  document.addEventListener('dragleave', (e) => {
    if (!e.relatedTarget) document.body.classList.remove('dropping');
  });
  document.addEventListener('drop', (e) => {
    e.preventDefault();
    document.body.classList.remove('dropping');
    openFile(e.dataTransfer.files[0]);
  });
  window.addEventListener('hashchange', () => {
    route();
    Trace.tour.arrived();
  });

  // ---------- Запуск ----------
  document.fonts?.load('500 14px "Golos Text Variable"', 'Аa');
  setTheme(document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light');
  Trace.language.start();
  const saved = recall('trace-file'),
    savedCrypto = recall('trace-crypto');
  if (saved) openText(saved.text, saved.name, true);
  if (saved && savedCrypto) openCrypto(savedCrypto.text, savedCrypto.name, true);
  route();
  if (window.earlyDemo === 'tour') startTour();
  else if (window.earlyDemo && !saved) openText(Trace.demoCsv, 'transactions.csv');
  Trace.graphView.loadLibrary();
})((globalThis.Trace ??= {}));
