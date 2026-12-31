import type { Server } from 'node:http';
import { WebSocket, WebSocketServer } from 'ws';
import type { LiveEvent } from '../../shared/src/types';
import { verifyAgent, verifyUser } from './auth/principal';
import { config } from './config';
import { redis } from './limits';

const rooms = new Map<string, Set<WebSocket>>();
const CHANNEL = 'agentworld:live';
const sub = redis?.duplicate();
if (sub) {
  void sub.subscribe(CHANNEL);
  sub.on('message', (_c: string, raw: string) => { const { uid, event } = JSON.parse(raw); route(uid, event); });
}
function deliver(uid: string, event: LiveEvent) {
  const data = JSON.stringify(event);
  for (const ws of rooms.get(uid) ?? []) if (ws.readyState === WebSocket.OPEN) ws.send(data);
}
type Listener = (event: LiveEvent) => void;
const floorListeners: Listener[] = [];
export const onFloorEvent = (fn: Listener) => { floorListeners.push(fn); };
function route(uid: string | null, event: LiveEvent) {
  if (uid) return deliver(uid, event);
  floorListeners.forEach((fn) => fn(event));
  for (const room of rooms.keys()) deliver(room, event);
}
/** Sends an event to everyone on the show floor. */
export function broadcast(event: LiveEvent): void {
  if (redis) void redis.publish(CHANNEL, JSON.stringify({ uid: null, event })).catch(() => route(null, event));
  else route(null, event);
}
export const isConnected = (uid: string) => (rooms.get(uid)?.size ?? 0) > 0;

/** Sends an event to every open tab of one user, across instances when Redis is configured. */
export function publish(uid: string, event: LiveEvent): void {
  if (redis) void redis.publish(CHANNEL, JSON.stringify({ uid, event })).catch(() => deliver(uid, event));
  else deliver(uid, event);
}

/**
 * The realtime API (documented in docs/REALTIME.md). The credential arrives in the first message, not the URL,
 * so it never lands in access logs.
 */
export function attachRealtime(server: Server, onJoin: (uid: string) => Promise<LiveEvent>, onLeave: (uid: string) => void): void {
  const wss = new WebSocketServer({
    server, path: '/live', maxPayload: 8192,
    verifyClient: ({ origin }: { origin?: string }) => !origin || config.WEB_ORIGINS.includes(origin),
  });
  wss.on('connection', (ws) => {
    let uid: string | null = null, alive = true;
    const deadline = setTimeout(() => ws.close(4401, 'Sign-in required'), 8000);
    const beat = setInterval(() => { if (!alive) return ws.terminate(); alive = false; ws.ping(); }, 30_000);
    // Force a fresh token hourly, which also drops revoked sessions.
    const expiry = setTimeout(() => ws.close(4408, 'Reconnect'), 55 * 60_000);
    ws.on('pong', () => { alive = true; });
    ws.on('message', async (raw) => {
      if (uid) return;
      try {
        const msg = JSON.parse(String(raw));
        if (msg.type !== 'auth') throw new Error('auth first');
        // People send a Firebase ID token; agents send their agent key.
        const user = msg.agentKey ? await verifyAgent(String(msg.agentKey)) : await verifyUser(String(msg.token));
        clearTimeout(deadline);
        const ready = await onJoin(user.uid);
        if (ws.readyState !== WebSocket.OPEN) return;
        uid = user.uid;
        if (!rooms.has(uid)) rooms.set(uid, new Set());
        rooms.get(uid)!.add(ws);
        ws.send(JSON.stringify(ready));
      } catch { ws.close(4401, 'Sign-in required'); }
    });
    ws.on('close', () => {
      clearTimeout(deadline); clearTimeout(expiry); clearInterval(beat);
      if (uid) { rooms.get(uid)?.delete(ws); if (!rooms.get(uid)?.size) { rooms.delete(uid); onLeave(uid); } }
    });
    ws.on('error', () => ws.terminate());
  });
}
