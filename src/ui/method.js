// Вкладка «Как считаем»: правила из config.js, проверка точности и ограничения.
(function (Trace) {
  const { state, $, esc, transactionLink } = Trace.ui;
  const { number } = Trace.helpers;
  const NAMES = {
    chain: 'Цепочка посредников',
    scatter: 'Раздали и собрали',
    loop: 'Деньги по кругу',
    collector: 'Сборщик переводов',
    splitting: 'Дробление суммы',
    nightBurst: 'Ночная серия',
    cardJump: 'Карта в двух городах',
    network: 'Переводы через посредников',
    piling: 'Много переводов подряд',
    stranger: 'Крупный перевод незнакомцу',
    spread: 'Раздали разным людям',
    slow: 'Возможная схема'
  };

  // У двух схем есть второй случай, его описываем в той же строке.
  const MORE = {
    splitting: ' Второй случай: за сутки одним и тем же людям уходит шесть и больше похожих сумм.',
    collector: ' Хватит и трёх человек, если деньги ушли за сутки, а других поступлений на счёт почти не было.'
  };

  const share = (v) => (v === null ? 'нет данных' : `${number.format(v)}%`);
  const HEAD =
    '<th class="num">Верных среди отмеченных (precision)</th><th class="num">Найдено из всех (recall)</th><th class="num">Пропущено</th><th class="num">Отмечено зря</th>';
  const cells = (s) =>
    `<td class="num">${share(s.precision)}</td><td class="num">${share(s.recall)}</td><td class="num">${number.format(s.missed)}</td><td class="num">${number.format(s.falseAlarm)}</td>`;

  // Если есть разметка, в самом файле или отдельно, показываем и ошибки, и пропуски со ссылками.
  function ownFile(q, title) {
    if (!q) return '';
    const list = (title, items) =>
      `<h3>${title}: ${items.length}</h3>${
        items.length
          ? `<p>${items
              .slice(0, 20)
              .map((t) => transactionLink(t.id))
              .join(', ')}${items.length > 20 ? ` и ещё ${items.length - 20}` : ''}</p>`
          : ''
      }`;
    return `<h3>${title}</h3><div class="table-wrap"><table class="compare"><thead><tr><th></th>${HEAD}</tr></thead><tbody><tr><td><b>Наши правила</b></td>${cells({ precision: q.precision, recall: q.recall, missed: q.missed.length, falseAlarm: q.falseAlarm.length })}</tr></tbody></table></div>
      ${list('Пропустили', q.missed)}${list('Отметили зря', q.falseAlarm)}`;
  }

  // Правильные ответы можно открыть отдельным файлом. Он остаётся в браузере, как и файл с переводами.
  function renderAnswers() {
    const a = state.answers;
    const notes = a?.quality
      ? [
          a.onlyYes ? 'В файле только подозрительные операции, поэтому остальные считаем обычными.' : '',
          a.unknown ? `Номеров, которых нет в открытом файле: ${number.format(a.unknown)}.` : ''
        ].filter(Boolean)
      : [];
    $('method-answers').innerHTML = `<p>Есть файл с правильными ответами? Откройте его, и программа сразу покажет свои пропуски и ложные тревоги. Нужны номер операции и метка: 1 подозрительная, 0 обычная. Подойдёт и простой список подозрительных номеров.</p>
      <p><button type="button" class="button" data-action="pick-answers">Сверить с файлом ответов</button></p>
      <div aria-live="polite">${a?.error ? `<p><b>${esc(a.name)}:</b> ${esc(a.error)}</p>` : ''}${a?.quality ? `${ownFile(a.quality, `По ответам из файла ${esc(a.name)}`)}${notes.length ? `<p class="muted">${notes.join(' ')}</p>` : ''}` : ''}</div>`;
  }

  Trace.openAnswers = async function (file) {
    try {
      const { text, error } = Trace.csv.decode(await file.arrayBuffer());
      state.answers = { name: file.name, ...(error ? { error } : Trace.readAnswers(text, state.result.transactions)) };
    } catch (e) {
      console.error(e);
      state.answers = { name: file.name, error: 'не получилось прочитать файл.' };
    }
    renderAnswers();
  };

  // Что признак нашёл в открытом файле, со ссылкой на самую заметную операцию
  function inFile(key) {
    const list = state.result.schemes.filter((s) => (key === 'slow' ? s.slow : !s.slow && s.type === key));
    if (!list.length) return '<span class="muted">В этом файле не нашлось.</span>';
    const best = [...list[0].transactions].sort((a, b) => b.points - a.points)[0].tx.id;
    return `<span class="muted">Найдено в этом файле: ${number.format(list.length)}.</span> ${transactionLink(best)}`;
  }

  Trace.renderMethod = function () {
    // Сначала семь схем, которые есть и в учебных данных, потом две долгие, отдельный перевод и две со средним риском.
    const last = (key) => ['network', 'piling', 'stranger', 'spread', 'slow'].indexOf(key);
    const schemes = Object.entries(Trace.config.schemes).sort(
      (a, b) => last(a[0]) - last(b[0]) || b[1].points - a[1].points
    );
    $('method-schemes').innerHTML = schemes
      .map(
        ([key, s]) =>
          `<tr><td class="nowrap"><b>${NAMES[key]}</b>${Trace.ownSigns.includes(key) ? '<br><span class="muted">Наш признак</span>' : ''}</td><td>${esc(Trace.advice[key].about + (MORE[key] ?? ''))}<br>${inFile(key)}</td><td class="num">${s.points}</td></tr>`
      )
      .join('');
    const e = Trace.evaluation;
    renderAnswers();
    $('method-check').innerHTML = `${ownFile(state.quality, `По разметке в файле ${esc(state.fileName)}`)}<h3>На учебных данных</h3>
      <p>Мы создали ${e.months} учебных месяцев, ${number.format(e.operations)} операций, где заранее известно, что подозрительно. Среди них есть зарплаты, сборы на подарок, крупные покупки, помощь родственникам и поездки.</p>
      <div class="table-wrap"><table class="compare"><thead><tr><th></th>${HEAD}</tr></thead><tbody>
        <tr><td><b>Наши правила</b></td>${cells(e.rules)}</tr>
        <tr><td>Маленькая нейросеть</td>${cells(e.net)}</tr>
        <tr><td>Только модель</td>${cells(e.model)}</tr>
        <tr><td>Самые крупные переводы</td>${cells(e.largest)}</tr></tbody></table></div>
      <p class="muted">Последняя строка показывает способ без программы: проверить столько же операций, но выбрать самые крупные.</p>
      <p>Маленькую нейросеть мы обучили сами на 80 других учебных месяцах. Она работает прямо в браузере и не знает наших правил. Из ${number.format(e.rules.missed)} операций, которые пропустили правила, она заметила ${number.format(e.net.foundMissed)}.</p>
      <p class="muted">На оценку нейросеть не влияет: она не объясняет свой ответ, а училась на данных, которые создала та же программа. На настоящих переводах её результат будет хуже.</p>
      <p><button type="button" class="button" data-action="new-month">Проверить на новом учебном месяце</button></p>
      <p class="muted">Кнопка создаёт случайный месяц с ответами и открывает его вместо текущего файла. Сайт покажет, что нашёл, что пропустил и что отметил зря.</p>
      <h3>Сколько операций каждой схемы находят правила</h3>
      <ul class="bars">${Object.entries(e.schemes)
        .sort((a, b) => b[1].recall - a[1].recall)
        .map(
          ([key, s]) =>
            `<li><span>${NAMES[key]}</span><i><em style="width:${s.recall}%"></em></i><b>${number.format(s.recall)}%</b></li>`
        )
        .join('')}</ul>
      <p class="muted">Учебные данные создали мы сами, поэтому на настоящих результат будет другим. Хуже всего находятся крупные переводы незнакомцам: если сумма больше обычной не в десять раз, а меньше, программа её пропускает. Они же дают почти все ложные тревоги, потому что честная покупка с рук выглядит так же.</p>
      <h3>Если сдвинуть пороги</h3>
      <p>Мы по очереди сдвинули каждый из 125 порогов на 20% в обе стороны. Список из 102 операций демо-файла не изменился в 245 проверках из 250.</p>
      <p class="muted">Остальные 5 касаются дробления: оно зависит от круглых сумм, чуть ниже которых идут переводы.</p>
      <h3 id="method/careful">Если мошенник осторожнее</h3>
      <p>Мы изменили пять цепочек демо-файла, в них 22 операции: замедлили переводы или увеличили долю, которую оставляет себе посредник. В таблице видно, какой риск они получают.</p>
      <div class="table-wrap"><table class="compare"><thead><tr><th>Что делает мошенник</th><th class="num">Высокий</th><th class="num">Средний</th><th class="num">Низкий</th></tr></thead><tbody>
        <tr><td>Как в файле</td><td class="num">22</td><td class="num">0</td><td class="num">0</td></tr>
        <tr><td>Ждёт на каждом счёте почти 2 часа</td><td class="num">22</td><td class="num">0</td><td class="num">0</td></tr>
        <tr><td>Ждёт 3 часа</td><td class="num">5</td><td class="num">17</td><td class="num">0</td></tr>
        <tr><td>Ждёт 6 дней</td><td class="num">5</td><td class="num">17</td><td class="num">0</td></tr>
        <tr><td>Оставляет на каждом шаге 25%</td><td class="num">22</td><td class="num">0</td><td class="num">0</td></tr>
        <tr><td>Оставляет 35%</td><td class="num">5</td><td class="num">16</td><td class="num">1</td></tr>
        <tr><td>Оставляет половину</td><td class="num">5</td><td class="num">10</td><td class="num">7</td></tr></tbody></table></div>
      <p class="muted">Высокий риск можно обойти, если ждать дольше двух часов или оставлять больше 30%. Но первый перевод каждой цепочки остаётся с высоким риском, а большинство остальных получает средний: суммы слишком велики для этих счетов.</p>
      <h3>На чужих данных</h3>
      <p>Свои данные слишком удобны для своих правил. Поэтому мы взяли открытый искусственный набор Aletheon, 397 624 операции. На 10 случаях отмывания настраивали долгие схемы, остальные 15 оставили для проверки.</p>
      <div class="table-wrap"><table class="compare"><thead><tr><th></th><th class="num">До долгих схем</th><th class="num">Сейчас</th></tr></thead><tbody>
        <tr><td><b>Найдено в 15 новых случаях</b></td><td class="num">14 из 785</td><td class="num">457 из 785</td></tr>
        <tr><td>Верных среди всех отмеченных</td><td class="num">2,3%</td><td class="num">61,8%</td></tr></tbody></table></div>
      <p class="muted">Схемы через заграничные платежи программа не видит: из 152 таких операций нашлась одна, потому что в файле нет страны и назначения платежа.</p>
      <p>Второй чужой набор: миллион вымышленных операций и 2075 счетов-посредников. По одной половине мы добавили два случая: много похожих сумм за сутки и быстрый сбор от трёх человек. Другую половину оставили для проверки.</p>
      <div class="table-wrap"><table class="compare"><thead><tr><th></th><th class="num">Было</th><th class="num">Сейчас</th></tr></thead><tbody>
        <tr><td><b>Найдено посредников</b></td><td class="num">354 из 877</td><td class="num">641 из 877</td></tr>
        <tr><td>Верных среди всех отмеченных</td><td class="num">91,2%</td><td class="num">98,5%</td></tr></tbody></table></div>
      <p class="muted">Из 236 пропущенных 210 связаны только общим телефоном, а таких данных в файле нет. Крупные переводы незнакомцам здесь не считали: на этом наборе они почти всегда ложная тревога.</p>`;
    $('method-case').innerHTML = `<ul class="case-check">${Trace.caseCheck(state.result)
      .map(
        (x) =>
          `<li><b class="${x.ok ? 'yes' : x.absent ? 'absent' : 'no'}">${x.ok ? 'Да' : x.absent ? 'Нет в&nbsp;файле' : 'Нет'}</b><div><strong>${esc(x.name)}</strong><p>${esc(x.text)}</p></div><a href="${esc(x.href)}">${esc(x.open)}</a></li>`
      )
      .join('')}</ul>`;
    const c = Trace.config.crypto;
    $('method-crypto').innerHTML =
      `<p>Номера счёта в крипто-файле нет, поэтому программа ищет совпадение: на счёт пришли деньги, и не позже чем через ${c.window / 3600000} часа на кошельке появилось от ${number.format(c.keep * 100)}% этой суммы. Связь показывается, если случайно она нашлась бы не чаще чем в ${number.format(c.maxChance * 100)}% случаев. На оценку риска она не влияет.</p>
      <div class="table-wrap"><table class="compare"><thead><tr><th></th>${HEAD}</tr></thead><tbody><tr><td><b>Связи с кошельками</b></td>${cells(e.crypto)}</tr></tbody></table></div>
      <p class="muted">Проверено на тех же учебных месяцах. Теряются покупки с большой задержкой или комиссией.</p>`;
  };
})((globalThis.Trace ??= {}));
