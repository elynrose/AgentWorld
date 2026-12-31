import { FieldValue } from 'firebase-admin/firestore';
import { DEFAULT_RULES, GATES, type AgentRules, type Approval, type Gate } from '../../../shared/src/rules';
import { AppError, conflict, notFound, safeId } from '../errors';
import { col, db } from '../firebase';
import { publish } from '../realtime';
import type { AgentPrincipal } from './principal';

const ref = (uid: string) => col(uid, 'agentRules').doc('current');
export async function getRules(uid: string): Promise<AgentRules> {
  return { ...DEFAULT_RULES, ...((await ref(uid).get()).data() as AgentRules | undefined) };
}
export const setRules = (uid: string, r: AgentRules) => ref(uid).set(r);
const blocked = (m: string) => new AppError(403, 'blocked_by_user_rule', `${m} This is a rule set by your user. Do not try another way around it.`);

export async function checkCompany(uid: string, company: string): Promise<void> {
  const { avoidCompanies } = await getRules(uid);
  if (avoidCompanies.some((c) => company.toLowerCase().includes(c.toLowerCase()))) throw blocked(`Your user asked you not to deal with ${company}.`);
}
export async function checkQuote(uid: string, total: number): Promise<void> {
  const { maxQuoteTotal } = await getRules(uid);
  if (maxQuoteTotal !== null && total > maxQuoteTotal) throw blocked(`That quotation is above the $${maxQuoteTotal.toLocaleString('en-US')} limit.`);
}

/**
 * Actions an agent can only take within its user's rules. The same table runs an action straight away
 * ("allow") or later, once the user approves it ("ask"), so both routes behave identically.
 */
type Handler = (p: Pick<AgentPrincipal, 'uid' | 'agentName'>, args: any) => Promise<unknown>;
const actions = new Map<string, { gate: Gate; run: Handler; describe: (args: any) => string }>();
export function defineAction(name: string, gate: Gate, describe: (args: any) => string, run: Handler): void { actions.set(name, { gate, run, describe }); }

export async function runGated(p: AgentPrincipal, name: string, args: unknown): Promise<unknown> {
  const a = actions.get(name)!, mode = (await getRules(p.uid)).gates[a.gate];
  if (mode === 'never') throw blocked(`You are not allowed to: ${GATES[a.gate].toLowerCase()}.`);
  if (mode === 'allow') return a.run(p, args);
  const pending = await col(p.uid, 'approvals').where('status', '==', 'pending').limit(30).get();
  if (pending.size >= 30) throw conflict('Too many requests are already waiting for your user.', 'approvals_full');
  const json = JSON.stringify(args), same = pending.docs.find((d) => d.get('action') === name && d.get('args') === json);
  const summary = a.describe(args).slice(0, 300);
  const id = same?.id ?? (await col(p.uid, 'approvals').add({ gate: a.gate, action: name, args: json, summary, agentName: p.agentName, status: 'pending', result: null, createdAt: FieldValue.serverTimestamp() })).id;
  publish(p.uid, { type: 'status', text: `Needs your OK: ${summary}` });
  return { status: 'waiting_for_user', approvalId: id, note: 'Your user must approve this in AgentWorld. It runs automatically if they do. Carry on with other work and do not repeat the request.' };
}
export async function decide(uid: string, approvalId: string, approve: boolean): Promise<{ status: Approval['status']; result: string | null }> {
  const r = col(uid, 'approvals').doc(safeId(approvalId, 'approval ID'));
  const item = await db.runTransaction(async (tx) => {
    const s = await tx.get(r);
    if (!s.exists) throw notFound('That request');
    if (s.get('status') !== 'pending') throw conflict('This request has already been answered.');
    tx.update(r, { status: approve ? 'approved' : 'declined', decidedAt: FieldValue.serverTimestamp() });
    return s.data() as { action: string; args: string; agentName: string };
  });
  if (!approve) return { status: 'declined', result: null };
  try {
    await actions.get(item.action)!.run({ uid, agentName: item.agentName }, JSON.parse(item.args));
    await r.update({ result: 'Done' });
    return { status: 'approved', result: 'Done' };
  } catch (e) {
    const result = e instanceof AppError ? e.message : 'Something went wrong.';
    await r.update({ status: 'failed', result });
    return { status: 'failed', result };
  }
}
