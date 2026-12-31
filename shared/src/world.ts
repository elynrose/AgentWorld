import type { Vec2 } from './types';

/**
 * The convention center floor plan, in metres. x runs left to right, z runs back to front.
 * The backend walks agents through this plan and the web app draws it, so both use this file.
 */
export const WORLD = { minX: -62, maxX: 62, minZ: -46, maxZ: 46 } as const;
export const FOUNTAIN = { x: 2, z: -2, r: 6.5 } as const;

export interface Hall {
  id: string; name: string; x0: number; x1: number; z0: number; z1: number;
  kind: 'exhibition' | 'conference' | 'breakout' | 'cafeteria' | 'showroom' | 'lounge' | 'registration';
  doors: { side: 'n' | 's' | 'e' | 'w'; at: number; width: number }[];
  visit: Vec2;
  sign: Vec2;
}

export const HALLS: Hall[] = [
  { id: 'conference', name: 'Main Conference Hall', kind: 'conference', x0: -58, x1: -18, z0: -42, z1: -14, doors: [{ side: 'e', at: -19, width: 5 }], visit: [-21, -18], sign: [-38, -14] },
  { id: 'breakout', name: 'Breakout Sessions', kind: 'breakout', x0: -12, x1: 12, z0: -42, z1: -27, doors: [{ side: 's', at: 0, width: 5 }], visit: [0, -30], sign: [-8, -27] },
  { id: 'cafeteria', name: 'Cafeteria', kind: 'cafeteria', x0: 18, x1: 58, z0: -42, z1: -14, doors: [{ side: 'w', at: -19, width: 5 }], visit: [21, -18], sign: [42, -14] },
  { id: 'hall-a', name: 'Exhibition Hall A', kind: 'exhibition', x0: -58, x1: -16, z0: -9, z1: 20, doors: [{ side: 'e', at: -0.5, width: 4 }, { side: 'e', at: 8.5, width: 4 }], visit: [-18, 8.5], sign: [-37, 20] },
  { id: 'hall-b', name: 'Exhibition Hall B', kind: 'exhibition', x0: 20, x1: 58, z0: -9, z1: 20, doors: [{ side: 'w', at: -0.5, width: 4 }, { side: 'w', at: 8.5, width: 4 }], visit: [22, 8.5], sign: [40, 20] },
  { id: 'showroom', name: 'Product Showroom', kind: 'showroom', x0: -42, x1: -10, z0: 27, z1: 43, doors: [{ side: 'n', at: -16, width: 5 }], visit: [-16, 29.5], sign: [-28, 43] },
  { id: 'vip', name: 'VIP Lounge', kind: 'lounge', x0: -4, x1: 22, z0: 27, z1: 43, doors: [{ side: 'n', at: 2, width: 5 }], visit: [2, 29.5], sign: [9, 43] },
  { id: 'registration', name: 'Registration', kind: 'registration', x0: 28, x1: 58, z0: 27, z1: 43, doors: [{ side: 'n', at: 36, width: 8 }], visit: [36, 30], sign: [43, 43] },
];

export type BoothStyle = 'arch' | 'truss' | 'wall' | 'curve';
export interface Booth {
  id: string; number: string; hallId: string; company: string; sector: string; keywords: string[];
  rep: string; color: string; accent: string; style: BoothStyle; x: number; z: number;
  /** True when no vendor holds this stand by default, so it can be booked. */
  bookable: boolean;
}
export const BOOTH = { w: 6, d: 5 } as const;

type Row = [company: string, sector: string, keywords: string, rep: string, color: string, accent: string, style: BoothStyle];
/** An unbooked stand. Users and their agents can book and design these. */
const OPEN: Row = ['', '', '', '', '#8a8f98', '#ffffff', 'wall'];
const GYM = 'gym fitness equipment commercial exercise strength cardio treadmill weights';

const A: Row[] = [
  ['Lumen Print', 'Digital printing', 'print printing signage', 'Ama Boateng', '#6fae1f', '#ffffff', 'arch'],
  ['Northwind HVAC', 'Climate control', 'hvac heating cooling climate', 'Jonas Weber', '#1f6fb5', '#dff1ff', 'wall'],
  ['Papertrail', 'Office software', 'software office documents saas', 'Mia Chen', '#e8731c', '#fff3e6', 'truss'],
  ['FitnessPro', 'Commercial gym equipment', GYM, 'Kwame Mensah', '#c92a2a', '#ffffff', 'wall'],
  ['Brightcell', 'Batteries', 'battery energy storage power', 'Lena Ortiz', '#0f8f6f', '#e7fff8', 'curve'],
  ['Cobalt Robotics Lab', 'Robotics', 'robot robotics automation', 'Dev Patel', '#27348b', '#cdd6ff', 'curve'],
  ['Harvest Table', 'Catering', 'food catering kitchen', 'Rosa Marin', '#b5541c', '#ffe9d6', 'arch'],
  ['ProFit Fitness', 'Commercial gym equipment', GYM, 'Marcus Hale', '#17181c', '#ff4a3d', 'truss'],
  ['Clearpane', 'Smart glass', 'glass windows building', 'Ines Duarte', '#3d8fc4', '#ffffff', 'wall'],
  OPEN,
  ['Ironclad Supply', 'Commercial gym equipment', GYM, 'Greta Lindqvist', '#3a4148', '#ffc53d', 'wall'],
  ['Medisense', 'Medical devices', 'medical health device', 'Dr. Anya Rao', '#2563c9', '#ffffff', 'curve'],
  ['Studio Loop', 'Audio visual', 'audio video av screens', 'Ben Adler', '#7a2bb8', '#f3e4ff', 'arch'],
  OPEN,
  ['Pylon Networks', 'Networking', 'network wifi 5g', 'Hugo Blanc', '#0b7285', '#dffaff', 'truss'],
];
const B: Row[] = [
  ['Green Future', 'Sustainability', 'climate green sustainability carbon', 'Efua Owusu', '#1f7a3d', '#eaffef', 'arch'],
  ['Voltline', 'EV charging', 'ev charging vehicle', 'Carl Nyberg', '#1c7ed6', '#ffffff', 'curve'],
  ['Fitness Plus', 'Commercial gym equipment', GYM, 'Priya Nair', '#101418', '#8ce99a', 'truss'],
  ['Atlas Insurance', 'Insurance', 'insurance risk', 'Paul Renner', '#1e2f6b', '#ffffff', 'wall'],
  OPEN,
  ['Tidewater Labs', 'Water treatment', 'water filtration treatment', 'Nora Quinn', '#1098ad', '#e3fbff', 'arch'],
  ['Homewise', 'Home electronics', 'electronics appliances home', 'Omar Said', '#c2410c', '#ffffff', 'curve'],
  OPEN,
  OPEN,
  ['Summit Strength', 'Commercial gym equipment', GYM, 'Daniel Asante', '#0c5fa8', '#ffffff', 'arch'],
  OPEN,
  ['Copperline Coffee', 'Coffee equipment', 'coffee machine cafe', 'Gio Ferri', '#6b3e1f', '#ffe8d1', 'truss'],
];
const ROWS_Z = [-5, 4, 13];
function place(rows: Row[], hallId: string, base: number, cols: number[]): Booth[] {
  return rows.map(([company, sector, keywords, rep, color, accent, style], i) => {
    const number = String(base + i + 1);
    return {
      id: `booth-${number}`, number, hallId, company, sector, keywords: keywords ? keywords.split(' ') : [], rep, bookable: !company, color, accent, style,
      x: cols[i % cols.length]!, z: ROWS_Z[Math.floor(i / cols.length)]!,
    };
  });
}
export const BOOTHS: Booth[] = [
  ...place(A, 'hall-a', 100, [-53, -45, -37, -29, -21.5]),
  ...place(B, 'hall-b', 200, [27, 35.5, 44, 52.5]),
];

export interface Place { id: string; name: string; position: Vec2 }
export const START: Place = { id: 'plaza', name: 'Central Plaza', position: [2, 9] };
export function getPlace(id: string): Place | null {
  if (id === START.id) return START;
  const booth = BOOTHS.find((b) => b.id === id);
  if (booth) return { id, name: boothLocation(booth), position: [booth.x, booth.z + BOOTH.d / 2 + 1.4] };
  const hall = HALLS.find((h) => h.id === id);
  return hall ? { id, name: hall.name, position: hall.visit } : null;
}
export function boothLocation(b: Booth): string {
  return `${HALLS.find((h) => h.id === b.hallId)!.name}, Booth ${b.number}`;
}

const STOP = new Set(['the', 'and', 'for', 'who', 'that', 'with', 'their', 'companies', 'company', 'people', 'vendor', 'vendors', 'supplier', 'suppliers', 'find', 'five', 'sell', 'selling', 'best', 'prices', 'price', 'collect', 'catalogues', 'catalogue', 'negotiate', 'speak', 'possible', 'representatives', 'equipment', 'commercial', 'visit', 'meet', 'get', 'them', 'from']);
export function findBooths(query: string): Booth[] {
  const words = query.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 1 && !STOP.has(w));
  if (!words.length) return [];
  return BOOTHS.map((booth) => {
    const name = booth.company.toLowerCase();
    const score = words.reduce((s, w) => s + (name.includes(w) ? 3 : 0) + (booth.keywords.some((k) => k === w || k === w.replace(/s$/, '')) ? 2 : 0), 0);
    return { booth, score };
  }).filter((r) => r.score > 0).sort((a, b) => b.score - a.score).map((r) => r.booth);
}

/** Planters, benches and signs on the plaza. Everyone walks around them. */
export const OBSTACLES: { x: number; z: number; r: number }[] = [
  ...[[-13.2, -10], [-13.2, 14.5], [17.4, -10.5], [17.4, 14.5], [-7, 24.4], [-14.6, -25], [15.4, -24.5]].map(([x, z]) => ({ x: x!, z: z!, r: 1.25 })),
  ...[0, 1, 2, 3].map((i) => ({ x: FOUNTAIN.x + Math.cos(i * 1.571 + 0.785) * 12.4, z: FOUNTAIN.z + Math.sin(i * 1.571 + 0.785) * 12.4, r: 1.2 })),
  ...[0, 1, 2, 3].map((i) => ({ x: FOUNTAIN.x + Math.cos(i * 1.571) * 9.4, z: FOUNTAIN.z + Math.sin(i * 1.571) * 9.4, r: 0.75 })),
  { x: -9.5, z: 2.5, r: 0.5 }, { x: 14.2, z: 6.5, r: 0.5 },
];
/** Wall segments with door gaps removed. Used for both drawing and collision. */
export interface Wall { x0: number; z0: number; x1: number; z1: number }
export function wallsOf(h: Hall): Wall[] {
  const out: Wall[] = [];
  for (const side of ['n', 's', 'e', 'w'] as const) {
    const horizontal = side === 'n' || side === 's';
    const [from, to] = horizontal ? [h.x0, h.x1] : [h.z0, h.z1];
    const fixed = { n: h.z0, s: h.z1, e: h.x1, w: h.x0 }[side];
    let cursor = from;
    const add = (a: number, b: number) => {
      if (b - a > 0.01) out.push(horizontal ? { x0: a, z0: fixed, x1: b, z1: fixed } : { x0: fixed, z0: a, x1: fixed, z1: b });
    };
    for (const d of h.doors.filter((d) => d.side === side).sort((a, b) => a.at - b.at)) {
      add(cursor, d.at - d.width / 2);
      cursor = d.at + d.width / 2;
    }
    add(cursor, to);
  }
  return out;
}

const COLS = WORLD.maxX - WORLD.minX, ROWS = WORLD.maxZ - WORLD.minZ;
const CLEARANCE = 0.55;
function buildGrid(): Uint8Array {
  const grid = new Uint8Array(COLS * ROWS);
  const walls = HALLS.flatMap(wallsOf);
  for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
    const x = WORLD.minX + c + 0.5, z = WORLD.minZ + r + 0.5;
    const blocked =
      Math.hypot(x - FOUNTAIN.x, z - FOUNTAIN.z) < FOUNTAIN.r + 0.8 || OBSTACLES.some((o) => Math.hypot(x - o.x, z - o.z) < o.r + 0.55) ||
      BOOTHS.some((b) => Math.abs(x - b.x) < BOOTH.w / 2 + 0.3 && Math.abs(z - b.z) < BOOTH.d / 2 + 0.3) ||
      walls.some((w) => x > w.x0 - CLEARANCE && x < w.x1 + CLEARANCE && z > w.z0 - CLEARANCE && z < w.z1 + CLEARANCE);
    grid[r * COLS + c] = blocked ? 1 : 0;
  }
  return grid;
}
let cached: Uint8Array | null = null;
export function isWalkable(x: number, z: number): boolean {
  cached ??= buildGrid();
  const c = Math.floor(x - WORLD.minX), r = Math.floor(z - WORLD.minZ);
  return c >= 0 && r >= 0 && c < COLS && r < ROWS && cached[r * COLS + c] === 0;
}
function clearLine(a: Vec2, b: Vec2): boolean {
  const dx = b[0] - a[0], dz = b[1] - a[1], d = Math.hypot(dx, dz), n = Math.ceil(d / 0.04), px = d ? (-dz / d) * 0.08 : 0, pz = d ? (dx / d) * 0.08 : 0;
  // Two parallel lines as well as the middle one, so a route never clips the corner of a blocked cell.
  for (let i = 0; i <= n; i++) { const x = a[0] + (dx * i) / n, z = a[1] + (dz * i) / n, end = i === 0 || i === n; if (!isWalkable(x, z) || (!end && (!isWalkable(x + px, z + pz) || !isWalkable(x - px, z - pz)))) return false; }
  return true;
}

/** A* over a one-metre grid, then shortcut any corners with a clear line of sight. */
export function findPath(from: Vec2, to: Vec2): Vec2[] | null {
  const cell = (p: Vec2) => (Math.floor(p[1] - WORLD.minZ) * COLS + Math.floor(p[0] - WORLD.minX));
  if (!isWalkable(...from) || !isWalkable(...to)) return null;
  const start = cell(from), goal = cell(to), gc = goal % COLS, gr = Math.floor(goal / COLS);
  const cost = new Map([[start, 0]]), parent = new Map<number, number>(), closed = new Set<number>();
  const h = (i: number) => Math.hypot((i % COLS) - gc, Math.floor(i / COLS) - gr);
  const open: [f: number, i: number][] = [[h(start), start]];
  while (open.length) {
    let best = 0;
    for (let i = 1; i < open.length; i++) if (open[i]![0] < open[best]![0]) best = i;
    const cur = open.splice(best, 1)[0]![1];
    if (cur === goal) break;
    if (closed.has(cur)) continue;
    closed.add(cur);
    const c = cur % COLS, r = Math.floor(cur / COLS);
    for (const [dc, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]] as const) {
      const ok = (cc: number, rr: number) => isWalkable(WORLD.minX + cc + 0.5, WORLD.minZ + rr + 0.5);
      if (!ok(c + dc, r + dr) || (dc && dr && (!ok(c + dc, r) || !ok(c, r + dr)))) continue;
      const next = (r + dr) * COLS + c + dc, g = cost.get(cur)! + Math.hypot(dc, dr);
      if (g < (cost.get(next) ?? Infinity)) { cost.set(next, g); parent.set(next, cur); open.push([g + h(next), next]); }
    }
  }
  if (start !== goal && !parent.has(goal)) return null;
  const cells: Vec2[] = [];
  for (let i: number | undefined = parent.get(goal); i !== undefined && i !== start; i = parent.get(i)) {
    cells.unshift([WORLD.minX + (i % COLS) + 0.5, WORLD.minZ + Math.floor(i / COLS) + 0.5]);
  }
  const raw: Vec2[] = [from, ...cells, to], out: Vec2[] = [from];
  for (let i = 0; i < raw.length - 1;) {
    let j = raw.length - 1;
    while (j > i + 1 && !clearLine(raw[i]!, raw[j]!)) j--;
    out.push(raw[j]!);
    i = j;
  }
  return out;
}
export function pathLength(points: Vec2[]): number {
  let total = 0;
  for (let i = 1; i < points.length; i++) total += Math.hypot(points[i]![0] - points[i - 1]![0], points[i]![1] - points[i - 1]![1]);
  return total;
}
/** Position and heading after walking `distance` metres along a path. */
export function pointAlong(points: Vec2[], distance: number): { position: Vec2; heading: number } {
  let left = distance;
  for (let i = 1; i < points.length; i++) {
    const [ax, az] = points[i - 1]!, [bx, bz] = points[i]!;
    const len = Math.hypot(bx - ax, bz - az), heading = Math.atan2(bx - ax, bz - az);
    if (left <= len || i === points.length - 1) {
      const t = len ? Math.min(1, left / len) : 1;
      return { position: [ax + (bx - ax) * t, az + (bz - az) * t], heading };
    }
    left -= len;
  }
  return { position: points[0]!, heading: 0 };
}

export const HEX = /^#[0-9a-f]{6}$/i;

export const CHARACTERS = [
  { id: 'ayertey', name: 'Ayertey', skin: '#6b4226', hair: '#17110d', top: '#1f4fbf', sleeve: '#f2f2f2', legs: '#26324a' },
  { id: 'ely', name: 'Ely', skin: '#7a4b2c', hair: '#1b1410', top: '#15171c', sleeve: '#15171c', legs: '#1c2030' },
  { id: 'nadia', name: 'Nadia', skin: '#c98d62', hair: '#2a1a12', top: '#c22f36', sleeve: '#c22f36', legs: '#8f2129' },
  { id: 'theo', name: 'Theo', skin: '#e3b48f', hair: '#8b5a2b', top: '#2f7d4f', sleeve: '#e9e4d8', legs: '#3a3f47' },
  { id: 'mei', name: 'Mei', skin: '#e9c19d', hair: '#101014', top: '#e8842c', sleeve: '#e8842c', legs: '#2b2f38' },
  { id: 'sol', name: 'Sol', skin: '#a56b43', hair: '#3b2418', top: '#6a42c1', sleeve: '#f2f2f2', legs: '#22252e' },
] as const;
export const getCharacter = (id: string) => CHARACTERS.find((c) => c.id === id) ?? CHARACTERS[0];
