/* BioMax AI — дербес сайт адаптері.
   Беттің ішкі коды бұрынғы `claude.use(...)` интерфейсін шақырады; бұл файл оны
   өз серверіміздің /api/* функцияларына (Vercel / Netlify) және браузердің өз
   мүмкіндіктеріне (Web Speech API, файл жүктеу) қосады. */
(function () {
  var API = (window.BIOMAX_API || '') + '/api';
  /* Құрылғының кездейсоқ id-і: сервердегі сұрау шегі әр оқушыға бөлек есептеледі (жеке дерек емес) */
  var UID = (function () { try { var v = localStorage.getItem('bz:uid'); if (!v) { v = Math.random().toString(36).slice(2) + Date.now().toString(36); localStorage.setItem('bz:uid', v); } return v; } catch (e) { return 'na'; } })();
  var JH = { 'Content-Type': 'application/json', 'x-biomax-uid': UID };
  window.BIOMAX_API_BASE = API;

  /* /api/health жоқ болса (404 немесе HTML қайтса) — серверлік функциялар жарияланбаған (мысалы, Netlify Drag & Drop) */
  var health = fetch(API + '/health', { cache: 'no-store' })
    .then(function (r) {
      var ct = r.headers.get('content-type') || '';
      if (!r.ok || ct.indexOf('json') < 0) return { noFunctions: true };
      return r.json();
    })
    .catch(function () { return { noFunctions: true }; })
    .then(function (h) {
      if (h.noFunctions) console.warn('[BioMax] /api/health табылмады: серверлік функциялар жарияланбаған. Drag & Drop функцияларды құрастырмайды — GitHub немесе Netlify CLI арқылы жариялаңыз.');
      else if ((h.missing && h.missing.length) || (h.warn && h.warn.length)) console.warn('[BioMax] Баптау:', h.missing, h.warn);
      return h;
    });
  window.BIOMAX_HEALTH = health;

  var uid = (function () {
    try {
      var v = localStorage.getItem('bz:uid');
      if (!v) {
        v = (window.crypto && crypto.randomUUID) ? crypto.randomUUID() : (Date.now().toString(36) + Math.random().toString(36).slice(2));
        localStorage.setItem('bz:uid', v);
      }
      return v;
    } catch (e) { return 'anon-' + Date.now().toString(36); }
  })();

  /* Жауап басындағы сәлемдесуді алып тастау (BioBot бір рет қана сәлемдеседі) */
  var GREET = /^\s*(?:(?:сәлем(?:етсіз\s*бе|етсің\s*бе)?|салем|сәлеметсіздер\s*бе|қайырлы\s+(?:күн|таң|кеш)|ассалаумағалейкум|армысың|привет|здравствуй(?:те)?|hello|hi)(?![а-яәғқңөұүһіa-z])(?:\s*,?\s*(?:достым|досым|балалар|оқушы|қымбаттым))?\s*[!.,:;)]*\s*(?:[\u{1F300}-\u{1FAFF}\u2600-\u27BF]\uFE0F?\s*)*)+/iu;
  function noGreet(t) { var r = String(t || '').replace(GREET, ''); return r ? r.charAt(0).toUpperCase() + r.slice(1) : r; }
  function noGreetObj(o) { if (typeof o === 'string') return noGreet(o); if (Array.isArray(o)) return o; if (o && typeof o === 'object') { for (var k in o) if (typeof o[k] === 'string' && /reply|text|answer|question|explanation/i.test(k)) o[k] = noGreet(o[k]); } return o; }
  window.BIOMAX_NOGREET = noGreet;

  /* ---- BioBot: /api/chat ---- */
  function toMsgs(input) { return typeof input === 'string' ? [{ role: 'user', content: input }] : input; }
  function chat(messages, opts, json, attempt) {
    opts = opts || {};
    attempt = attempt || 0;
    return fetch(API + '/chat', {
      method: 'POST',
      headers: JH,
      body: JSON.stringify({ messages: messages, json: !!json, tier: opts.modelTier || 'default', shared: !!opts.shared, refresh: !!opts.refresh, qa: opts.qa || undefined }),
      signal: opts.signal
    }).then(function (r) {
      if (r.ok) return r.json();
      return r.json().catch(function () { return {}; }).then(function (d) {
        console.warn('[BioMax] /api/chat', r.status, r.headers.get('x-biomax-runtime') || '', d.status || '', d.detail || '');
        /* уақыт бітсе не жауап бұзылса — бір рет автоматты қайталаймыз */
        /* уақыт бітсе, жауап бұзылса немесе шектеу (429) болса — сәл күтіп, бір рет автоматты қайталаймыз */
        if (attempt < 1 && r.status !== 403 && r.status !== 400) return new Promise(function (ok) { setTimeout(ok, r.status === 429 ? 3500 : 1200); }).then(function () { return chat(messages, opts, json, attempt + 1); }).then(function (t) { return { text: t }; });
        throw { code: r.status === 429 ? 'rate_limited' : 'unavailable' };
      });
    }).then(function (d) { if (d && d.qa && opts.onQa) try { opts.onQa(d.qa); } catch (e) {} return d.text || ''; });
  }
  function parseJSON(t) {
    var a = t.indexOf('{'), b = t.lastIndexOf('}');
    if (a < 0 || b < a) throw { code: 'bad_json' };
    return JSON.parse(t.slice(a, b + 1));
  }
  /* Ағынды жауап: сөздер келген бойда onText арқылы экранға шығады */
  function streamChat(messages, opts) {
    return fetch(API + '/chat', {
      method: 'POST', headers: JH,
      body: JSON.stringify({ messages: messages, stream: true, qa: opts.qa || undefined }), signal: opts.signal
    }).then(function (r) {
      var ct = r.headers.get('content-type') || '';
      if (!r.ok || ct.indexOf('text/plain') < 0 || !r.body) return null; /* ағын жоқ — кәдімгі жол */
      var qh = r.headers.get('x-biomax-qa'); if (qh && opts.onQa) try { var qp = qh.split('|'); opts.onQa({ tk: decodeURIComponent(qp[0]), s: decodeURIComponent(qp[1] || '') }); } catch (e) {}
      var rd = r.body.getReader(), dec = new TextDecoder(), text = '';
      function pump() {
        return rd.read().then(function (x) {
          if (x.done) { if (!text) throw { code: 'empty' }; return noGreet(text); }
          var d = dec.decode(x.value, { stream: true }); text += d;
          if (opts.onText && text.length > 12) opts.onText({ text: noGreet(text), delta: d });
          return pump();
        });
      }
      return pump();
    }).catch(function (e) { if (opts.signal && opts.signal.aborted) throw e; return null; });
  }
  var sample = function (input, opts) {
    opts = opts || {};
    var msgs = toMsgs(input);
    return streamChat(msgs, opts).then(function (st) {
      if (st) return { text: st, truncated: false };
      return chat(msgs, opts, false).then(function (text) {
        text = noGreet(text);
        if (opts.onText) opts.onText({ text: text, delta: text });
        return { text: text, truncated: false };
      });
    });
  };
  sample.json = function (input, opts) { return chat(toMsgs(input), opts, true).then(parseJSON).then(noGreetObj); };
  /* оқушы базадағы жауапты «қате» деп белгілейді */
  sample.report = function (qa) { return fetch(API + '/chat', { method: 'POST', headers: JH, body: JSON.stringify({ report: qa }) }).then(function (r) { return r.ok; }).catch(function () { return false; }); };
  sample.limits = function () { return Promise.resolve({ images: false, webSearch: false }); };

  /* ---- Микрофон: Web Speech API (kk-KZ) ---- */
  function makeDictation() {
    var SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) return null;
    var rec = null, st = 'idle', H = { p: [], f: [], s: [] };
    function emit(k, v) { H[k].forEach(function (h) { try { h(v); } catch (e) {} }); }
    function set(s, reason) { st = s; emit('s', reason ? { state: s, reason: reason } : { state: s }); }
    return {
      start: function (o) {
        o = o || {};
        return new Promise(function (resolve, reject) {
          try {
            rec = new SR();
            rec.lang = (!o.language || o.language === 'kk') ? 'kk-KZ' : o.language;
            rec.interimResults = true;
            rec.continuous = true;
            rec.onstart = function () { set('listening'); resolve(); };
            rec.onresult = function (e) {
              var interim = '';
              for (var i = e.resultIndex; i < e.results.length; i++) {
                var r = e.results[i];
                if (r.isFinal) emit('f', { text: ' ' + r[0].transcript.trim() });
                else interim += r[0].transcript;
              }
              emit('p', { text: interim });
            };
            rec.onerror = function (e) {
              var c = (e.error === 'not-allowed' || e.error === 'service-not-allowed') ? 'not_granted'
                : e.error === 'language-not-supported' ? 'unavailable'
                : e.error === 'aborted' ? 'stopped' : 'upstream_error';
              if (st === 'starting') reject({ code: c });
              set('idle', c);
            };
            rec.onend = function () { if (st !== 'idle') set('idle', 'stopped'); };
            set('starting');
            rec.start();
          } catch (e) { reject({ code: 'unavailable' }); }
        });
      },
      stop: function () {
        return new Promise(function (resolve) {
          if (!rec || st === 'idle') return resolve();
          var prev = rec.onend;
          rec.onend = function () { if (prev) prev(); resolve(); };
          try { rec.stop(); } catch (e) { resolve(); }
        });
      },
      active: function () { return st !== 'idle'; },
      onPartial: function (h) { H.p.push(h); return function () {}; },
      onFinal: function (h) { H.f.push(h); return function () {}; },
      onState: function (h) { H.s.push(h); return function () {}; }
    };
  }

  /* ---- Микрофон (сервер арқылы): iPhone-да Apple қазақ тілін танымайды.
     Дыбысты WAV (16 кГц) етіп жазып, /api/stt-ге жібереміз (Gemini таниды). Үнсіздік 1,6 с болса — өзі тоқтайды. */
  var IS_IOS = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  function makeServerDictation() {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) return null;
    var AC = window.AudioContext || window.webkitAudioContext; if (!AC) return null;
    var st = 'idle', H = { p: [], f: [], s: [] }, ctx = null, stream = null, proc = null, src = null, chunks = [], rate = 44100, timer = null, heard = false, quiet = 0, stopping = null;
    function emit(k, v) { H[k].forEach(function (h) { try { h(v); } catch (e) {} }); }
    function set(x, reason) { st = x; emit('s', reason ? { state: x, reason: reason } : { state: x }); }
    function cleanup() {
      clearTimeout(timer);
      try { proc && proc.disconnect(); src && src.disconnect(); } catch (e) {}
      try { stream && stream.getTracks().forEach(function (t) { t.stop(); }); } catch (e) {}
      try { ctx && ctx.close(); } catch (e) {}
      proc = src = stream = ctx = null;
    }
    function encode() {
      var len = 0; chunks.forEach(function (c) { len += c.length; });
      var ratio = rate / 16000, outLen = Math.floor(len / ratio), pcm = new Int16Array(outLen), all = new Float32Array(len), o = 0;
      chunks.forEach(function (c) { all.set(c, o); o += c.length; });
      for (var i = 0; i < outLen; i++) { var a = Math.floor(i * ratio), b = Math.min(len, Math.floor((i + 1) * ratio)), sum = 0; for (var j = a; j < b; j++) sum += all[j]; var v = sum / Math.max(1, b - a); pcm[i] = Math.max(-1, Math.min(1, v)) * 0x7fff; }
      var buf = new ArrayBuffer(44 + pcm.length * 2), d = new DataView(buf);
      function w(off, str) { for (var k = 0; k < str.length; k++) d.setUint8(off + k, str.charCodeAt(k)); }
      w(0, 'RIFF'); d.setUint32(4, 36 + pcm.length * 2, true); w(8, 'WAVE'); w(12, 'fmt '); d.setUint32(16, 16, true); d.setUint16(20, 1, true); d.setUint16(22, 1, true);
      d.setUint32(24, 16000, true); d.setUint32(28, 32000, true); d.setUint16(32, 2, true); d.setUint16(34, 16, true); w(36, 'data'); d.setUint32(40, pcm.length * 2, true);
      new Int16Array(buf, 44).set(pcm);
      var bytes = new Uint8Array(buf), bin = '', step = 0x8000;
      for (var q = 0; q < bytes.length; q += step) bin += String.fromCharCode.apply(null, bytes.subarray(q, q + step));
      return btoa(bin);
    }
    function finish() {
      if (stopping) return stopping;
      stopping = new Promise(function (resolve) {
        var had = heard && chunks.length; cleanup();
        if (!had) { chunks = []; set('idle', 'stopped'); stopping = null; return resolve(); }
        set('processing'); emit('p', { text: ' ⏳' });
        var data = encode(); chunks = [];
        fetch(API + '/stt', { method: 'POST', headers: JH, body: JSON.stringify({ audio: data }) })
          .then(function (r) { return r.ok ? r.json() : { text: '' }; })
          .catch(function () { return { text: '' }; })
          .then(function (d) { emit('p', { text: '' }); if (d.text) emit('f', { text: ' ' + d.text }); set('idle', d.text ? 'stopped' : 'upstream_error'); stopping = null; resolve(); });
      });
      return stopping;
    }
    return {
      server: true,
      start: function () {
        if (st !== 'idle') return Promise.resolve();
        try { ctx = new AC(); } catch (e) { return Promise.reject({ code: 'unavailable' }); } /* қолмен басу кезінде жасалады (iOS талабы) */
        set('starting'); chunks = []; heard = false; quiet = 0;
        return navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true } }).then(function (s) {
          stream = s; rate = ctx.sampleRate; if (ctx.state === 'suspended') ctx.resume();
          src = ctx.createMediaStreamSource(s); proc = ctx.createScriptProcessor(4096, 1, 1);
          proc.onaudioprocess = function (e) {
            var x = e.inputBuffer.getChannelData(0); chunks.push(new Float32Array(x));
            var sum = 0; for (var i = 0; i < x.length; i += 4) sum += x[i] * x[i]; var rms = Math.sqrt(sum / (x.length / 4));
            if (rms > 0.02) { heard = true; quiet = 0; } else if (heard) { quiet += x.length / rate; if (quiet > 1.6) finish(); }
          };
          src.connect(proc); proc.connect(ctx.destination);
          timer = setTimeout(finish, 20000);
          set('listening');
        }).catch(function (e) { cleanup(); set('idle', 'not_granted'); throw { code: e && e.name === 'NotAllowedError' ? 'not_granted' : 'unavailable' }; });
      },
      stop: function () { return st === 'listening' ? finish() : Promise.resolve(); },
      active: function () { return st !== 'idle'; },
      onPartial: function (h) { H.p.push(h); return function () {}; },
      onFinal: function (h) { H.f.push(h); return function () {}; },
      onState: function (h) { H.s.push(h); return function () {}; }
    };
  }

  /* ---- Live журнал: /api/journal ---- */
  var db = {
    doc: function (path) {
      var id = String(path).split('/')[1];
      return {
        set: function (rec) {
          return fetch(API + '/journal', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ id: id, rec: rec })
          }).then(function (r) { if (!r.ok) throw { code: 'write_failed' }; });
        }
      };
    },
    collection: function () {
      function get() {
        var pin = '';
        try { pin = sessionStorage.getItem('jpinv') || ''; } catch (e) {}
        return fetch(API + '/journal?pin=' + encodeURIComponent(pin), { cache: 'no-store' }).then(function (r) {
          if (!r.ok) throw { code: r.status === 401 ? 'denied' : r.status === 429 ? 'locked' : 'read_failed' };
          return r.json();
        }).then(function (d) {
          return { docs: (d.rows || []).map(function (x) { return { exists: true, id: x.id, data: function () { return x; } }; }) };
        });
      }
      return {
        get: get,
        onSnapshot: function (cb, err) {
          var on = true;
          function tick() { if (!on) return; get().then(cb).catch(function (e) { if (err) err(e); }); }
          tick();
          var t = setInterval(tick, 5000);
          return function () { on = false; clearInterval(t); };
        }
      };
    }
  };

  /* ---- Файл жүктеу ---- */
  var downloads = {
    save: function (o) {
      var b = o.data instanceof Blob ? o.data : new Blob([o.data], { type: 'text/csv;charset=utf-8' });
      var u = URL.createObjectURL(b), a = document.createElement('a');
      a.href = u; a.download = o.filename; document.body.appendChild(a); a.click(); a.remove();
      setTimeout(function () { URL.revokeObjectURL(u); }, 4000);
      return Promise.resolve({ status: 'saved' });
    }
  };

  var user = { id: function () { return Promise.resolve(uid); }, isOwner: function () { return Promise.resolve(false); } };

  /* Сынып кодын серверде тексеру */
  window.BIOMAX_CHECK_CODE = function (code) {
    return fetch(API + '/journal?code=' + encodeURIComponent(code), { cache: 'no-store' }).then(function (r) { return r.ok ? r.json() : { ok: null }; }).then(function (d) { return d.ok; }).catch(function () { return null; });
  };

  window.claude = {
    use: function (name) {
      return health.then(function (h) {
        if (name === 'sample') return h.ai ? sample : null;
        if (name === 'dictation') { var web = makeDictation(); if (h.stt && (IS_IOS || !web)) return makeServerDictation() || web; return web || (h.stt ? makeServerDictation() : null); }
        if (name === 'db') return h.journal ? db : null;
        if (name === 'user') return user;
        if (name === 'downloads') return downloads;
        return null; /* tts — сайт өз бұлттық қазақ дауысын (/api/tts) қолданады */
      });
    }
  };
})();
