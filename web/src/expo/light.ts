import * as THREE from 'three';
import { BOOTHS, HALLS, wallsOf, WORLD } from '../../../shared/src/world';

/**
 * Indoor light. The sun comes through the plaza skylight with real shadows. Everything a lamp would do (ceiling fill,
 * bright stands, dim aisles, the darkening along walls) is worked out once into a small floor-plan texture that every
 * standard material reads by world position. It costs one texture lookup and updates when a stand changes.
 */
const W = 256, H = 192, SX = 128, SZ = 96;
const data = new Uint16Array(W * H * 4), half = THREE.DataUtils.toHalfFloat;
export const grid = new THREE.DataTexture(data, W, H, THREE.RGBAFormat, THREE.HalfFloatType);
grid.minFilter = grid.magFilter = THREE.LinearFilter; grid.wrapS = grid.wrapT = THREE.ClampToEdgeWrapping;
export const uniforms = { expoGrid: { value: grid }, expoGain: { value: 1 } };

export interface Lamp { x: number; z: number; w: number; d: number; color: THREE.Color; power: number }
const smooth = (a: number, b: number, v: number) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
const ZONE: Record<string, [r: number, g: number, b: number, sky: number]> = {
  exhibition: [0.40, 0.40, 0.43, 0.54], conference: [0.10, 0.11, 0.17, 0.26], breakout: [0.42, 0.40, 0.39, 0.55], cafeteria: [0.62, 0.53, 0.42, 0.62], showroom: [0.56, 0.58, 0.62, 0.66], lounge: [0.60, 0.50, 0.40, 0.58], registration: [0.6, 0.57, 0.52, 0.66],
};
export function bakeLight(lamps: Lamp[]): void {
  const walls = HALLS.flatMap(wallsOf);
  for (let r = 0; r < H; r++) for (let c = 0; c < W; c++) {
    const x = -SX / 2 + ((c + 0.5) * SX) / W, z = -SZ / 2 + ((r + 0.5) * SZ) / H, i = (r * W + c) * 4;
    let R = 0.30, G = 0.31, B = 0.33, sky = 1;
    for (const h of HALLS) {
      const inside = smooth(-1.4, 1.4, Math.min(x - h.x0, h.x1 - x, z - h.z0, h.z1 - z));
      if (inside > 0) { const k = ZONE[h.kind]!; R += (k[0] - R) * inside; G += (k[1] - G) * inside; B += (k[2] - B) * inside; sky += (k[3] - sky) * inside; }
    }
    if (x < WORLD.minX || x > WORLD.maxX || z < WORLD.minZ || z > WORLD.maxZ) { R = G = B = 0.1; sky = 1.15; }
    let ao = 1;
    for (const w of walls) { const dx = Math.max(w.x0 - x, 0, x - w.x1), dz = Math.max(w.z0 - z, 0, z - w.z1), d = Math.sqrt(dx * dx + dz * dz); if (d < 2) ao = Math.min(ao, 0.62 + 0.38 * smooth(0.1, 2, d)); }
    for (const b of BOOTHS) { const dx = Math.max(Math.abs(x - b.x) - 3, 0), dz = Math.max(Math.abs(z - b.z) - 2.5, 0), d = Math.sqrt(dx * dx + dz * dz); if (d > 0 && d < 1.1) ao = Math.min(ao, 0.74 + 0.26 * smooth(0, 1.1, d)); }
    R *= ao; G *= ao; B *= ao; sky *= ao;
    for (const l of lamps) {
      const dx = Math.max(Math.abs(x - l.x) - l.w / 2, 0), dz = Math.max(Math.abs(z - l.z) - l.d / 2, 0), k = l.power * Math.exp(-(dx * dx + dz * dz) / 1.5);
      if (k > 0.004) { R += l.color.r * k; G += l.color.g * k; B += l.color.b * k; }
    }
    data[i] = half(R); data[i + 1] = half(G); data[i + 2] = half(B); data[i + 3] = half(sky);
  }
  grid.needsUpdate = true;
}

const chunk = THREE.ShaderChunk as Record<string, string>;
if (!chunk.lights_fragment_maps!.includes('expoGrid')) {
  chunk.lights_pars_begin = `#ifdef STANDARD\nuniform sampler2D expoGrid; uniform float expoGain;\n#endif\n${chunk.lights_pars_begin}`;
  chunk.lights_fragment_maps = `
  #ifdef STANDARD
    vec3 expoP = cameraPosition + (vec4(-vViewPosition, 0.) * viewMatrix).xyz, expoN = (vec4(geometryNormal, 0.) * viewMatrix).xyz;
    // Look the light up a little in front of the surface, so a wall takes the light of the side it faces.
    vec4 expoL = texture2D(expoGrid, (expoP.xz + expoN.xz * .7 + vec2(${SX / 2}., ${SZ / 2}.)) / vec2(${SX}., ${SZ}.));
    float expoHigh = 1. - .55 * smoothstep(2.6, 7., expoP.y);
    #if defined(RE_IndirectDiffuse)
      irradiance += expoL.rgb * expoGain * expoHigh * (.50 + .50 * clamp(expoN.y * .75 + .25, 0., 1.)) * 3.14159;
    #endif
  #endif
  ${chunk.lights_fragment_maps!}`
    .replace(/irradiance \+= getIBLIrradiance\( geometryNormal \);/, 'irradiance += getIBLIrradiance( geometryNormal ) * expoSky();')
    .replace(/radiance \+= iblRadiance;/, 'radiance += iblRadiance * mix(1., expoL.a, .72);');
  // LAMBERT and PHONG share the diffuse branch, so the factor is a function they can also call.
  chunk.lights_fragment_maps = chunk.lights_fragment_maps.replace('expoSky()', '(\n#ifdef STANDARD\nexpoL.a\n#else\n1.\n#endif\n)');
}
/** Every standard material gets the shared light texture without extra code at each use. */
THREE.MeshStandardMaterial.prototype.onBeforeCompile = function (shader) { shader.uniforms.expoGrid = uniforms.expoGrid; shader.uniforms.expoGain = uniforms.expoGain; };
