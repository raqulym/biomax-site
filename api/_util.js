/* ENV мәндерін тазалау: Upstash/консольден көшіргенде қалып қойған тырнақша мен бос орынды алып тастайды. */
const clean = v => (v == null ? v : String(v).trim().replace(/^["'`]+|["'`]+$/g, '').trim());
/* Netlify Edge (Deno) ортасында process жоқ — Netlify.env.get қолданылады */
const raw = k => { try { const n = globalThis.Netlify?.env?.get?.(k); if (n != null) return n; } catch {} return globalThis.process?.env?.[k]; };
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
  if (!o) return true; /* браузер Origin жібермесе (мысалы, <audio> GET) — бұғаттамаймыз */
  return allow.split(',').map(a => a.trim().replace(/\/+$/, '')).some(a => a && o.startsWith(a));
}
