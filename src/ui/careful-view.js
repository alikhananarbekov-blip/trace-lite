// «Попробуйте обмануть программу»: два ползунка, риск цепочек открытого файла пересчитывается сразу.
(function (Trace) {
  const { state, $, risk } = Trace.ui;
  const { money, duration, number } = Trace.helpers;
  const PAUSES = [0, 0.5, 1, 3, 5.9, 7, 24, 72, 144];
  const SAME = 'как в файле';
  const pauseText = (h) => (h ? (h === 5.9 ? 'почти 6 ч' : duration(h * 3600000)) : SAME);

  const slider = (id, label, max) =>
    `<label class="try" for="${id}"><span>${label}</span><input type="range" id="${id}" min="0" max="${max}" step="1" value="0"><output for="${id}" id="${id}-value">${SAME}</output></label>`;

  function result() {
    const pause = PAUSES[$('try-pause').value],
      fee = $('try-fee').value * 0.05;
    $('try-pause-value').textContent = pauseText(pause);
    $('try-fee-value').textContent = fee ? `${Math.round(fee * 100)}%` : SAME;
    $('try-pause').setAttribute('aria-valuetext', $('try-pause-value').textContent);
    $('try-fee').setAttribute('aria-valuetext', $('try-fee-value').textContent);
    const { chains, levels, sent, arrived } = Trace.careful(state.result.transactions, { pause, fee });
    const all = levels.high + levels.medium + levels.low;
    $('try-result').innerHTML = `<p><b>Высокий риск у ${levels.high} из ${all} операций</b></p>
      <p>Средний у ${levels.medium}, низкий у ${levels.low}. До последних счетов дошло ${money(arrived)} из ${money(sent)}.</p>
      <ul class="try-chains">${[...chains]
        .sort((a, b) => b.sent - a.sent)
        .slice(0, 5)
        .map(
          (c) =>
            `<li><span>${c.list.map(risk).join('')}</span><small>${money(c.sent)}, путь занял ${duration(c.time)}</small></li>`
        )
        .join('')}</ul>${chains.length > 5 ? `<p class="muted">Показаны 5 самых крупных цепочек из ${number.format(chains.length)}.</p>` : ''}`;
  }

  Trace.carefulView = {
    html: () => {
      if (!Trace.careful(state.result.transactions).chains.length) return '';
      return `<h3>Попробуйте сами</h3><p>Вы мошенник и знаете наши правила. Подвиньте ползунки: программа заново посчитает цепочки открытого файла.</p>
        ${slider('try-pause', 'Сколько деньги лежат на каждом счёте', PAUSES.length - 1)}${slider('try-fee', 'Какую долю оставляет себе посредник', 10)}
        <div id="try-result" aria-live="polite"></div>
        <p class="muted">Каждый кружок это перевод, число рядом это его риск. Оценки самого файла не меняются.</p>`;
    },
    start: () => {
      if (!$('try-pause')) return;
      ['try-pause', 'try-fee'].forEach((id) => $(id).addEventListener('input', result));
      result();
    }
  };
})((globalThis.Trace ??= {}));
