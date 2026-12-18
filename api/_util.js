/* Ортақ көмекші: CORS/шығу көзін тексеру және JSON жауап. */
export function json(data, status = 200, extra = {}) {
  return new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...extra } });
}
/* ALLOWED_ORIGIN орнатылса, тек сол сайттан келген сұраныстар қабылданады (басқа сайттар сіздің API кілтіңізді жұмсай алмайды). */
export function originOk(req) {
  const allow = process.env.ALLOWED_ORIGIN;
  if (!allow) return true;
  const o = req.headers.get('origin') || req.headers.get('referer') || '';
  return allow.split(',').some(a => a.trim() && o.startsWith(a.trim()));
}
