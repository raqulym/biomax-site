/* Сөйлеуді мәтінге айналдыру (қазақша): браузер жазған WAV аудионы Gemini-ге жібереміз.
   iPhone-да Apple қазақ тілін танымайды, сондықтан тану серверде жүреді. */
import { json, originOk, ENV, timed, rateLimited, tooMany } from './_util.js';

export async function POST(req) {
  if (!originOk(req)) return json({ error: 'forbidden' }, 403);
  if (!ENV.GEMINI_API_KEY) return json({ error: 'no_key' }, 503);
  const b = await req.json().catch(() => null);
  const audio = String(b?.audio || '');
  if (audio.length < 2000) return json({ text: '' });
  if (audio.length > 4_000_000) return json({ error: 'too_long' }, 413);
  if (await rateLimited(req, 'stt')) return tooMany();
  const models = [...new Set([ENV.GEMINI_STT_MODEL || ENV.GEMINI_MODEL || 'gemini-flash-lite-latest', 'gemini-flash-lite-latest'])];
  let last = 0;
  for (const model of models) {
    try {
      const r = await timed(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
        method: 'POST', headers: { 'x-goog-api-key': ENV.GEMINI_API_KEY, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ role: 'user', parts: [
            { inlineData: { mimeType: 'audio/wav', data: audio } },
            { text: 'Бұл аудиода оқушы қазақ тілінде (кейде орыс сөздерін араластырып) биология туралы сөйлейді. Айтылған сөзді сол күйінде дәл жазып бер. Тек мәтінді қайтар — түсініктеме, тырнақша қоспа. Сөз естілмесе, бос жол қайтар.' }
          ] }],
          generationConfig: { temperature: 0, maxOutputTokens: 400 }
        })
      }, 8500);
      if (!r.ok) { last = r.status; if ([404, 429, 500, 503].includes(r.status)) continue; break; }
      const d = await r.json();
      const text = (d.candidates?.[0]?.content?.parts || []).filter(p => !p.thought).map(p => p.text || '').join('').trim().replace(/^["«]|["»]$/g, '');
      return json({ text });
    } catch (e) { last = e.name === 'AbortError' ? 504 : 500; }
  }
  return json({ error: 'upstream', status: last }, 502);
}
