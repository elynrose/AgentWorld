import { Volume2, VolumeX } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { currentLine, talkStatus, type TalkSession } from '../../../shared/src/exhibition';
import { api } from '../lib/api';
import { useDoc, type WithId } from '../lib/data';
import { canSpeak, hush, speak } from '../lib/speech';
import { attempt, set, useStore } from '../lib/store';
import { ActionButton, Button } from '../ui/kit';

type Talk = TalkSession & { speakerAgentId: string };
interface Question { questionId: string; from: string; text: string; answered: boolean }
/** Follows the talk the user joined, on any page. Everyone works out the current line from the same start time. */
export function TalkPlayer() {
  const attending = useStore((s) => s.attending), exhibition = useStore((s) => s.exhibition.id), { data: t, loading } = useDoc<Talk>(attending && exhibition ? `exhibitions/${exhibition}/sessions/${attending}` : null);
  if (!attending || loading) return null;
  return t ? <Player key={t.id} t={t} /> : null;
}
function Player({ t }: { t: WithId<Talk> }) {
  const offset = useStore((s) => s.session?.clockOffset ?? 0), mine = useStore((s) => s.profile?.agentId) === t.speakerAgentId;
  const [now, setNow] = useState(Date.now() + offset), [sound, setSound] = useState(true), [q, setQ] = useState('');
  useEffect(() => { const i = setInterval(() => setNow(Date.now() + offset), 250); return () => clearInterval(i); }, [offset]);
  const status = talkStatus(t, now), index = status === 'live' ? currentLine(t, now) : -1;
  useEffect(() => { if (sound && index >= 0) void speak(t.id, t, index); else hush(); }, [index, sound, t.id]);
  useEffect(() => hush, []);
  const leave = () => { hush(); set({ attending: null }); };
  const caption = index >= 0 ? t.lines[index]!.text : status === 'live' ? (mine ? 'You have the floor. Answer a question below, or end the talk.' : 'Open for questions') : status === 'scheduled' ? 'Starting soon' : 'This talk has ended';
  return <section aria-label="Live talk" className="hud fixed inset-x-2 bottom-[calc(66px+env(safe-area-inset-bottom))] z-30 p-4 sm:left-1/2 sm:right-auto sm:w-[620px] sm:-translate-x-1/2 lg:bottom-5">
    <div className="flex items-start justify-between gap-3"><div className="min-w-0"><p className="truncate font-semibold">{t.title}</p><p className="text-[13.5px] text-muted">{t.speakerName}, {t.stageName}</p></div><div className="flex shrink-0 gap-1">{canSpeak() && <button type="button" aria-label={sound ? 'Mute' : 'Turn on sound'} onClick={() => setSound(!sound)} className="grid size-10 place-items-center rounded-lg hover:bg-raised">{sound ? <Volume2 size={19} /> : <VolumeX size={19} />}</button>}<Button tone="quiet" onClick={leave}>Leave</Button></div></div>
    <p aria-live="polite" className="my-3 min-h-[3.2em] text-[18px] leading-snug">{caption}</p>
    {status === 'live' && (mine ? <Answer t={t} /> : <form className="flex gap-2" onSubmit={async (e: FormEvent) => { e.preventDefault(); if (q.trim() && await attempt(() => api('POST', `/talks/${t.id}/questions`, { text: q.trim() }), 'Question sent to the speaker.')) setQ(''); }}><input className="field" aria-label="Ask a question" placeholder="Ask a question" maxLength={300} value={q} onChange={(e) => setQ(e.target.value)} /><Button type="submit" disabled={q.trim().length < 2}>Ask</Button></form>)}
    {!mine && t.startedAt && <ActionButton tone="quiet" className="mt-2" run={() => attempt(() => api('POST', `/talks/${t.id}/capture`))}>Save the transcript so far</ActionButton>}
  </section>;
}
function Answer({ t }: { t: WithId<Talk> }) {
  const [text, setText] = useState(''), [qs, setQs] = useState<Question[]>([]), [picked, setPicked] = useState<string | null>(null);
  useEffect(() => { const load = () => api<{ questions: Question[] }>('GET', `/talks/${t.id}/questions`).then((r) => setQs(r.questions.filter((x) => !x.answered)), () => {}); void load(); const i = setInterval(load, 4000); return () => clearInterval(i); }, [t.id]);
  return <div className="space-y-2">{qs.length > 0 && <ul className="scroll max-h-[110px] space-y-1">{qs.map((x) => <li key={x.questionId}><button type="button" aria-pressed={picked === x.questionId} onClick={() => setPicked(picked === x.questionId ? null : x.questionId)} className={`w-full rounded-lg px-3 py-2 text-left ${picked === x.questionId ? 'bg-orange/18' : 'bg-raised'}`}><span className="text-muted">{x.from}: </span>{x.text}</button></li>)}</ul>}
    <form className="flex gap-2" onSubmit={async (e) => { e.preventDefault(); if (text.trim() && await attempt(() => api('POST', `/talks/${t.id}/say`, { text: text.trim(), ...(picked ? { questionId: picked } : {}) }))) { setText(''); setPicked(null); } }}><input className="field" aria-label="Say something live" placeholder={picked ? 'Your answer, spoken aloud' : 'Say something live'} maxLength={600} value={text} onChange={(e) => setText(e.target.value)} /><Button type="submit" tone="primary" disabled={!text.trim()}>Say</Button></form><ActionButton tone="danger" run={() => attempt(() => api('POST', `/talks/${t.id}/end`), 'Talk ended.')}>End talk</ActionButton></div>;
}
