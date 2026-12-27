// Движение: числа набегают, меню скользит, тема раскрывается кругом. Если в системе анимации выключены, всё появляется сразу.
(function (Trace) {
  const { $ } = Trace.ui, { number } = Trace.helpers;
  const quiet = matchMedia('(prefers-reduced-motion: reduce)');
  const still = () => quiet.matches || document.hidden;

  // Числа набегают от нуля до настоящего значения. В конце всегда стоит исходный текст.
  function countUp(selector) {
    if (still()) return;
    for (const el of document.querySelectorAll(selector)) {
      const node = [...el.childNodes].find((n) => n.nodeType === 3 && /\d/.test(n.data));
      const found = node?.data.match(/\d[\d\s]*(?:,\d+)?/);
      if (!found) continue;
      const text = node.data, shown = found[0].trimEnd(), goal = Number(shown.replace(/\s/g, '').replace(',', '.')), scale = shown.includes(',') ? 10 : 1;
      const begin = performance.now(), end = () => { node.data = text; };
      const tick = (now) => {
        const part = Math.min(1, Math.max(0, now - begin) / 900);
        if (part === 1 || !el.isConnected) { end(); return; }
        const value = Math.round(goal * (1 - (1 - part) ** 4) * scale) / scale;
        node.data = text.replace(shown, () => number.format(value));
        requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
      setTimeout(end, 1100); // Если браузер приостановил кадры, число всё равно верное.
    }
  }

  // Класс включает появление только на время, чтобы поиск и отметки не запускали его снова.
  const timers = new WeakMap();
  function once(el, name, time) {
    clearTimeout(timers.get(el));
    el.classList.remove(name);
    void el.offsetWidth;
    el.classList.add(name);
    timers.set(el, setTimeout(() => el.classList.remove(name), time));
  }
  const arrive = (el) => once(el, 'arriving', 1600);
  // Карточка оживает, когда в ней другая запись, а не при каждой перерисовке.
  function card(el, id) { if (el.dataset.shown !== id) { el.dataset.shown = id; once(el, 'fresh', 900); } }

  // Чёрная подложка меню переезжает к выбранному разделу.
  const tabs = $('tabs');
  function slideMenu() {
    const now = tabs.querySelector('[aria-current]');
    tabs.classList.toggle('placed', Boolean(now?.offsetWidth));
    if (!now?.offsetWidth) return;
    for (const [name, value] of [['x', now.offsetLeft], ['y', now.offsetTop], ['w', now.offsetWidth], ['h', now.offsetHeight]]) tabs.style.setProperty(`--${name}`, `${value}px`);
  }
  new ResizeObserver(slideMenu).observe(tabs);

  // Новая тема раскрывается кругом от кнопки.
  function reveal(button, change) {
    if (still() || !document.startViewTransition) { change(); return; }
    const b = button.getBoundingClientRect(), x = b.left + b.width / 2, y = b.top + b.height / 2;
    const radius = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
    const move = document.startViewTransition(change);
    move.ready.then(() => document.documentElement.animate({ clipPath: [`circle(0 at ${x}px ${y}px)`, `circle(${radius}px at ${x}px ${y}px)`] }, { duration: 520, easing: 'cubic-bezier(.4, 0, .2, 1)', pseudoElement: '::view-transition-new(root)' })).catch(() => { /* переход прерван, тема уже сменилась */ });
  }

  Trace.motion = { still, countUp, arrive, card, slideMenu, reveal, once };
})((globalThis.Trace ??= {}));
