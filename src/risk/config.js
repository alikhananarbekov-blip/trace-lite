// Все пороги и баллы в одном месте. Меняете число здесь, меняется оценка и на сайте, и в results.csv.
(function (Trace) {
  const MINUTE = 60 * 1000;
  const HOUR = 60 * MINUTE;

  Trace.config = {
    levels: { medium: 40, high: 70 },

    // Схемы: картина из нескольких операций. Только схема может поднять оценку до 70 и выше.
    schemes: {
      chain: { points: 80, minHops: 3, maxGap: HOUR, keep: 0.85, minAmount: 20000 },
      scatter: { points: 80, minMiddle: 3, maxGap: 2 * HOUR, keep: 0.85, minAmount: 20000 },
      loop: { points: 78, minHops: 3, maxHops: 6, maxGap: 24 * HOUR, keep: 0.95, minAmount: 20000 },
      collector: { points: 74, cashOutPoints: 85, minSenders: 6, window: 72 * HOUR, keep: 0.8 },
      splitting: { points: 76, minCount: 3, window: 24 * HOUR, near: 0.985, limits: [50000, 100000, 200000, 500000, 1000000] },
      nightBurst: { points: 76, minCount: 4, window: 20 * MINUTE, untilHour: 6 },
      cardJump: { points: 72, carSpeed: 130, planeSpeed: 800, airportHours: 2, unknownGap: HOUR },
    },

    // Одиночные признаки: повод присмотреться, но не больше среднего уровня.
    signals: {
      cap: 65,
      addToScheme: 0.3, // какая часть одиночных признаков добавляется к баллам схемы
      amount: { min: 30000, minHistory: 3, steps: [[50, 50], [20, 40], [10, 30], [5, 20]], noHistoryPoints: 25 },
      transit: { points: 35, maxGap: HOUR, keep: 0.8, minAmount: 20000 },
      dayBurst: { points: 25, minCount: 4, window: 15 * MINUTE },
      night: { points: 10, untilHour: 6 },
      newReceiver: { points: 8, timesUsual: 3 },
      youngAccount: { points: 15, days: 30, minAmount: 100000 },
    },

    // Связь счетов с крипто-кошельками: совпадение суммы и времени. На оценку риска не влияет.
    crypto: {
      window: 2 * HOUR, // сколько деньги могут лежать на счёте до покупки криптовалюты
      keep: 0.94, // на кошелёк приходит не меньше этой доли, остальное комиссия
      partsWindow: HOUR, // покупка несколькими частями на один кошелёк складывается
      minAmount: 50000,
      maxChance: 0.015, // связь показываем, если случайно она нашлась бы не чаще чем в 1,5% случаев
      follow: { window: 24 * HOUR, keep: 0.85, maxHops: 4 },
    },

    // Справка от ИИ по кнопке. Модель и цены: https://platform.claude.com/docs/en/about-claude/pricing
    // server: адрес после публикации папки server. Пустая строка убирает кнопку с сайта.
    ai: { server: 'https://trace-lite-ai.trace-lite-team.workers.dev/', model: 'claude-opus-5-6', effort: 'medium', maxTokens: 8000, maxOperations: 24, timeout: 2 * MINUTE },

    // Смягчающие признаки: похоже на обычную жизнь.
    calming: {
      payroll: { points: -15, minReceivers: 8, window: 2 * HOUR, fromHour: 8, toHour: 19, minAge: 180 },
    },
  };
})((globalThis.Trace ??= {}));
