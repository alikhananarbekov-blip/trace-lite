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

module.exports = { stability, withoutOwn };

if (require.main === module) {
  for (const share of [0.2, 0.5]) {
    const r = stability(share);
    console.log(`Сдвиг на ${share * 100}%: ${r.thresholds} порогов, список не изменился в ${r.same} из ${r.checks} проверок`);
    console.log(`  Меняют список: ${r.changed.join(', ')}`);
  }
  const lost = withoutOwn();
  console.log(`Без двух собственных признаков ниже 70 опустятся ${lost.length}: ${lost.join(', ')}`);
}
