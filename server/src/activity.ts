import { FieldValue } from 'firebase-admin/firestore';
import type { AgentActivity, Mission } from '../../shared/src/types';
import { invalid, notFound, safeId } from './errors';
import { col, db } from './firebase';

export async function logActivity(uid: string, a: Omit<AgentActivity, 'timestamp'>): Promise<void> {
  await col(uid, 'agentActivity').add({ ...a, timestamp: FieldValue.serverTimestamp() });
}
export function progressOf(objectives: Mission['objectives']): number {
  const target = objectives.reduce((s, o) => s + o.target, 0);
  return target ? Math.round((100 * objectives.reduce((s, o) => s + Math.min(o.target, o.keys.length), 0)) / target) : 0;
}
export async function getMission(uid: string, missionId: string): Promise<Mission & { id: string }> {
  const snap = await col(uid, 'missions').doc(safeId(missionId, 'mission ID')).get();
  if (!snap.exists) throw notFound('That mission');
  return { id: snap.id, ...(snap.data() as Mission) };
}
/** Progress is counted from what actually happened (distinct booths, saved files), not from what an agent claims. */
export async function creditObjective(uid: string, missionId: string | null | undefined, objectiveId: string, key: string): Promise<void> {
  if (!missionId) return;
  const ref = col(uid, 'missions').doc(safeId(missionId, 'mission ID'));
  await db.runTransaction(async (tx) => {
    const m = (await tx.get(ref)).data() as Mission | undefined;
    if (!m || ['completed', 'cancelled', 'failed'].includes(m.status)) return;
    const objectives = m.objectives.map((o) => (o.id === objectiveId && !o.keys.includes(key) ? { ...o, keys: [...o.keys, key].slice(0, 100) } : o));
    tx.update(ref, { objectives, progress: progressOf(objectives), status: 'active' });
  });
}
export async function assertOpenMission(uid: string, missionId: string): Promise<Mission & { id: string }> {
  const m = await getMission(uid, missionId);
  if (m.status === 'cancelled') throw invalid('This mission was cancelled by the user. Stop working on it.', 'mission_cancelled');
  return m;
}
