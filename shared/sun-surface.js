// 太陽の表面（光球）の見た目。太陽のアプリで共通に使う。
import * as THREE from 'three';

// 粒のような模様（粒状斑）がある、オレンジ色の表面の絵を作る
export function makeSunTexture(w = 1024, h = 512, seed = 7) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const g = c.getContext('2d');
  const grad = g.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0, '#ffa62b'); grad.addColorStop(0.5, '#ffb843'); grad.addColorStop(1, '#ffa62b');
  g.fillStyle = grad; g.fillRect(0, 0, w, h);
  let s = seed;
  const rnd = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
  for (let i = 0; i < 14000; i++) {
    const x = rnd() * w, y = rnd() * h, r = 2 + rnd() * 5;
    g.fillStyle = rnd() < 0.5 ? 'rgba(255,225,140,0.10)' : 'rgba(205,95,15,0.10)';
    for (const dx of [0, -w, w]) { g.beginPath(); g.arc(x + dx, y, r, 0, 7); g.fill(); }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  return tex;
}

// 縁が少し暗く見える（周縁減光）太陽の球
// clippingPlanes を渡すと、その面で切り取れる（太陽の内部を見せるときに使う）
export function makeSunSphere(radius = 1, { clippingPlanes = null } = {}) {
  const mat = new THREE.ShaderMaterial({
    uniforms: { map: { value: makeSunTexture() } },
    vertexShader: `
      #include <clipping_planes_pars_vertex>
      varying vec2 vUv; varying vec3 vN;
      void main() { vUv = uv; vN = normalize(normalMatrix * normal);
        vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
        #include <clipping_planes_vertex>
        gl_Position = projectionMatrix * mvPosition; }`,
    fragmentShader: `
      #include <clipping_planes_pars_fragment>
      uniform sampler2D map; varying vec2 vUv; varying vec3 vN;
      void main() {
        #include <clipping_planes_fragment>
        float mu = clamp(vN.z, 0.0, 1.0);
        float ld = 1.0 - 0.62 * (1.0 - mu);
        vec3 c = texture2D(map, vUv).rgb * ld;
        gl_FragColor = vec4(c, 1.0);
      }`,
  });
  if (clippingPlanes) {
    mat.clipping = true;
    mat.clippingPlanes = clippingPlanes;
    mat.clipIntersection = true;
  }
  return new THREE.Mesh(new THREE.SphereGeometry(radius, 96, 64), mat);
}

// 画面に重ねる文字を、3D の位置に合わせて動かす
export function placeTag(el, camera, world, W, H, mirror = false) {
  const v = world.clone().project(camera);
  let x = (v.x * 0.5 + 0.5) * W;
  if (mirror) x = W - x;
  const y = (-v.y * 0.5 + 0.5) * H;
  el.style.left = x + 'px';
  el.style.top = y + 'px';
  return v.z < 1;
}
