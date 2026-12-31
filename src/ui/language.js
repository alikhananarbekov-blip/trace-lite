// Язык интерфейса. Программа пишет по-русски, а этот файл заменяет готовые надписи на странице казахскими из kazakh.js.
// Расчёт, results.csv, отчёт в PDF и запрос к ИИ от языка не зависят. Если перевода нет, остаётся русский текст.
((Trace) => {
  const cache = new Map(),
    texts = new WeakMap(),
    labels = new WeakMap(),
    ATTRIBUTES = ['placeholder', 'aria-label'],
    // Отчёт печатается по-русски, а в <pre> показан запрос к ИИ слово в слово.
    SKIP = '#print-report, pre, script, style, .language';
  let current = 'ru',
    wanted = 'ru',
    fading = false,
    exact,
    patterns;

  // Номера вроде P1103 и сокращения вроде CSV остаются с большой буквы.
  const firstLow = (s) => (/^(?:[A-Z]|[А-ЯЁ]{2}|[А-ЯЁ]\d)/.test(s) ? s : s.charAt(0).toLowerCase() + s.slice(1)),
    firstUp = (s) => s.charAt(0).toUpperCase() + s.slice(1),
    likeSource = (source, s) => (/^[А-ЯЁ]/.test(source) ? firstUp(s) : /^[а-яё]/.test(source) ? firstLow(s) : s);

  // В образце # это число, {} любой кусок, * окончание слова: «# операц* из #».
  function compile([ru, kk]) {
    const source = firstLow(ru)
      .replace(/[.?+^$()[\]\\|]/g, '\\$&')
      .replace(/\*/g, '[а-яё]*')
      .replace(/\{\}/g, '(.+?)')
      .replace(/#/g, '(\\d[\\d\\s,.:–]*?)')
      .replace(/ /g, '\\s');
    return [new RegExp(`^${source}$`), kk];
  }

  function prepare() {
    exact = new Map(Object.entries(Trace.kazakh.words).map(([ru, kk]) => [firstLow(ru), kk]));
    patterns = Trace.kazakh.patterns.map(compile);
  }

  // Готовая фраза, образец или дата. Без перевода возвращает undefined.
  function phrase(text) {
    const key = firstLow(text),
      ready = exact.get(key.replace(/\s/g, ' '));
    if (ready !== undefined) return likeSource(text, ready);
    const end = !/\sдн\.$/.test(text) && text.match(/^(.+)([.:,])$/),
      short = end && phrase(end[1]);
    if (short) return short + end[2];
    // Причина с номером операции впереди: «T000755: сумма в 12 раз выше…».
    const named = text.match(/^([^\sа-яё]*\d[^\sа-яё]*:\s)(.+)$/i),
      reason = named && phrase(named[2]);
    if (reason) return named[1] + reason;
    for (const [regex, kk] of patterns) {
      const found = key.match(regex);
      if (found) {
        const parts = found.slice(1).map((part) => phrase(part) ?? part);
        // Внутри остались русские слова: образец не подошёл, смешивать языки не будем.
        if (parts.some((part, i) => part === found[i + 1] && /(?:^|\s)(?!мин|млн)[а-яё]{3,}/.test(part))) continue;
        return likeSource(text, kk.replace(/\{(\d)\}/g, (_, i) => parts[i]));
      }
    }
    const dated = text.replace(Trace.kazakh.units, (word) => Trace.kazakh.words[word] ?? word);
    return dated !== text && !/[а-яё]{3}/i.test(text.replace(Trace.kazakh.units, '')) ? dated : undefined;
  }

  function translate(text) {
    if (!/[а-яё]/i.test(text)) return text;
    if (!exact) prepare();
    if (cache.has(text)) return cache.get(text);
    const [, before, body, after] = text.match(/^(\s*)([\s\S]*?)(\s*)$/),
      line = body.replace(/[ \n\r\t]+/g, ' ');
    let ready = phrase(line);
    if (ready === undefined) {
      // Абзац переводим, только если есть перевод каждого предложения: смесь языков хуже русского текста.
      const parts = line.split(/(?<=[.!?])\s+(?=[A-ZА-ЯЁ\d])/).map(phrase);
      if (parts.length > 1 && !parts.includes(undefined)) ready = parts.join(' ');
    }
    const result = ready === undefined ? text : before + ready + after;
    if (cache.size > 5000) cache.clear();
    cache.set(text, result);
    return result;
  }

  function textNode(node) {
    if (node.parentElement?.closest(SKIP)) return;
    const known = texts.get(node);
    if (known?.kk === node.data) return;
    const kk = translate(node.data);
    if (kk === node.data) return;
    texts.set(node, { ru: node.data, kk });
    node.data = kk;
  }

  function attributes(el) {
    if (el.closest(SKIP)) return;
    for (const name of ATTRIBUTES) {
      const now = el.getAttribute(name);
      if (!now) continue;
      const known = labels.get(el) ?? {};
      if (known[name]?.kk === now) continue;
      const kk = translate(now);
      if (kk === now) continue;
      labels.set(el, { ...known, [name]: { ru: now, kk } });
      el.setAttribute(name, kk);
    }
  }

  function each(root, onText, onElement) {
    if (root.nodeType === 3) return onText(root);
    if (root.nodeType !== 1) return;
    onElement(root);
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) (node.nodeType === 3 ? onText : onElement)(node);
  }

  function backText(node) {
    const known = texts.get(node);
    if (known?.kk === node.data) node.data = known.ru;
    texts.delete(node);
  }

  function backAttributes(el) {
    for (const [name, known] of Object.entries(labels.get(el) ?? {}))
      if (el.getAttribute(name) === known.kk) el.setAttribute(name, known.ru);
    labels.delete(el);
  }

  function slide() {
    const button = document.querySelector('.language');
    button.classList.toggle('kk', wanted === 'kk');
    button.setAttribute('aria-label', wanted === 'kk' ? 'Переключить на русский' : 'Қазақ тіліне ауыстыру');
  }

  let watcher;
  function set(name) {
    current = wanted = name === 'kk' ? 'kk' : 'ru';
    document.documentElement.lang = current;
    watcher?.disconnect();
    if (current === 'kk') {
      each(document.body, textNode, attributes);
      watcher ??= new MutationObserver((list) => {
        for (const change of list) {
          if (change.type === 'characterData') textNode(change.target);
          else if (change.type === 'attributes') attributes(change.target);
          else change.addedNodes.forEach((node) => each(node, textNode, attributes));
        }
      });
      watcher.observe(document.body, {
        childList: true,
        subtree: true,
        characterData: true,
        attributes: true,
        attributeFilter: ATTRIBUTES
      });
    } else each(document.body, backText, backAttributes);
    slide();
    Trace.graphView.speak();
    try {
      localStorage.setItem('trace-language', current);
    } catch {
      /* язык останется до закрытия страницы */
    }
    Trace.motion.slideMenu();
  }

  function start() {
    try {
      if (localStorage.getItem('trace-language') === 'kk') set('kk');
    } catch {
      /* останется русский */
    }
  }

  // Ползунок едет сразу, а текст плавно гаснет, меняется и появляется снова.
  async function toggle() {
    wanted = wanted === 'kk' ? 'ru' : 'kk';
    slide();
    if (fading) return;
    if (Trace.motion.still()) return set(wanted);
    fading = true;
    const parts = [...document.querySelectorAll('main, #tabs, .side-file, footer')];
    const fade = (from, to, duration) =>
      parts.map((el) => el.animate({ opacity: [from, to] }, { duration, easing: 'ease-out', fill: 'forwards' }));
    const out = fade(1, 0, 130);
    await Promise.allSettled(out.map((a) => a.finished));
    fading = false;
    if (wanted !== current) set(wanted);
    const back = fade(0, 1, 260);
    out.forEach((a) => a.cancel());
    await Promise.allSettled(back.map((a) => a.finished));
    back.forEach((a) => a.cancel());
  }

  // Перевод для надписей, которых нет в странице: на графе они нарисованы.
  const say = (text) => (current === 'kk' ? translate(text) : text);

  Trace.language = { start, set, say, translate, toggle };
})((globalThis.Trace ??= {}));
