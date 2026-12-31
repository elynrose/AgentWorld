import { signOut } from 'firebase/auth';
import { Bot, CalendarDays, Files, Globe2, LayoutGrid, LogOut, Mic, Settings2, SlidersHorizontal, Store, Target, Users } from 'lucide-react';
import { useState } from 'react';
import { NavLink, Outlet, useLocation } from 'react-router-dom';
import type { Approval } from '../../../shared/src/rules';
import { useList, useMine, type WithId } from '../lib/data';
import { auth } from '../lib/firebase';
import { stopLive } from '../lib/live';
import { decideApproval } from '../lib/approvals';
import { useStore } from '../lib/store';
import { ActionButton, Button, Modal } from './kit';
import { VerifyBanner } from '../pages/Auth';
import { TalkPlayer } from '../pages/TalkPlayer';

const LINKS = [
  { to: '/', label: 'World', icon: Globe2 }, { to: '/missions', label: 'Missions', icon: Target }, { to: '/documents', label: 'Documents', icon: Files },
  { to: '/people', label: 'People', icon: Users }, { to: '/calendar', label: 'Calendar', icon: CalendarDays }, { to: '/talks', label: 'Talks', icon: Mic },
  { to: '/booth', label: 'My booth', icon: Store }, { to: '/agent', label: 'My agent', icon: Bot }, { to: '/organizer', label: 'Exhibition', icon: SlidersHorizontal, organizer: true },
];
export async function logout() { stopLive(); await signOut(auth); location.assign('/'); }

export function Shell() {
  const { pathname } = useLocation(), world = pathname === '/', organizer = useStore((s) => s.session?.organizer), profile = useStore((s) => s.profile), exhibition = useStore((s) => s.exhibition.name), live = useStore((s) => s.live);
  const [menu, setMenu] = useState(false), mine = useMine();
  const asks = useList<Approval>({ path: mine('approvals'), order: 'createdAt', filters: [], size: 30 }).items.filter((a) => a.status === 'pending'), waiting = asks.length;
  const links = LINKS.filter((l) => !l.organizer || organizer);
  const dot = (to: string) => (to === '/agent' && waiting ? <span className="ml-auto grid min-w-5 place-items-center rounded-full bg-orange px-1.5 text-[12px] font-bold text-ink" aria-label={`${waiting} waiting for approval`}>{waiting}</span> : null);
  const item = ({ isActive }: { isActive: boolean }) => `flex min-h-[42px] items-center gap-3 rounded-[10px] px-3 ${isActive ? 'bg-orange/14 text-text font-semibold' : 'text-muted hover:bg-raised hover:text-text'}`;
  return <div className={world ? 'h-dvh overflow-hidden' : 'lg:pl-[232px]'}>
    {!world && <aside className="scroll fixed inset-y-0 left-0 hidden w-[232px] flex-col border-r border-line bg-panel p-3 lg:flex">
      <div className="px-3 pb-5 pt-2"><p className="font-display text-[19px] font-extrabold">AgentWorld</p><p className="truncate text-[13px] text-muted">{exhibition}</p></div>
      <nav aria-label="Main" className="space-y-1">{links.map(({ to, label, icon: I }) => <NavLink key={to} to={to} end={to === '/'} className={item}>{({ isActive }) => <><I size={18} className={isActive ? 'text-orange' : ''} aria-hidden />{label}{dot(to)}</>}</NavLink>)}</nav>
      <div className="mt-auto border-t border-line pt-3">
        <NavLink to="/settings" className={item}><Settings2 size={18} aria-hidden />Settings</NavLink>
        <button type="button" onClick={logout} className="flex min-h-[42px] w-full items-center gap-3 rounded-[10px] px-3 text-muted hover:bg-raised hover:text-text"><LogOut size={18} aria-hidden />Sign out</button>
        <p className="mt-2 flex items-center gap-2 px-3 text-[13px] text-muted"><span className={`size-2 rounded-full ${live === 'online' ? 'bg-green' : 'bg-amber'}`} />{profile?.displayName}: {live === 'online' ? 'connected' : 'reconnecting'}</p>
      </div>
    </aside>}
    {!world && <VerifyBanner />}
    <main className={world ? 'h-full' : ''}><Outlet /></main>
    <TalkPlayer />
    {pathname !== '/agent' && <Question asks={asks} />}
    <nav aria-label="Main" className="fixed inset-x-0 bottom-0 z-40 grid grid-cols-5 border-t border-line bg-panel/95 pb-[env(safe-area-inset-bottom)] lg:hidden">
      {[links[0]!, links[1]!, links[2]!, links[3]!].map(({ to, label, icon: I }) => <NavLink key={to} to={to} end={to === '/'} className={({ isActive }) => `flex h-[58px] flex-col items-center justify-center gap-0.5 text-[12px] ${isActive ? 'text-orange' : 'text-muted'}`}><I size={21} aria-hidden />{label}</NavLink>)}
      <button type="button" onClick={() => setMenu(true)} className="relative flex h-[58px] flex-col items-center justify-center gap-0.5 text-[12px] text-muted"><LayoutGrid size={21} aria-hidden />More{waiting > 0 && <span className="absolute right-[26%] top-2 size-2.5 rounded-full bg-orange" />}</button>
    </nav>
    {menu && <Modal title="More" onClose={() => setMenu(false)}><nav aria-label="More" className="space-y-1">{links.slice(4).map(({ to, label, icon: I }) => <NavLink key={to} to={to} onClick={() => setMenu(false)} className={item}><I size={18} aria-hidden />{label}{dot(to)}</NavLink>)}<NavLink to="/settings" onClick={() => setMenu(false)} className={item}><Settings2 size={18} aria-hidden />Settings</NavLink><button type="button" onClick={logout} className="flex min-h-[42px] w-full items-center gap-3 rounded-[10px] px-3 text-muted"><LogOut size={18} aria-hidden />Sign out</button></nav></Modal>}
  </div>;
}
/** Puts the oldest unanswered question from the agent on screen, on any page. "Decide later" leaves it under My agent. */
function Question({ asks }: { asks: WithId<Approval>[] }) {
  const [put, setPut] = useState<string[]>([]), open = asks.filter((a) => !put.includes(a.id)), q = open.at(-1); if (!q) return null;
  const hide = () => setPut((x) => [...x, q.id]), reply = (yes: boolean) => async () => { if (await decideApproval(q.id, yes)) hide(); };
  return <div className="pointer-events-none fixed inset-x-3 bottom-[calc(70px+env(safe-area-inset-bottom))] z-50 mx-auto max-w-[460px] lg:bottom-5"><section key={q.id} role="alertdialog" aria-labelledby="ask-title" aria-describedby="ask-text" className="toast pointer-events-auto rounded-2xl border border-orange bg-panel p-4 shadow-2xl">
    <h2 id="ask-title" className="text-[14px] font-semibold text-orange">Your agent is asking you{open.length > 1 ? `, 1 of ${open.length}` : ''}</h2><p id="ask-text" role="alert" className="mt-1 break-words text-[17px] font-semibold leading-snug">{q.summary}</p>
    <div className="mt-4 grid grid-cols-2 gap-2"><ActionButton tone="primary" className="min-h-[46px]" run={reply(true)}>Approve</ActionButton><ActionButton className="min-h-[46px]" run={reply(false)}>Decline</ActionButton></div>
    <Button tone="quiet" className="mt-1 w-full" onClick={hide}>Decide later</Button></section></div>;
}
