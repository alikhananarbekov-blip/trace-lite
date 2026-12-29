// Живые картинки над разделами. Каждая нарисована по данным файла: наведите, чтобы прочитать, нажмите, чтобы открыть.
(function (Trace) {
  const { state, $, day, bySize } = Trace.ui;
  const { money, plural, clock } = Trace.helpers;
  const quiet = matchMedia('(prefers-reduced-motion: reduce)');
  const TURN = 6.283185;
  const ease = (x) => 1 - (1 - Math.min(1, Math.max(0, x))) ** 3;

  // Общая часть: холст, цвета карточки, подсказка под картинкой и движение, пока картинка на экране.
  function scene(name, { hint, build, draw, at }) {
    const figure = $(`scene-${name}`),
      canvas = figure.querySelector('canvas'),
      caption = figure.querySelector('figcaption'),
      c = canvas.getContext('2d');
    let model = null,
      made = {},
      hovered = null,
      seen = false,
      frame = 0,
      born = 0,
      last = 0;

    function prepare() {
      const w = canvas.clientWidth,
        h = canvas.clientHeight;
      if (!state.result || !w) return false;
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      if (made.result !== state.result || made.w !== w || made.h !== h || made.dpr !== dpr) {
        canvas.width = Math.round(w * dpr);
        canvas.height = Math.round(h * dpr);
        made = { result: state.result, w, h, dpr };
        hovered = null;
        model = build(w, h);
      }
      return Boolean(model);
    }
    function paint(now) {
      const style = getComputedStyle(figure),
        color = (key) => style.getPropertyValue(`--${key}`).trim();
      const time = quiet.matches ? null : (now - born) / 1000;
      c.setTransform(made.dpr, 0, 0, made.dpr, 0, 0);
      c.clearRect(0, 0, made.w, made.h);
      c.globalAlpha = 1;
      c.lineCap = c.lineJoin = 'round';
      draw(c, model, {
        w: made.w,
        h: made.h,
        time,
        grown: time === null ? 1 : ease(time / 1.1),
        hovered,
        color: {
          ink: color('ink'),
          high: color('high'),
          medium: color('medium'),
          low: color('low'),
          edge: color('edge')
        }
      });
    }
    // Тридцати кадров в секунду глазу хватает, а телефон не греется.
    function tick(now) {
      frame = 0;
      if (!seen || document.hidden) return;
      if (now - last > 30 && prepare()) {
        last = now;
        paint(now);
      }
      if (!quiet.matches) frame = requestAnimationFrame(tick);
    }
    const wake = () => {
      if (seen && !frame) frame = requestAnimationFrame(tick);
    };
    const say = () => {
      caption.textContent = hovered?.text ?? hint(model);
      canvas.style.cursor = hovered ? 'pointer' : '';
    };

    new IntersectionObserver((list) => {
      const now = list.at(-1).isIntersecting;
      if (now && !seen) born = performance.now();
      seen = now;
      wake();
    }).observe(canvas);
    new ResizeObserver(wake).observe(canvas);
    document.addEventListener('visibilitychange', wake);
    const point = (e) => {
      if (!model) return;
      const box = canvas.getBoundingClientRect();
      hovered = at(model, e.clientX - box.left, e.clientY - box.top);
      say();
      wake();
    };
    canvas.addEventListener('pointermove', point);
    canvas.addEventListener('pointerdown', point); // на телефоне палец сразу нажимает, без наведения
    canvas.addEventListener('pointerleave', () => {
      hovered = null;
      if (model) say();
      wake();
    });
    canvas.addEventListener('click', () => hovered?.open());

    // Раздел открыт или в нём выбрали другое: картинка показывает то же, что и страница.
    return function refresh() {
      figure.hidden = false;
      const ready = prepare();
      figure.hidden = !ready;
      if (!ready) return;
      say();
      wake();
    };
  }

  // ---------- Риски: пульс месяца ----------
  // Операции идут по порядку времени. Обычная едва заметна, рискованная даёт всплеск высотой в свою оценку.
  const pulse = scene('pulse', {
    hint: () => 'Пульс месяца: выше всплеск, выше риск',
    build(w, h) {
      const list = [...state.result.transactions].sort((a, b) => a.time - b.time),
        n = Math.min(list.length, Math.floor(w / 3)),
        base = h * 0.76,
        beats = Array.from({ length: n }, () => null);
      list.forEach((tx, i) => {
        const k = Math.floor((i * n) / list.length);
        if (!beats[k] || tx.score > beats[k].score) beats[k] = tx;
      });
      const step = w / n,
        points = [[0, base]];
      beats.forEach((tx, i) => {
        const x = (i + 0.5) * step;
        if (tx.level === 'low') points.push([x, base - (tx.score / 40) * h * 0.07]);
        else
          points.push(
            [x - step * 0.45, base + h * 0.05],
            [x, base - (tx.score / 100) * (base - 5)],
            [x + step * 0.45, base + h * 0.12]
          );
      });
      points.push([w, base]);
      return { beats, points, step, base };
    },
    draw(c, { beats, points, step }, { w, h, time, grown, hovered, color }) {
      const trace = () => {
        c.beginPath();
        points.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)));
      };
      const within = (from, to, paint) => {
        if (to <= from) return;
        c.save();
        c.beginPath();
        c.rect(from, 0, to - from, h);
        c.clip();
        paint();
        c.restore();
      };
      // Всплески красные, спокойная линия серая: граница проходит чуть выше неё.
      const tone = c.createLinearGradient(0, 0, 0, h);
      tone.addColorStop(0, color.high);
      tone.addColorStop(0.62, color.high);
      tone.addColorStop(0.7, color.low);
      tone.addColorStop(1, color.low);
      c.lineWidth = 1.5;
      c.strokeStyle = tone;
      within(0, w * grown, () => {
        c.globalAlpha = 0.6;
        trace();
        c.stroke();
      });
      if (time !== null) {
        // Огонёк проходит месяц за десять секунд и оставляет за собой яркий след.
        const head = ((time / 10) % 1.12) * w,
          tail = 150;
        for (let i = 0; i < 5; i++)
          within(head - tail + (i * tail) / 5, head - tail + ((i + 1) * tail) / 5, () => {
            c.globalAlpha = (i + 1) / 5;
            c.lineWidth = 2.5;
            trace();
            c.stroke();
          });
        const next = points.findIndex((p) => p[0] >= head);
        if (next > 0) {
          const [ax, ay] = points[next - 1],
            [bx, by] = points[next],
            y = ay + ((by - ay) * (head - ax)) / (bx - ax || 1);
          c.fillStyle = color.ink;
          c.globalAlpha = 0.18;
          c.beginPath();
          c.arc(head, y, 8, 0, TURN);
          c.fill();
          c.globalAlpha = 1;
          c.beginPath();
          c.arc(head, y, 3, 0, TURN);
          c.fill();
        }
      }
      // Открытая операция отмечена точкой, та, на которую навели, тоже.
      for (const id of [state.selected, hovered?.id]) {
        const i = beats.findIndex((tx) => tx.id === id);
        if (i < 0) continue;
        const x = (i + 0.5) * step,
          y = Math.min(...points.filter((p) => Math.abs(p[0] - x) < 0.01).map((p) => p[1]));
        c.globalAlpha = 1;
        c.fillStyle = color.ink;
        c.beginPath();
        c.arc(x, y, 4.5, 0, TURN);
        c.fill();
      }
    },
    at({ beats, step }, x) {
      const middle = Math.floor(x / step),
        reach = Math.ceil(10 / step);
      let best = null;
      for (let i = Math.max(0, middle - reach); i <= Math.min(beats.length - 1, middle + reach); i++)
        if (!best || beats[i].score > best.score) best = beats[i];
      return (
        best && {
          id: best.id,
          text: `${best.id}: ${money(best.amount)}, ${day(best.time)}, ${clock(best.time)}, риск ${best.score}`,
          open: () => Trace.ui.openTransaction(best.id)
        }
      );
    }
  });

  // ---------- Граф: дуги переводов ----------
  // Точки это счета каждой схемы, дуги это переводы. Деньги, которые вернулись назад, идут под линией.
  const arcs = scene('arcs', {
    hint: ({ cut }) =>
      `Точка это счёт, дуга это перевод, под линией деньги идут назад${cut ? '. Показаны самые крупные схемы' : ''}`,
    build(w, h) {
      const shapes = [...state.result.schemes].sort(bySize).map((s) => {
        const steps = s.transactions.map((t) => state.transactions.get(t.tx.id)).sort((a, b) => a.time - b.time),
          accounts = [...new Set(steps.flatMap((t) => [t.from, t.to]))];
        return { s, steps, accounts, level: steps.some((t) => t.level === 'high') ? 'high' : 'medium' };
      });
      const GAP = 2.4,
        fit = [];
      let room = w / 6;
      for (const shape of shapes) {
        room -= shape.accounts.length - 1 + GAP;
        if (room < 0 && fit.length) break;
        fit.push(shape);
      }
      if (!fit.length) return null;
      fit.sort((a, b) => a.steps[0].time - b.steps[0].time);
      const units = fit.reduce((sum, f) => sum + f.accounts.length - 1 + GAP, 0),
        unit = Math.min(26, w / units),
        line = h * 0.68;
      let x = (w - unit * units) / 2 + (unit * GAP) / 2;
      for (const f of fit) {
        const place = new Map(f.accounts.map((id, i) => [id, x + i * unit]));
        f.from = x - (unit * GAP) / 2;
        x += (f.accounts.length - 1 + GAP) * unit;
        f.to = x - (unit * GAP) / 2;
        f.dots = [...place.values()];
        f.bows = f.steps.map((t) => {
          const a = place.get(t.from),
            b = place.get(t.to),
            r = Math.abs(b - a) / 2,
            back = b < a;
          return { a, b, r, back, tall: back ? Math.min(h - line - 4, 6 + r * 0.6) : Math.min(line - 5, 9 + r * 0.95) };
        });
      }
      return { fit, line, cut: fit.length < shapes.length };
    },
    draw(c, { fit, line }, { time, grown, hovered, color }) {
      const chosen = hovered?.id ?? state.caseId,
        active = fit.some((f) => f.s.id === chosen);
      fit.forEach((f, k) => {
        const mine = f.s.id === chosen,
          tone = color[f.level];
        c.globalAlpha = mine ? 1 : active ? 0.42 : 0.7;
        c.strokeStyle = tone;
        c.lineWidth = mine ? 2.5 : 1.5;
        for (const b of f.bows) {
          const middle = (b.a + b.b) / 2;
          c.beginPath();
          // Дуга вырастает от отправителя к получателю.
          if (b.back) c.ellipse(middle, line, b.r, b.tall, 0, 0, Math.PI * grown);
          else c.ellipse(middle, line, b.r, b.tall, 0, Math.PI, Math.PI * (1 + grown));
          c.stroke();
        }
        c.globalAlpha = mine ? 1 : 0.8;
        c.fillStyle = mine ? color.ink : color.low;
        for (const x of f.dots) {
          c.beginPath();
          c.arc(x, line, mine ? 3 : 2, 0, TURN);
          c.fill();
        }
        if (time === null || grown < 1) return;
        // Огонёк повторяет переводы схемы в том порядке, в каком они были.
        const turn = time * 1.1 + k * 0.63,
          b = f.bows[Math.floor(turn) % f.bows.length],
          part = turn % 1,
          angle = Math.PI * part,
          x = (b.a + b.b) / 2 - Math.cos(angle) * b.r * (b.back ? -1 : 1),
          y = line + Math.sin(angle) * b.tall * (b.back ? 1 : -1);
        c.fillStyle = color.ink;
        c.globalAlpha = 0.2;
        c.beginPath();
        c.arc(x, y, mine ? 7 : 5, 0, TURN);
        c.fill();
        c.globalAlpha = 1;
        c.beginPath();
        c.arc(x, y, mine ? 3 : 2, 0, TURN);
        c.fill();
      });
    },
    at({ fit }, x) {
      const f = fit.find((one) => x >= one.from && x < one.to);
      return (
        f && {
          id: f.s.id,
          text: `${f.s.title}: ${money(f.s.amount)}, ${f.steps.length} ${plural(f.steps.length, 'операция', 'операции', 'операций')}, ${day(f.steps[0].time)}`,
          open: () => Trace.ui.openScheme(f.s.id)
        }
      );
    }
  });

  // ---------- Данные: звук месяца ----------
  // Месяц разрезан на равные куски. Чем больше денег прошло за кусок, тем выше столбик.
  const wave = scene('wave', {
    hint: () => 'Звук месяца: выше столбик, больше денег',
    build(w) {
      const list = state.result.transactions,
        times = list.map((t) => t.time),
        first = times.reduce((a, b) => Math.min(a, b)),
        length = Math.max(1, times.reduce((a, b) => Math.max(a, b)) - first),
        n = Math.max(1, Math.floor(w / 5));
      const bars = Array.from({ length: n }, () => ({ sum: 0, count: 0, top: null }));
      for (const tx of list) {
        const bar = bars[Math.min(n - 1, Math.floor(((tx.time - first) / length) * n))];
        bar.sum += tx.amount;
        bar.count++;
        if (!bar.top || tx.score > bar.top.score) bar.top = tx;
      }
      const most = Math.sqrt(bars.reduce((a, b) => Math.max(a, b.sum), 1));
      bars.forEach((bar) => (bar.size = Math.sqrt(bar.sum) / most));
      return { bars, step: w / n };
    },
    draw(c, { bars, step }, { h, time, grown, hovered, color }) {
      const middle = h / 2,
        head = time === null ? -99 : ((time / 9) % 1.15) * bars.length;
      bars.forEach((bar, i) => {
        // Рядом с огоньком столбики звучат громче.
        const near = Math.max(0, 1 - Math.abs(i - head) / 9),
          hot = bar.top?.level === 'high',
          arrived = ease(grown * 2.2 - (i / bars.length) * 1.2);
        const half = Math.max(1, bar.size * (middle - 6) * (1 + near * 0.3) * arrived);
        c.globalAlpha = hovered?.id === i ? 1 : (hot ? 0.8 : 0.42) + near * 0.5;
        c.fillStyle = hot ? color.high : hovered?.id === i ? color.ink : color.low;
        c.beginPath();
        c.roundRect((i + 0.5) * step - 1.5, middle - Math.min(middle, half), 3, Math.min(middle, half) * 2, 1.5);
        c.fill();
      });
    },
    at({ bars, step }, x) {
      const i = Math.floor(x / step),
        bar = bars[i];
      if (!bar?.count) return null;
      return {
        id: i,
        text: `${day(bar.top.time)}, около ${clock(bar.top.time)}: ${bar.count} ${plural(bar.count, 'операция', 'операции', 'операций')} на ${money(bar.sum)}`,
        open: () => Trace.ui.openTransaction(bar.top.id)
      };
    }
  });

  const VIEWS = { risks: pulse, graph: arcs, data: wave };
  // Картинка только украшает раздел. Если браузер не смог её нарисовать, раздел работает без неё.
  function refresh() {
    try {
      VIEWS[state.view]?.();
    } catch (error) {
      console.warn('Картинка раздела не нарисована', error);
      document.querySelectorAll('.scene').forEach((figure) => (figure.hidden = true));
    }
  }
  Trace.scenes = { refresh };
})((globalThis.Trace ??= {}));
