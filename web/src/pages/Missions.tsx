import { ChevronDown } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import type { AgentActivity, Mission, MissionStatus } from '../../../shared/src/types';
import { api } from '../lib/api';
import { useList, useMine, type WithId } from '../lib/data';
import { ago, when } from '../lib/format';
import { attempt } from '../lib/store';
import { ActionButton, Badge, Button, Empty, Field, Loading, Page, Panel } from '../ui/kit';

export const EXAMPLE = 'Find five companies selling commercial gym equipment. Speak with their representatives, collect their catalogues and negotiate the best possible prices.';
const STATUS: Record<MissionStatus, [string, 'ok' | 'warn' | 'bad' | 'info' | 'none']> = { queued: ['Waiting for an agent', 'info'], active: ['In progress', 'warn'], completed: ['Complete', 'ok'], failed: ['Stopped', 'bad'], cancelled: ['Cancelled', 'none'] };

export function MissionForm({ onDone }: { onDone?: () => void }) {
  const [text, setText] = useState(EXAMPLE), [runner, setRunner] = useState<'demo' | 'external'>('demo');
  return <div className="space-y-4">
    <Field label="What should your agent do?"><textarea className="field" rows={4} maxLength={1000} value={text} onChange={(e) => setText(e.target.value)} /></Field>
    <fieldset className="grid gap-2 sm:grid-cols-2"><legend className="mb-1.5 text-[14px] text-muted">Who does it?</legend>{([['demo', 'Built-in demo agent', 'Starts now. Follows a fixed script with vendors.'], ['external', 'My connected AI agent', 'Waits for the agent you linked under My agent.']] as const).map(([v, t, d]) => <label key={v} className={`flex cursor-pointer gap-3 rounded-xl border p-3 ${runner === v ? 'border-orange bg-orange/8' : 'border-line'}`}><input type="radio" name="runner" className="mt-1 accent-orange" checked={runner === v} onChange={() => setRunner(v)} /><span><span className="block font-medium">{t}</span><span className="text-[13px] text-muted">{d}</span></span></label>)}</fieldset>
    <ActionButton tone="primary" run={async () => { if (await attempt(() => api('POST', '/missions', { instruction: text, runner }), runner === 'demo' ? 'Your agent is on its way.' : 'Mission saved for your agent.')) onDone?.(); }}>Start mission</ActionButton>
  </div>;
}
export default function Missions() {
  const mine = useMine(), list = useList<Mission>({ path: mine('missions'), order: 'createdAt', size: 15 }), activity = useList<AgentActivity>({ path: mine('agentActivity'), order: 'timestamp', size: 12 });
  return <Page title="Missions"><div className="grid gap-5 lg:grid-cols-[1.5fr_1fr]">
    <div className="space-y-5"><Panel title="New mission"><MissionForm /></Panel>
      {list.loading ? <Loading /> : list.items.length === 0 ? <Empty title="No missions yet">Start one above. Progress shows up here and in the world view.</Empty> : list.items.map((m) => <Card key={m.id} m={m} />)}{list.more && <ActionButton className="w-full" run={list.loadMore}>Show older missions</ActionButton>}</div>
    <Panel title="Recent activity" className="self-start">{activity.items.length === 0 ? <p className="text-muted">Nothing yet.</p> : <ol className="space-y-3.5">{activity.items.map((a) => <li key={a.id}><p>{a.description}</p><p className="text-[13px] text-muted">{[a.location && !a.description.includes(a.location) ? a.location : null, ago(a.timestamp)].filter(Boolean).join(', ')}</p></li>)}</ol>}{activity.more && <ActionButton tone="quiet" className="mt-3 w-full" run={activity.loadMore}>Show more<ChevronDown size={16} aria-hidden /></ActionButton>}</Panel>
  </div></Page>;
}
function Card({ m }: { m: WithId<Mission> }) {
  const [label, tone] = STATUS[m.status], running = m.status === 'active' || m.status === 'queued';
  return <Panel><div className="flex flex-wrap items-start justify-between gap-3"><h2 className="max-w-[46ch] text-[17px] font-semibold">{m.title}</h2><Badge tone={tone}>{label}</Badge></div>
    <p className="mt-1 text-[13px] text-muted">Started {when(m.createdAt)}</p>
    <Progress m={m} />
    {m.results && <p className="mt-4">{m.results.summary}</p>}{m.error && <p className="mt-4 text-red">{m.error}</p>}
    <div className="mt-4 flex flex-wrap gap-2">{m.results?.reportDocumentId && <Link to={`/documents?open=${m.results.reportDocumentId}`} className="inline-flex min-h-[40px] items-center rounded-[10px] bg-orange px-3.5 text-[14px] font-semibold text-ink">Read the report</Link>}<Link to={`/documents?mission=${m.id}`} className="inline-flex min-h-[40px] items-center rounded-[10px] border border-line bg-raised px-3.5 text-[14px]">See its documents</Link>{running && <ActionButton tone="danger" run={() => attempt(() => api('POST', `/missions/${m.id}/cancel`), 'Mission cancelled.')}>Cancel mission</ActionButton>}</div>
  </Panel>;
}
export function Progress({ m }: { m: Mission }) {
  return <><div className="mt-3 h-2 overflow-hidden rounded-full bg-raised" role="progressbar" aria-label="Mission progress" aria-valuenow={m.progress} aria-valuemin={0} aria-valuemax={100}><div className="h-full rounded-full bg-orange transition-[width] duration-500" style={{ width: `${m.progress}%` }} /></div>
    <ul className="mt-3 grid grid-cols-2 gap-x-4 gap-y-1 text-[14px]">{m.objectives.map((o) => <li key={o.id} className="flex justify-between gap-2"><span className="text-muted">{o.label}</span><span className="tabular-nums">{Math.min(o.keys.length, o.target)}/{o.target}</span></li>)}</ul></>;
}
