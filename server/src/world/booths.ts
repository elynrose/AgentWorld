import { setTimeout as sleep } from 'node:timers/promises';
import type { DocCategory } from '../../../shared/src/types';
import { boothLocation, type Booth } from '../../../shared/src/world';
import { creditObjective, logActivity } from '../activity';
import { ingestDocument, readBytes, type StoredDocument } from '../documents/service';
import { usd } from '../documents/extract';
import { config } from '../config';
import { conflict, invalid } from '../errors';
import { getBoothDesign, getLease, standard } from '../exhibition/service';
import { userRef } from '../firebase';
import { publish } from '../realtime';
import { cataloguePdf, priceDeal, quotationPdf } from './pdf';
import { getLive, saveLive, type Deal } from './runtime';
import { vendorTerms } from './vendors';

async function atBooth(uid: string, boothId: string) {
  const booth = standard(boothId), live = await getLive(uid);
  if (live.placeId !== boothId) throw conflict(`Your agent is not at this booth. Walk to ${boothLocation(booth)} first.`, 'not_at_booth');
  return { booth, live };
}
const staffed = (b: Booth) => { if (b.bookable) throw conflict('This booth is run by another attendee. Message them with talk_to_attendee instead.', 'attendee_booth'); };
/** Shows a line of dialogue and leaves time to read it before the conversation moves on. */
const say = async (uid: string, b: Booth, speaker: 'agent' | 'rep', name: string, text: string) => {
  publish(uid, { type: 'dialogue', boothId: b.id, speaker, name, text });
  await sleep(Math.min(4800, 800 + text.length * 34) / config.WORLD_SPEED);
};

export async function talkToRep(uid: string, agentName: string, boothId: string, message: string, missionId?: string) {
  const { booth, live } = await atBooth(uid, boothId);
  staffed(booth);
  const v = vendorTerms(booth);
  await say(uid, booth, 'agent', agentName, message);
  live.talked.add(boothId);
  const wants = (re: RegExp) => re.test(message);
  const reply = [
    `Hello, I'm ${booth.rep} from ${booth.company}.`,
    wants(/warrant|guarantee/i) ? `Everything carries a ${v.warrantyYears}-year warranty.` : null,
    wants(/deliver|ship|lead time/i) ? `Delivery takes ${v.deliveryDays} days.` : null,
    wants(/price|discount|quote|negotiat|cost/i) ? 'Tell me the quantities and I can look at a volume price.' : null,
    wants(/catalog|brochure|document/i) ? "Yes, here's our catalogue. Take a copy." : 'Our catalogue has the full range if you would like a copy.',
  ].filter(Boolean).join(' ');
  await say(uid, booth, 'rep', booth.rep, reply);
  await Promise.all([saveLive(live), creditObjective(uid, missionId, 'meet', boothId),
    logActivity(uid, { activityType: 'conversation', description: `Spoke with ${booth.rep} of ${booth.company}`, location: boothLocation(booth), missionId: missionId ?? null, result: reply.slice(0, 300) })]);
  return { representative: booth.rep, company: booth.company, reply, available: ['catalogue', 'quotation (after negotiate_price)'], products: v.products.map(({ sku, name, spec, price }) => ({ sku, name, spec, listPrice: price })) };
}

/** Three rounds at most; each one moves closer to the vendor's limit. */
export async function negotiate(uid: string, agentName: string, boothId: string, items: Deal['items'], targetPct: number, missionId?: string) {
  const { booth, live } = await atBooth(uid, boothId);
  staffed(booth);
  if (!live.talked.has(boothId)) throw conflict('Speak with the representative before negotiating.', 'talk_first');
  const v = vendorTerms(booth);
  for (const i of items) if (!v.products.some((p) => p.sku === i.sku)) throw invalid(`${booth.company} does not sell ${i.sku}.`, 'unknown_sku');
  const round = Math.min(3, (live.deals[boothId]?.round ?? 0) + 1);
  const units = items.reduce((s, i) => s + i.qty, 0), volume = units >= 10 ? 1 : units >= 5 ? 0.8 : 0.5;
  const offer = Math.max(live.deals[boothId]?.discountPct ?? 0, Math.round(v.maxDiscountPct * volume * [0.55, 0.8, 1][round - 1]! * 10) / 10);
  const agreed = targetPct <= offer, discountPct = agreed ? targetPct : offer;
  live.deals[boothId] = { round, discountPct, items, agreedAt: Date.now() };
  const { list, total } = priceDeal(booth, live.deals[boothId]!);
  await say(uid, booth, 'agent', agentName, `We need ${units} units. Can you do ${targetPct}% off?`);
  const reply = agreed ? `${discountPct}% works. Total ${usd(total)}.` : round === 3 ? `${discountPct}% is my final offer. That is ${usd(total)}.` : `I can offer ${discountPct}% at that volume.`;
  await say(uid, booth, 'rep', booth.rep, reply);
  await Promise.all([saveLive(live), logActivity(uid, { activityType: 'negotiation', description: `Negotiated ${discountPct}% off with ${booth.company}`, location: boothLocation(booth), missionId: missionId ?? null, result: `${usd(total)}` })]);
  return { round, reply, discountPct, listTotal: list, offeredTotal: total, final: agreed || round === 3, next: 'Collect the quotation with collect_document, or negotiate again if this is not final.' };
}

export async function collectFromBooth(uid: string, agentName: string, boothId: string, kind: 'catalogue' | 'quotation', missionId?: string): Promise<StoredDocument & { alreadySaved?: boolean }> {
  const { booth, live } = await atBooth(uid, boothId);
  const source = { boothId, location: boothLocation(booth) };
  if (booth.bookable) {
    const lease = await getLease(boothId), pub = await getBoothDesign(boothId);
    const m = lease?.materials.find((x) => x.kind === kind || (kind === 'catalogue' && x.kind === 'brochure'));
    if (!lease || !pub || !m) throw conflict('This booth has not put out a document of that kind.', 'nothing_to_collect');
    const { doc, bytes } = await readBytes(lease.uid, m.documentId);
    return ingestDocument(uid, { bytes, fileName: doc.fileName, title: `${pub.design.company}: ${m.title}`, category: m.kind as DocCategory, collectedBy: agentName, missionId, source: { ...source, company: pub.design.company }, tags: pub.design.sector ? [pub.design.sector] : [] });
  }
  if (!live.talked.has(boothId)) throw conflict('Speak with the representative before collecting documents.', 'talk_first');
  const slug = booth.company.toLowerCase().replace(/[^a-z0-9]+/g, '-'), common = { collectedBy: agentName, missionId, source: { ...source, company: booth.company, person: booth.rep }, tags: [booth.sector.toLowerCase()] };
  if (kind === 'catalogue') return ingestDocument(uid, { ...common, bytes: await cataloguePdf(booth), fileName: `${slug}-catalogue.pdf`, title: `${booth.company} ${booth.sector.replace(/\b[a-z]/g, (c) => c.toUpperCase())} Catalogue`, category: 'catalogue' });
  const deal = live.deals[boothId];
  if (!deal) throw conflict('Negotiate a price first, then collect the quotation.', 'negotiate_first');
  const customer = (await userRef(uid).get()).get('displayName') as string;
  return ingestDocument(uid, { ...common, bytes: await quotationPdf(booth, deal, customer), fileName: `${slug}-quotation.pdf`, title: `${booth.company} Quotation`, category: 'quotation' });
}
