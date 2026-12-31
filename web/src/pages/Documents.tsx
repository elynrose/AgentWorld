import { addDoc, collection, doc, serverTimestamp, updateDoc } from 'firebase/firestore';
import { Download, FileText, FolderPlus, Image as ImageIcon, Pencil, Search, Trash2, Upload } from 'lucide-react';
import { lazy, Suspense, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { useSearchParams } from 'react-router-dom';
import { CATEGORY_LABELS, DOC_CATEGORIES, type AgentDocument, type DocCategory, type DocumentExtraction, type Mission } from '../../../shared/src/types';
import { api, downloadDocument, uploadFile } from '../lib/api';
import { useDoc, useList, useMine, type WithId } from '../lib/data';
import { db } from '../lib/firebase';
import { size, when } from '../lib/format';
import { attempt, toast, useStore } from '../lib/store';
import { ActionButton, Badge, Button, Empty, ErrorNote, Field, Loading, Markdown, Modal, Page, Panel } from '../ui/kit';

const Preview = lazy(() => import('./Preview'));
type Doc = WithId<AgentDocument>;
interface Folder { name: string }
interface Answer { markdown: string; documents: { documentId: string; title: string }[] }

export default function Documents() {
  const mine = useMine(), [params, setParams] = useSearchParams();
  const [text, setText] = useState(''), [search, setSearch] = useState(''), [category, setCategory] = useState(''), [missionId, setMission] = useState(params.get('mission') ?? ''), [eventId, setEvent] = useState(''), [folderId, setFolder] = useState('');
  const [newFolder, setNewFolder] = useState(false), [uploading, setUploading] = useState(false), openId = params.get('open');
  useEffect(() => { const t = setTimeout(() => setSearch(text.trim().toLowerCase()), 250); return () => clearTimeout(t); }, [text]);
  // The longest word narrows the query in Firestore; the others filter the page.
  const words = search.split(/[^\p{L}\p{N}]+/u).filter((w) => w.length > 1), lead = [...words].sort((a, b) => b.length - a.length)[0];
  const filters: [string, '==' | 'array-contains', unknown][] = [];
  if (lead) filters.push(['searchTokens', 'array-contains', lead]);
  if (category) filters.push(['documentCategory', '==', category]);
  if (missionId) filters.push(['missionId', '==', missionId]);
  if (eventId) filters.push(['eventId', '==', eventId]);
  if (folderId) filters.push(['folderId', '==', folderId]);
  const list = useList<AgentDocument>({ path: mine('documents'), order: 'collectedAt', filters });
  const folders = useList<Folder>({ path: mine('folders'), order: 'name', dir: 'asc', size: 100 }).items, missions = useList<Mission>({ path: mine('missions'), order: 'createdAt', size: 50 }).items;
  const docs = list.items.filter((d) => words.every((w) => d.searchTokens.includes(w)));
  const current = useStore((s) => s.exhibition), events = useMemo(() => [...new Map([[current.id, current.name], ...list.items.map((d) => [d.eventId ?? '', d.eventName ?? ''] as [string, string])]).entries()].filter(([id]) => id), [list.items, current]);
  const filtered = !!(search || category || missionId || eventId || folderId), open = (id: string | null) => setParams((p) => { if (id) p.set('open', id); else p.delete('open'); return p; });
  const select = 'field sm:w-auto sm:max-w-[210px]';
  return <Page title="Documents" intro="Everything your agent has collected, kept with where it came from." action={<Button tone="primary" onClick={() => setUploading(true)}><Upload size={17} aria-hidden />Upload</Button>}>
    <Ask onOpen={open} />
    <div className="mt-6 grid gap-6 lg:grid-cols-[200px_1fr]">
      <div><div className="flex gap-1.5 overflow-x-auto pb-1 lg:flex-col lg:overflow-visible" role="group" aria-label="Folders">
        {[{ id: '', name: 'All documents' }, ...folders].map((f) => <button key={f.id} type="button" aria-pressed={folderId === f.id} onClick={() => setFolder(f.id)} className={`min-h-[40px] shrink-0 rounded-[10px] px-3 text-left ${folderId === f.id ? 'bg-raised font-semibold' : 'text-muted hover:text-text'}`}>{f.name}</button>)}
        <button type="button" onClick={() => setNewFolder(true)} className="flex min-h-[40px] shrink-0 items-center gap-2 rounded-[10px] px-3 text-orange"><FolderPlus size={17} aria-hidden />New folder</button>
      </div></div>
      <div>
        <div className="mb-4 grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
          <div className="relative col-span-2 min-w-[200px] flex-1"><Search size={17} className="absolute left-3 top-3 text-muted" aria-hidden /><input className="field pl-10" type="search" aria-label="Search by company, product or title" placeholder="Company, product or title" value={text} onChange={(e) => setText(e.target.value)} /></div>
          <select className={select} aria-label="Type" value={category} onChange={(e) => setCategory(e.target.value)}><option value="">All types</option>{DOC_CATEGORIES.map((c) => <option key={c} value={c}>{CATEGORY_LABELS[c]}</option>)}</select>
          <select className={select} aria-label="Mission" value={missionId} onChange={(e) => setMission(e.target.value)}><option value="">All missions</option>{missions.map((m) => <option key={m.id} value={m.id}>{m.title}</option>)}</select>
          <select className={`${select} col-span-2`} aria-label="Event" value={eventId} onChange={(e) => setEvent(e.target.value)}><option value="">All events</option>{events.map(([id, n]) => <option key={id} value={id}>{n}</option>)}</select>
        </div>
        {folderId && <div className="mb-3"><ActionButton tone="quiet" run={() => attempt(async () => { await api('DELETE', `/folders/${folderId}`); setFolder(''); }, 'Folder deleted. Its documents are still in your library.')}>Delete this folder</ActionButton></div>}
        {list.error ? <ErrorNote>{list.error}</ErrorNote> : list.loading ? <Loading /> : docs.length === 0 ? (filtered ? <Empty title="No matches">Try another word or clear a filter.</Empty> : <Empty title="Your library is empty">Start a mission and your agent will bring back catalogues and quotations, or upload a file yourself.</Empty>) :
          <ul className="overflow-hidden rounded-2xl border border-line bg-panel">{docs.map((d) => <li key={d.id} className="border-b border-line last:border-0"><button type="button" onClick={() => open(d.id)} className="grid w-full grid-cols-[36px_1fr] items-center gap-x-3 px-4 py-3.5 text-left hover:bg-raised sm:grid-cols-[36px_1fr_auto]">
            <span className="grid size-9 place-items-center rounded-lg bg-raised text-orange">{d.contentType.startsWith('image/') ? <ImageIcon size={18} aria-hidden /> : <FileText size={18} aria-hidden />}</span>
            <span className="min-w-0"><span className="block truncate font-medium">{d.title}</span><span className="block truncate text-[13.5px] text-muted">{[d.sourceCompany ?? d.sourcePerson, d.sourceLocation].filter(Boolean).join(', ') || `Added by ${d.collectedBy}`}</span></span>
            <span className="col-start-2 mt-1.5 flex items-center gap-3 sm:col-start-3 sm:mt-0"><Badge tone={d.documentCategory === 'quotation' ? 'ok' : d.documentCategory === 'report' ? 'warn' : 'info'}>{CATEGORY_LABELS[d.documentCategory]}</Badge><span className="text-[13px] text-muted sm:w-[118px] sm:text-right">{when(d.collectedAt)}</span></span>
          </button></li>)}</ul>}
        {list.more && <ActionButton className="mt-4 w-full" run={list.loadMore}>Show older documents</ActionButton>}
      </div>
    </div>
    {openId && <Details id={openId} folders={folders} onClose={() => open(null)} />}
    {newFolder && <NewFolder onClose={() => setNewFolder(false)} />}
    {uploading && <UploadDialog onClose={() => setUploading(false)} />}
  </Page>;
}

function Ask({ onOpen }: { onOpen: (id: string) => void }) {
  const [q, setQ] = useState(''), [answer, setAnswer] = useState<Answer | null>(null), [busy, setBusy] = useState(false);
  const ask = async (question: string) => { setQ(question); setBusy(true); await attempt(async () => setAnswer(await api<Answer>('POST', '/ask', { question, utcOffsetMin: new Date().getTimezoneOffset() }))); setBusy(false); };
  return <Panel><form className="flex flex-wrap gap-2 sm:flex-nowrap" onSubmit={(e: FormEvent) => { e.preventDefault(); if (q.trim().length > 1) void ask(q.trim()); }}><input className="field" aria-label="Ask your agent about these documents" placeholder="Ask your agent about these documents" maxLength={500} value={q} onChange={(e) => setQ(e.target.value)} /><Button type="submit" tone="primary" busy={busy} className="w-full sm:w-auto">{busy ? 'Reading' : 'Ask'}</Button></form>
    {!answer && <div className="mt-3 flex flex-wrap gap-2">{['Compare all five catalogues and recommend the best value', 'Find the quotation from the company I visited yesterday'].map((s) => <button key={s} type="button" disabled={busy} onClick={() => ask(s)} className="rounded-full border border-line px-3 py-1.5 text-left text-[13.5px] text-muted hover:border-[#48505f] hover:text-text">{s}</button>)}</div>}
    {answer && <div className="mt-5" aria-live="polite"><Markdown text={answer.markdown} />{answer.documents.length > 0 && <details className="mt-4"><summary className="cursor-pointer text-muted">Read from {answer.documents.length} {answer.documents.length === 1 ? 'document' : 'documents'}</summary><ul className="mt-2 grid gap-1 sm:grid-cols-2">{answer.documents.map((d) => <li key={d.documentId}><button type="button" className="py-1 text-left text-orange" onClick={() => onOpen(d.documentId)}>{d.title}</button></li>)}</ul></details>}</div>}
  </Panel>;
}

function Details({ id, folders, onClose }: { id: string; folders: WithId<Folder>[]; onClose: () => void }) {
  const mine = useMine(), { data: d, loading } = useDoc<AgentDocument>(mine(`documents/${id}`)), { data: info } = useDoc<DocumentExtraction>(mine(`documentExtractions/${id}`));
  const [rename, setRename] = useState<string | null>(null), [confirm, setConfirm] = useState(false);
  if (!d) return <Modal title="Document" onClose={onClose}>{loading ? <Loading /> : <p>This document is no longer in your library.</p>}</Modal>;
  const facts: [string, string | null][] = [['Company', d.sourceCompany], ['Contact', d.sourcePerson], ['Location', d.sourceLocation], ['Mission', d.missionTitle], ['Event', d.eventName], ['Collected by', d.collectedBy], ['Collected', when(d.collectedAt)], ['File', `${d.fileName}, ${size(d.fileSize)}`]];
  return <Modal title={d.title} onClose={onClose} wide>
    <div className="mb-4 flex flex-wrap gap-2">
      <ActionButton tone="primary" run={() => attempt(() => downloadDocument(d.id, d.fileName))}><Download size={16} aria-hidden />Download</ActionButton>
      <Button onClick={() => setRename(d.title)}><Pencil size={15} aria-hidden />Rename</Button>
      <select className="field w-auto max-w-[180px]" aria-label="Folder" value={d.folderId ?? ''} onChange={(e) => attempt(() => updateDoc(doc(db, mine(`documents/${d.id}`)!), { folderId: e.target.value || null }), 'Moved.')}><option value="">No folder</option>{folders.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}</select>
      {confirm ? <><ActionButton tone="danger" run={async () => { if (await attempt(() => api('DELETE', `/documents/${d.id}`), 'Document deleted.')) onClose(); }}>Delete for good</ActionButton><Button tone="quiet" onClick={() => setConfirm(false)}>Keep it</Button></> : <Button tone="danger" onClick={() => setConfirm(true)}><Trash2 size={15} aria-hidden />Delete</Button>}
    </div>
    {rename !== null && <form className="mb-4 flex gap-2" onSubmit={async (e) => { e.preventDefault(); if (await attempt(() => api('PATCH', `/documents/${d.id}`, { title: rename }), 'Renamed.')) setRename(null); }}><input className="field" autoFocus aria-label="New title" maxLength={140} value={rename} onChange={(e) => setRename(e.target.value)} /><Button type="submit" tone="primary">Save</Button></form>}
    {d.summary && <p className="mb-4 max-w-[70ch]">{d.summary}</p>}
    <dl className="mb-5 grid gap-x-6 gap-y-2.5 sm:grid-cols-2">{facts.filter(([, v]) => v).map(([k, v]) => <div key={k}><dt className="text-[13px] text-muted">{k}</dt><dd className="break-words">{v}</dd></div>)}</dl>
    <Suspense fallback={<Loading />}><Preview doc={d as Doc} /></Suspense>
    {info && info.products.length > 0 && <details className="prose-out mt-5"><summary className="cursor-pointer font-medium">Prices found in this file ({info.products.length})</summary><div className="mt-2 overflow-x-auto"><table><thead><tr><th>Code</th><th>Product</th><th>Unit price</th></tr></thead><tbody>{info.products.map((p) => <tr key={p.sku}><td>{p.sku}</td><td>{p.name}</td><td>${p.unitPrice.toLocaleString('en-US')}</td></tr>)}</tbody></table></div></details>}
  </Modal>;
}
function NewFolder({ onClose }: { onClose: () => void }) {
  const mine = useMine(), [name, setName] = useState('');
  return <Modal title="New folder" onClose={onClose}><form className="space-y-4" onSubmit={async (e) => { e.preventDefault(); if (await attempt(() => addDoc(collection(db, mine('folders')!), { name: name.trim(), createdAt: serverTimestamp() }), 'Folder created.')) onClose(); }}><Field label="Name"><input className="field" autoFocus required maxLength={60} value={name} onChange={(e) => setName(e.target.value)} /></Field><Button type="submit" tone="primary" disabled={!name.trim()}>Create folder</Button></form></Modal>;
}
function UploadDialog({ onClose }: { onClose: () => void }) {
  const [category, setCategory] = useState<DocCategory>('other'), [busy, setBusy] = useState(false), input = useRef<HTMLInputElement>(null);
  const go = async (e: FormEvent) => { e.preventDefault(); const f = input.current?.files?.[0]; if (!f) return; setBusy(true); const ok = await attempt(async () => { const r = await uploadFile(f, category); if (r.alreadySaved) toast('That file is already in your library.', 'info'); }); setBusy(false); if (ok) onClose(); };
  return <Modal title="Upload a document" onClose={onClose}><form className="space-y-4" onSubmit={go}><Field label="File" hint="PDF, Word, Excel, PowerPoint, images or text, up to 15 MB. Files with macros or scripts are refused."><input ref={input} className="field" type="file" required accept=".pdf,.docx,.xlsx,.pptx,.png,.jpg,.jpeg,.webp,.txt,.md,.csv" /></Field><Field label="Type"><select className="field" value={category} onChange={(e) => setCategory(e.target.value as DocCategory)}>{DOC_CATEGORIES.map((c) => <option key={c} value={c}>{CATEGORY_LABELS[c]}</option>)}</select></Field><Button type="submit" tone="primary" busy={busy}>{busy ? 'Checking and saving' : 'Upload'}</Button></form></Modal>;
}
