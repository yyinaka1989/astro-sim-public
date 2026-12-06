// 太陽のつくりと温度：太陽を切って、中心部・表面・黒点・コロナの温度を見る
import * as THREE from 'three';
import { OrbitControls } from '../vendor/three/OrbitControls.js';
import { makeSunSphere, placeTag } from '../shared/sun-surface.js';

const $ = (id) => document.getElementById(id);
const view = $('view');

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setClearColor(0x03050c);
renderer.localClippingEnabled = true;
view.appendChild(renderer.domElement);
const scene = new THREE.Scene();
const FOV = 30;
const camera = new THREE.PerspectiveCamera(FOV, 1, 0.05, 100);
camera.position.set(4.4, 3.2, 5.8);

const controls = new OrbitControls(camera, renderer.domElement);
controls.enablePan = false;
controls.enableDamping = true;
controls.minDistance = 2.6;
controls.maxDistance = 12;

// ---- 切り取り：x,y,z がすべて正の 1/8 を取りのぞく ----
const planes = [
  new THREE.Plane(new THREE.Vector3(-1, 0, 0), 0),
  new THREE.Plane(new THREE.Vector3(0, -1, 0), 0),
  new THREE.Plane(new THREE.Vector3(0, 0, -1), 0),
];
const sun = makeSunSphere(1, { clippingPlanes: planes });
scene.add(sun);

// 切り口：中心ほど白く明るい（温度が高い）
function cutTexture() {
  const S = 512, c = document.createElement('canvas'); c.width = c.height = S;
  const g = c.getContext('2d'), R = S / 2;
  const grad = g.createRadialGradient(R, R, 0, R, R, R);
  grad.addColorStop(0, '#ffffff'); grad.addColorStop(0.1, '#fffbe0'); grad.addColorStop(0.25, '#ffe680');
  grad.addColorStop(0.55, '#ffb030'); grad.addColorStop(0.85, '#f06a10'); grad.addColorStop(0.97, '#e0560c');
  grad.addColorStop(1, '#ffb040');
  g.fillStyle = grad; g.fillRect(0, 0, S, S);
  // 中心から外へ、エネルギーが伝わるようすのすじ
  g.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 90; i++) {
    const a = (i / 90) * Math.PI * 2;
    g.strokeStyle = 'rgba(255,240,180,0.06)'; g.lineWidth = 2;
    g.beginPath(); g.moveTo(R + Math.cos(a) * R * 0.2, R + Math.sin(a) * R * 0.2);
    g.lineTo(R + Math.cos(a) * R * 0.95, R + Math.sin(a) * R * 0.95); g.stroke();
  }
  return new THREE.CanvasTexture(c);
}
const capMat = new THREE.MeshBasicMaterial({ map: cutTexture(), side: THREE.DoubleSide });
const capGeo = new THREE.CircleGeometry(1, 64, 0, Math.PI / 2);
const caps = new THREE.Group();
const capZ = new THREE.Mesh(capGeo, capMat);                         // z=0 の面（x>0, y>0）
const capX = new THREE.Mesh(capGeo, capMat); capX.rotation.y = -Math.PI / 2; // x=0 の面（y>0, z>0）
const capY = new THREE.Mesh(capGeo, capMat); capY.rotation.x = Math.PI / 2;  // y=0 の面（x>0, z>0）
caps.add(capZ, capX, capY);
scene.add(caps);

// 黒点（手前の、切り取っていない所に）
const spotDir = new THREE.Vector3(-0.38, 0.32, 0.87).normalize();
const spots = new THREE.Group();
const penMat = new THREE.MeshBasicMaterial({ color: 0x7a4a1c, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
const umbMat = new THREE.MeshBasicMaterial({ color: 0x1b0e06, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });
for (const [dx, dy, r] of [[0, 0, 0.07], [0.09, -0.03, 0.04], [-0.07, 0.04, 0.03]]) {
  const dir = spotDir.clone().add(new THREE.Vector3(dx, dy, 0)).normalize();
  const g = new THREE.Group();
  g.position.copy(dir).multiplyScalar(1.003);
  g.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), dir);
  const umb = new THREE.Mesh(new THREE.CircleGeometry(r * 0.45, 24), umbMat);
  umb.position.z = 0.0005;
  g.add(new THREE.Mesh(new THREE.CircleGeometry(r, 32), penMat), umb);
  spots.add(g);
}
scene.add(spots);

// コロナ（うすい光）
function glowTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 256;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(128, 128, 0, 128, 128, 128);
  grad.addColorStop(0, 'rgba(220,230,255,0)'); grad.addColorStop(0.36, 'rgba(220,230,255,0)');
  grad.addColorStop(0.4, 'rgba(220,230,255,0.5)'); grad.addColorStop(0.6, 'rgba(190,205,255,0.15)');
  grad.addColorStop(1, 'rgba(160,180,255,0)');
  g.fillStyle = grad; g.fillRect(0, 0, 256, 256);
  return new THREE.CanvasTexture(c);
}
const corona = new THREE.Sprite(new THREE.SpriteMaterial({
  map: glowTexture(), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true,
}));
corona.scale.set(5.2, 5.2, 1);
scene.add(corona);

// 地球（太陽の直径の約1/109）
const earth = new THREE.Group();
earth.position.set(1.25, -0.95, 0.9);
earth.add(new THREE.Mesh(new THREE.SphereGeometry(1 / 109, 24, 16), new THREE.MeshBasicMaterial({ color: 0x4f9bff })));
const ring = new THREE.Mesh(new THREE.RingGeometry(0.035, 0.042, 48), new THREE.MeshBasicMaterial({ color: 0xffe066, side: THREE.DoubleSide }));
earth.add(ring);
earth.visible = false;
scene.add(earth);

// ---- 文字 ----
const tagsEl = $('tags');
function makeTag(html) {
  const el = document.createElement('div'); el.className = 'tag info'; el.innerHTML = html;
  tagsEl.appendChild(el); return el;
}
// face: 表面にある文字は、その面が向こうを向いたらかくす
const TAGS = [
  { el: makeTag('中心部<br><b>約1600万℃</b>'), pos: new THREE.Vector3(0.22, 0.22, 0.22), inside: true },
  { el: makeTag('太陽の表面<br><b>約6000℃</b>'), pos: new THREE.Vector3(0.55, -0.45, 0.7).normalize().multiplyScalar(1.02), face: true },
  { el: makeTag('黒点<br><b>4000℃以上</b>'), pos: spotDir.clone().add(new THREE.Vector3(-0.5, 0.3, 0)), face: true, anchor: spotDir },
  { el: makeTag('コロナ<br><b>100万℃以上</b>'), pos: new THREE.Vector3(-1.45, 1.35, -0.3) },
  { el: makeTag('地球<br>（太陽の約1/109）'), pos: earth.position.clone().add(new THREE.Vector3(0, 0.16, 0)), earth: true },
];

function resize() {
  const W = innerWidth, H = innerHeight;
  renderer.setSize(W, H);
  camera.aspect = W / H;
  const wide = W > 760;
  camera.setViewOffset(W, H, wide ? -176 : 0, wide ? 0 : H * 0.2, W, H);
  camera.updateProjectionMatrix();
}
addEventListener('resize', resize);

$('cut').addEventListener('change', (e) => {
  const on = e.target.checked;
  sun.material.clippingPlanes = on ? planes : [];
  caps.visible = on;
  sun.material.needsUpdate = true;
});
$('earth').addEventListener('change', (e) => { earth.visible = e.target.checked; });

const tmp = new THREE.Vector3();
function frame() {
  controls.update();
  ring.quaternion.copy(camera.quaternion);
  renderer.render(scene, camera);
  const W = innerWidth, H = innerHeight, show = $('names').checked, cut = $('cut').checked;
  for (const t of TAGS) {
    let ok = show;
    if (t.inside) ok = ok && cut;
    if (t.earth) ok = ok && earth.visible;
    if (t.face) { // 面が自分のほうを向いているときだけ
      const n = (t.anchor ?? t.pos).clone().normalize();
      ok = ok && n.dot(tmp.copy(camera.position).sub(n)) > 0.3;
    }
    t.el.style.display = ok ? '' : 'none';
    if (ok) placeTag(t.el, camera, t.pos, W, H);
  }
  requestAnimationFrame(frame);
}

resize();
requestAnimationFrame(frame);
