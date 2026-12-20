/* Қазақша дауыс: 1) Azure Speech (kk-KZ нейро-дауыс) бапталса — соны; 2) әйтпесе Gemini TTS (сол GEMINI_API_KEY).
   Gemini PCM (24 кГц) қайтарады — WAV тақырыбын қосып, браузерге береміз (iPhone Safari ойната алады). */
import { originOk, ENV, timed, rateLimited } from './_util.js';

const esc = s => s.replace(/[<>&'"]/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', "'": '&apos;', '"': '&quot;' }[c]));
/* Netlify Edge-те 40 с, кәдімгі функцияда 10 с шегі бар */
const EDGE = !!globalThis.Netlify?.env && !globalThis.process?.versions?.node;
/* МАҢЫЗДЫ: Netlify CDN әдепкіде ?text=... параметрін кэш кілтіне қоспайды — сонда әр сөйлемге бір ғана (алғашқы) дыбыс
   қайтарылады. Netlify-Vary: query=text әр мәтінді бөлек сақтатады. */
const VERCEL = !!globalThis.process?.env?.VERCEL;
const CF = globalThis.navigator?.userAgent === 'Cloudflare-Workers';
const CACHE = { 'x-biomax-runtime': EDGE ? 'edge' : VERCEL ? 'vercel' : CF ? 'cloudflare' : 'function', 'Cache-Control': 'public, max-age=604800', 'Netlify-CDN-Cache-Control': 'public, s-maxage=31536000', 'Vercel-CDN-Cache-Control': 'public, s-maxage=31536000, immutable', 'Netlify-Vary': 'query=text|v', 'Vary': 'Accept-Encoding' };

function wav(pcm, rate = 24000) {
  const h = new ArrayBuffer(44), v = new DataView(h), w = (o, s) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
  w(0, 'RIFF'); v.setUint32(4, 36 + pcm.length, true); w(8, 'WAVE'); w(12, 'fmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, rate, true); v.setUint32(28, rate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); w(36, 'data'); v.setUint32(40, pcm.length, true);
  const out = new Uint8Array(44 + pcm.length); out.set(new Uint8Array(h), 0); out.set(pcm, 44); return out;
}
const b64 = s => { if (typeof Uint8Array.fromBase64 === 'function') return Uint8Array.fromBase64(s); /* жылдам, CPU үнемдейді */ if (typeof Buffer !== 'undefined') return new Uint8Array(Buffer.from(s, 'base64')); const bin = atob(s), u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return u; };

async function azure(text) {
  const voice = ENV.AZURE_TTS_VOICE || 'kk-KZ-DauletNeural';
  const ssml = `<speak version="1.0" xmlns="http://www.w3.org/2001/10/synthesis" xml:lang="kk-KZ"><voice name="${voice}"><prosody rate="-4%">${esc(text)}</prosody></voice></speak>`;
  const r = await timed(`https://${ENV.AZURE_SPEECH_REGION}.tts.speech.microsoft.com/cognitiveservices/v1`, {
    method: 'POST', headers: { 'Ocp-Apim-Subscription-Key': ENV.AZURE_SPEECH_KEY, 'Content-Type': 'application/ssml+xml', 'X-Microsoft-OutputFormat': 'audio-24khz-48kbitrate-mono-mp3', 'User-Agent': 'biomax-ai' }, body: ssml
  }, 8000);
  if (!r.ok) throw Object.assign(new Error('azure'), { status: r.status });
  return new Response(r.body, { headers: { 'Content-Type': 'audio/mpeg', ...CACHE } });
}

export async function geminiTTS(text, ms = 9000) {
  const model = ENV.GEMINI_TTS_MODEL || 'gemini-3.1-flash-tts-preview';
  const r = await timed(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
    method: 'POST', headers: { 'x-goog-api-key': ENV.GEMINI_API_KEY, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      contents: [{ role: 'user', parts: [{ text: 'You are BioBot, a friendly robot lab assistant for school students. Read the following Kazakh text aloud in Kazakh with native Kazakh pronunciation: clear, even, medium pace, friendly and neutral tone:\n' + text }] }],
      generationConfig: { responseModalities: ['AUDIO'], speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: ENV.GEMINI_TTS_VOICE || 'Charon' } } } }
    })
  }, ms);
  if (!r.ok) throw Object.assign(new Error('gemini tts'), { status: r.status, detail: (await r.text().catch(() => '')).slice(0, 300) });
  const d = await r.json();
  /* Gemini дыбысты бірнеше бөлікке бөліп қайтаруы мүмкін — БАРЛЫҒЫН біріктіреміз (бұрын тек біріншісі алынатын) */
  const parts = (d.candidates || []).flatMap(c => c.content?.parts || []).filter(p => p.inlineData?.data);
  if (!parts.length) throw Object.assign(new Error('gemini tts empty'), { status: 502, detail: 'finish=' + (d.candidates?.[0]?.finishReason || '?') });
  const rate = +(/rate=(\d+)/.exec(parts[0].inlineData.mimeType || '')?.[1] || 24000);
  const pcms = parts.map(p => b64(p.inlineData.data)), total = pcms.reduce((n, a) => n + a.length, 0), all = new Uint8Array(total);
  let off = 0; for (const a of pcms) { all.set(a, off); off += a.length; }
  const out = wav(all, rate); out.parts = parts.length; out.finish = d.candidates?.[0]?.finishReason; return out;
}

export async function GET(req) {
  if (!originOk(req)) return new Response('forbidden', { status: 403 });
  const text = (new URL(req.url).searchParams.get('text') || '').trim().slice(0, 400);
  if (!text) return new Response('empty', { status: 400 });
  if (await rateLimited(req, 'speak')) return new Response('rate_limited', { status: 429, headers: { 'Retry-After': '30', 'Cache-Control': 'no-store' } });
  if (ENV.AZURE_SPEECH_KEY && ENV.AZURE_SPEECH_REGION) { try { return await azure(text); } catch (e) { console.error('[tts] azure', e.status); } }
  if (ENV.GEMINI_API_KEY) {
    try { return new Response(await geminiTTS(text, EDGE || VERCEL || CF ? 30000 : 9200), { headers: { 'Content-Type': 'audio/wav', ...CACHE } }); }
    catch (e) { console.error('[tts] gemini', e.status, e.detail || ''); return new Response('tts error', { status: e.status === 429 ? 429 : 502 }); }
  }
  return new Response('tts not configured', { status: 503 });
}
