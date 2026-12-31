import { createHash } from 'node:crypto';
import { FieldValue, Timestamp, type Query } from 'firebase-admin/firestore';
import type { AgentDocument, DocCategory, DocumentExtraction } from '../../../shared/src/types';
import { creditObjective, getMission, logActivity } from '../activity';
import { config } from '../config';
import { AppError, invalid, notFound, safeId } from '../errors';
import { activeExhibition } from '../exhibition/service';
import { bucket, col, db } from '../firebase';
import { publish } from '../realtime';
import { analyse, extractText, tokens } from './extract';
import { validateFile } from './validate';

/** Every function takes the owner's UID from a verified principal and only touches paths under users/{uid}. */
export type StoredDocument = AgentDocument & { id: string };
const CHUNK = 8000;

export interface IngestInput {
  bytes: Buffer; fileName: string; title: string; description?: string; category: DocCategory; collectedBy: string;
  source?: { company?: string | null; person?: string | null; location?: string | null; boothId?: string | null };
  missionId?: string | null; tags?: string[];
}
const searchTokens = (d: Pick<AgentDocument, 'title' | 'sourceCompany' | 'tags' | 'documentCategory' | 'fileName'>, extra: string[] = []) =>
  [...new Set([...tokens([d.title, d.sourceCompany ?? '', d.documentCategory.replace('_', ' '), d.fileName, ...d.tags].join(' ')), ...extra])].slice(0, 120);

export async function ingestDocument(uid: string, input: IngestInput): Promise<StoredDocument & { alreadySaved?: boolean }> {
  const title = input.title.trim().slice(0, 140);
  if (!title) throw invalid('A document needs a title.');
  const mission = input.missionId ? await getMission(uid, input.missionId) : null;
  const file = await validateFile(input.bytes, input.fileName);
  const sha256 = createHash('sha256').update(input.bytes).digest('hex');
  const documents = col(uid, 'documents');

  const same = await documents.where('sha256', '==', sha256).where('missionId', '==', mission?.id ?? null).limit(1).get();
  if (!same.empty) return { id: same.docs[0]!.id, ...(same.docs[0]!.data() as AgentDocument), alreadySaved: true };

  await adjustUsage(uid, input.bytes.length);
  const ref = documents.doc();
  const storagePath = `users/${uid}/documents/${ref.id}/${file.fileName}`;
  const object = bucket.file(storagePath);
  try {
    await object.save(input.bytes, {
      resumable: false, contentType: file.contentType,
      metadata: { cacheControl: 'private, no-store', contentDisposition: 'attachment', metadata: { ownerUid: uid, documentId: ref.id, sha256 } },
    });
    const show = await activeExhibition();
    const base = {
      title, description: (input.description ?? '').slice(0, 1000), fileType: file.extension, contentType: file.contentType, storagePath,
      fileName: file.fileName, fileSize: input.bytes.length, sha256,
      sourceCompany: input.source?.company ?? null, companyKey: input.source?.company?.toLowerCase() ?? null, sourcePerson: input.source?.person ?? null,
      sourceLocation: input.source?.location ?? null, boothId: input.source?.boothId ?? null,
      missionId: mission?.id ?? null, missionTitle: mission?.title ?? null, eventId: show.id, eventName: show.name,
      collectedBy: input.collectedBy, documentCategory: input.category, tags: (input.tags ?? []).map((t) => t.trim().slice(0, 30)).filter(Boolean).slice(0, 12),
      folderId: null, extractionStatus: 'pending' as const, summary: null,
    };
    const batch = db.batch();
    batch.create(ref, { ...base, searchTokens: searchTokens(base), collectedAt: FieldValue.serverTimestamp() });
    batch.create(col(uid, 'notifications').doc(), {
      title: 'Document saved', body: `${title} is in your library.`, documentId: ref.id, missionId: mission?.id ?? null, createdAt: FieldValue.serverTimestamp(), read: false,
    });
    batch.create(col(uid, 'agentActivity').doc(), {
      activityType: 'document', description: `Saved ${title}`, location: base.sourceLocation, missionId: mission?.id ?? null, timestamp: FieldValue.serverTimestamp(), result: file.fileName,
    });
    await batch.commit();
  } catch (e) {
    // No metadata means nobody could find the file, so remove it and give the space back.
    await object.delete({ ignoreNotFound: true }).catch(() => {});
    await adjustUsage(uid, -input.bytes.length).catch(() => {});
    throw e;
  }
  publish(uid, { type: 'document', documentId: ref.id, title, company: input.source?.company ?? null });
  await runExtraction(uid, ref.id, input.bytes, file.extension);
  if (mission && input.source?.boothId && (input.category === 'catalogue' || input.category === 'quotation')) {
    await creditObjective(uid, mission.id, input.category === 'catalogue' ? 'catalogues' : 'quotations', input.source.boothId);
  }
  if (mission && input.category === 'report') await creditObjective(uid, mission.id, 'report', ref.id);
  return getDocument(uid, ref.id);
}

/** Never blocks saving: the original stays available whatever happens here. */
async function runExtraction(uid: string, documentId: string, bytes: Buffer, extension: string) {
  const ref = col(uid, 'documents').doc(documentId);
  try {
    const text = await extractText(bytes, extension);
    if (text === null) { await ref.update({ extractionStatus: 'unsupported' }); return; }
    const doc = (await ref.get()).data() as AgentDocument;
    const info = analyse(text, doc.sourceCompany);
    const out = col(uid, 'documentExtractions').doc(documentId);
    const chunks = Array.from({ length: Math.min(60, Math.ceil(text.length / CHUNK)) }, (_, i) => text.slice(i * CHUNK, (i + 1) * CHUNK));
    const batch = db.batch();
    // Chunks are the unit a future semantic index would embed.
    chunks.forEach((t, i) => batch.set(out.collection('chunks').doc(String(i).padStart(4, '0')), { index: i, text: t, sha256: doc.sha256 }));
    batch.set(out, { ...info, chunkCount: chunks.length, extractedAt: FieldValue.serverTimestamp() });
    batch.update(ref, { extractionStatus: 'done', summary: doc.summary ?? info.summary, searchTokens: searchTokens(doc, info.keywords) });
    await batch.commit();
  } catch (e) {
    console.error('[extract]', documentId, (e as Error).message);
    await ref.update({ extractionStatus: 'failed' }).catch(() => {});
  }
}

async function adjustUsage(uid: string, delta: number) {
  const ref = db.collection('usage').doc(uid);
  await db.runTransaction(async (tx) => {
    const bytes = Math.max(0, ((await tx.get(ref)).get('storageBytes') ?? 0) + delta);
    if (delta > 0 && bytes > config.USER_QUOTA_MB * 1024 * 1024) throw new AppError(413, 'quota_exceeded', `This would go over your ${config.USER_QUOTA_MB} MB of storage. Delete some documents first.`);
    tx.set(ref, { storageBytes: bytes }, { merge: true });
  });
}

export async function getDocument(uid: string, documentId: string): Promise<StoredDocument> {
  const snap = await col(uid, 'documents').doc(safeId(documentId, 'document ID')).get();
  if (!snap.exists) throw notFound('That document');
  return { id: snap.id, ...(snap.data() as AgentDocument) };
}
export async function getExtraction(uid: string, documentId: string): Promise<DocumentExtraction | null> {
  return ((await col(uid, 'documentExtractions').doc(safeId(documentId, 'document ID')).get()).data() as DocumentExtraction) ?? null;
}
export async function getText(uid: string, documentId: string, page: number): Promise<string | null> {
  const s = await col(uid, 'documentExtractions').doc(safeId(documentId)).collection('chunks').doc(String(page).padStart(4, '0')).get();
  return s.exists ? (s.get('text') as string) : null;
}
export async function readBytes(uid: string, documentId: string): Promise<{ doc: StoredDocument; bytes: Buffer }> {
  const doc = await getDocument(uid, documentId);
  if (!doc.storagePath.startsWith(`users/${uid}/documents/`)) throw notFound('That document');
  const [bytes] = await bucket.file(doc.storagePath).download();
  return { doc, bytes };
}

export interface DocumentQuery {
  text?: string; category?: DocCategory; missionId?: string; eventId?: string; company?: string;
  collectedAfter?: Date; collectedBefore?: Date; limit?: number; cursor?: string;
}
export async function queryDocuments(uid: string, q: DocumentQuery): Promise<{ documents: StoredDocument[]; nextCursor: string | null }> {
  const limit = Math.min(50, q.limit ?? 20);
  const words = tokens([q.text ?? '', q.company ?? ''].join(' '));
  let query: Query = col(uid, 'documents');
  // Firestore allows one array-contains, so the longest (most selective) word narrows the query and the rest filter each page.
  const lead = [...words].sort((a, b) => b.length - a.length)[0];
  if (lead) query = query.where('searchTokens', 'array-contains', lead);
  if (q.category) query = query.where('documentCategory', '==', q.category);
  if (q.missionId) query = query.where('missionId', '==', q.missionId);
  if (q.eventId) query = query.where('eventId', '==', q.eventId);
  if (q.collectedAfter) query = query.where('collectedAt', '>=', Timestamp.fromDate(q.collectedAfter));
  if (q.collectedBefore) query = query.where('collectedAt', '<', Timestamp.fromDate(q.collectedBefore));
  query = query.orderBy('collectedAt', 'desc');
  if (q.cursor) {
    const after = await col(uid, 'documents').doc(safeId(q.cursor, 'cursor')).get();
    if (!after.exists) throw invalid('That cursor is no longer valid. Start the list again.');
    query = query.startAfter(after);
  }
  const snap = await query.limit(limit + 1).get();
  const page = snap.docs.slice(0, limit);
  const documents = page.map((d) => ({ id: d.id, ...(d.data() as AgentDocument) })).filter((d) => words.every((w) => d.searchTokens.includes(w)));
  return { documents, nextCursor: snap.docs.length > limit ? page.at(-1)!.id : null };
}

export async function renameDocument(uid: string, documentId: string, title: string): Promise<void> {
  const clean = title.trim();
  if (!clean || clean.length > 140) throw invalid('Use a title of 1 to 140 characters.');
  const doc = await getDocument(uid, documentId), info = await getExtraction(uid, documentId);
  await col(uid, 'documents').doc(doc.id).update({ title: clean, searchTokens: searchTokens({ ...doc, title: clean }, info?.keywords) });
}
export async function deleteDocument(uid: string, documentId: string): Promise<void> {
  const doc = await getDocument(uid, documentId);
  await bucket.file(doc.storagePath).delete({ ignoreNotFound: true });
  await db.recursiveDelete(col(uid, 'documentExtractions').doc(doc.id));
  await col(uid, 'documents').doc(doc.id).delete();
  await adjustUsage(uid, -doc.fileSize);
}
export async function attachToMission(uid: string, documentId: string, missionId: string): Promise<void> {
  const [doc, mission] = await Promise.all([getDocument(uid, documentId), getMission(uid, missionId)]);
  await col(uid, 'documents').doc(doc.id).update({ missionId: mission.id, missionTitle: mission.title });
  await logActivity(uid, { activityType: 'document', description: `Attached ${doc.title} to ${mission.title}`, location: null, missionId: mission.id, result: null });
}
export async function saveSummary(uid: string, documentId: string, summary?: string): Promise<string> {
  const doc = await getDocument(uid, documentId), info = await getExtraction(uid, documentId);
  const text = summary?.trim().slice(0, 4000) || info?.summary;
  if (!text) throw invalid('This file type cannot be summarised automatically. Read it and pass your own summary.', 'no_text');
  await col(uid, 'documents').doc(doc.id).update({ summary: text });
  return text;
}
export async function deleteFolder(uid: string, folderId: string): Promise<void> {
  const ref = col(uid, 'folders').doc(safeId(folderId, 'folder ID'));
  if (!(await ref.get()).exists) throw notFound('That folder');
  for (;;) {
    const snap = await col(uid, 'documents').where('folderId', '==', folderId).limit(400).get();
    if (snap.empty) break;
    const batch = db.batch();
    snap.docs.forEach((d) => batch.update(d.ref, { folderId: null }));
    await batch.commit();
  }
  await ref.delete();
}
