import { FieldValue } from 'firebase-admin/firestore';
import { firstNumber, type Mission } from '../../../shared/src/types';
import { findBooths } from '../../../shared/src/world';
import { assertOpenMission, getMission, logActivity } from '../activity';
import { conflict, invalid } from '../errors';
import { col } from '../firebase';

export async function createMission(uid: string, instruction: string, runner: 'demo' | 'external'): Promise<string> {
  const text = instruction.trim();
  if (text.length < 8 || text.length > 1000) throw invalid('Describe the mission in 8 to 1,000 characters.');
  const matches = findBooths(text).length;
  if (runner === 'demo' && !matches) throw invalid('The demo agent works with exhibitors on this floor. Mention what they sell, for example gym equipment, robotics or batteries. A connected AI agent can take open-ended missions.', 'no_match');
  const running = await col(uid, 'missions').where('status', '==', 'active').limit(1).get();
  if (!running.empty && runner === 'demo') throw conflict('A mission is already running. Wait for it to finish, or cancel it.', 'mission_running');
  const n = Math.min(firstNumber(text) ?? (matches || 1), matches || 10);
  const quotes = /negotiat|price|quot|deal/i.test(text);
  const objectives: Mission['objectives'] = [
    { id: 'meet', label: 'Meet companies', target: n, keys: [] }, { id: 'catalogues', label: 'Collect catalogues', target: n, keys: [] },
    ...(quotes ? [{ id: 'quotations', label: 'Get quotations', target: n, keys: [] }] : []), { id: 'report', label: 'Write the report', target: 1, keys: [] },
  ];
  const ref = await col(uid, 'missions').add({
    title: text.split(/[.!?\n]/)[0]!.slice(0, 90), description: text, objectives, status: runner === 'demo' ? 'active' : 'queued', progress: 0,
    createdAt: FieldValue.serverTimestamp(), completedAt: null, runner, results: null, error: null,
  });
  await logActivity(uid, { activityType: 'mission', description: 'Mission created', location: null, missionId: ref.id, result: text.slice(0, 140) });
  return ref.id;
}
export async function completeMission(uid: string, missionId: string, summary: string, reportDocumentId: string | null) {
  await assertOpenMission(uid, missionId);
  const docs = await col(uid, 'documents').where('missionId', '==', missionId).limit(100).select().get();
  await col(uid, 'missions').doc(missionId).update({ status: 'completed', completedAt: FieldValue.serverTimestamp(), results: { summary: summary.slice(0, 4000), reportDocumentId, documentIds: docs.docs.map((d) => d.id) } });
  await col(uid, 'notifications').add({ title: 'Mission complete', body: summary.slice(0, 160), documentId: reportDocumentId, missionId, createdAt: FieldValue.serverTimestamp(), read: false });
  await logActivity(uid, { activityType: 'mission', description: 'Mission completed', location: null, missionId, result: summary.slice(0, 300) });
}
export async function endMission(uid: string, missionId: string, status: 'cancelled' | 'failed', error: string | null = null) {
  const m = await getMission(uid, missionId);
  if (['completed', 'cancelled', 'failed'].includes(m.status)) return;
  await col(uid, 'missions').doc(missionId).update({ status, error, completedAt: FieldValue.serverTimestamp() });
}
