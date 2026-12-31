import { X } from 'lucide-react';
import { useEffect, useRef, useState, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { useStore } from '../lib/store';

type Tone = 'primary' | 'plain' | 'quiet' | 'danger';
const tones: Record<Tone, string> = {
  primary: 'bg-orange text-ink font-semibold hover:bg-[#ff8f42]', plain: 'bg-raised border border-line hover:border-[#48505f]',
  quiet: 'text-muted hover:text-text hover:bg-raised', danger: 'text-red border border-line hover:border-red',
};
export function Button({ tone = 'plain', busy, className = '', children, disabled, ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { tone?: Tone; busy?: boolean }) {
  return <button type="button" {...rest} disabled={disabled || busy} aria-busy={busy} className={`inline-flex min-h-[40px] items-center justify-center gap-2 rounded-[10px] px-3.5 py-2 text-[14px] leading-tight transition-colors disabled:opacity-50 ${tones[tone]} ${className}`}>{children}</button>;
}
/** A button that shows it is working and cannot be pressed twice. */
export function ActionButton({ run, ...rest }: Omit<Parameters<typeof Button>[0], 'onClick' | 'busy'> & { run: () => Promise<unknown> }) {
  const [busy, setBusy] = useState(false);
  return <Button {...rest} busy={busy} onClick={async () => { setBusy(true); try { await run(); } finally { setBusy(false); } }} />;
}
export const Panel = ({ title, action, children, className = '' }: { title?: string; action?: ReactNode; children: ReactNode; className?: string }) => (
  <section className={`rounded-2xl border border-line bg-panel p-4 sm:p-5 ${className}`}>
    {title && <div className="mb-4 flex flex-wrap items-center justify-between gap-3"><h2 className="text-[17px] font-semibold">{title}</h2>{action}</div>}
    {children}
  </section>
);
export const Field = ({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) => (
  <label className="block text-[14px]"><span className="mb-1.5 block text-muted">{label}</span>{children}{hint && <span className="mt-1.5 block text-[13px] text-muted">{hint}</span>}</label>
);
const badge = { ok: 'text-green bg-green/12', warn: 'text-amber bg-amber/12', bad: 'text-red bg-red/12', info: 'text-blue bg-blue/12', none: 'text-muted bg-raised' };
export const Badge = ({ tone = 'none', children }: { tone?: keyof typeof badge; children: ReactNode }) => <span className={`inline-flex shrink-0 items-center rounded-full px-2.5 py-0.5 text-[12.5px] font-medium ${badge[tone]}`}>{children}</span>;
export const Empty = ({ title, children }: { title: string; children?: ReactNode }) => <div className="rounded-2xl border border-dashed border-line px-5 py-10 text-center"><p className="font-semibold">{title}</p><div className="mx-auto mt-1.5 max-w-[46ch] text-muted">{children}</div></div>;
export const Loading = () => <p role="status" className="py-8 text-center text-muted">Loading</p>;
export const ErrorNote = ({ children }: { children: ReactNode }) => <p role="alert" className="rounded-xl border border-red/40 bg-red/10 px-4 py-3">{children}</p>;
export function Page({ title, intro, action, children }: { title: string; intro?: string; action?: ReactNode; children: ReactNode }) {
  useEffect(() => { document.title = `${title} | AgentWorld`; }, [title]);
  return <div className="mx-auto max-w-[1180px] px-4 pb-28 pt-6 sm:px-7 sm:pt-9 lg:pb-12">
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4"><div><h1 className="text-[28px] font-bold leading-tight sm:text-[34px]">{title}</h1>{intro && <p className="mt-1.5 max-w-[62ch] text-muted">{intro}</p>}</div>{action}</div>
    {children}
  </div>;
}
export function Modal({ title, onClose, children, wide }: { title: string; onClose: () => void; children: ReactNode; wide?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { ref.current?.showModal(); }, []);
  return <dialog ref={ref} onClose={onClose} onClick={(e) => { if (e.target === ref.current) ref.current?.close(); }} className={`m-auto max-h-[92dvh] w-[calc(100vw-24px)] ${wide ? 'max-w-[860px]' : 'max-w-[520px]'} rounded-2xl border border-line bg-panel p-0 text-text backdrop:bg-black/70`}>
    <div className="scroll max-h-[92dvh] p-5 sm:p-6"><div className="mb-4 flex items-start justify-between gap-4"><h2 className="text-[20px] font-semibold leading-snug">{title}</h2><button type="button" aria-label="Close" onClick={() => ref.current?.close()} className="-mr-2 -mt-1.5 grid size-10 shrink-0 place-items-center rounded-lg text-muted hover:bg-raised hover:text-text"><X size={20} /></button></div>{children}</div>
  </dialog>;
}
export function Toasts() {
  const toasts = useStore((s) => s.toasts);
  return <div aria-live="polite" className="pointer-events-none fixed inset-x-3 bottom-[calc(150px+env(safe-area-inset-bottom))] z-[60] flex flex-col items-center gap-2 sm:left-auto sm:right-4 sm:items-end lg:bottom-5 lg:right-[250px]">
    {toasts.map((t) => <div key={t.id} className={`toast max-w-[380px] rounded-xl border bg-raised px-4 py-2.5 text-[14px] ${t.tone === 'bad' ? 'border-red/60' : t.tone === 'ok' ? 'border-green/40' : 'border-line'}`}>{t.text}</div>)}
  </div>;
}
/** Renders the small Markdown subset the backend returns, as elements rather than HTML. */
export function Markdown({ text }: { text: string }) {
  const inline = (s: string) => s.split(/(\*\*[^*]+\*\*)/).map((p, i) => (p.startsWith('**') ? <strong key={i}>{p.slice(2, -2)}</strong> : p));
  const out: ReactNode[] = [], lines = text.split('\n');
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i]!.trim();
    if (!l) continue;
    if (l.startsWith('|')) {
      const rows: string[][] = [];
      for (; lines[i]?.trim().startsWith('|'); i++) { const c = lines[i]!.trim().slice(1, -1).split('|').map((x) => x.trim()); if (!c.every((x) => /^-+$/.test(x))) rows.push(c); }
      i--;
      out.push(<div key={i} className="overflow-x-auto"><table><thead><tr>{rows[0]!.map((c, j) => <th key={j}>{c}</th>)}</tr></thead><tbody>{rows.slice(1).map((r, k) => <tr key={k}>{r.map((c, j) => <td key={j}>{inline(c)}</td>)}</tr>)}</tbody></table></div>);
    } else if (l.startsWith('#')) out.push(<h3 key={i} className="pt-2 text-[16px] font-semibold">{l.replace(/^#+\s*/, '')}</h3>);
    else if (l.startsWith('- ')) { const items: string[] = []; for (; lines[i]?.trim().startsWith('- '); i++) items.push(lines[i]!.trim().slice(2)); i--; out.push(<ul key={i} className="list-disc space-y-1.5 pl-5">{items.map((x, j) => <li key={j}>{inline(x)}</li>)}</ul>); }
    else out.push(<p key={i} className="max-w-[72ch]">{inline(l)}</p>);
  }
  return <div className="prose-out space-y-3">{out}</div>;
}
