// Рисует граф через Cytoscape.js и проигрывает переводы по порядку.
(function (Trace) {
  const LIGHT = {
    paper: '#ffffff',
    ink: '#18191c',
    muted: '#5f646b',
    quiet: '#c6cace',
    high: '#d12d1f',
    medium: '#e39b00',
    low: '#8f969d'
  };
  const FONT = '"Golos Text Variable", "Segoe UI", sans-serif';
  const palette = () => Object.fromEntries(Object.keys(LIGHT).map((name) => [name, Trace.ui.color(name)]));
  const { money, stamp } = Trace.helpers;
  const box = document.getElementById('graph-box');
  let view = null,
    steps = [],
    run = 0,
    entering = 0;
  let last = null,
    shown = null,
    waiting = [],
    tries = 0,
    timer = 0;

  // Библиотека графа большая, поэтому загружается после первого экрана. Зависшую загрузку повторяем.
  function loadLibrary() {
    if (window.cytoscape || timer) return;
    const script = document.createElement('script'),
      attempt = ++tries;
    const next = () => {
      if (attempt !== tries || window.cytoscape) return;
      clearTimeout(timer);
      timer = 0;
      if (tries % 3) loadLibrary();
      else if (last) box.textContent = 'Граф не загрузился. Проверьте интернет и обновите страницу.';
    };
    script.src = `vendor/cytoscape.min.js${attempt > 1 ? `?again=${attempt}` : ''}`;
    script.onload = ready;
    script.onerror = next;
    timer = setTimeout(next, 8000 * attempt);
    document.head.append(script);
  }
  function ready() {
    clearTimeout(timer);
    timer = 0;
    if (view || !last) return;
    render(last);
    if (shown !== null) showStep(shown);
    waiting.splice(0).forEach((go) => go());
  }

  const styles = (c) => [
    {
      selector: 'node',
      style: {
        'background-color': c.paper,
        'border-width': 6,
        'border-color': c.low,
        label: 'data(label)',
        width: 24,
        height: 24,
        'font-size': 14,
        'font-family': FONT,
        'font-weight': 500,
        color: c.ink,
        'text-valign': 'bottom',
        'text-margin-y': 8,
        'text-background-color': c.paper,
        'text-background-opacity': 0.9
      }
    },
    {
      selector: 'node.left',
      style: {
        'text-halign': 'left',
        'text-valign': 'center',
        'text-margin-x': -10,
        'text-margin-y': 1,
        width: 16,
        height: 16,
        'border-width': 5
      }
    },
    {
      selector: 'node.right',
      style: {
        'text-halign': 'right',
        'text-valign': 'center',
        'text-margin-x': 10,
        'text-margin-y': 1,
        width: 18,
        height: 18,
        'border-width': 5
      }
    },
    {
      selector: 'node.beside',
      style: { 'text-halign': 'right', 'text-valign': 'center', 'text-margin-x': 10, 'text-margin-y': 1 }
    },
    { selector: 'node.at-top', style: { 'text-valign': 'top', 'text-margin-y': -8 } },
    ...['left', 'right'].flatMap((side) => {
      const sign = side === 'left' ? -1 : 1;
      const place = (valign, x, y) => ({
        'text-halign': side,
        'text-valign': valign,
        'text-margin-x': sign * x,
        'text-margin-y': y
      });
      return [
        { selector: `node.at-${side}`, style: place('center', 10, 1) },
        { selector: `node.at-bottom-${side}`, style: place('bottom', 2, 2) },
        { selector: `node.at-top-${side}`, style: place('top', 2, -2) }
      ];
    }),
    {
      selector: 'node.wallet',
      style: { shape: 'round-rectangle', 'border-color': c.ink, width: 20, height: 20, 'border-width': 5 }
    },
    ...['high', 'medium'].map((level) => ({ selector: `node.${level}`, style: { 'border-color': c[level] } })),
    { selector: 'node.focus', style: { 'background-color': c.ink, 'font-weight': 700 } },
    {
      selector: 'edge',
      style: {
        width: 'data(width)',
        'line-color': c.quiet,
        'target-arrow-color': c.quiet,
        'target-arrow-shape': 'triangle',
        'arrow-scale': 0.9,
        'curve-style': 'bezier',
        label: 'data(label)',
        'text-wrap': 'wrap',
        'line-height': 1.25,
        'font-size': 13,
        'font-family': FONT,
        color: c.ink,
        'text-background-color': c.paper,
        'text-background-opacity': 1,
        'text-background-padding': 3
      }
    },
    { selector: 'edge.hot', style: { 'line-color': c.high, 'target-arrow-color': c.high } },
    { selector: 'edge.above', style: { 'text-margin-y': -28 } },
    { selector: 'edge.right', style: { 'text-margin-x': 52 } },
    { selector: 'edge.both-ways', style: { 'text-margin-x': 'data(besideX)', 'text-margin-y': 'data(besideY)' } },
    { selector: 'edge.crypto', style: { width: 3.5, 'line-color': c.muted, 'target-arrow-color': c.muted } },
    { selector: 'edge.guess', style: { 'line-style': 'dashed', 'line-dash-pattern': [7, 5] } },
    { selector: 'node.waiting', style: { opacity: 0.25 } },
    { selector: 'edge.waiting', style: { opacity: 0 } },
    {
      selector: '#money-runner',
      style: {
        width: 18,
        height: 18,
        'border-width': 3,
        'border-color': c.paper,
        'background-color': c.ink,
        label: '',
        'z-index': 99,
        events: 'no'
      }
    }
  ];

  // Номер счёта переезжает с привычного места под кружком, если закрыл бы там стрелку или сумму.
  function placeLabels(labelAt) {
    const free = view.nodes().filter((n) => !n.hasClass('left') && !n.hasClass('right') && !n.hasClass('beside'));
    if (free.length !== view.nodes().length) return;
    const points = free.map((n) => ({ id: n.id(), ...n.position(), text: n.data('label') }));
    const lines = view.edges().map((e) => {
      const a = e.source().position(),
        b = e.target().position(),
        rows = e.data('label').split('\n');
      const label = e.data('label') && {
        x: (a.x + b.x) / 2 + (labelAt === 'right' ? 52 : 0),
        y: (a.y + b.y) / 2 - (labelAt === 'above' ? 28 : 0),
        w: Math.max(...rows.map((r) => r.length)) * 7.6 + 6,
        h: rows.length * 17 + 6
      };
      return { from: e.source().id(), to: e.target().id(), label };
    });
    Trace.graph.labelSpots(points, lines).forEach((spot, id) => view.getElementById(id).addClass(spot));
  }

  // Деньги шли в обе стороны: подпись стоит со стороны своей стрелки, иначе две суммы закроют друг друга.
  function placeSums() {
    view
      .edges()
      .filter((e) => e.data('label') && e.target().edgesTo(e.source()).length)
      .forEach((e) => {
        const a = e.source().position(),
          b = e.target().position(),
          long = Math.hypot(b.x - a.x, b.y - a.y) || 1;
        e.data({ besideX: ((b.y - a.y) / long) * 60, besideY: ((a.x - b.x) / long) * 32 }).addClass('both-ways');
      });
  }

  // Подписи на графе нарисованы, а не написаны в странице, поэтому переводим их здесь по частям.
  function speak(say = Trace.language.say) {
    view.elements().forEach((el) => {
      const text = el.data('text');
      if (text)
        el.data(
          'label',
          text
            .split(/(\n|, | {3})/)
            .map((part) => say(part))
            .join('')
        );
    });
  }

  function fit() {
    view.fit(undefined, 28);
    if (view.zoom() > 1.25) {
      view.zoom(1.25);
      view.center();
    }
  }

  // labelAt: где стоит подпись перевода. above для цепочки в строку, right для цепочки столбиком.
  function draw(data) {
    run++;
    last = data;
    shown = null;
    if (window.cytoscape) {
      render(data);
      return;
    }
    box.classList.add('loading');
    box.textContent = 'Граф загружается…';
    loadLibrary();
  }

  function render({ nodes, edges, positions, focus, labels, labelAt = '', dated = false, onSelect }) {
    if (box.classList.contains('loading')) {
      box.classList.remove('loading');
      box.textContent = '';
    }
    clearTimeout(entering);
    entering = 0;
    view?.destroy();
    const place = positions ?? Object.create(null),
      high = Trace.config.levels.high;
    view = cytoscape({
      container: box,
      elements: [
        ...nodes.map((n) => {
          const p = place[n.id];
          return {
            data: { id: n.id, label: n.id, text: p?.note ? `${n.id}   ${p.note}` : '', depth: n.depth ?? 0 },
            position: p && { x: p.x, y: p.y },
            classes: `${n.id === focus ? 'focus ' : ''}${n.wallet ? 'wallet ' : `${Trace.levelOf(n.score)} `}${p?.side ?? ''}`
          };
        }),
        ...edges.map((e) => ({
          data: {
            id: e.id,
            source: e.from,
            target: e.to,
            width: e.main ? 8 : e.score < high ? 2.5 : edges.length > 7 ? 4 : 6,
            label: '',
            text:
              labels && !place[e.from]?.note && !place[e.to]?.note && !place[e.from]?.plain
                ? `${money(e.amount)}\n${e.count > 1 ? `операций: ${e.count}` : stamp(e.first, dated)}`
                : ''
          },
          classes: e.crypto ? `crypto ${e.crypto}` : `${place[e.to]?.above ? 'above' : labelAt}${e.score >= high ? ' hot' : ''}`
        }))
      ],
      style: styles(palette()),
      layout: positions
        ? { name: 'preset' }
        : {
            name: 'concentric',
            concentric: (n) => 3 - n.data('depth'),
            levelWidth: () => 1,
            minNodeSpacing: labels ? 120 : 34
          },
      minZoom: 0.2,
      maxZoom: 2.5,
      userZoomingEnabled: !positions
    });
    speak();
    placeLabels(labelAt);
    placeSums();
    fit();
    enter();
    view.on('tap', 'node', (event) => onSelect(event.target.id()));
    view.on('mouseover', 'node', () => {
      box.style.cursor = 'pointer';
    });
    view.on('mouseout', 'node', () => {
      box.style.cursor = '';
    });
  }

  // Счета появляются слева направо или сверху вниз, за ними линии.
  function enter() {
    if (Trace.motion.still() || view.nodes().length > 80) return;
    const box = view.nodes().boundingBox({ includeLabels: false }),
      tall = box.h > box.w;
    const at = (n) =>
      (tall ? (n.position('y') - box.y1) / (box.h || 1) : (n.position('x') - box.x1) / (box.w || 1)) * 600;
    const show = (el, delay) => {
      el.style('opacity', 0);
      el.delay(delay).animate({ style: { opacity: 1 } }, { duration: 260 });
    };
    view.nodes().forEach((n) => show(n, at(n)));
    view.edges().forEach((e) => show(e, Math.max(at(e.source()), at(e.target())) + 160));
    entering = setTimeout(settle, 1200);
  }
  // Убирает временную прозрачность, даже если появление прервали.
  function settle() {
    if (!entering) return;
    clearTimeout(entering);
    entering = 0;
    view.elements().stop(true).removeStyle('opacity');
  }

  // Счёт коротко увеличивается, когда его выбрали или до него дошли деньги.
  function pulse(node) {
    if (Trace.motion.still() || !node.length || node.scratch('pulse')) return;
    const size = node.width(),
      done = () => {
        if (!node.removed()) {
          node.removeStyle('width height');
          node.removeScratch('pulse');
        }
      };
    node.scratch('pulse', true);
    node.animate(
      { style: { width: size * 1.45, height: size * 1.45 } },
      {
        duration: 140,
        queue: false,
        complete: () =>
          node.animate({ style: { width: size, height: size } }, { duration: 220, queue: false, complete: done })
      }
    );
    setTimeout(done, 600);
  }

  function focus(id) {
    if (last) last.focus = id;
    view?.nodes().removeClass('focus');
    if (view) pulse(view.getElementById(id).addClass('focus'));
  }

  // Показать состояние после первых n переводов.
  function showStep(n) {
    shown = n;
    if (!view) return;
    settle();
    const done = steps.slice(0, n),
      reached = new Set([steps[0]?.from, ...done.flatMap((t) => [t.from, t.to])]);
    const edges = new Set(done.map((t) => `${t.from}>${t.to}`));
    view.edges().forEach((e) => {
      e.toggleClass('waiting', !edges.has(e.id()));
    });
    view.nodes().forEach((v) => {
      v.toggleClass('waiting', !reached.has(v.id()));
    });
  }

  function stop() {
    run++;
    view?.getElementById('money-runner').remove();
  }

  // Точка с деньгами проходит по каждой линии. onStep сообщает номер завершённого шага.
  async function play(from, onStep) {
    stop();
    const mine = run,
      still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    showStep(from);
    if (!view) {
      await new Promise((go) => waiting.push(go));
      if (mine !== run) return false;
    }
    for (let i = from; i < steps.length; i++) {
      const a = view.getElementById(steps[i].from),
        b = view.getElementById(steps[i].to);
      a.removeClass('waiting');
      if (still) await new Promise((r) => setTimeout(r, 700));
      else {
        const runner = view.add({ group: 'nodes', data: { id: 'money-runner' }, position: { ...a.position() } });
        await runner
          .animation(
            { position: { ...b.position() } },
            { duration: steps.length > 7 ? 420 : 800, easing: 'ease-in-out' }
          )
          .play()
          .promise('completed');
      }
      if (mine !== run) return false;
      view.getElementById('money-runner').remove();
      showStep(i + 1);
      pulse(b);
      onStep(i + 1);
      await new Promise((r) => setTimeout(r, 160));
      if (mine !== run) return false;
    }
    return true;
  }

  const setSteps = (list) => {
    steps = list;
  };
  const repaint = () => view?.style(styles(palette()));
  // Для отчёта граф всегда рисуется светлым и на русском, как весь отчёт.
  const image = () => {
    if (!view) return '';
    settle();
    view.style(styles(LIGHT));
    speak((text) => text);
    const wait = view.elements('.waiting');
    wait.removeClass('waiting');
    const png = view.png({ full: true, scale: 2, bg: '#ffffff' });
    wait.addClass('waiting');
    speak();
    repaint();
    return png;
  };
  new ResizeObserver(() => {
    if (view && box.clientWidth) {
      view.resize();
      fit();
    }
  }).observe(box);

  Trace.graphView = {
    loadLibrary,
    draw,
    focus,
    setSteps,
    showStep,
    play,
    stop,
    repaint,
    image,
    speak: () => view && speak()
  };
})((globalThis.Trace ??= {}));
