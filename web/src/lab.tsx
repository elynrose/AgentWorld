// Development only: shows the scene without sign-in and steps it frame by frame, for checking looks and motion.
import { advance } from '@react-three/fiber';
import { createRoot } from 'react-dom/client';
import { THEME_PRESETS } from '../../shared/src/exhibition';
import { findPath, getPlace } from '../../shared/src/world';
import Scene, { lab, me, type Quality } from './expo/Scene';
import { root as people } from './expo/people';
import { setFixedTime } from './expo/time';
import { get, set } from './lib/store';
import './styles.css';

const q = new URLSearchParams(location.search);
let t = 5000;
set({ profile: { displayName: 'Ayertey', characterId: q.get('who') ?? 'ayertey' } as never });
setFixedTime(t);
Object.assign(window, {
  lab: {
    /** Advances the world; only the last step is drawn. */
    step: (ms = 33.333, n = 1) => { const gl = lab.gl, draw = gl?.render; if (gl && n > 1) gl.render = () => {}; for (let i = 0; i < n; i++) { if (gl && draw && i === n - 1) gl.render = draw; t += ms; setFixedTime(t); advance(t); } },
    camera: (c: typeof lab.camera) => { lab.camera = c; }, set, get,
    theme: (k: string) => set((s) => ({ exhibition: { ...s.exhibition, theme: THEME_PRESETS[k]!.theme } })),
    walk: (to: string, speed = 2.2) => { const s = get(), p = findPath(s.position, getPlace(to)!.position)!; let L = 0; for (let i = 1; i < p.length; i++) L += Math.hypot(p[i]![0] - p[i - 1]![0], p[i]![1] - p[i - 1]![1]); set({ walk: { points: p, startedAt: t, durationMs: (L / speed) * 1000 }, placeId: null }); return (L / speed) * 1000; },
    pose: () => { lab.posed = true; }, people, glx: () => lab.gl, info: () => { const g = lab.gl!; g.info.autoReset = false; g.info.reset(); return () => ({ calls: g.info.render.calls, tris: g.info.render.triangles, geo: g.info.memory.geometries, tex: g.info.memory.textures }); }, me: () => ({ ...me }), hide: () => { for (const e of document.querySelectorAll<HTMLElement>('#root [style*="z-index"]')) e.style.display = 'none'; },
    arrive: (id: string) => set({ walk: null, position: getPlace(id)!.position, placeId: id }),
  },
});
await document.fonts.load('800 60px "Archivo Variable"'); await document.fonts.load('500 60px "Archivo Variable"');
createRoot(document.getElementById('root')!).render(<div style={{ position: 'relative', width: '100%', height: '100%' }}><Scene talks={[]} quality={Number(q.get('q') ?? 2) as Quality} manual /></div>);
