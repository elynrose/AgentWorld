import { Copy } from 'lucide-react';
import { useEffect, useState } from 'react';
import { DEFAULT_RULES, GATES, type AgentRules, type Approval, type Gate } from '../../../shared/src/rules';
import type { ContactDetails } from '../../../shared/src/types';
import { api } from '../lib/api';
import { useDoc, useList, useMine } from '../lib/data';
import { ago } from '../lib/format';
import { attempt, toast, useStore } from '../lib/store';
import { ActionButton, Badge, Button, Field, Loading, Page, Panel } from '../ui/kit';

interface Key { keyId: string; label: string; scopes: string[]; createdAt: number; lastUsedAt: number | null }
export default function Agent() {
  return <Page title="My agent" intro="What your agent may do, what is waiting for your OK, and how to connect your own AI."><div className="space-y-5"><Approvals /><div className="grid items-start gap-5 lg:grid-cols-[1.35fr_1fr]"><Rules /><div className="space-y-5"><Connections /><Card /></div></div></div></Page>;
}
function Approvals() {
  const mine = useMine(), list = useList<Approval>({ path: mine('approvals'), order: 'createdAt', size: 30 }), pending = list.items.filter((a) => a.status === 'pending'), done = list.items.filter((a) => a.status !== 'pending').slice(0, 5);
  if (!list.items.length) return null;
  return <Panel title={pending.length ? 'Waiting for your OK' : 'Recent requests'}><ul className="space-y-3">{pending.map((a) => <li key={a.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-raised p-3.5"><div className="min-w-0 max-w-[62ch]"><p className="break-words">{a.summary}</p><p className="text-[13px] text-muted">Asked {ago(a.createdAt as never)}</p></div><div className="flex gap-2">{([['Approve', 'primary', true], ['Decline', 'plain', false]] as const).map(([l, t, approve]) => <ActionButton key={l} tone={t} run={() => attempt(async () => { const r = await api<{ status: string; result: string | null }>('POST', `/agent/approvals/${a.id}`, { approve }); toast(r.status === 'failed' ? `Approved, but it did not work: ${r.result}` : approve ? 'Approved and done.' : 'Declined.', r.status === 'failed' ? 'bad' : 'ok'); })}>{l}</ActionButton>)}</div></li>)}
    {done.map((a) => <li key={a.id} className="flex items-center justify-between gap-3 px-1 text-[14px]"><span className="min-w-0 truncate text-muted">{a.summary}</span><Badge tone={a.status === 'approved' ? 'ok' : a.status === 'failed' ? 'bad' : 'none'}>{a.status === 'approved' ? 'Approved' : a.status === 'failed' ? 'Did not work' : 'Declined'}</Badge></li>)}</ul></Panel>;
}
function Rules() {
  const mine = useMine(), { data, loading } = useDoc<AgentRules>(mine('agentRules/current')), [r, setR] = useState<AgentRules | null>(null), [avoid, setAvoid] = useState('');
  useEffect(() => { if (loading || r) return; const { gates, maxQuoteTotal, avoidCompanies, instructions } = data ?? DEFAULT_RULES; setR({ gates, maxQuoteTotal, avoidCompanies, instructions }); setAvoid(avoidCompanies.join(', ')); }, [loading, data]);
  if (!r) return <Panel title="Rules"><Loading /></Panel>;
  return <Panel title="Rules" action={<ActionButton tone="primary" run={() => attempt(() => api('PUT', '/agent/rules', { ...r, avoidCompanies: avoid.split(',').map((x) => x.trim()).filter(Boolean) }), 'Rules saved. They apply to your agent\'s next action.')}>Save rules</ActionButton>}>
    <div className="space-y-2.5">{(Object.keys(GATES) as Gate[]).map((g) => <fieldset key={g} className="flex flex-wrap items-center justify-between gap-2"><legend className="sr-only">{GATES[g]}</legend><span aria-hidden>{GATES[g]}</span><div className="grid grid-cols-3 rounded-[10px] bg-bg p-1 text-[13.5px]">{([['allow', 'Allow'], ['ask', 'Ask me'], ['never', 'Never']] as const).map(([v, l]) => <label key={v} className={`cursor-pointer rounded-lg px-3 py-1.5 text-center has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-orange ${r.gates[g] === v ? 'bg-raised font-semibold text-text' : 'text-muted'}`}><input type="radio" className="sr-only" name={g} checked={r.gates[g] === v} onChange={() => setR({ ...r, gates: { ...r.gates, [g]: v } })} />{l}</label>)}</div></fieldset>)}</div>
    <div className="mt-5 space-y-4 border-t border-line pt-5"><div className="grid gap-4 sm:grid-cols-2"><Field label="Highest quotation to accept, in dollars"><input className="field" type="number" min={1} inputMode="numeric" placeholder="No limit" value={r.maxQuoteTotal ?? ''} onChange={(e) => setR({ ...r, maxQuoteTotal: e.target.value ? Number(e.target.value) : null })} /></Field><Field label="Companies to avoid"><input className="field" placeholder="Separate with commas" value={avoid} onChange={(e) => setAvoid(e.target.value)} /></Field></div>
      <Field label="Other instructions" hint="Your agent reads these every time it connects. Unlike the settings above, the server cannot enforce them."><textarea className="field" rows={4} maxLength={2000} placeholder="For example: always ask about installation and spare parts." value={r.instructions} onChange={(e) => setR({ ...r, instructions: e.target.value })} /></Field></div>
  </Panel>;
}
function Connections() {
  const url = useStore((s) => s.session!.mcpUrl), [keys, setKeys] = useState<Key[] | null>(null), [label, setLabel] = useState(''), [readOnly, setReadOnly] = useState(false), [fresh, setFresh] = useState('');
  const load = () => api<{ keys: Key[] }>('GET', '/agent/keys').then((r) => setKeys(r.keys), () => setKeys([]));
  useEffect(() => { void load(); }, []);
  const copy = (t: string) => attempt(() => navigator.clipboard.writeText(t), 'Copied.');
  return <Panel title="Connect an AI agent"><p className="text-muted">Works with any AI agent that supports MCP servers with a header key.</p>
    <p className="mt-3 flex items-center gap-2"><code className="min-w-0 flex-1 truncate rounded-lg bg-bg px-3 py-2 text-[13.5px]">{url}</code><Button aria-label="Copy address" onClick={() => copy(url)}><Copy size={16} /></Button></p>
    {fresh && <div className="mt-3 rounded-xl border border-green/50 bg-green/8 p-3.5"><p className="font-medium">Copy this key now. It is not shown again.</p><p className="mt-2 flex items-center gap-2"><code className="min-w-0 flex-1 truncate rounded-lg bg-bg px-3 py-2 text-[13.5px]">{fresh}</code><Button aria-label="Copy key" onClick={() => copy(fresh)}><Copy size={16} /></Button></p><p className="mt-2 text-[13px] text-muted">Send it as the header Authorization: Bearer, followed by the key.</p></div>}
    <form className="mt-4 space-y-3" onSubmit={async (e) => { e.preventDefault(); await attempt(async () => { const r = await api<{ key: string }>('POST', '/agent/keys', { label: label.trim(), ...(readOnly ? { scopes: ['documents:read'] } : {}) }); setFresh(r.key); setLabel(''); await load(); }); }}><Field label="Name this connection"><input className="field" required maxLength={40} placeholder="Laptop agent" value={label} onChange={(e) => setLabel(e.target.value)} /></Field><label className="flex items-center gap-2.5 text-[14px]"><input type="checkbox" className="size-4 accent-orange" checked={readOnly} onChange={(e) => setReadOnly(e.target.checked)} />Only let it read my documents</label><Button type="submit" disabled={!label.trim()}>Create key</Button></form>
    {keys && keys.length > 0 && <ul className="mt-4 border-t border-line pt-3">{keys.map((k) => <li key={k.keyId} className="flex items-center justify-between gap-3 py-1.5"><div className="min-w-0"><p className="truncate">{k.label}</p><p className="text-[13px] text-muted">{k.scopes.length === 1 ? 'Read only. ' : ''}{k.lastUsedAt ? `Last used ${new Date(k.lastUsedAt).toLocaleString()}` : 'Never used'}</p></div><ActionButton tone="danger" run={() => attempt(async () => { await api('DELETE', `/agent/keys/${k.keyId}`); await load(); }, 'Key revoked.')}>Revoke</ActionButton></li>)}</ul>}
  </Panel>;
}
function Card() {
  const mine = useMine(), { data, loading } = useDoc<ContactDetails>(mine('private/contactDetails')), [d, setD] = useState<ContactDetails | null>(null);
  useEffect(() => { if (!loading && !d) setD({ email: data?.email ?? '', phone: data?.phone ?? '', website: data?.website ?? '', jobTitle: data?.jobTitle ?? '' }); }, [loading, data]);
  if (!d) return <Panel title="My contact card"><Loading /></Panel>;
  return <Panel title="My contact card"><p className="mb-4 text-muted">Shared only when you and someone else both agree to swap.</p><div className="space-y-3">{([['jobTitle', 'Role', 'text'], ['email', 'Email', 'email'], ['phone', 'Phone', 'tel'], ['website', 'Website', 'url']] as const).map(([k, l, t]) => <Field key={k} label={l}><input className="field" type={t} value={d[k]} placeholder={k === 'website' ? 'https://' : undefined} onChange={(e) => setD({ ...d, [k]: e.target.value })} /></Field>)}</div><ActionButton className="mt-4" run={() => attempt(() => api('PUT', '/profile/contact', d), 'Contact card saved.')}>Save card</ActionButton></Panel>;
}
