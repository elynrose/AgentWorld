import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { createAgentKey, revokeAgentKey, type Scope } from '../auth/principal';
import { config } from '../config';

export type CallTool = <T = any>(name: string, args?: Record<string, unknown>) => Promise<T>;
export class ToolError extends Error { constructor(public code: string, message: string) { super(message); } }

/** Runs built-in agents through the public MCP endpoint with a short-lived key, exactly like an outside agent. */
export async function asAgent<T>(uid: string, scopes: Scope[], work: (call: CallTool) => Promise<T>): Promise<T> {
  const { keyId, key } = await createAgentKey(uid, 'Built-in agent', scopes, { kind: 'session', ttlMs: 30 * 60_000 });
  const client = new Client({ name: 'agentworld-demo', version: '0.1.0' });
  try {
    await client.connect(new StreamableHTTPClientTransport(new URL(`http://127.0.0.1:${config.PORT}/mcp`), { requestInit: { headers: { authorization: `Bearer ${key}` } } }));
    return await work(async (name, args = {}) => {
      const r = (await client.callTool({ name, arguments: args }, undefined, { timeout: 120_000 })) as { isError?: boolean; content: { text: string }[] };
      let body: any;
      try { body = JSON.parse(r.content[0]!.text); } catch { body = { error: 'bad_call', message: r.content[0]!.text }; }
      if (r.isError) throw new ToolError(body.error, body.message);
      return body;
    });
  } finally { await client.close().catch(() => {}); await revokeAgentKey(uid, keyId).catch(() => {}); }
}
