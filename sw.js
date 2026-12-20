/* BioMax AI — service worker (PWA).
   • Бет (HTML): алдымен желіден — жаңа нұсқа бірден көрінеді; желі жоқ болса — сақталған нұсқа.
   • assets/ (скрипт, шрифт, иконка) және 3D кітапханасы: кэштен бірден, фонда жаңартылады.
   • /api/* (BioBot, журнал, дауыс): ЕШҚАШАН кэштелмейді — тек желі арқылы. */
const V = 'biomax-v1';
const SHELL = ['/', '/manifest.json', '/assets/shim.js', '/assets/progress.js', '/assets/feedback.js',
  '/assets/fonts/inter-cyrillic-wght-normal.woff2', '/assets/fonts/onest-cyrillic-wght-normal.woff2', '/assets/icons/icon-192.png'];
self.addEventListener('install', e => {
  e.waitUntil(caches.open(V).then(c => Promise.all(SHELL.map(u => c.add(u).catch(() => {})))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== V).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const req = e.request; if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin === location.origin && url.pathname.startsWith('/api/')) return; /* желі ғана */
  if (req.mode === 'navigate') {
    e.respondWith(fetch(req).then(r => { if (r.ok && !r.redirected) { const cp = r.clone(); caches.open(V).then(c => c.put('/', cp)); } return r; })
      .catch(() => caches.match('/')));
    return;
  }
  const mine = url.origin === location.origin && (url.pathname.startsWith('/assets/') || url.pathname === '/manifest.json');
  const lib = url.hostname === 'cdn.jsdelivr.net';
  if (!mine && !lib) return;
  e.respondWith(caches.open(V).then(c => c.match(req).then(hit => {
    const net = fetch(req).then(r => { if (r.ok) c.put(req, r.clone()); return r; }).catch(() => hit);
    return hit || net;
  })));
});
