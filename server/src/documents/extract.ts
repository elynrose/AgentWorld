import mammoth from 'mammoth';
import { getDocumentProxy } from 'unpdf';
import type { DocumentExtraction, ExtractedProduct } from '../../../shared/src/types';

/** Returns plain text, or null for types that cannot be read yet (spreadsheets, slides, images). */
export async function extractText(bytes: Buffer, extension: string): Promise<string | null> {
  if (['txt', 'md', 'csv'].includes(extension)) return bytes.toString('utf8');
  if (extension === 'docx') return (await mammoth.extractRawText({ buffer: bytes })).value;
  if (extension === 'pdf') return pdfText(bytes);
  return null;
}
/** Rebuilds lines from text positions so that table rows stay on one line, with " | " between columns. */
async function pdfText(bytes: Buffer): Promise<string> {
  const pdf = await getDocumentProxy(new Uint8Array(bytes)), pages: string[] = [];
  for (let n = 1; n <= Math.min(pdf.numPages, 200); n++) {
    const { items } = await (await pdf.getPage(n)).getTextContent();
    const rows = new Map<number, { x: number; end: number; s: string }[]>();
    for (const it of items) {
      if (!('str' in it) || !it.str.trim()) continue;
      const x = it.transform[4] as number, y = Math.round((it.transform[5] as number) / 3);
      const key = [y, y - 1, y + 1].find((k) => rows.has(k)) ?? y;
      if (!rows.has(key)) rows.set(key, []);
      rows.get(key)!.push({ x, end: x + it.width, s: it.str });
    }
    pages.push([...rows].sort((a, b) => b[0] - a[0]).map(([, cells]) => {
      cells.sort((a, b) => a.x - b.x);
      return cells.map((c, i) => (i === 0 ? '' : c.x - cells[i - 1]!.end > 8 ? ' | ' : c.x - cells[i - 1]!.end > 1 ? ' ' : '') + c.s).join('');
    }).join('\n'));
  }
  await pdf.loadingTask.destroy();
  return pages.join('\n\n');
}

const money = (s: string) => Number(s.replace(/[^\d.]/g, ''));
const MONEY = /(?:US)?[$€£]\s?\d[\d,]*(?:\.\d{2})?/g;

/** Rule-based reading: no AI key needed. A model-backed reader can replace this and keep the same output shape. */
export function analyse(text: string, company: string | null): Omit<DocumentExtraction, 'chunkCount'> {
  const products: ExtractedProduct[] = [];
  for (const line of text.split('\n')) {
    const cells = line.split(' | ').map((c) => c.trim());
    const prices = cells.filter((c) => /^(?:US)?[$€£]\s?\d[\d,]*(?:\.\d{2})?$/.test(c));
    if (cells.length < 3 || !prices.length || !/^[A-Z]{2,}[A-Z0-9]*-[A-Z0-9-]+$/.test(cells[0]!)) continue;
    const middle = cells.slice(2, cells.indexOf(prices[0]!));
    const quantity = middle.find((c) => /^\d{1,4}$/.test(c));
    products.push({ sku: cells[0]!, name: cells[1]!, spec: middle.filter((c) => c !== quantity).join(', '), unitPrice: money(prices[0]!), quantity: quantity ? Number(quantity) : null });
  }
  const num = (re: RegExp) => { const m = text.match(re); return m ? money(m[1]!) : null; };
  const terms = {
    warrantyYears: num(/warranty[^\n\d]{0,30}(\d{1,2})[\s-]*year/i) ?? num(/(\d{1,2})[\s-]*year[^\n]{0,20}warranty/i),
    deliveryDays: num(/delivery[^\n\d]{0,30}(\d{1,3})\s*days/i),
    discountPct: num(/discount[^\n\d]{0,30}(\d{1,2}(?:\.\d+)?)\s*%/i),
    total: num(/^\s*(?:grand\s+)?total[^\n$€£]*([$€£][\d,.]+)/im),
  };
  const prices = [...new Set([...text.matchAll(MONEY)].map((m) => money(m[0])))].slice(0, 200);
  const bits = [
    products.length ? `${products.length} products priced from ${usd(Math.min(...products.map((p) => p.unitPrice)))} to ${usd(Math.max(...products.map((p) => p.unitPrice)))}` : null,
    terms.total ? `total ${usd(terms.total)}` : null, terms.discountPct ? `${terms.discountPct}% discount` : null,
    terms.warrantyYears ? `${terms.warrantyYears}-year warranty` : null, terms.deliveryDays ? `delivery in ${terms.deliveryDays} days` : null,
  ].filter(Boolean);
  const firstText = text.split('\n').map((l) => l.trim()).filter((l) => l.length > 40 && !l.includes(' | '))[0] ?? '';
  const summary = [company, bits.join(', ')].filter(Boolean).join(': ') || firstText.slice(0, 280) || 'No readable text was found.';
  return {
    schemaVersion: 1, engine: 'rules-v1', companyName: company, products: products.slice(0, 200), prices, terms,
    summary, keywords: tokens([company, ...products.map((p) => p.name)].join(' ')).slice(0, 40), textLength: text.length,
  };
}
export const usd = (n: number) => `$${n.toLocaleString('en-US', { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 })}`;

const STOP = new Set(['the', 'and', 'for', 'with', 'from', 'that', 'this', 'pdf']);
export function tokens(text: string): string[] {
  return [...new Set(text.toLowerCase().normalize('NFKD').split(/[^\p{L}\p{N}]+/u).filter((w) => w.length > 1 && !STOP.has(w)))];
}
