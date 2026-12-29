// Карта месяца: по горизонтали дни, по вертикали часы. Каждая точка это операция, линия соединяет операции одной схемы.
(function (Trace) {
  const { state, $, day, when, color, LEVELS } = Trace.ui;
  const { money } = Trace.helpers;
  const DAY = 86400000;
  const MARGIN = { left: 54, right: 18, top: 14, bottom: 30 };
  let points = [],
    hovered = null,
    shown = 1,
    frame = 0;

  const radius = (amount) => Math.max(1.6, Math.min(9, 1.6 + (Math.log10(amount) - 3) * 2));

  function layout() {
    const canvas = $('month-map'),
      width = canvas.clientWidth,
      height = canvas.clientHeight,
      dpr = window.devicePixelRatio || 1;
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    const times = state.result.transactions.map((t) => t.time);
    const start = Math.floor(times.reduce((a, b) => Math.min(a, b)) / DAY) * DAY;
    const days = Math.floor((times.reduce((a, b) => Math.max(a, b)) - start) / DAY) + 1;
    const x = (time) => MARGIN.left + ((time - start) / (days * DAY)) * (width - MARGIN.left - MARGIN.right);
    const y = (hours) => MARGIN.top + (hours / 24) * (height - MARGIN.top - MARGIN.bottom);
    const rank = { low: 0, medium: 1, high: 2 };
    points = state.result.transactions
      .map((tx) => ({
        tx,
        x: x(tx.time),
        y: y((tx.time % DAY) / 3600000),
        r: radius(tx.amount)
      }))
      .sort((a, b) => rank[a.tx.level] - rank[b.tx.level]);
    return { canvas, width, height, dpr, start, days, x, y };
  }

  function draw() {
    if (!state.result || !$('month-map').clientWidth) return;
    const { canvas, width, dpr, start, days, x, y } = layout();
    const c = canvas.getContext('2d'),
      COLOR = { high: color('high'), medium: color('medium'), low: color('low') };
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    c.font = '13px "Golos Text Variable", sans-serif';

    c.fillStyle = color('raised');
    c.fillRect(MARGIN.left, y(0), width - MARGIN.left - MARGIN.right, y(6) - y(0));
    c.strokeStyle = color('hair');
    c.fillStyle = color('muted');
    c.lineWidth = 1;
    c.textAlign = 'right';
    c.textBaseline = 'middle';
    for (const h of [0, 6, 12, 18, 24]) {
      c.beginPath();
      c.moveTo(MARGIN.left, y(h));
      c.lineTo(width - MARGIN.right, y(h));
      c.stroke();
      c.fillText(`${String(h).padStart(2, '0')}:00`, MARGIN.left - 8, y(h));
    }
    c.textAlign = 'center';
    c.textBaseline = 'top';
    const step = Math.ceil(days / Math.max(2, Math.floor(width / 110)));
    for (let d = 0; d < days; d += step)
      c.fillText(
        day(start + d * DAY),
        Math.max(MARGIN.left + 28, Math.min(width - 48, x(start + (d + 0.5) * DAY))),
        y(24) + 9
      );

    const edge = MARGIN.left + (width - MARGIN.left - MARGIN.right) * shown + 10;
    c.save();
    c.beginPath();
    c.rect(0, 0, edge, canvas.height);
    c.clip();
    const active = hovered?.schemes[0];
    const place = new Map(points.map((p) => [p.tx.id, p]));
    for (const s of state.result.schemes) {
      const path = s.transactions.map((h) => place.get(h.tx.id)).sort((a, b) => a.tx.time - b.tx.time);
      c.globalAlpha = active ? (s.id === active ? 1 : 0.18) : 0.75;
      c.strokeStyle = COLOR.high;
      c.lineWidth = s.id === active ? 3 : 2;
      c.lineJoin = 'round';
      c.beginPath();
      path.forEach((p, i) => (i ? c.lineTo(p.x, p.y) : c.moveTo(p.x, p.y)));
      c.stroke();
    }
    for (const p of points) {
      const mine = active ? p.tx.schemes.includes(active) : p.tx === hovered;
      c.globalAlpha = p.tx.level === 'low' ? (active ? 0.3 : 0.62) : active && !mine ? 0.3 : 1;
      c.fillStyle = COLOR[p.tx.level];
      c.beginPath();
      c.arc(p.x, p.y, p.r + (mine ? 1.5 : 0), 0, 7);
      c.fill();
      if (p.tx.level !== 'low' || mine) {
        c.strokeStyle = color('paper');
        c.lineWidth = 1.5;
        c.stroke();
      }
    }
    c.restore();
  }

  function nearest(event) {
    const box = $('month-map').getBoundingClientRect(),
      mx = event.clientX - box.left,
      my = event.clientY - box.top;
    let best = null,
      distance = 16;
    for (const p of points) {
      const d = Math.hypot(p.x - mx, p.y - my) - (p.tx.level === 'high' ? 4 : 0);
      if (d < distance) {
        best = p;
        distance = d;
      }
    }
    return best;
  }

  function hover(point) {
    const tip = $('map-tip');
    if ((point?.tx ?? null) !== hovered) {
      hovered = point?.tx ?? null;
      draw();
    }
    tip.hidden = !point;
    $('month-map').style.cursor = point ? 'pointer' : '';
    if (!point) return;
    const tx = point.tx,
      scheme = state.schemes.get(tx.schemes[0]);
    tip.replaceChildren();
    const add = (tag, text) => {
      const el = document.createElement(tag);
      el.textContent = text;
      tip.append(el);
    };
    add('strong', money(tx.amount));
    add('span', when(tx.time));
    add('span', `${tx.from} → ${tx.to}`);
    add('span', scheme ? `${scheme.title}, риск ${tx.score}` : `${LEVELS[tx.level]}, ${tx.score}`);
    const width = $('month-map').clientWidth;
    tip.style.left = `${Math.max(4, Math.min(width - tip.offsetWidth - 4, point.x + 14))}px`;
    tip.style.top = `${point.y + tip.offsetHeight + 24 > $('month-map').clientHeight ? point.y - tip.offsetHeight - 12 : point.y + 14}px`;
  }

  // Один раз после загрузки файла месяц «проходит» слева направо.
  function reveal() {
    cancelAnimationFrame(frame);
    if (matchMedia('(prefers-reduced-motion: reduce)').matches || document.hidden) {
      shown = 1;
      draw();
      return;
    }
    const begin = performance.now();
    const tick = (now) => {
      shown = Math.min(1, (now - begin) / 1300);
      draw();
      if (shown < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    // Если браузер приостановил анимацию, карта всё равно появится целиком.
    setTimeout(() => {
      if (shown < 1) {
        cancelAnimationFrame(frame);
        shown = 1;
        draw();
      }
    }, 1700);
  }

  const canvas = $('month-map');
  canvas.addEventListener('pointermove', (e) => hover(nearest(e)));
  canvas.addEventListener('pointerleave', () => hover(null));
  canvas.addEventListener('click', (e) => {
    const tx = nearest(e)?.tx;
    if (!tx) return;
    hover(null);
    if (tx.schemes.length) Trace.ui.openScheme(tx.schemes[0]);
    else Trace.ui.openTransaction(tx.id);
  });
  new ResizeObserver(() => draw()).observe(canvas);
  document.fonts?.ready.then(draw);
  Trace.monthMap = { reveal, repaint: draw };
})((globalThis.Trace ??= {}));
