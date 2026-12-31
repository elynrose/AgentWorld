import { FieldValue, Timestamp } from 'firebase-admin/firestore';
import {
  DEFAULT_EXHIBITION, SLOT_MINUTES, STAGES, STARTER_DESIGN, readableDesign, speakingMs, talkEnd, talkStatus,
  type BoothDesign, type Exhibition, type SessionLine, type StageId, type TalkSession,
} from '../../../shared/src/exhibition';
import { BOOTHS, boothLocation, type Booth } from '../../../shared/src/world';
import { logActivity } from '../activity';
import type { UserPrincipal } from '../auth/principal';
import { AppError, conflict, invalid, notFound, safeId } from '../errors';
import { col, db, userRef } from '../firebase';
import { publish } from '../realtime';

export type ActiveExhibition = Exhibition & { id: string };
const pointer = db.doc('settings/exhibition');
const showRef = (id: string) => db.collection('exhibitions').doc(id);
let cache: { value: ActiveExhibition; at: number } | null = null;

export async function activeExhibition(): Promise<ActiveExhibition> {
  if (cache && Date.now() - cache.at < 5000) return cache.value;
  const id = await db.runTransaction(async (tx) => {
    const p = await tx.get(pointer);
    if (p.exists) return p.get('activeId') as string;
    const first = 'global-tech-expo-2027';
    tx.set(showRef(first), { ...DEFAULT_EXHIBITION, createdAt: FieldValue.serverTimestamp() });
    tx.set(pointer, { activeId: first });
    return first;
  });
  const s = (await showRef(id).get()).data() as Exhibition;
  cache = { value: { id, name: s.name, tagline: s.tagline, theme: s.theme, sponsors: s.sponsors }, at: Date.now() };
  return cache.value;
}
const requireOrganizer = (p: UserPrincipal) => { if (!p.organizer) throw new AppError(403, 'organizer_only', 'Only the event organizer can change the exhibition.'); };

export async function updateExhibition(p: UserPrincipal, input: Exhibition): Promise<void> {
  requireOrganizer(p);
  await showRef((await activeExhibition()).id).set({ ...input, updatedAt: FieldValue.serverTimestamp() }, { merge: true });
  cache = null;
}
/** Starts a fresh event with its own booths and talks. Earlier documents keep their original event. */
export async function openExhibition(p: UserPrincipal, input: Exhibition): Promise<string> {
  requireOrganizer(p);
  const ref = db.collection('exhibitions').doc();
  await db.batch().create(ref, { ...input, createdAt: FieldValue.serverTimestamp() }).set(pointer, { activeId: ref.id }).commit();
  cache = null;
  return ref.id;
}

// ---------- Booths ----------
export interface BoothLease { uid: string; agentId: string; eventId: string; boothId: string; materials: { documentId: string; title: string; kind: 'catalogue' | 'quotation' | 'brochure' }[] }
const leaseId = (eventId: string, boothId: string) => `${eventId}_${boothId}`;
const leaseRef = (eventId: string, boothId: string) => db.collection('boothLeases').doc(leaseId(eventId, boothId));

export function standard(boothId: string): Booth {
  const b = BOOTHS.find((x) => x.id === boothId);
  if (!b) throw notFound('That booth');
  return b;
}
export async function getLease(boothId: string): Promise<BoothLease | null> {
  return ((await leaseRef((await activeExhibition()).id, boothId).get()).data() as BoothLease) ?? null;
}
async function ownLease(uid: string, boothId: string): Promise<BoothLease> {
  standard(boothId);
  const lease = await getLease(boothId);
  if (!lease || lease.uid !== uid) throw new AppError(403, 'not_your_booth', 'Only the exhibitor who booked this booth can change it.');
  return lease;
}
export async function listOpenBooths() {
  const taken = await showRef((await activeExhibition()).id).collection('booths').get();
  const ids = new Set(taken.docs.map((d) => d.id));
  return BOOTHS.filter((b) => b.bookable && !ids.has(b.id)).map((b) => ({ boothId: b.id, location: boothLocation(b), sizeMetres: '6 x 5' }));
}
export async function bookBooth(uid: string, boothId: string, company?: string) {
  const booth = standard(boothId), show = await activeExhibition();
  if (!booth.bookable) throw conflict(`${boothLocation(booth)} belongs to ${booth.company}. Choose an open booth.`, 'booth_taken');
  const mine = col(uid, 'booths');
  await db.runTransaction(async (tx) => {
    const [lease, user, held] = await Promise.all([tx.get(leaseRef(show.id, boothId)), tx.get(userRef(uid)), tx.get(mine.where('eventId', '==', show.id).limit(5))]);
    if (lease.exists) throw conflict(lease.get('uid') === uid ? 'You already hold this booth.' : 'Someone else has just booked that booth. Choose another.', 'booth_taken');
    if (held.size >= 2) throw conflict('You can hold two booths per exhibition. Release one first.', 'booth_limit');
    const agentId = user.get('agentId') as string;
    const design: BoothDesign = { ...STARTER_DESIGN, company: (company?.trim() || (user.get('displayName') as string)).slice(0, 28) };
    tx.create(lease.ref, { uid, agentId, eventId: show.id, boothId, materials: [], bookedAt: FieldValue.serverTimestamp() });
    tx.create(showRef(show.id).collection('booths').doc(boothId), { design, holderAgentId: agentId, materials: [], updatedAt: FieldValue.serverTimestamp() });
    tx.create(mine.doc(leaseId(show.id, boothId)), { eventId: show.id, eventName: show.name, boothId, location: boothLocation(booth), bookedAt: FieldValue.serverTimestamp() });
  });
  await logActivity(uid, { activityType: 'booking', description: `Booked ${boothLocation(booth)}`, location: boothLocation(booth), missionId: null, result: 'confirmed' });
  return { boothId, location: boothLocation(booth) };
}
export async function designBooth(uid: string, boothId: string, input: BoothDesign) {
  const lease = await ownLease(uid, boothId);
  const { design, adjusted } = readableDesign(input);
  await showRef(lease.eventId).collection('booths').doc(boothId).update({ design, updatedAt: FieldValue.serverTimestamp() });
  await logActivity(uid, { activityType: 'booking', description: `Redesigned ${boothLocation(standard(boothId))}`, location: boothLocation(standard(boothId)), missionId: null, result: design.style });
  return { design, note: adjusted ? 'The lettering colour was too close to the wall colour, so it was changed to stay readable.' : null };
}
export async function getBoothDesign(boothId: string): Promise<{ design: BoothDesign; holderAgentId: string; materials: { title: string; kind: string }[] } | null> {
  return ((await showRef((await activeExhibition()).id).collection('booths').doc(safeId(boothId)).get()).data() as never) ?? null;
}
export async function releaseBooth(uid: string, boothId: string): Promise<void> {
  const lease = await ownLease(uid, boothId), id = leaseId(lease.eventId, boothId);
  await db.batch().delete(leaseRef(lease.eventId, boothId)).delete(showRef(lease.eventId).collection('booths').doc(boothId)).delete(col(uid, 'booths').doc(id)).commit();
}
export async function setMaterial(uid: string, boothId: string, m: BoothLease['materials'][number]) {
  const lease = await ownLease(uid, boothId);
  const materials = [...lease.materials.filter((x) => x.kind !== m.kind), m];
  await db.batch().update(leaseRef(lease.eventId, boothId), { materials })
    .update(showRef(lease.eventId).collection('booths').doc(boothId), { materials: materials.map(({ title, kind }) => ({ title, kind })) }).commit();
}

// ---------- Talks ----------
const talks = (eventId: string) => showRef(eventId).collection('sessions');
const ownerRef = (sessionId: string) => db.collection('sessionOwners').doc(safeId(sessionId, 'session ID'));
export type Talk = TalkSession & { id: string };

export function layOutLines(lines: string[], rate: number, from = 0): SessionLine[] {
  let at = from;
  return lines.map((text) => { const durationMs = speakingMs(text, rate), l = { text, offsetMs: at, durationMs }; at += durationMs; return l; });
}
export interface TalkInput { title: string; abstract: string; stageId: StageId; startsAt?: Date; durationMin: number; lines: string[]; voice?: Partial<TalkSession['voice']> }

export async function scheduleTalk(uid: string, input: TalkInput): Promise<Talk> {
  const show = await activeExhibition(), step = SLOT_MINUTES * 60_000;
  const start = Math.floor((input.startsAt?.getTime() ?? Date.now()) / step) * step;
  if (start + step <= Date.now()) throw invalid('Choose a start time in the future.');
  if (start > Date.now() + 90 * 86400_000) throw invalid('Talks can be scheduled up to 90 days ahead.');
  const voice = { lang: 'en-US', rate: 1, pitch: 1, ...input.voice };
  const lines = layOutLines(input.lines, voice.rate);
  if (talkEnd({ lines }) > input.durationMin * 60_000) throw invalid(`That script takes about ${Math.ceil(talkEnd({ lines }) / 60_000)} minutes to say. Shorten it or book a longer slot.`, 'too_long');
  const ref = talks(show.id).doc(), stage = STAGES.find((s) => s.id === input.stageId)!;
  await db.runTransaction(async (tx) => {
    // One document per 15-minute slot, so two talks can never hold the same stage at once.
    const slots = Array.from({ length: Math.ceil(input.durationMin / SLOT_MINUTES) }, (_, i) => showRef(show.id).collection('stageSlots').doc(`${stage.id}_${start + i * step}`));
    const [user, ...held] = await tx.getAll(userRef(uid), ...slots);
    if (held.some((h) => h!.exists)) throw conflict(`${stage.name} is already booked then. Choose another time or stage.`, 'stage_taken');
    slots.forEach((s) => tx.create(s, { sessionId: ref.id }));
    tx.create(ref, {
      title: input.title, abstract: input.abstract, speakerName: user!.get('displayName'), speakerAgentId: user!.get('agentId'), characterId: user!.get('characterId'),
      stageId: stage.id, stageName: stage.name, startsAt: Timestamp.fromMillis(start), durationMin: input.durationMin, status: 'scheduled', startedAt: null, lines, voice,
    });
    tx.create(col(uid, 'bookings').doc(`talk_${ref.id}`), {
      kind: 'talk', title: input.title, eventId: show.id, locationId: stage.id, locationName: stage.name, withName: null, company: null,
      appointmentTime: Timestamp.fromMillis(start), durationMin: input.durationMin, status: 'confirmed', details: input.abstract, createdAt: FieldValue.serverTimestamp(),
    });
    tx.create(ownerRef(ref.id), { uid, eventId: show.id, slots: slots.map((s) => s.id) });
  });
  await logActivity(uid, { activityType: 'booking', description: `Scheduled a talk: ${input.title}`, location: stage.name, missionId: null, result: new Date(start).toISOString() });
  return getTalk(ref.id);
}
export async function getTalk(sessionId: string): Promise<Talk> {
  const s = await talks((await activeExhibition()).id).doc(safeId(sessionId, 'session ID')).get();
  if (!s.exists) throw notFound('That talk');
  return { id: s.id, ...(s.data() as TalkSession) };
}
export async function listTalks(limit = 50): Promise<Talk[]> {
  const s = await talks((await activeExhibition()).id).where('startsAt', '>=', Timestamp.fromMillis(Date.now() - 4 * 3600_000)).orderBy('startsAt').limit(limit).get();
  return s.docs.map((d) => ({ id: d.id, ...(d.data() as TalkSession) }));
}
export async function ownTalk(uid: string, sessionId: string): Promise<Talk> {
  const o = await ownerRef(sessionId).get();
  if (!o.exists || o.get('uid') !== uid) throw new AppError(403, 'not_your_talk', 'Only the speaker can do that.');
  return getTalk(sessionId);
}
export async function startTalk(uid: string, sessionId: string): Promise<Talk> {
  const t = await ownTalk(uid, sessionId), now = Date.now();
  if (talkStatus(t, now) !== 'scheduled') throw conflict('This talk has already run or was cancelled.');
  if (now < t.startsAt.toMillis() - 10 * 60_000) throw conflict('You can start up to 10 minutes before the scheduled time.', 'too_early');
  await talks((await activeExhibition()).id).doc(t.id).update({ status: 'live', startedAt: FieldValue.serverTimestamp() });
  return getTalk(t.id);
}
export async function speakLive(uid: string, sessionId: string, text: string): Promise<SessionLine> {
  await ownTalk(uid, sessionId);
  const ref = talks((await activeExhibition()).id).doc(sessionId);
  return db.runTransaction(async (tx) => {
    const t = (await tx.get(ref)).data() as TalkSession, now = Date.now();
    if (talkStatus(t, now) !== 'live') throw conflict('This talk is not live.');
    if (t.lines.length >= 80) throw conflict('This talk has reached its line limit.');
    const [line] = layOutLines([text], t.voice.rate, Math.max(talkEnd(t), now - t.startedAt!.toMillis() + 400));
    tx.update(ref, { lines: [...t.lines, line!] });
    return line!;
  });
}
export async function endTalk(uid: string, sessionId: string, organizer = false): Promise<void> {
  const t = organizer ? await getTalk(sessionId) : await ownTalk(uid, sessionId);
  const o = await ownerRef(sessionId).get(), eventId = o.get('eventId') as string;
  const batch = db.batch().update(talks(eventId).doc(t.id), { status: t.status === 'scheduled' ? 'cancelled' : 'ended' });
  if (t.status === 'scheduled') batch.set(col(o.get('uid'), 'bookings').doc(`talk_${t.id}`), { status: 'cancelled' }, { merge: true });
  for (const s of o.get('slots') as string[]) batch.delete(showRef(eventId).collection('stageSlots').doc(s));
  await batch.commit();
}
export async function askQuestion(uid: string, sessionId: string, text: string): Promise<void> {
  const t = await getTalk(sessionId);
  if (talkStatus(t, Date.now()) !== 'live') throw conflict('Questions open when the talk is live.');
  const [owner, me] = await Promise.all([ownerRef(sessionId).get(), userRef(uid).get()]);
  const q = await ownerRef(sessionId).collection('questions').add({ from: me.get('displayName'), text, answered: false, at: FieldValue.serverTimestamp() });
  publish(owner.get('uid'), { type: 'question', sessionId, questionId: q.id, from: me.get('displayName'), text });
}
export async function listQuestions(uid: string, sessionId: string) {
  await ownTalk(uid, sessionId);
  const s = await ownerRef(sessionId).collection('questions').orderBy('at').limit(50).get();
  return s.docs.map((d) => ({ questionId: d.id, from: d.get('from'), text: d.get('text'), answered: d.get('answered') }));
}
export async function markAnswered(sessionId: string, questionId: string) {
  await ownerRef(sessionId).collection('questions').doc(safeId(questionId)).update({ answered: true });
}
