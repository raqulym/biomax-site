/* =====================================================================
   BioProgress (оқушының жеке даму картасы) + BioTeacher (мұғалім кабинеті).
   Жеке модуль: негізгі код тек оқиғаларды хабарлайды (BioProgress.on) және тек-оқу көпірін береді (BioMaxBridge).
   Барлық сан нақты әрекеттерден есептеледі; дерек жоқ болса — «дерек жоқ» деп көрсетіледі.
   ===================================================================== */
(function () {
  'use strict';
  var API = (window.BIOMAX_API_BASE || '/api') + '/progress';
  var $ = function (id) { return document.getElementById(id); };
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var LS = { get: function (k, d) { try { var v = localStorage.getItem('bz:' + k); return v ? JSON.parse(v) : d; } catch (e) { return d; } }, set: function (k, v) { try { localStorage.setItem('bz:' + k, JSON.stringify(v)); } catch (e) {} } };
  var B = function () { return window.BioMaxBridge; };
  var day = function (t) { var d = new Date(t || Date.now()); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
  var when = function (t) { if (!t) return '—'; var s = (Date.now() - t) / 1000; if (s < 90) return 'жаңа ғана'; if (s < 3600) return Math.round(s / 60) + ' мин бұрын'; if (s < 86400) return Math.round(s / 3600) + ' сағ бұрын'; if (s < 7 * 86400) return Math.round(s / 86400) + ' күн бұрын'; return new Date(t).toLocaleDateString('kk-KZ'); };
  var ST = { done: ['✅', 'Меңгерілді'], review: ['🔁', 'Қайталау қажет'], new: ['⚪', 'Әлі оқылмаған'] };

  /* ---------- 1. Оқиғаларды жинау (тек осы құрылғы) ---------- */
  var P = LS.get('prog', { topics: {}, days: {} });
  function T(k) { return P.topics[k] || (P.topics[k] = { ok: 0, bad: 0, games: 0, ex: [], oly: [], last: 0 }); }
  var syncT = 0;
  function on(type, d) {
    var now = Date.now(), dk = day(now), D = P.days[dk] || (P.days[dk] = { xp: 0, act: 0 });
    if (type === 'xp') D.xp += d.n || 0; else D.act++;
    if (d && d.topic) {
      var t = T(d.topic); t.last = now;
      if (type === 'ok') t.ok++; else if (type === 'bad') t.bad++;
      else if (type === 'game') t.games += d.n || 0;
      else if (type === 'exam') { t.ex.push({ a: Math.round(d.avg * 10) / 10, t: now }); t.ex = t.ex.slice(-10); }
      else if (type === 'oly') { t.oly.push({ s: !!d.solved, sc: d.score || 0, t: now }); t.oly = t.oly.slice(-10); }
    }
    var keys = Object.keys(P.days).sort(); if (keys.length > 60) keys.slice(0, keys.length - 60).forEach(function (k) { delete P.days[k]; });
    LS.set('prog', P);
    clearTimeout(syncT); syncT = setTimeout(sync, type === 'exam' || type === 'oly' ? 1500 : 20000);
  }

  /* ---------- 2. Тақырыптар бойынша есеп (меңгеру + оқиғалар) ---------- */
  function topicRows() {
    var br = B(); if (!br) return [];
    var out = [];
    [7, 8].forEach(function (g) {
      br.sections(String(g)).forEach(function (sec) {
        sec.topics.forEach(function (k) {
          var t = P.topics[k] || {}, m = br.mastery(k);
          out.push(info({ k: k, g: g, sec: sec.title, n: br.label(k), m: m, ok: t.ok || 0, bad: t.bad || 0, games: t.games || 0, ex: t.ex || [], oly: t.oly || [], last: t.last || 0 }));
        });
      });
    });
    return out;
  }
  function info(r) {
    var ex = r.ex.length ? r.ex[r.ex.length - 1].a : null, act = r.ok + r.bad + r.games + r.ex.length + r.oly.length;
    r.exLast = ex; r.act = act;
    r.st = (r.m === 0 && !act) ? 'new' : ((r.m >= 70 && (ex == null || ex >= 7)) || (ex != null && ex >= 8 && r.m >= 40)) ? 'done' : 'review';
    var errRate = r.ok + r.bad ? r.bad / (r.ok + r.bad) : 0;
    r.score = Math.round(r.m * 0.6 + (ex != null ? ex * 4 : r.m * 0.4) - Math.min(15, errRate * 30));
    return r;
  }
  function summary(rows) {
    var started = rows.filter(function (r) { return r.st !== 'new'; }), exs = [], ok = 0, bad = 0, olyS = 0, olyN = 0, last = 0;
    rows.forEach(function (r) { r.ex.forEach(function (e) { exs.push(e.a); }); ok += r.ok; bad += r.bad; r.oly.forEach(function (o) { olyN++; if (o.s) olyS++; }); last = Math.max(last, r.last); });
    return { total: rows.length, done: rows.filter(function (r) { return r.st === 'done'; }).length, review: rows.filter(function (r) { return r.st === 'review'; }).length, fresh: rows.filter(function (r) { return r.st === 'new'; }).length,
      started: started.length, avgEx: exs.length ? exs.reduce(function (a, b) { return a + b; }, 0) / exs.length : null, exN: exs.length, ok: ok, bad: bad, errPct: ok + bad ? Math.round(100 * bad / (ok + bad)) : null, olyS: olyS, olyN: olyN, last: last };
  }
  /* Келесі оқуға ұсыныс — нақты нәтижелерден (ереже): 1) ең әлсіз басталған тақырыптар; 2) бағдарлама бойынша келесі оқылмаған тақырып */
  function recommend(rows) {
    var rec = [], weak = rows.filter(function (r) { return r.st === 'review'; }).sort(function (a, b) { return a.score - b.score; }).slice(0, 2);
    weak.forEach(function (r) { rec.push({ r: r, why: r.exLast != null && r.exLast < 7 ? 'Соңғы тест ' + r.exLast + '/10 — қайталап, қайта тапсыр' : r.bad > r.ok ? 'Қате жауап көп (' + r.bad + ') — ойынмен бекіт' : 'Меңгеру ' + r.m + '% — тағы бірнеше модульді аш' }); });
    var cur = B() && B().grade(), list = rows.filter(function (r) { return r.g === cur; });
    var lastIdx = -1; list.forEach(function (r, i) { if (r.st !== 'new') lastIdx = i; });
    var next = list.slice(lastIdx + 1).find(function (r) { return r.st === 'new'; }) || list.find(function (r) { return r.st === 'new'; });
    if (next) rec.push({ r: next, why: lastIdx < 0 ? 'Бағдарламаның бастапқы тақырыбы' : 'Бағдарлама бойынша келесі тақырып' });
    return rec;
  }

  /* ---------- 3. Серверге синхрондау (мұғалім кабинеті үшін) ---------- */
  function sync(beacon) {
    var br = B(), prof = br && br.profile(); if (!prof || prof.teacher || !prof.code) return;
    var uid = (function () { try { return localStorage.getItem('bz:uid') || ''; } catch (e) { return ''; } })(); if (uid.length < 8) return;
    var topics = {}; topicRows().forEach(function (r) { if (r.st !== 'new') topics[r.k] = { n: r.n, g: r.g, m: r.m, ok: r.ok, bad: r.bad, games: r.games, ex: r.ex, oly: r.oly, last: r.last }; });
    var body = JSON.stringify({ uid: uid, name: prof.name, cls: prof.cls, code: prof.code, grade: br.grade(), xp: br.xp(), streak: br.streak(), topics: topics, days: P.days });
    try { fetch(API, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: body, keepalive: !!beacon }).catch(function () {}); } catch (e) {}
  }
  addEventListener('pagehide', function () { sync(true); });
  setInterval(function () { if (!document.hidden) sync(); }, 120000);

  /* ---------- 4. Диалог каркасы (BioFeedback стилі) ---------- */
  function dlg(id, title, sub, wide) {
    var d = $(id);
    if (!d) { d = document.createElement('dialog'); d.id = id; d.className = 'fbd' + (wide ? ' wide' : ''); d.innerHTML = '<div class="fbtop"><div><h2>' + title + '</h2><p class="sub">' + sub + '</p></div><button type="button" class="fbx" aria-label="Жабу">✕</button></div><div class="fbbody"></div>'; document.body.appendChild(d); d.querySelector('.fbx').onclick = function () { d.close(); }; d.addEventListener('click', function (e) { if (e.target === d) d.close(); }); }
    if (!d.open) d.showModal(); return d;
  }
  function kpi(t, v, s, cls) { return '<div class="fbk ' + (cls || '') + '"><span>' + t + '</span><b>' + esc(v) + '</b><small>' + esc(s) + '</small></div>'; }
  function card(t, body) { return '<div class="fbcard"><h4>' + t + '</h4>' + body + '</div>'; }
  function cols(days, getV) {
    var now = new Date(); now.setHours(0, 0, 0, 0); var arr = [];
    for (var i = days - 1; i >= 0; i--) { var d = new Date(now.getTime() - i * 864e5); arr.push([d, getV(day(d))]); }
    var max = Math.max(1, Math.max.apply(null, arr.map(function (a) { return a[1]; })));
    return '<div class="fbcols">' + arr.map(function (a) { return '<div class="c" title="' + a[0].toLocaleDateString('kk-KZ') + ': ' + a[1] + '"><i style="height:' + Math.max(3, Math.round(100 * a[1] / max)) + '%"></i><span>' + a[0].getDate() + '</span></div>'; }).join('') + '</div>';
  }
  function chip(st) { return '<span class="bpst s-' + st + '">' + ST[st][0] + ' ' + ST[st][1] + '</span>'; }
  function bar(p) { return '<span class="bpbar"><i style="width:' + p + '%"></i></span>'; }

  /* ---------- 5. Оқушы: BioProgress ---------- */
  var VG = 0;
  function openStudent() {
    var d = dlg('bpd', '📈 BioProgress', 'Менің жеке даму картам', true), b = d.querySelector('.fbbody');
    var rows = topicRows(), g = VG || (B() && B().grade()) || 7, mine = rows.filter(function (r) { return r.g === g; }), S = summary(mine), all = summary(rows);
    var started = mine.filter(function (r) { return r.st !== 'new'; });
    var strong = started.filter(function (r) { return r.st === 'done'; }).sort(function (a, b) { return b.score - a.score; }).slice(0, 3);
    var weak = started.filter(function (r) { return r.st === 'review'; }).sort(function (a, b) { return a.score - b.score; }).slice(0, 3);
    var rec = recommend(rows);
    var secs = []; mine.forEach(function (r) { var s = secs[secs.length - 1]; if (!s || s.t !== r.sec) secs.push(s = { t: r.sec, rows: [] }); s.rows.push(r); });
    b.innerHTML = '<div class="bptabs" role="tablist">' + [7, 8].map(function (x) { return '<button type="button" role="tab" data-g="' + x + '" aria-pressed="' + (x === g) + '">' + x + '-сынып</button>'; }).join('') + '</div>' +
      (all.started ? '' : '<p class="fbnew">👋 Әзірге дерек жоқ. Кез келген тақырыпты ашып, модульдерді қолданып көр — прогресің осында өзі жиналады.</p>') +
      '<div class="fbkpi">' + kpi('Жалпы XP', B() ? B().xp() : 0, (B() ? B().streak() : 0) + ' күн серия') + kpi('Меңгерілді', S.done + ' / ' + S.total, 'тақырып', S.done ? 'good' : '') + kpi('Қайталау қажет', S.review, 'тақырып', S.review ? 'warn' : '') + kpi('Әлі оқылмаған', S.fresh, 'тақырып') +
      kpi('Орташа тест', S.avgEx == null ? '—' : S.avgEx.toFixed(1) + '/10', S.exN ? S.exN + ' емтихан' : 'емтихан тапсырылмаған') + kpi('Қате жауаптар', S.errPct == null ? '—' : S.errPct + '%', S.ok + S.bad ? S.bad + ' қате / ' + (S.ok + S.bad) + ' жауап' : 'дерек жоқ', S.errPct >= 40 ? 'warn' : '') + kpi('Соңғы белсенділік', when(all.last), all.olyS ? '🏅 олимпиада: ' + all.olyS : '') + '</div>' +
      '<div class="fbcharts">' +
      card('🤖 BioBot ұсынады: келесі оқу', rec.length ? '<div class="bprec">' + rec.map(function (x) { return '<button type="button" class="bpgo" data-k="' + esc(x.r.k) + '"><b>' + esc(x.r.n) + '</b><small>' + esc(x.why) + '</small><span>Ашу →</span></button>'; }).join('') + '</div><button type="button" class="bpai" id="bpai">✨ BioBot кеңесі</button><p class="bpaitxt" id="bpaitxt" hidden></p>' : '<p class="fbempty sm">Барлық тақырып меңгерілді — керемет! 🎉</p>') +
      card('💪 Күшті тақырыптар', strong.length ? '<ul class="bpl">' + strong.map(function (r) { return '<li><b>' + esc(r.n) + '</b><small>' + r.m + '%' + (r.exLast != null ? ' · тест ' + r.exLast + '/10' : '') + '</small></li>'; }).join('') + '</ul>' : '<p class="fbempty sm">Әлі меңгерілген тақырып жоқ.</p>') +
      card('🎯 Әлсіз тақырыптар', weak.length ? '<ul class="bpl">' + weak.map(function (r) { return '<li><b>' + esc(r.n) + '</b><small>' + r.m + '%' + (r.exLast != null ? ' · тест ' + r.exLast + '/10' : '') + (r.bad ? ' · ' + r.bad + ' қате' : '') + '</small></li>'; }).join('') + '</ul>' : '<p class="fbempty sm">Әлсіз тақырып анықталмады.</p>') +
      card('📊 Даму динамикасы (XP, соңғы 14 күн)', cols(14, function (k) { return (P.days[k] || {}).xp || 0; })) +
      '</div><h3 class="fbh3">Бөлімдер мен тақырыптар</h3><div class="bpsecs">' +
      secs.map(function (s, i) {
        var avg = Math.round(s.rows.reduce(function (a, r) { return a + r.m; }, 0) / s.rows.length), dn = s.rows.filter(function (r) { return r.st === 'done'; }).length;
        return '<details class="bpsec"' + (s.rows.some(function (r) { return r.k === (B() && B().topic()); }) ? ' open' : '') + '><summary><b>' + esc(s.t) + '</b><span class="bpm">' + dn + '/' + s.rows.length + ' меңгерілді</span>' + bar(avg) + '<span class="bpp">' + avg + '%</span></summary><div class="bprows">' +
          s.rows.map(function (r) { return '<div class="bprow">' + chip(r.st) + '<span class="bpn">' + esc(r.n) + '</span>' + bar(r.m) + '<span class="bpp">' + r.m + '%</span><span class="bpx">' + (r.exLast != null ? 'тест ' + r.exLast + '/10' : '') + '</span><button type="button" class="bpgo sm" data-k="' + esc(r.k) + '">Ашу</button></div>'; }).join('') + '</div></details>';
      }).join('') + '</div><p class="fbnote">Мәртебе ережесі: <b>Меңгерілді</b> — меңгеру ≥70% және соңғы тест ≥7/10 (немесе тест ≥8/10); <b>Қайталау қажет</b> — тақырып басталған, бірақ шарт орындалмаған; <b>Әлі оқылмаған</b> — ешқандай әрекет жоқ. Деректер осы құрылғыдағы нақты әрекеттерден есептеледі.</p>';
    b.querySelectorAll('.bptabs button').forEach(function (x) { x.onclick = function () { VG = +x.dataset.g; openStudent(); }; });
    b.querySelectorAll('.bpgo').forEach(function (x) { x.onclick = function () { d.close(); B() && B().go(x.dataset.k); }; });
    var ai = b.querySelector('#bpai'); if (ai) ai.onclick = function () { advice(rows, rec); };
  }
  /* BioBot кеңесі: тек нақты сандарды жібереміз; ЖИ ойдан ештеңе қоспайды */
  function advice(rows, rec) {
    var out = $('bpaitxt'), btn = $('bpai'); btn.disabled = true; btn.textContent = '✨ Ойлануда…'; out.hidden = false; out.textContent = '';
    var S = summary(rows), data = { menlerildi: S.done, qaitalau: S.review, oqylmagan: S.fresh, ortasha_test: S.avgEx == null ? null : +S.avgEx.toFixed(1), qate_paiyzy: S.errPct, ualsiz: rec.filter(function (x) { return x.r.st === 'review'; }).map(function (x) { return x.r.n + ' (' + x.r.m + '%' + (x.r.exLast != null ? ', тест ' + x.r.exLast + '/10' : '') + ')'; }), kelesi: rec.map(function (x) { return x.r.n; }) };
    fetch((window.BIOMAX_API_BASE || '/api') + '/chat', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ messages: [{ role: 'user', content: 'Оқушының НАҚТЫ оқу деректері: ' + JSON.stringify(data) + '. Осы деректерге ғана сүйеніп, 7–8 сынып оқушысына 2–3 сөйлеммен жылы, нақты кеңес бер: нені қайталау керек және қай тақырыпты келесі оқу керек. Деректерде жоқ нәрсені айтпа, сандарды өзгертпе.' }] }) })
      .then(function (r) { return r.json(); }).then(function (d2) { out.textContent = (d2.text || 'Кеңес қазір қолжетімсіз.').replace(/\*\*/g, ''); })
      .catch(function () { out.textContent = 'Кеңес қазір қолжетімсіз. Сәлден кейін қайталаңыз.'; })
      .then(function () { btn.disabled = false; btn.textContent = '✨ BioBot кеңесі'; });
  }

  /* ---------- 6. Мұғалім: BioTeacher кабинеті ---------- */
  var TT = { items: [], f: { grade: 0, cls: '', q: '' }, tab: 'students', who: null };
  function pin() { try { return sessionStorage.getItem('jpinv') || ''; } catch (e) { return ''; } }
  function openTeacher() {
    var d = dlg('btd', '🎓 BioTeacher', 'Мұғалімнің жеке басқару кабинеті', true), b = d.querySelector('.fbbody');
    if (!pin()) return pinForm(b);
    b.innerHTML = '<p class="fbempty">Жүктелуде…</p>';
    fetch(API + '?pin=' + encodeURIComponent(pin()), { cache: 'no-store' }).then(function (r) { if (r.status === 401) { try { sessionStorage.removeItem('jpinv'); } catch (e) {} throw 401; } if (!r.ok) throw r.status; return r.json(); })
      .then(function (x) { TT.items = merge(x.items || []); renderT(b); })
      .catch(function (e) { if (e === 401) pinForm(b); else b.innerHTML = '<p class="fbempty">Сервермен байланыс жоқ немесе журнал базасы бапталмаған.</p>'; });
  }
  function pinForm(b) {
    b.innerHTML = '<form class="fbform fbpin"><h3 class="fbh3">🔒 Мұғалім кабинеті</h3><p class="fbp">Кіру үшін мұғалімнің PIN-кодын енгізіңіз.</p><input id="btpin" type="password" inputmode="numeric" autocomplete="off" placeholder="PIN-код"><p class="fberr" id="bterr"></p><button class="pri fbsend">Кіру</button></form>';
    var f = b.querySelector('form'); setTimeout(function () { $('btpin').focus(); }, 60);
    f.onsubmit = function (e) { e.preventDefault(); var v = $('btpin').value.trim(); if (!v) return; try { sessionStorage.setItem('jpinv', v); } catch (x) {} openTeacher(); setTimeout(function () { if ($('bterr')) $('bterr').textContent = 'PIN-код қате.'; }, 900); };
  }
  /* Бір оқушы бірнеше құрылғыдан кірсе — аты+сыныбы+коды бойынша біріктіреміз */
  function merge(items) {
    var map = {};
    items.forEach(function (r) {
      var key = (r.code + '|' + String(r.name).toLowerCase().replace(/\s+/g, ' ').trim() + '|' + String(r.cls).toLowerCase().replace(/[\s«»"]/g, ''));
      var s = map[key] || (map[key] = { key: key, name: r.name, cls: r.cls, code: r.code, grade: r.grade, xp: 0, streak: 0, seen: 0, topics: {}, days: {}, devices: 0 });
      s.devices++; s.xp += r.xp || 0; s.streak = Math.max(s.streak, r.streak || 0); if (r.seen > s.seen) { s.seen = r.seen; s.grade = r.grade || s.grade; }
      Object.keys(r.topics || {}).forEach(function (k) {
        var a = r.topics[k], t = s.topics[k] || (s.topics[k] = { n: a.n, g: a.g, m: 0, ok: 0, bad: 0, games: 0, ex: [], oly: [], last: 0 });
        t.m = Math.max(t.m, a.m || 0); t.ok += a.ok || 0; t.bad += a.bad || 0; t.games += a.games || 0; t.ex = t.ex.concat(a.ex || []).sort(function (x, y) { return x.t - y.t; }); t.oly = t.oly.concat(a.oly || []); t.last = Math.max(t.last, a.last || 0);
      });
      Object.keys(r.days || {}).forEach(function (k) { var a = r.days[k], d = s.days[k] || (s.days[k] = { xp: 0, act: 0 }); d.xp += a.xp || 0; d.act += a.act || 0; });
    });
    return Object.values(map).map(function (s) {
      s.rows = Object.keys(s.topics).map(function (k) { var t = s.topics[k]; return info({ k: k, g: t.g, n: t.n || (B() && B().T[k] ? B().label(k) : k), m: t.m, ok: t.ok, bad: t.bad, games: t.games, ex: t.ex, oly: t.oly, last: t.last }); });
      s.sum = summary(s.rows); return s;
    }).sort(function (a, b) { return String(a.cls).localeCompare(String(b.cls)) || String(a.name).localeCompare(String(b.name)); });
  }
  function filteredT() { var f = TT.f; return TT.items.filter(function (s) { return (!f.grade || s.grade === f.grade) && (!f.cls || s.cls === f.cls) && (!f.q || String(s.name).toLowerCase().indexOf(f.q.toLowerCase()) >= 0); }); }
  function renderT(b) {
    var L = filteredT(), classes = Array.from(new Set(TT.items.map(function (s) { return s.cls; }).filter(Boolean))).sort();
    var today = day(), active = L.filter(function (s) { return day(s.seen) === today; }).length;
    var exs = [], ms = [], ok = 0, bad = 0, olyS = 0, olyN = 0;
    L.forEach(function (s) { s.rows.forEach(function (r) { r.ex.forEach(function (e) { exs.push(e.a); }); if (r.st !== 'new') ms.push(r.m); ok += r.ok; bad += r.bad; r.oly.forEach(function (o) { olyN++; if (o.s) olyS++; }); }); });
    var avg = function (a) { return a.length ? a.reduce(function (x, y) { return x + y; }, 0) / a.length : null; };
    b.innerHTML = '<div class="fbt-bar"><label class="sel"><span>Сынып</span><select data-f="grade"><option value="0">Барлығы</option><option value="7">7-сыныптар</option><option value="8">8-сыныптар</option></select></label>' +
      '<label class="sel"><span>Сынып (әрпі)</span><select data-f="cls"><option value="">Барлығы</option>' + classes.map(function (c) { return '<option>' + esc(c) + '</option>'; }).join('') + '</select></label>' +
      '<label class="sel"><span>Оқушыны іздеу</span><input data-f="q" placeholder="Аты-жөні…" value="' + esc(TT.f.q) + '"></label>' +
      '<div class="fbt-btns"><button type="button" id="btref">🔄 Жаңарту</button><button type="button" class="pri" id="btcsv">⬇ CSV</button></div></div>' +
      (TT.items.length ? '' : '<p class="fbnew">Әзірге оқушы деректері жоқ. Оқушылар сынып кодымен кіріп, модульдерді қолданғанда прогресі осында автоматты түрде шығады.</p>') +
      '<div class="fbkpi">' + kpi('Оқушылар', L.length, classes.length + ' сынып') + kpi('Бүгін белсенді', active, 'оқушы') + kpi('Орташа меңгеру', avg(ms) == null ? '—' : Math.round(avg(ms)) + '%', 'басталған тақырыптар') +
      kpi('Орташа тест', avg(exs) == null ? '—' : avg(exs).toFixed(1) + '/10', exs.length + ' емтихан') + kpi('Олимпиада', olyN ? olyS + ' / ' + olyN : '—', 'шешілген / әрекет') + kpi('Қате үлесі', ok + bad ? Math.round(100 * bad / (ok + bad)) + '%' : '—', (ok + bad) + ' жауап', ok + bad && bad / (ok + bad) >= .4 ? 'warn' : '') + '</div>' +
      '<div class="bptabs" role="tablist">' + [['students', '👩‍🎓 Оқушылар'], ['topics', '📚 Тақырыптар'], ['oly', '🏅 Олимпиада'], ['prep', '⚡ ЖИ дайындау'], ['qa', '🤖 BioBot жауаптары'], ['labs', '🧪 BioLab · 🧊 Bio3D']].map(function (t) { return '<button type="button" data-t="' + t[0] + '" aria-pressed="' + (TT.tab === t[0]) + '">' + t[1] + '</button>'; }).join('') + '</div><div id="btview"></div>';
    b.querySelector('[data-f=grade]').value = String(TT.f.grade); b.querySelector('[data-f=cls]').value = TT.f.cls;
    b.querySelectorAll('[data-f]').forEach(function (el) { el[el.tagName === 'INPUT' ? 'oninput' : 'onchange'] = function () { TT.f[el.dataset.f] = el.dataset.f === 'grade' ? +el.value : el.value; TT.who = null; var pos = el.tagName === 'INPUT' ? el.selectionStart : null; renderT(b); if (pos != null) { var i = b.querySelector('[data-f=q]'); i.focus(); i.setSelectionRange(pos, pos); } }; });
    b.querySelectorAll('.bptabs button').forEach(function (x) { x.onclick = function () { TT.tab = x.dataset.t; TT.who = null; renderT(b); }; });
    $('btref').onclick = openTeacher; $('btcsv').onclick = function () { csvT(L); };
    var v = $('btview');
    if (TT.who) return student(v, TT.items.find(function (s) { return s.key === TT.who; }), b);
    ({ students: students, topics: topicsT, oly: olyT, prep: prepT, qa: qaT, labs: labsT })[TT.tab](v, L, b);
  }
  function students(v, L, b) {
    if (!L.length) { v.innerHTML = '<p class="fbempty">Сүзгі бойынша оқушы жоқ.</p>'; return; }
    v.innerHTML = '<div class="bptw"><table class="bpt"><thead><tr><th>Оқушы</th><th>Сынып</th><th>XP</th><th>✅ Меңгерілді</th><th>🔁 Қайталау</th><th>Орташа тест</th><th>Қате %</th><th>Соңғы белсенділік</th></tr></thead><tbody>' +
      L.map(function (s) { var S = s.sum; return '<tr data-k="' + esc(s.key) + '" tabindex="0"><td><b>' + esc(s.name) + '</b>' + (s.devices > 1 ? ' <small title="Бірнеше құрылғы">📱×' + s.devices + '</small>' : '') + '</td><td>' + esc(s.cls) + (s.grade ? ' · ' + s.grade : '') + '</td><td>' + s.xp + '</td><td>' + S.done + '</td><td>' + S.review + '</td><td>' + (S.avgEx == null ? '—' : S.avgEx.toFixed(1)) + '</td><td>' + (S.errPct == null ? '—' : S.errPct + '%') + '</td><td>' + when(s.seen) + '</td></tr>'; }).join('') + '</tbody></table></div>';
    v.querySelectorAll('tr[data-k]').forEach(function (tr) { var go = function () { TT.who = tr.dataset.k; renderT(b); }; tr.onclick = go; tr.onkeydown = function (e) { if (e.key === 'Enter') go(); }; });
  }
  function student(v, s, b) {
    if (!s) { TT.who = null; return renderT(b); }
    var rows = s.rows.slice().sort(function (a, c) { return (a.g - c.g) || a.n.localeCompare(c.n); }), S = s.sum;
    v.innerHTML = '<button type="button" class="fbback" id="btback">← Оқушылар тізімі</button><h3 class="fbh3">' + esc(s.name) + ' <small>' + esc(s.cls) + ' · ' + s.xp + ' XP · ' + s.streak + ' күн серия · ' + when(s.seen) + '</small></h3>' +
      '<div class="fbkpi">' + kpi('Меңгерілді', S.done, 'тақырып', 'good') + kpi('Қайталау қажет', S.review, 'тақырып', S.review ? 'warn' : '') + kpi('Орташа тест', S.avgEx == null ? '—' : S.avgEx.toFixed(1) + '/10', S.exN + ' емтихан') + kpi('Қате жауаптар', S.errPct == null ? '—' : S.errPct + '%', S.ok + S.bad + ' жауап') + kpi('Олимпиада', S.olyN ? S.olyS + ' / ' + S.olyN : '—', 'шешілген') + '</div>' +
      '<div class="fbcharts">' + card('Белсенділік (XP, 14 күн)', cols(14, function (k) { return (s.days[k] || {}).xp || 0; })) + '</div>' +
      '<h3 class="fbh3">Тақырыптар <small>(' + rows.length + ' басталған)</small></h3>' + (rows.length ? '<div class="bprows">' + rows.map(function (r) { return '<div class="bprow">' + chip(r.st) + '<span class="bpn">' + esc(r.n) + '</span>' + bar(r.m) + '<span class="bpp">' + r.m + '%</span><span class="bpx">' + (r.ex.length ? 'тест: ' + r.ex.map(function (e) { return e.a; }).join(', ') : '') + (r.bad ? ' · ' + r.bad + ' қате' : '') + (r.oly.length ? ' · 🏅' + r.oly.filter(function (o) { return o.s; }).length + '/' + r.oly.length : '') + '</span></div>'; }).join('') + '</div>' : '<p class="fbempty">Әзірге басталған тақырып жоқ.</p>');
    $('btback').onclick = function () { TT.who = null; renderT(b); };
  }
  function topicsT(v, L) {
    var M = {};
    L.forEach(function (s) { s.rows.forEach(function (r) { var t = M[r.k] || (M[r.k] = { n: r.n, g: r.g, st: 0, done: 0, review: 0, m: [], ex: [], bad: 0, ok: 0 }); t.st++; if (r.st === 'done') t.done++; if (r.st === 'review') t.review++; t.m.push(r.m); r.ex.forEach(function (e) { t.ex.push(e.a); }); t.bad += r.bad; t.ok += r.ok; }); });
    var list = Object.values(M).map(function (t) { t.avgM = Math.round(t.m.reduce(function (a, b) { return a + b; }, 0) / t.m.length); t.avgEx = t.ex.length ? t.ex.reduce(function (a, b) { return a + b; }, 0) / t.ex.length : null; t.hard = t.review / t.st; return t; });
    if (!list.length) { v.innerHTML = '<p class="fbempty">Әзірге тақырыптар бойынша дерек жоқ.</p>'; return; }
    var best = list.filter(function (t) { return t.done; }).sort(function (a, b) { return b.done / b.st - a.done / a.st || b.avgM - a.avgM; }).slice(0, 5);
    var hard = list.filter(function (t) { return t.review; }).sort(function (a, b) { return b.hard - a.hard || a.avgM - b.avgM; }).slice(0, 5);
    var li = function (arr, f) { return arr.length ? '<ul class="bpl">' + arr.map(f).join('') + '</ul>' : '<p class="fbempty sm">Дерек жеткіліксіз.</p>'; };
    v.innerHTML = '<div class="fbcharts">' + card('🏆 Ең жақсы меңгерілген тақырыптар', li(best, function (t) { return '<li><b>' + esc(t.n) + '</b><small>' + t.done + '/' + t.st + ' оқушы меңгерді · орташа ' + t.avgM + '%</small></li>'; })) +
      card('⚠️ Оқушылар көп қиналған тақырыптар', li(hard, function (t) { return '<li><b>' + esc(t.n) + '</b><small>' + t.review + '/' + t.st + ' оқушыға қайталау керек' + (t.avgEx != null ? ' · тест ' + t.avgEx.toFixed(1) + '/10' : '') + '</small></li>'; })) + '</div>' +
      '<div class="bptw"><table class="bpt"><thead><tr><th>Тақырып</th><th>Сынып</th><th>Бастағандар</th><th>✅ Меңгерді</th><th>🔁 Қайталау</th><th>Орташа меңгеру</th><th>Орташа тест</th><th>Қате %</th></tr></thead><tbody>' +
      list.sort(function (a, b) { return (a.g - b.g) || a.n.localeCompare(b.n); }).map(function (t) { return '<tr><td>' + esc(t.n) + '</td><td>' + (t.g || '') + '</td><td>' + t.st + '</td><td>' + t.done + '</td><td>' + t.review + '</td><td>' + bar(t.avgM) + ' ' + t.avgM + '%</td><td>' + (t.avgEx == null ? '—' : t.avgEx.toFixed(1)) + '</td><td>' + (t.ok + t.bad ? Math.round(100 * t.bad / (t.ok + t.bad)) + '%' : '—') + '</td></tr>'; }).join('') + '</tbody></table></div>';
  }
  function olyT(v, L) {
    var A = []; L.forEach(function (s) { s.rows.forEach(function (r) { r.oly.forEach(function (o) { A.push({ s: s, r: r, o: o }); }); }); });
    A.sort(function (a, b) { return b.o.t - a.o.t; });
    v.innerHTML = A.length ? '<div class="bptw"><table class="bpt"><thead><tr><th>Оқушы</th><th>Сынып</th><th>Тақырып</th><th>Нәтиже</th><th>Балл</th><th>Уақыты</th></tr></thead><tbody>' + A.map(function (x) { return '<tr><td>' + esc(x.s.name) + '</td><td>' + esc(x.s.cls) + '</td><td>' + esc(x.r.n) + '</td><td>' + (x.o.s ? '🏅 Шешті' : '— Шешпеді') + '</td><td>' + (x.o.sc || '—') + '</td><td>' + when(x.o.t) + '</td></tr>'; }).join('') + '</tbody></table></div>' : '<p class="fbempty">Әзірге олимпиада әрекеттері жоқ. Оқушылар BioBot панеліндегі «⭐ Олимпиада сұрағы» батырмасын басқанда нәтижелер осында шығады.</p>';
  }
  /* ---- ⚡ ЖИ дайындау: барлық тақырып модульдерін ортақ кэшке алдын ала жасау ----
     Google тегін шегінен аспау үшін: бір модуль ~7 с сайын; 429 болса 65 с күтеміз; қатарынан 3 рет 429 — бүгінгі квота бітті. */
  var PR = { on: false, i: 0, jobs: null, done: 0, made: 0, err: 0, msg: '', g: 0, cur: '' };
  function prepT(v) {
    var P = window.BioMaxPrep; if (!P) { v.innerHTML = '<p class="fbempty">Бұл мүмкіндік жүктелмеді.</p>'; return; }
    if (!PR.jobs) PR.jobs = P.jobs();
    v.innerHTML = '<div class="fbcard"><h4>⚡ ЖИ модульдерін алдын ала дайындау</h4>' +
      '<p class="fbp">Барлық тақырыптың схемасы, конспектісі, ролигі, мнемоникасы, кейсі мен ойындары серверде бір рет жасалып, бүкіл сыныпқа ортақ сақталады (60 күн). Сонда сабақта оқушылар оларды бірден ашады, ал Google тегін шегі тек BioBot сұрақтарына жұмсалады.</p>' +
      '<p class="fbp">Сабақтан тыс уақытта іске қосыңыз және осы бетті ашық қалдырыңыз. Бір модуль шамамен 7 секунд. Квота біткенде өзі тоқтайды — ертең «Жалғастыру» басасыз (дайындары қайта жасалмайды).</p>' +
      '<div class="bpbar" style="margin:12px 0 6px;max-width:none"><i id="prbar" style="animation:none;width:0"></i></div>' +
      '<p class="fbp" id="prst"></p>' +
      '<div class="fbt-btns" style="margin-top:8px"><button type="button" class="pri" id="prgo"></button></div></div>';
    $('prgo').onclick = function () { if (PR.on) { PR.on = false; PR.msg = 'Тоқтатылды.'; prepView(); } else startPrep(); };
    prepView();
  }
  /* бетті қайта салмаймыз — тек сандар мен батырма жазуы жаңарады (батырма басуға әрдайым дайын) */
  function prepView() {
    var st = $('prst'), go = $('prgo'), bar = $('prbar'); if (!st || !PR.jobs) return;
    var tot = PR.jobs.length, pct = tot ? Math.round(100 * PR.done / tot) : 0;
    bar.style.width = pct + '%';
    st.innerHTML = '<b>' + PR.done + ' / ' + tot + '</b> модуль дайын (' + pct + '%)' + (PR.made ? ' · осы жолы жасалды: ' + PR.made : '') + (PR.err ? ' · қате: ' + PR.err : '') + (PR.on && PR.cur ? '<br>Қазір: ' + esc(PR.cur) : '') + (PR.msg ? '<br>' + esc(PR.msg) : '');
    go.textContent = PR.on ? '⏸ Тоқтату' : (PR.i ? '▶ Жалғастыру' : '▶ Бастау');
  }
  function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
  async function startPrep() {
    var P = window.BioMaxPrep; PR.jobs = PR.jobs || P.jobs(); if (PR.run) return; PR.run = true; PR.on = true; PR.msg = '';
    if (PR.i >= PR.jobs.length) { PR.i = 0; PR.done = 0; }
    var lock = null; try { if (navigator.wakeLock) lock = await navigator.wakeLock.request('screen'); } catch (e) {}
    var busy = 0;
    while (PR.on && PR.i < PR.jobs.length) {
      var j = PR.jobs[PR.i]; PR.cur = j.g + '-сынып · ' + j.n + ' · ' + (P.names[j.tool] || j.tool); prepView();
      try {
        var r = await P.run(j, true);
        if (r.hit) { PR.done++; PR.i++; await sleep(120); continue; }
        r = await P.run(j, false);
        if (r.status === 200 && r.hit) { PR.done++; PR.made++; PR.i++; busy = 0; prepView(); await sleep(7000); continue; }
        if (r.status === 429) {
          busy++;
          if (busy >= 3) { PR.on = false; PR.msg = 'Google-дың бүгінгі тегін квотасы таусылған сияқты. Ертең (шамамен 13:00-ден кейін) «Жалғастыру» басыңыз.'; break; }
          PR.msg = 'Google шегі: 65 секунд күтеміз…'; prepView(); await sleep(65000); PR.msg = ''; continue;
        }
        PR.err++; PR.i++; await sleep(7000);
      } catch (e) { PR.err++; PR.i++; await sleep(7000); }
    }
    if (PR.i >= PR.jobs.length) { PR.on = false; PR.cur = ''; PR.msg = PR.err ? 'Аяқталды. Қате болған ' + PR.err + ' модульді қайта іске қосып жасауға болады.' : 'Барлық модуль дайын! ✅'; if (PR.err) { PR.i = 0; PR.done = 0; PR.err = 0; } }
    try { lock && lock.release(); } catch (e) {}
    PR.run = false; prepView();
  }
  /* ---- 🤖 BioBot жауаптары: базадағы (бүкіл сыныпқа ортақ) жауаптарды көру, қатесін өшіру ---- */
  var QA = { items: null, err: '', grade: 0, stats: null };
  function mb(b) { return b < 1048576 ? Math.max(1, Math.round(b / 1024)) + ' КБ' : (b / 1048576).toFixed(1) + ' МБ'; }
  function bindClean(v) {
    var b = $('qaclean'); if (!b) return;
    b.onclick = function () {
      if (!confirm('Ескі форматтағы (0-кезеңге дейінгі) жазбаларды өшіріп, қалғандарын мерзімсіз сақтайсыз ба?')) return;
      var CHAT = (window.BIOMAX_API_BASE || '/api') + '/chat';
      b.disabled = true; b.textContent = 'Тазалануда…';
      fetch(CHAT + '?admin=cleanup', { method: 'DELETE', headers: { 'x-biomax-pin': pin() } }).then(function (r) { if (!r.ok) throw 0; return r.json(); }).then(function (d) { alert('Өшірілді: ' + d.removed + ' · сақталды: ' + d.kept); QA.items = null; QA.stats = null; qaT(v); }).catch(function () { alert('Тазалау мүмкін болмады.'); b.disabled = false; b.textContent = '🧹 Тазалау'; });
    };
  }
  function qaT(v) {
    var B = window.BioMaxBridge, T = (B && B.T) || {};
    var CHAT = (window.BIOMAX_API_BASE || '/api') + '/chat';
    if (!QA.items && !QA.err) {
      v.innerHTML = '<p class="fbempty">Жүктелуде…</p>';
      fetch(CHAT + '?qa=list', { cache: 'no-store', headers: { 'x-biomax-pin': pin() } }).then(function (r) {
        if (r.status === 401) throw 'PIN-код қате.'; if (r.status === 429) throw 'Тым көп қате әрекет, 15 минуттан кейін қайталаңыз.'; if (!r.ok) throw 'Жүктеу мүмкін болмады.'; return r.json();
      }).then(function (d) { QA.items = d.items || []; qaT(v); }, function (e) { QA.err = String(e); qaT(v); });
      fetch(CHAT + '?admin=stats', { cache: 'no-store', headers: { 'x-biomax-pin': pin() } }).then(function (r) { return r.ok ? r.json() : null; }).then(function (d) { QA.stats = d; var e = $('qastat'); if (e && d) { e.innerHTML = statHTML(d); bindClean(v); } }).catch(function () {});
      return;
    }
    if (QA.err) { v.innerHTML = '<p class="fbempty">' + esc(QA.err) + '</p>'; QA.err = ''; return; }
    var name = function (k) { return (T[k] && T[k].name) || k; }, gradeOf = function (k) { return (T[k] && T[k].g) || 0; };
    var list = QA.items.filter(function (x) { return !QA.grade || gradeOf(x.topic) === QA.grade; });
    var by = {}; list.forEach(function (x) { (by[x.topic] = by[x.topic] || []).push(x); });
    var bad = function (k) { return by[k].reduce(function (n, x) { return n + (x.bad || 0); }, 0); };
    var keys = Object.keys(by).sort(function (a, b) { return bad(b) - bad(a) || name(a).localeCompare(name(b), 'kk'); });
    function statHTML(d) { return '📦 Базада: <b>' + d.answers + '</b> жауап, <b>' + d.modules + '</b> модуль · ' + mb(d.bytes) + ' (тегін 256 МБ-тың ' + d.pct + '%)' + (d.legacy ? ' · ескі форматтағы жазба: ' + d.legacy + ' <button type="button" id="qaclean">🧹 Тазалау</button>' : ''); }
    var flagged = QA.items.filter(function (x) { return x.bad > 0; }).length;
    v.innerHTML = '<div class="fbcard"><h4>🤖 BioBot жауаптары базасы</h4><p class="fbp" id="qastat">' + (QA.stats ? statHTML(QA.stats) : '📦 Көлемі есептелуде…') + '</p>' + (flagged ? '<p class="fbp">👎 Оқушылар қате деп белгілегені: <b>' + flagged + '</b> — тізімнің басында.</p>' : '') + '<p class="fbp">Мұнда BioBot-тың бүкіл сыныпқа ортақ сақталған жауаптары тұр (' + QA.items.length + '). Оқушы ұқсас сұрақ қойса, жауап осы жерден беріледі. Қате немесе сәтсіз жауапты өшірсеңіз, келесі жолы BioBot жаңасын жасайды.</p>' +
      '<div class="fbt-btns" style="margin:8px 0">' + [[0, 'Барлығы'], [7, '7-сынып'], [8, '8-сынып']].map(function (g) { return '<button type="button" data-qg="' + g[0] + '"' + (QA.grade === g[0] ? ' class="pri"' : '') + '>' + g[1] + '</button>'; }).join('') + ' <button type="button" data-qr="1">↻ Жаңарту</button></div>' +
      (keys.length ? keys.map(function (k) {
        var nb = by[k].filter(function (x) { return x.bad; }).length;
        return '<details class="bpsec"' + (nb ? ' open' : '') + '><summary><b>' + esc(name(k)) + '</b> · ' + by[k].length + (nb ? ' · 👎 ' + nb : '') + '</summary>' + by[k].map(function (x, i) {
          return '<div class="bprow" style="display:block;padding:8px 0"><div>' + (x.bad ? '<span class="bpst s-review">👎 ' + x.bad + '</span> ' : '') + '<b>❓ ' + esc(x.q) + '</b></div><div class="fbp" style="margin:4px 0">' + esc(x.a) + '</div><button type="button" data-qd="' + esc(k) + '|' + i + '">🗑 Өшіру</button></div>';
        }).join('') + '</details>';
      }).join('') : '<p class="fbempty">Әзірге сақталған жауап жоқ.</p>') + '</div>';
    v.querySelectorAll('[data-qg]').forEach(function (b) { b.onclick = function () { QA.grade = +b.getAttribute('data-qg'); qaT(v); }; });
    v.querySelector('[data-qr]').onclick = function () { QA.items = null; QA.stats = null; qaT(v); };
    bindClean(v);    v.querySelectorAll('[data-qd]').forEach(function (b) {
      b.onclick = function () {
        var p = b.getAttribute('data-qd').split('|'), x = by[p[0]][+p[1]];
        if (!confirm('Бұл жауапты базадан өшіресіз бе?\n\n' + x.q)) return;
        b.disabled = true;
        fetch(CHAT + '?tk=' + encodeURIComponent(x.tk) + '&s=' + encodeURIComponent(x.s), { method: 'DELETE', headers: { 'x-biomax-pin': pin() } }).then(function (r) {
          if (!r.ok) throw 0; QA.items = QA.items.filter(function (y) { return y !== x; }); qaT(v);
        }).catch(function () { b.disabled = false; alert('Өшіру мүмкін болмады.'); });
      };
    });
  }
  function labsT(v) { v.innerHTML = '<div class="fbcard"><h4>🧪 BioLab және 🧊 Bio3D World</h4><p class="fbp">Бұл модульдер келесі кезеңде қосылады. Қосылғанда оқушылардың зертханалық және 3D тапсырма нәтижелері осы бөлімде автоматты түрде көрсетіледі. Нақты деректер болмағандықтан, қазір ешқандай сан көрсетілмейді.</p></div>'; }
  function csvT(L) {
    var q = function (v) { return '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"'; };
    var H = ['Оқушы', 'Сынып', 'Сынып нөмірі', 'XP', 'Серия (күн)', 'Меңгерілді', 'Қайталау қажет', 'Басталған тақырыптар', 'Орташа тест', 'Емтихан саны', 'Қате %', 'Олимпиада (шешілген/әрекет)', 'Соңғы белсенділік'];
    var rows = L.map(function (s) { var S = s.sum; return [s.name, s.cls, s.grade, s.xp, s.streak, S.done, S.review, S.started, S.avgEx == null ? '' : S.avgEx.toFixed(1), S.exN, S.errPct == null ? '' : S.errPct, S.olyS + '/' + S.olyN, new Date(s.seen).toLocaleString('kk-KZ')].map(q).join(';'); });
    var data = '\ufeff' + [H.map(q).join(';')].concat(rows).join('\r\n'), d = new Date(), fn = 'BioTeacher_' + d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0') + '.csv';
    (window.claude && window.claude.use ? window.claude.use('downloads') : Promise.resolve(null)).then(function (dl) { if (dl) return dl.save({ filename: fn, data: data }); var a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([data], { type: 'text/csv' })); a.download = fn; a.click(); });
  }

  /* ---------- 7. Кіру нүктелері ---------- */
  function boot() {
    var mast = $('mast');
    if (mast && !$('bpBtn')) { var b = document.createElement('button'); b.type = 'button'; b.id = 'bpBtn'; b.className = 'bpBtn'; b.innerHTML = '📈 <span>Менің прогресім</span>'; b.onclick = function () { VG = 0; openStudent(); }; mast.insertAdjacentElement('afterend', b); }
    var jt = document.querySelector('#jour .jtop');
    if (jt && !$('btFromJ')) { var t = document.createElement('button'); t.type = 'button'; t.id = 'btFromJ'; t.className = 'fbj'; t.textContent = '🎓 BioTeacher'; t.onclick = function () { $('jour').close(); TT.who = null; openTeacher(); }; jt.insertBefore(t, $('fbFromJ') || $('jclose')); }
    setTimeout(function () { sync(); }, 4000);
  }
  window.BioProgress = { on: on, open: openStudent, teacher: openTeacher, sync: sync, _rows: topicRows };
  if (window.BioMaxBridge) boot(); else document.addEventListener('biomax:ready', boot);
  if (document.readyState !== 'loading' && window.BioMaxBridge) {} 
})();
