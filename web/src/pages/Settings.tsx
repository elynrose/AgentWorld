import { doc, updateDoc } from 'firebase/firestore';
import { useState } from 'react';
import { CHARACTERS } from '../../../shared/src/world';
import { api } from '../lib/api';
import { db } from '../lib/firebase';
import { attempt, useStore } from '../lib/store';
import { ActionButton, Field, Page, Panel } from '../ui/kit';
import { logout } from '../ui/Shell';

export default function Settings() {
  const user = useStore((s) => s.user)!, profile = useStore((s) => s.profile)!, prefs = profile.preferences as Record<string, unknown>;
  const [name, setName] = useState(profile.displayName), [character, setCharacter] = useState(profile.characterId), [company, setCompany] = useState(String(prefs.company ?? '')), [bio, setBio] = useState(String(prefs.bio ?? '')), [visible, setVisible] = useState(prefs.visible !== false);
  const save = () => attempt(async () => { await updateDoc(doc(db, 'users', user.uid), { displayName: name.trim(), characterId: character, preferences: { ...prefs, company: company.trim(), bio: bio.trim(), visible } }); await api('POST', '/profile/refresh'); }, 'Profile saved.');
  return <Page title="Settings"><div className="grid gap-5 lg:grid-cols-[1.4fr_1fr]">
    <Panel title="How others see you" action={<ActionButton tone="primary" run={save} disabled={!name.trim()}>Save</ActionButton>}><div className="space-y-4">
      <Field label="Display name"><input className="field" maxLength={60} value={name} onChange={(e) => setName(e.target.value)} /></Field>
      <fieldset><legend className="mb-1.5 text-[14px] text-muted">Character</legend><div className="grid grid-cols-3 gap-2 sm:grid-cols-6">{CHARACTERS.map((c) => <button key={c.id} type="button" aria-pressed={character === c.id} onClick={() => setCharacter(c.id)} className={`rounded-xl border p-2 text-[13px] ${character === c.id ? 'border-orange bg-orange/10' : 'border-line hover:border-[#48505f]'}`}><Swatch c={c} />{c.name}</button>)}</div></fieldset>
      <Field label="Company"><input className="field" maxLength={60} value={company} onChange={(e) => setCompany(e.target.value)} /></Field>
      <Field label="Short introduction"><textarea className="field" rows={3} maxLength={240} value={bio} onChange={(e) => setBio(e.target.value)} /></Field>
      <label className="flex items-start gap-3"><input type="checkbox" className="mt-1 size-4 accent-orange" checked={visible} onChange={(e) => setVisible(e.target.checked)} /><span>Show me on the floor<span className="block text-[13px] text-muted">When off, other people cannot see your agent.</span></span></label>
    </div></Panel>
    <Panel title="Account"><dl className="space-y-3"><div><dt className="text-[13px] text-muted">Email</dt><dd className="break-all">{user.email}</dd></div><div><dt className="text-[13px] text-muted">Member since</dt><dd>{profile.createdAt.toDate().toLocaleDateString()}</dd></div></dl><ActionButton className="mt-5" run={logout}>Sign out</ActionButton></Panel>
  </div></Page>;
}
export const Swatch = ({ c }: { c: (typeof CHARACTERS)[number] }) => <svg viewBox="0 0 40 44" className="mx-auto mb-1 h-14" aria-hidden><path d="M6 44c0-11 6-15 14-15s14 4 14 15z" fill={c.sleeve} /><path d="M12 44V31c2-2 14-2 16 0v13z" fill={c.top} /><path d="M17 24h6v7a3 3 0 0 1-6 0z" fill={c.skin} /><ellipse cx="20" cy="17" rx="8" ry="10" fill={c.skin} /><path d="M11 17C9 5 15 3 20 3s11 2 9 14c-1-5-3-7-9-7s-8 2-9 7z" fill={c.hair} /></svg>;
