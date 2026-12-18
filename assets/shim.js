/* BioMax AI — дербес сайт адаптері.
   Беттің ішкі коды бұрынғы `claude.use(...)` интерфейсін шақырады; бұл файл оны
   өз серверіміздің /api/* функцияларына (Vercel / Netlify) және браузердің өз
   мүмкіндіктеріне (Web Speech API, файл жүктеу) қосады. */
(function () {
  var API = (window.BIOMAX_API || '') + '/api';
  window.BIOMAX_API_BASE = API;

  var health = fetch(API + '/health', { cache: 'no-store' })
    .then(function (r) { return r.ok ? r.json() : {}; })
    .catch(function () { return {}; });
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

  /* ---- Зерек AI: /api/chat ---- */
  function toMsgs(input) { return typeof input === 'string' ? [{ role: 'user', content: input }] : input; }
  function chat(messages, opts, json) {
    opts = opts || {};
    return fetch(API + '/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ messages: messages, json: !!json, tier: opts.modelTier || 'default' }),
      signal: opts.signal
    }).then(function (r) {
      if (r.status === 429) throw { code: 'rate_limited' };
      if (!r.ok) throw { code: 'unavailable' };
      return r.json();
    }).then(function (d) { return d.text || ''; });
  }
  function parseJSON(t) {
    var a = t.indexOf('{'), b = t.lastIndexOf('}');
    if (a < 0 || b < a) throw { code: 'bad_json' };
    return JSON.parse(t.slice(a, b + 1));
  }
  var sample = function (input, opts) {
    opts = opts || {};
    return chat(toMsgs(input), opts, false).then(function (text) {
      if (opts.onText) opts.onText({ text: text, delta: text });
      return { text: text, truncated: false };
    });
  };
  sample.json = function (input, opts) { return chat(toMsgs(input), opts, true).then(parseJSON); };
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
          if (!r.ok) throw { code: r.status === 401 ? 'denied' : 'read_failed' };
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

  window.claude = {
    use: function (name) {
      return health.then(function (h) {
        if (name === 'sample') return h.ai ? sample : null;
        if (name === 'dictation') return makeDictation();
        if (name === 'db') return h.journal ? db : null;
        if (name === 'user') return user;
        if (name === 'downloads') return downloads;
        return null; /* tts — сайт өз бұлттық қазақ дауысын (/api/tts) қолданады */
      });
    }
  };
})();
