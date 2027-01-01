// Подключает те же файлы, что и index.html, чтобы оценки в консоли и на сайте совпадали.
for (const f of [
  'risk/config',
  'risk/csv',
  'risk/helpers',
  'risk/victim-schemes',
  'risk/schemes',
  'risk/signals',
  'risk/forest',
  'risk/score',
  'risk/whatif',
  'risk/briefing',
  'risk/quality',
  'risk/synthetic',
  'crypto/links',
  'graph/graph',
  'graph/trace',
  'graph/path-end',
  'graph/refund',
  'graph/refund-letter',
  'graph/effect',
  'ai/explain',
  'risk/careful',
  'risk/case-check',
  'risk/first-alarm',
  'risk/answers',
  'risk/mini-net'
])
  require(`../src/${f}.js`);
require('../data/net.js');
module.exports = globalThis.Trace;
