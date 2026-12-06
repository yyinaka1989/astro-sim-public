// 太陽の自転と黒点：日にちを進めて、黒点の動きから太陽の自転を調べる
import * as THREE from 'three';
import { makeSunSphere, placeTag } from '../shared/sun-surface.js';
import { SPOTS, AXIS_TILT_DEG, DEG, synodicRate, spotLongitude, projectSpot } from '../src/sun.js';

const $ = (id) => document.getElementById(id);
const view = $('view');
const MAX_DAY = 30;
const SPEED = 2; // 1秒あたり進める日数

// ---- 場面 ----
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setClearColor(0x050914);
view.appendChild(renderer.domElement);
const scene = new THREE.Scene();
const FOV = 25;
const camera = new THREE.PerspectiveCamera(FOV, 1, 0.1, 100);

// 自転軸の傾きの入れ物（北極が少し手前に傾く）
const tilt = new THREE.Group();
tilt.rotation.x = AXIS_TILT_DEG * DEG;
scene.add(tilt);
tilt.add(makeSunSphere(1));

// 自転軸の線
const axisLine = new THREE.Line(
  new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, -1.5, 0), new THREE.Vector3(0, 1.5, 0)]),
  new THREE.LineBasicMaterial({ color: 0xffffff }),
);
axisLine.visible = false;
tilt.add(axisLine);

// 黒点（それぞれが自分の緯度の速さで回る）
const penMat = new THREE.MeshBasicMaterial({ color: 0x7a4a1c, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
const umbMat = new THREE.MeshBasicMaterial({ color: 0x1b0e06, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });
const pivots = SPOTS.map((s) => {
  const pivot = new THREE.Group();
  tilt.add(pivot);
  const g = new THREE.Group();
  const pos = new THREE.Vector3(0, Math.sin(s.lat * DEG), Math.cos(s.lat * DEG)).multiplyScalar(1.003);
  g.position.copy(pos);
  g.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), pos.clone().normalize()); // 面を太陽の外向きにする
  const pen = new THREE.Mesh(new THREE.CircleGeometry(s.size, 32), penMat);
  const umb = new THREE.Mesh(new THREE.CircleGeometry(s.size * 0.45, 24), umbMat);
  umb.position.z = 0.0005;
  g.add(pen, umb);
  pivot.add(g);
  return { s, pivot, anchor: g };
});

// ---- 画面に重ねる文字 ----
const tagsEl = $('tags');
function makeTag(text, cls = '') {
  const el = document.createElement('div');
  el.className = 'tag ' + cls;
  el.textContent = text;
  tagsEl.appendChild(el);
  return el;
}
const dirTags = [
  { el: makeTag('北', 'north'), pos: new THREE.Vector3(0, 1.22, 0) },
  { el: makeTag('南'), pos: new THREE.Vector3(0, -1.22, 0) },
  { el: makeTag('東'), pos: new THREE.Vector3(-1.25, 0, 0) },
  { el: makeTag('西'), pos: new THREE.Vector3(1.25, 0, 0) },
];
const spotTags = pivots
  .filter((p) => p.s.id === p.s.group)
  .map((p) => ({ p, el: makeTag('黒点' + p.s.id, 'spot') }));

// ---- 状態 ----
let day = 0;
let playing = false;
let mirror = false;

function update() {
  $('dayOut').textContent = day.toFixed(1).replace(/\.0$/, '');
  $('day').value = day;
  for (const { s, pivot } of pivots) pivot.rotation.y = spotLongitude(s.theta0, s.lat, day) * DEG;
}

function resize() {
  const W = innerWidth, H = innerHeight;
  renderer.setSize(W, H);
  camera.aspect = W / H;
  const wide = W > 760;
  // 操作パネルにかくれないよう、太陽を空いている側へずらす（PCは右へ、スマホは上へ）
  const halfH = wide ? Math.max(1.55, 1.55 / camera.aspect) : Math.max(1.6, 1.6 / camera.aspect) * 1.5;
  camera.position.set(0, 0, halfH / Math.tan((FOV / 2) * DEG));
  const dx = wide ? 176 : 0, dy = wide ? 0 : H * 0.2;
  // 画面を左右反転して見せているときは、ずらす向きも反対にする
  camera.setViewOffset(W, H, mirror ? dx : -dx, dy, W, H);
  camera.updateProjectionMatrix();
}
addEventListener('resize', resize);

const tmp = new THREE.Vector3();
function frame(t) {
  const dt = Math.min((t - (frame.last ?? t)) / 1000, 0.1);
  frame.last = t;
  if (playing) {
    day += SPEED * dt;
    if (day > MAX_DAY) day -= MAX_DAY;
    update();
  }
  scene.updateMatrixWorld(true);
  renderer.render(scene, camera);
  const W = innerWidth, H = innerHeight;
  for (const d of dirTags) placeTag(d.el, camera, d.pos, W, H, mirror);
  const showNames = $('names').checked;
  for (const { p, el } of spotTags) {
    p.anchor.getWorldPosition(tmp);
    const front = tmp.z > 0.12; // 手前側にあるときだけ名前を出す
    el.style.display = showNames && front ? '' : 'none';
    if (front) placeTag(el, camera, tmp.clone().multiplyScalar(1.0), W, H, mirror);
  }
  const hint = $('moveHint');
  hint.textContent = mirror ? '← 黒点が動く向き' : '黒点が動く向き →';
  requestAnimationFrame(frame);
}

// ---- 操作 ----
$('day').addEventListener('input', (e) => { day = Number(e.target.value); update(); });
$('play').addEventListener('click', () => {
  playing = !playing;
  $('play').textContent = playing ? '⏸ とめる' : '▶ 日にちを進める';
});
$('mirror').addEventListener('change', (e) => {
  mirror = e.target.checked;
  view.classList.toggle('mirror', mirror);
  resize();
});
$('axis').addEventListener('change', (e) => { axisLine.visible = e.target.checked; });

// スケッチ（教科書 図2のように、日ごとの黒点の位置を円に記録する）
function drawSketch() {
  const S = 220, R = 78, cx = S / 2, cy = S / 2 + 4;
  const c = document.createElement('canvas');
  c.width = S; c.height = S;
  const g = c.getContext('2d');
  g.fillStyle = '#fff'; g.fillRect(0, 0, S, S);
  g.strokeStyle = '#222'; g.lineWidth = 1.5;
  g.beginPath(); g.arc(cx, cy, R, 0, 7); g.stroke();
  g.fillStyle = '#222'; g.font = '16px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillStyle = '#c00'; g.fillText('北', cx, 14);
  g.fillStyle = '#222'; g.fillText('南', cx, S - 10);
  g.fillText(mirror ? '西' : '東', 14, cy);
  g.fillText(mirror ? '東' : '西', S - 14, cy);
  for (const s of SPOTS) {
    const p = projectSpot(s.lat, spotLongitude(s.theta0, s.lat, day));
    if (!p.visible) continue;
    const px = cx + (mirror ? -p.x : p.x) * R, py = cy - p.y * R;
    const r = Math.max(s.size * R, 1.8);
    // 縁に近いほど、横にせまい形（円盤の中心方向にだけつぶれる）
    const ang = Math.atan2(py - cy, px - cx);
    g.save(); g.translate(px, py); g.rotate(ang);
    g.beginPath(); g.ellipse(0, 0, r * Math.max(p.mu, 0.12), r, 0, 0, 7);
    g.fillStyle = '#111'; g.fill(); g.restore();
  }
  const box = document.createElement('div');
  box.className = 'sk';
  box.appendChild(c);
  const cap = document.createElement('div');
  cap.textContent = `${day.toFixed(1).replace(/\.0$/, '')}日め${mirror ? '（投影板）' : ''}`;
  box.appendChild(cap);
  return box;
}
$('stamp').addEventListener('click', () => {
  const list = $('sketches');
  list.appendChild(drawSketch());
  while (list.children.length > 8) list.removeChild(list.firstChild);
  $('clear').style.display = '';
});
$('clear').addEventListener('click', () => { $('sketches').innerHTML = ''; $('clear').style.display = 'none'; });

resize();
update();
requestAnimationFrame(frame);
