import { describe, expect, it } from 'vitest';
import { contrast, readableDesign, STARTER_DESIGN } from '../shared/src/exhibition';
import { BOOTHS, HALLS, START, findBooths, findPath, getPlace, isWalkable } from '../shared/src/world';

describe('floor plan', () => {
  it('every booth and hall can be reached from every other without crossing a wall', () => {
    const ids = [START.id, ...HALLS.map((h) => h.id), ...BOOTHS.map((b) => b.id)];
    for (const from of [START.id, 'conference', 'booth-104', 'booth-210']) for (const to of ids) {
      const path = findPath(getPlace(from)!.position, getPlace(to)!.position);
      expect(path, `${from} to ${to}`).not.toBeNull();
      for (let i = 1; i < path!.length; i++) for (let t = 0; t <= 1; t += 0.02) {
        const [a, b] = [path![i - 1]!, path![i]!];
        expect(isWalkable(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t)).toBe(true);
      }
    }
  });
  it('matches the example in the brief and has five gym suppliers', () => {
    expect(getPlace('booth-104')!.name).toBe('Exhibition Hall A, Booth 104');
    expect(BOOTHS.find((b) => b.number === '104')!.company).toBe('FitnessPro');
    expect(findBooths('Find five companies selling commercial gym equipment. Speak with their representatives, collect their catalogues and negotiate the best possible prices.')).toHaveLength(5);
  });
  it('keeps booth lettering readable', () => {
    const { design, adjusted } = readableDesign({ ...STARTER_DESIGN, company: 'X', color: '#ffffff', accent: '#ffff99' });
    expect(adjusted).toBe(true); expect(contrast(design.color, design.accent)).toBeGreaterThan(3);
  });
});
