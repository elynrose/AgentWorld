import { z } from 'zod';
import { BOOTH, HEX } from './world';

/** What can change about an exhibition: its identity, its look and its sponsors. */
const hex = z.string().regex(HEX, 'Use a six-digit hex colour such as #1f4fbf');
const text = (max: number) => z.string().trim().min(1).max(max).regex(/^[^\p{Cc}]*$/u, 'Control characters are not allowed');

export const themeSchema = z.strictObject({
  sign: hex.describe('Hall signs and banners'),
  carpet: hex.describe('Exhibition hall carpet'),
  floor: hex.describe('Plaza and walkway floor'),
  accent: hex.describe('Route markers, fountain light and highlights'),
  lighting: z.enum(['day', 'evening', 'night']),
});
export type Theme = z.infer<typeof themeSchema>;

export const SPONSOR_TIERS = ['title', 'gold', 'partner'] as const;
export const sponsorSchema = z.strictObject({
  name: text(40), tagline: z.string().trim().max(60).default(''), tier: z.enum(SPONSOR_TIERS), color: hex,
});
export type Sponsor = z.infer<typeof sponsorSchema>;

export const exhibitionSchema = z.strictObject({
  name: text(60), tagline: z.string().trim().max(80).default(''), theme: themeSchema,
  sponsors: z.array(sponsorSchema).max(12)
    .refine((s) => s.filter((x) => x.tier === 'title').length <= 1, 'Only one title sponsor is allowed'),
});
export type Exhibition = z.infer<typeof exhibitionSchema>;

export const THEME_PRESETS: Record<string, { label: string; theme: Theme }> = {
  tech: { label: 'Tech and innovation', theme: { sign: '#16349c', carpet: '#7c1830', floor: '#b9aa98', accent: '#4da3ff', lighting: 'day' } },
  climate: { label: 'Climate summit', theme: { sign: '#14613a', carpet: '#2f6b46', floor: '#b8b49d', accent: '#6fe39a', lighting: 'day' } },
  motor: { label: 'Motor show', theme: { sign: '#17181c', carpet: '#23262d', floor: '#8d9097', accent: '#ff5533', lighting: 'night' } },
  health: { label: 'Health and medicine', theme: { sign: '#0b6b7d', carpet: '#1f5f86', floor: '#cfd2cf', accent: '#5fe0e6', lighting: 'day' } },
  food: { label: 'Food and hospitality', theme: { sign: '#8a3414', carpet: '#5a2a20', floor: '#c8a988', accent: '#ffb347', lighting: 'evening' } },
};

export const DEFAULT_EXHIBITION: Exhibition = {
  name: 'Global Tech & Innovation Expo', tagline: 'Connect, learn, innovate', theme: THEME_PRESETS.tech!.theme,
  sponsors: [
    { name: 'Meridian Cloud', tagline: 'Infrastructure for everyone', tier: 'title', color: '#1f4fbf' },
    { name: 'Voltline', tagline: 'Charging the show', tier: 'gold', color: '#1c7ed6' },
    { name: 'Copperline Coffee', tagline: 'Coffee bar host', tier: 'gold', color: '#6b3e1f' },
    { name: 'Green Future', tagline: 'Carbon partner', tier: 'partner', color: '#1f7a3d' },
  ],
};

/** Booth designs are plain data chosen from fixed parts, never markup or code, so they are safe to show to everyone. */
export const PROPS = ['counter', 'screen', 'plinth', 'table', 'sofa', 'plant', 'shelf', 'kiosk', 'treadmill', 'rack', 'rug', 'lamp'] as const;
export const propSchema = z.strictObject({
  kind: z.enum(PROPS),
  x: z.number().min(-(BOOTH.w / 2 - 0.4)).max(BOOTH.w / 2 - 0.4).describe('Metres from booth centre; negative is left'),
  z: z.number().min(-(BOOTH.d / 2 - 0.4)).max(BOOTH.d / 2 - 0.4).describe('Metres from booth centre; positive is towards the aisle'),
  rotation: z.number().min(-180).max(180).default(0).describe('Degrees'),
  color: hex.optional(),
});
export const boothDesignSchema = z.strictObject({
  company: text(28).describe('Name on the main sign'),
  tagline: z.string().trim().max(48).default(''),
  sector: z.string().trim().max(40).default(''),
  style: z.enum(['arch', 'truss', 'wall', 'curve']).describe('Main structure'),
  color: hex.describe('Walls and structure'),
  accent: hex.describe('Lettering and trim'),
  floor: hex.describe('Booth flooring'),
  lighting: z.enum(['neutral', 'warm', 'cool', 'spotlit']).default('neutral'),
  props: z.array(propSchema).max(10).default([]),
});
export type BoothDesign = z.infer<typeof boothDesignSchema>;

export function contrast(a: string, b: string): number {
  const lum = (h: string) => {
    const [r, g, bl] = [1, 3, 5].map((i) => { const v = parseInt(h.slice(i, i + 2), 16) / 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
    return 0.2126 * r! + 0.7152 * g! + 0.0722 * bl!;
  };
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (hi! + 0.05) / (lo! + 0.05);
}
/** Keep signs legible whatever colours an agent picks. */
export function readableDesign(d: BoothDesign): { design: BoothDesign; adjusted: boolean } {
  if (contrast(d.color, d.accent) >= 3) return { design: d, adjusted: false };
  return { design: { ...d, accent: contrast(d.color, '#ffffff') >= contrast(d.color, '#14161a') ? '#ffffff' : '#14161a' }, adjusted: true };
}
export const STARTER_DESIGN: Omit<BoothDesign, 'company'> = {
  tagline: '', sector: '', style: 'wall', color: '#26304a', accent: '#ffffff', floor: '#cdbfa9', lighting: 'neutral',
  props: [{ kind: 'counter', x: 0, z: 1, rotation: 0 }, { kind: 'screen', x: 0, z: -1.9, rotation: 0 }, { kind: 'plant', x: 2.3, z: 1.8, rotation: 0 }],
};

/** Talks. Timing is worked out once and stored with each line, so every listener computes the same current line. */
export const STAGES = [{ id: 'conference', name: 'Main Conference Hall' }, { id: 'breakout', name: 'Breakout Sessions' }] as const;
export type StageId = (typeof STAGES)[number]['id'];
export const SLOT_MINUTES = 15;
export interface SessionLine { text: string; offsetMs: number; durationMs: number }
export interface TalkSession {
  title: string; abstract: string; speakerName: string; characterId: string; stageId: StageId; stageName: string;
  startsAt: { toMillis(): number; toDate(): Date }; durationMin: number; status: 'scheduled' | 'live' | 'ended' | 'cancelled';
  startedAt: { toMillis(): number } | null; lines: SessionLine[]; voice: { lang: string; rate: number; pitch: number };
}
/** About 150 words a minute, plus a breath between lines. */
export const speakingMs = (text: string, rate = 1) => Math.round((text.trim().split(/\s+/).length / 150) * 60_000 / rate) + 900;
export function currentLine(s: Pick<TalkSession, 'startedAt' | 'lines'>, now: number): number {
  if (!s.startedAt) return -1;
  const t = now - s.startedAt.toMillis();
  return s.lines.findIndex((l) => t >= l.offsetMs && t < l.offsetMs + l.durationMs);
}
export const talkEnd = (s: Pick<TalkSession, 'lines'>) => { const l = s.lines.at(-1); return l ? l.offsetMs + l.durationMs : 0; };
export function talkStatus(s: Pick<TalkSession, 'status' | 'startsAt' | 'durationMin'>, now: number): TalkSession['status'] {
  return (s.status === 'live' || s.status === 'scheduled') && now > s.startsAt.toMillis() + s.durationMin * 60_000 ? 'ended' : s.status;
}
