import { STANDARD_ORDER } from '../world/vendors';
import { asAgent, ToolError, type CallTool } from './client';
import { comparisonMarkdown, gather, rank, type DetailsLike } from './compare';
import { usd } from '../documents/extract';
import { endMission } from './missions';

/** A scripted agent that proves the whole journey without an AI key. Connected AI agents use the same tools. */
export async function runDemoMission(uid: string, missionId: string): Promise<void> {
  try {
    await asAgent(uid, ['world', 'missions', 'documents:read', 'documents:write'], (call) => mission(call, missionId));
  } catch (e) {
    if (e instanceof ToolError && e.code === 'mission_cancelled') return;
    console.error('[demo]', e);
    await endMission(uid, missionId, 'failed', e instanceof ToolError ? e.message : 'The demo agent hit an unexpected problem.');
  }
}
async function mission(call: CallTool, missionId: string) {
  const m = await call('get_mission', { missionId });
  const target = m.objectives[0].target as number, wantsQuotes = m.objectives.some((o: { label: string }) => o.label === 'Get quotations');
  const { vendors } = await call('find_vendors', { query: m.instruction.slice(0, 120) });
  const skipped: string[] = [];
  let met = 0;
  for (const v of vendors) {
    if (met >= target) break;
    try { await call('navigate_to', { placeId: v.boothId, missionId }); } catch (e) {
      if (e instanceof ToolError && e.code === 'blocked_by_user_rule') { skipped.push(`${v.company}: your rules say to avoid it`); continue; }
      throw e;
    }
    const talk = await call('talk_to_representative', { boothId: v.boothId, missionId, message: 'Hello. Could I have your catalogue, and your warranty and delivery terms? We are looking for a volume price.' });
    await call('collect_document', { boothId: v.boothId, kind: 'catalogue', missionId });
    if (wantsQuotes) {
      const items = talk.products.map((p: { sku: string }) => ({ sku: p.sku, qty: STANDARD_ORDER[p.sku.split('-')[1]!.slice(0, 2)] ?? 1 }));
      for (let round = 0; round < 3; round++) if ((await call('negotiate_price', { boothId: v.boothId, items, targetDiscountPct: 20, missionId })).final) break;
      try { await call('collect_document', { boothId: v.boothId, kind: 'quotation', missionId }); } catch (e) {
        if (!(e instanceof ToolError && e.code === 'blocked_by_user_rule')) throw e;
        skipped.push(`${v.company}: the quotation was above your price limit`);
      }
    }
    met++;
  }
  const facts = gather(await readAll(call, { missionId })), body = comparisonMarkdown(facts);
  const report = await call('save_report', { missionId, title: `Report: ${m.instruction.split(/[.!?\n]/)[0].slice(0, 110)}`, markdown: `${body}${skipped.length ? `\n\n## Skipped\n\n${skipped.map((s) => `- ${s}`).join('\n')}` : ''}` });
  const top = facts.length ? rank(facts).scored[0] : undefined;
  await call('complete_mission', { missionId, reportDocumentId: report.documentId, summary: `Met ${met} ${met === 1 ? 'company' : 'companies'} and saved their documents.${top && facts.length > 1 ? ` Best overall value: ${top.company} at ${usd(top.price)}.` : ''}` });
}
export async function readAll(call: CallTool, filter: Record<string, unknown>): Promise<DetailsLike[]> {
  const out: DetailsLike[] = [];
  let cursor: string | undefined;
  do {
    const r = await call('list_my_documents', { ...filter, limit: 50, ...(cursor ? { cursor } : {}) });
    for (const d of r.documents) if (['catalogue', 'quotation', 'price_list'].includes(d.category)) out.push(await call('get_document_details', { documentId: d.documentId }));
    cursor = r.nextCursor ?? undefined;
  } while (cursor && out.length < 60);
  return out;
}

export interface Answer { markdown: string; documents: { documentId: string; title: string; company: string | null; category: string }[] }
/** Answers the library questions in the brief. It matches a few question shapes; it is not a language model. */
export async function answerQuestion(uid: string, question: string, utcOffsetMin: number): Promise<Answer> {
  return asAgent(uid, ['documents:read'], async (call) => {
    const q = question.toLowerCase(), pick = (d: any) => ({ documentId: d.documentId, title: d.title, company: d.company, category: d.category });
    if (/compar|best value|recommend|cheapest|versus|\bvs\b/.test(q)) {
      const latest = (await call('list_my_documents', { category: 'catalogue', limit: 1 })).documents[0];
      if (!latest) return { markdown: 'Your library has no catalogues yet. Send your agent on a mission to collect some.', documents: [] };
      const docs = await readAll(call, latest.missionId ? { missionId: latest.missionId } : {});
      return { markdown: comparisonMarkdown(gather(docs)), documents: docs.map(pick) };
    }
    const category = /quot/.test(q) ? 'quotation' : /catalog/.test(q) ? 'catalogue' : /report/.test(q) ? 'report' : /notes/.test(q) ? 'meeting_notes' : undefined;
    const range: Record<string, string> = {};
    const day = /yesterday/.test(q) ? 1 : /\btoday\b/.test(q) ? 0 : null;
    if (day !== null) {
      const local = new Date(Date.now() - utcOffsetMin * 60_000), start = Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate() - day) + utcOffsetMin * 60_000;
      range.collectedAfter = new Date(start).toISOString(); range.collectedBefore = new Date(start + 86400_000).toISOString();
    }
    const words = q.replace(/[^\p{L}\p{N}\s]/gu, ' ').split(/\s+/).filter((w) => w.length > 2 && !/^(find|show|get|the|from|company|visited|visit|yesterday|today|quotations?|quotes?|catalogues?|catalogs?|reports?|notes|document|documents|that|which|with|for|you|your|collected|have|what|where|open|all|and|please|about|meeting|last|my|did|saved)$/.test(w));
    const { documents } = await call('search_my_documents', { ...(category ? { category } : {}), ...(words.length ? { query: words.join(' ') } : {}), ...range, limit: 10 });
    if (!documents.length) return { markdown: `Nothing in your library matches that${day === 1 ? ' for yesterday' : day === 0 ? ' for today' : ''}.`, documents: [] };
    return { markdown: `${documents.length === 1 ? 'Found it' : `Found ${documents.length} documents`}:\n\n${documents.map((d: any) => `- **${d.title}**${d.summary ? `. ${d.summary}` : ''}`).join('\n')}`, documents: documents.map(pick) };
  });
}
