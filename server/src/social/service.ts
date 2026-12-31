import { FieldValue } from 'firebase-admin/firestore';
import type { AttendeeCard, Contact, ContactDetails, FollowUpProposal } from '../../../shared/src/types';
import { talkStatus } from '../../../shared/src/exhibition';
import { getPlace } from '../../../shared/src/world';
import { logActivity } from '../activity';
import { getDocument, ingestDocument, readBytes } from '../documents/service';
import { AppError, conflict, invalid, notFound, safeId } from '../errors';
import { activeExhibition, getBoothDesign, getTalk } from '../exhibition/service';
import { col, db } from '../firebase';
import { publish } from '../realtime';
import { attendeesNear, getLive } from '../world/runtime';

/** Remembers that a request in a conversation was dealt with, so its buttons do not come back. */
export async function markHandled(uid: string, contactId: string, field: 'offer.id' | 'followUp.id' | 'infoRequestId', id: string): Promise<void> {
  const s = await col(uid, 'contacts').doc(contactId).collection('messages').where(field, '==', id).limit(1).get();
  await s.docs[0]?.ref.update({ handled: true });
}
/** Finds the account behind a public agent handle. The UID stays inside the backend. */
export async function resolveAttendee(agentId: string): Promise<{ uid: string; card: AttendeeCard }> {
  const snap = await db.collection('agentHandles').doc(safeId(agentId, 'attendee ID')).get();
  if (!snap.exists) throw notFound('That attendee');
  const uid = snap.get('uid') as string;
  return { uid, card: (await getLive(uid)).card };
}

export async function nearby(uid: string) {
  const me = await getLive(uid);
  return attendeesNear(me).slice(0, 20).map((a) => ({ attendeeId: a.card.agentId, name: a.card.name, role: a.card.role, company: a.card.company, bio: a.card.bio }));
}
/** Two people can talk when they are near each other, already in contact, or one is the other's booth holder or speaker. */
async function canReach(uid: string, agentId: string): Promise<boolean> {
  if ((await col(uid, 'contacts').doc(agentId).get()).exists) return true;
  const me = await getLive(uid);
  if (attendeesNear(me).some((a) => a.card.agentId === agentId)) return true;
  if (me.placeId?.startsWith('booth-') && (await getBoothDesign(me.placeId))?.holderAgentId === agentId) return true;
  if (me.placeId === 'conference' || me.placeId === 'breakout') {
    const show = await activeExhibition();
    const live = await db.collection('exhibitions').doc(show.id).collection('sessions').where('speakerAgentId', '==', agentId).limit(20).get();
    return live.docs.some((d) => d.get('stageId') === me.placeId && talkStatus(d.data() as never, Date.now()) !== 'cancelled');
  }
  return false;
}

interface Attachment { offer?: { id: string; title: string; fileSize: number }; followUp?: FollowUpProposal; infoRequestId?: string }
/** Writes one copy to each person's account, so neither can alter the other's record. */
export async function sendMessage(uid: string, agentId: string, text: string, via: 'person' | 'agent', extra: Attachment = {}): Promise<void> {
  const parts = { offer: extra.offer ?? null, followUp: extra.followUp ?? null, infoRequestId: extra.infoRequestId ?? null };
  const [me, them] = await Promise.all([getLive(uid), resolveAttendee(agentId)]);
  if (them.uid === uid) throw invalid('That is you.');
  const mine = col(uid, 'contacts').doc(agentId), theirs = col(them.uid, 'contacts').doc(me.agentId);
  const [a, b] = await Promise.all([mine.get(), theirs.get()]);
  if (a.get('blocked')) throw conflict('You have blocked this person. Unblock them to send a message.', 'blocked');
  if (b.get('blocked')) throw new AppError(403, 'unavailable', 'This person is not accepting messages.');
  if (!(await canReach(uid, agentId))) throw conflict('You have not met this person yet. Walk over to them first.', 'not_met');
  const show = await activeExhibition(), where = (me.placeId && getPlace(me.placeId)?.name) || 'On the show floor', now = FieldValue.serverTimestamp();
  const batch = db.batch(), id = col(uid, 'contacts').doc().id;
  const contact = (card: AttendeeCard, isNew: boolean, unread: unknown) => ({ ...card, lastMessage: text.slice(0, 140), lastMessageAt: now, unread, ...(isNew ? { metAt: now, metLocation: where, eventId: show.id, eventName: show.name, notes: '', blocked: false, details: null } : {}) });
  batch.set(mine, contact(them.card, !a.exists, 0), { merge: true });
  batch.set(theirs, contact(me.card, !b.exists, FieldValue.increment(1)), { merge: true });
  batch.set(mine.collection('messages').doc(id), { from: 'me', via, text, at: now, ...parts, handled: false });
  batch.set(theirs.collection('messages').doc(id), { from: 'them', via, text, at: now, ...parts, handled: false });
  await batch.commit();
  publish(them.uid, { type: 'message', contactId: me.agentId, name: me.card.name, text, offerId: parts.offer?.id ?? null });
  if (!a.exists) await logActivity(uid, { activityType: 'connection', description: `Met ${them.card.name}`, location: where, missionId: null, result: them.card.role });
}

export async function offerDocument(uid: string, agentId: string, documentId: string, via: 'person' | 'agent') {
  const [doc, them] = await Promise.all([getDocument(uid, documentId), resolveAttendee(agentId)]);
  const ref = db.collection('documentOffers').doc(), offer = { id: ref.id, title: doc.title, fileSize: doc.fileSize };
  await ref.create({ fromUid: uid, toUid: them.uid, documentId: doc.id, status: 'open', createdAt: FieldValue.serverTimestamp() });
  try { await sendMessage(uid, agentId, `Shared a document: ${doc.title}`, via, { offer }); } catch (e) { await ref.delete(); throw e; }
  return offer;
}
/** The recipient gets an independent, re-validated copy in their own library. */
export async function acceptOffer(uid: string, offerId: string, collectedBy: string) {
  const ref = db.collection('documentOffers').doc(safeId(offerId, 'offer ID')), snap = await ref.get();
  if (!snap.exists || snap.get('toUid') !== uid) throw notFound('That offer');
  if (snap.get('status') !== 'open') throw conflict('This offer has already been accepted.');
  const from = await getLive(snap.get('fromUid')), { doc, bytes } = await readBytes(snap.get('fromUid'), snap.get('documentId'));
  const contact = (await col(uid, 'contacts').doc(from.agentId).get()).data() as Contact | undefined;
  const saved = await ingestDocument(uid, { bytes, fileName: doc.fileName, title: doc.title, category: doc.documentCategory, collectedBy, source: { person: from.card.name, company: from.card.company || null, location: contact?.metLocation ?? null }, tags: doc.tags });
  await Promise.all([ref.update({ status: 'accepted' }), markHandled(uid, from.agentId, 'offer.id', offerId)]);
  return saved;
}

export async function addContactNote(uid: string, agentId: string, note: string): Promise<void> {
  const ref = col(uid, 'contacts').doc(safeId(agentId));
  await db.runTransaction(async (tx) => {
    const s = await tx.get(ref);
    if (!s.exists) throw notFound('That contact');
    tx.update(ref, { notes: [s.get('notes'), note.trim()].filter(Boolean).join('\n').slice(-8000) });
  });
}
/** Saves notes about where the agent is now, or a talk's transcript, as a document in the user's library. */
export async function captureNotes(uid: string, agentName: string, title: string, notes: string, missionId?: string) {
  const me = await getLive(uid), place = me.placeId ? getPlace(me.placeId) : null;
  return ingestDocument(uid, { bytes: Buffer.from(`# ${title}\n\n${notes}\n`), fileName: `${title.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-').slice(0, 60) || 'notes'}.md`, title, category: 'meeting_notes', collectedBy: agentName, missionId, source: { location: place?.name ?? null } });
}
export async function captureTalk(uid: string, agentName: string, sessionId: string) {
  const t = await getTalk(sessionId);
  if (!t.startedAt) throw conflict('This talk has not started yet.');
  const said = t.lines.filter((l) => t.startedAt!.toMillis() + l.offsetMs <= Date.now());
  const body = `# ${t.title}\n\nSpeaker: ${t.speakerName}\nStage: ${t.stageName}\nDate: ${t.startedAt ? new Date(t.startedAt.toMillis()).toISOString().slice(0, 16).replace('T', ' ') : ''} UTC\n\n${said.map((l) => l.text).join('\n\n')}\n`;
  return ingestDocument(uid, { bytes: Buffer.from(body), fileName: 'transcript.md', title: `Transcript: ${t.title}`.slice(0, 140), category: 'handout', collectedBy: agentName, source: { person: t.speakerName, location: t.stageName }, tags: ['transcript'] });
}

// ---------- Swapping contact info ----------
const EMPTY: ContactDetails = { email: '', phone: '', website: '', jobTitle: '' };
const detailsRef = (uid: string) => col(uid, 'private').doc('contactDetails');
export const setDetails = (uid: string, d: ContactDetails) => detailsRef(uid).set(d);
async function getDetails(uid: string): Promise<ContactDetails> {
  const d = { ...EMPTY, ...(await detailsRef(uid).get()).data() } as ContactDetails;
  if (!Object.values(d).some(Boolean)) throw conflict('Fill in your contact card first, under My Agent.', 'empty_card');
  return d;
}
/** Asking shares nothing. Details move only when the other side accepts, and then in both directions. */
export async function requestInfo(uid: string, agentId: string, via: 'person' | 'agent') {
  await getDetails(uid);
  const them = await resolveAttendee(agentId), ref = db.collection('contactRequests').doc();
  await ref.create({ fromUid: uid, toUid: them.uid, status: 'open', createdAt: FieldValue.serverTimestamp() });
  try { await sendMessage(uid, agentId, 'Asked to swap contact info', via, { infoRequestId: ref.id }); } catch (e) { await ref.delete(); throw e; }
  return { requestId: ref.id };
}
export async function answerInfoRequest(uid: string, requestId: string, accept: boolean, via: 'person' | 'agent') {
  const ref = db.collection('contactRequests').doc(safeId(requestId, 'request ID')), snap = await ref.get();
  if (!snap.exists || snap.get('toUid') !== uid) throw notFound('That request');
  const fromUid = snap.get('fromUid') as string, [me, them] = await Promise.all([getLive(uid), getLive(fromUid)]);
  const [mine, theirs] = accept ? await Promise.all([getDetails(uid), getDetails(fromUid)]) : [EMPTY, EMPTY];
  await db.runTransaction(async (tx) => {
    if ((await tx.get(ref)).get('status') !== 'open') throw conflict('This request has already been answered.');
    tx.update(ref, { status: accept ? 'accepted' : 'declined' });
    if (!accept) return;
    tx.update(col(uid, 'contacts').doc(them.agentId), { details: theirs });
    tx.update(col(fromUid, 'contacts').doc(me.agentId), { details: mine });
  });
  await markHandled(uid, them.agentId, 'infoRequestId', requestId);
  await sendMessage(uid, them.agentId, accept ? 'Swapped contact info' : 'Declined to swap contact info', via);
  return { status: accept ? 'swapped' : 'declined' };
}
