import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { PORT } from './setup';

const AUTH = 'http://127.0.0.1:9099';
const BASE = `http://127.0.0.1:${PORT}`;
let n = 0;

export interface TestUser { uid: string; token: string; agentId: string; api: <T = any>(method: string, path: string, body?: unknown, headers?: Record<string, string>) => Promise<{ status: number; body: T }> }

export async function newUser(name: string, opts: { verified?: boolean; organizer?: boolean } = {}): Promise<TestUser> {
  const email = `${name.toLowerCase()}-${Date.now()}-${n++}@example.test`, password = 'test-password-1';
  const post = async (path: string, body: unknown, admin = false) => (await fetch(`${AUTH}/${path}`, { method: 'POST', headers: { 'content-type': 'application/json', ...(admin ? { authorization: 'Bearer owner' } : {}) }, body: JSON.stringify(body) })).json() as any;
  const { localId } = await post('identitytoolkit.googleapis.com/v1/accounts:signUp?key=x', { email, password, displayName: name });
  await post('identitytoolkit.googleapis.com/v1/projects/demo-agentworld/accounts:update', { localId, emailVerified: opts.verified !== false, customAttributes: JSON.stringify(opts.organizer ? { organizer: true } : {}) }, true);
  const { idToken } = await post('identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=x', { email, password, returnSecureToken: true });
  const api: TestUser['api'] = async (method, path, body, headers) => {
    const raw = body instanceof Uint8Array;
    const r = await fetch(`${BASE}/api${path}`, { method, headers: { authorization: `Bearer ${idToken}`, ...(body !== undefined && !raw ? { 'content-type': 'application/json' } : {}), ...headers }, body: body === undefined ? undefined : raw ? (body as never) : JSON.stringify(body) });
    const type = r.headers.get('content-type') ?? '';
    return { status: r.status, body: type.includes('json') ? await r.json() : (Buffer.from(await r.arrayBuffer()) as never) };
  };
  const s = await api('POST', '/session');
  if (s.status !== 200) throw new Error(JSON.stringify(s.body));
  const fs = await fetch(`http://127.0.0.1:8080/v1/projects/demo-agentworld/databases/(default)/documents/users/${localId}`, { headers: { authorization: 'Bearer owner' } }).then((r) => r.json()) as any;
  return { uid: localId, token: idToken, agentId: fs.fields.agentId.stringValue, api };
}
export async function agentFor(u: TestUser, scopes?: string[]) {
  const { body } = await u.api('POST', '/agent/keys', { label: 'test', ...(scopes ? { scopes } : {}) });
  const client = new Client({ name: 'test', version: '1' });
  await client.connect(new StreamableHTTPClientTransport(new URL(`${BASE}/mcp`), { requestInit: { headers: { authorization: `Bearer ${body.key}` } } }));
  const call = async <T = any>(name: string, args: Record<string, unknown> = {}): Promise<{ error: string | null; data: T }> => {
    const r = (await client.callTool({ name, arguments: args })) as any;
    let data: any; try { data = JSON.parse(r.content[0].text); } catch { data = { error: 'schema', message: r.content[0].text }; }
    return { error: r.isError ? data.error : null, data };
  };
  return { key: body.key as string, keyId: body.keyId as string, client, call };
}
export const mcpRaw = (key: string | null, body: unknown = { jsonrpc: '2.0', id: 1, method: 'tools/list' }) => fetch(`${BASE}/mcp`, { method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream', ...(key ? { authorization: `Bearer ${key}` } : {}) }, body: JSON.stringify(body) });
export async function until<T>(fn: () => Promise<T | null | false | undefined>, ms = 45_000): Promise<T> {
  for (const end = Date.now() + ms; Date.now() < end;) { const v = await fn(); if (v) return v; await new Promise((r) => setTimeout(r, 150)); }
  throw new Error('Timed out');
}
