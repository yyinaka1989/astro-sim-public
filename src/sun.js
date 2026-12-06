// 太陽の自転と黒点の計算（画面と切り離した関数）
//
// 向きの決まり：黒点の経度 θ は、太陽の「真ん中」を 0 とし、西（地球から見て右）へ増える。
// 地球から見ると、黒点は東（左）から西（右）へ動く。

export const DEG = Math.PI / 180;

// 太陽の自転軸の傾き（地球から見て、北極が手前に傾く角度）。1年のうち平均的な値の目安。
export const AXIS_TILT_DEG = 7.25;

// 恒星に対する自転の速さ（度/日）。緯度 φ で変わる（差動自転）。
// 出典: Snodgrass & Ulrich (1990) の式の係数を丸めたもの  ω = 14.713 − 2.396 sin²φ − 1.787 sin⁴φ
export function siderealRate(latDeg) {
  const s2 = Math.sin(latDeg * DEG) ** 2;
  return 14.713 - 2.396 * s2 - 1.787 * s2 * s2;
}

// 地球から見た自転の速さ（度/日）。地球が太陽のまわりを公転する分（約0.9856度/日）だけ遅く見える。
export const EARTH_ORBIT_RATE = 0.9856;
export function synodicRate(latDeg) {
  return siderealRate(latDeg) - EARTH_ORBIT_RATE;
}

// 地球から見て、緯度 latDeg の黒点が1周するのにかかる日数
export function synodicPeriodDays(latDeg) {
  return 360 / synodicRate(latDeg);
}

// day 日たったときの黒点の経度（度）。-180〜180 にそろえる
export function spotLongitude(theta0Deg, latDeg, day) {
  let t = theta0Deg + synodicRate(latDeg) * day;
  t = ((t + 180) % 360 + 360) % 360 - 180;
  return t;
}

// 黒点を、地球から見た円盤の上の点にする。
//   x: 右（西）が +、y: 上（北）が +、どちらも太陽の半径を 1 とした値
//   mu: 円盤の中心からの「正面度」。1 で真ん中、0 で縁。見える（手前側）のは mu > 0
export function projectSpot(latDeg, thetaDeg, tiltDeg = AXIS_TILT_DEG) {
  const phi = latDeg * DEG;
  const th = thetaDeg * DEG;
  const b = tiltDeg * DEG;
  const x = Math.sin(th) * Math.cos(phi);
  const y0 = Math.sin(phi);
  const z0 = Math.cos(th) * Math.cos(phi);
  const y = y0 * Math.cos(b) - z0 * Math.sin(b);
  const z = y0 * Math.sin(b) + z0 * Math.cos(b);
  return { x, y, mu: z, visible: z > 0 };
}

// 授業用の黒点の配置（実際の太陽の黒点ではない）。緯度・0日めの経度・大きさ（太陽の半径を1として）
export const SPOTS = [
  { id: 'A', lat: 15, theta0: -62, size: 0.07, group: 'A' },
  { id: 'A2', lat: 13, theta0: -55, size: 0.035, group: 'A' },
  { id: 'A3', lat: 17.5, theta0: -69, size: 0.028, group: 'A' },
  { id: 'B', lat: -12, theta0: -22, size: 0.05, group: 'B' },
  { id: 'B2', lat: -10, theta0: -15, size: 0.025, group: 'B' },
  { id: 'C', lat: 24, theta0: 22, size: 0.04, group: 'C' },
  { id: 'D', lat: -26, theta0: 48, size: 0.035, group: 'D' },
  { id: 'E', lat: 7, theta0: -88, size: 0.03, group: 'E' },
  { id: 'F', lat: -18, theta0: 72, size: 0.03, group: 'F' },
];
