import { BOOTHS, FOUNTAIN, HALLS, OBSTACLES, findPath, getPlace, isWalkable, pathLength, pointAlong, type Booth } from '../../../shared/src/world';
import type { Vec2 } from '../../../shared/src/types';
import { benches, breakoutSeats, chairs, rnd, seats, sofas, cafeSeats } from './layout';
import { makeActor, type Action, type Actor } from './people';

/** Who is on the floor and what they are doing. */
export const MEN = ['m-tweed', 'm-suit1', 'm-shirt', 'm-suit3', 'm-elder', 'm-white', 'm-grey', 'm-denim', 'm-suit2', 'm-knit', 'm-vest', 'm-tie', 'm-tee'], WOMEN = ['f-suit1', 'f-pink', 'f-suit2', 'f-cardi', 'f-suit4', 'f-dress', 'f-brown', 'f-suit3', 'f-wrap', 'f-blue', 'f-white'];
/** Fewer different people on phones, to save memory. */
export const LIGHT_CAST = ['m-suit1', 'm-shirt', 'm-tweed', 'm-white', 'm-grey', 'm-denim', 'f-suit1', 'f-pink', 'f-cardi', 'f-suit2', 'f-dress'];
const REPS: Record<string, string> = { 'Ama Boateng': 'f-suit1', 'Jonas Weber': 'm-white', 'Mia Chen': 'f-pink', 'Kwame Mensah': 'm-suit1', 'Lena Ortiz': 'f-suit4', 'Dev Patel': 'm-suit3', 'Rosa Marin': 'f-dress', 'Marcus Hale': 'm-tee', 'Ines Duarte': 'f-brown', 'Greta Lindqvist': 'f-suit2', 'Dr. Anya Rao': 'f-suit4', 'Ben Adler': 'm-knit', 'Hugo Blanc': 'm-vest', 'Efua Owusu': 'f-suit1', 'Carl Nyberg': 'm-shirt', 'Priya Nair': 'f-dress', 'Paul Renner': 'm-elder', 'Nora Quinn': 'f-cardi', 'Omar Said': 'm-tweed', 'Tara Singh': 'f-suit3', 'Daniel Asante': 'm-denim', 'Gio Ferri': 'm-suit2' };
interface Walker { a: Actor; path: Vec2[] | null; len: number; d: number; vx: number; vz: number; pace: number; wait: number; face: number | null; spot: string | null }
interface Chat { x: number; z: number; members: Actor[]; next: number; speaker: number }
export interface Crowd { actors: Actor[]; reps: Map<string, Actor>; walkers: Walker[]; chats: Chat[]; watchers: Actor[]; rand: () => number; taken: Set<string>; /** The stand the user's agent is talking at. Walkers give it space. */ visiting: string | null }

export function castCrowd(level: 0 | 1 | 2): Crowd {
  const r = rnd(4242), men = level ? MEN : MEN.filter((m) => LIGHT_CAST.includes(m)), women = level ? WOMEN : WOMEN.filter((m) => LIGHT_CAST.includes(m)); let mi = 0, wi = 0;
  // Deal the cast like a deck, so the same face never stands next to itself.
  const next = () => (r() < 0.52 ? men[mi++ % men.length]! : women[wi++ % women.length]!), actors: Actor[] = [], reps = new Map<string, Actor>(), chats: Chat[] = [], watchers: Actor[] = [], walkers: Walker[] = [];
  const add = (x: number, z: number, h: number, action: Action, model = next()) => { const a = makeActor(model, x, z, h, action, Math.floor(r() * 7)); actors.push(a); return a; };
  for (const b of BOOTHS) if (!b.bookable) { let m = REPS[b.rep] ?? next(); if (!level && !LIGHT_CAST.includes(m)) m = m.startsWith('f') ? 'f-suit1' : 'm-suit1'; const a = add(b.x + 0.15, b.z + 1.7, 0, 'idle', m); a.y = 0.1; reps.set(b.id, a); }
  const group = (x: number, z: number, n: number, rad = 0.62) => { const off = r() * 6.28, members = Array.from({ length: n }, (_, i) => { const a = off + (i / n) * Math.PI * 2 + (r() - 0.5) * 0.35, q = rad * (n > 2 ? 1.12 : 0.92) * (0.92 + r() * 0.2), px = x + Math.sin(a) * q, pz = z + Math.cos(a) * q; return add(px, pz, Math.atan2(x - px, z - pz) + (r() - 0.5) * 0.3, 'listen'); }); chats.push({ x, z, members, next: r() * 3, speaker: Math.floor(r() * n) }); };
  // Conversations inside and beside stands
  const vendor = BOOTHS.filter((b) => !b.bookable); vendor.forEach((b, i) => { const s = i % 2 ? 1 : -1; const gx = b.x + s * 3.55, gz = b.z + 3.55 + r() * 0.3; if (i % 3 !== 2 && [[2.3, 0], [-2.3, 0], [0, 1.9]].every(([dx, dz]) => isWalkable(gx + dx!, gz + dz!))) group(gx, gz, i % 5 === 0 ? 3 : 2); if (i % 2 === 0 && level) { const q = add(b.x - s * 1.55, b.z + 1.05 + r() * 0.4, Math.PI + s * 0.5, r() < 0.5 ? 'look' : 'idle'); q.y = 0.1; watchers.push(q); } });
  for (const [x, z, n] of [[-6, 5.5, 3], [9.8, 8.2, 2], [-8.8, -9.5, 4], [10.6, -12, 3], [-3.5, 17.6, 2], [6.6, 19.2, 3], [-10.5, -18.5, 2], [6.8, -20.5, 3], [13.2, 2.8, 2], [13, 20.4, 2]] as const) group(x, z, n);
  for (const [x, z, h, a] of [[-11.6, 9.4, 1.4, 'phone'], [15.7, -4.6, -1.5, 'phone'], [-9.9, 1.2, 0.2, 'look'], [14.4, 5.2, 0.4, 'idle'], [1.8, 13.8, 3.1, 'drink'], [-2.2, -13.5, 0.6, 'phone'], [8.9, 13.6, -2.3, 'look']] as const) watchers.push(add(x, z, h, a));
  // Showroom visitors
  group(-29.4, 32.6, 3); group(-18.4, 36.2, 2); group(-37.6, 37.6, 2); for (const [x, z, h, a] of [[-30.4, 35.4, -1.4, 'look'], [-24.6, 33.4, 0.75, 'phone'], [-15.6, 37.2, 1.0, 'idle'], [-19.2, 39.4, -1.0, 'look'], [-15.4, 32.6, 1.1, 'look']] as const) watchers.push(add(x, z, h, a));
  // Registration: staff, and a queue between the ropes
  for (let i = 0; i < 6; i++) if (i !== 4) { add(34.5 + i * 3.7 + 0.1, 38, Math.PI, i % 2 ? 'talk' : 'idle', (i % 2 ? women : men)[(i * 3) % 6]!); if (i !== 2) add(34.4 + i * 3.7, 35.9, 0.05, i % 2 ? 'listen' : 'wait'); }
  for (let i = 0; i < 8; i++) add(41.5 + i * 0.93 + r() * 0.42, 32.1 + (r() - 0.5) * 0.62, -Math.PI / 2 + (r() - 0.5) * 1.3, (['wait', 'phone', 'idle', 'listen', 'talk', 'look', 'phone', 'idle'] as Action[])[i]!);
  // Seated people
  const sit = (s: { x: number; z: number; r?: number }, dy = 0, dz = 0) => { const h = s.r ?? 0, a = add(s.x + Math.sin(h) * dz, s.z + Math.cos(h) * dz, h, 'sit'); a.y = dy; a.still = true; return a; };
  const fill = level === 2 ? 0.55 : level === 1 ? 0.34 : 0.16; for (const s of seats) if (r() < fill) sit(s, 0.03); for (const s of breakoutSeats) if (r() < fill) sit(s, 0.03);
  for (const c of cafeSeats) if (r() < (level ? 0.52 : 0.22)) sit(c, 0, 0);
  sofas.forEach((s, i) => { for (const o of i % 3 === 2 ? [0.42] : i % 3 === 1 ? [] : [-0.44, 0.44]) { const h = s.r ?? 0; sit({ x: s.x + Math.cos(h) * o, z: s.z - Math.sin(h) * o, r: h }, -0.03, -0.02); } }); chairs.forEach((c, i) => { if (i % 3 !== 1) sit(c, -0.09, -0.07); }); benches.forEach((b, i) => { if (i !== 1) sit({ x: b.x + 0.4 * Math.cos(b.r ?? 0), z: b.z - 0.4 * Math.sin(b.r ?? 0), r: b.r }, -0.01, 0.03); });
  for (const [x, i] of [[31, 0], [36.5, 1], [43, 2]] as const) { add(x, -39.8, 0, i ? 'idle' : 'talk', i % 2 ? 'f-white' : 'm-white'); add(x + 0.2, -37.5, Math.PI, 'wait'); }
  const n = [16, 30, 46][level]!; while (walkers.length < n) { const x = -57 + r() * 114, z = -26 + r() * 52; if (!isWalkable(x, z)) continue; walkers.push({ a: add(x, z, r() * 6.28, 'idle'), path: null, len: 0, d: 0, vx: 0, vz: 0, pace: 1.0 + r() * 0.42, wait: r() * 5, face: null, spot: null }); }
  // Nobody stands beside their own double, and nobody looks exactly like the exhibitor they are visiting.
  const used = new Map<string, number>(), fixed = new Set(reps.values()), clash = (a: Actor, m: string, d: number) => actors.some((o) => o !== a && o.model === m && Math.abs(o.x - a.x) < d && Math.abs(o.z - a.z) < d);
  for (const a of actors) { if (!fixed.has(a) && clash(a, a.model, 7)) { const pool = (a.model.startsWith('m') ? men : women).slice().sort((p, q) => (used.get(p) ?? 0) - (used.get(q) ?? 0)); a.model = pool.find((m) => !clash(a, m, 7)) ?? pool.find((m) => !clash(a, m, 3.4)) ?? a.model; } used.set(a.model, (used.get(a.model) ?? 0) + 1); }
  // People keep off benches, planters and the fountain.
  for (const a of actors) if (a.action !== 'sit' && a.z > -26 && a.z < 26 && a.x > -15 && a.x < 19) for (let i = 0; i < 12 && OBSTACLES.some((o) => Math.hypot(a.x - o.x, a.z - o.z) < o.r + 0.3); i++) { const o = OBSTACLES.reduce((p, q) => (Math.hypot(a.x - p.x, a.z - p.z) - p.r < Math.hypot(a.x - q.x, a.z - q.z) - q.r ? p : q)), d = Math.hypot(a.x - o.x, a.z - o.z) || 1; a.x += ((a.x - o.x) / d) * 0.25; a.z += ((a.z - o.z) / d) * 0.25; }
  for (const c of chats) { c.x = c.members.reduce((t, m) => t + m.x, 0) / c.members.length; c.z = c.members.reduce((t, m) => t + m.z, 0) / c.members.length; }
  actors.forEach((a, i) => { if (!fixed.has(a) && a.action !== 'phone' && a.action !== 'drink') a.tote = i % 7 === 3; });
  return { actors, reps, walkers, chats, watchers, rand: r, taken: new Set(), visiting: null };
}
const SPOTS = [[-2.35, 3.05], [-1.35, 2.95], [1.5, 2.95], [2.45, 3.1]] as const;
function choose(c: Crowd, w: Walker): { to: Vec2; face: number | null; key: string | null } | null {
  const q = c.rand();
  if (q < 0.72) { const b = BOOTHS[Math.floor(c.rand() * BOOTHS.length)]!, i = Math.floor(c.rand() * 4), key = `${b.id}${i}`; if (c.taken.has(key) || b.bookable || b.id === c.visiting) return null; const s = SPOTS[i]!; return { to: [b.x + s[0], b.z + s[1]], face: Math.PI, key }; }
  if (q < 0.86) { const h = HALLS[Math.floor(c.rand() * HALLS.length)]!, p = getPlace(h.id)!.position; return { to: [p[0] + (c.rand() - 0.5) * 2, p[1] + (c.rand() - 0.5) * 1.5], face: null, key: null }; }
  const a = c.rand() * 6.28, r = 7.6 + c.rand() * 3; void w; return { to: [FOUNTAIN.x + Math.cos(a) * r, FOUNTAIN.z + Math.sin(a) * r], face: Math.atan2(-Math.cos(a), -Math.sin(a)), key: null };
}
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const cells = new Map<number, Actor[]>(), cell = (x: number, z: number) => Math.floor(x / 2) * 1000 + Math.floor(z / 2);

export function updateCrowd(c: Crowd, dt: number, extra: Actor[]): void {
  const step = Math.min(dt, 0.05); cells.clear();
  for (const a of c.actors) if (a.action !== 'sit') { const k = cell(a.x, a.z), l = cells.get(k); if (l) l.push(a); else cells.set(k, [a]); } for (const a of extra) { const k = cell(a.x, a.z), l = cells.get(k); if (l) l.push(a); else cells.set(k, [a]); }
  let planned = false;
  for (const w of c.walkers) {
    const a = w.a; let gx = 0, gz = 0;
    if (!w.path) {
      w.wait -= step; if (c.visiting && w.spot?.startsWith(c.visiting)) w.wait = Math.min(w.wait, 0.2);
      if (w.wait <= 0 && !planned) { planned = true; const t = choose(c, w), p = t && isWalkable(...t.to) && isWalkable(a.x, a.z) ? findPath([a.x, a.z], t.to) : null; if (p && t) { if (w.spot) c.taken.delete(w.spot); w.spot = t.key; if (t.key) c.taken.add(t.key); w.path = p; w.len = pathLength(p); w.d = 0; w.face = t.face; } else w.wait = 0.4; }
      if (w.face !== null) a.heading += wrap(w.face - a.heading) * (1 - Math.exp(-step * 4));
    } else {
      const left = w.len - w.d, aim = pointAlong(w.path, Math.min(w.len, w.d + 1.25)).position, dx = aim[0] - a.x, dz = aim[1] - a.z, L = Math.sqrt(dx * dx + dz * dz) || 1, want = w.pace * Math.min(1, left / 0.8 + 0.12); gx = (dx / L) * want; gz = (dz / L) * want;
      // Step around people in the way: slide sideways early, slow down only when close.
      let px = 0, pz = 0, brake = 1;
      for (let ox = -1; ox <= 1; ox++) for (let oz = -1; oz <= 1; oz++) for (const o of cells.get(cell(a.x + ox * 2, a.z + oz * 2)) ?? []) {
        if (o === a) continue; const rx = o.x - a.x, rz = o.z - a.z, q = Math.sqrt(rx * rx + rz * rz); if (q > 1.7 || q < 0.001) continue; const ahead = (rx * dx + rz * dz) / (q * L); if (ahead < 0.05 && q > 0.55) continue;
        const side = dx * rz - dz * rx > 0 ? -1 : 1, f = (1.7 - q) / 1.7; px += (-dz / L) * side * -1 * f * 1.25; pz += (dx / L) * side * -1 * f * 1.25 * 1; if (q < 0.62) { px -= (rx / q) * 0.9; pz -= (rz / q) * 0.9; } if (ahead > 0.75 && q < 0.95) brake = Math.min(brake, 0.35 + q * 0.4);
      }
      gx = gx * brake + px; gz = gz * brake + pz; const m = Math.sqrt(gx * gx + gz * gz), cap = w.pace * 1.15; if (m > cap) { gx *= cap / m; gz *= cap / m; }
    }
    const e = 1 - Math.exp(-step * 5); w.vx += (gx - w.vx) * e; w.vz += (gz - w.vz) * e; if (!w.path) { w.vx *= 1 - e; w.vz *= 1 - e; }
    let nx = a.x + w.vx * step, nz = a.z + w.vz * step; if (!isWalkable(nx, nz)) { if (isWalkable(nx, a.z)) nz = a.z; else if (isWalkable(a.x, nz)) nx = a.x; else { nx = a.x; nz = a.z; } }
    const v = Math.sqrt((nx - a.x) ** 2 + (nz - a.z) ** 2) / step; a.x = nx; a.z = nz; a.speed += (v - a.speed) * (1 - Math.exp(-step * 10));
    if (w.path) {
      if (v > 0.12) { const t = wrap(Math.atan2(w.vx, w.vz) - a.heading), max = step * 3.4; a.heading += Math.max(-max, Math.min(max, t * (1 - Math.exp(-step * 7)))); }
      const q = pointAlong(w.path, w.d + 0.02).position, h = pointAlong(w.path, w.d + 0.3).position, tx = h[0] - q[0], tz = h[1] - q[1], tl = Math.sqrt(tx * tx + tz * tz) || 1; w.d += Math.max(0.08 * step, (w.vx * tx + w.vz * tz) / tl) * (tl > 0.05 ? step : 0) + (tl <= 0.05 ? step * 0.3 : 0);
      a.action = a.speed > 0.22 ? 'walk' : 'idle'; if (w.len - w.d < 0.14) { w.path = null; w.wait = 4 + c.rand() * 12; const f = c.rand(); a.variant++; a.action = f < 0.3 ? 'look' : f < 0.48 ? 'phone' : 'idle'; }
    } else if (a.speed < 0.2 && a.action === 'walk') a.action = 'idle';
  }
  // Conversations take turns, and listeners look at whoever is speaking.
  for (const g of c.chats) { g.next -= dt; if (g.next <= 0) { g.next = 3.5 + c.rand() * 6; g.speaker = (g.speaker + 1 + Math.floor(c.rand() * (g.members.length - 1))) % g.members.length; g.members.forEach((m, i) => { m.action = i === g.speaker ? 'talk' : c.rand() < 0.35 ? 'nod' : 'listen'; if (i === g.speaker) m.variant = Math.floor(c.rand() * 3); }); } const s = g.members[g.speaker]!; g.members.forEach((m, i) => { const t = i === g.speaker ? g.members[(i + 1) % g.members.length]! : s; m.gaze = { x: t.x, y: 1.62, z: t.z }; }); }
}
export const repName = (b: Booth) => REPS[b.rep];
