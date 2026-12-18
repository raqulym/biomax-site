/* Зерек AI: Claude API (Anthropic Messages API). Кілт тек серверде, ENV айнымалысында сақталады. */
import { json, originOk } from './_util.js';

export async function POST(req) {
  if (!originOk(req)) return json({ error: 'forbidden' }, 403);
  const key = process.env.ANTHROPIC_API_KEY;
  if (!key) return json({ error: 'no_key' }, 503);
  let body;
  try { body = await req.json(); } catch { return json({ error: 'bad_json' }, 400); }
  const msgs = (Array.isArray(body.messages) ? body.messages : []).slice(-20).map(m => ({
    role: m.role === 'assistant' ? 'assistant' : 'user',
    content: String(m.content ?? '').slice(0, 8000)
  })).filter(m => m.content);
  if (!msgs.length || msgs[msgs.length - 1].role !== 'user') return json({ error: 'bad_messages' }, 400);

  const r = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: { 'x-api-key': key, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
    body: JSON.stringify({
      model: process.env.ANTHROPIC_MODEL || 'claude-sonnet-4-20250514',
      max_tokens: body.json ? 2000 : 800,
      messages: msgs,
      ...(body.json ? { system: 'Жауапты тек жарамды JSON түрінде бер. Басқа мәтін, түсініктеме немесе ``` белгісін жазба.' } : {})
    })
  });
  if (r.status === 429) return json({ error: 'rate_limited' }, 429);
  if (!r.ok) return json({ error: 'upstream', status: r.status }, 502);
  const d = await r.json();
  const text = (d.content || []).filter(c => c.type === 'text').map(c => c.text).join('');
  return json({ text });
}
