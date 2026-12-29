// Все пороги и баллы в одном месте. Меняете число здесь, меняется оценка и на сайте, и в results.csv.
(function (Trace) {
  const MINUTE = 60 * 1000;
  const HOUR = 60 * MINUTE;

  Trace.config = {
    levels: { medium: 40, high: 70 },

    // Схемы: картина из нескольких операций. Только схема может поднять оценку до 70 и выше.
    schemes: {
      chain: { points: 80, minHops: 3, maxGap: 2 * HOUR, keep: 0.7, minAmount: 20000 },
      scatter: { points: 80, minMiddle: 2, maxGap: 3 * HOUR, window: 6 * HOUR, keep: 0.7, minAmount: 20000 },
      loop: { points: 78, minHops: 3, maxHops: 10, maxGap: 24 * HOUR, keep: 0.9, minAmount: 20000 },
      // calm: старый счёт, а суммы одинаковые или потрачены картой. Так собирают на подарок, это средний уровень.
      // regulars: хотя бы половина этих людей платила сюда и в другое время. Обманутые платят один раз, а клиенты возвращаются.
      // busy: других плательщиков у счёта в четыре раза больше, чем в этом сборе. Так бывает у магазина.
      // few: собрали всего от трёх-пяти человек. Это подозрительно, только если деньги ушли за сутки,
      // а сбор составил большую часть (share) всего, что счёт получил за весь файл.
      collector: {
        points: 74,
        cashOutPoints: 85,
        minSenders: 6,
        window: 72 * HOUR,
        keep: 0.8,
        over: 1.05, // вывод может быть чуть больше сбора: на счёте уже что-то лежало
        accountPoints: 90,
        endPoints: 74,
        maxParts: 3,
        partsWindow: 6 * HOUR,
        minPart: 0.05,
        maxSpent: 0.2,
        calm: { points: 45, minAge: 180, sameAmounts: 0.7, regulars: 0.5, busy: 4 },
        few: {
          points: 70,
          cashOutPoints: 76,
          accountPoints: 78,
          endPoints: 60,
          minSenders: 3,
          window: 48 * HOUR,
          hold: 24 * HOUR,
          share: 0.6,
          minTotal: 100000,
          over: 1.5
        }
      },
      splitting: {
        points: 76,
        minCount: 3,
        window: 24 * HOUR,
        near: 0.97,
        maxReceivers: 7,
        limits: [50000, 100000, 200000, 500000, 1000000],
        // series: суммы не у круглого порога, но похожи (разница до полутора раз), и каждому получателю
        // в среднем пришло хотя бы полтора перевода. У зарплаты каждый получает один раз.
        // maxCount: длиннее одну серию не собираем, иначе зарплата на тысячи человек проверялась бы долго.
        series: { minCount: 6, maxCount: 200, spread: 1.5, perReceiver: 1.5, minAmount: 20000 }
      },
      nightBurst: { points: 76, minCount: 4, window: 30 * MINUTE, fromHour: 23, untilHour: 6, minTotal: 50000 },
      cardJump: { points: 72, carSpeed: 130, planeSpeed: 800, airportHours: 2, unknownGap: HOUR, unknownPoints: 45 },
      // Один перевод, но в нём сошлись три факта. popular: получателю платят многие, это похоже на магазин.
      stranger: { points: 70, minAmount: 100000, times: 10, minHistory: 3, popular: 10 },
      // Долгая схема: посредники неделями получают деньги от разных людей и за несколько часов передают их одним
      // и тем же счетам. pause: после двух недель тишины считаем, что это уже другая история.
      // ownShare: доля посредников среди всех, кто платит сборщику. У магазина с тысячами покупателей она мала.
      network: {
        points: 76,
        minMiddle: 3,
        maxGap: 6 * HOUR,
        keep: 0.8,
        minAmount: 20000,
        maxParts: 3,
        minPart: 0.1,
        pause: 14 * 24 * HOUR,
        ownShare: 0.2,
        exit: 0.7
      },
      // Долгая схема: счёт пополняют похожими суммами по несколько раз в день, потом почти всё уходит.
      // spread: самый большой взнос не больше самого маленького в три раза. busyDays: дней, когда взносов было два и больше.
      piling: {
        points: 74,
        minCount: 8,
        window: 21 * 24 * HOUR,
        spread: 3,
        busyDays: 3,
        minAmount: 20000,
        keep: 0.6,
        maxParts: 3,
        partsWindow: 24 * HOUR,
        minPart: 0.05
      },
      // Счёт раздал крупные для себя суммы людям, которым раньше не платил, а назад деньги нигде не сошлись.
      // Так бывает и с зарплатой, поэтому риск только средний. Второй случай: счёт почти без истории получил деньги
      // и раздал не меньше 70% (keep). salaryFrom: от стольких переводов за два рабочих часа считаем зарплатой.
      // maxNew: у кого новых получателей больше, тот похож на фирму, а не на человека.
      spread: {
        points: 60,
        minCount: 4,
        window: 72 * HOUR,
        minAmount: 20000,
        times: 5,
        minHistory: 3,
        minTotal: 200000,
        keep: 0.7,
        popular: 10,
        salaryFrom: 5,
        maxNew: 100
      },
      // Те же цепочка, раздача и круг, но деньги ждут на счетах днями. За такое время похожие суммы чаще
      // совпадают случайно, поэтому риск только средний. quiet: через посредников цепочки за эти дни прошло
      // не больше чем в полтора раза больше денег, чем в самой цепочке. Без этого почти все находки ложные.
      slow: {
        points: 60,
        senderPoints: 45,
        chain: { minHops: 3, maxGap: 120 * HOUR, keep: 0.8, minAmount: 50000, quiet: 1.5 },
        scatter: { minMiddle: 3, maxGap: 120 * HOUR, window: 168 * HOUR, keep: 0.8, minAmount: 50000 },
        loop: { minHops: 3, maxHops: 6, maxGap: 120 * HOUR, keep: 0.8, minAmount: 50000 }
      }
    },

    // Оценка счёта: самая высокая роль плюс баллы за каждую следующую схему или доля оценки его операции вне схем.
    account: { nextScheme: 4, ownShare: 0.9 },

    // Одиночные признаки: повод присмотреться, но не больше среднего уровня.
    signals: {
      cap: 65,
      addToScheme: 0.3, // какая часть одиночных признаков добавляется к баллам схемы
      // Если у счёта меньше трёх других операций, сравниваем с обычной суммой по всему файлу.
      amount: {
        min: 30000,
        minHistory: 3,
        steps: [
          [50, 50],
          [10, 40],
          [5, 20]
        ],
        noHistoryTimes: 10,
        noHistoryPoints: 40
      },
      transit: { points: 35, maxGap: HOUR, keep: 0.8, minAmount: 20000 },
      dayBurst: { points: 25, minCount: 4, window: 15 * MINUTE },
      night: { points: 10, untilHour: 6 },
      newReceiver: { points: 8, timesUsual: 3 },
      youngAccount: { points: 15, days: 30, minAmount: 100000 }
    },

    // Связь счетов с крипто-кошельками: совпадение суммы и времени. На оценку риска не влияет.
    crypto: {
      window: 2 * HOUR, // сколько деньги могут лежать на счёте до покупки криптовалюты
      keep: 0.94, // на кошелёк приходит не меньше этой доли, остальное комиссия
      partsWindow: HOUR, // покупка несколькими частями на один кошелёк складывается
      minAmount: 50000,
      maxChance: 0.015, // связь показываем, если случайно она нашлась бы не чаще чем в 1,5% случаев
      follow: { window: 24 * HOUR, keep: 0.85, maxHops: 4 }
    },

    // Путь любого перевода: сколько часов деньги считаются теми же, сколько шагов показывать и какую долю суммы
    // уже не показывать. На оценку риска путь не влияет.
    trace: { window: 72 * HOUR, steps: 5, minShare: 0.05, perStep: 12 },

    // Справка от ИИ по кнопке. Модель и цены: https://platform.claude.com/docs/en/about-claude/pricing
    // server: адрес после публикации папки server. Пустая строка убирает кнопку с сайта.
    ai: {
      server: 'https://trace-lite-ai.trace-lite-team.workers.dev/',
      model: 'claude-opus-5-6',
      effort: 'medium',
      maxTokens: 8000,
      maxOperations: 24,
      timeout: 2 * MINUTE
    },

    // Смягчающие признаки: похоже на обычную жизнь.
    calming: {
      payroll: { points: -15, minReceivers: 8, window: 2 * HOUR, fromHour: 8, toHour: 19, minAge: 180 }
    }
  };
})((globalThis.Trace ??= {}));
