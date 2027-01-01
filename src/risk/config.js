// Все пороги и баллы в одном месте. Меняете число здесь, меняется оценка и на сайте, и в results.csv.
(function (Trace) {
  const MINUTE = 60 * 1000;
  const HOUR = 60 * MINUTE;

  Trace.config = {
    levels: { medium: 40, high: 70 },

    // Пороги в тенге рассчитаны на файлы, где обычная сумма от 5 000 ₸ (в демо-файле 10 000 ₸). Если переводы
    // в файле мельче, такие пороги уменьшаются во столько же раз. В коротком файле обычная сумма случайна.
    fit: { usual: 5000, minOperations: 50 },

    // Схемы: картина из нескольких операций. Только схема может поднять оценку до 70 и выше.
    schemes: {
      chain: { points: 80, minHops: 3, maxGap: 2 * HOUR, keep: 0.7, minAmount: 20000 },
      // late: когда схема уже видна, добавляем посредников, которые передали деньги позже, до суток.
      scatter: { points: 80, minMiddle: 2, maxGap: 3 * HOUR, window: 6 * HOUR, late: 24 * HOUR, keep: 0.7, minAmount: 20000 },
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
        young: 60, // у счёта моложе 60 дней хватит вывода 65% денег
        youngKeep: 0.65,
        over: 1.05, // вывод может быть чуть больше сбора: на счёте уже что-то лежало
        accountPoints: 90,
        endPoints: 74,
        maxParts: 3,
        partsWindow: 6 * HOUR,
        minPart: 0.05,
        maxSpent: 0.2,
        // fresh: новый счёт, у которого выводов много, но почти все деньги уходят одному или двум получателям.
        // share: у обычного нового счёта на двух главных получателей приходится около половины трат.
        fresh: {
          points: 74,
          maxAge: 60,
          minSenders: 8,
          minOuts: 2,
          maxEnds: 2,
          minTotal: 100000,
          minPart: 0.03,
          keep: 0.7,
          share: 0.8,
          maxPeople: 3 // всего получателей у счёта: обычный человек за месяц платит многим
        },
        calm: { points: 45, minAge: 180, sameAmounts: 0.7, round: 5000, roundShare: 0.7, regulars: 0.5, busy: 4 },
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
        // wide: сумма может быть и на 5% ниже порога, но тогда все переводы идут одному получателю и их от четырёх.
        wide: { near: 0.95, minCount: 4 },
        // loose: части поменьше считаем той же серией, если они ушли тем же получателям. Без других частей их нужно пять.
        loose: { near: 0.84, minCount: 5, maxReceivers: 2 },
        maxReceivers: 7,
        limits: [50000, 100000, 200000, 500000, 1000000],
        // series: суммы не у круглого порога, но похожи (разница до полутора раз), и каждому получателю
        // в среднем пришло хотя бы полтора перевода. У зарплаты каждый получает один раз.
        // maxCount: длиннее одну серию не собираем, иначе зарплата на тысячи человек проверялась бы долго.
        series: { minCount: 6, maxCount: 200, spread: 1.5, perReceiver: 1.5, minAmount: 20000 }
      },
      // after: если получатели сами отправили деньги дальше, эти переводы тоже часть схемы.
      nightBurst: {
        points: 76,
        minCount: 4,
        window: 30 * MINUTE,
        fromHour: 23,
        untilHour: 6,
        minTotal: 50000,
        after: { hold: 6 * HOUR, keep: 0.7 },
        afterPoints: 72,
        // usual: если ночью проходит 20% операций файла и так платят многие, ночная серия даёт только средний риск.
        usual: { share: 0.2, minPeople: 30, points: 50 }
      },
      // times: вор обычно тратит больше владельца. Если сумма обычная, магазин мог быть записан в другом городе.
      // near: другие переводы из того же чужого города за это время тоже часть схемы.
      cardJump: {
        points: 72,
        carSpeed: 130,
        planeSpeed: 800,
        airportHours: 2,
        unknownGap: HOUR,
        unknownPoints: 45,
        times: 1.5,
        near: 2 * HOUR
      },
      // Один перевод, но в нём сошлись три факта. popular: получателю платят многие, это похоже на магазин.
      // rare и rareShare: если таких переводов больше трёх и больше 1% файла, для него это обычное дело, риск средний.
      stranger: {
        points: 70,
        minAmount: 100000,
        times: 10,
        minHistory: 3,
        popular: 10,
        rare: 3,
        rareShare: 0.01,
        oftenPoints: 55
      },
      // Уговорили перевести на «безопасный счёт»: незнакомый получатель сразу отправляет деньги дальше.
      // window: столько ждём следующих переводов тому же счёту, hold: столько получатель держит деньги.
      // quiet: за это время получателю пришло не больше чем в два раза больше, иначе это просто оживлённый счёт.
      safeAccount: {
        points: 78,
        window: 6 * HOUR,
        hold: 6 * HOUR,
        minTotal: 100000,
        times: 10,
        minHistory: 3,
        keep: 0.7,
        minPart: 0.05,
        quiet: 2,
        young: 60,
        popular: 10
      },
      // Опустошение счёта: passShare это доля получателей, которые за hold отправили почти всё дальше.
      drain: {
        points: 78,
        minCount: 3,
        window: HOUR,
        minAmount: 50000,
        minTotal: 200000,
        times: 5,
        minHistory: 3,
        fromHour: 23,
        untilHour: 6,
        after: { hold: 6 * HOUR, keep: 0.7 },
        afterPoints: 72,
        passShare: 0.5,
        // clash: в это же время владелец платил в другом городе, тогда хватит и двух переводов.
        clash: { minCount: 2, minAmount: 30000, minTotal: 70000 },
        // woke: старый счёт молчал две недели, за сутки получил деньги и сразу раздал не меньше 70% из них.
        woke: { minAge: 180, silence: 14 * 24 * HOUR, window: 24 * HOUR, payouts: 5 },
        popular: 10
      },
      // Пробные операции по украденной карте: maxAmount это самая большая сумма, которую считаем пробной.
      // window: за столько времени прошли пробные, wait: столько ждём крупную сумму после них.
      probes: { points: 80, minCount: 3, window: 30 * MINUTE, wait: 2 * HOUR, maxAmount: 1000, minAmount: 50000 },
      // Счёт-транзит: minCount разных людей, share: доля таких денег среди всего, что получил счёт.
      // young: новому счёту хватит и двух таких случаев.
      relay: {
        points: 76,
        minCount: 3,
        young: 60,
        youngCount: 2,
        maxGap: 6 * HOUR,
        keep: 0.75,
        minAmount: 20000,
        share: 0.6,
        popular: 10
      },
      // Пирамида: maxBack это самая большая доля взноса, которую считаем выплатой, а не возвратом.
      // alike: выплаты почти равны друг другу или это почти один процент от взноса. perPayer: вкладчик платит раз или два.
      pyramid: {
        points: 76,
        minPayers: 6,
        minAmount: 50000,
        window: 45 * 24 * HOUR,
        perPayer: 1.5,
        share: 0.7,
        minBack: 3,
        backShare: 0.25,
        maxBack: 0.35,
        alike: 1.3,
        minOut: 0.1
      },
      pingPong: { points: 76, minCount: 6, window: 24 * HOUR, spread: 0.1, maxAccounts: 4, minAmount: 20000 },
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
        // exact: по дороге пропало меньше 3% и сумма большая. Случайно так не совпадает, поэтому риск высокий.
        chain: {
          minHops: 3,
          maxGap: 120 * HOUR,
          keep: 0.8,
          minAmount: 50000,
          quiet: 1.5,
          exact: { points: 72, keep: 0.97, minAmount: 500000 }
        },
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
      // Перевод незнакомцу, где сумма больше обычной в 5–10 раз. До «Крупного перевода незнакомцу» не дотягивает,
      // поэтому риск только средний. Внутри схем не считается: там это уже видно по самой схеме.
      bigStranger: { points: 25, minAmount: 100000, times: 5, popular: 10 },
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

    // Возврат. popular: получатель, которому платят столько разных людей, похож на магазин, деньги там уже потрачены.
    // share: счёт отправил дальше такую долю чужих денег, значит он их передал и пострадавшим не считается.
    refund: { popular: 10, share: 0.6 },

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
