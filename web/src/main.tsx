import { onIdTokenChanged } from 'firebase/auth';
import { doc, onSnapshot } from 'firebase/firestore';
import { StrictMode, Suspense, lazy, useEffect } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import type { UserProfile } from '../../shared/src/types';
import { api } from './lib/api';
import { watchExhibition } from './lib/data';
import { auth, db } from './lib/firebase';
import { startLive, stopLive } from './lib/live';
import { set, useStore, type Session } from './lib/store';
import { AuthPage } from './pages/Auth';
import './styles.css';
import { Button, Loading, Toasts } from './ui/kit';
import { Shell, logout } from './ui/Shell';

const World = lazy(() => import('./pages/World')), Documents = lazy(() => import('./pages/Documents')), Missions = lazy(() => import('./pages/Missions')), People = lazy(() => import('./pages/People'));
const Calendar = lazy(() => import('./pages/Calendar')), Talks = lazy(() => import('./pages/Talks')), Booth = lazy(() => import('./pages/Booth')), Agent = lazy(() => import('./pages/Agent')), Organizer = lazy(() => import('./pages/Organizer')), Settings = lazy(() => import('./pages/Settings'));

function useAccount() {
  const uid = useStore((s) => (s.signingUp ? undefined : s.user?.uid));
  useEffect(() => onIdTokenChanged(auth, (user) => set({ user })), []);
  useEffect(() => {
    if (!uid) { set({ profile: null, session: null }); return; }
    let stop: (() => void)[] = [], dead = false;
    void (async () => {
      try {
        const s = await api<Omit<Session, 'clockOffset'> & { serverTime: number }>('POST', '/session');
        if (dead) return;
        set({ session: { ...s, clockOffset: s.serverTime - Date.now() }, accountError: null });
        stop = [onSnapshot(doc(db, 'users', uid), (d) => set({ profile: (d.data({ serverTimestamps: 'estimate' }) as UserProfile) ?? null })), watchExhibition(), stopLive];
        startLive();
      } catch (e) { set({ accountError: (e as Error).message }); }
    })();
    return () => { dead = true; stop.forEach((f) => f()); };
  }, [uid]);
}
function App() {
  useAccount();
  const user = useStore((s) => s.user), ready = useStore((s) => !!s.profile && !!s.session), error = useStore((s) => s.accountError);
  if (user === undefined) return <div className="grid h-dvh place-items-center"><Loading /></div>;
  if (!user) return <AuthPage />;
  if (!ready) return <div className="grid h-dvh place-items-center p-6 text-center">{error ? <div><p role="alert">{error}</p><div className="mt-4 flex justify-center gap-2"><Button tone="primary" onClick={() => location.reload()}>Try again</Button><Button onClick={logout}>Sign out</Button></div></div> : <Loading />}</div>;
  return <Suspense fallback={<div className="grid h-dvh place-items-center"><Loading /></div>}><Routes><Route element={<Shell />}>
    <Route index element={<World />} /><Route path="missions" element={<Missions />} /><Route path="documents" element={<Documents />} /><Route path="people" element={<People />} /><Route path="people/:id" element={<People />} />
    <Route path="calendar" element={<Calendar />} /><Route path="talks" element={<Talks />} /><Route path="booth" element={<Booth />} /><Route path="agent" element={<Agent />} /><Route path="organizer" element={<Organizer />} /><Route path="settings" element={<Settings />} />
    <Route path="*" element={<Navigate to="/" replace />} />
  </Route></Routes></Suspense>;
}
createRoot(document.getElementById('root')!).render(<StrictMode><BrowserRouter><App /><Toasts /></BrowserRouter></StrictMode>);
