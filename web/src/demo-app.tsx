// The page behind demo.html: a version of the hall that needs no server or sign-in, for showing people the 3D world. The mission here is a script.
import { Eye, MapPin, Palette, Square, Target } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { THEME_PRESETS } from '../../shared/src/exhibition';
import type { Vec2 } from '../../shared/src/types';
import { BOOTHS, HALLS, boothLocation, findPath, getPlace, pathLength } from '../../shared/src/world';
import Scene, { whereIs } from './expo/Scene';
import { get, set, useStore } from './lib/store';

set({ profile: { displayName: 'Ayertey', characterId: 'ayertey' } as never, status: 'Tap a stand to visit it, or start the mission.' });
let run = 0;
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const say = (boothId: string, speaker: 'agent' | 'rep', name: string, text: string) => set({ speech: { boothId, speaker, name, text } });
/** Walks to a place. Resolves false when something else took over. */
async function go(id: string, me = ++run): Promise<boolean> {
  const s = get(), from: Vec2 = whereIs(s.position, s.walk).position, near = findPath(s.walk ? s.position : from, getPlace(id)!.position), place = getPlace(id)!;
  if (!near) return false;
  const ms = (pathLength(near) / 2.4) * 1000; set({ walk: { points: near, startedAt: performance.now(), durationMs: ms }, placeId: null, speech: null, selection: null, status: `Walking to ${place.name}` });
  await wait(ms); if (me !== run) return false;
  set({ walk: null, position: place.position, placeId: id, status: `At ${place.name}` }); return true;
}
const GYMS = BOOTHS.filter((b) => b.keywords.includes('gym')).sort((a, b) => a.number.localeCompare(b.number)), OFFER = [12, 18, 12, 15, 14];
async function mission() {
  const me = ++run; set({ camera: 'follow', tracking: true });
  for (const [i, b] of GYMS.entries()) {
    if (!(await go(b.id, me))) return; await wait(900); if (me !== run) return;
    for (const [who, text] of [['agent', 'Hello. Could I have your catalogue, and your best volume price?'], ['rep', `Welcome to ${b.company}. Here is the catalogue. Everything has a five-year warranty.`], ['agent', 'We need 14 units. Can you do 20% off?'], ['rep', `I can offer ${OFFER[i % 5]}% at that volume.`]] as const) { say(b.id, who, who === 'agent' ? 'Agent Ayertey' : b.rep, text); await wait(1400 + text.length * 42); if (me !== run) return; }
    set({ speech: null, status: `Saved the ${b.company} catalogue and quotation. ${i + 1} of ${GYMS.length}` }); await wait(900); if (me !== run) return;
  }
  run++; set({ status: 'Mission complete: five suppliers met.' }); window.dispatchEvent(new Event('mission-end'));
}
function stop() {
  run++; const s = get(); if (!s.walk) { set({ speech: null, status: 'Stopped.' }); return; }
  set({ walk: null, position: whereIs(s.position, s.walk).position, speech: null, status: 'Stopped.' });
}
export default function App() {
  const camera = useStore((s) => s.camera), status = useStore((s) => s.status), sel = useStore((s) => s.selection), theme = useStore((s) => s.exhibition.theme), [on, setOn] = useState(false), [fps, setFps] = useState(0), frames = useRef(0);
  useEffect(() => { const end = () => setOn(false); window.addEventListener('mission-end', end); let raf = 0, t = performance.now(); const tick = () => { frames.current++; const n = performance.now(); if (n - t > 1500) { setFps(Math.round((frames.current * 1000) / (n - t))); frames.current = 0; t = n; } raf = requestAnimationFrame(tick); }; raf = requestAnimationFrame(tick); return () => { cancelAnimationFrame(raf); window.removeEventListener('mission-end', end); }; }, []);
  const booth = sel?.kind === 'booth' ? BOOTHS.find((b) => b.id === sel.id) : null, hall = sel?.kind === 'hall' ? HALLS.find((h) => h.id === sel.id) : null, keys = Object.keys(THEME_PRESETS), next = () => { const i = keys.findIndex((k) => THEME_PRESETS[k]!.theme.sign === theme.sign), k = keys[(i + 1) % keys.length]!; set((s) => ({ exhibition: { ...s.exhibition, theme: THEME_PRESETS[k]!.theme }, status: `Theme: ${THEME_PRESETS[k]!.label}` })); };
  const B = 'hud flex min-h-[46px] items-center gap-2 px-3.5 font-semibold';
  return <div className="relative h-full overflow-hidden bg-[#b9cbe0]"><div className="absolute inset-0"><Scene talks={[]} /></div>
    <div className="absolute inset-x-3 top-3 z-20 flex flex-wrap items-center gap-2">
      <button type="button" className={B} aria-pressed={camera === 'follow'} onClick={() => set({ camera: camera === 'follow' ? 'overview' : 'follow', tracking: true })}><Eye size={18} aria-hidden />{camera === 'follow' ? 'See from above' : 'Walk with Ayertey'}</button>
      <button type="button" className={B} onClick={next}><Palette size={18} aria-hidden />Theme</button><span className="hud ml-auto px-3 py-2 text-[13px] text-muted">{fps ? `${fps} frames/s` : 'Loading'}</span></div>
    <div className="absolute inset-x-3 bottom-3 z-20 mx-auto max-w-[460px]">
      <div className="hud p-3.5"><p aria-live="polite">{booth ? <><b className="block text-[17px]">{booth.bookable ? `Stand ${booth.number}, available to book` : booth.company}</b><span className="text-muted">{boothLocation(booth)}</span></> : hall ? <b className="text-[17px]">{hall.name}</b> : status}</p>
        <div className="mt-3 flex gap-2">{sel && (booth || hall) ? <button type="button" className="flex min-h-[46px] flex-1 items-center justify-center gap-2 rounded-xl bg-orange px-4 font-semibold text-ink" onClick={() => { setOn(false); if (get().walk) stop(); void go(sel.id); set({ camera: 'follow' }); }}><MapPin size={18} aria-hidden />Walk there</button>
          : on ? <button type="button" className="flex min-h-[46px] flex-1 items-center justify-center gap-2 rounded-xl border border-line bg-raised px-4 font-semibold" onClick={() => { setOn(false); stop(); }}><Square size={16} aria-hidden />Stop</button>
          : <button type="button" className="flex min-h-[46px] flex-1 items-center justify-center gap-2 rounded-xl bg-orange px-4 font-semibold text-ink" onClick={() => { if (get().walk) stop(); setOn(true); void mission(); }}><Target size={18} aria-hidden />Start the gym mission</button>}</div></div>
    </div></div>;
}
