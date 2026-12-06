// 画面の操作と時間の進み方。計算は astro.js、3Dは scene.js。

import * as THREE from 'three';
import { OrbitControls } from '../vendor/three/OrbitControls.js';
import { SkyScene, EYE } from './scene.js';
import { FOCUSES, focusById, focusCenter } from './focus.js';
import {
  sunPosition, lstDeg, equatorialToHorizontal, sunDayEvents, directionName, DAY_MS, DEG,
} from './astro.js';

// ---------------- 状態 ----------------
const state = {
  t: Date.now(), // UTCミリ秒
  lat: 35.18,
  lon: 136.91,
  tz: 9, // 表示に使う時差（日本標準時）
  view: 'overview',
  mode: 'day', // 'day' 日周運動 / 'year' 年周運動
  playing: false,
  speed: { day: 3, year: 2 }, // SPEEDS の何番目か
  magLimit: 5,
  starsInDay: false,
  focus: 'all', // 星座をしぼる（'all' はぜんぶ）
  show: { sunPath: true, hourMarks: true, seasonPaths: false, lines: true, conNames: false, starNames: true, equator: true, axis: true, grid: false },
};

const SPEEDS = {
  day: [['実際の速さ', 1], ['1秒で1分', 60], ['1秒で10分', 600], ['1秒で1時間', 3600], ['1秒で3時間', 10800]],
  year: [['1秒で1日', 1], ['1秒で5日', 5], ['1秒で15日', 15], ['1秒で1か月', 30]],
};
const MODE_HINT = {
  day: '時刻だけが進みます。太陽や星が東から西へ動く「日周運動」を観察しよう。',
  year: '毎日同じ時刻のまま、日付だけが進みます。同じ時刻に見える星座の移り変わりや、太陽の通り道の変化（年周運動）を観察しよう。',
};

const $ = (id) => document.getElementById(id);
const pad = (n) => String(n).padStart(2, '0');

// 地方時の年月日・時分
const local = (t = state.t) => {
  const d = new Date(t + state.tz * 3600000);
  return { y: d.getUTCFullYear(), m: d.getUTCMonth() + 1, d: d.getUTCDate(), hh: d.getUTCHours(), mm: d.getUTCMinutes() };
};
const fromLocal = (y, m, d, hh, mm) => Date.UTC(y, m - 1, d, hh, mm) - state.tz * 3600000;
const hm = (t) => {
  const l = local(t);
  return `${l.hh}:${pad(l.mm)}`;
};

// ---------------- 3D ----------------
const view = $('view');
const sky = new SkyScene(view);
const cam = sky.camera;

const controls = new OrbitControls(cam, sky.renderer.domElement);
controls.enablePan = false;
controls.enableDamping = true;
controls.minDistance = 130;
controls.maxDistance = 600;
controls.target.set(0, 10, 0);
const OVERVIEW_HOME = new THREE.Vector3(170, 120, 240);
cam.position.copy(OVERVIEW_HOME);
controls.update();

// 空を見上げるときの向き（yaw: 0=北を向く、π=南を向く）
const look = { yaw: Math.PI, pitch: 20 * DEG, fov: 65 };
function applyLook() {
  cam.position.set(0, EYE, 0);
  cam.rotation.order = 'YXZ';
  cam.rotation.set(look.pitch, look.yaw, 0);
  cam.fov = look.fov;
  cam.updateProjectionMatrix();
  updateFacing();
}
function updateFacing() {
  const az = ((-look.yaw / DEG) % 360 + 360) % 360;
  const up = Math.round(look.pitch / DEG);
  $('facing').innerHTML = up >= 85
    ? '<b>真上（天頂）</b>を見ています'
    : `いま向いている方角<b>${directionName(az)}</b><span class="dim">見上げる角度 ${up}°</span>`;
}

// ---------------- 視点の切り替え（飛び込む／飛び出すアニメーション） ----------------
let flight = null;
function setView(v) {
  if (v === state.view || flight) return;
  const prev = state.view;
  state.view = v;
  document.querySelectorAll('[data-view]').forEach((b) => b.classList.toggle('on', b.dataset.view === v));
  $('lookBtns').hidden = v !== 'sky';
  $('facing').hidden = true;
  $('topNote').hidden = v !== 'top';
  $('insetFrame').hidden = true;
  controls.enabled = false;

  // 真上から見る（2D）は切り替えるだけ
  if (v === 'top') {
    sky.setViewMode('top');
    return;
  }
  if (prev === 'top' && v === 'overview') {
    sky.setViewMode('overview');
    if (cam.position.length() < 50) cam.position.copy(OVERVIEW_HOME);
    controls.enabled = true;
    controls.update();
    return;
  }
  if (prev === 'top') {
    sky.setViewMode('overview');
    if (cam.position.length() < 50) {
      cam.position.copy(OVERVIEW_HOME);
      cam.lookAt(controls.target);
    }
  }

  const from = { pos: cam.position.clone(), q: cam.quaternion.clone(), fov: cam.fov };
  let to;
  if (v === 'sky') {
    // 外 → 観察者の目へ
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(look.pitch, look.yaw, 0, 'YXZ'));
    to = { pos: new THREE.Vector3(0, EYE, 0), q, fov: look.fov };
  } else {
    // 目 → 外へ（観察者の後ろ上に下がる）
    sky.setViewMode('overview');
    const back = new THREE.Vector3(Math.sin(look.yaw), 0, Math.cos(look.yaw));
    const pos = back.multiplyScalar(250).add(new THREE.Vector3(0, 130, 0));
    const m = new THREE.Matrix4().lookAt(pos, controls.target, new THREE.Vector3(0, 1, 0));
    to = { pos, q: new THREE.Quaternion().setFromRotationMatrix(m), fov: 45 };
  }
  flight = { from, to, start: performance.now(), dur: 1100 };
}
function stepFlight(now) {
  const f = flight;
  const k = Math.min(1, (now - f.start) / f.dur);
  const e = k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2; // なめらかに
  cam.position.lerpVectors(f.from.pos, f.to.pos, e);
  cam.quaternion.slerpQuaternions(f.from.q, f.to.q, e);
  cam.fov = f.from.fov + (f.to.fov - f.from.fov) * e;
  cam.updateProjectionMatrix();
  if (state.view === 'sky' && e > 0.85 && sky.mode !== 'sky') sky.setViewMode('sky');
  if (k >= 1) {
    flight = null;
    if (state.view === 'sky') {
      applyLook();
      $('insetFrame').hidden = false;
      $('facing').hidden = false;
      updateFacing();
    } else {
      controls.enabled = true;
      controls.update();
    }
  }
}

// ---------------- 空を見上げる：ドラッグで見回す・ピンチで拡大 ----------------
const pointers = new Map();
let pinchStart = null;
const canvas = sky.renderer.domElement;
canvas.addEventListener('pointerdown', (e) => {
  if (state.view !== 'sky' || flight) return;
  canvas.setPointerCapture(e.pointerId);
  pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (pointers.size === 2) {
    const [a, b] = [...pointers.values()];
    pinchStart = { d: Math.hypot(a.x - b.x, a.y - b.y), fov: look.fov };
  }
});
canvas.addEventListener('pointermove', (e) => {
  if (state.view !== 'sky' || flight || !pointers.has(e.pointerId)) return;
  const p = pointers.get(e.pointerId);
  if (pointers.size === 1) {
    const k = (look.fov * DEG) / canvas.clientHeight;
    look.yaw += (e.clientX - p.x) * k;
    look.pitch = THREE.MathUtils.clamp(look.pitch + (e.clientY - p.y) * k, -15 * DEG, 89.9 * DEG);
  }
  p.x = e.clientX;
  p.y = e.clientY;
  if (pointers.size === 2 && pinchStart) {
    const [a, b] = [...pointers.values()];
    const d = Math.hypot(a.x - b.x, a.y - b.y);
    look.fov = THREE.MathUtils.clamp(pinchStart.fov * (pinchStart.d / d), 20, 100);
  }
  applyLook();
});
const endPointer = (e) => {
  pointers.delete(e.pointerId);
  if (pointers.size < 2) pinchStart = null;
};
canvas.addEventListener('pointerup', endPointer);
canvas.addEventListener('pointercancel', endPointer);
canvas.addEventListener('wheel', (e) => {
  if (state.view !== 'sky' || flight) return;
  e.preventDefault();
  look.fov = THREE.MathUtils.clamp(look.fov * (1 + e.deltaY * 0.001), 20, 100);
  applyLook();
}, { passive: false });

document.querySelectorAll('#lookBtns button').forEach((b) =>
  b.addEventListener('click', () => {
    if (b.dataset.up) look.pitch = 89.9 * DEG;
    else {
      look.yaw = -Number(b.dataset.az) * DEG;
      look.pitch = 20 * DEG;
    }
    applyLook();
  }),
);

// ---------------- 画面の部品 ----------------
function setOn(container, el) {
  container.querySelectorAll('button').forEach((b) => b.classList.toggle('on', b === el));
}

document.querySelectorAll('[data-view]').forEach((b) => b.addEventListener('click', () => setView(b.dataset.view)));
$('menuBtn').addEventListener('click', () => {
  $('panel').classList.toggle('closed');
  resize();
});
if (window.innerWidth <= 760) $('panel').classList.add('closed');

// 場所
const latOut = $('latOut');
function setLat(lat, lon) {
  state.lat = lat;
  if (lon !== undefined) state.lon = lon;
  $('lat').value = lat;
  latOut.textContent = lat > 0 ? `北緯${lat}°` : lat < 0 ? `南緯${-lat}°` : '赤道（0°）';
}
$('placeChips').querySelectorAll('button').forEach((b) =>
  b.addEventListener('click', () => {
    setOn($('placeChips'), b);
    setLat(Number(b.dataset.lat), Number(b.dataset.lon));
    refresh(true);
  }),
);
$('lat').addEventListener('input', (e) => {
  setOn($('placeChips'), null);
  setLat(Number(e.target.value));
  refresh(true);
});

// 日時
const dayOfYear = (l) => Math.round((Date.UTC(l.y, l.m - 1, l.d) - Date.UTC(l.y, 0, 1)) / DAY_MS);
function syncTimeInputs() {
  const l = local();
  const active = document.activeElement;
  if (active !== $('date')) $('date').value = `${l.y}-${pad(l.m)}-${pad(l.d)}`;
  if (active !== $('time')) $('time').value = `${pad(l.hh)}:${pad(l.mm)}`;
  if (active !== $('timeSlider')) $('timeSlider').value = l.hh * 60 + l.mm;
  if (active !== $('daySlider')) $('daySlider').value = dayOfYear(l);
  $('clockDate').textContent = `${l.y}年${l.m}月${l.d}日`;
  $('clockTime').textContent = `${l.hh}:${pad(l.mm)}`;
}
$('date').addEventListener('change', (e) => {
  const [y, m, d] = e.target.value.split('-').map(Number);
  if (!y) return;
  const l = local();
  state.t = fromLocal(y, m, d, l.hh, l.mm);
  refresh(true);
});
$('time').addEventListener('change', (e) => {
  const [hh, mm] = e.target.value.split(':').map(Number);
  const l = local();
  state.t = fromLocal(l.y, l.m, l.d, hh, mm);
  refresh();
});
$('timeSlider').addEventListener('input', (e) => {
  const v = Number(e.target.value);
  const l = local();
  state.t = fromLocal(l.y, l.m, l.d, Math.floor(v / 60), v % 60);
  refresh();
});
$('daySlider').addEventListener('input', (e) => {
  const l = local();
  state.t = fromLocal(l.y, 1, 1, l.hh, l.mm) + Number(e.target.value) * DAY_MS;
  refresh(true);
});
$('seasonChips').querySelectorAll('[data-md]').forEach((b) =>
  b.addEventListener('click', () => {
    const [m, d] = b.dataset.md.split('-').map(Number);
    const l = local();
    state.t = fromLocal(l.y, m, d, l.hh, l.mm);
    refresh(true);
  }),
);
$('nowBtn').addEventListener('click', () => {
  state.t = Date.now();
  refresh(true);
});

// 動かす
function fillSpeeds() {
  const sel = $('speed');
  sel.innerHTML = '';
  SPEEDS[state.mode].forEach(([name], i) => sel.add(new Option(name, i)));
  sel.value = state.speed[state.mode];
  $('modeHint').textContent = MODE_HINT[state.mode];
}
$('modeSeg').querySelectorAll('button').forEach((b) =>
  b.addEventListener('click', () => {
    state.mode = b.dataset.mode;
    setOn($('modeSeg'), b);
    yearCarry = 0;
    fillSpeeds();
  }),
);
$('speed').addEventListener('change', (e) => (state.speed[state.mode] = Number(e.target.value)));
function setPlaying(on) {
  state.playing = on;
  $('playBtn').textContent = on ? '⏸ 止める' : '▶ 動かす';
}
$('playBtn').addEventListener('click', () => setPlaying(!state.playing));

// 表示
const SHOW_IDS = { showSunPath: 'sunPath', showHourMarks: 'hourMarks', showSeasonPaths: 'seasonPaths', showLines: 'lines', showConName: 'conNames', showStarName: 'starNames', showEquator: 'equator', showAxis: 'axis', showGrid: 'grid' };
for (const [id, key] of Object.entries(SHOW_IDS)) {
  $(id).checked = state.show[key];
  $(id).addEventListener('change', (e) => {
    state.show[key] = e.target.checked;
    refresh();
  });
}
$('focusSel').innerHTML = FOCUSES.map((f) => `<option value="${f.id}">${f.label}</option>`).join('');
$('focusSel').addEventListener('change', (e) => {
  state.focus = e.target.value;
  // 空を見上げているときは、その星座の方へ向く
  if (state.view === 'sky' && state.focus !== 'all') {
    const [ra, dec] = focusCenter(focusById(state.focus));
    const hz = equatorialToHorizontal(ra, dec, state.lat, lstDeg(state.t, state.lon));
    look.yaw = -hz.az * DEG;
    look.pitch = THREE.MathUtils.clamp(hz.alt * DEG, 10 * DEG, 80 * DEG);
  }
  refresh();
});
$('showStarsDay').addEventListener('change', (e) => {
  state.starsInDay = e.target.checked;
  refresh();
});
$('mag').addEventListener('input', (e) => {
  state.magLimit = Number(e.target.value);
  $('magOut').textContent = `${state.magLimit}等星`;
  refresh();
});
$('magOut').textContent = `${state.magLimit}等星`;

// ---------------- 情報の表示 ----------------
let eventsCache = { key: '', ev: null };
let hourKey = '';
function updateHourMarks() {
  const l = local();
  const key = `${l.y}-${l.m}-${l.d}/${state.lat}/${state.lon}`;
  if (key === hourKey) return;
  hourKey = key;
  const list = [];
  for (let h = 0; h < 24; h++) {
    const t = fromLocal(l.y, l.m, l.d, h, 0);
    const s = sunPosition(t);
    const hz = equatorialToHorizontal(s.ra, s.dec, state.lat, lstDeg(t, state.lon));
    if (hz.alt > 0) list.push({ alt: hz.alt, az: hz.az, hour: h });
  }
  sky.setHourMarks(list);
}
function dayEvents() {
  const l = local();
  const key = `${l.y}-${l.m}-${l.d}/${state.lat}/${state.lon}`;
  if (eventsCache.key !== key) {
    eventsCache = { key, ev: sunDayEvents(fromLocal(l.y, l.m, l.d, 0, 0), state.lat, state.lon) };
  }
  return eventsCache.ev;
}
function sunAzAt(t) {
  const s = sunPosition(t);
  return equatorialToHorizontal(s.ra, s.dec, state.lat, lstDeg(t, state.lon)).az;
}
function renderInfo(sunHz) {
  const ev = dayEvents();
  const lines = [];
  lines.push(`<b>太陽</b>　高度 <b>${sunHz.alt.toFixed(1)}°</b>　方位 ${directionName(sunHz.az)}`);
  if (ev.alwaysUp) lines.push('<span class="dim">一日中しずまない（白夜）</span>');
  else if (ev.alwaysDown) lines.push('<span class="dim">一日中のぼらない（極夜）</span>');
  else {
    if (ev.rise) lines.push(`日の出 ${hm(ev.rise)}（${directionName(sunAzAt(ev.rise))}）`);
    lines.push(`南中 ${hm(ev.transit)}　南中高度 ${ev.transitAlt.toFixed(1)}°`);
    if (ev.set) lines.push(`日の入り ${hm(ev.set)}（${directionName(sunAzAt(ev.set))}）`);
  }
  if (ev.alwaysUp) lines.push(`いちばん高いとき ${ev.transitAlt.toFixed(1)}°`);
  $('info').innerHTML = lines.join('<br>');
}

// ---------------- 更新 ----------------
/** 星座の説明。いま地平線の下で見えないときは、そう知らせる */
function updateFocusHint() {
  const f = focusById(state.focus);
  let text = f.hint;
  if (f.parts) {
    const [ra, dec] = focusCenter(f);
    const hz = equatorialToHorizontal(ra, dec, state.lat, lstDeg(state.t, state.lon));
    if (hz.alt < 0) text += ' ★いまは地平線の下で、この場所からは見えません。時刻や日付を変えてみよう。';
  }
  if ($('focusHint').textContent !== text) $('focusHint').textContent = text;
}

function refresh() {
  const sun = sunPosition(state.t);
  const lst = lstDeg(state.t, state.lon);
  const hz = equatorialToHorizontal(sun.ra, sun.dec, state.lat, lst);
  sky.setFocus(state.focus);
  updateFocusHint();
  sky.update({
    lat: state.lat,
    lst,
    sun: { ra: sun.ra, dec: sun.dec, alt: hz.alt },
    magLimit: state.magLimit,
    starsInDay: state.starsInDay,
    show: state.show,
  });
  updateHourMarks();
  syncTimeInputs();
  renderInfo(hz);
}

let yearCarry = 0;
let last = performance.now();
function frame(now) {
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  if (state.playing) {
    const [, v] = SPEEDS[state.mode][state.speed[state.mode]];
    if (state.mode === 'day') state.t += v * dt * 1000;
    else {
      // 年周運動：時刻は変えず、1日ずつ進める（太陽日＝24時間）
      yearCarry += v * dt;
      const days = Math.floor(yearCarry);
      yearCarry -= days;
      state.t += days * DAY_MS;
    }
    refresh();
  }
  if (flight) stepFlight(now);
  else if (state.view === 'overview') controls.update();
  const inset = state.view === 'sky' && !flight ? $('insetFrame').getBoundingClientRect() : null;
  sky.render(inset);
  requestAnimationFrame(frame);
}

function resize() {
  // 横長の画面で設定パネルが開いているときは、図をパネルの右側の真ん中に寄せる
  const panel = $('panel');
  const wide = window.innerWidth > 760;
  const shift = wide && !panel.classList.contains('closed') ? (panel.offsetWidth + 12) / 2 : 0;
  sky.resize(view.clientWidth, view.clientHeight, shift);
}
window.addEventListener('resize', resize);

// ---------------- はじめ ----------------
// 最初は「今日の夜8時」から始める（星がよく見える時刻）
{
  const l = local(Date.now());
  state.t = fromLocal(l.y, l.m, l.d, 20, 0);
}
setLat(state.lat, state.lon);
fillSpeeds();
sky.setViewMode('overview');
resize();
refresh();
requestAnimationFrame(frame);
