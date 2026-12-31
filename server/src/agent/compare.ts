import { usd } from '../documents/extract';

/** Compares suppliers using only what was read from their saved documents. */
export interface SupplierFacts { company: string; listTotal: number | null; total: number | null; discountPct: number | null; warrantyYears: number | null; deliveryDays: number | null; prices: Record<string, number>; sources: string[] }
export interface DetailsLike { documentId: string; title: string; company: string | null; category: string; extracted: { products: { name: string; unitPrice: number; quantity: number | null }[]; terms: { warrantyYears: number | null; deliveryDays: number | null; discountPct: number | null; total: number | null } } | null }

export function gather(docs: DetailsLike[]): SupplierFacts[] {
  const by = new Map<string, SupplierFacts>();
  for (const d of docs) {
    if (!d.company || !d.extracted) continue;
    const f = by.get(d.company) ?? { company: d.company, listTotal: null, total: null, discountPct: null, warrantyYears: null, deliveryDays: null, prices: {}, sources: [] };
    const { products, terms } = d.extracted;
    f.sources.push(d.title);
    f.warrantyYears ??= terms.warrantyYears; f.deliveryDays ??= terms.deliveryDays;
    if (d.category === 'quotation') { f.total = terms.total; f.discountPct = terms.discountPct; } else for (const p of products) f.prices[p.name] = p.unitPrice;
    by.set(d.company, f);
  }
  return [...by.values()].map((f) => ({ ...f, listTotal: Object.keys(f.prices).length ? Object.values(f.prices).reduce((a, b) => a + b, 0) : null }));
}
export const WEIGHTS = { price: 60, warranty: 25, delivery: 15 };
export function rank(all: SupplierFacts[]) {
  const quoted = all.length > 0 && all.every((f) => f.total !== null), price = (f: SupplierFacts) => (quoted ? f.total : f.listTotal);
  const known = all.filter((f) => price(f) !== null);
  const minP = Math.min(...known.map((f) => price(f)!)), maxW = Math.max(1, ...known.map((f) => f.warrantyYears ?? 0)), minD = Math.min(...known.map((f) => f.deliveryDays ?? 365));
  const scored = known.map((f) => ({ ...f, price: price(f)!, score: Math.round((WEIGHTS.price * minP) / price(f)! + (WEIGHTS.warranty * (f.warrantyYears ?? 0)) / maxW + (WEIGHTS.delivery * minD) / (f.deliveryDays ?? 365)) })).sort((a, b) => b.score - a.score);
  return { basis: quoted ? 'quoted total' as const : 'one of each item at list price' as const, scored };
}
export function comparisonMarkdown(all: SupplierFacts[]): string {
  const { basis, scored } = rank(all);
  if (scored.length < 2) return 'There are not enough priced documents to compare. Collect at least two catalogues first.';
  const best = scored[0]!, cheapest = [...scored].sort((a, b) => a.price - b.price)[0]!;
  const items = [...new Set(scored.flatMap((s) => Object.keys(s.prices)))].filter((n) => scored.filter((s) => n in s.prices).length > 1);
  const out = [
    `**${best.company} offers the best overall value**, scoring ${best.score} out of 100. ${best.company === cheapest.company ? `It is also the cheapest at ${usd(best.price)}.` : `It costs ${usd(best.price)}. ${cheapest.company} is cheaper at ${usd(cheapest.price)}, but scores lower on warranty and delivery combined.`}`,
    '', `| Supplier | ${basis === 'quoted total' ? 'Quoted total' : 'List price, one of each'} | Discount | Warranty | Delivery | Score |`, '| --- | --- | --- | --- | --- | --- |',
    ...scored.map((s) => `| ${s.company} | ${usd(s.price)} | ${s.discountPct !== null ? `${s.discountPct}%` : 'None yet'} | ${s.warrantyYears ? `${s.warrantyYears} years` : 'Not stated'} | ${s.deliveryDays ? `${s.deliveryDays} days` : 'Not stated'} | ${s.score} |`),
  ];
  if (items.length) out.push('', '## List prices by item', '', `| Item | ${scored.map((s) => s.company).join(' | ')} |`, `| --- |${scored.map(() => ' --- |').join('')}`, ...items.map((n) => `| ${n} | ${scored.map((s) => (s.prices[n] ? usd(s.prices[n]!) : 'Not listed')).join(' | ')} |`));
  out.push('', `Scoring: price counts for ${WEIGHTS.price} points, warranty for ${WEIGHTS.warranty} and delivery for ${WEIGHTS.delivery}. Every figure was read from the saved documents.`);
  return out.join('\n');
}
