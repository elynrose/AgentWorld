import { GoogleAuthProvider, createUserWithEmailAndPassword, sendEmailVerification, sendPasswordResetEmail, signInWithEmailAndPassword, signInWithPopup, updateProfile } from 'firebase/auth';
import { useState, type FormEvent } from 'react';
import { api } from '../lib/api';
import { auth, usingEmulators } from '../lib/firebase';
import { attempt, set, toast, useStore, type Session } from '../lib/store';
import { ActionButton, Button, ErrorNote, Field } from '../ui/kit';

const MESSAGES: Record<string, string> = {
  'auth/invalid-credential': 'That email and password do not match.', 'auth/user-not-found': 'That email and password do not match.', 'auth/wrong-password': 'That email and password do not match.',
  'auth/email-already-in-use': 'An account already uses that email. Sign in instead.', 'auth/weak-password': 'Use at least 8 characters for your password.', 'auth/invalid-email': 'Enter a full email address.',
  'auth/too-many-requests': 'Too many attempts. Wait a few minutes, or reset your password.', 'auth/network-request-failed': 'The sign-in service could not be reached. Check your connection.', 'auth/popup-blocked': 'Your browser blocked the Google window. Allow pop-ups for this site and try again.', 'auth/user-disabled': 'This account has been disabled.',
};
type Mode = 'in' | 'up' | 'reset';
const TITLES: Record<Mode, string> = { in: 'Sign in', up: 'Create your account', reset: 'Reset your password' };

export function AuthPage() {
  const [mode, setMode] = useState<Mode>('in'), [name, setName] = useState(''), [email, setEmail] = useState(''), [password, setPassword] = useState(''), [error, setError] = useState(''), [note, setNote] = useState(''), [busy, setBusy] = useState(false);
  const run = async (work: () => Promise<unknown>) => {
    setBusy(true); setError(''); setNote('');
    try { await work(); } catch (e) { const code = (e as { code?: string }).code ?? ''; if (!/popup-closed|cancelled-popup/.test(code)) setError(MESSAGES[code] ?? 'That did not work. Try again.'); } finally { setBusy(false); }
  };
  const submit = (e: FormEvent) => {
    e.preventDefault();
    void run(async () => {
      if (mode === 'in') await signInWithEmailAndPassword(auth, email, password);
      else if (mode === 'reset') { await sendPasswordResetEmail(auth, email).catch((x) => { if (x.code !== 'auth/user-not-found') throw x; }); setNote('If that address has an account, a reset link is on its way.'); }
      else {
        if (password.length < 8) throw { code: 'auth/weak-password' };
        set({ signingUp: true });
        try {
          const { user } = await createUserWithEmailAndPassword(auth, email, password);
          await updateProfile(user, { displayName: name.trim() });
          await user.getIdToken(true);
          await sendEmailVerification(user).catch(() => {});
        } finally { set({ signingUp: false }); }
      }
    });
  };
  const go = (m: Mode) => { setMode(m); setError(''); setNote(''); };
  return <div className="grid min-h-dvh lg:grid-cols-[1.15fr_1fr]">
    <div className="relative hidden overflow-hidden bg-[#101a3f] lg:block"><img src="/floor.jpg" alt="" className="absolute inset-0 size-full object-cover" /><div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 to-transparent p-10 pt-32"><p className="max-w-[18ch] font-display text-[40px] font-extrabold leading-[1.08]">Send an agent to work the show floor</p><p className="mt-3 max-w-[44ch] text-white/85">It meets suppliers, negotiates and brings every catalogue back to your library.</p></div></div>
    <div className="grid place-items-center px-5 py-10"><div className="w-full max-w-[380px]">
      <p className="mb-8 font-display text-[20px] font-extrabold">AgentWorld</p>
      <h1 className="mb-5 text-[28px] font-bold">{TITLES[mode]}</h1>
      <form onSubmit={submit} className="space-y-4">
        {mode === 'up' && <Field label="Your name"><input className="field" required maxLength={60} autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} /></Field>}
        <Field label="Email"><input className="field" type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} /></Field>
        {mode !== 'reset' && <Field label="Password" hint={mode === 'up' ? 'At least 8 characters.' : undefined}><input className="field" type="password" required autoComplete={mode === 'up' ? 'new-password' : 'current-password'} value={password} onChange={(e) => setPassword(e.target.value)} /></Field>}
        {error && <ErrorNote>{error}</ErrorNote>}{note && <p role="status" className="text-green">{note}</p>}
        <Button type="submit" tone="primary" busy={busy} className="w-full">{mode === 'in' ? 'Sign in' : mode === 'up' ? 'Create account' : 'Send reset link'}</Button>
      </form>
      {mode !== 'reset' && <Button className="mt-3 w-full" busy={busy} onClick={() => run(() => signInWithPopup(auth, new GoogleAuthProvider()))}>Continue with Google</Button>}
      <div className="mt-6 flex flex-wrap justify-between gap-2 text-[14px]">
        {mode === 'in' ? <><button type="button" className="text-orange" onClick={() => go('up')}>Create an account</button><button type="button" className="text-muted hover:text-text" onClick={() => go('reset')}>Forgot password?</button></> : <button type="button" className="text-orange" onClick={() => go('in')}>Back to sign in</button>}
      </div>
      {usingEmulators && <p className="mt-8 border-t border-line pt-4 text-[13px] text-muted">Running on local emulators. Verification and reset links appear in the terminal running Firebase.</p>}
    </div></div>
  </div>;
}
export function VerifyBanner() {
  const verified = useStore((s) => s.session?.emailVerified), user = useStore((s) => s.user);
  if (verified !== false || !user) return null;
  return <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-amber/40 bg-amber/10 px-4 py-2.5 text-[14px] sm:px-7"><p>Verify {user.email} to start missions, upload files and connect an agent.</p>
    <ActionButton run={() => attempt(() => sendEmailVerification(user), 'Verification email sent.')}>Send again</ActionButton>
    <ActionButton run={() => attempt(async () => { await user.reload(); await user.getIdToken(true); const s = await api<Session>('POST', '/session'); set((p) => ({ session: p.session && { ...p.session, emailVerified: s.emailVerified } })); if (!s.emailVerified) toast('Not verified yet. Open the link in your email first.', 'info'); })}>I have verified</ActionButton></div>;
}
