import type { BoothDesign } from '../../../shared/src/exhibition';
import type { Booth } from '../../../shared/src/world';

/** Default stand designs for the simulated vendors. Exhibits are added separately in booth.ts. */
export function vendorDesign(b: Booth): BoothDesign {
  const gym = b.keywords.includes('gym'), n = Number(b.number), P = (kind: BoothDesign['props'][number]['kind'], x: number, z: number, rotation = 0) => ({ kind, x, z, rotation });
  const sets: BoothDesign['props'][] = [[P('counter', 1.35, 0.55), P('screen', 1.7, -1.75), P('plant', -2.55, 1.85)], [P('counter', 1.3, 0.5), P('table', 1.6, -1.2, 20), P('plant', 2.55, 1.9)], [P('counter', 1.25, 0.6), P('kiosk', 2.3, 1.2, -18), P('plant', -2.6, 1.9)]];
  const props = gym ? [P('counter', 2.0, 1.45, -16)] : b.company === 'Atlas Insurance' ? [P('sofa', -1.2, -1.2), P('counter', 1.5, 0.6), P('plant', -2.55, 1.9), P('rug', -1.2, -0.3)] : b.company === 'Papertrail' ? [P('counter', 1.35, 0.6), P('screen', -1.6, -1.7), P('table', -1.4, -0.2)] : sets[n % 3]!;
  return { company: b.company, tagline: b.sector, sector: b.sector, style: b.style, color: b.color, accent: b.accent, floor: gym ? '#45474d' : ['#d6cbbb', '#c3c8cf', '#b9a58c', '#dcd7cf'][n % 4]!, lighting: 'neutral', props };
}
