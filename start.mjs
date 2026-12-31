// One-step local start: installs what is missing, starts the emulators, makes the test accounts and opens the app.
// Everything it downloads stays inside this folder (node_modules and .tools), so deleting the folder removes it all.
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.dirname(fileURLToPath(import.meta.url)), tools = path.join(root, '.tools'), win = process.platform === 'win32'; process.chdir(root);
const say = (t) => console.log(`\n> ${t}`), fail = (t) => { console.error(`\nCould not start: ${t}\n`); stop(1); };
const children = []; let closing = false, reused = false;
function kill() { for (const c of children) if (c.exitCode === null) win ? spawnSync('taskkill', ['/pid', String(c.pid), '/T', '/F'], { stdio: 'ignore' }) : c.kill('SIGINT'); }
function stop(code) { closing = true; kill(); process.exit(code); }
// Ctrl+C reaches the emulators too. They need a few seconds to save the data for next time.
process.on('SIGINT', async () => { if (closing) return; closing = true; say('Saving your data and stopping'); const db = children[0]; for (let i = 0; i < 40 && !reused && db && db.exitCode === null; i++) await new Promise((r) => setTimeout(r, 500)); kill(); process.exit(0); });
const open = (port) => new Promise((ok) => { const s = net.connect({ port, host: '127.0.0.1' }, () => { s.destroy(); ok(true); }); s.on('error', () => ok(false)); s.setTimeout(700, () => { s.destroy(); ok(false); }); });
const until = async (port, what, seconds) => { for (let i = 0; i < seconds; i++) { if (await open(port)) return; if (closing) return; await new Promise((r) => setTimeout(r, 1000)); } fail(`${what} did not start within ${seconds} seconds. The messages above say why.`); };
const env = { ...process.env, FIREBASE_EMULATORS_PATH: path.join(tools, 'emulators'), npm_config_cache: path.join(tools, 'npm-cache') };
const run = (cmd) => { const r = spawnSync(cmd, { stdio: 'inherit', shell: true, env }); return r.status === 0; };
const start = (cmd, name) => { const c = spawn(cmd, { stdio: 'inherit', shell: true, env, detached: false }); children.push(c); c.on('exit', (code) => { if (!closing) fail(`${name} stopped (code ${code}).`); }); return c; };
const javaVersion = (bin) => { const r = spawnSync(bin, ['-version'], { encoding: 'utf8' }); const m = /version "(\d+)/.exec(`${r.stderr ?? ''}${r.stdout ?? ''}`); return m ? Number(m[1]) : 0; };

if (Number(process.versions.node.split('.')[0]) < 22) fail(`Node 22 or newer is needed. You have ${process.versions.node}. Get it from https://nodejs.org`);
fs.mkdirSync(tools, { recursive: true });
const first = !fs.existsSync(path.join(root, 'node_modules', '.package-lock.json'));
if (first) { const s = fs.statfsSync(root), free = (s.bavail * s.bsize) / 1e9; if (free < 3) fail(`this drive has ${free.toFixed(1)} GB free and setup needs about 3 GB.`); }

// ---------- Emulators already running from an earlier start are reused ----------
const reuse = (await open(9099)) && (await open(8080)) && (await open(9199)) && (await fetch('http://127.0.0.1:9099/').then((r) => r.json()).then((j) => !!j.authEmulator, () => false));
reused = reuse;
for (const [port, what] of [...(reuse ? [] : [[9099, 'sign-in emulator'], [8080, 'database emulator'], [9199, 'file storage emulator']]), [8787, 'API'], [5173, 'web app']]) if (await open(port)) fail(`another program is using port ${port}, which the ${what} needs. Close it and try again.`);

if (first) { say('Installing packages. This happens once and takes a few minutes'); if (!run('npm ci --no-audit --no-fund')) fail('the packages did not install. The messages above say why.'); }
if (!fs.existsSync('.env')) fs.copyFileSync('.env.example', '.env');

if (!reuse) {
  // ---------- Java, for Google's emulators ----------
  const local = () => { const d = path.join(tools, 'java'); if (!fs.existsSync(d)) return null; const home = fs.readdirSync(d).map((n) => path.join(d, n)).find((n) => fs.existsSync(path.join(n, 'bin', win ? 'java.exe' : 'java'))); return home ?? null; };
  if (javaVersion('java') < 25 && !local()) {
    if (!win) fail('Java 25 or newer is needed. Get it from https://adoptium.net');
    say('Downloading Java 25 from Adoptium into this folder. This happens once'); const zip = path.join(tools, 'java.zip');
    const r = await fetch('https://api.adoptium.net/v3/binary/latest/25/ga/windows/x64/jre/hotspot/normal/eclipse').catch(() => null); if (!r?.ok) fail('Java could not be downloaded. Check your connection, or install Java 25 from https://adoptium.net and try again.');
    else { fs.writeFileSync(zip, Buffer.from(await r.arrayBuffer())); fs.mkdirSync(path.join(tools, 'java'), { recursive: true }); if (!run(`tar -xf "${zip}" -C "${path.join(tools, 'java')}"`) || !local()) fail('Java could not be unpacked.'); fs.rmSync(zip, { force: true }); }
  }
  const home = javaVersion('java') >= 25 ? null : local(); if (home) { env.JAVA_HOME = home; const key = Object.keys(env).find((k) => k.toLowerCase() === 'path') ?? 'PATH'; env[key] = path.join(home, 'bin') + path.delimiter + (env[key] ?? ''); }
  say('Starting the local sign-in, database and file storage'); const data = fs.existsSync('.emulator-data') ? ' --import=.emulator-data' : '';
  const cfg = JSON.parse(fs.readFileSync('firebase.json', 'utf8')); cfg.emulators.ui = { enabled: false }; fs.writeFileSync('firebase.local.json', JSON.stringify(cfg, null, 2)); // same rules, without the extra admin page
  start(`npx firebase emulators:start --config firebase.local.json --project demo-agentworld --only auth,firestore,storage${data} --export-on-exit=.emulator-data`, 'The local Firebase');
  await until(9099, 'Local sign-in', 240); await until(8080, 'The local database', 240); await until(9199, 'Local file storage', 240); await new Promise((r) => setTimeout(r, 2500));
}
if (!closing) { say('Creating the test accounts'); if (!run('npm run seed')) fail('the test accounts could not be created.'); }
if (!closing) { say('Starting AgentWorld'); start('npm run dev -w server', 'The API'); start('npm run dev -w web -- --strictPort', 'The web app'); await until(8787, 'The API', 90); await until(5173, 'The web app', 90); }
if (!closing) {
  say('AgentWorld is running at http://localhost:5173\n\n  Sign in with  ayertey@example.test\n  Password      agentworld-demo   (local test account)\n\n  Keep this window open. Press Ctrl+C to stop.\n');
  if (win) spawn('cmd', ['/c', 'start', '', 'http://localhost:5173'], { stdio: 'ignore' });
}
