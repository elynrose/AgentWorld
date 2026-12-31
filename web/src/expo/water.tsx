import { useFrame } from '@react-three/fiber';
import { useMemo } from 'react';
import * as THREE from 'three';
import { FOUNTAIN } from '../../../shared/src/world';
import { rnd } from './layout';
import { Kit, surface } from './kit';
import { now } from './time';

/**
 * The plaza fountain: a low stone basin, twelve clear arcs that land on the pool, and a soft central bubbler.
 * Arcs are glassy ribbons rather than white particles, because that is what smooth-nozzle jets look like indoors.
 */
const R = 5.1, ARCS = 12, LEVEL = 0.46;
const time = { value: 0 }, uHeight = { value: 500 };
const land = Array.from({ length: ARCS }, (_, i) => { const a = (i / ARCS) * Math.PI * 2; return new THREE.Vector2(Math.cos(a) * 1.72, Math.sin(a) * 1.72); });
export function Water({ accent }: { accent: string }) {
  const stone = useMemo(() => {
    const k = new Kit(), ring = (r0: number, r1: number, y: number, h: number, mat: 'stone' | 'concrete' | 'dark', c: string) => { const s = new THREE.Shape(); s.absarc(0, 0, r1, 0, Math.PI * 2, false); const q = new THREE.Path(); q.absarc(0, 0, r0, 0, Math.PI * 2, true); s.holes.push(q); k.add(mat, new THREE.ExtrudeGeometry(s, { depth: h, bevelEnabled: true, bevelSize: 0.02, bevelThickness: 0.02, bevelSegments: 2, curveSegments: 72 }), [0, y, 0], c, { rot: [-Math.PI / 2, 0, 0] }); };
    ring(R, R + 0.62, 0.02, 0.5, 'stone', '#e9e2d6'); ring(R + 0.62, R + 0.66, 0.0, 0.07, 'dark', '#2a2c30'); k.cyl('stone', R, R, 0.04, [0, 0.05, 0], '#a9b9b4', { seg: 72 });
    k.cyl('stone', 0.3, 0.26, 0.3, [0, 0.2, 0], '#cfcabd', { seg: 40 }); k.cyl('metal', 0.09, 0.09, 0.06, [0, LEVEL - 0.03, 0], '#c2c7ce', { seg: 24 }); k.add('metal', new THREE.TorusGeometry(4.55, 0.028, 8, 90), [0, LEVEL - 0.09, 0], '#8f959c', { rot: [Math.PI / 2, 0, 0] });
    k.add('gloss', new THREE.CylinderGeometry(R - 0.018, R - 0.018, 0.07, 96, 1, true), [0, LEVEL + 0.02, 0], '#6f675b'); // wet line for (let i = 0; i < ARCS; i++) { const a = (i / ARCS) * Math.PI * 2; k.cyl('metal', 0.045, 0.03, 0.16, [Math.cos(a) * 4.55, LEVEL + 0.02, Math.sin(a) * 4.55], '#c2c7ce', { seg: 16, rot: [Math.sin(a) * -0.5, 0, Math.cos(a) * 0.5] }); k.cyl('metal', 0.08, 0.08, 0.02, [Math.cos(a) * 4.1, 0.08, Math.sin(a) * 4.1], '#9aa0a6', { seg: 20 }); k.cyl('glow', 0.045, 0.045, 0.024, [Math.cos(a) * 4.1, 0.082, Math.sin(a) * 4.1], '#fff1d6', { seg: 16, glow: 1.5 }); }
    const g = k.build(); g.traverse((o) => { o.castShadow = true; }); return g;
  }, []);
  const pool = useMemo(() => {
    const m = new THREE.MeshPhysicalMaterial({ color: '#174044', roughness: 0.05, metalness: 0, transparent: true, opacity: 0.7, envMapIntensity: 1.5, normalMap: surface('water-n'), clearcoat: 0 });
    m.onBeforeCompile = (s, r) => {
      THREE.MeshStandardMaterial.prototype.onBeforeCompile.call(m, s, r); s.uniforms.uT = time; s.uniforms.uL = { value: land }; s.uniforms.uA = { value: new THREE.Color(accent) };
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vP;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvP = position.xy;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec2 vP; uniform float uT; uniform vec2 uL[${ARCS}]; uniform vec3 uA;
        // Ripple height from every landing point plus the bubbler: summed, damped rings.
        float hgt(vec2 p){ float h = 0.; for (int i = 0; i < ${ARCS}; i++){ float d = length(p - uL[i]); h += sin(d * 17. - uT * 9. + float(i) * 1.7) * exp(-d * 1.55) * .55; } float c = length(p); h += sin(c * 11. - uT * 7.) * exp(-abs(c - .5) * 1.1) * .8; return h; }`)
        .replace('#include <normal_fragment_maps>', `vec2 e = vec2(.03, 0.); float h0 = hgt(vP); vec2 gr = vec2(hgt(vP + e.xy) - h0, hgt(vP + e.yx) - h0) / e.x * .007;
          vec3 n1 = texture2D(normalMap, vP * .23 + vec2(uT * .012, uT * .017)).xyz * 2. - 1., n2 = texture2D(normalMap, vP * .41 - vec2(uT * .016, uT * .009)).xyz * 2. - 1.;
          vec2 tilt = gr + (n1.xy + n2.xy) * .07; vec3 wn = normalize(vec3(-tilt.x, 1., tilt.y)); normal = normalize((viewMatrix * vec4(wn, 0.)).xyz);`)
        .replace('#include <color_fragment>', `#include <color_fragment>
          float rim = smoothstep(${(R - 1.1).toFixed(2)}, ${R.toFixed(2)}, length(vP)); float foam = 0.; for (int i = 0; i < ${ARCS}; i++){ float d = length(vP - uL[i]); vec2 o = vP - uL[i]; float s1 = float(i) * 3.7, br = texture2D(normalMap, o * .9 + vec2(s1, uT * .35)).x * .6 + texture2D(normalMap, o * 2.1 - vec2(uT * .5, s1)).y * .4; foam += smoothstep(.30, .02, d * (.62 + br * .9)) * (.55 + .5 * br); } float cd = length(vP); foam += smoothstep(.6, .05, cd * (.7 + .7 * texture2D(normalMap, vP * 1.1 + vec2(0., uT * .4)).x)) * .9; foam = clamp(foam, 0., 1.);
          // Caustics: bright where two moving wave fields line up, soft and cell-shaped rather than drawn lines
          vec3 c1 = texture2D(normalMap, vP * .16 + vec2(uT * .013, -uT * .010)).xyz * 2. - 1., c2 = texture2D(normalMap, vP * .19 + vec2(-uT * .011, uT * .012) + .37).xyz * 2. - 1.; float ca = pow(clamp(1. - 1.9 * length(c1.xy + c2.xy), 0., 1.), 3.) * (1. - .5 * rim);
          diffuseColor.rgb = mix(diffuseColor.rgb * (1. + .9 * rim), vec3(.50, .64, .60), ca * .38); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.86, .92, .94), foam * .72); diffuseColor.a = mix(mix(.66, .42, rim), 1., foam * .8);`)
        .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n totalEmissiveRadiance += uA * (.012 + .07 * exp(-pow((length(vP) - 4.1) * 1.4, 2.)));');
    };
    return m;
  }, [accent]);
  const arcs = useMemo(() => {
    const geos: THREE.BufferGeometry[] = [], P = 0.95, seg = 40;
    for (let i = 0; i < ARCS; i++) {
      const a = (i / ARCS) * Math.PI * 2, pts = Array.from({ length: seg + 1 }, (_, j) => { const t = j / seg, r = 4.5 - (4.5 - 1.72) * t, y = LEVEL + 0.1 + 4 * P * t * (1 - t) * 1.45 - 0.1 * t; return new THREE.Vector3(Math.cos(a) * r, y, Math.sin(a) * r); });
      const g = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), seg, 1, 10), p = g.attributes.position!, n = g.attributes.normal!, uv = g.attributes.uv!;
      for (let v = 0; v < p.count; v++) { const t = uv.getX(v), rad = 0.017 + 0.009 * t; p.setXYZ(v, p.getX(v) - n.getX(v) * (1 - rad), p.getY(v) - n.getY(v) * (1 - rad), p.getZ(v) - n.getZ(v) * (1 - rad)); uv.setY(v, uv.getY(v) + i); }
      geos.push(g);
    }
    const all = new THREE.Group(), m = new THREE.MeshPhysicalMaterial({ color: '#e8f5f8', roughness: 0.04, transparent: true, opacity: 0.6, depthWrite: false, envMapIntensity: 2.4, side: THREE.DoubleSide });
    m.onBeforeCompile = (s, r) => {
      THREE.MeshStandardMaterial.prototype.onBeforeCompile.call(m, s, r); s.uniforms.uT = time;
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform float uT; varying vec2 vW;').replace('#include <begin_vertex>', `#include <begin_vertex>
        vW = uv; float k = uv.x, id = floor(uv.y + .001); // the stream wobbles more, and starts to neck into beads, the further it has travelled
        float bead = sin(k * 95. - uT * 21. + id * 2.3) * .30 + sin(k * 41. - uT * 21. + id * 4.1) * .22; transformed += normal * .021 * bead * smoothstep(.25, 1., k); transformed += vec3(sin(uT * 2.3 + id * 1.3 + k * 5.), sin(uT * 2.9 + id * 2.1 + k * 4.), cos(uT * 2.1 + id * 1.9 + k * 5.)) * .018 * k * k;`);
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uT; varying vec2 vW;').replace('#include <opaque_fragment>', `float fr = pow(1. - abs(dot(normalize(vViewPosition), normal)), 2.); float st = .5 + .5 * sin(vW.x * 120. - uT * 23. + floor(vW.y) * 3.1); float n1 = fract(sin(dot(floor(vec2(vW.x * 90. - uT * 16., vW.y * 9.)), vec2(12.98, 78.2))) * 43758.5); float gap = smoothstep(.42, 1.05, vW.x) * step(.32 + .62 * (1. - vW.x), n1); diffuseColor.a = (mix(.10, .85, fr) + .16 * st * smoothstep(.45, 1., vW.x)) * (1. - .82 * gap); outgoingLight += vec3(.75, .88, .95) * (.10 + .22 * fr + .20 * st * smoothstep(.5, 1., vW.x));\n#include <opaque_fragment>`);
    };
    for (const g of geos) { const o = new THREE.Mesh(g, m); o.renderOrder = 7; all.add(o); }
    return all;
  }, []);
  const spray = useMemo(() => {
    // Ballistic droplets: a tall central plume, and a little splash wherever an arc lands. All motion is in the shader.
    const plume = 1300, each = 60, fall = 90, n = plume + ARCS * (each + fall), pos = new Float32Array(n * 3), vel = new Float32Array(n * 3), life = new Float32Array(n * 2), r = rnd(31);
    for (let i = 0; i < n; i++) {
      const a = r() * 6.283, k = ((i - plume) / each | 0) % ARCS;
      if (i >= plume + ARCS * each) { // droplets shed by each jet, travelling with it
        const q = (i - plume - ARCS * each) / fall | 0, A = (q / ARCS) * Math.PI * 2, t0 = 0.3 + r() * 0.35, T = 1.06, u = (4.5 - 1.72) / T, vy = 5.2; void vy; const r0 = 4.5 - (4.5 - 1.72) * t0, y0 = 0.1 + 4 * 0.95 * t0 * (1 - t0) * 1.45 - 0.1 * t0, slope = 4 * 0.95 * 1.45 * (1 - 2 * t0) / T, j = 0.05 + r() * 0.12; pos.set([Math.cos(A) * r0, y0, Math.sin(A) * r0], i * 3); vel.set([-Math.cos(A) * u + (r() - 0.5) * j, slope, -Math.sin(A) * u + (r() - 0.5) * j], i * 3); life.set([T * (1 - t0) * 0.97, r()], i * 2); continue; } if (i < plume) { const s = Math.pow(r(), 0.7) * 0.36, up = 2.5 + r() * 1.25 - s * 1.2; pos.set([Math.cos(a) * 0.05, 0.06, Math.sin(a) * 0.05], i * 3); vel.set([Math.cos(a) * s, up, Math.sin(a) * s], i * 3); life.set([(2 * up) / 9.81, r()], i * 2); }
      else { const s = 0.15 + r() * 0.45, up = 0.5 + r() * 0.9; pos.set([land[k]!.x, 0, -land[k]!.y], i * 3); vel.set([Math.cos(a) * s, up, Math.sin(a) * s], i * 3); life.set([(2 * up) / 9.81, r()], i * 2); }
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('vel', new THREE.BufferAttribute(vel, 3)); g.setAttribute('life', new THREE.BufferAttribute(life, 2)); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 4);
    const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { uT: time, uH: uHeight }, vertexShader: `attribute vec3 vel; attribute vec2 life; uniform float uT, uH; varying float vA; void main(){ float t = fract(uT / life.x + life.y) * life.x; vec3 p = position + vel * t; p.y -= 4.905 * t * t; vec4 q = modelViewMatrix * vec4(p, 1.); gl_Position = projectionMatrix * q; float s = (.010 + .012 * fract(life.y * 17.)) * (1. + .6 * t); float px = s * projectionMatrix[1][1] * uH / -q.z; gl_PointSize = max(px, 1.2); vA = min(1., px / 1.2) * (.55 + .45 * fract(life.y * 7.)) * smoothstep(0., .05, t); }`,
      fragmentShader: 'varying float vA; void main(){ float d = length(gl_PointCoord - .5) * 2.; float a = smoothstep(1., .25, d) * vA; if (a < .02) discard; gl_FragColor = vec4(vec3(.86, .93, .96) * (.78 + .3 * (1. - gl_PointCoord.y)), a * .72); }' });
    const o = new THREE.Points(g, m); o.position.y = LEVEL; o.renderOrder = 8; return o;
  }, []);
  useFrame(({ gl }) => { uHeight.value = gl.domElement.height * 0.5; time.value = (now() / 1000) % 600; });
  return <group position={[FOUNTAIN.x, 0, FOUNTAIN.z]}><primitive object={stone} /><mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, LEVEL, 0]} material={pool} receiveShadow renderOrder={4}><circleGeometry args={[R, 72]} /></mesh><primitive object={arcs} /><primitive object={spray} /></group>;
}
