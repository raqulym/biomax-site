/* Диагностика: GET /api/ai-test?pin=TEACHER_PIN
   Claude мен бірнеше Gemini моделін ҚАТАР (параллель) тексереді, әрқайсысына 8 с беріледі — 10 с шегінен аспайды. */
import { json, ENV, timed } from './_util.js';
import { geminiOnce } from './chat.js';
import { geminiTTS } from './tts.js';

const Q = [{ role: 'user', content: 'Жасуша деген не? Бір сөйлеммен.' }];
async function probe(fn) {
  const t0 = Date.now();
  try { const text = await fn(); return `OK ${((Date.now() - t0) / 1000).toFixed(1)} с: ${String(text).slice(0, 70)}`; }
  catch (e) {
    const s = e.name === 'AbortError' ? 'уақыт бітті (8 с)' : 'ҚАТЕ ' + (e.status || '') +
      (e.status === 400 && /credit|balance/i.test(e.detail || '') ? ' (баланс 0)' :
       e.status === 400 && /API key|API_KEY/i.test(e.detail || '') ? ' (кілт жарамсыз)' :
       e.status === 401 || e.status === 403 ? ' (кілт қате немесе рұқсат жоқ)' :
       e.status === 404 ? ' (модель атауы табылмады)' : e.status === 429 ? ' (шектеу/квота)' : '');
    return s + (e.detail ? ' — ' + e.detail.replace(/\s+/g, ' ').slice(0, 140) : '');
  }
}
export async function GET(req) {
  const pin = new URL(req.url).searchParams.get('pin') || '';
  if (!ENV.TEACHER_PIN || pin !== ENV.TEACHER_PIN) return json({ error: 'denied' }, 401);
  const jobs = {};
  if (ENV.ANTHROPIC_API_KEY) jobs['claude: ' + (ENV.ANTHROPIC_MODEL || 'claude-sonnet-4-20250514')] = probe(async () => {
    const r = await timed('https://api.anthropic.com/v1/messages', { method: 'POST', headers: { 'x-api-key': ENV.ANTHROPIC_API_KEY, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
      body: JSON.stringify({ model: ENV.ANTHROPIC_MODEL || 'claude-sonnet-4-20250514', max_tokens: 100, messages: Q }) }, 8000);
    if (!r.ok) throw Object.assign(new Error(), { status: r.status, detail: (await r.text()).slice(0, 300) });
    return (await r.json()).content?.[0]?.text;
  });
  else jobs.claude = Promise.resolve('кілт жоқ');
  if (ENV.GEMINI_API_KEY) for (const m of [...new Set([ENV.GEMINI_MODEL, ENV.GEMINI_FALLBACK_MODEL, 'gemini-flash-latest', 'gemini-flash-lite-latest'].filter(Boolean))])
    jobs['gemini: ' + m] = probe(() => geminiOnce(m, Q, false, 8000));
  else jobs.gemini = Promise.resolve('кілт жоқ');
  const LONG = 'Тақырып: он екінші параграф, өсімдік және жануар жасушаларының құрылысы. Жасуша — тірі ағзаның ең кіші бірлігі.';
  if (ENV.GEMINI_API_KEY) {
    jobs['tts қысқа'] = probe(async () => { const w = await geminiTTS('Сәлем, бұл дауыс сынағы.', 8500); return `дыбыс ${(w.length / 48000).toFixed(1)} с, бөлік ${w.parts}`; });
    jobs['tts ұзын (' + LONG.length + ' таңба)'] = probe(async () => { const w = await geminiTTS(LONG, 8500); return `дыбыс ${(w.length / 48000).toFixed(1)} с, бөлік ${w.parts}, finish ${w.finish}`; });
    /* Сайттың өз мекенжайы арқылы (Edge/кэш/уақыт шегі — бәрі нақты жолмен) */
    jobs['tts сайт арқылы'] = probe(async () => {
      const u = new URL('/api/speak?v=diag' + Date.now() + '&text=' + encodeURIComponent(LONG), req.url);
      const r = await timed(u, {}, 8500); const b = await r.arrayBuffer();
      if (!r.ok) throw Object.assign(new Error(), { status: r.status, detail: 'орта: ' + (r.headers.get('x-biomax-runtime') || '?') });
      return `дыбыс ${((b.byteLength - 44) / 48000).toFixed(1)} с, орта: ${r.headers.get('x-biomax-runtime') || '?'}`;
    });
  }
  const keys = Object.keys(jobs), vals = await Promise.all(Object.values(jobs));
  return json(Object.fromEntries(keys.map((k, i) => [k, vals[i]])));
}
