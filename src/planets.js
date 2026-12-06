// 太陽系の惑星のデータと、位置の計算（教科書 表1・図9・図10、理科年表による）
// 軌道は円で近似する（中学校の学習用のモデル）。

export const AU_KM = 149597870.7;        // 1天文単位 [km]
export const LIGHT_KM_S = 299792.458;    // 光の速さ [km/s]
export const J2000_MS = Date.UTC(2000, 0, 1, 12); // 2000年1月1日12時(世界時)

// a: 軌道長半径[天文単位]（理科年表）  distText: 教科書の「太陽から約○km」
// L0: 2000年1月1日12時の平均黄経[度]  radius: 赤道半径（地球=1、図10）
// period: 公転周期[年]  rot: 自転周期[日]（負は逆向き）  tilt: 自転軸のかたむき[度]
// mass: 質量（地球=1）  density: 平均密度[g/cm³]  moons: 衛星の数（表1）
export const PLANETS = [
  { id: 'mercury', name: '水星', a: 0.3871, distText: '約6000万km', L0: 252.25, radius: 0.38, period: 0.24, rot: 58.65, tilt: 0.03, mass: 0.06, density: 5.43, moons: 0, type: '地球型惑星' },
  { id: 'venus', name: '金星', a: 0.7233, distText: '約1億1000万km', L0: 181.98, radius: 0.95, period: 0.62, rot: -243.02, tilt: 177.4, mass: 0.82, density: 5.24, moons: 0, type: '地球型惑星' },
  { id: 'earth', name: '地球', a: 1.0000, distText: '約1億5000万km', L0: 100.46, radius: 1.00, period: 1.00, rot: 1.00, tilt: 23.4, mass: 1.00, density: 5.51, moons: 1, type: '地球型惑星' },
  { id: 'mars', name: '火星', a: 1.5237, distText: '約2億3000万km', L0: 355.45, radius: 0.53, period: 1.88, rot: 1.03, tilt: 25.2, mass: 0.11, density: 3.93, moons: 2, type: '地球型惑星' },
  { id: 'jupiter', name: '木星', a: 5.2026, distText: '約7億8000万km', L0: 34.40, radius: 11.21, period: 11.86, rot: 0.41, tilt: 3.1, mass: 317.83, density: 1.33, moons: 79, type: '木星型惑星' },
  { id: 'saturn', name: '土星', a: 9.5549, distText: '約14億3000万km', L0: 49.94, radius: 9.45, period: 29.46, rot: 0.44, tilt: 26.7, mass: 95.16, density: 0.69, moons: 85, type: '木星型惑星' },
  { id: 'uranus', name: '天王星', a: 19.2184, distText: '約28億8000万km', L0: 313.23, radius: 4.01, period: 84.02, rot: -0.72, tilt: 97.8, mass: 14.54, density: 1.27, moons: 27, type: '木星型惑星' },
  { id: 'neptune', name: '海王星', a: 30.1104, distText: '約45億km', L0: 304.88, radius: 3.88, period: 164.77, rot: 0.67, tilt: 28.3, mass: 17.15, density: 1.64, moons: 14, type: '木星型惑星' },
];

export const SUN = { id: 'sun', name: '太陽', radius: 109, rot: 25.38, mass: 332946, density: 1.41 };

export const DAYS_PER_YEAR = 365.25;

/** 2000年1月1日12時からの日数 */
export function daysSinceJ2000(ms) {
  return (ms - J2000_MS) / 86400000;
}

/** 平均黄経[度]（0〜360） */
export function meanLongitude(p, days) {
  const L = p.L0 + (360 / (p.period * DAYS_PER_YEAR)) * days;
  return ((L % 360) + 360) % 360;
}

/** 太陽を中心にした、黄道面での位置 [天文単位]（円軌道） */
export function helioPosition(p, days) {
  const L = meanLongitude(p, days) * Math.PI / 180;
  return { x: p.a * Math.cos(L), y: p.a * Math.sin(L) };
}

/** 2つの天体のあいだの距離 [km]。'sun' は太陽 */
export function distanceKm(a, b, days) {
  const pa = a === 'sun' ? { x: 0, y: 0 } : helioPosition(a, days);
  const pb = b === 'sun' ? { x: 0, y: 0 } : helioPosition(b, days);
  return Math.hypot(pa.x - pb.x, pa.y - pb.y) * AU_KM;
}

/** 光がその距離を進むのにかかる時間 [分] */
export function lightMinutes(km) {
  return km / LIGHT_KM_S / 60;
}

/** km を「約○億○○○○万km」の形に */
export function formatKm(km) {
  const man = Math.round(km / 1e4 / 100) * 100; // 100万km単位で丸める（単位: 万km）
  const oku = Math.floor(man / 10000), rest = man % 10000;
  if (oku === 0) return `約${rest}万km`;
  return rest ? `約${oku}億${rest}万km` : `約${oku}億km`;
}

/** 分を「約○時間○分」「約○分」の形に */
export function formatMinutes(min) {
  if (min < 1) return `約${Math.round(min * 60)}秒`;
  if (min < 60) return `約${Math.round(min)}分`;
  const h = Math.floor(min / 60), m = Math.round(min % 60);
  return m ? `約${h}時間${m}分` : `約${h}時間`;
}
