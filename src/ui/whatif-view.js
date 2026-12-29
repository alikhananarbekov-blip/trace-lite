// «Что изменило бы оценку»: показывает ответы risk/whatif.js в карточке операции и под графом схемы.
(function (Trace) {
  const { state, esc, risk } = Trace.ui;
  const { plural } = Trace.helpers;
  const NOTE =
    'Программа меняет в файле один факт и считает заново по тем же правилам. Эти факты стоит проверить первыми.';

  const block = (rows, tag) =>
    rows.length
      ? `<${tag}>Что изменило бы оценку</${tag}><ul class="why whatif">${rows.join('')}</ul><p class="muted">${NOTE}</p>`
      : '';

  const newScores = (scheme, id) =>
    Trace.whatIf(state.result.transactions, scheme, id).map((x) => {
      const left = x.left ? `. Риск остался бы высоким, потому что сработает «${esc(x.left)}»` : '';
      return `<li>${risk(x)}<span>Если бы ${esc(x.text)}${left}</span></li>`;
    });

  function forOperation(tx) {
    const scheme = state.schemes.get(tx.schemes[0]);
    return scheme ? block(newScores(scheme, tx.id), 'h3') : '';
  }

  function forScheme(scheme) {
    const now = scheme.transactions.filter((h) => state.transactions.get(h.tx.id).level === 'high').length;
    if (!now) return '';
    if (scheme.transactions.length === 1) return block(newScores(scheme, scheme.transactions[0].tx.id), 'h2');
    const left = ({ high }) =>
      high
        ? `высокий риск остался бы у ${high} ${plural(high, 'операции', 'операций', 'операций')} из ${now}`
        : 'высокого риска не осталось бы';
    const rows = Trace.whatIf(state.result.transactions, scheme).map(
      (x) => `<li><b>${x.high}</b><span>Если бы ${esc(x.text)}, ${left(x)}</span></li>`
    );
    return block(rows, 'h2');
  }

  Trace.whatIfView = { forOperation, forScheme };
})((globalThis.Trace ??= {}));
