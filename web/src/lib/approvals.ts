import { api } from './api';
import { attempt, toast } from './store';

/** Answers one request from the agent. An approved action runs at once on the server, so its own failure is reported too. */
export const decideApproval = (id: string, approve: boolean) => attempt(async () => {
  const r = await api<{ status: string; result: string | null }>('POST', `/agent/approvals/${id}`, { approve });
  toast(r.status === 'failed' ? `Approved, but it did not work: ${r.result}` : approve ? 'Approved and done.' : 'Declined.', r.status === 'failed' ? 'bad' : 'ok');
});
