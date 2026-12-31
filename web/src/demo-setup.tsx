// Setup panel of the hosted page: who the agent is, what it looks for, what it may do, and what came back.
import { X } from 'lucide-react';
import { useEffect, useRef, type ReactNode } from 'react';
import { GATES, type Gate } from '../../shared/src/rules';
import { CHARACTERS } from '../../shared/src/world';
import { ANSWER_MS, SECTORS, answer, change, changeRules, later, mission, sellers, stop, usd, useAgent } from './demo-agent';
import { Badge, Button, Field } from './ui/kit';

export type Tab = 'agent' | 'mission' | 'rules' | 'results';
const TABS: [Tab, string][] = [['agent', 'Agent'], ['mission', 'Mission'], ['rules', 'Rules'], ['results', 'Results']];
const USED: Gate[] = ['shareContact', 'followUp', 'booking'], REST = (Object.keys(GATES) as Gate[]).filter((g) => !USED.includes(g));
const Title = ({ children, note }: { children: ReactNode; note?: string }) => <div><h3 className="text-[16px] font-semibold">{children}</h3>{note && <p className="mt-0.5 text-[14px] text-muted">{note}</p>}</div>;

export function Setup({ tab, setTab, close, started }: { tab: Tab; setTab: (t: Tab) => void; close: () => void; started: () => void }) {
  const kept = useAgent((s) => s.kept), waiting = useAgent((s) => s.requests.filter((r) => r.status === 'pending').length), head = useRef<HTMLHeadingElement>(null), body = useRef<HTMLDivElement>(null);
  useEffect(() => { head.current?.focus({ preventScroll: true }); const k = (e: KeyboardEvent) => { if (e.key === 'Escape') close(); }; window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k); }, []);
  useEffect(() => { body.current?.scrollTo(0, 0); }, [tab]);
  return <aside aria-label="Agent setup" className="absolute inset-0 z-30 flex flex-col bg-panel lg:left-auto lg:w-[420px] lg:border-l lg:border-line">
    <div className="flex items-center justify-between pl-4 pr-2 pt-3 sm:pl-5"><h2 ref={head} tabIndex={-1} className="text-[20px] font-bold !outline-none">My agent</h2><button type="button" aria-label="Close setup" onClick={close} className="grid size-11 place-items-center rounded-lg text-muted hover:bg-raised hover:text-text"><X size={20} /></button></div>
    <div className="grid grid-cols-4 border-b border-line px-2 sm:px-3">{TABS.map(([id, label]) => <button key={id} type="button" aria-current={tab === id ? 'true' : undefined} onClick={() => setTab(id)} className={`flex min-h-[46px] items-center justify-center gap-1.5 border-b-2 text-[15px] ${tab === id ? 'border-orange font-semibold' : 'border-transparent text-muted hover:text-text'}`}>{label}{id === 'results' && waiting > 0 && <span aria-label={`${waiting} waiting for you`} className="grid min-w-5 place-items-center rounded-full bg-orange px-1.5 text-[12px] font-bold text-ink">{waiting}</span>}</button>)}</div>
    <div ref={body} className="scroll min-h-0 flex-1 p-4 sm:p-5">{tab === 'agent' ? <Agent /> : tab === 'mission' ? <Mission started={started} /> : tab === 'rules' ? <Rules /> : <Results setTab={setTab} />}</div>
    <p className="border-t border-line px-4 py-2.5 text-[13px] text-muted sm:px-5">{kept ? 'Changes save by themselves, in this browser only.' : 'This browser does not keep settings. They last until you close the page.'}</p>
  </aside>;
}
function Agent() {
  const s = useAgent((x) => x.setup), text = (k: 'company' | 'jobTitle' | 'email' | 'phone', label: string, type = 'text') => <Field label={label}><input className="field" type={type} maxLength={60} value={s[k]} onChange={(e) => change({ [k]: e.target.value })} /></Field>;
  return <div className="space-y-6"><Field label="Name"><input className="field" maxLength={24} value={s.name} onChange={(e) => change({ name: e.target.value })} /></Field>
    <fieldset><legend className="mb-1.5 text-[14px] text-muted">Character</legend><div className="grid grid-cols-3 gap-2">{CHARACTERS.map((c) => <button key={c.id} type="button" aria-pressed={s.character === c.id} onClick={() => change({ character: c.id })} className={`rounded-xl border p-2 text-[14px] ${s.character === c.id ? 'border-orange bg-orange/10 font-semibold' : 'border-line hover:border-[#48505f]'}`}><img src={`./p/${c.id}.webp`} alt="" width={128} height={128} className="mx-auto mb-1 aspect-square w-16 rounded-full bg-[#cfd6de] object-cover" />{c.name}</button>)}</div></fieldset>
    <Field label="Company" hint="Your agent says this when it introduces itself."><input className="field" maxLength={60} value={s.company} onChange={(e) => change({ company: e.target.value })} /></Field>
    <div className="space-y-4 border-t border-line pt-5"><Title note="Handed over only if your rules allow it. On this page nothing is sent to anyone.">Contact card</Title>{text('jobTitle', 'Role')}{text('email', 'Email', 'email')}{text('phone', 'Phone', 'tel')}</div></div>;
}
const range = (n: string, lo: number, hi: number) => Math.min(hi, Math.max(lo, Math.round(Number(n)) || lo));
function Mission({ started }: { started: () => void }) {
  const s = useAgent((x) => x.setup), running = useAgent((x) => x.running), found = sellers(s.sector), n = Math.min(s.count, found.length);
  return <div className="space-y-5"><Field label="What to look for"><select className="field" value={s.sector} onChange={(e) => change({ sector: e.target.value })}>{SECTORS.map((x) => <option key={x}>{x}</option>)}</select></Field>
    {found.length > 1 ? <Field label={`Companies to meet: ${n} of ${found.length}`}><input type="range" className="h-8 w-full accent-orange" min={1} max={found.length} value={n} onChange={(e) => change({ count: Number(e.target.value) })} /></Field> : <p className="text-muted">One company here sells this: {found[0]!.company}.</p>}
    <Field label={`Discount to ask for: ${s.discount}%`} hint="Each company has its own limit, so you may get less."><input type="range" className="h-8 w-full accent-orange" min={5} max={30} value={s.discount} onChange={(e) => change({ discount: range(e.target.value, 5, 30) })} /></Field>
    <Field label="A question to ask at every stand"><textarea className="field" rows={2} maxLength={120} placeholder="Do you install, and do you stock spare parts?" value={s.question} onChange={(e) => change({ question: e.target.value })} /></Field>
    {running ? <Button className="min-h-[46px] w-full" onClick={stop}>Stop the mission</Button> : <Button tone="primary" className="min-h-[46px] w-full" onClick={() => { started(); void mission(); }}>Start mission</Button>}
    <p className="text-[14px] text-muted">The mission is a script with made-up companies and prices. To send your own AI agent, use the full app.</p></div>;
}
function Rules() {
  const { rules: r, sector } = useAgent((x) => x.setup), names = [...new Set([...sellers(sector).map((b) => b.company), ...r.avoidCompanies])];
  const row = (g: Gate) => <fieldset key={g}><legend className="mb-1.5">{GATES[g]}</legend><div className="grid grid-cols-3 rounded-[10px] bg-bg p-1 text-[14px]">{([['allow', 'Allow'], ['ask', 'Ask me'], ['never', 'Never']] as const).map(([v, l]) => <label key={v} className={`grid min-h-[38px] cursor-pointer place-items-center rounded-lg has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-orange ${r.gates[g] === v ? 'bg-[#2a2f3a] font-semibold text-text' : 'text-muted'}`}><input type="radio" className="sr-only" name={g} checked={r.gates[g] === v} onChange={() => changeRules({ gates: { ...r.gates, [g]: v } })} />{l}</label>)}</div></fieldset>;
  return <div className="space-y-6"><p className="text-muted">Changes apply to your agent's next step. With "Ask me", the question pops up and your agent waits 20 seconds. After that it moves on, and you can still answer in Results.</p><div className="space-y-4">{USED.map(row)}</div>
    <Field label="Highest quotation to accept, in dollars"><input className="field" type="number" min={1} inputMode="numeric" placeholder="No limit" value={r.maxQuoteTotal ?? ''} onChange={(e) => changeRules({ maxQuoteTotal: Number(e.target.value) > 0 ? Number(e.target.value) : null })} /></Field>
    <fieldset><legend className="mb-1.5 text-[14px] text-muted">Companies to avoid</legend><div className="flex flex-wrap gap-2">{names.map((c) => { const on = r.avoidCompanies.includes(c); return <button key={c} type="button" aria-pressed={on} onClick={() => changeRules({ avoidCompanies: on ? r.avoidCompanies.filter((x) => x !== c) : [...r.avoidCompanies, c] })} className={`min-h-[40px] rounded-full border px-3.5 text-[14px] ${on ? 'border-red/60 bg-red/12 text-red line-through' : 'border-line hover:border-[#48505f]'}`}>{c}</button>; })}</div></fieldset>
    <div className="space-y-4 border-t border-line pt-5"><Title note="Saved here, but only the full app uses them.">Not needed on this mission</Title>{REST.map(row)}</div></div>;
}
function Results({ setTab }: { setTab: (t: Tab) => void }) {
  const { results, requests, running, asking } = useAgent(), open = requests.filter((q) => q.status === 'pending' && q.id !== asking?.id), kept = results.filter((r) => r.outcome === 'saved'), low = kept.length ? Math.min(...kept.map((r) => r.total)) : 0;
  if (!results.length) return <div className="py-10 text-center"><p className="font-semibold">{running ? 'Your agent is on its way' : 'No results yet'}</p><p className="mx-auto mt-1 max-w-[34ch] text-muted">Quotations and anything that needs your OK appear here.</p>{!running && <Button className="mt-4" onClick={() => setTab('mission')}>Set up a mission</Button>}</div>;
  return <div className="space-y-6">{open.length > 0 && <section className="space-y-3"><Title>Waiting for your OK</Title><ul className="space-y-3">{open.map((q) => <li key={q.id} className="rounded-xl bg-raised p-3.5"><p>{q.text}</p><div className="mt-3 flex gap-2"><Button tone="primary" className="flex-1" onClick={() => answer(q.id, true)}>Approve</Button><Button className="flex-1" onClick={() => answer(q.id, false)}>Decline</Button></div></li>)}</ul></section>}
    <section><Title>Companies</Title><ul className="mt-2">{results.map((r) => <li key={r.boothId} className="border-b border-line py-3.5 last:border-0"><div className="flex items-start justify-between gap-3"><b className="font-semibold">{r.company}</b>{r.outcome === 'skipped' ? <Badge>Skipped</Badge> : r.outcome === 'over' ? <Badge tone="bad">Over your limit</Badge> : r.total === low && kept.length > 1 ? <Badge tone="ok">Lowest total</Badge> : null}</div>
      {r.outcome === 'skipped' ? <p className="text-[14px] text-muted">On your avoid list</p> : <><p className="text-[18px] font-semibold tabular-nums">{usd(r.total)}</p><p className="text-[14px] text-muted">{r.discount}% off, {r.warranty}-year warranty, delivery in {r.delivery} days</p>{[r.contact, r.followUp, r.meeting].filter((x) => x && x !== 'waiting').map((x) => <p key={x} className="text-[14px] text-green">{x}</p>)}</>}</li>)}</ul></section></div>;
}
/** The question itself, on top of the hall. It does not take the keyboard away from whatever you are typing. */
export function Ask({ beside }: { beside: boolean }) {
  const asking = useAgent((s) => s.asking), q = useAgent((s) => s.requests.find((r) => r.id === s.asking?.id)), name = useAgent((s) => s.setup.name.trim() || 'My agent'); if (!asking || !q) return null;
  return <div className={`absolute inset-x-3 bottom-3 z-40 mx-auto max-w-[460px] ${beside ? 'lg:right-[432px]' : ''}`}><section key={asking.id} role="alertdialog" aria-labelledby="ask-title" aria-describedby="ask-text" className="toast overflow-hidden rounded-2xl border border-orange bg-panel">
    <div className="p-4"><h2 id="ask-title" className="text-[14px] font-semibold text-orange">{name} is asking you</h2><p id="ask-text" role="alert" className="mt-1 text-[18px] font-semibold leading-snug">{q.text}</p>
      <div className="mt-4 grid grid-cols-2 gap-2"><Button tone="primary" className="min-h-[48px] text-[16px]" onClick={() => answer(q.id, true)}>Yes</Button><Button className="min-h-[48px] text-[16px]" onClick={() => answer(q.id, false)}>No</Button></div>
      <div className="mt-1 grid grid-cols-2 gap-2"><Button tone="quiet" onClick={later}>Decide later</Button><Button tone="quiet" onClick={stop}>Stop mission</Button></div></div>
    <div aria-hidden className="h-1 bg-raised"><div className="countdown h-full origin-left bg-orange" style={{ animationDuration: `${ANSWER_MS}ms` }} /></div></section></div>;
}
