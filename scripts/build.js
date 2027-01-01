// Собирает скрипты и стили в два файла: сайт открывается за несколько запросов, а не за сорок.
// После правок в src/, data/*.js или vendor/fonts выполните npm run build.
const fs = require('fs'),
  path = require('path'),
  crypto = require('crypto');
const root = path.join(__dirname, '..'),
  read = (f) => fs.readFileSync(path.join(root, f), 'utf8').replace(/\r\n/g, '\n');
const NOTE = 'Собрано командой npm run build. Правьте файлы в src/, а не этот.';
const SCRIPTS = [
  'data/demo-data',
  'data/crypto-demo',
  'data/evaluation',
  'data/net',
  ...[
    'config',
    'csv',
    'helpers',
    'victim-schemes',
    'schemes',
    'signals',
    'forest',
    'score',
    'whatif',
    'briefing',
    'quality',
    'synthetic'
  ].map((f) => `src/risk/${f}`),
  'src/crypto/links',
  'src/graph/graph',
  'src/graph/trace',
  'src/graph/path-end',
  'src/graph/refund',
  'src/graph/refund-letter',
  'src/graph/effect',
  'src/ai/explain',
  'src/risk/careful',
  'src/risk/case-check',
  'src/risk/first-alarm',
  'src/risk/answers',
  'src/risk/mini-net',
  ...[
    'search',
    'common',
    'motion',
    'glyph',
    'route-map',
    'month-map',
    'overview',
    'graph-view',
    'ai-view',
    'ai-page',
    'work',
    'whatif-view',
    'investigation',
    'crypto-view',
    'path-view',
    'refund-view',
    'effect-view',
    'report',
    'tables',
    'careful-view',
    'method',
    'tour',
    'kazakh',
    'language',
    'app'
  ].map((f) => `src/ui/${f}`)
];

function build() {
  // Повторно загруженный файл ничего не делает: программа уже запущена.
  const js = `// ${NOTE}\n(() => {\nif (globalThis.Trace?.started) return;\n(globalThis.Trace ??= {}).started = true;\n${SCRIPTS.map((f) => `\n// ===== ${f}.js =====\n${read(`${f}.js`)}`).join('')}\n})();\n`;
  const css = `/* ${NOTE} */\n${read('vendor/fonts/fonts.css').replaceAll('./files/', '../vendor/fonts/files/')}\n${read('src/ui/styles.css')}`;
  // Версия в адресе не даёт браузеру смешать новую страницу со старым скриптом из памяти.
  const version = (text) => crypto.createHash('sha256').update(text).digest('hex').slice(0, 8);
  const html = read('index.html')
    .replace(/dist\/app\.js\?v=\w*/g, `dist/app.js?v=${version(js)}`)
    .replace(/dist\/styles\.css\?v=\w*/g, `dist/styles.css?v=${version(css)}`);
  // Браузер запускает только наши скрипты и отправляет данные только на сервер ИИ. file: нужен, когда сайт открыт двойным щелчком.
  const hashes = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(
    (m) => `'sha256-${crypto.createHash('sha256').update(m[1]).digest('base64')}'`
  );
  const server = /server: '([^']*)'/.exec(read('src/risk/config.js'))[1];
  const policy = [
    "default-src 'none'",
    `script-src 'self' file: ${hashes.join(' ')}`,
    "style-src 'self' file: 'unsafe-inline'",
    "font-src 'self' file:",
    "img-src 'self' file: data: blob:",
    `connect-src ${server ? new URL(server).origin : "'none'"}`,
    "base-uri 'none'",
    "form-action 'none'"
  ].join('; ');
  const page = html.replace(/(Content-Security-Policy" content=")[^"]*/, (_, start) => start + policy);
  return { 'dist/app.js': js, 'dist/styles.css': css, 'index.html': page };
}

module.exports = { build, SCRIPTS };
if (require.main === module) {
  fs.mkdirSync(path.join(root, 'dist'), { recursive: true });
  for (const [file, text] of Object.entries(build())) {
    fs.writeFileSync(path.join(root, file), text);
    console.log(`${file}: ${Math.round(text.length / 1024)} КБ`);
  }
}
