/* =====================================================================
   BioFeedback AI — оқушылардың кері байланысы және мұғалімнің талдау панелі.
   Жеке модуль: платформаның бар логикасына тимейді, тек DOM-нан ағымдағы контекстті оқиды
   (сынып, модуль, тақырып, профиль) және /api/feedback-пен жұмыс істейді.
   ===================================================================== */
(function () {
  'use strict';
  var API = (window.BIOMAX_API_BASE || '/api') + '/feedback';
  var $ = function (id) { return document.getElementById(id); };
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var LS = {
    get: function (k, d) { try { var v = localStorage.getItem('bz:' + k); return v ? JSON.parse(v) : d; } catch (e) { return d; } },
    set: function (k, v) { try { localStorage.setItem('bz:' + k, JSON.stringify(v)); } catch (e) {} }
  };
  var MODS = [['scheme', 'Тақтадағы схема'], ['konspekt', 'Тірек конспект'], ['reels', 'Видео-сабақ'], ['mnemo', 'Мнемоника'], ['case', 'Био-Кейс'], ['games', 'Био-Ойындар'], ['model3d', '3D модель'], ['tutor', 'ЖИ-Тьютор']];
  var MODN = {}; MODS.forEach(function (m) { MODN[m[0]] = m[1]; });
  var RATE = [[1, '🤩', 'Өте ұнайды!'], [2, '😊', 'Жақсы'], [3, '😐', 'Орташа'], [4, '😕', 'Жақсарту керек']];
  var EASE = [[1, '🟢', 'Өте оңай'], [2, '🟡', 'Орташа'], [3, '🔴', 'Қиын']];
  var TYPE = { review: ['💬', 'Пікір'], idea: ['💡', 'Идея'], bug: ['🐛', 'Қате'], help: ['❓', 'Көмек'] };
  var STATUS = { new: 'Жаңа', seen: 'Қаралған', done: 'Шешілді' };

  /* ---------- Контекст (тек оқу) ---------- */
  function ctx() {
    var g8 = $('gr8') && $('gr8').getAttribute('aria-pressed') === 'true';
    var tool = document.querySelector('.tool[aria-pressed=true]');
    var ua = navigator.userAgent;
    var device = /iPhone|iPad|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1) ? 'iOS' : /Android/.test(ua) ? 'Android' : 'PC';
    return { grade: g8 ? 8 : 7, module: tool ? tool.dataset.t : '', topic: ($('htitle') && $('htitle').textContent || '').trim().slice(0, 160), device: device, prof: LS.get('profile', null) };
  }
  function newId() { var a = new Uint8Array(12); (window.crypto || {}).getRandomValues ? crypto.getRandomValues(a) : a.forEach(function (_, i) { a[i] = Math.random() * 256; }); return 'fb' + Date.now().toString(36) + Array.prototype.map.call(a, function (b) { return b.toString(16).padStart(2, '0'); }).join('').slice(0, 14); }
  function when(t) { try { return new Date(t).toLocaleString('kk-KZ', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }); } catch (e) { return new Date(t).toLocaleString(); } }

  /* ---------- Жіберу: желі болмаса — «шығыс жәшігінде» сақталады, кейін өзі жіберіледі (дерек жоғалмайды) ---------- */
  function send(payload) {
    return fetch(API, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) })
      .then(function (r) { return r.json().catch(function () { return {}; }).then(function (d) { if (!r.ok) throw { code: d.error || r.status, status: r.status }; return d; }); });
  }
  function remember(p) { var mine = LS.get('fb-mine', []); if (!mine.some(function (m) { return m.id === p.id; })) { mine.unshift({ id: p.id, type: p.type, t: Date.now(), preview: (p.text || p.improve || p.feature || RATE.filter(function (r) { return r[0] === p.rating; }).map(function (r) { return r[2]; })[0] || '').slice(0, 90) }); LS.set('fb-mine', mine.slice(0, 50)); } }
  function flushOutbox() {
    var box = LS.get('fb-outbox', []); if (!box.length) return Promise.resolve(0);
    var left = [], sent = 0;
    return box.reduce(function (p, item) { return p.then(function () { return send(item).then(function () { sent++; }).catch(function (e) { if (!e || !e.status || e.status >= 500) left.push(item); }); }); }, Promise.resolve())
      .then(function () { LS.set('fb-outbox', left); return sent; });
  }

  /* ---------- Диалог ---------- */
  var D = null, VIEW = 'home', TEACH = { items: [], filter: { grade: 0, period: 'all', status: 'all', type: 'all' }, open: null, ai: null };
  function dialog() {
    if (D) return D;
    D = document.createElement('dialog'); D.id = 'fbd'; D.className = 'fbd'; D.setAttribute('aria-labelledby', 'fbh');
    D.innerHTML = '<div class="fbtop"><div><h2 id="fbh">BioFeedback</h2><p id="fbsub">Пікірің платформаны жақсартады</p></div><button type="button" class="fbx" aria-label="Жабу">✕</button></div><div class="fbbody" id="fbbody"></div>';
    document.body.appendChild(D);
    D.querySelector('.fbx').onclick = function () { D.close(); };
    D.addEventListener('click', function (e) { if (e.target === D) D.close(); });
    return D;
  }
  function open(view) {
    dialog(); flushOutbox().then(function (n) { if (n && VIEW === 'mine') render('mine'); });
    render(view || 'home'); if (!D.open) D.showModal();
  }
  function render(view, arg) {
    VIEW = view; D.classList.toggle('wide', view === 'teacher');
    $('fbsub').textContent = view === 'teacher' ? 'Мұғалімнің талдау панелі' : 'Пікірің платформаны жақсартады';
    var b = $('fbbody'); b.scrollTop = 0;
    ({ home: home, review: review, idea: simple, bug: simple, help: simple, done: doneView, mine: mine, pin: pinView, teacher: teacher })[view](b, arg || view);
  }

  /* ---------- Оқушы: басты бет ---------- */
  function home(b) {
    var mine = LS.get('fb-mine', []), box = LS.get('fb-outbox', []);
    b.innerHTML = '<div class="fbacts">' +
      act('review', '💬', 'Пікір қалдыру', '5 қысқа сұрақ · 1 минут') + act('idea', '💡', 'Өз идеямды ұсыну', 'Қандай жаңа мүмкіндік керек?') +
      act('bug', '🐛', 'Қате туралы хабарлау', 'Бірдеңе дұрыс істемей ме?') + act('help', '❓', 'Көмек сұрау', 'Мұғалімге сұрақ жібер') + '</div>' +
      '<button type="button" class="fbmine" data-go="mine"><span>📬 Менің хабарламаларым</span><b>' + mine.length + '</b></button>' +
      (box.length ? '<p class="fbnote">⏳ ' + box.length + ' хабарлама интернет қосылғанда өзі жіберіледі.</p>' : '') +
      '<button type="button" class="fbteach" data-go="teacher">🔒 Мұғалім панелі</button>';
    b.querySelectorAll('[data-go]').forEach(function (el) { el.onclick = function () { var v = el.dataset.go; render(v === 'teacher' ? (pin() ? 'teacher' : 'pin') : v); }; });
  }
  function act(v, ic, t, s) { return '<button type="button" class="fbact" data-go="' + v + '"><span class="fbic">' + ic + '</span><b>' + t + '</b><small>' + s + '</small></button>'; }
  function back() { return '<button type="button" class="fbback">← Артқа</button>'; }
  function anonBox() {
    var p = ctx().prof;
    return '<label class="fbanon"><input type="checkbox" id="fbanon"><span class="sw"></span><span><b>Анонимді жіберу</b><small id="fbanonh">' + (p && p.name ? 'Атың көрсетіледі: ' + esc(p.name) + (p.cls ? ', ' + esc(p.cls) : '') : 'Атың сақталмайды') + '</small></span></label>';
  }
  function wireAnon(b) { var a = b.querySelector('#fbanon'), h = b.querySelector('#fbanonh'), p = ctx().prof; if (!a) return; a.onchange = function () { h.textContent = a.checked ? 'Атың, сыныбың сақталмайды. Мұғалім жауабын тек осы құрылғыда көресің.' : (p && p.name ? 'Атың көрсетіледі: ' + p.name + (p.cls ? ', ' + p.cls : '') : 'Атың сақталмайды'); }; }

  /* ---------- Оқушы: 5 сұрақты сауалнама ---------- */
  function review(b) {
    var st = { rating: 0, ease: 0, fav: [] };
    b.innerHTML = back() + '<form class="fbform" novalidate>' +
      q('1. BioMax AI платформасы саған ұнай ма?', '<div class="fbchips big" data-k="rating">' + RATE.map(function (r) { return '<button type="button" data-v="' + r[0] + '"><span>' + r[1] + '</span>' + r[2] + '</button>'; }).join('') + '</div>') +
      q('2. Сабақ материалдарын түсіну қаншалықты оңай?', '<div class="fbchips" data-k="ease">' + EASE.map(function (r) { return '<button type="button" data-v="' + r[0] + '"><span>' + r[1] + '</span>' + r[2] + '</button>'; }).join('') + '</div>') +
      q('3. Қай модуль саған көбірек ұнайды? <small>(бірнешеуін таңдауға болады)</small>', '<div class="fbchips multi" data-k="fav">' + MODS.map(function (m) { return '<button type="button" data-v="' + m[0] + '">' + m[1] + '</button>'; }).join('') + '</div>') +
      q('4. Платформада нені жақсартқанымызды қалайсың?', '<textarea id="fbimp" rows="3" maxlength="1200" placeholder="Мысалы: дауыс жылдамырақ болса…"></textarea>') +
      q('5. Қандай жаңа функция қосқанымызды қалайсың?', '<textarea id="fbfeat" rows="3" maxlength="1200" placeholder="Өз идеяңды жаз…"></textarea>') +
      anonBox() + '<p class="fberr" id="fberr" role="alert"></p><button class="pri fbsend" type="submit">Жіберу</button></form>';
    b.querySelector('.fbback').onclick = function () { render('home'); };
    wireAnon(b);
    b.querySelectorAll('.fbchips').forEach(function (g) {
      var k = g.dataset.k;
      g.querySelectorAll('button').forEach(function (btn) {
        btn.onclick = function () {
          var v = k === 'fav' ? btn.dataset.v : +btn.dataset.v;
          if (k === 'fav') { var i = st.fav.indexOf(v); if (i < 0) st.fav.push(v); else st.fav.splice(i, 1); btn.setAttribute('aria-pressed', i < 0); }
          else { st[k] = v; g.querySelectorAll('button').forEach(function (o) { o.setAttribute('aria-pressed', o === btn); }); }
        };
      });
    });
    submitWire(b, function () {
      var p = { type: 'review', rating: st.rating, ease: st.ease, fav: st.fav, improve: b.querySelector('#fbimp').value, feature: b.querySelector('#fbfeat').value };
      if (!p.rating && !p.ease && !p.fav.length && !p.improve.trim() && !p.feature.trim()) return 'Кем дегенде бір сұраққа жауап бер 🙂';
      return p;
    });
  }
  function q(t, body) { return '<fieldset class="fbq"><legend>' + t + '</legend>' + body + '</fieldset>'; }

  /* ---------- Оқушы: идея / қате / көмек ---------- */
  function simple(b, type) {
    var cfg = {
      idea: ['💡 Өз идеямды ұсыну', 'Платформаға не қосқанымызды қалайсың? Ойыңды еркін жаз.', 'Мысалы: генетикадан ойын болса…'],
      bug: ['🐛 Қате туралы хабарлау', 'Не болды? Қай бөлімде? Не істегенде? Құрылғы түрі өзі жазылады.', 'Мысалы: «Тыңдау» басқанда дауыс тоқтап қалады…'],
      help: ['❓ Көмек сұрау', 'Мұғаліміңе сұрақ жібер. Жылдам жауап керек болса, BioBot-тан да сұрай аласың.', 'Сұрағыңды жаз…']
    }[type], c = ctx();
    b.innerHTML = back() + '<form class="fbform" novalidate><h3 class="fbh3">' + cfg[0] + '</h3><p class="fbp">' + cfg[1] + '</p>' +
      '<textarea id="fbtext" rows="6" maxlength="2000" placeholder="' + cfg[2] + '"></textarea>' +
      '<p class="fbctx">📍 ' + esc(c.grade + '-сынып · ' + (MODN[c.module] || 'Басты бет') + ' · ' + c.topic) + (type === 'bug' ? ' · 📱 ' + c.device : '') + '</p>' +
      anonBox() + '<p class="fberr" id="fberr" role="alert"></p><button class="pri fbsend" type="submit">Жіберу</button></form>';
    b.querySelector('.fbback').onclick = function () { render('home'); };
    wireAnon(b);
    submitWire(b, function () { var t = b.querySelector('#fbtext').value.trim(); if (t.length < 3) return 'Бірнеше сөз жаз 🙂'; return { type: type, text: t }; });
    setTimeout(function () { var t = b.querySelector('#fbtext'); t && t.focus(); }, 60);
  }

  /* Ортақ жіберу: id бір рет жасалады → қайта басқанда да, қайта жібергенде де екі рет сақталмайды */
  function submitWire(b, collect) {
    var form = b.querySelector('form'), btn = b.querySelector('.fbsend'), err = b.querySelector('#fberr'), id = newId();
    form.onsubmit = function (e) {
      e.preventDefault(); if (btn.disabled) return;
      var p = collect(); if (typeof p === 'string') { err.textContent = p; return; }
      var c = ctx(), anon = b.querySelector('#fbanon') && b.querySelector('#fbanon').checked;
      p.id = id; p.grade = c.grade; p.module = c.module; p.topic = c.topic; p.device = c.device; p.anon = !!anon;
      if (!anon && c.prof && !c.prof.teacher) { p.name = c.prof.name; p.cls = c.prof.cls; p.code = c.prof.code; }
      btn.disabled = true; btn.textContent = 'Жіберілуде…'; err.textContent = '';
      send(p).then(function () { remember(p); render('done', 'ok'); })
        .catch(function (e) {
          if (e && e.status && e.status < 500) { btn.disabled = false; btn.textContent = 'Жіберу'; err.textContent = e.code === 'empty' ? 'Мәтін бос болмауы керек.' : 'Жіберу мүмкін болмады (' + e.code + ').'; return; }
          var box = LS.get('fb-outbox', []); if (!box.some(function (x) { return x.id === p.id; })) box.push(p); LS.set('fb-outbox', box); remember(p); render('done', 'queued');
        });
    };
  }
  function doneView(b, how) {
    b.innerHTML = '<div class="fbdone"><div class="fbok">' + (how === 'queued' ? '⏳' : '🎉') + '</div><h3>' + (how === 'queued' ? 'Сақталды!' : 'Рахмет!') + '</h3><p>' +
      (how === 'queued' ? 'Интернет байланысы жоқ. Хабарламаң осы құрылғыда сақталды және байланыс қалпына келгенде өзі жіберіледі.' : 'Пікірің мұғаліміңе жетті. Жауап берілсе, «Менің хабарламаларым» бөлімінде көресің.') +
      '</p><div class="fbrow"><button type="button" data-go="mine">📬 Менің хабарламаларым</button><button type="button" class="pri" data-go="close">Жабу</button></div></div>';
    b.querySelectorAll('[data-go]').forEach(function (el) { el.onclick = function () { if (el.dataset.go === 'close') D.close(); else render('mine'); }; });
  }

  /* ---------- Оқушы: өз хабарламалары және мұғалімнің жауаптары ---------- */
  function mine(b) {
    var list = LS.get('fb-mine', []), box = LS.get('fb-outbox', []).map(function (x) { return x.id; });
    b.innerHTML = back() + '<h3 class="fbh3">📬 Менің хабарламаларым</h3>' + (list.length ? '<div class="fblist" id="fbml">' + list.map(function (m) {
      return '<div class="fbitem" data-id="' + esc(m.id) + '"><div class="fbmeta"><span class="fbtag t-' + m.type + '">' + TYPE[m.type][0] + ' ' + TYPE[m.type][1] + '</span><time>' + when(m.t) + '</time><span class="fbst">' + (box.indexOf(m.id) >= 0 ? '⏳ Жіберілмеген' : '…') + '</span></div><p>' + esc(m.preview || '—') + '</p><div class="fbrep" hidden></div></div>';
    }).join('') + '</div>' : '<p class="fbempty">Әзірге хабарлама жоқ. Пікір қалдырсаң, осында мұғалімнің жауабы шығады.</p>');
    b.querySelector('.fbback').onclick = function () { render('home'); };
    var ids = list.map(function (m) { return m.id; }).filter(function (id) { return box.indexOf(id) < 0; });
    if (!ids.length) return;
    fetch(API + '?tickets=' + ids.join(','), { cache: 'no-store' }).then(function (r) { return r.json(); }).then(function (d) {
      (d.items || []).forEach(function (it) {
        var el = b.querySelector('[data-id="' + it.id + '"]'); if (!el) return;
        el.querySelector('.fbst').textContent = it.reply ? '✅ Жауап берілді' : STATUS[it.status] === 'Жаңа' ? '📨 Жіберілді' : '👀 ' + (STATUS[it.status] || '');
        if (it.reply) { var r = el.querySelector('.fbrep'); r.hidden = false; r.innerHTML = '<b>👩‍🏫 Мұғалімнің жауабы</b><p>' + esc(it.reply) + '</p><time>' + when(it.replyAt) + '</time>'; }
      });
    }).catch(function () {});
  }

  /* ---------- Мұғалім: PIN ---------- */
  function pin() { try { return sessionStorage.getItem('jpinv') || ''; } catch (e) { return ''; } }
  function pinView(b) {
    b.innerHTML = back() + '<form class="fbform fbpin"><h3 class="fbh3">🔒 Мұғалім панелі</h3><p class="fbp">Кері байланыстарды көру үшін мұғалімнің PIN-кодын енгізіңіз.</p><input id="fbpin" type="password" inputmode="numeric" autocomplete="off" placeholder="PIN-код"><p class="fberr" id="fberr" role="alert"></p><button class="pri fbsend" type="submit">Ашу</button></form>';
    b.querySelector('.fbback').onclick = function () { render('home'); };
    var f = b.querySelector('form'), i = b.querySelector('#fbpin'), err = b.querySelector('#fberr');
    setTimeout(function () { i.focus(); }, 60);
    f.onsubmit = function (e) {
      e.preventDefault(); var v = i.value.trim(); if (!v) return; err.textContent = 'Тексерілуде…';
      fetch(API + '?pin=' + encodeURIComponent(v), { cache: 'no-store' }).then(function (r) {
        if (r.status === 401) throw 0; if (!r.ok) throw 1; return r.json();
      }).then(function (d) { try { sessionStorage.setItem('jpinv', v); } catch (x) {} TEACH.items = d.items || []; render('teacher', 'loaded'); })
        .catch(function (x) { err.textContent = x === 0 ? 'PIN-код қате.' : 'Сервермен байланыс жоқ.'; i.select(); });
    };
  }

  /* ---------- Мұғалім: талдау панелі ---------- */
  function teacher(b, how) {
    b.innerHTML = '<div class="fbt-bar">' +
      sel('grade', 'Сынып', [[0, 'Барлығы'], [7, '7-сынып'], [8, '8-сынып']]) + sel('period', 'Кезең', [['day', 'Бүгін'], ['week', 'Апта'], ['month', 'Ай'], ['all', 'Барлығы']]) +
      sel('status', 'Күйі', [['all', 'Барлығы'], ['new', 'Жаңа'], ['seen', 'Қаралған'], ['done', 'Шешілді']]) + sel('type', 'Санаты', [['all', 'Барлығы'], ['review', '💬 Пікір'], ['idea', '💡 Идея'], ['bug', '🐛 Қате'], ['help', '❓ Көмек']]) +
      '<div class="fbt-btns"><button type="button" id="fbref">🔄 Жаңарту</button><button type="button" id="fbcsv">⬇ CSV</button><button type="button" class="pri" id="fbai">✨ ЖИ талдауы</button></div></div><div id="fbtdash"><p class="fbempty">Жүктелуде…</p></div>';
    b.querySelectorAll('.fbt-bar select').forEach(function (s) { s.value = String(TEACH.filter[s.dataset.k]); s.onchange = function () { TEACH.filter[s.dataset.k] = isNaN(+s.value) || s.dataset.k !== 'grade' ? s.value : +s.value; TEACH.ai = null; dash(); }; });
    b.querySelector('#fbref').onclick = function () { load(); };
    b.querySelector('#fbcsv').onclick = csv;
    b.querySelector('#fbai').onclick = aiRun;
    if (how === 'loaded') dash(); else load();
  }
  function sel(k, label, opts) { return '<label class="sel"><span>' + label + '</span><select data-k="' + k + '">' + opts.map(function (o) { return '<option value="' + o[0] + '">' + o[1] + '</option>'; }).join('') + '</select></label>'; }
  function load() {
    var box = $('fbtdash'); if (box) box.innerHTML = '<p class="fbempty">Жүктелуде…</p>';
    fetch(API + '?pin=' + encodeURIComponent(pin()), { cache: 'no-store' }).then(function (r) { if (r.status === 401) { try { sessionStorage.removeItem('jpinv'); } catch (e) {} render('pin'); throw 0; } return r.json(); })
      .then(function (d) { TEACH.items = d.items || []; dash(); }).catch(function (e) { if (e !== 0 && $('fbtdash')) $('fbtdash').innerHTML = '<p class="fbempty">Сервермен байланыс жоқ.</p>'; });
  }
  function filtered() {
    var f = TEACH.filter, days = { day: 1, week: 7, month: 30 }[f.period] || 0, now = Date.now();
    return TEACH.items.filter(function (r) { return (!f.grade || r.grade === f.grade) && (!days || now - r.t < days * 864e5) && (f.status === 'all' || r.status === f.status) && (f.type === 'all' || r.type === f.type); });
  }
  var STOP = 'және мен бен пен мен де да та те ма ме ба бе па пе бұл осы сол бір өте көп аз үшін керек болса болып болады жоқ бар еді ғой қой онда ол біз сіз сен мені маған бізге платформа платформада платформаның'.split(' ');
  function words(list) {
    var c = {}; list.forEach(function (r) { [r.improve, r.feature, r.type === 'idea' ? r.text : ''].join(' ').toLowerCase().replace(/[^a-zа-яәғқңөұүһі\s-]/g, ' ').split(/\s+/).forEach(function (w) { if (w.length > 3 && STOP.indexOf(w) < 0) c[w] = (c[w] || 0) + 1; }); });
    return Object.entries(c).filter(function (e) { return e[1] > 1; }).sort(function (a, b) { return b[1] - a[1]; }).slice(0, 12);
  }
  function bars(rows, total, cls) {
    var max = Math.max(1, Math.max.apply(null, rows.map(function (r) { return r[2]; })));
    return '<div class="fbbars ' + (cls || '') + '">' + rows.map(function (r) {
      var pct = total ? Math.round(100 * r[2] / total) : 0;
      return '<div class="fbbar"><span class="l">' + r[0] + ' ' + r[1] + '</span><span class="tr"><i style="width:' + Math.round(100 * r[2] / max) + '%"></i></span><b>' + r[2] + (total ? ' · ' + pct + '%' : '') + '</b></div>';
    }).join('') + '</div>';
  }
  function dash() {
    var box = $('fbtdash'); if (!box) return;
    var L = filtered(), all = TEACH.items, rev = L.filter(function (r) { return r.type === 'review'; });
    var rated = rev.filter(function (r) { return r.rating; }), eased = rev.filter(function (r) { return r.ease; });
    var fav = {}; rev.forEach(function (r) { (r.fav || []).forEach(function (m) { fav[m] = (fav[m] || 0) + 1; }); });
    var top = Object.entries(fav).sort(function (a, b) { return b[1] - a[1]; })[0];
    var pos = rated.length ? Math.round(100 * rated.filter(function (r) { return r.rating <= 2; }).length / rated.length) : null;
    var hard = eased.length ? Math.round(100 * eased.filter(function (r) { return r.ease === 3; }).length / eased.length) : null;
    var newN = all.filter(function (r) { return r.status === 'new'; }).length, W = words(L);
    var days = TEACH.filter.period === 'month' ? 30 : TEACH.filter.period === 'day' ? 1 : 7, now = new Date(); now.setHours(0, 0, 0, 0);
    var perDay = []; for (var i = days - 1; i >= 0; i--) { var d0 = now.getTime() - i * 864e5; perDay.push([new Date(d0), L.filter(function (r) { return r.t >= d0 && r.t < d0 + 864e5; }).length]); }
    var pmax = Math.max(1, Math.max.apply(null, perDay.map(function (p) { return p[1]; })));
    box.innerHTML =
      (newN ? '<p class="fbnew">🔔 ' + newN + ' жаңа (қаралмаған) хабарлама бар</p>' : '') +
      '<div class="fbkpi">' +
      kpi('Жалпы пікір', L.length, 'сүзгі бойынша') + kpi('Позитивті', pos == null ? '—' : pos + '%', '🤩/😊 бағалар', pos != null && pos >= 60 ? 'good' : '') +
      kpi('Қиындық көретін', hard == null ? '—' : hard + '%', '«Қиын» деп жауап бергендер', hard != null && hard >= 30 ? 'warn' : '') + kpi('Ең танымал модуль', top ? MODN[top[0]] : '—', top ? top[1] + ' рет таңдалды' : 'дерек жоқ') +
      kpi('Ұсыныстар', L.filter(function (r) { return r.type === 'idea'; }).length, 'идея жіберілді') + kpi('Қате хабарламалары', L.filter(function (r) { return r.type === 'bug'; }).length, 'тексеру керек', L.some(function (r) { return r.type === 'bug' && r.status !== 'done'; }) ? 'warn' : '') +
      kpi('Көмек сұраулар', L.filter(function (r) { return r.type === 'help'; }).length, 'жауап күтеді: ' + L.filter(function (r) { return r.type === 'help' && !r.reply; }).length) + '</div>' +
      (L.length ? '<div class="fbcharts">' +
        card('Платформа ұнай ма?', bars(RATE.map(function (r) { return [r[1], r[2], rated.filter(function (x) { return x.rating === r[0]; }).length]; }), rated.length)) +
        card('Материалды түсіну', bars(EASE.map(function (r) { return [r[1], r[2], eased.filter(function (x) { return x.ease === r[0]; }).length]; }), eased.length)) +
        card('Модульдер бойынша салыстыру', bars(MODS.map(function (m) { return ['', m[1], fav[m[0]] || 0]; }).sort(function (a, b) { return b[2] - a[2]; }), 0, 'fbm')) +
        card('Белсенділік (' + (days === 1 ? 'бүгін' : 'соңғы ' + days + ' күн') + ')', '<div class="fbcols">' + perDay.map(function (p) { return '<div class="c" title="' + p[0].toLocaleDateString('kk-KZ') + ': ' + p[1] + '"><i style="height:' + Math.max(3, Math.round(100 * p[1] / pmax)) + '%"></i><span>' + (days <= 7 ? p[0].getDate() : '') + '</span></div>'; }).join('') + '</div>') +
        card('Санаттар', bars(Object.keys(TYPE).map(function (k) { return [TYPE[k][0], TYPE[k][1], L.filter(function (r) { return r.category === k; }).length]; }), L.length)) +
        card('Жиі кездесетін сөздер (ұсыныстарда)', W.length ? '<div class="fbwords">' + W.map(function (w) { return '<span style="--w:' + Math.min(1, w[1] / W[0][1]) + '">' + esc(w[0]) + ' <b>' + w[1] + '</b></span>'; }).join('') + '</div>' : '<p class="fbempty sm">Әзірге қайталанатын сөздер жоқ.</p>') +
        '</div>' : '') +
      '<div id="fbaibox">' + aiHTML() + '</div>' +
      '<h3 class="fbh3">Пікірлер <small>(' + L.length + ')</small></h3>' + (L.length ? '<div class="fblist">' + L.map(row).join('') + '</div>' : '<p class="fbempty">Таңдалған сүзгі бойынша пікір жоқ.</p>');
    box.querySelectorAll('.fbitem.t').forEach(function (el) { el.querySelector('.fbhead').onclick = function () { TEACH.open = TEACH.open === el.dataset.id ? null : el.dataset.id; dash(); }; wireRow(el); });
  }
  function kpi(t, v, s, cls) { return '<div class="fbk ' + (cls || '') + '"><span>' + t + '</span><b>' + esc(v) + '</b><small>' + esc(s) + '</small></div>'; }
  function card(t, body) { return '<div class="fbcard"><h4>' + t + '</h4>' + body + '</div>'; }
  function row(r) {
    var who = r.anon ? '🕶 Анонимді оқушы' : '👤 ' + esc(r.name || 'Аты белгісіз') + (r.cls ? ' · ' + esc(r.cls) : '');
    var body = r.type === 'review'
      ? [r.rating ? 'Платформа: ' + RATE.filter(function (x) { return x[0] === r.rating; }).map(function (x) { return x[1] + ' ' + x[2]; })[0] : '', r.ease ? 'Түсіну: ' + EASE.filter(function (x) { return x[0] === r.ease; }).map(function (x) { return x[1] + ' ' + x[2]; })[0] : '', r.fav && r.fav.length ? 'Ұнайтын модульдер: ' + r.fav.map(function (m) { return MODN[m]; }).join(', ') : '', r.improve ? 'Жақсарту: ' + r.improve : '', r.feature ? 'Жаңа функция: ' + r.feature : ''].filter(Boolean)
      : [r.text];
    var isOpen = TEACH.open === r.id;
    return '<div class="fbitem t ' + (r.status === 'new' ? 'is-new' : '') + (isOpen ? ' open' : '') + '" data-id="' + esc(r.id) + '"><button type="button" class="fbhead"><span class="fbtag t-' + r.category + '">' + TYPE[r.category][0] + ' ' + TYPE[r.category][1] + '</span><span class="who">' + who + '</span><span class="g">' + (r.grade ? r.grade + '-сынып' : '') + '</span><time>' + when(r.t) + '</time><span class="fbst s-' + r.status + '">' + STATUS[r.status] + '</span></button>' +
      '<div class="fbprev">' + esc(body.join(' · ')).slice(0, 220) + '</div>' +
      (isOpen ? '<div class="fbopen"><ul>' + body.map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ul><p class="fbctx">📍 ' + esc((MODN[r.module] || '—') + ' · ' + (r.topic || '—') + (r.device ? ' · 📱 ' + r.device : '')) + '</p>' +
        '<label class="sel"><span>Санатын өзгерту</span><select class="fbcat">' + Object.keys(TYPE).map(function (k) { return '<option value="' + k + '"' + (k === r.category ? ' selected' : '') + '>' + TYPE[k][0] + ' ' + TYPE[k][1] + '</option>'; }).join('') + '</select></label>' +
        '<label class="fblab">Оқушыға жауап' + (r.anon ? ' <small>(анонимді оқушы жауапты өз құрылғысында көреді)</small>' : '') + '<textarea class="fbreply" rows="3" maxlength="1500" placeholder="Жауабыңызды жазыңыз…">' + esc(r.reply || '') + '</textarea></label>' +
        '<div class="fbrow"><button type="button" class="pri" data-a="reply">Жауапты сақтау</button><button type="button" data-a="seen">👀 Қаралды</button><button type="button" data-a="done">✅ Шешілді</button></div><p class="fberr" role="alert"></p></div>' : '') + '</div>';
  }
  function wireRow(el) {
    if (!el.classList.contains('open')) return;
    var id = el.dataset.id, err = el.querySelector('.fberr');
    var patch = function (data) {
      err.textContent = 'Сақталуда…';
      return fetch(API + '?pin=' + encodeURIComponent(pin()), { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(Object.assign({ id: id }, data)) })
        .then(function (r) { if (!r.ok) throw r.status; return r.json(); })
        .then(function (d) { TEACH.items = TEACH.items.map(function (x) { return x.id === id ? Object.assign({}, x, d.item) : x; }); err.textContent = ''; dash(); })
        .catch(function (s) { err.textContent = s === 401 ? 'PIN-код ескірді — қайта кіріңіз.' : 'Сақтау мүмкін болмады.'; });
    };
    el.querySelector('[data-a=reply]').onclick = function () { patch({ reply: el.querySelector('.fbreply').value }); };
    el.querySelector('[data-a=seen]').onclick = function () { patch({ status: 'seen' }); };
    el.querySelector('[data-a=done]').onclick = function () { patch({ status: 'done' }); };
    el.querySelector('.fbcat').onchange = function (e) { patch({ category: e.target.value }); };
  }
  function csv() {
    var L = filtered(), q = function (v) { return '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"'; };
    var H = ['Күні', 'Санаты', 'Күйі', 'Сынып', 'Оқушы', 'Сынып әрпі', 'Анонимді', 'Модуль', 'Тақырып', 'Платформа бағасы', 'Түсіну', 'Ұнайтын модульдер', 'Жақсарту', 'Жаңа функция', 'Мәтін', 'Құрылғы', 'Мұғалім жауабы'];
    var rows = L.map(function (r) { return [new Date(r.t).toLocaleString('kk-KZ'), TYPE[r.category][1], STATUS[r.status], r.grade || '', r.anon ? 'Анонимді' : r.name || '', r.anon ? '' : r.cls || '', r.anon ? 'иә' : 'жоқ', MODN[r.module] || '', r.topic, (RATE.filter(function (x) { return x[0] === r.rating; })[0] || [, , ''])[2], (EASE.filter(function (x) { return x[0] === r.ease; })[0] || [, , ''])[2], (r.fav || []).map(function (m) { return MODN[m]; }).join(', '), r.improve, r.feature, r.text, r.device, r.reply].map(q).join(';'); });
    var data = '\ufeff' + [H.map(q).join(';')].concat(rows).join('\r\n'), d = new Date();
    var fn = 'BioFeedback_' + d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0') + '.csv';
    (window.claude && window.claude.use ? window.claude.use('downloads') : Promise.resolve(null)).then(function (dl) {
      if (dl) return dl.save({ filename: fn, data: data });
      var a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([data], { type: 'text/csv' })); a.download = fn; a.click();
    });
  }
  function aiRun() {
    var btn = $('fbai'); btn.disabled = true; btn.textContent = '✨ Талдау жүріп жатыр…';
    TEACH.ai = { loading: true }; $('fbaibox').innerHTML = aiHTML();
    var f = TEACH.filter;
    fetch(API + '?pin=' + encodeURIComponent(pin()) + '&ai=1&grade=' + (f.grade || 0) + '&period=' + f.period, { cache: 'no-store' }).then(function (r) { if (!r.ok) throw r.status; return r.json(); })
      .then(function (d) { TEACH.ai = d; }).catch(function () { TEACH.ai = { insufficient: true, note: 'ЖИ талдауы қазір қолжетімсіз. Сәлден кейін қайталаңыз.' }; })
      .then(function () { btn.disabled = false; btn.textContent = '✨ ЖИ талдауы'; if ($('fbaibox')) $('fbaibox').innerHTML = aiHTML(); });
  }
  function aiHTML() {
    var a = TEACH.ai; if (!a) return '';
    if (a.loading) return '<div class="fbai"><h4>✨ ЖИ талдауы</h4><div class="fbsk"></div><div class="fbsk s"></div></div>';
    if (a.insufficient || !a.ai) return '<div class="fbai"><h4>✨ ЖИ талдауы</h4><p class="fbempty sm">' + esc(a.note || 'Дерек жеткіліксіз.') + '</p></div>';
    var x = a.ai, li = function (arr, f) { return (arr || []).length ? '<ul>' + arr.map(f).join('') + '</ul>' : '<p class="fbempty sm">Пікірлерде аталмаған.</p>'; };
    return '<div class="fbai"><h4>✨ ЖИ талдауы <small>· ' + a.based_on + ' нақты пікір негізінде</small></h4><p class="fbsum">' + esc(x.summary) + '</p><div class="fbaigrid">' +
      '<div><h5>⚠️ Қиындық туғызатын тақырыптар</h5>' + li(x.difficulties, function (d) { return '<li><b>' + esc(d.topic) + '</b>' + (d.mentions ? ' <small>(' + esc(d.mentions) + ' пікір)</small>' : '') + '<br><small>' + esc(d.evidence || '') + '</small></li>'; }) + '</div>' +
      '<div><h5>💡 Жиі ұсыныстар</h5>' + li(x.suggestions, function (s) { return '<li><b>' + esc(s.theme) + '</b>' + (s.mentions ? ' <small>(' + esc(s.mentions) + ')</small>' : '') + ((s.examples || []).length ? '<br><small>«' + esc(s.examples[0]) + '»</small>' : '') + '</li>'; }) + '</div>' +
      '<div><h5>🐛 Қателер</h5>' + li(x.bugs, function (s) { return '<li>' + esc(s) + '</li>'; }) + '</div>' +
      '<div><h5>🚀 Жақсарту ұсыныстары</h5>' + li(x.recommendations, function (s) { return '<li>' + esc(s) + '</li>'; }) + '</div></div>' +
      '<div class="fbweek"><h5>📄 Апталық есеп</h5><p>' + esc(x.weekly_report) + '</p></div><p class="fbnote">ЖИ тек жиналған пікірлерге сүйенеді. Сандар (пайыздар, саны) сервердің өзі есептеген нақты статистика.</p></div>';
  }

  /* ---------- Кіру нүктелері ---------- */
  function boot() {
    var btn = $('fbBtn'); if (btn) btn.onclick = function () { open('home'); };
    /* Мұғалімнің Live журналынан тікелей кіру */
    var jt = document.querySelector('#jour .jtop');
    if (jt && !$('fbFromJ')) { var b = document.createElement('button'); b.type = 'button'; b.id = 'fbFromJ'; b.className = 'fbj'; b.textContent = '💬 Кері байланыс'; b.onclick = function () { $('jour').close(); open(pin() ? 'teacher' : 'pin'); }; jt.insertBefore(b, $('jclose')); }
    flushOutbox();
    addEventListener('online', function () { flushOutbox(); });
  }
  window.BioFeedback = { open: open };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})();
