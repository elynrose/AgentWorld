import * as THREE from 'three';
import type { Exhibition, Theme } from '../../../shared/src/exhibition';
import { FOUNTAIN, HALLS, wallsOf, type Hall } from '../../../shared/src/world';
import { tables } from './layout';
import { FONT, fit, mix, signTexture } from './graphics';
import { Kit, MATS } from './kit';

const X = 61.6, Z = 45.6, TALL = 10.55, LOW = 3.1;
const flat = (mat: THREE.Material, w: number, d: number, x: number, y: number, z: number, uv = true) => {
  const g = new THREE.PlaneGeometry(w, d); g.rotateX(-Math.PI / 2); g.translate(x, y, z); const p = g.attributes.position!, u = g.attributes.uv!; if (uv) for (let i = 0; i < p.count; i++) u.setXY(i, p.getX(i), -p.getZ(i)); const m = new THREE.Mesh(g, mat); m.receiveShadow = true; return m;
};
const tinted = (m: THREE.MeshStandardMaterial, c: string, extra: Partial<THREE.MeshStandardMaterialParameters> = {}) => { const n = m.clone(); n.vertexColors = false; n.color.set(c); n.setValues(extra); return n; };

export interface Building { root: THREE.Group; high: THREE.Group; sides: { g: THREE.Group; nx: number; nz: number; d: number }[]; plaza: THREE.MeshStandardMaterial }
export function building(theme: Theme, show: Exhibition): Building {
  const root = new THREE.Group(), high = new THREE.Group(), sides: Building['sides'] = [];
  // ----- Floors
  const plaza = tinted(MATS.stone, mix(theme.floor, '#ffffff', 0.3), { envMapIntensity: 1.15 }); root.add(flat(plaza, X * 2, Z * 2, 0, 0, 0));
  const band = tinted(MATS.stone, mix(theme.floor, '#1d1a18', 0.62), { roughness: 0.9 });
  const ringG = new THREE.RingGeometry(8.6, 8.95, 96); ringG.rotateX(-Math.PI / 2); ringG.translate(FOUNTAIN.x, 0.004, FOUNTAIN.z); { const p = ringG.attributes.position!, u = ringG.attributes.uv!; for (let i = 0; i < p.count; i++) u.setXY(i, p.getX(i), -p.getZ(i)); } const ring = new THREE.Mesh(ringG, band); ring.receiveShadow = true; root.add(ring);
  for (const [w, d, x, z] of [[0.3, 70, -14.9, -8], [0.3, 70, 18.9, -8], [33.5, 0.3, 2, 25.6], [33.5, 0.3, 2, -25.6]] as const) root.add(flat(band, w, d, x, 0.004, z));
  const k = new Kit(), up = new Kit();
  const carpets: Partial<Record<Hall['kind'], string>> = { exhibition: mix(theme.carpet, '#ffffff', 0.1), conference: '#2c3148', lounge: '#6a5646', breakout: '#4d5668' };
  for (const h of HALLS) {
    const w = h.x1 - h.x0, d = h.z1 - h.z0, cx = (h.x0 + h.x1) / 2, cz = (h.z0 + h.z1) / 2, col = carpets[h.kind];
    const mat = col ? tinted(MATS.carpet, col) : h.kind === 'cafeteria' ? tinted(MATS.oak, '#e9ddcf') : h.kind === 'showroom' ? tinted(MATS.concrete, '#b9bcc2', { roughness: 0.42, envMapIntensity: 1.1 }) : tinted(MATS.stone, '#efe6da');
    root.add(flat(mat, w, d, cx, 0.02, cz)); partitions(k, up, h); cladding(k, h, theme); signs(root, k, h, theme);
    for (const q of h.doors) { const ew = q.side === 'e' || q.side === 'w', x = q.side === 'e' ? h.x1 : q.side === 'w' ? h.x0 : q.at, z = ew ? q.at : q.side === 's' ? h.z1 : h.z0; k.box('metal', ew ? [0.4, 0.012, q.width - 0.3] : [q.width - 0.3, 0.012, 0.4], [x, 0.024, z], '#b8bcc2', { r: 0.002 }); }
  }
  fixtures(root, k, theme, show); wallGraphics(root, k, theme, show); root.add(k.build()); high.add(up.build({ cast: false, receive: false })); ceiling(high, theme);
  // ----- Outer glazing. Each side only shows while the camera is on its inner face, so an overhead view looks straight in.
  for (const [nx, nz] of [[0, 1], [0, -1], [1, 0], [-1, 0]] as const) {
    const s = new Kit(), len = nz ? X * 2 : Z * 2, n = Math.round(len / 3.05), g = new THREE.Group(), p = (t: number, y: number, o = 0): [number, number, number] => (nz ? [t, y, -nz * (Z + o)] : [-nx * (X + o), y, t]), size = (a: number, y: number, b: number): [number, number, number] => (nz ? [a, y, b] : [b, y, a]);
    for (let i = 0; i <= n; i++) s.box('metal', size(0.09, TALL, 0.2), p(-len / 2 + (i * len) / n, TALL / 2), '#aeb4bc', { r: 0.008 });
    for (const y of [0.15, 2.7, 5.4, TALL]) s.box('metal', size(len, y === TALL ? 0.5 : 0.1, 0.16), p(0, y), '#aeb4bc', { r: 0.008 });
    s.box('glass', size(len, TALL, 0.02), p(0, TALL / 2), '#ffffff', { r: 0 }); s.box('concrete', size(len, 0.3, 0.34), p(0, 0.12), '#a9a59d', { r: 0.01 }); g.add(s.build({ cast: false })); root.add(g); sides.push({ g, nx, nz, d: nz ? Z : X });
  }
  outside(root); shades(root);
  return { root, high, sides, plaza };
}
/** Demountable partition: skirting, 1.2 m panels with shadow gaps, a timber band and an aluminium cap. */
function partitions(k: Kit, up: Kit, h: Hall) {
  for (const w of wallsOf(h)) {
    const ew = Math.abs(w.x1 - w.x0) < 0.01, len = ew ? w.z1 - w.z0 : w.x1 - w.x0, cx = (w.x0 + w.x1) / 2, cz = (w.z0 + w.z1) / 2, S = (a: number, y: number, b: number): [number, number, number] => (ew ? [b, y, a] : [a, y, b]), P = (t: number, y: number): [number, number, number] => (ew ? [cx, y, cz + t] : [cx + t, y, cz]);
    const n = Math.max(1, Math.round(len / 1.22)), pw = len / n;
    k.box('dark', S(len, LOW - 0.03, 0.225), P(0, LOW / 2), '#8f8d88', { r: 0 }); k.box('dark', S(len + 0.02, 0.11, 0.27), P(0, 0.055), '#25282d', { r: 0.004 });
    for (let i = 0; i < n; i++) { const t = -len / 2 + (i + 0.5) * pw; k.box('paint', S(pw - 0.01, LOW - 0.17, 0.25), P(t, 0.115 + (LOW - 0.17) / 2), i % 7 === 3 ? '#e3e0d9' : '#e8e5de', { r: 0.006 }); }
    k.box('metal', S(len + 0.06, 0.055, 0.31), P(0, LOW), '#c3c7cd', { r: 0.008 });
    // Slim columns carry the roof between the halls; seen from the floor only
    const m = Math.max(1, Math.round(len / 13)); if (len > 8) for (let i = 0; i <= m; i++) up.cyl('satin', 0.17, 0.17, 9.2 - LOW, P(-len / 2 + (i * len) / m, (9.2 + LOW) / 2), '#e4e5e6', { seg: 28 });
    for (const s of [-1, 1]) k.box('metal', S(0.09, LOW + 0.02, 0.33), P((s * len) / 2, LOW / 2), '#b9bec5', { r: 0.01 });
  }
  for (const q of h.doors) { // portal over each opening
    const ew = q.side === 'e' || q.side === 'w', x = q.side === 'e' ? h.x1 : q.side === 'w' ? h.x0 : q.at, z = ew ? q.at : q.side === 's' ? h.z1 : h.z0, S = (a: number, y: number, b: number): [number, number, number] => (ew ? [b, y, a] : [a, y, b]);
    k.box('paint', S(q.width + 0.5, 0.42, 0.42), [x, LOW - 0.1, z], '#22262e', { r: 0.012 }); for (const s of [-1, 1]) k.box('paint', S(0.24, LOW - 0.3, 0.42), ew ? [x, (LOW - 0.3) / 2, z + s * (q.width / 2 + 0.12)] : [x + s * (q.width / 2 + 0.12), (LOW - 0.3) / 2, z], '#22262e', { r: 0.012 }); k.box('glow', S(q.width - 0.2, 0.016, 0.05), [x, LOW - 0.32, z], '#fff2dc', { r: 0, glow: 1.6 });
  }
}
function signs(root: THREE.Group, k: Kit, h: Hall, theme: Theme) {
  const w = Math.max(8.4, h.name.length * 0.62 + 2.4), H = 1.85, t = signTexture(w, H, (g, W, HH) => { const q = g.createLinearGradient(0, 0, 0, HH); q.addColorStop(0, mix(theme.sign, '#ffffff', 0.1)); q.addColorStop(1, mix(theme.sign, '#000000', 0.18)); g.fillStyle = q; g.fillRect(0, 0, W, HH); g.fillStyle = '#ffffff'; g.textAlign = 'center'; const px = fit(g, h.name, W * 0.86, 1.06, 700); g.fillText(h.name, W / 2, HH / 2 + px * 0.05); });
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w - 0.12, H - 0.12), new THREE.MeshStandardMaterial({ map: t, emissiveMap: t, emissive: '#fff', emissiveIntensity: 0.62, roughness: 0.3 })); m.position.set(h.sign[0], 3.3, h.sign[1] + 0.585); m.rotation.x = -0.09; root.add(m); m.userData.hall = h.id;
  k.box('satin', [w, H, 0.24], [h.sign[0], 3.3, h.sign[1] + 0.455], h.z0 >= 27 ? mix(theme.sign, '#20242c', 0.35) : '#d3d6da', { r: 0.02, rot: [-0.09, 0, 0] }); for (const s of [-0.36, 0.36]) k.box('dark', [0.12, 2.6, 0.12], [h.sign[0] + s * w, 1.3, h.sign[1] + 0.3], '#33373e', { r: 0.01 });
}
/** Desks, stage, café counter, car stands and other fixed joinery. */
function fixtures(root: THREE.Group, k: Kit, theme: Theme, show: Exhibition) {
  // Main stage and the small one: deck, fascia light, stair, side towers
  for (const [cx, z, w] of [[-38, -38.9, 26], [0, -39.6, 11]] as const) {
    k.box('dark', [w, 0.72, 3.9], [cx, 0.36, z], '#17191f', { r: 0.02 }); k.box('oak', [w - 0.04, 0.03, 3.86], [cx, 0.735, z], '#6e625a', { r: 0.004 }); k.box('glow', [w - 0.1, 0.035, 0.02], [cx, 0.66, z + 1.955], theme.accent, { r: 0, glow: 2.4 });
    for (let i = 0; i < 3; i++) k.box('dark', [1.5, 0.24 * (i + 1), 0.32], [cx + w / 2 - 1.6, 0.12 * (i + 1), z + 1.95 + 0.32 * (2.5 - i)], '#22252c', { r: 0.008 });
    for (const s of [-1, 1]) { k.truss([cx + s * (w / 2 - 0.3), 0, z - 1.2], [cx + s * (w / 2 - 0.3), 7.2, z - 1.2], 0.36); for (let i = 0; i < 5; i++) k.box('dark', [0.62, 0.34, 0.5], [cx + s * (w / 2 - 0.3), 6.3 - i * 0.36, z - 0.75 - i * i * 0.014], '#1b1d22', { r: 0.02, rot: [0.05 * i, 0, 0] }); }
    k.truss([cx - w / 2 + 0.3, 7.2, z - 1.2], [cx + w / 2 - 0.3, 7.2, z - 1.2], 0.36); for (let i = 0; i < w / 2; i++) { const x = cx - w / 2 + 1.4 + i * ((w - 2.8) / (w / 2 - 1)); k.cyl('dark', 0.1, 0.13, 0.3, [x, 6.82, z - 1.0], '#202329', { rot: [0.6, 0, 0], seg: 18 }); k.cyl('glow', 0.095, 0.095, 0.01, [x, 6.69, z - 0.915], i % 2 ? '#ffffff' : theme.accent, { rot: [0.6, 0, 0], seg: 18, glow: 3.4 }); }
    // Full-height black drape behind and beside the stage
    if (w > 20) for (const [x0, z0, x1, z1] of [[cx - w / 2 - 2.6, -41.3, cx + w / 2 + 2.6, -41.3], [cx - w / 2 - 2.6, -41.3, cx - w / 2 - 2.6, -35.6], [cx + w / 2 + 2.6, -41.3, cx + w / 2 + 2.6, -35.6]] as const) { drape(k, x0, z0, x1, z1, 7.9, '#101217'); k.bar('dark', [x0, 7.92, z0], [x1, 7.92, z1], 0.03, '#2a2d33', 8); }
    // Lectern
    k.box('walnut', [0.62, 1.08, 0.42], [cx - w * 0.3, 1.29, z + 0.8], '#ffffff', { r: 0.02 }); k.box('dark', [0.7, 0.03, 0.5], [cx - w * 0.3, 1.86, z + 0.78], '#20232a', { r: 0.006, rot: [0.28, 0, 0] });
  }
  // Café: counter with a stone top, back bar, menu fascia
  k.box('walnut', [22, 1.06, 0.8], [38, 0.55, -38.6], '#ffffff', { r: 0.02 }); k.box('stone', [22.3, 0.05, 0.98], [38, 1.1, -38.6], '#f7f3ec', { r: 0.012 }); k.box('metal', [22, 0.1, 0.72], [38, 0.07, -38.6], '#8d939b', { r: 0.004 }); k.box('paint', [22, 2.7, 0.2], [38, 1.36, -41.5], '#2c3036', { r: 0.01 });
  for (let s = 0; s < 3; s++) { k.box('oak', [21, 0.04, 0.34], [38, 1.25 + s * 0.45, -41.25], '#ffffff', { r: 0.004 }); for (let i = 0; i < 46; i++) if ((i * 7 + s * 5) % 9 < 7) k.cyl(i % 3 ? 'satin' : 'glass', 0.045, i % 3 ? 0.045 : 0.03, 0.16 + ((i * 5) % 4) * 0.04, [28 + i * 0.44, 1.36 + s * 0.45 + ((i * 5) % 4) * 0.02, -41.25], ['#f3efe6', '#8a4b2a', '#2f6b57', '#d8a64a', '#54606d'][(i + s) % 5]!, { seg: 12 }); }
  for (let i = 0; i < 9; i++) { const x = 28.4 + i * 2.4; k.bar('dark', [x, 2.35, -38.5], [x, 9, -38.5], 0.007, '#1d1f23', 5); k.cyl('satin', 0.27, 0.07, 0.24, [x, 2.32, -38.5], '#c98a3c', { seg: 28, open: false }); k.cyl('glow', 0.25, 0.25, 0.01, [x, 2.195, -38.5], '#ffdba6', { seg: 24, glow: 3.2 }); }
  // Registration: six pods with monitors, stanchions and a red runner
  for (let i = 0; i < 6; i++) { const x = 34.5 + i * 3.7; k.box('oak', [2.7, 1.04, 0.7], [x, 0.54, 37], '#ffffff', { r: 0.02 }); k.box('gloss', [2.8, 0.045, 0.82], [x, 1.08, 37], '#f5f4f0', { r: 0.012 }); k.box('glow', [2.6, 0.02, 0.02], [x, 0.09, 36.66], theme.accent, { r: 0, glow: 1.8 }); k.box('dark', [0.56, 0.34, 0.025], [x + 0.6, 1.36, 37.12], '#17191d', { r: 0.006 }); k.box('dark', [0.05, 0.2, 0.05], [x + 0.6, 1.18, 37.14], '#17191d', { r: 0.004 }); k.box('satin', [0.32, 0.06, 0.24], [x - 0.6, 1.13, 36.9], '#e9e7e1', { r: 0.006 }); }
  k.box('fabric', [3.2, 0.012, 7.4], [36, 0.03, 31.4], '#7e2a31', { r: 0 }); for (const q of [-1, 1]) k.box('paint', [0.05, 0.014, 7.4], [36 + q * 1.6, 0.031, 31.4], '#2a2c31', { r: 0 });
  for (const lane of [0, 1]) for (let i = 0; i < 4; i++) { const x = 41 + i * 2.6, z = 31 + lane * 2.2; k.cyl('metal', 0.16, 0.16, 0.025, [x, 0.035, z], '#c9cdd3', { seg: 28 }); k.cyl('metal', 0.025, 0.025, 0.95, [x, 0.5, z], '#c9cdd3', { seg: 14 }); k.add('metal', new THREE.SphereGeometry(0.036, 14, 10), [x, 0.98, z], '#c9cdd3'); if (i < 3) k.box('fabric', [2.56, 0.05, 0.004], [x + 1.3, 0.9, z], '#1f2d5c', { r: 0 }); }
  // Car turntables
  for (const [x, z] of [[-33.5, 34.8], [-22, 36.4]] as const) { k.cyl('gloss', 3.35, 3.3, 0.22, [x, 0.13, z], '#f1f2f3', { seg: 72 }); k.cyl('glow', 3.37, 3.37, 0.02, [x, 0.07, z], theme.accent, { seg: 72, glow: 1.6 }); }
  for (const [x, z, r] of [[-33.5, 34.8, 0.7], [-22, 36.4, -0.5]] as const) { const m = new THREE.Mesh(new THREE.PlaneGeometry(3.3, 5.3).rotateX(-Math.PI / 2), underCar()); m.position.set(x + Math.sin(r) * 0.24, 0.2445, z + Math.cos(r) * 0.24); m.rotation.y = r; m.renderOrder = 1; root.add(m); }
  // Lounge rug, low tables
  for (const [x, z] of [[8, 35.8], [16.6, 35.8], [0, 37.6]] as const) k.box('fabric', [5.4, 0.016, 5.2], [x, 0.03, z], '#c9b8a0', { r: 0 });
  // Planters around the plaza
  for (const [x, z] of [[-13.2, -10], [-13.2, 14.5], [17.4, -10.5], [17.4, 14.5], [-7, 24.4], [24.5, 24.2], [-14.6, -25], [15.4, -24.5]] as const) planter(k, x, z, 1.7, 0.56);
  for (let i = 0; i < 4; i++) { const a = i * 1.571 + 0.785; planter(k, FOUNTAIN.x + Math.cos(a) * 12.4, FOUNTAIN.z + Math.sin(a) * 12.4, 1.5, 0.66); }
  for (const [x, z] of [[-40.8, 28.4], [-11.2, 41.8], [20.9, 41.8], [-2.8, 41.8], [56.8, 28.4], [29.2, 41.8], [-19.3, -40.8], [19.2, -40.8], [56.8, -15.3], [-10.8, -40.8], [10.8, -28.2], [-56.8, -15.3]] as const) { k.cyl('satin', 0.24, 0.32, 0.5, [x, 0.27, z], '#eceae4', { seg: 40 }); k.cyl('concrete', 0.29, 0.29, 0.01, [x, 0.5, z], '#3f3128', { seg: 28 }); }
  // Showroom: plinths with a light line, and a lightbox wall behind the cars
  for (const [x, z] of [[-13.4, 38.4], [-13.2, 33.6], [-26.6, 30.2]] as const) { k.cyl('satin', 1.35, 1.35, 0.3, [x, 0.18, z], '#ebecee', { seg: 72 }); k.cyl('glow', 1.36, 1.36, 0.02, [x, 0.07, z], theme.accent, { seg: 72, glow: 1.8 }); }
  for (const [x, w, a, b] of [[-32.5, 11, 'Drive tomorrow', 'New electric models, on the floor today'], [-16.6, 7, 'Made to move', 'Robotics, heat and power']] as const) {
    const t = signTexture(w, 2.3, (g, W, H) => { const q = g.createLinearGradient(0, 0, W, H); q.addColorStop(0, '#f4f6f8'); q.addColorStop(0.5, '#dfe5ec'); q.addColorStop(1, mix(theme.accent, '#ffffff', 0.55)); g.fillStyle = q; g.fillRect(0, 0, W, H); g.globalAlpha = 0.5; g.strokeStyle = '#ffffff'; g.lineWidth = 0.03; for (let i = 0; i < 16; i++) { g.beginPath(); g.moveTo(-1, H * (0.4 + i * 0.07)); g.bezierCurveTo(W * 0.3, H * (0.1 + i * 0.05), W * 0.6, H * (1.2 - i * 0.02), W + 1, H * (0.1 + i * 0.06)); g.stroke(); } g.globalAlpha = 1; g.fillStyle = '#14181f'; g.textAlign = 'left'; const px = fit(g, a, W * 0.6, H * 0.26, 800); g.fillText(a, 0.45, H * 0.36 + px * 0.05); fit(g, b, W * 0.55, H * 0.1, 500); g.fillText(b, 0.45, H * 0.6); });
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, 2.3), new THREE.MeshStandardMaterial({ map: t, emissive: '#fff', emissiveMap: t, emissiveIntensity: 0.75, roughness: 0.4 })); m.position.set(x, 1.55, 42.56); m.rotation.y = Math.PI; root.add(m); k.box('metal', [w + 0.08, 2.38, 0.06], [x, 1.55, 42.6], '#b9bec5', { r: 0.01 });
  }
  // ----- Everyday clutter: cups, trays, bins, extinguishers, exit signs, desk equipment
  tables.forEach((t, i) => { const n = i % 4, y = 0.78; for (let c = 0; c <= n; c++) { const a = (t.r ?? 0) + c * 2.1 + i, d = 0.2 + ((i * 7 + c) % 3) * 0.05, x = t.x + Math.sin(a) * d, z = t.z + Math.cos(a) * d; if ((i + c) % 3 === 0) { k.box('satin', [0.36, 0.012, 0.26], [x, y + 0.006, z], '#5b4636', { r: 0.004, rot: [0, a, 0] }); k.cyl('satin', 0.085, 0.1, 0.014, [x - 0.05, y + 0.02, z], '#f2f0ea', { seg: 22 }); k.box('fabric', [0.07, 0.03, 0.05], [x - 0.05, y + 0.04, z], '#c08a4e', { r: 0.012, rot: [0, a * 2, 0] }); } else { k.cyl('satin', 0.065, 0.075, 0.01, [x, y + 0.005, z], '#f4f2ec', { seg: 22 }); k.cyl('satin', 0.032, 0.041, 0.075, [x, y + 0.045, z], (i + c) % 2 ? '#f4f2ec' : '#d9d2c3', { seg: 20 }); k.cyl('dark', 0.036, 0.036, 0.004, [x, y + 0.078, z], '#3a2417', { seg: 18 }); } if ((i + c) % 4 === 1) k.box('gloss', [0.075, 0.009, 0.15], [x + 0.13, y + 0.006, z + 0.04], '#15171b', { r: 0.003, rot: [0, a, 0] }); } });
  for (const [x, i] of [[31, 0], [38, 1], [45, 2]] as const) { k.box('dark', [0.36, 0.26, 0.05], [x + 1.6, 1.4, -38.55], '#17191d', { r: 0.01, rot: [-0.25, 0, 0] }); k.box('dark', [0.2, 0.12, 0.2], [x + 1.6, 1.18, -38.5], '#24272c', { r: 0.01 }); if (i < 2) { k.box('metal', [1.5, 0.06, 0.5], [x + 3.6, 1.16, -38.5], '#b9bec5', { r: 0.006 }); k.box('glass', [1.5, 0.36, 0.5], [x + 3.6, 1.36, -38.5], '#ffffff', { r: 0.004 }); k.box('metal', [1.52, 0.02, 0.52], [x + 3.6, 1.55, -38.5], '#b9bec5', { r: 0.004 }); for (let q = 0; q < 9; q++) k.box('fabric', [0.11, 0.05, 0.08], [x + 3.0 + (q % 5) * 0.29, 1.22, -38.62 + (q > 4 ? 0.22 : 0)], ['#c48a4a', '#8a5530', '#dcb27a'][q % 3]!, { r: 0.02, rot: [0, q, 0] }); } }
  for (let i = 0; i < 6; i++) { const x = 34.5 + i * 3.7; k.box('satin', [0.22, 0.13, 0.2], [x - 0.95, 1.17, 37.1], '#dfe1e4', { r: 0.015 }); k.box('dark', [0.14, 0.01, 0.02], [x - 0.95, 1.2, 36.995], '#23262b', { r: 0 }); for (let j = 0; j < 4; j++) k.box('satin', [0.1, 0.012 + j * 0.004, 0.21], [x + 0.05 + j * 0.13, 1.108, 36.85], ['#f4f2ec', theme.sign, '#e8e4da', theme.accent][j]!, { r: 0, rot: [0, (j - 1.5) * 0.06, 0] }); }
  for (const h of HALLS) for (const q of h.doors) { // exit sign over the inside of each door, extinguisher beside it
    const ew = q.side === 'e' || q.side === 'w', x = q.side === 'e' ? h.x1 - 0.24 : q.side === 'w' ? h.x0 + 0.24 : q.at, z = ew ? q.at : q.side === 's' ? h.z1 - 0.24 : h.z0 + 0.24, out = q.side === 'e' || q.side === 's' ? -1 : 1, t = signTexture(0.62, 0.24, (g, W, H) => { g.fillStyle = '#0b8a4b'; g.fillRect(0, 0, W, H); g.fillStyle = '#fff'; g.textAlign = 'center'; g.font = `800 0.16px ${FONT}`; g.fillText('EXIT', W / 2, H / 2 + 0.005); }, 500);
    const m = new THREE.Mesh(new THREE.PlaneGeometry(0.62, 0.24), new THREE.MeshStandardMaterial({ map: t, emissive: '#fff', emissiveMap: t, emissiveIntensity: 1.1 })); m.position.set(x + (ew ? out * 0.045 : 0), LOW + 0.32, z + (ew ? 0 : out * 0.045)); m.rotation.y = ew ? (out > 0 ? Math.PI / 2 : -Math.PI / 2) : out > 0 ? 0 : Math.PI; root.add(m); k.box('dark', ew ? [0.07, 0.28, 0.66] : [0.66, 0.28, 0.07], [x, LOW + 0.32, z], '#2a2d32', { r: 0.01 });
    const ex = ew ? x + out * 0.12 : x + q.width / 2 + 0.6, ez = ew ? z + q.width / 2 + 0.6 : z + out * 0.12; k.cyl('satin', 0.08, 0.08, 0.44, [ex, 0.62, ez], '#b3202a', { seg: 22 }); k.cyl('satin', 0.08, 0.03, 0.07, [ex, 0.87, ez], '#b3202a', { seg: 22 }); k.box('dark', [0.05, 0.06, 0.05], [ex, 0.94, ez], '#17181b', { r: 0.01 }); }
  // Wayfinding totems
  for (const [x, z] of [[-9.5, 2.5], [14.2, 6.5]] as const) { k.box('gloss', [0.8, 2.3, 0.16], [x, 1.17, z], '#15181e', { r: 0.02 }); k.box('metal', [1.0, 0.04, 0.5], [x, 0.02, z], '#aeb3ba', { r: 0.006 }); totem(root, x, z, theme, show); }
}
function planter(k: Kit, x: number, z: number, s: number, h: number) { k.box('concrete', [s, h, s], [x, h / 2, z], '#f0ebe2', { r: 0.03 }); k.box('dark', [s - 0.16, 0.02, s - 0.16], [x, h - 0.045, z], '#2b211b', { r: 0 });
  { const g = new THREE.SphereGeometry(1, 20, 8, 0, Math.PI * 2, 0, Math.PI / 2); g.scale((s - 0.2) * 0.62, 0.1, (s - 0.2) * 0.62); k.add('drape', g, [x, h - 0.05, z], '#35281f'); let q = Math.abs(x * 31 + z * 17) % 1; for (let i = 0; i < 150; i++) { q = (q * 9301 + 0.4927) % 1; const a = q * 6.28, q2 = (q * 7919) % 1, d = Math.sqrt(q2) * (s / 2 - 0.12), px = Math.max(-s / 2 + 0.12, Math.min(s / 2 - 0.12, Math.cos(a) * d * 1.25)), pz = Math.max(-s / 2 + 0.12, Math.min(s / 2 - 0.12, Math.sin(a) * d * 1.25)), r = Math.hypot(px, pz) / (s * 0.56); k.box('drape', [0.05 + q2 * 0.05, 0.012, 0.022 + q * 0.02], [x + px, h - 0.045 + 0.1 * Math.sqrt(Math.max(0, 1 - r * r)), z + pz], ['#5a4231', '#4a3527', '#6b503a', '#3b2b21'][i % 4]!, { r: 0, rot: [(q - 0.5) * 0.9, a, (q2 - 0.5) * 0.9] }); } } k.box('oak', [s + 0.36, 0.05, 0.36], [x, 0.46, z + s / 2 + 0.17], '#ffffff', { r: 0.012 }); for (const q of [-0.7, 0.7]) k.box('dark', [0.05, 0.44, 0.3], [x + q * s * 0.5, 0.22, z + s / 2 + 0.17], '#2b2e34', { r: 0.004 }); }
/** Space frame, lights and the plaza skylight. Only drawn when the camera is under it. */
function ceiling(high: THREE.Group, theme: Theme) {
  const k = new Kit(), k2 = new Kit(), Y = 9.1, inPlaza = (x: number, z: number) => x > -16 && x < 20 && z > -27 && z < 27;
  for (let x = -57; x <= 57; x += 9.5) k.box('dark', [0.3, 0.62, Z * 2], [x, Y, 0], '#d6d8da', { r: 0.01 });
  for (let z = -42; z <= 42; z += 7) k.box('dark', [X * 2, 0.34, 0.16], [0, Y - 0.1, z], '#cfd2d5', { r: 0.008 });
  for (let x = -54; x <= 54; x += 4.75) for (let z = -40; z <= 40; z += 7) if (!inPlaza(x, z)) k.box('glow', [0.16, 0.03, 3.4], [x, Y - 0.5, z + 0.6], '#fff6ea', { r: 0, glow: 2.6 });
  for (const x of [-49.9, -30.9, 30.9, 49.9]) {
    k.cyl('satin', 0.36, 0.36, Z * 2 - 0.3, [x, Y + 0.72, 0], '#c3c7cc', { rot: [Math.PI / 2, 0, 0], seg: 24 });
    for (let z = -43; z <= 43; z += 2.4) k.cyl('satin', 0.385, 0.385, 0.05, [x, Y + 0.72, z], '#aeb3b9', { rot: [Math.PI / 2, 0, 0], seg: 24 });
    for (let z = -40; z <= 40; z += 8) { k.cyl('satin', 0.2, 0.2, 0.5, [x, Y + 0.24, z], '#c3c7cc', { seg: 18 }); k.cyl('satin', 0.34, 0.24, 0.12, [x, Y - 0.04, z], '#dadcdf', { seg: 24 }); }
  }
  for (const x of [-45.1, 45.1]) { k.box('dark', [0.42, 0.06, Z * 2 - 0.3], [x, Y - 0.02, 0], '#6a6f76', { r: 0 }); for (const o of [-0.21, 0.21]) k.box('dark', [0.02, 0.12, Z * 2 - 0.3], [x + o, Y + 0.02, 0], '#7d828a', { r: 0 }); }
  for (let z = -38.5; z <= 38.5; z += 7) { k.cyl('satin', 0.026, 0.026, X * 2 - 0.3, [0, Y - 0.3, z + 1.4], '#c9ccd0', { rot: [0, 0, Math.PI / 2], seg: 8 }); }
  high.add(k.build({ cast: false, receive: false }));
  const hole = new THREE.Shape([[-X, -Z], [X, -Z], [X, Z], [-X, Z]].map(([a, b]) => new THREE.Vector2(a, b))); hole.holes.push(new THREE.Path([[-15.5, -26.5], [-15.5, 26.5], [19.5, 26.5], [19.5, -26.5]].map(([a, b]) => new THREE.Vector2(a, b)))); const deck = new THREE.Mesh(new THREE.ShapeGeometry(hole), deckMaterial()); deck.rotation.x = Math.PI / 2; deck.position.y = Y + 1.4; high.add(deck);
for (let x = -13; x < 20; x += 2.37) k2.box('dark', [0.07, 0.12, 53], [x, Y + 0.3, 0], '#e3e5e7', { r: 0 }); high.add(k2.build({ cast: false, receive: false })); void theme;
}
/** Invisible roof: blocks the sun over the halls and leaves the skylight's glazing bars as shadows on the plaza. */
function shades(root: THREE.Group) {
  const m = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false }), add = (w: number, h: number, d: number, x: number, z: number, y = 9.6) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); o.position.set(x, y, z); o.castShadow = true; o.userData.roof = true; root.add(o); };
  add(46, 0.2, 92, -38.6, 0); add(42.5, 0.2, 92, 40.9, 0); add(36, 0.2, 19, 2, -36.2); add(36, 0.2, 19, 2, 36.2);
  for (let i = 0; i <= 7; i++) add(0.26, 0.4, 54, -15.6 + i * 5.05, 0); for (let i = 0; i <= 10; i++) add(36, 0.3, 0.2, 2, -26.8 + i * 5.36);
}
function outside(root: THREE.Group) {
  const pave = tinted(MATS.concrete, '#b9b4aa'), lawn = new THREE.MeshStandardMaterial({ map: MATS.stone.map, roughness: 1 }), t = new THREE.TextureLoader(); void lawn;
  const gt = t.load('/tex/grass.webp'), gn = t.load('/tex/grass-n.webp'); gt.wrapS = gt.wrapT = gn.wrapS = gn.wrapT = THREE.RepeatWrapping; gt.colorSpace = THREE.SRGBColorSpace; gt.repeat.setScalar(0.16); gn.repeat.setScalar(0.4); gt.anisotropy = gn.anisotropy = 8;
  root.add(flat(new THREE.MeshStandardMaterial({ map: gt, normalMap: gn, roughness: 1, color: '#c9cfae' }), 900, 900, 0, -0.17, 0)); root.add(flat(pave, 142, 110, 0, -0.14, 0)); const road = tinted(MATS.concrete, '#5c5e62'); root.add(flat(road, 900, 9, 0, -0.13, 96)); root.add(flat(road, 9, 900, -112, -0.135, 0));
  const slab = new THREE.Mesh(new THREE.BoxGeometry(X * 2 + 0.7, 0.3, Z * 2 + 0.7), tinted(MATS.concrete, '#cfcabf')); slab.position.y = -0.155; slab.receiveShadow = true; root.add(slab);
}
export { FONT };

/** Large-format prints on the plaza side of the partitions: event branding, programme, map and sponsor walls. */
function wallGraphics(root: THREE.Group, k: Kit, theme: Theme, show: Exhibition) {
  const deep = mix(theme.sign, '#05070d', 0.35), pale = '#f3f1ec', names = HALLS.map((h) => h.name), sponsors = show.sponsors;
  const put = (w: number, h: number, x: number, z: number, ry: number, draw: (g: CanvasRenderingContext2D, W: number, H: number) => void) => { const t = signTexture(w, h, draw, 150), m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map: t, roughness: 0.55, envMapIntensity: 0.7 })); m.position.set(x, 0.32 + h / 2, z); m.rotation.y = ry; m.receiveShadow = true; root.add(m); const c = Math.cos(ry), s = Math.sin(ry); k.at(x, 0, z, ry); for (const q of [-1, 1]) { k.box('metal', [0.03, h + 0.06, 0.03], [(q * w) / 2, 0.32 + h / 2, 0], '#c3c7cd', { r: 0.004 }); k.box('metal', [w + 0.06, 0.03, 0.03], [0, 0.32 + h / 2 + (q * h) / 2, 0], '#c3c7cd', { r: 0.004 }); } k.at(0, 0, 0); void c; void s; };
  const waves = (g: CanvasRenderingContext2D, W: number, H: number, col: string, n = 30) => { g.strokeStyle = col; g.lineWidth = 0.012; for (let i = 0; i < n; i++) { g.beginPath(); for (let x = 0; x <= W + 0.1; x += W / 60) g.lineTo(x, H * 0.62 + Math.sin(x * 0.9 + i * 0.16) * (0.1 + i * 0.028) + (i - n / 2) * 0.018); g.stroke(); } };
  const hero = (g: CanvasRenderingContext2D, W: number, H: number) => { const q = g.createLinearGradient(0, 0, W, H); q.addColorStop(0, deep); q.addColorStop(0.6, theme.sign); q.addColorStop(1, mix(theme.sign, theme.accent, 0.55)); g.fillStyle = q; g.fillRect(0, 0, W, H); waves(g, W, H, 'rgba(255,255,255,.22)'); g.fillStyle = '#fff'; g.textAlign = 'left'; const px = fit(g, show.name, W * 0.8, H * 0.26, 800); g.fillText(show.name, 0.4, H * 0.36 + px * 0.05); fit(g, show.tagline || 'Welcome', W * 0.6, H * 0.12, 500); g.fillText(show.tagline || 'Welcome', 0.4, H * 0.62); };
  const wall = (g: CanvasRenderingContext2D, W: number, H: number) => { g.fillStyle = pale; g.fillRect(0, 0, W, H); g.fillStyle = theme.sign; g.fillRect(0, 0, W, 0.12); g.textAlign = 'center'; const list = sponsors.length ? sponsors : [{ name: show.name, color: theme.sign }], cols = Math.max(3, Math.round(W / 2)), rows = 3; for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) { const s = list[(r * 2 + c) % list.length]!; g.fillStyle = s.color; const px = fit(g, s.name, (W / cols) * 0.76, 0.24, 800); g.fillText(s.name, ((c + 0.5) * W) / cols, 0.12 + ((r + 0.5) * (H - 0.12)) / rows + px * 0.05); } };
  const programme = (g: CanvasRenderingContext2D, W: number, H: number) => { g.fillStyle = deep; g.fillRect(0, 0, W, H); g.fillStyle = theme.accent; g.fillRect(0, 0, 0.1, H); g.textAlign = 'left'; g.fillStyle = '#fff'; g.font = `800 0.3px ${FONT}`; g.fillText('Today', 0.4, 0.36); const rows = [['09:30', 'Doors open', 'Registration'], ['10:00', 'Opening keynote', names[0]!], ['11:15', 'Buying with agents', names[1]!], ['13:00', 'Lunch', names[2]!], ['14:30', 'Hall tours', names[3]!], ['16:00', 'Meet the exhibitors', names[4]!]]; rows.forEach(([a, b, c], i) => { const y = 0.82 + i * 0.29; g.globalAlpha = 0.7; g.font = `500 0.15px ${FONT}`; g.fillText(a!, 0.4, y); g.globalAlpha = 1; g.font = `600 0.17px ${FONT}`; g.fillText(b!, 1.0, y); g.globalAlpha = 0.7; g.font = `500 0.14px ${FONT}`; g.textAlign = 'right'; g.fillText(c!.replace('Main Conference Hall', 'Main hall').replace('Breakout Sessions', 'Breakout').replace('Exhibition ', ''), W - 0.3, y); g.textAlign = 'left'; g.globalAlpha = 1; }); };
  const map = floorMap(theme); 
  const e = Math.PI / 2, dA = -15.86, dB = 19.86;
  put(4.6, 2.5, dA, 15.2, e, wall); put(4.0, 2.5, dA, -5.6, e, programme); put(3.7, 2.5, dA, 4.0, e, map);
  put(4.6, 2.5, dB, 15.2, -e, hero); put(4.0, 2.5, dB, -5.6, -e, wall); put(3.7, 2.5, dB, 4.0, -e, programme);
  put(6.2, 2.5, -7.0, -26.86, 0, hero); put(6.2, 2.5, 7.2, -26.86, 0, wall); put(9.5, 2.5, 13.2, 26.86, Math.PI, hero); put(6.4, 2.5, -31, 26.86, Math.PI, wall); put(8, 2.5, -17.86, -30, e, wall); put(8, 2.5, 17.86, -30, -e, hero);
}

/** What each hall wears on its inner walls. Trade halls get pipe-and-drape, the café and lounge timber slats, the stages dark acoustic drape. */
function cladding(k: Kit, h: Hall, theme: Theme) {
  const cx = (h.x0 + h.x1) / 2, cz = (h.z0 + h.z1) / 2;
  for (const w of wallsOf(h)) {
    const ew = Math.abs(w.x1 - w.x0) < 0.01, len = (ew ? w.z1 - w.z0 : w.x1 - w.x0) - 0.5, inward = ew ? Math.sign(cx - w.x0) : Math.sign(cz - w.z0), mx = (w.x0 + w.x1) / 2, mz = (w.z0 + w.z1) / 2; if (len < 1) continue;
    const at = (t: number, y: number, o: number): [number, number, number] => (ew ? [w.x0 + inward * o, y, mz + t] : [mx + t, y, w.z0 + inward * o]), S = (a: number, y: number, b: number): [number, number, number] => (ew ? [b, y, a] : [a, y, b]);
    if (h.kind === 'cafeteria' || h.kind === 'lounge' || h.kind === 'registration') {
      const wood = h.kind === 'lounge' ? 'walnut' : 'oak', n = Math.floor(len / 0.2); k.box('dark', S(len, 2.72, 0.02), at(0, 1.5, 0.14), h.kind === 'lounge' ? '#231c18' : '#4a4038', { r: 0 });
      for (let i = 0; i < n; i++) k.box(wood, S(0.135, 2.7, 0.045), at(-len / 2 + (i + 0.5) * (len / n), 1.5, 0.17), ['#ffffff', '#f1ebe4', '#fbf6ef', '#e9e1d8'][(i * 7) % 4]!, { r: 0, uv: [i * 0.37, (i * 0.61) % 2.4] });
      k.box('glow', S(len, 0.014, 0.02), at(0, 2.88, 0.19), '#ffe2b4', { r: 0, glow: 1.7 });
    } else {
      const col = h.kind === 'exhibition' ? '#3f434b' : h.kind === 'breakout' ? '#5c6678' : h.kind === 'showroom' ? '#24272d' : '#1b1f2c', step = 0.05, n = Math.round(len / step), pos: number[] = [], idx: number[] = [];
      // Pleated drape: a folded ribbon whose folds vary in depth and lean slightly towards the hem.
      for (let i = 0; i <= n; i++) { const t = -len / 2 + i * step, f = Math.sin(t * 15.5 + Math.sin(t * 2.3) * 1.4) * 0.045 + Math.sin(t * 5.1) * 0.012; for (const [y, g] of [[0.05, 1.25], [2.86, 0.8]] as const) { const [x, yy, z] = at(t, y, 0.24 + f * g); pos.push(x, yy, z); } if (i < n) { const a = i * 2; const flip = (ew ? inward < 0 : inward > 0); idx.push(...(flip ? [a, a + 2, a + 1, a + 1, a + 2, a + 3] : [a, a + 1, a + 2, a + 1, a + 3, a + 2])); } }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals(); k.add('drape', g, [0, 0, 0], col); k.bar('metal', at(-len / 2, 2.88, 0.24), at(len / 2, 2.88, 0.24), 0.022, '#c4c8ce', 10);
    }
  }
  void theme;
}

/** Profiled steel roof deck: ribs every 30 cm, drawn into the shading so it stays clean at a distance. */
function deckMaterial() {
  const c = document.createElement('canvas'); c.width = 64; c.height = 4; const g = c.getContext('2d')!, q = g.createLinearGradient(0, 0, 64, 0); for (const [t, v] of [[0, '#8d9095'], [0.12, '#a9adb2'], [0.45, '#a5a9ae'], [0.55, '#6b6e73'], [0.62, '#55585c'], [0.92, '#5a5d62'], [1, '#8d9095']] as const) q.addColorStop(t, v); g.fillStyle = q; g.fillRect(0, 0, 64, 4);
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(3.2, 1); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 16; return new THREE.MeshStandardMaterial({ map: t, emissive: '#ffffff', emissiveMap: t, emissiveIntensity: 0.16, roughness: 0.9 });
}

const floorMap = (theme: Theme) => (g: CanvasRenderingContext2D, W: number, H: number) => { g.fillStyle = '#f3f1ec'; g.fillRect(0, 0, W, H); g.fillStyle = theme.sign; g.textAlign = 'left'; g.font = `800 0.26px ${FONT}`; g.fillText('You are here', 0.35, 0.34); const s = Math.min((W - W * 0.1) / 124, (H - 0.85) / 92), ox = W / 2, oy = 0.62 + 46 * s; for (const h of HALLS) { g.fillStyle = h.kind === 'exhibition' ? theme.carpet : theme.sign; g.fillRect(ox + h.x0 * s, oy + h.z0 * s, (h.x1 - h.x0) * s, (h.z1 - h.z0) * s); g.fillStyle = '#fff'; g.textAlign = 'center'; fit(g, h.name, (h.x1 - h.x0) * s * 0.86, 0.11, 600); g.fillText(h.name, ox + ((h.x0 + h.x1) / 2) * s, oy + ((h.z0 + h.z1) / 2) * s); } g.fillStyle = '#e8590c'; g.beginPath(); g.arc(ox + 8 * s, oy + 6 * s, 0.07, 0, 7); g.fill(); };
/** Wayfinding screens: event name, directions and a small plan. */
function totem(root: THREE.Group, x: number, z: number, theme: Theme, show: Exhibition) {
  const t = signTexture(0.7, 2.0, (g, W, H) => { const q = g.createLinearGradient(0, 0, 0, H); q.addColorStop(0, theme.sign); q.addColorStop(1, mix(theme.sign, '#04060c', 0.7)); g.fillStyle = q; g.fillRect(0, 0, W, H); g.fillStyle = '#fff'; g.textAlign = 'left'; const words = show.name.split(' '), half = Math.ceil(words.length / 2); [words.slice(0, half).join(' '), words.slice(half).join(' ')].forEach((l, i) => { fit(g, l, W - 0.12, 0.085, 800); g.fillText(l, 0.06, 0.13 + i * 0.1); });
    [['←', 'Hall A'], ['→', 'Hall B'], ['↑', 'Main hall'], ['↑', 'Breakout'], ['↗', 'Cafeteria'], ['↓', 'Lounge, showroom']].forEach(([a, b], i) => { const y = 0.42 + i * 0.125; g.fillStyle = 'rgba(255,255,255,.1)'; g.fillRect(0.05, y - 0.05, W - 0.1, 0.1); g.fillStyle = '#fff'; g.font = `700 0.06px ${FONT}`; g.fillText(a!, 0.075, y + 0.003); g.font = `600 0.05px ${FONT}`; g.fillText(b!, 0.17, y + 0.003); });
    g.save(); g.translate(0.05, 1.27); g.scale(0.17, 0.17); g.beginPath(); g.rect(0, 0, 3.53, 3.6); g.clip(); floorMap(theme)(g, 3.53, 3.6); g.restore(); }, 700);
  for (const s of [1, -1]) { const m = new THREE.Mesh(new THREE.PlaneGeometry(0.7, 2.0), new THREE.MeshStandardMaterial({ map: t, emissiveMap: t, emissive: '#fff', emissiveIntensity: 0.6, roughness: 0.15 })); m.position.set(x, 1.24, z + s * 0.082); m.rotation.y = s > 0 ? 0 : Math.PI; root.add(m); }
}

/** A pleated cloth between two points, hanging from height h. */
function drape(k: Kit, x0: number, z0: number, x1: number, z1: number, h: number, color: string) {
  const L = Math.hypot(x1 - x0, z1 - z0), n = Math.round(L / 0.055), dx = (x1 - x0) / L, dz = (z1 - z0) / L, pos: number[] = [], idx: number[] = [];
  for (let i = 0; i <= n; i++) { const t = (i / n) * L, f = Math.sin(t * 13 + Math.sin(t * 1.9) * 1.6) * 0.06; for (const [y, g] of [[0.04, 1.3], [h, 0.8]] as const) pos.push(x0 + dx * t - dz * f * g, y, z0 + dz * t + dx * f * g); if (i < n) { const a = i * 2; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals(); k.add('drape', g, [0, 0, 0], color);
}

/** Soft shade under a car body, darkest where the tyres touch. */
function underCar() {
  const c = document.createElement('canvas'); c.width = 128; c.height = 206; const g = c.getContext('2d')!, im = g.createImageData(128, 206);
  for (let y = 0; y < 206; y++) for (let x = 0; x < 128; x++) { const X = (x / 128 - 0.5) * 3.3, Z = (y / 206 - 0.5) * 5.3, d = Math.max(0, Math.hypot(Math.max(Math.abs(X) - 0.85, 0), Math.max(Math.abs(Z) - 1.75, 0))), body = Math.exp(-(d * d) / 0.055) * 0.82; let tyre = 0; for (const tx of [-1.05, 1.05]) for (const tz of [-1.5, 1.2]) { const q = ((X - tx) / 0.2) ** 2 + ((Z - tz) / 0.26) ** 2; tyre = Math.max(tyre, Math.exp(-q)); } im.data.set([0, 0, 0, Math.min(1, body + tyre * 0.6) * 255], (y * 128 + x) * 4); }
  g.putImageData(im, 0, 0); return new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
}
