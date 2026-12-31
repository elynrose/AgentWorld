import * as THREE from 'three';
import type { BoothDesign } from '../../../shared/src/exhibition';
import { BOOTH, type Booth } from '../../../shared/src/world';
import { FONT, boothSheet, mix, signTexture, regionUV, type Region } from './graphics';
import { Kit } from './kit';
import type { Lamp } from './light';
import type { Spot } from './models';

type P3 = [number, number, number];
const { w: W, d: D } = BOOTH, F = 0.1, H = 3;
/** What each vendor has on show, in booth coordinates. `y` lifts it onto a plinth or counter. */
type Item = [model: string, x: number, z: number, deg: number, y?: number, scale?: number];
const EXHIBITS: Record<string, Item[]> = {
  'Lumen Print': [['printer', -1.1, -1.1, 8]], 'Northwind HVAC': [['heatpump', -1.55, -0.5, 14], ['heatpump', 1.7, -1.3, -18]], Papertrail: [], Brightcell: [['battery', -1.7, -0.7, 16], ['battery', -0.55, -1.25, 6]],
  'Cobalt Robotics Lab': [['robot', -1.0, -0.5, 24]], 'Harvest Table': [['fridge', -2.2, -1.75, 0]], Clearpane: [['glass', -1.15, -0.7, 14]], Medisense: [['monitor', -1.7, -0.3, 22], ['monitor', -0.7, -1.2, 6]], 'Studio Loop': [['speakers', -1.0, -1.1, 6]], 'Pylon Networks': [['server', -2.0, -1.4, 10], ['server', -1.3, -1.52, 4]],
  'Green Future': [['turbine', -1.6, -0.7, 20]], Voltline: [['charger', -1.7, -0.6, 18], ['charger', 1.9, -1.4, -14]], 'Atlas Insurance': [], 'Tidewater Labs': [['filters', -1.35, -1.0, 12]], Homewise: [['washer', -2.0, -1.5, 8], ['washer', -1.3, -1.6, 2]], 'Copperline Coffee': [['espresso', -1.45, -0.3, 0, 1.06]],
  FitnessPro: [['treadmill', -1.95, 0.15, 160], ['rack', 1.45, -1.15, 0], ['dumbbells', -0.6, -1.95, 0]], 'ProFit Fitness': [['cable', -1.2, -1.45, 6], ['treadmill', 1.95, -0.3, 196], ['kettlebells', 0.65, -2.0, 0]], 'Ironclad Supply': [['rack', -1.3, -1.05, 6], ['dumbbells', 1.5, -1.85, 0], ['kettlebells', 2.2, -0.4, -90]],
  'Fitness Plus': [['rower', -1.6, -0.35, 24], ['treadmill', 1.9, -0.25, 200], ['dumbbells', 0.35, -1.95, 0]], 'Summit Strength': [['cable', -1.25, -1.35, 8], ['rower', 1.8, -0.5, 160]],
};
export interface BuiltBooth { group: THREE.Group; spots: Record<string, Spot[]>; lamps: Lamp[]; sheet: THREE.Texture; mats: THREE.Material[] }

/** Builds one stand in place. All stands share this code, whether designed by a vendor, a person or an agent. */
export function buildBooth(b: Booth, d: BoothDesign, vendor: boolean, seed: number, sheetSize: number, linear = true): BuiltBooth {
  const k = new Kit().at(b.x, 0, b.z), root = new THREE.Group(), spots: Record<string, Spot[]> = {}, sheet = boothSheet(d, seed, sheetSize);
  const ink = d.accent, base = d.color, light = mix(base, '#ffffff', 0.86), shell = seed % 3 === 0 ? light : base;
  const print = new THREE.MeshStandardMaterial({ map: sheet, roughness: 0.58, envMapIntensity: 0.7 }), lit = new THREE.MeshStandardMaterial({ map: sheet, emissiveMap: sheet, emissive: '#ffffff', emissiveIntensity: 0.55, roughness: 0.42 }), video = new THREE.MeshBasicMaterial({ map: sheet });
  const put = (model: string, x: number, z: number, deg = 0, y = F, s = 1, color?: string) => { (spots[model] ??= []).push({ x: b.x + x, z: b.z + z, y, r: (deg * Math.PI) / 180, s, color }); };
  const panel = (r: Region, w: number, h: number, pos: P3, ry = 0, mat: THREE.Material = print, rx = 0) => { const m = new THREE.Mesh(regionUV(new THREE.PlaneGeometry(w, h), r), mat); m.position.set(b.x + pos[0], pos[1], b.z + pos[2]); m.rotation.set(rx, ry, 0, 'YXZ'); m.receiveShadow = true; root.add(m); return m; };

  // Pools of light from the arm spots, laid over the printed wall and the floor in front of it.
  const tone = { neutral: '#ffe9cf', warm: '#ffcf96', cool: '#cfe2ff', spotlit: '#fff0dc' }[d.lighting], power = (d.lighting === 'spotlit' ? 0.62 : 0.4) * (linear ? 1 : 0.3); // added light looks far stronger when the canvas is not linear
  const beam = (tex: THREE.Texture) => { const m = new THREE.MeshBasicMaterial({ map: tex, color: new THREE.Color(tone).multiplyScalar(power), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1 }); mats.push(m); return m; }, mats: THREE.Material[] = [];
  const wash = (w: number, h: number, pos: P3) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), beam(scallops())); m.position.set(b.x + pos[0], pos[1], b.z + pos[2]); m.renderOrder = 1; root.add(m); };
  { const m = new THREE.Mesh(new THREE.PlaneGeometry(W - 0.2, D - 0.4).rotateX(-Math.PI / 2), beam(pool())); m.position.set(b.x, F + 0.006, b.z - 0.1); m.renderOrder = 1; root.add(m); }

  // ----- Raised floor with an aluminium edge and a ramp strip at the front
  const gym = !!vendor && b.keywords.includes('gym'), floorMat = gym ? 'fabric' : seed % 3 === 1 ? 'oak' : seed % 3 === 2 ? 'fabric' : 'walnut';
  k.box(floorMat, [W - 0.05, F, D - 0.05], [0, F / 2, 0], floorMat === 'oak' ? '#ffffff' : floorMat === 'walnut' ? '#ffffff' : mix(d.floor, '#ffffff', 0.12), { r: 0.004 });
  for (const s of [-1, 1]) { k.box('metal', [W, F + 0.012, 0.025], [0, F / 2, (s * D) / 2 - s * 0.012], '#c4c8ce', { r: 0.003 }); k.box('metal', [0.025, F + 0.012, D], [(s * W) / 2 - s * 0.012, F / 2, 0], '#c4c8ce', { r: 0.003 }); }

  // ----- Structure
  const backZ = -D / 2 + 0.1, armLights = (n: number, y: number, z: number, span = W - 1.4) => { for (let i = 0; i < n; i++) put('armlight', n === 1 ? 0 : -span / 2 + (span * i) / (n - 1), z, 180, y, 1); };
  const backWall = (h: number, mural = true) => {
    k.box('paint', [W, h, 0.1], [0, F + h / 2, backZ - 0.02], shell, { r: 0.006 });
    for (let i = 1; i < 6; i++) k.box('dark', [0.006, h, 0.004], [-W / 2 + i, F + h / 2, backZ - 0.072], '#8c9096', { r: 0 });
    const mh = Math.min(d.style === 'wall' ? 2.3 : 2.66, h - 0.2), mw = Math.min(5.7, mh * 2.14); if (mural) { panel('mural', mw, mh, [0, F + 0.08 + mh / 2, backZ + 0.036]); wash(mw, mh, [0, F + 0.08 + mh / 2, backZ + 0.045]); panel('mural', 5.7, Math.min(2.66, h - 0.2), [0, F + 0.08 + Math.min(2.66, h - 0.2) / 2, backZ - 0.078], Math.PI); }
    k.box('metal', [W + 0.02, 0.05, 0.13], [0, F + h + 0.02, backZ - 0.02], '#c9cdd3', { r: 0.006 });
  };
  const side = (s: number, h: number, len: number, r: Region | null) => { const x = s * (W / 2 - 0.05), z = -D / 2 + len / 2 + 0.05; k.box('paint', [0.09, h, len], [x, F + h / 2, z], shell, { r: 0.006 }); k.box('metal', [0.11, 0.04, len], [x, F + h + 0.015, z], '#c9cdd3', { r: 0.005 }); if (r) { panel(r, len - 0.3, h - 0.5, [x - s * 0.049, F + h / 2, z], -s * Math.PI / 2); panel(s < 0 ? 'right' : 'left', len - 0.3, h - 0.5, [x + s * 0.049, F + h / 2, z], s * Math.PI / 2); } };
  if (d.style === 'wall') {
    backWall(H); side(-1, H, 2.5, 'left'); side(1, 1.05, 2.1, null);
    // Header box carried over the stand on a slim post
    k.box('paint', [W, 0.62, 0.42], [0, F + H - 0.29, backZ + 0.26], base, { r: 0.012 }); k.box('paint', [0.42, 0.62, 2.6], [-W / 2 + 0.21, F + H - 0.29, backZ + 1.3], base, { r: 0.012 });
    panel('header', 5.3, 0.53, [0.2, F + H - 0.29, backZ + 0.474], 0, lit); k.box('glow', [W - 0.3, 0.02, 0.03], [0, F + H - 0.61, backZ + 0.4], '#fff1d8', { r: 0, glow: 1.5 }); armLights(4, F + H - 0.02, backZ + 0.45);
    k.box('oak', [0.34, 1.12, 2.1], [W / 2 - 0.2, F + 0.56, -D / 2 + 1.1], '#ffffff', { r: 0.01 }); for (let i = 0; i < 4; i++) put('shrub', W / 2 - 0.2, -D / 2 + 0.4 + i * 0.48, i * 77, F + 1.0, 0.46);
  } else if (d.style === 'truss') {
    backWall(2.5); const x = W / 2 - 0.17, z = D / 2 - 0.17, y = F + 3.25;
    for (const sx of [-1, 1]) { for (const sz of [-1, 1]) { k.truss([sx * x, F, sz * z], [sx * x, y, sz * z]); k.box('metal', [0.46, 0.018, 0.46], [sx * x, F + 0.009, sz * z], '#b9bec5', { r: 0.002 }); } k.truss([sx * x, y, -z], [sx * x, y, z]); }
    k.truss([-x, y, z], [x, y, z]); k.truss([-x, y, -z], [x, y, -z]);
    k.box('drape', [W - 0.7, 0.68, 0.03], [0, y, z + 0.16], base, { r: 0.004 }); panel('header', W - 0.76, 0.62, [0, y, z + 0.18], 0, lit); for (const s of [-1, 1]) { k.box('drape', [0.03, 0.68, D - 0.7], [s * (x + 0.16), y, 0], base, { r: 0.004 }); panel('header', D - 0.8, 0.44, [s * (x + 0.18), y, 0], (s * Math.PI) / 2, lit); }
    for (const [sx, sz] of [[-1.5, 1], [0, 1], [1.5, 1], [-1.2, -1], [1.2, -1]] as const) { k.cyl('dark', 0.06, 0.075, 0.2, [sx, y - 0.3, sz * (z - 0.05)], '#22252b', { rot: [sz * 0.55, 0, 0], seg: 16 }); k.cyl('glow', 0.055, 0.055, 0.006, [sx, y - 0.39, sz * (z - 0.05) - sz * 0.055], '#fff2da', { rot: [sz * 0.55, 0, 0], seg: 16, glow: 4 }); }
    side(-1, 1.0, 1.8, null);
  } else if (d.style === 'arch') {
    backWall(2.55);
    const shape = new THREE.Shape(), R = 2.96, r = 2.5; shape.moveTo(-R, 0); shape.lineTo(-R, 0.6); shape.absarc(0, 0.6, R, Math.PI, 0, true); shape.lineTo(R, 0); shape.lineTo(r, 0); shape.lineTo(r, 0.6); shape.absarc(0, 0.6, r, 0, Math.PI, false); shape.lineTo(-r, 0);
    k.add('satin', new THREE.ExtrudeGeometry(shape, { depth: 1.05, bevelEnabled: true, bevelSize: 0.02, bevelThickness: 0.02, bevelSegments: 2, curveSegments: 40 }), [0, F, -0.1], base);
    k.add('glow', new THREE.TorusGeometry(r - 0.015, 0.012, 6, 60, Math.PI), [0, F + 0.6, 0.96], '#fff4df', { glow: 2.2 });
    const cut = new THREE.PlaneGeometry(4.6, 0.46, 40, 1), p = cut.attributes.position!; for (let i = 0; i < p.count; i++) { const a = (p.getX(i) / 4.6) * 1.66, q = R - 0.23 + p.getY(i) * 0.86; p.setXY(i, Math.sin(a) * q, Math.cos(a) * q); } const m = new THREE.Mesh(regionUV(cut, 'header'), lit); m.position.set(b.x, F + 0.6, b.z + 0.985); root.add(m); armLights(3, F + 2.55, backZ + 0.08);
  } else {
    // Curved tension-fabric wall with a ring sign hung above
    const Rw = 3.3, arc = 2.0, cw = new THREE.CylinderGeometry(Rw, Rw, 2.75, 56, 1, true, Math.PI - arc / 2, arc); k.add('paint', cw.clone(), [0, F + 1.375, 0.95], shell);
    const inn = new THREE.CylinderGeometry(Rw - 0.05, Rw - 0.05, 2.62, 56, 1, true, Math.PI - arc / 2 + 0.03, arc - 0.06), uv = inn.attributes.uv!; for (let i = 0; i < uv.count; i++) uv.setX(i, 1 - uv.getX(i)); regionUV(inn, 'mural'); const im = print.clone(); im.side = THREE.BackSide; const mm = new THREE.Mesh(inn, im); mm.position.set(b.x, F + 1.375, b.z + 0.95); mm.receiveShadow = true; root.add(mm);
    k.add('metal', new THREE.TorusGeometry(Rw - 0.02, 0.028, 8, 56, arc), [0, F + 2.76, 0.95], '#c9cdd3', { rot: [-Math.PI / 2, 0, Math.PI / 2 - arc / 2] });
    const ring = new THREE.CylinderGeometry(1.55, 1.55, 0.62, 64, 1, true), ru = ring.attributes.uv!; for (let i = 0; i < ru.count; i++) ru.setX(i, (ru.getX(i) * 2.0) % 1.0001); const half = (a: number) => { const g = new THREE.CylinderGeometry(1.55, 1.55, 0.62, 40, 1, true, a, Math.PI); const m = new THREE.Mesh(regionUV(g, 'header'), lit); m.position.set(b.x, F + 3.75, b.z - 0.1); m.castShadow = true; root.add(m); }; half(-Math.PI / 2 + 0.35); half(Math.PI / 2 + 0.35);
    k.add('paint', new THREE.CylinderGeometry(1.53, 1.53, 0.64, 64, 1, true), [0, F + 3.75, -0.1], mix(base, '#000', 0.2)); k.add('metal', new THREE.TorusGeometry(1.55, 0.022, 8, 64), [0, F + 4.07, -0.1], '#c9cdd3', { rot: [Math.PI / 2, 0, 0] }); k.add('glow', new THREE.TorusGeometry(1.53, 0.016, 6, 64), [0, F + 3.435, -0.1], '#fff4df', { rot: [Math.PI / 2, 0, 0], glow: 2 });
    for (const a of [0.8, 2.4, 3.9, 5.5]) k.bar('dark', [Math.cos(a) * 1.5, F + 4.07, Math.sin(a) * 1.5 - 0.1], [Math.cos(a) * 1.5, 9, Math.sin(a) * 1.5 - 0.1], 0.006, '#4a4e55', 5);
    armLights(3, F + 2.76, -2.2, 2.6);
  }

  // ----- Furniture chosen in the design
  for (const p of d.props) {
    const c = p.color ?? base, a = (p.rotation * Math.PI) / 180, ca = Math.cos(a), sa = Math.sin(a), q = (x: number, z: number): [number, number] => [p.x + x * ca + z * sa, p.z - x * sa + z * ca], rot: P3 = [0, a, 0];
    switch (p.kind) {
      case 'counter': {
        k.box('paint', [1.62, 0.96, 0.52], [p.x, F + 0.5, p.z], seed % 2 ? c : '#f1efea', { rot, r: 0.02 }); k.box(seed % 2 ? 'oak' : 'gloss', [1.74, 0.045, 0.62], [p.x, F + 1.0, p.z], '#ffffff', { rot, r: 0.012 }); k.box('dark', [1.5, 0.05, 0.42], [p.x, F + 0.025, p.z], '#1b1d21', { rot, r: 0.003 });
        const [fx, fz] = q(0, 0.264); panel('counter', 1.5, 0.84, [fx, F + 0.51, fz], a);
        const [lx, lz] = q(-0.42, -0.04); put('laptop', lx, lz, p.rotation + 180 - 12, F + 1.025); const [ux, uz] = q(0.62, -0.08); k.cyl('glass', 0.032, 0.032, 0.2, [ux, F + 1.12, uz], '#ffffff'); k.cyl('satin', 0.0325, 0.0325, 0.07, [ux, F + 1.12, uz], c);
        for (let i = 0; i < 3; i++) for (let j = 0; j < 5; j++) { const [bx, bz] = q(0.08 + i * 0.17, 0.12); k.box('satin', [0.148, 0.004, 0.21], [bx + (j % 2) * 0.004, F + 1.026 + j * 0.0045, bz - (j % 3) * 0.003], i === 1 ? '#f4f3ef' : i ? c : mix(c, '#fff', 0.5), { rot: [0, a + (j - 2) * 0.03, 0], r: 0 }); }
        const [sx, sz] = q(0.25, -0.7); put('stool', sx, sz); break; }
      case 'screen': { k.box('gloss', [1.62, 0.95, 0.05], [p.x, F + 1.62, p.z], '#0d0f12', { rot, r: 0.012 }); const [fx, fz] = q(0, 0.027); panel('screen', 1.56, 0.88, [fx, F + 1.62, fz], a, video); k.bar('dark', [p.x, F, p.z - 0.04], [p.x, F + 1.5, p.z - 0.04], 0.03, '#2a2d33', 12); k.cyl('dark', 0.3, 0.3, 0.02, [p.x, F + 0.01, p.z], '#2a2d33', { seg: 36 }); break; }
      case 'plinth': { k.box('satin', [0.62, 0.95, 0.62], [p.x, F + 0.475, p.z], '#f3f1ec', { rot, r: 0.012 }); k.box('glow', [0.64, 0.012, 0.64], [p.x, F + 0.1, p.z], '#fff1d8', { rot, r: 0, glow: 1.2 }); put('flowers', p.x, p.z, p.rotation, F + 0.95, 1.1); break; }
      case 'rug': k.cyl('fabric', 1.2, 1.2, 0.014, [p.x, F + 0.007, p.z], c, { seg: 56 }); break;
      case 'table': put('table', p.x, p.z, p.rotation); break;
      case 'sofa': put('sofa', p.x, p.z, p.rotation); break;
      case 'plant': k.cyl('satin', 0.17, 0.23, 0.44, [p.x, F + 0.22, p.z], '#efece6', { seg: 36 }); k.cyl('concrete', 0.2, 0.2, 0.01, [p.x, F + 0.425, p.z], '#4a382b', { seg: 24 }); put('shrub', p.x, p.z, seed * 50, F + 0.36, 1.02); break;
      case 'kiosk': { k.box('gloss', [0.62, 1.92, 0.09], [p.x, F + 0.98, p.z], '#15171b', { rot, r: 0.02 }); k.box('dark', [0.74, 0.03, 0.5], [p.x, F + 0.015, p.z], '#2b2e34', { rot, r: 0.006 }); const [fx, fz] = q(0, 0.048); panel('rollup', 0.52, 1.2, [fx, F + 1.18, fz], a, video); break; }
      case 'treadmill': case 'rack': case 'shelf': case 'lamp': put(p.kind, p.x, p.z, p.rotation); break;
    }
  }
  if (vendor) for (const [m, x, z, deg, y, s] of EXHIBITS[d.company] ?? []) { if (y) { k.box('walnut', [1.5, 0.96, 0.66], [x, F + 0.48, z], '#ffffff', { r: 0.015 }); k.box('gloss', [1.6, 0.045, 0.74], [x, F + 0.98, z], '#25282d', { r: 0.01 }); } put(m, x, z, deg, y ?? F, s ?? 1); }
  // ----- Working clutter: roll-up banner and a bin tucked behind
  if (vendor) { const rx = seed % 2 ? 2.35 : -2.35, rz = 1.95; k.box('metal', [0.9, 0.075, 0.2], [rx, F + 0.038, rz], '#b9bdc4', { r: 0.02 }); k.bar('metal', [rx, F, rz - 0.03], [rx, F + 2.04, rz - 0.03], 0.009, '#b9bdc4'); k.box('metal', [0.86, 0.025, 0.03], [rx, F + 2.05, rz], '#b9bdc4', { r: 0.005 }); panel('rollup', 0.84, 1.98, [rx, F + 1.06, rz + 0.004]); const bk = panel('rollup', 0.84, 1.98, [rx, F + 1.06, rz - 0.004], Math.PI); bk.material = MUTE; if (seed % 3) put('bin', W / 2 - 0.35, 0.5, 0, F); }
  root.add(k.build());
  const warm = { neutral: '#fff2e2', warm: '#ffd9a6', cool: '#d9e8ff', spotlit: '#fff6ea' }[d.lighting];
  return { group: root, spots, sheet, mats: [print, lit, video, ...mats], lamps: [{ x: b.x, z: b.z - 0.25, w: W - 0.8, d: D - 1.2, color: new THREE.Color(warm), power: d.lighting === 'spotlit' ? 1.2 : 0.92 }] };
}
/** Forget drawn textures, so they are drawn again after the graphics device was lost. */
export const forgetLights = () => { scallopTex = poolTex = null; };
let scallopTex: THREE.Texture | null = null, poolTex: THREE.Texture | null = null;
function scallops(): THREE.Texture {
  if (scallopTex) return scallopTex; const c = document.createElement('canvas'); c.width = 512; c.height = 256; const g = c.getContext('2d')!, im = g.createImageData(512, 256);
  // Four grazing spots: bright just under the fitting, spreading into a parabola and fading down the wall
  for (let y = 0; y < 256; y++) for (let x = 0; x < 512; x++) { let v = 0; for (let i = 0; i < 4; i++) { const dx = (x - (64 + i * 128)) / 128, t = y / 256 + 0.03, w = 0.13 + 0.62 * Math.sqrt(t); v += Math.exp(-(dx * dx) / (w * w * 0.5)) * Math.min(1, t * 9) * Math.exp(-t * 1.7); } const k = Math.min(255, v * 200); im.data.set([k, k, k, 255], (y * 512 + x) * 4); }
  g.putImageData(im, 0, 0); scallopTex = new THREE.CanvasTexture(c); return scallopTex;
}
function pool(): THREE.Texture {
  if (poolTex) return poolTex; const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d')!, q = g.createRadialGradient(64, 60, 0, 64, 60, 64); q.addColorStop(0, '#6a6a6a'); q.addColorStop(0.45, '#3c3c3c'); q.addColorStop(1, '#000'); g.fillStyle = '#000'; g.fillRect(0, 0, 128, 128); g.fillStyle = q; g.fillRect(0, 0, 128, 128); poolTex = new THREE.CanvasTexture(c); return poolTex;
}
const MUTE = new THREE.MeshStandardMaterial({ color: '#d9d8d4', roughness: 0.8 });
export function vacant(b: Booth): THREE.Group {
  const k = new Kit().at(b.x, 0, b.z);
  // Shell scheme: bare system walls waiting for a tenant, taped floor outline
  for (const [x, z, w, d] of [[0, 2.44, 6, 0.06], [0, -2.44, 6, 0.06], [2.94, 0, 0.06, 5], [-2.94, 0, 0.06, 5]] as const) k.box('paint', [w, 0.004, d], [x, 0.024, z], '#f3f1ea', { r: 0 });
  for (let i = 0; i <= 6; i++) k.box('metal', [0.045, 2.5, 0.045], [-3 + i, 1.25, -2.4], '#c6cad0', { r: 0.006 });
  for (let i = 0; i < 6; i++) k.box('paint', [0.95, 2.36, 0.02], [-2.5 + i, 1.24, -2.4], '#edece8', { r: 0.003 });
  k.box('metal', [6.04, 0.05, 0.05], [0, 2.5, -2.4], '#c6cad0', { r: 0.006 }); k.box('metal', [6.04, 0.05, 0.05], [0, 0.04, -2.4], '#c6cad0', { r: 0.006 });
  // A folded table and two cartons left by the build crew
  for (const [w, h, d, x, y, z, r, c] of [[0.6, 0.42, 0.45, 2.1, 0.23, -1.7, 0.3, '#b98d5e'], [0.45, 0.32, 0.38, 2.15, 0.6, -1.72, -0.2, '#c29a6c']] as const) { k.box('drape', [w, h, d], [x, y, z], c, { r: 0.004, rot: [0, r, 0] }); k.box('paint', [0.055, h + 0.003, d + 0.003], [x, y, z], '#d8bf95', { r: 0, rot: [0, r, 0] }); }
  const root = k.build(), t = signTexture(3.84, 1.5, (g, W, HH) => { g.fillStyle = '#f7f5f0'; g.fillRect(0, 0, W, HH); g.fillStyle = '#23272f'; g.textAlign = 'left'; g.font = `800 0.42px ${FONT}`; g.fillText(`Stand ${b.number}`, 0.25, 0.42); g.font = `600 0.2px ${FONT}`; g.fillText('Available. Book it and make it yours.', 0.25, 0.86); g.fillStyle = '#8b9099'; g.font = `500 0.14px ${FONT}`; g.fillText('6 × 5 m shell scheme, power and light included', 0.25, 1.16); }), m = new THREE.Mesh(new THREE.PlaneGeometry(3.84, 1.5), new THREE.MeshStandardMaterial({ map: t, roughness: 0.6 }));
  m.position.set(b.x, 1.55, b.z - 2.374); m.receiveShadow = true; root.add(m); return root;
}
