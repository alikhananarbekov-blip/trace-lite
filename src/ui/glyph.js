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
    // Один перевод, но очень крупный: линия толще обычной.
    stranger: () =>
      `<line x1="8" y1="${M}" x2="${W - 8}" y2="${M}" stroke-width="10"/>` + station(8, M) + station(W - 8, M),
    cardJump: () =>
      `<line x1="8" y1="${M}" x2="${W - 8}" y2="${M}" stroke-dasharray="2 8"/>` + station(8, M) + station(W - 8, M)
  };

  Trace.glyph = (scheme) =>
    `<svg class="glyph${scheme.slow || scheme.type === 'spread' ? ' slow' : ''}" viewBox="0 0 ${W} ${H}" aria-hidden="true">${draw[scheme.type](scheme)}</svg>`;
})((globalThis.Trace ??= {}));
