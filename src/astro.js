// 天文計算（画面とは無関係の純粋な関数だけを置く。tests/ でテストする）
//
// 時刻はすべて「UTCのミリ秒（Date.getTime() の値）」で受け渡す。
// 角度は特にことわりがなければ「度」。
//
// 座標系
//   赤道座標  : 赤経 ra（度, 0〜360）, 赤緯 dec（度）。J2000.0 を基準にする（歳差は無視）
//   地平座標  : 高度 alt（度）, 方位 az（度, 北=0 → 東=90 → 南=180 → 西=270）
//   画面の座標: x=東, y=天頂, z=南（北は -z）。天球の半径は呼び出し側で掛ける

export const DEG = Math.PI / 180;
export const DAY_MS = 86400000;

const sin = (d) => Math.sin(d * DEG);
const cos = (d) => Math.cos(d * DEG);
export const norm360 = (d) => ((d % 360) + 360) % 360;

/** ユリウス日 */
export function julianDay(ms) {
  return ms / DAY_MS + 2440587.5;
}

/** J2000.0（2000年1月1日12時 TT）からの日数 */
export function daysSinceJ2000(ms) {
  return julianDay(ms) - 2451545.0;
}

/** グリニッジ平均恒星時（度） */
export function gmstDeg(ms) {
  return norm360(280.46061837 + 360.98564736629 * daysSinceJ2000(ms));
}

/** 地方恒星時（度）。経度は東経を正 */
export function lstDeg(ms, lonDeg) {
  return norm360(gmstDeg(ms) + lonDeg);
}

/** 黄道傾斜角（度） */
export function obliquityDeg(ms) {
  return 23.439 - 0.0000004 * daysSinceJ2000(ms);
}

/** 黄道座標 → 赤道座標 */
export function eclipticToEquatorial(lonDeg, latDeg, epsDeg) {
  const x = cos(latDeg) * cos(lonDeg);
  const y = cos(latDeg) * sin(lonDeg) * cos(epsDeg) - sin(latDeg) * sin(epsDeg);
  const z = cos(latDeg) * sin(lonDeg) * sin(epsDeg) + sin(latDeg) * cos(epsDeg);
  return { ra: norm360(Math.atan2(y, x) / DEG), dec: Math.asin(z) / DEG };
}

/**
 * 太陽の位置（精度 0.01°程度の簡略式。Astronomical Almanac の低精度式）
 * @returns {{lon:number, ra:number, dec:number, distAU:number}} lon は黄経
 */
export function sunPosition(ms) {
  const n = daysSinceJ2000(ms);
  const L = norm360(280.46 + 0.9856474 * n);
  const g = norm360(357.528 + 0.9856003 * n);
  const lon = norm360(L + 1.915 * sin(g) + 0.02 * sin(2 * g));
  const distAU = 1.00014 - 0.01671 * cos(g) - 0.00014 * cos(2 * g);
  const { ra, dec } = eclipticToEquatorial(lon, 0, obliquityDeg(ms));
  return { lon, ra, dec, distAU };
}

/** 赤道座標 → 地平座標 */
export function equatorialToHorizontal(raDeg, decDeg, latDeg, lstDegValue) {
  const H = lstDegValue - raDeg; // 時角（西回りが正）
  const sinAlt = sin(latDeg) * sin(decDeg) + cos(latDeg) * cos(decDeg) * cos(H);
  const alt = Math.asin(Math.max(-1, Math.min(1, sinAlt))) / DEG;
  const az = norm360(
    Math.atan2(-cos(decDeg) * sin(H), sin(decDeg) * cos(latDeg) - cos(decDeg) * cos(H) * sin(latDeg)) / DEG,
  );
  return { alt, az };
}

/** 赤道座標の単位ベクトル（x=春分点, z=天の北極） */
export function equatorialVector(raDeg, decDeg) {
  return [cos(decDeg) * cos(raDeg), cos(decDeg) * sin(raDeg), sin(decDeg)];
}

/** 地平座標 → 画面座標の単位ベクトル（x=東, y=天頂, z=南） */
export function horizontalVector(altDeg, azDeg) {
  return [cos(altDeg) * sin(azDeg), sin(altDeg), -cos(altDeg) * cos(azDeg)];
}

/**
 * 赤道座標の単位ベクトルを、画面座標（x=東, y=天頂, z=南）へ回す行列の3本の列。
 * 天球全体をこの行列で回せば、日周運動・緯度の変化がそのまま表せる。
 * @returns {[number[],number[],number[]]} 赤道座標の x軸, y軸, z軸（天の北極）が画面のどこを向くか
 */
export function equatorialToSceneBasis(latDeg, lstDegValue) {
  const P = [0, sin(latDeg), -cos(latDeg)]; // 天の北極（北の空、高度=緯度）
  const M = [0, cos(latDeg), sin(latDeg)]; // 天の赤道と子午線の交点（南の空）
  const W = [-1, 0, 0]; // 西
  const cL = cos(lstDegValue);
  const sL = sin(lstDegValue);
  const ax = [cL * M[0] + sL * W[0], cL * M[1] + sL * W[1], cL * M[2] + sL * W[2]];
  const ay = [sL * M[0] - cL * W[0], sL * M[1] - cL * W[1], sL * M[2] - cL * W[2]];
  return [ax, ay, P];
}

/** 16方位の名前 */
const DIR16 = ['北', '北北東', '北東', '東北東', '東', '東南東', '南東', '南南東', '南', '南南西', '南西', '西南西', '西', '西北西', '北西', '北北西'];
export function directionName(azDeg) {
  return DIR16[Math.round(norm360(azDeg) / 22.5) % 16];
}

/**
 * その日（地方時の0時〜24時）の太陽の出入りと南中を、1分きざみで調べる。
 * 日の出・日の入りは、暦と同じく「太陽の上の縁が地平線に接する」（中心高度 -0.833°）で判定。
 * @param {number} localMidnightMs その日の地方時0時（UTCミリ秒）
 * @returns {{rise:number|null, set:number|null, transit:number, transitAlt:number,
 *            alwaysUp:boolean, alwaysDown:boolean}}
 */
export function sunDayEvents(localMidnightMs, latDeg, lonDeg) {
  const H0 = -0.833;
  const altAt = (ms) => {
    const s = sunPosition(ms);
    return equatorialToHorizontal(s.ra, s.dec, latDeg, lstDeg(ms, lonDeg)).alt;
  };
  const STEP = 60000;
  let rise = null;
  let set = null;
  let transit = localMidnightMs;
  let transitAlt = -Infinity;
  let prev = altAt(localMidnightMs);
  let anyUp = prev > H0;
  let anyDown = prev <= H0;
  for (let ms = localMidnightMs + STEP; ms <= localMidnightMs + DAY_MS; ms += STEP) {
    const a = altAt(ms);
    if (prev <= H0 && a > H0 && rise === null) rise = ms - STEP * ((a - H0) / (a - prev));
    if (prev > H0 && a <= H0 && set === null) set = ms - STEP * ((H0 - a) / (prev - a));
    if (a > transitAlt) {
      transitAlt = a;
      transit = ms;
    }
    if (a > H0) anyUp = true;
    else anyDown = true;
    prev = a;
  }
  return { rise, set, transit, transitAlt, alwaysUp: !anyDown, alwaysDown: !anyUp };
}
