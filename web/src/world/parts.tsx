import { useGLTF } from '@react-three/drei';
import { useFrame } from '@react-three/fiber';
import { useEffect, useLayoutEffect, useMemo, useRef, type ReactNode } from 'react';
import * as THREE from 'three';
import { getCharacter, pathLength, pointAlong } from '../../../shared/src/world';
import type { Vec2 } from '../../../shared/src/types';
import type { Walk } from '../lib/store';

export const load = (name: string) => useGLTF(`/models/${name}.glb`, false, false);
['person-a', 'person-b', 'person-c', 'crowd-a', 'crowd-b', 'crowd-c', 'treadmill', 'rack', 'dumbbells', 'car', 'tree', 'plant', 'sofa', 'table', 'chair', 'kiosk', 'lamp', 'shelf'].forEach((n) => useGLTF.preload(`/models/${n}.glb`, false, false));

type Lines = { text: string; size: number; weight?: number; font?: string; color?: string }[];
/** Text drawn to a texture. Lines shrink to fit, so long names never spill off a sign. */
export function useSign(lines: Lines, bg: string, fg: string, w: number, h: number, align: 'center' | 'left' = 'center') {
  const key = JSON.stringify([lines, bg, fg, w, h, align]);
  const tex = useMemo(() => {
    const c = document.createElement('canvas'), k = Math.min(2048 / w, 220), g = c.getContext('2d')!;
    c.width = w * k; c.height = h * k;
    if (bg !== 'none') { g.fillStyle = bg; g.fillRect(0, 0, c.width, c.height); }
    g.textAlign = align; g.textBaseline = 'middle';
    const total = lines.reduce((s, l) => s + l.size * 1.12, 0);
    let y = (h - total) / 2;
    for (const l of lines) {
      let px = l.size * k;
      const font = () => { g.font = `${l.weight ?? 700} ${px}px "Archivo Variable", sans-serif`; };
      font();
      const max = c.width * 0.9, m = g.measureText(l.text).width;
      if (m > max) { px *= max / m; font(); }
      g.fillStyle = l.color ?? fg;
      g.fillText(l.text, align === 'center' ? c.width / 2 : c.width * 0.05, (y + l.size * 0.58) * k);
      y += l.size * 1.12;
    }
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
  }, [key]);
  useEffect(() => () => tex.dispose(), [tex]);
  return tex;
}
export function Sign({ lines, bg, fg, w, h, depth = 0.16, glow = 0.35, ...p }: { lines: Lines; bg: string; fg: string; w: number; h: number; depth?: number; glow?: number; position?: [number, number, number]; rotation?: [number, number, number] }) {
  const t = useSign(lines, bg, fg, w, h);
  return <group {...p}><mesh castShadow><boxGeometry args={[w, h, depth]} /><meshStandardMaterial color={bg} roughness={0.6} /></mesh>
    <mesh position={[0, 0, depth / 2 + 0.006]}><planeGeometry args={[w, h]} /><meshStandardMaterial map={t} emissiveMap={t} emissive="#fff" emissiveIntensity={glow} roughness={0.55} /></mesh></group>;
}

/** Many copies of one model in a handful of draw calls. */
export interface Spot { x: number; z: number; y?: number; r?: number; s?: number; color?: string }
export function Instances({ model, spots, tint, shadow = true }: { model: string; spots: Spot[]; tint?: string; shadow?: boolean }) {
  const { scene } = load(model);
  const meshes = useMemo(() => { const out: THREE.Mesh[] = []; scene.updateMatrixWorld(true); scene.traverse((o) => { if ((o as THREE.Mesh).isMesh) out.push(o as THREE.Mesh); }); return out; }, [scene]);
  return <>{meshes.map((m) => <Batch key={m.uuid} mesh={m} spots={spots} tinted={(m.material as THREE.Material).name === tint} shadow={shadow} />)}</>;
}
function Batch({ mesh, spots, tinted, shadow }: { mesh: THREE.Mesh; spots: Spot[]; tinted: boolean; shadow: boolean }) {
  const ref = useRef<THREE.InstancedMesh>(null), mat = useMemo(() => { const m = (mesh.material as THREE.MeshStandardMaterial).clone(); if (tinted) m.color.set('#fff'); return m; }, [mesh, tinted]);
  useLayoutEffect(() => {
    const o = new THREE.Object3D(), c = new THREE.Color(), base = (mesh.material as THREE.MeshStandardMaterial).color, full = new THREE.Matrix4();
    spots.forEach((s, i) => { o.position.set(s.x, s.y ?? 0, s.z); o.rotation.set(0, s.r ?? 0, 0); o.scale.setScalar(s.s ?? 1); o.updateMatrix(); ref.current!.setMatrixAt(i, full.multiplyMatrices(o.matrix, mesh.matrixWorld)); if (tinted) ref.current!.setColorAt(i, s.color ? c.set(s.color) : base); });
    ref.current!.instanceMatrix.needsUpdate = true; if (ref.current!.instanceColor) ref.current!.instanceColor.needsUpdate = true; ref.current!.computeBoundingSphere();
  }, [spots, mesh, tinted]);
  return <instancedMesh key={spots.length} ref={ref} args={[mesh.geometry, mat, spots.length]} castShadow={shadow} receiveShadow />;
}
/** A single model, optionally recoloured by material name. */
export function Model({ name, colors, ...p }: { name: string; colors?: Record<string, string>; position?: [number, number, number]; rotation?: [number, number, number]; scale?: number }) {
  const { scene } = load(name), key = JSON.stringify(colors);
  const obj = useMemo(() => {
    const c = scene.clone(true);
    c.traverse((o) => { const m = o as THREE.Mesh; if (!m.isMesh) return; m.castShadow = m.receiveShadow = true; const col = colors?.[(m.material as THREE.Material).name]; if (col) { m.material = (m.material as THREE.MeshStandardMaterial).clone(); (m.material as THREE.MeshStandardMaterial).color.set(col); } });
    return c;
  }, [scene, key]);
  return <primitive object={obj} {...p} />;
}

/** A touch over life size, so people read clearly from above. */
export const PERSON_SCALE = 1.2;
const BODY: Record<string, string> = { ayertey: 'person-a', ely: 'person-a', nadia: 'person-b', mei: 'person-b', theo: 'person-c', sol: 'person-c' };
export interface Look { model: string; colors: Record<string, string> }
export const lookOf = (characterId: string): Look => { const c = getCharacter(characterId); return { model: BODY[c.id]!, colors: { skin: c.skin, hair: c.hair, top: c.top, sleeve: c.sleeve, legs: c.legs } }; };
export function Person({ look, moving, talking = false, children, ...p }: { look: Look; moving?: () => boolean; talking?: boolean; children?: ReactNode; position?: [number, number, number]; rotation?: [number, number, number] }) {
  const ref = useRef<THREE.Group>(null), phase = useMemo(() => Math.random() * 6, []), amount = useRef(0);
  useFrame(({ clock }, dt) => {
    const g = ref.current; if (!g) return;
    amount.current += ((moving?.() ? 1 : 0) - amount.current) * Math.min(1, dt * 9);
    const a = amount.current, t = clock.elapsedTime * 11 + phase, s = Math.sin(t) * a, idle = Math.sin(clock.elapsedTime * 1.6 + phase);
    const part = (n: string) => g.getObjectByName(n);
    const L = part('LegL'), R = part('LegR'), AL = part('ArmL'), AR = part('ArmR'), H = part('Head');
    if (L && R && AL && AR && H) {
      L.rotation.x = s * 0.62; R.rotation.x = -s * 0.62; AL.rotation.x = -s * 0.5; AR.rotation.x = s * 0.5 - (talking ? 0.75 + Math.sin(clock.elapsedTime * 4 + phase) * 0.22 : 0);
      AL.rotation.z = 0.03 * idle; H.rotation.y = 0.12 * Math.sin(clock.elapsedTime * 0.7 + phase) * (1 - a);
    }
    g.position.y = Math.abs(Math.cos(t)) * 0.035 * a;
  });
  return <group {...p}><group ref={ref} scale={PERSON_SCALE}><Model name={look.model} colors={look.colors} /></group>{children}</group>;
}

export function whereIs(position: Vec2, walk: Walk | null): { position: Vec2; heading: number | null; left: number; done: number } {
  if (!walk) return { position, heading: null, left: 0, done: 0 };
  const total = pathLength(walk.points), t = Math.min(1, Math.max(0, (performance.now() - walk.startedAt) / walk.durationMs)), p = pointAlong(walk.points, total * t);
  return { position: p.position, heading: t < 1 ? p.heading : null, left: total * (1 - t), done: total * t };
}
export function Label({ text, y = 2.5, bg = 'rgba(10,12,18,0.82)' }: { text: string; y?: number; bg?: string }) {
  const w = Math.max(1.1, text.length * 0.17 + 0.4), t = useSign([{ text, size: 0.26, weight: 600 }], bg, '#ffffff', w, 0.42);
  return <sprite position={[0, y, 0]} scale={[w, 0.42, 1]}><spriteMaterial map={t} depthTest={false} toneMapped={false} /></sprite>;
}
