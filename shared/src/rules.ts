import { z } from 'zod';

/** Rules a user sets for their agent. The backend enforces everything except the free-text instructions. */
export const MODES = ['allow', 'ask', 'never'] as const;
export const GATES = {
  message: 'Message people it meets',
  shareDocument: 'Share my documents',
  shareContact: 'Swap my contact info',
  followUp: 'Agree to follow-ups',
  booking: 'Book meetings with vendors',
  booth: 'Book and design booths',
  speak: 'Give talks in public',
} as const;
export type Gate = keyof typeof GATES;
const mode = z.enum(MODES);
export const rulesSchema = z.strictObject({
  gates: z.strictObject({ message: mode, shareDocument: mode, shareContact: mode, followUp: mode, booking: mode, booth: mode, speak: mode }),
  maxQuoteTotal: z.number().positive().max(1e9).nullable(),
  avoidCompanies: z.array(z.string().trim().min(1).max(60)).max(30),
  instructions: z.string().trim().max(2000),
});
export type AgentRules = z.infer<typeof rulesSchema>;
export const DEFAULT_RULES: AgentRules = {
  gates: { message: 'allow', shareDocument: 'ask', shareContact: 'ask', followUp: 'ask', booking: 'allow', booth: 'ask', speak: 'ask' },
  maxQuoteTotal: null, avoidCompanies: [], instructions: '',
};
export interface Approval { gate: Gate; action: string; summary: string; status: 'pending' | 'approved' | 'declined' | 'failed'; createdAt: { toMillis(): number }; result: string | null }
