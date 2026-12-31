import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/**
 * Realistic people. Microsoft Rocketbox avatars (MIT) with motion-captured clips, posed on the CPU and skinned on
 * the GPU. All poses for a frame go into one texture, so 150 people cost a few dozen draw calls.
 */
type Vec3 = [number, number, number];
interface Lod { geo: THREE.InstancedBufferGeometry; slots: THREE.InstancedBufferAttribute; groups: [part: string, start: number, count: number][] }
interface Avatar { key: string; hi: Lod; lo: Lod; restInv: Float32Array; pos: Float32Array; off: Float32Array; hip: number; male: boolean; meshes: { mesh: THREE.Mesh; lod: 'hi' | 'lo' }[] }
interface Clip { frames: number; fps: number; speed: number; hip: number; q: Int16Array; p: Float32Array }

export type Action = 'walk' | 'brisk' | 'idle' | 'look' | 'wait' | 'talk' | 'listen' | 'nod' | 'phone' | 'drink' | 'sit' | 'present' | 'clap';
const CLIPS: Record<Action, string[]> = {
  walk: ['walk_neutral_01', 'walk_neutral_02'], brisk: ['walk_fast_01'], idle: ['idle_neutral_01', 'idle_neutral_03'], look: ['idle_look_around_01'], wait: ['idle_waiting_01'],
  talk: ['gestic_talk_neutral_01', 'gestic_talk_neutral_03', 'gestic_talk_relaxed_01'], listen: ['gestic_listen_neutral_01'], nod: ['gestic_listen_accept_01'], phone: ['cell_phone_textmessage'], drink: ['drink_idle'],
  sit: ['sit_chair_idle_neutral_01', 'sit_chair_idle_neutral_02', 'sit_chair_breathe_01'], present: ['gestic_presentation_right_01', 'gestic_presentation_left_01'], clap: ['claphands_01'],
};
export interface Actor {
  model: string; x: number; y: number; z: number; heading: number; action: Action; variant: number;
  /** Ground speed in m/s. Walk clips play at exactly the rate that keeps feet planted. */
  speed: number;
  /** World point to turn the head towards. */
  gaze: { x: number; y: number; z: number } | null;
  hidden?: boolean; still?: boolean; /** Carries an event bag. */ tote?: boolean; /** Height relative to average. */ tall: number;
  // internal
  clip: string; time: number; prev: string; prevTime: number; mix: number; yaw: number; pitch: number; slot: number; phase: number; seen: boolean;
}
export const makeActor = (model: string, x: number, z: number, heading: number, action: Action = 'idle', variant = 0): Actor => ({
  model, x, y: 0, z, heading, action, variant, speed: 0, gaze: null, clip: '', time: Math.random() * 10, prev: '', prevTime: 0, mix: 1, yaw: 0, pitch: 0, slot: -1, phase: Math.random(), seen: true, tall: 0.97 + Math.random() * 0.065,
});

const MAX = 320;
/** Seated clips were captured sitting down, so their own rest height cannot be used to fit them to a body. */
const STAND: Record<string, number> = {};
let BONES: string[] = [], PARENT: number[] = [], clips: Record<string, Clip> = {};
const avatars = new Map<string, Avatar>(), loading = new Map<string, Promise<void>>();
let boneTex: THREE.DataTexture | null = null;
export const root = new THREE.Group();
root.name = 'people';

async function readBin(url: string) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Could not load ${url}`);
  const buf = await res.arrayBuffer(), n = new DataView(buf).getUint32(0, true), head = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, n)));
  const types = { float32: Float32Array, int8: Int8Array, uint8: Uint8Array, uint16: Uint16Array, uint32: Uint32Array, int16: Int16Array } as const;
  const get = (k: string) => { const [at, size, type] = head.arrays[k] as [number, number, keyof typeof types]; return new types[type](buf, 4 + n + at, size); };
  return { head, get };
}
let ready: Promise<void> | null = null;
export function loadClips(): Promise<void> {
  ready ??= readBin('/people/clips.bin').then(({ head, get }) => {
    BONES = head.bones; PARENT = head.parent;
    for (const g of ['m', 'f']) STAND[g] = head.clips[`${g}_walk_neutral_01`].hip;
    for (const [k, c] of Object.entries(head.clips as Record<string, Omit<Clip, 'q' | 'p'>>)) clips[k] = { ...c, hip: k.includes('_sit') ? STAND[k[0]!]! : c.hip, q: get(`${k}_q`) as Int16Array, p: get(`${k}_p`) as Float32Array };
    boneTex = new THREE.DataTexture(new Float32Array(BONES.length * 3 * MAX * 4), BONES.length * 3, MAX, THREE.RGBAFormat, THREE.FloatType);
    boneTex.needsUpdate = true;
  });
  return ready;
}

const SKIN = /* glsl */ `
attribute float aSlot; attribute vec4 aBone; attribute vec4 aWeight; uniform highp sampler2D boneTex;
mat4 boneAt(float b){ int x = int(b + .5) * 3, y = int(aSlot + .5); vec4 r0 = texelFetch(boneTex, ivec2(x, y), 0), r1 = texelFetch(boneTex, ivec2(x + 1, y), 0), r2 = texelFetch(boneTex, ivec2(x + 2, y), 0);
  return mat4(r0.x, r1.x, r2.x, 0., r0.y, r1.y, r2.y, 0., r0.z, r1.z, r2.z, 0., r0.w, r1.w, r2.w, 1.); }
// Weights are stored in 8 bits and poses are in world space, so they must be renormalised or vertices drift by centimetres.
mat4 poseMat(){ vec4 w = aWeight / (aWeight.x + aWeight.y + aWeight.z + aWeight.w); mat4 m = boneAt(aBone.x) * w.x; if (w.y > 0.) m += boneAt(aBone.y) * w.y; if (w.z > 0.) m += boneAt(aBone.z) * w.z; if (w.w > 0.) m += boneAt(aBone.w) * w.w; return m; }`;
function skinned<T extends THREE.Material>(m: T, matte = false): T {
  const base = m.onBeforeCompile;
  m.onBeforeCompile = (s, r) => {
    base.call(m, s, r);
    s.uniforms.boneTex = { value: boneTex };
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${SKIN}`)
      .replace('#include <beginnormal_vertex>', 'mat4 pm = poseMat(); vec3 objectNormal = normalize(mat3(pm) * normal);')
      .replace('#include <begin_vertex>', `${m.type === 'MeshDepthMaterial' ? 'mat4 pm = poseMat();' : ''} vec3 transformed = (pm * vec4(position, 1.)).xyz;`);
    // Hair and other very dark areas scatter light instead of mirroring it, or flat hair strips glint like plastic.
    if (m.type === 'MeshStandardMaterial') s.fragmentShader = s.fragmentShader.replace('#include <map_fragment>', '#include <map_fragment>\n diffuseColor.rgb = diffuseColor.rgb * .97 + vec3(.0135, .0125, .012); // no real cloth or hair is pure black');
    if (matte) s.fragmentShader = s.fragmentShader.replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\n { float sk = smoothstep(.03, .16, dot(diffuseColor.rgb, vec3(.3, .6, .1))); material.specularColor *= mix(.35, 1.1, sk); material.specularF90 *= mix(.2, .9, sk); }');
  };
  m.customProgramCacheKey = () => `people-${m.type}-${matte}`;
  return m;
}
const texLoader = new THREE.TextureLoader();
const tex = (url: string, srgb: boolean) => { const t = texLoader.load(url); if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t; };

/** Visitor, exhibitor and press passes. A few people have taken theirs off. */
const PASS = [['Visitor', (c: string) => c], ['Exhibitor', () => '#23272f'], ['Press', () => '#8c2f39']] as const, NO_PASS = new Set(['f-wrap', 'm-tee', 'f-dress', 'm-grey']);
const badges = PASS.map(() => ({ mat: null as THREE.MeshStandardMaterial | null, canvas: null as HTMLCanvasElement | null })), look = { color: '#1d4ed8', event: 'Expo' };
function drawBadge(i: number) {
  const { canvas: c, mat } = badges[i]!, color = PASS[i]![1](look.color); if (!c || !mat) return; const g = c.getContext('2d')!; g.fillStyle = color; g.fillRect(0, 0, 256, 256); g.fillStyle = '#fbfaf7'; g.fillRect(38, 0, 218, 256); g.fillStyle = color; g.fillRect(38, 0, 218, 62); g.fillRect(38, 206, 218, 50);
  g.fillStyle = '#fff'; g.font = '700 24px "Archivo Variable", sans-serif'; g.textAlign = 'center'; g.fillText(look.event.split(' ').slice(0, 2).join(' '), 147, 44, 190); g.fillText(PASS[i]![0], 147, 240, 190); g.fillStyle = '#14171c'; g.fillRect(74, 88, 146, 24); g.fillRect(92, 122, 110, 14); g.fillStyle = '#8b9099'; g.fillRect(82, 152, 130, 9); g.fillRect(96, 168, 102, 9); g.fillStyle = '#d6d9de'; g.fillRect(128, 6, 38, 8);
  mat.map!.needsUpdate = true;
}
function badgeMaterial(key: string) {
  const i = ['m-suit3', 'm-white', 'f-suit1', 'f-suit3', 'm-knit', 'm-vest', 'f-brown'].includes(key) ? 1 : ['m-tweed', 'f-blue'].includes(key) ? 2 : 0, b = badges[i]!;
  if (!b.mat) { const c = document.createElement('canvas'); c.width = c.height = 256; b.canvas = c; const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; b.mat = skinned(new THREE.MeshStandardMaterial({ map: t, roughness: 0.45, side: THREE.DoubleSide, envMapIntensity: 0.6 })); drawBadge(i); }
  return b.mat;
}
/** Lanyards carry the event's colour and name. */
export function setBadges(color: string, event: string): void { look.color = color; look.event = event; PASS.forEach((_, i) => drawBadge(i)); }

export function loadAvatar(key: string): Promise<void> {
  let p = loading.get(key);
  if (!p) {
    p = loadClips().then(() => readBin(`/people/${key}.bin`)).then(({ head, get }) => {
      const lod = (l: 'hi' | 'lo'): Lod => {
        const g = new THREE.InstancedBufferGeometry(), slots = new THREE.InstancedBufferAttribute(new Float32Array(MAX), 1);
        slots.setUsage(THREE.DynamicDrawUsage);
        g.setAttribute('position', new THREE.BufferAttribute(get(`${l}_p`), 3)); g.setAttribute('normal', new THREE.BufferAttribute(get(`${l}_n`), 3, true)); g.setAttribute('uv', new THREE.BufferAttribute(get(`${l}_u`), 2));
        g.setAttribute('aBone', new THREE.BufferAttribute(get(`${l}_j`), 4)); g.setAttribute('aWeight', new THREE.BufferAttribute(get(`${l}_w`), 4, true)); g.setAttribute('aSlot', slots);
        g.setIndex(new THREE.BufferAttribute(get(`${l}_i`), 1)); g.instanceCount = 0;
        return { geo: g, slots, groups: head.groups[l] };
      };
      const hi = lod('hi'), lo = lod('lo'), rest = get('rest') as Float32Array, restInv = new Float32Array(rest.length);
      for (let i = 0; i < rest.length; i += 4) { restInv[i] = -rest[i]!; restInv[i + 1] = -rest[i + 1]!; restInv[i + 2] = -rest[i + 2]!; restInv[i + 3] = rest[i + 3]!; }
      const u = (n: string) => `/people/${key}-${n}.webp`, meshes: Avatar['meshes'] = [];
      const parts = {
        body: skinned(new THREE.MeshStandardMaterial({ map: tex(u('body'), true), normalMap: tex(u('bodyn'), false), roughness: 0.86, metalness: 0, envMapIntensity: 0.7 })),
        head: skinned(new THREE.MeshStandardMaterial({ map: tex(u('head'), true), normalMap: tex(u('headn'), false), roughness: 0.52, metalness: 0, envMapIntensity: 0.6 }), true),
        opacity: null as THREE.Material | null,
      };
      if (hi.groups.some((g) => g[0] === 'opacity')) parts.opacity = skinned(new THREE.MeshStandardMaterial({ map: tex(u('hair'), true), roughness: 0.85, envMapIntensity: 0.35, alphaTest: 0.42, alphaToCoverage: true, side: THREE.DoubleSide }), true);
      const depth = skinned(new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking }));
      for (const [name, l] of [['hi', hi], ['lo', lo]] as const) for (const [part, start, count] of l.groups) {
        if (part === 'opacity' && (key === 'm-elder' || key === 'f-suit2')) continue; // these two sets of strips do not match their hair
        const g = l.geo.clone() as THREE.InstancedBufferGeometry;
        for (const a of Object.keys(l.geo.attributes)) g.setAttribute(a, l.geo.attributes[a]!);
        g.setIndex(l.geo.index); g.setDrawRange(start, count); g.instanceCount = 0;
        const m = new THREE.Mesh(g, parts[part as 'body'] ?? parts.body);
        m.frustumCulled = false; m.receiveShadow = true; m.castShadow = part !== 'opacity'; m.customDepthMaterial = depth; m.visible = false; m.name = `${key}-${name}-${part}`;
        meshes.push({ mesh: m, lod: name }); root.add(m);
      }
      if (head.arrays.badge_p && !NO_PASS.has(key)) { // lanyard and badge
        const src = new THREE.InstancedBufferGeometry(); src.setAttribute('position', new THREE.BufferAttribute(get('badge_p'), 3)); src.setAttribute('normal', new THREE.BufferAttribute(get('badge_n'), 3, true)); src.setAttribute('uv', new THREE.BufferAttribute(get('badge_u'), 2)); src.setAttribute('aBone', new THREE.BufferAttribute(get('badge_j'), 4)); src.setAttribute('aWeight', new THREE.BufferAttribute(get('badge_w'), 4, true)); src.setIndex(new THREE.BufferAttribute(get('badge_i'), 1));
        for (const [name, l] of [['hi', hi], ['lo', lo]] as const) { const g = src.clone() as THREE.InstancedBufferGeometry; g.setAttribute('aSlot', l.slots); g.instanceCount = 0; const m = new THREE.Mesh(g, badgeMaterial(key)); m.frustumCulled = false; m.receiveShadow = true; m.visible = false; m.name = `${key}-${name}-badge`; meshes.push({ mesh: m, lod: name }); root.add(m); }
      }
      const pos = get('pos') as Float32Array;
      avatars.set(key, { key, hi, lo, restInv, pos, off: get('off') as Float32Array, hip: pos[1]!, male: key.startsWith('m-'), meshes });
    });
    loading.set(key, p);
  }
  return p;
}
export const isLoaded = (key: string) => avatars.has(key);

// ---------- Posing ----------
const Q = new Float32Array(80 * 4), P = new Float32Array(80 * 3);
function sample(c: Clip, time: number, w: number, hip: number, first: boolean) {
  const n = BONES.length, f = (((time * c.fps) % c.frames) + c.frames) % c.frames, a = Math.floor(f), b = (a + 1) % c.frames, t = f - a, A = a * n * 4, B = b * n * 4, k = hip / c.hip;
  for (let i = 0; i < n * 4; i += 4) {
    let bx = c.q[B + i]!, by = c.q[B + i + 1]!, bz = c.q[B + i + 2]!, bw = c.q[B + i + 3]!;
    const ax = c.q[A + i]!, ay = c.q[A + i + 1]!, az = c.q[A + i + 2]!, aw = c.q[A + i + 3]!;
    if (ax * bx + ay * by + az * bz + aw * bw < 0) { bx = -bx; by = -by; bz = -bz; bw = -bw; }
    let x = ax + (bx - ax) * t, y = ay + (by - ay) * t, z = az + (bz - az) * t, ww = aw + (bw - aw) * t;
    const l = w / Math.sqrt(x * x + y * y + z * z + ww * ww); x *= l; y *= l; z *= l; ww *= l;
    if (first) { Q[i] = x; Q[i + 1] = y; Q[i + 2] = z; Q[i + 3] = ww; } else { const s = Q[i]! * x + Q[i + 1]! * y + Q[i + 2]! * z + Q[i + 3]! * ww < 0 ? -1 : 1; Q[i]! += x * s; Q[i + 1]! += y * s; Q[i + 2]! += z * s; Q[i + 3]! += ww * s; }
  }
  for (let i = 0; i < 3; i++) { const v = (c.p[a * 3 + i]! + (c.p[b * 3 + i]! - c.p[a * 3 + i]!) * t) * k * w; P[i] = first ? v : P[i]! + v; }
}
let NECK = -1, HEAD = -1, SPINE2 = -1;
function turn(i: number, yaw: number, pitch: number) {
  // World-space yaw, then pitch about the person's own left-right axis (the pose is still facing +z here).
  const o = i * 4, x = Q[o]!, y = Q[o + 1]!, z = Q[o + 2]!, w = Q[o + 3]!, sy = Math.sin(yaw / 2), cy = Math.cos(yaw / 2), sp = Math.sin(pitch / 2), cp = Math.cos(pitch / 2);
  const rx = cy * sp, ry = sy * cp, rz = -sy * sp, rw = cy * cp;
  Q[o] = rw * x + rx * w + ry * z - rz * y; Q[o + 1] = rw * y - rx * z + ry * w + rz * x; Q[o + 2] = rw * z + rx * y - ry * x + rz * w; Q[o + 3] = rw * w - rx * x - ry * y - rz * z;
}
function pose(a: Actor, av: Avatar, slot: number, scale: number) {
  const out = boneTex!.image.data as Float32Array, n = BONES.length, cur = clips[a.clip]!, prev = clips[a.prev];
  const m = prev ? a.mix * a.mix * (3 - 2 * a.mix) : 1;
  sample(cur, a.time, m, av.hip, true);
  if (prev && m < 1) sample(prev, a.prevTime, 1 - m, av.hip, false);
  if (NECK < 0) { NECK = BONES.indexOf('Bip01 Neck'); HEAD = BONES.indexOf('Bip01 Head'); SPINE2 = BONES.indexOf('Bip01 Spine2'); }
  if (Math.abs(a.yaw) > 0.01 || Math.abs(a.pitch) > 0.01) { turn(SPINE2, a.yaw * 0.12, 0); turn(NECK, a.yaw * 0.45, a.pitch * 0.4); turn(HEAD, a.yaw * 0.88, a.pitch); }
  const ch = Math.cos(a.heading), sh = Math.sin(a.heading);
  for (let i = 0; i < n; i++) {
    const o = i * 4; let x = Q[o]!, y = Q[o + 1]!, z = Q[o + 2]!, w = Q[o + 3]!; const l = 1 / Math.sqrt(x * x + y * y + z * z + w * w); x *= l; y *= l; z *= l; w *= l; Q[o] = x; Q[o + 1] = y; Q[o + 2] = z; Q[o + 3] = w;
    const pr = PARENT[i]!;
    if (pr >= 0) {
      const q = pr * 4, px = Q[q]!, py = Q[q + 1]!, pz = Q[q + 2]!, pw = Q[q + 3]!, vx = av.off[i * 3]!, vy = av.off[i * 3 + 1]!, vz = av.off[i * 3 + 2]!;
      const tx = 2 * (py * vz - pz * vy), ty = 2 * (pz * vx - px * vz), tz = 2 * (px * vy - py * vx);
      P[i * 3] = P[pr * 3]! + vx + pw * tx + py * tz - pz * ty; P[i * 3 + 1] = P[pr * 3 + 1]! + vy + pw * ty + pz * tx - px * tz; P[i * 3 + 2] = P[pr * 3 + 2]! + vz + pw * tz + px * ty - py * tx;
    }
    // Skinning rotation = pose rotation times the inverse of the rest rotation.
    const rx = av.restInv[o]!, ry = av.restInv[o + 1]!, rz = av.restInv[o + 2]!, rw = av.restInv[o + 3]!;
    const sx = w * rx + x * rw + y * rz - z * ry, syy = w * ry - x * rz + y * rw + z * rx, sz = w * rz + x * ry - y * rx + z * rw, sw = w * rw - x * rx - y * ry - z * rz;
    const m00 = 1 - 2 * (syy * syy + sz * sz), m01 = 2 * (sx * syy - sz * sw), m02 = 2 * (sx * sz + syy * sw), m10 = 2 * (sx * syy + sz * sw), m11 = 1 - 2 * (sx * sx + sz * sz), m12 = 2 * (syy * sz - sx * sw), m20 = 2 * (sx * sz - syy * sw), m21 = 2 * (syy * sz + sx * sw), m22 = 1 - 2 * (sx * sx + syy * syy);
    const bx = av.pos[i * 3]!, by = av.pos[i * 3 + 1]!, bz = av.pos[i * 3 + 2]!;
    const tx = P[i * 3]! - (m00 * bx + m01 * by + m02 * bz), ty = P[i * 3 + 1]! - (m10 * bx + m11 * by + m12 * bz), tz = P[i * 3 + 2]! - (m20 * bx + m21 * by + m22 * bz);
    // Then the actor's own heading, scale and position.
    const k = (slot * n + i) * 12, s = scale;
    out[k] = (ch * m00 + sh * m20) * s; out[k + 1] = (ch * m01 + sh * m21) * s; out[k + 2] = (ch * m02 + sh * m22) * s; out[k + 3] = (ch * tx + sh * tz) * s + a.x;
    out[k + 4] = m10 * s; out[k + 5] = m11 * s; out[k + 6] = m12 * s; out[k + 7] = ty * s + a.y;
    out[k + 8] = (-sh * m00 + ch * m20) * s; out[k + 9] = (-sh * m01 + ch * m21) * s; out[k + 10] = (-sh * m02 + ch * m22) * s; out[k + 11] = (-sh * tx + ch * tz) * s + a.z;
  }
}
// ---------- Things people hold ----------
const HELD = 48, held = { phone: null as THREE.InstancedMesh | null, cup: null as THREE.InstancedMesh | null, tote: null as THREE.InstancedMesh | null, n: { phone: 0, cup: 0, tote: 0 } }, hm = new THREE.Matrix4(), hq = new THREE.Quaternion(), hy = new THREE.Quaternion(), hs = new THREE.Vector3(), hp = new THREE.Vector3(), tip = new THREE.Vector3();
let RH = -1, RF = -1, RT = -1, LH = -1, LF = -1, LT = -1;
function hold(a: Actor, kind: 'phone' | 'cup' | 'tote', scale: number) {
  if (!held.phone) {
    const phone = new THREE.BoxGeometry(0.073, 0.15, 0.009), cup = new THREE.CylinderGeometry(0.041, 0.03, 0.115, 18), P1 = new THREE.MeshStandardMaterial({ color: '#15171b', roughness: 0.25 }), lit = new THREE.MeshBasicMaterial({ color: '#b9cdf0' });
    held.phone = new THREE.InstancedMesh(phone, [P1, P1, P1, P1, lit, P1], HELD); held.cup = new THREE.InstancedMesh(cup, [new THREE.MeshStandardMaterial({ color: '#f3efe7', roughness: 0.7 }), new THREE.MeshStandardMaterial({ color: '#2a211c', roughness: 0.4 }), P1], HELD);
    // A cotton event bag: soft-sided, slightly wider at the bottom, with two handles
    const bag = new THREE.BoxGeometry(0.34, 0.36, 0.09, 6, 6, 2), bp = bag.attributes.position!; for (let i = 0; i < bp.count; i++) { const y = bp.getY(i) / 0.18, z = bp.getZ(i); bp.setXYZ(i, bp.getX(i) * (0.94 - y * 0.06), bp.getY(i) - 0.36, z * (0.62 - y * 0.42) + Math.sin(bp.getX(i) * 19 + y * 3) * 0.006); }
    const loop = (z: number) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3([new THREE.Vector3(-0.08, -0.2, z), new THREE.Vector3(-0.05, -0.06, z * 0.5), new THREE.Vector3(0, 0.0, 0), new THREE.Vector3(0.05, -0.06, z * 0.5), new THREE.Vector3(0.08, -0.2, z)]), 14, 0.007, 5), tg = mergeGeometries([bag, loop(0.012), loop(-0.012)].map((q) => { const n = q.toNonIndexed(); return n; }))!; tg.computeVertexNormals();
    held.tote = new THREE.InstancedMesh(tg, new THREE.MeshStandardMaterial({ color: '#e6dfd0', roughness: 0.95, side: THREE.DoubleSide }), HELD);
    for (const m of [held.phone, held.cup, held.tote]) { m.frustumCulled = false; m.castShadow = m.receiveShadow = true; m.count = 0; root.add(m); }
    RH = BONES.indexOf('Bip01 R Hand'); RF = BONES.indexOf('Bip01 R Finger1'); RT = BONES.indexOf('Bip01 R Finger0'); LH = BONES.indexOf('Bip01 L Hand'); LF = BONES.indexOf('Bip01 L Finger1'); LT = BONES.indexOf('Bip01 L Finger0');
  }
  if (held.n[kind] >= HELD) return;
  if (kind === 'tote') { const x = (P[LH * 3]! * 0.4 + P[LF * 3]! * 0.6) * scale, y = (P[LF * 3 + 1]! - 0.035) * scale, z = (P[LH * 3 + 2]! * 0.4 + P[LF * 3 + 2]! * 0.6) * scale, ch = Math.cos(a.heading), sh = Math.sin(a.heading), sw = Math.sin(a.time * 5.2) * Math.min(0.12, a.speed * 0.09); hp.set(ch * x + sh * z + a.x, y + a.y, -sh * x + ch * z + a.z); hq.setFromEuler(new THREE.Euler(sw, a.heading + Math.PI / 2, 0, 'YXZ')); hm.compose(hp, hq, hs.setScalar(scale)); held.tote!.setMatrixAt(held.n.tote++, hm); return; }
  // Whichever hand is raised holds the object, just off the palm between thumb and fingers.
  const right = P[RH * 3 + 1]! >= P[LH * 3 + 1]!, h = right ? RH : LH, f = right ? RF : LF, t = right ? RT : LT; if (h < 0 || f < 0) return;
  const mid = (i: number) => (P[h * 3 + i]! * 0.15 + P[f * 3 + i]! * 0.5 + P[t * 3 + i]! * 0.35), fx = P[f * 3]! - P[h * 3]!, fy = P[f * 3 + 1]! - P[h * 3 + 1]!, fz = P[f * 3 + 2]! - P[h * 3 + 2]!, tx = P[t * 3]! - P[h * 3]!, ty = P[t * 3 + 1]! - P[h * 3 + 1]!, tz = P[t * 3 + 2]! - P[h * 3 + 2]!;
  tip.set(fy * tz - fz * ty, fz * tx - fx * tz, fx * ty - fy * tx).normalize(); if (right) tip.negate(); // palm normal
  const o = kind === 'phone' ? 0.028 : 0.045, x = (mid(0) + tip.x * o) * scale, y = (mid(1) + tip.y * o + (kind === 'phone' ? 0.03 : 0.01)) * scale, z = (mid(2) + tip.z * o) * scale, ch = Math.cos(a.heading), sh = Math.sin(a.heading);
  hp.set(ch * x + sh * z + a.x, y + a.y, -sh * x + ch * z + a.z); hy.setFromAxisAngle(tip.set(0, 1, 0), a.heading);
  // The screen tilts up towards the face; a cup stays upright.
  if (kind === 'phone') { const ex = P[HEAD * 3]! - mid(0), ey = P[HEAD * 3 + 1]! + 0.08 - mid(1), ez = P[HEAD * 3 + 2]! + 0.1 - mid(2); hq.setFromUnitVectors(tip.set(0, 0, 1), hs.set(ex, ey, ez).normalize()); hq.premultiply(hy); } else hq.copy(hy);
  hm.compose(hp, hq, hs.setScalar(scale)); held[kind]!.setMatrixAt(held.n[kind]++, hm);
}
// ---------- Contact shadows ----------
/** A soft dark patch under each foot that fades as the foot lifts, plus a wide one for the body. Costs one draw call for everybody. */
/** With effects on, the scene is drawn in linear light, where the same darkening looks much weaker. */
export const linearTarget = { value: 1 };
const feet = { mesh: null as THREE.InstancedMesh | null, n: 0 }, dark = new THREE.Color(), fm = new THREE.Matrix4(); let FL = -1, FR = -1, TL = -1, TR = -1;
function ground(a: Actor, scale: number) {
  if (!feet.mesh) {
    const g = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), m = new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, toneMapped: false, blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.ZeroFactor, blendDst: THREE.OneMinusSrcColorFactor, polygonOffset: true, polygonOffsetFactor: -2 });
    m.onBeforeCompile = (s) => { s.uniforms.uLinear = linearTarget; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vP2;').replace('#include <begin_vertex>', 'vec3 transformed = position; vP2 = position.xz * 2.;'); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vP2; uniform float uLinear;').replace('#include <opaque_fragment>', 'float d = length(vP2); float k = pow(clamp(1. - d, 0., 1.), 1.25); float keep = uLinear > .5 ? pow(1. - vColor.r * pow(k, .72) * .78, 2.6) : 1. - vColor.r * k * .55; gl_FragColor = vec4(vec3(1. - keep), 0.);'); };
    m.fog = false; feet.mesh = new THREE.InstancedMesh(g, m, MAX * 3); feet.mesh.setColorAt(0, dark.set(0)); feet.mesh.frustumCulled = false; feet.mesh.renderOrder = 2; root.add(feet.mesh);
    FL = BONES.indexOf('Bip01 L Foot'); FR = BONES.indexOf('Bip01 R Foot'); TL = BONES.indexOf('Bip01 L Toe0'); TR = BONES.indexOf('Bip01 R Toe0');
  }
  const ch = Math.cos(a.heading), sh = Math.sin(a.heading), put = (x: number, z: number, sx: number, sz: number, rot: number, v: number) => { if (feet.n >= MAX * 3) return; const c = Math.cos(rot), s = Math.sin(rot); fm.set(c * sx, 0, s * sz, ch * x + sh * z + a.x, 0, 1, 0, a.y + (a.y > 0.05 ? 0.012 : 0.028), -s * sx, 0, c * sz, -sh * x + ch * z + a.z, 0, 0, 0, 1); feet.mesh!.setMatrixAt(feet.n, fm); feet.mesh!.setColorAt(feet.n++, dark.setScalar(v)); };
  put(P[0]! * scale, P[2]! * scale, 1.2, 1.0, a.heading, 0.58);
  for (const [f, t] of [[FL, TL], [FR, TR]] as const) { if (f < 0) continue; const fx = P[f * 3]!, fy = P[f * 3 + 1]!, fz = P[f * 3 + 2]!, tx = t >= 0 ? P[t * 3]! : fx, tz = t >= 0 ? P[t * 3 + 2]! : fz + 0.13, lift = Math.max(0, fy - 0.1); put(((fx + tx) / 2) * scale, ((fz + tz) / 2) * scale, 0.3, 0.56, a.heading + Math.atan2(tx - fx, tz - fz), 0.95 * Math.max(0, 1 - lift * 5.5)); }
}
const frustum = new THREE.Frustum(), pv = new THREE.Matrix4(), sphere = new THREE.Sphere(new THREE.Vector3(), 2.2);
export const stats = { drawn: 0, close: 0 };
let tick = 0;

/** Advances every actor and refreshes the draw lists. Call once per frame. */
export function updatePeople(actors: Iterable<Actor>, dt: number, camera: THREE.Camera, scale = 1, detail = 16): void {
  if (!boneTex) return;
  tick++;
  camera.updateMatrixWorld();
  frustum.setFromProjectionMatrix(pv.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
  const count = new Map<string, { hi: number; lo: number }>(), cx = camera.position.x, cy = camera.position.y, cz = camera.position.z;
  held.n.phone = held.n.cup = held.n.tote = 0; feet.n = 0;
  let slot = 0; stats.drawn = stats.close = 0;
  for (const a of actors) {
    const av = avatars.get(a.model);
    if (!av || a.hidden || slot >= MAX) continue;
    const set = CLIPS[a.action], name = `${av.male ? 'm' : 'f'}_${set[a.variant % set.length]!}`;
    if (name !== a.clip) {
      const loco = (n: string) => n.includes('walk');
      // Between walk clips, keep the stride phase so legs do not scissor during the blend.
      const phase = a.clip && loco(a.clip) && loco(name) ? (a.time * clips[a.clip]!.fps) / clips[a.clip]!.frames : a.phase;
      a.prev = a.clip; a.prevTime = a.time; a.mix = a.clip ? 0 : 1; a.clip = name; a.time = (phase % 1) * (clips[name]!.frames / clips[name]!.fps);
    }
    const c = clips[a.clip]!, k = (av.hip / c.hip) * scale * a.tall;
    a.time += dt * (c.speed ? a.speed / (c.speed * k) : 0.92 + a.phase * 0.16);
    const p = clips[a.prev]; if (p && a.mix < 1) { a.prevTime += dt * (p.speed ? Math.max(0.25, a.speed / (p.speed * k)) : 1); a.mix = Math.min(1, a.mix + dt / 0.42); }
    // Heads turn towards what a person is looking at, within a natural range.
    let ty = 0, tp = 0;
    if (a.gaze) { const dx = a.gaze.x - a.x, dz = a.gaze.z - a.z, d = Math.hypot(dx, dz); const y = Math.atan2(dx, dz) - a.heading, wrapped = Math.atan2(Math.sin(y), Math.cos(y)); if (Math.abs(wrapped) < 1.9) { ty = Math.max(-1.05, Math.min(1.05, wrapped)); tp = Math.max(-0.35, Math.min(0.5, -Math.atan2(a.gaze.y - 1.6 * scale, Math.max(0.6, d)))); } }
    const e = 1 - Math.exp(-dt * 4.2); a.yaw += (ty - a.yaw) * e; a.pitch += (tp - a.pitch) * e;
    sphere.center.set(a.x, a.y + 1, a.z);
    const dist = Math.hypot(a.x - cx, a.y + 1 - cy, a.z - cz);
    if (dist < 1.15 || !frustum.intersectsSphere(sphere)) { a.seen = false; continue; }
    const hi = dist < detail, sc = scale * a.tall;
    // Distant, nearly still people refresh every third frame. They keep their slot data by re-posing whenever slots shift.
    if (!(a.still && dist > 34 && a.seen && a.slot === slot && (tick + slot) % 3)) pose(a, av, slot, sc);
    if (dist < 24 && a.mix > 0.55 && (a.action === 'phone' || a.action === 'drink')) { if (a.still) pose(a, av, slot, sc); hold(a, a.action === 'phone' ? 'phone' : 'cup', sc); }
    if (a.tote && dist < 30 && a.action !== 'sit') hold(a, 'tote', sc);
    if (dist < 60 && a.action !== 'sit') ground(a, sc);
    a.seen = true; a.slot = slot;
    let n = count.get(a.model); if (!n) count.set(a.model, (n = { hi: 0, lo: 0 }));
    const l = hi ? av.hi : av.lo; l.slots.array[hi ? n.hi++ : n.lo++] = slot;
    stats.drawn++; if (hi) stats.close++;
    slot++;
  }
  boneTex.needsUpdate = true;
  if (feet.mesh) { feet.mesh.count = feet.n; feet.mesh.instanceMatrix.needsUpdate = true; feet.mesh.instanceColor!.needsUpdate = true; }
  for (const k of ['phone', 'cup', 'tote'] as const) { const m = held[k]; if (m) { m.count = held.n[k]; m.instanceMatrix.needsUpdate = true; } }
  for (const av of avatars.values()) {
    const n = count.get(av.key) ?? { hi: 0, lo: 0 };
    av.hi.slots.needsUpdate = n.hi > 0; av.lo.slots.needsUpdate = n.lo > 0;
    for (const { mesh, lod } of av.meshes) { const c = n[lod]; mesh.visible = c > 0; (mesh.geometry as THREE.InstancedBufferGeometry).instanceCount = c; }
  }
}
export type { Vec3 };
/** The characters a user can choose, matched to the realistic cast. */
export const characterModel = (id: string): string => ({ ayertey: 'm-ayertey', ely: 'm-denim', nadia: 'f-suit4', theo: 'm-tweed', mei: 'f-pink', sol: 'm-track' })[id] ?? 'm-ayertey';
