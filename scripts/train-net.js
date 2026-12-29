// npm run train: учит маленькую нейросеть и записывает её веса в data/net.js.
// Месяцы 1–40 в обучение не входят: на них сеть проверяет npm run evaluate.
const fs = require('node:fs');
const path = require('node:path');
const Trace = require('./load.js');

const FIRST = 1001,
  MONTHS = 80,
  SIZES = [12, 16, 8, 1],
  ROUNDS = 14,
  BATCH = 64;
const random = Trace.seeded(2027);
const rows = [],
  answers = [];
for (let m = FIRST; m < FIRST + MONTHS; m++) {
  const month = Trace.makeMonth(m),
    index = Trace.net.indexOf(month);
  for (const t of month) {
    rows.push(Trace.net.describe(index, t));
    answers.push(Number(Boolean(t.scheme)));
  }
}
const mean = rows[0].map((_, i) => rows.reduce((a, r) => a + r[i], 0) / rows.length);
const spread = mean.map((m, i) => Math.sqrt(rows.reduce((a, r) => a + (r[i] - m) ** 2, 0) / rows.length) || 1);
const data = rows.map((r) => r.map((v, i) => (v - mean[i]) / spread[i]));

const layers = SIZES.slice(1).map((n, k) =>
  Array.from({ length: n }, () =>
    Array.from({ length: SIZES[k] + 1 }, (_, i) => (i < SIZES[k] ? ((random() * 2 - 1) * 1.7) / Math.sqrt(SIZES[k]) : 0))
  )
);
const like = () => layers.map((l) => l.map((w) => new Float64Array(w.length)));
const speed = like(),
  size = like();
let step = 0;
const order = data.map((_, i) => i);
for (let round = 0; round < ROUNDS; round++) {
  for (let i = order.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  const rate = 0.004 * (1 - round / ROUNDS) + 0.0003;
  for (let at = 0; at < order.length; at += BATCH) {
    const slope = like(),
      part = order.slice(at, at + BATCH);
    for (const id of part) {
      const outs = [data[id]];
      layers.forEach((l, n) =>
        outs.push(
          l.map((w) => {
            let s = w[w.length - 1];
            for (let i = 0; i < w.length - 1; i++) s += outs[n][i] * w[i];
            return n === layers.length - 1 ? 1 / (1 + Math.exp(-s)) : Math.tanh(s);
          })
        )
      );
      // Ошибка идёт от ответа назад, и каждый вес получает свою долю
      let error = [outs.at(-1)[0] - answers[id]];
      for (let n = layers.length - 1; n >= 0; n--) {
        const input = outs[n],
          back = new Float64Array(input.length);
        layers[n].forEach((w, k) => {
          for (let i = 0; i < input.length; i++) {
            slope[n][k][i] += error[k] * input[i];
            back[i] += error[k] * w[i];
          }
          slope[n][k][input.length] += error[k];
        });
        error = Array.from(back, (v, i) => v * (1 - input[i] ** 2));
      }
    }
    step++;
    layers.forEach((l, n) =>
      l.forEach((w, k) => {
        for (let i = 0; i < w.length; i++) {
          const g = slope[n][k][i] / part.length;
          speed[n][k][i] = 0.9 * speed[n][k][i] + 0.1 * g;
          size[n][k][i] = 0.999 * size[n][k][i] + 0.001 * g * g;
          w[i] -= (rate * (speed[n][k][i] / (1 - 0.9 ** step))) / (Math.sqrt(size[n][k][i] / (1 - 0.999 ** step)) + 1e-8);
        }
      })
    );
  }
}
const short = (v) => Number(v.toFixed(3));
const net = { mean: mean.map(short), spread: spread.map((v) => short(v) || 0.001), layers: layers.map((l) => l.map((w) => w.map(short))) };
fs.writeFileSync(
  path.join(__dirname, '..', 'data', 'net.js'),
  `// Создано командой npm run train: веса маленькой нейросети\n(globalThis.Trace ??= {}).netWeights = ${JSON.stringify(net)};\n`
);
console.log(`Операций для обучения: ${rows.length}, весов: ${layers.flat(2).length}`);
