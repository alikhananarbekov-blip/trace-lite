// Вход сервера: берёт ключ из секретов Cloudflare и передаёт запрос в Claude API.
import { DurableObject } from 'cloudflare:workers';
import Anthropic from '@anthropic-ai/sdk';
import '../src/risk/config.js';
import '../src/risk/helpers.js';
import '../src/ai/explain.js';
import { handle } from './handle.js';
import { Counter } from './counter.js';

// Одна общая тетрадь: сколько справок написано сегодня и какие уже готовы.
export class Desk extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.counter = new Counter(
      (query, ...values) => ctx.storage.sql.exec(query, ...values).toArray(),
      { perPerson: Number(env.PER_PERSON), perDay: Number(env.PER_DAY) }
    );
  }
  take(hash, person) { return this.counter.take(hash, person); }
  save(hash, answer) { return this.counter.save(hash, answer); }
  giveBack(person) { return this.counter.giveBack(person); }
}

export default {
  fetch(request, env) {
    const { model, timeout } = globalThis.Trace.config.ai;
    const claude = env.ANTHROPIC_API_KEY
      ? new Anthropic({
        apiKey: env.ANTHROPIC_API_KEY,
        baseURL: env.ANTHROPIC_BASE_URL || undefined,
        timeout,
        maxRetries: 1
      })
      : null;
    return handle(request, {
      site: env.SITE, model,
      desk: env.DESK.get(env.DESK.idFromName('main')),
      ask: claude && ((text) => claude.beta.messages.create(globalThis.Trace.aiRequest({ text }))),
    });
  },
};
