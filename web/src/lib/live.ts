import type { AttendeePresence, LiveEvent } from '../../../shared/src/types';
import { auth } from './firebase';
import { addLog, get, set, toast, type OnFloor } from './store';

let ws: WebSocket | null = null, stopped = true, retry = 0, timer: ReturnType<typeof setTimeout> | undefined, speechTimer: ReturnType<typeof setTimeout> | undefined;
const url = () => import.meta.env.VITE_WS_URL || `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/live`;
const onFloor = (p: AttendeePresence): OnFloor => ({ p, position: p.position, walk: p.path ? { points: p.path.points, startedAt: performance.now() - p.path.elapsedMs, durationMs: p.path.durationMs } : null });

export function startLive() { stopped = false; connect(); }
export function stopLive() { stopped = true; clearTimeout(timer); ws?.close(); ws = null; }
async function connect() {
  const token = await auth.currentUser?.getIdToken();
  if (stopped || !token) return;
  set({ live: 'connecting' });
  const sock = ws = new WebSocket(url());
  sock.onopen = () => sock.send(JSON.stringify({ type: 'auth', token }));
  sock.onmessage = (m) => handle(JSON.parse(m.data as string) as LiveEvent);
  sock.onclose = () => {
    if (stopped || ws !== sock) return;
    set({ live: 'offline' });
    timer = setTimeout(connect, Math.min(15_000, 800 * 2 ** retry++));
  };
}
function handle(e: LiveEvent) {
  switch (e.type) {
    case 'ready': {
      retry = 0;
      const me = onFloor(e.me);
      set((s) => ({ live: 'online', position: me.position, walk: me.walk, placeId: e.me.placeId, others: Object.fromEntries(e.others.map((p) => [p.card.agentId, onFloor(p)])), session: s.session && { ...s.session, clockOffset: e.serverTime - Date.now() } }));
      break;
    }
    case 'presence': if (e.attendee.card.agentId !== get().profile?.agentId) set((s) => ({ others: { ...s.others, [e.attendee.card.agentId]: onFloor(e.attendee) } })); break;
    case 'left': set((s) => { const { [e.agentId]: _gone, ...others } = s.others; return { others }; }); break;
    case 'path': set({ walk: { points: e.points, startedAt: performance.now() - e.elapsedMs, durationMs: e.durationMs }, placeId: null, destination: e.destinationName, speech: null }); addLog(`Heading to ${e.destinationName}`); break;
    case 'arrived': set({ walk: null, position: e.position, placeId: e.placeId, destination: null }); addLog(`Arrived at ${e.name}`); break;
    case 'dialogue':
      set({ speech: e }); clearTimeout(speechTimer); speechTimer = setTimeout(() => set({ speech: null }), 6500);
      addLog(`${e.name}: ${e.text}`); break;
    case 'document': addLog(`Saved ${e.title}`); toast(`Saved to your library: ${e.title}`); break;
    case 'message': addLog(`${e.name}: ${e.text}`); toast(`${e.name}: ${e.text}`, 'info'); break;
    case 'question': toast(`Question from ${e.from}: ${e.text}`, 'info'); break;
    case 'status': addLog(e.text); toast(e.text, 'info'); break;
  }
}
