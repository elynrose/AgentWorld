import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { FieldValue, Timestamp } from 'firebase-admin/firestore';
import { DEFAULT_RULES } from '../../../shared/src/rules';
import { CHARACTERS } from '../../../shared/src/world';
import { config } from '../config';
import { AppError, invalid, notFound, safeId } from '../errors';
import { auth, col, db, userRef } from '../firebase';

/**
 * Who is making a request. This is the only source of a UID in the backend: it comes from a verified
 * Firebase token or from the stored owner of an agent key, never from request arguments.
 */
export interface UserPrincipal { kind: 'user'; uid: string; email: string | null; emailVerified: boolean; organizer: boolean; name: string }
export const SCOPES = ['world', 'documents:read', 'documents:write', 'missions', 'exhibition'] as const;
export type Scope = (typeof SCOPES)[number];
export interface AgentPrincipal { kind: 'agent'; uid: string; agentId: string; agentName: string; keyId: string; scopes: Scope[] }

const unauthorized = (m: string) => new AppError(401, 'unauthenticated', m);

export async function verifyUser(token: string | undefined): Promise<UserPrincipal> {
  if (!token) throw unauthorized('Sign in to continue.');
  try {
    const t = await auth.verifyIdToken(token, true);
    return { kind: 'user', uid: t.uid, email: t.email ?? null, emailVerified: t.email_verified === true, organizer: t.organizer === true, name: (t.name as string) ?? t.email?.split('@')[0] ?? 'Visitor' };
  } catch {
    throw unauthorized('Your session has expired. Sign in again.');
  }
}
export function requireVerified(p: UserPrincipal): void {
  if (config.REQUIRE_VERIFIED_EMAIL && !p.emailVerified) throw new AppError(403, 'email_unverified', 'Verify your email address first. Check your inbox for the link.');
}

/** Creates the profile and the user's agent at first sign-in; refreshes lastLogin afterwards. */
export async function ensureAccount(p: UserPrincipal, photoURL: string | null): Promise<void> {
  await db.runTransaction(async (tx) => {
    const ref = userRef(p.uid), snap = await tx.get(ref);
    if (snap.exists) { tx.update(ref, { lastLogin: FieldValue.serverTimestamp(), email: p.email }); return; }
    const agent = col(p.uid, 'agents').doc();
    tx.create(ref, {
      displayName: p.name.slice(0, 80), email: p.email, photoURL, createdAt: FieldValue.serverTimestamp(), lastLogin: FieldValue.serverTimestamp(),
      characterId: CHARACTERS[0].id, agentId: agent.id, preferences: {},
    });
    tx.create(db.collection('agentHandles').doc(agent.id), { uid: p.uid });
    tx.create(col(p.uid, 'agentRules').doc('current'), DEFAULT_RULES);
    tx.create(agent, { name: `Agent ${p.name.split(/\s+/)[0]}`.slice(0, 40), createdAt: FieldValue.serverTimestamp(), runtime: null });
  });
}

const digest = (secret: string) => createHash('sha256').update(secret).digest();

/** The full key is returned once and only its hash is stored. */
export async function createAgentKey(uid: string, label: string, scopes: Scope[], opts: { kind?: 'external' | 'session'; ttlMs?: number } = {}) {
  const user = await userRef(uid).get();
  if (!user.exists) throw notFound('Your account');
  const agentId = user.get('agentId') as string;
  if (opts.kind !== 'session') {
    const live = await db.collection('agentKeys').where('uid', '==', uid).where('kind', '==', 'external').limit(20).get();
    if (live.docs.filter((d) => !d.get('revokedAt')).length >= 5) throw invalid('You can have five active connections. Revoke one first.', 'too_many_keys');
  }
  const keyId = randomBytes(8).toString('hex'), secret = randomBytes(32).toString('hex');
  await db.collection('agentKeys').doc(keyId).create({
    uid, agentId, label, scopes, kind: opts.kind ?? 'external', hash: digest(secret).toString('hex'),
    createdAt: FieldValue.serverTimestamp(), lastUsedAt: null, revokedAt: null,
    expiresAt: opts.ttlMs ? Timestamp.fromMillis(Date.now() + opts.ttlMs) : null,
  });
  return { keyId, key: `awk_${keyId}_${secret}` };
}
export async function listAgentKeys(uid: string) {
  const snap = await db.collection('agentKeys').where('uid', '==', uid).where('kind', '==', 'external').limit(50).get();
  return snap.docs.filter((d) => !d.get('revokedAt')).map((d) => ({
    keyId: d.id, label: d.get('label'), scopes: d.get('scopes'),
    createdAt: d.get('createdAt')?.toMillis() ?? null, lastUsedAt: d.get('lastUsedAt')?.toMillis() ?? null,
  })).sort((a, b) => (b.createdAt ?? 0) - (a.createdAt ?? 0));
}
export async function revokeAgentKey(uid: string, keyId: string) {
  const ref = db.collection('agentKeys').doc(safeId(keyId)), snap = await ref.get();
  if (!snap.exists || snap.get('uid') !== uid) throw notFound('That connection');
  await ref.update({ revokedAt: FieldValue.serverTimestamp() });
}

export async function verifyAgent(token: string | undefined): Promise<AgentPrincipal> {
  const m = token?.match(/^awk_([0-9a-f]{16})_([0-9a-f]{64})$/);
  if (!m) throw unauthorized('A valid agent key is required.');
  const ref = db.collection('agentKeys').doc(m[1]!), snap = await ref.get();
  const bad = unauthorized('This agent key is not valid or has been revoked.');
  if (!snap.exists || !timingSafeEqual(Buffer.from(snap.get('hash'), 'hex'), digest(m[2]!))) throw bad;
  if (snap.get('revokedAt') || (snap.get('expiresAt') && snap.get('expiresAt').toMillis() < Date.now())) throw bad;
  const uid = snap.get('uid') as string, agentId = snap.get('agentId') as string;
  // The agent must still belong to that account, and the account must still be enabled.
  const [agent, account] = await Promise.all([col(uid, 'agents').doc(agentId).get(), auth.getUser(uid).catch(() => null)]);
  if (!agent.exists || !account || account.disabled) throw bad;
  const last = snap.get('lastUsedAt')?.toMillis() ?? 0;
  if (Date.now() - last > 60_000) void ref.update({ lastUsedAt: FieldValue.serverTimestamp() }).catch(() => {});
  return { kind: 'agent', uid, agentId, agentName: agent.get('name'), keyId: snap.id, scopes: snap.get('scopes') };
}
export function requireScope(p: AgentPrincipal, scope: Scope): void {
  if (!p.scopes.includes(scope)) throw new AppError(403, 'missing_scope', `This agent key does not have the "${scope}" permission. The user can create a key that does.`);
}
