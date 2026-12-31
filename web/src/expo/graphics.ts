import * as THREE from 'three';
import { contrast, type BoothDesign } from '../../../shared/src/exhibition';

/** Printed graphics for a stand: mural, side walls, header, counter front, roll-up banner and screen, all in one atlas. */
export interface Copy { headline: string; points: string[]; photos: string[] }
export const COPY: Record<string, Copy> = {
  'Lumen Print': { headline: 'Colour that stops people', points: ['Wide format to 3.2 m', 'Fabric, vinyl and board', 'Next-day proofs'], photos: ['printer'] },
  'Northwind HVAC': { headline: 'Quiet heat. Clean air.', points: ['Air-source heat pumps', 'Zoned ventilation', 'Remote monitoring'], photos: ['heatpump'] },
  Papertrail: { headline: 'Every document, one search', points: ['Shared workspaces', 'Version history', 'Approval flows'], photos: ['server'] },
  FitnessPro: { headline: 'Built for busy gyms', points: ['Cardio', 'Strength', 'Free weights'], photos: ['treadmill', 'rack', 'dumbbells'] },
  Brightcell: { headline: 'Store the sun', points: ['Modular 5 kWh units', 'Ten-year cells', 'Wall or floor mount'], photos: ['battery'] },
  'Cobalt Robotics Lab': { headline: 'Six axes. No drama.', points: ['5 kg payload', 'Teach by hand', 'Ready in a day'], photos: ['robot'] },
  'Harvest Table': { headline: 'Good food, served fast', points: ['Event catering', 'Seasonal menus', 'Zero-waste kitchens'], photos: ['espresso'] },
  'ProFit Fitness': { headline: 'Train without limits', points: ['Cable systems', 'Power racks', 'Studio kits'], photos: ['cable', 'treadmill', 'kettlebells'] },
  Clearpane: { headline: 'Glass that thinks', points: ['Tints on demand', 'Cuts solar gain', 'Retrofit ready'], photos: ['glass'] },
  'Ironclad Supply': { headline: 'Steel you can trust', points: ['11-gauge frames', 'Ten-year warranty', 'Made to order'], photos: ['rack', 'dumbbells', 'kettlebells'] },
  Medisense: { headline: 'See the change sooner', points: ['Continuous monitoring', 'Clear alarms', 'Ward to home'], photos: ['monitor'] },
  'Studio Loop': { headline: 'Hear the whole room', points: ['Line arrays', 'Digital mixing', 'Install and hire'], photos: ['speakers'] },
  'Pylon Networks': { headline: 'Coverage, corner to corner', points: ['Private 5G', 'Edge servers', 'Managed Wi-Fi'], photos: ['server'] },
  'Green Future': { headline: 'Power from thin air', points: ['Micro wind turbines', 'Carbon reporting', 'Community energy'], photos: ['turbine'] },
  Voltline: { headline: 'Charge while you park', points: ['150 kW rapid units', 'Tap to pay', 'Site design'], photos: ['charger'] },
  'Fitness Plus': { headline: 'Your studio, sorted', points: ['Starter packages', 'In stock now', 'Finance available'], photos: ['rower', 'treadmill', 'dumbbells'] },
  'Atlas Insurance': { headline: 'Cover for what is next', points: ['Business', 'Events', 'Cyber'], photos: [] },
  'Tidewater Labs': { headline: 'Water, made clear', points: ['Filtration', 'Reuse systems', 'Live testing'], photos: ['filters'] },
  Homewise: { headline: 'Home runs better', points: ['Laundry', 'Kitchen', 'Smart control'], photos: ['washer'] },
  'Summit Strength': { headline: 'Raise the bar', points: ['Quick ship', 'Install included', 'Club design'], photos: ['cable', 'rower', 'rack'] },
  'Copperline Coffee': { headline: 'The good stuff, daily', points: ['Two and three group', 'Barista training', 'Service plans'], photos: ['espresso'] },
};
const photos = new Map<string, Promise<HTMLImageElement>>();
const photo = (n: string) => { let p = photos.get(n); if (!p) { p = new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = `/photos/${n}.webp`; }); photos.set(n, p); } return p; };

export type Region = 'mural' | 'left' | 'right' | 'header' | 'counter' | 'rollup' | 'screen' | 'tag';
/** Pixel rectangles in a 2048 x 1024 sheet. */
const AREA: Record<Region, [x: number, y: number, w: number, h: number]> = { mural: [0, 0, 1240, 580], left: [1244, 0, 400, 460], right: [1648, 0, 400, 460], header: [0, 584, 1240, 124], counter: [0, 712, 500, 280], rollup: [1244, 464, 236, 556], screen: [504, 712, 520, 294], tag: [1484, 464, 564, 150] };
export function regionUV(g: THREE.BufferGeometry, r: Region): THREE.BufferGeometry {
  const [x, y, w, h] = AREA[r], uv = g.attributes.uv!; for (let i = 0; i < uv.count; i++) uv.setXY(i, (x + 1 + uv.getX(i) * (w - 2)) / 2048, 1 - (y + 1 + (1 - uv.getY(i)) * (h - 2)) / 1024); uv.needsUpdate = true; return g;
}
const mix = (a: string, b: string, t: number) => `#${new THREE.Color(a).lerp(new THREE.Color(b), t).getHexString()}`;
const FONT = '"Archivo Variable", sans-serif';

export function boothSheet(d: BoothDesign, seed: number, size: number): THREE.CanvasTexture {
  const c = document.createElement('canvas'); c.width = size; c.height = size / 2;
  const g = c.getContext('2d')!, k = size / 2048, t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  const copy = COPY[d.company] ?? { headline: d.tagline || `Meet ${d.company}`, points: d.sector ? [d.sector, 'Talk to us', 'Take a brochure'] : ['Talk to us', 'Take a brochure'], photos: [] };
  const draw = (img: HTMLImageElement[]) => { g.setTransform(k, 0, 0, k, 0, 0); paint(g, d, copy, seed, img); t.needsUpdate = true; };
  draw([]);
  if (copy.photos.length) void Promise.all(copy.photos.map(photo)).then(draw, () => {});
  return t;
}
function fit(g: CanvasRenderingContext2D, s: string, w: number, px: number, weight = 700, width = 100) { g.font = `${weight} ${px}px ${FONT}`; (g as unknown as { fontStretch: string }).fontStretch = width > 105 ? 'expanded' : width < 95 ? 'condensed' : 'normal'; const m = g.measureText(s).width; if (m > w) g.font = `${weight} ${(px * w) / m}px ${FONT}`; return Math.min(px, (px * w) / m); }
function wrap(g: CanvasRenderingContext2D, s: string, w: number): string[] { const out: string[] = []; let line = ''; for (const word of s.split(' ')) { const n = line ? `${line} ${word}` : word; if (g.measureText(n).width > w && line) { out.push(line); line = word; } else line = n; } if (line) out.push(line); return out; }
/** A simple geometric mark, different for every company. */
export function logo(g: CanvasRenderingContext2D, x: number, y: number, s: number, seed: number, col: string) {
  g.save(); g.translate(x, y); g.fillStyle = g.strokeStyle = col; g.lineWidth = s * 0.16; const r = s / 2;
  switch (seed % 7) {
    case 0: g.beginPath(); g.arc(0, 0, r * 0.82, 0.6, 5.4); g.stroke(); g.beginPath(); g.arc(r * 0.5, 0, r * 0.2, 0, 7); g.fill(); break;
    case 1: for (let i = 0; i < 3; i++) g.fillRect(-r + i * s * 0.36, r - (i + 1) * s * 0.33, s * 0.27, (i + 1) * s * 0.33); break;
    case 2: g.beginPath(); g.moveTo(-r, r * 0.8); g.lineTo(0, -r * 0.85); g.lineTo(r, r * 0.8); g.lineTo(r * 0.45, r * 0.8); g.lineTo(0, -r * 0.02); g.lineTo(-r * 0.45, r * 0.8); g.fill(); break;
    case 3: g.beginPath(); for (let i = 0; i < 6; i++) g.lineTo(Math.cos(i * 1.047 + 0.52) * r * 0.86, Math.sin(i * 1.047 + 0.52) * r * 0.86); g.closePath(); g.stroke(); g.beginPath(); g.arc(0, 0, r * 0.26, 0, 7); g.fill(); break;
    case 4: g.beginPath(); g.arc(-r * 0.3, 0, r * 0.62, 0, 7); g.fill(); g.globalAlpha = 0.6; g.beginPath(); g.arc(r * 0.34, 0, r * 0.62, 0, 7); g.fill(); break;
    case 5: g.fillRect(-r, -r * 0.24, s, r * 0.48); g.fillRect(-r * 0.86, -r * 0.7, r * 0.34, s * 0.7); g.fillRect(r * 0.52, -r * 0.7, r * 0.34, s * 0.7); break;
    default: for (let i = 0; i < 3; i++) { g.beginPath(); g.arc(-r * 0.7, r * 0.7, r * (0.42 + i * 0.5), -1.57, 0); g.stroke(); }
  }
  g.restore();
}
function paint(g: CanvasRenderingContext2D, d: BoothDesign, copy: Copy, seed: number, img: HTMLImageElement[]) {
  const ink = d.accent, base = d.color, white = '#f6f5f2', dark = contrast(base, '#ffffff') > 4 ? base : mix(base, '#0d1016', 0.72), layout = seed % 4, L = (r: Region) => AREA[r];
  const area = (r: Region, fill: string, fn: (x: number, y: number, w: number, h: number) => void) => { const [x, y, w, h] = L(r); g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip(); g.fillStyle = fill; g.fillRect(x, y, w, h); fn(x, y, w, h); g.restore(); };
  g.textBaseline = 'alphabetic'; g.textAlign = 'left';
  // Product shots sit on a light backdrop, so multiplying them onto a panel makes them look printed on it.
  const shot = (i: number, x: number, y: number, s: number, h = s, tone = 'multiply') => { const p = img[i % Math.max(1, img.length)]; if (!p) return; g.save(); g.globalCompositeOperation = tone as GlobalCompositeOperation; const a = Math.min(p.width, (p.width * s) / h), b = Math.min(p.height, (p.height * h) / s); g.drawImage(p, (p.width - a) / 2, (p.height - b) / 2, a, b, x, y, s, h); g.restore(); };
  // Real sentences instead of placeholder bars.
  const lines = [`Visit our team for a live ${/gym|fitness/i.test(d.sector) ? 'trial' : 'demonstration'} and show pricing.`, 'Order at the event for free delivery and a longer warranty.', 'Scan the code at the counter for the full catalogue.'];
  const body = (x: number, y: number, w: number, n: number, col: string, a = 0.75) => { g.fillStyle = col; g.globalAlpha = a; const px = Math.max(12, w * 0.047); g.font = `500 ${px}px ${FONT}`; wrap(g, `${lines[seed % 3]} ${lines[(seed + 1) % 3]}`, w).slice(0, n).forEach((l, i) => g.fillText(l, x, y + px + i * px * 1.32)); g.globalAlpha = 1; };
  const list = (x: number, y: number, w: number, px: number, col: string, dot: string) => copy.points.forEach((p, i) => { g.fillStyle = dot; g.fillRect(x, y + i * px * 1.75 - px * 0.62, px * 0.5, px * 0.5); g.fillStyle = col; fit(g, p, w - px, px, 500); g.fillText(p, x + px, y + i * px * 1.75); });
  const glow = (x: number, y: number, r: number, col: string, a: number) => { const q = g.createRadialGradient(x, y, 0, x, y, r); q.addColorStop(0, col); q.addColorStop(1, 'rgba(0,0,0,0)'); g.globalAlpha = a; g.fillStyle = q; g.fillRect(x - r, y - r, r * 2, r * 2); g.globalAlpha = 1; };
  const big = (s: string, x: number, y: number, w: number, px: number, col: string, max = 3) => { g.fillStyle = col; g.font = `800 ${px}px ${FONT}`; const ls = wrap(g, s, w).slice(0, max); ls.forEach((l, i) => { fit(g, l, w, px, 800); g.fillText(l, x, y + i * px * 1.02); }); return y + ls.length * px * 1.02; };

  area('mural', layout === 1 ? white : base, (x, y, w, h) => {
    if (layout === 0) { const q = g.createLinearGradient(x, y, x + w, y + h); q.addColorStop(0, base); q.addColorStop(1, mix(base, '#000', 0.42)); g.fillStyle = q; g.fillRect(x, y, w, h); g.fillStyle = mix(white, base, 0.05); g.beginPath(); g.moveTo(x + w * 0.58, y); g.lineTo(x + w, y); g.lineTo(x + w, y + h); g.lineTo(x + w * 0.44, y + h); g.fill(); g.save(); g.clip(); shot(0, x + w * 0.5, y + 10, h * 1.0, h * 0.98); g.restore(); if (img.length > 2) shot(2, x + w * 0.83, y + h * 0.54, h * 0.4); }
    if (layout === 1) { g.fillStyle = base; g.fillRect(x, y + h * 0.8, w, h * 0.2); g.fillRect(x, y, w * 0.015, h); const n = Math.max(1, img.length), s = Math.min(h * 0.72, (w * 0.56) / n); for (let i = 0; i < n; i++) shot(i, x + w * 0.42 + i * s, y + h * 0.06, s); }
    if (layout === 2) { glow(x + w * 0.72, y + h * 0.45, h * 0.95, mix(base, '#ffffff', 0.55), 0.9); g.strokeStyle = ink; g.globalAlpha = 0.16; g.lineWidth = 3; for (let i = 0; i < 9; i++) { g.beginPath(); g.arc(x + w * 0.72, y + h * 0.5, 90 + i * 58, 0, 7); g.stroke(); } g.globalAlpha = 1; shot(0, x + w * 0.52, y + h * 0.02, h * 0.96, h * 0.96); }
    if (layout === 3) { g.fillStyle = mix(base, '#000', 0.25); g.fillRect(x, y, w, h); const n = 3, s = w * 0.17; for (let i = 0; i < n * 2; i++) { const px = x + w * 0.46 + (i % n) * (s + 12), py = y + 24 + Math.floor(i / n) * (h * 0.46); g.fillStyle = [white, mix(base, '#fff', 0.72), mix(base, '#fff', 0.86)][(i + seed) % 3]!; g.fillRect(px, py, s, h * 0.43); g.save(); g.beginPath(); g.rect(px, py, s, h * 0.43); g.clip(); if (img.length) shot(i, px - 10, py - 4, h * 0.45); else { g.fillStyle = base; g.globalAlpha = 0.5; logo(g, px + s / 2, py + h * 0.21, s * 0.5, seed + i, base); } g.restore(); } }
    const lx = x + 56, on = layout === 1 ? dark : ink, col = layout === 1 ? base : ink;
    logo(g, lx + 28, y + 74, 56, seed, col); g.fillStyle = on; fit(g, d.company, w * 0.3, 40, 800); g.fillText(d.company, lx + 72, y + 88);
    const e = big(copy.headline, lx, y + 206, w * 0.36, 70, on); list(lx, e + 26, w * 0.32, 23, on, layout === 1 ? base : mix(ink, base, 0.35));
    if (layout === 1) { g.fillStyle = ink; fit(g, `www.${d.company.toLowerCase().replace(/[^a-z0-9]/g, '')}.example`, w * 0.3, 26, 600); g.fillText(`www.${d.company.toLowerCase().replace(/[^a-z0-9]/g, '')}.example`, lx, y + h * 0.92); }
  });
  for (const [r, n] of [['left', 1], ['right', 2]] as const) area(r, n === 1 ? white : mix(base, '#fff', 0.88), (x, y, w, h) => {
    g.fillStyle = base; g.fillRect(x, y, w, h * 0.17); logo(g, x + 40, y + h * 0.085, 38, seed, ink); g.fillStyle = ink; fit(g, d.company, w - 110, 27, 700); g.fillText(d.company, x + 74, y + h * 0.085 + 9);
    if (img.length) shot(n, x + 40, y + h * 0.18, w - 80, h * 0.5); else { glow(x + w / 2, y + h * 0.42, w * 0.5, mix(base, '#fff', 0.4), 0.8); logo(g, x + w / 2, y + h * 0.42, w * 0.36, seed, mix(base, '#fff', 0.1)); }
    g.fillStyle = dark; const p = copy.points[(n - 1) % copy.points.length]!; fit(g, p, w - 60, 29, 700); g.fillText(p, x + 30, y + h * 0.76); body(x + 30, y + h * 0.8, w - 60, 4, dark);
  });
  area('header', base, (x, y, w, h) => { const q = g.createLinearGradient(x, y, x, y + h); q.addColorStop(0, mix(base, '#fff', 0.1)); q.addColorStop(1, mix(base, '#000', 0.12)); g.fillStyle = q; g.fillRect(x, y, w, h); const px = fit(g, d.company, w * 0.72, h * 0.6, 800), tw = g.measureText(d.company).width; logo(g, x + (w - tw) / 2 - 28, y + h / 2, h * 0.52, seed, ink); g.fillStyle = ink; g.font = g.font; g.fillText(d.company, x + (w - tw) / 2 + 26, y + h / 2 + px * 0.35); });
  area('counter', seed % 2 ? base : white, (x, y, w, h) => { const f = seed % 2 ? ink : base; logo(g, x + w / 2, y + h * 0.36, h * 0.36, seed, f); g.textAlign = 'center'; g.fillStyle = f; fit(g, d.company, w * 0.8, 46, 800); g.fillText(d.company, x + w / 2, y + h * 0.74); if (d.tagline) { fit(g, d.tagline, w * 0.7, 21, 500); g.fillText(d.tagline, x + w / 2, y + h * 0.87); } g.textAlign = 'left'; });
  area('rollup', white, (x, y, w, h) => { g.fillStyle = base; g.fillRect(x, y, w, h * 0.3); logo(g, x + w / 2, y + 58, 54, seed, ink); g.textAlign = 'center'; g.fillStyle = ink; fit(g, d.company, w - 36, 30, 800); g.fillText(d.company, x + w / 2, y + 128); g.textAlign = 'left'; if (img.length) shot(seed, x + 8, y + h * 0.32, w - 16); big(copy.headline, x + 18, y + h * 0.78, w - 36, 25, dark); body(x + 18, y + h * 0.89, w - 36, 3, dark); });
  area('screen', '#0c1017', (x, y, w, h) => { const q = g.createLinearGradient(x, y, x + w, y + h); q.addColorStop(0, mix(base, '#fff', 0.25)); q.addColorStop(1, mix(base, '#000', 0.55)); g.fillStyle = q; g.fillRect(x, y, w, h); if (img.length) { g.fillStyle = '#f0f2f5'; g.beginPath(); g.arc(x + w * 0.74, y + h * 0.5, h * 0.42, 0, 7); g.fill(); g.save(); g.clip(); shot(0, x + w * 0.74 - h * 0.44, y + h * 0.06, h * 0.88); g.restore(); } const w2 = img.length ? w * 0.44 : w * 0.8; big(copy.headline, x + 30, y + h * 0.4, w2, 37, '#ffffff'); g.fillStyle = 'rgba(255,255,255,.8)'; fit(g, copy.points[0]!, w2, 19, 500); g.fillText(copy.points[0]!, x + 30, y + h * 0.82); });
  area('tag', dark, (x, y, w, h) => { g.fillStyle = '#ffffff'; fit(g, d.company, w - 60, 52, 700); g.fillText(d.company, x + 30, y + 66); g.globalAlpha = 0.75; fit(g, d.sector || 'Exhibitor', w - 60, 30, 500); g.fillText(d.sector || 'Exhibitor', x + 30, y + 112); g.globalAlpha = 1; });
}
/** A stand-alone printed sign. */
export function signTexture(w: number, h: number, draw: (g: CanvasRenderingContext2D, w: number, h: number) => void, density = 110): THREE.CanvasTexture {
  const c = document.createElement('canvas'), k = Math.min(density, 2048 / Math.max(w, h)); c.width = Math.round(w * k); c.height = Math.round(h * k); const g = c.getContext('2d')!; g.scale(k, k); g.textBaseline = 'middle'; draw(g, w, h); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}
export { FONT, fit, mix };
