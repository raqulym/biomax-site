/* Қай сервистер бапталғанын бетке хабарлайды. Кілттердің өзін ешқашан қайтармайды — тек жоқ айнымалылардың АТАУЫН. */
import { json, ENV } from './_util.js';
export async function GET() {
  const e = ENV;
  const url = e.UPSTASH_REDIS_REST_URL || e.KV_REST_API_URL || '';
  const token = e.UPSTASH_REDIS_REST_TOKEN || e.KV_REST_API_TOKEN || '';
  const missing = [];
  if (!e.ANTHROPIC_API_KEY && !e.GEMINI_API_KEY) missing.push('ANTHROPIC_API_KEY немесе GEMINI_API_KEY');
  if (!url) missing.push('UPSTASH_REDIS_REST_URL');
  if (!token) missing.push('UPSTASH_REDIS_REST_TOKEN');
  if (!e.TEACHER_PIN) missing.push('TEACHER_PIN');
  const warn = [];
  if (url && !/^https:\/\//.test(url)) warn.push('UPSTASH_REDIS_REST_URL https:// деп басталуы керек (redis:// емес — Upstash-тағы «REST API» бөлімінен алыңыз)');
  const journal = !!(url && token && e.TEACHER_PIN && /^https:\/\//.test(url));
  let journalLive = null;
  if (journal) {
    try {
      const r = await fetch(url, { method: 'POST', headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' }, body: '["PING"]' });
      journalLive = r.ok;
      if (!r.ok) warn.push('Upstash жауап бермеді (' + r.status + '): URL мен TOKEN бір базадан алынғанын тексеріңіз');
    } catch { journalLive = false; warn.push('Upstash-қа қосылу мүмкін болмады'); }
  }
  return json({
    ai: !!(e.ANTHROPIC_API_KEY || e.GEMINI_API_KEY),
    provider: (e.AI_PROVIDER || (e.ANTHROPIC_API_KEY ? 'anthropic' : e.GEMINI_API_KEY ? 'gemini' : 'none')).toLowerCase(),
    tts: !!((e.AZURE_SPEECH_KEY && e.AZURE_SPEECH_REGION) || (e.GEMINI_API_KEY && e.GEMINI_TTS !== 'off')),
    tts_engine: e.AZURE_SPEECH_KEY && e.AZURE_SPEECH_REGION ? 'azure' : e.GEMINI_API_KEY ? 'gemini' : 'none',
    stt: !!e.GEMINI_API_KEY,
    journal: journal && journalLive !== false,
    missing, warn
  });
}
