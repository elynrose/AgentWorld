// The page behind demo.html: a version of the hall that needs no server or sign-in, for showing people the 3D world. The mission here is a script.
import { Bot, Eye, MapPin, Palette, Square, Target } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { THEME_PRESETS } from '../../shared/src/exhibition';
import { BOOTHS, HALLS, boothLocation } from '../../shared/src/world';
import { go, mission, stop, useAgent } from './demo-agent';
import { Ask, Setup, type Tab } from './demo-setup';
import Scene from './expo/Scene';
import { get, set, useStore } from './lib/store';

set({ status: 'Set up your agent, or tap a stand to visit it.' });
export default function App() {
  const camera = useStore((s) => s.camera), status = useStore((s) => s.status), sel = useStore((s) => s.selection), theme = useStore((s) => s.exhibition.theme), on = useAgent((s) => s.running), asking = useAgent((s) => !!s.asking), done = useAgent((s) => s.results.length > 0), waiting = useAgent((s) => s.requests.filter((r) => r.status === 'pending').length), name = useStore((s) => s.profile?.displayName), [tab, setTab] = useState<Tab>('agent'), [open, setOpen] = useState(false), [fps, setFps] = useState(0), frames = useRef(0);
  useEffect(() => { let raf = 0, t = performance.now(); const tick = () => { frames.current++; const n = performance.now(); if (n - t > 1500) { setFps(Math.round((frames.current * 1000) / (n - t))); frames.current = 0; t = n; } raf = requestAnimationFrame(tick); }; raf = requestAnimationFrame(tick); return () => { cancelAnimationFrame(raf); }; }, []);
  const booth = sel?.kind === 'booth' ? BOOTHS.find((b) => b.id === sel.id) : null, hall = sel?.kind === 'hall' ? HALLS.find((h) => h.id === sel.id) : null, keys = Object.keys(THEME_PRESETS), next = () => { const i = keys.findIndex((k) => THEME_PRESETS[k]!.theme.sign === theme.sign), k = keys[(i + 1) % keys.length]!; set((s) => ({ exhibition: { ...s.exhibition, theme: THEME_PRESETS[k]!.theme }, status: `Theme: ${THEME_PRESETS[k]!.label}` })); };
  const show = (t: Tab) => { setTab(t); setOpen(true); };
  const B = 'hud flex min-h-[46px] items-center gap-2 px-3.5 font-semibold';
  return <div className="relative h-full overflow-hidden bg-[#b9cbe0]"><div className={`absolute inset-0 ${open ? 'lg:right-[420px]' : ''}`}><Scene talks={[]} />
    <div className="absolute inset-x-3 top-3 z-20 flex flex-wrap items-center gap-2">
      <button type="button" className={B} aria-expanded={open} onClick={() => show(waiting ? 'results' : tab)}><Bot size={18} aria-hidden />My agent{waiting > 0 && <span aria-label={`${waiting} waiting for you`} className="grid min-w-5 place-items-center rounded-full bg-orange px-1.5 text-[12px] font-bold text-ink">{waiting}</span>}</button>
      <button type="button" className={B} aria-pressed={camera === 'follow'} onClick={() => set({ camera: camera === 'follow' ? 'overview' : 'follow', tracking: true })}><Eye size={18} aria-hidden />{camera === 'follow' ? 'From above' : `Walk with ${name}`}</button>
      <button type="button" className={B} onClick={next} aria-label="Change theme"><Palette size={18} aria-hidden /><span className="hidden sm:inline">Theme</span></button><span className="hud ml-auto px-3 py-2 text-[13px] text-muted">{fps ? `${fps} frames/s` : 'Loading'}</span></div>
    <div className={`absolute inset-x-3 bottom-3 z-20 mx-auto max-w-[460px] ${asking ? 'invisible' : ''}`}>
      <div className="hud p-3.5"><p aria-live="polite">{booth ? <><b className="block text-[17px]">{booth.bookable ? `Stand ${booth.number}, available to book` : booth.company}</b><span className="text-muted">{boothLocation(booth)}</span></> : hall ? <b className="text-[17px]">{hall.name}</b> : status}</p>
        <div className="mt-3 flex gap-2">{sel && (booth || hall) ? <button type="button" className="flex min-h-[46px] flex-1 items-center justify-center gap-2 rounded-xl bg-orange px-4 font-semibold text-ink" onClick={() => { if (get().walk || on) stop(); void go(sel.id); set({ camera: 'follow' }); }}><MapPin size={18} aria-hidden />Walk there</button>
          : on ? <button type="button" className="flex min-h-[46px] flex-1 items-center justify-center gap-2 rounded-xl border border-line bg-raised px-4 font-semibold" onClick={() => { stop(); }}><Square size={16} aria-hidden />Stop</button>
          : <button type="button" className="flex min-h-[46px] flex-1 items-center justify-center gap-2 rounded-xl bg-orange px-4 font-semibold text-ink" onClick={() => { void mission(); }}><Target size={18} aria-hidden />Start mission</button>}{!sel && (done || !on) && <button type="button" className="min-h-[46px] flex-1 rounded-xl border border-line bg-raised px-4 font-semibold" onClick={() => show(done ? 'results' : 'mission')}>{done ? 'See results' : 'Change mission'}</button>}</div></div>
    </div></div>
    <Ask beside={open} />
    {open && <Setup tab={tab} setTab={setTab} close={() => setOpen(false)} started={() => { if (window.innerWidth < 1024) setOpen(false); setTab('results'); }} />}</div>;
}
