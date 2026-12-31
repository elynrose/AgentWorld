import { Html, MapControls, PerformanceMonitor } from '@react-three/drei';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { Suspense, useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import type { MapControls as Controls } from 'three-stdlib';
import type { TalkSession, Theme } from '../../../shared/src/exhibition';
import { BOOTHS, FOUNTAIN, HALLS, findPath, getPlace, isWalkable, pathLength, pointAlong, wallsOf, type Booth, type Hall } from '../../../shared/src/world';
import type { Vec2 } from '../../../shared/src/types';
import { get, set, useStore, type OnFloor } from '../lib/store';
import { BoothModel, repLook, vendorDesign } from './BoothModel';
import { Instances, Label, Model, Person, PERSON_SCALE as BIG, Sign, load, lookOf, useSign, whereIs, type Spot } from './parts';

const SKY = { day: { bg: '#b9cbe0', sun: '#fff3df', power: 2.5, hemi: 1.5, ground: '#8b7d6c' }, evening: { bg: '#3b3550', sun: '#ffb072', power: 1.9, hemi: 0.95, ground: '#5a4436' }, night: { bg: '#0b1020', sun: '#8fb0ff', power: 0.8, hemi: 0.75, ground: '#242a3c' } };
const select = (kind: 'booth' | 'person' | 'hall', id: string) => (e: { stopPropagation: () => void; delta: number }) => { e.stopPropagation(); if (e.delta < 6) set({ selection: { kind, id } }); };
const hover = { onPointerOver: () => { document.body.style.cursor = 'pointer'; }, onPointerOut: () => { document.body.style.cursor = ''; } };
const seeded = (seed: number) => () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };

function Ground({ theme }: { theme: Theme }) {
  const tex = useMemo(() => {
    const c = document.createElement('canvas'), g = c.getContext('2d')!, rnd = seeded(7); c.width = c.height = 512;
    for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) { const v = 236 + Math.floor(rnd() * 19); g.fillStyle = `rgb(${v},${v},${v})`; g.fillRect(x * 128, y * 128, 128, 128); g.strokeStyle = 'rgba(70,60,50,.3)'; g.lineWidth = 3; g.strokeRect(x * 128, y * 128, 128, 128); }
    const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(20, 15); t.anisotropy = 8; t.colorSpace = THREE.SRGBColorSpace; return t;
  }, []);
  return <><mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow><planeGeometry args={[128, 96]} /><meshStandardMaterial map={tex} color={theme.floor} roughness={0.75} /></mesh><mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.3, 0]} receiveShadow><planeGeometry args={[700, 700]} /><meshStandardMaterial color="#59744a" roughness={1} /></mesh><mesh position={[0, -0.16, 0]}><boxGeometry args={[130, 0.3, 98]} /><meshStandardMaterial color="#8d8478" /></mesh></>;
}
function HallShell({ h, theme }: { h: Hall; theme: Theme }) {
  const floor = { exhibition: theme.carpet, conference: '#23263a', breakout: '#3a4152', cafeteria: '#b28a62', showroom: '#82868f', lounge: '#6d5a4c', registration: '#a99a88' }[h.kind], w = h.x1 - h.x0, d = h.z1 - h.z0, sw = Math.max(8, h.name.length * 0.62 + 1.5);
  return <group><mesh rotation={[-Math.PI / 2, 0, 0]} position={[(h.x0 + h.x1) / 2, 0.02, (h.z0 + h.z1) / 2]} receiveShadow><planeGeometry args={[w, d]} /><meshStandardMaterial color={floor} roughness={0.95} /></mesh>
    {wallsOf(h).map((l, i) => { const lx = Math.max(0.5, l.x1 - l.x0 + 0.5), lz = Math.max(0.5, l.z1 - l.z0 + 0.5), at = [(l.x0 + l.x1) / 2, (l.z0 + l.z1) / 2] as const, along = lx > lz; return <group key={i} position={[at[0], 0, at[1]]}><mesh position={[0, 1.15, 0]} castShadow receiveShadow><boxGeometry args={[lx, 2.3, lz]} /><meshStandardMaterial color="#aea89c" roughness={0.9} /></mesh><mesh position={[0, 2.36, 0]} castShadow><boxGeometry args={[lx + 0.14, 0.14, lz + 0.14]} /><meshStandardMaterial color="#d2ccc0" roughness={0.8} /></mesh><mesh position={[0, 1.2, 0]}><boxGeometry args={along ? [Math.max(0.1, lx - 1), 1.05, lz + 0.03] : [lx + 0.03, 1.05, Math.max(0.1, lz - 1)]} /><meshStandardMaterial color="#52688a" roughness={0.2} metalness={0.25} /></mesh></group>; })}
    <group onClick={select('hall', h.id)} {...hover}><Sign lines={[{ text: h.name, size: 1.15 }]} bg={theme.sign} fg="#ffffff" w={sw} h={2} depth={0.3} position={[h.sign[0], 3.15, h.sign[1] + 0.5]} rotation={[-0.16, 0, 0]} />{[-0.4, 0.4].map((k) => <mesh key={k} position={[h.sign[0] + k * sw, 1.2, h.sign[1] + 0.45]}><boxGeometry args={[0.18, 2.4, 0.18]} /><meshStandardMaterial color="#3a3f4a" /></mesh>)}</group></group>;
}
function Fountain({ accent }: { accent: string }) {
  const drop = useMemo(() => { const c = document.createElement('canvas'); c.width = c.height = 32; const g = c.getContext('2d')!, r = g.createRadialGradient(16, 16, 2, 16, 16, 15); r.addColorStop(0, '#fff'); r.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = r; g.fillRect(0, 0, 32, 32); return new THREE.CanvasTexture(c); }, []);
  const pts = useRef<THREE.Points>(null), n = 420, seed = useMemo(() => { const r = seeded(11); return Array.from({ length: n }, (_, i) => { const mid = i < 240, a = r() * 6.283; return { mid, a: mid ? a : Math.floor(r() * 8) * 0.785, v: mid ? 0.1 + r() * 0.55 : 1.5, h: mid ? 5.6 + r() * 1.6 : 3.4, o: r() * 2, r: mid ? 0 : 3.9 }; }); }, []), geo = useMemo(() => new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3)), []);
  useFrame(({ clock }) => { const p = geo.attributes.position as THREE.BufferAttribute; seed.forEach((s, i) => { const life = (2 * s.h) / 9.8, t = (clock.elapsedTime + s.o) % life, out = s.r - (s.mid ? -s.v * t : s.v * t); p.setXYZ(i, Math.cos(s.a) * out, 0.9 + s.h * t - 4.9 * t * t, Math.sin(s.a) * out); }); p.needsUpdate = true; });
  const ring = (r: number, h: number, y: number, c: string) => <mesh position={[0, y, 0]} castShadow receiveShadow><cylinderGeometry args={[r, r + 0.15, h, 48]} /><meshStandardMaterial color={c} roughness={0.7} /></mesh>, water = (r: number, y: number) => <mesh position={[0, y, 0]} rotation={[-Math.PI / 2, 0, 0]}><circleGeometry args={[r, 48]} /><meshStandardMaterial color="#3f9ecb" emissive={accent} emissiveIntensity={0.35} roughness={0.12} metalness={0.2} /></mesh>;
  return <group position={[FOUNTAIN.x, 0, FOUNTAIN.z]}><mesh position={[0, 0.12, 0]} receiveShadow><cylinderGeometry args={[6.9, 7, 0.24, 48]} /><meshStandardMaterial color="#4b7a40" roughness={1} /></mesh>{ring(5.4, 0.7, 0.4, '#cfc6b6')}{water(5, 0.77)}{ring(2.1, 1, 0.75, '#d9d1c2')}{water(1.8, 1.27)}<points ref={pts} geometry={geo} frustumCulled={false}><pointsMaterial map={drop} color="#e8f7ff" size={0.34} transparent opacity={0.8} depthWrite={false} /></points><pointLight position={[0, 2.4, 0]} color={accent} intensity={30} distance={13} /></group>;
}
const BANNERS: Vec2[] = [[-11, -12], [-11, 11], [15, -12], [15, 11], [-4, 23], [10, 23], [-13, -24], [15, -24]];
function Banners({ theme }: { theme: Theme }) {
  const sponsors = useStore((s) => s.exhibition.sponsors), name = useStore((s) => s.exhibition.name), list = [...sponsors].sort((a, b) => ['title', 'gold', 'partner'].indexOf(a.tier) - ['title', 'gold', 'partner'].indexOf(b.tier));
  return <>{BANNERS.map(([x, z], i) => { const s = list.length ? list[i % list.length]! : { name, tagline: '', color: theme.sign }, words = s.name.split(' '); return <group key={i} position={[x, 0, z]}><mesh position={[-0.95, 3, 0]} castShadow><cylinderGeometry args={[0.07, 0.09, 6, 10]} /><meshStandardMaterial color="#30343d" metalness={0.5} roughness={0.4} /></mesh><Sign lines={[...words.slice(0, 3).map((t) => ({ text: t, size: 0.42, weight: 800 })), ...(s.tagline ? [{ text: s.tagline, size: 0.17, weight: 500 }] : [])]} bg={s.color} fg="#ffffff" w={1.75} h={4.1} depth={0.06} position={[0, 3.7, 0]} /></group>; })}</>;
}
function Stage({ hall, w, talk, looks }: { hall: Hall; w: number; talk?: TalkSession; looks: string }) {
  const title = useStore((s) => s.exhibition.sponsors.find((x) => x.tier === 'title')), name = useStore((s) => s.exhibition.name), theme = useStore((s) => s.exhibition.theme), x = (hall.x0 + hall.x1) / 2, z = hall.z0 + 2.6, h = w * 0.27;
  const lines = talk ? [{ text: talk.title, size: h * 0.2, weight: 800 }, { text: talk.speakerName, size: h * 0.11, weight: 500 }] : [{ text: name, size: h * 0.2, weight: 800 }, ...(title ? [{ text: `Presented by ${title.name}`, size: h * 0.1, weight: 500 }] : [])];
  return <group position={[x, 0, z]}><mesh position={[0, 0.35, 0.4]} castShadow receiveShadow><boxGeometry args={[w * 1.25, 0.7, 4]} /><meshStandardMaterial color="#14161f" /></mesh><mesh position={[0, 0.66, 2.42]}><boxGeometry args={[w * 1.25, 0.06, 0.05]} /><meshStandardMaterial color={theme.accent} emissive={theme.accent} emissiveIntensity={1.6} /></mesh><Sign lines={lines} bg={title?.color ?? theme.sign} fg="#ffffff" w={w} h={h} glow={0.75} position={[0, 0.9 + h / 2, -1.5]} />{[-1, 1].map((s) => <mesh key={s} position={[s * w * 0.57, 0.7 + h / 2, -1.4]}><boxGeometry args={[w * 0.09, h, 0.3]} /><meshStandardMaterial color={theme.accent} emissive={theme.accent} emissiveIntensity={0.7} /></mesh>)}{talk && <Person look={lookOf(talk.characterId)} talking position={[0, 0.7, 1.1]}><Label text={talk.speakerName} /></Person>}<Person key={looks} look={lookOf(looks)} position={[w * 0.5, 0.7, 0.8]} rotation={[0, -0.4, 0]} /></group>;
}
/** Seats, tables, cars and planting that give each hall its purpose. */
const Furniture = () => {
  const s = useMemo(() => {
    const r = seeded(5), seats: Spot[] = [], tables: Spot[] = [], sofas: Spot[] = [], plants: Spot[] = [], trees: Spot[] = [];
    for (let row = 0; row < 7; row++) for (let i = 0; i < 20; i++) { if (i === 9 || i === 10) continue; seats.push({ x: -51.5 + i * 1.32, z: -33.5 + row * 1.7, r: Math.PI }); }
    for (let row = 0; row < 3; row++) for (let i = 0; i < 10; i++) seats.push({ x: -7 + i * 1.45, z: -35.6 + row * 1.6, r: Math.PI });
    for (let a = 0; a < 7; a++) for (let b = 0; b < 4; b++) tables.push({ x: 27 + a * 4.4, z: -32.5 + b * 4.3, r: r() * 6 });
    for (const [x, z, q] of [[8, 34, 0], [8, 39.5, 3.14], [15, 34, 0], [15, 39.5, 3.14], [19.5, 36.8, -1.57], [1, 39.5, 3.14]] as const) sofas.push({ x, z, r: q });
    for (const [x, z] of [[-41, 28], [-11, 42], [21, 42], [-3, 42], [57, 28], [29, 42], [-57, -15], [-19, -41], [19, -41], [57, -15], [-11, -41], [11, -28], [11.5, 36.8], [57, 42]] as const) plants.push({ x, z, s: 1.3 });
    for (const [x, z] of [[-14, -8], [-13.5, 13], [17.8, -8], [17.8, 13], [-8, 25], [25, 25], [-15, -26], [15.5, -20], [-60, -44], [-60, 24], [-50, 25], [-45, 34], [-52, 42], [60, 24], [60, -44], [-60, -12], [60, -12], [-30, 24], [-46, 24.5], [46, 24], [-15.5, -40], [15, -40]] as const) trees.push({ x, z, s: 1.25 + r() * 0.45, r: r() * 6 });
    for (let i = 0; i < 6; i++) { const a = i * 1.047 + 0.5; plants.push({ x: FOUNTAIN.x + Math.cos(a) * 6.2, z: FOUNTAIN.z + Math.sin(a) * 6.2, y: 0.1, s: 0.8 }); }
    return { seats, tables, sofas, plants, trees };
  }, []);
  return <><Instances model="chair" spots={s.seats} shadow={false} /><Instances model="table" spots={s.tables} /><Instances model="sofa" spots={s.sofas} /><Instances model="plant" spots={s.plants} /><Instances model="tree" spots={s.trees} />
    {[[-33, 34.5, '#c3202b', 0.5], [-24, 37, '#e8ebef', -0.4]].map(([x, z, c, r]) => <group key={c as string} position={[x as number, 0, z as number]}><mesh position={[0, 0.12, 0]} receiveShadow castShadow><cylinderGeometry args={[3.2, 3.3, 0.24, 40]} /><meshStandardMaterial color="#e9ebef" roughness={0.3} /></mesh><Model name="car" position={[0, 0.24, 0]} rotation={[0, r as number, 0]} colors={{ paint: c as string }} /></group>)}
    <group position={[45, 0, 37]}>{[-8, -4, 0, 4, 8].map((x) => <group key={x} position={[x, 0, 0]}><mesh position={[0, 0.55, 0]} castShadow receiveShadow><boxGeometry args={[3.4, 1.1, 0.9]} /><meshStandardMaterial color="#8a6a4a" /></mesh><mesh position={[0, 1.12, 0]}><boxGeometry args={[3.6, 0.06, 1.05]} /><meshStandardMaterial color="#efece6" roughness={0.3} /></mesh><Person look={{ model: x % 8 ? 'person-b' : 'person-c', colors: { top: '#1c2f6b', sleeve: '#1c2f6b', skin: x > 0 ? '#c98d62' : '#6b4226', hair: '#1a1310', legs: '#1c2030' } }} position={[0.4, 0, 1.05]} rotation={[0, Math.PI, 0]} /></group>)}</group>
    <group position={[38, 0, -39]}><mesh position={[0, 0.55, 0]} castShadow><boxGeometry args={[22, 1.1, 1.2]} /><meshStandardMaterial color="#7a4a2c" /></mesh><mesh position={[0, 1.13, 0]}><boxGeometry args={[22.3, 0.07, 1.4]} /><meshStandardMaterial color="#e8e0d2" /></mesh>{[-7.5, 0, 7.5].map((x, i) => <Sign key={x} lines={[{ text: ['Coffee', 'Kitchen', 'Juice'][i]!, size: 0.7 }]} bg={['#6b3e1f', '#a5322a', '#2f7d4f'][i]!} fg="#fff" w={5} h={1.1} position={[x, 2.6, -0.6]} />)}</group></>;
};

// ---------- Background visitors, drawn as instances ----------
const TOPS = ['#2d3a5c', '#1f2229', '#8a2f36', '#4d5b6b', '#2f6b57', '#c9c4ba', '#7a4a2c', '#3a3560'], SKINS = ['#6b4226', '#8d5a3a', '#c98d62', '#e3b48f', '#5a3620'], HAIRS = ['#14100e', '#2a1a12', '#5b3a1e', '#1b1b1f'], LEGS = ['#1c2030', '#2b2f38', '#23262e', '#3b3a38'];
interface Walker { points: Vec2[]; length: number; at: number; speed: number; wait: number; pos: Vec2; heading: number; phase: number; seated?: boolean }
function Crowd({ model, count, seed }: { model: string; count: number; seed: number }) {
  const { scene } = load(model), refs = useRef<(THREE.InstancedMesh | null)[]>([]);
  const parts = useMemo(() => { const out: { node: string; pivot: THREE.Vector3; mesh: THREE.Mesh; mat: THREE.MeshStandardMaterial; tint: string }[] = []; for (const node of scene.children) node.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) { const mat = (m.material as THREE.MeshStandardMaterial).clone(), tint = mat.name; if (['top', 'sleeve', 'skin', 'hair', 'legs'].includes(tint)) mat.color.set('#fff'); out.push({ node: node.name, pivot: node.position.clone(), mesh: m, mat, tint }); } }); return out; }, [scene]);
  const people = useMemo(() => {
    const r = seeded(seed), list: Walker[] = [];
    while (list.length < count) {
      if (list.length > count * 0.62) { const row = Math.floor(r() * 7), i = Math.floor(r() * 20); if (i === 9 || i === 10) continue; list.push({ points: [], length: 0, at: 0, speed: 0, wait: Infinity, pos: [-51.5 + i * 1.32, -33.5 + row * 1.7], heading: Math.PI, phase: r() * 6, seated: true }); continue; }
      const p: Vec2 = [-57 + r() * 114, -26 + r() * 50]; if (isWalkable(...p)) list.push({ points: [], length: 0, at: 0, speed: 1.1 + r() * 0.6, wait: r() * 7, pos: p, heading: r() * 6.3, phase: r() * 6 });
    }
    return { list, rnd: r };
  }, [count, seed]);
  useEffect(() => { const r = seeded(seed + 3), c = new THREE.Color(), pick = (a: string[]) => a[Math.floor(r() * a.length)]!, colors = people.list.map(() => { const top = pick(TOPS); return { top, sleeve: top, skin: pick(SKINS), hair: pick(HAIRS), legs: pick(LEGS) } as Record<string, string>; }); parts.forEach((p, k) => { if (p.mat.color.getHex() === 0xffffff && colors[0]![p.tint]) colors.forEach((q, i) => refs.current[k]?.setColorAt(i, c.set(q[p.tint]!))); const m = refs.current[k]; if (m?.instanceColor) m.instanceColor.needsUpdate = true; }); }, [parts, people]);
  const tmp = useMemo(() => ({ base: new THREE.Matrix4(), part: new THREE.Matrix4(), rot: new THREE.Euler(), out: new THREE.Matrix4(), big: new THREE.Vector3(BIG, BIG, BIG) }), []);
  useFrame(({ clock }, dt) => {
    let planned = false; const step = Math.min(dt, 0.1);
    people.list.forEach((w, i) => {
      let moving = false;
      if (!w.seated) {
        if (w.points.length) { w.at += w.speed * step; const p = pointAlong(w.points, w.at); w.pos = p.position; w.heading += Math.atan2(Math.sin(p.heading - w.heading), Math.cos(p.heading - w.heading)) * Math.min(1, step * 8); moving = true; if (w.at >= w.length) { w.points = []; w.wait = 2 + people.rnd() * 9; } }
        else if ((w.wait -= step) < 0 && !planned) { planned = true; const b = people.rnd() < 0.6 ? BOOTHS[Math.floor(people.rnd() * BOOTHS.length)]!.id : HALLS[Math.floor(people.rnd() * HALLS.length)]!.id, t = getPlace(b)!.position, to: Vec2 = [t[0] + (people.rnd() - 0.5) * 3, t[1] + people.rnd()], path = isWalkable(...to) && isWalkable(...w.pos) ? findPath(w.pos, to) : null; if (path) { w.points = path; w.length = pathLength(path); w.at = 0; } else w.wait = 1; }
      }
      const swing = moving ? Math.sin(clock.elapsedTime * 8 + w.phase) * 0.5 : 0;
      tmp.base.makeRotationY(w.heading).scale(tmp.big).setPosition(w.pos[0], w.seated ? -0.5 : 0, w.pos[1]);
      parts.forEach((p, k) => { const a = p.node === 'LegL' ? (w.seated ? -1.5 : swing) : p.node === 'LegR' ? (w.seated ? -1.5 : -swing) : p.node === 'ArmL' ? (w.seated ? -0.5 : -swing * 0.8) : p.node === 'ArmR' ? (w.seated ? -0.5 : swing * 0.8) : 0; tmp.part.makeRotationFromEuler(tmp.rot.set(a, 0, 0)).setPosition(p.pivot); refs.current[k]?.setMatrixAt(i, tmp.out.multiplyMatrices(tmp.base, tmp.part)); });
    });
    refs.current.forEach((m) => { if (m) m.instanceMatrix.needsUpdate = true; });
  });
  return <>{parts.map((p, k) => <instancedMesh key={k} ref={(m) => { refs.current[k] = m; }} args={[p.mesh.geometry, p.mat, count]} frustumCulled={false} castShadow={p.node === 'Torso'} />)}</>;
}

function Stand({ b }: { b: Booth }) {
  const custom = useStore((s) => s.booths[b.id]), talking = useStore((s) => s.speech?.boothId === b.id && s.speech.speaker === 'rep'), chosen = useStore((s) => s.selection?.kind === 'booth' && s.selection.id === b.id), accent = useStore((s) => s.exhibition.theme.accent);
  const design = useMemo(() => custom?.design ?? (b.bookable ? null : vendorDesign(b)), [custom, b]), look = useMemo(() => (b.bookable ? undefined : repLook(b)), [b]);
  return <group position={[b.x, 0, b.z]} onClick={select('booth', b.id)} {...hover}>{design ? <BoothModel d={design} look={look} talking={talking} /> : <Vacant b={b} accent={accent} />}{chosen && <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.06, 0]}><ringGeometry args={[3.95, 4.15, 4, 1, Math.PI / 4]} /><meshBasicMaterial color={accent} toneMapped={false} /></mesh>}</group>;
}
const Vacant = ({ b, accent }: { b: Booth; accent: string }) => <group><mesh position={[0, 0.04, 0]} receiveShadow><boxGeometry args={[6, 0.08, 5]} /><meshStandardMaterial color="#9b958b" roughness={1} /></mesh>{[[0, 2.45, 6, 0.1], [0, -2.45, 6, 0.1], [2.95, 0, 0.1, 5], [-2.95, 0, 0.1, 5]].map(([x, z, w, d], i) => <mesh key={i} position={[x!, 0.1, z!]}><boxGeometry args={[w!, 0.05, d!]} /><meshStandardMaterial color={accent} emissive={accent} emissiveIntensity={0.8} /></mesh>)}<Sign lines={[{ text: `Booth ${b.number}`, size: 0.42, weight: 800 }, { text: 'Open to book', size: 0.26, weight: 500 }]} bg="#23262e" fg="#ffffff" w={2.9} h={1.1} position={[0, 1.4, 0]} /><mesh position={[0, 0.5, 0]}><boxGeometry args={[0.1, 0.9, 0.1]} /><meshStandardMaterial color="#3a3f4a" /></mesh></group>;

export const me = { position: [2, 9] as Vec2, heading: Math.PI };
function MyAgent({ accent }: { accent: string }) {
  const g = useRef<THREE.Group>(null), pin = useRef<THREE.Group>(null), character = useStore((s) => s.profile?.characterId ?? 'ayertey'), name = useStore((s) => s.profile?.displayName ?? ''), speaking = useStore((s) => s.speech?.speaker === 'agent'), text = useStore((s) => (s.speech?.speaker === 'agent' ? s.speech.text : null)), walk = useStore((s) => s.walk), overview = useStore((s) => s.camera === 'overview');
  useFrame(({ clock }, dt) => { const s = get(), w = whereIs(s.position, s.walk); me.position = w.position; const target = w.heading ?? (s.placeId?.startsWith('booth') ? Math.PI : me.heading); me.heading += Math.atan2(Math.sin(target - me.heading), Math.cos(target - me.heading)) * Math.min(1, dt * 9); g.current?.position.set(w.position[0], 0, w.position[1]); if (g.current) g.current.children[0]!.rotation.y = me.heading; if (pin.current) pin.current.position.y = 3 + Math.sin(clock.elapsedTime * 2.4) * 0.12; });
  return <><group ref={g}><group><Person look={lookOf(character)} moving={() => { const s = get(); return whereIs(s.position, s.walk).heading !== null; }} talking={speaking} /></group><mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.13, 0]}><ringGeometry args={[0.75, 0.92, 40]} /><meshBasicMaterial color={accent} toneMapped={false} /></mesh><group ref={pin} visible={overview}><mesh rotation={[Math.PI, 0, 0]}><coneGeometry args={[0.26, 0.5, 4]} /><meshBasicMaterial color={accent} toneMapped={false} /></mesh></group>{overview && <Label text={name} y={2.55} />}{text && <Bubble text={text} y={overview ? 3.9 : 3.1} />}</group>{walk && <Route points={walk.points} accent={accent} />}</>;
}
function Route({ points, accent }: { points: Vec2[]; accent: string }) {
  const ref = useRef<THREE.InstancedMesh>(null), total = pathLength(points), n = Math.min(120, Math.max(1, Math.floor(total / 1.7))), shape = useMemo(() => { const s = new THREE.Shape([[-0.5, -0.28], [0, 0.22], [0.5, -0.28], [0.5, 0.02], [0, 0.52], [-0.5, 0.02]].map(([x, y]) => new THREE.Vector2(x, y))); return new THREE.ShapeGeometry(s).rotateX(-Math.PI / 2).rotateY(Math.PI); }, []);
  const o = useMemo(() => new THREE.Object3D(), []);
  useFrame(() => { const s = get(), done = whereIs(s.position, s.walk).done; for (let i = 0; i < n; i++) { const at = (i + 0.5) * 1.7, p = pointAlong(points, at); o.position.set(p.position[0], 0.15, p.position[1]); o.rotation.y = p.heading; o.scale.setScalar(at > done + 0.8 ? 1 : 0); o.updateMatrix(); ref.current?.setMatrixAt(i, o.matrix); } if (ref.current) ref.current.instanceMatrix.needsUpdate = true; });
  return <instancedMesh key={n} ref={ref} args={[shape, undefined, n]} frustumCulled={false}><meshBasicMaterial color={accent} toneMapped={false} side={THREE.DoubleSide} /></instancedMesh>;
}
const Bubble = ({ text, y }: { text: string; y: number }) => <Html position={[0, y, 0]} center zIndexRange={[20, 0]}><div className="pointer-events-none w-max max-w-[230px] rounded-xl bg-white px-3 py-2 text-[13.5px] leading-snug text-[#15171c]">{text.length > 130 ? `${text.slice(0, 128)}…` : text}</div></Html>;
function Speech() { const s = useStore((x) => x.speech), b = s && BOOTHS.find((x) => x.id === s.boothId); return s?.speaker === 'rep' && b ? <group position={[b.x, 0, b.z + 1.5]}><Bubble text={s.text} y={2.9} /></group> : null; }
function Other({ a }: { a: OnFloor }) {
  const g = useRef<THREE.Group>(null), heading = useRef(0), id = a.p.card.agentId;
  // People standing at the same spot fan out instead of overlapping.
  const side = useMemo(() => { const n = [...id].reduce((s, c) => s + c.charCodeAt(0), 0); return ((n % 5) - 2) * 0.8 || 1.1; }, [id]);
  useFrame((_s, dt) => { const w = whereIs(a.position, a.walk); if (w.heading !== null) heading.current += Math.atan2(Math.sin(w.heading - heading.current), Math.cos(w.heading - heading.current)) * Math.min(1, dt * 9); g.current?.position.set(w.position[0] + side, 0, w.position[1] + 0.4); if (g.current) g.current.children[0]!.rotation.y = heading.current; });
  return <group ref={g} onClick={select('person', id)} {...hover}><group><Person look={lookOf(a.p.card.characterId)} moving={() => whereIs(a.position, a.walk).heading !== null} /></group><Label text={a.p.card.name} bg={a.p.card.role === 'attendee' ? undefined : 'rgba(150,66,8,0.92)'} /></group>;
}
function Others() { const o = useStore((s) => s.others); return <>{Object.values(o).slice(0, 60).map((a) => <Other key={a.p.card.agentId} a={a} />)}</>; }

function Rig() {
  const { camera, size } = useThree(), controls = useRef<Controls>(null), mode = useStore((s) => s.camera), last = useRef<Vec2>(me.position), look = useRef(new THREE.Vector3());
  useEffect(() => { if (mode !== 'overview') return; const [x, z] = me.position, far = size.width < 700 ? 1.2 : 1; camera.position.set(x + 20 * far, 38 * far, z + 44 * far); controls.current?.target.set(x, 0, z); last.current = me.position; }, [mode, size.width < 700]);
  useFrame((_s, dt) => {
    if (mode === 'overview') { const t = get().tracking, c = controls.current; if (c && t) { const k = Math.min(1, dt * 4), dx = (me.position[0] - c.target.x) * k, dz = (me.position[1] - c.target.z) * k; c.target.x += dx; c.target.z += dz; camera.position.x += dx; camera.position.z += dz; } return; }
    const [x, z] = me.position, s = Math.sin(me.heading), c = Math.cos(me.heading), k = 1 - Math.exp(-dt * 4);
    // At a booth, stand in the aisle beside the agent so both people are in view.
    if (get().placeId?.startsWith('booth')) { camera.position.lerp(look.current.set(x + 3.9, 2.7, z + 1.1), k); camera.lookAt(x - 0.7, 1.35, z - 1.7); return; }
    // Inside a hall, stay clear of its walls and the sign on the front.
    const h = HALLS.find((q) => x > q.x0 && x < q.x1 && z > q.z0 && z < q.z1), cx = x - s * 5.6, cz = z - c * 5.6;
    camera.position.lerp(look.current.set(h ? Math.min(h.x1 - 0.9, Math.max(h.x0 + 0.9, cx)) : cx, 3.7, h ? Math.min(h.z1 - 0.9, Math.max(h.z0 + 0.9, cz)) : cz), k); camera.lookAt(x + s * 3, 1.5, z + c * 3);
  });
  return mode === 'overview' ? <MapControls ref={controls as never} minDistance={10} maxDistance={125} maxPolarAngle={1.25} onStart={() => set({ tracking: false })} /> : null;
}
/** On slower devices shadows refresh a few times a second instead of every frame. */
function Shadows({ still }: { still: boolean }) {
  const gl = useThree((s) => s.gl), n = useRef(0);
  useEffect(() => { gl.shadowMap.autoUpdate = !still; }, [gl, still]);
  useFrame(() => { if (still && n.current++ % 20 === 0) gl.shadowMap.needsUpdate = true; });
  if (import.meta.env.DEV) (window as never as Record<string, unknown>).__gl = gl.info;
  return null;
}
export interface LiveTalk extends TalkSession { id: string; speakerAgentId: string }
export default function Scene({ talks }: { talks: LiveTalk[] }) {
  const theme = useStore((s) => s.exhibition.theme), sky = SKY[theme.lighting], mobile = window.innerWidth < 700, at = (id: string) => talks.find((t) => t.stageId === id), [quality, setQuality] = useState(2), max = mobile ? 1.6 : 2;
  return <Canvas shadows="percentage" dpr={quality === 2 ? [1, max] : quality === 1 ? 1 : 0.75} camera={{ fov: 38, near: 0.5, far: 420, position: [22, 38, 53] }} gl={{ antialias: true, powerPreference: 'high-performance' }} onPointerMissed={() => set({ selection: null })}>
    <PerformanceMonitor onDecline={() => setQuality((q) => Math.max(0, q - 1))} flipflops={2} /><Shadows still={mobile || quality < 2} />
    <color attach="background" args={[sky.bg]} /><fog attach="fog" args={[sky.bg, 130, 330]} /><hemisphereLight args={['#ffffff', sky.ground, sky.hemi]} />
    <directionalLight position={[-38, 62, 34]} color={sky.sun} intensity={sky.power} castShadow shadow-mapSize={mobile ? [2048, 2048] : [3072, 3072]} shadow-bias={-0.0004} shadow-normalBias={0.05}><orthographicCamera attach="shadow-camera" args={[-72, 72, 62, -62, 1, 180]} /></directionalLight>
    <Suspense fallback={<Html center><p className="hud whitespace-nowrap px-4 py-2">Building the hall</p></Html>}>
      <Ground theme={theme} />{HALLS.map((h) => <HallShell key={h.id} h={h} theme={theme} />)}<Fountain accent={theme.accent} /><Banners theme={theme} /><Stage hall={HALLS[0]!} w={20} talk={at('conference')} looks="theo" /><Stage hall={HALLS[1]!} w={9} talk={at('breakout')} looks="mei" /><Furniture />
      {BOOTHS.map((b) => <Stand key={b.id} b={b} />)}<Crowd model="crowd-a" count={mobile ? 22 : 44} seed={101} /><Crowd model="crowd-b" count={mobile ? 20 : 38} seed={202} /><Crowd model="crowd-c" count={mobile ? 20 : 38} seed={303} /><Others /><MyAgent accent={theme.accent} /><Speech />
    </Suspense><Rig /></Canvas>;
}
