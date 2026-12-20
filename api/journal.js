/* Live журнал: Upstash Redis (немесе Vercel KV) REST арқылы. Жазу — әр оқушы өз жазбасын; оқу — тек TEACHER_PIN арқылы. */
import { json, originOk, ENV } from './_util.js';

const URL_ = () => ENV.UPSTASH_REDIS_REST_URL || ENV.KV_REST_API_URL;
const TOKEN = () => ENV.UPSTASH_REDIS_REST_TOKEN || ENV.KV_REST_API_TOKEN;
const KEY = 'biomax:journal';

async function redis(cmd) {
  const r = await fetch(URL_(), { method: 'POST', headers: { Authorization: 'Bearer ' + TOKEN(), 'Content-Type': 'application/json' }, body: JSON.stringify(cmd) });
  if (!r.ok) throw new Error('redis ' + r.status);
  return (await r.json()).result;
}

/* Рұқсат етілген сынып кодтары: CLASS_CODES=BIO2026,7A-2026 (бос болса — BIO2026) */
const CODES = () => (ENV.CLASS_CODES || 'BIO2026').split(',').map(c => c.trim().toUpperCase()).filter(Boolean);

export async function POST(req) {
  if (!originOk(req)) return json({ error: 'forbidden' }, 403);
  if (!URL_() || !TOKEN()) return json({ error: 'no_store' }, 503);
  const b = await req.json().catch(() => null);
  const id = String(b?.id || '').replace(/[^\w-]/g, '').slice(0, 64);
  const r = b?.rec;
  if (!id || !r || typeof r !== 'object') return json({ error: 'bad_request' }, 400);
  const num = (v, max) => Math.max(0, Math.min(max, Number(v) || 0));
  const rec = {
    name: String(r.name || '').slice(0, 60), cls: String(r.cls || '').slice(0, 12), code: String(r.code || '').toUpperCase().slice(0, 20),
    grade: num(r.grade, 12), topic: String(r.topic || '').slice(0, 160), mast: num(r.mast, 100), game: num(r.game, 1e6),
    exam: String(r.exam || '—').slice(0, 40), xp: num(r.xp, 1e7), status: r.status === 'done' ? 'done' : 'online', seen: Date.now()
  };
  if (!rec.name) return json({ error: 'no_name' }, 400);
  if (!CODES().includes(rec.code)) return json({ error: 'bad_code' }, 403);
  await redis(['HSET', KEY, id, JSON.stringify(rec)]);
  return json({ ok: true });
}

export async function GET(req) {
  if (!originOk(req)) return json({ error: 'forbidden' }, 403);
  if (!URL_() || !TOKEN()) return json({ error: 'no_store' }, 503);
  const u = new URL(req.url);
  /* Оқушы кірерде сынып кодын тексеру: GET /api/journal?code=... → {ok} (кодтардың тізімі ашылмайды) */
  if (u.searchParams.has('code')) return json({ ok: CODES().includes(String(u.searchParams.get('code')).trim().toUpperCase()) });
  const want = ENV.TEACHER_PIN;
  const pin = u.searchParams.get('pin') || '';
  if (!want || pin !== want) return json({ error: 'denied' }, 401);
  const arr = (await redis(['HGETALL', KEY])) || [];
  const rows = [];
  for (let i = 0; i < arr.length; i += 2) { try { rows.push({ id: arr[i], ...JSON.parse(arr[i + 1]) }); } catch {} }
  return json({ rows });
}

/* Мұғалім жаңа оқу жылында журналды тазалай алады: DELETE /api/journal?pin=... */
export async function DELETE(req) {
  if (!originOk(req)) return json({ error: 'forbidden' }, 403);
  const want = ENV.TEACHER_PIN, pin = new URL(req.url).searchParams.get('pin') || '';
  if (!want || pin !== want) return json({ error: 'denied' }, 401);
  await redis(['DEL', KEY]);
  return json({ ok: true });
}
