// 太陽系を旅する：惑星を選ぶと、そこへ飛んでいき、大きさや公転周期などをくらべられる
import * as THREE from 'three';
import { OrbitControls } from '../vendor/three/OrbitControls.js';
import { makeSunSphere, placeTag } from '../shared/sun-surface.js';
import {
  PLANETS, SUN, daysSinceJ2000, meanLongitude, distanceKm, lightMinutes, formatKm, formatMinutes, AU_KM,
} from '../src/planets.js';

const $ = (id) => document.getElementById(id);
const view = $('view');

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setClearColor(0x02040a);
view.appendChild(renderer.domElement);
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(45, 1, 0.05, 4000);

const controls = new OrbitControls(camera, renderer.domElement);
controls.enablePan = false;
controls.enableDamping = true;
controls.minDistance = 1;
controls.maxDistance = 400;

// ---- 図の縮尺（本当の割合ではない。距離はちぢめ、惑星は大きく） ----
const SUN_R = 3;
const orbitR = (a) => 10 * Math.sqrt(a);
const bodyR = (r) => 0.22 + 0.32 * Math.sqrt(r);

// ---- 光：太陽から ----
scene.add(new THREE.PointLight(0xffffff, 2.6, 0, 0));
scene.add(new THREE.AmbientLight(0xffffff, 0.12));

// ---- 背景の星 ----
{
  const n = 2500, pos = new Float32Array(n * 3);
  let s = 3;
  const rnd = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
  for (let i = 0; i < n; i++) {
    const u = rnd() * 2 - 1, t = rnd() * Math.PI * 2, r = 1500;
    const q = Math.sqrt(1 - u * u);
    pos.set([r * q * Math.cos(t), r * u, r * q * Math.sin(t)], i * 3);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  scene.add(new THREE.Points(g, new THREE.PointsMaterial({ color: 0xcfd8ff, size: 1.6, sizeAttenuation: false })));
}

// ---- 太陽 ----
const sun = makeSunSphere(SUN_R);
scene.add(sun);
function glowTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 256;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(128, 128, 0, 128, 128, 128);
  grad.addColorStop(0, 'rgba(255,210,120,0.9)'); grad.addColorStop(0.3, 'rgba(255,170,60,0.35)');
  grad.addColorStop(1, 'rgba(255,140,40,0)');
  g.fillStyle = grad; g.fillRect(0, 0, 256, 256);
  return new THREE.CanvasTexture(c);
}
const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
glow.scale.set(SUN_R * 5, SUN_R * 5, 1);
scene.add(glow);

// ---- 惑星の表面の絵（教科書の写真を参考にした、かんたんな絵） ----
function seeded(seed) {
  let s = seed;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
}
function canvasTex(draw, seed = 1) {
  const W = 512, H = 256, c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d');
  draw(g, W, H, seeded(seed));
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
const blobs = (g, W, H, rnd, n, colors, rmin, rmax, ymin = 0, ymax = 1) => {
  for (let i = 0; i < n; i++) {
    const x = rnd() * W, y = (ymin + rnd() * (ymax - ymin)) * H, r = rmin + rnd() * (rmax - rmin);
    g.fillStyle = colors[Math.floor(rnd() * colors.length)];
    for (const dx of [0, -W, W]) { g.beginPath(); g.ellipse(x + dx, y, r * 1.4, r, 0, 0, 7); g.fill(); }
  }
};
const bands = (g, W, H, rnd, colors, n) => {
  for (let i = 0; i < n; i++) {
    const y0 = (i / n) * H, h = H / n + 2;
    g.fillStyle = colors[i % colors.length];
    g.beginPath(); g.moveTo(0, y0);
    for (let x = 0; x <= W; x += 32) g.lineTo(x, y0 + Math.sin(x / 40 + i) * 2 * rnd());
    g.lineTo(W, y0 + h); g.lineTo(0, y0 + h); g.fill();
  }
};
const TEX = {
  mercury: () => canvasTex((g, W, H, r) => {
    g.fillStyle = '#8d8a86'; g.fillRect(0, 0, W, H);
    blobs(g, W, H, r, 260, ['rgba(60,58,55,0.35)', 'rgba(200,196,190,0.3)'], 2, 9);
  }, 11),
  venus: () => canvasTex((g, W, H, r) => {
    g.fillStyle = '#d9b77a'; g.fillRect(0, 0, W, H);
    bands(g, W, H, r, ['rgba(240,215,160,0.5)', 'rgba(190,150,90,0.35)'], 14);
  }, 12),
  earth: () => canvasTex((g, W, H, r) => {
    g.fillStyle = '#1d5fb8'; g.fillRect(0, 0, W, H);
    // 大陸：いくつかのかたまり
    for (const [cx, cy, n] of [[0.12, 0.35, 30], [0.2, 0.7, 22], [0.5, 0.3, 40], [0.55, 0.62, 26], [0.8, 0.72, 14], [0.75, 0.3, 30]]) {
      for (let i = 0; i < n; i++) {
        g.fillStyle = ['#3f7f37', '#5f8a3a', '#9c8150'][Math.floor(r() * 3)];
        const x = (cx + (r() - 0.5) * 0.14) * W, y = (cy + (r() - 0.5) * 0.2) * H, rr = 5 + r() * 10;
        g.beginPath(); g.ellipse(x, y, rr * 1.3, rr, 0, 0, 7); g.fill();
      }
    }
    g.fillStyle = '#f2f6fa'; g.fillRect(0, 0, W, 12); g.fillRect(0, H - 14, W, 14);
    // 雲：うすく、横に長い
    for (let i = 0; i < 160; i++) {
      g.fillStyle = 'rgba(255,255,255,0.35)';
      const x = r() * W, y = r() * H;
      g.beginPath(); g.ellipse(x, y, 6 + r() * 16, 1.5 + r() * 3, 0, 0, 7); g.fill();
    }
  }, 13),
  mars: () => canvasTex((g, W, H, r) => {
    g.fillStyle = '#c1572e'; g.fillRect(0, 0, W, H);
    blobs(g, W, H, r, 60, ['rgba(110,45,25,0.45)', 'rgba(220,140,90,0.35)'], 8, 26, 0.15, 0.85);
    g.fillStyle = '#f4ece6'; g.fillRect(0, 0, W, 8); g.fillRect(0, H - 8, W, 8);
  }, 14),
  jupiter: () => canvasTex((g, W, H, r) => {
    g.fillStyle = '#d8b48a'; g.fillRect(0, 0, W, H);
    bands(g, W, H, r, ['#e9d6b8', '#b98a5e', '#f1e4cc', '#a8754a', '#e2c49c'], 18);
    g.fillStyle = '#b5523a'; g.beginPath(); g.ellipse(W * 0.62, H * 0.66, 26, 14, 0, 0, 7); g.fill();
  }, 15),
  saturn: () => canvasTex((g, W, H, r) => {
    g.fillStyle = '#e3cf9e'; g.fillRect(0, 0, W, H);
    bands(g, W, H, r, ['#ecdcb2', '#cdb27c', '#f1e3c0', '#d6bd88'], 16);
  }, 16),
  uranus: () => canvasTex((g, W, H, r) => {
    g.fillStyle = '#9fd8e0'; g.fillRect(0, 0, W, H);
    bands(g, W, H, r, ['rgba(255,255,255,0.06)', 'rgba(0,80,100,0.05)'], 10);
  }, 17),
  neptune: () => canvasTex((g, W, H, r) => {
    g.fillStyle = '#2d5fd0'; g.fillRect(0, 0, W, H);
    bands(g, W, H, r, ['rgba(120,170,255,0.12)', 'rgba(10,30,120,0.15)'], 12);
    g.fillStyle = 'rgba(15,25,90,0.7)'; g.beginPath(); g.ellipse(W * 0.4, H * 0.62, 20, 10, 0, 0, 7); g.fill();
  }, 18),
};
const COLOR = { mercury: '#9a958f', venus: '#e0bb78', earth: '#3d82e0', mars: '#d0603a', jupiter: '#c9a274', saturn: '#e4cc8e', uranus: '#8fd3dc', neptune: '#3c6be0' };

function ringTexture(inner, stripes) {
  const S = 512, c = document.createElement('canvas'); c.width = c.height = S;
  const g = c.getContext('2d'), R = S / 2;
  for (const [a, b, col] of stripes) {
    g.strokeStyle = col; g.lineWidth = (b - a) * R;
    g.beginPath(); g.arc(R, R, ((a + b) / 2) * R, 0, 7); g.stroke();
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// ---- 惑星をつくる ----
const bodies = [];
const up = new THREE.Vector3(0, 1, 0);
for (const p of PLANETS) {
  const R = bodyR(p.radius);
  const node = new THREE.Group();          // 公転で動く
  const tilt = new THREE.Group();          // 自転軸のかたむき
  tilt.rotation.z = -p.tilt * Math.PI / 180;
  const mesh = new THREE.Mesh(
    new THREE.SphereGeometry(R, 48, 32),
    new THREE.MeshStandardMaterial({ map: TEX[p.id](), roughness: 1, metalness: 0 }),
  );
  mesh.userData.body = p;
  tilt.add(mesh);
  // 自転軸（白い線）
  const axis = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, R * 3, 6), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.7 }));
  tilt.add(axis);
  if (p.id === 'saturn' || p.id === 'uranus') {
    const sat = p.id === 'saturn';
    const ri = R * (sat ? 1.25 : 1.6), ro = R * (sat ? 2.3 : 1.75);
    const tex = sat
      ? ringTexture(0, [[0.54, 0.7, 'rgba(200,180,140,0.7)'], [0.7, 0.86, 'rgba(235,220,185,0.95)'], [0.89, 1.0, 'rgba(210,195,160,0.8)']])
      : ringTexture(0, [[0.9, 1.0, 'rgba(200,220,230,0.5)']]);
    const ringGeo = new THREE.RingGeometry(ri, ro, 96, 1);
    // RingGeometry の UV を、テクスチャの中心からの距離に合わせる
    const pos = ringGeo.attributes.position, uv = ringGeo.attributes.uv;
    for (let i = 0; i < pos.count; i++) { uv.setXY(i, pos.getX(i) / ro / 2 + 0.5, pos.getY(i) / ro / 2 + 0.5); }
    const ring = new THREE.Mesh(ringGeo, new THREE.MeshStandardMaterial({ map: tex, transparent: true, side: THREE.DoubleSide, roughness: 1, depthWrite: false }));
    ring.rotation.x = -Math.PI / 2;
    tilt.add(ring);
  }
  node.add(tilt);
  scene.add(node);

  // 軌道
  const pts = [];
  for (let i = 0; i <= 256; i++) { const t = (i / 256) * Math.PI * 2; pts.push(new THREE.Vector3(orbitR(p.a) * Math.cos(t), 0, -orbitR(p.a) * Math.sin(t))); }
  const orbit = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: COLOR[p.id], transparent: true, opacity: 0.45 }));
  scene.add(orbit);

  bodies.push({ p, node, mesh, R, orbit, spin: 0, tag: null });
}
const sunBody = { p: SUN, node: sun, mesh: sun, R: SUN_R, tag: null };
sun.userData.body = SUN;

// 公転の向きの矢印（地球の軌道の上に）
const arrows = new THREE.Group();
for (let k = 0; k < 6; k++) {
  const lam = (k / 6) * Math.PI * 2 + 0.3, r = orbitR(1);
  const cone = new THREE.Mesh(new THREE.ConeGeometry(0.35, 0.9, 12), new THREE.MeshBasicMaterial({ color: 0x7fb2ff }));
  cone.position.set(r * Math.cos(lam), 0, -r * Math.sin(lam));
  cone.quaternion.setFromUnitVectors(up, new THREE.Vector3(-Math.sin(lam), 0, -Math.cos(lam)));
  arrows.add(cone);
}
scene.add(arrows);

// 小惑星（火星と木星のあいだ）
{
  const n = 1800, pos = new Float32Array(n * 3), rnd = seeded(21);
  for (let i = 0; i < n; i++) {
    const r = orbitR(2.2 + rnd() * 1.1), t = rnd() * Math.PI * 2;
    pos.set([r * Math.cos(t), (rnd() - 0.5) * 0.5, -r * Math.sin(t)], i * 3);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  scene.add(new THREE.Points(g, new THREE.PointsMaterial({ color: 0x9a8f80, size: 0.08 })));
}

// ---- 文字 ----
const tagsEl = $('tags');
function makeTag(html, cls) {
  const el = document.createElement('div'); el.className = 'tag ' + cls; el.innerHTML = html;
  tagsEl.appendChild(el); return el;
}
for (const b of bodies) b.tag = makeTag(b.p.name, 'planet');
sunBody.tag = makeTag('太陽', 'planet');
const northTag = makeTag('北 ↑（地球の北極の側）', 'north sky');
const NORTH_POS = new THREE.Vector3(0, SUN_R + 4, 0);
const beltTag = makeTag('小惑星が多い所', 'small');
const BELT_POS = new THREE.Vector3(orbitR(2.7) * Math.cos(2.2), 0.6, -orbitR(2.7) * Math.sin(2.2));

// ---- 時間 ----
const realStart = Date.now();
let simMs = realStart;
let speed = 30;      // 1秒で何日
let playing = false;
const days = () => daysSinceJ2000(simMs);

function placeBodies() {
  const d = days();
  for (const b of bodies) {
    const L = meanLongitude(b.p, d) * Math.PI / 180, r = orbitR(b.p.a);
    b.node.position.set(r * Math.cos(L), 0, -r * Math.sin(L));
  }
}

// ---- 旅（カメラを動かす） ----
let here = null;       // 今いる天体（null は全体）
let prev = null;       // 1つ前にいた天体
let fly = null;        // 飛んでいるとちゅう
const lastPos = new THREE.Vector3();

// たて長の画面（スマホ）では、少しはなれて見る
const narrow = () => Math.max(1, 0.9 / camera.aspect);

function viewOffsetFor(b) {
  // 太陽に照らされた側が見えるように、少し太陽側・ななめ上から見る
  const P = b.node.position.clone();
  const dist = (b === sunBody ? SUN_R * 6 : b.R * 6) * narrow();
  if (b === sunBody) return new THREE.Vector3(0.3, 0.45, 1).normalize().multiplyScalar(dist);
  const toSun = P.clone().negate().normalize();
  const side = new THREE.Vector3().crossVectors(up, toSun).normalize();
  return toSun.multiplyScalar(0.75).add(side.multiplyScalar(0.6)).add(new THREE.Vector3(0, 0.38, 0)).normalize().multiplyScalar(dist);
}

function goTo(b) {
  if (b && b !== here) prev = here ?? prev;
  here = b;
  const endTarget = () => (b ? b.node.position.clone() : new THREE.Vector3());
  const endPos = b ? () => endTarget().add(viewOffsetFor(b)) : () => new THREE.Vector3(0, 70, 100).multiplyScalar(narrow());
  fly = { t: 0, dur: 1.6, fromPos: camera.position.clone(), fromTarget: controls.target.clone(), endPos, endTarget };
  updateCard();
}

function topView() {
  const T = controls.target.clone();
  const dist = (here ? (here === sunBody ? 40 : here.R * 9) : 130) * narrow();
  fly = { t: 0, dur: 1.2, fromPos: camera.position.clone(), fromTarget: T.clone(),
    endTarget: () => (here ? here.node.position.clone() : new THREE.Vector3()),
    endPos: () => (here ? here.node.position.clone() : new THREE.Vector3()).add(new THREE.Vector3(0, dist, 0.001)) };
}

// ---- 説明カード ----
const FEAT = {
  sun: '太陽系の中心にある恒星。表面は約6000℃の、高温のガスでできた球。太陽系全体の質量のほとんどをしめる。',
  mercury: '太陽にいちばん近く、いちばん小さい惑星。大気がほとんどなく、表面の温度は約−160〜430℃と、場所による差が大きい。表面はクレーターだらけ。',
  venus: '厚い二酸化炭素の大気と硫酸の雲におおわれ、表面は約460℃。太陽系でいちばん表面の温度が高い。自転の向きが、ほかの多くの惑星と反対。',
  earth: '表面に液体の水がある、ただ1つの惑星。窒素と酸素の大気があり、多くの生物がいる。平均密度がいちばん大きい。',
  mars: '赤く見える、岩石の惑星。大気はうすく、おもに二酸化炭素。火山や、水が流れたようなあとがある。',
  jupiter: 'いちばん大きく、いちばん重い惑星。水素とヘリウムの厚い大気に、しま模様や大きなうずが見られる。細いリングもある。',
  saturn: '大きなリングが目立つ惑星。平均密度がいちばん小さく、水よりも小さい。リングは氷や岩石のつぶでできている。',
  uranus: '自転軸が横だおしになっている惑星。大気にふくまれるメタンのため、青緑色に見える。細いリングがある。',
  neptune: 'いちばん外側の惑星。天王星よりもメタンが多く、深い青色に見える。細いリングがある。',
};
const num = (v) => v.toLocaleString('ja-JP');

function tripText() {
  if (!here || !prev || prev === here) return '';
  const d = days();
  const km = distanceKm(prev === sunBody ? 'sun' : prev.p, here === sunBody ? 'sun' : here.p, d);
  const years = km / 300 / 24 / 365.25;
  return `🚀 ${prev.p.name}から${here.p.name}まで（この日の位置で）<b>${formatKm(km)}</b>。<br>
    光の速さで${formatMinutes(lightMinutes(km))}。時速300kmの新幹線なら約${num(Math.round(years))}年。`;
}

function updateCard() {
  for (const btn of $('go').children) btn.classList.toggle('here', btn.dataset.id === (here?.p.id ?? ''));
  const card = $('card');
  if (!here) {
    card.innerHTML = `<h3>太陽系の全体</h3>
      <p class="feat">太陽のまわりを、8つの惑星が公転しています。上のボタンか、惑星をタップすると、そこへ飛んでいきます。</p>
      <p class="feat">太陽に近い<b>水星・金星・地球・火星</b>を<b>地球型惑星</b>、外側の<b>木星・土星・天王星・海王星</b>を<b>木星型惑星</b>といいます。</p>`;
    return;
  }
  const p = here.p;
  if (here === sunBody) {
    card.innerHTML = `<h3>太陽 <small>恒星</small></h3><p class="feat">${FEAT.sun}</p>
      <table>
        <tr><td>大きさ（半径）</td><td>地球の約109倍</td></tr>
        <tr><td>自転周期</td><td>${p.rot}日</td></tr>
        <tr><td>質量（地球=1）</td><td>${num(p.mass)}</td></tr>
        <tr><td>平均密度</td><td>${p.density} g/cm³</td></tr>
      </table><div class="trip">${tripText()}</div>`;
    return;
  }
  const rot = Math.abs(p.rot);
  card.innerHTML = `<h3>${p.name} <small>${p.type}</small></h3><p class="feat">${FEAT[p.id]}</p>
    <table>
      <tr><td>太陽からの距離</td><td>${p.distText}</td></tr>
      <tr><td>大きさ（赤道半径、地球=1）</td><td>${p.radius.toFixed(2)}</td></tr>
      <tr><td>公転周期</td><td>${p.period} 年</td></tr>
      <tr><td>自転周期</td><td>${rot} 日${p.id === 'venus' ? '（逆向き）' : ''}</td></tr>
      <tr><td>質量（地球=1）</td><td>${p.mass}</td></tr>
      <tr><td>平均密度</td><td>${p.density} g/cm³</td></tr>
      <tr><td>衛星の数</td><td>${p.moons}</td></tr>
      <tr><td>太陽の光がとどく時間</td><td>${formatMinutes(lightMinutes(p.a * AU_KM))}</td></tr>
    </table><div class="trip">${tripText()}</div>`;
}

// 行き先ボタン
{
  const go = $('go');
  const add = (b, color) => {
    const btn = document.createElement('button');
    btn.dataset.id = b.p.id;
    btn.innerHTML = `<span class="dot" style="background:${color}"></span>${b.p.name}`;
    btn.addEventListener('click', () => goTo(b));
    go.appendChild(btn);
  };
  add(sunBody, '#ffb03a');
  for (const b of bodies) add(b, COLOR[b.p.id]);
}
$('whole').addEventListener('click', () => goTo(null));
$('top').addEventListener('click', topView);

// 惑星をタップして行く
{
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
  let down = null;
  renderer.domElement.addEventListener('pointerdown', (e) => { down = [e.clientX, e.clientY]; });
  renderer.domElement.addEventListener('pointerup', (e) => {
    if (!down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 6) return;
    const r = renderer.domElement.getBoundingClientRect();
    ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    const hit = ray.intersectObjects([sun, ...bodies.map((b) => b.mesh)])[0];
    if (hit) goTo(hit.object === sun ? sunBody : bodies.find((b) => b.mesh === hit.object));
  });
}

// ---- 時間の操作 ----
const fmtDate = (ms) => { const d = new Date(ms); return `${d.getFullYear()}年${d.getMonth() + 1}月${d.getDate()}日`; };
$('play').addEventListener('click', () => {
  playing = !playing;
  $('play').textContent = playing ? '⏸ 止める' : '▶ 公転させる';
});
for (const btn of document.querySelectorAll('[data-speed]')) {
  btn.addEventListener('click', () => {
    speed = Number(btn.dataset.speed);
    for (const b of document.querySelectorAll('[data-speed]')) b.classList.toggle('on', b === btn);
    if (!playing) $('play').click();
  });
}
$('today').addEventListener('click', () => { simMs = Date.now(); });
$('orbits').addEventListener('change', (e) => { for (const b of bodies) b.orbit.visible = e.target.checked; arrows.visible = e.target.checked; });

function resize() {
  const W = innerWidth, H = innerHeight;
  renderer.setSize(W, H);
  camera.aspect = W / H;
  const wide = W > 760;
  camera.setViewOffset(W, H, wide ? -176 : 0, wide ? 0 : H * 0.2, W, H);
  camera.updateProjectionMatrix();
}
addEventListener('resize', resize);

// ---- まいフレーム ----
const ease = (t) => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2);
let lastT = performance.now(), lastCard = 0;
function frame(now) {
  const dt = Math.min(0.1, (now - lastT) / 1000); lastT = now;
  if (playing) {
    simMs += speed * 86400000 * dt;
    for (const b of bodies) {
      // 自転：速すぎると見えないので、1秒に0.4回転までにする
      const rate = Math.min((2 * Math.PI * speed) / Math.abs(b.p.rot), 2 * Math.PI * 0.4);
      b.mesh.rotation.y += rate * dt;
    }
    sun.rotation.y += Math.min((2 * Math.PI * speed) / SUN.rot, 2 * Math.PI * 0.2) * dt;
  }
  const followed = here ? here.node.position.clone() : null;
  placeBodies();

  if (fly) {
    fly.t = Math.min(1, fly.t + dt / fly.dur);
    const k = ease(fly.t);
    camera.position.lerpVectors(fly.fromPos, fly.endPos(), k);
    controls.target.lerpVectors(fly.fromTarget, fly.endTarget(), k);
    if (fly.t >= 1) fly = null;
  } else if (here && followed) {
    // 惑星についていく
    const delta = here.node.position.clone().sub(followed);
    camera.position.add(delta); controls.target.add(delta);
  }
  controls.minDistance = here ? here.R * 1.6 : 5;
  controls.update();
  renderer.render(scene, camera);

  // 文字
  const W = innerWidth, H = innerHeight, show = $('names').checked;
  const tmp = new THREE.Vector3();
  for (const b of [sunBody, ...bodies]) {
    tmp.copy(b.node.position).add(new THREE.Vector3(0, b.R * 1.35 + 0.3, 0));
    const ok = show && placeTag(b.tag, camera, tmp, W, H);
    b.tag.style.display = ok ? '' : 'none';
  }
  // 真上から見ているときは、画面の上に「北から見ている」と出す
  const lookDown = camera.getWorldDirection(tmp).y < -0.9;
  if (lookDown) {
    northTag.textContent = '北（地球の北極の側）から見ています';
    northTag.style.left = (W > 760 ? W / 2 + 176 : W / 2) + 'px'; northTag.style.top = (W > 760 ? 24 : 58) + 'px';
    northTag.style.display = '';
  } else {
    northTag.textContent = '北 ↑（地球の北極の側）';
    northTag.style.display = placeTag(northTag, camera, NORTH_POS, W, H) ? '' : 'none';
  }
  beltTag.style.display = show && !here && placeTag(beltTag, camera, BELT_POS, W, H) ? '' : 'none';

  $('date').textContent = fmtDate(simMs);
  if (playing && here && prev && now - lastCard > 500) { updateCard(); lastCard = now; }
  requestAnimationFrame(frame);
}

placeBodies();
resize();
camera.position.set(0, 70, 100).multiplyScalar(narrow());
updateCard();
requestAnimationFrame(frame);
