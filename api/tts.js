/* Таза қазақша нейро-дауыс: Azure Speech (kk-KZ-DauletNeural / kk-KZ-AigerimNeural). MP3 қайтарады. */
import { originOk } from './_util.js';

const esc = s => s.replace(/[<>&'"]/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', "'": '&apos;', '"': '&quot;' }[c]));

export async function GET(req) {
  if (!originOk(req)) return new Response('forbidden', { status: 403 });
  const key = process.env.AZURE_SPEECH_KEY, region = process.env.AZURE_SPEECH_REGION;
  if (!key || !region) return new Response('tts not configured', { status: 503 });
  const text = (new URL(req.url).searchParams.get('text') || '').trim().slice(0, 300);
  if (!text) return new Response('empty', { status: 400 });
  const voice = process.env.AZURE_TTS_VOICE || 'kk-KZ-DauletNeural';
  const ssml = `<speak version="1.0" xmlns="http://www.w3.org/2001/10/synthesis" xml:lang="kk-KZ"><voice name="${voice}"><prosody rate="-4%">${esc(text)}</prosody></voice></speak>`;
  const r = await fetch(`https://${region}.tts.speech.microsoft.com/cognitiveservices/v1`, {
    method: 'POST',
    headers: {
      'Ocp-Apim-Subscription-Key': key,
      'Content-Type': 'application/ssml+xml',
      'X-Microsoft-OutputFormat': 'audio-24khz-48kbitrate-mono-mp3',
      'User-Agent': 'biomax-ai'
    },
    body: ssml
  });
  if (!r.ok) return new Response('tts error', { status: 502 });
  return new Response(r.body, { headers: { 'Content-Type': 'audio/mpeg', 'Cache-Control': 'public, max-age=86400, s-maxage=2592000' } });
}
