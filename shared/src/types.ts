/** Types shared by the backend and the web app. Timestamps are Firestore Timestamps on both sides. */

export const DOC_CATEGORIES = [
  'catalogue', 'brochure', 'presentation', 'price_list', 'spec_sheet', 'business_card',
  'handout', 'research', 'meeting_notes', 'quotation', 'report', 'image', 'other',
] as const;
export type DocCategory = (typeof DOC_CATEGORIES)[number];

export const CATEGORY_LABELS: Record<DocCategory, string> = {
  catalogue: 'Catalogue', brochure: 'Brochure', presentation: 'Presentation', price_list: 'Price list',
  spec_sheet: 'Spec sheet', business_card: 'Business card', handout: 'Handout', research: 'Research report',
  meeting_notes: 'Meeting notes', quotation: 'Quotation', report: 'Mission report', image: 'Image', other: 'Other',
};

export interface Time { toMillis(): number; toDate(): Date }

export interface UserProfile {
  displayName: string; email: string | null; photoURL: string | null;
  createdAt: Time; lastLogin: Time; characterId: string; agentId: string;
  preferences: Record<string, unknown>;
}

export interface AgentDocument {
  title: string; description: string; fileType: string; contentType: string;
  storagePath: string; fileName: string; fileSize: number; sha256: string;
  sourceCompany: string | null; companyKey: string | null; sourcePerson: string | null;
  sourceLocation: string | null; boothId: string | null;
  missionId: string | null; missionTitle: string | null;
  eventId: string | null; eventName: string | null;
  collectedAt: Time; collectedBy: string; documentCategory: DocCategory;
  tags: string[]; folderId: string | null; searchTokens: string[];
  extractionStatus: 'pending' | 'done' | 'unsupported' | 'failed';
  summary: string | null;
}

export interface ExtractedProduct {
  sku: string; name: string; spec: string; unitPrice: number; quantity: number | null;
}
export interface DocumentExtraction {
  schemaVersion: 1; engine: string; companyName: string | null; products: ExtractedProduct[];
  prices: number[];
  terms: { warrantyYears: number | null; deliveryDays: number | null; discountPct: number | null; total: number | null };
  summary: string; keywords: string[]; textLength: number; chunkCount: number;
}

export type MissionStatus = 'queued' | 'active' | 'completed' | 'failed' | 'cancelled';
export interface MissionObjective { id: string; label: string; target: number; keys: string[] }
export interface Mission {
  title: string; description: string; objectives: MissionObjective[]; status: MissionStatus;
  progress: number; createdAt: Time; completedAt: Time | null; runner: 'demo' | 'external';
  results: { summary: string; reportDocumentId: string | null; documentIds: string[] } | null;
  error: string | null;
}

export interface AgentActivity {
  activityType: 'navigation' | 'conversation' | 'negotiation' | 'document' | 'mission' | 'booking' | 'connection';
  description: string; location: string | null; missionId: string | null; timestamp: Time; result: string | null;
}

/** users/{uid}/bookings doubles as the user's calendar: vendor meetings, agreed follow-ups and their own talks. */
export interface Booking {
  kind: 'meeting' | 'follow_up' | 'talk'; title: string; eventId: string; locationId: string | null; locationName: string;
  withName: string | null; company: string | null; appointmentTime: Time; durationMin: number; status: 'confirmed' | 'cancelled'; details: string;
}
export interface FollowUpProposal { id: string; topic: string; startsAt: number; durationMin: number; place: string }

export interface Notification { title: string; body: string; documentId: string | null; missionId: string | null; createdAt: Time; read: boolean }

export type Vec2 = [x: number, z: number];

export type AttendeeRole = 'attendee' | 'speaker' | 'exhibitor';
/** What other people can see. agentId is the public handle; UIDs and email addresses are never shared. */
export interface AttendeeCard { agentId: string; name: string; characterId: string; role: AttendeeRole; company: string; bio: string }
export interface AttendeePresence { card: AttendeeCard; position: Vec2; placeId: string | null; path: { points: Vec2[]; elapsedMs: number; durationMs: number } | null }

/** users/{uid}/contacts/{agentId}: each side keeps its own copy. */
export interface Contact extends AttendeeCard {
  metAt: Time; metLocation: string; eventId: string; eventName: string; notes: string;
  lastMessage: string; lastMessageAt: Time; unread: number; blocked: boolean;
  /** Present only after both sides agreed to swap. */
  details: ContactDetails | null;
}
export interface ContactMessage { from: 'me' | 'them'; via: 'person' | 'agent'; text: string; at: Time; offer: { id: string; title: string; fileSize: number } | null;
  followUp: FollowUpProposal | null; infoRequestId: string | null; handled: boolean }
export interface ContactDetails { email: string; phone: string; website: string; jobTitle: string }

/** Messages on the live WebSocket. Private events go only to one account; presence goes to everyone on the floor. */
export type LiveEvent =
  | { type: 'ready'; serverTime: number; me: AttendeePresence; others: AttendeePresence[] }
  | { type: 'presence'; attendee: AttendeePresence }
  | { type: 'left'; agentId: string }
  | { type: 'path'; points: Vec2[]; elapsedMs: number; durationMs: number; destination: string; destinationName: string }
  | { type: 'arrived'; position: Vec2; placeId: string; name: string }
  | { type: 'dialogue'; boothId: string; speaker: 'agent' | 'rep'; name: string; text: string }
  | { type: 'message'; contactId: string; name: string; text: string; offerId: string | null }
  | { type: 'question'; sessionId: string; questionId: string; from: string; text: string }
  | { type: 'document'; documentId: string; title: string; company: string | null }
  | { type: 'status'; text: string };

const WORDS: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10 };
export function firstNumber(text: string): number | null {
  const digits = text.match(/\b\d{1,2}\b/);
  if (digits) return Number(digits[0]);
  for (const word of text.toLowerCase().split(/\W+/)) if (WORDS[word]) return WORDS[word]!;
  return null;
}
