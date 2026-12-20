/* Cloudflare Pages Functions: барлық /api/* сұрауларын api/ ішіндегі кодқа бағыттайды.
   Netlify мен Vercel-дегі код өзгеріссіз қолданылады. */
import * as chat from '../../api/chat.js';
import * as tts from '../../api/tts.js';
import * as stt from '../../api/stt.js';
import * as journal from '../../api/journal.js';
import * as feedback from '../../api/feedback.js';
import * as progress from '../../api/progress.js';
import * as health from '../../api/health.js';
import * as aiTest from '../../api/ai-test.js';

const ROUTES = { chat, tts, speak: tts, stt, journal, feedback, progress, health, 'ai-test': aiTest };

export async function onRequest(ctx) {
  globalThis.__CF_ENV = ctx.env; /* кілттер: Settings → Variables and Secrets */
  const url = new URL(ctx.request.url);
  const name = url.pathname.replace(/^\/api\/?/, '').replace(/\.js$/, '').split('/')[0];
  const mod = ROUTES[name];
  if (!mod) return new Response('Not Found', { status: 404 });
  const h = mod[ctx.request.method];
  if (typeof h !== 'function') return new Response('Method Not Allowed', { status: 405 });

  /* Дауыс: бірдей сөйлем Cloudflare кэшінен беріледі (Gemini квотасы мен CPU үнемделеді) */
  if (mod === tts && ctx.request.method === 'GET') {
    const cache = caches.default, key = new Request(url.toString(), { method: 'GET' });
    const hit = await cache.match(key);
    if (hit) return hit;
    const res = await h(ctx.request);
    if (res.ok) ctx.waitUntil(cache.put(key, res.clone()));
    return res;
  }
  return h(ctx.request);
}
