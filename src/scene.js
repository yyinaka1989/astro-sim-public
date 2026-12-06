// 3Dの場面づくり（Three.js）。天文計算は astro.js、操作は main.js が受け持つ。
//
// 2つの入れ物（グループ）に分けて置く
//   horizon : 地上に固定されたもの（地面・地平線・方位・観察者・高度方位の目盛り）
//   sky     : 天球に固定されたもの（星・星座・赤道・黄道・太陽）。赤道座標で置き、
//             毎フレーム「緯度と恒星時」で回すだけで日周運動になる。

import * as THREE from 'three';
import { equatorialVector, equatorialToSceneBasis, horizontalVector, obliquityDeg, DEG } from './astro.js';
import { STARS, STAR_NAMES } from './data/stars.js';
import { CONSTELLATION_LINES, CONSTELLATIONS } from './data/constellations.js';
import { focusById, focusPoints } from './focus.js';

export const R = 100; // 天球の半径
export const EYE = 12; // 観察者の目の高さ（人形の頭）

const vec = (ra, dec, r = R) => {
  const [x, y, z] = equatorialVector(ra, dec);
  return new THREE.Vector3(x * r, y * r, z * r);
};

// ---------- 文字ラベル（画面上でいつも同じ大きさに見える） ----------
const labels = [];
function makeLabel(text, { color = '#ffffff', px = 14, bold = false, center = [0.5, 0.5], bg = null } = {}) {
  const fontPx = 48;
  const font = `${bold ? 'bold ' : ''}${fontPx}px "BIZ UDPGothic","Hiragino Sans","Yu Gothic UI","Meiryo",sans-serif`;
  const cv = document.createElement('canvas');
  const ctx = cv.getContext('2d');
  ctx.font = font;
  const w = Math.ceil(ctx.measureText(text).width) + 16;
  const h = fontPx + 16;
  cv.width = w;
  cv.height = h;
  ctx.font = font;
  ctx.textBaseline = 'middle';
  if (bg) {
    // 丸みのある背景（方角のバッジ用）
    ctx.fillStyle = bg;
    ctx.beginPath();
    ctx.roundRect(2, 2, w - 4, h - 4, h / 2 - 2);
    ctx.fill();
  }
  ctx.lineWidth = 8;
  ctx.strokeStyle = 'rgba(0,0,0,0.75)';
  ctx.strokeText(text, 8, h / 2);
  ctx.fillStyle = color;
  ctx.fillText(text, 8, h / 2);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.minFilter = THREE.LinearFilter;
  const mat = new THREE.SpriteMaterial({ map: tex, sizeAttenuation: false, depthWrite: false, transparent: true });
  const s = new THREE.Sprite(mat);
  s.center.set(center[0], center[1]);
  s.userData.label = { px, aspect: w / h };
  s.renderOrder = 10;
  labels.push(s);
  return s;
}

/** ラベルの大きさを、画面の高さとカメラの画角に合わせる */
export function fitLabels(camera, heightPx) {
  const k = camera.isOrthographicCamera
    ? (camera.top - camera.bottom) / camera.zoom / heightPx
    : (2 * Math.tan((camera.fov * DEG) / 2)) / heightPx;
  for (const s of labels) {
    const { px, aspect } = s.userData.label;
    const hgt = px * 1.35 * k;
    s.scale.set(hgt * aspect, hgt, 1);
  }
}

/** 名前ラベルを置く小さな関数 */
function l_(group, text, pos, color, px, center) {
  const l = makeLabel(text, { color, px, center });
  l.position.copy(pos);
  group.add(l);
}

// ---------- 線 ----------
// 「地平線より下」を薄く描くための共通の値（俯瞰では薄く、空を見上げるときは地面が隠すので1）
const BELOW = { value: 0.22 };
export function lineMaterial(color, opacity = 1) {
  return new THREE.ShaderMaterial({
    uniforms: { uColor: { value: new THREE.Color(color) }, uOpacity: { value: opacity }, uBelow: BELOW },
    vertexShader: /* glsl */ `
      varying float vY;
      void main() {
        vec4 w = modelMatrix * vec4(position, 1.0);
        vY = w.y;
        gl_Position = projectionMatrix * viewMatrix * w;
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uOpacity, uBelow;
      varying float vY;
      void main() {
        float k = vY < -0.3 ? uBelow : 1.0;
        gl_FragColor = vec4(uColor, uOpacity * k);
      }`,
    transparent: true,
    depthWrite: false,
  });
}
function lineFrom(points, color, { opacity = 1, closed = false, dashed = false } = {}) {
  const pts = closed ? [...points, points[0]] : points;
  const g = new THREE.BufferGeometry().setFromPoints(pts);
  const m = dashed
    ? new THREE.LineDashedMaterial({ color, transparent: true, opacity, dashSize: 2, gapSize: 1.5 })
    : lineMaterial(color, opacity);
  const l = new THREE.Line(g, m);
  if (dashed) l.computeLineDistances();
  return l;
}
/** 赤経・赤緯の円（赤緯一定の円） */
function decCircle(dec, color, opts) {
  const pts = [];
  for (let i = 0; i < 180; i++) pts.push(vec(i * 2, dec));
  return lineFrom(pts, color, { closed: true, ...opts });
}

// ---------- 星の色（B-V色指数 → RGB） ----------
const BV_TABLE = [
  [-0.4, [0.62, 0.72, 1.0]],
  [0.0, [0.8, 0.86, 1.0]],
  [0.4, [1.0, 0.98, 0.95]],
  [0.8, [1.0, 0.9, 0.72]],
  [1.4, [1.0, 0.76, 0.5]],
  [2.0, [1.0, 0.62, 0.4]],
];
function bvColor(bv) {
  if (bv <= BV_TABLE[0][0]) return BV_TABLE[0][1];
  for (let i = 1; i < BV_TABLE.length; i++) {
    const [b1, c1] = BV_TABLE[i];
    if (bv <= b1) {
      const [b0, c0] = BV_TABLE[i - 1];
      const t = (bv - b0) / (b1 - b0);
      return c0.map((v, j) => v + (c1[j] - v) * t);
    }
  }
  return BV_TABLE[BV_TABLE.length - 1][1];
}

function makeStars() {
  const n = STARS.length;
  const pos = new Float32Array(n * 3);
  const col = new Float32Array(n * 3);
  const mag = new Float32Array(n);
  const focus = new Float32Array(n); // 1 = しぼった星座の星
  STARS.forEach(([ra, dec, m, bv], i) => {
    vec(ra, dec).toArray(pos, i * 3);
    col.set(bvColor(bv), i * 3);
    mag[i] = m;
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.setAttribute('mag', new THREE.BufferAttribute(mag, 1));
  g.setAttribute('focus', new THREE.BufferAttribute(focus, 1));
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uMagLimit: { value: 5 },
      uOpacity: { value: 1 },
      uScale: { value: window.devicePixelRatio || 1 },
      uBelow: BELOW,
      uFocusOn: { value: 0 }, // 星座をしぼっているとき 1
      uDim: { value: 0.12 }, // しぼったとき、ほかの星をどれだけ残すか
    },
    vertexShader: /* glsl */ `
      attribute float mag;
      attribute float focus;
      attribute vec3 color;
      uniform float uMagLimit, uScale, uBelow, uFocusOn, uDim;
      varying vec3 vColor;
      varying float vAlpha;
      void main() {
        vec4 w = modelMatrix * vec4(position, 1.0);
        vec4 mv = viewMatrix * w;
        gl_Position = projectionMatrix * mv;
        bool on = uFocusOn > 0.5;
        bool pick = on && focus > 0.5;
        float size = clamp(7.0 - 1.1 * mag, 1.8, 10.0);
        if (pick) size = size * 1.3 + 2.0;
        gl_PointSize = (mag > uMagLimit && !pick) ? 0.0 : size * uScale;
        float a = pick ? 1.0 : clamp(1.3 - (mag - 2.5) * 0.22, 0.35, 1.0) * (on ? uDim : 1.0);
        vAlpha = a * (w.y < -0.3 ? uBelow : 1.0);
        vColor = color;
      }`,
    fragmentShader: /* glsl */ `
      uniform float uOpacity;
      varying vec3 vColor;
      varying float vAlpha;
      void main() {
        float d = length(gl_PointCoord - 0.5);
        if (d > 0.5) discard;
        float a = smoothstep(0.5, 0.15, d);
        gl_FragColor = vec4(vColor, a * vAlpha * uOpacity);
      }`,
    transparent: true,
    depthWrite: false,
  });
  return new THREE.Points(g, mat);
}

function glowTexture(inner, outer) {
  const cv = document.createElement('canvas');
  cv.width = cv.height = 128;
  const ctx = cv.getContext('2d');
  const gr = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  gr.addColorStop(0, inner);
  gr.addColorStop(0.25, outer);
  gr.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = gr;
  ctx.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// ---------- 色（画面全体で使う） ----------
const C = {
  equator: 0x4fa3ff,
  ecliptic: 0xffc04d,
  sunPath: 0xff7a3d,
  summer: 0xff5a5a,
  equinox: 0x5adc7a,
  winter: 0x6aa8ff,
  axis: 0xd0d8ff,
  conLine: 0x5d7fbf,
  grid: 0x8899bb,
};

export class SkyScene {
  constructor(container) {
    this.container = container;
    this.renderer = new THREE.WebGLRenderer({ antialias: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x050914);
    this.camera = new THREE.PerspectiveCamera(45, 1, 0.1, 2000);
    // 真上から見る（2D）：北が上、東が右
    this.topCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 2000);
    this.topCam.position.set(0, 500, 0);
    this.topCam.up.set(0, 0, -1);
    this.topCam.lookAt(0, 0, 0);

    this.horizon = new THREE.Group();
    this.sky = new THREE.Group();
    this.sky.matrixAutoUpdate = false;
    this.scene.add(this.horizon, this.sky);

    this.#buildHorizon();
    this.#buildSky();
  }

  // ---- 地上に固定されたもの ----
  #buildHorizon() {
    const h = this.horizon;

    // 俯瞰用：平らな地面（半透明）
    const disc = new THREE.Mesh(
      new THREE.CircleGeometry(R, 96),
      new THREE.MeshBasicMaterial({ color: 0x3f7f4a, transparent: true, opacity: 0.55, side: THREE.DoubleSide, depthWrite: false }),
    );
    disc.rotation.x = -Math.PI / 2;
    disc.renderOrder = 1;
    this.groundDisc = disc;
    h.add(disc);

    // 空を見上げる用：足もとの半球（不透明。地平線の下を隠す）
    const bowl = new THREE.Mesh(
      new THREE.SphereGeometry(R * 0.98, 64, 16, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: 0x1d3a22, side: THREE.BackSide }),
    );
    this.groundBowl = bowl;
    h.add(bowl);

    // 地平線
    const hz = [];
    for (let i = 0; i < 360; i += 2) hz.push(new THREE.Vector3(Math.sin(i * DEG) * R, 0, -Math.cos(i * DEG) * R));
    this.horizonLine = lineFrom(hz, 0x9fd59f, { closed: true });
    h.add(this.horizonLine);

    // 天球の殻（俯瞰用）
    this.shell = new THREE.Mesh(
      new THREE.SphereGeometry(R, 64, 32),
      new THREE.MeshBasicMaterial({ color: 0x6f93d6, transparent: true, opacity: 0.07, side: THREE.DoubleSide, depthWrite: false }),
    );
    h.add(this.shell);

    // 方位・高度の目盛り
    const grid = new THREE.Group();
    for (const alt of [30, 60]) {
      const pts = [];
      const r = Math.cos(alt * DEG) * R;
      const y = Math.sin(alt * DEG) * R;
      for (let i = 0; i < 360; i += 3) pts.push(new THREE.Vector3(Math.sin(i * DEG) * r, y, -Math.cos(i * DEG) * r));
      grid.add(lineFrom(pts, C.grid, { closed: true, opacity: 0.45 }));
      const gl = makeLabel(`${alt}°`, { color: '#aabbdd', px: 11 });
      gl.position.set(0, y, r);
      grid.add(gl);
    }
    for (let az = 0; az < 360; az += 30) {
      const pts = [];
      for (let a = 0; a <= 90; a += 3) {
        pts.push(new THREE.Vector3(Math.cos(a * DEG) * Math.sin(az * DEG) * R, Math.sin(a * DEG) * R, -Math.cos(a * DEG) * Math.cos(az * DEG) * R));
      }
      grid.add(lineFrom(pts, C.grid, { opacity: 0.35 }));
    }
    this.grid = grid;
    h.add(grid);

    // 東西南北
    this.dirLabels = [];
    const dirs = [['北', 0, '#d93a3a'], ['東', 90, '#1f4f9e'], ['南', 180, '#1f4f9e'], ['西', 270, '#1f4f9e']];
    const sub = [['北東', 45], ['南東', 135], ['南西', 225], ['北西', 315]];
    for (const [t, az, bg] of dirs) {
      const s = makeLabel(` ${t} `, { color: '#ffffff', px: 26, bold: true, center: [0.5, 0.0], bg });
      s.userData.az = az;
      this.dirLabels.push(s);
      h.add(s);
    }
    for (const [t, az] of sub) {
      const s = makeLabel(t, { color: '#e8eefa', px: 15, bold: true, center: [0.5, 0.0], bg: 'rgba(20,35,70,0.8)' });
      s.userData.az = az;
      this.dirLabels.push(s);
      h.add(s);
    }

    // 地面の十字線（南北・東西）と、30°ごとの目盛り
    const compass = new THREE.Group();
    const y0 = 0.15;
    compass.add(lineFrom([new THREE.Vector3(0, y0, -R), new THREE.Vector3(0, y0, R)], 0xffffff, { opacity: 0.7 }));
    compass.add(lineFrom([new THREE.Vector3(-R, y0, 0), new THREE.Vector3(R, y0, 0)], 0xffffff, { opacity: 0.7 }));
    compass.add(lineFrom([new THREE.Vector3(0, y0 + 0.05, 0), new THREE.Vector3(0, y0 + 0.05, -R)], 0xff5050, { opacity: 1 }));
    for (let az = 0; az < 360; az += 10) {
      const len = az % 90 === 0 ? 10 : az % 30 === 0 ? 6 : 3;
      const a = az * DEG;
      const p1 = new THREE.Vector3(Math.sin(a) * R, y0, -Math.cos(a) * R);
      const p2 = new THREE.Vector3(Math.sin(a) * (R - len), y0, -Math.cos(a) * (R - len));
      compass.add(lineFrom([p1, p2], 0xffffff, { opacity: 0.8 }));
    }
    this.compass = compass;
    h.add(compass);

    // 1時間ごとの太陽の位置（透明半球に記録する点）
    this.hourMarks = new THREE.Group();
    h.add(this.hourMarks);
    this.hourDotGeo = new THREE.SphereGeometry(1.1, 12, 8);
    this.hourDotMat = new THREE.MeshBasicMaterial({ color: 0xffa040 });
    this.hourLabelCache = new Map();

    // 天頂
    this.zenithLabel = makeLabel('天頂', { color: '#c8d4ea', px: 13 });
    this.zenithLabel.position.set(0, R * 1.04, 0);
    h.add(this.zenithLabel);
    this.zenithLine = lineFrom([new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, R, 0)], 0xc8d4ea, { opacity: 0.35, dashed: true });
    h.add(this.zenithLine);

    // 観察者（俯瞰用の人形）
    const person = new THREE.Group();
    const mat = new THREE.MeshBasicMaterial({ color: 0xffe0b0 });
    const body = new THREE.Mesh(new THREE.CylinderGeometry(1.4, 2, 6, 16), new THREE.MeshBasicMaterial({ color: 0xff8a3d }));
    body.position.y = 3;
    const head = new THREE.Mesh(new THREE.SphereGeometry(1.6, 16, 12), mat);
    head.position.y = 7.6;
    const nose = new THREE.Mesh(new THREE.ConeGeometry(0.5, 1.4, 8), mat); // 顔の向き（南）
    nose.rotation.x = Math.PI / 2;
    nose.position.set(0, 7.6, 1.8);
    person.add(body, head, nose);
    person.scale.setScalar(1.6);
    const you = makeLabel('あなた', { color: '#ffd9a8', px: 14, bold: true, center: [0.5, 0.0] });
    you.position.set(0, 11, 0);
    person.add(you);
    this.person = person;
    h.add(person);

    // 観察者 → 太陽 の視線（俯瞰用）
    this.sightLine = lineFrom([new THREE.Vector3(0, EYE, 0), new THREE.Vector3(0, R, 0)], 0xffe08a, { opacity: 0.9 });
    h.add(this.sightLine);

    // 見ている方向の円すい（小窓の中だけに出す）
    this.viewCone = new THREE.Mesh(
      new THREE.ConeGeometry(1, 1, 32, 1, true),
      new THREE.MeshBasicMaterial({ color: 0xffd27f, transparent: true, opacity: 0.25, side: THREE.DoubleSide, depthWrite: false }),
    );
    this.viewCone.visible = false;
    h.add(this.viewCone);
  }

  // ---- 天球に固定されたもの ----
  #buildSky() {
    const s = this.sky;
    const eps = obliquityDeg(Date.now());

    this.stars = makeStars();
    s.add(this.stars);

    // 星座線
    const segs = [];
    for (const c of CONSTELLATION_LINES) {
      for (const line of c.lines) {
        for (let i = 0; i < line.length - 1; i++) segs.push(vec(...line[i]), vec(...line[i + 1]));
      }
    }
    this.conLines = new THREE.LineSegments(
      new THREE.BufferGeometry().setFromPoints(segs),
      lineMaterial(C.conLine, 0.6),
    );
    s.add(this.conLines);

    // 星座名
    this.conNames = new THREE.Group();
    for (const c of CONSTELLATIONS) {
      const l = makeLabel(c.ja.replace(/座$/, '座'), { color: '#8fb0ff', px: 12 });
      l.position.copy(vec(c.ra, c.dec, R * 0.995));
      this.conNames.add(l);
    }
    s.add(this.conNames);

    // 明るい星の名前
    this.starNames = new THREE.Group();
    for (const st of STAR_NAMES) {
      if (st.mag > 1.6 && st.ja !== '北極星') continue;
      const l = makeLabel(st.ja, { color: '#fff1c4', px: 13, center: [-0.08, 0.5] });
      l.position.copy(vec(st.ra, st.dec, R * 0.995));
      l.userData.mag = st.mag;
      this.starNames.add(l);
    }
    s.add(this.starNames);

    // 星座をしぼったときの線・名前（setFocus で作り直す）
    this.focusId = 'all';
    this.focusGroup = new THREE.Group();
    s.add(this.focusGroup);

    // 天の赤道・黄道
    this.eqGroup = new THREE.Group();
    this.eqGroup.add(decCircle(0, C.equator, { opacity: 0.8 }));
    const ecl = [];
    for (let i = 0; i < 360; i += 2) {
      const l = i * DEG;
      const e = eps * DEG;
      ecl.push(new THREE.Vector3(Math.cos(l), Math.cos(e) * Math.sin(l), Math.sin(e) * Math.sin(l)).multiplyScalar(R));
    }
    this.eqGroup.add(lineFrom(ecl, C.ecliptic, { closed: true, opacity: 0.8 }));
    const eqL = makeLabel('天の赤道', { color: '#7fbfff', px: 12 });
    eqL.position.copy(vec(90, 0, R * 1.01));
    const ecL = makeLabel('黄道', { color: '#ffd27f', px: 12 });
    ecL.position.copy(vec(270, -eps, R * 1.01).applyAxisAngle(new THREE.Vector3(0, 0, 1), 0));
    this.eqGroup.add(eqL, ecL);
    s.add(this.eqGroup);

    // 地軸の向き（天の北極・南極）
    this.axisGroup = new THREE.Group();
    this.axisLine = lineFrom([new THREE.Vector3(0, 0, -R * 1.15), new THREE.Vector3(0, 0, R * 1.15)], C.axis, { opacity: 0.7, dashed: true });
    const np = makeLabel('天の北極', { color: '#d0d8ff', px: 13 });
    np.position.set(0, 0, R * 1.18);
    const sp = makeLabel('天の南極', { color: '#d0d8ff', px: 13 });
    sp.position.set(0, 0, -R * 1.18);
    this.poleLabels = [np, sp];
    this.axisGroup.add(this.axisLine, np, sp);
    s.add(this.axisGroup);

    // 季節ごとの太陽の通り道
    this.seasonPaths = new THREE.Group();
    const sp1 = decCircle(eps, C.summer, { opacity: 0.85 });
    const sp2 = decCircle(0, C.equinox, { opacity: 0.85 });
    const sp3 = decCircle(-eps, C.winter, { opacity: 0.85 });
    const l1 = makeLabel('夏至', { color: '#ff8a8a', px: 12 });
    l1.position.copy(vec(0, eps, R * 1.01));
    const l2 = makeLabel('春分・秋分', { color: '#8aeaa0', px: 12 });
    l2.position.copy(vec(0, 0, R * 1.01));
    const l3 = makeLabel('冬至', { color: '#9cc4ff', px: 12 });
    l3.position.copy(vec(0, -eps, R * 1.01));
    this.seasonPathLabels = [l1, l2, l3];
    this.seasonPaths.add(sp1, sp2, sp3, l1, l2, l3);
    s.add(this.seasonPaths);

    // 今日の太陽の通り道（赤緯一定の円。毎回 位置と大きさだけ変える）
    const unit = [];
    for (let i = 0; i < 360; i += 2) unit.push(new THREE.Vector3(Math.cos(i * DEG) * R, Math.sin(i * DEG) * R, 0));
    this.sunPath = lineFrom(unit, C.sunPath, { closed: true });
    s.add(this.sunPath);

    // 太陽
    this.sun = new THREE.Group();
    const ball = new THREE.Mesh(new THREE.SphereGeometry(2.6, 24, 16), new THREE.MeshBasicMaterial({ color: 0xfff2b0 }));
    const glow = new THREE.Sprite(
      new THREE.SpriteMaterial({ map: glowTexture('rgba(255,240,180,1)', 'rgba(255,170,60,0.55)'), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }),
    );
    glow.scale.set(22, 22, 1);
    this.sun.add(ball, glow);
    s.add(this.sun);
    this.sunLabel = makeLabel('太陽', { color: '#ffd27f', px: 14, bold: true, center: [-0.15, 0.5] });
    this.sun.add(this.sunLabel);
  }

  /** 視点モード（'overview' | 'sky'）に合わせて、見せるもの・置き場所を変える */
  setViewMode(mode) {
    const top = mode === 'top';
    const ov = mode === 'overview' || top; // 外から見る系
    this.mode = mode;
    this.groundDisc.visible = ov;
    this.groundDisc.material.color.set(top ? 0x16264a : 0x3f7f4a);
    this.groundDisc.material.opacity = top ? 1 : 0.55;
    this.groundDisc.renderOrder = top ? -1 : 1; // 真上からは地面を先に描く（星や線を隠さない）
    this.groundBowl.visible = !ov;
    this.shell.visible = mode === 'overview';
    this.person.visible = ov;
    this.zenithLine.visible = mode === 'overview';
    this.zenithLabel.visible = mode === 'overview';
    this.axisLine.visible = mode === 'overview';
    BELOW.value = top ? 0 : ov ? 0.22 : 1;
    const r = top ? R * 1.1 : ov ? R * 1.08 : R * 0.9;
    for (const l of this.dirLabels) {
      const az = l.userData.az * DEG;
      l.position.set(Math.sin(az) * r, ov ? 0 : 0.5, -Math.cos(az) * r);
      l.center.set(0.5, ov ? 0.5 : 0.0);
    }
    if (this.p) this.#applyLook();
  }

  /** 1つの星座にしぼる（'all' で全部）。星・線・名前を作り直す */
  setFocus(id) {
    if (id === this.focusId) return;
    this.focusId = id;
    const f = focusById(id);
    const on = !!f?.parts;
    // 前の星座の線・名前を片付ける（ラベル一覧からも外し、GPUのメモリを返す）
    for (const o of this.focusGroup.children) {
      const k = labels.indexOf(o);
      if (k >= 0) labels.splice(k, 1);
      if (!o.isSprite) o.geometry.dispose(); // スプライトの形はみんなで共有なので残す
      o.material.map?.dispose();
      o.material.dispose();
    }
    this.focusGroup.clear();
    const flag = this.stars.geometry.attributes.focus;
    flag.array.fill(0);
    this.stars.material.uniforms.uFocusOn.value = on ? 1 : 0;
    if (on) {
      const pts = focusPoints(f).map(([ra, dec]) => vec(ra, dec, 1));
      STARS.forEach(([ra, dec], i) => {
        const v = vec(ra, dec, 1);
        if (pts.some((q) => q.dot(v) > Math.cos(0.1 * DEG))) flag.array[i] = 1;
      });
      // 星座線
      const segs = [];
      for (const part of f.parts) {
        for (const line of part.lines) {
          for (let i = 0; i < line.length - 1; i++) segs.push(vec(...line[i]), vec(...line[i + 1]));
        }
        const c = new THREE.Vector3();
        for (const line of part.lines) for (const q of line) c.add(vec(...q, 1));
        l_(this.focusGroup, part.name, c.normalize().multiplyScalar(R * 0.995), '#ffe08a', 15, [0.5, -0.5]);
      }
      this.focusLines = new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(segs), lineMaterial('#ffd966', 0.95));
      this.focusGroup.add(this.focusLines);
      // 見つけかたの補助線（天球の上をなぞる）
      const gsegs = [];
      for (const g of f.guides ?? []) {
        for (let i = 0; i < g.length - 1; i++) {
          const a = vec(...g[i], 1), b = vec(...g[i + 1], 1);
          const n = 24;
          let prev = a.clone().multiplyScalar(R);
          for (let k = 1; k <= n; k++) {
            const cur = a.clone().lerp(b, k / n).normalize().multiplyScalar(R);
            gsegs.push(prev, cur);
            prev = cur;
          }
        }
      }
      this.focusGuides = new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(gsegs), lineMaterial('#ff9f5a', 0.9));
      this.focusGroup.add(this.focusGuides);
      // 名前のある星
      for (const st of STAR_NAMES) {
        const v = vec(st.ra, st.dec, 1);
        if (focusPoints(f).some(([ra, dec]) => vec(ra, dec, 1).dot(v) > Math.cos(0.1 * DEG))) {
          l_(this.focusGroup, st.ja, vec(st.ra, st.dec, R * 0.995), '#fff1c4', 13, [-0.08, 0.5]);
        }
      }
    }
    flag.needsUpdate = true;
    if (this.p) this.#applyLook();
  }

  /**
   * 時刻・場所が変わったら呼ぶ
   * @param {object} p {lat, lst, sun:{ra,dec,alt}, magLimit, starsInDay, show:{...}}
   */
  update(p) {
    this.p = p;
    // 天球を回す
    const [ax, ay, az] = equatorialToSceneBasis(p.lat, p.lst);
    this.sky.matrix.makeBasis(new THREE.Vector3(...ax), new THREE.Vector3(...ay), new THREE.Vector3(...az));
    this.sky.matrixWorldNeedsUpdate = true;

    // 太陽
    this.sun.position.copy(vec(p.sun.ra, p.sun.dec, R * 0.985));
    const sd = p.sun.dec * DEG;
    this.sunPath.position.set(0, 0, Math.sin(sd) * R);
    this.sunPath.scale.set(Math.cos(sd), Math.cos(sd), 1);

    // 視線（観察者 → 太陽）
    const sunW = this.sun.position.clone().applyMatrix4(this.sky.matrix);
    const pos = this.sightLine.geometry.attributes.position;
    pos.setXYZ(1, sunW.x, sunW.y, sunW.z);
    pos.needsUpdate = true;
    this.sunAboveHorizon = p.sun.alt > 0;

    this.#applyLook();
  }

  #applyLook() {
    const p = this.p;
    const sh = p.show;
    const ov = this.mode !== 'sky';
    this.sunPath.visible = sh.sunPath;
    this.seasonPaths.visible = sh.seasonPaths;
    const fo = this.focusId !== 'all' && !!focusById(this.focusId)?.parts;
    this.focusGroup.visible = fo;
    this.conLines.visible = sh.lines && !fo; // 星座をしぼっているときは、その星座の線だけ
    this.conNames.visible = sh.conNames && !fo;
    this.starNames.visible = sh.starNames && !fo;
    this.eqGroup.visible = sh.equator;
    this.axisGroup.visible = sh.axis;
    this.grid.visible = sh.grid;
    this.sightLine.visible = ov && this.sunAboveHorizon;
    this.hourMarks.visible = sh.hourMarks;
    for (const l of this.starNames.children) l.visible = l.userData.mag <= p.magLimit;
    this.stars.material.uniforms.uMagLimit.value = p.magLimit;

    if (!ov) {
      // 空の明るさ（空を見上げるときだけ）
      const alt = p.sun.alt;
      this.scene.background = skyColor(alt);
      const night = THREE.MathUtils.clamp((-alt - 2) / 10, 0, 1); // -2°〜-12°で星が現れる
      const starOp = p.starsInDay ? Math.max(night, 0.85) : night;
      this.stars.material.uniforms.uOpacity.value = starOp;
      const lineOp = Math.max(starOp, p.starsInDay ? 1 : 0.15);
      this.conLines.material.uniforms.uOpacity.value = 0.6 * lineOp;
      if (fo) {
        this.focusLines.material.uniforms.uOpacity.value = 0.95 * lineOp;
        this.focusGuides.material.uniforms.uOpacity.value = 0.9 * lineOp;
      }
      const g = THREE.MathUtils.clamp((alt + 8) / 18, 0.12, 1);
      this.groundBowl.material.color.setRGB(0.11 * g + 0.02, 0.23 * g + 0.03, 0.13 * g + 0.02);
    } else {
      this.scene.background = new THREE.Color(0x050914);
      this.stars.material.uniforms.uOpacity.value = 1;
      this.conLines.material.uniforms.uOpacity.value = 0.6;
      if (fo) {
        this.focusLines.material.uniforms.uOpacity.value = 0.95;
        this.focusGuides.material.uniforms.uOpacity.value = 0.9;
      }
    }
  }

  /** 1時間ごとの太陽の位置 [{alt, az, hour}]（地平線より上だけ渡す） */
  setHourMarks(list) {
    this.hourMarks.clear();
    for (const { alt, az, hour } of list) {
      const p = new THREE.Vector3(...horizontalVector(alt, az)).multiplyScalar(R * 0.985);
      const dot = new THREE.Mesh(this.hourDotGeo, this.hourDotMat);
      dot.position.copy(p);
      let lab = this.hourLabelCache.get(hour);
      if (!lab) {
        lab = makeLabel(`${hour}時`, { color: '#ffc27a', px: 12, center: [0.5, -0.4] });
        this.hourLabelCache.set(hour, lab);
      }
      lab.position.copy(p);
      this.hourMarks.add(dot, lab);
    }
  }

  /**
   * @param {number} shiftPx 図の中心を右へずらす量（左の設定パネルに隠れないように）
   */
  resize(w, h, shiftPx = 0) {
    this.renderer.setSize(w, h);
    this.camera.aspect = w / h;
    if (shiftPx) this.camera.setViewOffset(w, h, -shiftPx, 0, w, h);
    else this.camera.clearViewOffset();
    this.camera.updateProjectionMatrix();
    const half = R * 1.25;
    const a = w / h;
    const box = a >= 1
      ? { left: -half * a, right: half * a, top: half, bottom: -half }
      : { left: -half, right: half, top: half / a, bottom: -half / a };
    const sw = (shiftPx * (box.right - box.left)) / w;
    Object.assign(this.topCam, { ...box, left: box.left - sw, right: box.right - sw });
    this.topCam.updateProjectionMatrix();
  }

  /** 地平線より下にある名前は薄く（真上から見るときは消す） */
  #dimLabelsBelowHorizon() {
    const w = new THREE.Vector3();
    const groups = [this.starNames, this.conNames, this.focusGroup, this.eqGroup, this.seasonPaths, this.axisGroup];
    for (const g of groups) {
      for (const l of g.children) {
        if (!l.isSprite) continue;
        l.getWorldPosition(w);
        l.material.opacity = w.y < -0.5 ? BELOW.value : 1;
      }
    }
    this.sunLabel.material.opacity = this.p && this.p.sun.alt < 0 ? Math.max(BELOW.value, 0.0) : 1;
    this.sun.visible = !(this.mode === 'top' && this.p && this.p.sun.alt < 0);
  }

  /**
   * @param {DOMRect|null} inset 小窓の位置（空を見上げるときに外から見た図を重ねる）
   */
  render(inset = null) {
    const r = this.renderer;
    const el = r.domElement;
    const W = el.clientWidth;
    const H = el.clientHeight || 1;
    const cam = this.mode === 'top' ? this.topCam : this.camera;
    r.setScissorTest(false);
    r.setViewport(0, 0, W, H);
    fitLabels(cam, H);
    this.#dimLabelsBelowHorizon();
    this.renderer.render(this.scene, cam);

    if (!inset || this.mode !== 'sky' || !this.p) return;

    // 小窓：自分の後ろ上から見下ろす。見ている方向を円すいで示す
    const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(this.camera.quaternion);
    const yaw = Math.atan2(-fwd.x, -fwd.z);
    this.insetCam ??= new THREE.PerspectiveCamera(45, 1, 0.1, 2000);
    const ic = this.insetCam;
    ic.aspect = inset.width / inset.height;
    ic.updateProjectionMatrix();
    ic.position.set(Math.sin(yaw) * 230, 150, Math.cos(yaw) * 230);
    ic.lookAt(0, 0, 0);

    const L = 55;
    this.viewCone.scale.set(Math.tan((this.camera.fov * DEG) / 2) * L * this.camera.aspect * 0.8, L, Math.tan((this.camera.fov * DEG) / 2) * L);
    this.viewCone.quaternion.setFromUnitVectors(new THREE.Vector3(0, -1, 0), fwd);
    this.viewCone.position.set(0, EYE, 0).addScaledVector(fwd, L / 2);

    const keep = { conNames: this.conNames.visible, starNames: this.starNames.visible, grid: this.grid.visible };
    this.setViewMode('overview');
    this.person.rotation.y = yaw + Math.PI;
    this.viewCone.visible = true;
    this.conNames.visible = this.starNames.visible = this.grid.visible = false;

    const x = inset.left - el.getBoundingClientRect().left;
    const y = H - (inset.bottom - el.getBoundingClientRect().top);
    r.setScissorTest(true);
    r.setScissor(x, y, inset.width, inset.height);
    r.setViewport(x, y, inset.width, inset.height);
    fitLabels(ic, inset.height * 1.6);
    this.#dimLabelsBelowHorizon();
    r.render(this.scene, ic);
    r.setScissorTest(false);

    this.viewCone.visible = false;
    this.person.rotation.y = 0;
    this.setViewMode('sky');
    Object.assign(this.conNames, { visible: keep.conNames });
    this.starNames.visible = keep.starNames;
    this.grid.visible = keep.grid;
  }
}

/** 太陽の高度から空の色を決める（夜 → 薄明 → 朝焼け → 昼） */
const SKY_STOPS = [
  [-18, new THREE.Color(0x03060f)],
  [-10, new THREE.Color(0x0d1734)],
  [-4, new THREE.Color(0x2c3b6e)],
  [0, new THREE.Color(0xb7795e)],
  [6, new THREE.Color(0x6f9fd8)],
  [20, new THREE.Color(0x4d8fdc)],
];
function skyColor(alt) {
  if (alt <= SKY_STOPS[0][0]) return SKY_STOPS[0][1].clone();
  for (let i = 1; i < SKY_STOPS.length; i++) {
    if (alt <= SKY_STOPS[i][0]) {
      const [a0, c0] = SKY_STOPS[i - 1];
      const [a1, c1] = SKY_STOPS[i];
      return c0.clone().lerp(c1, (alt - a0) / (a1 - a0));
    }
  }
  return SKY_STOPS[SKY_STOPS.length - 1][1].clone();
}
