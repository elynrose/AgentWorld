import { applicationDefault, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';
import { getStorage } from 'firebase-admin/storage';
import { config } from './config';

const app = initializeApp({
  projectId: config.FIREBASE_PROJECT_ID,
  storageBucket: config.FIREBASE_STORAGE_BUCKET,
  ...(config.FIRESTORE_EMULATOR_HOST ? {} : { credential: applicationDefault() }),
});
export const auth = getAuth(app);
export const db = getFirestore(app);
db.settings({ ignoreUndefinedProperties: true });
export const bucket = getStorage(app).bucket();

export const userRef = (uid: string) => db.collection('users').doc(uid);
export const col = (uid: string, name: string) => userRef(uid).collection(name);
