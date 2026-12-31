import { auth } from './firebase';

/** npm run organizer -w server -- person@example.com [--remove] */
const [email, remove] = process.argv.slice(2);
if (!email) throw new Error('Usage: npm run organizer -w server -- person@example.com [--remove]');
const user = await auth.getUserByEmail(email), { organizer: _old, ...rest } = user.customClaims ?? {};
await auth.setCustomUserClaims(user.uid, remove === '--remove' ? rest : { ...rest, organizer: true });
console.log(`${email} ${remove === '--remove' ? 'is no longer' : 'is now'} an organizer. They need to sign out and in again.`);
process.exit(0);
