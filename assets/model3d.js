/* BioMax AI — 🧊 3D Модель модулі (three.js). Модельдерді 360° айналдыру, бөлікті басқанда анықтама. */
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
let R = null;

const mat = (c, o = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.45, metalness: 0.05, ...o });
const glass = (c, op = 0.22) => mat(c, { transparent: true, opacity: op, side: THREE.DoubleSide, depthWrite: false });
function info(mesh, name, text) { mesh.userData.name = name; mesh.userData.text = text; return mesh; }
function at(mesh, x, y, z) { mesh.position.set(x, y, z); return mesh; }
function tube(points, r, color, closed = false) {
  const curve = new THREE.CatmullRomCurve3(points.map(p => new THREE.Vector3(...p)), closed);
  return new THREE.Mesh(new THREE.TubeGeometry(curve, 64, r, 12, closed), mat(color));
}
function ribosomes(g, n, radius, color = 0x6d4c41) {
  const m = new THREE.InstancedMesh(new THREE.SphereGeometry(0.05, 8, 6), mat(color), n);
  const o = new THREE.Object3D();
  for (let i = 0; i < n; i++) {
    const v = new THREE.Vector3().randomDirection().multiplyScalar(radius * (0.45 + Math.random() * 0.5));
    o.position.copy(v); o.updateMatrix(); m.setMatrixAt(i, o.matrix);
  }
  return info(m, 'Рибосомалар', 'Ақуыз түзетін ең ұсақ органоидтар. Цитоплазмада және ЭПТ бетінде болады.');
}

const MODELS = {
  animal() {
    const g = new THREE.Group();
    g.add(info(new THREE.Mesh(new THREE.SphereGeometry(3, 64, 48), glass(0xfda4af)), 'Жасуша мембранасы', 'Жасушаны қоршайтын жұқа қабықша: заттарды іріктеп өткізеді. Жануар жасушасында қабырға жоқ.'));
    g.add(info(new THREE.Mesh(new THREE.SphereGeometry(0.95, 48, 32), mat(0x8b5cf6, { transparent: true, opacity: 0.85 })), 'Ядро', 'Жасушаның «директоры»: ДНҚ — тұқым қуалау ақпараты сақталады.'));
    g.add(info(new THREE.Mesh(new THREE.SphereGeometry(0.36, 32, 24), mat(0x4c1d95)), 'Ядрошық', 'Ядро ішіндегі тығыз бөлік: рибосомалардың бөліктері түзіледі.'));
    const mg = new THREE.CapsuleGeometry(0.18, 0.55, 8, 16);
    [[1.8, 0.6, 0.4, 0.5], [-1.6, -0.9, 0.8, 1.2], [0.4, -1.9, -0.6, 2], [-1, 1.5, -1, 0.3], [1.2, -1.2, 1.4, 1]].forEach(([x, y, z, r]) => {
      const m = at(info(new THREE.Mesh(mg, mat(0xf97316)), 'Митохондрия', 'Жасушаның «энергия станциясы»: қоректік заттан АТФ энергиясын түзеді.'), x, y, z);
      m.rotation.set(r, r * 1.3, 0); g.add(m);
    });
    for (let i = 0; i < 3; i++) {
      const t = info(new THREE.Mesh(new THREE.TorusGeometry(1.3 + i * 0.25, 0.06, 10, 60, Math.PI * 1.2), mat(0xec4899)), 'Эндоплазмалық тор (ЭПТ)', 'Мембраналы түтікшелер: заттарды жасуша ішінде тасымалдайды; түйіршікті ЭПТ бетінде рибосомалар бар.');
      t.rotation.set(0.3, 0, i * 0.6); g.add(t);
    }
    for (let i = 0; i < 4; i++) {
      const t = at(info(new THREE.Mesh(new THREE.TorusGeometry(0.5 - i * 0.06, 0.07, 8, 30, Math.PI), mat(0xfbbf24)), 'Гольджи кешені', 'Заттарды жинап, «орап», жасушадан шығаруға дайындайды.'), -1.7, 0.3 + i * 0.18, -1.2);
      t.rotation.x = Math.PI / 2.2; g.add(t);
    }
    [[0.9, 1.8, -1.2], [-2, -0.2, -1], [1.5, -0.3, -1.8]].forEach(p => g.add(at(info(new THREE.Mesh(new THREE.SphereGeometry(0.22, 20, 16), mat(0x22c55e)), 'Лизосома', 'Ішінде ферменттер бар көпіршік: қажетсіз заттарды ыдыратады.'), ...p)));
    [0, Math.PI / 2].forEach(r => { const c = at(info(new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.45, 12), mat(0x0ea5e9)), 'Центриоль', 'Жасуша бөлінуіне қатысады; жануар жасушасына тән.'), 1.4, 1.3, 0.9); c.rotation.z = r; g.add(c); });
    g.add(ribosomes(g, 160, 2.8));
    return g;
  },
  plantcell() {
    const g = new THREE.Group();
    const wall = info(new THREE.Mesh(new THREE.BoxGeometry(6, 4, 4), glass(0x65a30d, 0.16)), 'Жасуша қабырғасы', 'Целлюлозадан тұратын берік қабат: пішінді сақтап, қорғайды. Тек өсімдік жасушасында.');
    g.add(wall);
    g.add(new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(6, 4, 4)), new THREE.LineBasicMaterial({ color: 0x3f6212 })));
    g.add(info(new THREE.Mesh(new THREE.BoxGeometry(5.7, 3.7, 3.7), glass(0xfacc15, 0.08)), 'Жасуша мембранасы', 'Қабырғаның ішкі жағындағы жұқа қабықша: заттарды іріктеп өткізеді.'));
    const vac = info(new THREE.Mesh(new THREE.SphereGeometry(1, 48, 32), mat(0x7dd3fc, { transparent: true, opacity: 0.5 })), 'Орталық вакуоль', 'Жасуша шырынына толы ірі көпіршік: су мен қоректік заттарды жинайды.');
    vac.scale.set(2.0, 1.3, 1.3); at(vac, -0.4, 0, 0); g.add(vac);
    g.add(at(info(new THREE.Mesh(new THREE.SphereGeometry(0.6, 40, 28), mat(0x8b5cf6)), 'Ядро', 'ДНҚ сақталады, жасушаның тіршілігін басқарады.'), 2.1, 0.9, 0.9));
    g.add(at(info(new THREE.Mesh(new THREE.SphereGeometry(0.22, 24, 16), mat(0x4c1d95)), 'Ядрошық', 'Рибосомалардың бөліктері түзіледі.'), 2.25, 1.0, 1.35));
    [[-2.5, 1.4, 1.4], [-1.2, -1.6, 1.5], [0.8, 1.6, -1.4], [2.4, -1.3, -1.2], [-2.6, -1.2, -1.3], [0.2, -1.6, -1.6], [1.6, 1.5, 1.4], [-0.8, 1.6, 1.5]].forEach(([x, y, z], i) => {
      const c = info(new THREE.Mesh(new THREE.SphereGeometry(1, 24, 16), mat(0x16a34a)), 'Хлоропласт', 'Хлорофилл пигменті бар жасыл органоид: күн сәулесімен фотосинтез жүргізеді. Тек өсімдікте.');
      c.scale.set(0.42, 0.2, 0.28); c.rotation.set(i, i * 0.7, 0); g.add(at(c, x, y, z));
    });
    const mg = new THREE.CapsuleGeometry(0.15, 0.45, 8, 16);
    [[1.9, -0.8, 0.9], [-2.3, 0.2, 1.2], [1.2, 0.2, -1.5]].forEach(([x, y, z], i) => { const m = at(info(new THREE.Mesh(mg, mat(0xf97316)), 'Митохондрия', 'Жасушаға энергия (АТФ) түзеді.'), x, y, z); m.rotation.set(i, 1, 0); g.add(m); });
    const rb = ribosomes(g, 90, 2.4); rb.scale.set(1.2, 0.75, 0.75); g.add(rb);
    return g;
  },
  bacteria() {
    const g = new THREE.Group();
    const cap = info(new THREE.Mesh(new THREE.CapsuleGeometry(1.15, 3.2, 16, 32), glass(0xd8b4fe, 0.18)), 'Капсула', 'Сыртқы шырышты қабат: бактерияны құрғаудан және қорғаныс жасушаларынан сақтайды.');
    cap.rotation.z = Math.PI / 2; g.add(cap);
    const wall = info(new THREE.Mesh(new THREE.CapsuleGeometry(1, 3, 16, 32), mat(0xa855f7, { transparent: true, opacity: 0.35, depthWrite: false })), 'Жасуша қабырғасы', 'Бактерияның пішінін сақтайтын берік қабат.');
    wall.rotation.z = Math.PI / 2; g.add(wall);
    const pts = []; for (let i = 0; i < 14; i++) pts.push([-1.4 + i * 0.2, Math.sin(i * 1.3) * 0.35, Math.cos(i * 0.9) * 0.35]);
    g.add(info(tube(pts, 0.05, 0x3b0764), 'Нуклеоид (ДНҚ)', 'Ядро жоқ! Сақиналы ДНҚ тікелей цитоплазмада жатады — бұл прокариоттардың басты белгісі.'));
    [[1.2, 0.4, 0.3], [-1, -0.45, -0.2]].forEach(p => g.add(at(info(new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.035, 8, 24), mat(0xe11d48)), 'Плазмида', 'Қосымша шағын сақиналы ДНҚ: кейде антибиотикке төзімділік генін тасиды.'), ...p)));
    g.add(ribosomes(g, 90, 0.9));
    const fl = []; for (let i = 0; i <= 30; i++) fl.push([2.6 + i * 0.12, Math.sin(i * 0.6) * 0.35, Math.cos(i * 0.6) * 0.2]);
    g.add(info(tube(fl, 0.04, 0x6b21a8), 'Талшық (жгутик)', 'Айналып, бактерияны сұйықта алға жылжытады.'));
    for (let i = 0; i < 10; i++) {
      const p = info(new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.5, 6), mat(0x9333ea)), 'Кірпікшелер (пили)', 'Ұсақ жіпшелер: бетке жабысуға көмектеседі.');
      const a = (i / 10) * Math.PI * 2; p.position.set(-1 + (i % 5) * 0.5, Math.cos(a) * 1.25, Math.sin(a) * 1.25); p.lookAt(p.position.x, 0, 0); p.rotateX(Math.PI / 2); g.add(p);
    }
    return g;
  },
  blood() {
    const g = new THREE.Group();
    const prof = []; for (let i = 0; i <= 20; i++) { const t = i / 20, x = 0.05 + t * 0.95, y = 0.32 * Math.sqrt(Math.max(0, 1 - t * t)) * (0.45 + 0.75 * t * t); prof.push(new THREE.Vector2(x, y)); }
    for (let i = 20; i >= 0; i--) { const p = prof[i]; prof.push(new THREE.Vector2(p.x, -p.y)); }
    const rbcG = new THREE.LatheGeometry(prof, 48);
    for (let i = 0; i < 14; i++) {
      const m = info(new THREE.Mesh(rbcG, mat(0xdc2626, { roughness: 0.35 })), 'Эритроцит', 'Екі жағы ойыс диск, ядросыз: гемоглобин арқылы оттек пен көмірқышқыл газын тасымалдайды.');
      m.position.set((Math.random() - 0.5) * 7, (Math.random() - 0.5) * 4.5, (Math.random() - 0.5) * 4);
      m.rotation.set(Math.random() * 3, Math.random() * 3, 0); m.userData.spin = (Math.random() - 0.5) * 0.01; g.add(m);
    }
    const wbc = info(new THREE.Mesh(new THREE.SphereGeometry(0.95, 40, 28), glass(0xc4b5fd, 0.45)), 'Нейтрофил (лейкоцит)', 'Ақ қан жасушасы: микробтарды жұтып жояды (фагоцитоз). Ядросы бөліктерге бөлінген.');
    g.add(at(wbc, 0, 0, 0));
    [[-0.3, 0.1, 0], [0.15, 0.3, 0.1], [0.35, -0.15, -0.05]].forEach(p => g.add(at(info(new THREE.Mesh(new THREE.SphereGeometry(0.28, 24, 16), mat(0x6d28d9)), 'Бөлікті ядро', 'Нейтрофилдің ядросы 3–5 бөліктен тұрады.'), ...p)));
    const ly = at(info(new THREE.Mesh(new THREE.SphereGeometry(0.7, 32, 24), glass(0x93c5fd, 0.45)), 'Лимфоцит', 'Ірі дөңгелек ядролы ақ қан жасушасы: антидене түзеді, иммунитетті қамтамасыз етеді.'), 2.6, -1.2, 0.5);
    g.add(ly); g.add(at(info(new THREE.Mesh(new THREE.SphereGeometry(0.55, 32, 24), mat(0x4338ca)), 'Лимфоцит ядросы', 'Жасушаның басым бөлігін алып жатады.'), 2.6, -1.2, 0.5));
    for (let i = 0; i < 8; i++) { const p = info(new THREE.Mesh(new THREE.SphereGeometry(0.12, 12, 8), mat(0xa78bfa)), 'Тромбоцит', 'Ұсақ ядросыз пластинка: қанның ұюына қатысады.'); p.scale.set(1, 0.5, 1); g.add(at(p, (Math.random() - 0.5) * 6, (Math.random() - 0.5) * 4, (Math.random() - 0.5) * 3)); }
    g.userData.anim = t => g.children.forEach(c => { if (c.userData.spin) { c.rotation.y += c.userData.spin; c.position.y += Math.sin(t / 900 + c.position.x) * 0.002; } });
    return g;
  },
  heart() {
    const g = new THREE.Group();
    const ch = (name, text, color, s, p) => { const m = info(new THREE.Mesh(new THREE.SphereGeometry(1, 48, 32), mat(color, { roughness: 0.4 })), name, text); m.scale.set(...s); return at(m, ...p); };
    g.add(ch('Сол қарынша', 'Ең қалың қабырғалы бөлім: оттекке бай қанды қолқа арқылы үлкен қан айналым шеңберіне айдайды.', 0xb91c1c, [1.15, 1.6, 1.1], [0.55, -0.7, 0]));
    g.add(ch('Оң қарынша', 'Көмірқышқыл газына бай қанды өкпе артериясы арқылы өкпеге (кіші шеңберге) айдайды.', 0x9f1239, [1.0, 1.35, 0.95], [-0.65, -0.55, 0.35]));
    g.add(ch('Сол жүрекше', 'Өкпе веналарынан оттекке бай қан келеді.', 0xef4444, [0.75, 0.6, 0.7], [0.8, 0.85, -0.35]));
    g.add(ch('Оң жүрекше', 'Қуыс веналардан көмірқышқыл газына бай қан келеді.', 0x7c3aed, [0.8, 0.65, 0.75], [-0.95, 0.8, 0.15]));
    g.add(info(tube([[0.3, 0.9, 0], [0.35, 2.1, 0.1], [-0.2, 2.7, 0], [-0.9, 2.5, -0.2], [-1.1, 1.6, -0.4], [-1.0, 0.4, -0.8]], 0.32, 0xdc2626), 'Қолқа (аорта)', 'Ең ірі артерия: оттекке бай қанды бүкіл денеге таратады.'));
    g.add(info(tube([[-0.4, 0.6, 0.5], [-0.3, 1.7, 0.7], [0.4, 2.0, 0.9], [1.3, 1.9, 0.6]], 0.26, 0x2563eb), 'Өкпе артериясы', 'Оң қарыншадан өкпеге көмірқышқыл газына бай қан апарады.'));
    g.add(at(info(new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 1.6, 20), mat(0x1d4ed8)), 'Жоғарғы қуыс вена', 'Дененің жоғарғы бөлігінен қанды оң жүрекшеге қайтарады.'), -1.35, 1.9, 0.1));
    g.add(at(info(new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 1.2, 20), mat(0x1d4ed8)), 'Төменгі қуыс вена', 'Дененің төменгі бөлігінен қанды оң жүрекшеге қайтарады.'), -1.3, -0.2, -0.3));
    [[1.4, 1.0, -0.8], [1.5, 0.6, -0.5]].forEach(p => { const v = at(info(new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.9, 16), mat(0xf87171)), 'Өкпе веналары', 'Өкпеден оттекке бай қанды сол жүрекшеге әкеледі.'), ...p); v.rotation.z = Math.PI / 2.4; g.add(v); });
    g.userData.anim = t => { if (reduce) return; const s = 1 + Math.max(0, Math.sin(t / 160)) * 0.035; g.scale.setScalar(s); };
    return g;
  },
  lungs() {
    const g = new THREE.Group();
    g.add(at(info(new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 2.2, 24), mat(0xe2e8f0)), 'Кеңірдек (трахея)', 'Шеміршек сақиналары бар түтік: ауаны бронхтарға жеткізеді.'), 0, 2.4, 0));
    for (let i = 0; i < 7; i++) g.add(at(new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.05, 8, 24), mat(0xcbd5e1)), 0, 1.5 + i * 0.28, 0)).children.at(-1).rotation.x = Math.PI / 2;
    g.add(info(tube([[0, 1.3, 0], [-0.6, 0.9, 0], [-1.2, 0.4, 0]], 0.16, 0xe2e8f0), 'Бронхтар', 'Кеңірдектің екі тармағы: ауаны оң және сол өкпеге таратады.'));
    g.add(info(tube([[0, 1.3, 0], [0.6, 0.9, 0], [1.2, 0.4, 0]], 0.16, 0xe2e8f0), 'Бронхтар', 'Кеңірдектің екі тармағы: ауаны оң және сол өкпеге таратады.'));
    const lung = (name, text, x) => { const m = info(new THREE.Mesh(new THREE.SphereGeometry(1, 48, 32), mat(0xfb7185, { transparent: true, opacity: 0.6, depthWrite: false })), name, text); m.scale.set(1.15, 1.9, 0.95); return at(m, x, -0.3, 0); };
    const L1 = lung('Оң өкпе', 'Үш бөліктен тұрады. Ішінде миллиондаған альвеола бар.', -1.55), L2 = lung('Сол өкпе', 'Екі бөліктен тұрады: жүрекке орын қалдыру үшін оңнан сәл кішірек.', 1.55);
    g.add(L1, L2);
    for (let i = 0; i < 16; i++) g.add(at(info(new THREE.Mesh(new THREE.SphereGeometry(0.13, 14, 10), mat(0xf43f5e)), 'Альвеолалар', 'Ұсақ ауа көпіршіктері: олардың қабырғасы арқылы оттек қанға өтеді, көмірқышқыл газы шығады.'), 1.2 + Math.cos(i) * 0.35, -0.2 + Math.sin(i * 1.7) * 0.35, 0.7));
    const dia = info(new THREE.Mesh(new THREE.SphereGeometry(2.9, 48, 16, 0, Math.PI * 2, 0, Math.PI / 4), mat(0xb45309, { side: THREE.DoubleSide })), 'Көкет (диафрагма)', 'Кеуде қуысын құрсақтан бөлетін бұлшықет: жиырылғанда төмендеп, дем алуға көмектеседі.');
    dia.scale.set(1, 0.45, 0.6); g.add(at(dia, 0, -3.1, 0));
    g.userData.anim = t => { if (reduce) return; const s = 1 + Math.sin(t / 900) * 0.05; L1.scale.set(1.15 * s, 1.9 * s, 0.95 * s); L2.scale.set(1.15 * s, 1.9 * s, 0.95 * s); dia.position.y = -3.1 - Math.sin(t / 900) * 0.12; };
    return g;
  },
  plant() {
    const g = new THREE.Group();
    const soil = new THREE.Mesh(new THREE.CylinderGeometry(3.2, 3.2, 0.12, 48), mat(0x92400e, { transparent: true, opacity: 0.35 }));
    g.add(at(soil, 0, -1.2, 0));
    const roots = [[[0, -1.2, 0], [0, -2.2, 0], [0.1, -3.2, 0]], [[0, -1.6, 0], [-0.8, -2.3, 0.3], [-1.3, -2.9, 0.2]], [[0, -1.8, 0], [0.9, -2.5, -0.2], [1.4, -3.0, 0]], [[0, -2.2, 0], [-0.5, -2.9, -0.6], [-0.6, -3.4, -0.8]]];
    roots.forEach(r => g.add(info(tube(r, 0.06, 0xa16207), 'Тамыр', 'Өсімдікті топыраққа бекітеді, су мен минералды тұздарды сорады (тамыр түктері арқылы).')));
    g.add(info(tube([[0, -1.2, 0], [0.05, 0.5, 0], [-0.05, 2.2, 0], [0, 3.3, 0]], 0.12, 0x15803d), 'Сабақ', 'Жапырақтар мен гүлді ұстап тұрады; ксилема суды жоғары, флоэма органикалық заттарды таратады.'));
    [[0.9, 0.4, 0.2, 0.5], [-0.9, 1.2, -0.2, -0.5], [0.85, 2.0, -0.3, 0.4]].forEach(([x, y, z, r]) => {
      const l = info(new THREE.Mesh(new THREE.SphereGeometry(1, 32, 16), mat(0x22c55e, { side: THREE.DoubleSide })), 'Жапырақ', 'Фотосинтез мүшесі: хлоропластарда күн сәулесімен глюкоза түзеді; устьицелер арқылы газ алмасады.');
      l.scale.set(0.85, 0.05, 0.38); l.rotation.set(0, 0, r); g.add(at(l, x, y, z));
    });
    for (let i = 0; i < 5; i++) {
      const p = info(new THREE.Mesh(new THREE.SphereGeometry(1, 24, 12), mat(0xf472b6)), 'Гүл күлтелері', 'Ашық түсімен жәндіктерді тозаңдандыруға шақырады.');
      p.scale.set(0.55, 0.08, 0.28); const a = (i / 5) * Math.PI * 2; p.position.set(Math.cos(a) * 0.55, 3.4, Math.sin(a) * 0.55); p.rotation.y = -a; g.add(p);
    }
    g.add(at(info(new THREE.Mesh(new THREE.SphereGeometry(0.25, 24, 16), mat(0xf59e0b)), 'Аталық пен аналық', 'Гүлдің көбею мүшелері: тозаңдану мен ұрықтанудан кейін тұқым мен жеміс түзіледі.'), 0, 3.45, 0));
    g.position.y = -0.3;
    return g;
  }
};

function dispose(obj) { obj.traverse(o => { if (o.geometry) o.geometry.dispose(); if (o.material) [].concat(o.material).forEach(m => m.dispose()); }); }

function unmount() {
  if (!R) return;
  cancelAnimationFrame(R.raf); R.ro.disconnect(); R.controls.dispose(); dispose(R.scene); R.renderer.dispose();
  R.renderer.domElement.remove(); R = null;
}

function mount(el, key, onPick) {
  unmount();
  el.innerHTML = '';
  const w = el.clientWidth || 600, h = Math.max(320, Math.min(560, w * 0.75));
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(2, devicePixelRatio)); renderer.setSize(w, h); el.appendChild(renderer.domElement);
  const scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight(0xffffff, 0x334155, 1.1));
  const d = new THREE.DirectionalLight(0xffffff, 1.4); d.position.set(4, 6, 5); scene.add(d);
  const camera = new THREE.PerspectiveCamera(45, w / h, 0.1, 100); camera.position.set(0, 1.5, 9.5);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true; controls.autoRotate = !reduce; controls.autoRotateSpeed = 1.4; controls.minDistance = 3; controls.maxDistance = 18;
  const model = (MODELS[key] || MODELS.animal)(); scene.add(model);
  const ray = new THREE.Raycaster(), ptr = new THREE.Vector2();
  let down = null, sel = null;
  const pickAt = e => {
    const r = renderer.domElement.getBoundingClientRect();
    ptr.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ptr, camera);
    const hit = ray.intersectObjects(model.children, true).find(x => { let o = x.object; while (o && !o.userData.name) o = o.parent; return !!o; });
    if (!hit) return null; let o = hit.object; while (o && !o.userData.name) o = o.parent; return o;
  };
  renderer.domElement.addEventListener('pointerdown', e => { down = [e.clientX, e.clientY]; });
  renderer.domElement.addEventListener('pointerup', e => {
    if (!down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 6) return;
    const o = pickAt(e); if (!o) return;
    if (sel && sel.material && sel.material.emissive) sel.material.emissive.setHex(0x000000);
    sel = o; if (o.material && o.material.emissive) o.material.emissive.setHex(0x664400);
    onPick && onPick(o.userData.name, o.userData.text);
  });
  renderer.domElement.addEventListener('pointermove', e => { renderer.domElement.style.cursor = pickAt(e) ? 'pointer' : 'grab'; });
  const ro = new ResizeObserver(() => { const W = el.clientWidth || w, Hh = Math.max(320, Math.min(560, W * 0.75)); renderer.setSize(W, Hh); camera.aspect = W / Hh; camera.updateProjectionMatrix(); });
  ro.observe(el);
  R = { renderer, scene, camera, controls, ro, raf: 0 };
  const loop = t => { R.raf = requestAnimationFrame(loop); controls.update(); if (model.userData.anim) model.userData.anim(t); renderer.render(scene, camera); };
  R.raf = requestAnimationFrame(loop);
}

const API3D = {
  mount, unmount,
  setRotate(on) { if (R) R.controls.autoRotate = !!on; },
  reset() { if (!R) return; R.camera.position.set(0, 1.5, 9.5); R.controls.target.set(0, 0, 0); R.controls.update(); }
};
window.BM3D = API3D;
if (window.__bm3dResolve) window.__bm3dResolve(API3D);
