// プロミネンスとコロナ：ふつうの太陽と、皆既日食のときの太陽を見比べる
import * as THREE from 'three';
import { makeSunSphere, placeTag } from '../shared/sun-surface.js';

const $ = (id) => document.getElementById(id);
const DEG = Math.PI / 180;
const view = $('view');

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setClearColor(0x03050c);
view.appendChild(renderer.domElement);
const scene = new THREE.Scene();
const FOV = 25;
const camera = new THREE.PerspectiveCamera(FOV, 1, 0.1, 100);

const sun = makeSunSphere(1);
scene.add(sun);

// ---- 放射状のぼんやりした光の絵 ----
function glowTexture(stops) {
  const c = document.createElement('canvas'); c.width = c.height = 256;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(128, 128, 0, 128, 128, 128);
  for (const [o, col] of stops) grad.addColorStop(o, col);
  g.fillStyle = grad; g.fillRect(0, 0, 256, 256);
  return new THREE.CanvasTexture(c);
}
// ふだんのまぶしさ（太陽のまわりのにじみ）
const halo = new THREE.Sprite(new THREE.SpriteMaterial({
  map: glowTexture([[0.0, 'rgba(255,200,110,0.0)'], [0.28, 'rgba(255,190,100,0.55)'], [0.45, 'rgba(255,170,80,0.18)'], [1, 'rgba(255,150,60,0)']]),
  blending: THREE.AdditiveBlending, depthWrite: false, transparent: true,
}));
halo.scale.set(5.2, 5.2, 1);
scene.add(halo);

// コロナ：真珠色の光と、すじ状の光（赤道のほうへ長くのびる）
function coronaTexture() {
  const S = 1024, c = document.createElement('canvas'); c.width = c.height = S;
  const g = c.getContext('2d');
  const R = S / 2, sunR = R / 3.6; // 太陽の半径が、絵のなかでの sunR ピクセル
  g.globalCompositeOperation = 'lighter';
  const base = g.createRadialGradient(R, R, sunR * 0.95, R, R, R);
  base.addColorStop(0, 'rgba(255,255,255,0.6)'); base.addColorStop(0.1, 'rgba(235,240,255,0.3)');
  base.addColorStop(0.4, 'rgba(190,205,255,0.12)'); base.addColorStop(1, 'rgba(150,170,255,0)');
  g.fillStyle = base; g.fillRect(0, 0, S, S);
  let s = 11; const rnd = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
  for (let i = 0; i < 110; i++) {
    const a = rnd() * Math.PI * 2;
    const equ = Math.abs(Math.cos(a));              // 赤道方向ほど 1
    const len = sunR * (0.3 + equ * 1.1 + rnd() * 0.7 * (0.3 + equ)); // 長さ
    const w = (0.01 + rnd() * 0.022) * (0.6 + equ * 0.6);
    const g2 = g.createLinearGradient(R + Math.cos(a) * sunR, R + Math.sin(a) * sunR,
      R + Math.cos(a) * (sunR + len), R + Math.sin(a) * (sunR + len));
    g2.addColorStop(0, `rgba(235,240,255,${0.16 + rnd() * 0.16})`); g2.addColorStop(1, 'rgba(180,200,255,0)');
    g.fillStyle = g2;
    g.beginPath();
    g.moveTo(R + Math.cos(a - w) * sunR * 0.98, R + Math.sin(a - w) * sunR * 0.98);
    g.lineTo(R + Math.cos(a) * (sunR + len), R + Math.sin(a) * (sunR + len));
    g.lineTo(R + Math.cos(a + w) * sunR * 0.98, R + Math.sin(a + w) * sunR * 0.98);
    g.closePath(); g.fill();
  }
  return new THREE.CanvasTexture(c);
}
const corona = new THREE.Sprite(new THREE.SpriteMaterial({
  map: coronaTexture(), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0,
}));
corona.scale.set(7.2, 7.2, 1);
corona.renderOrder = -1;
scene.add(corona);

// ---- プロミネンス：太陽の縁から立ちのぼるアーチ ----
const promMat = new THREE.MeshBasicMaterial({
  color: 0xff5a38, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false,
});
const PROMS = [ // 角度（度。真上=90）、はば、高さ
  { a1: 18, a2: 42, h: 0.42 },  // 大きなループ
  { a1: 120, a2: 129, h: 0.14 },
  { a1: 196, a2: 203, h: 0.11 },
  { a1: 296, a2: 312, h: 0.26 },
  { a1: 72, a2: 76, h: 0.07 },
  { a1: 250, a2: 254, h: 0.06 },
];
const proms = new THREE.Group();
scene.add(proms);
for (const p of PROMS) {
  for (let k = 0; k < 4; k++) { // 細いすじを何本かかさねる
    const pts = [];
    const j = (k - 1.5) * 0.012, hh = p.h * (0.78 + k * 0.1);
    const a1 = p.a1 + (k - 1.5) * 0.6, a2 = p.a2 - (k - 1.5) * 0.6;
    for (let i = 0; i <= 24; i++) {
      const t = i / 24, a = (a1 + (a2 - a1) * t) * DEG, r = 1 - 0.01 + hh * Math.sin(Math.PI * t) ** 0.8;
      pts.push(new THREE.Vector3(r * Math.cos(a), r * Math.sin(a), j));
    }
    const m = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 40, 0.011 + p.h * 0.035, 6), promMat);
    proms.add(m);
  }
}

// ---- 月（皆既日食のとき、太陽をかくす） ----
const moon = new THREE.Mesh(new THREE.SphereGeometry(1.012, 64, 48), new THREE.MeshBasicMaterial({ color: 0x000000 }));
moon.position.x = 3.2;
moon.renderOrder = 1;
scene.add(moon);

// ---- 文字 ----
const tagsEl = $('tags');
function makeTag(html, cls = 'info') {
  const el = document.createElement('div'); el.className = 'tag ' + cls; el.innerHTML = html;
  tagsEl.appendChild(el); return el;
}
const tagSurface = { el: makeTag('太陽の表面<br><b>約6000℃</b>'), pos: new THREE.Vector3(-0.25, -0.25, 1) };
const tagProm = { el: makeTag('プロミネンス（紅炎）<br>炎のようなガスの動き'), pos: new THREE.Vector3(0.0, 0, 0) };
const tagCorona = { el: makeTag('コロナ<br><b>100万℃以上</b>'), pos: new THREE.Vector3(-1.9, 0.9, 0) };
tagProm.pos.set(Math.cos(31 * DEG) * 1.8, Math.sin(31 * DEG) * 1.8, 0);

// ---- 状態 ----
let eclipse = false;
let cover = 0; // 0=月が遠い、1=太陽をすっぽりかくす
const modeNote = $('modeNote');
function setMode(e) {
  eclipse = e;
  $('modeNormal').classList.toggle('on', !e);
  $('modeEclipse').classList.toggle('on', e);
  modeNote.textContent = e
    ? '月が太陽をかくすと、ふだんは見えない、太陽のまわりのコロナが見える。'
    : 'ふだんは、太陽がまぶしくて、まわりのようすは見えない（図は、特別な望遠鏡で撮ったようすを想像して描いたもの）。';
}
$('modeNormal').onclick = () => setMode(false);
$('modeEclipse').onclick = () => setMode(true);
setMode(false);

function resize() {
  const W = innerWidth, H = innerHeight;
  renderer.setSize(W, H);
  camera.aspect = W / H;
  const wide = W > 760;
  const halfH = wide ? Math.max(2.3, 2.3 / camera.aspect) : Math.max(2.3, 2.3 / camera.aspect) * 1.5;
  camera.position.set(0, 0, halfH / Math.tan((FOV / 2) * DEG));
  camera.setViewOffset(W, H, wide ? -176 : 0, wide ? 0 : H * 0.2, W, H);
  camera.updateProjectionMatrix();
}
addEventListener('resize', resize);

function frame(t) {
  const dt = Math.min((t - (frame.last ?? t)) / 1000, 0.1); frame.last = t;
  // 月がゆっくり動いて、太陽にかさなる
  cover += ((eclipse ? 1 : 0) - cover) * Math.min(dt * 2.2, 1);
  moon.visible = cover > 0.003;
  moon.position.x = 4 * (1 - smooth(cover));
  moon.position.y = 0.35 * (1 - smooth(cover));
  const total = smooth((cover - 0.7) / 0.3);          // 皆既になった度合い
  corona.material.opacity = total;
  halo.material.opacity = 1 - total;
  // 日食のとき、プロミネンスはピンク色に見える。ふつうのときは、ゆらぎを出す
  const flick = 0.82 + 0.12 * Math.sin(t / 700) + 0.06 * Math.sin(t / 230);
  promMat.opacity = eclipse ? 1 : flick;
  proms.scale.setScalar(1 + 0.012 * Math.sin(t / 900));
  renderer.render(scene, camera);

  const W = innerWidth, H = innerHeight, show = $('names').checked;
  for (const [tag, ok] of [[tagSurface, !eclipse || cover < 0.5], [tagProm, true], [tagCorona, total > 0.8]]) {
    tag.el.style.display = show && ok ? '' : 'none';
    if (show && ok) placeTag(tag.el, camera, tag.pos, W, H);
  }
  requestAnimationFrame(frame);
}
function smooth(x) { x = Math.min(Math.max(x, 0), 1); return x * x * (3 - 2 * x); }

resize();
requestAnimationFrame(frame);
