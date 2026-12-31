// Собирает слова, из которых сайт складывает запрос к ИИ. Сервер принимает только их.
const fs = require('fs'),
  path = require('path');
const Trace = require('./load.js');
const read = (file) =>
  fs
    .readFileSync(path.join(__dirname, '..', file), 'utf8')
    .replace(/^\s*\/\/.*$/gm, '')
    .replace(/\s\/\/ .*$/gm, '');
const sources = [
  read('src/ai/explain.js').split('const SYSTEM')[0],
  read('src/risk/helpers.js'),
  ...Object.values(Trace.advice).map((a) => a.ai?.about ?? a.about),
  ...Object.values(Trace.advice).map((a) => a.ai?.title ?? ''),
  ...[...read('src/risk/schemes.js').matchAll(/title: '([^']+)'/g)].map((m) => m[1])
];
const words = [
  ...new Set(
    sources
      .join(' ')
      .toLowerCase()
      .match(/[а-яё]+/g)
  )
].sort();
const text = `// Создано командой npm run words. Слова из готовых фраз запроса к ИИ, другие сервер не принимает.\nexport const WORDS = ${JSON.stringify(words)};\n`;
if (require.main === module) {
  fs.writeFileSync(path.join(__dirname, '../server/words.js'), text);
  console.log(`server/words.js: ${words.length} слов`);
}
module.exports = text;
