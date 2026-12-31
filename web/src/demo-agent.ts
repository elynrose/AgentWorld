// The agent on the hosted page: the user's settings, kept in this browser, and a scripted mission that follows them.
import { create } from 'zustand';
import { vendorTerms, STANDARD_ORDER } from '../../server/src/world/vendors';
import { DEFAULT_RULES, type AgentRules, type Gate } from '../../shared/src/rules';
import type { Vec2 } from '../../shared/src/types';
import { BOOTHS, CHARACTERS, findPath, getPlace, pathLength, type Booth } from '../../shared/src/world';
import { whereIs } from './expo/Scene';
import { get, set } from './lib/store';

export interface Setup { name: string; character: string; company: string; jobTitle: string; email: string; phone: string; sector: string; count: number; discount: number; question: string; rules: AgentRules }
export interface Result { company: string; boothId: string; rep: string; outcome: 'saved' | 'over' | 'skipped'; total: number; discount: number; warranty: number; delivery: number; contact: string; followUp: string; meeting: string }
export interface Request { id: number; boothId: string; gate: Gate; text: string; status: 'pending' | 'approved' | 'declined' }
const KEY = 'agentworld-setup', START: Setup = { name: 'Ayertey', character: 'ayertey', company: '', jobTitle: '', email: '', phone: '', sector: 'Commercial gym equipment', count: 5, discount: 20, question: '', rules: DEFAULT_RULES };
export const SECTORS = [...new Set(BOOTHS.filter((b) => !b.bookable).map((b) => b.sector))].sort();
function restore(): Setup {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Setup>, ok = { ...START, ...s, rules: { ...DEFAULT_RULES, ...s.rules, gates: { ...DEFAULT_RULES.gates, ...s.rules?.gates } } };
    if (!CHARACTERS.some((c) => c.id === ok.character)) ok.character = START.character; if (!SECTORS.includes(ok.sector)) ok.sector = START.sector; return ok;
  } catch { return START; }
}

export const sellers = (sector: string) => BOOTHS.filter((b) => b.sector === sector).sort((a, b) => a.number.localeCompare(b.number));
export const useAgent = create<{ setup: Setup; kept: boolean; running: boolean; results: Result[]; requests: Request[]; asking: { id: number; until: number } | null }>()(() => ({ setup: restore(), kept: true, running: false, results: [], requests: [], asking: null }));
const me = () => useAgent.getState().setup, dress = (s: Setup) => set({ profile: { displayName: s.name.trim() || 'My agent', characterId: s.character } as never });
export const agentName = () => me().name.trim() || 'My agent';
export function change(p: Partial<Setup>) {
  const setup = { ...me(), ...p }; let kept = true; try { localStorage.setItem(KEY, JSON.stringify(setup)); } catch { kept = false; }
  useAgent.setState({ setup, kept }); dress(setup);
}
export const changeRules = (p: Partial<AgentRules>) => change({ rules: { ...me().rules, ...p } });
export const usd = (n: number) => `$${Math.round(n).toLocaleString('en-US')}`;
dress(me());

const patch = (boothId: string, p: Partial<Result>) => useAgent.setState((s) => ({ results: s.results.map((r) => (r.boothId === boothId ? { ...r, ...p } : r)) }));
const FIELD: Partial<Record<Gate, [keyof Result, string]>> = { shareContact: ['contact', 'Contact details swapped'], followUp: ['followUp', 'Follow-up call agreed for next week'], booking: ['meeting', 'Meeting booked at their stand, 15:30'] };
export function answer(id: number, yes: boolean) {
  const q = useAgent.getState().requests.find((r) => r.id === id); if (!q || q.status !== 'pending') return; const [field, text] = FIELD[q.gate]!;
  useAgent.setState((s) => ({ requests: s.requests.map((r) => (r.id === id ? { ...r, status: yes ? 'approved' : 'declined' } : r)) })); patch(q.boothId, { [field]: yes ? text : '' });
}
export const ANSWER_MS = 20_000;
let asked = 0;
export const later = () => useAgent.setState({ asking: null });
type Reply = 'allow' | 'never' | 'yes' | 'no' | 'later' | 'stopped';
/** Applies one rule. "Ask" shows the question and waits; with no answer in time, it stays in Results and the agent moves on. */
async function gate(g: Gate, b: Booth, text: string, turn: number): Promise<Reply> {
  const mode = me().rules.gates[g], [field, done] = FIELD[g]!; patch(b.id, { [field]: mode === 'allow' ? done : mode === 'ask' ? 'waiting' : '' }); if (mode !== 'ask') return mode;
  const id = ++asked, until = performance.now() + ANSWER_MS; useAgent.setState((s) => ({ requests: [...s.requests, { id, boothId: b.id, gate: g, text, status: 'pending' }], asking: { id, until } })); set({ status: `${agentName()} is waiting for your answer` });
  for (;;) {
    await wait(120); if (turn !== run) return 'stopped'; const { requests, asking } = useAgent.getState(), status = requests.find((q) => q.id === id)!.status;
    if (status !== 'pending' || asking?.id !== id || performance.now() > until) { later(); set({ status: `At ${b.company}` }); return status === 'approved' ? 'yes' : status === 'declined' ? 'no' : 'later'; }
  }
}

let run = 0;
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
/** Walks to a place. Resolves false when something else took over. */
export async function go(id: string, turn = ++run): Promise<boolean> {
  const s = get(), from: Vec2 = whereIs(s.position, s.walk).position, place = getPlace(id)!, path = findPath(s.walk ? s.position : from, place.position); if (!path) return false;
  const ms = (pathLength(path) / 2.4) * 1000; set({ walk: { points: path, startedAt: performance.now(), durationMs: ms }, placeId: null, speech: null, selection: null, status: `Walking to ${place.name}` });
  await wait(ms); if (turn !== run) return false; set({ walk: null, position: place.position, placeId: id, status: `At ${place.name}` }); return true;
}
export function stop() {
  run++; useAgent.setState({ running: false, asking: null }); const s = get();
  set({ walk: null, position: s.walk ? whereIs(s.position, s.walk).position : s.position, speech: null, status: 'Stopped.' });
}
export async function mission() {
  if (get().walk) stop(); const turn = ++run, { sector } = me(), list = sellers(sector); let met = 0; const want = Math.min(me().count, list.length);
  useAgent.setState({ running: true, results: [], requests: [], asking: null }); set({ camera: 'follow', tracking: true, selection: null });
  const talk = async (b: Booth, lines: [who: 'agent' | 'rep', text: string][]) => { for (const [who, text] of lines) { set({ speech: { boothId: b.id, speaker: who, name: who === 'agent' ? agentName() : b.rep, text } }); await wait(1200 + text.length * 38); if (turn !== run) return false; } return true; };
  for (const b of list) {
    if (met >= want) break;
    const v = vendorTerms(b), base: Result = { company: b.company, boothId: b.id, rep: b.rep, outcome: 'skipped', total: 0, discount: 0, warranty: v.warrantyYears, delivery: v.deliveryDays, contact: '', followUp: '', meeting: '' };
    if (me().rules.avoidCompanies.includes(b.company)) { useAgent.setState((s) => ({ results: [...s.results, base] })); set({ status: `Skipped ${b.company}. Your rules say to avoid them.` }); await wait(1800); if (turn !== run) return; continue; }
    if (!(await go(b.id, turn))) return; await wait(700); if (turn !== run) return; met++;
    const order = v.products.map((p) => ({ price: p.price, qty: b.keywords.includes('gym') ? STANDARD_ORDER[p.sku.split('-')[1]!.slice(0, 2)] ?? 1 : 1 })), units = order.reduce((n, o) => n + o.qty, 0), full = order.reduce((n, o) => n + o.qty * o.price, 0);
    const most = Math.round(v.maxDiscountPct * (units >= 10 ? 1 : units >= 5 ? 0.8 : 0.5) * 10) / 10, s = me(), discount = Math.min(s.discount, most), total = full * (1 - discount / 100), from = s.company.trim() ? ` from ${s.company.trim()}` : '';
    if (!(await talk(b, [['agent', `Hello, I am the agent for ${agentName()}${from}. Could I have your catalogue?`], ['rep', `Welcome to ${b.company}. Here it is. Everything has a ${v.warrantyYears}-year warranty.`], ['agent', `We need ${units} units. Can you do ${s.discount}% off?`], ['rep', discount === s.discount ? `${discount}% works. That comes to ${usd(total)}.` : `${discount}% is my final offer. That comes to ${usd(total)}.`]]))) return;
    const limit = me().rules.maxQuoteTotal, over = limit !== null && total > limit; useAgent.setState((x) => ({ results: [...x.results, { ...base, outcome: over ? 'over' : 'saved', total, discount }] }));
    if (over) { if (!(await talk(b, [['agent', `Thank you, but that is above my limit of ${usd(limit)}. I cannot accept it.`]]))) return; set({ speech: null, status: `Turned down ${b.company}: over your limit.` }); await wait(1200); if (turn !== run) return; continue; }
    if (me().question.trim() && !(await talk(b, [['agent', me().question.trim()], ['rep', 'I will put the answer in writing with your quotation.']]))) return;
    const ask = () => me().rules.gates, hold = 'One moment, let me check that.', missed = 'I have no answer yet. You will hear from us.';
    if (!(await talk(b, ask().shareContact === 'allow' ? [['agent', 'Here is our contact card. May I have yours?'], ['rep', 'Of course. Here you go.']] : [['rep', 'Could I have your contact details?'], ...(ask().shareContact === 'ask' ? [['agent', hold] as ['agent', string]] : [])]))) return;
    const share = await gate('shareContact', b, `Swap contact details with ${b.rep} at ${b.company}?`, turn); if (share === 'stopped') return;
    if (share !== 'allow' && !(await talk(b, share === 'yes' ? [['agent', 'Yes. Here is our contact card.'], ['rep', 'Thank you. Here is mine.']] : [['agent', share === 'later' ? missed : share === 'no' ? 'Sorry, not this time.' : 'Sorry, I am not allowed to share those.']]))) return;
    if (!(await talk(b, [['rep', 'Shall we have a call next week?'], ...(ask().followUp === 'ask' ? [['agent', hold] as ['agent', string]] : [])]))) return;
    const follow = await gate('followUp', b, `Agree to a follow-up call with ${b.rep} at ${b.company} next week?`, turn); if (follow === 'stopped') return;
    if (!(await talk(b, [['agent', follow === 'allow' || follow === 'yes' ? 'Yes, please put it in the calendar.' : follow === 'later' ? missed : 'No follow-ups for now, thank you.']]))) return;
    set({ speech: null, status: `Saved the ${b.company} quotation. ${met} of ${want}` }); await wait(900); if (turn !== run) return;
  }
  const best = useAgent.getState().results.filter((r) => r.outcome === 'saved').sort((a, b) => a.total - b.total)[0], b = best && BOOTHS.find((x) => x.id === best.boothId);
  if (b && (await gate('booking', b, `Book a meeting with ${b.rep} at ${b.company} today at 15:30? They gave the lowest total.`, turn)) === 'stopped') return;
  run++; useAgent.setState({ running: false }); set({ speech: null, status: best ? `Mission complete. Lowest total: ${best.company}, ${usd(best.total)}.` : 'Mission complete. No quotation fitted your rules.' });
}
