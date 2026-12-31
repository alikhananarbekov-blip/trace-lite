// Справка от ИИ: собирает обезличенный запрос, отправляет его на сервер проекта и проверяет ответ.
// Ключ Claude API лежит только на сервере (папка server), на сайте его нет.
// Текст запроса складывается только из готовых формулировок и посчитанных чисел. Ничего из файла
// (номера, города, даты, каналы) в него не копируется, поэтому и вырезать нечего.
(function (Trace) {
  const { number, plural, duration } = Trace.helpers;
  const LEVELS = { high: 'высокий риск', medium: 'средний риск', low: 'низкий риск' };
  const SIGNALS = {
    amount: (n) => `сумма примерно в ${number.format(n)} ${plural(n, 'раз', 'раза', 'раз')} выше обычной для счёта`,
    noHistory: () => 'крупная сумма, а истории у счёта почти нет',
    transit: () => 'деньги пришли и почти сразу ушли дальше',
    dayBurst: () => 'серия переводов подряд',
    night: () => 'ночь',
    newReceiver: () => 'новый получатель',
    bigStranger: () => 'новый получатель',
    youngAccount: () => 'новый счёт и крупная сумма',
    payroll: () => 'похоже на массовые выплаты, например зарплату'
  };

  // Суммы округляются до трёх значащих цифр: точная сумма вместе со временем могла бы выдать перевод.
  const round = (v) => (v ? Number(v.toPrecision(3)) : 0);
  const about = (v) => `около ${number.format(round(v))} ₸`;
  const percent = (part, whole) => Math.round((part / whole) * 100);
  const sum = (list) => list.reduce((a, t) => a + t.amount, 0);
  const count = (n, one, few, many) => `${n} ${plural(n, one, few, many)}`;

  // Название новой схемы сервер не знает, поэтому для запроса у неё есть второе, из знакомых ему слов.
  const nameFor = (scheme) => Trace.adviceOf(scheme).ai?.title ?? scheme.title;

  // Возвращает текст запроса и словари, по которым метки в ответе превращаются обратно в номера.
  Trace.aiFacts = function (result, id, links = [], config = Trace.config) {
    const account = result.accounts.find((a) => a.id === id);
    const own = (t) => t.from === id || t.to === id;
    const byId = new Map(result.transactions.map((t) => [t.id, t]));
    const schemes = account.schemes.map((s) => result.schemes.find((x) => x.id === s));
    const crypto = links.filter((l) => l.account === id);

    // Сначала операции самого счёта, потом остальные шаги его схем.
    const inSchemes = schemes.flatMap((s) => s.transactions.map((h) => byId.get(h.tx.id)));
    const risky = result.transactions.filter((t) => own(t) && t.score >= 20).sort((a, b) => b.score - a.score);
    const wanted = [
      ...new Set([
        ...crypto.flatMap((l) => l.received.map((t) => byId.get(t.id))),
        ...inSchemes.filter(own),
        ...risky,
        ...inSchemes
      ])
    ];
    const list = wanted.slice(0, config.ai.maxOperations).sort((a, b) => a.time - b.time);

    const accounts = new Map([[id, 'A1']]),
      operations = new Map(),
      wallets = new Map();
    const label = (map, letter, key) => {
      if (!map.has(key)) map.set(key, `${letter}${map.size + 1}`);
      return map.get(key);
    };
    list.forEach((t) => {
      label(operations, 'T', t.id);
      label(accounts, 'A', t.from);
      label(accounts, 'A', t.to);
    });

    const lines = [`Счёт A1: оценка риска ${account.score} из 100, ${LEVELS[account.level]}.`];
    const side = (word, total, n) => `${word} ${about(total)} (${count(n, 'операция', 'операции', 'операций')})`;
    const share = account.receivedTotal && account.sentTotal ? percent(account.sentTotal, account.receivedTotal) : null;
    lines.push(
      `За весь период: ${[account.receivedCount && side('получил', account.receivedTotal, account.receivedCount), account.sentCount && side('отправил', account.sentTotal, account.sentCount)].filter(Boolean).join(', ')}.${share === null ? '' : ` Отправлено ${share}% от полученного.`}`
    );

    const near = Trace.graph.neighbourhood(result, id, 1, Infinity).nodes.slice(1),
      high = near.filter((n) => n.score >= config.levels.high).length;
    const group = Trace.graph.findGroups(result).find((g) => g.accounts.includes(id));
    lines.push(
      `Граф: переводы связывают A1 с другими счетами, их ${near.length}, из них с высоким риском ${high}.${group ? ` Операции высокого риска соединяют A1 в группу, в ней ${count(group.accounts.length, 'счёт', 'счёта', 'счетов')}.` : ''}`
    );

    if (schemes.length) lines.push('', 'Найденные схемы:');
    for (const s of schemes) {
      const steps = s.transactions.map((h) => h.tx),
        role = s.accounts.find((a) => a.id === id);
      const into = steps.some((t) => t.to === id),
        out = steps.some((t) => t.from === id);
      // Отправитель в начале схемы мог быть обманут, а при ночной серии и карте в двух городах доступ могли украсть.
      const victim = !out
        ? ''
        : !into && ['nightBurst', 'cardJump', 'drain', 'probes'].includes(s.type)
          ? 'Возможно, доступ к A1 украли у владельца.'
          : !into && role.points < 60
            ? 'Владелец A1 мог сам пострадать.'
            : '';
      const ai = Trace.adviceOf(s).ai ?? {};
      const shown = steps
        .filter((t) => operations.has(t.id))
        .sort((a, b) => a.time - b.time)
        .map((t) => operations.get(t.id));
      lines.push(
        `- ${nameFor(s)}. ${ai.about ?? Trace.adviceOf(s).about} A1 в этой схеме ${into && out ? 'получает деньги и отправляет дальше' : out ? 'только отправляет' : 'только получает'}, за роль ${role.points} из 100 баллов.${victim ? ` ${victim}` : ''} Всего в схеме ${count(s.accounts.length, 'счёт', 'счёта', 'счетов')}.${shown.length ? ` Операции: ${shown.join(', ')}.` : ''}`
      );
    }

    if (list.length) lines.push('', 'Операции по порядку, время считается от T1, если не сказано иначе:');
    list.forEach((t, i) => {
      // Откуда взялись деньги: всё, что пришло отправителю за три дня до перевода.
      const income = list.filter((p) => p.to === t.from && p.time < t.time && t.time - p.time <= 72 * 3600000),
        from = accounts.get(t.from);
      const share = income.length ? percent(t.amount, sum(income)) : 0;
      const source =
        !income.length || share > 105
          ? ''
          : income.length === 1
            ? ` До этого на ${from} пришла ${operations.get(income[0].id)}, прошло ${duration(t.time - income[0].time)}, ушло ${share}% от неё.`
            : ` До этого на ${from} ${plural(income.length, 'пришла', 'пришли', 'пришло')} ${count(income.length, 'операция', 'операции', 'операций')} на ${about(sum(income))}, ушло ${share}% этих денег.`;
      const passed = t.time - list[0].time,
        step = i ? t.time - list[i - 1].time : 0;
      // Спустя дни важнее, сколько прошло после соседней операции.
      const when = !i
        ? 'начало'
        : passed > 48 * 3600000 && step < 24 * 3600000
          ? `через ${duration(step)} после T${i}`
          : `через ${duration(passed)}`;
      const signs = [
        ...new Set(
          t.details.flatMap((d) =>
            d.scheme
              ? [nameFor(result.schemes.find((s) => s.id === d.scheme)).toLowerCase()]
              : SIGNALS[d.code]
                ? [SIGNALS[d.code](d.value)]
                : []
          )
        )
      ];
      lines.push(
        `${operations.get(t.id)}: ${accounts.get(t.from)} → ${accounts.get(t.to)}, ${about(t.amount)}, ${when}, риск ${t.score}.${signs.length ? ` Признаки: ${signs.join(', ')}.` : ''}${source}`
      );
    });
    if (wanted.length > list.length)
      lines.push(`Ещё операций, которые не поместились: ${wanted.length - list.length}.`);

    if (crypto.length)
      lines.push(
        '',
        'Возможная связь с криптокошельками. Это предположение по сумме и времени, на оценку оно не влияет:'
      );
    for (const l of crypto) {
      const from = l.received.map((t) => operations.get(t.id)).filter(Boolean);
      lines.push(
        `- Через ${duration(l.gap)} после ${from.join(', ') || 'поступления'} на кошелёк ${label(wallets, 'W', l.wallet)} пришло ${about(l.amount)}, это ${Math.round(l.share * 100)}% денег. Случайно так совпало бы в ${number.format(Math.round(l.chance * 1000) / 10)}% случаев.`
      );
    }
    if (!schemes.length) lines.push('', 'Схем с участием A1 не найдено, оценка складывается из одиночных признаков.');

    const back = (map, kind) => [...map].map(([real, name]) => [name, { kind, id: real }]);
    return {
      text: lines.join('\n'),
      labels: new Map([...back(accounts, 'account'), ...back(operations, 'operation'), ...back(wallets, 'wallet')])
    };
  };

  // ---------- Запрос к модели. Его собирает сервер ----------
  const SYSTEM = `Ты помогаешь аналитику банка разобраться со счётом A1. По посчитанным признакам напиши короткую справку на русском языке.

Аналитик читает её рядом с графом переводов и решает, что проверить первым. Все признаки он уже видит, поэтому не пересказывай их подряд, а свяжи: что происходило с деньгами и почему это необычно.

Правила:
- Опирайся только на данные из сообщения. Не добавляй операций, сумм, имён, городов и мотивов, которых там нет.
- Числа бери из данных готовыми и ничего не пересчитывай. Суммы округлены, поэтому пиши «около».
- Называй счета, операции и кошельки метками из данных: A1, T2, W1. Аналитику они покажутся настоящими номерами.
- Каждый факт держится на операциях. Перечисли их метки в поле operations.
- Оценка риска не доказывает вину. Пиши «похоже» и «возможно», не называй владельца преступником и не предлагай блокировать счёт: решает человек.
- Если владелец A1 мог сам пострадать, скажи об этом.
- Пиши простыми словами и короткими предложениями, без разметки.`;

  const text = (description) => ({ type: 'string', description });
  const SCHEMA = {
    type: 'object',
    properties: {
      summary: text('Главное о счёте, одно или два предложения'),
      facts: {
        type: 'array',
        description: 'От двух до четырёх фактов, самый важный первым',
        items: {
          type: 'object',
          properties: {
            text: text('Что произошло и чем это необычно, одно или два предложения'),
            operations: {
              type: 'array',
              description: 'Метки операций, на которых держится факт, например T1',
              items: { type: 'string' }
            }
          },
          required: ['text', 'operations'],
          additionalProperties: false
        }
      },
      checks: { type: 'array', description: 'Два или три шага: что проверить первым', items: { type: 'string' } },
      honest: text('Как это могло произойти без нарушений, одно предложение'),
      unknown: text('Чего по этим данным сказать нельзя, одно предложение')
    },
    required: ['summary', 'facts', 'checks', 'honest', 'unknown'],
    additionalProperties: false
  };

  Trace.aiRequest = (facts, config = Trace.config) => ({
    model: config.ai.model,
    max_tokens: config.ai.maxTokens,
    system: SYSTEM,
    messages: [{ role: 'user', content: facts.text }],
    output_config: { effort: config.ai.effort, format: { type: 'json_schema', schema: SCHEMA } },
    // Если защитный фильтр модели откажет, Claude API сам передаст запрос другой модели.
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default'
  });

  // ---------- Проверка ответа ----------
  // Модель иногда пишет метку русской буквой, поэтому А и Т принимаются в обеих раскладках.
  const LABEL = /(?<![\p{L}\p{N}_])([AАTТW])(\d+)(?![\p{L}\p{N}_])/gu;
  const latin = { А: 'A', Т: 'T' };
  // Обвинения и советы, которые решают за человека. «Невиновен» и «не виноват» обвинением не считаются.
  const ACCUSING = new RegExp(
    [
      'блокир',
      'блокировк',
      'заморо[зж]',
      'замораж',
      'арест',
      'конфиск',
      'приостан[ао]в',
      'огранич\\p{L}*\\s+(?:доступ|операци|сч[её]т|перевод)',
      '(?<!не\\s*)винов',
      'преступ',
      'мошенник(?!ов|ам|ами|ах)'
    ].join('|'),
    'iu'
  );
  const NUMBER = /\d{1,3}(?:[ \u00a0\u202f]\d{3})+(?:[.,]\d+)?|\d+(?:[.,]\d+)?/g;
  const COUNTED =
    /^\s*(?:\p{L}+\s+)?(?:операц|перевод|сч[её]т|раз|шаг|посредник|отправител|получател|людей|человек|кошел|схем)/iu;

  const split = (value) => {
    const parts = [];
    let last = 0;
    for (const m of value.matchAll(LABEL)) {
      parts.push({ text: value.slice(last, m.index) }, { label: (latin[m[1]] ?? m[1]) + m[2] });
      last = m.index + m[0].length;
    }
    parts.push({ text: value.slice(last) });
    return parts.filter((p) => p.label || p.text);
  };
  const plain = (value) => value.replace(LABEL, ' ');
  function numbers(value) {
    return [...plain(value).matchAll(NUMBER)].map((m) => {
      const after = plain(value).slice(m.index + m[0].length);
      const scale = /^\s*тыс/i.test(after) ? 1e3 : /^\s*млн/i.test(after) ? 1e6 : 1;
      // Проценты сверяются только с процентами: «37 мин» в данных не оправдывает «37%» в ответе.
      const unit = /^\s*(?:%|процент)/i.test(after) ? '%' : '';
      return {
        shown: m[0] + unit,
        value: Math.round(Number(m[0].replace(/[ \u00a0\u202f]/g, '').replace(',', '.')) * scale * 100) / 100 + unit,
        amount: Number(m[0]),
        counted: COUNTED.test(after)
      };
    });
  }

  // Оставляет только то, что держится на операциях из запроса. Числа, которых там не было, отмечает.
  Trace.aiCheck = function (answer, facts) {
    const known = new Set(numbers(facts.text).map((n) => n.value)),
      size = facts.labels.size;
    const fine = (value) =>
      typeof value === 'string' &&
      value.trim() &&
      !ACCUSING.test(value) &&
      split(value).every((p) => !p.label || facts.labels.has(p.label));
    const read = (value) => ({
      parts: split(value.trim()),
      doubts: [
        ...new Set(
          numbers(value)
            .filter((n) => !known.has(n.value) && !(n.counted && n.amount <= size))
            .map((n) => n.shown)
        )
      ]
    });
    const list = (value) => (Array.isArray(value) ? value : []);
    const operation = (label) => {
      const key = String(label).trim().replace(/^Т/, 'T');
      return facts.labels.get(key)?.kind === 'operation' ? key : null;
    };

    const kept = list(answer?.facts).filter(
      (f) => fine(f?.text) && list(f.operations).length && f.operations.every(operation)
    );
    const checks = list(answer?.checks).filter(fine),
      single = ['summary', 'honest', 'unknown'].filter((key) => fine(answer?.[key]));
    if (!kept.length) return null;
    return {
      ...Object.fromEntries(single.map((key) => [key, read(answer[key])])),
      facts: kept.map((f) => ({ ...read(f.text), operations: [...new Set(f.operations.map(operation))] })),
      checks: checks.map(read),
      dropped: list(answer.facts).length - kept.length + list(answer.checks).length - checks.length + 3 - single.length
    };
  };

  // ---------- Отправка ----------
  // На сервер уходит только текст с метками. Инструкцию для модели сервер добавляет сам.
  Trace.aiExplain = async function (facts, signal, send = fetch) {
    const { server, timeout } = Trace.config.ai,
      stop = new AbortController(),
      cancel = () => stop.abort();
    let response,
      body = null,
      late = false;
    const timer = setTimeout(() => {
      late = true;
      cancel();
    }, timeout);
    signal?.addEventListener('abort', cancel);
    if (signal?.aborted) cancel();
    try {
      response = await send(server, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ text: facts.text }),
        signal: stop.signal
      });
      body = await response.json();
    } catch {
      if (signal?.aborted) return null;
      if (late) throw new Error('ИИ не ответил вовремя. Попробуйте ещё раз.');
      if (!response) throw new Error('Нет связи с сервером ИИ. Проверьте интернет.');
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener('abort', cancel);
    }
    if (!response.ok || !body) throw new Error(body?.error ?? 'Сервер ИИ не ответил. Попробуйте ещё раз.');
    const checked = Trace.aiCheck(body.answer, facts);
    if (!checked) throw new Error('Ответ ИИ не прошёл проверку: в нём нет фактов со ссылками на операции.');
    return { ...checked, model: body.model, saved: body.saved === true };
  };
})((globalThis.Trace ??= {}));
