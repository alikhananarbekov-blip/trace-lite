// Черновик запроса в банк, где сейчас могут лежать деньги пострадавших. Собирает программа, без ИИ, на двух языках.
// Никуда не отправляется: сотрудник банка читает его, правит и решает сам.
// О проверке владельцам счетов не сообщаем: это запрещает закон РК № 191-IV, статья 11, пункт 5.
(function (Trace) {
  const LIMIT = 6;
  const pad = (n) => String(n).padStart(2, '0');
  const stamp = (time) => {
    const d = new Date(time);
    return `${pad(d.getUTCDate())}.${pad(d.getUTCMonth() + 1)}.${d.getUTCFullYear()} ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`;
  };

  const TEXT = {
    ru: {
      title: 'Запрос о переводах (черновик)',
      about: 'Человек мог перевести деньги мошенникам. Просим проверить счета, на которых они могут лежать.',
      paid: 'Переводы возможных пострадавших:',
      where: (time) => `Где могут быть деньги на ${time}:`,
      none: (time) => `На ${time} денег на счетах по расчёту не осталось.`,
      back: 'Деньги вернулись отправителю, искать их на других счетах не нужно.',
      by: 'последний перевод',
      more: (n, sum) => `и ещё переводов: ${n}, вместе ${sum}`,
      rest: (n, sum) => `и ещё счетов с мелкими суммами: ${n}, вместе ${sum}`,
      ask: 'Просим проверить, остались ли эти деньги на счетах, и ответить нам. Владельцам счетов о проверке просим не сообщать.',
      note: 'Расчёт предположительный: остатков на счетах в файле нет. Он не доказывает вину владельцев счетов.'
    },
    kk: {
      title: 'Аударымдар туралы сұрау (жоба)',
      about: 'Адам ақшасын алаяқтарға аударған болуы мүмкін. Сол ақша жатқан болуы мүмкін шоттарды тексеруді сұраймыз.',
      paid: 'Зардап шеккен болуы мүмкін адамдардың аударымдары:',
      where: (time) => `${time} кезінде ақша қайда болуы мүмкін:`,
      none: (time) => `Есеп бойынша ${time} кезінде шоттарда ақша қалмаған.`,
      back: 'Ақша жіберушіге қайтты, оны басқа шоттардан іздеудің қажеті жоқ.',
      by: 'соңғы аударым',
      more: (n, sum) => `тағы ${n} аударым, барлығы ${sum}`,
      rest: (n, sum) => `тағы ${n} шотта ұсақ сомалар бар, барлығы ${sum}`,
      ask: 'Осы ақша шоттарда қалған-қалмағанын тексеріп, бізге жауап беруіңізді сұраймыз. Шот иелеріне тексеру туралы айтпауыңызды сұраймыз.',
      note: 'Бұл болжамды есеп: файлда шоттардың қалдығы жоқ. Ол шот иелерінің кінәсін дәлелдемейді.'
    }
  };

  Trace.refundLetter = function (one, seen, lang) {
    const { money } = Trace.helpers,
      t = TEXT[lang];
    const sum = (list) => list.reduce((a, x) => a + x.amount, 0);
    // Счёт самого пострадавшего проверять не просим.
    const where = seen.where.filter((w) => one.people.length > 1 || w.id !== one.people[0].id),
      sent = one.paid.filter((x) => x.time <= seen.time),
      came = (id) => one.flow.filter((e) => e.time <= seen.time && e.tx.to === id).at(-1).tx;
    const list = (all, line, more) => [
      ...all.slice(0, LIMIT).map((x, i) => `${i + 1}. ${line(x)}`),
      ...(all.length > LIMIT ? [more(all.length - LIMIT, money(sum(all.slice(LIMIT))))] : [])
    ];
    return [
      t.title,
      '',
      t.about,
      '',
      t.paid,
      ...list(sent, (x) => `${x.id}, ${stamp(x.time)}, ${x.from} → ${x.to}, ${money(x.amount)}`, t.more),
      '',
      ...(where.length
        ? [
            t.where(stamp(seen.time)),
            ...list(
              where,
              (w) => `${w.id}: ${money(w.amount)}, ${t.by} ${came(w.id).id} ${stamp(came(w.id).time)}`,
              t.rest
            ),
            '',
            t.ask
          ]
        : [seen.where.length ? t.back : t.none(stamp(seen.time))]),
      '',
      t.note
    ].join('\n');
  };
})((globalThis.Trace ??= {}));
