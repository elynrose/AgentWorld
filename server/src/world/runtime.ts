import { setTimeout as sleep } from 'node:timers/promises';
import type { AttendeeCard, AttendeePresence, LiveEvent, Vec2 } from '../../../shared/src/types';
import { START, findPath, getPlace, pathLength, pointAlong } from '../../../shared/src/world';
import { logActivity } from '../activity';
import { config } from '../config';
import { conflict, notFound } from '../errors';
import { col, userRef } from '../firebase';
import { broadcast, isConnected, onFloorEvent, publish } from '../realtime';

/** Where each agent is and what it has done at each booth. Saved to Firestore at every stop, so it survives restarts. */
export interface Deal { round: number; discountPct: number; items: { sku: string; qty: number }[]; agreedAt: number }
interface Live {
  uid: string; agentId: string; card: AttendeeCard; visible: boolean; position: Vec2; placeId: string | null;
  walk: { points: Vec2[]; startedAt: number; durationMs: number } | null;
  talked: Set<string>; deals: Record<string, Deal>; activeAt: number;
}
/** Metres per second: a brisk walk, so people move the way people do. */
const WALK_SPEED = 2.4;
const live = new Map<string, Live>();
const loading = new Map<string, Promise<Live>>();

export function getLive(uid: string): Promise<Live> {
  const cur = live.get(uid);
  if (cur) return Promise.resolve(cur);
  let p = loading.get(uid);
  if (!p) { p = load(uid).finally(() => loading.delete(uid)); loading.set(uid, p); }
  return p;
}
async function load(uid: string): Promise<Live> {
  const user = await userRef(uid).get();
  if (!user.exists) throw notFound('Your account');
  const agent = await col(uid, 'agents').doc(user.get('agentId')).get(), r = agent.get('runtime');
  const place = getPlace(r?.placeId ?? START.id) ?? START;
  const l: Live = {
    uid, agentId: agent.id, card: await buildCard(uid), visible: user.get('preferences')?.visible !== false,
    position: place.position, placeId: place.id, walk: null, talked: new Set(r?.talked ?? []), deals: r?.deals ?? {}, activeAt: Date.now(),
  };
  live.set(uid, l);
  return l;
}
async function buildCard(uid: string): Promise<AttendeeCard> {
  const [u, booths] = await Promise.all([userRef(uid).get(), col(uid, 'booths').limit(1).get()]);
  const p = (u.get('preferences') ?? {}) as Record<string, unknown>;
  const str = (v: unknown, n: number) => (typeof v === 'string' ? v.slice(0, n) : '');
  return { agentId: u.get('agentId'), name: u.get('displayName'), characterId: u.get('characterId'), company: str(p.company, 60), bio: str(p.bio, 240), role: p.speaker === true ? 'speaker' : booths.empty ? 'attendee' : 'exhibitor' };
}
/** Call after a profile, booth or talk change so everyone sees the new card. */
export async function refreshCard(uid: string): Promise<void> {
  const l = await getLive(uid), wasVisible = l.visible;
  l.card = await buildCard(uid);
  l.visible = (await userRef(uid).get()).get('preferences')?.visible !== false;
  if (wasVisible && !l.visible) broadcast({ type: 'left', agentId: l.agentId }); else announce(l);
}
const persist = (l: Live) => col(l.uid, 'agents').doc(l.agentId).update({ runtime: { placeId: l.placeId, talked: [...l.talked].slice(-200), deals: l.deals } });
export const saveLive = persist;

export function positionOf(l: Live): Vec2 {
  if (!l.walk) return l.position;
  return pointAlong(l.walk.points, pathLength(l.walk.points) * Math.min(1, (Date.now() - l.walk.startedAt) / l.walk.durationMs)).position;
}
const toPresence = (l: Live): AttendeePresence => ({
  card: l.card, position: positionOf(l), placeId: l.placeId,
  path: l.walk ? { points: l.walk.points, elapsedMs: Date.now() - l.walk.startedAt, durationMs: l.walk.durationMs } : null,
});

// ---------- Presence: every instance keeps the full floor by listening to the same broadcasts ----------
const floor = new Map<string, { p: AttendeePresence; seenAt: number }>();
onFloorEvent((e: LiveEvent) => {
  if (e.type === 'presence') floor.set(e.attendee.card.agentId, { p: e.attendee, seenAt: Date.now() });
  if (e.type === 'left') floor.delete(e.agentId);
});
const announce = (l: Live) => { l.activeAt = Date.now(); if (l.visible) broadcast({ type: 'presence', attendee: toPresence(l) }); };
export const touch = async (uid: string) => { const l = await getLive(uid); if (Date.now() - l.activeAt > 10_000 || !floor.has(l.agentId)) announce(l); };
setInterval(() => {
  for (const l of live.values()) if (isConnected(l.uid)) announce(l);
  for (const [id, f] of floor) if (Date.now() - f.seenAt > 70_000) { floor.delete(id); broadcast({ type: 'left', agentId: id }); }
}, 25_000).unref();

export const joinFloor = async (uid: string): Promise<LiveEvent> => {
  const l = await getLive(uid);
  announce(l);
  return { type: 'ready', serverTime: Date.now(), me: toPresence(l), others: attendeesNear(l, Infinity).slice(0, 200) };
};
export const leaveFloor = (uid: string) => {
  const l = live.get(uid);
  if (l && !l.walk && Date.now() - l.activeAt > 1000) { floor.delete(l.agentId); broadcast({ type: 'left', agentId: l.agentId }); }
};
const at = (f: { p: AttendeePresence; seenAt: number }): Vec2 => (f.p.path
  ? pointAlong(f.p.path.points, pathLength(f.p.path.points) * Math.min(1, (f.p.path.elapsedMs + Date.now() - f.seenAt) / f.p.path.durationMs)).position : f.p.position);
export const TALK_RANGE = 8;
export function attendeesNear(l: Live, range = TALK_RANGE): AttendeePresence[] {
  const [x, z] = positionOf(l);
  return [...floor.values()].filter((f) => f.p.card.agentId !== l.agentId).map((f) => ({ f, d: Math.hypot(at(f)[0] - x, at(f)[1] - z) }))
    .filter((r) => r.d <= range).sort((a, b) => a.d - b.d).map((r) => ({ ...r.f.p, position: at(r.f), path: r.f.p.path && { ...r.f.p.path, elapsedMs: r.f.p.path.elapsedMs + Date.now() - r.f.seenAt } }));
}

/** Resolves on arrival. The browser animates the same path from the "path" event. */
export async function navigate(uid: string, placeId: string, missionId: string | null = null) {
  const l = await getLive(uid), place = getPlace(placeId);
  if (!place) throw notFound('That place');
  if (l.walk) throw conflict('Your agent is already walking somewhere. Wait until it arrives.', 'already_walking');
  if (l.placeId === placeId) return { placeId, name: place.name, distanceMetres: 0 };
  const points = findPath(l.position, place.position);
  if (!points) throw conflict('There is no walkable route to that place.', 'no_route');
  const length = pathLength(points), durationMs = Math.max(50, (length / (WALK_SPEED * config.WORLD_SPEED)) * 1000);
  l.walk = { points, startedAt: Date.now(), durationMs };
  l.placeId = null;
  announce(l);
  publish(uid, { type: 'path', points, elapsedMs: 0, durationMs, destination: placeId, destinationName: place.name });
  try { await sleep(durationMs); } finally { l.walk = null; l.position = place.position; l.placeId = placeId; }
  announce(l);
  publish(uid, { type: 'arrived', position: place.position, placeId, name: place.name });
  await Promise.all([persist(l), logActivity(uid, { activityType: 'navigation', description: `Walked to ${place.name}`, location: place.name, missionId, result: `${Math.round(length)} m` })]);
  return { placeId, name: place.name, distanceMetres: Math.round(length) };
}
