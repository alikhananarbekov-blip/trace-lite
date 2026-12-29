// Маленькая нейросеть: ещё одно мнение об операции. Работает в браузере, без интернета, и на оценку не влияет.
// Она не знает наших правил: училась на учебных месяцах с ответами, команда npm run train.
// Город, канал и возраст счёта ей не передаём, чтобы она не судила по ним.
(function (Trace) {
  const { hour, buildIndex } = Trace.helpers;
  const HOUR = 3600000;
  const indexes = new WeakMap();
  const log = (v) => Math.log10(1 + Math.max(0, v));
  const total = (list) => list.reduce((a, t) => a + t.amount, 0);
  const people = (list, side) => new Set(list.map((t) => t[side])).size;

  // Двенадцать чисел о том, что происходило вокруг операции
  function describe(index, t) {
    const amounts = index
      .sent(t.from)
      .filter((x) => x.id !== t.id)
      .map((x) => x.amount)
      .sort((a, b) => a - b);
    const came = index.receivedBetween(t.from, t.time - 3 * HOUR, t.time);
    const left = index.sentBetween(t.to, t.time, t.time + 3 * HOUR);
    const gathered = index.receivedBetween(t.to, t.time - 60 * HOUR, t.time + 60 * HOUR);
    const given = index.sentBetween(t.from, t.time - HOUR, t.time + HOUR);
    const pair = index.sentBetween(t.from, t.time - 24 * HOUR, t.time + 24 * HOUR).filter((x) => x.to === t.to);
    const saved = index.receivedBetween(t.from, t.time - 72 * HOUR, t.time);
    return [
      log(t.amount),
      amounts.length ? Math.log10(t.amount / amounts[amounts.length >> 1]) : 0,
      Number(!amounts.length),
      came.length ? Math.min(2, t.amount / total(came)) : 0,
      Math.min(2, total(left) / t.amount),
      log(people(gathered, 'from')),
      log(people(given, 'to')),
      log(pair.filter((x) => Math.abs(x.amount / t.amount - 1) < 0.05).length),
      Number(hour(t.time) < 6),
      Number(index.sent(t.from).some((x) => x.to === t.to && x.time < t.time)),
      log(index.sent(t.to).length),
      saved.length ? log(people(saved, 'from')) * Math.min(2, t.amount / total(saved)) : 0
    ];
  }

  // Каждый слой: числа умножаются на веса и складываются. Последний слой даёт ответ от 0 до 1.
  function run(net, row) {
    let values = row.map((v, i) => (v - net.mean[i]) / net.spread[i]);
    net.layers.forEach((layer, n) => {
      const last = n === net.layers.length - 1;
      values = layer.map((w) => {
        const sum = values.reduce((a, v, i) => a + v * w[i], w[values.length]);
        return last ? 1 / (1 + Math.exp(-sum)) : Math.tanh(sum);
      });
    });
    return values[0];
  }

  const indexOf = (transactions) => {
    if (!indexes.has(transactions)) indexes.set(transactions, buildIndex(transactions));
    return indexes.get(transactions);
  };
  // Насколько операция похожа на схему, от 0 до 100
  Trace.netOpinion = (transactions, t) =>
    Math.round(run(Trace.netWeights, describe(indexOf(transactions), t)) * 100);
  Trace.net = { describe, run, indexOf };
})((globalThis.Trace ??= {}));
