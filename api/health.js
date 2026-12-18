/* Қай сервистер бапталғанын бетке хабарлайды (кілттердің өзін ешқашан қайтармайды). */
import { json } from './_util.js';
export async function GET() {
  const e = process.env;
  return json({
    ai: !!e.ANTHROPIC_API_KEY,
    tts: !!(e.AZURE_SPEECH_KEY && e.AZURE_SPEECH_REGION),
    journal: !!((e.UPSTASH_REDIS_REST_URL || e.KV_REST_API_URL) && (e.UPSTASH_REDIS_REST_TOKEN || e.KV_REST_API_TOKEN) && e.TEACHER_PIN)
  });
}
