import { spawn } from 'node:child_process';

/** Starts the real backend against the emulators for the integration tests. */
export const PORT = 8899;
export const env = {
  FIREBASE_PROJECT_ID: 'demo-agentworld', FIREBASE_STORAGE_BUCKET: 'demo-agentworld.appspot.com', PORT: String(PORT),
  FIREBASE_AUTH_EMULATOR_HOST: '127.0.0.1:9099', FIRESTORE_EMULATOR_HOST: '127.0.0.1:8080', STORAGE_EMULATOR_HOST: 'http://127.0.0.1:9199',
  WORLD_SPEED: '60', USER_QUOTA_MB: '2',
};
export default async function setup() {
  const child = spawn(process.execPath, ['--import', 'tsx', 'server/src/index.ts'], { env: { ...process.env, ...env }, stdio: ['ignore', 'inherit', 'inherit'] });
  for (let i = 0; i < 100; i++) {
    if (await fetch(`http://127.0.0.1:${PORT}/healthz`).then((r) => r.ok, () => false)) return () => { child.kill(); };
    await new Promise((r) => setTimeout(r, 200));
  }
  child.kill();
  throw new Error('The backend did not start. Are the emulators running?');
}
