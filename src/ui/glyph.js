// Маленький рисунок маршрута для каждой схемы: станции это счета, линии это переводы.
(function (Trace) {
  const W = 120,
    H = 48,
    M = H / 2;
  const station = (x, y, start) => `<circle cx="${x}" cy="${y}" r="5" class="${start ? 'start' : ''}"/>`;
  const line = (points) => `<polyline points="${points.map((p) => p.join(',')).join(' ')}"/>`;
  const spread = (n, from, to) =>
    Array.from({ length: n }, (_, i) => (n === 1 ? (from + to) / 2 : from + ((to - from) * i) / (n - 1)));

  const draw = {
    chain: (scheme) =>
      line([
        [8, M],
        [W - 8, M]
      ]) +
      spread(scheme.accounts.length, 8, W - 8)
        .map((x, i) => station(x, M, i === 0))
        .join(''),
    loop(scheme) {
      const x = spread(scheme.transactions.length, 24, W - 24);
      return (
        `<rect x="24" y="12" width="${W - 48}" height="24" rx="10"/>` +
        x.map((v, i) => station(v, 12, i === 0)).join('')
      );
    },
    scatter(scheme) {
      const middle = spread(scheme.accounts.filter((a) => a.role.startsWith('посредник')).length, 8, H - 8);
      return (
        line([
          [8, M],
          [32, M]
        ]) +
        middle
          .map((y) =>
            line([
              [32, M],
              [48, y],
              [96, y],
              [W - 8, M]
            ])
          )
          .join('') +
        station(8, M, true) +
        station(32, M) +
        middle.map((y) => station(72, y)).join('') +
        station(W - 8, M)
      );
    },
    collector(scheme) {
      const from = spread(Math.min(4, scheme.accounts.length - 2), 6, H - 6);
      return (
        from
          .map((y) =>
            line([
              [8, y],
              [68 - Math.abs(M - y) - 6, y],
              [62, M],
              [68, M]
            ])
          )
          .join('') +
        line([
          [68, M],
          [W - 8, M]
        ]) +
        from.map((y) => station(8, y, true)).join('') +
        station(68, M) +
        station(W - 8, M)
      );
    },
    network() {
      const rows = spread(3, 8, H - 8);
      return (
        rows
          .map((y) =>
            line([
              [8, y],
              [72, y],
              [72 + Math.abs(M - y), M],
              [W - 8, M]
            ])
          )
          .join('') +
        rows.map((y) => station(8, y, true) + station(52, y)).join('') +
        station(W - 8, M)
      );
    },
    piling() {
      return (
        spread(3, 8, H - 8)
          .map((y) =>
            line([
              [8, M],
              [8 + Math.abs(M - y), y],
              [68 - Math.abs(M - y), y],
              [68, M]
            ])
          )
          .join('') +
        line([
          [68, M],
          [W - 8, M]
        ]) +
        station(8, M, true) +
        station(68, M) +
        station(W - 8, M)
      );
    },
    splitting: (scheme) =>
      spread(Math.min(5, scheme.transactions.length), 8, H - 8)
        .map((y) =>
          line([
            [12, y],
            [W - 12, y]
          ])
        )
        .join('') +
      [8, W - 20].map((x) => `<rect class="station" x="${x}" y="3" width="12" height="${H - 6}" rx="6"/>`).join(''),
    nightBurst(scheme) {
      const to = spread(Math.min(4, scheme.transactions.length), 6, H - 6);
      return (
        to
          .map((y) =>
            line([
              [8, M],
              [24, M],
              [24 + Math.abs(M - y), y],
              [W - 8, y]
            ])
          )
          .join('') +
        station(8, M) +
        to.map((y) => station(W - 8, y, true)).join('')
      );
    },
    spread: (scheme) => draw.nightBurst(scheme),
    drain: (scheme) => draw.nightBurst(scheme),
    // Крупный перевод, который у получателя сразу делится дальше.
    safeAccount: () =>
      `<line x1="8" y1="${M}" x2="60" y2="${M}" stroke-width="10"/>` +
      [10, H - 10].map((y) => line([[60, M], [76, y], [W - 8, y]])).join('') +
      station(8, M, true) +
      station(60, M) +
      [10, H - 10].map((y) => station(W - 8, y)).join(''),
    // Три тонкие пробные линии и одна толстая.
    probes: () =>
      [6, 16, 26].map((y) => `<line x1="14" y1="${y}" x2="60" y2="${y}" stroke-width="2"/>` + station(60, y)).join('') +
      `<line x1="14" y1="${H - 8}" x2="${W - 8}" y2="${H - 8}" stroke-width="10"/>` +
      `<rect class="station" x="4" y="2" width="12" height="${H - 4}" rx="6"/>` +
      station(W - 8, H - 8),
    relay: () =>
      [8, M, H - 8].map((y) => line([[8, y], [30, y], [54, M], [66, M], [90, y], [W - 8, y]])).join('') +
      [8, M, H - 8].map((y) => station(8, y, true) + station(W - 8, y)).join('') +
      station(60, M),
    // Все платят в середину, назад идёт тонкая линия.
    pyramid: () =>
      [8, M, H - 8].map((y) => line([[8, y], [60 - Math.abs(M - y), y], [66, M]])).join('') +
      line([[66, M], [W - 8, M]]) +
      `<path d="M66 ${M}V4H20" stroke-width="2" stroke-dasharray="2 4"/>` +
      [8, M, H - 8].map((y) => station(8, y, true)).join('') +
      station(66, M) +
      station(W - 8, M),
    pingPong: () =>
      [12, 20, 28, 36].map((y) => line([[14, y], [W - 14, y]])).join('') +
      [4, W - 16].map((x) => `<rect class="station" x="${x}" y="4" width="12" height="${H - 8}" rx="6"/>`).join(''),
    // Один перевод, но очень крупный: линия толще обычной.
    stranger: () =>
      `<line x1="8" y1="${M}" x2="${W - 8}" y2="${M}" stroke-width="10"/>` + station(8, M) + station(W - 8, M),
    cardJump: () =>
      `<line x1="8" y1="${M}" x2="${W - 8}" y2="${M}" stroke-dasharray="2 8"/>` + station(8, M) + station(W - 8, M)
  };

  Trace.glyph = (scheme) =>
    `<svg class="glyph${scheme.slow || scheme.type === 'spread' ? ' slow' : ''}" viewBox="0 0 ${W} ${H}" aria-hidden="true">${draw[scheme.type](scheme)}</svg>`;
})((globalThis.Trace ??= {}));
