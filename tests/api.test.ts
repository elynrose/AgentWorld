import PDFDocument from 'pdfkit';
import { beforeAll, describe, expect, it } from 'vitest';
import { WebSocket } from 'ws';
import { agentFor, mcpRaw, newUser, until, type TestUser } from './helpers';
import { PORT } from './setup';

const h = (name: string, category = 'other') => ({ 'x-file-name': encodeURIComponent(name), 'x-file-category': category, 'content-type': 'application/octet-stream' });
const pdf = (text: string, extra?: (d: PDFKit.PDFDocument) => void) => new Promise<Buffer>((ok) => { const d = new PDFDocument(), p: Buffer[] = []; d.on('data', (x: Buffer) => p.push(x)); d.on('end', () => ok(Buffer.concat(p))); d.text(text); extra?.(d); d.end(); });
type Agent = Awaited<ReturnType<typeof agentFor>>;

describe('ownership across the API and MCP', () => {
  let alice: TestUser, bob: TestUser, a: Agent, b: Agent, docId: string;
  beforeAll(async () => {
    [alice, bob] = await Promise.all([newUser('Alice'), newUser('Bob')]);
    [a, b] = await Promise.all([agentFor(alice), agentFor(bob)]);
    docId = (await alice.api('POST', '/documents', await pdf('Alice private quotation'), h('private.pdf', 'quotation'))).body.documentId;
    expect(docId).toBeTruthy();
  });
  it('the owner can download exactly what was saved', async () => {
    const r = await alice.api<Buffer>('GET', `/documents/${docId}/content`);
    expect(r.status).toBe(200); expect(r.body.subarray(0, 5).toString()).toBe('%PDF-');
  });
  it('another user cannot read, rename or delete it', async () => {
    expect((await bob.api('GET', `/documents/${docId}/content`)).status).toBe(404);
    expect((await bob.api('PATCH', `/documents/${docId}`, { title: 'x' })).status).toBe(404);
    expect((await bob.api('DELETE', `/documents/${docId}`)).status).toBe(404);
  });
  it('another user\'s agent cannot reach it with any document tool', async () => {
    for (const [tool, args] of [['get_document_details', {}], ['retrieve_document', {}], ['retrieve_document', { as: 'file' }], ['create_document_summary', { summary: 'x' }]] as const)
      expect((await b.call(tool, { documentId: docId, ...args })).error, tool).toBe('not_found');
    expect((await b.call('list_my_documents')).data.documents).toEqual([]);
    expect((await b.call('search_my_documents', { query: 'private' })).data.documents).toEqual([]);
    expect((await a.call('list_my_documents')).data.documents).toHaveLength(1);
  });
  it('refuses a UID supplied by an agent, and crafted IDs', async () => {
    for (const k of ['uid', 'userId', 'ownerUid']) expect((await b.call('list_my_documents', { [k]: alice.uid })).error).toBeTruthy();
    expect((await b.call('get_document_details', { documentId: `../../${alice.uid}/documents/${docId}` })).error).toBeTruthy();
    expect((await bob.api('GET', `/documents/${encodeURIComponent(`x/../../${alice.uid}/documents/${docId}`)}/content`)).status).toBe(400);
  });
  it('rejects missing, wrong, revoked and user-type credentials on MCP', async () => {
    expect((await mcpRaw(null)).status).toBe(401);
    expect((await mcpRaw(`awk_${'0'.repeat(16)}_${'0'.repeat(64)}`)).status).toBe(401);
    expect((await mcpRaw(alice.token)).status).toBe(401);
    expect((await mcpRaw(`${a.key.slice(0, -1)}${a.key.endsWith('0') ? '1' : '0'}`)).status).toBe(401);
    const temp = await agentFor(alice);
    expect((await mcpRaw(temp.key)).status).toBe(200);
    expect((await bob.api('DELETE', `/agent/keys/${temp.keyId}`)).status).toBe(404);
    await alice.api('DELETE', `/agent/keys/${temp.keyId}`);
    expect((await mcpRaw(temp.key)).status).toBe(401);
  });
  it('honours read-only keys and email verification', async () => {
    const reader = await agentFor(alice, ['documents:read']);
    expect((await reader.call('list_my_documents')).error).toBeNull();
    expect((await reader.call('create_document_summary', { documentId: docId })).error).toBe('missing_scope');
    const c = await newUser('Carol', { verified: false });
    expect((await c.api('POST', '/agent/keys', { label: 'x' })).body.error.code).toBe('email_unverified');
  });
  it('has all eight document tools from the brief', async () => {
    const names = (await a.client.listTools()).tools.map((t) => t.name);
    for (const t of ['collect_document', 'upload_document', 'list_my_documents', 'search_my_documents', 'get_document_details', 'retrieve_document', 'attach_document_to_mission', 'create_document_summary']) expect(names).toContain(t);
  });
});

describe('file validation', () => {
  let u: TestUser;
  beforeAll(async () => { u = await newUser('Files'); });
  const code = async (bytes: Buffer, name: string) => (await u.api('POST', '/documents', new Uint8Array(bytes), h(name))).body.error?.code ?? 'saved';
  it('accepts real files', async () => { expect(await code(await pdf('hello'), 'a.pdf')).toBe('saved'); expect(await code(Buffer.from('notes, caf\u00e9'), 'n.txt')).toBe('saved'); });
  it('refuses disguised, active and unsupported files', async () => {
    expect(await code(Buffer.from('MZ\x90\0fake exe padding padding padding'), 'a.pdf')).toBe('type_mismatch');
    expect(await code(await pdf('x'), 'a.png')).toBe('type_mismatch');
    expect(await code(Buffer.from('<svg onload=alert(1)>'), 'a.svg')).toBe('unsupported_type');
    expect(await code(Buffer.from('<script>'), 'a.html')).toBe('unsupported_type');
    expect(await code(await pdf('x', (d) => { (d as any)._root.data.OpenAction = (d as any).ref({ S: 'JavaScript', JS: new String('app.alert(1)') }); (d as any)._root.data.OpenAction.end(); }), 'a.pdf')).toBe('active_content');
    expect(await code(Buffer.from('%PDF-1.4 broken'), 'a.pdf')).toBe('unreadable');
    expect(await code(Buffer.from([0x68, 0, 0x69]), 'a.txt')).toBe('type_mismatch');
    expect(await code(Buffer.alloc(0), 'a.txt')).toBe('file_rejected');
  });
  it('enforces the storage allowance and gives space back on delete', async () => {
    const big = (c: string) => Buffer.from(c.repeat(1_200_000));
    const first = await u.api('POST', '/documents', new Uint8Array(big('a')), h('a.txt'));
    expect(first.status).toBe(200); expect(await code(big('b'), 'b.txt')).toBe('quota_exceeded');
    expect((await u.api('DELETE', `/documents/${first.body.documentId}`)).status).toBe(200);
    expect((await u.api('GET', `/documents/${first.body.documentId}/content`)).status).toBe(404);
    expect(await code(big('b'), 'b.txt')).toBe('saved');
  });
});

describe('the demonstration in the brief', () => {
  it('collects five catalogues and five quotations, reports, and answers both questions later', async () => {
    const u = await newUser('Ayertey'), a = await agentFor(u);
    const r = await u.api('POST', '/missions', { runner: 'demo', instruction: 'Find five companies selling commercial gym equipment. Speak with their representatives, collect their catalogues and negotiate the best possible prices.' });
    expect(r.status).toBe(200);
    const m = await until(async () => { const x = (await a.call('get_mission', { missionId: r.body.missionId })).data; return ['completed', 'failed'].includes(x.status) && x; });
    expect(m.status).toBe('completed'); expect(m.progress).toBe(100);
    const cats = (await a.call('list_my_documents', { category: 'catalogue' })).data.documents;
    expect(cats.map((d: any) => d.company).sort()).toEqual(['Fitness Plus', 'FitnessPro', 'Ironclad Supply', 'ProFit Fitness', 'Summit Strength']);
    const fp = cats.find((d: any) => d.company === 'FitnessPro');
    expect(fp).toMatchObject({ title: 'FitnessPro Commercial Gym Equipment Catalogue', location: 'Exhibition Hall A, Booth 104', fileName: 'fitnesspro-catalogue.pdf', person: 'Kwame Mensah', missionId: r.body.missionId });
    const x = (await a.call('get_document_details', { documentId: fp.documentId })).data.extracted;
    expect(x.products).toHaveLength(6); expect(x.products[0]).toMatchObject({ name: 'Commercial treadmill', unitPrice: 4890 }); expect(x.terms).toMatchObject({ warrantyYears: 5, deliveryDays: 21 });
    const quotes = (await a.call('list_my_documents', { category: 'quotation' })).data.documents;
    expect(quotes).toHaveLength(5);
    const q = (await a.call('get_document_details', { documentId: quotes[0].documentId })).data.extracted;
    const sum = q.products.reduce((s: number, p: any) => s + p.unitPrice * p.quantity, 0);
    expect(Math.abs(sum - q.terms.total)).toBeLessThan(0.02);
    expect((await a.call('list_my_documents', { category: 'report' })).data.documents).toHaveLength(1);
    const cmp = (await u.api('POST', '/ask', { question: 'Compare all five catalogues and recommend which supplier offers the best value.', utcOffsetMin: 300 })).body;
    expect(cmp.documents).toHaveLength(10); expect(cmp.markdown).toMatch(/offers the best overall value/);
    console.log(cmp.markdown);
    const find = (await u.api('POST', '/ask', { question: 'Find the Ironclad quotation from today', utcOffsetMin: 0 })).body;
    expect(find.documents.map((d: any) => d.title)).toEqual(['Ironclad Supply Quotation']);
    expect((await u.api('POST', '/ask', { question: 'Find the quotation from the company I visited yesterday.', utcOffsetMin: 0 })).body.documents).toEqual([]);
  });
  it('makes an agent walk and talk before it can collect', async () => {
    const a = await agentFor(await newUser('Order'));
    expect((await a.call('collect_document', { boothId: 'booth-104', kind: 'catalogue' })).error).toBe('not_at_booth');
    await a.call('navigate_to', { placeId: 'booth-104' });
    expect((await a.call('collect_document', { boothId: 'booth-104', kind: 'catalogue' })).error).toBe('talk_first');
    await a.call('talk_to_representative', { boothId: 'booth-104', message: 'Hi' });
    expect((await a.call('collect_document', { boothId: 'booth-104', kind: 'quotation' })).error).toBe('negotiate_first');
    expect((await a.call('collect_document', { boothId: 'booth-104', kind: 'catalogue' })).data.alreadySaved).toBe(false);
    expect((await a.call('collect_document', { boothId: 'booth-104', kind: 'catalogue' })).data.alreadySaved).toBe(true);
  });
});

describe('user rules', () => {
  it('blocks, asks or allows, and runs an approved action exactly once', async () => {
    const u = await newUser('Ruled'), a = await agentFor(u);
    const gates = { message: 'allow', shareDocument: 'never', shareContact: 'ask', followUp: 'ask', booking: 'ask', booth: 'never', speak: 'ask' };
    expect((await u.api('PUT', '/agent/rules', { gates, maxQuoteTotal: 1000, avoidCompanies: ['FitnessPro'], instructions: 'Always be polite.' })).status).toBe(200);
    expect((await agentFor(u)).client.getInstructions()).toContain('Always be polite.');
    expect((await a.call('navigate_to', { placeId: 'booth-104' })).error).toBe('blocked_by_user_rule');
    expect((await a.call('book_booth', { boothId: 'booth-110' })).error).toBe('blocked_by_user_rule');
    const at = new Date(Date.now() + 86400_000).toISOString();
    const w = (await a.call('book_appointment', { boothId: 'booth-101', at })).data;
    expect(w.status).toBe('waiting_for_user');
    expect((await a.call('book_appointment', { boothId: 'booth-101', at })).data.approvalId).toBe(w.approvalId);
    expect((await u.api('POST', `/agent/approvals/${w.approvalId}`, { approve: true })).body.status).toBe('approved');
    expect((await u.api('POST', `/agent/approvals/${w.approvalId}`, { approve: true })).status).toBe(409);
    await a.call('navigate_to', { placeId: 'booth-108' });
    const talk = (await a.call('talk_to_representative', { boothId: 'booth-108', message: 'Hi' })).data;
    await a.call('negotiate_price', { boothId: 'booth-108', items: [{ sku: talk.products[0].sku, qty: 3 }], targetDiscountPct: 5 });
    expect((await a.call('collect_document', { boothId: 'booth-108', kind: 'quotation' })).error).toBe('blocked_by_user_rule');
  });
});

describe('people', () => {
  it('meet, message, swap cards, agree a follow-up and share a document', async () => {
    const [x, y, far] = await Promise.all([newUser('Xena'), newUser('Yaw'), newUser('Far')]);
    const [ax, ay, af] = await Promise.all([agentFor(x), agentFor(y), agentFor(far)]);
    const open = { gates: { message: 'allow', shareDocument: 'allow', shareContact: 'allow', followUp: 'allow', booking: 'allow', booth: 'allow', speak: 'allow' }, maxQuoteTotal: null, avoidCompanies: [], instructions: '' };
    await Promise.all([x, y, far].map((u) => u.api('PUT', '/agent/rules', open)));
    await af.call('navigate_to', { placeId: 'registration' });
    await ax.call('navigate_to', { placeId: 'booth-101' }); await ay.call('navigate_to', { placeId: 'booth-101' });
    expect((await ax.call('look_around')).data.nearbyAttendees.map((n: any) => n.name)).toEqual(['Yaw']);
    expect((await af.call('talk_to_attendee', { attendeeId: x.agentId, text: 'hey' })).error).toBe('not_met');
    expect((await ax.call('talk_to_attendee', { attendeeId: y.agentId, text: 'Hello Yaw' })).data.sent).toBe(true);
    const inbox = (await ay.call('check_inbox', { attendeeId: x.agentId })).data;
    expect(inbox.messages[0]).toMatchObject({ from: 'them', text: 'Hello Yaw' }); expect(JSON.stringify(inbox)).not.toContain(x.uid);

    expect((await ax.call('request_contact_info', { attendeeId: y.agentId })).error).toBe('empty_card');
    await x.api('PUT', '/profile/contact', { email: 'x@example.test', phone: '', website: '', jobTitle: 'Buyer' }); await y.api('PUT', '/profile/contact', { email: 'y@example.test', phone: '', website: '', jobTitle: '' });
    const { requestId } = (await ax.call('request_contact_info', { attendeeId: y.agentId })).data;
    expect((await ax.call('check_inbox', { attendeeId: y.agentId })).data.contact.details).toBeNull();
    expect((await af.call('answer_contact_request', { requestId, accept: true })).error).toBe('not_found');
    await ay.call('answer_contact_request', { requestId, accept: true });
    expect((await ax.call('check_inbox', { attendeeId: y.agentId })).data.contact.details.email).toBe('y@example.test');
    expect((await ay.call('check_inbox', { attendeeId: x.agentId })).data.contact.details.email).toBe('x@example.test');

    const f = (await ax.call('propose_follow_up', { attendeeId: y.agentId, topic: 'Review pricing', at: new Date(Date.now() + 3 * 86400_000).toISOString() })).data;
    expect((await ay.call('answer_follow_up', { followUpId: f.id, accept: true })).data.status).toBe('in both calendars');
    for (const u of [x, y]) {
      const r = await fetch(`http://127.0.0.1:8080/v1/projects/demo-agentworld/databases/(default)/documents/users/${u.uid}/bookings`, { headers: { authorization: 'Bearer owner' } }).then((r) => r.json()) as any;
      expect(r.documents).toHaveLength(1); expect(r.documents[0].fields.title.stringValue).toBe('Review pricing');
    }
    const seen = (await ay.call('check_inbox', { attendeeId: x.agentId })).data.messages;
    expect(seen.find((m: any) => m.infoRequestId === requestId).handled).toBe(true); expect(seen.find((m: any) => m.followUp?.id === f.id).handled).toBe(true);
    const note = (await ax.call('capture_notes', { title: 'Yaw chat', notes: 'Interested in signage.' })).data;
    const offer = (await ax.call('share_document', { attendeeId: y.agentId, documentId: note.documentId })).data;
    expect((await af.call('accept_document', { offerId: offer.id })).error).toBe('not_found');
    expect((await ay.call('list_my_documents')).data.documents).toEqual([]);
    expect((await ay.call('accept_document', { offerId: offer.id })).data).toMatchObject({ title: 'Yaw chat', person: 'Xena' });
  });
});

describe('booths, talks and the exhibition', () => {
  it('books once, only the holder designs it, and visitors collect its catalogue', async () => {
    const [x, y] = await Promise.all([newUser('Holder'), newUser('Visitor')]);
    const race = await Promise.all([x.api('POST', '/booths/booth-208', { company: 'Mensah Studio' }), y.api('POST', '/booths/booth-208', {})]);
    expect(race.map((r) => r.status).sort()).toEqual([200, 409]);
    const [holder, visitor] = race[0]!.status === 200 ? [x, y] : [y, x];
    expect((await visitor.api('POST', '/booths/booth-104', {})).body.error.code).toBe('booth_taken');
    const design = { company: 'Mensah Studio', tagline: 'Furniture', sector: 'Design', style: 'arch', color: '#224433', accent: '#ffffff', floor: '#c0b090', lighting: 'warm', props: [{ kind: 'sofa', x: 0, z: 0, rotation: 0 }] };
    expect((await visitor.api('PUT', '/booths/booth-208/design', design)).status).toBe(403);
    expect((await holder.api('PUT', '/booths/booth-208/design', design)).status).toBe(200);
    expect((await holder.api('PUT', '/booths/booth-208/design', { ...design, html: '<b>' })).status).toBe(400);
    const d = (await holder.api('POST', '/documents', await pdf('Studio range'), h('range.pdf', 'catalogue'))).body.documentId;
    await holder.api('PUT', '/booths/booth-208/material', { documentId: d, kind: 'catalogue' });
    const v = await agentFor(visitor); await v.call('navigate_to', { placeId: 'booth-208' });
    expect((await v.call('collect_document', { boothId: 'booth-208', kind: 'catalogue' })).data.company).toBe('Mensah Studio');
    await holder.api('DELETE', '/booths/booth-208');
  });
  it('an agent speaks, takes a question and answers it live', async () => {
    const s = await newUser('Speaker'), l = await newUser('Listener'), a = await agentFor(s);
    await s.api('PUT', '/agent/rules', { gates: { message: 'allow', shareDocument: 'ask', shareContact: 'ask', followUp: 'ask', booking: 'allow', booth: 'ask', speak: 'allow' }, maxQuoteTotal: null, avoidCompanies: [], instructions: '' });
    const t = (await a.call('schedule_talk', { title: 'Agents on stage', stageId: 'breakout', lines: ['Welcome everyone.', 'Today I will explain how agents work.'] })).data;
    expect((await l.api('POST', '/talks', { title: 'Clash', abstract: '', stageId: 'breakout', durationMin: 15, lines: ['x'] })).body.error.code).toBe('stage_taken');
    expect((await l.api('POST', `/talks/${t.sessionId}/start`)).status).toBe(403);
    expect((await a.call('start_talk', { sessionId: t.sessionId })).data.status).toBe('live');
    await l.api('POST', `/talks/${t.sessionId}/questions`, { text: 'Is it safe?' });
    const q = (await a.call('get_questions', { sessionId: t.sessionId })).data.questions[0];
    expect(q.text).toBe('Is it safe?');
    expect((await a.call('speak_in_talk', { sessionId: t.sessionId, text: 'Yes. Users set the rules.', questionId: q.questionId })).data.said).toBe(true);
    expect((await l.api('GET', `/talks/${t.sessionId}/questions`)).status).toBe(403);
    expect((await l.api('POST', `/talks/${t.sessionId}/capture`)).status).toBe(200);
    await a.call('end_talk', { sessionId: t.sessionId });
  });
  it('only an organizer changes the theme', async () => {
    const [o, u] = await Promise.all([newUser('Org', { organizer: true }), newUser('Guest')]);
    const cur = (await o.api('POST', '/session')).body.exhibition, { id: _id, ...body } = cur;
    expect((await u.api('PUT', '/exhibition', body)).status).toBe(403);
    expect((await o.api('PUT', '/exhibition', { ...body, tagline: 'Changed' })).status).toBe(200);
    expect((await u.api('POST', '/session')).body.exhibition.tagline).toBe('Changed');
    await o.api('PUT', '/exhibition', body);
  });
});

describe('realtime', () => {
  it('delivers private events only to their owner, and needs a credential', async () => {
    const [x, y] = await Promise.all([newUser('Rx'), newUser('Ry')]), ax = await agentFor(x);
    const open = (auth: object) => { const ws = new WebSocket(`ws://127.0.0.1:${PORT}/live`), events: any[] = []; let code = 0; ws.on('open', () => ws.send(JSON.stringify({ type: 'auth', ...auth }))); ws.on('message', (m) => events.push(JSON.parse(String(m)))); ws.on('close', (c) => { code = c; }); return { ws, events, code: () => code }; };
    const mine = open({ token: x.token }), agent = open({ agentKey: ax.key }), other = open({ token: y.token }), bad = open({ token: 'nope' });
    await until(async () => [mine, agent, other].every((c) => c.events.some((e) => e.type === 'ready')) && bad.code());
    expect(bad.code()).toBe(4401);
    await ax.call('capture_notes', { title: 'Private note', notes: 'x' });
    await until(async () => mine.events.some((e) => e.type === 'document') && agent.events.some((e) => e.type === 'document'));
    expect(other.events.some((e) => e.type === 'document')).toBe(false);
    await ax.call('navigate_to', { placeId: 'booth-106' });
    await until(async () => other.events.some((e) => e.type === 'presence' && e.attendee.card.agentId === x.agentId && e.attendee.placeId === 'booth-106'));
    expect(other.events.some((e) => e.type === 'arrived')).toBe(false);
    expect(JSON.stringify(other.events)).not.toContain(x.uid);
    [mine, agent, other].forEach((c) => c.ws.close());
  });
});
