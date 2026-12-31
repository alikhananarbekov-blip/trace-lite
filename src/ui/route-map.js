// Крупная схема в стиле карты метро: станции это счета, линии это переводы, время идёт слева направо.
(function (Trace) {
  const { esc, state } = Trace.ui;
  const { money, stamp, manyDays, plural } = Trace.helpers;
  const LIMIT = 5;

  // Счета по столбцам: чем правее, тем позже туда пришли деньги.
  function columnsOf(scheme, list) {
    if (scheme.type === 'loop' || scheme.type === 'chain')
      return [...new Set(list.flatMap((t) => [t.from, t.to]))].map((id) => [id]);
    if (scheme.type === 'pingPong') return scheme.accounts.map((a) => [a.id]);
    const column = new Map();
    // В транзите и пирамиде деньги возвращаются к тем же счетам, поэтому счёт остаётся в первом своём столбце.
    const first = scheme.fresh || ['relay', 'pyramid', 'safeAccount', 'drain', 'nightBurst'].includes(scheme.type);
    for (const t of list) {
      if (!column.has(t.from)) column.set(t.from, 0);
      if (!first) column.set(t.to, Math.max(column.get(t.to) ?? 0, column.get(t.from) + 1));
      else if (!column.has(t.to)) column.set(t.to, column.get(t.from) + 1);
    }
    const columns = [];
    for (const [id, c] of column) (columns[c] ??= []).push(id);
    return columns;
  }

  const arrow = (x, y, turn, k) =>
    `<path class="dir" d="M-2 -3l3 3-3 3" transform="translate(${x} ${y}) rotate(${turn}) scale(${k})"/>`;
  const caption = (x, y, tx, extra = '', dated = false) =>
    `<text x="${x}" y="${y}" text-anchor="middle"><tspan class="sum">${money(tx.amount)}</tspan> <tspan class="time" dx="4">${stamp(tx.time, dated)}${extra}</tspan></text>`;

  // Счетов в столбце несколько, и параллельным линиям тесно: переводы одной пары идут одной линией.
  const together = (x, y, group) => {
    const n = group.length,
      amount = group.reduce((a, t) => a + t.amount, 0);
    return `<text x="${x}" y="${y}" text-anchor="middle"><tspan class="sum">${money(amount)}</tspan> <tspan class="time" dx="4">${n} ${plural(n, 'перевод', 'перевода', 'переводов')}</tspan></text>`;
  };

  function horizontal(scheme, list, columns, level, width) {
    const k = 1,
      side = 14 * k,
      rowHeight = 76,
      top = scheme.type === 'loop' ? 44 : 32 * k + 4;
    const shown = columns.map((c) => c.slice(0, LIMIT)),
      rows = Math.max(...shown.map((c) => c.length));
    const dated = manyDays(list),
      middle = top + ((rows - 1) * rowHeight) / 2,
      place = new Map();
    shown.forEach((c, i) =>
      c.forEach((id, j) =>
        place.set(id, {
          x: side + (i * (width - side * 2)) / (columns.length - 1),
          y: middle + (j - (c.length - 1) / 2) * rowHeight,
          size: c.length,
          edge: i === 0 ? 1 : i === columns.length - 1 ? -1 : 0
        })
      )
    );

    const pairs = new Map();
    for (const t of list) {
      const key = `${t.from}>${t.to}`;
      pairs.set(key, [...(pairs.get(key) ?? []), t]);
    }
    let lines = '',
      marks = '',
      labels = '',
      wide = 1;
    for (const group of pairs.values()) {
      const t = group[0],
        a = place.get(t.from),
        b = place.get(t.to);
      if (!a || !b) continue;
      if (group.length > 1 && a.size === 1 && b.size === 1) {
        // Несколько переводов между одной парой счетов идут рядом, как пути на пересадке.
        wide = group.length;
        group.forEach((_, i) => {
          const y = a.y + (i - (wide - 1) / 2) * 14;
          lines += `<path d="M${a.x} ${y}H${b.x}"/>`;
          marks += arrow((a.x + b.x) / 2, y, 0, k);
        });
        labels += `<text x="${(a.x + b.x) / 2}" y="${a.y - wide * 7 - 12}" text-anchor="middle"><tspan class="sum">${group.length} ${plural(group.length, 'перевод', 'перевода', 'переводов')}, ${money(scheme.amount)}</tspan></text>`;
        continue;
      }
      if (b.x < a.x) {
        const y = a.y + 56,
          r = 16;
        lines += `<path d="M${a.x} ${a.y}V${y - r}a${r} ${r} 0 0 1 -${r} ${r}H${b.x + r}a${r} ${r} 0 0 1 -${r} -${r}V${b.y}"/>`;
        marks += arrow((a.x + b.x) / 2, y, 180, k);
        labels += caption((a.x + b.x) / 2, y - 14, t, '', dated);
        continue;
      }
      // Повороты только под 45 градусов.
      const d = Math.abs(b.y - a.y),
        out = b.size > a.size,
        bend = (out ? a : b).edge ? 72 : 28;
      const y = out ? b.y : a.y,
        from = out ? a.x + bend + d : a.x,
        to = out ? b.x : b.x - bend - d;
      lines += !d
        ? `<path d="M${a.x} ${a.y}H${b.x}"/>`
        : out
          ? `<path d="M${a.x} ${a.y}H${a.x + bend}L${from} ${b.y}H${b.x}"/>`
          : `<path d="M${a.x} ${a.y}H${to}L${b.x - bend} ${b.y}H${b.x}"/>`;
      const x = d ? (from + to) / 2 : (a.x + b.x) / 2;
      marks += arrow(x, y, 0, k);
      labels +=
        group.length > 1
          ? together(x, y - 14 * k, group)
          : caption(x, y - 14 * k, t, scheme.type === 'cardJump' ? `, ${esc(t.city)}` : '', dated);
    }
    let stations = '';
    for (const [id, p] of place) {
      const h = wide > 1 ? (wide - 1) * 14 + 22 : 22 * k;
      stations += `<rect class="${level(id)}" x="${p.x - 11 * k}" y="${p.y - h / 2}" width="${22 * k}" height="${h}" rx="${11 * k}"/>`;
      labels += `<text class="name" x="${p.x + p.edge * -11 * k}" y="${scheme.type === 'loop' ? p.y - 22 : p.y + h / 2 + 20 * k}" text-anchor="${['middle', 'start', 'end'].at(p.edge)}">${esc(id)}</text>`;
    }
    const extra = columns.findIndex((c) => c.length > LIMIT);
    const bottom = top + (rows - 1) * rowHeight + (scheme.type === 'loop' ? 72 : 46 * k) + (wide - 1) * 7;
    if (extra >= 0) {
      labels += `<text class="time" x="${extra ? width - 3 : 3}" y="${bottom + 8}" text-anchor="${extra ? 'end' : 'start'}">и ещё ${columns[extra].length - LIMIT}</text>`;
    }
    const lift = (wide - 1) * 7;
    return {
      height: bottom + lift + (extra >= 0 ? 20 : 0),
      body: `<g transform="translate(0 ${lift})"><g class="lines">${lines}</g><g class="flow">${lines}</g>${marks}<g class="stations">${stations}</g>${labels}</g>`
    };
  }

  // На узком экране маршрут идёт сверху вниз, как список остановок.
  function vertical(list, level, big) {
    const ids = [list[0].from, ...list.map((t) => t.to)],
      x = 15,
      step = big ? 88 : 72,
      y = (i) => 15 + i * step;
    const stations = ids
      .map((id, i) => `<rect class="${level(id)}" x="${x - 11}" y="${y(i) - 11}" width="22" height="22" rx="11"/>`)
      .join('');
    const names = ids.map((id, i) => `<text class="name" x="44" y="${y(i) + 5}">${esc(id)}</text>`).join('');
    const sums = list
      .map(
        (t, i) =>
          `${arrow(x, y(i) + step / 2, 90, 1)}<text x="44" y="${y(i) + step / 2 + 5}"><tspan class="sum">${money(t.amount)}</tspan> <tspan class="time" dx="4">${stamp(t.time, manyDays(list))}</tspan></text>`
      )
      .join('');
    const path = `<path d="M${x} ${y(0)}V${y(ids.length - 1)}"/>`;
    return {
      height: y(ids.length - 1) + 16,
      body: `<g class="lines">${path}</g><g class="flow">${path}</g><g class="stations">${stations}</g>${names}${sums}`
    };
  }

  // big: крупный столбик на первом экране.
  function svg(scheme, accounts, width, big) {
    const list = scheme.transactions.map((h) => h.tx).sort((a, b) => a.time - b.time),
      columns = columnsOf(scheme, list);
    const level = (id) => accounts.get(id)?.level ?? 'low',
      single = columns.every((c) => c.length === 1) && scheme.type !== 'splitting';
    const roomy = !big && (width - 88) / (columns.length - 1) >= (single ? 150 : 320);
    if (!roomy && !single) return Trace.glyph(scheme);
    const { height, body } = roomy ? horizontal(scheme, list, columns, level, width) : vertical(list, level, big);
    return `<svg class="route-map ${big ? 'big' : ''}${scheme.slow ? ' slow' : ''}" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-label="${esc(scheme.summary)}">${body}</svg>`;
  }

  // Порядок появления: чем правее или ниже, тем позже. Там и время операций больше.
  function trace(box) {
    if (Trace.motion.still()) return;
    const total = box.clientWidth,
      tall = box.querySelector('svg')?.clientHeight || 1,
      column = box.querySelector('svg')?.classList.contains('big') || total < 500;
    // Сначала все замеры, потом все анимации: так браузер считает раскладку один раз.
    const paths = [...box.querySelectorAll('.lines path')].map((el) => {
      const b = el.getBBox();
      return { el, length: el.getTotalLength(), at: column ? b.y / tall : b.x / total };
    });
    const marks = [...box.querySelectorAll('.stations rect, .route-map text')].map((el) => {
      const b = el.getBBox();
      return { el, at: column ? b.y / tall : (b.x + b.width / 2) / total };
    });
    for (const { el, length, at } of paths)
      el.animate(
        { strokeDasharray: [`0 ${length}`, `${length} ${length}`] },
        {
          duration: column ? 1500 : 700,
          delay: at * 1500,
          easing: column ? 'linear' : 'ease-in-out',
          fill: 'backwards'
        }
      );
    for (const { el, at } of marks)
      el.animate(
        {
          opacity: [0, 1],
          transform:
            el.tagName === 'rect' ? ['scale(.3)', 'scale(1.25)', 'scale(1)'] : ['translateY(6px)', 'none', 'none']
        },
        { duration: 420, delay: at * 1500 + 60, easing: 'ease-out', fill: 'backwards' }
      );
    box
      .querySelectorAll('.flow')
      .forEach((el) => el.animate({ opacity: [0, 1] }, { duration: 500, delay: 2100, fill: 'backwards' }));
  }

  // Рисует схему в блоке и перерисовывает, когда меняется его ширина.
  // Точки бегут, только пока схему видно: за краем экрана они зря нагружают телефон.
  const seen = new IntersectionObserver((entries) =>
    entries.forEach((e) => e.target.classList.toggle('away', !e.isIntersecting))
  );
  const drawings = new WeakMap();
  const observer = new ResizeObserver((entries) =>
    entries.forEach((e) => {
      const d = drawings.get(e.target),
        width = Math.floor(e.contentRect.width);
      if (!d || !width || d.width === width) return;
      d.width = width;
      e.target.innerHTML = svg(d.scheme, d.accounts, width, d.big);
    })
  );
  Trace.routeMap = function (box, scheme, { accounts = state.accounts, big = false } = {}) {
    const width = box.clientWidth;
    drawings.set(box, { scheme, accounts, big, width });
    if (width) {
      box.innerHTML = svg(scheme, accounts, width, big);
      trace(box);
    }
    observer.observe(box);
    seen.observe(box);
  };
})((globalThis.Trace ??= {}));
