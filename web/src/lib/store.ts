import type { User } from 'firebase/auth';
import { create } from 'zustand';
import { DEFAULT_EXHIBITION, type BoothDesign, type Exhibition } from '../../../shared/src/exhibition';
import type { AttendeePresence, UserProfile, Vec2 } from '../../../shared/src/types';
import { START } from '../../../shared/src/world';

export interface Walk { points: Vec2[]; startedAt: number; durationMs: number }
export interface OnFloor { p: AttendeePresence; walk: Walk | null; position: Vec2 }
export interface PublicBooth { design: BoothDesign; holderAgentId: string; materials: { title: string; kind: string }[] }
export interface Session { organizer: boolean; emailVerified: boolean; tts: 'browser' | 'google'; mcpUrl: string; clockOffset: number }
export type Selection = { kind: 'booth' | 'person' | 'hall'; id: string } | null;
interface State {
  user: User | null | undefined; profile: UserProfile | null; session: Session | null; accountError: string | null;
  /** True while sign-up is still saving the name, so the profile is not created without it. */
  signingUp: boolean;
  live: 'connecting' | 'online' | 'offline';
  exhibition: Exhibition & { id: string }; booths: Record<string, PublicBooth>;
  position: Vec2; walk: Walk | null; placeId: string | null; destination: string | null; status: string;
  others: Record<string, OnFloor>;
  speech: { boothId: string; speaker: 'agent' | 'rep'; name: string; text: string } | null;
  log: { at: number; text: string }[]; toasts: { id: number; text: string; tone: 'ok' | 'bad' | 'info' }[];
  camera: 'overview' | 'follow'; tracking: boolean; selection: Selection; attending: string | null;
}
export const useStore = create<State>()(() => ({
  user: undefined, profile: null, session: null, accountError: null, signingUp: false, live: 'connecting',
  exhibition: { id: '', ...DEFAULT_EXHIBITION }, booths: {},
  position: START.position, walk: null, placeId: START.id, destination: null, status: 'Waiting for a mission', others: {},
  speech: null, log: [], toasts: [], camera: 'overview', tracking: true, selection: null, attending: null,
}));
export const set = useStore.setState;
export const get = useStore.getState;

let toastId = 0;
export function toast(text: string, tone: 'ok' | 'bad' | 'info' = 'ok') {
  const id = ++toastId;
  set((s) => ({ toasts: [...s.toasts.slice(-2), { id, text, tone }] }));
  setTimeout(() => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })), tone === 'bad' ? 7000 : 4200);
}
export const addLog = (text: string) => set((s) => ({ log: [...s.log.slice(-19), { at: Date.now(), text }], status: text }));
/** Runs an action, reports failure in plain words, and returns whether it worked. */
export async function attempt(work: () => Promise<unknown>, done?: string): Promise<boolean> {
  try { await work(); if (done) toast(done); return true; } catch (e) { toast((e as Error).message || 'Something went wrong. Try again.', 'bad'); return false; }
}
