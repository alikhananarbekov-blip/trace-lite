// Лимиты и готовые справки. Адрес человека не хранится, только его отпечаток на один день.
const DAY = 86400000;

export class Counter {
  constructor(sql, limits) {
    this.sql = sql; this.limits = limits;
    sql('CREATE TABLE IF NOT EXISTS used (day INTEGER, person TEXT, count INTEGER, PRIMARY KEY (day, person))');
    sql('CREATE TABLE IF NOT EXISTS answers (hash TEXT PRIMARY KEY, body TEXT)');
  }
  count(day, person) { return this.sql('SELECT count FROM used WHERE day = ? AND person = ?', day, person)[0]?.count ?? 0; }
  add(day, person, step) {
    this.sql(
      'INSERT INTO used VALUES (?, ?, MAX(0, ?)) ON CONFLICT (day, person) DO UPDATE SET count = MAX(0, count + ?)',
      day,
      person,
      step,
      step
    );
  }

  // Готовая справка бесплатна. Новая занимает место в лимите сразу, чтобы одновременные запросы его не обошли.
  take(hash, person, now = Date.now()) {
    const ready = this.sql('SELECT body FROM answers WHERE hash = ?', hash)[0];
    if (ready) return { answer: JSON.parse(ready.body) };
    const day = Math.floor(now / DAY);
    this.sql('DELETE FROM used WHERE day < ?', day);
    if (this.count(day, 'all') >= this.limits.perDay) return { full: 'day' };
    if (this.count(day, person) >= this.limits.perPerson) return { full: 'person' };
    this.add(day, 'all', 1); this.add(day, person, 1);
    return {};
  }
  save(hash, answer) { this.sql('INSERT OR REPLACE INTO answers VALUES (?, ?)', hash, JSON.stringify(answer)); }
  giveBack(person, now = Date.now()) { const day = Math.floor(now / DAY); this.add(day, 'all', -1); this.add(day, person, -1); }
}
