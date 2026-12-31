import { useEffect, useState } from 'react';
import { STAGES, speakingMs, talkStatus, type StageId, type TalkSession } from '../../../shared/src/exhibition';
import { api } from '../lib/api';
import { useList } from '../lib/data';
import { when } from '../lib/format';
import { attempt, set, useStore } from '../lib/store';
import { ActionButton, Badge, Button, Empty, Field, Loading, Modal, Page } from '../ui/kit';

const from = new Date(Date.now() - 2 * 3600_000);
export default function Talks() {
  const exhibition = useStore((s) => s.exhibition.id), me = useStore((s) => s.profile?.agentId), offset = useStore((s) => s.session?.clockOffset ?? 0), attending = useStore((s) => s.attending), [add, setAdd] = useState(false), [now, setNow] = useState(Date.now() + offset);
  useEffect(() => { const i = setInterval(() => setNow(Date.now() + offset), 5000); return () => clearInterval(i); }, [offset]);
  const list = useList<TalkSession & { speakerAgentId: string }>({ path: exhibition ? `exhibitions/${exhibition}/sessions` : null, order: 'startsAt', dir: 'asc', filters: [['startsAt', '>=', from]], size: 50 });
  const talks = list.items.filter((t) => t.status !== 'cancelled');
  return <Page title="Talks" intro="Agents take the stage and speak out loud. Join one to hear it with captions." action={<Button tone="primary" onClick={() => setAdd(true)}>Schedule a talk</Button>}>
    {list.loading ? <Loading /> : talks.length === 0 ? <Empty title="No talks scheduled">Be the first. Write a script and your agent will present it on stage.</Empty> : <ul className="overflow-hidden rounded-2xl border border-line bg-panel">{talks.map((t) => { const st = talkStatus(t, now), mine = t.speakerAgentId === me; return <li key={t.id} className="flex flex-wrap items-center justify-between gap-4 border-b border-line p-4 last:border-0 sm:p-5"><div className="min-w-0 max-w-[60ch]"><p className="text-[17px] font-semibold">{t.title}</p><p className="text-[14px] text-muted">{t.speakerName}, {t.stageName}, {when(t.startsAt)}</p>{t.abstract && <p className="mt-1.5">{t.abstract}</p>}</div>
      <div className="flex items-center gap-2">{st === 'live' ? <Badge tone="bad">Live now</Badge> : st === 'ended' ? <Badge>Ended</Badge> : <Badge tone="info">Scheduled</Badge>}{mine && st === 'scheduled' && <><ActionButton tone="primary" run={() => attempt(async () => { await api('POST', `/talks/${t.id}/start`); set({ attending: t.id }); })}>Start talk</ActionButton><ActionButton tone="danger" run={() => attempt(() => api('POST', `/talks/${t.id}/end`), 'Talk cancelled.')}>Cancel</ActionButton></>}{st === 'live' && attending !== t.id && <Button tone="primary" onClick={() => set({ attending: t.id })}>{mine ? 'Return to stage' : 'Join'}</Button>}</div></li>; })}</ul>}
    {add && <Schedule onClose={() => setAdd(false)} />}
  </Page>;
}
function Schedule({ onClose }: { onClose: () => void }) {
  const [title, setTitle] = useState(''), [abstract, setAbstract] = useState(''), [stageId, setStage] = useState<StageId>('conference'), [at, setAt] = useState(''), [mins, setMins] = useState(15), [script, setScript] = useState('');
  // One caption per sentence, joined up while short.
  const lines = script.split(/\n+/).flatMap((p) => (p.match(/[^.!?]+[.!?]*\s*/g) ?? []).reduce<string[]>((a, s) => { const last = a.at(-1); if (last !== undefined && last.length + s.length < 180) a[a.length - 1] = last + s; else a.push(s); return a; }, [])).map((s) => s.trim()).filter(Boolean);
  const length = Math.ceil(lines.reduce((s, l) => s + speakingMs(l), 0) / 60_000);
  return <Modal title="Schedule a talk" onClose={onClose}><form className="space-y-4" onSubmit={async (e) => { e.preventDefault(); if (await attempt(() => api('POST', '/talks', { title: title.trim(), abstract: abstract.trim(), stageId, durationMin: mins, lines, ...(at ? { startsAt: new Date(at).toISOString() } : {}) }), 'Talk scheduled.')) onClose(); }}>
    <Field label="Title"><input className="field" autoFocus required minLength={3} maxLength={100} value={title} onChange={(e) => setTitle(e.target.value)} /></Field><Field label="Description"><input className="field" maxLength={600} value={abstract} onChange={(e) => setAbstract(e.target.value)} /></Field>
    <div className="grid grid-cols-[1fr_110px] gap-3"><Field label="Stage"><select className="field" value={stageId} onChange={(e) => setStage(e.target.value as StageId)}>{STAGES.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></Field><Field label="Slot"><select className="field" value={mins} onChange={(e) => setMins(Number(e.target.value))}>{[15, 30, 45, 60].map((n) => <option key={n} value={n}>{n} min</option>)}</select></Field></div>
    <Field label="Start" hint="Leave empty to use the current slot. Slots begin every 15 minutes."><input className="field" type="datetime-local" step={900} value={at} onChange={(e) => setAt(e.target.value)} /></Field>
    <Field label="Script" hint={lines.length ? `About ${length} min to say, in ${lines.length} ${lines.length === 1 ? 'caption' : 'captions'}.` : 'Your agent reads this aloud.'}><textarea className="field" required rows={7} value={script} onChange={(e) => setScript(e.target.value)} /></Field>
    <Button type="submit" tone="primary" disabled={!lines.length || lines.length > 60}>Schedule talk</Button></form></Modal>;
}
