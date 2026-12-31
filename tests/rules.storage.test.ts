import { readFileSync } from 'node:fs';
import { assertFails, assertSucceeds, initializeTestEnvironment, type RulesTestEnvironment } from '@firebase/rules-unit-testing';
import { deleteObject, getBytes, listAll, ref, uploadBytes } from 'firebase/storage';
import { afterAll, beforeAll, it } from 'vitest';

let env: RulesTestEnvironment;
const path = 'users/alice/documents/d1/catalogue.pdf';
beforeAll(async () => {
  env = await initializeTestEnvironment({ projectId: 'demo-agentworld', storage: { host: '127.0.0.1', port: 9199, rules: readFileSync('storage.rules', 'utf8') } });
  await env.withSecurityRulesDisabled(async (c) => { await uploadBytes(ref(c.storage(), path), new Uint8Array([1, 2, 3])); });
});
afterAll(() => env.cleanup());
const as = (uid: string | null) => (uid ? env.authenticatedContext(uid) : env.unauthenticatedContext()).storage();

it('an owner can read their own file', () => assertSucceeds(getBytes(ref(as('alice'), path))));
it('nobody else can', async () => { await assertFails(getBytes(ref(as('bob'), path))); await assertFails(getBytes(ref(as(null), path))); });
it('no browser can upload, overwrite, delete or list, including the owner', async () => {
  for (const uid of ['alice', 'bob', null]) {
    await assertFails(uploadBytes(ref(as(uid), path), new Uint8Array([9])));
    await assertFails(uploadBytes(ref(as(uid), 'users/alice/documents/new/x.pdf'), new Uint8Array([9])));
    await assertFails(uploadBytes(ref(as(uid), 'anything.txt'), new Uint8Array([9])));
    await assertFails(deleteObject(ref(as(uid), path)));
    await assertFails(listAll(ref(as(uid), 'users/alice/documents')));
  }
});
