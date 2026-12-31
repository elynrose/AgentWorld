import { FieldValue, Timestamp } from 'firebase-admin/firestore';
import { boothLocation } from '../../shared/src/world';
import type { Booking } from '../../shared/src/types';
import { logActivity } from './activity';
import { conflict, invalid, notFound, safeId } from './errors';
import { activeExhibition, standard } from './exhibition/service';
import { col, db } from './firebase';
import { markHandled, sendMessage } from './social/service';
import { getLive } from './world/runtime';

function future(at: Date): Timestamp {
  if (!(at.getTime() > Date.now())) throw invalid('Choose a time in the future.');
  if (at.getTime() > Date.now() + 366 * 86400_000) throw invalid('Choose a time within the next year.');
  return Timestamp.fromDate(at);
}
type Entry = Omit<Booking, 'status' | 'appointmentTime' | 'eventId'> & { appointmentTime: Timestamp };
export async function addToCalendar(uid: string, e: Entry): Promise<string> {
  const ref = col(uid, 'bookings').doc();
  await ref.create({ ...e, eventId: (await activeExhibition()).id, status: 'confirmed', createdAt: FieldValue.serverTimestamp() });
  return ref.id;
}
export async function bookMeeting(uid: string, boothId: string, at: Date, details: string) {
  const b = standard(boothId);
  if (b.bookable) throw conflict('Message the exhibitor and propose a follow-up instead.', 'attendee_booth');
  const id = await addToCalendar(uid, { kind: 'meeting', title: `Meeting with ${b.company}`, locationId: b.id, locationName: boothLocation(b), withName: b.rep, company: b.company, appointmentTime: future(at), durationMin: 30, details });
  await logActivity(uid, { activityType: 'booking', description: `Booked a meeting with ${b.company}`, location: boothLocation(b), missionId: null, result: at.toISOString() });
  return { bookingId: id, with: b.rep, company: b.company, location: boothLocation(b), at: at.toISOString() };
}
export async function cancelBooking(uid: string, id: string) {
  const ref = col(uid, 'bookings').doc(safeId(id, 'booking ID'));
  if (!(await ref.get()).exists) throw notFound('That booking');
  await ref.update({ status: 'cancelled' });
}

/** A follow-up is only a proposal until the other person accepts. Then it goes in both calendars together. */
export async function proposeFollowUp(uid: string, attendeeId: string, input: { topic: string; at: Date; durationMin: number; place: string }, via: 'person' | 'agent') {
  const at = future(input.at), to = await db.collection('agentHandles').doc(safeId(attendeeId, 'attendee ID')).get();
  if (!to.exists) throw notFound('That attendee');
  const ref = db.collection('followUps').doc();
  await ref.create({ fromUid: uid, toUid: to.get('uid'), topic: input.topic, at, durationMin: input.durationMin, place: input.place, status: 'open', createdAt: FieldValue.serverTimestamp() });
  const followUp = { id: ref.id, topic: input.topic, startsAt: at.toMillis(), durationMin: input.durationMin, place: input.place };
  try { await sendMessage(uid, attendeeId, `Proposed a follow-up: ${input.topic}`, via, { followUp }); } catch (e) { await ref.delete(); throw e; }
  return followUp;
}
export async function answerFollowUp(uid: string, id: string, accept: boolean, via: 'person' | 'agent') {
  const ref = db.collection('followUps').doc(safeId(id, 'follow-up ID')), first = await ref.get();
  if (!first.exists || first.get('toUid') !== uid) throw notFound('That follow-up');
  const fromUid = first.get('fromUid') as string;
  const [me, them, show] = await Promise.all([getLive(uid), getLive(fromUid), activeExhibition()]);
  await db.runTransaction(async (tx) => {
    const f = await tx.get(ref);
    if (f.get('status') !== 'open') throw conflict('This follow-up has already been answered.');
    if (accept && f.get('at').toMillis() < Date.now()) throw conflict('That time has passed. Propose a new one.');
    tx.update(ref, { status: accept ? 'accepted' : 'declined' });
    if (!accept) return;
    const entry = (other: typeof me) => ({
      kind: 'follow_up', title: f.get('topic'), eventId: show.id, locationId: null, locationName: f.get('place'), withName: other.card.name, company: other.card.company || null,
      appointmentTime: f.get('at'), durationMin: f.get('durationMin'), status: 'confirmed', details: '', createdAt: FieldValue.serverTimestamp(),
    });
    tx.create(col(uid, 'bookings').doc(`followup_${id}`), entry(them));
    tx.create(col(fromUid, 'bookings').doc(`followup_${id}`), entry(me));
  });
  await markHandled(uid, them.agentId, 'followUp.id', id);
  await sendMessage(uid, them.agentId, accept ? `Agreed to follow up: ${first.get('topic')}` : `Declined the follow-up: ${first.get('topic')}`, via);
  return { status: accept ? 'in both calendars' : 'declined' };
}
