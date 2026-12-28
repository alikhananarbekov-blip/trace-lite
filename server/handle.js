// Разбор запроса с сайта: откуда пришёл, что внутри, есть ли место в лимите.
import { WORDS } from './words.js';

const MAX_LENGTH = 9000;
const known = new Set(WORDS);

// Сайт присылает только текст, который сам сложил из готовых фраз. Всё остальное не принимается,
// поэтому сервер нельзя превратить в бесплатный чат за счёт команды.
export function isOurs(text) {
  if (typeof text !== 'string' || text.length > MAX_LENGTH) return false;
  if (!/^Счёт A1: оценка риска \d{1,3} из 100, /.test(text)) return false;
  const rest = text.replace(/(?<![\p{L}\p{N}])[ATW]\d{1,4}(?![\p{L}\p{N}])/gu, ' ');
  if (/[^а-яёА-ЯЁ\d\s.,:%₸→()-]/u.test(rest)) return false;
  return (rest.match(/[а-яё]+/gi) ?? []).every((word) => known.has(word.toLowerCase()));
}

const digest = async (value) =>
  [
    ...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value)))
  ].map((b) => b.toString(16).padStart(2, '0')).join('');

// Один человек с домашним интернетом IPv6 может менять вторую половину адреса сколько угодно, поэтому считаем только первую.
export function network(ip) {
  if (!ip.includes(':')) return ip;
  const [start, end = ''] = ip.toLowerCase().split('::'), head = start.split(':').filter(Boolean), tail = end.split(':').filter(Boolean);
  const all = ip.includes('::') ? [...head, ...Array(Math.max(0, 8 - head.length - tail.length)).fill('0'), ...tail] : head;
  return all.slice(0, 4).map((part) => part.replace(/^0+(?=.)/, '')).join(':');
}

// Читает запрос не дальше разрешённого размера, даже если размер в заголовке не указан.
async function readText(request) {
  const parts = [];
  let size = 0;
  try {
    for await (const part of request.body) { size += part.length; if (size > MAX_LENGTH * 4) return null; parts.push(part); }
    return JSON.parse(await new Blob(parts).text()).text;
  } catch { return null; }
}

const FULL = {
  day: 'На сегодня справки от ИИ закончились: у команды есть дневной лимит. Справка, составленная программой, работает как обычно.',
  person: 'Вы запросили много справок за сегодня. Новые будут доступны завтра, уже готовые открываются без ограничений.',
};

// Что ответить человеку, если Claude API вернул ошибку. Подробности остаются в журнале сервера.
function explain(error) {
  const status = error?.status;
  if (status === 401 || status === 403) return 'Сервер не смог войти в Claude API. Сообщите команде проекта.';
  if (status === 402 || /credit balance/i.test(error?.message ?? '')) {
    return 'На счёте команды закончились деньги для ИИ. Остальное на сайте работает как обычно.';
  }
  if (status === 429 || status >= 500) return 'Claude сейчас перегружен. Попробуйте ещё раз через минуту.';
  return 'Claude не ответил. Попробуйте ещё раз.';
}

export async function handle(request, { site, model, desk, ask }) {
  const origin = request.headers.get('origin') ?? '';
  // «null» или «file://» присылает браузер, когда index.html открыт двойным щелчком.
  const allowed = origin === site || origin === 'null' || origin === 'file://' || /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin);
  const headers = {
    'content-type': 'application/json; charset=utf-8',
    vary: 'origin',
    ...(allowed ? { 'access-control-allow-origin': origin } : {})
  };
  const reply = (status, body) => new Response(JSON.stringify(body), { status, headers });

  if (!allowed) return reply(403, { error: 'Сервер отвечает только сайту TRACE Lite.' });
  if (request.method === 'OPTIONS') {
    return new Response(null, {
      status: 204,
      headers: {
        ...headers,
        'access-control-allow-methods': 'POST',
        'access-control-allow-headers': 'content-type',
        'access-control-max-age': '86400'
      }
    });
  }
  if (request.method !== 'POST') return reply(405, { error: 'Нужен запрос POST.' });

  const text = await readText(request);
  if (!isOurs(text)) return reply(400, { error: 'Сервер не узнал запрос. Обновите страницу и попробуйте ещё раз.' });
  if (!ask) return reply(503, { error: 'ИИ на сервере ещё не настроен.' });

  const day = new Date().toISOString().slice(0, 10);
  const [hash, person] = await Promise.all([
    digest(`${model}\n${text}`),
    digest(`${day} ${network(request.headers.get('cf-connecting-ip') ?? '')}`)
  ]);
  const place = await desk.take(hash, person);
  if (place.answer) return reply(200, { ...place.answer, saved: true });
  if (place.full) return reply(429, { error: FULL[place.full] });

  let message;
  try { message = await ask(text); }
  catch (error) {
    console.error('Claude API:', error?.status, error?.message);
    // Claude отказал, это бесплатно. Прерванный по времени ответ мог стоить денег, место не возвращается.
    if (error?.status) await desk.giveBack(person);
    return reply(502, { error: explain(error) });
  }
  if (message.stop_reason === 'refusal') {
    return reply(502, {
      error: 'Модель отказалась отвечать на этот запрос. Справка, составленная программой, остаётся ниже.'
    });
  }
  let answer = null;
  if (message.stop_reason === 'end_turn') { try { answer = JSON.parse(message.content.filter((b) => b.type === 'text').map((b) => b.text).join('')); } catch { /* ответ не по форме */ } }
  if (!answer) return reply(502, { error: 'Ответ оборвался или пришёл не в том виде. Попробуйте ещё раз.' });
  const body = { answer, model: message.model };
  await desk.save(hash, body);
  return reply(200, body);
}
