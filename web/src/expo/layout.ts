import { FOUNTAIN } from '../../../shared/src/world';
import type { Spot } from './models';

/** Furniture positions, shared by the furniture itself and by the people who sit on it. */
const rnd = (seed: number) => () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
export { rnd };
export const seats: Spot[] = [], breakoutSeats: Spot[] = [], tables: Spot[] = [], sofas: Spot[] = [], chairs: Spot[] = [], trees: Spot[] = [], olives: Spot[] = [], outside: Spot[] = [], pots: Spot[] = [], benches: Spot[] = [], cafeSeats: Spot[] = [], lowTables: Spot[] = [], lamps: Spot[] = [];
for (let row = 0; row < 9; row++) for (let i = 0; i < 26; i++) { if (i === 12 || i === 13) continue; const cx = (i - 12.5) * 0.98, bend = (cx * cx) * 0.012; seats.push({ x: -38 + cx, z: -34 + row * 1.32 - bend, y: 0.03, r: Math.PI - cx * 0.028 }); }
for (let row = 0; row < 4; row++) for (let i = 0; i < 12; i++) { if (i === 5 || i === 6) continue; breakoutSeats.push({ x: -7.2 + i * 1.3, z: -36.4 + row * 1.5, y: 0.03, r: Math.PI }); }
{ const r = rnd(5); for (let a = 0; a < 8; a++) for (let b = 0; b < 5; b++) { const x = 25.5 + a * 3.9 + (b % 2) * 0.9 + (r() - 0.5) * 0.5, z = -34 + b * 3.5 + (r() - 0.5) * 0.4, off = r() * 6.28, n = r() < 0.3 ? 2 : r() < 0.6 ? 3 : 4; tables.push({ x, z, y: 0.03, r: off }); for (let k = 0; k < n; k++) { const t = off + (k / n) * 6.283 + (r() - 0.5) * 0.2, d = 0.68 + (r() < 0.25 ? 0.24 : 0) + r() * 0.06; cafeSeats.push({ x: x + Math.sin(t) * d, z: z + Math.cos(t) * d, y: 0.03, r: t + Math.PI + (r() - 0.5) * 0.3 }); } } }
/** Sitters look along their heading, and every seat model faces the same way, so one angle serves both. */
for (const [x, z] of [[8, 35.8], [16.6, 35.8], [0, 37.6]] as const) { lamps.push({ x: x + 1.7, z: z - 2.0, y: 0.03 }, { x: x - 1.7, z: z + 2.0, y: 0.03 }); lowTables.push({ x, z, y: 0.045, r: x }); sofas.push({ x, z: z - 1.75, y: 0.045, r: 0 }, { x, z: z + 1.75, y: 0.045, r: Math.PI }); chairs.push({ x: x - 1.95, z: z + 0.1, y: 0.045, r: Math.PI / 2 + 0.1 }, { x: x + 1.95, z: z - 0.1, y: 0.045, r: -Math.PI / 2 + 0.1 }); }
{ const r = rnd(19);
  for (const [x, z] of [[-13.2, -10], [-13.2, 14.5], [17.4, -10.5], [17.4, 14.5], [-7, 24.4], [24.5, 24.2], [-14.6, -25], [15.4, -24.5]] as const) trees.push({ x, z, y: 0.5, s: 0.94 + r() * 0.2, r: r() * 6 });
  for (let i = 0; i < 4; i++) { const a = i * 1.571 + 0.785; olives.push({ x: FOUNTAIN.x + Math.cos(a) * 12.4, z: FOUNTAIN.z + Math.sin(a) * 12.4, y: 0.62, s: 0.9 + r() * 0.15, r: r() * 6 }); }
  for (let i = 0; i < 90; i++) { const side = i % 4, t = r(), o = 5 + r() * 26; const [x, z] = side === 0 ? [-80 + t * 160, -53 - o] : side === 1 ? [-68 - o, -56 + t * 112] : side === 2 ? [68 + o, -56 + t * 112] : [-80 + t * 160, 55 + o]; outside.push({ x, z, y: -0.15, s: 1.2 + r() * 0.75, r: r() * 6 }); }
  for (const [x, z] of [[-40.8, 28.4], [-11.2, 41.8], [20.9, 41.8], [-2.8, 41.8], [56.8, 28.4], [29.2, 41.8], [-19.3, -40.8], [19.2, -40.8], [56.8, -15.3], [-10.8, -40.8], [10.8, -28.2], [-56.8, -15.3]] as const) pots.push({ x, z, y: 0.4, s: 1.15 + r() * 0.2, r: r() * 6 });
  for (let i = 0; i < 4; i++) { const a = i * 1.571; benches.push({ x: FOUNTAIN.x + Math.cos(a) * 9.4, z: FOUNTAIN.z + Math.sin(a) * 9.4, y: 0, r: Math.PI / 2 - a }); }
}
