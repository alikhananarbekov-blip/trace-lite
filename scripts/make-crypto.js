// npm run crypto: создаёт учебный файл с крипто-переводами data/crypto-demo.csv. Все кошельки и переводы вымышлены.
// Часть покупок нарочно трудная: с большой задержкой, высокой комиссией или двумя частями. Программа найдёт не все.
const fs = require('node:fs');
const path = require('node:path');
const Trace = require('./load.js');
const MIN = 60000,
  HOUR = 60 * MIN,
  DAY = 24 * HOUR;

function makeCrypto(result, seed) {
  const random = Trace.seeded(seed);
  const between = (a, b) => a + random() * (b - a);
  const pick = (list) => list[Math.floor(random() * list.length)];
  const round = (v) => Math.round(v / 100) * 100;
  let used = 0;
  const wallet = () => `WAL${String(1000 + ((++used * 377) % 9000)).padStart(4, '0')}`;
  const people = Array.from({ length: 70 }, wallet),
    exchangers = Array.from({ length: 4 }, wallet),
    hubs = [wallet(), wallet()];
  const list = [],
    truth = [];
  const send = (time, from, to, amount) => list.push({ time, from, to, amount: round(amount) });

  // Обычные переводы между кошельками, в том числе крупные.
  const times = result.transactions.map((t) => t.time),
    start = Math.floor(times.reduce((a, b) => Math.min(a, b)) / DAY) * DAY;
  const days = Math.ceil((times.reduce((a, b) => Math.max(a, b)) - start) / DAY);
  for (let i = 0; i < 280; i++) {
    const from = random() < 0.4 ? pick(exchangers) : pick(people),
      to = pick(people);
    if (from !== to)
      send(start + Math.floor(between(0, days)) * DAY + between(7, 24) * HOUR, from, to, 10 ** between(3.6, 5.95));
  }
  // Счёт, на котором закончилась схема, покупает криптовалюту. Потом деньги собираются на одном из двух кошельков.
  for (const s of result.schemes.filter((x) => !x.slow && ['chain', 'collector', 'scatter'].includes(x.type))) {
    const hops = s.transactions.map((h) => h.tx).sort((a, b) => a.time - b.time),
      last = hops[hops.length - 1];
    const sum = hops.filter((t) => t.to === last.to).reduce((a, t) => a + t.amount, 0) * between(0.94, 0.995);
    const own = wallet(),
      hub = pick(hubs),
      parts = random() < 0.2 ? [0.6, 0.4] : [1];
    let time = last.time + between(6, 150) * MIN;
    for (const part of parts) {
      send(time, pick(exchangers), own, sum * part);
      send(time + between(10, 300) * MIN, own, hub, sum * part * between(0.96, 1));
      time += between(10, 40) * MIN;
    }
    truth.push({ account: last.to, wallet: own });
  }
  return {
    truth,
    transfers: list.sort((a, b) => a.time - b.time).map((t, i) => ({ id: `CR${String(i + 1).padStart(4, '0')}`, ...t }))
  };
}
module.exports = makeCrypto;

if (require.main === module) {
  const data = path.join(__dirname, '..', 'data');
  const result = Trace.analyze(
    Trace.parseCsv(fs.readFileSync(path.join(data, 'transactions.csv'), 'utf8')).transactions
  );
  const { transfers, truth } = makeCrypto(result, 2027);
  const stamp = (time) => new Date(time).toISOString().slice(0, 19).replace('T', ' ');
  const text =
    [
      'transfer_id,timestamp,from_wallet,to_wallet,amount_kzt',
      ...transfers.map((t) => [t.id, stamp(t.time), t.from, t.to, t.amount].join(','))
    ].join('\n') + '\n';
  fs.writeFileSync(path.join(data, 'crypto-demo.csv'), text);
  fs.writeFileSync(
    path.join(data, 'crypto-demo.js'),
    `// Создано командой npm run crypto из crypto-demo.csv\n(globalThis.Trace ??= {}).demoCrypto = ${JSON.stringify(text)};\n`
  );
  const found = Trace.crypto.findLinks(result.transactions, Trace.crypto.parse(text).transfers);
  console.log(
    `Переводов: ${transfers.length}, спрятано связей: ${truth.length}, найдено: ${truth.filter((x) => found.links.some((l) => l.account === x.account && l.wallet === x.wallet)).length}`
  );
  for (const l of found.links)
    console.log(
      `${l.account} → ${l.wallet} → ${l.end}: ${l.amount}, случайность ${(l.chance * 100).toFixed(1)}%${truth.some((x) => x.account === l.account && x.wallet === l.wallet) ? '' : ' (лишняя)'}`
    );
  console.log(`При сдвиге на другие дни в среднем: ${found.random.toFixed(2)}`);
}
