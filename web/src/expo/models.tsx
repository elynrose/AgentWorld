import { useGLTF } from '@react-three/drei';
import { useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { surface } from './kit';
import './light';

export interface Spot { x: number; z: number; y?: number; r?: number; s?: number; color?: string }
export const load = (n: string) => useGLTF(`/models/${n}.glb`, false, false);
/** Many copies of a model in a few draw calls. */
export function Instances({ model, spots, cast = true, sway = 0 }: { model: string; spots: Spot[]; cast?: boolean; sway?: number }) {
  const { scene } = load(model);
  const meshes = useMemo(() => { scene.traverse((o) => { const g = (o as THREE.Mesh).geometry; if ((o as THREE.Mesh).isMesh && !g.attributes.uv) { const p = g.attributes.position!, uv = new Float32Array(p.count * 2); for (let i = 0; i < p.count; i++) { uv[i * 2] = p.getX(i) * 0.8; uv[i * 2 + 1] = (p.getZ(i) + p.getY(i)) * 0.8; } g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); } }); const out: THREE.Mesh[] = []; scene.updateMatrixWorld(true); scene.traverse((o) => { if ((o as THREE.Mesh).isMesh) out.push(o as THREE.Mesh); }); return out; }, [scene]);
  const paints = useMemo(() => [...new Set(spots.map((s) => s.color ?? ''))].map((c) => [c, spots.filter((s) => (s.color ?? '') === c)] as const), [spots]);
  return <>{model === 'car' ? paints.flatMap(([c, l]) => meshes.map((m) => <Batch key={m.uuid + c} mesh={m} spots={l} cast={cast} sway={0} paint={c} />)) : meshes.map((m) => <Batch key={m.uuid} mesh={m} spots={spots} cast={cast} sway={sway} />)}</>;
}
export const wind = { value: 0 };
function Batch({ mesh, spots, cast, sway, paint }: { paint?: string; mesh: THREE.Mesh; spots: Spot[]; cast: boolean; sway: number }) {
  const ref = useRef<THREE.InstancedMesh>(null), src = mesh.material as THREE.MeshStandardMaterial, leafy = src.name === 'leaf';
  // Plants need real metres for shading and sway, so their packed positions are unpacked once.
  const geo = useMemo(() => { if (!leafy) return mesh.geometry; const g = mesh.geometry.clone(); for (const k of ['position', 'normal'] as const) { const a = g.attributes[k]!, f = new Float32Array(a.count * 3); for (let i = 0; i < a.count; i++) f.set([a.getX(i), a.getY(i), a.getZ(i)], i * 3); g.setAttribute(k, new THREE.BufferAttribute(f, 3)); } return g.applyMatrix4(mesh.matrixWorld); }, [mesh, leafy]);
  const mat = useMemo(() => {
    const m = src.clone();
    if (paint !== undefined) { // the sample car: plain number plate, tinted glass, two different colours
      if (src.name === 'License') { m.map = null; m.color.set('#e9e9e4'); m.roughness = 0.5; m.metalness = 0; }
      if (src.name === 'Glass') { m.color.set('#0b0e12'); m.opacity = 0.82; m.roughness = 0.03; m.envMapIntensity = 1.2; }
      if (src.name.startsWith('Paint 1')) { m.color.set(paint === 'silver' ? '#9aa3ad' : '#8e1016'); m.normalMap = null; m.metalness = paint === 'silver' ? 0.75 : 0.35; m.roughness = 0.34; }
    }
    if (/^(oakwood|beech|walnutw|wood)$/.test(src.name) && mesh.geometry.attributes.uv) { const w = src.name === 'walnutw' ? 'walnut' : 'oak'; m.map = surface(w, true, 1); m.roughnessMap = surface(`${w}-r`, false, 1); m.color.set('#ffffff'); }
    if (leafy) {
      geo.computeBoundingBox(); const bb = geo.boundingBox!, crown = (bb.max.y + bb.min.y) / 2;
      m.shadowSide = THREE.DoubleSide; m.envMapIntensity = 0.5; m.roughness = 0.58; m.color.multiplyScalar(0.62);
      // Light passing through leaves, and a slow stir from the air handling.
      m.onBeforeCompile = (s, r) => {
        THREE.MeshStandardMaterial.prototype.onBeforeCompile.call(m, s, r); s.uniforms.uWind = wind; s.uniforms.uSway = { value: sway };
        s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform float uWind, uSway;').replace('#include <begin_vertex>', '#include <begin_vertex>\n#ifdef USE_INSTANCING\n float ph = instanceMatrix[3].x + instanceMatrix[3].z; transformed += uSway * vec3(sin(uWind * 1.1 + position.y * 1.7 + ph), 0., cos(uWind * .9 + position.x * 2.1 + ph)) * .02 * position.y;\n#endif');
        s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\n varying vec3 vCrown; varying vec3 vLeaf;').replace('#include <begin_vertex>', '#include <begin_vertex>\n vCrown = position; vLeaf = position + (instanceMatrix[3].xyz);');
        s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\n varying vec3 vCrown, vLeaf; float hs(vec3 p){ return fract(sin(dot(floor(p), vec3(12.99, 78.23, 37.72))) * 43758.5); }')
          // Alpha-tested leaves lose coverage in small mip levels and trees go bald with distance, so alpha is boosted by mip level and sharpened to one pixel.
          .replace('#include <alphatest_fragment>', `{ vec2 tx = vMapUv * vec2(textureSize(map, 0)); float lod = .5 * log2(max(dot(dFdx(tx), dFdx(tx)), dot(dFdy(tx), dFdy(tx)))); float al = diffuseColor.a * (1. + max(0., lod) * .34); diffuseColor.a = clamp((al - .42) / max(fwidth(al), .06) + .5, 0., 1.); if (diffuseColor.a < .5) discard; }`)
          .replace('#include <map_fragment>', '#include <map_fragment>\n { float v = hs(vLeaf * 5.), w = hs(vLeaf * 1.6 + 9.); diffuseColor.rgb *= mix(vec3(.72, .80, .62), vec3(1.12, 1.08, .92), v) * (.86 + .28 * w); }')
          .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
            vec3 lp = vec3(0., CROWN, 0.); float inner = smoothstep(.0, 1., length((vCrown - lp) / vec3(CROWN * .62, CROWN * .55, CROWN * .62)));
            reflectedLight.indirectDiffuse *= mix(.42, 1.08, inner); reflectedLight.directDiffuse *= mix(.32, .74, inner); reflectedLight.directSpecular *= .4;
            #if NUM_DIR_LIGHTS > 0
              float back = pow(clamp(dot(normalize(vViewPosition), -directionalLights[0].direction), 0., 1.), 2.); reflectedLight.directDiffuse += diffuseColor.rgb * vec3(.9, 1.1, .35) * directionalLights[0].color * (.05 + .22 * back) * inner;
            #endif`)
          .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\n if (!gl_FrontFacing) normal = -normal; // crown-shaped normals already face outwards');
        s.fragmentShader = `#define CROWN ${crown.toFixed(2)}\n${s.fragmentShader}`;
      };
      m.customProgramCacheKey = () => `leaf${crown.toFixed(2)}`; m.alphaToCoverage = true;
    }
    return m;
  }, [src, leafy, sway, paint]);
  useLayoutEffect(() => {
    const o = new THREE.Object3D(), f = new THREE.Matrix4();
    spots.forEach((s, i) => { o.position.set(s.x, s.y ?? 0, s.z); o.rotation.set(0, s.r ?? 0, 0); o.scale.setScalar(s.s ?? 1); o.updateMatrix(); ref.current!.setMatrixAt(i, leafy ? o.matrix : f.multiplyMatrices(o.matrix, mesh.matrixWorld)); });
    ref.current!.instanceMatrix.needsUpdate = true; ref.current!.computeBoundingSphere(); ref.current!.computeBoundingBox();
  }, [spots, mesh]);
  if (!spots.length) return null;
  return <instancedMesh key={spots.length} ref={ref} args={[geo, mat, spots.length]} castShadow={cast && !src.transparent} receiveShadow />;
}
