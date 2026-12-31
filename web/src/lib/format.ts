import type { Time } from '../../../shared/src/types';

export const when = (t: Time | null | undefined) => (t ? t.toDate().toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : 'Just now');
export const day = (t: Time) => t.toDate().toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' });
export const clock = (t: Time) => t.toDate().toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
export const size = (n: number) => (n < 1024 ? `${n} B` : n < 1048576 ? `${Math.round(n / 1024)} KB` : `${(n / 1048576).toFixed(1)} MB`);
export function ago(t: Time | null | undefined): string {
  const s = Math.max(0, (Date.now() - (t?.toMillis() ?? Date.now())) / 1000);
  return s < 60 ? 'just now' : s < 3600 ? `${Math.floor(s / 60)} min ago` : s < 86400 ? `${Math.floor(s / 3600)} h ago` : when(t);
}
/** Local value for <input type="datetime-local">. */
export const localInput = (d: Date) => new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);

const stamp = (d: Date) => d.toISOString().replace(/[-:]|\.\d{3}/g, '');
const esc = (s: string) => s.replace(/([\\;,])/g, '\\$1').replace(/\n/g, '\\n');
export interface CalendarEntry { id: string; title: string; details: string; locationName: string; start: Date; durationMin: number }
export const toIcs = (items: CalendarEntry[]) => new Blob([['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//AgentWorld//EN', ...items.flatMap((e) => ['BEGIN:VEVENT', `UID:${e.id}@agentworld`, `DTSTAMP:${stamp(new Date())}`, `DTSTART:${stamp(e.start)}`, `DTEND:${stamp(new Date(e.start.getTime() + e.durationMin * 60_000))}`, `SUMMARY:${esc(e.title)}`, `LOCATION:${esc(e.locationName)}`, `DESCRIPTION:${esc(e.details)}`, 'END:VEVENT']), 'END:VCALENDAR', ''].join('\r\n')], { type: 'text/calendar' });
