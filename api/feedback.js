/* BioFeedback AI — оқушылардың кері байланысы.
   Сақтау: журнал тұрған сол Upstash Redis, бөлек кілттер (biomax:fb...) — журнал деректеріне тимейді.
   Рұқсаттар:
     • Оқушы: POST (жіберу) және GET ?tickets=... — тек өз хабарламалары (кездейсоқ id арқылы; басқалардың пікірін көре алмайды).
     • Мұғалім: GET ?pin=..., PATCH (күй/санат/жауап), GET ?pin=...&ai=1 (ЖИ талдауы) — тек TEACHER_PIN арқылы.
   Анонимді пікірде аты-жөні, сынып әрпі, коды, құрылғы идентификаторы МҮЛДЕМ сақталмайды. */
import { json, originOk, ENV } from './_util.js';
import { geminiOnce } from './chat.js';

const URL_ = () => ENV.UPSTASH_REDIS_REST_URL || ENV.KV_REST_API_URL;
const TOKEN = () => ENV.UPSTASH_REDIS_REST_TOKEN || ENV.KV_REST_API_TOKEN;
const KEY = 'biomax:fb';
const MODULES = ['scheme', 'konspekt', 'reels', 'mnemo', 'case', 'games', 'model3d', 'tutor'];
const TYPES = ['review', 'idea', 'bug', 'help'];
const CODES = () => (ENV.CLASS_CODES || 'BIO2026').split(',').map(c => c.trim().toUpperCase()).filter(Boolean);

async function redis(cmd) {
  const r = await fetch(URL_(), { method: 'POST', headers: { Authorization: 'Bearer ' + TOKEN(), 'Content-Type': 'application/json' }, body: JSON.stringify(cmd) });
  if (!r.ok) throw new Error('redis ' + r.status);
  return (await r.json()).result;
}
const txt = (v, n) => String(v ?? '').replace(/[\u0000-\u0008\u000B-\u001F]/g, '').trim().slice(0, n);
const okPin = u => !!ENV.TEACHER_PIN && (u.searchParams.get('pin') || '') === ENV.TEACHER_PIN;
async function hash(s) { const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)); return [...new Uint8Array(d)].slice(0, 12).map(b => b.toString(16).padStart(2, '0')).join(''); }
async function all() {
  const arr = (await redis(['HGETALL', KEY])) || [];
  const out = []; for (let i = 0; i < arr.length; i += 2) { try { out.push(JSON.parse(arr[i + 1])); } catch {} }
  return out.sort((a, b) => b.t - a.t);
}

/* ---------- Оқушы: пікір жіберу ---------- */
export async function POST(req) {
  if (!originOk(req)) return json({ error: 'forbidden' }, 403);
  if (!URL_() || !TOKEN()) return json({ error: 'no_store' }, 503);
  const b = await req.json().catch(() => null);
  if (!b || typeof b !== 'object') return json({ error: 'bad_request' }, 400);
  const id = txt(b.id, 40).replace(/[^\w-]/g, '');
  if (id.length < 12) return json({ error: 'bad_id' }, 400);
  const type = TYPES.includes(b.type) ? b.type : null;
  if (!type) return json({ error: 'bad_type' }, 400);
  const anon = !!b.anon;
  const rec = {
    id, t: Date.now(), type, anon,
    grade: [7, 8].includes(+b.grade) ? +b.grade : 0,
    module: MODULES.includes(b.module) ? b.module : '',
    topic: txt(b.topic, 160),
    rating: [1, 2, 3, 4].includes(+b.rating) ? +b.rating : 0,   /* 1 Өте ұнайды … 4 Жақсарту керек */
    ease: [1, 2, 3].includes(+b.ease) ? +b.ease : 0,             /* 1 Оңай, 2 Орташа, 3 Қиын */
    fav: (Array.isArray(b.fav) ? b.fav : []).filter(m => MODULES.includes(m)).slice(0, 8),
    improve: txt(b.improve, 1200), feature: txt(b.feature, 1200), text: txt(b.text, 2000),
    device: ['iOS', 'Android', 'PC'].includes(b.device) ? b.device : '',
    status: 'new', category: type, reply: '', replyAt: 0
  };
  if (!anon) {
    rec.name = txt(b.name, 60); rec.cls = txt(b.cls, 12);
    const code = txt(b.code, 20).toUpperCase(); rec.code = CODES().includes(code) ? code : '';
  }
  const empty = type === 'review' ? !(rec.rating || rec.ease || rec.fav.length || rec.improve || rec.feature) : !rec.text;
  if (empty) return json({ error: 'empty' }, 400);
  /* Қайталанып жіберуді бақылау: 1) сол id екінші рет сақталмайды; 2) бірдей мазмұн 10 минут ішінде қайта қабылданбайды */
  const fresh = await redis(['SET', `${KEY}:id:${id}`, '1', 'NX', 'EX', '2592000']);
  if (fresh !== 'OK') return json({ ok: true, id, duplicate: true });
  const sig = await hash([type, rec.rating, rec.ease, rec.fav.join(), rec.improve, rec.feature, rec.text, anon ? '' : rec.name].join('|'));
  const same = await redis(['SET', `${KEY}:sig:${sig}`, id, 'NX', 'EX', '600']);
  if (same !== 'OK') return json({ ok: true, id, duplicate: true });
  await redis(['HSET', KEY, id, JSON.stringify(rec)]);
  return json({ ok: true, id });
}

/* ---------- GET: оқушы — өз хабарламалары; мұғалім — бәрі / ЖИ талдауы ---------- */
export async function GET(req) {
  if (!originOk(req)) return json({ error: 'forbidden' }, 403);
  if (!URL_() || !TOKEN()) return json({ error: 'no_store' }, 503);
  const u = new URL(req.url);
  if (u.searchParams.has('tickets')) {
    const ids = (u.searchParams.get('tickets') || '').split(',').map(s => s.replace(/[^\w-]/g, '')).filter(s => s.length >= 12).slice(0, 50);
    if (!ids.length) return json({ items: [] });
    const vals = (await redis(['HMGET', KEY, ...ids])) || [];
    const items = vals.map(v => { try { const r = JSON.parse(v); return { id: r.id, t: r.t, type: r.type, status: r.status, reply: r.reply, replyAt: r.replyAt, text: r.text || r.improve || r.feature || '' }; } catch { return null; } }).filter(Boolean);
    return json({ items });
  }
  if (!okPin(u)) return json({ error: 'denied' }, 401);
  const items = await all();
  /* Анонимдер: мұғалімнің интерфейсіне де жеке дерек берілмейді (сақталмайды да) */
  const safe = items.map(r => (r.anon ? { ...r, name: undefined, cls: undefined, code: undefined } : r));
  if (u.searchParams.get('ai') === '1') return json(await analyse(safe, u));
  return json({ items: safe });
}

/* ---------- Мұғалім: күй / санат / жауап ---------- */
export async function PATCH(req) {
  if (!originOk(req)) return json({ error: 'forbidden' }, 403);
  const u = new URL(req.url);
  if (!okPin(u)) return json({ error: 'denied' }, 401);
  const b = await req.json().catch(() => null);
  const id = txt(b?.id, 40).replace(/[^\w-]/g, '');
  const cur = id && (await redis(['HGET', KEY, id]));
  if (!cur) return json({ error: 'not_found' }, 404);
  const r = JSON.parse(cur);
  if (['new', 'seen', 'done'].includes(b.status)) r.status = b.status;
  if (TYPES.includes(b.category)) r.category = b.category;
  if (typeof b.reply === 'string') { r.reply = txt(b.reply, 1500); r.replyAt = r.reply ? Date.now() : 0; if (r.reply && r.status === 'new') r.status = 'seen'; }
  await redis(['HSET', KEY, id, JSON.stringify(r)]);
  return json({ ok: true, item: r.anon ? { ...r, name: undefined, cls: undefined, code: undefined } : r });
}

/* ---------- ЖИ талдауы: сандарды сервер өзі есептейді; ЖИ тек нақты мәтіндерді топтайды ---------- */
const MOD_KK = { scheme: 'Тақтадағы схема', konspekt: 'Тірек конспект', reels: 'Видео-сабақ', mnemo: 'Мнемоника', case: 'Био-Кейс', games: 'Био-Ойындар', model3d: '3D модель', tutor: 'ЖИ-Тьютор' };
async function analyse(items, u) {
  const days = { day: 1, week: 7, month: 30 }[u.searchParams.get('period')] || 0;
  const grade = +u.searchParams.get('grade') || 0;
  const list = items.filter(r => (!days || Date.now() - r.t < days * 864e5) && (!grade || r.grade === grade));
  const reviews = list.filter(r => r.type === 'review');
  const rated = reviews.filter(r => r.rating), eased = reviews.filter(r => r.ease);
  const fav = {}; reviews.forEach(r => r.fav.forEach(m => (fav[m] = (fav[m] || 0) + 1)));
  const stats = {
    total: list.length, reviews: reviews.length,
    positive_pct: rated.length ? Math.round(100 * rated.filter(r => r.rating <= 2).length / rated.length) : null,
    hard_pct: eased.length ? Math.round(100 * eased.filter(r => r.ease === 3).length / eased.length) : null,
    top_module: Object.entries(fav).sort((a, b) => b[1] - a[1])[0]?.[0] || null,
    bugs: list.filter(r => r.type === 'bug').length, help: list.filter(r => r.type === 'help').length, ideas: list.filter(r => r.type === 'idea').length
  };
  const texts = list.map(r => ({ type: r.type, grade: r.grade, module: MOD_KK[r.module] || '', topic: r.topic, ease: r.ease, text: [r.improve, r.feature, r.text].filter(Boolean).join(' / ') })).filter(x => x.text).slice(0, 80);
  if (texts.length < 3) return { stats, insufficient: true, note: 'Талдау үшін мәтіндік пікірлер жеткіліксіз (кемінде 3 керек). ЖИ статистиканы ойдан шығармайды.' };
  if (!ENV.GEMINI_API_KEY) return { stats, insufficient: true, note: 'ЖИ кілті бапталмаған.' };
  const prompt = `Сен мектептің білім беру платформасының талдаушысысың. Төменде оқушылардың НАҚТЫ пікірлері (JSON). Тек осы деректерге сүйен, ойдан ешнәрсе қоспа, сандарды ойлап таппа. Пікірлерде жоқ нәрсе туралы жазба.
Есептелген статистика (өзгертпе, тек сілтеме жаса): ${JSON.stringify(stats)}
Пікірлер (${texts.length}): ${JSON.stringify(texts)}
Қазақ тілінде JSON қайтар:
{"summary":"2-3 сөйлем жалпы қорытынды","difficulties":[{"topic":"қиындық туғызған тақырып/модуль","evidence":"қай пікірлерге сүйендің (қысқа)","mentions":<осы мәселе аталған пікірлер саны>}],"suggestions":[{"theme":"ұсыныс тобы","mentions":<саны>,"examples":["қысқа дәйексөз"]}],"bugs":["қате туралы қысқа тізім"],"recommendations":["платформаны жақсарту бойынша нақты ұсыныс"],"weekly_report":"мұғалімге апталық есеп: 4-6 сөйлем"}`;
  try {
    const raw = await geminiOnce(ENV.GEMINI_MODEL || 'gemini-flash-lite-latest', [{ role: 'user', content: prompt }], true, 8500);
    const a = raw.indexOf('{'), b = raw.lastIndexOf('}');
    return { stats, based_on: texts.length, ai: JSON.parse(raw.slice(a, b + 1)) };
  } catch (e) {
    return { stats, insufficient: true, note: 'ЖИ талдауы қазір қолжетімсіз (' + (e.status || e.message) + '). Сәлден кейін қайталаңыз.' };
  }
}
