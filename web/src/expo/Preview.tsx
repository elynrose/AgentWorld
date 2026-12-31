import { OrbitControls } from '@react-three/drei';
import { Canvas, useThree } from '@react-three/fiber';
import { Suspense, useEffect, useMemo } from 'react';
import * as THREE from 'three';
import type { BoothDesign } from '../../../shared/src/exhibition';
import { HALLS, type Booth } from '../../../shared/src/world';
import { useStore } from '../lib/store';
import { buildBooth } from './booth';
import { MATS, disposeGroup } from './kit';
import { bakeLight, uniforms } from './light';
import { mix } from './graphics';
import { Instances } from './models';
import { Env } from './Scene';

/** The stand being designed, built with exactly the same code and light as in the hall. */
export default function Preview({ booth, design }: { booth: Booth; design: BoothDesign }) {
  const carpet = useStore((s) => s.exhibition.theme.carpet), hall = HALLS.find((h) => h.id === booth.hallId)!; void hall;
  return <Canvas shadows dpr={[1, 2]} camera={{ position: [booth.x + 4.6, 3.6, booth.z + 10], fov: 36, near: 0.2, far: 80 }} gl={{ toneMapping: THREE.AgXToneMapping, toneMappingExposure: 1.12 }}>
    <color attach="background" args={['#2a2d34']} /><fog attach="fog" args={['#2a2d34', 16, 34]} />
    <directionalLight position={[booth.x + 4, 12, booth.z + 8]} intensity={1.9} color="#fff4e6" castShadow shadow-mapSize={[2048, 2048]} shadow-bias={-0.0004} shadow-normalBias={0.02} shadow-radius={4} target-position={[booth.x, 0, booth.z]}><orthographicCamera attach="shadow-camera" args={[-7, 7, 7, -7, 1, 30]} /></directionalLight>
    <Env lighting="day" /><Suspense fallback={null}><Stand booth={booth} design={design} carpet={carpet} /></Suspense>
    <OrbitControls target={[booth.x, 1.35, booth.z]} minPolarAngle={0.5} maxPolarAngle={1.5} minDistance={5} maxDistance={17} enablePan={false} enableDamping />
  </Canvas>;
}
function Stand({ booth, design, carpet }: { booth: Booth; design: BoothDesign; carpet: string }) {
  const key = JSON.stringify(design), b = useMemo(() => buildBooth(booth, design, false, 3 + Number(booth.number), 2048, false), [key, booth]), gl = useThree((s) => s.gl);
  const floor = useMemo(() => { const g = new THREE.PlaneGeometry(40, 40), u = g.attributes.uv!; for (let i = 0; i < u.count; i++) u.setXY(i, u.getX(i) * 40, u.getY(i) * 40); const m = MATS.carpet.clone(); m.vertexColors = false; m.color.set(mix(carpet, '#ffffff', 0.1)); return new THREE.Mesh(g, m); }, [carpet]);
  useEffect(() => { bakeLight(b.lamps); uniforms.expoGain.value = 0.9; gl.shadowMap.needsUpdate = true; return () => { disposeGroup(b.group); b.sheet.dispose(); b.mats.forEach((m) => m.dispose()); }; }, [b, gl]);
  return <><primitive object={b.group} /><primitive object={floor} rotation={[-Math.PI / 2, 0, 0]} position={[booth.x, 0, booth.z]} receiveShadow />{Object.entries(b.spots).map(([m, s]) => <Instances key={m} model={m} spots={s} />)}</>;
}
