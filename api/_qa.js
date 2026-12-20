/* «Ақылды жауап базасы» — 2-деңгей: Upstash-тағы «Сұрақ → Жауап» кэші.
   Сұрақ қалыпқа келтіріледі: кіші әріп, тыныс белгісіз, қосымшалар түбірге дейін қысқарады (алғашқы 5 әріп),
   көмекші сөздер алынып тасталады, ал сұрақтың мәні (неге/қалай/қайда/не…) жеке белгімен сақталады.
   Ұқсас сұрақтар (сөз тәртібі, жалғау, «деген не / дегеніміз не» т.б.) бір жауапты табады. */
const STOP = new Set(('мен сен ол біз сіз олар маған саған оған бізге бар жоқ және мен де да та те ма ме ба бе па пе ше ғой қой ше екен еді ғана тек '
  + 'жайлы туралы айтшы айтып айт түсіндірші түсіндір түсіндіріп түсіндіріңіз беріңізші берші бер шы ші шы ия иә жоқ рахмет сәлем бетін бет '
  + 'маған берші керек болады болып бола бол деп деген дегеніміз дегенді дейміз дейді деседі ше өтінем өтінемін қысқаша қысқа толық мағынасы мәні '
  + 'білгім келеді келед білу білесің білесіз сұрақ сұрағым осы бұл сол ол оның мұның').split(/\s+/));
const INTENT = [
  [/(неге|не үшін|себебі|себеп|неліктен)/, '#why'],
  [/(қалай|қандай жолмен)/, '#how'],
  [/(қайда|қай жерде)/, '#where'],
  [/(қашан)/, '#when'],
  [/(айырмашылы|айырмашыл|ерекшелі|салыстыр|ұқсастығ)/, '#diff'],
  [/(мысал)/, '#ex'],
  [/(қандай|қай)/, '#which'],
  [/(деген не|дегеніміз не|дегеніміз|деген|(^|\s)не(\s|$)|нені|нелер|неде)/, '#what'],
];
const FOLLOW = /(^|\s)(ол|оның|оны|оған|бұл|бұның|мұны|мұның|сол|соның|тағы|ал\s|сонда|жаңағы|жоғарыдағы|алдыңғы|толығырақ|түсінбедім|қайтала)(\s|$)/;

export function norm(s) {
  return String(s || '').toLowerCase().replace(/ё/g, 'е').replace(/[«»"'“”„`.,!?…:;()\[\]{}\-–—\/\\*_~#№%+=<>|]/g, ' ').replace(/\s+/g, ' ').trim();
}
export function stem(w) { return w.length > 5 ? w.slice(0, 5) : w; }
/* сұрақтың «саусақ ізі»: мән белгісі + түбірлер */
export function keyOf(q) {
  const n = norm(q);
  let intent = '';
  for (const [re, tag] of INTENT) if (re.test(n)) { intent = tag; break; }
  const words = n.split(' ').filter(w => w.length >= 3 && !STOP.has(w) && !/^(неге|қалай|қайда|қашан|қандай|деген|дегеніміз|себебі|неліктен|мысал|айырмашылығы|айырмашылық|қай|жерде|неде|келтірші|келтір|келтіріңіз)$/.test(w));
  const toks = [...new Set(words.map(stem))].sort();
  return { intent, toks, n };
}
/* Тек өз алдына тұрған сұрақ қана кэшке түседі («ол неге?», «тағы мысал» сияқты жалғасулар — жоқ) */
export function standalone(q) {
  const n = norm(q); if (n.length < 6 || n.length > 300) return false;
  if (FOLLOW.test(' ' + n + ' ')) return false;
  const k = keyOf(q);
  return k.toks.length >= 2 || (k.toks.length >= 1 && !!k.intent);
}
export function sig(k) { return (k.intent || '#') + '|' + k.toks.join(' '); }
export function similar(a, b) {
  if (a.intent !== b.intent) return 0;
  const A = new Set(a.toks), B = new Set(b.toks); let inter = 0;
  A.forEach(x => { if (B.has(x)) inter++; });
  const uni = A.size + B.size - inter; return uni ? inter / uni : 0;
}
export function parseSig(s) { const [intent, t] = String(s).split('|'); return { intent: intent === '#' ? '' : intent, toks: t ? t.split(' ') : [] }; }
export async function sha(s) { const h = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)); return [...new Uint8Array(h)].map(x => x.toString(16).padStart(2, '0')).join('').slice(0, 32); }
export const safeTopic = t => String(t || 'x').replace(/[^\w-]/g, '').slice(0, 40) || 'x';
