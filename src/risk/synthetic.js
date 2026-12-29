// Учебный месяц с известными ответами: обычная жизнь, похожие на мошенничество честные случаи и сами схемы.
// Схемы случайно меняются и иногда выходят за наши пороги, чтобы проверка не была слишком лёгкой.
(function (Trace) {
  const CITIES = ['Актобе', 'Астана', 'Алматы', 'Караганда', 'Атырау', 'Шымкент', 'Уральск'];
  const MIN = 60000,
    HOUR = 60 * MIN,
    DAY = 24 * HOUR;

  Trace.makeMonth = function (seed) {
    const random = Trace.seeded(seed);
    const between = (a, b) => a + random() * (b - a);
    const whole = (a, b) => Math.floor(between(a, b + 1));
    const pick = (list) => list[Math.floor(random() * list.length)];
    const start = Date.UTC(2026, 9, 1);
    const list = [];
    const people = Array.from({ length: 170 }, (_, i) => ({
      id: `P${1000 + i}`,
      city: pick(CITIES),
      age: whole(60, 2800),
      typical: 10 ** between(3.5, 4.3)
    }));
    const shops = Array.from({ length: 18 }, (_, i) => ({ id: `SHOP${i}` }));
    let young = 0;
    const mule = () => ({ id: `N${seed}-${young++}`, city: pick(CITIES), age: whole(5, 60) });
    const others = (n, except) => {
      const set = new Set();
      while (set.size < n) {
        const p = pick(people);
        if (p !== except) set.add(p);
      }
      return [...set];
    };
    const send = (time, from, to, amount, scheme = null, channel = 'mobile', city = from.city) =>
      list.push({
        time,
        from: from.id,
        to: to.id,
        amount: Math.max(500, Math.round(amount / 10) * 10),
        channel,
        city,
        age: from.age,
        scheme
      });
    const day = (from, to) => start + whole(0, 27) * DAY + between(from, to) * HOUR;

    // Обычная жизнь
    for (let i = 0; i < 830; i++) {
      const p = pick(people),
        toShop = random() < 0.6;
      const time = start + whole(0, 29) * DAY + (random() < 0.03 ? between(0, 6) : between(8, 23.5)) * HOUR;
      send(
        time,
        p,
        toShop ? pick(shops) : others(1, p)[0],
        p.typical * Math.exp(between(-1, 1.1)),
        null,
        toShop ? 'card' : 'mobile'
      );
    }
    // Честные случаи, похожие на мошенничество
    for (let k = 0; k < 2; k++) {
      const boss = pick(people),
        t = day(9, 11),
        staff = others(whole(9, 16), boss);
      staff.forEach((p) => send(t + between(0, 60) * MIN, boss, p, between(140000, 420000), null, 'web'));
    }
    const birthday = pick(people),
      party = day(9, 12);
    others(whole(8, 13), birthday).forEach((p) => send(party + between(0, 30) * HOUR, p, birthday, 5000));
    for (let k = 0; k < 4; k++) {
      const p = pick(people);
      send(day(10, 20), p, pick(shops), 10 ** between(5.6, 6.6), null, 'web');
    }
    for (let k = 0; k < 3; k++) {
      const [a, b, c] = others(3),
        t = day(10, 20),
        sum = between(30000, 120000);
      send(t, a, b, sum);
      send(t + between(5, 50) * MIN, b, c, sum * between(0.85, 1));
    }
    for (let k = 0; k < 3; k++) {
      const p = pick(people),
        t = day(8, 11);
      send(t, p, pick(shops), p.typical, null, 'card');
      send(t + between(5, 11) * HOUR, p, pick(shops), p.typical, null, 'card', pick(CITIES));
    }

    // Схемы
    for (let k = 0; k < 4; k++) {
      const path = [pick(people), ...Array.from({ length: whole(3, 5) }, mule)];
      let t = day(10, 19),
        sum = between(200000, 900000);
      for (let i = 1; i < path.length; i++) {
        send(t, path[i - 1], path[i], sum, 'chain');
        t += between(8, 68) * MIN;
        sum *= between(0.86, 0.985);
      }
    }
    {
      const [z, s, c] = [pick(people), mule(), mule()],
        n = whole(3, 5),
        t = day(10, 18),
        sum = between(400000, 1000000);
      send(t, z, s, sum, 'scatter');
      for (let i = 0; i < n; i++) {
        const m = mule(),
          part = (sum / n) * between(0.9, 0.99),
          at = t + between(5, 35) * MIN;
        send(at, s, m, part, 'scatter');
        send(at + between(8, 70) * MIN, m, c, part * between(0.9, 0.99), 'scatter');
      }
    }
    for (let k = 0; k < 2; k++) {
      const ring = others(whole(3, 5));
      let t = day(9, 14),
        sum = between(80000, 400000);
      ring.forEach((p, i) => {
        send(t, p, ring[(i + 1) % ring.length], sum, 'loop', 'web');
        t += between(0.5, 9) * HOUR;
        sum *= between(0.955, 0.998);
      });
    }
    for (let k = 0; k < 2; k++) {
      const c = mule(),
        t = day(8, 14),
        span = between(14, 60),
        from = others(whole(6, 13));
      let sum = 0;
      from.forEach((p) => {
        const a = between(12000, 45000);
        sum += a;
        send(t + between(0, span) * HOUR, p, c, a, 'collector');
      });
      send(t + (span + between(0.5, 6)) * HOUR, c, mule(), sum * between(0.78, 0.98), 'collector');
    }
    for (let k = 0; k < 3; k++) {
      const [a, b] = others(2),
        limit = pick([50000, 100000, 200000]);
      let t = day(9, 13);
      for (let i = whole(3, 6); i > 0; i--) {
        send(t, a, b, limit * between(0.984, 0.999), 'splitting');
        t += between(20, 80) * MIN;
      }
    }
    for (let k = 0; k < 3; k++) {
      const a = pick(people);
      let t = day(0.5, 4.5);
      others(whole(4, 6), a).forEach((p) => {
        send(t, a, p, between(20000, 150000), 'nightBurst');
        t += between(1, 5) * MIN;
      });
    }
    for (let k = 0; k < 4; k++) {
      const a = pick(people),
        t = day(9, 21),
        far = pick(CITIES.filter((c) => c !== a.city));
      send(t, a, pick(shops), a.typical, null, 'card');
      send(t + between(12, 70) * MIN, a, pick(shops), between(9000, 40000), 'cardJump', 'card', far);
    }

    // Случаи потруднее: вывод частями, круг с большей комиссией и честные ситуации, похожие на схему.
    {
      const c = mule(),
        t = day(8, 14),
        span = between(14, 48),
        from = others(whole(7, 12)),
        parts = whole(2, 3);
      let sum = 0;
      from.forEach((p) => {
        const a = between(12000, 45000);
        sum += a;
        send(t + between(0, span) * HOUR, p, c, a, 'collector');
      });
      for (let i = 0; i < parts; i++)
        send(
          t + (span + 0.5 + i * between(0.2, 1.5)) * HOUR,
          c,
          mule(),
          (sum * between(0.84, 0.99)) / parts,
          'collector',
          pick(['mobile', 'atm'])
        );
    }
    {
      const ring = others(whole(3, 5));
      let t = day(9, 14),
        sum = between(80000, 400000);
      ring.forEach((p, i) => {
        send(t, p, ring[(i + 1) % ring.length], sum, 'loop', 'web');
        t += between(0.3, 6) * HOUR;
        sum *= between(0.89, 0.97);
      });
    }
    {
      const host = pick(people);
      let t = day(0.2, 3);
      others(whole(4, 6), host).forEach((p) => {
        send(t, host, p, between(1500, 9000));
        t += between(1, 4) * MIN;
      });
    }
    {
      const p = pick(people),
        t = day(9, 12),
        n = whole(8, 13);
      others(n, p).forEach((x) => send(t + between(0, 30) * HOUR, x, p, 5000));
      send(t + between(31, 40) * HOUR, p, pick(shops), n * 5000 * between(0.85, 1), null, 'card');
    }
    {
      const boss = pick(people),
        t = day(9, 11),
        pay = pick([48000, 49500, 98000]);
      others(whole(9, 14), boss).forEach((p) => send(t + between(0, 40) * MIN, boss, p, pay, null, 'web'));
    }

    // Человека уговорили отправить крупную сумму на чужой счёт. Иногда сумма не так уж велика, тогда её легко пропустить.
    for (let k = 0; k < 3; k++) {
      const p = pick(people);
      send(day(9, 22), p, random() < 0.5 ? mule() : others(1, p)[0], 10 ** between(4.9, 5.9), 'stranger');
    }
    // То же самое, но честно: помощь родственнику, которому переводили и раньше, и покупка с рук у незнакомого.
    for (let k = 0; k < 2; k++) {
      const [a, b] = others(2),
        t = day(10, 20);
      send(t - between(1, 20) * DAY, a, b, a.typical);
      send(t, a, b, 10 ** between(4.9, 5.9));
    }
    {
      const [a, b] = others(2);
      send(day(10, 20), a, b, 10 ** between(4.9, 5.9));
    }

    return list.sort((a, b) => a.time - b.time).map((t, i) => ({ id: `E${i}`, timestamp: '', ...t }));
  };

  // Тот же месяц как CSV. В колонке is_fraud записано, что в нём спрятано: по ней сайт считает свои ошибки.
  Trace.monthCsv = (seed) =>
    [
      'transaction_id,timestamp,sender_account,receiver_account,amount,channel,city,sender_account_age_days,is_fraud',
      ...Trace.makeMonth(seed).map((t, i) =>
        [
          `T${String(i + 1).padStart(4, '0')}`,
          new Date(t.time).toISOString().slice(0, 19).replace('T', ' '),
          t.from,
          t.to,
          t.amount,
          t.channel,
          t.city,
          t.age,
          Number(Boolean(t.scheme))
        ].join(',')
      )
    ].join('\n');
})((globalThis.Trace ??= {}));
