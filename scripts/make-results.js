// npm run results: считает data/transactions.csv, пишет results.csv и демо-данные для сайта.
const fs = require('node:fs');
const path = require('node:path');
const Trace = require('./load.js');
const root = path.join(__dirname, '..');

const text = fs.readFileSync(path.join(root, 'data/transactions.csv'), 'utf8');
const { error, transactions, problems } = Trace.parseCsv(text);
if (error) {
  console.error(error);
  process.exit(1);
}
const result = Trace.analyze(transactions);
fs.writeFileSync(path.join(root, 'results.csv'), Trace.resultsCsv(result.transactions));
fs.writeFileSync(
  path.join(root, 'data/demo-data.js'),
  `// Создано командой npm run results из transactions.csv\n(globalThis.Trace ??= {}).demoCsv = ${JSON.stringify(text)};\n`
);

const count = (level) => result.transactions.filter((t) => t.level === level).length;
console.log(`Операций: ${transactions.length}, пропущено строк: ${problems.length}`);
console.log(`Высокий риск: ${count('high')}, средний: ${count('medium')}, низкий: ${count('low')}`);
for (const s of result.schemes) console.log(`${s.id} ${s.title}: ${s.summary}`);
