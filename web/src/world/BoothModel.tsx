import { useMemo } from 'react';
import * as THREE from 'three';
import { contrast, type BoothDesign } from '../../../shared/src/exhibition';
import { BOOTH, type Booth } from '../../../shared/src/world';
import { Model, Person, Sign, useSign, type Look } from './parts';

const { w: W, d: D } = BOOTH, H = 2.9;
const LIGHT = { neutral: '#ffffff', warm: '#ffd9a0', cool: '#b9dcff', spotlit: '#ffffff' };
const Box = ({ s, p, c, r = 0.6, m = 0, e = 0, rot }: { s: [number, number, number]; p: [number, number, number]; c: string; r?: number; m?: number; e?: number; rot?: [number, number, number] }) => <mesh position={p} rotation={rot} castShadow receiveShadow><boxGeometry args={s} /><meshStandardMaterial color={c} roughness={r} metalness={m} emissive={c} emissiveIntensity={e} /></mesh>;

export function vendorDesign(b: Booth): BoothDesign {
  const gym = b.keywords.includes('gym'), n = Number(b.number);
  return { company: b.company, tagline: b.sector, sector: b.sector, style: b.style, color: b.color, accent: b.accent, floor: gym ? '#3a3b40' : ['#d9cbb4', '#c9ced6', '#b99b78', '#e4dfd6'][n % 4]!, lighting: 'neutral',
    props: gym ? [{ kind: 'treadmill', x: -2, z: 0.5, rotation: 180 }, { kind: 'rack', x: 1.55, z: -1.1, rotation: 0 }, { kind: 'plant', x: 2.5, z: 2, rotation: 0 }] : n % 3 === 0 ? [{ kind: 'counter', x: -1.6, z: 0.6, rotation: 0 }, { kind: 'table', x: 1.6, z: -0.6, rotation: 0 }, { kind: 'plant', x: -2.5, z: -1.8, rotation: 0 }]
      : n % 3 === 1 ? [{ kind: 'counter', x: 1.5, z: 0.7, rotation: 0 }, { kind: 'kiosk', x: -2.1, z: 0.9, rotation: 20 }, { kind: 'shelf', x: -1.2, z: -1.95, rotation: 0 }] : [{ kind: 'sofa', x: -1.5, z: -0.9, rotation: 0 }, { kind: 'plinth', x: 1.7, z: 0.5, rotation: 0 }, { kind: 'screen', x: 1.5, z: -1.8, rotation: 0 }] };
}
function Prop({ p, d }: { p: BoothDesign['props'][number]; d: BoothDesign }) {
  const at = { position: [p.x, 0.1, p.z] as [number, number, number], rotation: [0, (p.rotation * Math.PI) / 180, 0] as [number, number, number] }, c = p.color ?? d.color;
  switch (p.kind) {
    case 'counter': return <group {...at}><Box s={[1.7, 1, 0.6]} p={[0, 0.5, 0]} c={c} /><Box s={[1.8, 0.05, 0.7]} p={[0, 1.02, 0]} c="#f1efea" r={0.35} /><Box s={[1.7, 0.05, 0.02]} p={[0, 0.12, 0.31]} c={d.accent} e={0.5} /></group>;
    case 'screen': return <group {...at}><Box s={[1.9, 1.1, 0.07]} p={[0, 1.55, 0]} c="#14161b" r={0.3} /><Box s={[1.78, 0.98, 0.02]} p={[0, 1.55, 0.04]} c={p.color ?? '#4d9bff'} e={0.9} /><Box s={[0.08, 1.1, 0.08]} p={[0, 0.5, -0.02]} c="#2a2d34" m={0.4} /><Box s={[0.8, 0.04, 0.5]} p={[0, 0.02, 0]} c="#2a2d34" /></group>;
    case 'plinth': return <group {...at}><Box s={[0.8, 0.9, 0.8]} p={[0, 0.45, 0]} c="#efece5" /><mesh position={[0, 1.18, 0]} rotation={[0.5, 0.6, 0]} castShadow><octahedronGeometry args={[0.26]} /><meshStandardMaterial color={c} roughness={0.25} metalness={0.5} /></mesh></group>;
    case 'rug': return <mesh {...at} position={[p.x, 0.105, p.z]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow><circleGeometry args={[1.2, 32]} /><meshStandardMaterial color={c} roughness={1} /></mesh>;
    case 'treadmill': case 'rack': return <Model name={p.kind} {...at} colors={{ accent: d.color }} />;
    default: return <Model name={p.kind} {...at} colors={p.kind === 'sofa' ? { fabric: c } : undefined} />;
  }
}
/** Draws any booth from its design data. Vendors, users and agents all use the same parts. */
export function BoothModel({ d, look, talking }: { d: BoothDesign; look?: Look; talking?: boolean }) {
  const small = d.tagline ? [{ text: d.company, size: 0.5, weight: 800 }, { text: d.tagline, size: 0.22, weight: 500 }] : [{ text: d.company, size: 0.55, weight: 800 }];
  const trim = contrast(d.color, d.accent) > 1.4 ? d.accent : '#ffffff', wallText = useSign(small, 'none', d.accent, 4.6, 1.1), glow = LIGHT[d.lighting];
  const arch = useMemo(() => { const s = new THREE.Shape(); s.absarc(0, 0, 3, 0, Math.PI, false); s.absarc(0, 0, 2.35, Math.PI, 0, true); return new THREE.ExtrudeGeometry(s, { depth: 1.1, bevelEnabled: false, curveSegments: 28 }); }, []);
  const back = (h: number, sign = true) => <><Box s={[W, h, 0.14]} p={[0, h / 2, -D / 2 + 0.07]} c={d.color} />{sign && <mesh position={[0, h - 0.75, -D / 2 + 0.15]}><planeGeometry args={[4.6, 1.1]} /><meshStandardMaterial map={wallText} emissiveMap={wallText} emissive="#fff" emissiveIntensity={0.3} transparent /></mesh>}</>;
  return <group>
    <Box s={[W, 0.1, D]} p={[0, 0.05, 0]} c={d.floor} r={0.9} /><Box s={[W, 0.03, 0.08]} p={[0, 0.1, D / 2 - 0.04]} c={trim} e={0.4} />
    {d.style === 'wall' && <>{back(H)}<Box s={[0.12, H, 2.7]} p={[-W / 2 + 0.06, H / 2, -D / 2 + 1.35]} c={d.color} /><Box s={[0.12, 1.1, 2.7]} p={[W / 2 - 0.06, 0.55, -D / 2 + 1.35]} c={d.color} /><Box s={[W, 0.12, 0.5]} p={[0, H + 0.02, -D / 2 + 0.25]} c={trim} /></>}
    {d.style === 'arch' && <>{back(2.3, false)}<mesh geometry={arch} position={[0, 0.1, -D / 2 + 0.2]} castShadow receiveShadow><meshStandardMaterial color={d.color} roughness={0.55} /></mesh><Sign lines={[{ text: d.company, size: 0.42, weight: 800 }]} bg={d.color} fg={d.accent} w={3.6} h={0.7} depth={0.1} position={[0, 2.62, -D / 2 + 1.36]} /></>}
    {d.style === 'curve' && <><mesh position={[0, H / 2, 0.8]} castShadow receiveShadow><cylinderGeometry args={[3.3, 3.3, H, 32, 1, true, Math.PI - 1.05, 2.1]} /><meshStandardMaterial color={d.color} roughness={0.5} side={THREE.DoubleSide} /></mesh><Sign lines={small} bg={d.color} fg={d.accent} w={4.4} h={0.95} depth={0.1} position={[0, H + 0.1, -1.72]} /></>}
    {d.style === 'truss' && <>{back(2.2)}{[[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([x, z]) => <Truss key={`${x}${z}`} x={x! * (W / 2 - 0.2)} z={z! * (D / 2 - 0.2)} />)}
      {[1, -1].map((s) => <Box key={s} s={[0.24, 0.6, D]} p={[s * (W / 2 - 0.12), H + 0.15, 0]} c={d.color} />)}<Box s={[W, 0.6, 0.24]} p={[0, H + 0.15, -D / 2 + 0.12]} c={d.color} /><Sign lines={[{ text: d.company, size: 0.44, weight: 800 }]} bg={d.color} fg={d.accent} w={W} h={0.6} depth={0.24} position={[0, H + 0.15, D / 2 - 0.12]} /></>}
    {d.props.map((p, i) => <Prop key={i} p={p} d={d} />)}
    {look && <Person look={look} talking={talking} position={[0.1, 0.1, 1.5]} />}
    {d.lighting !== 'neutral' && <pointLight position={[0, 3, 0.6]} color={glow} intensity={d.lighting === 'spotlit' ? 26 : 14} distance={7} decay={1.8} />}
  </group>;
}
const Truss = ({ x, z }: { x: number; z: number }) => <group position={[x, 0, z]}>{[[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([a, b]) => <Box key={`${a}${b}`} s={[0.045, H, 0.045]} p={[a! * 0.12, H / 2, b! * 0.12]} c="#c5cad2" r={0.35} m={0.6} />)}{Array.from({ length: 7 }, (_, i) => <Box key={i} s={[0.32, 0.03, 0.27]} p={[0, 0.25 + i * 0.4, 0]} c="#aab0b9" r={0.35} m={0.6} rot={[0, 0, i % 2 ? 0.7 : -0.7]} />)}</group>;
const LOOKS = [['#6b4226', '#17110d', '#1c2030'], ['#c98d62', '#2a1a12', '#23262e'], ['#e3b48f', '#5b3a1e', '#2d3138'], ['#7a4b2c', '#14100e', '#1c2030'], ['#a56b43', '#231710', '#23262e']] as const;
const LONG_HAIR = new Set(['Ama', 'Mia', 'Lena', 'Rosa', 'Ines', 'Greta', 'Dr.', 'Sofia', 'Efua', 'Priya', 'Yuki', 'Nora', 'Tara']);
export function repLook(b: Booth): Look {
  const n = Number(b.number), [skin, hair, legs] = LOOKS[n % LOOKS.length]!;
  return { model: LONG_HAIR.has(b.rep.split(' ')[0]!) ? 'person-b' : n % 2 ? 'person-a' : 'person-c', colors: { skin, hair, legs, top: '#1b1d23', sleeve: '#1b1d23' } };
}
