import { collection, doc, getDocs, limit, onSnapshot, orderBy, query, startAfter, where, type QueryConstraint, type QueryDocumentSnapshot } from 'firebase/firestore';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { Exhibition } from '../../../shared/src/exhibition';
import { db } from './firebase';
import { set, useStore, type PublicBooth } from './store';

export type WithId<T> = T & { id: string };
export interface ListQuery { path: string | null; order: string; dir?: 'asc' | 'desc'; filters?: [string, '==' | 'array-contains' | '>=', unknown][]; size?: number }

/** One live page, then older pages on request. Never reads a whole collection. */
export function useList<T>({ path, order, dir = 'desc', filters = [], size = 24 }: ListQuery) {
  const key = JSON.stringify([path, order, dir, filters.map((f) => [f[0], f[1], f[2] instanceof Date ? f[2].getTime() : f[2]]), size]);
  const [state, setState] = useState<{ key: string; first: WithId<T>[]; older: WithId<T>[]; loading: boolean; error: string | null; more: boolean }>({ key, first: [], older: [], loading: true, error: null, more: false });
  const last = useRef<QueryDocumentSnapshot | null>(null), constraints = useRef<QueryConstraint[]>([]);
  constraints.current = [...filters.map((f) => where(...f)), orderBy(order, dir)];
  useEffect(() => {
    if (!path) return;
    setState({ key, first: [], older: [], loading: true, error: null, more: false });
    let paged = false;
    return onSnapshot(query(collection(db, path), ...constraints.current, limit(size)), (s) => {
      if (!paged) last.current = s.docs.at(-1) ?? null;
      setState((p) => { paged = p.older.length > 0; return { ...p, first: s.docs.map((d) => ({ id: d.id, ...(d.data({ serverTimestamps: 'estimate' }) as T) })), loading: false, error: null, more: paged ? p.more : s.size === size }; });
    }, (e) => { console.error(e); setState((p) => ({ ...p, loading: false, error: 'This list could not be loaded. Reload the page to try again.' })); });
  }, [key]);
  const loadMore = useCallback(async () => {
    if (!path || !last.current) return;
    const s = await getDocs(query(collection(db, path), ...constraints.current, startAfter(last.current), limit(size)));
    last.current = s.docs.at(-1) ?? last.current;
    setState((p) => ({ ...p, older: [...p.older, ...s.docs.map((d) => ({ id: d.id, ...(d.data() as T) }))], more: s.size === size }));
  }, [key]);
  const seen = new Set(state.first.map((x) => x.id));
  return { items: state.key === key ? [...state.first, ...state.older.filter((x) => !seen.has(x.id))] : [], loading: state.loading || state.key !== key, error: state.error, more: state.more, loadMore };
}
export function useDoc<T>(path: string | null) {
  const [s, setS] = useState<{ path: string | null; data: WithId<T> | null; loading: boolean }>({ path, data: null, loading: true });
  useEffect(() => {
    if (!path) return;
    setS({ path, data: null, loading: true });
    return onSnapshot(doc(db, path), (d) => setS({ path, data: d.exists() ? { id: d.id, ...(d.data({ serverTimestamps: 'estimate' }) as T) } : null, loading: false }), (e) => { console.error(e); setS({ path, data: null, loading: false }); });
  }, [path]);
  return s.path === path ? s : { path, data: null, loading: true };
}
export const useMine = () => { const uid = useStore((s) => s.user?.uid); return (p: string) => (uid ? `users/${uid}/${p}` : null); };

/** Keeps the current exhibition and its booths in the store, so a theme or booth change shows up at once. */
export function watchExhibition(): () => void {
  let inner: (() => void)[] = [];
  const outer = onSnapshot(doc(db, 'settings/exhibition'), (p) => {
    inner.forEach((f) => f());
    const id = p.get('activeId') as string | undefined;
    if (!id) { inner = []; return; }
    inner = [
      onSnapshot(doc(db, 'exhibitions', id), (d) => { if (d.exists()) set({ exhibition: { id, ...(d.data() as Exhibition) } }); }),
      onSnapshot(collection(db, 'exhibitions', id, 'booths'), (s) => set({ booths: Object.fromEntries(s.docs.map((d) => [d.id, d.data() as PublicBooth])) })),
    ];
  }, (e) => console.error(e));
  return () => { outer(); inner.forEach((f) => f()); };
}
