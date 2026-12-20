/* ENV мәндерін тазалау: Upstash/консольден көшіргенде қалып қойған тырнақша мен бос орынды алып тастайды. */
const clean = v => (v == null ? v : String(v).trim().replace(/^["'`]+|["'`]+$/g, '').trim());
/* Netlify Edge (Deno) ортасында process жоқ — Netlify.env.get қолданылады */
const raw = k => { const c = globalThis.__CF_ENV; if (c && c[k] != null) return c[k]; try { const n = globalThis.Netlify?.env?.get?.(k); if (n != null) return n; } catch {} return globalThis.process?.env?.[k]; };
export const ENV = new Proxy({}, { get: (_, k) => clean(raw(k)) });
/* Сыртқы сұрауға уақыт шегі: жауап келмесе, AbortError */
export async function timed(url, opts, ms) { const c = new AbortController(); const t = setTimeout(() => c.abort(), ms); try { return await fetch(url, { ...opts, signal: c.signal }); } finally { clearTimeout(t); } }
/* Ортақ көмекші: CORS/шығу көзін тексеру және JSON жауап. */
export function json(data, status = 200, extra = {}) {
  return new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...extra } });
}
/* ALLOWED_ORIGIN орнатылса, тек сол сайттан келген сұраныстар қабылданады (басқа сайттар сіздің API кілтіңізді жұмсай алмайды). */
export function originOk(req) {
  const allow = ENV.ALLOWED_ORIGIN;
  if (!allow) return true;
  const o = req.headers.get('origin') || req.headers.get('referer') || '';
  if (!o) return req.method === 'GET'; /* <audio> GET Origin жібермейді — рұқсат; POST/PATCH/DELETE Origin-сіз — жоқ */
  return allow.split(',').map(a => a.trim().replace(/\/+$/, '')).some(a => a && o.startsWith(a));
}

/* ===== 0-кезең: қорғау қабаты =====
   Сұрау шегі (Upstash, 1 минуттық терезе). Redis істемесе — бұғаттамаймыз (сабақ тоқтамауы керек). */
async function pipe(cmds) {
  const u = ENV.UPSTASH_REDIS_REST_URL, t = ENV.UPSTASH_REDIS_REST_TOKEN; if (!u || !t) return null;
  try { const r = await timed(u.replace(/\/$/, '') + '/pipeline', { method: 'POST', headers: { Authorization: 'Bearer ' + t, 'Content-Type': 'application/json' }, body: JSON.stringify(cmds) }, 2000); if (!r.ok) return null; return await r.json(); } catch { return null; }
}
export function clientIp(req) {
  const h = k => req.headers.get(k) || '';
  return (h('x-forwarded-for').split(',')[0] || h('x-real-ip') || h('cf-connecting-ip') || h('x-nf-client-connection-ip') || 'na').trim().slice(0, 64);
}
const clean_ = s => String(s || '').replace(/[^\w.:-]/g, '').slice(0, 64);
/* rules: [[атауы, шегі, кілт], …] — кез келгені асса true */
async function over(rules, winSec) {
  const slot = Math.floor(Date.now() / (winSec * 1000));
  const keys = rules.filter(r => r[2]).map(([n, lim, id]) => ['biomax:rl:' + n + ':' + clean_(id) + ':' + slot, lim]);
  if (!keys.length) return false;
  const res = await pipe(keys.flatMap(([k]) => [['INCR', k], ['EXPIRE', k, winSec + 10]]));
  if (!Array.isArray(res)) return false;
  return keys.some(([, lim], i) => Number(res[i * 2]?.result || 0) > lim);
}
/* Оқушының құрылғы id-і (shim.js жібереді) + IP. Мектепте бүкіл сынып бір IP-ден кіреді, сондықтан IP шегі кең. */
export const LIMITS = {
  chat: { uid: 12, ip: 240 },
  stt: { uid: 8, ip: 150 },
  speak: { ip: 600 },
  code: { ip: 40 },
  report: { uid: 10, ip: 120 }
};
export async function rateLimited(req, name) {
  const L = LIMITS[name]; if (!L) return false;
  const uid = req.headers.get('x-biomax-uid') || '';
  return over([[name + ':u', L.uid || 0, L.uid ? uid : ''], [name + ':ip', L.ip || 0, L.ip ? clientIp(req) : '']], 60);
}
export const tooMany = () => json({ error: 'rate_limited', detail: 'too_many_requests' }, 429, { 'Retry-After': '30' });

/* Мұғалім PIN-і: header (x-biomax-pin) немесе ?pin=.
   Мектепте бүкіл сынып бір IP-ден кіреді, сондықтан бұғат екі деңгейлі:
   бір құрылғы (IP + браузер) — 15 минутта 8 қате; бүкіл IP — 15 минутта 40 қате.
   Оқушы бірнеше рет қате терсе, тек өз құрылғысы бұғатталады, мұғалім кіре береді. */
const PIN_DEV = 8, PIN_IP = 40, PIN_WIN = 900;
function pinFrom(req) { return req.headers.get('x-biomax-pin') || new URL(req.url).searchParams.get('pin') || ''; }
function sameStr(a, b) { a = String(a); b = String(b); if (a.length !== b.length) return false; let x = 0; for (let i = 0; i < a.length; i++) x |= a.charCodeAt(i) ^ b.charCodeAt(i); return x === 0; }
function hash32(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0).toString(36); }
/* 'ok' | 'denied' | 'locked' */
export async function checkPin(req) {
  const want = ENV.TEACHER_PIN; if (!want) return 'denied';
  const ip = clean_(clientIp(req)), dev = ip + '.' + hash32(req.headers.get('user-agent') || '');
  const kIp = 'biomax:rl:pinfail:' + ip, kDev = 'biomax:rl:pinfaild:' + dev;
  const st = await pipe([['GET', kIp], ['GET', kDev]]);
  if (Number(st?.[0]?.result || 0) >= PIN_IP || Number(st?.[1]?.result || 0) >= PIN_DEV) return 'locked';
  if (sameStr(pinFrom(req), want)) return 'ok';
  await pipe([['INCR', kIp], ['EXPIRE', kIp, PIN_WIN], ['INCR', kDev], ['EXPIRE', kDev, PIN_WIN]]);
  return 'denied';
}
export const pinResp = st => st === 'locked' ? json({ error: 'locked' }, 429, { 'Retry-After': '900' }) : json({ error: 'denied' }, 401);
