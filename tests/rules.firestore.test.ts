import { readFileSync } from 'node:fs';
import { assertFails, assertSucceeds, initializeTestEnvironment, type RulesTestEnvironment } from '@firebase/rules-unit-testing';
import { collection, collectionGroup, deleteDoc, doc, getDoc, getDocs, limit, query, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { afterAll, beforeAll, describe, it } from 'vitest';

let env: RulesTestEnvironment;
const profile = { displayName: 'Alice', email: 'a@example.test', characterId: 'ely', preferences: {}, agentId: 'agentA' };
beforeAll(async () => {
  env = await initializeTestEnvironment({ projectId: 'demo-rules', firestore: { host: '127.0.0.1', port: 8080, rules: readFileSync('firestore.rules', 'utf8') } });
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async (c) => {
    const db = c.firestore();
    await setDoc(doc(db, 'users/alice'), profile);
    for (const p of ['documents/d1', 'documentExtractions/d1', 'missions/m1', 'agentActivity/a1', 'bookings/b1', 'notifications/n1', 'agents/agentA', 'approvals/x1', 'agentRules/current', 'private/contactDetails', 'booths/l1', 'contacts/agentB/messages/m1'])
      await setDoc(doc(db, `users/alice/${p}`), { title: 'secret', folderId: null, read: false });
    await setDoc(doc(db, 'users/alice/contacts/agentB'), { name: 'Bob', notes: '', unread: 2, blocked: false, details: { email: 'b@example.test' } });
    await setDoc(doc(db, 'users/alice/folders/f1'), { name: 'Gym', createdAt: new Date() });
    await setDoc(doc(db, 'exhibitions/e1'), { name: 'Expo' });
    await setDoc(doc(db, 'exhibitions/e1/booths/booth-110'), { design: {} });
    await setDoc(doc(db, 'exhibitions/e1/stageSlots/s1'), { sessionId: 'x' });
    for (const p of ['agentKeys/k1', 'boothLeases/l1', 'sessionOwners/s1', 'documentOffers/o1', 'contactRequests/r1', 'followUps/f1', 'agentHandles/agentA', 'usage/alice']) await setDoc(doc(db, p), { uid: 'alice', hash: 'x' });
  });
});
afterAll(() => env.cleanup());
const as = (uid: string | null) => (uid ? env.authenticatedContext(uid) : env.unauthenticatedContext()).firestore();

describe('one user cannot reach another user\'s account', () => {
  const paths = ['', '/documents/d1', '/documentExtractions/d1', '/missions/m1', '/agentActivity/a1', '/bookings/b1', '/notifications/n1', '/agents/agentA', '/approvals/x1', '/agentRules/current', '/private/contactDetails', '/booths/l1', '/folders/f1', '/contacts/agentB', '/contacts/agentB/messages/m1'];
  for (const p of paths) it(`users/alice${p}`, async () => {
    await assertSucceeds(getDoc(doc(as('alice'), `users/alice${p}`)));
    for (const other of ['bob', null]) {
      await assertFails(getDoc(doc(as(other), `users/alice${p}`)));
      await assertFails(setDoc(doc(as(other), `users/alice${p}`), { title: 'hacked' }));
      await assertFails(deleteDoc(doc(as(other), `users/alice${p}`)));
    }
  });
  it('lists and collection-group queries', async () => {
    await assertSucceeds(getDocs(query(collection(as('alice'), 'users/alice/documents'), limit(24))));
    await assertFails(getDocs(query(collection(as('bob'), 'users/alice/documents'), limit(24))));
    await assertFails(getDocs(query(collectionGroup(as('bob'), 'documents'), limit(1))));
    await assertFails(getDocs(query(collection(as('bob'), 'users'), limit(1))));
  });
});
describe('owners can only change what is theirs to change', () => {
  const d = () => doc(as('alice'), 'users/alice/documents/d1');
  it('files a document into an existing folder only', async () => {
    await assertSucceeds(updateDoc(d(), { folderId: 'f1' }));
    await assertFails(updateDoc(d(), { folderId: 'missing' }));
    await assertSucceeds(updateDoc(d(), { folderId: null }));
  });
  it('cannot rewrite a source, path or size, or create or delete metadata directly', async () => {
    for (const change of [{ storagePath: 'users/bob/documents/x/y.pdf' }, { fileSize: 1 }, { sourceCompany: 'Fake' }, { title: 'x' }]) await assertFails(updateDoc(d(), change));
    await assertFails(setDoc(doc(as('alice'), 'users/alice/documents/new'), { title: 'x' }));
    await assertFails(deleteDoc(d()));
  });
  it('edits its profile but not its email or agent', async () => {
    await assertSucceeds(updateDoc(doc(as('alice'), 'users/alice'), { displayName: 'Al' }));
    await assertFails(updateDoc(doc(as('alice'), 'users/alice'), { email: 'x@example.test' }));
    await assertFails(updateDoc(doc(as('alice'), 'users/alice'), { agentId: 'agentB' }));
    await assertFails(updateDoc(doc(as('alice'), 'users/alice'), { displayName: '' }));
  });
  it('cannot approve, loosen rules or fake contact details from the browser', async () => {
    await assertFails(updateDoc(doc(as('alice'), 'users/alice/approvals/x1'), { status: 'approved' }));
    await assertFails(setDoc(doc(as('alice'), 'users/alice/agentRules/current'), {}));
    await assertFails(updateDoc(doc(as('alice'), 'users/alice/contacts/agentB'), { details: {} }));
    await assertSucceeds(updateDoc(doc(as('alice'), 'users/alice/contacts/agentB'), { notes: 'Met at booth', unread: 0 }));
  });
  it('creates folders with a valid name', async () => {
    await assertSucceeds(setDoc(doc(as('alice'), 'users/alice/folders/f2'), { name: 'Quotes', createdAt: serverTimestamp() }));
    await assertFails(setDoc(doc(as('alice'), 'users/alice/folders/f3'), { name: 'x'.repeat(61), createdAt: serverTimestamp() }));
    await assertFails(setDoc(doc(as('alice'), 'users/alice/folders/f4'), { name: 'ok', createdAt: serverTimestamp(), extra: 1 }));
  });
  it('must paginate', async () => {
    await assertFails(getDocs(collection(as('alice'), 'users/alice/documents')));
    await assertFails(getDocs(query(collection(as('alice'), 'users/alice/documents'), limit(500))));
  });
});
describe('shared and server-only data', () => {
  it('shows the floor to signed-in users, read-only', async () => {
    await assertSucceeds(getDoc(doc(as('bob'), 'exhibitions/e1/booths/booth-110')));
    await assertFails(getDoc(doc(as(null), 'exhibitions/e1')));
    await assertFails(updateDoc(doc(as('bob'), 'exhibitions/e1'), { name: 'Mine' }));
    await assertFails(setDoc(doc(as('bob'), 'exhibitions/e1/booths/booth-110'), { design: {} }));
  });
  for (const p of ['agentKeys/k1', 'boothLeases/l1', 'sessionOwners/s1', 'documentOffers/o1', 'contactRequests/r1', 'followUps/f1', 'agentHandles/agentA', 'usage/alice', 'exhibitions/e1/stageSlots/s1']) it(`${p} is closed even to its owner`, async () => {
    await assertFails(getDoc(doc(as('alice'), p)));
    await assertFails(setDoc(doc(as('alice'), p), { uid: 'alice' }));
  });
});
