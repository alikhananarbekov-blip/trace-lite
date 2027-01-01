// Вкладка «Как считаем»: правила из config.js, проверка точности и ограничения.
(function (Trace) {
  const { state, $, esc, transactionLink } = Trace.ui;
  const { number, money } = Trace.helpers;
  const NAMES = {
    chain: 'Цепочка посредников',
    scatter: 'Раздали и собрали',
    loop: 'Деньги по кругу',
    collector: 'Сборщик переводов',
    splitting: 'Дробление суммы',
    nightBurst: 'Ночная серия',
    cardJump: 'Карта в двух городах',
    safeAccount: 'Перевод на «безопасный счёт»',
    drain: 'Счёт опустошают',
    probes: 'Пробные суммы, потом крупная',
    relay: 'Счёт-транзит',
    pyramid: 'Похоже на пирамиду',
    pingPong: 'Туда и обратно',
    network: 'Переводы через посредников',
    piling: 'Много переводов подряд',
    stranger: 'Крупный перевод незнакомцу',
    spread: 'Раздали разным людям',
    slow: 'Возможная схема'
  };

  // У части схем есть второй случай или исключение, их описываем в той же строке.
  const MORE = {
    nightBurst: ' Если в файле ночью платят почти так же часто, как днём, риск только средний.',
    stranger: ' Если таких переводов в файле больше 1%, риск только средний.',
    splitting: ' Второй случай: за сутки одним и тем же людям уходит шесть и больше похожих сумм.',
    collector: ' Хватит и трёх человек, если деньги ушли за сутки, а других поступлений на счёт почти не было.',
    slow: ' Если через все счета прошло от 500 000 ₸ почти без потерь, риск высокий.'
  };

  // Результаты опытов. Числа первых двух повторяет npm run stability, их сверяют тесты.
  const SHIFTED = `<p>Мы по очереди сдвинули каждый из 214 порогов на 20% в обе стороны. Список из 102 операций демо-файла не изменился в 421 проверке из 428.</p>
    <p class="muted">Из остальных семи пять касаются дробления: оно зависит от круглых сумм, чуть ниже которых идут переводы.</p>`;

  const CAREFUL = `<h3>Что показала наша проверка</h3><p>Мы изменили пять цепочек демо-файла, в них 22 операции: замедлили переводы или увеличили долю, которую оставляет себе посредник. В таблице видно, какой риск они получают.</p>
    <div class="table-wrap"><table class="compare"><thead><tr><th>Что делает мошенник</th><th class="num">Высокий</th><th class="num">Средний</th><th class="num">Низкий</th></tr></thead><tbody>
      <tr><td>Как в файле</td><td class="num">22</td><td class="num">0</td><td class="num">0</td></tr>
      <tr><td>Ждёт на каждом счёте почти 6 часов</td><td class="num">22</td><td class="num">0</td><td class="num">0</td></tr>
      <tr><td>Ждёт 7 часов</td><td class="num">0</td><td class="num">22</td><td class="num">0</td></tr>
      <tr><td>Ждёт 6 дней</td><td class="num">0</td><td class="num">22</td><td class="num">0</td></tr>
      <tr><td>Оставляет на каждом шаге 25%</td><td class="num">22</td><td class="num">0</td><td class="num">0</td></tr>
      <tr><td>Оставляет 35%</td><td class="num">0</td><td class="num">21</td><td class="num">1</td></tr>
      <tr><td>Оставляет половину</td><td class="num">0</td><td class="num">15</td><td class="num">7</td></tr></tbody></table></div>
    <p class="muted">Высокий риск можно обойти, если ждать дольше шести часов или оставлять больше 30%. Но почти все операции тогда получают средний риск и остаются в списке: суммы слишком велики для этих счетов.</p>`;

  const FOREIGN = `<p>Свои данные слишком удобны для своих правил. Поэтому мы взяли открытый искусственный набор Aletheon, 397 624 операции. На 10 случаях отмывания настраивали долгие схемы, остальные 15 оставили для проверки.</p>
    <div class="table-wrap"><table class="compare"><thead><tr><th></th><th class="num">До долгих схем</th><th class="num">Сейчас</th></tr></thead><tbody>
      <tr><td><b>Найдено в 15 новых случаях</b></td><td class="num">14 из 785</td><td class="num">438 из 785</td></tr>
      <tr><td>Верных среди всех отмеченных</td><td class="num">2,3%</td><td class="num">61,2%</td></tr></tbody></table></div>
    <p class="muted">Схемы через заграничные платежи программа не видит: из 152 таких операций нашлась одна, потому что в файле нет страны и назначения платежа.</p>
    <p>Второй чужой набор: миллион вымышленных операций и 2075 счетов-посредников. По одной половине мы добавили два случая: много похожих сумм за сутки и быстрый сбор от трёх человек. Другую половину оставили для проверки.</p>
    <div class="table-wrap"><table class="compare"><thead><tr><th></th><th class="num">Было</th><th class="num">Сейчас</th></tr></thead><tbody>
      <tr><td><b>Найдено посредников</b></td><td class="num">354 из 877</td><td class="num">641 из 877</td></tr>
      <tr><td>Верных среди всех отмеченных</td><td class="num">91,2%</td><td class="num">97,7%</td></tr></tbody></table></div>
    <p class="muted">Из 236 пропущенных 210 связаны только общим телефоном, а таких данных в файле нет. Крупные переводы незнакомцам здесь не считали: на этом наборе они почти всегда ложная тревога.</p>
    <p>Третий чужой набор: 195 422 платежа между фирмами разных стран. Ложных тревог там стало 1456 вместо 38 688, но находят правила только 1,3% подозрительных операций. Для платежей между фирмами нужны другие правила.</p>`;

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
    $('method-answers').innerHTML = `<div class="row"><button type="button" class="button" data-action="new-month">Проверить на новом учебном месяце</button><button type="button" class="button" data-action="pick-answers">Сверить с файлом ответов</button></div>
      <p class="muted">Первая кнопка создаёт случайный месяц с ответами и открывает его вместо текущего файла. Вторая сверяет открытый файл с вашими ответами: нужны номер операции и метка, 1 подозрительная, 0 обычная. Подойдёт и простой список подозрительных номеров.</p>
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

  // Раздел, который раскрывается по нажатию. По адресу #method/id он открывается сразу.
  const fold = (title, html, id) =>
    `<details${id ? ` id="method/${id}"` : ''}><summary>${title}</summary>${html}</details>`;

  // Те же учебные месяцы, разрезанные на короткие файлы.
  const shortFile = (e) => `<p>Мы разрезали те же ${e.months} учебных месяцев на короткие файлы и проверили каждый отдельно.</p>
      <div class="table-wrap"><table class="compare"><thead><tr><th></th>${HEAD}</tr></thead><tbody>
        <tr><td>Файл за 1 день</td>${cells(e.short[1])}</tr>
        <tr><td>Файл за 3 дня</td>${cells(e.short[3])}</tr>
        <tr><td>Файл за неделю</td>${cells(e.short[7])}</tr>
        <tr><td><b>Файл за месяц</b></td>${cells(e.rules)}</tr></tbody></table></div>
      <p>Отметкам можно верить почти так же, но пропусков больше: сбор денег или круг тянутся несколько дней, и в коротком файле видна только их часть.</p>`;

  // Пороги в тенге подстраиваются под файл с мелкими переводами: см. fit в config.js.
  function scaleNote() {
    const { scale } = state.result,
      { usual } = Trace.config.fit;
    return scale < 1
      ? `<p><b>Обычная сумма в этом файле ${money(usual * scale)}, поэтому наименьшие суммы в правилах уменьшены в ${number.format(Math.round(10 / scale) / 10)} раза.</b> Они рассчитаны на файлы, где обычная сумма от ${money(usual)}.</p>`
      : '';
  }

  // Баллы выбрали мы, поэтому рядом с каждым написано почему. Проверка баллов: npm run stability.
  function renderPoints() {
    const { signals: s, calming, levels } = Trace.config,
      minutes = (ms) => ms / 60000,
      [often, more, most] = [...s.amount.steps].reverse();
    const rows = [
      [
        'Крупная сумма',
        `${often[1]}, ${more[1]}, ${most[1]}`,
        `Больше обычной в ${often[0]}, ${more[0]} или ${most[0]} раз. Самый заметный признак, но крупные покупки бывают у всех`
      ],
      [
        'Деньги сразу ушли дальше',
        s.transit.points,
        'Так делают посредники, но люди переводят деньги и между своими счетами'
      ],
      [
        'Незнакомый счёт',
        s.bigStranger.points,
        `От ${number.format(s.bigStranger.minAmount)} ₸ и в ${s.bigStranger.times} раз больше обычной. Вместе с крупной суммой даёт средний риск: этого хватает, чтобы позвонить владельцу`
      ],
      [
        'Серия переводов',
        s.dayBurst.points,
        `От ${s.dayBurst.minCount} за ${minutes(s.dayBurst.window)} минут. Бывает и при честных выплатах`
      ],
      [
        'Новый счёт',
        s.youngAccount.points,
        `Моложе ${s.youngAccount.days} дней, а сумма от ${number.format(s.youngAccount.minAmount)} ₸. Сам по себе новый счёт баллов не даёт`
      ],
      ['Ночь', s.night.points, `До ${s.night.untilHour} утра. Ночью переводят многие, поэтому баллов мало`],
      ['Новый получатель', s.newReceiver.points, 'Самый слабый признак: новые получатели бывают у всех'],
      [
        'Похоже на зарплату',
        `−${Math.abs(calming.payroll.points)}`,
        'Много выплат в рабочее время со старого счёта. Этот признак снижает оценку'
      ]
    ];
    const share = `${Math.round(s.addToScheme * 100)}%`;
    $('method-points').innerHTML =
      `${scaleNote()}<p>Баллы выбрали мы. Чем труднее найти картине честное объяснение, тем их больше. Цепочка посредников получает ${Trace.config.schemes.chain.points}: обычному платежу такой путь не нужен. Крупный перевод незнакомцу получает ${Trace.config.schemes.stranger.points}, потому что это может быть и покупка с рук.</p>
      <p>Высокий риск начинается с ${levels.high}. Одиночные признаки вместе дают не больше ${s.cap}, поэтому сами до него не доходят. Если операция входит в схему, к её баллам добавляется ${share} от одиночных признаков: так самые странные операции оказываются выше в списке.</p>
      <p>Мы проверили, не подогнаны ли баллы: дали всем схемам по 70 и меняли долю от 0 до 100%. Каждый раз высокий риск получали те же 102 операции демо-файла. Список изменится, только если дать схеме меньше 70.</p>
      <div class="folds">${fold(
        'Баллы одиночных признаков',
        `<div class="table-wrap"><table class="scheme-table"><thead><tr><th>Признак</th><th>Почему столько</th><th class="num">Баллы</th></tr></thead><tbody>${rows
          .map(([name, points, why]) => `<tr><td class="nowrap"><b>${name}</b></td><td>${why}.</td><td class="num">${points}</td></tr>`)
          .join('')}</tbody></table></div>`
      )}${fold(
        `Почему доля ${share}`,
        `<div class="table-wrap"><table class="compare"><thead><tr><th>Доля одиночных признаков</th><th class="num">Высокий риск</th><th class="num">Оценок ровно 100</th></tr></thead><tbody>
        <tr><td>0%</td><td class="num">102</td><td class="num">0</td></tr>
        <tr><td>20%</td><td class="num">102</td><td class="num">0</td></tr>
        <tr><td><b>30%, как сейчас</b></td><td class="num">102</td><td class="num">2</td></tr>
        <tr><td>40%</td><td class="num">102</td><td class="num">25</td></tr>
        <tr><td>100%</td><td class="num">102</td><td class="num">58</td></tr></tbody></table></div>
      <p class="muted">При 40% и больше много операций получают ровно 100, и непонятно, какую проверять первой. Поэтому оставили 30%.</p>`
      )}</div>`;
  }

  const schemeBars = (schemes) =>
    `<ul class="bars">${Object.entries(schemes)
      .sort((a, b) => b[1].recall - a[1].recall)
      .map(
        ([key, s]) =>
          `<li><span>${NAMES[key]}</span><i><em style="width:${s.recall}%"></em></i><b>${number.format(s.recall)}%</b></li>`
      )
      .join('')}</ul>
    <p class="muted">Крупные переводы незнакомцам дают почти все ложные тревоги, потому что честная покупка с рук выглядит так же.</p>`;

  Trace.renderMethod = function () {
    // Сначала семь схем, которые есть и в учебных данных, потом шесть схем про обман владельца и транзит,
    // две долгие, отдельный перевод и две со средним риском.
    const LATER = 'safeAccount drain probes relay pyramid pingPong network piling stranger spread slow'.split(' '),
      last = (key) => LATER.indexOf(key);
    const schemes = Object.entries(Trace.config.schemes).sort(
      (a, b) => last(a[0]) - last(b[0]) || b[1].points - a[1].points
    );
    $('method-schemes').innerHTML = schemes
      .map(
        ([key, s]) =>
          `<tr><td class="nowrap"><b>${NAMES[key]}</b>${Trace.ownSigns.includes(key) ? '<br><span class="muted">Наш признак</span>' : ''}</td><td>${esc(Trace.advice[key].about + (MORE[key] ?? ''))}<br>${inFile(key)}</td><td class="num">${s.points}</td></tr>`
      )
      .join('');
    renderPoints();
    const e = Trace.evaluation,
      big = e.schemes.stranger;
    renderAnswers();
    $('method-check').innerHTML = `${ownFile(state.quality, `По разметке в файле ${esc(state.fileName)}`)}<h3>На учебных данных</h3>
      <p>Мы создали ${e.months} учебных месяцев, ${number.format(e.operations)} операций, где заранее известно, что подозрительно. Среди них есть зарплаты, сборы на подарок, крупные покупки, помощь родственникам и поездки.</p>
      <div class="table-wrap"><table class="compare"><thead><tr><th></th>${HEAD}</tr></thead><tbody>
        <tr><td><b>Наши правила</b></td>${cells(e.rules)}</tr>
        <tr><td>Маленькая нейросеть</td>${cells(e.net)}</tr>
        <tr><td>Только модель</td>${cells(e.model)}</tr>
        <tr><td>Самые крупные переводы</td>${cells(e.largest)}</tr></tbody></table></div>
      <p class="muted">Последняя строка показывает способ без программы: проверить столько же операций, но выбрать самые крупные.</p>
      <p>Хуже всего находятся крупные переводы незнакомцам. Из ${big.total} таких высокий риск получили ${big.found}, ещё ${big.medium} средний, а ${big.total - big.found - big.medium} программа пропустила.</p>
      <p>Учебные данные создали мы сами, поэтому на настоящих результат будет другим. На чужом наборе верных отметок меньше, 61,2%. <a href="#method/foreign">Посмотреть чужие данные</a></p>`;
    $('method-net').innerHTML = `<p>Маленькую нейросеть мы обучили сами на 80 других учебных месяцах. Она работает прямо в браузере и не знает наших правил. Из ${number.format(e.rules.missed)} операций, которые пропустили правила, она заметила ${number.format(e.net.foundMissed)}.</p>
      <p class="muted">На оценку нейросеть не влияет: она не объясняет свой ответ, а училась на данных, которые создала та же программа. На настоящих переводах её результат будет хуже.</p>`;
    $('method-more').innerHTML = [
      fold('Сколько операций каждой схемы находят правила', schemeBars(e.schemes)),
      fold('Если сдвинуть пороги', SHIFTED),
      fold('Если файл короткий', shortFile(e), 'short'),
      fold('Если мошенник осторожнее', Trace.carefulView.html() + CAREFUL, 'careful'),
      fold('На чужих данных', FOREIGN, 'foreign')
    ].join('');
    Trace.carefulView.start();
    $('method-case').innerHTML = `<ul class="case-check">${Trace.caseCheck(state.result)
      .map(
        (x) =>
          `<li><b class="${x.ok ? 'yes' : x.absent ? 'absent' : 'no'}">${x.ok ? 'Да' : x.absent ? 'Нет в&nbsp;файле' : 'Нет'}</b><div><strong>${esc(x.name)}</strong><p>${esc(x.text)}</p></div><a href="${esc(x.href)}">${esc(x.open)}</a></li>`
      )
      .join('')}</ul>`;
    const c = Trace.config.crypto;
    const r = e.refund;
    $('method-refund').innerHTML =
      `<p>На ${e.months} учебных месяцах программа нашла ${number.format(r.found)} из ${number.format(r.found + r.missed)} переводов, где люди потеряли деньги. Лишних было ${number.format(r.falseAlarm)}. Два способа назвали один и тот же главный счёт в ${number.format(r.same)} делах из ${number.format(r.cases)}.</p>`;
    $('method-crypto').innerHTML =
      `<p>Номера счёта в крипто-файле нет, поэтому программа ищет совпадение: на счёт пришли деньги, и не позже чем через ${c.window / 3600000} часа на кошельке появилось от ${number.format(c.keep * 100)}% этой суммы. Связь показывается, если случайно она нашлась бы не чаще чем в ${number.format(c.maxChance * 100)}% случаев. На оценку риска она не влияет.</p>
      <div class="table-wrap"><table class="compare"><thead><tr><th></th>${HEAD}</tr></thead><tbody><tr><td><b>Связи с кошельками</b></td>${cells(e.crypto)}</tr></tbody></table></div>
      <p class="muted">Проверено на тех же учебных месяцах. Теряются покупки с большой задержкой или комиссией.</p>`;
  };
})((globalThis.Trace ??= {}));
