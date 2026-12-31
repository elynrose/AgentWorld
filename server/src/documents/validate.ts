import { createConnection } from 'node:net';
import { fileTypeFromBuffer } from 'file-type';
import { getDocumentProxy } from 'unpdf';
import { config } from '../config';
import { AppError } from '../errors';

/** Allowed types. HTML, SVG, archives, executables and macro-enabled Office files are all absent on purpose. */
const TYPES: Record<string, { mime: string; kind: 'pdf' | 'office' | 'image' | 'text' }> = {
  pdf: { mime: 'application/pdf', kind: 'pdf' },
  docx: { mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', kind: 'office' },
  xlsx: { mime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', kind: 'office' },
  pptx: { mime: 'application/vnd.openxmlformats-officedocument.presentationml.presentation', kind: 'office' },
  png: { mime: 'image/png', kind: 'image' }, jpg: { mime: 'image/jpeg', kind: 'image' }, webp: { mime: 'image/webp', kind: 'image' },
  txt: { mime: 'text/plain; charset=utf-8', kind: 'text' }, md: { mime: 'text/markdown; charset=utf-8', kind: 'text' }, csv: { mime: 'text/csv; charset=utf-8', kind: 'text' },
};
const reject = (message: string, code = 'file_rejected') => new AppError(422, code, message);

export interface ValidFile { extension: string; contentType: string; fileName: string }

export function cleanFileName(raw: string): string {
  const base = raw.normalize('NFKC').split(/[\\/]/).pop() ?? '';
  const cleaned = base.replace(/[^\p{L}\p{N}._ -]/gu, '').replace(/\s+/g, '-').replace(/\.{2,}/g, '.').replace(/^[.-]+/, '');
  const dot = cleaned.lastIndexOf('.');
  return dot < 1 ? cleaned.slice(0, 90) : cleaned.slice(0, dot).slice(0, 90) + cleaned.slice(dot).toLowerCase();
}

export async function validateFile(bytes: Buffer, rawName: string): Promise<ValidFile> {
  if (!bytes.length) throw reject('The file is empty.');
  if (bytes.length > config.MAX_FILE_MB * 1024 * 1024) throw new AppError(413, 'file_too_large', `Files can be up to ${config.MAX_FILE_MB} MB.`);
  const fileName = cleanFileName(rawName);
  let extension = fileName.split('.').pop() ?? '';
  if (extension === 'jpeg') extension = 'jpg';
  const type = TYPES[extension];
  if (!type || !fileName.includes('.')) throw reject(`That file type is not supported. Use ${Object.keys(TYPES).join(', ')}.`, 'unsupported_type');

  // The bytes decide the type; the name only has to agree with them.
  const detected = await fileTypeFromBuffer(bytes);
  if (type.kind === 'text') {
    if (detected || bytes.includes(0)) throw reject('The contents do not match the file name.', 'type_mismatch');
    try { new TextDecoder('utf-8', { fatal: true }).decode(bytes); } catch { throw reject('Text files must use UTF-8.', 'type_mismatch'); }
  } else if (detected?.ext !== extension) throw reject('The contents do not match the file name.', 'type_mismatch');

  if (type.kind === 'pdf') await inspectPdf(bytes);
  if (type.kind === 'office') inspectZip(bytes);
  await virusScan(bytes);
  return { extension, contentType: type.mime, fileName };
}

async function inspectPdf(bytes: Buffer) {
  // Some active content is visible in the raw bytes; the parser finds scripts and attachments inside compressed objects.
  if (/\/(JavaScript|JS|Launch|EmbeddedFile|RichMedia|XFA)\b/.test(bytes.toString('latin1'))) throw reject('This PDF contains scripts or embedded files, so it was not saved.', 'active_content');
  let pdf;
  try { pdf = await getDocumentProxy(new Uint8Array(bytes)); } catch { throw reject('This PDF is damaged or password protected.', 'unreadable'); }
  try {
    const [scripts, attachments, open] = await Promise.all([pdf.getJSActions(), pdf.getAttachments(), pdf.getOpenAction()]);
    if (scripts || (attachments && Object.keys(attachments).length) || (open as { action?: string } | null)?.action) throw reject('This PDF contains scripts or embedded files, so it was not saved.', 'active_content');
  } finally { await pdf.loadingTask.destroy(); }
}

/** Reads the zip directory without unpacking, to refuse macros, embedded objects and decompression bombs. */
function inspectZip(b: Buffer) {
  const bad = reject('This Office file is damaged.', 'unreadable');
  const end = b.lastIndexOf(Buffer.from([0x50, 0x4b, 5, 6]));
  if (end < 0 || end + 22 > b.length) throw bad;
  const count = b.readUInt16LE(end + 10);
  let at = b.readUInt32LE(end + 16), total = 0;
  for (let i = 0; i < count; i++) {
    if (at + 46 > b.length || b.readUInt32LE(at) !== 0x02014b50) throw bad;
    total += b.readUInt32LE(at + 24);
    const n = b.readUInt16LE(at + 28), name = b.toString('utf8', at + 46, at + 46 + n);
    if (/vbaProject|\/embeddings\/|activeX|\.(exe|dll|js|vbs|bat|ps1|scr)$/i.test(name)) throw reject('This Office file contains macros or embedded objects, so it was not saved.', 'active_content');
    at += 46 + n + b.readUInt16LE(at + 30) + b.readUInt16LE(at + 32);
  }
  if (total > 200 * 1024 * 1024 || total / b.length > 150) throw reject('This Office file expands to an unsafe size.', 'archive_bomb');
}

/** Streams to clamd when configured. Any scanner failure refuses the file. */
async function virusScan(bytes: Buffer): Promise<void> {
  if (!config.CLAMAV_HOST) return;
  const reply = await new Promise<string>((resolve, rejectP) => {
    const s = createConnection({ host: config.CLAMAV_HOST!, port: config.CLAMAV_PORT, timeout: 20_000 }, () => {
      s.write('zINSTREAM\0');
      for (let i = 0; i < bytes.length; i += 65536) {
        const part = bytes.subarray(i, i + 65536), len = Buffer.alloc(4);
        len.writeUInt32BE(part.length); s.write(len); s.write(part);
      }
      s.write(Buffer.alloc(4));
    });
    let out = '';
    s.on('data', (d) => { out += d; }); s.on('end', () => resolve(out));
    s.on('timeout', () => s.destroy(new Error('timeout'))); s.on('error', rejectP);
  }).catch(() => { throw new AppError(503, 'scan_unavailable', 'The virus scanner is unavailable, so the file was not saved. Try again shortly.'); });
  if (!/\bOK\0?\s*$/.test(reply)) throw reject('The virus scanner flagged this file, so it was not saved.', 'malware');
}
