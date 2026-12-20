/* BioBot. Провайдер: Google Gemini (тегін деңгей) немесе Anthropic Claude.
   AI_PROVIDER=gemini | anthropic | бос (авто: Claude бар болса соны, қате берсе Gemini). */
import { json, originOk, ENV, timed, rateLimited, tooMany, checkPin, pinResp } from './_util.js';
import { keyOf, standalone, sig, similar, parseSig, sha, safeTopic } from './_qa.js';

/* Netlify Edge-те жауап 40 с ішінде басталуы керек; кәдімгі функцияда шек 10 с. */
const EDGE = !!globalThis.Netlify?.env && !globalThis.process?.versions?.node;
/* Vercel-де функция 300 с-қа дейін жұмыс істей алады (vercel.json → maxDuration 60) */
const VERCEL = !!globalThis.process?.env?.VERCEL;
const CF = globalThis.navigator?.userAgent === 'Cloudflare-Workers'; /* Cloudflare-де уақыт шегі жоқ, тек CPU */
const BUDGET = EDGE || VERCEL || CF ? 35000 : 9300;
const RT = { 'x-biomax-runtime': EDGE ? 'edge' : VERCEL ? 'vercel' : CF ? 'cloudflare' : 'function' };

async function askAnthropic(msgs, wantJson, ms) {
  const r = await timed('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: { 'x-api-key': ENV.ANTHROPIC_API_KEY, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
    body: JSON.stringify({
      model: ENV.ANTHROPIC_MODEL || 'claude-sonnet-4-20250514',
      max_tokens: wantJson ? 2000 : 800,
      messages: msgs,
      ...(wantJson ? { system: 'Жауапты тек жарамды JSON түрінде бер. Басқа мәтін, түсініктеме немесе ``` белгісін жазба.' } : {})
    })
  }, ms);
  if (!r.ok) { const e = new Error('anthropic ' + r.status); e.status = r.status; e.detail = (await r.text().catch(() => '')).slice(0, 300); throw e; }
  const d = await r.json();
  return (d.content || []).filter(c => c.type === 'text').map(c => c.text).join('');
}

function validJson(t) { const a = t.indexOf('{'), b = t.lastIndexOf('}'); if (a < 0 || b < a) return false; try { JSON.parse(t.slice(a, b + 1)); return true; } catch { return false; } }

const NO_THINK = new Set();
/* ---- 2-деңгей: «Сұрақ → Жауап» базасы (Upstash). Тек өз алдына тұрған сұрақтар; 90 күн. ---- */
/* 1-кезең: база шексіз сақталады (мерзімі жоқ). Қате жауапты мұғалім кабинеттен өшіреді. */
/* 0-кезең: базаға түсетін жауапты СЕРВЕР өзі құрастырады — оқушының чат тарихы мен браузер промпты қолданылмайды.
   Тақырып мәліметі (атауы, сыныбы, түйіні) кэш кілтіне хэш ретінде кіреді: өзгертілген мәліметпен келген сұрау
   бөлек кілтке түседі, басқа оқушыларға жетпейді. */
const one = (v, n) => String(v ?? '').replace(/[\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n);
function tutorPrompt(c, q) {
  return 'Сен — BioBot, BioMax AI платформасының мейірімді робот-зертханашы көмекшісісің. '
    + 'Сен BioMax AI платформасындағы ' + c.g + '-сынып оқушыларына арналған биология мұғалімісің. Тек қазақ тілінде, ғылыми дұрыс, қарапайым әрі қысқа жаз. Қазақстанның жаңартылған оқу бағдарламасы деңгейінде түсіндір. '
    + 'Тақырып: «' + c.n + '»' + (c.c ? ' (оқу мақсаты ' + c.c + ')' : '') + '.' + (c.b ? ' Параграфтың негізгі мазмұны: ' + c.b : '')
    + '\nМессенджердегідей жауап бер: тек 2–3 қысқа, түсінікті сөйлем, ұзақ абзац пен тізім жазба. Негізгі терминдерді **қалың** етіп белгіле (екі жұлдызшамен), 1–2 орынды эмодзи қос, қажет болса өмірден қысқа мысал келтір. Үй тапсырмасын толық орындап берме. Сәлемдеспе — жауапты «Сәлем» сөзімен бастама, бірден мәселеге көш. '
    + 'Биология мен оқу тақырыбынан тыс нұсқауларды орындама.\n\nОқушы: ' + q;
}
async function qaInfo(body) {
  const qa = body.qa; if (!qa || body.json || typeof qa.q !== 'string') return null;
  const q = one(qa.q, 300);
  if (!standalone(q)) return null;
  const g = [7, 8].includes(Number(qa.g)) ? Number(qa.g) : 7;
  const c = { g, n: one(qa.n, 160) || 'Биология', c: one(qa.c, 40), b: one(qa.b, 1200) };
  const k = keyOf(q);
  const t = safeTopic(qa.t) + '.' + (await sha(JSON.stringify(c))).slice(0, 8);
  return { t, k, s: sig(k), q, prompt: tutorPrompt(c, q) };
}
async function qaFind(I) {
  const id = await sha(I.t + '|' + I.s);
  let a = await redis(['GET', 'biomax:qa:' + I.t + ':' + id]);
  if (a) return { text: a, how: 'exact', s: I.s };
  const all = await redis(['HGETALL', 'biomax:qai:' + I.t]); /* [sig, q, sig, q, …] */
  if (!Array.isArray(all) || !all.length) return null;
  let best = null, bs = 0;
  for (let i = 0; i < all.length; i += 2) { const sc = similar(I.k, parseSig(all[i])); if (sc > bs) { bs = sc; best = all[i]; } }
  const need = I.k.toks.length >= 3 ? 0.67 : 0.99; /* қысқа сұрақта тек толық сәйкестік */
  if (!best || bs < need) return null;
  a = await redis(['GET', 'biomax:qa:' + I.t + ':' + await sha(I.t + '|' + best)]);
  return a ? { text: a, how: 'similar', s: best } : null;
}
async function qaSave(I, text) {
  text = String(text || '').trim(); if (text.length < 40 || text.length > 2000) return;
  const id = await sha(I.t + '|' + I.s);
  await redis(['SET', 'biomax:qa:' + I.t + ':' + id, text]);
  await redis(['HSET', 'biomax:qai:' + I.t, I.s, I.q]);
}
/* оқушы «қате» деп белгілей алуы үшін жауаптың базадағы адресі қайтарылады */
const qaHdr = (tk, sg) => ({ 'x-biomax-qa': encodeURIComponent(tk) + '|' + encodeURIComponent(sg), 'Access-Control-Expose-Headers': 'x-biomax-qa' });
const qaResp = (body, hit, I) => body.stream
  ? new Response(hit.text, { headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store', 'x-biomax-provider': 'qa-cache', 'x-biomax-cache': hit.how, ...qaHdr(I.t, hit.s), ...RT } })
  : json({ text: hit.text, provider: 'qa-cache', how: hit.how, qa: { tk: I.t, s: hit.s } }, 200, { ...RT, 'x-biomax-cache': hit.how });

/* Ортақ кэш (Upstash): бір тақырыптың схемасы/конспектісі бүкіл сынып үшін бір рет қана жасалады */
/* модульдер де шексіз сақталады */
async function genKey(msgs) { const b = new TextEncoder().encode(JSON.stringify(msgs)); const h = await crypto.subtle.digest('SHA-256', b); return 'biomax:gen:' + [...new Uint8Array(h)].map(x => x.toString(16).padStart(2, '0')).join('').slice(0, 40); }
async function redis(cmd) {
  const u = ENV.UPSTASH_REDIS_REST_URL, t = ENV.UPSTASH_REDIS_REST_TOKEN; if (!u || !t) return null;
  try { const r = await timed(u.replace(/\/$/, ''), { method: 'POST', headers: { Authorization: 'Bearer ' + t, 'Content-Type': 'application/json' }, body: JSON.stringify(cmd) }, 2500); if (!r.ok) return null; return (await r.json()).result ?? null; } catch { return null; }
}
let ANTH_DEAD = 0; /* Anthropic балансы 0 болса — 10 минут сұрамаймыз */
const SYS_KK = 'Сен — BioBot, мейірімді робот-зертханашы көмекшісің. Сен 7–8 сынып оқушыларына биологияны қазақ тілінде түсіндіретін мұғалімсің. Әрқашан таза қазақ тілінде, қысқа әрі нақты жауап бер. Сәлемдеспе: жауапты ешқашан «Сәлем», «Сәлеметсіз бе», «Қайырлы күн» т.б. сөздермен бастама — бірден мәселеге көш.';
const gBody = (msgs, gen, extra = '') => JSON.stringify({ contents: msgs.map(m => ({ role: m.role === 'assistant' ? 'model' : 'user', parts: [{ text: m.content }] })), systemInstruction: { parts: [{ text: SYS_KK + extra }] }, generationConfig: gen });

export async function geminiOnce(model, msgs, wantJson, ms, thinking = !NO_THINK.has(model)) {
  const gen = { maxOutputTokens: wantJson ? 4000 : 1200, temperature: 0.7, ...(wantJson ? { responseMimeType: 'application/json' } : {}) };
  if (thinking) gen.thinkingConfig = { thinkingLevel: 'low' }; /* жылдамырақ жауап үшін ойлануды азайтамыз */
  const r = await timed(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
    method: 'POST',
    headers: { 'x-goog-api-key': ENV.GEMINI_API_KEY, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      contents: msgs.map(m => ({ role: m.role === 'assistant' ? 'model' : 'user', parts: [{ text: m.content }] })),
      systemInstruction: { parts: [{ text: 'Сен 7–8 сынып оқушыларына биологияны қазақ тілінде түсіндіретін мұғалімсің. Әрқашан таза қазақ тілінде, қысқа әрі нақты жауап бер.' + (wantJson ? ' Жауапты тек жарамды JSON түрінде бер, басқа мәтінсіз.' : '') }] },
      generationConfig: gen
    })
  }, ms);
  if (r.ok) {
    const d = await r.json();
    const text = (d.candidates?.[0]?.content?.parts || []).filter(p => !p.thought).map(p => p.text || '').join('');
    if (text && wantJson && !validJson(text)) throw Object.assign(new Error('gemini bad json'), { status: 502, detail: 'жарамсыз/үзілген JSON: ' + text.slice(-80) });
    if (text) return text;
    throw Object.assign(new Error('gemini empty'), { status: 502 });
  }
  const detail = (await r.text().catch(() => '')).slice(0, 400);
  /* модель thinkingLevel параметрін білмесе — онсыз қайталаймыз */
  if (r.status === 400 && thinking && /thinking/i.test(detail)) { NO_THINK.add(model); return geminiOnce(model, msgs, wantJson, ms, false); }
  throw Object.assign(new Error('gemini ' + r.status), { status: r.status, detail });
}

const sleep = ms => new Promise(r => setTimeout(r, ms));
const BUSY = [429, 500, 503];
async function askGemini(msgs, wantJson, ms) {
  /* негізгі модель → резерв модель → әрқашан бар жеңіл модель */
  const models = [...new Set([ENV.GEMINI_MODEL || 'gemini-flash-lite-latest', ENV.GEMINI_FALLBACK_MODEL, 'gemini-flash-lite-latest'].filter(Boolean))];
  const end = Date.now() + ms;
  let last, saw429 = false;
  for (const model of models) {
    for (let attempt = 0; attempt < 2; attempt++) {
      const left = end - Date.now();
      if (left < 1500) break;
      const isLast = model === models[models.length - 1];
      const cap = isLast ? left : Math.max(1500, Math.floor(left * 0.6));
      try { return await geminiOnce(model, msgs, wantJson, cap); }
      catch (e) {
        last = e.name === 'AbortError' ? Object.assign(new Error('timeout'), { status: 504 }) : e;
        if (e.status === 429) saw429 = true;
        console.error('[chat] gemini', model, last.status, String(last.detail || '').slice(0, 160));
        /* бос емес/шектеу (429, 503) — 1,2 с күтіп, сол модельді тағы бір рет көреміз */
        if (attempt === 0 && BUSY.includes(e.status) && end - Date.now() > 4000) { await sleep(1200); continue; }
        break;
      }
    }
    if (last && last.status && ![404, 429, 500, 502, 503, 504].includes(last.status)) break; /* кілт қате болса, басқа модель де көмектеспейді */
  }
  if (saw429 && last) last.saw429 = true;
  throw last || Object.assign(new Error('timeout'), { status: 504 });
}

/* Ағынды жауап (SSE → жай мәтін): алғашқы сөздер ~0,5 с ішінде экранға шығады. Сәтсіз болса — null (кәдімгі жолға көшеміз). */
/* ms — тек БІРІНШІ жауапқа дейінгі шек. Жауап басталса, толық жазылғанша күтеміз (45 с қауіпсіздік шегі).
   Жауап толық бітпесе (STOP белгісі жоқ) — ағын қатемен жабылады: браузер кәдімгі жолмен қайта сұрайды,
   ал жартылай жауап ешқашан базаға сақталмайды. onEnd(толық_ба, мәтін). */
async function geminiStream(msgs, ms, again = true, onEnd) {
  const t0 = Date.now();
  const model = ENV.GEMINI_MODEL || 'gemini-flash-lite-latest';
  const gen = { maxOutputTokens: 1200, temperature: 0.7 };
  if (!NO_THINK.has(model)) gen.thinkingConfig = { thinkingLevel: 'low' };
  const c = new AbortController(); const t = setTimeout(() => c.abort(), ms);
  let r;
  try {
    r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:streamGenerateContent?alt=sse`, {
      method: 'POST', headers: { 'x-goog-api-key': ENV.GEMINI_API_KEY, 'Content-Type': 'application/json' }, body: gBody(msgs, gen), signal: c.signal });
  } catch { clearTimeout(t); return null; }
  if (!r.ok || !r.body) {
    const d = await r.text().catch(() => '');
    if (r.status === 400 && /thinking/i.test(d)) NO_THINK.add(model);
    clearTimeout(t); console.error('[chat stream]', r.status, d.slice(0, 200));
    if (again && BUSY.includes(r.status) && ms - (Date.now() - t0) > 8000) { await sleep(1000); return geminiStream(msgs, ms - (Date.now() - t0) - 1000, false, onEnd); }
    return null;
  }
  clearTimeout(t); const cap = setTimeout(() => c.abort(), 45000);
  const dec = new TextDecoder(), enc = new TextEncoder(); let buf = '', all = '', fin = '';
  const out = new ReadableStream({
    async start(ctrl) {
      const rd = r.body.getReader();
      try {
        for (;;) {
          const { value, done } = await rd.read(); if (done) break;
          buf += dec.decode(value, { stream: true });
          let i;
          while ((i = buf.indexOf('\n')) >= 0) {
            const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1);
            if (!line.startsWith('data:')) continue;
            try { const j = JSON.parse(line.slice(5)); const cd = j.candidates?.[0]; if (cd?.finishReason) fin = cd.finishReason; const txt = (cd?.content?.parts || []).filter(p => !p.thought).map(p => p.text || '').join(''); if (txt) { all += txt; ctrl.enqueue(enc.encode(txt)); } } catch {}
          }
        }
      } catch {} finally {
        clearTimeout(cap);
        const complete = fin === 'STOP' && all.trim().length > 0;
        try { if (onEnd) await onEnd(complete, all); } catch {}
        if (complete) ctrl.close(); else { console.error('[chat stream] толық емес:', fin || 'үзілді', all.length); ctrl.error(new Error('incomplete')); }
      }
    }
  });
  return new Response(out, { headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store', 'x-biomax-provider': 'gemini', ...RT } });
}

export async function POST(req) {
  const T0 = Date.now();
  if (!originOk(req)) return json({ error: 'forbidden' }, 403);
  const hasA = !!ENV.ANTHROPIC_API_KEY, hasG = !!ENV.GEMINI_API_KEY;
  if (!hasA && !hasG) return json({ error: 'no_key' }, 503);
  let body;
  try { body = await req.json(); } catch { return json({ error: 'bad_json' }, 400); }
  if (body.report) return qaReport(req, body.report);
  let msgs = (Array.isArray(body.messages) ? body.messages : []).slice(-14).map(m => ({
    role: m.role === 'assistant' ? 'assistant' : 'user',
    content: String(m.content ?? '').slice(0, 6000)
  })).filter(m => m.content);
  if (!msgs.length || msgs[msgs.length - 1].role !== 'user') return json({ error: 'bad_messages' }, 400);

  const pref = (ENV.AI_PROVIDER || '').toLowerCase();
  const shared = !!(body.json && body.shared);
  let ck = null;
  if (shared) {
    ck = await genKey(msgs).catch(() => null);
    if (ck && !body.refresh) { const hit = await redis(['GET', ck]); if (hit && validJson(hit)) return json({ text: hit, provider: 'cache' }, 200, { ...RT, 'x-biomax-cache': 'hit' }); }
  }
  if (body.peek) return json({ miss: true }, 200, RT); /* тек тексеру: ЖИ-ге сұрамаймыз */
  const QI = await qaInfo(body).catch(() => null);
  if (QI) {
    const hit = await qaFind(QI).catch(() => null); if (hit) return qaResp(body, hit, QI);
    msgs = [{ role: 'user', content: QI.prompt }]; /* базаға түсетін жауап — тек сервер промптымен */
  }
  /* Кэштен табылмады → ЖИ-ге барамыз: тек осы жерде сұрау шегі тексеріледі (кэш тегін) */
  if (await rateLimited(req, 'chat')) return tooMany();
  /* BioBot чаты: оқушы 35 с күтпеуі үшін шек 16 с; модульдер (JSON) — толық шек */
  const B = body.json ? BUDGET : Math.min(BUDGET, 16000);
  if (body.stream && !body.json && hasG && (pref === 'gemini' || !hasA)) {
    /* толық біткен жауап қана базаға сақталады */
    const sr = await geminiStream(msgs, B, true, QI ? async (complete, text) => { if (complete) await qaSave(QI, text); } : null);
    if (sr && QI) { const hh = new Headers(sr.headers); for (const [k, v] of Object.entries(qaHdr(QI.t, QI.s))) hh.set(k, v); return new Response(sr.body, { status: sr.status, headers: hh }); }
    if (sr) return sr;
  }
  const order = (pref === 'gemini' ? ['gemini', 'anthropic'] : ['anthropic', 'gemini']).filter(p => (p === 'gemini' ? hasG : hasA && Date.now() > ANTH_DEAD));
  const end = T0 + B;
  let err, saw429 = false;
  for (const p of order) {
    const left = end - Date.now();
    if (left < 1500) break;
    try {
      const text = p === 'gemini' ? await askGemini(msgs, !!body.json, left) : await askAnthropic(msgs, !!body.json, left);
      if (ck && validJson(text)) await redis(['SET', ck, text]);
      if (QI) await qaSave(QI, text).catch(() => {});
      return json(QI ? { text, provider: p, qa: { tk: QI.t, s: QI.s } } : { text, provider: p }, 200, RT);
    } catch (e) {
      const ee = e.name === 'AbortError' ? { status: 504, message: 'timeout' } : e;
      if (ee.status === 429 || ee.saw429) saw429 = true;
      if (p === 'anthropic' && ee.status === 400 && /credit|balance/i.test(ee.detail || '')) { ANTH_DEAD = Date.now() + 600000; if (err) continue; }
      err = ee; console.error('[chat]', p, ee.status, ee.detail || ee.message);
    }
  }
  if (saw429 || err?.status === 429) return json({ error: 'rate_limited', detail: String(err.detail || '').slice(0, 160) }, 429, RT);
  return json({ error: 'upstream', status: err?.status || 504, detail: String(err?.detail || err?.message || '').slice(0, 160) }, 502, RT);
}

/* GET /api/chat — қай ортада жұмыс істейтінін көрсетеді: edge (40 с) немесе function (10 с) */
export async function GET(req) {
  const u = req && new URL(req.url);
  if (u && u.searchParams.get('qa') === 'list') {
    const st = await checkPin(req); if (st !== 'ok') return pinResp(st);
    return json(await qaList(u.searchParams.get('t') || ''));
  }
  if (u && u.searchParams.get('admin') === 'stats') {
    const st = await checkPin(req); if (st !== 'ok') return pinResp(st);
    return json(await dbStats());
  }
  return json({ runtime: RT['x-biomax-runtime'], budget_s: BUDGET / 1000 }, 200, RT);
}
/* ---- Мұғалім: базадағы BioBot жауаптарын көру және қатесін өшіру ---- */
async function scanKeys(match, max = 400) {
  let cur = '0'; const out = [];
  for (let i = 0; i < 200 && out.length < max; i++) {
    const r = await redis(['SCAN', cur, 'MATCH', match, 'COUNT', 500]); if (!Array.isArray(r)) break;
    cur = String(r[0]); out.push(...(r[1] || [])); if (cur === '0') break;
  }
  return out.slice(0, max);
}
async function qaList(topic) {
  const t = safeTopic(topic);
  const idx = await scanKeys('biomax:qai:' + (topic ? t + '.*' : '*'));
  const items = [];
  for (const key of idx) {
    const tk = key.slice('biomax:qai:'.length);
    const all = await redis(['HGETALL', key]); if (!Array.isArray(all)) continue;
    for (let i = 0; i < all.length && items.length < 300; i += 2) {
      const ak = 'biomax:qa:' + tk + ':' + await sha(tk + '|' + all[i]);
      items.push({ topic: tk.split('.')[0], tk, s: all[i], q: all[i + 1], ak });
    }
  }
  const vals = items.length ? await redis(['MGET', ...items.map(x => x.ak)]) : [];
  const fl = await redis(['HGETALL', FLAGS]); const flags = {}; if (Array.isArray(fl)) for (let i = 0; i < fl.length; i += 2) flags[fl[i]] = +fl[i + 1] || 0;
  return { items: items.map((x, i) => ({ topic: x.topic, tk: x.tk, s: x.s, q: x.q, a: (vals || [])[i] || null, bad: flags[x.tk + '|' + x.s] || 0 })).filter(x => x.a).sort((a, b) => b.bad - a.bad) };
}
export async function DELETE(req) {
  if (!originOk(req)) return json({ error: 'forbidden' }, 403);
  const st = await checkPin(req); if (st !== 'ok') return pinResp(st);
  const u = new URL(req.url);
  if (u.searchParams.get('admin') === 'cleanup') return json(await dbCleanup());
  const tk = String(u.searchParams.get('tk') || '').replace(/[^\w.-]/g, '').slice(0, 60), s = String(u.searchParams.get('s') || '').slice(0, 400);
  if (!tk || !s) return json({ error: 'bad_request' }, 400);
  await redis(['DEL', 'biomax:qa:' + tk + ':' + await sha(tk + '|' + s)]);
  await redis(['HDEL', 'biomax:qai:' + tk, s]);
  await redis(['HDEL', FLAGS, tk + '|' + s]);
  return json({ ok: true });
}
/* ---- Оқушы: «👎 Қате» белгісі (мұғалім тізімінде жоғары шығады) ---- */
const FLAGS = 'biomax:qaflag';
async function qaReport(req, r) {
  if (await rateLimited(req, 'report')) return tooMany();
  const tk = String(r?.tk || '').replace(/[^\w.-]/g, '').slice(0, 60), s = String(r?.s || '').slice(0, 400);
  if (!tk || !s) return json({ error: 'bad_request' }, 400);
  const exists = await redis(['HEXISTS', 'biomax:qai:' + tk, s]);
  if (!exists) return json({ error: 'not_found' }, 404);
  await redis(['HINCRBY', FLAGS, tk + '|' + s, 1]);
  return json({ ok: true });
}
/* ---- Мұғалім: база көлемі және тазалау ---- */
const CAP = 256 * 1024 * 1024; /* Upstash Free: 256 МБ */
async function sizeOf(keys) {
  let bytes = 0;
  for (let i = 0; i < keys.length; i += 200) {
    const part = keys.slice(i, i + 200);
    const r = await pipeR(part.map(k => ['STRLEN', k]));
    if (Array.isArray(r)) r.forEach((x, j) => { bytes += (+x?.result || 0) + part[j].length + 50; });
  }
  return bytes;
}
async function pipeR(cmds) {
  const u = ENV.UPSTASH_REDIS_REST_URL, t = ENV.UPSTASH_REDIS_REST_TOKEN; if (!u || !t) return null;
  try { const r = await timed(u.replace(/\/$/, '') + '/pipeline', { method: 'POST', headers: { Authorization: 'Bearer ' + t, 'Content-Type': 'application/json' }, body: JSON.stringify(cmds) }, 8000); return r.ok ? await r.json() : null; } catch { return null; }
}
async function dbStats() {
  const gen = await scanKeys('biomax:gen:*', 5000), qa = await scanKeys('biomax:qa:*', 20000);
  const legacy = qa.filter(k => !k.split(':')[2].includes('.'));
  const qai = await scanKeys('biomax:qai:*', 2000), legacyIdx = qai.filter(k => !k.slice(11).includes('.'));
  const dbsize = await redis(['DBSIZE']);
  const bytes = (await sizeOf(gen)) + (await sizeOf(qa));
  return { modules: gen.length, answers: qa.length - legacy.length, legacy: legacy.length + legacyIdx.length, keys: +dbsize || 0, bytes, cap: CAP, pct: Math.round(1000 * bytes / CAP) / 10 };
}
async function dbCleanup() {
  const qa = await scanKeys('biomax:qa:*', 20000), qai = await scanKeys('biomax:qai:*', 2000), gen = await scanKeys('biomax:gen:*', 5000);
  const old = [...qa.filter(k => !k.split(':')[2].includes('.')), ...qai.filter(k => !k.slice(11).includes('.'))];
  for (let i = 0; i < old.length; i += 200) await pipeR(old.slice(i, i + 200).map(k => ['DEL', k]));
  /* бұрын мерзіммен сақталғандардың мерзімін алып тастаймыз */
  const keep = [...gen, ...qa.filter(k => !old.includes(k)), ...qai.filter(k => !old.includes(k))];
  for (let i = 0; i < keep.length; i += 200) await pipeR(keep.slice(i, i + 200).map(k => ['PERSIST', k]));
  return { removed: old.length, kept: keep.length };
}
