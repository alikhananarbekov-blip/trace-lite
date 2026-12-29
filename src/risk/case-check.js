// Самопроверка: программа пересчитывает требования кейса на открытом файле. Каждый пункт может и не пройти.
(function (Trace) {
  // Схемы, которых нет среди примеров в условии кейса: их придумала команда.
  Trace.ownSigns = ['loop', 'cardJump', 'scatter', 'network', 'piling'];

  Trace.caseCheck = function (result, config = Trace.config) {
    const { number, money, plural } = Trace.helpers;
    const { transactions, accounts, schemes } = result,
      { medium, high } = config.levels;
    const levelOf = (score) => (score >= high ? 'high' : score >= medium ? 'medium' : 'low');
    const operations = (n) => `${number.format(n)} ${plural(n, 'операция', 'операции', 'операций')}`;
    const hot = transactions.filter((t) => t.level === 'high'),
      riskiest = [...accounts].sort((a, b) => b.score - a.score);
    const checks = [];
    // absent: в самом файле такого нет, это не ошибка программы.
    const add = (name, ok, text, href, open, absent = false) =>
      checks.push({ name, ok, absent: !ok && absent, text, href, open });

    add(
      'Загрузка CSV',
      transactions.length > 0 && accounts.length > 0,
      `${operations(transactions.length)}, счетов ${number.format(accounts.length)}, общая сумма ${money(result.total)}.`,
      '#data',
      'Открыть данные'
    );

    const found = new Set(schemes.filter((s) => !s.slow).map((s) => s.type)),
      own = schemes.filter((s) => !s.slow && Trace.ownSigns.includes(s.type));
    add(
      'Не меньше трёх признаков, есть свой',
      found.size >= 3 && own.length > 0,
      `В этом файле сработало разных признаков: ${found.size}. Схем по своим признакам найдено: ${own.length}.`,
      own.length ? `#graph/scheme/${own[0].id}` : '#risks',
      own.length ? 'Открыть свой признак' : 'Открыть риски',
      true
    );

    const all = [...transactions, ...accounts];
    const wrong = all.filter(
      (x) => !Number.isInteger(x.score) || x.score < 0 || x.score > 100 || x.level !== levelOf(x.score)
    ).length;
    add(
      'Оценка от 0 до 100 и уровень',
      !wrong,
      `Пересчитали уровень у всех операций и счетов (${number.format(all.length)}). Расхождений: ${wrong}.`,
      '#risks',
      'Открыть риски'
    );

    const hotAccounts = accounts.filter((a) => a.level === 'high'),
      silent = [...hot, ...hotAccounts].filter((x) => !x.reasons?.length).length;
    add(
      'Причины у высокого риска',
      !silent,
      `С высоким риском ${operations(hot.length)} и ${number.format(hotAccounts.length)} ${plural(hotAccounts.length, 'счёт', 'счёта', 'счетов')}. Без причины: ${silent}.`,
      hot.length ? `#risks/${encodeURIComponent([...hot].sort((a, b) => b.score - a.score)[0].id)}` : '#risks',
      'Открыть причины'
    );

    // Высокую оценку должна давать схема, а не город, возраст счёта или канал сами по себе.
    const inScheme = new Set(schemes.flatMap((s) => s.transactions.map((h) => h.tx.id))),
      alone = hot.filter((t) => !inScheme.has(t.id)).length;
    add(
      'Город, возраст и канал не решают одни',
      !alone,
      `Высокий риск даёт только найденная схема или крупный перевод незнакомцу. Операций без них: ${alone}.`,
      '#method',
      'Открыть правила'
    );

    const chain = schemes.find((s) => s.type === 'chain' && !s.slow),
      top = riskiest[0];
    // Граф показывает не всех соседей сразу, поэтому скрытых тоже считаем.
    const near = [1, 2].map((steps) => {
      if (!top) return 0;
      const { nodes, hidden } = Trace.graph.neighbourhood(result, top.id, steps);
      return nodes.length - 1 + hidden;
    });
    add(
      'Граф на 1–2 шага и цепочка',
      Boolean(chain) && near[0] > 0,
      `Соседей у ${top?.id}: за 1 шаг ${near[0]}, за 2 шага ${near[1]}. Цепочек посредников найдено: ${schemes.filter((s) => s.type === 'chain' && !s.slow).length}.`,
      chain ? `#graph/scheme/${chain.id}/play` : `#graph/account/${encodeURIComponent(top?.id ?? '')}`,
      chain ? 'Показать цепочку' : 'Открыть граф',
      true
    );

    // Собираем файл, читаем его обратно и сравниваем с тем, что на экране.
    const [head, ...rows] = Trace.resultsCsv(transactions).trim().split('\n');
    const differ = transactions.filter((t, i) => Number(rows[i]?.slice(rows[i].lastIndexOf(',') + 1)) !== t.score).length;
    add(
      'results.csv совпадает с экраном',
      head === 'transaction_id,risk_score' && rows.length === transactions.length && !differ,
      `Собрали файл и сравнили. Строк: ${number.format(rows.length)}, отличий от экрана: ${differ}.`,
      '#risks',
      'Открыть риски'
    );

    // Запрос к ИИ собираем так же, как перед отправкой, и ищем в нём номера и города. Сам запрос не уходит.
    const asked = riskiest.filter((a) => a.level !== 'low').slice(0, 40),
      secret = [...new Set(transactions.map((t) => t.city))].filter((c) => c && c.length > 2);
    // На большом файле один запрос собирается долго, поэтому проверяем столько, сколько успеем за треть секунды.
    const started = Date.now();
    let checked = 0;
    const leaks = asked.filter((a) => {
      if (checked && Date.now() - started > 300) return false;
      checked++;
      const { text } = Trace.aiFacts(result, a.id);
      const ids = new Set(transactions.filter((t) => t.from === a.id || t.to === a.id).flatMap((t) => [t.id, t.from, t.to]));
      const words = new Set(text.split(/[^\p{L}\p{N}_-]+/u));
      // Свои метки запроса, A1 и T1, могут совпасть с короткими номерами в файле, их не считаем.
      return (
        [...ids].some((id) => !/^[AT]\d+$/.test(id) && words.has(id)) ||
        secret.some((city) => (/^[\p{L}-]+$/u.test(city) ? words.has(city) : text.includes(city)))
      );
    }).length;
    add(
      'ИИ не видит номеров и городов',
      !leaks,
      `Собрали запросы по самым рискованным счетам (${checked}), но не отправили. С номером или городом: ${leaks}.`,
      top ? `#ai/${encodeURIComponent(top.id)}` : '#ai',
      'Прочитать запрос'
    );
    return checks;
  };
})((globalThis.Trace ??= {}));
