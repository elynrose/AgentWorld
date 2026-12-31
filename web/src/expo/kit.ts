import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import './light';

const loader = new THREE.TextureLoader(), cache = new Map<string, THREE.Texture>();
export function surface(name: string, srgb = false, repeat = 1): THREE.Texture {
  const k = `${name}|${repeat}`; let t = cache.get(k);
  if (!t) { t = loader.load(`/tex/${name}.webp`); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.setScalar(repeat); t.anisotropy = 8; if (srgb) t.colorSpace = THREE.SRGBColorSpace; cache.set(k, t); }
  return t;
}
const std = (p: THREE.MeshStandardMaterialParameters) => new THREE.MeshStandardMaterial({ vertexColors: true, ...p });
/** UVs are in metres, so `repeat` is 1 / tile size. */
export const MATS = {
  paint: std({ roughness: 0.62, normalMap: surface('wall-n', false, 0.8), normalScale: new THREE.Vector2(0.25, 0.25) }),
  satin: std({ roughness: 0.34 }),
  gloss: std({ roughness: 0.12 }),
  metal: std({ roughness: 0.34, metalness: 0.92 }),
  dark: std({ roughness: 0.48, metalness: 0.35 }),
  fabric: std({ roughness: 0.96, map: surface('carpet', true, 1.6), normalMap: surface('carpet-n', false, 1.6) }),
  drape: std({ roughness: 1, envMapIntensity: 0.5, side: THREE.DoubleSide }),
  carpet: std({ roughness: 0.97, map: surface('carpet', true, 0.667), normalMap: surface('carpet-n', false, 0.667), normalScale: new THREE.Vector2(0.7, 0.7) }),
  oak: std({ roughnessMap: surface('oak-r', false, 0.417), roughness: 1, map: surface('oak', true, 0.417), normalMap: surface('oak-n', false, 0.417) }),
  walnut: std({ roughnessMap: surface('walnut-r', false, 0.417), roughness: 0.95, map: surface('walnut', true, 0.417), normalMap: surface('walnut-n', false, 0.417) }),
  stone: std({ roughnessMap: surface('stone-r', false, 0.2083), roughness: 1, map: surface('stone', true, 0.2083), normalMap: surface('stone-n', false, 0.2083) }),
  concrete: std({ roughnessMap: surface('concrete-r', false, 0.3), roughness: 1, map: surface('concrete', true, 0.3) }),
  glass: new THREE.MeshPhysicalMaterial({ color: '#c9dde2', roughness: 0.04, metalness: 0, transparent: true, opacity: 0.16, depthWrite: false, envMapIntensity: 1.6 }),
  glow: new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: true }),
} satisfies Record<string, THREE.Material>;
export type Mat = keyof typeof MATS;

function metricUV(g: THREE.BufferGeometry) {
  const p = g.attributes.position!, n = g.attributes.normal!, uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i), ax = Math.abs(n.getX(i)), ay = Math.abs(n.getY(i)), az = Math.abs(n.getZ(i));
    if (ay >= ax && ay >= az) uv.set([x, -z], i * 2); else if (az >= ax) uv.set([x, y], i * 2); else uv.set([z, y], i * 2);
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
}
type P3 = [number, number, number];
export interface Opt { rot?: P3; r?: number; glow?: number; /** Texture offset in metres, so repeated boards do not share one grain. */ uv?: [number, number] }
/** Collects simple shapes and merges them into one mesh per material. Colours live in the vertices. */
export class Kit {
  private parts = new Map<Mat, THREE.BufferGeometry[]>();
  private frame = new THREE.Matrix4();
  at(x: number, y: number, z: number, ry = 0): this { this.frame.makeRotationY(ry).setPosition(x, y, z); return this; }
  add(mat: Mat, geo: THREE.BufferGeometry, pos: P3, color: string, o: Opt = {}, keepUV = false): this {
    let g = geo.index ? geo.toNonIndexed() : geo;
    if (!keepUV) metricUV(g);
    if (o.uv) { const q = g.attributes.uv!; for (let i = 0; i < q.count; i++) q.setXY(i, q.getX(i) + o.uv[0], q.getY(i) + o.uv[1]); }
    for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k);
    const m = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(...(o.rot ?? [0, 0, 0]))).setPosition(...pos).premultiply(this.frame);
    g = g.applyMatrix4(m);
    const c = new THREE.Color(color).multiplyScalar(o.glow ?? 1), n = g.attributes.position!.count, col = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) col.set([c.r, c.g, c.b], i * 3);
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    if (!this.parts.has(mat)) this.parts.set(mat, []);
    this.parts.get(mat)!.push(g); return this;
  }
  /** Boxes over a few centimetres get a small bevel, because real edges always catch some light. */
  box(mat: Mat, s: P3, pos: P3, color: string, o: Opt = {}): this {
    const r = Math.min(o.r ?? 0.008, Math.min(...s) * 0.45);
    return this.add(mat, r > 0.002 ? new RoundedBoxGeometry(s[0], s[1], s[2], 1, r) : new THREE.BoxGeometry(...s), pos, color, o);
  }
  cyl(mat: Mat, r0: number, r1: number, h: number, pos: P3, color: string, o: Opt & { seg?: number; open?: boolean } = {}): this { return this.add(mat, new THREE.CylinderGeometry(r1, r0, h, o.seg ?? 24, 1, o.open ?? false), pos, color, o); }
  tube(mat: Mat, pts: P3[], r: number, color: string, seg = 8): this { return this.add(mat, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p)), false, 'catmullrom', 0.2), pts.length * 6, r, seg), [0, 0, 0], color); }
  bar(mat: Mat, a: P3, b: P3, r: number, color: string, seg = 8): this {
    const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), d = B.clone().sub(A), g = new THREE.CylinderGeometry(r, r, d.length(), seg);
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.clone().normalize())); const c = A.add(B).multiplyScalar(0.5); return this.add(mat, g, [c.x, c.y, c.z], color);
  }
  plane(mat: Mat, w: number, h: number, pos: P3, color: string, o: Opt = {}): this { return this.add(mat, new THREE.PlaneGeometry(w, h), pos, color, o); }
  /** Square aluminium truss: four chords with diagonal lacing. */
  truss(a: P3, b: P3, size = 0.26, color = '#c9cdd3'): this {
    const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), d = B.clone().sub(A), L = d.length(), dir = d.clone().normalize(), up = Math.abs(dir.y) > 0.9 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0), s = new THREE.Vector3().crossVectors(dir, up).normalize(), t = new THREE.Vector3().crossVectors(s, dir).normalize(), h = size / 2;
    const at = (l: number, i: number, j: number): P3 => { const v = A.clone().addScaledVector(dir, l).addScaledVector(s, i * h).addScaledVector(t, j * h); return [v.x, v.y, v.z]; };
    for (const [i, j] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) this.bar('metal', at(0, i, j), at(L, i, j), 0.022, color, 7);
    const n = Math.max(1, Math.round(L / (size * 1.35)));
    for (let k = 0; k < n; k++) { const l0 = (k * L) / n, l1 = ((k + 1) * L) / n, f = k % 2 ? -1 : 1; for (const [i, j, i2, j2] of [[-1, -1, 1, -1], [1, 1, -1, 1], [-1, 1, -1, -1], [1, -1, 1, 1]] as const) this.bar('metal', f > 0 ? at(l0, i, j) : at(l0, i2, j2), f > 0 ? at(l1, i2, j2) : at(l1, i, j), 0.009, color, 5); }
    return this;
  }
  build(opts: { cast?: boolean; receive?: boolean } = {}): THREE.Group {
    const out = new THREE.Group();
    for (const [mat, list] of this.parts) {
      const g = mergeGeometries(list)!; g.computeBoundingSphere();
      const m = new THREE.Mesh(g, MATS[mat]); m.castShadow = opts.cast !== false && mat !== 'glass' && mat !== 'glow'; m.receiveShadow = opts.receive !== false && mat !== 'glow'; if (mat === 'glass') m.renderOrder = 5; out.add(m);
    }
    this.parts.clear(); return out;
  }
}
export function disposeGroup(g: THREE.Object3D): void { g.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) m.geometry.dispose(); }); }
