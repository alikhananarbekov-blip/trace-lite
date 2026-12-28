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
    'risk/synthetic',
    'crypto/links',
    'graph/graph',
    'graph/trace',
    'ai/explain'
  ]
) require(`../src/${f}.js`);
module.exports = globalThis.Trace;
