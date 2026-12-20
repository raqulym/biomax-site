/* BioProgress — оқушы прогресінің серверлік көшірмесі (мұғалімнің BioTeacher кабинеті үшін).
   Сақтау: сол Upstash, бөлек кілт biomax:prog (журнал мен кері байланысқа тимейді).
   • Оқушы: POST — өз құрылғысының қорытындысын жібереді (uid бойынша; басқалардың деректерін оқи алмайды).
   • Мұғалім: GET ?pin=... — барлық оқушылар (TEACHER_PIN). DELETE ?pin=...&uid=... — бір жазбаны өшіру.
   Сандар тек оқушы құрылғысындағы нақты әрекеттерден (меңгеру, тест, қате, олимпиада, XP) есептеледі. */
import { json, originOk, ENV } from './_util.js';

const URL_ = () => ENV.UPSTASH_REDIS_REST_URL || ENV.KV_REST_API_URL;
const TOKEN = () => ENV.UPSTASH_REDIS_REST_TOKEN || ENV.KV_REST_API_TOKEN;
const KEY = 'biomax:prog';
const CODES = () => (ENV.CLASS_CODES || 'BIO2026').split(',').map(c => c.trim().toUpperCase()).filter(Boolean);
async function redis(cmd) {
  const r = await fetch(URL_(), { method: 'POST', headers: { Authorization: 'Bearer ' + TOKEN(), 'Content-Type': 'application/json' }, body: JSON.stringify(cmd) });
  if (!r.ok) throw new Error('redis ' + r.status);
  return (await r.json()).result;
}
const txt = (v, n) => String(v ?? '').replace(/[\u0000-\u001F]/g, '').trim().slice(0, n);
const num = (v, min, max) => Math.max(min, Math.min(max, Number(v) || 0));
const okPin = u => !!ENV.TEACHER_PIN && (u.searchParams.get('pin') || '') === ENV.TEACHER_PIN;

export async function POST(req) {
  if (!originOk(req)) return json({ error: 'forbidden' }, 403);
  if (!URL_() || !TOKEN()) return json({ error: 'no_store' }, 503);
  const b = await req.json().catch(() => null);
  const uid = txt(b?.uid, 64).replace(/[^\w-]/g, '');
  if (uid.length < 8) return json({ error: 'bad_uid' }, 400);
  const code = txt(b.code, 20).toUpperCase();
  if (!CODES().includes(code)) return json({ error: 'bad_code' }, 403);
  const name = txt(b.name, 60);
  if (!name) return json({ error: 'no_name' }, 400);
  const topics = {};
  for (const [k, t] of Object.entries(b.topics || {}).slice(0, 200)) {
    const key = txt(k, 40).replace(/[^\w-]/g, ''); if (!key || !t || typeof t !== 'object') continue;
    topics[key] = {
      n: txt(t.n, 120), g: [7, 8].includes(+t.g) ? +t.g : 0, m: num(t.m, 0, 100),
      ok: num(t.ok, 0, 1e5), bad: num(t.bad, 0, 1e5), games: num(t.games, 0, 1e6),
      ex: (Array.isArray(t.ex) ? t.ex : []).slice(-10).map(e => ({ a: num(e.a, 0, 10), t: num(e.t, 0, 9e15) })),
      oly: (Array.isArray(t.oly) ? t.oly : []).slice(-10).map(e => ({ s: !!e.s, sc: num(e.sc, 0, 10), t: num(e.t, 0, 9e15) })),
      last: num(t.last, 0, 9e15)
    };
  }
  const days = {};
  for (const [d, v] of Object.entries(b.days || {}).slice(-60)) if (/^\d{4}-\d{2}-\d{2}$/.test(d)) days[d] = { xp: num(v.xp, 0, 1e6), act: num(v.act, 0, 1e6) };
  const rec = { uid, name, cls: txt(b.cls, 12), code, grade: [7, 8].includes(+b.grade) ? +b.grade : 0, xp: num(b.xp, 0, 1e7), streak: num(b.streak, 0, 3650), topics, days, seen: Date.now() };
  await redis(['HSET', KEY, uid, JSON.stringify(rec)]);
  return json({ ok: true });
}

export async function GET(req) {
  if (!originOk(req)) return json({ error: 'forbidden' }, 403);
  if (!URL_() || !TOKEN()) return json({ error: 'no_store' }, 503);
  const u = new URL(req.url);
  if (!okPin(u)) return json({ error: 'denied' }, 401);
  const arr = (await redis(['HGETALL', KEY])) || [];
  const items = []; for (let i = 0; i < arr.length; i += 2) { try { items.push(JSON.parse(arr[i + 1])); } catch {} }
  return json({ items });
}

export async function DELETE(req) {
  if (!originOk(req)) return json({ error: 'forbidden' }, 403);
  const u = new URL(req.url);
  if (!okPin(u)) return json({ error: 'denied' }, 401);
  const uid = txt(u.searchParams.get('uid'), 64).replace(/[^\w-]/g, '');
  if (!uid) return json({ error: 'bad_uid' }, 400);
  await redis(['HDEL', KEY, uid]);
  return json({ ok: true });
}
