// Справка по счёту: собирает факты из расчёта в короткий текст. Языковая модель не используется,
// поэтому справка не может придумать операцию или сумму.
(function (Trace) {
  const { money, plural, duration } = Trace.helpers;

  // Что проверить и как это может объясняться честно. Для каждого вида схемы.
  const ADVICE = {
    chain: {
      about: 'Деньги быстро проходят через несколько счетов и почти не уменьшаются.',
      check: [
        'Уточнить у владельца первого счёта, сам ли он отправил деньги',
        'Проверить, связаны ли владельцы промежуточных счетов: телефон, адрес, устройство',
        'Посмотреть, снимали ли деньги с последнего счёта наличными'
      ],
      honest: 'родственники или коллеги могли быстро передать деньги друг другу, например на общую покупку'
    },
    scatter: {
      about: 'Счёт делит сумму между посредниками, а они собирают её в одном месте.',
      check: [
        'Узнать, почему сумму разделили, а потом собрали на одном счёте',
        'Проверить, кто открыл промежуточные счета и когда'
      ],
      honest: 'это могли быть расчёты внутри одной фирмы или бригады'
    },
    loop: {
      about: 'Деньги проходят несколько счетов и возвращаются к отправителю.',
      check: [
        'Запросить основание для каждого перевода: договор или счёт',
        'Проверить, связаны ли участники круга между собой'
      ],
      honest: 'это мог быть возврат долга или отменённая сделка'
    },
    collector: {
      about: 'Много людей переводят на один счёт, затем почти всё уходит дальше.',
      check: [
        'Связаться с несколькими отправителями и узнать, за что они платили',
        'Проверить, куда ушли собранные деньги'
      ],
      honest: 'это мог быть сбор на подарок, поездку или лечение'
    },
    splitting: {
      about: 'Вместо одной крупной суммы идёт несколько чуть ниже круглого порога.',
      check: [
        'Узнать, почему сумму отправили частями',
        'Проверить, есть ли у получателя такие же серии от других людей'
      ],
      honest: 'у отправителя мог быть лимит на один перевод'
    },
    nightBurst: {
      about: 'Ночью за несколько минут деньги уходят нескольким разным людям.',
      check: [
        'Связаться с владельцем и узнать, он ли делал переводы',
        'Проверить, с какого устройства вошли в приложение'
      ],
      honest: 'владелец мог сам раздать долги или быть в другом часовом поясе'
    },
    cardJump: {
      about: 'Одной картой платят в двух городах быстрее, чем можно доехать или долететь.',
      check: ['Уточнить у владельца, где находится карта', 'Проверить, была ли вторая оплата с физической картой'],
      honest: 'картой мог пользоваться родственник, или магазин зарегистрирован в другом городе'
    }
  };

  ADVICE.stranger = {
    about: 'Сумма в десять и больше раз крупнее обычной ушла на счёт, с которым раньше не было переводов.',
    check: [
      'Связаться с отправителем и узнать, кому и за что он перевёл деньги',
      'Посмотреть путь этих денег: ушли ли они с нового счёта дальше',
      'Проверить, приходили ли получателю такие же крупные суммы от других людей'
    ],
    honest: 'это могла быть аренда, покупка с рук или помощь родственнику'
  };
  ADVICE.network = {
    about: 'Много людей платят, деньги быстро проходят через несколько посредников и уходят на один счёт.',
    check: [
      'Узнать у посредников, кто просил их принимать и передавать деньги',
      'Связаться с людьми, которые платили посредникам, и узнать, за что',
      'Проверить, куда ушли деньги со счёта, где они сошлись'
    ],
    honest: 'это могли быть курьеры или продавцы, которые сдают выручку на счёт фирмы'
  };
  ADVICE.piling = {
    about: 'Вместо одной крупной суммы деньги много раз переводят на один счёт, затем почти всё уходит дальше.',
    check: ['Узнать, почему деньги вносили частями и откуда они', 'Проверить, куда ушла накопленная сумма'],
    honest: 'это могла быть выручка магазина, которую вносят на счёт несколько раз в день'
  };
  ADVICE.spread = {
    about:
      'Счёт отправляет нескольким людям суммы больше обычной, а раньше переводов между счетами не было. Похоже и на выплаты, например зарплату, поэтому риск средний.',
    check: [
      'Узнать у владельца, кому и за что он раздал деньги',
      'Проверить, откуда на счёт пришла эта сумма',
      'Посмотреть, ушли ли деньги от получателей дальше'
    ],
    honest: 'это могла быть зарплата, расчёт с рабочими или раздел общих денег'
  };
  // slow и slowChain: только описания, советы у медленных схем те же, что у быстрых.
  ADVICE.slow = {
    about:
      'Те же цепочка, раздача и круг, но деньги ждут на счетах до пяти дней или по дороге остаётся до 20% на каждом шаге. Совпасть могло и случайно, поэтому риск средний.'
  };
  ADVICE.slowChain = {
    about: 'Деньги за несколько дней проходят через счета, где почти нет других переводов.',
    honest: 'знакомые могли по очереди вернуть друг другу долг'
  };
  // series и few: второй вид дробления и сбор от трёх-пяти человек. Советы те же, описание своё.
  ADVICE.series = { about: 'Вместо одной крупной суммы идёт много переводов подряд.' };
  ADVICE.few = { about: 'Несколько людей переводят на один счёт, и почти сразу всё уходит дальше.' };
  Trace.advice = ADVICE;
  Trace.adviceOf = (scheme) => ({
    ...ADVICE[scheme.type],
    ...(scheme.slow && scheme.type === 'chain' ? ADVICE.slowChain : {}),
    ...(scheme.series ? ADVICE.series : {}),
    ...(scheme.few ? ADVICE.few : {})
  });

  // Много людей прислали одинаковую сумму, а деньги остались на счёте. Так собирают на подарок или поездку.
  // Это пояснение, а не признак риска: на оценку оно не влияет. Пороги те же, что у схемы «Сборщик переводов».
  function gathering(result, account, config) {
    const cfg = config.schemes.collector;
    const collects = account.schemes.some((s) => {
      const scheme = result.schemes.find((x) => x.id === s);
      return scheme.type === 'collector' && scheme.transactions.some((h) => h.tx.to === account.id);
    });
    if (collects) return null;
    const total = (list) => list.reduce((a, t) => a + t.amount, 0);
    const byAmount = new Map();
    for (const t of result.transactions) {
      if (t.to === account.id && t.from !== account.id) byAmount.set(t.amount, [...(byAmount.get(t.amount) ?? []), t]);
    }
    let best = null;
    for (const [amount, list] of byAmount) {
      list.sort((a, b) => a.time - b.time);
      for (const first of list) {
        const got = list.filter((t) => t.time >= first.time && t.time <= first.time + cfg.window);
        const people = new Set(got.map((t) => t.from)).size;
        if (people < cfg.minSenders || people <= (best?.people ?? 0)) continue;
        const last = got[got.length - 1];
        const gone = result.transactions.filter(
          (t) => t.from === account.id && t.time >= first.time && t.time <= last.time + cfg.window
        );
        if (total(gone) <= total(got) * cfg.maxSpent) best = { people, amount, got, time: last.time - first.time };
      }
    }
    return (
      best && {
        text: `Похоже на обычный сбор: ${best.people} ${plural(best.people, 'человек прислал', 'человека прислали', 'человек прислали')} по ${money(best.amount)} за ${duration(best.time)}, и почти все деньги остались на счёте. На оценку это не влияет.`,
        transactions: best.got.map((t) => t.id)
      }
    );
  }

  Trace.briefing = function (result, id, config = Trace.config) {
    const account = result.accounts.find((a) => a.id === id);
    const own = result.transactions.filter((t) => t.from === id || t.to === id);
    const facts = [],
      checks = [],
      honest = [];
    for (const schemeId of account.schemes) {
      const scheme = result.schemes.find((s) => s.id === schemeId);
      const role = scheme.accounts.find((a) => a.id === id);
      const ids = scheme.transactions
        .map((h) => h.tx)
        .filter((t) => t.from === id || t.to === id)
        .map((t) => t.id);
      facts.push({ title: scheme.title, text: role.role, transactions: ids, scheme: schemeId });
      const advice = Trace.adviceOf(scheme);
      if (role.points < 60) checks.push('Связаться с владельцем: возможно, его обманули');
      else checks.push(...advice.check.slice(0, account.schemes.length > 1 ? 1 : 3));
      honest.push(advice.honest);
    }
    if (!facts.length) {
      const top = own.filter((t) => t.from === id).sort((a, b) => b.score - a.score)[0];
      if (top && top.score >= 20) {
        facts.push({ title: 'Необычная операция', text: top.reasons[0], transactions: [top.id] });
        checks.push('Узнать, за что был этот перевод');
        honest.push('это могла быть крупная покупка, например машина, техника или жильё');
      }
    }
    const share = account.receivedTotal ? Math.round((account.sentTotal / account.receivedTotal) * 100) : null;
    const flow =
      account.sentCount && account.receivedCount
        ? `Получил ${money(account.receivedTotal)} и отправил ${money(account.sentTotal)}${share >= 80 && share <= 105 ? `: ${share}% денег прошли насквозь` : ''}.`
        : account.sentCount
          ? `Только отправлял: ${account.sentCount} ${plural(account.sentCount, 'операция', 'операции', 'операций')} на ${money(account.sentTotal)}.`
          : `Только получал: ${account.receivedCount} ${plural(account.receivedCount, 'операция', 'операции', 'операций')} на ${money(account.receivedTotal)}.`;
    return {
      account,
      flow,
      note: gathering(result, account, config),
      facts,
      checks: [...new Set(checks)].slice(0, 4),
      honest: [...new Set(honest)]
    };
  };
})((globalThis.Trace ??= {}));
