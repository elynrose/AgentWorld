import { Environment, MapControls, PerformanceMonitor } from '@react-three/drei';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { Bloom, BrightnessContrast, EffectComposer, HueSaturation, N8AO, SMAA, ToneMapping, Vignette } from '@react-three/postprocessing';
import { ToneMappingMode } from 'postprocessing';
import { Suspense, useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import type { MapControls as Controls } from 'three-stdlib';
import type { TalkSession } from '../../../shared/src/exhibition';
import type { Vec2 } from '../../../shared/src/types';
import { BOOTHS, HALLS, START, isWalkable, pathLength, pointAlong } from '../../../shared/src/world';
import { get, set, useStore, type OnFloor, type Walk } from '../lib/store';
import { buildBooth, forgetLights, vacant, type BuiltBooth } from './booth';
import { vendorDesign } from './design';
import { building } from './building';
import { castCrowd, updateCrowd } from './crowd';
import { FONT, fit, mix, signTexture } from './graphics';
import { disposeGroup } from './kit';
import { benches, cafeSeats, lamps, lowTables, breakoutSeats, chairs, olives, outside, pots, seats, sofas, tables, trees } from './layout';
import { Label, PlaceLabels } from './labels';
import { bakeLight, uniforms, type Lamp } from './light';
import { Instances, wind, type Spot } from './models';
import { characterModel, linearTarget, loadAvatar, makeActor, root as people, setBadges, updatePeople, type Actor } from './people';
import { Sky } from './sky';
import { Reflections } from './reflection';
import { now } from './time';
import { Water } from './water';

export interface LiveTalk extends TalkSession { id: string; speakerAgentId: string }
/** 0 phones, 1 ordinary laptops, 2 full detail. It starts from the device and steps down if frames run slow. */
export type Quality = 0 | 1 | 2;
const SKY = {
  day: { bg: '#ccd8e4', sun: '#ffeeda', sunI: 3.7, fill: 1.75, env: 0.44, gain: 0.86, exposure: 1.02, sunAt: [-34, 62, 30] },
  evening: { bg: '#5b5266', sun: '#ffb07a', sunI: 2.0, fill: 1.2, env: 0.28, gain: 0.9, exposure: 1.05, sunAt: [-62, 34, 26] },
  night: { bg: '#0d1322', sun: '#8fb0ff', sunI: 0, fill: 1.7, env: 0.26, gain: 1.15, exposure: 1.34, sunAt: [-30, 60, 34] },
} as const;
export const PEOPLE_SCALE = 1.06;

// ---------- The user's agent, other attendees and the background crowd ----------
/** Turns the server's straight-line route into a natural walk: eases in and out and rounds the corners. */
export function track(position: Vec2, walk: Walk | null): { x: number; z: number; heading: number | null; done: number } {
  if (!walk) return { x: position[0], z: position[1], heading: null, done: 0 };
  const L = pathLength(walk.points), t = Math.min(1, Math.max(0, (now() - walk.startedAt) / walk.durationMs)), r = Math.min(0.25, 700 / walk.durationMs), k = 1 / (1 - r), s = t < r ? (k * t * t) / (2 * r) : t > 1 - r ? 1 - (k * (1 - t) * (1 - t)) / (2 * r) : k * (t - r / 2), d = L * s, w = Math.min(0.85, d, L - d);
  const a = pointAlong(walk.points, d - w).position, b = pointAlong(walk.points, d + w).position, c = pointAlong(walk.points, d).position, x = (a[0] + b[0] + c[0] * 2) / 4, z = (a[1] + b[1] + c[1] * 2) / 4;
  return { x, z, heading: t < 1 && w > 0.05 ? Math.atan2(b[0] - a[0], b[1] - a[1]) : null, done: d };
}
/** Everyone standing about, so the camera can choose a clear line of sight. */
const standing: { list: Actor[] } = { list: [] };
export const me = { x: START.position[0], z: START.position[1], heading: Math.PI, speed: 0 };
const turnTo = (a: Actor, h: number, dt: number, rate = 6) => { a.heading += Math.atan2(Math.sin(h - a.heading), Math.cos(h - a.heading)) * (1 - Math.exp(-dt * rate)); };

function People({ quality, talks }: { quality: Quality; talks: LiveTalk[] }) {
  const crowd = useMemo(() => castCrowd(quality), []), character = useStore((s) => s.profile?.characterId ?? 'ayertey'), scene = useThree((s) => s.scene), camera = useThree((s) => s.camera);
  const mine = useMemo(() => makeActor(characterModel(character), me.x, me.z, me.heading), [character]), others = useRef(new Map<string, Actor>()), hosts = useMemo(() => [makeActor('m-suit3', -46.4, -37.4, 0.25, 'wait'), makeActor('f-suit2', -3.2, -38.4, 0.2, 'wait')].map((a) => ((a.y = 0.75), a)), []), speakers = useRef<Actor[]>([]), dodge = useRef({ x: 0, z: 0 });
  const show = useStore((s) => s.exhibition); useEffect(() => setBadges(show.theme.sign, show.name), [show]);
  useEffect(() => { scene.add(people); return () => { scene.remove(people); }; }, [scene]);
  useEffect(() => { // Load people in order of how much they matter on screen.
    const order = [...new Set([mine.model, ...[...crowd.reps.values()].map((a) => a.model), ...hosts.map((a) => a.model), ...crowd.actors.map((a) => a.model)])]; let stop = false;
    void (async () => { for (let i = 0; i < order.length && !stop; i += 3) await Promise.all(order.slice(i, i + 3).map((m) => loadAvatar(m).catch((e) => console.error(e)))); })(); return () => { stop = true; };
  }, [crowd, mine, hosts]);
  useEffect(() => { speakers.current = talks.map((t) => { const big = t.stageId === 'conference', m = characterModel(t.characterId), a = makeActor(m, big ? -38 : 0, big ? -37.6 : -38.6, 0, 'present'); a.y = 0.75; void loadAvatar(m); return a; }); }, [talks]);
  const all = useRef<Actor[]>([]), last = useRef(now());
  useFrame(() => {
    const t = now(), dt = Math.min(0.1, Math.max(0, (t - last.current) / 1000)); last.current = t; wind.value = t / 1000;
    const s = get(), p = track(s.position, s.walk), speech = s.speech, at = BOOTHS.find((b) => b.id === s.placeId);
    // Step around people standing on the route instead of walking through them.
    let want = 0; const hd = p.heading;
    if (hd !== null) {
      const dx = Math.sin(hd), dz = Math.cos(hd);
      const near = (ax: number, az: number, R: number) => { const rx = ax - p.x, rz = az - p.z, along = rx * dx + rz * dz, lat = rx * dz - rz * dx, reach = 1.8 + R; if (along < -reach * 0.7 || along > reach * 1.35 || Math.abs(lat) > R) return; const w = along > 0 ? 1 - along / (reach * 1.35) : 1 + along / (reach * 0.7), push = (R - Math.abs(lat)) * Math.min(1, w * 1.9); if (push > Math.abs(want)) want = lat > 0 ? -push : push; };
      for (const g of crowd.chats) if (!at || Math.hypot(g.x - p.x, g.z - p.z) > 1) near(g.x, g.z, 1.7);
      for (const a of crowd.actors) { if (a.action === 'sit' || a === (at && crowd.reps.get(at.id))) continue; near(a.x, a.z, 0.95); }
      if (want && !isWalkable(p.x + dz * want, p.z - dx * want)) want = isWalkable(p.x - dz * want, p.z + dx * want) ? -want : 0;
      dodge.current.x += (dz * want - dodge.current.x) * (1 - Math.exp(-dt * 3.2)); dodge.current.z += (-dx * want - dodge.current.z) * (1 - Math.exp(-dt * 3.2));
    } else { const e = 1 - Math.exp(-dt * 2); dodge.current.x -= dodge.current.x * e; dodge.current.z -= dodge.current.z * e; }
    p.x += dodge.current.x; p.z += dodge.current.z;
    const v = dt > 0 ? Math.hypot(p.x - mine.x, p.z - mine.z) / dt : 0;
    mine.speed += (Math.min(v, 6) - mine.speed) * (1 - Math.exp(-dt * 12)); mine.x = p.x; mine.z = p.z;
    if (p.heading !== null) turnTo(mine, p.heading, dt, 7); else if (at) turnTo(mine, Math.atan2(at.x + 0.15 - mine.x, at.z + 1.7 - mine.z), dt, 4);
    const rep = at && crowd.reps.get(at.id); mine.action = mine.speed > 1.75 ? 'brisk' : mine.speed > 0.2 ? 'walk' : speech?.speaker === 'agent' ? 'talk' : speech ? 'listen' : at || lab.posed ? 'idle' : 'look'; mine.gaze = rep && mine.speed < 0.3 ? { x: rep.x, y: 1.72, z: rep.z } : null;
    me.x = mine.x; me.z = mine.z; me.heading = mine.heading; me.speed = mine.speed;
    // Representatives greet whoever is closest.
    for (const [id, r] of crowd.reps) { const near = id === s.placeId && !s.walk, d = Math.hypot(mine.x - r.x, mine.z - r.z); r.action = near ? (speech?.boothId === id && speech.speaker === 'rep' ? 'talk' : speech ? 'listen' : 'idle') : 'idle'; r.gaze = d < 6 ? { x: mine.x, y: 1.65, z: mine.z } : null; turnTo(r, near ? Math.atan2(mine.x - r.x, mine.z - r.z) : 0, dt, 3); }
    const extra: Actor[] = [mine];
    for (const o of Object.values(s.others)) {
      let a = others.current.get(o.p.card.agentId); const model = characterModel(o.p.card.characterId); if (!a || a.model !== model) { a = makeActor(model, o.position[0], o.position[1], 0); others.current.set(o.p.card.agentId, a); void loadAvatar(model); }
      const q = track(o.position, o.walk), off = side(o.p.card.agentId), x = q.x + off, z = q.z + 0.35, vv = dt > 0 ? Math.hypot(x - a.x, z - a.z) / dt : 0; a.speed += (Math.min(vv, 6) - a.speed) * (1 - Math.exp(-dt * 12)); a.x = x; a.z = z; if (q.heading !== null) turnTo(a, q.heading, dt, 7); else turnTo(a, o.p.placeId?.startsWith('booth') ? Math.PI : a.heading, dt); a.action = a.speed > 1.75 ? 'brisk' : a.speed > 0.2 ? 'walk' : 'idle'; extra.push(a);
    }
    for (const k of others.current.keys()) if (!s.others[k]) others.current.delete(k);
    crowd.visiting = s.walk ? null : s.placeId; updateCrowd(crowd, dt, extra);
    for (const w of crowd.watchers) w.gaze = null;
    const live = speakers.current.length > 0; for (const a of crowd.actors) if (a.action === 'sit' && a.z < -14 && a.x < -18) a.gaze = live ? { x: -38, y: 2.4, z: -37.6 } : null;
    const list = all.current; list.length = 0; list.push(...extra, ...crowd.reps.values(), ...hosts, ...speakers.current); const known = new Set(list); for (const a of crowd.actors) if (!known.has(a)) list.push(a);
    standing.list = list; updatePeople(list, dt, camera, PEOPLE_SCALE, quality === 2 ? 17 : quality === 1 ? 11 : 7);
  }, -1);
  return null;
}
export const side = (id: string) => { const n = [...id].reduce((s, c) => s + c.charCodeAt(0), 0); return (n % 2 ? 1 : -1) * (0.85 + (n % 3) * 0.35); };

// ---------- Stands ----------
function Stands({ quality, onLamps }: { quality: Quality; onLamps: (l: Lamp[]) => void }) {
  const custom = useStore((s) => s.booths), scene = useThree((s) => s.scene), built = useRef(new Map<string, { key: string; b: BuiltBooth | null; g: THREE.Group }>()), [spots, setSpots] = useState<Record<string, Spot[]>>({});
  useEffect(() => {
    const sheet = quality === 2 ? 2048 : quality === 1 ? 1536 : 1024;
    BOOTHS.forEach((b, i) => {
      const own = custom[b.id], design = own?.design ?? (b.bookable ? null : vendorDesign(b)), key = JSON.stringify([design, sheet]), cur = built.current.get(b.id);
      if (cur?.key === key) return; if (cur) { scene.remove(cur.g); disposeGroup(cur.g); cur.b?.sheet.dispose(); cur.b?.mats.forEach((m) => m.dispose()); }
      const seed = i * 5 + 3, r = design ? buildBooth(b, design, !own, seed, sheet, quality > 0) : null, g = r?.group ?? vacant(b); g.userData.booth = b.id; scene.add(g); built.current.set(b.id, { key, b: r, g });
    });
    const all: Record<string, Spot[]> = {}, lamps: Lamp[] = []; for (const { b } of built.current.values()) if (b) { lamps.push(...b.lamps); for (const [m, s] of Object.entries(b.spots)) (all[m] ??= []).push(...s); } setSpots(all); onLamps(lamps);
  }, [custom, scene, quality]);
  useEffect(() => () => { for (const { g } of built.current.values()) { scene.remove(g); disposeGroup(g); } built.current.clear(); }, [scene]);
  return <>{Object.entries(spots).filter(([m]) => !['shrub', 'table', 'sofa'].includes(m)).map(([m, s]) => <Instances key={m} model={m} spots={s} />)}<Instances model="shrub" spots={useMemo(() => [...(spots.shrub ?? []), ...pots], [spots])} sway={0.7} /><Instances model="table" spots={useMemo(() => [...(spots.table ?? []), ...tables], [spots])} /><Instances model="sofa" spots={useMemo(() => [...(spots.sofa ?? []), ...sofas], [spots])} /></>;
}
function Furniture() {
  const chairsAll = useMemo(() => [...seats, ...breakoutSeats], []);
  return <><Instances model="chair" spots={chairsAll} /><Instances model="cafechair" spots={cafeSeats} /><Instances model="coffeetable" spots={lowTables} /><Instances model="armchair" spots={chairs} /><Instances model="bench" spots={benches} /><Instances model="ficus" spots={trees} sway={0.5} /><Instances model="olive" spots={olives} sway={0.6} /><Instances model="treefar" spots={outside} cast={false} sway={1} /><Instances model="car" spots={CARS} /><Extras /><Instances model="lamp" spots={lamps} /></>;
}
/** Showroom exhibits, on plinths built in building.ts. */
const EXTRA: Record<string, Spot[]> = { robot: [{ x: -13.4, z: 38.4, y: 0.34, r: -0.7 }], charger: [{ x: -28.6, z: 40.2, y: 0.03, r: 0.3 }, { x: -38.6, z: 31.6, y: 0.03, r: 0.9 }], heatpump: [{ x: -13.2, z: 33.6, y: 0.34, r: -0.9 }], turbine: [{ x: -26.6, z: 30.2, y: 0.34, r: 0.2 }] };
const Extras = () => <>{Object.entries(EXTRA).map(([m, s]) => <Instances key={m} model={m} spots={s} />)}</>;
/** Stage wash, and the glow of the screens on the front rows. */
const STAGE: Lamp[] = [{ x: -38, z: -38.2, w: 20, d: 2.4, color: new THREE.Color('#fff0dc'), power: 1.25 }, { x: -38, z: -34.6, w: 15, d: 1.5, color: new THREE.Color('#5f8fe8'), power: 0.34 }, { x: 0, z: -39, w: 8, d: 2, color: new THREE.Color('#fff0dc'), power: 0.9 }, { x: 38, z: -38.6, w: 21, d: 1, color: new THREE.Color('#ffd9a0'), power: 0.55 }, ...lamps.map((l): Lamp => ({ x: l.x, z: l.z, w: 0.6, d: 0.6, color: new THREE.Color('#ffc98a'), power: 0.75 }))];
const CARS: Spot[] = [{ x: -33.5, z: 34.8, y: 0.24, r: 0.7 }, { x: -22, z: 36.4, y: 0.24, r: -0.5, color: 'silver' }];

function Shell() {
  const show = useStore((s) => s.exhibition), camera = useThree((s) => s.camera), b = useMemo(() => building(show.theme, show), [show]);
  useEffect(() => () => disposeGroup(b.root), [b]);
  useFrame(() => { const c = camera.position; for (const s of b.sides) s.g.visible = c.x * s.nx + c.z * s.nz > -s.d; b.high.visible = c.y < 8.4; });
  return <><primitive object={b.root} /><primitive object={b.high} /><Reflections material={b.plaza} /></>;
}
/** Stage screens and hanging sponsor banners. */
function Screens({ talks }: { talks: LiveTalk[] }) {
  const show = useStore((s) => s.exhibition), group = useMemo(() => {
    const g = new THREE.Group(), title = show.sponsors.find((s) => s.tier === 'title');
    const lit = (t: THREE.Texture, k: number) => new THREE.MeshStandardMaterial({ map: t, emissive: '#fff', emissiveMap: t, emissiveIntensity: k, roughness: 0.35 });
    for (const [id, cx, z, w, h] of [['conference', -38, -40.55, 17, 5.4], ['breakout', 0, -41.25, 7.2, 3.2]] as const) {
      const talk = talks.find((t) => t.stageId === id), base = title?.color ?? show.theme.sign;
      const t = signTexture(w, h, (c, W, H) => { const q = c.createLinearGradient(0, 0, W, H); q.addColorStop(0, mix(base, '#000000', 0.35)); q.addColorStop(0.55, base); q.addColorStop(1, mix(base, show.theme.accent, 0.6)); c.fillStyle = q; c.fillRect(0, 0, W, H); c.strokeStyle = 'rgba(255,255,255,.14)'; c.lineWidth = 0.03; for (let i = 0; i < 26; i++) { c.beginPath(); for (let x = 0; x <= W; x += W / 40) c.lineTo(x, H * 0.72 + Math.sin(x * 0.7 + i * 0.22) * (0.25 + i * 0.045) - i * 0.03); c.stroke(); } c.fillStyle = '#fff'; c.textAlign = 'left'; const a = talk?.title ?? show.name, px = fit(c, a, W * 0.84, H * 0.17, 800); c.fillText(a, W * 0.07, H * 0.38 + px * 0.1); c.globalAlpha = 0.85; const s = talk ? talk.speakerName : show.tagline; fit(c, s, W * 0.7, H * 0.085, 500); c.fillText(s, W * 0.07, H * 0.56); if (title) { c.font = `600 ${H * 0.055}px ${FONT}`; c.fillText(`Presented by ${title.name}`, W * 0.07, H * 0.9); } c.globalAlpha = 1; }, 90);
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), lit(t, 0.95)); m.position.set(cx, 1.05 + h / 2, z + 0.06); g.add(m); const f = new THREE.Mesh(new THREE.BoxGeometry(w + 0.2, h + 0.2, 0.1), new THREE.MeshStandardMaterial({ color: '#111318', roughness: 0.4 })); f.position.set(cx, 1.05 + h / 2, z); f.castShadow = true; g.add(f);
    }
    const list = show.sponsors.length ? [...show.sponsors].sort((a, b) => ['title', 'gold', 'partner'].indexOf(a.tier) - ['title', 'gold', 'partner'].indexOf(b.tier)) : [{ name: show.name, tagline: show.tagline, color: show.theme.sign }];
    [[-11, -15], [-11, 9], [15, -15], [15, 9], [-5.5, 20.5], [9.5, 20.5], [-12.6, -22], [16.6, -20]].forEach(([x, z], i) => {
      const s = list[i % list.length]!, t = signTexture(1.5, 4.2, (c, W, H) => { c.fillStyle = s.color; c.fillRect(0, 0, W, H); c.fillStyle = 'rgba(255,255,255,.1)'; c.beginPath(); c.moveTo(0, H * 0.72); c.lineTo(W, H * 0.52); c.lineTo(W, H); c.lineTo(0, H); c.fill(); c.fillStyle = '#fff'; c.textAlign = 'center'; const words = s.name.split(' '); words.slice(0, 3).forEach((q, j) => { const px = fit(c, q, W * 0.82, 0.36, 800); c.fillText(q, W / 2, H * 0.3 + j * 0.42 + px * 0.05); }); if (s.tagline) { fit(c, s.tagline, W * 0.86, 0.14, 500); c.fillText(s.tagline, W / 2, H * 0.86); } });
      const geo = new THREE.PlaneGeometry(1.5, 4.2, 12, 24), p = geo.attributes.position!; for (let k = 0; k < p.count; k++) { const u = p.getX(k), v = 1 - (p.getY(k) + 2.1) / 4.2; p.setZ(k, Math.sin(u * 3.1 + v * 1.2 + i) * 0.035 * (0.3 + v) + Math.sin(v * 5 + i) * 0.02); } geo.computeVertexNormals();
      const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ map: t, roughness: 0.82, side: THREE.DoubleSide })); m.position.set(x!, 3.3, z!); m.castShadow = true; g.add(m);
      const metal = new THREE.MeshStandardMaterial({ color: '#c0c5cc', metalness: 0.9, roughness: 0.32 }), add = (gg: THREE.BufferGeometry, X: number, Y: number, Zz: number, rz = 0) => { const o = new THREE.Mesh(gg, metal); o.position.set(X, Y, Zz); o.rotation.z = rz; o.castShadow = true; g.add(o); };
      add(new THREE.CylinderGeometry(0.03, 0.036, 5.7, 14), x! - 0.86, 2.85, z! - 0.02); add(new THREE.CylinderGeometry(0.018, 0.018, 1.72, 10), x! - 0.03, 5.44, z!, Math.PI / 2); add(new THREE.CylinderGeometry(0.012, 0.012, 1.62, 10), x! - 0.05, 1.18, z!, Math.PI / 2); add(new THREE.CylinderGeometry(0.34, 0.36, 0.05, 36), x! - 0.86, 0.025, z! - 0.02);
    });
    return g;
  }, [show, talks]);
  useEffect(() => () => disposeGroup(group), [group]);
  return <primitive object={group} />;
}

// ---------- Markers over the realistic scene ----------
const Bubble = ({ text, name }: { text: string; name: string }) => <div className="pointer-events-none w-max max-w-[250px] -translate-y-1/2 rounded-xl bg-[#101318]/92 px-3.5 py-2.5 text-[14px] leading-snug text-white shadow-lg"><p className="text-[12.5px] text-[#aab2c0]">{name}</p>{text.length > 150 ? `${text.slice(0, 148)}…` : text}</div>;
const Tag = ({ text, tone }: { text: string; tone?: boolean }) => <div className={`pointer-events-none whitespace-nowrap rounded-md px-2 py-0.5 text-[12.5px] font-semibold text-white ${tone ? 'bg-[#b45309]' : 'bg-[#101318]/80'}`}>{text}</div>;
function Markers() {
  const accent = useStore((s) => s.exhibition.theme.accent), walk = useStore((s) => s.walk), others = useStore((s) => s.others), sel = useStore((s) => s.selection);
  const ring = useRef<THREE.Mesh>(null), picked = sel?.kind === 'booth' ? BOOTHS.find((b) => b.id === sel.id) : null;
  useFrame(() => { ring.current?.position.set(me.x, 0.035, me.z); });
  return <>
    <mesh ref={ring} rotation={[-Math.PI / 2, 0, 0]}><ringGeometry args={[0.44, 0.475, 72]} /><meshBasicMaterial color={accent} transparent opacity={0.9} depthWrite={false} toneMapped={false} /></mesh>
    {walk && <Route walk={walk} accent={accent} />}{Object.values(others).slice(0, 60).map((o) => <Other key={o.p.card.agentId} o={o} />)}
    {picked && <mesh rotation={[-Math.PI / 2, 0, 0]} position={[picked.x, 0.05, picked.z]}><ringGeometry args={[4.12, 4.24, 4, 1, Math.PI / 4]} /><meshBasicMaterial color={accent} toneMapped={false} depthWrite={false} /></mesh>}
  </>;
}
function Other({ o }: { o: OnFloor }) {
  const g = useRef<THREE.Group>(null), id = o.p.card.agentId; useFrame(() => { const q = track(o.position, o.walk); g.current?.position.set(q.x + side(id), 0, q.z + 0.35); });
  return <group ref={g}><mesh position={[0, 0.95, 0]} visible={false} onClick={(e) => { e.stopPropagation(); if (e.delta < 6) set({ selection: { kind: 'person', id } }); }}><capsuleGeometry args={[0.4, 1.2]} /></mesh></group>;
}
/** Everything with words. It sits beside the canvas, not in it. */
function Words() {
  const speech = useStore((s) => s.speech), name = useStore((s) => s.profile?.displayName ?? ''), overview = useStore((s) => s.camera === 'overview'), others = useStore((s) => s.others), booth = speech && BOOTHS.find((b) => b.id === speech.boothId);
  return <div className="pointer-events-none absolute inset-0 overflow-hidden">
    <Label at={() => [me.x, 2.28, me.z]} z={20}>{speech?.speaker === 'agent' ? <Bubble text={speech.text} name={speech.name} /> : overview ? <Tag text={name} tone /> : null}</Label>
    {speech?.speaker === 'rep' && booth && <Label at={() => [booth.x + 0.15, 2.3, booth.z + 1.7]} z={20}><Bubble text={speech.text} name={speech.name} /></Label>}
    {Object.values(others).slice(0, 60).map((o) => <Label key={o.p.card.agentId} at={() => { const s = get().others[o.p.card.agentId] ?? o, q = track(s.position, s.walk); return [q.x + side(o.p.card.agentId), 2.24, q.z + 0.35]; }}><Tag text={o.p.card.name} /></Label>)}
  </div>;
}
/** A slim projected line on the floor with soft chevrons, fading ahead of the agent. */
function Route({ walk, accent }: { walk: Walk; accent: string }) {
  const ref = useRef<THREE.InstancedMesh>(null), n = Math.min(150, Math.max(1, Math.floor(pathLength(walk.points) / 1.5))), o = useMemo(() => new THREE.Object3D(), []), shape = useMemo(() => new THREE.ShapeGeometry(new THREE.Shape([[-0.3, -0.16], [0, 0.12], [0.3, -0.16], [0.3, -0.03], [0, 0.25], [-0.3, -0.03]].map(([x, y]) => new THREE.Vector2(x, y)))).rotateX(-Math.PI / 2).rotateY(Math.PI), []);
  const c = useMemo(() => new THREE.Color(), []), base = useMemo(() => new THREE.Color(accent), [accent]);
  useFrame(() => { const s = get(), done = track(s.position, s.walk).done, t = now() / 1000; for (let i = 0; i < n; i++) { const at = (i + 0.5) * 1.5, p = pointAlong(walk.points, at), ahead = at - done, k = ahead < 0.7 ? 0 : Math.max(0.12, 1 - ahead / 42) * (0.72 + 0.28 * Math.sin(t * 3 - i * 0.7)); o.position.set(p.position[0], 0.04, p.position[1]); o.rotation.y = p.heading; o.scale.setScalar(k > 0 ? 0.35 + 0.75 * k : 0); o.updateMatrix(); ref.current!.setMatrixAt(i, o.matrix); ref.current!.setColorAt(i, c.copy(base)); } ref.current!.instanceMatrix.needsUpdate = true; if (ref.current!.instanceColor) ref.current!.instanceColor.needsUpdate = true; });
  return <instancedMesh key={n} ref={ref} args={[shape, undefined, n]} frustumCulled={false}><meshBasicMaterial transparent opacity={0.85} depthWrite={false} toneMapped={false} side={THREE.DoubleSide} /></instancedMesh>;
}
/** Invisible boxes that make stands and hall signs clickable without testing every polygon. */
function Targets() {
  const click = (kind: 'booth' | 'hall', id: string) => ({ onClick: (e: { stopPropagation: () => void; delta: number }) => { e.stopPropagation(); if (e.delta < 6) set({ selection: { kind, id } }); }, onPointerOver: () => { document.body.style.cursor = 'pointer'; }, onPointerOut: () => { document.body.style.cursor = ''; } });
  return <>{BOOTHS.map((b) => <mesh key={b.id} position={[b.x, 1.6, b.z]} visible={false} {...click('booth', b.id)}><boxGeometry args={[6, 3.2, 5]} /></mesh>)}{HALLS.map((h) => <mesh key={h.id} position={[h.sign[0], 3.3, h.sign[1] + 0.5]} visible={false} {...click('hall', h.id)}><boxGeometry args={[11, 2, 0.6]} /></mesh>)}</>;
}

// ---------- Camera and light ----------
export const lab: { gl?: THREE.WebGLRenderer; posed?: boolean;  camera: null | { p: [number, number, number]; t: [number, number, number]; fov?: number } } = { camera: null };
function Rig({ manual }: { manual?: boolean }) {
  const { camera, size, gl } = useThree(); if (manual) lab.gl = gl;
  const controls = useRef<Controls>(null), mode = useStore((s) => s.camera), narrow = size.width < 700, look = useRef(new THREE.Vector3()), want = useRef(new THREE.Vector3()), aim = useRef(new THREE.Vector3()), last = useRef(now()), shot = useRef({ id: '', side: 1 }), reach = useRef(4.3);
  useEffect(() => { const c = camera as THREE.PerspectiveCamera; c.fov = mode === 'overview' ? 32 : narrow ? 64 : 46; c.updateProjectionMatrix(); if (mode === 'overview') { const k = narrow ? 1.15 : 1; camera.position.set(me.x + 15 * k, 34 * k, me.z + 40 * k); controls.current?.target.set(me.x, 0, me.z - 2); } else { camera.position.set(me.x - Math.sin(me.heading) * 5, 2.7, me.z - Math.cos(me.heading) * 5); aim.current.set(me.x, 1.5, me.z); } }, [mode, narrow]);
  useFrame(() => {
    const t = now(), dt = Math.min(0.5, Math.max(0, (t - last.current) / 1000)); last.current = t;
    if (lab.camera) { const c = camera as THREE.PerspectiveCamera; camera.position.set(...lab.camera.p); if (lab.camera.fov && c.fov !== lab.camera.fov) { c.fov = lab.camera.fov; c.updateProjectionMatrix(); } camera.lookAt(...lab.camera.t); return; }
    if (mode === 'overview') { const c = controls.current; if (c && get().tracking) { const k = 1 - Math.exp(-dt * 3), dx = (me.x - c.target.x) * k, dz = (me.z - 2 - c.target.z) * k; c.target.x += dx; c.target.z += dz; camera.position.x += dx; camera.position.z += dz; } return; }
    const s = Math.sin(me.heading), c = Math.cos(me.heading), at = !get().walk && get().placeId?.startsWith('booth') ? get().placeId : null; if (!at) shot.current.id = '';
    // While talking, frame both people from the aisle. Otherwise follow over the shoulder.
    if (at) {
      if (shot.current.id !== at) { // first frame at this stand: pick the side with the fewest people in the way
        const cost = (sx: number) => { let n = 0; for (const a of standing.list) { if (a.action === 'sit' || Math.hypot(a.x - me.x, a.z - me.z) < 0.3) continue; for (let k = 0; k <= 1; k += 0.125) { const x = me.x + sx * 2.9 * (1 - k), z = me.z + 1.9 - k * 2.6, d = Math.hypot(a.x - x, a.z - z); if (d < 0.62) n += 1.4 - k; } } return n; };
        shot.current = { id: at, side: cost(1) <= cost(-1) ? 1 : -1 };
      }
      const q = shot.current.side; if (narrow) { want.current.set(me.x + q * 2.75, 1.85, me.z + 2.3); look.current.set(me.x + q * 0.05, 1.22, me.z - 0.95); } else { want.current.set(me.x + q * 2.9, 1.95, me.z + 1.9); look.current.set(me.x - q * 0.25, 1.36, me.z - 1.25); }
    }
    else { const h = HALLS.find((q) => me.x > q.x0 && me.x < q.x1 && me.z > q.z0 && me.z < q.z1); 
      // Come closer when a tree or a person would be between the camera and the agent.
      const blocked = (d: number) => { const cx = me.x - s * d + c * 0.55, cz = me.z - c * d - s * 0.55; if (trees.some((t) => Math.hypot(t.x - cx, t.z - cz) < 2.75) || olives.some((t) => Math.hypot(t.x - cx, t.z - cz) < 2.1)) return true; for (let k = 0; k < 1; k += 0.2) { const px = cx + (me.x - cx) * k, pz = cz + (me.z - cz) * k; if (BOOTHS.some((b) => Math.abs(px - b.x) < 3.25 && Math.abs(pz - b.z) < 2.75)) return true; } return standing.list.some((a) => { const mx = a.x - me.x, mz = a.z - me.z; if (mx * mx + mz * mz < 0.09 || a.action === 'sit') return false; const ax = a.x - cx, az = a.z - cz, lx = me.x - cx, lz = me.z - cz, t = Math.max(0, Math.min(0.8, (ax * lx + az * lz) / (lx * lx + lz * lz))); return Math.hypot(ax - lx * t, az - lz * t) < 0.62; }); };
      const goal = [4.3, 3.5, 2.8, 2.2, 1.7].find((d) => !blocked(d)) ?? 1.3; reach.current += (goal - reach.current) * (1 - Math.exp(-dt * (goal < reach.current ? 5 : 1.1))); const r = reach.current;
      let x = me.x - s * r + c * 0.55, z = me.z - c * r - s * 0.55; if (h) { x = Math.min(h.x1 - 0.6, Math.max(h.x0 + 0.6, x)); z = Math.min(h.z1 - 0.6, Math.max(h.z0 + 0.6, z)); } want.current.set(x, 2.35, z); look.current.set(me.x + s * 3, 1.45, me.z + c * 3); }
    const k = 1 - Math.exp(-dt * (at ? 1.7 : 3.4)); camera.position.lerp(want.current, k); aim.current.lerp(look.current, 1 - Math.exp(-dt * (at ? 2.2 : 5))); camera.lookAt(aim.current);
  }, -2);
  return mode === 'overview' && !manual ? <MapControls ref={controls as never} minDistance={7} maxDistance={120} maxPolarAngle={1.36} zoomSpeed={0.8} enableDamping dampingFactor={0.09} onStart={() => set({ tracking: false })} /> : null;
}
function Lights({ quality }: { quality: Quality }) {
  const L = useStore((s) => s.exhibition.theme.lighting), k = SKY[L], sun = useRef<THREE.DirectionalLight>(null), fill = useRef<THREE.DirectionalLight>(null), gl = useThree((s) => s.gl), camera = useThree((s) => s.camera), n = useRef(0);
  useEffect(() => { uniforms.expoGain.value = k.gain; gl.shadowMap.autoUpdate = false; gl.shadowMap.needsUpdate = true; }, [k, gl]);
  // The overhead shadow map covers just the area in view, so contact shadows stay sharp close up. It moves in whole texels to avoid shimmer.
  useFrame(() => {
    const f = fill.current; if (f) { const y = camera.position.y, d = new THREE.Vector3(); camera.getWorldDirection(d); const reach = Math.min(70, Math.max(6, d.y < -0.05 ? y / -d.y : 26)), cx = camera.position.x + d.x * reach * (y < 7 ? 0.5 : 1), cz = camera.position.z + d.z * reach * (y < 7 ? 0.5 : 1), span = y < 7 ? 22 : Math.min(74, 16 + reach * 0.85), cam = f.shadow.camera, texel = (span * 2) / f.shadow.mapSize.x, sx = Math.round(cx / texel) * texel, sz = Math.round(cz / texel) * texel, q = Math.round(span / 4) * 4; if (cam.right !== q) { cam.left = cam.bottom = -q; cam.right = cam.top = q; cam.updateProjectionMatrix(); } f.position.set(sx + 5, 40, sz + 9); f.target.position.set(sx, 0, sz); f.target.updateMatrixWorld(); }
    if (n.current++ % (quality === 2 ? 1 : quality === 1 ? 2 : 4) === 0) gl.shadowMap.needsUpdate = true;
  });
  const map = quality === 2 ? 4096 : quality === 1 ? 2048 : 1024;
  return <>
    <directionalLight ref={sun} color={k.sun} intensity={k.sunI} position={k.sunAt as unknown as [number, number, number]} castShadow={quality > 0 && k.sunI > 0} shadow-mapSize={[map, map]} shadow-bias={-0.0003} shadow-normalBias={0.04} shadow-radius={3}><orthographicCamera attach="shadow-camera" args={[-58, 58, 50, -50, 5, 150]} /></directionalLight>
    <directionalLight ref={fill} color="#fff4e6" intensity={k.fill} castShadow shadow-mapSize={[map, map]} shadow-bias={-0.0004} shadow-normalBias={0.03} shadow-radius={4}><orthographicCamera attach="shadow-camera" args={[-30, 30, 30, -30, 33, 60]} /></directionalLight>
    <Suspense fallback={null}><Env lighting={L} /></Suspense>
  </>;
}
export const Env = ({ lighting }: { lighting: keyof typeof SKY }) => <Environment files={`/env/${lighting === 'night' ? 'night' : 'hall'}.exr`} environmentIntensity={SKY[lighting].env} />;
function Effects({ quality }: { quality: Quality }) {
  linearTarget.value = quality ? 1 : 0;
  if (quality === 0) return null;
  return <EffectComposer multisampling={quality === 2 ? 4 : 0} enableNormalPass={false}>
    <N8AO aoRadius={0.9} distanceFalloff={0.6} intensity={quality === 2 ? 2.6 : 2.1} quality={quality === 2 ? 'high' : 'medium'} halfRes={quality < 2} color="#1a1512" />
    <Bloom intensity={0.32} luminanceThreshold={1.05} luminanceSmoothing={0.25} mipmapBlur radius={0.6} />
    <ToneMapping mode={ToneMappingMode.AGX} /><BrightnessContrast brightness={-0.015} contrast={0.16} /><HueSaturation saturation={0.12} hue={0} />{quality < 2 ? <SMAA /> : <></>}<Vignette offset={0.32} darkness={0.36} />
  </EffectComposer>;
}
function guess(): Quality { const m = window.innerWidth < 760 || /Android|iPhone|iPad/i.test(navigator.userAgent); return m ? 0 : (navigator.hardwareConcurrency ?? 4) >= 8 && Math.min(devicePixelRatio, 2) * window.innerWidth < 4200 ? 2 : 1; }
export default function Scene({ talks, quality: forced, manual }: { talks: LiveTalk[]; quality?: Quality; manual?: boolean }) {
  const lighting = useStore((s) => s.exhibition.theme.lighting), sky = SKY[lighting], [quality, setQuality] = useState<Quality>(forced ?? guess()), [scale, setScale] = useState(1), [epoch, setEpoch] = useState(0);
  const slower = () => { if (forced !== undefined) return; if (scale > 0.8) setScale(0.8); else if (quality > 0) { setQuality((q) => (q - 1) as Quality); setScale(1); } else setScale(0.65); };
  const max = quality === 2 ? 1.75 : quality === 1 ? 1.5 : 1.75;
  // Without effects the canvas needs its own antialiasing and tone mapping, which are fixed at creation, so that switch starts a new canvas.
  return <><Canvas key={`${quality ? 'effects' : 'plain'}${epoch}`} onCreated={({ gl }) => {
    // Browsers can take the graphics device away, for example from a background tab. Every sign is a drawn canvas that may be wiped too, so build the hall afresh.
    const el = gl.domElement; el.addEventListener('webglcontextrestored', () => { forgetLights(); setEpoch((n) => n + 1); }, { once: true });
  }} shadows frameloop={manual ? 'never' : 'always'} dpr={Math.min(devicePixelRatio, max) * scale} camera={{ fov: 32, near: 0.25, far: 420, position: [17, 34, 47] }} gl={{ alpha: false, antialias: quality === 0, powerPreference: 'high-performance', toneMapping: quality === 0 ? THREE.AgXToneMapping : THREE.NoToneMapping, toneMappingExposure: sky.exposure }} onPointerMissed={() => set({ selection: null })}>
    <color attach="background" args={[sky.bg]} /><fog attach="fog" args={[sky.bg, 95, 260]} />{!manual && <PerformanceMonitor onDecline={slower} flipflops={3} />}
    <Sky lighting={lighting} /><Rig manual={manual} /><Lights quality={quality} />
    <Shell /><Screens talks={talks} />
    <Suspense fallback={null}><Stands quality={quality} onLamps={(l) => bakeLight([...l, ...STAGE])} /></Suspense><Suspense fallback={null}><Furniture /></Suspense>
    <Water accent={useStore((s) => s.exhibition.theme.accent)} /><People quality={quality} talks={talks} /><Markers /><Targets /><PlaceLabels /><Effects quality={quality} />
  </Canvas><Words /></>;
}

/** Where someone is right now, for the map. */
export const whereIs = (position: Vec2, walk: Walk | null): { position: Vec2 } => { const t = track(position, walk); return { position: [t.x, t.z] }; };
