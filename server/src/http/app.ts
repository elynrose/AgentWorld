import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import express, { type NextFunction, type Request, type Response } from 'express';
import { z } from 'zod';
import { STAGES, boothDesignSchema, exhibitionSchema } from '../../../shared/src/exhibition';
import { rulesSchema } from '../../../shared/src/rules';
import { DOC_CATEGORIES } from '../../../shared/src/types';
import { answerQuestion, runDemoMission } from '../agent/demo';
import { createMission, endMission } from '../agent/missions';
import { decide, setRules } from '../auth/policy';
import { SCOPES, createAgentKey, ensureAccount, listAgentKeys, requireVerified, revokeAgentKey, verifyAgent, verifyUser, type UserPrincipal } from '../auth/principal';
import { answerFollowUp, bookMeeting, cancelBooking, proposeFollowUp } from '../calendar';
import { config } from '../config';
import * as docs from '../documents/service';
import { AppError } from '../errors';
import * as expo from '../exhibition/service';
import { lineAudio } from '../exhibition/tts';
import { auth } from '../firebase';
import { rateLimit } from '../limits';
import { buildMcpServer } from '../mcp/server';
import * as social from '../social/service';
import { getLive, navigate, refreshCard } from '../world/runtime';

const bearer = (req: Request) => req.headers.authorization?.match(/^Bearer (.+)$/)?.[1];
type Handler = (user: UserPrincipal, req: Request, res: Response) => Promise<unknown>;

export function createApp() {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);
  app.use((req, res, next) => {
    const origin = req.headers.origin;
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Vary', 'Origin');
    if (origin && config.WEB_ORIGINS.includes(origin)) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Access-Control-Allow-Headers', 'authorization, content-type, x-file-name, x-file-title, x-file-category');
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE');
      res.setHeader('Access-Control-Max-Age', '600');
    }
    if (req.method === 'OPTIONS') { res.sendStatus(204); return; }
    next();
  });
  app.get('/healthz', (_q, res) => { res.json({ ok: true }); });

  // ---------- MCP ----------
  app.all('/mcp', async (req, res) => {
    // Authenticate before reading the body, so strangers cannot make the server parse large uploads.
    let agent;
    try { await rateLimit(`mcpauth:${req.ip}`, 600); agent = await verifyAgent(bearer(req)); } catch (e) {
      const err = e instanceof AppError ? e : new AppError(500, 'internal', 'Something went wrong.');
      if (err.status === 401) res.setHeader('WWW-Authenticate', 'Bearer realm="agentworld"');
      res.status(err.status).json({ jsonrpc: '2.0', id: null, error: { code: -32001, message: err.message } });
      return;
    }
    if (req.method !== 'POST') { res.status(405).setHeader('Allow', 'POST').json({ jsonrpc: '2.0', id: null, error: { code: -32000, message: 'Use POST.' } }); return; }
    express.json({ limit: '22mb' })(req, res, async (bad?: unknown) => {
      if (bad) { res.status(400).json({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'The request body is not valid JSON or is too large.' } }); return; }
      const server = await buildMcpServer(agent), transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined });
      res.on('close', () => { void transport.close(); void server.close(); });
      await server.connect(transport);
      await transport.handleRequest(req, res, req.body);
    });
  });

  // ---------- App API ----------
  const api = express.Router();
  const json = express.json({ limit: '200kb' });
  const route = (method: 'get' | 'post' | 'put' | 'patch' | 'delete', path: string, fn: Handler, opts: { verified?: boolean; raw?: boolean } = {}) =>
    api[method](path, async (req, res, next) => {
      try {
        const user = await verifyUser(bearer(req));
        await rateLimit(`api:${user.uid}`, 300);
        if (opts.verified) requireVerified(user);
        await new Promise<void>((ok, no) => (opts.raw ? express.raw({ type: () => true, limit: `${config.MAX_FILE_MB}mb` }) : json)(req, res, (e?: unknown) => (e ? no(e) : ok())));
        const out = await fn(user, req, res);
        if (!res.headersSent) res.json(out ?? { ok: true });
      } catch (e) { next(e); }
    });
  const parse = <T extends z.ZodType>(s: T, v: unknown): z.infer<T> => {
    const r = s.safeParse(v ?? {});
    if (!r.success) { const i = r.error.issues[0]!; throw new AppError(400, 'invalid', `${i.path.length ? `${i.path.join('.')}: ` : ''}${i.message}`); }
    return r.data;
  };
  const p = (req: Request, k: string) => String(req.params[k]);
  const accept = z.strictObject({ accept: z.boolean() });

  route('post', '/session', async (u) => {
    await ensureAccount(u, (await auth.getUser(u.uid)).photoURL ?? null);
    return { serverTime: Date.now(), organizer: u.organizer, emailVerified: u.emailVerified, tts: config.TTS_PROVIDER, mcpUrl: `${config.PUBLIC_API_URL}/mcp`, exhibition: await expo.activeExhibition() };
  });
  route('post', '/profile/refresh', async (u) => refreshCard(u.uid));
  route('put', '/profile/contact', async (u, req) => social.setDetails(u.uid, parse(z.strictObject({ email: z.union([z.literal(''), z.email()]), phone: z.string().trim().max(40), website: z.union([z.literal(''), z.url({ protocol: /^https?$/ })]), jobTitle: z.string().trim().max(80) }), req.body)));

  route('get', '/agent/keys', async (u) => ({ keys: await listAgentKeys(u.uid) }));
  route('post', '/agent/keys', async (u, req) => {
    const b = parse(z.strictObject({ label: z.string().trim().min(1).max(40), scopes: z.array(z.enum(SCOPES)).min(1).default([...SCOPES]) }), req.body);
    return createAgentKey(u.uid, b.label, b.scopes);
  }, { verified: true });
  route('delete', '/agent/keys/:id', async (u, req) => revokeAgentKey(u.uid, p(req, 'id')));
  route('put', '/agent/rules', async (u, req) => setRules(u.uid, parse(rulesSchema, req.body)));
  route('post', '/agent/approvals/:id', async (u, req) => decide(u.uid, p(req, 'id'), parse(z.strictObject({ approve: z.boolean() }), req.body).approve));
  route('post', '/agent/walk', async (u, req) => {
    const { placeId } = parse(z.strictObject({ placeId: z.string().max(40) }), req.body), live = await getLive(u.uid);
    if (live.walk) throw new AppError(409, 'already_walking', 'Your agent is still walking. Try again when it arrives.');
    navigate(u.uid, placeId).catch((e) => console.error('[walk]', e.message));
  });
  route('post', '/ask', async (u, req) => { const b = parse(z.strictObject({ question: z.string().trim().min(2).max(500), utcOffsetMin: z.number().min(-840).max(840) }), req.body); await rateLimit(`ask:${u.uid}`, 20); return answerQuestion(u.uid, b.question, b.utcOffsetMin); });

  route('post', '/missions', async (u, req) => {
    const b = parse(z.strictObject({ instruction: z.string(), runner: z.enum(['demo', 'external']) }), req.body);
    const missionId = await createMission(u.uid, b.instruction, b.runner);
    if (b.runner === 'demo') void runDemoMission(u.uid, missionId);
    return { missionId };
  }, { verified: true });
  route('post', '/missions/:id/cancel', async (u, req) => endMission(u.uid, p(req, 'id'), 'cancelled'));

  route('post', '/documents', async (u, req) => {
    const h = (k: string) => { try { return decodeURIComponent(String(req.headers[k] ?? '')); } catch { return ''; } };
    const category = parse(z.enum(DOC_CATEGORIES), h('x-file-category') || 'other'), fileName = h('x-file-name');
    const d = await docs.ingestDocument(u.uid, { bytes: Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0), fileName, title: h('x-file-title') || fileName.replace(/\.[^.]+$/, ''), category, collectedBy: u.name });
    return { documentId: d.id, alreadySaved: !!d.alreadySaved };
  }, { verified: true, raw: true });
  route('get', '/documents/:id/content', async (u, req, res) => {
    const { doc, bytes } = await docs.readBytes(u.uid, p(req, 'id'));
    res.setHeader('Content-Type', doc.contentType);
    res.setHeader('Content-Disposition', `attachment; filename*=UTF-8''${encodeURIComponent(doc.fileName)}`);
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
    res.send(bytes);
  });
  route('patch', '/documents/:id', async (u, req) => docs.renameDocument(u.uid, p(req, 'id'), parse(z.strictObject({ title: z.string() }), req.body).title));
  route('delete', '/documents/:id', async (u, req) => docs.deleteDocument(u.uid, p(req, 'id')));
  route('delete', '/folders/:id', async (u, req) => docs.deleteFolder(u.uid, p(req, 'id')));

  route('post', '/contacts/:id/messages', async (u, req) => { await rateLimit(`msg:${u.uid}`, 30); return social.sendMessage(u.uid, p(req, 'id'), parse(z.strictObject({ text: z.string().trim().min(1).max(1000) }), req.body).text, 'person'); });
  route('post', '/contacts/:id/offer', async (u, req) => social.offerDocument(u.uid, p(req, 'id'), parse(z.strictObject({ documentId: z.string() }), req.body).documentId, 'person'));
  route('post', '/contacts/:id/swap', async (u, req) => social.requestInfo(u.uid, p(req, 'id'), 'person'));
  const followUp = z.strictObject({ topic: z.string().trim().min(1).max(120), at: z.iso.datetime({ offset: true }), durationMin: z.number().int().min(10).max(240), place: z.string().trim().max(120) });
  route('post', '/contacts/:id/follow-up', async (u, req) => { const b = parse(followUp, req.body); return proposeFollowUp(u.uid, p(req, 'id'), { ...b, at: new Date(b.at) }, 'person'); });
  route('post', '/offers/:id/accept', async (u, req) => ({ documentId: (await social.acceptOffer(u.uid, p(req, 'id'), u.name)).id }));
  route('post', '/swaps/:id', async (u, req) => social.answerInfoRequest(u.uid, p(req, 'id'), parse(accept, req.body).accept, 'person'));
  route('post', '/follow-ups/:id', async (u, req) => answerFollowUp(u.uid, p(req, 'id'), parse(accept, req.body).accept, 'person'));
  route('post', '/bookings', async (u, req) => { const b = parse(z.strictObject({ boothId: z.string(), at: z.iso.datetime({ offset: true }), details: z.string().trim().max(500) }), req.body); return bookMeeting(u.uid, b.boothId, new Date(b.at), b.details); });
  route('delete', '/bookings/:id', async (u, req) => cancelBooking(u.uid, p(req, 'id')));

  route('post', '/booths/:id', async (u, req) => { const r = await expo.bookBooth(u.uid, p(req, 'id'), parse(z.strictObject({ company: z.string().trim().max(28).optional() }), req.body).company); await refreshCard(u.uid); return r; }, { verified: true });
  route('put', '/booths/:id/design', async (u, req) => expo.designBooth(u.uid, p(req, 'id'), parse(boothDesignSchema, req.body)));
  route('put', '/booths/:id/material', async (u, req) => {
    const b = parse(z.strictObject({ documentId: z.string(), kind: z.enum(['catalogue', 'quotation', 'brochure']) }), req.body), d = await docs.getDocument(u.uid, b.documentId);
    return expo.setMaterial(u.uid, p(req, 'id'), { documentId: d.id, title: d.title, kind: b.kind });
  });
  route('delete', '/booths/:id', async (u, req) => { await expo.releaseBooth(u.uid, p(req, 'id')); await refreshCard(u.uid); });

  const talk = z.strictObject({ title: z.string().trim().min(3).max(100), abstract: z.string().trim().max(600), stageId: z.enum(STAGES.map((s) => s.id) as ['conference', 'breakout']), startsAt: z.iso.datetime({ offset: true }).optional(), durationMin: z.union([z.literal(15), z.literal(30), z.literal(45), z.literal(60)]), lines: z.array(z.string().trim().min(1).max(600)).min(1).max(60) });
  route('post', '/talks', async (u, req) => { const b = parse(talk, req.body); return { sessionId: (await expo.scheduleTalk(u.uid, { ...b, startsAt: b.startsAt ? new Date(b.startsAt) : undefined })).id }; }, { verified: true });
  route('post', '/talks/:id/start', async (u, req) => {
    const t = await expo.ownTalk(u.uid, p(req, 'id'));
    if ((await getLive(u.uid)).placeId !== t.stageId) await navigate(u.uid, t.stageId);
    await expo.startTalk(u.uid, t.id);
  });
  route('post', '/talks/:id/end', async (u, req) => expo.endTalk(u.uid, p(req, 'id'), u.organizer));
  route('post', '/talks/:id/questions', async (u, req) => { await rateLimit(`q:${u.uid}`, 10); return expo.askQuestion(u.uid, p(req, 'id'), parse(z.strictObject({ text: z.string().trim().min(2).max(300) }), req.body).text); });
  route('get', '/talks/:id/questions', async (u, req) => ({ questions: await expo.listQuestions(u.uid, p(req, 'id')) }));
  route('post', '/talks/:id/say', async (u, req) => { const b = parse(z.strictObject({ text: z.string().trim().min(1).max(600), questionId: z.string().optional() }), req.body); await expo.speakLive(u.uid, p(req, 'id'), b.text); if (b.questionId) await expo.markAnswered(p(req, 'id'), b.questionId); });
  route('post', '/talks/:id/capture', async (u, req) => ({ documentId: (await social.captureTalk(u.uid, u.name, p(req, 'id'))).id }));
  route('get', '/talks/:id/audio/:line', async (_u, req, res) => { const bytes = await lineAudio((await expo.activeExhibition()).id, await expo.getTalk(p(req, 'id')), Number(req.params.line)); res.setHeader('Cache-Control', 'private, max-age=3600'); res.type('audio/mpeg').send(bytes); });

  route('put', '/exhibition', async (u, req) => expo.updateExhibition(u, parse(exhibitionSchema, req.body)));
  route('post', '/exhibition', async (u, req) => ({ id: await expo.openExhibition(u, parse(exhibitionSchema, req.body)) }));
  app.use('/api', api);

  app.use((_q, res) => { res.status(404).json({ error: { code: 'not_found', message: 'That address does not exist.' } }); });
  app.use((e: unknown, _q: Request, res: Response, _n: NextFunction) => {
    if (res.headersSent) { res.end(); return; }
    const status = (e as { status?: number }).status;
    const err = e instanceof AppError ? e : status === 413 ? new AppError(413, 'file_too_large', `Files can be up to ${config.MAX_FILE_MB} MB.`) : status === 400 ? new AppError(400, 'invalid', 'The request could not be read.') : new AppError(500, 'internal', 'Something went wrong. Try again.');
    if (err.status === 500) console.error('[api]', e);
    res.status(err.status).json({ error: { code: err.code, message: err.message } });
  });
  return app;
}
