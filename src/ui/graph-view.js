// Рисует граф через Cytoscape.js и проигрывает переводы по порядку.
(function (Trace) {
  const LIGHT = { paper: '#ffffff', ink: '#18191c', muted: '#5f646b', quiet: '#c6cace', high: '#d12d1f', medium: '#e39b00', low: '#8f969d' };
  const FONT = '"Golos Text Variable", "Segoe UI", sans-serif';
  const palette = () => Object.fromEntries(Object.keys(LIGHT).map((name) => [name, Trace.ui.color(name)]));
  const { money, clock } = Trace.helpers;
  const box = document.getElementById('graph-box');
  let view = null, steps = [], run = 0;

  const styles = (c) => [
    { selector: 'node', style: { 'background-color': c.paper, 'border-width': 6, 'border-color': c.low, label: 'data(label)', width: 24, height: 24, 'font-size': 14, 'font-family': FONT, 'font-weight': 500, color: c.ink, 'text-valign': 'bottom', 'text-margin-y': 8, 'text-background-color': c.paper, 'text-background-opacity': 0.9 } },
    { selector: 'node.left', style: { 'text-halign': 'left', 'text-valign': 'center', 'text-margin-x': -10, 'text-margin-y': 1, width: 16, height: 16, 'border-width': 5 } },
    { selector: 'node.right', style: { 'text-halign': 'right', 'text-valign': 'center', 'text-margin-x': 10, 'text-margin-y': 1, width: 18, height: 18, 'border-width': 5 } },
    { selector: 'node.beside', style: { 'text-halign': 'right', 'text-valign': 'center', 'text-margin-x': 10, 'text-margin-y': 1 } },
    { selector: 'node.wallet', style: { shape: 'round-rectangle', 'border-color': c.ink, width: 20, height: 20, 'border-width': 5 } },
    ...['high', 'medium'].map((level) => ({ selector: `node.${level}`, style: { 'border-color': c[level] } })),
    { selector: 'node.focus', style: { 'background-color': c.ink, 'font-weight': 700 } },
    { selector: 'edge', style: { width: 'data(width)', 'line-color': c.quiet, 'target-arrow-color': c.quiet, 'target-arrow-shape': 'triangle', 'arrow-scale': 0.9, 'curve-style': 'bezier', label: 'data(label)', 'text-wrap': 'wrap', 'line-height': 1.25, 'font-size': 13, 'font-family': FONT, color: c.ink, 'text-background-color': c.paper, 'text-background-opacity': 1, 'text-background-padding': 3 } },
    { selector: 'edge.hot', style: { 'line-color': c.high, 'target-arrow-color': c.high } },
    { selector: 'edge.above', style: { 'text-margin-y': -28 } },
    { selector: 'edge.right', style: { 'text-margin-x': 52 } },
    { selector: 'edge.crypto', style: { width: 3.5, 'line-color': c.muted, 'target-arrow-color': c.muted } },
    { selector: 'edge.guess', style: { 'line-style': 'dashed', 'line-dash-pattern': [7, 5] } },
    { selector: 'node.waiting', style: { opacity: 0.25 } },
    { selector: 'edge.waiting', style: { opacity: 0 } },
    { selector: '#money-runner', style: { width: 18, height: 18, 'border-width': 3, 'border-color': c.paper, 'background-color': c.ink, label: '', 'z-index': 99, events: 'no' } },
  ];

  function fit() {
    view.fit(undefined, 28);
    if (view.zoom() > 1.25) { view.zoom(1.25); view.center(); }
  }

  // labelAt: где стоит подпись перевода. above для цепочки в строку, right для цепочки столбиком.
  function draw({ nodes, edges, positions, focus, labels, labelAt = '', onSelect }) {
    run++;
    view?.destroy();
    const place = positions ?? {}, high = Trace.config.levels.high;
    view = cytoscape({
      container: box,
      elements: [
        ...nodes.map((n) => {
          const p = place[n.id];
          return { data: { id: n.id, label: p?.note ? `${n.id}   ${p.note}` : n.id, depth: n.depth ?? 0 }, position: p && { x: p.x, y: p.y }, classes: `${n.id === focus ? 'focus ' : ''}${n.wallet ? 'wallet ' : `${Trace.levelOf(n.score)} `}${p?.side ?? ''}` };
        }),
        ...edges.map((e) => ({ data: {
          id: e.id, source: e.from, target: e.to, width: e.score < high ? 2.5 : edges.length > 7 ? 4 : 6,
          label: labels && !place[e.from]?.note && !place[e.to]?.note ? `${money(e.amount)}\n${e.count > 1 ? `операций: ${e.count}` : clock(e.first)}` : '',
        }, classes: e.crypto ? `crypto ${e.crypto}` : `${labelAt}${e.score >= high ? ' hot' : ''}` })),
      ],
      style: styles(palette()),
      layout: positions
        ? { name: 'preset' }
        : { name: 'concentric', concentric: (n) => 3 - n.data('depth'), levelWidth: () => 1, minNodeSpacing: labels ? 120 : 34 },
      minZoom: 0.2, maxZoom: 2.5, userZoomingEnabled: !positions,
    });
    fit();
    view.on('tap', 'node', (event) => onSelect(event.target.id()));
    view.on('mouseover', 'node', () => { box.style.cursor = 'pointer'; });
    view.on('mouseout', 'node', () => { box.style.cursor = ''; });
  }

  function focus(id) {
    view?.nodes().removeClass('focus');
    view?.getElementById(id).addClass('focus');
  }

  // Показать состояние после первых n переводов.
  function showStep(n) {
    if (!view) return;
    const done = steps.slice(0, n), reached = new Set([steps[0]?.from, ...done.flatMap((t) => [t.from, t.to])]);
    const edges = new Set(done.map((t) => `${t.from}>${t.to}`));
    view.edges().forEach((e) => { e.toggleClass('waiting', !edges.has(e.id())); });
    view.nodes().forEach((v) => { v.toggleClass('waiting', !reached.has(v.id())); });
  }

  function stop() { run++; view?.getElementById('money-runner').remove(); }

  // Точка с деньгами проходит по каждой линии. onStep сообщает номер завершённого шага.
  async function play(from, onStep) {
    stop();
    const mine = run, still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    showStep(from);
    for (let i = from; i < steps.length; i++) {
      const a = view.getElementById(steps[i].from), b = view.getElementById(steps[i].to);
      a.removeClass('waiting');
      if (still) await new Promise((r) => setTimeout(r, 700));
      else {
        const runner = view.add({ group: 'nodes', data: { id: 'money-runner' }, position: { ...a.position() } });
        await runner.animation({ position: { ...b.position() } }, { duration: steps.length > 7 ? 420 : 800, easing: 'ease-in-out' }).play().promise('completed');
      }
      if (mine !== run) return false;
      view.getElementById('money-runner').remove();
      showStep(i + 1);
      onStep(i + 1);
      await new Promise((r) => setTimeout(r, 160));
      if (mine !== run) return false;
    }
    return true;
  }

  const setSteps = (list) => { steps = list; };
  const repaint = () => view?.style(styles(palette()));
  // Для отчёта граф всегда рисуется светлым.
  const image = () => { view.style(styles(LIGHT)); const wait = view.elements('.waiting'); wait.removeClass('waiting'); const png = view.png({ full: true, scale: 2, bg: '#ffffff' }); wait.addClass('waiting'); repaint(); return png; };
  new ResizeObserver(() => { if (view && box.clientWidth) { view.resize(); fit(); } }).observe(box);

  Trace.graphView = { draw, focus, setSteps, showStep, play, stop, repaint, image };
})((globalThis.Trace ??= {}));
