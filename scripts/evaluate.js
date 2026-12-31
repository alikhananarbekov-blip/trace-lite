// npm run evaluate: проверяет правила и модель на 40 учебных месяцах, где ответы известны.
const fs = require('node:fs');
const path = require('node:path');
const Trace = require('./load.js');
const { makeMonth } = Trace;
const makeCrypto = require('./make-crypto.js');

const MONTHS = 40;
const zero = () => ({ found: 0, missed: 0, falseAlarm: 0 });
const rules = zero(),
  model = zero(),
  largest = zero(),
  net = zero(),
  crypto = zero(),
  byScheme = {};
let operations = 0,
  netFoundMissed = 0; // пропустили правила, но заметила нейросеть

const count = (stats, flagged, suspicious) => {
  if (flagged && suspicious) stats.found++;
  else if (suspicious) stats.missed++;
  else if (flagged) stats.falseAlarm++;
};
for (let month = 1; month <= MONTHS; month++) {
  const data = makeMonth(month);
  const result = Trace.analyze(data);
  operations += data.length;
  // Модели даём столько же попыток, сколько операций отметили правила, иначе сравнение нечестное.
  const limit = result.transactions.filter((t) => t.level === 'high').length;
  const top = (field) =>
    new Set(
      [...result.transactions]
        .sort((a, b) => b[field] - a[field])
        .slice(0, limit)
        .map((t) => t.id)
    );
  const picked = top('unusual'),
    // Простой способ без программы: проверить столько же самых крупных переводов.
    big = top('amount');
  for (const t of result.transactions) {
    count(rules, t.level === 'high', t.scheme !== null);
    count(model, picked.has(t.id), t.scheme !== null);
    count(largest, big.has(t.id), t.scheme !== null);
    const byNet = Trace.netOpinion(result.transactions, t) >= 50;
    count(net, byNet, t.scheme !== null);
    if (byNet && t.scheme && t.level !== 'high') netFoundMissed++;
    if (t.scheme) {
      const s = (byScheme[t.scheme] ??= { total: 0, found: 0, medium: 0 });
      s.total++;
      if (t.level === 'high') s.found++;
      else if (t.level === 'medium') s.medium++;
    }
  }
  // Крипто-модуль: сколько спрятанных связей счёта с кошельком нашлось.
  const { transfers, truth } = makeCrypto(result, month),
    { links } = Trace.crypto.findLinks(result.transactions, transfers);
  const same = (x) => (l) => l.account === x.account && l.wallet === x.wallet;
  truth.forEach((x) => count(crypto, links.some(same(x)), true));
  links.forEach((l) => {
    if (!truth.some(same(l))) crypto.falseAlarm++;
  });
}
const percent = (a, b) => Math.round((a / b) * 1000) / 10;
const summary = (s) => ({
  precision: percent(s.found, s.found + s.falseAlarm),
  recall: percent(s.found, s.found + s.missed),
  ...s
});
const report = {
  months: MONTHS,
  operations,
  rules: summary(rules),
  model: summary(model),
  largest: summary(largest),
  net: { ...summary(net), foundMissed: netFoundMissed },
  crypto: summary(crypto),
  schemes: Object.fromEntries(
    Object.entries(byScheme).map(([k, v]) => [k, { ...v, recall: percent(v.found, v.total) }])
  )
};
fs.writeFileSync(
  path.join(__dirname, '..', 'data', 'evaluation.js'),
  `// Создано командой npm run evaluate\n(globalThis.Trace ??= {}).evaluation = ${JSON.stringify(report, null, 2)};\n`
);
console.log(JSON.stringify(report, null, 1));
