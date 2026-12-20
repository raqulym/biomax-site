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
/* сыртқы қабық: ішкі бөлік басылса, ол таңдалмайды */
function shell(obj) { obj.userData.shell = true; return obj; }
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
    g.add(shell(info(new THREE.Mesh(memG, tissue(0xf19aa6, { side: THREE.FrontSide, bumpScale: 0.9 })), 'Жасуша мембранасы', 'Фосфолипидтердің қос қабатынан тұратын жұқа қабықша: заттарды іріктеп өткізеді. Жануар жасушасында жасуша қабырғасы жоқ, сондықтан пішіні өзгермелі.')));
    const inG = organic(new THREE.SphereGeometry(3.12, 96, 72, ph0, cut), 0.18, 0.6, 1);
    g.add(shell(info(new THREE.Mesh(inG, tissue(0xfde4d6, { side: THREE.BackSide, roughness: 0.6, clearcoat: 0.2 })), 'Цитоплазма', 'Жасушаның ішкі жартылай сұйық ортасы: органоидтар осында орналасады, зат алмасу реакциялары жүреді.')));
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
    g.add(shell(info(wall, 'Жасуша қабырғасы', 'Целлюлоза талшықтарынан тұратын берік қабат: жасушаның пішінін сақтап, қорғайды. Тек өсімдік (және саңырауқұлақ) жасушасында болады.')));
    g.add(new THREE.LineSegments(new THREE.EdgesGeometry(new RoundedBoxGeometry(6.2, 4.2, 4.2, 2, 0.45), 30), new THREE.LineBasicMaterial({ color: 0x4f7a28, transparent: true, opacity: 0.5 })));
    g.add(shell(info(new THREE.Mesh(new RoundedBoxGeometry(5.85, 3.85, 3.85, 6, 0.38), membrane(0xfff3a8, 0.12)), 'Жасуша мембранасы', 'Қабырғаның ішкі жағына жабысқан жұқа қабықша: заттарды іріктеп өткізеді.')));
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
    wall.rotation.z = Math.PI / 2; g.add(shell(info(wall, 'Жасуша қабырғасы', 'Муреиннен (пептидогликан) тұратын берік қабат: бактерияның пішінін сақтайды.')));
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
/* ========================= ҚОСЫМША МОДЕЛЬДЕР (7–8 сынып) ========================= */
Object.assign(MODELS, {
  /* ---------- Нейрон ---------- */
  neuron() {
    const g = new THREE.Group();
    const somaM = tissue(0xc98bdc, { bumpScale: 0.8 });
    const cut = Math.PI * 1.55, ph0 = Math.PI * 0.95;
    const soma = new THREE.Mesh(organic(new THREE.SphereGeometry(1.05, 96, 64, ph0, cut), 0.16, 1.1, 3), somaM);
    soma.scale.set(1.15, 1, 1); g.add(info(soma, 'Жасуша денесі (сома)', 'Нейронның ядросы мен органоидтары орналасқан бөлігі: келген сигналдарды жинап, өңдейді.'));
    g.add(shell(info(new THREE.Mesh(organic(new THREE.SphereGeometry(1.0, 64, 48, ph0, cut), 0.16, 1.1, 3), tissue(0xf3dcf7, { side: THREE.BackSide })), 'Жасуша денесі (сома)', 'Нейронның ядросы мен органоидтары орналасқан бөлігі: келген сигналдарды жинап, өңдейді.')));
    const nuc = at(new THREE.Mesh(organic(new THREE.SphereGeometry(0.42, 48, 32), 0.05, 2.5, 5), tissue(0x6a3fa0, { bumpScale: 1.2 })), -0.1, 0.05, 0.1);
    g.add(info(nuc, 'Ядро', 'Нейронның генетикалық ақпараты (ДНҚ) сақталатын орталығы.'));
    g.add(info(at(new THREE.Mesh(new THREE.SphereGeometry(0.14, 24, 16), tissue(0x3b1a6e)), 0.05, 0.12, 0.42), 'Ядрошық', 'Ядро ішіндегі тығыз дене: рибосома бөліктері түзіледі.'));
    /* Дендриттер: тармақталған, ұшына қарай жіңішкеретін өсінділер */
    const dM = tissue(0xb879cf, { bumpScale: 0.5 });
    const dg = new THREE.Group();
    const branch = (from, dir, len, r, depth) => {
      const pts = [from.clone()]; let p = from.clone(), d = dir.clone();
      for (let k = 0; k < 5; k++) { d.add(randDir().multiplyScalar(0.35)).normalize(); p = p.clone().add(d.clone().multiplyScalar(len / 5)); pts.push(p); }
      dg.add(taper(pts, r, r * 0.35, dM, 32));
      if (depth > 0) for (let b = 0; b < 2; b++) branch(pts[3 + b], d.clone().add(randDir().multiplyScalar(0.8)).normalize(), len * 0.6, r * 0.45, depth - 1);
    };
    [[-1, 0.6, 0.3], [-0.8, -0.7, 0.4], [-0.3, 1, -0.4], [0.1, -1, -0.5], [-1, 0.1, -0.8], [-0.4, 0.9, 0.7], [0.2, 0.9, 0.2]].forEach(v => { const d = V(...v).normalize(); branch(d.clone().multiplyScalar(0.95), d, 2.2, 0.17, 2); });
    g.add(info(dg, 'Дендриттер', 'Тармақталған қысқа өсінділер: басқа нейрондардан сигнал қабылдап, жасуша денесіне жеткізеді.'));
    /* Аксон төмпешігі және аксон */
    const hill = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.42, 0.7, 32), dM); hill.rotation.z = Math.PI / 2; at(hill, 1.4, 0, 0);
    g.add(info(hill, 'Аксон төмпешігі', 'Аксонның басталатын жері: осында жүйке импульсі пайда болады.'));
    const axPts = []; for (let i = 0; i <= 12; i++) { const x = 1.7 + i * 0.75; axPts.push(V(x, Math.sin(i * 0.5) * 0.35, Math.cos(i * 0.4) * 0.2 - 0.2)); }
    const axC = curve(axPts);
    g.add(info(new THREE.Mesh(new THREE.TubeGeometry(axC, 200, 0.1, 12), tissue(0xa865c4, { bumpMap: null })), 'Аксон', 'Жалғыз ұзын өсінді: жүйке импульсін жасуша денесінен басқа жасушаларға өткізеді. Ұзындығы 1 метрге дейін жетеді.'));
    /* Миелин қабығы (Шванн жасушалары) және Ранвье үзіктері */
    const myM = tissue(0xf6e3b4, { roughness: 0.3, clearcoat: 0.8, bumpScale: 0.3 }), my = new THREE.Group(), nodes = new THREE.Group();
    for (let i = 0; i < 9; i++) {
      const t0 = 0.06 + i * 0.1, t1 = t0 + 0.085, p0 = axC.getPointAt(t0), p1 = axC.getPointAt(t1), mid = p0.clone().add(p1).multiplyScalar(0.5);
      const seg = new THREE.Mesh(new THREE.CapsuleGeometry(0.26, p0.distanceTo(p1) - 0.4, 12, 24), myM);
      seg.position.copy(mid); seg.quaternion.setFromUnitVectors(V(0, 1, 0), p1.clone().sub(p0).normalize()); my.add(seg);
      const pn = axC.getPointAt(t1 + 0.0075), ring = new THREE.Mesh(new THREE.TorusGeometry(0.12, 0.03, 8, 24), tissue(0x7d3c98, { bumpMap: null }));
      ring.position.copy(pn); ring.quaternion.setFromUnitVectors(V(0, 0, 1), axC.getTangentAt(t1 + 0.0075)); nodes.add(ring);
    }
    g.add(info(my, 'Миелин қабығы', 'Шванн жасушаларынан түзілген майлы оқшаулағыш қабық: импульсті жылдамдатады (секіріп өтеді).'));
    g.add(info(nodes, 'Ранвье үзіктері', 'Миелин қабығының арасындағы ашық аралықтар: импульс бір үзіктен екіншісіне «секіреді».'));
    /* Аксон ұштары және синапстық түймешіктер */
    const end = axC.getPointAt(1), tg = new THREE.Group(), knobs = new THREE.Group();
    for (let b = 0; b < 6; b++) {
      const d = V(1, rnd(-0.9, 0.9), rnd(-0.9, 0.9)).normalize(), pts = [end.clone()]; let p = end.clone();
      for (let k = 0; k < 4; k++) { p = p.clone().add(d.clone().add(randDir().multiplyScalar(0.3)).normalize().multiplyScalar(0.28)); pts.push(p); }
      tg.add(taper(pts, 0.08, 0.04, dM, 20));
      knobs.add(at(new THREE.Mesh(new THREE.SphereGeometry(0.13, 24, 16), tissue(0xd35fb7)), p.x, p.y, p.z));
    }
    g.add(info(tg, 'Аксон тармақтары', 'Аксонның соңындағы жіңішке тармақтар: сигналды бірнеше жасушаға таратады.'));
    g.add(info(knobs, 'Синапс', 'Аксон ұшындағы түймешік пен келесі жасушаның түйіскен жері: медиатор заттары арқылы сигнал беріледі.'));
    g.userData.view = V(1.5, 2.5, 11);
    g.position.x = -4.5;
    const wrap = new THREE.Group(); wrap.add(g); wrap.userData.view = g.userData.view; return wrap;
  },

  /* ---------- ДНҚ және хромосома ---------- */
  dna() {
    const g = new THREE.Group();
    const turns = 2.5, H = 8.5, rad = 1.05, N = 26;
    const strand = off => { const pts = []; for (let i = 0; i <= 160; i++) { const t = i / 160, a = t * turns * Math.PI * 2 + off; pts.push(V(Math.cos(a) * rad, t * H - H / 2, Math.sin(a) * rad)); } return pts; };
    const bb = tissue(0xf0a04b, { roughness: 0.3, clearcoat: 0.9, bumpMap: null });
    const s1 = tube(strand(0), 0.12, bb, 240), s2 = tube(strand(Math.PI * 0.8), 0.12, tissue(0xe67e22, { roughness: 0.3, clearcoat: 0.9, bumpMap: null }), 240);
    const bbg = new THREE.Group(); bbg.add(s1, s2);
    /* фосфат топтары — шарлар */
    [0, Math.PI * 0.8].forEach(off => { for (let i = 0; i < N; i++) { const t = (i + 0.5) / N, a = t * turns * Math.PI * 2 + off; bbg.add(at(new THREE.Mesh(new THREE.SphereGeometry(0.17, 16, 12), tissue(0xffcf70, { bumpMap: null })), Math.cos(a) * rad, t * H - H / 2, Math.sin(a) * rad)); } });
    g.add(info(bbg, 'Қант-фосфат қаңқасы', 'ДНҚ тізбегінің «тұтқасы»: дезоксирибоза қанты мен фосфат қалдықтары кезектесіп байланысады.'));
    const B = { A: [0xe74c3c, 'Аденин (А)', 'Азотты негіз. Әрқашан тиминмен (Т) екі сутектік байланыс арқылы жұптасады.'], T: [0xf1c40f, 'Тимин (Т)', 'Азотты негіз. Әрқашан аденинмен (А) жұптасады.'], G: [0x27ae60, 'Гуанин (Г)', 'Азотты негіз. Цитозинмен (Ц) үш сутектік байланыс арқылы жұптасады.'], C: [0x2e86de, 'Цитозин (Ц)', 'Азотты негіз. Әрқашан гуанинмен (Г) жұптасады.'] };
    const groups = {}; Object.keys(B).forEach(k => { groups[k] = new THREE.Group(); });
    const seq = 'ATGCGTACCGATTAGCCATGGCATTA';
    for (let i = 0; i < N; i++) {
      const t = (i + 0.5) / N, y = t * H - H / 2, a1 = t * turns * Math.PI * 2, a2 = a1 + Math.PI * 0.8;
      const p1 = V(Math.cos(a1) * rad, y, Math.sin(a1) * rad), p2 = V(Math.cos(a2) * rad, y, Math.sin(a2) * rad), mid = p1.clone().add(p2).multiplyScalar(0.5);
      const b1 = seq[i], b2 = { A: 'T', T: 'A', G: 'C', C: 'G' }[b1];
      [[p1, b1], [p2, b2]].forEach(([p, b]) => { const len = p.distanceTo(mid) - 0.04, m = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, len, 12), tissue(B[b][0], { bumpMap: null, roughness: 0.35 })); m.position.copy(p.clone().add(mid).multiplyScalar(0.5)); m.quaternion.setFromUnitVectors(V(0, 1, 0), mid.clone().sub(p).normalize()); groups[b].add(m); });
    }
    Object.keys(B).forEach(k => g.add(info(groups[k], B[k][1], B[k][2])));
    /* Ген — ДНҚ-ның бір бөлігі */
    const gene = new THREE.Mesh(new THREE.CylinderGeometry(1.45, 1.45, 2.4, 48, 1, true), new THREE.MeshPhysicalMaterial({ color: 0x8e44ad, transparent: true, opacity: 0.14, side: THREE.DoubleSide, depthWrite: false }));
    gene.position.y = 1.6; g.add(shell(info(gene, 'Ген', 'ДНҚ-ның бір белгі туралы ақпаратты (бір ақуыздың құрылысын) сақтайтын бөлігі.')));
    g.add(at(new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.CylinderGeometry(1.45, 1.45, 2.4, 48, 1, true)), new THREE.LineBasicMaterial({ color: 0x8e44ad, transparent: true, opacity: 0.5 })), 0, 1.6, 0));
    /* Хромосома (Х пішінді, екі хроматида) */
    const ch = new THREE.Group(); at(ch, -4.8, 0, 0);
    const chTex = canvasTex(64, (c, s) => { c.fillStyle = '#9b59b6'; c.fillRect(0, 0, s, s); c.fillStyle = 'rgba(60,20,90,.55)'; for (let y = 0; y < s; y += 9) c.fillRect(0, y, s, 3 + (y * 7) % 4); });
    const chM = tissue(0xffffff, { map: chTex, bumpScale: 0.5 });
    const crom = new THREE.Group();
    [-1, 1].forEach(sx => { const arm = new THREE.Group(); [[0.9, 1.5], [-0.9, -1.8]].forEach(([dy, len]) => { const c = new THREE.Mesh(new THREE.CapsuleGeometry(0.42, Math.abs(len), 16, 32), chM); c.position.y = dy * (Math.abs(len) / 1.8 + 0.4); c.rotation.z = sx * (dy > 0 ? -0.22 : 0.2); c.position.x = sx * (0.35 + Math.abs(c.position.y) * 0.22); arm.add(c); }); crom.add(arm); });
    ch.add(info(crom, 'Хроматидалар', 'Хромосоманың екі бірдей жартысы: бөліну алдында ДНҚ екі еселенгенде түзіледі, центромерамен байланысқан.'));
    ch.add(info(new THREE.Mesh(new THREE.SphereGeometry(0.38, 32, 24), tissue(0x5b2c6f)), 'Центромера', 'Хроматидаларды байланыстыратын «белдік»: бөліну кезінде ұршық жіпшелері осы жерге бекінеді.'));
    const link = tube([[-3.2, -0.2, 0], [-2.2, -0.8, 0.4], [-1.3, -0.4, 0.2]], 0.03, new THREE.MeshBasicMaterial({ color: 0x8e44ad, transparent: true, opacity: 0.5 }));
    ch.userData.name = 'Хромосома'; ch.userData.text = 'Ядродағы ДНҚ-ның ақуыздармен тығыз оралған түрі. Адамның дене жасушасында 46 хромосома (23 жұп) бар.';
    g.add(ch, link);
    g.userData.view = V(1.2, 1.5, 12);
    return g;
  },

  /* ---------- Вирус және бактериофаг ---------- */
  virus() {
    const g = new THREE.Group();
    const v = new THREE.Group(); at(v, -2.4, 0, 0);
    const cut = Math.PI * 1.45, ph0 = Math.PI * 0.95;
    const env = new THREE.Mesh(organic(new THREE.SphereGeometry(2, 96, 64, ph0, cut), 0.05, 2, 8), tissue(0xf0c27b, { side: THREE.DoubleSide, bumpMap: bumpFine(), bumpScale: 1.6 }));
    v.add(info(env, 'Липидті қабықша', 'Вирустың сыртқы қабығы: ол зақымдаған жасушаның мембранасынан алынады.'));
    const spikeM = tissue(0xe74c3c, { bumpMap: null }), spikes = new THREE.Group();
    for (let i = 0; i < 70; i++) {
      const d = randDir(); const ang = Math.atan2(d.z, d.x); if (d.z > 0.3 && Math.abs(ang - Math.PI / 2) < 1.2) continue;
      const s = new THREE.Group(); s.add(at(new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, 0.45, 8), spikeM), 0, 0.22, 0)); s.add(at(new THREE.Mesh(new THREE.SphereGeometry(0.16, 12, 10), spikeM), 0, 0.5, 0));
      s.position.copy(d.multiplyScalar(1.98)); s.quaternion.setFromUnitVectors(V(0, 1, 0), d.normalize()); spikes.add(s);
    }
    v.add(info(spikes, 'Бетіндегі ақуыз шиптер', 'Гликопротеин «тікенектері»: вирус осылар арқылы иесінің жасушасына жабысып, ішіне енеді.'));
    const cap = new THREE.Mesh(new THREE.IcosahedronGeometry(1.25, 0), tissue(0x5dade2, { flatShading: true, bumpMap: null, roughness: 0.35 }));
    v.add(info(cap, 'Капсид', 'Ақуыз бөлшектерінен (капсомерлерден) құралған қаптама: вирустың генетикалық материалын қорғайды.'));
    const rna = []; let p = V(0, 0, 0); for (let i = 0; i < 40; i++) { p = p.clone().add(randDir().multiplyScalar(0.35)).clampLength(0, 0.85); rna.push(p); }
    const capCut = new THREE.Mesh(new THREE.IcosahedronGeometry(1.26, 0), new THREE.MeshBasicMaterial({ visible: false }));
    v.add(capCut);
    cap.material.transparent = true; cap.material.opacity = 0.55; cap.material.depthWrite = false;
    v.add(info(tube(rna, 0.06, tissue(0xc0392b, { bumpMap: null }), 200), 'Нуклеин қышқылы (РНҚ/ДНҚ)', 'Вирустың генетикалық материалы: жасушаға енген соң, жасушаны жаңа вирустар жасауға мәжбүрлейді.'));
    g.add(v);
    /* Бактериофаг */
    const f = new THREE.Group(); at(f, 3.4, 0.2, 0);
    const head = new THREE.Mesh(new THREE.IcosahedronGeometry(0.85, 0), tissue(0x48c9b0, { flatShading: true, bumpMap: null, roughness: 0.3 })); head.scale.set(1, 1.35, 1); head.position.y = 2.3;
    f.add(info(head, 'Бактериофаг: басы (капсид)', 'Бактерияларды зақымдайтын вирус. Басының ішінде ДНҚ сақталады.'));
    f.add(info(at(new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.18, 24), tissue(0x2c3e50, { bumpMap: null })), 0, 1.15, 0), 'Бактериофаг: мойын', 'Басы мен құйрығын жалғайтын бөлік.'));
    const sheath = new THREE.Group(); for (let i = 0; i < 12; i++) sheath.add(at(new THREE.Mesh(new THREE.TorusGeometry(0.2, 0.07, 10, 24), tissue(0x16a085, { bumpMap: null })), 0, 0.95 - i * 0.14, 0).rotateX(Math.PI / 2));
    sheath.add(at(new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 1.8, 12), tissue(0x0e6655, { bumpMap: null })), 0, 0.2, 0));
    f.add(info(sheath, 'Бактериофаг: құйрық', 'Жиырылғыш түтік: ол арқылы фаг өз ДНҚ-сын бактерияның ішіне айдайды.'));
    f.add(info(at(new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.12, 6), tissue(0x2c3e50, { bumpMap: null })), 0, -0.75, 0), 'Бактериофаг: базальды пластина', 'Құйрық ұшындағы пластина: бактерия бетіне бекінеді.'));
    const fib = new THREE.Group(); for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2, d = V(Math.cos(a), 0, Math.sin(a)); fib.add(tube([V(0, -0.75, 0).add(d.clone().multiplyScalar(0.35)), V(0, -0.6, 0).add(d.clone().multiplyScalar(1.0)), V(0, -1.7, 0).add(d.clone().multiplyScalar(1.4))], 0.035, tissue(0x2c3e50, { bumpMap: null }), 24)); }
    f.add(info(fib, 'Бактериофаг: құйрық жіпшелері', 'Бактерияның бетін «танып», фагты соған бекітетін аяқшалар.'));
    g.add(f);
    g.userData.view = V(0.5, 1.2, 10);
    return g;
  },

  /* ---------- Жапырақтың ішкі құрылысы (көлденең кесінді) ---------- */
  leaf() {
    const g = new THREE.Group();
    const W = 6.4, D = 3, cw = 0.4;
    const cellBox = (w, h, d, r) => new RoundedBoxGeometry(w, h, d, 2, r);
    /* кутикула */
    g.add(info(at(new THREE.Mesh(new THREE.BoxGeometry(W, 0.06, D), tissue(0xe8f5c8, { transparent: true, opacity: 0.55, roughness: 0.1, clearcoat: 1, bumpMap: null })), 0, 1.33, 0), 'Кутикула', 'Жоғарғы эпидермисті жабатын балауыз тәрізді жұқа қабат: судың буланып кетуін азайтады.'));
    /* жоғарғы эпидермис */
    const epi = (y, name, text) => { const n = Math.floor(W / cw) * Math.floor(D / 0.6); const m = scatter(cellBox(cw - 0.03, 0.26, 0.57, 0.06), tissue(0xd9f2c4, { transparent: true, opacity: 0.85, bumpMap: null, roughness: 0.3 }), n, (o, i) => { const ix = i % Math.floor(W / cw), iz = Math.floor(i / Math.floor(W / cw)); o.position.set(-W / 2 + cw / 2 + ix * cw, y, -D / 2 + 0.3 + iz * 0.6); }); g.add(info(m, name, text)); };
    epi(1.16, 'Жоғарғы эпидермис', 'Жапырақтың үстін жабатын бір қабат мөлдір жасушалар: ішкі ұлпаларды қорғайды, жарықты өткізеді.');
    /* бағаналы ұлпа */
    const pal = scatter(new THREE.CapsuleGeometry(0.15, 0.55, 8, 16), tissue(0x4caf50, { bumpScale: 0.4 }), Math.floor(W / 0.34) * Math.floor(D / 0.36), (o, i) => { const nx = Math.floor(W / 0.34), ix = i % nx, iz = Math.floor(i / nx); o.position.set(-W / 2 + 0.17 + ix * 0.34, 0.6, -D / 2 + 0.18 + iz * 0.36); });
    g.add(info(pal, 'Бағаналы ұлпа', 'Тығыз орналасқан ұзынша жасушалар: хлоропластарға ең бай қабат, фотосинтез негізінен осында жүреді.'));
    const chl = scatter(new THREE.SphereGeometry(0.045, 8, 6), tissue(0x1b5e20, { bumpMap: null }), 1400, (o) => { o.position.set(rnd(-W / 2, W / 2), rnd(0.25, 0.95), rnd(-D / 2, D / 2)); o.scale.set(1.4, 0.8, 1); });
    g.add(info(chl, 'Хлоропластар', 'Жасушалар ішіндегі жасыл органоидтар: хлорофилл күн сәулесін сіңіріп, фотосинтез жүргізеді.'));
    /* борпылдақ ұлпа + ауа қуыстары */
    const spg = scatter(organic(new THREE.SphereGeometry(0.2, 16, 12), 0.08, 3, 2), tissue(0x8bc34a, { bumpScale: 0.4 }), 150, (o) => { let x, z; do { x = rnd(-W / 2 + 0.2, W / 2 - 0.2); z = rnd(-D / 2 + 0.2, D / 2 - 0.2); } while (Math.abs(x - 0.6) < 0.55); o.position.set(x, rnd(-0.55, 0.05), z); o.scale.set(rnd(1, 1.6), rnd(0.7, 1), rnd(1, 1.5)); });
    g.add(info(spg, 'Борпылдақ ұлпа', 'Арасында ауа қуыстары көп, борпылдақ орналасқан жасушалар: газ алмасуға қатысады.'));
    /* жүйке (өткізгіш шоқ) */
    const vb = new THREE.Group(); at(vb, 0.6, -0.25, 0);
    vb.add(info(new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.5, D, 32, 1, true), tissue(0xcddc39, { side: THREE.DoubleSide, transparent: true, opacity: 0.5, bumpMap: null })).rotateX(Math.PI / 2), 'Шоқты қабық', 'Өткізгіш шоқты қоршайтын жасушалар қабаты.'));
    const xyl = new THREE.Group(); for (let i = 0; i < 7; i++) { const a = Math.PI * (0.15 + i * 0.12), t = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, D, 12, 1, true), tissue(0xc0392b, { side: THREE.DoubleSide, bumpMap: null })); t.rotation.x = Math.PI / 2; t.position.set(Math.cos(a) * 0.25, Math.sin(a) * 0.22, 0); xyl.add(t); }
    vb.add(info(xyl, 'Ксилема (түтіктер)', 'Тамырдан су мен минерал тұздарды жапыраққа жеткізетін түтіктер. Шоқтың жоғарғы жағында орналасады.'));
    const phl = new THREE.Group(); for (let i = 0; i < 6; i++) { const a = -Math.PI * (0.2 + i * 0.12), t = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, D, 12), tissue(0x2e86de, { bumpMap: null })); t.rotation.x = Math.PI / 2; t.position.set(Math.cos(a) * 0.25, Math.sin(a) * 0.22, 0); phl.add(t); }
    vb.add(info(phl, 'Флоэма (елек түтіктері)', 'Фотосинтез кезінде түзілген органикалық заттарды (қантты) өсімдіктің басқа мүшелеріне тасымалдайды.'));
    g.add(vb);
    /* төменгі эпидермис және устьицалар */
    epi(-0.82, 'Төменгі эпидермис', 'Жапырақтың астыңғы жабынды қабаты: мұнда устьицалар көп болады.');
    const st = new THREE.Group();
    [[-2.2, -0.6], [-1.0, 0.8], [2.1, -0.5], [1.6, 0.9], [-2.6, 0.9]].forEach(([x, z]) => { const s = new THREE.Group(); [-1, 1].forEach(k => { const gc = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.08, 12, 24, Math.PI), tissue(0x2e7d32, { bumpMap: null })); gc.rotation.set(Math.PI / 2, 0, k > 0 ? 0 : Math.PI); gc.position.x = 0; s.add(gc); }); s.scale.set(1, 1, 1.4); at(s, x, -0.97, z); st.add(s); });
    g.add(info(st, 'Устьица (лептесік)', 'Екі бүйрек тәрізді жасушаның арасындағы саңылау: ол арқылы СО₂ кіреді, О₂ мен су буы шығады. Жасушалар саңылауды ашып-жабады.'));
    g.userData.view = V(1.6, 1.1, 8);
    return g;
  },
});

/* Геометрияны үшбұрыштар бойынша бөліктерге бөлу (әр бөлік — жеке таңдалатын меш) */
function splitGeo(geo, classify) {
  const g = geo.index ? geo.toNonIndexed() : geo, p = g.attributes.position, n = g.attributes.normal, out = {};
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  for (let i = 0; i < p.count; i += 3) {
    a.fromBufferAttribute(p, i); b.fromBufferAttribute(p, i + 1); c.fromBufferAttribute(p, i + 2);
    const k = classify(a.clone().add(b).add(c).divideScalar(3)); if (k == null) continue;
    const o = out[k] || (out[k] = { p: [], n: [] });
    for (let j = 0; j < 3; j++) { o.p.push(p.getX(i + j), p.getY(i + j), p.getZ(i + j)); o.n.push(n.getX(i + j), n.getY(i + j), n.getZ(i + j)); }
  }
  const res = {}; for (const k in out) { const bg = new THREE.BufferGeometry(); bg.setAttribute('position', new THREE.Float32BufferAttribute(out[k].p, 3)); bg.setAttribute('normal', new THREE.Float32BufferAttribute(out[k].n, 3)); res[k] = bg; }
  return res;
}
const ridgeTex = (lines = 26) => canvasTex(256, (c, s) => { c.fillStyle = '#808080'; c.fillRect(0, 0, s, s); c.strokeStyle = '#303030'; c.lineWidth = 3; for (let i = 0; i < lines; i++) { c.beginPath(); const y0 = i * s / lines; for (let x = 0; x <= s; x += 8) c.lineTo(x, y0 + Math.sin(x / 19 + i) * 3); c.stroke(); } });

Object.assign(MODELS, {
  /* ---------- Ми ---------- */
  brain() {
    const g = new THREE.Group();
    const lobes = {
      fr: [0xf4a6a6, 'Маңдай бөлігі', 'Ойлау, жоспарлау, шешім қабылдау және ерікті қозғалыстарды басқарады. Сөйлеу орталығы да осында.'],
      pa: [0xf7d08a, 'Төбе бөлігі', 'Тері сезімталдығы (жанасу, ауырсыну, температура) мен дене қалпын сезу орталықтары.'],
      te: [0x9fd8b5, 'Самай бөлігі', 'Есту орталығы орналасқан; сөзді түсіну мен есте сақтауға қатысады.'],
      oc: [0x9cc3f0, 'Желке бөлігі', 'Көру орталығы: көзден келген ақпаратты өңдейді.'],
    };
    const gyri = v => { const r = 0.055 * Math.abs(Math.sin(v.x * 9 + 2.2 * Math.sin(v.y * 7)) * Math.sin(v.y * 8 + 2 * Math.sin(v.z * 9 + v.x * 3))) + 0.03 * fbm(v.x * 3, v.y * 3, v.z * 3); return r; };
    [-1, 1].forEach(side => {
      const geo = new THREE.SphereGeometry(1, 160, 120);
      deform(geo, v => { const d = v.clone().normalize(); v.set(v.x * 1.8, v.y * 1.25 * (v.y < 0 ? 0.8 : 1), v.z * 0.82); if (v.z * side < 0) v.z *= 0.35; v.addScaledVector(d, -gyri(v)); v.z += side * 0.86; });
      const parts = splitGeo(geo, c => c.y < -0.25 && c.x > -1.1 && c.x < 1.2 ? 'te' : c.x > 0.45 ? 'fr' : c.x < -0.95 ? 'oc' : 'pa');
      for (const k in parts) { const m = new THREE.Mesh(parts[k], tissue(lobes[k][0], { bumpScale: 0.3, roughness: 0.55 })); g.add(info(m, lobes[k][1], lobes[k][2])); }
    });
    const cer = new THREE.Mesh(organic(new THREE.SphereGeometry(1, 96, 64), 0.05, 2.5, 4), tissue(0xc39bd3, { bumpMap: ridgeTex(40), bumpScale: 2.5, roughness: 0.6 }));
    cer.scale.set(0.72, 0.5, 1.35); cer.position.set(-1.25, -1.05, 0);
    g.add(info(cer, 'Мишық', 'Қозғалыстардың үйлесімділігін, дене тепе-теңдігін басқарады.'));
    const stem = taper([[-0.35, -0.55, 0], [-0.5, -1.4, 0], [-0.62, -2.2, 0]], 0.42, 0.3, tissue(0xe59866, { bumpScale: 0.3 }), 32);
    g.add(info(stem, 'Ми бағаны (сопақша ми, көпір)', 'Тыныс алу, жүрек соғуы, жұтыну, жөтел сияқты өмірлік маңызды рефлекстерді басқарады.'));
    g.add(info(taper([[-0.62, -2.15, 0], [-0.68, -2.9, 0], [-0.7, -3.6, 0]], 0.26, 0.22, tissue(0xf0b27a, { bumpScale: 0.3 }), 24), 'Жұлын', 'Ми бағанының жалғасы: миды денемен байланыстыратын жүйке жолдары өтеді, қарапайым рефлекстердің орталығы.'));
    g.userData.view = V(1.2, 1.1, 6);
    return g;
  },

  /* ---------- Көз ---------- */
  eye() {
    const g = new THREE.Group(); const R = 1.6;
    const ps = Math.PI * 1.25, pl = Math.PI * 1.5; /* +x жақтан ойық */
    const sph = (r, mat, o = {}) => new THREE.Mesh(new THREE.SphereGeometry(r, 96, 64, o.ps ?? ps, o.pl ?? pl, o.ts ?? 0, o.tl ?? Math.PI), mat);
    g.add(info(sph(R, tissue(0xfaf7f2, { side: THREE.DoubleSide, bumpMap: bumpFine(), bumpScale: 0.4, roughness: 0.35 }), { ts: 0, tl: Math.PI }), 'Ақ қабық (склера)', 'Көз алмасының сыртқы берік қабығы: пішінін сақтап, ішкі бөліктерді қорғайды.'));
    g.add(info(sph(R * 0.965, tissue(0x6e2c00, { side: THREE.DoubleSide, bumpMap: null })), 'Тамырлы қабық', 'Қан тамырларына бай орта қабат: көзді қоректендіреді, қара пигменті артық жарықты сіңіреді.'));
    g.add(info(sph(R * 0.94, tissue(0xe8794a, { side: THREE.DoubleSide, bumpScale: 0.3 })), 'Тор қабық', 'Ішкі жарық сезгіш қабат: таяқшалар (ымырт көру) мен сауытшалар (түсті көру) орналасқан.'));
    const vit = sph(R * 0.93, new THREE.MeshPhysicalMaterial({ color: 0xd6eaf8, transparent: true, opacity: 0.18, depthWrite: false, roughness: 0.05, side: THREE.DoubleSide }));
    g.add(shell(info(vit, 'Шыны тәрізді дене', 'Көз алмасының ішін толтыратын мөлдір қоймалжың зат: көз пішінін сақтайды, жарықты өткізеді.')));
    /* алдыңғы бөлік (+z) */
    const cor = new THREE.Mesh(new THREE.SphereGeometry(0.95, 64, 32, 0, Math.PI * 2, 0, 0.75), new THREE.MeshPhysicalMaterial({ color: 0xffffff, transmission: 0.9, transparent: true, opacity: 0.35, roughness: 0.02, clearcoat: 1, depthWrite: false, side: THREE.DoubleSide }));
    cor.rotation.x = Math.PI / 2; cor.position.z = R - 0.52; g.add(shell(info(cor, 'Мөлдір қабық (қасаң қабық)', 'Көздің алдыңғы мөлдір «терезесі»: жарықты сындырып, ішке өткізеді.')));
    const irisTex = canvasTex(256, (c, s) => { const gr = c.createRadialGradient(s / 2, s / 2, s * 0.12, s / 2, s / 2, s / 2); gr.addColorStop(0, '#3e2a14'); gr.addColorStop(0.35, '#7b5427'); gr.addColorStop(0.8, '#4a7a5a'); gr.addColorStop(1, '#2d4a37'); c.fillStyle = gr; c.fillRect(0, 0, s, s); c.strokeStyle = 'rgba(255,240,200,.25)'; for (let i = 0; i < 90; i++) { const a = i / 90 * Math.PI * 2; c.beginPath(); c.moveTo(s / 2 + Math.cos(a) * s * 0.13, s / 2 + Math.sin(a) * s * 0.13); c.lineTo(s / 2 + Math.cos(a + 0.05) * s * 0.48, s / 2 + Math.sin(a + 0.05) * s * 0.48); c.stroke(); } });
    const iris = new THREE.Mesh(new THREE.RingGeometry(0.28, 0.82, 64), tissue(0xffffff, { map: irisTex, side: THREE.DoubleSide, bumpMap: null })); iris.position.z = R * 0.86; g.add(info(iris, 'Нұрлы қабық', 'Көзге түсті беретін қабат: бұлшықеттері қарашықтың көлемін өзгертіп, көзге түсетін жарықты реттейді.'));
    const pup = new THREE.Mesh(new THREE.CircleGeometry(0.28, 48), matte(0x050505)); pup.position.z = R * 0.861; g.add(info(pup, 'Қарашық', 'Нұрлы қабықтың ортасындағы тесік: жарық көзге осы арқылы кіреді. Қараңғыда кеңейеді, жарықта тарылады.'));
    const lens = new THREE.Mesh(new THREE.SphereGeometry(0.62, 48, 32), new THREE.MeshPhysicalMaterial({ color: 0xfdebd0, transparent: true, opacity: 0.75, roughness: 0.05, clearcoat: 1 })); lens.scale.set(1, 1, 0.5); lens.position.z = R * 0.68;
    g.add(info(lens, 'Көз бұршағы (линза)', 'Екі жағы дөңес мөлдір дене: пішінін өзгертіп, кескінді тор қабыққа фокустайды (аккомодация).'));
    const cil = new THREE.Mesh(new THREE.TorusGeometry(0.72, 0.1, 16, 64), tissue(0x8e5a3c)); cil.position.z = R * 0.7; g.add(info(cil, 'Кірпікше дене', 'Бұршақты ұстап тұратын бұлшықетті сақина: оны жиырып-босатып, бұршақтың дөңестігін өзгертеді.'));
    const mac = new THREE.Mesh(new THREE.CircleGeometry(0.22, 32), matte(0xf4d03f, { side: THREE.DoubleSide })); mac.position.set(0, 0, -R * 0.925); g.add(info(mac, 'Сары дақ', 'Сауытшалар ең көп жиналған жер: кескін осында ең анық көрінеді.'));
    const bs = new THREE.Mesh(new THREE.CircleGeometry(0.17, 32), matte(0xfdfefe, { side: THREE.DoubleSide })); bs.position.set(0, -0.5, -R * 0.85); bs.lookAt(0, 0, 0); g.add(info(bs, 'Соқыр дақ', 'Көру жүйкесі шығатын жер: мұнда жарық сезгіш жасушалар жоқ, сондықтан кескін көрінбейді.'));
    g.add(info(taper([[0, -0.5, -R * 0.95], [0, -0.6, -R - 0.6], [0.2, -0.8, -R - 1.6]], 0.3, 0.26, tissue(0xf5cba7), 24), 'Көру жүйкесі', 'Тор қабықтан шыққан жүйке импульстерін мидың желке бөлігіндегі көру орталығына жеткізеді.'));
    g.userData.view = V(1, 0.5, 0.75);
    return g;
  },

  /* ---------- Құлақ ---------- */
  ear() {
    const g = new THREE.Group();
    /* құлақ қалқаны: иілген пластина + бұйра жиегі */
    const es = new THREE.Shape(); es.moveTo(0, -1.5); es.bezierCurveTo(0.9, -1.5, 0.55, -0.6, 0.9, 0.2); es.bezierCurveTo(1.1, 1.2, 0.5, 1.75, -0.2, 1.6); es.bezierCurveTo(-0.95, 1.45, -0.85, 0.6, -0.45, 0.25); es.bezierCurveTo(-0.3, -0.3, -0.6, -1.5, 0, -1.5);
    const skinM = tissue(0xf1b8a0, { bumpScale: 0.3 });
    const pinG = deform(new THREE.ExtrudeGeometry(es, { depth: 0.12, bevelEnabled: true, bevelSize: 0.13, bevelThickness: 0.14, bevelSegments: 5, curveSegments: 40 }), v => { v.z += 0.18 * (v.x * v.x) - 0.12 * v.y; });
    const outer = new THREE.Group(); outer.add(new THREE.Mesh(pinG, skinM));
    outer.add(tube([[0.35, -0.75, 0.3], [0.55, 0.2, 0.33], [0.35, 1.0, 0.3], [-0.2, 1.2, 0.28]], 0.08, skinM, 40));
    const con = new THREE.Mesh(new THREE.CircleGeometry(0.42, 40), tissue(0xd98c7a, { bumpMap: null })); con.position.set(-0.05, -0.1, 0.3); con.scale.set(1, 1.3, 1); outer.add(con);
    outer.rotation.y = -Math.PI * 0.7; outer.position.set(-3.5, 0.1, 0.25);
    g.add(info(outer, 'Құлақ қалқаны', 'Сыртқы құлақтың шеміршекті бөлігі: дыбыс толқындарын жинап, есту жолына бағыттайды.'));
    g.add(info(taper([[-3.2, 0.2, 0], [-2.2, 0.1, 0.05], [-1.2, 0.05, 0]], 0.38, 0.28, tissue(0xe6a58e, { side: THREE.DoubleSide, transparent: true, opacity: 0.8 }), 32), 'Сыртқы есту жолы', 'Ұзындығы 2,5 см жуық түтік: дыбысты дабыл жарғағына жеткізеді. Құлақ күкірті шаң мен микробтарды ұстайды.'));
    const drum = new THREE.Mesh(new THREE.CircleGeometry(0.4, 48), membrane(0xf5b7b1, 0.85)); drum.rotation.y = Math.PI / 2; drum.position.set(-1.15, 0.05, 0);
    g.add(info(drum, 'Дабыл жарғағы', 'Сыртқы және ортаңғы құлақтың шекарасындағы жұқа жарғақ: дыбыс толқынынан тербеледі.'));
    const boneM = tissue(0xf7f1e3, { bumpScale: 0.3 });
    const mal = new THREE.Group(); mal.add(at(new THREE.Mesh(new THREE.SphereGeometry(0.17, 24, 16), boneM), -0.85, 0.42, 0)); mal.add(taper([[-0.85, 0.35, 0], [-1.05, 0.15, 0], [-1.12, -0.12, 0]], 0.07, 0.04, boneM, 16));
    g.add(info(mal, 'Балғашық', 'Есту сүйекшелерінің біріншісі: дабыл жарғағына бекінген, тербелісті төсқа береді.'));
    const inc = new THREE.Group(); inc.add(at(new THREE.Mesh(new THREE.SphereGeometry(0.16, 24, 16), boneM), -0.6, 0.45, 0)); inc.add(taper([[-0.55, 0.38, 0], [-0.5, 0.15, 0], [-0.42, 0.0, 0]], 0.06, 0.04, boneM, 16));
    g.add(info(inc, 'Төс', 'Ортаңғы есту сүйекшесі: балғашық пен үзеңгіні байланыстырады.'));
    const stp = new THREE.Group(); stp.add(tube([[-0.42, 0.0, 0], [-0.3, 0.12, 0.12], [-0.12, 0.08, 0.12]], 0.035, boneM, 16), tube([[-0.42, 0.0, 0], [-0.3, -0.08, -0.12], [-0.12, -0.04, -0.12]], 0.035, boneM, 16));
    const fp = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.17, 0.05, 24), boneM); fp.rotation.z = Math.PI / 2; fp.position.set(-0.1, 0.02, 0); stp.add(fp);
    g.add(info(stp, 'Үзеңгі', 'Адам денесіндегі ең кішкентай сүйек: тербелісті ішкі құлақтың сопақша терезесіне жеткізеді.'));
    g.add(shell(info(at(new THREE.Mesh(new THREE.SphereGeometry(0.75, 32, 24), membrane(0xd5f5e3, 0.18)), -0.55, 0.15, 0), 'Дабыл қуысы (ортаңғы құлақ)', 'Ауаға толы қуыс: ішінде үш есту сүйекшесі орналасқан.')));
    g.add(info(taper([[-0.6, -0.5, 0], [-0.3, -1.2, 0.2], [0.3, -2.0, 0.3]], 0.13, 0.2, tissue(0xd98880), 24), 'Есту түтігі (Евстахий түтігі)', 'Ортаңғы құлақты жұтқыншақпен жалғайды: дабыл жарғағының екі жағындағы ауа қысымын теңестіреді.'));
    /* ұлу (кохлея) — спираль */
    const coch = []; for (let i = 0; i <= 160; i++) { const t = i / 160, a = t * Math.PI * 2 * 2.6, r = 0.55 * (1 - t * 0.75); coch.push(V(0.5 + t * 0.55, -0.4 + Math.sin(a) * r, Math.cos(a) * r)); }
    g.add(info(taper(coch, 0.17, 0.06, tissue(0xf5b041, { bumpScale: 0.3 }), 160), 'Ұлу (кохлея)', 'Ішкі құлақтағы 2,5 айналымды спираль түтік: ішіндегі сұйық пен түкті жасушалар тербелісті жүйке импульсіне айналдырады.'));
    const sc = new THREE.Group(), scM = tissue(0x76d7c4, { bumpScale: 0.3 });
    [[0, 0, 0], [Math.PI / 2, 0, 0], [0, Math.PI / 2, 0]].forEach((r, i) => { const t = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.06, 12, 48, Math.PI * 1.6), scM); t.rotation.set(...r); t.position.set(0.25 + i * 0.12, 0.85, 0); sc.add(t); });
    sc.add(at(new THREE.Mesh(new THREE.SphereGeometry(0.28, 24, 16), scM), 0.15, 0.4, 0));
    g.add(info(sc, 'Жартылай шеңберлі өзекшелер (тепе-теңдік мүшесі)', 'Үш жазықтықта орналасқан өзекшелер мен кіреберіс: дененің кеңістіктегі қалпын, тепе-теңдігін сезеді.'));
    g.add(info(taper([[1.1, -0.2, 0], [1.9, 0.1, 0], [2.8, 0.4, 0]], 0.13, 0.16, tissue(0xf9e79f), 24), 'Есту жүйкесі', 'Ұлудан шыққан импульстерді мидың самай бөлігіндегі есту орталығына жеткізеді.'));
    g.userData.view = V(0.2, 0.5, 1);
    return g;
  },

  /* ---------- Тері (кесінді блок) ---------- */
  skin() {
    const g = new THREE.Group(); const W = 4.4, D = 3;
    const epiTex = canvasTex(128, (c, s) => { c.fillStyle = '#e8b796'; c.fillRect(0, 0, s, s); c.strokeStyle = 'rgba(150,90,60,.35)'; for (let i = 0; i < 40; i++) { c.beginPath(); c.moveTo(Math.random() * s, Math.random() * s); c.lineTo(Math.random() * s, Math.random() * s); c.stroke(); } }, 2);
    g.add(info(at(new THREE.Mesh(new RoundedBoxGeometry(W, 0.3, D, 2, 0.05), tissue(0xffffff, { map: epiTex, bumpScale: 0.8 })), 0, 1.35, 0), 'Эпидермис (беткі қабат)', 'Терінің сыртқы көп қабатты қабаты: үстіңгі жасушалары мүйізденіп түлейді, төменгісі үнемі бөлініп жаңарады. Пигмент (меланин) осында.'));
    g.add(info(at(new THREE.Mesh(new THREE.BoxGeometry(W, 1.6, D), tissue(0xf2a7a0, { bumpScale: 0.5, transparent: true, opacity: 0.55, depthWrite: false })), 0, 0.4, 0), 'Дерма (нағыз тері)', 'Дәнекер ұлпадан тұратын берік, серпімді қабат: мұнда қан тамырлары, жүйке ұштары, түк қапшықтары, тер және май бездері орналасқан.'));
    const fat = scatter(organic(new THREE.SphereGeometry(0.28, 20, 16), 0.04, 3), tissue(0xf9e08a, { roughness: 0.25, clearcoat: 0.9, bumpMap: null }), 110, (o, i) => { o.position.set(rnd(-W / 2 + 0.25, W / 2 - 0.25), rnd(-1.25, -0.55), rnd(-D / 2 + 0.25, D / 2 - 0.25)); o.scale.setScalar(rnd(0.8, 1.25)); });
    fat.add(at(new THREE.Mesh(new THREE.BoxGeometry(W, 0.85, D), tissue(0xfcf3cf, { transparent: true, opacity: 0.45, depthWrite: false, bumpMap: null })), 0, -0.9, 0));
    g.add(info(fat, 'Тері асты май қабаты', 'Май жасушаларынан тұратын қабат: денені суықтан, соққыдан қорғайды, қоректік заттардың қоры.'));
    const hairM = tissue(0x3e2723, { bumpMap: null, roughness: 0.3 }), hairs = new THREE.Group(), fol = new THREE.Group(), seb = new THREE.Group(), mus = new THREE.Group();
    [[-1.2, -0.6], [0.3, 0.5], [1.5, -0.7]].forEach(([x, z]) => {
      hairs.add(tube([[x, -0.2, z], [x + 0.1, 1.2, z], [x + 0.45, 2.6, z + 0.1]], 0.04, hairM, 24));
      fol.add(taper([[x, 1.2, z], [x - 0.03, 0.4, z], [x - 0.05, -0.25, z]], 0.12, 0.2, tissue(0xd98c7a, { bumpScale: 0.3 }), 16));
      fol.add(at(new THREE.Mesh(new THREE.SphereGeometry(0.2, 20, 16), tissue(0xb03a2e)), x - 0.05, -0.32, z));
      [0.28, -0.28].forEach(dz => seb.add(at(new THREE.Mesh(organic(new THREE.SphereGeometry(0.17, 20, 14), 0.04, 4), tissue(0xf7dc6f)), x + 0.22, 0.75, z + dz * 0.5)));
      mus.add(taper([[x + 0.12, 0.5, z], [x + 0.5, 0.75, z], [x + 0.75, 1.1, z]], 0.05, 0.035, tissue(0xc0392b, { bumpMap: null }), 12));
    });
    g.add(info(hairs, 'Шаш (түк)', 'Мүйізді заттан (кератиннен) тұратын жіпше: түк қапшығында өседі.'));
    g.add(info(fol, 'Түк қапшығы және түбірі', 'Түктің түбірі орналасқан қалта: түбіріндегі түк бүртігі қан тамырлары арқылы қоректенеді.'));
    g.add(info(seb, 'Май безі', 'Түк қапшығына ашылатын без: майы теріні жұмсартып, түкті сусып кетуден сақтайды.'));
    g.add(info(mus, 'Түкті көтеретін бұлшықет', 'Суықта немесе қорыққанда жиырылып, түкті тікейтеді («қаз терісі»).'));
    const sw = []; for (let i = 0; i < 70; i++) { const a = i * 0.55; sw.push(V(-0.35 + Math.cos(a) * 0.18 + Math.sin(i * 0.3) * 0.08, -0.45 + Math.sin(i * 0.9) * 0.1, 0.9 + Math.sin(a) * 0.18)); }
    const swg = new THREE.Group(); swg.add(tube(sw, 0.05, tissue(0x85c1e9, { bumpMap: null }), 300)); swg.add(tube([[-0.35, -0.35, 0.9], [-0.25, 0.4, 0.95], [-0.4, 1.0, 0.9], [-0.35, 1.5, 0.9]], 0.04, tissue(0x85c1e9, { bumpMap: null }), 32));
    g.add(info(swg, 'Тер безі және түтігі', 'Шумақ тәрізді без: тер бөліп, денені салқындатады және зат алмасудың соңғы өнімдерін шығарады.'));
    const vs = new THREE.Group();
    vs.add(tube([[-W / 2, -0.15, -0.9], [-0.5, 0.0, -1.1], [0.6, -0.1, -0.9], [W / 2, 0.05, -1.0]], 0.08, tissue(0xc0392b, { bumpMap: null }), 48));
    vs.add(tube([[-W / 2, -0.3, 0.2], [-0.6, -0.25, 0.1], [0.8, -0.35, 0.25], [W / 2, -0.25, 0.1]], 0.08, tissue(0x2e86c1, { bumpMap: null }), 48));
    for (let i = 0; i < 6; i++) { const x = -1.8 + i * 0.7; vs.add(tube([[x, -0.1, -1.0], [x + 0.1, 0.6, -0.6], [x + 0.2, 1.1, -0.2], [x + 0.25, 0.4, 0.15], [x + 0.2, -0.25, 0.15]], 0.025, tissue(0x8e44ad, { bumpMap: null }), 40)); }
    g.add(info(vs, 'Қан тамырлары', 'Артериялар (қызыл) мен веналар (көк) және қылтамырлар: теріні қоректендіріп, дене температурасын реттеуге қатысады.'));
    const nv = new THREE.Group(); nv.add(tube([[W / 2, -0.6, 0.9], [1.0, -0.4, 0.8], [0.2, 0.3, 0.6], [0.1, 1.15, 0.5]], 0.035, tissue(0xf4d03f, { bumpMap: null }), 40)); nv.add(at(new THREE.Mesh(new THREE.SphereGeometry(0.1, 16, 12), tissue(0xf4d03f)), 0.1, 1.15, 0.5));
    const pac = at(new THREE.Mesh(new THREE.SphereGeometry(0.22, 24, 16), tissue(0xfad7a0, { bumpMap: ridgeTex(14), bumpScale: 1.5 })), 1.2, -0.35, 0.8); pac.scale.set(1.5, 1, 1); nv.add(pac);
    g.add(info(nv, 'Жүйке ұштары (рецепторлар)', 'Жанасуды, қысымды, ауырсынуды, ыстық пен суықты сезетін сезімтал ұштар.'));
    g.userData.view = V(1.4, 0.8, 1.6);
    return g;
  },

  /* ---------- Тіс (тілігі) ---------- */
  tooth() {
    const g = new THREE.Group(), cut = Math.PI * 1.5, ps = Math.PI * 0.25;
    const lathe = (pts, mat) => new THREE.Mesh(new THREE.LatheGeometry(pts.map(([x, y]) => new THREE.Vector2(x, y)), 96, ps, cut), mat);
    const capFill = (pts, mat) => { const sh = new THREE.Shape(); sh.moveTo(0, pts[0][1]); pts.forEach(([x, y]) => sh.lineTo(x, y)); sh.lineTo(0, pts[pts.length - 1][1]); const gg = new THREE.Group(); [ps, ps + cut].forEach(a => { const m = new THREE.Mesh(new THREE.ShapeGeometry(sh), mat); m.rotation.y = a - Math.PI / 2; gg.add(m); }); return gg; };
    const en = [[0.02, 2.3], [0.55, 2.25], [0.95, 2.0], [1.12, 1.4], [1.05, 0.7], [0.92, 0.45]];
    const de = [[0.02, 2.05], [0.5, 2.0], [0.86, 1.75], [0.98, 1.2], [0.92, 0.5], [0.8, -0.6], [0.6, -1.8], [0.28, -2.75], [0.02, -2.9]];
    const pu = [[0.02, 1.35], [0.3, 1.3], [0.42, 0.9], [0.36, -0.4], [0.22, -1.6], [0.08, -2.7], [0.02, -2.8]];
    const enM = tissue(0xfdfefe, { roughness: 0.15, clearcoat: 1, bumpMap: null, side: THREE.DoubleSide });
    const enG = new THREE.Group(); enG.add(lathe(en, enM), capFill([[0.02, 2.3], ...en.slice(1), [0.92, 0.45], [0.8, 0.5], [0.98, 1.2], [0.86, 1.75], [0.5, 2.0], [0.02, 2.05]], enM));
    g.add(info(enG, 'Эмаль', 'Тіс тәжін жабатын адам ағзасындағы ең қатты ұлпа: тісті үгілуден, жегіден қорғайды.'));
    const deM = tissue(0xf9e2a6, { side: THREE.DoubleSide, bumpScale: 0.3 }); const deG = new THREE.Group(); deG.add(lathe(de, deM), capFill([...de, [0.02, -2.8], [0.08, -2.7], [0.22, -1.6], [0.36, -0.4], [0.42, 0.9], [0.3, 1.3], [0.02, 1.35]].slice(0), deM));
    g.add(info(deG, 'Дентин', 'Тістің негізгі массасын құрайтын, сүйекке ұқсас қатты зат.'));
    const puM = tissue(0xe74c3c, { side: THREE.DoubleSide, bumpScale: 0.4 }); const puG = new THREE.Group(); puG.add(lathe(pu, puM), capFill(pu, puM));
    g.add(info(puG, 'Пульпа (тіс ұлпасы)', 'Тістің ішіндегі жұмсақ ұлпа: қан тамырлары мен жүйкелер арқылы тісті қоректендіріп, сезімталдық береді.'));
    const nv = new THREE.Group(); nv.add(tube([[0.05, 1.1, 0.05], [0.08, -0.5, 0.08], [0.04, -2.8, 0.05], [0.1, -3.6, 0.2]], 0.035, tissue(0x2e86c1, { bumpMap: null }), 40), tube([[-0.05, 1.1, 0], [-0.06, -0.5, 0.02], [-0.03, -2.8, 0], [-0.15, -3.6, 0.2]], 0.035, tissue(0xc0392b, { bumpMap: null }), 40), tube([[0, 1.0, -0.06], [0, -0.5, -0.06], [0, -2.8, -0.04], [0.05, -3.6, -0.15]], 0.03, tissue(0xf4d03f, { bumpMap: null }), 40));
    g.add(info(nv, 'Қан тамырлары мен жүйке', 'Түбір ұшындағы тесік арқылы кіріп, пульпаны қоректендіреді және сезім береді.'));
    const gum = new THREE.Mesh(new THREE.LatheGeometry([[1.0, 0.75], [1.35, 0.6], [1.6, 0.2], [1.8, -0.2]].map(([x, y]) => new THREE.Vector2(x, y)), 96, Math.PI / 2, Math.PI), tissue(0xf1948a, { side: THREE.DoubleSide, bumpScale: 0.5 }));
    g.add(info(gum, 'Қызыл иек', 'Жақ сүйегін және тіс мойнын жауып тұратын шырышты қабық.'));
    const bone = new THREE.Mesh(new THREE.LatheGeometry([[0.98, -0.2], [1.9, -0.2], [2.0, -1.5], [1.9, -3.3], [0.0, -3.4], [0.32, -3.0], [0.7, -1.8], [0.9, -0.6]].map(([x, y]) => new THREE.Vector2(x, y)), 96, Math.PI / 2, Math.PI), tissue(0xf5eedc, { side: THREE.DoubleSide, bumpMap: bumpFine(), bumpScale: 1.5, roughness: 0.8 }));
    g.add(info(bone, 'Жақ сүйегі (ұяшық)', 'Тіс түбірі бекінетін сүйек ұяшығы. Түбір сүйекке тамыр үсті жарғағы (периодонт) арқылы бекінеді.'));
    const zones = new THREE.Group(), zm = new THREE.LineBasicMaterial({ color: 0x1b4f72 });
    g.add(info(at(new THREE.Mesh(new THREE.TorusGeometry(1.02, 0.03, 8, 64, cut), new THREE.MeshBasicMaterial({ color: 0x1b4f72 })).rotateX(Math.PI / 2), 0, 0.5, 0), 'Тіс мойны', 'Тәж бен түбірдің аралығы: қызыл иекпен жабылған жер.'));
    g.userData.view = V(1.3, 0.4, 1.2);
    return g;
  },
});

Object.assign(MODELS, {
  /* ---------- Ағаш сабағының ішкі құрылысы (сатылы кесінді) ---------- */
  stem() {
    const g = new THREE.Group(), th0 = Math.PI * 0.15, thL = Math.PI * 1.7;
    const layer = (rIn, rOut, h, sideMat, topMat, name, text) => {
      const gg = new THREE.Group();
      gg.add(at(new THREE.Mesh(new THREE.CylinderGeometry(rOut, rOut, h, 96, 1, true, th0, thL), sideMat), 0, h / 2, 0));
      const top = new THREE.Mesh(new THREE.RingGeometry(rIn, rOut, 96, 1, th0 - Math.PI / 2, thL), topMat); top.rotation.x = -Math.PI / 2; top.rotation.z = 0; top.position.y = h + 0.002; gg.add(top);
      [th0, th0 + thL].forEach(a => { const f = new THREE.Mesh(new THREE.PlaneGeometry(rOut - rIn, h), topMat); f.position.set(Math.sin(a) * (rIn + rOut) / 2, h / 2, Math.cos(a) * (rIn + rOut) / 2); f.rotation.y = a - Math.PI / 2; f.material.side = THREE.DoubleSide; gg.add(f); });
      g.add(info(gg, name, text));
    };
    const ringsTex = canvasTex(512, (c, s) => { c.fillStyle = '#e8c98f'; c.fillRect(0, 0, s, s); for (let r = 40; r < s * 0.5; r += 14 + Math.random() * 8) { c.strokeStyle = 'rgba(120,70,25,.85)'; c.lineWidth = 5; c.beginPath(); c.arc(s / 2, s / 2, r, 0, Math.PI * 2); c.stroke(); } c.strokeStyle = 'rgba(160,110,60,.35)'; c.lineWidth = 1.5; for (let i = 0; i < 60; i++) { const a = i / 60 * Math.PI * 2; c.beginPath(); c.moveTo(s / 2 + Math.cos(a) * 30, s / 2 + Math.sin(a) * 30); c.lineTo(s / 2 + Math.cos(a) * s / 2, s / 2 + Math.sin(a) * s / 2); c.stroke(); } });
    const woodTop = matte(0xffffff, { map: ringsTex });
    const ringUV = (mesh, R) => { const p = mesh.geometry.attributes.position, uv = mesh.geometry.attributes.uv; for (let i = 0; i < p.count; i++) uv.setXY(i, 0.5 + p.getX(i) / (2 * R), 0.5 + p.getY(i) / (2 * R)); uv.needsUpdate = true; };
    const barkTex = canvasTex(256, (c, s) => { c.fillStyle = '#5d4037'; c.fillRect(0, 0, s, s); for (let i = 0; i < 70; i++) { c.strokeStyle = `rgba(${30 + Math.random() * 30},${20 + Math.random() * 20},10,.8)`; c.lineWidth = 2 + Math.random() * 4; const x = Math.random() * s; c.beginPath(); c.moveTo(x, 0); c.bezierCurveTo(x + rnd(-15, 15), s * 0.3, x + rnd(-15, 15), s * 0.6, x + rnd(-10, 10), s); c.stroke(); } }, 3);
    layer(1.75, 2.0, 2.0, tissue(0xffffff, { map: barkTex, bumpMap: barkTex, bumpScale: 4, roughness: 0.95, clearcoat: 0 }), matte(0x6d4c41, { side: THREE.DoubleSide }), 'Қабық (тоз)', 'Сабақты сыртынан қорғайтын өлі жасушалардан тұратын қабат: суды өткізбейді, ауру тудырғыштардан, суықтан қорғайды. Жасымықтар арқылы газ алмасады.');
    layer(1.55, 1.75, 2.35, matte(0x8d6e63), matte(0xa1887f, { side: THREE.DoubleSide }), 'Тін (флоэма, елек түтіктері)', 'Қабықтың ішкі қабаты: жапырақтан органикалық заттарды төмен қарай (тамырға) тасымалдайды. Тін талшықтары беріктік береді.');
    layer(1.48, 1.55, 2.55, tissue(0x7cb342, { bumpMap: null }), matte(0x8bc34a, { side: THREE.DoubleSide }), 'Камбий', 'Бөлінуге қабілетті жасушалардың жұқа қабаты: сабақты жуандатады. Сыртқа тін, ішке сүрек жасушаларын түзеді.');
    layer(0.3, 1.48, 2.95, matte(0xd7b377, { roughness: 0.8 }), woodTop, 'Сүрек (ксилема) және жылдық сақиналар', 'Сабақтың негізгі бөлігі: түтіктері арқылы су мен минерал тұздар тамырдан жоғары көтеріледі. Әр жылы бір сақина қосылады — сақиналарды санап ағаштың жасын білуге болады.');
    layer(0.0, 0.3, 3.15, matte(0xf3e5ab), matte(0xfff8dc, { side: THREE.DoubleSide }), 'Өзек', 'Сабақтың ортасындағы борпылдақ ұлпа: қоректік заттар қоры жиналады.');
    g.traverse(o => { if (o.isMesh && o.geometry.type === 'RingGeometry' && o.material === woodTop) ringUV(o, 1.48); });
    g.userData.view = V(1.2, 1.3, 1.6);
    return g;
  },

  /* ---------- Тамыр аймақтары және тамырдың ішкі құрылысы ---------- */
  root() {
    const g = new THREE.Group();
    const zone = (y0, y1, r0, r1, col, name, text, extra) => { const m = new THREE.Mesh(new THREE.CylinderGeometry(r0, r1, y0 - y1, 48, 8), tissue(col, { bumpScale: 0.4 })); m.position.y = (y0 + y1) / 2; const gg = new THREE.Group(); gg.add(m); if (extra) extra(gg); g.add(info(gg, name, text)); };
    zone(4.2, 1.9, 0.36, 0.34, 0xd7ccc8, 'Өткізу аймағы', 'Тамырдың ең ұзын бөлігі: сіңірілген су мен минерал тұздар осы арқылы сабаққа көтеріледі. Мұнда жанама тамырлар шығады.', gg => { [[2.6, 1], [3.4, -1], [3.0, 0.4]].forEach(([y, s]) => gg.add(taper([[0, y, 0], [0.7 * s, y - 0.4, 0.3], [1.4 * s, y - 1.0, 0.2]], 0.14, 0.05, tissue(0xd7ccc8, { bumpScale: 0.4 }), 24))); });
    zone(1.9, 0.2, 0.34, 0.3, 0xf5f0e1, 'Сору аймағы (тамыр түктері)', 'Сыртында мыңдаған тамыр түктері бар аймақ: топырақтан су мен еріген минерал тұздарды сіңіреді.', gg => { const m = scatter(new THREE.CylinderGeometry(0.012, 0.012, 1, 4), tissue(0xffffff, { bumpMap: null, transparent: true, opacity: 0.85 }), 520, (o, i) => { const y = rnd(0.3, 1.8), a = rnd(0, Math.PI * 2), L = rnd(0.35, 0.75); o.position.set(Math.cos(a) * (0.32 + L / 2), y, Math.sin(a) * (0.32 + L / 2)); o.scale.set(1, L, 1); o.quaternion.setFromUnitVectors(V(0, 1, 0), V(Math.cos(a), rnd(-0.25, 0.15), Math.sin(a)).normalize()); }); gg.add(m); });
    zone(0.2, -0.75, 0.3, 0.25, 0xfff3c4, 'Өсу (созылу) аймағы', 'Жасушалар ұзарып өсетін аймақ: тамыр осы арқылы топыраққа тереңдейді.');
    zone(-0.75, -1.25, 0.25, 0.2, 0xffe082, 'Бөліну аймағы', 'Ұсақ, тығыз орналасқан жасушалар үздіксіз бөлінетін аймақ (түзуші ұлпа).');
    const cap = new THREE.Mesh(new THREE.SphereGeometry(0.23, 32, 16, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), tissue(0xffb74d, { bumpScale: 0.6 })); cap.scale.set(1, 1.9, 1); cap.position.y = -1.25;
    g.add(info(cap, 'Тамыр оймақшасы', 'Тамыр ұшын жапқан қорғаныш «қалпақша»: бөліну аймағын топырақ бөлшектерінен зақымданудан сақтайды.'));
    /* Көлденең кесінді (жанында) */
    const cs = new THREE.Group(); at(cs, 3.1, 1.2, 0); cs.rotation.x = 0.9;
    const disc = (r, h, col, name, text) => { const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, 64), tissue(col, { bumpScale: 0.3 })); cs.add(info(m, name, text)); return m; };
    disc(1.25, 0.3, 0xf5f0e1, 'Кесінді: тамыр терісі (эпиблема)', 'Тамырды сыртынан жабатын жасушалар қабаты: тамыр түктері осы жасушалардың өсінділері.');
    disc(1.17, 0.34, 0xc5e1a5, 'Кесінді: алғашқы қабық', 'Тамыр терісі мен орталық цилиндр арасындағы ірі жасушалар: суды ішке өткізеді, қор жинайды.');
    disc(0.52, 0.38, 0xa1887f, 'Кесінді: эндодерма', 'Орталық цилиндрді қоршайтын бір қабат жасушалар: ішке өтетін суды «сүзіп», реттейді.');
    disc(0.46, 0.4, 0xfff59d, 'Кесінді: орталық цилиндр (перицикл)', 'Тамырдың ортасындағы өткізгіш ұлпалар орналасқан бөлік. Перициклден жанама тамырлар өседі.');
    const xs = new THREE.Group(), xM = tissue(0xc62828, { bumpMap: null });
    xs.add(at(new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.44, 24), xM), 0, 0, 0));
    for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2, b = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.44, 0.09), xM); b.position.set(Math.cos(a) * 0.17, 0, Math.sin(a) * 0.17); b.rotation.y = -a; xs.add(b); }
    cs.add(info(xs, 'Кесінді: ксилема', 'Жұлдыз тәрізді орналасқан су өткізгіш түтіктер: су мен минерал тұздарды жоғары көтереді.'));
    const ph = new THREE.Group(); for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2 + Math.PI / 4; ph.add(at(new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.44, 20), tissue(0x1e88e5, { bumpMap: null })), Math.cos(a) * 0.27, 0, Math.sin(a) * 0.27)); }
    cs.add(info(ph, 'Кесінді: флоэма', 'Ксилема сәулелерінің арасында орналасқан: органикалық заттарды тамырға жеткізеді.'));
    g.add(cs);
    g.userData.view = V(1.3, 0.6, 2.2);
    return g;
  },

  /* ---------- Гүл (тілігі бар аналық) ---------- */
  flower() {
    const g = new THREE.Group();
    g.add(info(taper([[0, -3.2, 0], [0.08, -1.8, 0.05], [0, -0.35, 0]], 0.1, 0.13, tissue(0x558b2f), 24), 'Гүл сағағы', 'Гүлді сабаққа бекітетін бөлік.'));
    g.add(info(at(new THREE.Mesh(new THREE.SphereGeometry(0.38, 32, 16, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), tissue(0x689f38)), 0, -0.05, 0).rotateX(Math.PI), 'Гүл табаны', 'Сағақтың кеңейген ұшы: гүлдің барлық бөліктері осыған бекінеді.'));
    const petalShape = (L, W) => { const sh = new THREE.Shape(); sh.moveTo(0, 0); sh.bezierCurveTo(W, L * 0.25, W * 1.1, L * 0.8, 0, L); sh.bezierCurveTo(-W * 1.1, L * 0.8, -W, L * 0.25, 0, 0); return sh; };
    const curl = (geo, k) => deform(geo, v => { v.z = k * (v.y * v.y) * 0.35 - 0.15 * v.x * v.x; });
    const sep = new THREE.Group(), pet = new THREE.Group();
    const petTex = canvasTex(128, (c, s) => { const gr = c.createLinearGradient(0, s, 0, 0); gr.addColorStop(0, '#fff3b0'); gr.addColorStop(0.35, '#f06292'); gr.addColorStop(1, '#c2185b'); c.fillStyle = gr; c.fillRect(0, 0, s, s); c.strokeStyle = 'rgba(120,0,50,.25)'; for (let i = 0; i < 9; i++) { c.beginPath(); c.moveTo(s / 2, s); c.quadraticCurveTo(s / 2 + (i - 4) * 6, s / 2, s / 2 + (i - 4) * 13, 0); c.stroke(); } });
    for (let i = 0; i < 5; i++) {
      const a = i / 5 * Math.PI * 2;
      const s = new THREE.Mesh(curl(new THREE.ShapeGeometry(petalShape(1.1, 0.35), 16), -0.3), tissue(0x7cb342, { side: THREE.DoubleSide })); s.position.y = 0.05; s.rotation.set(0, a + Math.PI / 5, 0, 'YXZ'); s.rotateX(-1.25); sep.add(s);
      const geo = curl(new THREE.ShapeGeometry(petalShape(2.1, 0.8), 24), 0.25), uv = geo.attributes.uv, p = geo.attributes.position; for (let k = 0; k < p.count; k++) uv.setXY(k, p.getX(k) / 2 + 0.5, p.getY(k) / 2.1);
      const pp = new THREE.Mesh(geo, tissue(0xffffff, { map: petTex, side: THREE.DoubleSide, sheen: 1, sheenColor: new THREE.Color(0xffc1e3), bumpScale: 0.2 })); pp.position.y = 0.15; pp.rotation.set(0, a, 0, 'YXZ'); pp.rotateX(-1.2); pet.add(pp);
    }
    g.add(info(sep, 'Тостағанша жапырақшалары', 'Гүлдің сыртқы жасыл жапырақшалары: бүршік кезінде гүлдің нәзік бөліктерін қорғайды.'));
    g.add(info(pet, 'Күлте жапырақшалары', 'Түрлі түсті жапырақшалар: жәндіктерді тозаңдандыруға тартады.'));
    const fil = new THREE.Group(), anth = new THREE.Group(), pol = new THREE.Group();
    for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2 + 0.2, top = V(Math.cos(a) * 0.62, 1.35, Math.sin(a) * 0.62); fil.add(tube([V(Math.cos(a) * 0.2, 0.2, Math.sin(a) * 0.2), V(Math.cos(a) * 0.45, 0.8, Math.sin(a) * 0.45), top], 0.025, tissue(0xfff9c4, { bumpMap: null }), 16)); const an = new THREE.Mesh(new THREE.CapsuleGeometry(0.08, 0.18, 8, 16), tissue(0xffb300, { bumpScale: 0.8 })); an.position.copy(top).add(V(0, 0.08, 0)); an.rotation.z = 0.3; an.lookAt(0, 3, 0); anth.add(an); for (let k = 0; k < 6; k++) pol.add(at(new THREE.Mesh(new THREE.SphereGeometry(0.025, 8, 6), tissue(0xffd54f, { bumpMap: null })), top.x + rnd(-0.12, 0.12), top.y + 0.1 + rnd(-0.1, 0.12), top.z + rnd(-0.12, 0.12))); }
    g.add(info(fil, 'Аталық жіпшесі', 'Тозаңқапты ұстап тұратын жіңішке сабақша (аталықтың бөлігі).'));
    g.add(info(anth, 'Тозаңқап', 'Аталықтың ұшындағы қапшық: ішінде тозаң дәндері (аталық жыныс жасушалары) түзіледі.'));
    g.add(info(pol, 'Тозаң дәндері', 'Ұсақ дәндер: тозаңдану кезінде желмен немесе жәндіктермен аналықтың аузына түседі.'));
    const ov = new THREE.Mesh(new THREE.SphereGeometry(0.36, 48, 32, Math.PI * 0.2, Math.PI * 1.6), tissue(0x9ccc65, { side: THREE.DoubleSide })); ov.scale.set(1, 1.25, 1); ov.position.y = 0.45;
    g.add(info(ov, 'Түйін (аналық)', 'Аналықтың төменгі кеңейген бөлігі: ішінде тұқым бүршіктері бар. Ұрықтанғаннан кейін жемісге айналады.'));
    const ovl = new THREE.Group(); for (let i = 0; i < 6; i++) ovl.add(at(new THREE.Mesh(new THREE.SphereGeometry(0.07, 16, 12), tissue(0xfff59d)), rnd(-0.12, 0.12), 0.3 + i * 0.06, rnd(-0.12, 0.12)));
    g.add(info(ovl, 'Тұқым бүршігі', 'Түйін ішіндегі бүршіктер: ішінде аналық жыныс жасушасы (жұмыртқа жасуша) бар. Қосарлы ұрықтанудан соң тұқымға айналады.'));
    g.add(info(tube([[0, 0.85, 0], [0.02, 1.3, 0], [0, 1.75, 0]], 0.05, tissue(0xaed581, { bumpMap: null }), 16), 'Аналық мойны', 'Түйін мен аналық аузын жалғайтын бөлік: тозаң түтігі осы арқылы өседі.'));
    const stg = new THREE.Group(); for (let i = 0; i < 3; i++) { const a = i / 3 * Math.PI * 2; stg.add(taper([[0, 1.75, 0], [Math.cos(a) * 0.12, 1.88, Math.sin(a) * 0.12], [Math.cos(a) * 0.2, 1.92, Math.sin(a) * 0.2]], 0.06, 0.04, tissue(0xd4e157, { bumpScale: 1 }), 12)); }
    g.add(info(stg, 'Аналық аузы', 'Аналықтың жабысқақ ұшы: тозаң дәндері осыған түсіп, жабысады.'));
    g.userData.view = V(1, 0.9, 1.4);
    return g;
  },

  /* ---------- Саңырауқұлақ (қалпақшалы) ---------- */
  mushroom() {
    const g = new THREE.Group(), ps = Math.PI * 0.25, pl = Math.PI * 1.5;
    const capTex = canvasTex(256, (c, s) => { c.fillStyle = '#b5651d'; c.fillRect(0, 0, s, s); for (let i = 0; i < 400; i++) { c.fillStyle = `rgba(80,40,10,${Math.random() * 0.25})`; c.beginPath(); c.arc(Math.random() * s, Math.random() * s, Math.random() * 6, 0, 7); c.fill(); } });
    const capG = new THREE.LatheGeometry([[0.01, 2.45], [0.8, 2.4], [1.5, 2.2], [1.95, 1.8], [2.1, 1.45], [1.9, 1.35], [1.0, 1.55], [0.32, 1.6], [0.01, 1.6]].map(([x, y]) => new THREE.Vector2(x, y)), 96, ps, pl);
    g.add(info(new THREE.Mesh(capG, tissue(0xffffff, { map: capTex, side: THREE.DoubleSide, bumpScale: 0.6 })), 'Қалпақша', 'Саңырауқұлақтың жоғарғы бөлігі: астыңғы жағында споралар түзілетін пластинкалар орналасқан.'));
    const cutShape = new THREE.Shape(); [[0.01, 2.45], [0.8, 2.4], [1.5, 2.2], [1.95, 1.8], [2.1, 1.45], [1.9, 1.35], [1.0, 1.55], [0.32, 1.6], [0.01, 1.6]].forEach(([x, y], i) => i ? cutShape.lineTo(x, y) : cutShape.moveTo(x, y));
    const flesh = new THREE.Group(); [ps, ps + pl].forEach(a => { const m = new THREE.Mesh(new THREE.ShapeGeometry(cutShape), matte(0xfff3e0, { side: THREE.DoubleSide })); m.rotation.y = a - Math.PI / 2; flesh.add(m); });
    g.add(info(flesh, 'Жеміс денесінің жұмсағы', 'Жеміс дене тығыз өрілген гифалардан (жіпшелерден) тұрады.'));
    const gills = new THREE.Group(), gM = tissue(0xf5deb3, { side: THREE.DoubleSide, bumpMap: null, roughness: 0.7 });
    for (let i = 0; i < 64; i++) { const a = ps + 0.05 + i / 64 * (pl - 0.1), sh = new THREE.Shape(); sh.moveTo(0.33, 1.6); sh.lineTo(1.9, 1.38); sh.quadraticCurveTo(1.2, 1.22, 0.33, 1.38); const m = new THREE.Mesh(new THREE.ShapeGeometry(sh, 6), gM); m.rotation.y = a - Math.PI / 2; gills.add(m); }
    g.add(info(gills, 'Пластинкалар', 'Қалпақшаның астындағы жұқа пластинкалар: беттерінде миллиондаған споралар түзіледі.'));
    const spores = scatter(new THREE.SphereGeometry(0.02, 6, 4), tissue(0x6d4c41, { bumpMap: null }), 140, o => { const a = rnd(ps, ps + pl), r = rnd(0.5, 1.85); o.position.set(Math.sin(a) * r, rnd(0.7, 1.3), Math.cos(a) * r); });
    g.add(info(spores, 'Споралар', 'Саңырауқұлақтың көбею жасушалары: жел мен су арқылы таралып, қолайлы жерде жаңа жіпшумақ түзеді.'));
    g.add(info(new THREE.Mesh(new THREE.LatheGeometry([[0.01, 1.6], [0.3, 1.6], [0.28, 0.6], [0.34, -0.4], [0.45, -1.05], [0.01, -1.1]].map(([x, y]) => new THREE.Vector2(x, y)), 64), tissue(0xfaf3e0, { bumpScale: 0.6 })), 'Аяқша', 'Қалпақшаны ұстап, топырақтан жоғары көтеретін бөлік.'));
    g.add(info(at(new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.55, 0.3, 48, 1, true), tissue(0xffffff, { side: THREE.DoubleSide, bumpScale: 0.4 })), 0, 1.05, 0), 'Сақина', 'Аяқшадағы жарғақ қалдығы: жас саңырауқұлақта пластинкаларды жауып тұрған.'));
    const soil = new THREE.Mesh(new THREE.CylinderGeometry(3, 3, 1.2, 64), tissue(0x6d4c41, { transparent: true, opacity: 0.35, depthWrite: false, bumpMap: null }));
    soil.position.y = -1.6; g.add(shell(info(soil, 'Топырақ', 'Жіпшумақ топырақ ішінде өсіп, дайын органикалық заттарды сіңіреді (гетеротроф).')));
    const my = new THREE.Group(), myM = tissue(0xfffde7, { bumpMap: null });
    for (let i = 0; i < 40; i++) { const pts = [V(rnd(-0.3, 0.3), -1.05, rnd(-0.3, 0.3))]; let p = pts[0].clone(); for (let k = 0; k < 5; k++) { p = p.clone().add(V(rnd(-0.6, 0.6), rnd(-0.25, 0.05), rnd(-0.6, 0.6))); p.y = Math.max(p.y, -2.1); p.x = THREE.MathUtils.clamp(p.x, -2.8, 2.8); p.z = THREE.MathUtils.clamp(p.z, -2.8, 2.8); pts.push(p); } my.add(tube(pts, 0.018, myM, 30)); }
    g.add(info(my, 'Жіпшумақ (мицелий)', 'Топырақ ішіндегі жіңішке ақ жіпшелер (гифалар) торы: саңырауқұлақтың қоректенетін негізгі денесі.'));
    g.userData.view = V(1.2, 0.5, 1.3);
    return g;
  },
});

/* Радиусы функциямен берілетін түтік */
function fatTube(points, rFn, material, seg = 120, rad = 20) {
  const c = curve(points), g = new THREE.TubeGeometry(c, seg, 1, rad, false), p = g.attributes.position, cen = new THREE.Vector3(), v = new THREE.Vector3();
  for (let i = 0; i <= seg; i++) { const t = i / seg, r = rFn(t); c.getPointAt(t, cen); for (let j = 0; j <= rad; j++) { const k = i * (rad + 1) + j; v.fromBufferAttribute(p, k).sub(cen).multiplyScalar(r).add(cen); p.setXYZ(k, v.x, v.y, v.z); } }
  g.computeVertexNormals(); return new THREE.Mesh(g, material);
}
const smooth = (a, b, x) => { const t = THREE.MathUtils.clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const flatShape = (pts, mat, z = 0) => { const sh = new THREE.Shape(); pts.forEach(([x, y], i) => i ? sh.lineTo(x, y) : sh.moveTo(x, y)); const m = new THREE.Mesh(new THREE.ShapeGeometry(sh), mat); m.position.z = z; return m; };

Object.assign(MODELS, {
  /* ---------- Зәр шығару жүйесі (бүйрек тілігімен) ---------- */
  kidney() {
    const g = new THREE.Group();
    const bean = side => v => { v.x *= 0.75; v.y *= 1.15; v.z *= 0.5; if (v.x * side > 0) v.x -= side * 0.33 * Math.exp(-((v.y / 0.5) ** 2)) * (Math.abs(v.x) / 0.75); };
    const kM = tissue(0x922b21, { bumpScale: 0.4 });
    /* оң жақтағы бүтін бүйрек (көрерменге қарай оң) */
    const kR = new THREE.Mesh(deform(new THREE.SphereGeometry(1, 64, 48), bean(-1)), kM); kR.position.set(1.7, 1.2, 0);
    /* сол жақтағы — тілігі бар бүйрек */
    const kL = new THREE.Group(); kL.position.set(-1.7, 1.2, 0);
    kL.add(new THREE.Mesh(deform(new THREE.SphereGeometry(1, 64, 48, Math.PI, Math.PI), bean(1)), tissue(0x922b21, { side: THREE.DoubleSide, bumpScale: 0.4 })));
    g.add(info(kR, 'Бүйрек', 'Бұршақ тәрізді жұп мүше: қанды сүзіп, зәр түзеді. Әр бүйректе 1 миллионға жуық нефрон бар.'));
    g.add(info(kL, 'Бүйрек', 'Бұршақ тәрізді жұп мүше: қанды сүзіп, зәр түзеді. Әр бүйректе 1 миллионға жуық нефрон бар.'));
    const outline = (sc, sx = 0) => { const pts = []; for (let i = 0; i <= 80; i++) { const t = i / 80 * Math.PI * 2, v = V(Math.cos(t), Math.sin(t), 0); bean(1)(v); pts.push([v.x * sc + sx, v.y * sc]); } return pts; };
    const cut = new THREE.Group(); cut.position.copy(kL.position);
    cut.add(info(flatShape(outline(0.98), tissue(0xc0392b, { side: THREE.DoubleSide, bumpScale: 0.5 }), 0.002), 'Қыртысты зат', 'Бүйректің сыртқы қабаты: мұнда нефрондардың шумақтары орналасып, қан сүзіліп алғашқы зәр түзіледі.'));
    const pyr = new THREE.Group(); [[-0.15, 0.75, 0.5], [-0.38, 0.38, 0.15], [-0.45, -0.05, -0.1], [-0.38, -0.45, -0.35], [-0.15, -0.8, -0.55]].forEach(([x, y, a]) => { const m = flatShape([[0, -0.18], [0.34, 0], [0, 0.18]], tissue(0x7b241c, { side: THREE.DoubleSide, bumpMap: ridgeTex(30), bumpScale: 1 }), 0.004); m.position.x = x; m.position.y = y; m.rotation.z = a + Math.PI; m.scale.set(1.15, 1, 1); pyr.add(m); });
    cut.add(info(pyr, 'Милы зат (пирамидалар)', 'Бүйректің ішкі қабаты: пирамидалар түзеді, ішіндегі өзекшелерде зәр шоғырланып, жинағыш түтікшелерге құйылады.'));
    const pel = flatShape([[0.05, 0.55], [-0.15, 0.4], [-0.1, 0.1], [-0.18, -0.25], [-0.05, -0.55], [0.15, -0.25], [0.3, -0.1], [0.35, 0.1], [0.2, 0.35]], tissue(0xf5cba7, { side: THREE.DoubleSide, bumpMap: null }), 0.006); pel.position.x = 0.12;
    cut.add(info(pel, 'Бүйрек түбегі', 'Бүйрек тостағаншаларынан зәр жиналатын қуыс: одан зәр несепағарға өтеді.'));
    g.add(cut);
    const aorta = tube([[0, 3.2, -0.6], [0, 1.2, -0.6], [0, -1.3, -0.6]], 0.22, tissue(0xc0392b, { bumpMap: null }), 40), cava = tube([[0.55, 3.2, -0.5], [0.55, 1.2, -0.5], [0.55, -1.3, -0.5]], 0.25, tissue(0x2e86c1, { bumpMap: null }), 40);
    const art = new THREE.Group(); art.add(aorta, tube([[0, 1.35, -0.6], [-0.6, 1.35, -0.4], [-1.25, 1.3, -0.1]], 0.09, tissue(0xc0392b, { bumpMap: null }), 20), tube([[0, 1.35, -0.6], [0.8, 1.35, -0.5], [1.3, 1.3, -0.1]], 0.09, tissue(0xc0392b, { bumpMap: null }), 20));
    const ven = new THREE.Group(); ven.add(cava, tube([[0.55, 1.1, -0.5], [-0.4, 1.1, -0.3], [-1.25, 1.1, 0.0]], 0.1, tissue(0x2e86c1, { bumpMap: null }), 20), tube([[0.55, 1.1, -0.5], [1.0, 1.1, -0.3], [1.3, 1.1, 0.0]], 0.1, tissue(0x2e86c1, { bumpMap: null }), 20));
    g.add(info(art, 'Бүйрек артериясы (қолқадан)', 'Сүзілетін қанды бүйрекке әкеледі. Бүйрек арқылы тәулігіне 1500 литрге жуық қан өтеді.'));
    g.add(info(ven, 'Бүйрек венасы (қуыс венаға)', 'Тазартылған қанды бүйректен алып кетеді.'));
    const ur = new THREE.Group(); ur.add(tube([[-1.25, 0.9, 0.05], [-1.1, 0, 0.1], [-0.7, -1.4, 0.2], [-0.35, -2.1, 0.3]], 0.07, tissue(0xf0b27a, { bumpMap: null }), 40), tube([[1.25, 0.9, 0.05], [1.1, 0, 0.1], [0.7, -1.4, 0.2], [0.35, -2.1, 0.3]], 0.07, tissue(0xf0b27a, { bumpMap: null }), 40));
    g.add(info(ur, 'Несепағар', 'Зәрді бүйректен қуыққа жеткізетін екі түтік: қабырғасы толқын тәрізді жиырылады.'));
    const bl = new THREE.Mesh(organic(new THREE.SphereGeometry(0.75, 48, 32), 0.06, 2), tissue(0xf5b7b1, { bumpScale: 0.6 })); bl.scale.set(1, 0.85, 0.9); bl.position.set(0, -2.4, 0.3);
    g.add(info(bl, 'Қуық', 'Зәр жиналатын бұлшықетті қапшық: 0,5 литрге дейін зәр сыйғызады.'));
    g.add(info(tube([[0, -3.0, 0.3], [0, -3.5, 0.35], [0, -3.9, 0.3]], 0.07, tissue(0xf0b27a, { bumpMap: null }), 16), 'Зәр шығару өзегі', 'Қуықтан зәрді сыртқа шығаратын түтік.'));
    g.userData.view = V(0.4, 0.3, 1);
    return g;
  },

  /* ---------- Асқорыту жүйесі ---------- */
  digestive() {
    const g = new THREE.Group();
    g.add(info(tube([[0.1, 4.6, -0.3], [0.05, 3.4, -0.35], [0.25, 2.3, -0.2], [0.5, 1.75, 0]], 0.17, tissue(0xe8a3a0, { bumpScale: 0.4 }), 40), 'Өңеш', 'Жұтқыншақ пен асқазанды жалғайтын 25 см-лік бұлшықетті түтік: тағамды толқын тәрізді қозғалыспен төмен жылжытады.'));
    g.add(info(fatTube([[0.5, 1.75, 0], [1.2, 1.7, 0.15], [1.55, 1.1, 0.2], [1.25, 0.45, 0.25], [0.45, 0.35, 0.25], [-0.15, 0.55, 0.2]], t => 0.22 + 0.5 * Math.sin(Math.PI * Math.min(1, t * 1.15)) ** 0.8, tissue(0xe6a19a, { bumpScale: 0.6 }), 120), 'Асқазан', 'Бұлшықетті қапшық: тағамды араластырады, асқазан сөлімен (тұз қышқылы, пепсин) нәруыздарды қорыта бастайды.'));
    const liver = new THREE.Mesh(organic(new THREE.SphereGeometry(1, 64, 48), 0.08, 1.5), tissue(0x7b241c, { roughness: 0.3, clearcoat: 0.9, bumpScale: 0.3 })); liver.scale.set(1.8, 0.85, 0.9); liver.rotation.z = -0.2; liver.position.set(-0.7, 1.75, 0.35);
    g.add(info(liver, 'Бауыр', 'Ең ірі без (1,5 кг): өт түзеді, улы заттарды залалсыздандырады, гликоген қорын жинайды.'));
    const gb = new THREE.Mesh(new THREE.SphereGeometry(0.22, 24, 16), tissue(0x28b463, { roughness: 0.25, clearcoat: 1, bumpMap: null })); gb.scale.set(1, 1.6, 1); gb.position.set(-0.55, 0.95, 0.9);
    g.add(info(gb, 'Өт қабы', 'Бауыр түзген өт жиналатын қапшық: өт майларды ұсақ тамшыларға бөледі (эмульгирлейді).'));
    g.add(info(taper([[-0.35, 0.05, -0.25], [0.4, 0.15, -0.3], [1.1, 0.35, -0.3], [1.6, 0.6, -0.25]], 0.26, 0.15, tissue(0xf7dc6f, { bumpMap: bumpFine(), bumpScale: 1.5 }), 40), 'Ұйқы безі', 'Асқазанның артындағы без: ұйқы безінің сөлі он екі елі ішекке құйылады; инсулин гормонын да бөледі.'));
    g.add(info(tube([[-0.15, 0.55, 0.2], [-0.6, 0.45, 0.25], [-0.75, 0.0, 0.2], [-0.55, -0.35, 0.1], [-0.1, -0.35, 0.0], [0.4, -0.2, 0.1]], 0.15, tissue(0xe59866, { bumpScale: 0.4 }), 60), 'Он екі елі ішек', 'Аш ішектің бастапқы бөлігі: мұнда өт пен ұйқы безінің сөлі құйылып, қорытылу белсенді жүреді.'));
    /* аш ішек — ирек ширатылған түтік */
    const sp = [V(0.4, -0.2, 0.1)]; for (let r = 0; r < 6; r++) { const y = -0.55 - r * 0.32, dir = r % 2 ? -1 : 1; for (let k = 0; k <= 6; k++) sp.push(V(dir * (-0.85 + k * 0.28), y + Math.sin(k * 1.3 + r) * 0.08, 0.45 + Math.cos(k * 1.1 + r) * 0.18)); }
    sp.push(V(-0.5, -2.65, 0.4), V(-1.05, -2.45, 0.3));
    g.add(info(fatTube(sp, () => 0.13, tissue(0xf1948a, { bumpScale: 0.5 }), 600, 14), 'Аш ішек', 'Ұзындығы 5–6 м: қорыту аяқталып, қоректік заттар ішкі бетіндегі бүрлер арқылы қанға сіңіріледі.'));
    const colon = [V(-1.15, -2.6, 0.2), V(-1.4, -1.6, 0.25), V(-1.45, -0.3, 0.3), V(-1.2, 0.3, 0.45), V(0, 0.15, 0.7), V(1.2, 0.3, 0.45), V(1.5, -0.4, 0.3), V(1.45, -1.8, 0.25), V(1.0, -2.6, 0.3), V(0.35, -2.85, 0.2), V(0.1, -3.4, 0.05), V(0.1, -4.0, 0)];
    g.add(info(fatTube(colon, t => (t > 0.88 ? 0.2 : 0.27) * (1 + 0.12 * Math.sin(t * 160)), tissue(0xd98880, { bumpScale: 0.4 }), 400), 'Тоқ ішек', 'Ұзындығы 1,5 м: судың көп бөлігі сіңіріледі, пайдалы бактериялар кейбір дәрумендерді түзеді, нәжіс қалыптасады.'));
    g.add(info(taper([[-1.2, -2.75, 0.2], [-1.15, -3.1, 0.3], [-1.0, -3.3, 0.4]], 0.06, 0.04, tissue(0xd98880), 16), 'Құрт тәрізді өсінді (аппендикс)', 'Соқыр ішектің кішкене өсіндісі: қабынса (аппендицит) — ота қажет.'));
    g.add(info(at(new THREE.Mesh(new THREE.SphereGeometry(0.3, 32, 24), tissue(0xd98880, { bumpScale: 0.5 })), -1.15, -2.65, 0.2), 'Соқыр ішек', 'Аш ішек тоқ ішекке құятын жердегі тұйық бөлік.'));
    g.add(info(tube([[0.1, -3.95, 0], [0.1, -4.4, -0.05], [0.1, -4.7, -0.05]], 0.16, tissue(0xc0392b, { bumpScale: 0.4 }), 16), 'Тік ішек', 'Тоқ ішектің соңғы бөлігі: қорытылмаған қалдықтар сыртқа шығарылады.'));
    g.userData.view = V(0.25, 0.2, 1);
    return g;
  },

  /* ---------- Ұзын сүйектің құрылысы (тілігі бар) ---------- */
  bone() {
    const g = new THREE.Group();
    const rOf = y => { const a = Math.abs(y), base = 0.38 + 0.42 * smooth(1.5, 2.6, a); return a > 2.6 ? base * Math.sqrt(Math.max(0, 1 - ((a - 2.6) / 0.6) ** 2)) : base; };
    const prof = []; for (let i = 0; i <= 120; i++) { const y = -3.2 + i * 6.4 / 120; prof.push(new THREE.Vector2(Math.max(rOf(y), 0.001), y)); }
    const bM = tissue(0xf5eedc, { side: THREE.DoubleSide, bumpMap: bumpFine(), bumpScale: 0.8, roughness: 0.6 });
    g.add(info(new THREE.Mesh(new THREE.LatheGeometry(prof, 96, Math.PI / 2, Math.PI), bM), 'Сүйек үсті қабы (периост)', 'Сүйекті сыртынан жабатын жұқа, мықты қабық: қан тамырлары мен жүйкеге бай. Сүйектің жуандап өсуін және сынғанда бітуін қамтамасыз етеді.'));
    const half = (fn, y0, y1, n = 80) => { const L = [], R = []; for (let i = 0; i <= n; i++) { const y = y0 + (y1 - y0) * i / n, r = fn(y); R.push([r, y]); L.unshift([-r, y]); } return [...R, ...L]; };
    g.add(info(flatShape(half(y => rOf(y) * 0.995, -3.19, 3.19), tissue(0xefe3c4, { side: THREE.DoubleSide, bumpMap: bumpFine(), bumpScale: 0.6 }), 0.002), 'Тығыз зат', 'Сүйектің сыртқы қатты қабаты: сүйек табақшалары тығыз орналасқан. Сүйек денесіне (диафизге) беріктік береді.'));
    const spTex = canvasTex(256, (c, s) => { c.fillStyle = '#c0392b'; c.fillRect(0, 0, s, s); c.strokeStyle = '#f3e2c7'; c.lineWidth = 3; for (let i = 0; i < 90; i++) { const x = Math.random() * s, y = Math.random() * s, a = Math.random() * 7; c.beginPath(); c.moveTo(x, y); c.lineTo(x + Math.cos(a) * 22, y + Math.sin(a) * 22); c.stroke(); } }, 2);
    const sp = new THREE.Group(); [1, -1].forEach(k => { const m = flatShape(half(y => Math.max(0, rOf(y) - 0.09), 1.55, 3.05), tissue(0xffffff, { map: spTex, side: THREE.DoubleSide, bumpMap: spTex, bumpScale: 2 }), 0.004); if (k < 0) m.scale.y = -1; sp.add(m); });
    g.add(info(sp, 'Кемікті зат және қызыл жілік майы', 'Сүйек басындағы (эпифиздегі) торлы зат: тесіктерінде қан жасушаларын түзетін қызыл жілік майы бар.'));
    g.add(info(flatShape(half(y => 0.24 * Math.sqrt(Math.max(0, 1 - (y / 1.9) ** 2)) + 0.02, -1.85, 1.85), tissue(0xf7dc6f, { side: THREE.DoubleSide, bumpScale: 0.5 }), 0.006), 'Сары жілік майы (сүйек қуысы)', 'Сүйек денесінің ішіндегі қуысты толтыратын майлы ұлпа.'));
    const cart = new THREE.Group(); [1, -1].forEach(k => { const m = new THREE.Mesh(new THREE.SphereGeometry(0.84, 48, 24, Math.PI / 2, Math.PI, 0, 0.75), tissue(0xd6eaf8, { side: THREE.DoubleSide, roughness: 0.2, clearcoat: 1, bumpMap: null, transparent: true, opacity: 0.85 })); m.position.y = k * 2.42; if (k < 0) m.rotation.x = Math.PI; cart.add(m); });
    g.add(info(cart, 'Буын шеміршегі', 'Сүйек басын жабатын тегіс, сырғанақ шеміршек: буындағы үйкелісті азайтады.'));
    const ves = new THREE.Group(); ves.add(tube([[-0.9, 0.3, -0.2], [-0.4, 0.2, -0.1], [0, 0.1, 0.01]], 0.04, tissue(0xc0392b, { bumpMap: null }), 16), tube([[-0.9, 0.15, -0.25], [-0.4, 0.05, -0.1], [0, -0.05, 0.01]], 0.04, tissue(0x2e86c1, { bumpMap: null }), 16));
    g.add(info(ves, 'Қоректендіретін қан тамырлары', 'Сүйектегі тесік арқылы кіріп, сүйек ұлпасы мен жілік майын қоректендіреді.'));
    const labels = new THREE.Group(); g.add(labels);
    g.userData.view = V(0.15, 0.1, 1);
    return g;
  },

  /* ---------- Буын ---------- */
  joint() {
    const g = new THREE.Group();
    const bM = tissue(0xf5eedc, { bumpMap: bumpFine(), bumpScale: 0.8, roughness: 0.6 });
    const fem = new THREE.Group(); fem.add(at(new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.5, 3, 48), bM), 0, 2.1, 0)); [-0.42, 0.42].forEach(x => fem.add(at(new THREE.Mesh(new THREE.SphereGeometry(0.55, 48, 32), bM), x, 0.55, 0)));
    g.add(info(fem, 'Ортан жілік (сан сүйегі)', 'Адамның ең ұзын сүйегі: төменгі ұшындағы екі айдаршығы буын басын түзеді.'));
    const tib = new THREE.Group(); tib.add(at(new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.38, 3, 48), bM), 0, -1.75, 0)); tib.add(at(new THREE.Mesh(new THREE.CylinderGeometry(0.95, 0.5, 0.45, 48), bM), 0, -0.25, 0));
    g.add(info(tib, 'Үлкен жіліншік', 'Буынның төменгі сүйегі: үстіңгі тегіс беті буын ойығын түзеді.'));
    const cart = new THREE.Group(), cM = tissue(0xd6eaf8, { roughness: 0.15, clearcoat: 1, bumpMap: null });
    [-0.42, 0.42].forEach(x => cart.add(at(new THREE.Mesh(new THREE.SphereGeometry(0.57, 48, 24, 0, Math.PI * 2, Math.PI * 0.55, Math.PI * 0.45), cM), x, 0.55, 0)));
    cart.add(at(new THREE.Mesh(new THREE.CylinderGeometry(0.93, 0.93, 0.06, 48), cM), 0, -0.01, 0));
    g.add(info(cart, 'Буын шеміршегі', 'Буын беттерін жабатын тегіс шеміршек: сүйектердің бір-біріне жеңіл сырғуын қамтамасыз етеді.'));
    const men = new THREE.Group(); [-1, 1].forEach(k => { const m = new THREE.Mesh(new THREE.TorusGeometry(0.45, 0.09, 16, 48, Math.PI * 1.3), tissue(0xfdebd0, { bumpMap: null })); m.rotation.x = Math.PI / 2; m.rotation.z = k > 0 ? -Math.PI * 0.65 : Math.PI * 0.35; m.position.set(k * 0.42, 0.08, 0); men.add(m); });
    g.add(info(men, 'Мениск', 'Тізе буынындағы ай тәрізді шеміршек табақшалар: соққыны жұмсартып, буынды тұрақтандырады.'));
    const lig = new THREE.Group(), lM = tissue(0xf8f9f9, { bumpMap: ridgeTex(20), bumpScale: 1.2 });
    [[-1.0, 1], [1.0, 1]].forEach(([x]) => lig.add(taper([[x, 1.0, 0], [x * 1.05, 0.25, 0], [x * 0.95, -0.6, 0]], 0.1, 0.1, lM, 16)));
    lig.add(taper([[0.15, 0.5, -0.1], [0, 0.25, 0], [-0.15, 0.03, 0.1]], 0.08, 0.08, lM, 12), taper([[-0.15, 0.5, 0.1], [0, 0.25, 0], [0.15, 0.03, -0.1]], 0.08, 0.08, lM, 12));
    g.add(info(lig, 'Байламдар', 'Сүйектерді бір-бірімен байланыстырып, буынды бекітетін берік дәнекер ұлпа жіпшелері.'));
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(1.3, 1.3, 2.2, 64, 1, true, Math.PI * 0.3, Math.PI * 1.4), membrane(0xa9cce3, 0.25)); cap.position.y = 0.2;
    g.add(shell(info(cap, 'Буын қапшығы', 'Буынды қоршап тұрған дәнекер ұлпалы қап: ішкі қабаты синовиал сұйықтық бөледі.')));
    const fl = new THREE.Mesh(new THREE.CylinderGeometry(1.0, 1.0, 0.9, 48), new THREE.MeshPhysicalMaterial({ color: 0x85c1e9, transparent: true, opacity: 0.25, depthWrite: false, roughness: 0.05 })); fl.position.y = 0.3;
    g.add(shell(info(fl, 'Буын қуысы (синовиал сұйықтық)', 'Буын беттерінің арасындағы тар саңылау: ішіндегі сұйықтық «майлағыш» қызметін атқарады.')));
    const pat = new THREE.Mesh(organic(new THREE.SphereGeometry(0.4, 32, 24), 0.03, 3), bM); pat.scale.set(1, 1.25, 0.55); pat.position.set(0, 0.75, 0.95);
    g.add(info(pat, 'Тізе тобығы', 'Тізе буынын алдынан жабатын жалпақ сүйек: бұлшықет сіңірінің ішінде орналасқан.'));
    g.userData.view = V(1, 0.4, 1.2);
    return g;
  },

  /* ---------- Қаңқа бұлшықеті ---------- */
  muscle() {
    const g = new THREE.Group();
    const prof = []; for (let i = 0; i <= 60; i++) { const y = -3.4 + i * 3.4 / 60, t = (y + 3.4) / 3.4; prof.push(new THREE.Vector2(0.12 + 0.86 * Math.sin(t * Math.PI / 2) ** 0.7, y)); }
    const body = new THREE.Mesh(new THREE.LatheGeometry(prof, 64), tissue(0xb03a2e, { bumpMap: ridgeTex(50), bumpScale: 1.2 }));
    body.rotation.z = -Math.PI / 2; g.add(info(body, 'Бұлшықет (эпимизий қабығы)', 'Бұлшықетті сыртынан қаптайтын дәнекер ұлпалы қабық. Бұлшықет — сүйекті қозғалысқа келтіретін мүше.'));
    const ten = taper([[-3.4, 0, 0], [-4.1, 0, 0], [-4.8, 0.05, 0]], 0.12, 0.09, tissue(0xf2f3f4, { bumpMap: ridgeTex(10), bumpScale: 1, roughness: 0.3, clearcoat: 0.8 }), 16);
    g.add(info(ten, 'Сіңір', 'Бұлшықетті сүйекке бекітетін өте берік, созылмайтын ақ дәнекер ұлпа.'));
    /* кесілген ұшынан шыққан шоқтар */
    const fas = new THREE.Group(), fib = new THREE.Group(), fM = tissue(0xc0392b, { bumpMap: ridgeTex(60), bumpScale: 1 }), R = 0.95, rr = 0.2;
    for (let a = -R; a <= R; a += rr * 1.75) for (let b = -R; b <= R; b += rr * 1.75) { if (a * a + b * b > (R - rr) ** 2) continue; const len = 0.4 + Math.random() * 0.5, m = new THREE.Mesh(new THREE.CylinderGeometry(rr * 0.92, rr * 0.92, len, 24), fM); m.rotation.z = Math.PI / 2; m.position.set(len / 2, a, b); fas.add(m); }
    const bundle = fas.children[Math.floor(fas.children.length / 2)];
    for (let i = 0; i < 7; i++) { const a = i / 7 * Math.PI * 2, len = 1.4 + Math.random() * 0.6, f = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, len, 12), tissue(0xe74c3c, { bumpMap: ridgeTex(90), bumpScale: 2 })); f.rotation.z = Math.PI / 2; f.position.set(len / 2 + 0.3, bundle.position.y + Math.cos(a) * 0.11, bundle.position.z + Math.sin(a) * 0.11); fib.add(f); }
    g.add(info(fas, 'Бұлшықет шоқтары', 'Бұлшықет талшықтарының дәнекер ұлпамен қапталған топтары.'));
    g.add(info(fib, 'Бұлшықет талшықтары (жасушалары)', 'Көп ядролы ұзын жасушалар: ішіндегі миофибриллалар (актин мен миозин) көлденең жолақты көрінеді, жиырылуды қамтамасыз етеді.'));
    const ves = new THREE.Group(); ves.add(tube([[-3, 0.75, 0.55], [-1.5, 0.95, 0.5], [0, 0.95, 0.35]], 0.04, tissue(0xc0392b, { bumpMap: null }), 24), tube([[-3, 0.7, 0.65], [-1.5, 0.92, 0.6], [0, 0.9, 0.5]], 0.04, tissue(0x2e86c1, { bumpMap: null }), 24), tube([[-3.2, 0.62, -0.5], [-1.5, 0.9, -0.55], [-0.5, 0.95, -0.3]], 0.03, tissue(0xf4d03f, { bumpMap: null }), 24));
    g.add(info(ves, 'Қан тамырлары мен жүйке', 'Бұлшықетті оттегімен қоректендіреді; жүйке арқылы келген импульс бұлшықетті жиырады.'));
    g.userData.view = V(0.8, 0.5, 1);
    return g;
  },
});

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
  { const b0 = new THREE.Box3().setFromObject(model), c0 = b0.getCenter(new THREE.Vector3()); model.position.x -= c0.x; model.position.z -= c0.z; } /* модельді ортаға қою */
  const box = new THREE.Box3().setFromObject(model);
  const sh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: shadowTex(), transparent: true, depthWrite: false }));
  const sz = box.getSize(new THREE.Vector3()); sh.scale.set(sz.x * 1.5, sz.z * 1.5 + 2, 1); sh.rotation.x = -Math.PI / 2; sh.position.y = box.min.y - 0.05; scene.add(sh);
  const cy = (box.min.y + box.max.y) / 2, fit = sz.length() * 0.95 + 1.5;
  const home = (model.userData.view || V(0, 1.5, 9.5)).clone().normalize().multiplyScalar(fit).add(V(0, cy, 0)); camera.position.copy(home); R.home = home; R.cy = cy;
  controls.target.set(0, cy, 0); controls.update();

  const ray = new THREE.Raycaster(), ptr = new THREE.Vector2();
  let down = null, sel = [];
  const named = o => { while (o && !o.userData.name) o = o.parent; return o; };
  /* Сыртқы қабық (қабырға, мембрана, мөлдір қабат) ішкі бөліктерді жауып тұрмауы үшін:
     сәуле ішкі бөлікке де тисе — ішкісі таңдалады; тек қабыққа тисе ғана — қабық. */
  const seeThrough = (hitObj, o) => o.userData.shell || [].concat(hitObj.material || []).some(m => m && m.transparent && m.opacity < 0.6) || hitObj.isLineSegments || hitObj.isLine;
  const pickAt = e => {
    const r = renderer.domElement.getBoundingClientRect();
    ptr.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ptr, camera); ray.params.Line.threshold = 0.05;
    let shell = null;
    for (const hit of ray.intersectObjects(model.children, true)) {
      const o = named(hit.object); if (!o) continue;
      if (seeThrough(hit.object, o)) { if (!shell) shell = o; continue; }
      return o;
    }
    return shell;
  };
  renderer.domElement.addEventListener('pointerdown', e => { down = [e.clientX, e.clientY]; });
  renderer.domElement.addEventListener('pointerup', e => {
    if (!down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 6) return;
    const o = pickAt(e); if (!o) return;
    choose(o.userData.name);
  });
  /* бір атаулы бөліктердің бәрі (мысалы, барлық митохондрия) бірге жарқырайды */
  const choose = name => {
    sel.forEach(x => setHighlight(x, false)); sel = [];
    model.traverse(x => { if (x.userData.name === name && !sel.some(p => isAncestor(p, x))) sel.push(x); });
    sel.forEach(x => setHighlight(x, true));
    const first = sel[0]; if (first) onPick && onPick(first.userData.name, first.userData.text);
  };
  const isAncestor = (a, b) => { for (let o = b.parent; o; o = o.parent) if (o === a) return true; return false; };
  R.choose = choose;
  renderer.domElement.addEventListener('pointermove', e => { if (e.buttons) return; renderer.domElement.style.cursor = pickAt(e) ? 'pointer' : 'grab'; });
  R.ro = new ResizeObserver(() => { const W = el.clientWidth || w, Hh = Math.max(320, Math.min(560, W * 0.75)); renderer.setSize(W, Hh); camera.aspect = W / Hh; camera.updateProjectionMatrix(); });
  R.ro.observe(el);
  const loop = t => { if (!R) return; R.raf = requestAnimationFrame(loop); controls.update(); if (model.userData.anim) model.userData.anim(t); renderer.render(scene, camera); };
  R.raf = requestAnimationFrame(loop);
}

const API3D = {
  mount, unmount,
  /* модельдің бөліктер тізімі (ретімен, қайталанбайды) — бөлікті тізімнен де таңдауға болады */
  parts() { if (!R || !R.model) return []; const seen = new Map(); R.model.traverse(o => { const n = o.userData.name; if (n && !seen.has(n)) seen.set(n, o.userData.text || ''); }); return [...seen].map(([name, text]) => ({ name, text })); },
  select(name) { if (R && R.choose) R.choose(name); },
  /* тест үшін: бөліктің экрандағы орны */
  screenOf(name) { if (!R || !R.model) return null; let o = null; R.model.traverse(x => { if (!o && x.userData.name === name) o = x; }); if (!o) return null; const b = new THREE.Box3().setFromObject(o), c = b.getCenter(new THREE.Vector3()).project(R.camera), r = R.renderer.domElement.getBoundingClientRect(); return { x: r.left + (c.x + 1) / 2 * r.width, y: r.top + (1 - c.y) / 2 * r.height }; },
  setRotate(on) { if (R) { R.controls.autoRotate = !!on; R.motion = !!on; } },
  reset() { if (!R) return; R.camera.position.copy(R.home || V(0, 1.5, 9.5)); R.controls.target.set(0, R.cy || 0, 0); R.controls.update(); },
  /* тест үшін: анимацияны тоқтатып, бір кадр салу */
  snapshot(bg) { if (!R) return null; cancelAnimationFrame(R.raf); R.controls.update(); if (bg != null) R.renderer.setClearColor(bg, 1); R.renderer.render(R.scene, R.camera); const d = R.renderer.domElement.toDataURL('image/jpeg', 0.85); R.renderer.setClearColor(0, 0); return d; }
};
window.BM3D = API3D;
if (window.__bm3dResolve) window.__bm3dResolve(API3D);
