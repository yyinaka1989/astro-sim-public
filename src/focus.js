// 「星座をしぼる」の定義。画面とは切り離した、ただのデータと小さな関数。
// 線の座標は src/data/constellations.js の星座線から取る（星の位置とぴったり合う）。

import { CONSTELLATION_LINES } from './data/constellations.js';

const linesOf = (id) => CONSTELLATION_LINES.find((c) => c.id === id).lines;

const DIPPER = linesOf('UMa')[0]; // 北斗七星（おおぐま座のしっぽ側のひしゃく）
const CASS = linesOf('Cas')[0]; // カシオペヤ座のW
const POLARIS = [37.95, 89.26];
const DUBHE = [165.93, 61.75];
const MERAK = [165.46, 56.38];
const CASS_CENTER = CASS[2]; // Wのまんなかの星（ツィー）

export const FOCUSES = [
  { id: 'all', label: 'すべての星', hint: '' },
  {
    id: 'dipper',
    label: '北斗七星',
    hint: 'おおぐま座のしっぽにあるひしゃくの形。北の空にあり、季節によって向きが変わります。',
    parts: [{ name: '北斗七星', lines: [DIPPER] }],
  },
  {
    id: 'polaris',
    label: '北極星',
    hint: '北斗七星のひしゃくの先の2つの星を約5倍のばす線と、カシオペヤ座のWのまんなかの星から出す線が出会う星。ほぼ真北にあり、ほとんど動きません。',
    parts: [
      { name: '北斗七星', lines: [DIPPER] },
      { name: 'カシオペヤ座', lines: [CASS] },
    ],
    guides: [[MERAK, DUBHE, POLARIS], [CASS_CENTER, POLARIS]],
    extraStars: [POLARIS],
  },
  {
    id: 'cassiopeia',
    label: 'カシオペヤ座',
    hint: 'Wの形をした星座。北極星をはさんで、北斗七星と反対側にあります。',
    parts: [{ name: 'カシオペヤ座', lines: [CASS] }],
  },
  {
    id: 'orion',
    label: 'オリオン座',
    hint: '冬の南の空に見える星座。まんなかに3つ並んだ星が目印です。',
    parts: [{ name: 'オリオン座', lines: linesOf('Ori') }],
  },
  {
    id: 'cygnus',
    label: '白鳥座',
    hint: '夏の空の星座。十字の形で、天の川の上を飛んでいるように見えます。',
    parts: [{ name: '白鳥座', lines: linesOf('Cyg') }],
  },
];

export const focusById = (id) => FOCUSES.find((f) => f.id === id);

/** その星座で目立たせる星の位置 [[赤経, 赤緯], ...]（重なりなし） */
export function focusPoints(f) {
  const seen = new Map();
  const add = (p) => seen.set(p.join(','), p);
  for (const part of f.parts ?? []) for (const line of part.lines) line.forEach(add);
  (f.extraStars ?? []).forEach(add);
  return [...seen.values()];
}

/** その星座の中心の向き [赤経, 赤緯]（度）。北極星は北極星そのもの */
export function focusCenter(f) {
  if (f.id === 'polaris') return POLARIS;
  const pts = focusPoints(f);
  let x = 0, y = 0, z = 0;
  for (const [ra, dec] of pts) {
    const a = (ra * Math.PI) / 180, d = (dec * Math.PI) / 180;
    x += Math.cos(d) * Math.cos(a);
    y += Math.cos(d) * Math.sin(a);
    z += Math.sin(d);
  }
  const ra = (Math.atan2(y, x) * 180) / Math.PI;
  return [(ra + 360) % 360, (Math.atan2(z, Math.hypot(x, y)) * 180) / Math.PI];
}
