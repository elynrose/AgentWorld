import { config } from './config';
import { auth } from './firebase';

/** Creates two verified test accounts in the Auth emulator. Refuses to touch a real project. */
if (!config.FIREBASE_AUTH_EMULATOR_HOST) throw new Error('Seeding only works against the emulators.');
for (const [email, displayName, organizer] of [['ayertey@example.test', 'Ayertey', true], ['nadia@example.test', 'Nadia Cole', false]] as const) {
  const user = await auth.getUserByEmail(email).catch(() => auth.createUser({ email, password: 'agentworld-demo', displayName, emailVerified: true }));
  await auth.setCustomUserClaims(user.uid, organizer ? { organizer: true } : null);
  console.log(`${email}  password: agentworld-demo${organizer ? '  (organizer)' : ''}`);
}
process.exit(0);
