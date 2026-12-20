/* BioMax AI — 🧊 3D Модель модулі (three.js r160).
   Шынайы көрініс: физикалық материалдар (PBR), студиялық жарық ортасы, табиғи пішін (шу арқылы деформация),
   кедір-бұдыр беткей, тілік (cutaway), жұмсақ көлеңке. Бөлікті басқанда анықтама шығады.
   Қаласаңыз, assets/models/<кілт>.glb файлын қойсаңыз — сол нақты модель жүктеледі (README қараңыз). */
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

let R = null;
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const rnd = (a, b) => a + Math.random() * (b - a);

/* ---------- Шу (noise): табиғи, біркелкі емес пішін үшін ---------- */
const P = new Uint8Array(512); { const p = [...Array(256).keys()]; for (let i = 255; i > 0; i--) { const j = (Math.random() * (i + 1)) | 0; [p[i], p[j]] = [p[j], p[i]]; } for (let i = 0; i < 512; i++) P[i] = p[i & 255]; }
const fade = t => t * t * t * (t * (t * 6 - 15) + 10), lerp = (a, b, t) => a + (b - a) * t;
function grad(h, x, y, z) { const u = h < 8 ? x : y, v = h < 4 ? y : (h === 12 || h === 14 ? x : z); return ((h & 1) ? -u : u) + ((h & 2) ? -v : v); }
function noise(x, y, z) {
  const X = Math.floor(x) & 255, Y = Math.floor(y) & 255, Z = Math.floor(z) & 255;
  x -= Math.floor(x); y -= Math.floor(y); z -= Math.floor(z);
  const u = fade(x), v = fade(y), w = fade(z), A = P[X] + Y, AA = P[A] + Z, AB = P[A + 1] + Z, B = P[X + 1] + Y, BA = P[B] + Z, BB = P[B + 1] + Z;
  return lerp(lerp(lerp(grad(P[AA] & 15, x, y, z), grad(P[BA] & 15, x - 1, y, z), u), lerp(grad(P[AB] & 15, x, y - 1, z), grad(P[BB] & 15, x - 1, y - 1, z), u), v),
    lerp(lerp(grad(P[AA + 1] & 15, x, y, z - 1), grad(P[BA + 1] & 15, x - 1, y, z - 1), u), lerp(grad(P[AB + 1] & 15, x, y - 1, z - 1), grad(P[BB + 1] & 15, x - 1, y - 1, z - 1), u), v), w);
}
const fbm = (x, y, z, o = 3) => { let a = 0, f = 1, m = 0.5; for (let i = 0; i < o; i++) { a += m * noise(x * f, y * f, z * f); f *= 2; m *= 0.5; } return a; };

/* Геометрияны орталықтан радиус бойымен шу арқылы бұзу (тігіс жарықшақсыз) */
function organic(geo, amp, freq = 1.2, seed = 0, center = V(0, 0, 0)) {
  const p = geo.attributes.position, v = new THREE.Vector3(), d = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i); d.copy(v).sub(center); const len = d.length() || 1; d.divideScalar(len);
    const n = fbm(v.x * freq + seed, v.y * freq + seed * 2, v.z * freq + seed * 3);
    v.addScaledVector(d, n * amp); p.setXYZ(i, v.x, v.y, v.z);
  }
  geo.computeVertexNormals(); return geo;
}
/* Әр төбені өз функциясымен жылжыту */
function deform(geo, fn) { const p = geo.attributes.position, v = new THREE.Vector3(); for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); fn(v); p.setXYZ(i, v.x, v.y, v.z); } geo.computeVertexNormals(); return geo; }

/* ---------- Текстуралар (canvas) ---------- */
function canvasTex(size, draw, repeat = 1) {
  const c = document.createElement('canvas'); c.width = c.height = size; draw(c.getContext('2d'), size);
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(repeat, repeat); t.anisotropy = 4; return t;
}
let BUMP = null, BUMP_FINE = null;
function bumpTex() {
  if (BUMP) return BUMP;
  BUMP = canvasTex(256, (g, s) => { const im = g.createImageData(s, s); for (let y = 0; y < s; y++) for (let x = 0; x < s; x++) { const n = fbm(x / 22, y / 22, 0.5, 4) * 0.5 + 0.5, k = (y * s + x) * 4; im.data[k] = im.data[k + 1] = im.data[k + 2] = Math.max(0, Math.min(255, n * 255)); im.data[k + 3] = 255; } g.putImageData(im, 0, 0); }, 3);
  return BUMP;
}
function bumpFine() {
  if (BUMP_FINE) return BUMP_FINE;
  BUMP_FINE = canvasTex(256, (g, s) => { const im = g.createImageData(s, s); for (let i = 0; i < s * s; i++) { const v = 110 + Math.random() * 90; im.data[i * 4] = im.data[i * 4 + 1] = im.data[i * 4 + 2] = v; im.data[i * 4 + 3] = 255; } g.putImageData(im, 0, 0); }, 6);
  return BUMP_FINE;
}
function shadowTex() {
  return canvasTex(256, (g, s) => { const gr = g.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2); gr.addColorStop(0, 'rgba(15,40,30,0.38)'); gr.addColorStop(0.55, 'rgba(15,40,30,0.14)'); gr.addColorStop(1, 'rgba(15,40,30,0)'); g.fillStyle = gr; g.fillRect(0, 0, s, s); });
}

/* ---------- Материалдар ---------- */
/* Тірі ұлпа: ылғалды жылтыр (clearcoat), жұмсақ жарқыл (sheen), кедір-бұдыр (bump) */
const tissue = (color, o = {}) => new THREE.MeshPhysicalMaterial({
  color, roughness: 0.42, metalness: 0, clearcoat: 0.55, clearcoatRoughness: 0.35, sheen: 0.4, sheenRoughness: 0.6, sheenColor: new THREE.Color(0xffffff),
  bumpMap: bumpTex(), bumpScale: 0.6, ...o
});
const membrane = (color, opacity = 0.35, o = {}) => tissue(color, { transparent: true, opacity, depthWrite: false, side: THREE.DoubleSide, roughness: 0.25, clearcoat: 1, clearcoatRoughness: 0.15, ...o });
const matte = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.7, metalness: 0, ...o });

function info(obj, name, text) { obj.userData.name = name; obj.userData.text = text; return obj; }
function at(obj, x, y, z) { obj.position.set(x, y, z); return obj; }
function curve(points, closed = false) { return new THREE.CatmullRomCurve3(points.map(p => (p.isVector3 ? p : V(...p))), closed, 'catmullrom', 0.5); }
function tube(points, r, material, seg = 64, closed = false) { return new THREE.Mesh(new THREE.TubeGeometry(curve(points, closed), seg, r, 14, closed), material); }
/* Ұшына қарай жіңішкеретін түтік (тамыр, бронх, тамыр жүйесі) */
function taper(points, r0, r1, material, seg = 48) {
  const c = curve(points), g = new THREE.TubeGeometry(c, seg, 1, 12, false), p = g.attributes.position, cen = new THREE.Vector3(), v = new THREE.Vector3();
  for (let i = 0; i <= seg; i++) { const t = i / seg, r = r0 + (r1 - r0) * t; c.getPointAt(t, cen); for (let j = 0; j <= 12; j++) { const k = i * 13 + j; v.fromBufferAttribute(p, k).sub(cen).multiplyScalar(r).add(cen); p.setXYZ(k, v.x, v.y, v.z); } }
  g.computeVertexNormals(); return new THREE.Mesh(g, material);
}
function scatter(geo, material, n, place) {
  const m = new THREE.InstancedMesh(geo, material, n), o = new THREE.Object3D();
  for (let i = 0; i < n; i++) { place(o, i); o.updateMatrix(); m.setMatrixAt(i, o.matrix); }
  m.instanceMatrix.needsUpdate = true; return m;
}
const randDir = () => new THREE.Vector3().randomDirection();

/* ========================= МОДЕЛЬДЕР ========================= */
const MODELS = {
  /* ---------- Жануар жасушасы (тілігі бар) ---------- */
  animal() {
    const g = new THREE.Group();
    const cut = Math.PI * 1.5, ph0 = Math.PI * 0.92; /* камераға қараған бөлігі ашық — ішін көру үшін */
    const memG = organic(new THREE.SphereGeometry(3.2, 128, 96, ph0, cut), 0.18, 0.6, 1);
    g.add(info(new THREE.Mesh(memG, tissue(0xf19aa6, { side: THREE.FrontSide, bumpScale: 0.9 })), 'Жасуша мембранасы', 'Фосфолипидтердің қос қабатынан тұратын жұқа қабықша: заттарды іріктеп өткізеді. Жануар жасушасында жасуша қабырғасы жоқ, сондықтан пішіні өзгермелі.'));
    const inG = organic(new THREE.SphereGeometry(3.12, 96, 72, ph0, cut), 0.18, 0.6, 1);
    g.add(info(new THREE.Mesh(inG, tissue(0xfde4d6, { side: THREE.BackSide, roughness: 0.6, clearcoat: 0.2 })), 'Цитоплазма', 'Жасушаның ішкі жартылай сұйық ортасы: органоидтар осында орналасады, зат алмасу реакциялары жүреді.'));
    /* Цитоқаңқа — жіңішке талшықтар */
    const cyto = []; for (let i = 0; i < 70; i++) { const a = randDir().multiplyScalar(rnd(0.6, 2.9)), b = a.clone().add(randDir().multiplyScalar(rnd(0.5, 1.2))).clampLength(0, 2.95); cyto.push(a, b); }
    g.add(info(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(cyto), new THREE.LineBasicMaterial({ color: 0xc0848c, transparent: true, opacity: 0.35 })), 'Цитоқаңқа', 'Ақуыз талшықтарының торы: жасушаның пішінін ұстап, органоидтарды жылжытады.'));

    /* Ядро: қос қабықша, тесіктер, ішінде хроматин мен ядрошық */
    const nuc = new THREE.Group(); at(nuc, -0.2, 0.1, 0.1);
    nuc.add(new THREE.Mesh(organic(new THREE.SphereGeometry(1.05, 96, 64, ph0, Math.PI * 1.5), 0.08, 1.4, 4), tissue(0x7c4dbd, { side: THREE.DoubleSide, bumpScale: 1.2 })));
    nuc.add(scatter(new THREE.TorusGeometry(0.055, 0.02, 8, 16), tissue(0x4c2a85), 70, (o) => { const d = randDir(); if (d.z > 0.2 && d.x > -0.3) d.z = -d.z; o.position.copy(d.multiplyScalar(1.07)); o.lookAt(0, 0, 0); }));
    for (let i = 0; i < 9; i++) { const pts = [], p = randDir().multiplyScalar(0.5); for (let k = 0; k < 9; k++) { p.add(randDir().multiplyScalar(0.22)).clampLength(0, 0.85); pts.push(p.clone()); } nuc.add(tube(pts, 0.035, tissue(0x9b6fd6), 40)); }
    nuc.add(at(new THREE.Mesh(organic(new THREE.SphereGeometry(0.34, 48, 32), 0.05, 3, 9), tissue(0x3b1a6e, { bumpScale: 1.5 })), 0.15, 0.1, 0.2));
    nuc.traverse(o => { if (o.isMesh) info(o, 'Ядро', 'Жасушаның басқару орталығы. Қос қабықшасындағы тесіктер (ядро порлары) арқылы заттар алмасады; ішінде ДНҚ-хроматин және ядрошық бар.'); });
    info(nuc.children.at(-1), 'Ядрошық', 'Ядро ішіндегі тығыз дене: рибосомалардың бөліктері осында түзіледі.');
    g.add(nuc);

    /* Митохондриялар: сыртқы қабықша + қатпарлы кристалар */
    const mitoPos = [[1.9, 0.5, 0.9, 0.5], [-1.6, -1.1, 1.2, 1.2], [0.6, -1.9, -0.7, 2], [-1.1, 1.6, -1.1, 0.3], [1.4, -0.9, 1.6, 1], [2.0, 1.2, -0.8, 2.4]];
    mitoPos.forEach(([x, y, z, r]) => {
      const m = new THREE.Group();
      m.add(new THREE.Mesh(new THREE.CapsuleGeometry(0.24, 0.7, 12, 24), membrane(0xff8a3d, 0.5)));
      const inner = deform(new THREE.CapsuleGeometry(0.2, 0.66, 24, 24), v => { const k = 1 + 0.32 * Math.sin(v.y * 22) * Math.min(1, Math.abs(v.x) * 6); v.x *= k; v.z *= 0.92 + 0.12 * Math.sin(v.y * 22); });
      m.add(new THREE.Mesh(inner, tissue(0xe8622a, { bumpScale: 0.4 })));
      at(m, x, y, z); m.rotation.set(r, r * 1.3, r * 0.4);
      g.add(info(m, 'Митохондрия', 'Жасушаның «энергия станциясы». Ішкі қабықшасы қатпарланып кристалар түзеді — сол жерде қоректік заттан АТФ энергиясы өндіріледі.'));
    });

    /* Түйіршікті және тегіс ЭПТ */
    for (let i = 0; i < 5; i++) {
      const pts = []; const R0 = 1.35 + i * 0.16;
      for (let k = 0; k <= 26; k++) { const a = -0.6 + k * 0.13; pts.push(V(Math.cos(a) * R0 - 0.2, 0.1 + Math.sin(k * 0.9 + i) * 0.18, Math.sin(a) * R0 + 0.1)); }
      const c = curve(pts), er = new THREE.Mesh(new THREE.TubeGeometry(c, 120, 0.06, 10), tissue(0xe0609a));
      const rib = scatter(new THREE.SphereGeometry(0.032, 8, 6), tissue(0x5b3a29, { bumpMap: null }), 60, (o, j) => { const t = j / 60, p = c.getPointAt(t); o.position.copy(p.add(randDir().multiplyScalar(0.07))); });
      const grp = new THREE.Group(); grp.add(er, rib); g.add(info(grp, 'Түйіршікті ЭПТ', 'Бетінде рибосомалар отырған мембраналы түтікшелер: ақуыздарды түзіп, жасуша ішінде тасымалдайды.'));
    }
    for (let i = 0; i < 3; i++) {
      const pts = []; let p = V(0.8 + i * 0.3, -1.2, -1.4);
      for (let k = 0; k < 8; k++) { p = p.clone().add(V(rnd(-0.35, 0.35), rnd(-0.25, 0.25), rnd(-0.35, 0.35))).clampLength(0, 2.7); pts.push(p); }
      g.add(info(tube(pts, 0.05, tissue(0xf29ac0), 60), 'Тегіс ЭПТ', 'Рибосомасыз түтікшелер: майлар мен көмірсуларды түзеді, улы заттарды залалсыздандырады.'));
    }
    /* Гольджи кешені: иілген жалпақ цистерналар + көпіршіктер */
    const gol = new THREE.Group();
    for (let i = 0; i < 6; i++) { const s = new THREE.Mesh(new THREE.SphereGeometry(0.75 - i * 0.05, 48, 12, 0, Math.PI * 2, 0, 0.55), tissue(0xf5b82e, { side: THREE.DoubleSide })); s.scale.set(1, 0.35, 1); s.position.y = i * 0.09; gol.add(s); }
    gol.add(scatter(new THREE.SphereGeometry(0.07, 16, 12), tissue(0xf7c95a), 10, (o, j) => o.position.set(Math.cos(j) * 0.75, 0.15 + (j % 3) * 0.12, Math.sin(j) * 0.75)));
    at(gol, -1.6, -0.2, -1.4); gol.rotation.set(1.2, 0.3, 0.4);
    g.add(info(gol, 'Гольджи кешені', 'Иілген жалпақ қапшықтар бумасы: ЭПТ-дан келген заттарды өңдеп, «орап», көпіршіктер арқылы жасушадан шығарады.'));
    /* Лизосомалар */
    [[0.9, 1.9, -1.3], [-2.1, -0.3, -0.9], [1.5, -0.2, -1.9], [-0.4, -2.2, 0.6]].forEach(p => g.add(at(info(new THREE.Mesh(organic(new THREE.SphereGeometry(0.22, 32, 24), 0.03, 4, p[0]), tissue(0x34c27a)), 'Лизосома', 'Ас қорыту ферменттері бар көпіршік: ескірген органоидтар мен жұтылған заттарды ыдыратады.'), ...p)));
    /* Центриольдер: 9 үштік микротүтікше */
    const cen = new THREE.Group();
    [0, 1].forEach(k => { const c = new THREE.Group(); for (let i = 0; i < 9; i++) for (let j = 0; j < 3; j++) { const a = (i / 9) * Math.PI * 2 + j * 0.09, rr = 0.13 + j * 0.012; c.add(at(new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.42, 6), tissue(0x1fa3d6, { bumpMap: null })), Math.cos(a) * rr, 0, Math.sin(a) * rr)); } if (k) { c.rotation.x = Math.PI / 2; c.position.set(0.25, 0, 0); } cen.add(c); });
    at(cen, 1.3, 1.4, 0.9); g.add(info(cen, 'Центриольдер', 'Тоғыз үштік микротүтікшеден тұратын цилиндрлер: жасуша бөлінгенде бөліну ұршығын түзеді. Жануар жасушасына тән.'));
    /* Еркін рибосомалар */
    g.add(info(scatter(new THREE.SphereGeometry(0.035, 8, 6), tissue(0x6d4c41, { bumpMap: null }), 260, o => o.position.copy(randDir().multiplyScalar(rnd(1.2, 2.95)))), 'Рибосомалар', 'Ақуыз түзетін ең ұсақ органоидтар. Цитоплазмада еркін жүзеді немесе ЭПТ бетіне бекінеді.'));
    g.userData.view = V(4.5, 2.2, 7.5);
    return g;
  },

  /* ---------- Өсімдік жасушасы ---------- */
  plantcell() {
    const g = new THREE.Group();
    const wall = new THREE.Mesh(new RoundedBoxGeometry(6.2, 4.2, 4.2, 6, 0.45), tissue(0x9ccc65, { transparent: true, opacity: 0.32, depthWrite: false, side: THREE.DoubleSide, bumpMap: bumpFine(), bumpScale: 1.5, roughness: 0.7, clearcoat: 0.2 }));
    g.add(info(wall, 'Жасуша қабырғасы', 'Целлюлоза талшықтарынан тұратын берік қабат: жасушаның пішінін сақтап, қорғайды. Тек өсімдік (және саңырауқұлақ) жасушасында болады.'));
    g.add(new THREE.LineSegments(new THREE.EdgesGeometry(new RoundedBoxGeometry(6.2, 4.2, 4.2, 2, 0.45), 30), new THREE.LineBasicMaterial({ color: 0x4f7a28, transparent: true, opacity: 0.5 })));
    g.add(info(new THREE.Mesh(new RoundedBoxGeometry(5.85, 3.85, 3.85, 6, 0.38), membrane(0xfff3a8, 0.12)), 'Жасуша мембранасы', 'Қабырғаның ішкі жағына жабысқан жұқа қабықша: заттарды іріктеп өткізеді.'));
    const vac = new THREE.Mesh(organic(new THREE.SphereGeometry(1, 96, 64), 0.08, 1.6, 2), tissue(0x9fd8f5, { transparent: true, opacity: 0.45, depthWrite: false, transmission: 0, roughness: 0.1, clearcoat: 1 }));
    vac.scale.set(2.0, 1.35, 1.35); at(vac, -0.5, -0.05, 0);
    g.add(info(vac, 'Орталық вакуоль', 'Жасуша шырынына толы ірі көпіршік (қабықшасы — тонопласт): су, қант, тұздарды жинап, жасушаның серпімділігін (тургор) сақтайды.'));
    const nuc = new THREE.Group(); at(nuc, 2.15, 0.9, 0.9);
    nuc.add(new THREE.Mesh(organic(new THREE.SphereGeometry(0.62, 64, 48), 0.05, 2, 7), tissue(0x7c4dbd, { bumpScale: 1.2 })));
    nuc.add(at(new THREE.Mesh(new THREE.SphereGeometry(0.22, 32, 24), tissue(0x3b1a6e)), 0.1, 0.12, 0.45));
    g.add(info(nuc, 'Ядро', 'ДНҚ сақталады, жасушаның тіршілігін басқарады. Ірі вакуоль оны жасушаның шетіне ығыстырады.'));
    const chlPos = [[-2.6, 1.5, 1.45], [-1.2, -1.65, 1.55], [0.8, 1.65, -1.45], [2.5, -1.35, -1.2], [-2.7, -1.25, -1.35], [0.2, -1.65, -1.6], [1.6, 1.55, 1.45], [-0.9, 1.65, 1.55], [2.6, 0.2, -1.5], [-2.65, 0.3, 1.5]];
    chlPos.forEach(([x, y, z], i) => {
      const c = new THREE.Group();
      const sh = new THREE.Mesh(new THREE.SphereGeometry(1, 40, 24), membrane(0x3fae4a, 0.55)); sh.scale.set(0.46, 0.22, 0.3); c.add(sh);
      for (let k = 0; k < 6; k++) { const gr = new THREE.Group(); for (let s = 0; s < 4; s++) gr.add(at(new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.025, 16), tissue(0x1f7a2c, { bumpMap: null })), 0, s * 0.032, 0)); at(gr, -0.3 + k * 0.12, -0.05, (k % 2 ? 0.07 : -0.07)); c.add(gr); }
      c.rotation.set(i, i * 0.7, 0); at(c, x, y, z);
      g.add(info(c, 'Хлоропласт', 'Хлорофилл пигменті бар жасыл органоид. Ішіндегі тиын тәрізді граналарда күн сәулесімен фотосинтез жүреді. Тек өсімдікте болады.'));
    });
    [[1.9, -0.8, 0.9], [-2.3, 0.2, 1.2], [1.2, 0.2, -1.5]].forEach(([x, y, z], i) => { const m = new THREE.Group(); m.add(new THREE.Mesh(new THREE.CapsuleGeometry(0.15, 0.45, 8, 16), membrane(0xff8a3d, 0.55))); m.add(new THREE.Mesh(deform(new THREE.CapsuleGeometry(0.12, 0.42, 16, 16), v => { v.x *= 1 + 0.3 * Math.sin(v.y * 26); }), tissue(0xe8622a))); at(m, x, y, z); m.rotation.set(i, 1, 0); g.add(info(m, 'Митохондрия', 'Жасушаға тыныс алу арқылы энергия (АТФ) түзеді.')); });
    g.add(info(scatter(new THREE.SphereGeometry(0.035, 8, 6), tissue(0x6d4c41, { bumpMap: null }), 160, o => { const d = randDir(); o.position.set(d.x * rnd(2.3, 2.85), d.y * rnd(1.4, 1.8), d.z * rnd(1.4, 1.8)); }), 'Рибосомалар', 'Ақуыз түзетін ұсақ органоидтар.'));
    g.userData.view = V(5, 3, 8.5);
    return g;
  },

  /* ---------- Бактерия ---------- */
  bacteria() {
    const g = new THREE.Group();
    const cap = new THREE.Mesh(organic(new THREE.CapsuleGeometry(1.25, 3.3, 24, 48), 0.05, 1.5, 3), tissue(0xd9c2ff, { transparent: true, opacity: 0.22, depthWrite: false, side: THREE.DoubleSide, clearcoat: 1, roughness: 0.15 }));
    cap.rotation.z = Math.PI / 2; g.add(info(cap, 'Капсула', 'Сыртқы шырышты қабат: бактерияны құрғаудан және иесінің қорғаныс жасушаларынан сақтайды.'));
    const wall = new THREE.Mesh(new THREE.CapsuleGeometry(1.08, 3.1, 24, 48, ), tissue(0xa66bf0, { transparent: true, opacity: 0.4, depthWrite: false, bumpMap: bumpFine(), bumpScale: 1.2 }));
    wall.rotation.z = Math.PI / 2; g.add(info(wall, 'Жасуша қабырғасы', 'Муреиннен (пептидогликан) тұратын берік қабат: бактерияның пішінін сақтайды.'));
    const cyto = new THREE.Mesh(new THREE.CapsuleGeometry(1.0, 3.0, 16, 32), tissue(0xf3e8ff, { transparent: true, opacity: 0.2, depthWrite: false }));
    cyto.rotation.z = Math.PI / 2; g.add(info(cyto, 'Цитоплазма және мембрана', 'Жасушаның ішкі ортасы мен оны қоршаған мембрана.'));
    const dna = []; let p = V(0, 0, 0); for (let i = 0; i < 70; i++) { p = p.clone().add(randDir().multiplyScalar(0.22)); p.x = Math.max(-1.6, Math.min(1.6, p.x)); p.y = Math.max(-0.55, Math.min(0.55, p.y)); p.z = Math.max(-0.55, Math.min(0.55, p.z)); dna.push(p); }
    g.add(info(tube(dna, 0.035, tissue(0x4a1a8a, { bumpMap: null }), 400, true), 'Нуклеоид (ДНҚ)', 'Ядро жоқ! Шиыршықталған сақиналы ДНҚ тікелей цитоплазмада жатады — бұл прокариоттардың басты белгісі.'));
    [[1.3, 0.45, 0.35], [-1.1, -0.5, -0.25], [0.3, 0.6, -0.5]].forEach(q => { const pl = at(new THREE.Mesh(new THREE.TorusGeometry(0.15, 0.03, 10, 32), tissue(0xe11d48, { bumpMap: null })), ...q); pl.rotation.set(rnd(0, 3), rnd(0, 3), 0); g.add(info(pl, 'Плазмида', 'Қосымша шағын сақиналы ДНҚ: кейде антибиотикке төзімділік генін тасиды.')); });
    g.add(info(scatter(new THREE.SphereGeometry(0.04, 8, 6), tissue(0x7a5233, { bumpMap: null }), 220, o => { const d = randDir(); o.position.set(d.x * rnd(0, 2.3), d.y * rnd(0, 0.9), d.z * rnd(0, 0.9)); }), 'Рибосомалар', 'Ақуыз түзеді. Бактерия рибосомалары эукариоттардікінен кішірек.'));
    const fl = []; for (let i = 0; i <= 80; i++) { const t = i / 80; fl.push(V(2.75 + t * 4.2, Math.sin(t * Math.PI * 6) * 0.32 * (0.4 + t), Math.cos(t * Math.PI * 6) * 0.32 * (0.4 + t))); }
    g.add(info(tube(fl, 0.035, tissue(0x6b21a8, { bumpMap: null }), 300), 'Талшық (жгутик)', 'Мотор сияқты айналып, бактерияны сұйықта алға итереді.'));
    const pili = new THREE.Group();
    for (let i = 0; i < 46; i++) { const a = rnd(0, Math.PI * 2), x = rnd(-1.6, 1.6), base = V(x, Math.cos(a) * 1.12, Math.sin(a) * 1.12), dir = V(rnd(-0.2, 0.2), Math.cos(a), Math.sin(a)); pili.add(tube([base, base.clone().addScaledVector(dir, 0.25).add(randDir().multiplyScalar(0.05)), base.clone().addScaledVector(dir, 0.55)], 0.012, tissue(0x9333ea, { bumpMap: null }), 8)); }
    g.add(info(pili, 'Кірпікшелер (пили)', 'Жіңішке жіпшелер: бактерия бетке және басқа жасушаларға жабысады.'));
    g.userData.view = V(3, 2.5, 8.5);
    return g;
  },

  /* ---------- Қан тамыры ішіндегі қан жасушалары ---------- */
  blood() {
    const g = new THREE.Group();
    const wall = new THREE.Mesh(organic(new THREE.CylinderGeometry(3.6, 3.6, 14, 96, 40, true, Math.PI * 0.42, Math.PI * 1.16), 0.12, 0.5, 2), tissue(0xc0392b, { side: THREE.DoubleSide, bumpMap: bumpFine(), bumpScale: 1.4, roughness: 0.5 }));
    wall.rotation.z = Math.PI / 2;
    g.add(info(wall, 'Қан тамырының қабырғасы', 'Ішкі беті тегіс эндотелиймен көмкерілген. Қан тамырлар бойымен үздіксіз ағып отырады.'));
    const prof = []; for (let i = 0; i <= 24; i++) { const t = i / 24, x = 0.03 + t * 0.97, y = 0.34 * Math.sqrt(Math.max(0, 1 - t * t)) * (0.42 + 0.78 * t * t); prof.push(new THREE.Vector2(x, y)); } for (let i = 24; i >= 0; i--) { const q = prof[i]; prof.push(new THREE.Vector2(q.x, -q.y)); }
    const rbcG = new THREE.LatheGeometry(prof, 64), rbcM = tissue(0xc81e1e, { roughness: 0.3, clearcoat: 0.8, sheenColor: new THREE.Color(0xff8a8a), bumpScale: 0.2 });
    const flow = [];
    for (let i = 0; i < 26; i++) { const m = info(new THREE.Mesh(rbcG, rbcM), 'Эритроцит', 'Екі жағы ойыс диск, ядросыз. Ішіндегі гемоглобин оттекті өкпеден ұлпаларға, көмірқышқыл газын кері тасымалдайды. 1 мм³ қанда 4–5 млн.'); m.position.set(rnd(-6, 6), rnd(-2, 2.2), rnd(-2, 1.5)); m.rotation.set(rnd(0, 3), rnd(0, 3), 0); m.userData.v = rnd(0.008, 0.016); m.userData.s = rnd(-0.01, 0.01); flow.push(m); g.add(m); }
    const neu = new THREE.Group(); neu.add(new THREE.Mesh(organic(new THREE.SphereGeometry(0.95, 96, 64), 0.09, 5, 3), tissue(0xe9e0ff, { transparent: true, opacity: 0.55, depthWrite: false, bumpScale: 1.4 })));
    [[-0.3, 0.1, 0], [0.12, 0.32, 0.1], [0.36, -0.12, -0.05], [-0.05, -0.3, 0.12]].forEach(q => neu.add(at(new THREE.Mesh(organic(new THREE.SphereGeometry(0.26, 32, 24), 0.03, 4), tissue(0x6d28d9)), ...q)));
    neu.add(scatter(new THREE.SphereGeometry(0.03, 6, 4), tissue(0xf0abfc, { bumpMap: null }), 60, o => o.position.copy(randDir().multiplyScalar(rnd(0.3, 0.85)))));
    at(neu, 0, 0.2, 0.3); g.add(info(neu, 'Нейтрофил (лейкоцит)', 'Ең көп таралған ақ қан жасушасы: микробтарды жұтып жояды (фагоцитоз). Ядросы 3–5 бөлікке бөлінген, цитоплазмасы түйіршікті.'));
    const ly = new THREE.Group(); ly.add(new THREE.Mesh(organic(new THREE.SphereGeometry(0.72, 64, 48), 0.04, 6, 8), tissue(0xcfe3ff, { transparent: true, opacity: 0.5, depthWrite: false })));
    ly.add(new THREE.Mesh(organic(new THREE.SphereGeometry(0.58, 48, 32), 0.03, 3, 5), tissue(0x3730a3, { bumpScale: 1.3 })));
    at(ly, 2.8, -1.0, 0.6); g.add(info(ly, 'Лимфоцит', 'Ядросы жасушаның басым бөлігін алып жатқан ақ қан жасушасы: антидене түзеп, иммунитетті қамтамасыз етеді.'));
    for (let i = 0; i < 12; i++) { const pl = info(new THREE.Mesh(organic(new THREE.SphereGeometry(0.13, 16, 12), 0.04, 6, i), tissue(0xb79cf7)), 'Тромбоцит', 'Ядросыз ұсақ пластинкалар: тамыр жарақаттанғанда жабысып, қанның ұюына қатысады.'); pl.scale.set(1, 0.45, 0.8); pl.position.set(rnd(-6, 6), rnd(-2, 2), rnd(-1.5, 1.5)); pl.userData.v = rnd(0.01, 0.02); flow.push(pl); g.add(pl); }
    g.userData.anim = () => { if (!R || !R.motion) return; flow.forEach(m => { m.position.x += m.userData.v; m.rotation.y += m.userData.s || 0.004; if (m.position.x > 6.5) m.position.x = -6.5; }); };
    g.userData.view = V(0, 1.2, 8.5);
    return g;
  },

  /* ---------- Жүрек (алдыңғы көрініс) ---------- */
  heart() {
    const g = new THREE.Group();
    const myo = tissue(0xa8242b, { roughness: 0.38, clearcoat: 0.7, clearcoatRoughness: 0.25, sheenColor: new THREE.Color(0xff9a9a), bumpScale: 0.8 });
    const myoR = tissue(0x9b1f2f, { roughness: 0.38, clearcoat: 0.7, bumpScale: 0.8 });
    const fat = tissue(0xf2d07a, { roughness: 0.55, bumpMap: bumpFine(), bumpScale: 1.6, clearcoat: 0.4 });
    const art = tissue(0xd23a3a, { roughness: 0.32, clearcoat: 0.8 }), vein = tissue(0x3a4fb8, { roughness: 0.35, clearcoat: 0.8 });
    /* Қарыншалар: ұшы (apex) төмен-солға қараған конус */
    const lvProf = []; for (let i = 0; i <= 30; i++) { const t = i / 30, y = -1.9 + t * 2.7, r = Math.sin(Math.min(1, t * 1.15) * Math.PI * 0.62) * 1.2 * (1 - Math.max(0, t - 0.85) * 1.4); lvProf.push(new THREE.Vector2(Math.max(0.001, r), y)); }
    const lv = new THREE.Mesh(organic(new THREE.LatheGeometry(lvProf, 72), 0.09, 0.9, 2), myo);
    lv.scale.set(1, 1, 0.82); lv.rotation.z = 0.42; at(lv, 0.45, -0.35, -0.15);
    g.add(info(lv, 'Сол қарынша', 'Жүректің ең қалың қабырғалы (10–15 мм) бөлімі: оттекке бай қанды қолқа арқылы үлкен қан айналым шеңберіне — бүкіл денеге айдайды.'));
    const rv = new THREE.Mesh(organic(new THREE.LatheGeometry(lvProf, 64), 0.08, 0.9, 5), myoR);
    rv.scale.set(0.82, 0.86, 0.62); rv.rotation.z = 0.25; at(rv, -0.35, -0.2, 0.42);
    g.add(info(rv, 'Оң қарынша', 'Көмірқышқыл газына бай қанды өкпе діңі арқылы өкпеге — кіші қан айналым шеңберіне айдайды. Қабырғасы сол қарыншадан жұқа.'));
    /* Жүрекшелер және құлақшалар */
    const ra = new THREE.Mesh(organic(new THREE.SphereGeometry(0.72, 64, 48), 0.07, 1.6, 8), tissue(0x7d3566, { roughness: 0.4, clearcoat: 0.6 }));
    ra.scale.set(1, 0.9, 0.9); at(ra, -1.15, 0.85, 0.05); g.add(info(ra, 'Оң жүрекше', 'Жоғарғы және төменгі қуыс веналардан денеден қайтқан көмірқышқыл газына бай қанды қабылдайды.'));
    const la = new THREE.Mesh(organic(new THREE.SphereGeometry(0.62, 64, 48), 0.07, 1.6, 11), tissue(0xb8323a, { roughness: 0.4, clearcoat: 0.6 }));
    at(la, 0.95, 0.95, -0.55); g.add(info(la, 'Сол жүрекше', 'Өкпе веналарынан оттекке бай қанды қабылдап, сол қарыншаға жібереді.'));
    const auri = (color, pos, rot, name, text) => { const m = new THREE.Mesh(organic(deform(new THREE.SphereGeometry(0.42, 48, 32), v => { v.x *= 1.5; v.y *= 0.55; v.z *= 0.7; }), 0.06, 7, pos[0]), tissue(color, { clearcoat: 0.6 })); at(m, ...pos); m.rotation.set(...rot); return info(m, name, text); };
    g.add(auri(0x8a3d70, [-0.7, 0.62, 0.62], [0.2, 0.4, -0.5], 'Оң жүрекше құлақшасы', 'Жүрекшенің құлақ тәрізді қосымша қалтасы.'));
    g.add(auri(0xc2414a, [0.55, 0.72, 0.35], [0.1, -0.5, 0.6], 'Сол жүрекше құлақшасы', 'Сол жүрекшенің құлақ тәрізді қалтасы.'));
    /* Қолқа доғасы және тармақтары */
    g.add(info(taper([[0.1, 0.55, -0.05], [0.15, 1.6, 0.05], [-0.05, 2.5, -0.1], [-0.75, 2.75, -0.35], [-1.25, 2.3, -0.6], [-1.3, 1.2, -0.85], [-1.25, -0.6, -0.95]], 0.36, 0.3, art, 96), 'Қолқа (аорта)', 'Ең ірі артерия: сол қарыншадан шығып, доға жасап, оттекке бай қанды бүкіл денеге таратады.'));
    [[[-0.2, 2.65, -0.15], [-0.15, 3.4, -0.1], [-0.05, 3.9, 0]], [[-0.6, 2.8, -0.3], [-0.65, 3.5, -0.3], [-0.7, 4.0, -0.3]], [[-0.95, 2.7, -0.45], [-1.2, 3.35, -0.5], [-1.5, 3.8, -0.5]]].forEach((pts, i) =>
      g.add(info(taper(pts, 0.14, 0.1, art, 24), ['Иық-бас діңі', 'Сол жақ ұйқы артериясы', 'Сол жақ бұғана асты артериясы'][i], ['Қолқа доғасынан шығатын бірінші тармақ: оң қол мен бастың оң жағын қанмен қамтиды.', 'Бас пен мидың сол жағын қанмен қамтиды.', 'Сол қолды қанмен қамтиды.'][i])));
    /* Өкпе діңі — екіге тармақталады */
    g.add(info(taper([[-0.35, 0.55, 0.75], [-0.25, 1.4, 0.85], [0.15, 1.95, 0.7]], 0.3, 0.27, tissue(0x3f6fd1, { clearcoat: 0.8 }), 40), 'Өкпе діңі', 'Оң қарыншадан шығып, көмірқышқыл газына бай қанды өкпеге апарады. Артерия болса да, ішінде веналық қан ағады.'));
    [[[0.15, 1.95, 0.7], [0.9, 2.1, 0.4], [1.7, 1.9, 0.1]], [[0.15, 1.95, 0.7], [-0.3, 2.15, 0.3], [-0.9, 2.0, -0.05]]].forEach((pts, i) => g.add(info(taper(pts, 0.2, 0.15, tissue(0x3f6fd1, { clearcoat: 0.8 }), 30), i ? 'Оң өкпе артериясы' : 'Сол өкпе артериясы', 'Өкпе діңінің тармағы: қанды өкпеге жеткізеді.')));
    /* Қуыс веналар */
    g.add(info(taper([[-1.35, 3.2, 0.0], [-1.35, 2.2, 0.05], [-1.3, 1.3, 0.05]], 0.27, 0.3, vein, 30), 'Жоғарғы қуыс вена', 'Бас, мойын және қолдан көмірқышқыл газына бай қанды оң жүрекшеге қайтарады.'));
    g.add(info(taper([[-1.25, 0.4, -0.1], [-1.2, -0.6, -0.15], [-1.1, -1.6, -0.2]], 0.3, 0.27, vein, 30), 'Төменгі қуыс вена', 'Дененің төменгі бөлігінен қанды оң жүрекшеге қайтарады.'));
    [[0.4, 1.05, -0.95], [0.5, 0.75, -1.0], [1.4, 1.1, -0.85], [1.45, 0.75, -0.8]].forEach((q, i) => { const v = taper([q, [q[0] + (i < 2 ? -0.5 : 0.6), q[1] + 0.05, q[2] - 0.2]], 0.12, 0.1, tissue(0xd9534f, { clearcoat: 0.8 }), 12); g.add(info(v, 'Өкпе веналары', 'Өкпеден оттекке бай қанды сол жүрекшеге әкелетін төрт вена. Вена болса да, ішінде артериялық қан ағады.')); });
    /* Тәж (коронарлық) тамырлары және май ұлпасы — қарыншааралық сайда */
    const lad = [[0.05, 0.45, 0.95], [0.25, -0.2, 1.02], [0.45, -0.9, 0.85], [0.75, -1.6, 0.45], [0.95, -2.0, 0.1]];
    g.add(info(taper(lad, 0.07, 0.03, art, 60), 'Тәж артериясы', 'Жүрек бұлшықетінің өзін оттекпен қамтитын артерия. Бітелсе — инфаркт болады.'));
    g.add(info(taper(lad.map(p => [p[0] + 0.1, p[1] + 0.02, p[2] + 0.02]), 0.06, 0.025, vein, 60), 'Тәж венасы', 'Жүрек бұлшықетінен қанды жинап, оң жүрекшеге қайтарады.'));
    g.add(info(taper([[0.05, 0.5, 0.88], [0.3, -0.3, 0.95], [0.6, -1.2, 0.7]], 0.17, 0.05, fat, 40), 'Май ұлпасы', 'Тәж тамырларының бойындағы май қабаты: тамырларды қорғап, жастық болады.'));
    g.add(info(taper([[-1.0, 0.3, 0.6], [-0.2, 0.42, 0.95], [0.7, 0.45, 0.6], [1.2, 0.4, 0.0]], 0.1, 0.08, fat, 50), 'Май ұлпасы', 'Жүрекшелер мен қарыншалар арасындағы тәждік сайдағы май.'));
    g.userData.anim = t => { if (!R || !R.motion) return; const beat = Math.max(0, Math.sin(t / 170)) ** 3; lv.scale.set(1 - beat * 0.04, 1 - beat * 0.03, 0.82 - beat * 0.035); rv.scale.set(0.82 - beat * 0.035, 0.86 - beat * 0.025, 0.62 - beat * 0.03); const a = Math.max(0, Math.sin(t / 170 + 1.4)) ** 3 * 0.05; ra.scale.set(1 - a, 0.9 - a, 0.9 - a); la.scale.setScalar(1 - a); };
    g.userData.view = V(1.2, 1.3, 9.5);
    return g;
  },

  /* ---------- Тыныс алу мүшелері ---------- */
  lungs() {
    const g = new THREE.Group();
    const cart = tissue(0xe8e2d6, { roughness: 0.5, clearcoat: 0.4, bumpMap: bumpFine(), bumpScale: 0.6 });
    g.add(info(new THREE.Mesh(organic(new THREE.CylinderGeometry(0.42, 0.36, 0.7, 32, 6), 0.04, 3), cart), 'Көмей', 'Тыныс жолының дауыс шығаратын бөлігі: ішінде дауыс шымылдықтары бар.').translateY(4.05));
    g.add(info(new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 2.3, 32, 1, true), tissue(0xd8cfc4, { side: THREE.DoubleSide })), 'Кеңірдек (трахея)', 'Ұзындығы 10–12 см түтік: қабырғасындағы 16–20 С тәрізді шеміршек жартылай сақиналар оны жабылып қалудан сақтайды.').translateY(2.6));
    for (let i = 0; i < 12; i++) { const r = new THREE.Mesh(new THREE.TorusGeometry(0.31, 0.05, 10, 32, Math.PI * 1.6), cart); r.rotation.set(Math.PI / 2, 0, Math.PI * 0.7); r.position.y = 1.6 + i * 0.18; g.add(info(r, 'Шеміршек сақиналары', 'С тәрізді шеміршектер кеңірдекті ашық ұстайды; артқы жағы жұмсақ — өңеш сол жерде жанасады.')); }
    /* Бронх ағашы (рекурсивті тармақталу) */
    const bron = tissue(0xf1e6da, { roughness: 0.45, clearcoat: 0.5 }), tree = new THREE.Group();
    function branch(a, dir, len, r, depth) {
      const b = a.clone().addScaledVector(dir, len), mid = a.clone().lerp(b, 0.5).add(randDir().multiplyScalar(len * 0.08));
      tree.add(taper([a, mid, b], r, r * 0.72, bron, 10));
      if (depth <= 0) { tree.add(at(new THREE.Mesh(new THREE.SphereGeometry(r * 1.6, 10, 8), tissue(0xff9aa8, { bumpMap: null })), b.x, b.y, b.z)); return; }
      const side = new THREE.Vector3().crossVectors(dir, V(0, 0, 1)).normalize();
      for (const s of [-1, 1]) { const nd = dir.clone().applyAxisAngle(V(0, 0, 1), s * rnd(0.35, 0.6)).applyAxisAngle(V(0, 1, 0), rnd(-0.5, 0.5)).add(side.clone().multiplyScalar(s * 0.05)).normalize(); branch(b, nd, len * rnd(0.66, 0.76), r * 0.7, depth - 1); }
    }
    branch(V(0, 1.5, 0), V(-0.75, -0.65, 0).normalize(), 0.9, 0.17, 4);
    branch(V(0, 1.5, 0), V(0.8, -0.6, 0).normalize(), 0.95, 0.17, 4);
    g.add(info(tree, 'Бронхтар мен бронхиолалар', 'Кеңірдек екі негізгі бронхқа, олар әрі қарай ағаш тәрізді ұсақ бронхиолаларға тармақталады. Ұштарындағы көпіршіктер — альвеолалар.'));
    /* Өкпелер: ішкі беті жалпақ, ұшы жіңішке, сол өкпеде жүрек ойығы */
    function lung(side, seed) {
      const geo = deform(new THREE.SphereGeometry(1, 128, 96), v => {
        const y = v.y; v.x *= 1.25; v.z *= 1.05; v.y *= 2.1;
        const taperK = 0.55 + 0.45 * Math.min(1, (1 - y) * 0.75); v.x *= taperK; v.z *= taperK;
        if (v.x * side < 0) v.x *= 0.45;
        if (y < -0.75) v.y += (y + 0.75) * -0.55;
        if (side > 0 && v.x < 0 && y < 0.1 && y > -0.85 && v.z > 0) v.x += 0.35 * Math.sin((y + 0.85) / 0.95 * Math.PI) * Math.min(1, v.z * 2);
      });
      organic(geo, 0.07, 1.4, seed);
      const m = new THREE.Mesh(geo, tissue(0xe4868d, { transparent: true, opacity: 0.74, depthWrite: false, bumpMap: bumpFine(), bumpScale: 1.2, roughness: 0.55, sheenColor: new THREE.Color(0xffd6d6) }));
      return at(m, side * 1.55, -0.45, 0);
    }
    const L1 = info(lung(-1, 2), 'Оң өкпе', 'Үш бөліктен тұрады, солдан сәл үлкен. Ішінде 300 миллионға жуық альвеола бар — олардың жалпы беті шамамен теннис корты көлеміндей.');
    const L2 = info(lung(1, 7), 'Сол өкпе', 'Екі бөліктен тұрады; ішкі жағында жүрек орналасатын ойық бар.');
    g.add(L1, L2);
    const alvG = new THREE.Group(); for (let i = 0; i < 26; i++) alvG.add(at(new THREE.Mesh(organic(new THREE.SphereGeometry(0.11, 16, 12), 0.02, 8, i), tissue(0xf4687a, { bumpMap: null })), 2.1 + Math.cos(i * 2.4) * (0.15 + i * 0.012), -1.2 + Math.sin(i * 1.7) * 0.28, 0.95 + (i % 3) * 0.06));
    g.add(info(alvG, 'Альвеолалар', 'Ұсақ ауа көпіршіктері; қабырғасы бір қабат жасушадан тұрады, сыртын капиллярлар торы орайды. Оттек қанға, көмірқышқыл газы ауаға осы жерде өтеді.'));
    const dia = new THREE.Mesh(organic(new THREE.SphereGeometry(3.1, 96, 24, 0, Math.PI * 2, 0, Math.PI / 3.6), 0.06, 1.5, 4), tissue(0xb5523b, { side: THREE.DoubleSide, roughness: 0.5, bumpMap: bumpFine(), bumpScale: 1.4 }));
    dia.scale.set(1, 0.42, 0.62); at(dia, 0, -3.75, 0);
    g.add(info(dia, 'Көкет (диафрагма)', 'Кеуде қуысын құрсақ қуысынан бөлетін күмбез тәрізді бұлшықет: жиырылып төмен түскенде өкпеге ауа кіреді (дем алу).'));
    g.userData.anim = t => { if (!R || !R.motion) return; const s = 1 + Math.sin(t / 900) * 0.045; L1.scale.setScalar(s); L2.scale.setScalar(s); dia.position.y = -3.75 - Math.sin(t / 900) * 0.15; };
    g.position.y = 0.2; g.userData.view = V(0, 0.8, 11);
    return g;
  },

  /* ---------- Гүлді өсімдік ---------- */
  plant() {
    const g = new THREE.Group();
    const leafTex = canvasTex(256, (c, s) => {
      const gr = c.createLinearGradient(0, 0, s, 0); gr.addColorStop(0, '#2e7d32'); gr.addColorStop(0.5, '#4caf50'); gr.addColorStop(1, '#2e7d32'); c.fillStyle = gr; c.fillRect(0, 0, s, s);
      c.strokeStyle = 'rgba(220,255,200,.75)'; c.lineWidth = 5; c.beginPath(); c.moveTo(0, s / 2); c.lineTo(s, s / 2); c.stroke(); c.lineWidth = 2;
      for (let i = 1; i < 9; i++) { const x = i * s / 9; c.beginPath(); c.moveTo(x, s / 2); c.quadraticCurveTo(x + 18, s * 0.3, x + 34, 4); c.moveTo(x, s / 2); c.quadraticCurveTo(x + 18, s * 0.7, x + 34, s - 4); c.stroke(); }
    });
    leafTex.repeat.set(1, 1); leafTex.colorSpace = THREE.SRGBColorSpace;
    function leafGeo(len = 1.8, wid = 0.75) {
      const sh = new THREE.Shape(); sh.moveTo(0, 0); sh.bezierCurveTo(len * 0.25, wid, len * 0.75, wid * 0.8, len, 0); sh.bezierCurveTo(len * 0.75, -wid * 0.8, len * 0.25, -wid, 0, 0);
      const geo = new THREE.ShapeGeometry(sh, 24), p = geo.attributes.position, uv = geo.attributes.uv;
      for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i); uv.setXY(i, x / len, (y + wid) / (2 * wid)); p.setZ(i, -0.18 * (x / len) ** 2 * len + 0.12 * (y / wid) ** 2); }
      geo.computeVertexNormals(); return geo;
    }
    const leafM = new THREE.MeshPhysicalMaterial({ map: leafTex, side: THREE.DoubleSide, roughness: 0.45, clearcoat: 0.5, clearcoatRoughness: 0.3, sheen: 0.3 });
    const soil = new THREE.Mesh(new THREE.CylinderGeometry(3.4, 3.2, 3.2, 64, 1, false, 0, Math.PI * 1.5), tissue(0x7a5232, { transparent: true, opacity: 0.6, depthWrite: false, bumpMap: bumpFine(), bumpScale: 2, roughness: 0.95, clearcoat: 0 }));
    g.add(info(at(soil, 0, -2.85, 0), 'Топырақ', 'Тамырлар су мен минералды тұздарды осы жерден сорып алады.'));
    const rootM = tissue(0xcaa472, { roughness: 0.7, clearcoat: 0.1 }), roots = new THREE.Group();
    function root(a, dir, len, r, depth) { const b = a.clone().addScaledVector(dir, len).add(randDir().multiplyScalar(len * 0.15)); roots.add(taper([a, a.clone().lerp(b, 0.5).add(randDir().multiplyScalar(len * 0.1)), b], r, r * 0.6, rootM, 10)); if (depth <= 0) { for (let i = 0; i < 6; i++) { const h = b.clone().add(randDir().multiplyScalar(0.12)); roots.add(tube([b, h], 0.006, rootM, 2)); } return; } for (let i = 0; i < 3; i++) root(b, dir.clone().add(randDir().multiplyScalar(0.9)).setY(-Math.abs(dir.y) - 0.3).normalize(), len * 0.62, r * 0.6, depth - 1); }
    root(V(0, -1.25, 0), V(0, -1, 0), 0.9, 0.09, 3);
    g.add(info(roots, 'Тамыр', 'Өсімдікті топыраққа бекітеді; ұшындағы тамыр түктері арқылы су мен минералды тұздарды сорады.'));
    g.add(info(taper([[0, -1.25, 0], [0.05, 0.2, 0.02], [-0.06, 1.8, -0.02], [0, 3.2, 0]], 0.13, 0.08, tissue(0x3d8b37, { roughness: 0.5, clearcoat: 0.4 }), 60), 'Сабақ', 'Жапырақтар мен гүлді көтеріп тұрады. Ішіндегі ксилема суды жоғары, флоэма органикалық заттарды төмен таратады.'));
    [[0.0, 0.0, 0.2, 0.35], [Math.PI, 0.7, -0.15, 0.25], [0.4, 1.4, 0.1, 0.3], [Math.PI + 0.4, 2.1, -0.1, 0.2]].forEach(([ry, y, z, tilt], i) => {
      const l = info(new THREE.Mesh(leafGeo(1.7 - i * 0.15, 0.7 - i * 0.05), leafM), 'Жапырақ', 'Фотосинтез мүшесі: хлоропластарда күн сәулесімен глюкоза түзеді. Астыңғы бетіндегі устьицелер арқылы газ алмасады және су буланады. Жүйкелері — өткізгіш шоқтар.');
      l.rotation.set(-Math.PI / 2 + tilt, ry, 0); at(l, 0, y - 0.2, z * 0.2); g.add(l);
    });
    const flower = new THREE.Group(); at(flower, 0, 3.3, 0);
    const petalG = (() => { const sh = new THREE.Shape(); sh.moveTo(0, 0); sh.bezierCurveTo(0.35, 0.25, 0.55, 0.75, 0, 1.0); sh.bezierCurveTo(-0.55, 0.75, -0.35, 0.25, 0, 0); const geo = new THREE.ShapeGeometry(sh, 20); const p = geo.attributes.position; for (let i = 0; i < p.count; i++) { const y = p.getY(i), x = p.getX(i); p.setZ(i, 0.35 * y * y - 0.25 * x * x); } geo.computeVertexNormals(); return geo; })();
    const petalM = new THREE.MeshPhysicalMaterial({ color: 0xf06292, side: THREE.DoubleSide, roughness: 0.35, sheen: 1, sheenColor: new THREE.Color(0xffc1e3), clearcoat: 0.3 });
    const petals = new THREE.Group(); for (let i = 0; i < 6; i++) { const pt = new THREE.Mesh(petalG, petalM); pt.rotation.set(-Math.PI / 2 + 0.6, (i / 6) * Math.PI * 2, 0, 'YXZ'); pt.scale.setScalar(0.9); petals.add(pt); }
    flower.add(info(petals, 'Гүл күлтелері', 'Ашық түсі мен иісі жәндіктерді тозаңдандыруға шақырады.'));
    const sep = new THREE.Group(); for (let i = 0; i < 5; i++) { const s = new THREE.Mesh(petalG, tissue(0x2e7d32, { side: THREE.DoubleSide, bumpMap: null })); s.scale.set(0.45, 0.5, 0.45); s.rotation.set(-Math.PI / 2 - 0.5, (i / 5) * Math.PI * 2 + 0.3, 0, 'YXZ'); s.position.y = -0.06; sep.add(s); }
    flower.add(info(sep, 'Тостағанша', 'Гүл ашылмай тұрғанда оны қорғайтын жасыл жапырақшалар.'));
    const st = new THREE.Group(); for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2, tip = V(Math.cos(a) * 0.28, 0.5, Math.sin(a) * 0.28); st.add(tube([V(0, 0.05, 0), V(Math.cos(a) * 0.12, 0.3, Math.sin(a) * 0.12), tip], 0.012, tissue(0xfff59d, { bumpMap: null }), 10)); st.add(at(new THREE.Mesh(new THREE.CapsuleGeometry(0.035, 0.07, 4, 8), tissue(0xffb300, { bumpMap: bumpFine() })), tip.x, tip.y, tip.z)); }
    flower.add(info(st, 'Аталық (тозаңқап)', 'Аталықтың ұшындағы тозаңқаптарда тозаң түзіледі.'));
    const pis = new THREE.Group(); pis.add(at(new THREE.Mesh(organic(new THREE.SphereGeometry(0.13, 24, 16), 0.02, 5), tissue(0x9ccc65)), 0, 0.08, 0)); pis.add(tube([V(0, 0.15, 0), V(0, 0.4, 0), V(0, 0.58, 0)], 0.025, tissue(0xc5e1a5, { bumpMap: null }), 8)); pis.add(at(new THREE.Mesh(new THREE.SphereGeometry(0.06, 16, 12), tissue(0x7cb342)), 0, 0.6, 0));
    flower.add(info(pis, 'Аналық', 'Аналықтың аузы тозаңды ұстайды; түйінінде ұрықтанғаннан кейін тұқым мен жеміс түзіледі.'));
    g.add(flower);
    g.userData.anim = t => { if (!R || !R.motion) return; flower.rotation.z = Math.sin(t / 1400) * 0.04; };
    g.position.y = -0.3; g.userData.view = V(3.5, 1.5, 9);
    return g;
  }
};

/* ---------- Қосымша: нақты GLB модель (assets/models/<кілт>.glb + <кілт>.json) ---------- */
let GLB_LIST = null;
async function tryGLB(key) {
  try {
    if (!GLB_LIST) GLB_LIST = fetch('assets/models/list.json').then(r => (r.ok ? r.json() : {})).then(j => j.models || []).catch(() => []);
    if (!(await GLB_LIST).includes(key)) return null;
    const [{ GLTFLoader }, labels] = await Promise.all([import('three/addons/loaders/GLTFLoader.js'), fetch(`assets/models/${key}.json`).then(r => (r.ok ? r.json() : {})).catch(() => ({}))]);
    const gltf = await new GLTFLoader().loadAsync(`assets/models/${key}.glb`);
    const root = gltf.scene, box = new THREE.Box3().setFromObject(root), size = box.getSize(new THREE.Vector3()).length() || 1, c = box.getCenter(new THREE.Vector3());
    root.position.sub(c); const g = new THREE.Group(); g.add(root); g.scale.setScalar(7 / size);
    root.traverse(o => { const l = labels[o.name]; if (l) info(o, l.name, l.text); });
    return g;
  } catch { return null; }
}

/* ========================= Көрініс ========================= */
function dispose(obj) { obj.traverse(o => { if (o.geometry) o.geometry.dispose(); if (o.material) [].concat(o.material).forEach(m => { if (m.map && m.map !== BUMP && m.map !== BUMP_FINE) m.map.dispose(); m.dispose(); }); }); }

function unmount() {
  if (!R) return;
  cancelAnimationFrame(R.raf); R.ro.disconnect(); R.controls.dispose(); dispose(R.scene); R.env.dispose(); R.renderer.dispose();
  R.renderer.domElement.remove(); R = null;
}

function setHighlight(o, on) {
  o.traverse(m => {
    if (!m.isMesh && !m.isInstancedMesh) return;
    if (on) { m.userData.mat = m.material; m.material = m.material.clone(); if (m.material.emissive) { m.material.emissive.setHex(0xffb020); m.material.emissiveIntensity = 0.45; } }
    else if (m.userData.mat) { m.material.dispose(); m.material = m.userData.mat; delete m.userData.mat; }
  });
}

async function mount(el, key, onPick) {
  unmount();
  el.innerHTML = '';
  const w = el.clientWidth || 600, h = Math.max(320, Math.min(560, w * 0.75));
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(2, devicePixelRatio)); renderer.setSize(w, h);
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05; renderer.outputColorSpace = THREE.SRGBColorSpace;
  el.appendChild(renderer.domElement);
  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer), env = pmrem.fromScene(new RoomEnvironment(), 0.04); pmrem.dispose();
  scene.environment = env.texture;
  scene.add(new THREE.HemisphereLight(0xffffff, 0x2a3a33, 0.5));
  const key1 = new THREE.DirectionalLight(0xfff4e6, 1.6); key1.position.set(5, 7, 6); scene.add(key1);
  const rim = new THREE.DirectionalLight(0xbfe3ff, 0.9); rim.position.set(-6, 3, -5); scene.add(rim);
  const camera = new THREE.PerspectiveCamera(40, w / h, 0.1, 100);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true; controls.dampingFactor = 0.08; controls.autoRotate = true; controls.autoRotateSpeed = 1.1; controls.minDistance = 2.5; controls.maxDistance = 20;

  R = { renderer, scene, camera, controls, env, ro: null, raf: 0, motion: true, model: null };
  const model = (await tryGLB(key)) || (MODELS[key] || MODELS.animal)();
  if (!R || R.renderer !== renderer) { dispose(model); return; } /* жүктеу кезінде басқа модель таңдалса */
  scene.add(model); R.model = model;
  const box = new THREE.Box3().setFromObject(model);
  const sh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: shadowTex(), transparent: true, depthWrite: false }));
  const sz = box.getSize(new THREE.Vector3()); sh.scale.set(sz.x * 1.5, sz.z * 1.5 + 2, 1); sh.rotation.x = -Math.PI / 2; sh.position.y = box.min.y - 0.05; scene.add(sh);
  const cy = (box.min.y + box.max.y) / 2, fit = sz.length() * 0.95 + 1.5;
  const home = (model.userData.view || V(0, 1.5, 9.5)).clone().normalize().multiplyScalar(fit).add(V(0, cy, 0)); camera.position.copy(home); R.home = home; R.cy = cy;
  controls.target.set(0, cy, 0); controls.update();

  const ray = new THREE.Raycaster(), ptr = new THREE.Vector2();
  let down = null, sel = null;
  const named = o => { while (o && !o.userData.name) o = o.parent; return o; };
  const pickAt = e => {
    const r = renderer.domElement.getBoundingClientRect();
    ptr.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ptr, camera); ray.params.Line.threshold = 0.05;
    for (const hit of ray.intersectObjects(model.children, true)) { const o = named(hit.object); if (o) return o; }
    return null;
  };
  renderer.domElement.addEventListener('pointerdown', e => { down = [e.clientX, e.clientY]; });
  renderer.domElement.addEventListener('pointerup', e => {
    if (!down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 6) return;
    const o = pickAt(e); if (!o) return;
    if (sel) setHighlight(sel, false);
    sel = o; setHighlight(o, true);
    onPick && onPick(o.userData.name, o.userData.text);
  });
  renderer.domElement.addEventListener('pointermove', e => { if (e.buttons) return; renderer.domElement.style.cursor = pickAt(e) ? 'pointer' : 'grab'; });
  R.ro = new ResizeObserver(() => { const W = el.clientWidth || w, Hh = Math.max(320, Math.min(560, W * 0.75)); renderer.setSize(W, Hh); camera.aspect = W / Hh; camera.updateProjectionMatrix(); });
  R.ro.observe(el);
  const loop = t => { if (!R) return; R.raf = requestAnimationFrame(loop); controls.update(); if (model.userData.anim) model.userData.anim(t); renderer.render(scene, camera); };
  R.raf = requestAnimationFrame(loop);
}

const API3D = {
  mount, unmount,
  setRotate(on) { if (R) { R.controls.autoRotate = !!on; R.motion = !!on; } },
  reset() { if (!R) return; R.camera.position.copy(R.home || V(0, 1.5, 9.5)); R.controls.target.set(0, R.cy || 0, 0); R.controls.update(); },
  /* тест үшін: анимацияны тоқтатып, бір кадр салу */
  snapshot(bg) { if (!R) return null; cancelAnimationFrame(R.raf); R.controls.update(); if (bg != null) R.renderer.setClearColor(bg, 1); R.renderer.render(R.scene, R.camera); const d = R.renderer.domElement.toDataURL('image/jpeg', 0.85); R.renderer.setClearColor(0, 0); return d; }
};
window.BM3D = API3D;
if (window.__bm3dResolve) window.__bm3dResolve(API3D);
