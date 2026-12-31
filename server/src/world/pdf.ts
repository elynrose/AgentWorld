import PDFDocument from 'pdfkit';
import { boothLocation, type Booth } from '../../../shared/src/world';
import { usd } from '../documents/extract';
import type { Deal } from './runtime';
import { vendorTerms } from './vendors';

type Doc = InstanceType<typeof PDFDocument>;
function render(title: string, created: Date, draw: (d: Doc) => void): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    // A fixed creation date makes the same document produce the same bytes, so duplicates are recognised.
    const d = new PDFDocument({ size: 'A4', margin: 50, info: { Title: title, Producer: 'AgentWorld', CreationDate: created, ModDate: created } });
    const parts: Buffer[] = [];
    d.on('data', (p: Buffer) => parts.push(p)); d.on('end', () => resolve(Buffer.concat(parts))); d.on('error', reject);
    draw(d); d.end();
  });
}
function header(d: Doc, b: Booth, kind: string) {
  const dark = b.color;
  d.rect(0, 0, d.page.width, 120).fill(dark);
  d.fillColor(b.accent).font('Helvetica-Bold').fontSize(26).text(b.company, 50, 38);
  d.font('Helvetica').fontSize(12).text(kind, 50, 74);
  d.fillColor('#1b1d22').fontSize(10.5);
  d.y = 145; d.x = 50;
}
function table(d: Doc, widths: number[], rows: string[][], rightFrom: number) {
  rows.forEach((row, r) => {
    const y = d.y;
    if (y > 760) { d.addPage(); }
    const top = d.y;
    if (r === 0) d.rect(46, top - 5, 503, 21).fill('#eceef2');
    let x = 50;
    d.fillColor('#1b1d22').font(r === 0 ? 'Helvetica-Bold' : 'Helvetica').fontSize(9.5);
    let h = 0;
    row.forEach((c, i) => {
      const w = widths[i]! - 10;
      h = Math.max(h, d.heightOfString(c, { width: w }));
      d.text(c, x, top, { width: w, align: i >= rightFrom ? 'right' : 'left' });
      x += widths[i]!;
    });
    d.y = top + h + 10;
    if (r) d.moveTo(46, d.y - 6).lineTo(549, d.y - 6).lineWidth(0.5).strokeColor('#d5d8de').stroke();
  });
  d.x = 50; d.moveDown(0.8);
}

export function cataloguePdf(b: Booth): Promise<Buffer> {
  const v = vendorTerms(b), title = `${b.company} ${b.sector} Catalogue`;
  return render(title, new Date('2027-01-04T09:00:00Z'), (d) => {
    header(d, b, `${b.sector} catalogue 2027`);
    d.text(v.about, { width: 495 }).moveDown();
    d.text(`Contact: ${b.rep}, ${boothLocation(b)}`).moveDown(1.2);
    table(d, [80, 165, 160, 98], [['Code', 'Product', 'Specification', 'List price'], ...v.products.map((p) => [p.sku, p.name, p.spec, usd(p.price)])], 3);
    d.font('Helvetica-Bold').fontSize(12).text('Terms').moveDown(0.3).font('Helvetica').fontSize(10.5);
    d.text(`Warranty: ${v.warrantyYears} years on parts and labour`).text(`Delivery: ${v.deliveryDays} days from order`).text('Prices exclude tax. Volume pricing is available on request.');
  });
}
export function priceDeal(b: Booth, deal: Pick<Deal, 'items' | 'discountPct'>) {
  const v = vendorTerms(b);
  const lines = deal.items.map(({ sku, qty }) => { const p = v.products.find((x) => x.sku === sku)!; return { ...p, qty, unit: Math.round(p.price * (1 - deal.discountPct / 100) * 100) / 100 }; });
  const list = lines.reduce((s, l) => s + l.price * l.qty, 0), total = Math.round(lines.reduce((s, l) => s + l.unit * l.qty, 0) * 100) / 100;
  return { lines, list, total };
}
export function quotationPdf(b: Booth, deal: Deal, customer: string): Promise<Buffer> {
  const v = vendorTerms(b), { lines, list, total } = priceDeal(b, deal), created = new Date(deal.agreedAt);
  return render(`${b.company} Quotation`, created, (d) => {
    header(d, b, 'Quotation');
    d.text(`Quotation number: Q-${b.number}-${String(deal.agreedAt).slice(-6)}`).text(`Date: ${created.toISOString().slice(0, 10)}`).text(`Prepared for: ${customer}`).text(`Prepared by: ${b.rep}, ${boothLocation(b)}`).moveDown(1.2);
    table(d, [80, 175, 50, 95, 103], [['Code', 'Product', 'Qty', 'Unit price', 'Line total'], ...lines.map((l) => [l.sku, l.name, String(l.qty), usd(l.unit), usd(Math.round(l.unit * l.qty * 100) / 100)])], 2);
    d.text(`List value: ${usd(list)}`).text(`Negotiated discount: ${deal.discountPct}%`).font('Helvetica-Bold').fontSize(13).text(`Total: ${usd(total)}`).font('Helvetica').fontSize(10.5).moveDown();
    d.text(`Warranty: ${v.warrantyYears} years on parts and labour`).text(`Delivery: ${v.deliveryDays} days from order`).text('Valid for 30 days. Prices exclude tax.');
  });
}

/** Renders the small Markdown subset agents use for reports: headings, bullets, tables and paragraphs. */
export function reportPdf(title: string, markdown: string): Promise<Buffer> {
  const plain = (s: string) => s.replace(/\*\*|__|`/g, '').replace(/[\u2018\u2019]/g, "'").replace(/[\u201c\u201d]/g, '"').replace(/[^\x20-\xff]/g, '');
  return render(title, new Date(), (d) => {
    d.font('Helvetica-Bold').fontSize(22).fillColor('#1b1d22').text(plain(title)).moveDown(0.8);
    const lines = markdown.split('\n');
    for (let i = 0; i < lines.length; i++) {
      const l = lines[i]!.trim();
      if (!l) continue;
      if (l.startsWith('|')) {
        const rows: string[][] = [];
        while (lines[i]?.trim().startsWith('|')) { const c = lines[i]!.trim().slice(1, -1).split('|').map((x) => plain(x.trim())); if (!c.every((x) => /^:?-+:?$/.test(x))) rows.push(c); i++; }
        i--;
        const n = Math.max(...rows.map((r) => r.length)), first = n > 1 ? 130 : 500;
        table(d, [first, ...Array(n - 1).fill((500 - first) / Math.max(1, n - 1))], rows.map((r) => [...r, ...Array(n - r.length).fill('')]), 1);
      } else if (l.startsWith('#')) d.moveDown(0.5).font('Helvetica-Bold').fontSize(14).text(plain(l.replace(/^#+\s*/, ''))).moveDown(0.3);
      else d.font('Helvetica').fontSize(10.5).text(plain(l.replace(/^[-*]\s+/, '\xb7  ')), { width: 495 }).moveDown(l.startsWith('-') ? 0.2 : 0.6);
    }
  });
}
