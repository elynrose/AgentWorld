import { useMemo } from 'react';
import * as THREE from 'three';
import { rnd } from './layout';

/** Sky with soft cloud, and a hazy city beyond the glass. */
const LOOK = {
  day: { top: '#2f6db3', low: '#d5e4f0', cloud: '#ffffff', amount: 0.85, city: ['#a9b8c8', '#8d9fb2', '#6f8397'], lit: 0 },
  evening: { top: '#3b4a7c', low: '#eebb95', cloud: '#b98d96', amount: 0.42, city: ['#a77f86', '#7f6679', '#5c5169'], lit: 0.35 },
  night: { top: '#050914', low: '#1d2942', cloud: '#22304b', amount: 0.5, city: ['#18223a', '#121a2d', '#0d1424'], lit: 0.8 },
} as const;
export function Sky({ lighting }: { lighting: keyof typeof LOOK }) {
  const g = useMemo(() => {
    const k = LOOK[lighting], root = new THREE.Group(), c = (s: string) => new THREE.Color(s);
    const m = new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, fog: false, uniforms: { a: { value: c(k.top) }, b: { value: c(k.low) }, d: { value: c(k.cloud) }, n: { value: k.amount } }, vertexShader: 'varying vec3 v; void main(){ v = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      fragmentShader: `varying vec3 v; uniform vec3 a, b, d; uniform float n; float h(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5); } float ns(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(h(i), h(i + vec2(1., 0.)), f.x), mix(h(i + vec2(0., 1.)), h(i + 1.), f.x), f.y); }
        void main(){ vec3 r = normalize(v); float y = max(r.y, 0.); vec3 c = mix(b, a, pow(y, .55)); vec2 p = r.xz / (y + .16) * 1.25; float f = 0., w = .5; for (int i = 0; i < 6; i++){ f += w * ns(p); p = p * 2.03 + 7.1; w *= .5; } float k = smoothstep(.46, .78, f) * smoothstep(.015, .2, y) * n; c = mix(c, d * (.86 + .16 * smoothstep(.5, .85, f)), k); gl_FragColor = vec4(c, 1.); }` });
    const dome = new THREE.Mesh(new THREE.SphereGeometry(400, 40, 20), m); dome.renderOrder = -10; root.add(dome);
    // Three depths of skyline drawn on curved panels, each hazier than the last.
    const r = rnd(808);
    k.city.forEach((col, layer) => {
      const R = 330 - layer * 55, H = [58, 44, 20][layer]!, cv = document.createElement('canvas'); cv.width = 4096; cv.height = 256; const q = cv.getContext('2d')!, px = 256 / H;
      let x = 0; const shade = q.createLinearGradient(0, 0, 0, 256); shade.addColorStop(0, col); shade.addColorStop(1, k.low);
      if (layer < 2) while (x < 4096) { // towers with a lit and a shaded face, floor lines, and roof plant
        const u = 4096 / (2 * Math.PI * R), w = (9 + r() * 20) * u, h = (0.16 + Math.pow(r(), 2.4) * 0.8) * H * px, y0 = 256 - h, split = w * (0.55 + r() * 0.3), tone = c(col).multiplyScalar(0.9 + r() * 0.22), side = tone.clone().multiplyScalar(0.8), glassy = r() < 0.5; q.globalAlpha = 1;
        q.fillStyle = `#${tone.getHexString()}`; q.fillRect(x, y0, split, h); q.fillStyle = `#${side.getHexString()}`; q.fillRect(x + split, y0, w - split, h); q.fillRect(x + w * 0.3, y0 - 4, w * 0.3, 4);
        const fl = Math.max(2.2, px * 3.7), bay = glassy ? 1.6 : 3; for (let yy = y0 + 2; yy < 256; yy += fl) for (let xx = x + 1; xx < x + w - 1; xx += bay) { const on = k.lit && r() < k.lit * 0.5; q.fillStyle = on ? '#ffdca0' : glassy ? '#dfeaf4' : '#33404f'; q.globalAlpha = on ? 0.85 : glassy ? 0.1 + r() * 0.16 : 0.2 + r() * 0.12; q.fillRect(xx, yy, bay * 0.62, fl * 0.55); }
        q.globalAlpha = 1; x += w + (r() < 0.4 ? 0 : r() * 12); }
      else { // A belt of woodland: thousands of small leaf clumps, light on top and dark underneath, softened by haze
        const base = c(lighting === 'day' ? '#5b6f49' : lighting === 'evening' ? '#4a4742' : '#0a1015'), low = c(k.low); const crowns = Array.from({ length: 420 }, () => [r() * 4096, 0.3 + r() * 0.36, 12 + r() * 22] as const);
        for (const [X, hh, s] of crowns) for (let j = 0; j < 90; j++) { const a = r() * 6.28, d = Math.sqrt(r()), px2 = X + Math.cos(a) * d * s, py = 256 * (1 - hh) + s * 0.9 + Math.sin(a) * d * s * 1.1, up = 0.5 - (Math.sin(a) * d) / 2; const cc = base.clone().multiplyScalar(0.62 + up * 0.62 + r() * 0.16).lerp(low, 0.34); q.fillStyle = `#${cc.getHexString()}`; q.beginPath(); q.arc(px2, py, 1 + r() * 2.2, 0, 7); q.fill(); }
        const cc = base.clone().multiplyScalar(0.7).lerp(low, 0.36); q.fillStyle = `#${cc.getHexString()}`; for (const [X, hh, s] of crowns) q.fillRect(X - s * 0.7, 256 * (1 - hh) + s * 1.5, s * 1.4, 256); }
      const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; const mesh = new THREE.Mesh(new THREE.CylinderGeometry(R, R, H, 96, 1, true), new THREE.MeshBasicMaterial({ map: t, alphaTest: 0.5, side: THREE.BackSide, fog: false, depthWrite: false })); mesh.position.y = H / 2 - 1.5; mesh.renderOrder = -9 + layer; root.add(mesh);
    });
    return root;
  }, [lighting]);
  return <primitive object={g} />;
}
