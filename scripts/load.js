// Подключает те же файлы, что и index.html, чтобы оценки в консоли и на сайте совпадали.
for (
  const f of [
    'risk/config',
    'risk/csv',
    'risk/helpers',
    'risk/schemes',
    'risk/signals',
    'risk/forest',
    'risk/score',
    'risk/briefing',
    'risk/quality',
    'crypto/links',
    'graph/graph',
    'ai/explain'
  ]
) require(`../src/${f}.js`);
module.exports = globalThis.Trace;
