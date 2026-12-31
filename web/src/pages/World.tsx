import { Bell, Bot, CalendarDays, Eye, Files, LocateFixed, Map as MapIcon, Mic, Send, Settings2, SlidersHorizontal, Store, Target, Users, X } from 'lucide-react';
import { Component, useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { talkStatus } from '../../../shared/src/exhibition';
import type { Mission } from '../../../shared/src/types';
import { BOOTHS, HALLS, boothLocation, getCharacter, getPlace } from '../../../shared/src/world';
import { api } from '../lib/api';
import { useList, useMine } from '../lib/data';
import { localInput } from '../lib/format';
import { attempt, get, set, useStore } from '../lib/store';
import { ActionButton, Button, Field, Loading, Modal } from '../ui/kit';
import { whereIs } from '../world/parts';
import Scene, { type LiveTalk } from '../world/Scene';
import { VerifyBanner } from './Auth';
import { MissionForm, Progress } from './Missions';
import { Swatch } from './Settings';

const NAV = [{ to: '/missions', label: 'Missions', icon: Target }, { to: '/documents', label: 'Documents', icon: Files }, { to: '/people', label: 'People', icon: Users }, { to: '/calendar', label: 'Calendar', icon: CalendarDays }, { to: '/talks', label: 'Talks', icon: Mic }, { to: '/booth', label: 'My booth', icon: Store }, { to: '/agent', label: 'My agent', icon: Bot }];
const hourAgo = new Date(Date.now() - 2 * 3600_000);

export default function World() {
  const [fonts, setFonts] = useState(false), profile = useStore((s) => s.profile)!, live = useStore((s) => s.live), show = useStore((s) => s.exhibition), organizer = useStore((s) => s.session?.organizer), camera = useStore((s) => s.camera), tracking = useStore((s) => s.tracking), selection = useStore((s) => s.selection), attending = useStore((s) => s.attending), status = useStore((s) => s.status), log = useStore((s) => s.log);
  const mine = useMine(), [create, setCreate] = useState(false), [map, setMap] = useState(false), offset = useStore((s) => s.session?.clockOffset ?? 0);
  const mission = useList<Mission>({ path: mine('missions'), order: 'createdAt', size: 1 }).items[0];
  const talks = useList<LiveTalk>({ path: show.id ? `exhibitions/${show.id}/sessions` : null, order: 'startsAt', filters: [['startsAt', '>=', hourAgo]], size: 20 }).items.filter((t) => talkStatus(t, Date.now() + offset) === 'live');
  useEffect(() => { document.title = 'World | AgentWorld'; void Promise.all([document.fonts.load('800 60px "Archivo Variable"'), document.fonts.load('500 60px "Archivo Variable"')]).finally(() => setFonts(true)); return () => { document.body.style.cursor = ''; }; }, []);
  return <div className="relative h-full overflow-hidden bg-[#b9cbe0]">
    <h1 className="sr-only">{show.name}</h1>
    <SceneGuard>{fonts ? <Scene talks={talks} /> : <Loading />}</SceneGuard>
    <div className="pointer-events-none absolute inset-0 z-10 p-2.5 pb-[calc(68px+env(safe-area-inset-bottom))] sm:p-4 lg:pb-4 [&>*]:pointer-events-auto">
      <div className="mb-2 overflow-hidden rounded-xl bg-panel empty:hidden"><VerifyBanner /></div>
      <div className="flex items-start justify-between gap-2 !pointer-events-none [&>*]:pointer-events-auto">
        <div className="hud flex min-w-0 items-center gap-3 py-1.5 pl-2 pr-4"><span className="w-9 shrink-0"><Swatch c={getCharacter(profile.characterId)} /></span><div className="min-w-0"><p className="truncate font-semibold leading-tight">{profile.displayName}</p><p className="flex items-center gap-1.5 text-[13px] text-muted"><span className={`size-2 shrink-0 rounded-full ${live === 'online' ? 'bg-green' : 'bg-amber'}`} /><span className="truncate">{live === 'online' ? 'Agent online' : 'Reconnecting'}</span></p></div></div>
        <nav aria-label="Main" className="hud hidden items-center gap-0.5 p-1.5 lg:flex">{[...NAV, ...(organizer ? [{ to: '/organizer', label: 'Exhibition', icon: SlidersHorizontal }] : [])].map(({ to, label, icon: I }) => <Link key={to} to={to} className="flex min-h-[40px] items-center gap-2 rounded-[10px] px-2.5 text-[14px] hover:bg-white/10"><I size={16} aria-hidden /><span className="hidden min-[1160px]:inline">{label}</span><span className="sr-only min-[1160px]:hidden">{label}</span></Link>)}<Link to="/settings" aria-label="Settings" className="grid size-10 place-items-center rounded-[10px] hover:bg-white/10"><Settings2 size={17} /></Link></nav>
        <div className="flex gap-1.5"><HudButton label={camera === 'follow' ? 'See the whole hall' : 'Walk with my agent'} on={camera === 'follow'} onClick={() => set({ camera: camera === 'follow' ? 'overview' : 'follow', tracking: true })}><Eye size={19} /></HudButton>{camera === 'overview' && !tracking && <HudButton label="Find my agent" onClick={() => set({ tracking: true })}><LocateFixed size={19} /></HudButton>}<HudButton label="Map" on={map} className="lg:hidden" onClick={() => setMap(!map)}><MapIcon size={19} /></HudButton></div>
      </div>
      <div className="mt-2 flex flex-col items-start gap-2 lg:absolute lg:right-4 lg:top-[76px] lg:mt-0 lg:w-[290px] lg:items-stretch">
        {mission && ['active', 'queued'].includes(mission.status) ? <div className="hud w-full max-w-[340px] p-3.5"><p className="line-clamp-2 font-semibold leading-snug">{mission.title}</p><Progress m={mission} /></div> : <button type="button" onClick={() => setCreate(true)} className="flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-orange px-4 font-semibold text-ink hover:bg-[#ff8f42]"><Target size={18} aria-hidden />New mission</button>}
        {mission?.status === 'completed' && mission.results && <div className="hud hidden w-full p-3.5 text-[14px] lg:block"><p className="font-semibold">Last mission complete</p><p className="mt-1 text-muted">{mission.results.summary}</p>{mission.results.reportDocumentId && <Link className="mt-2 inline-block text-orange" to={`/documents?open=${mission.results.reportDocumentId}`}>Read the report</Link>}</div>}
        {talks.filter((t) => t.id !== attending).map((t) => <div key={t.id} className="hud flex w-full max-w-[340px] items-center justify-between gap-3 p-3"><div className="min-w-0"><p className="text-[13px] text-red">Live in {t.stageName}</p><p className="truncate font-medium">{t.title}</p></div><Button tone="primary" onClick={() => set({ attending: t.id })}>Join</Button></div>)}
      </div>
      {!attending && !selection && <div className="hud absolute inset-x-2.5 bottom-[calc(70px+env(safe-area-inset-bottom))] p-3.5 sm:right-auto sm:w-[400px] lg:bottom-4 lg:left-4" aria-live="polite"><div className="flex items-start gap-2.5"><Bell size={17} className="mt-0.5 shrink-0 text-orange" aria-hidden /><p className="line-clamp-3">{status}</p></div>{log.length > 1 && <ol className="mt-2 hidden space-y-1 border-t border-white/10 pt-2 text-[13.5px] text-muted lg:block">{log.slice(-4, -1).reverse().map((l) => <li key={l.at + l.text} className="truncate">{l.text}</li>)}</ol>}</div>}
      <div className={`hud absolute right-2.5 top-[64px] w-[210px] p-2 sm:right-4 lg:bottom-4 lg:top-auto lg:block ${map ? 'block' : 'hidden'}`}><MiniMap onPick={() => setMap(false)} /></div>
      {selection && <Selected key={selection.id} />}
    </div>
    {create && <Modal title="New mission" onClose={() => setCreate(false)}><MissionForm onDone={() => setCreate(false)} /></Modal>}
  </div>;
}
const HudButton = ({ label, on, children, onClick, className = '' }: { label: string; on?: boolean; children: ReactNode; onClick: () => void; className?: string }) => <button type="button" aria-label={label} title={label} aria-pressed={on} onClick={onClick} className={`hud grid size-11 place-items-center ${on ? 'text-orange' : ''} ${className}`}>{children}</button>;

function MiniMap({ onPick }: { onPick: () => void }) {
  const theme = useStore((s) => s.exhibition.theme), others = useStore((s) => s.others), [, tick] = useState(0);
  useEffect(() => { const i = setInterval(() => tick((n) => n + 1), 350); return () => clearInterval(i); }, []);
  const s = get(), p = whereIs(s.position, s.walk).position;
  return <svg viewBox="-62 -46 124 92" className="block w-full rounded-lg" role="group" aria-label="Map"><rect x="-62" y="-46" width="124" height="92" fill={theme.floor} opacity=".55" />{HALLS.map((h) => <g key={h.id} role="button" tabIndex={0} aria-label={h.name} onClick={() => { set({ selection: { kind: 'hall', id: h.id } }); onPick(); }} onKeyDown={(e) => { if (e.key === 'Enter') { set({ selection: { kind: 'hall', id: h.id } }); onPick(); } }}><rect x={h.x0} y={h.z0} width={h.x1 - h.x0} height={h.z1 - h.z0} fill={h.kind === 'exhibition' ? theme.carpet : theme.sign} stroke="#fff" strokeOpacity=".5" strokeWidth=".6" /></g>)}{BOOTHS.map((b) => <rect key={b.id} x={b.x - 3} y={b.z - 2.5} width="6" height="5" fill={s.booths[b.id]?.design.color ?? (b.bookable ? '#ffffff55' : b.color)} pointerEvents="none" />)}<circle cx="2" cy="-2" r="5" fill="#6cc5ee" />{s.walk && <polyline points={s.walk.points.map((q) => q.join(',')).join(' ')} fill="none" stroke={theme.accent} strokeWidth="1.3" strokeDasharray="3 2" />}{Object.values(others).map((o) => { const q = whereIs(o.position, o.walk).position; return <circle key={o.p.card.agentId} cx={q[0]} cy={q[1]} r="1.7" fill="#fff" />; })}<circle cx={p[0]} cy={p[1]} r="3" fill="#ff7a1f" stroke="#fff" strokeWidth="1" /></svg>;
}
function Selected() {
  const sel = useStore((s) => s.selection)!, booths = useStore((s) => s.booths), others = useStore((s) => s.others), me = useStore((s) => s.profile!.agentId), placeId = useStore((s) => s.placeId), walking = useStore((s) => !!s.walk), go = useNavigate(), [meeting, setMeeting] = useState(false), [text, setText] = useState('');
  const close = () => set({ selection: null }), walk = (id: string) => <ActionButton key="walk" tone="primary" disabled={walking || placeId === id} run={() => attempt(() => api('POST', '/agent/walk', { placeId: id }))}>{placeId === id ? 'Your agent is here' : walking ? 'Your agent is walking' : 'Send my agent here'}</ActionButton>;
  let title = '', sub = '', body: ReactNode = null, actions: ReactNode = null;
  const say = (id: string) => <form className="flex gap-2" onSubmit={async (e: FormEvent) => { e.preventDefault(); if (text.trim() && await attempt(() => api('POST', `/contacts/${id}/messages`, { text: text.trim() }))) { setText(''); close(); go(`/people/${id}`); } }}><input className="field" aria-label="Message" placeholder="Say hello" maxLength={1000} value={text} onChange={(e) => setText(e.target.value)} /><Button type="submit" aria-label="Send" disabled={!text.trim()}><Send size={16} /></Button></form>;
  if (sel.kind === 'hall') { const h = HALLS.find((x) => x.id === sel.id)!; title = h.name; actions = walk(h.id); }
  else if (sel.kind === 'person') { const o = others[sel.id]; if (!o) { title = 'They have left'; } else { const c = o.p.card, at = o.p.placeId; title = c.name; sub = [c.role === 'attendee' ? '' : c.role[0]!.toUpperCase() + c.role.slice(1), c.company, at && getPlace(at)?.name].filter(Boolean).join(', '); body = <>{c.bio && <p className="mb-3">{c.bio}</p>}{say(c.agentId)}</>; actions = at ? walk(at) : null; } }
  else {
    const b = BOOTHS.find((x) => x.id === sel.id)!, custom = booths[b.id];
    title = custom?.design.company ?? (b.bookable ? `Booth ${b.number}` : b.company); sub = [custom?.design.sector || (b.bookable ? (custom ? '' : 'Open to book') : b.sector), boothLocation(b)].filter(Boolean).join(', ');
    if (!b.bookable) { body = <p>Speak with {b.rep}.</p>; actions = <>{walk(b.id)}<Button onClick={() => setMeeting(true)}>Book a meeting</Button></>; }
    else if (!custom) actions = <><ActionButton tone="primary" run={async () => { if (await attempt(() => api('POST', `/booths/${b.id}`, {}), 'The booth is yours.')) { close(); go('/booth'); } }}>Book this booth</ActionButton></>;
    else if (custom.holderAgentId === me) actions = <><Button tone="primary" onClick={() => go('/booth')}>Design my booth</Button>{walk(b.id)}</>;
    else { body = <>{custom.materials.length > 0 && <p className="mb-3 text-muted">Your agent can collect: {custom.materials.map((m) => m.title).join(', ')}</p>}{placeId === b.id && say(custom.holderAgentId)}</>; actions = walk(b.id); }
  }
  return <section aria-label={title} className="hud absolute inset-x-2.5 bottom-[calc(70px+env(safe-area-inset-bottom))] p-4 sm:right-auto sm:w-[400px] lg:bottom-4 lg:left-4"><div className="flex items-start justify-between gap-3"><div className="min-w-0"><h2 className="text-[19px] font-semibold leading-snug">{title}</h2>{sub && <p className="text-[14px] text-muted">{sub}</p>}</div><button type="button" aria-label="Close" onClick={close} className="-mr-2 -mt-2 grid size-10 place-items-center rounded-lg hover:bg-white/10"><X size={19} /></button></div>{body && <div className="mt-3">{body}</div>}{actions && <div className="mt-4 flex flex-wrap gap-2">{actions}</div>}{meeting && <Meeting id={sel.id} company={title} onClose={() => setMeeting(false)} />}</section>;
}
function Meeting({ id, company, onClose }: { id: string; company: string; onClose: () => void }) {
  const [at, setAt] = useState(localInput(new Date(Math.ceil(Date.now() / 3600_000) * 3600_000 + 86400_000))), [details, setDetails] = useState('');
  return <Modal title={`Meet ${company}`} onClose={onClose}><form className="space-y-4" onSubmit={async (e) => { e.preventDefault(); if (await attempt(() => api('POST', '/bookings', { boothId: id, at: new Date(at).toISOString(), details: details.trim() }), 'Meeting added to your calendar.')) onClose(); }}><Field label="When"><input className="field" type="datetime-local" required value={at} onChange={(e) => setAt(e.target.value)} /></Field><Field label="What would you like to discuss?"><textarea className="field" rows={3} maxLength={500} value={details} onChange={(e) => setDetails(e.target.value)} /></Field><Button type="submit" tone="primary">Book 30 minutes</Button></form></Modal>;
}
class SceneGuard extends Component<{ children: ReactNode }, { failed: boolean }> {
  override state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  override componentDidCatch(e: unknown) { console.error(e); }
  override render() { return this.state.failed ? <div className="grid h-full place-items-center bg-bg p-8 text-center"><p className="max-w-[40ch]">The 3D view could not start on this device. Missions, documents and everything else still work from the menu.</p></div> : <div className="absolute inset-0">{this.props.children}</div>; }
}
