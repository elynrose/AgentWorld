import { doc, updateDoc } from 'firebase/firestore';
import { ArrowLeft, CalendarPlus, Contact2, FileUp, Send } from 'lucide-react';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import type { AgentDocument, Contact, ContactMessage } from '../../../shared/src/types';
import { getCharacter } from '../../../shared/src/world';
import { api } from '../lib/api';
import { useDoc, useList, useMine, type WithId } from '../lib/data';
import { db } from '../lib/firebase';
import { ago, localInput, size, when } from '../lib/format';
import { attempt, useStore } from '../lib/store';
import { ActionButton, Badge, Button, Empty, Field, Loading, Modal, Page } from '../ui/kit';
import { Swatch } from './Settings';

export default function People() {
  const { id } = useParams(), mine = useMine(), go = useNavigate(), list = useList<Contact>({ path: mine('contacts'), order: 'lastMessageAt', size: 30 });
  return <Page title="People" intro="Everyone you and your agent have met. Conversations stay in your own account.">
    {list.loading ? <Loading /> : list.items.length === 0 && !id ? <Empty title="You have not met anyone yet">In the world view, walk close to someone and select them to say hello.</Empty> :
      <div className="grid gap-5 lg:grid-cols-[300px_1fr]"><ul className={`self-start overflow-hidden rounded-2xl border border-line bg-panel ${id ? 'hidden lg:block' : ''}`}>{list.items.map((c) => <li key={c.id} className="border-b border-line last:border-0"><button type="button" onClick={() => go(`/people/${c.id}`)} className={`flex w-full items-center gap-3 px-3.5 py-3 text-left hover:bg-raised ${id === c.id ? 'bg-raised' : ''}`}><span className="w-10 shrink-0"><Swatch c={getCharacter(c.characterId)} /></span><span className="min-w-0 flex-1"><span className="flex items-center justify-between gap-2"><span className="truncate font-medium">{c.name}</span>{c.unread > 0 && <Badge tone="warn">{c.unread} new</Badge>}</span><span className="block truncate text-[13.5px] text-muted">{c.lastMessage}</span></span></button></li>)}</ul>
        {id ? <Thread key={id} id={id} onBack={() => go('/people')} /> : <p className="hidden self-center text-center text-muted lg:block">Choose someone to see your conversation.</p>}</div>}
  </Page>;
}
function Thread({ id, onBack }: { id: string; onBack: () => void }) {
  const mine = useMine(), path = mine(`contacts/${id}`), { data: c, loading } = useDoc<Contact>(path), msgs = useList<ContactMessage>({ path: path && `${path}/messages`, order: 'at', size: 40 });
  const [text, setText] = useState(''), [notes, setNotes] = useState<string | null>(null), [dialog, setDialog] = useState<'follow' | 'share' | null>(null), end = useRef<HTMLDivElement>(null);
  useEffect(() => { if (c?.unread && path) void updateDoc(doc(db, path), { unread: 0 }).catch(() => {}); }, [c?.unread, path]);
  useEffect(() => { const box = end.current?.parentElement; if (box) box.scrollTop = box.scrollHeight; }, [msgs.items.length]);
  if (!c) return loading ? <Loading /> : <Empty title="Not in your contacts">You can message someone once you have met them on the floor.</Empty>;
  const send = async (e: FormEvent) => { e.preventDefault(); const t = text.trim(); if (t && await attempt(() => api('POST', `/contacts/${id}/messages`, { text: t }))) setText(''); };
  const d = c.details;
  return <section className="min-w-0 rounded-2xl border border-line bg-panel"><header className="flex flex-wrap items-center gap-3 border-b border-line p-4"><button type="button" onClick={onBack} aria-label="Back to people" className="grid size-10 place-items-center rounded-lg hover:bg-raised lg:hidden"><ArrowLeft size={20} /></button><div className="min-w-0 flex-1"><h2 className="text-[19px] font-semibold">{c.name}</h2><p className="text-[13.5px] text-muted">{[c.role === 'attendee' ? null : c.role[0]!.toUpperCase() + c.role.slice(1), c.company, `met ${when(c.metAt)} at ${c.metLocation}`].filter(Boolean).join(', ').replace(/^met/, 'Met')}</p></div>
    <div className="flex w-full flex-wrap gap-2 sm:w-auto"><Button onClick={() => setDialog('follow')}><CalendarPlus size={16} aria-hidden />Follow up</Button><Button onClick={() => setDialog('share')}><FileUp size={16} aria-hidden />Share a document</Button>{!d && <ActionButton run={() => attempt(() => api('POST', `/contacts/${id}/swap`), 'Request sent.')}><Contact2 size={16} aria-hidden />Swap contact info</ActionButton>}</div></header>
    {c.bio && <p className="border-b border-line px-4 py-3 text-muted">{c.bio}</p>}
    {d && <dl className="grid gap-x-6 gap-y-2 border-b border-line px-4 py-3 sm:grid-cols-2">{([['Role', d.jobTitle], ['Email', d.email], ['Phone', d.phone], ['Website', d.website]] as const).filter(([, v]) => v).map(([k, v]) => <div key={k}><dt className="text-[13px] text-muted">{k}</dt><dd className="break-all">{k === 'Email' ? <a className="text-orange" href={`mailto:${v}`}>{v}</a> : k === 'Website' && /^https?:\/\//.test(v) ? <a className="text-orange" href={v} target="_blank" rel="noreferrer noopener">{v}</a> : v}</dd></div>)}</dl>}
    <div className="scroll max-h-[46vh] min-h-[220px] space-y-3 p-4">{msgs.more && <ActionButton tone="quiet" className="w-full" run={msgs.loadMore}>Show earlier messages</ActionButton>}{[...msgs.items].reverse().map((m) => <Bubble key={m.id} m={m} />)}<div ref={end} /></div>
    <form onSubmit={send} className="flex gap-2 border-t border-line p-3"><input className="field" aria-label={`Message ${c.name}`} placeholder={`Message ${c.name}`} maxLength={1000} value={text} onChange={(e) => setText(e.target.value)} disabled={c.blocked} /><Button type="submit" tone="primary" aria-label="Send" disabled={!text.trim()}><Send size={17} /></Button></form>
    <div className="border-t border-line p-4"><Field label="Your private notes"><textarea className="field" rows={3} maxLength={8000} value={notes ?? c.notes} onChange={(e) => setNotes(e.target.value)} /></Field><div className="mt-2 flex flex-wrap justify-between gap-2"><ActionButton disabled={notes === null} run={async () => { if (await attempt(() => updateDoc(doc(db, path!), { notes }), 'Notes saved.')) setNotes(null); }}>Save notes</ActionButton><ActionButton tone="quiet" run={() => attempt(() => updateDoc(doc(db, path!), { blocked: !c.blocked, unread: 0 }), c.blocked ? 'Unblocked.' : 'Blocked. They can no longer message you.')}>{c.blocked ? 'Unblock' : 'Block'} {c.name}</ActionButton></div></div>
    {dialog === 'follow' && <FollowUp id={id} name={c.name} onClose={() => setDialog(null)} />}{dialog === 'share' && <Share id={id} name={c.name} onClose={() => setDialog(null)} />}
  </section>;
}
function Bubble({ m }: { m: WithId<ContactMessage> }) {
  const [answered, setAnswered] = useState(false), theirs = m.from === 'them';
  const act = (label: string, tone: 'primary' | 'plain', method: string, path: string, body: unknown, done: string) => <ActionButton key={label} tone={tone} run={async () => { if (await attempt(() => api(method, path, body), done)) setAnswered(true); }}>{label}</ActionButton>;
  return <div className={`flex ${theirs ? '' : 'justify-end'}`}><div className={`max-w-[85%] rounded-2xl px-3.5 py-2.5 ${theirs ? 'bg-raised' : 'bg-orange/18'}`}><p className="whitespace-pre-wrap break-words">{m.text}</p>
    {m.followUp && <p className="mt-1 text-muted">{new Date(m.followUp.startsAt).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}, {m.followUp.durationMin} min, {m.followUp.place}</p>}{m.offer && <p className="mt-1 text-muted">{size(m.offer.fileSize)}</p>}
    {theirs && !answered && !m.handled && <div className="mt-2 flex flex-wrap gap-2 empty:hidden">{m.offer && act('Save to my library', 'primary', 'POST', `/offers/${m.offer.id}/accept`, {}, 'Saved to your library.')}{m.followUp && [act('Accept', 'primary', 'POST', `/follow-ups/${m.followUp.id}`, { accept: true }, 'Added to both calendars.'), act('Decline', 'plain', 'POST', `/follow-ups/${m.followUp.id}`, { accept: false }, 'Declined.')]}{m.infoRequestId && [act('Swap', 'primary', 'POST', `/swaps/${m.infoRequestId}`, { accept: true }, 'Contact info swapped.'), act('Not now', 'plain', 'POST', `/swaps/${m.infoRequestId}`, { accept: false }, 'Declined.')]}</div>}
    <p className="mt-1 text-[12.5px] text-muted">{m.via === 'agent' ? 'Sent by agent, ' : ''}{ago(m.at)}</p></div></div>;
}
function FollowUp({ id, name, onClose }: { id: string; name: string; onClose: () => void }) {
  const [topic, setTopic] = useState(''), [at, setAt] = useState(localInput(new Date(Math.ceil(Date.now() / 3600_000) * 3600_000 + 86400_000))), [mins, setMins] = useState(30), [place, setPlace] = useState('Online');
  return <Modal title={`Follow up with ${name}`} onClose={onClose}><form className="space-y-4" onSubmit={async (e) => { e.preventDefault(); if (await attempt(() => api('POST', `/contacts/${id}/follow-up`, { topic: topic.trim(), at: new Date(at).toISOString(), durationMin: mins, place }), 'Proposal sent.')) onClose(); }}><Field label="What about?"><input className="field" autoFocus required maxLength={120} value={topic} onChange={(e) => setTopic(e.target.value)} /></Field><div className="grid grid-cols-[1fr_110px] gap-3"><Field label="When"><input className="field" type="datetime-local" required value={at} onChange={(e) => setAt(e.target.value)} /></Field><Field label="Length"><select className="field" value={mins} onChange={(e) => setMins(Number(e.target.value))}>{[15, 30, 45, 60].map((n) => <option key={n} value={n}>{n} min</option>)}</select></Field></div><Field label="Where"><input className="field" maxLength={120} value={place} onChange={(e) => setPlace(e.target.value)} /></Field><Button type="submit" tone="primary">Send proposal</Button><p className="text-[13px] text-muted">It goes in both calendars once {name} accepts.</p></form></Modal>;
}
function Share({ id, name, onClose }: { id: string; name: string; onClose: () => void }) {
  const mine = useMine(), docs = useList<AgentDocument>({ path: mine('documents'), order: 'collectedAt', size: 30 });
  return <Modal title={`Share with ${name}`} onClose={onClose}>{docs.items.length === 0 ? <p className="text-muted">Your library is empty.</p> : <ul>{docs.items.map((d) => <li key={d.id} className="flex items-center justify-between gap-3 border-b border-line py-2.5 last:border-0"><span className="min-w-0 truncate">{d.title}</span><ActionButton run={async () => { if (await attempt(() => api('POST', `/contacts/${id}/offer`, { documentId: d.id }), 'Offered. They can choose to save it.')) onClose(); }}>Share</ActionButton></li>)}</ul>}</Modal>;
}
