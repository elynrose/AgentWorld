import { CalendarArrowDown } from 'lucide-react';
import type { Booking } from '../../../shared/src/types';
import { api, saveBlob } from '../lib/api';
import { useList, useMine, type WithId } from '../lib/data';
import { clock, day, toIcs } from '../lib/format';
import { attempt } from '../lib/store';
import { ActionButton, Badge, Button, Empty, Loading, Page } from '../ui/kit';

const startOfToday = new Date(new Date().setHours(0, 0, 0, 0));
const entry = (b: WithId<Booking>) => ({ id: b.id, title: b.title, details: b.details, locationName: b.locationName, start: b.appointmentTime.toDate(), durationMin: b.durationMin });
export default function Calendar() {
  const mine = useMine(), list = useList<Booking>({ path: mine('bookings'), order: 'appointmentTime', dir: 'asc', filters: [['appointmentTime', '>=', startOfToday]], size: 50 });
  const active = list.items.filter((b) => b.status === 'confirmed'), days = [...Map.groupBy(active, (b) => day(b.appointmentTime))];
  return <Page title="Calendar" intro="Meetings your agent booked, follow-ups you both agreed to, and your talks." action={active.length > 0 && <Button onClick={() => saveBlob(toIcs(active.map(entry)), 'agentworld-calendar.ics')}><CalendarArrowDown size={17} aria-hidden />Export all</Button>}>
    {list.loading ? <Loading /> : days.length === 0 ? <Empty title="Nothing coming up">Agree a follow-up with someone you meet, or book a meeting from a vendor's booth.</Empty> : <div className="space-y-7">{days.map(([d, items]) => <section key={d}><h2 className="mb-2.5 text-[17px] font-semibold">{d}</h2><ul className="overflow-hidden rounded-2xl border border-line bg-panel">{items.map((b) => <li key={b.id} className="grid gap-x-5 gap-y-2 border-b border-line p-4 last:border-0 sm:grid-cols-[96px_1fr_auto] sm:items-center"><p className="font-semibold tabular-nums">{clock(b.appointmentTime)}</p><div><p className="font-medium">{b.title} <Badge tone={b.kind === 'follow_up' ? 'ok' : b.kind === 'talk' ? 'warn' : 'info'}>{b.kind === 'follow_up' ? 'Follow-up' : b.kind === 'talk' ? 'Your talk' : 'Meeting'}</Badge></p><p className="text-[14px] text-muted">{[b.withName && `With ${b.withName}`, b.locationName, `${b.durationMin} min`].filter(Boolean).join(', ')}</p>{b.details && <p className="mt-1">{b.details}</p>}</div><div className="flex gap-2"><Button onClick={() => saveBlob(toIcs([entry(b)]), 'event.ics')}>Export</Button><ActionButton tone="danger" run={() => attempt(() => api('DELETE', `/bookings/${b.id}`), 'Removed from your calendar.')}>Remove</ActionButton></div></li>)}</ul></section>)}</div>}
  </Page>;
}
