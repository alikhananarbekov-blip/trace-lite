// Насколько результат держится на выбранных порогах: npm run stability
// Каждый порог по очереди сдвигаем, остальные не трогаем, и сравниваем список операций с высоким риском.
const fs = require('node:fs');
const path = require('node:path');
const Trace = require('./load.js');

const file = path.join(__dirname, '..', 'data', 'transactions.csv');
const { transactions } = Trace.parseCsv(fs.readFileSync(file, 'utf8'));

const high = (config) =>
  Trace.scoreAll(transactions, config)
    .transactions.filter((t) => t.level === 'high')
    .map((t) => t.id);

// Баллы не сдвигаем: 70 это граница высокого риска, меняем только условия, при которых правило срабатывает
const thresholds = (node, way = []) =>
  Object.entries(node).flatMap(([key, value]) => {
    if (typeof value === 'number') return /points|^cap$|^addToScheme$/i.test(key) ? [] : [[...way, key]];
    return value && typeof value === 'object' ? thresholds(value, [...way, key]) : [];
  });

function shifted(way, times) {
  const config = structuredClone(Trace.config);
  const parent = way.slice(0, -1).reduce((node, key) => node[key], config);
  parent[way.at(-1)] *= times;
  return config;
}

function stability(share) {
  const base = high(Trace.config).join();
  const ways = ['schemes', 'signals', 'calming'].flatMap((part) => thresholds(Trace.config[part], [part]));
  const changed = [];
  for (const way of ways)
    for (const times of [1 - share, 1 + share])
      if (high(shifted(way, times)).join() !== base) changed.push(`${way.slice(1).join('.')} ×${times}`);
  return { thresholds: ways.length, checks: ways.length * 2, same: ways.length * 2 - changed.length, changed };
}

// Сколько операций опустится ниже 70, если выключить два собственных признака команды
function withoutOwn() {
  const config = structuredClone(Trace.config);
  config.schemes.loop.minHops = Infinity;
  config.schemes.slow.loop.minHops = Infinity;
  config.schemes.cardJump.points = 0;
  config.schemes.cardJump.unknownPoints = 0;
  const left = new Set(high(config));
  return high(Trace.config).filter((id) => !left.has(id));
}

// Осторожный мошенник: сам расчёт в src/risk/careful.js, он же работает на сайте.
function careful(change) {
  const { high, medium, low } = Trace.careful(transactions, change).levels;
  return [high, medium, low];
}

const CAREFUL = [
  ['Как в файле', {}],
  ['Ждёт на каждом счёте почти 6 часов', { pause: 5.9 }],
  ['Ждёт 7 часов', { pause: 7 }],
  ['Ждёт 6 дней', { pause: 144 }],
  ['Оставляет на каждом шаге 25%', { fee: 0.25 }],
  ['Оставляет 35%', { fee: 0.35 }],
  ['Оставляет половину', { fee: 0.5 }]
];

// Баллы мы выбрали сами. Меняем их и смотрим, те же ли операции получают высокий риск
// и сколько оценок упирается в 100: такие операции в списке уже не различить.
const SHARES = [0, 0.2, 0.3, 0.4, 1];
function weights(change) {
  const config = structuredClone(Trace.config);
  change(config);
  const found = Trace.scoreAll(transactions, config).transactions.filter((t) => t.level === 'high');
  return {
    high: found.length,
    same: found.map((t) => t.id).join() === high(Trace.config).join(),
    top: found.filter((t) => t.score === 100).length
  };
}
const withShare = (share) => weights((c) => (c.signals.addToScheme = share));
// Всем схемам с высоким риском даём одинаковые 70 баллов
const allEqual = () =>
  weights((c) => {
    for (const s of Object.values(c.schemes))
      for (const part of [s, s.few ?? {}])
        for (const key of ['points', 'cashOutPoints']) if (part[key] >= c.levels.high) part[key] = c.levels.high;
  });

module.exports = { stability, withoutOwn, careful, CAREFUL, withShare, allEqual, SHARES };

if (require.main === module) {
  for (const share of [0.2, 0.5]) {
    const r = stability(share);
    console.log(`Сдвиг на ${share * 100}%: ${r.thresholds} порогов, список не изменился в ${r.same} из ${r.checks} проверок`);
    console.log(`  Меняют список: ${r.changed.join(', ')}`);
  }
  const say = (r) => `высокий риск у ${r.high}, список ${r.same ? 'тот же' : 'другой'}, оценок 100: ${r.top}`;
  console.log(`Всем схемам по 70 баллов: ${say(allEqual())}`);
  for (const share of SHARES) console.log(`Доля одиночных признаков ${share * 100}%: ${say(withShare(share))}`);
  console.log('Операции пяти цепочек, если мошенник осторожнее (высокий, средний, низкий риск):');
  for (const [name, change] of CAREFUL) console.log(`  ${name}: ${careful(change).join(', ')}`);
  const lost = withoutOwn();
  console.log(`Без двух собственных признаков ниже 70 опустятся ${lost.length}: ${lost.join(', ')}`);
}
