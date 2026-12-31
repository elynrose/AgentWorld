import { auth } from './firebase';

export class ApiError extends Error { constructor(public code: string, message: string) { super(message); } }
const base = import.meta.env.VITE_API_URL ?? '';

async function send(method: string, path: string, body?: unknown, headers: Record<string, string> = {}): Promise<Response> {
  const token = await auth.currentUser?.getIdToken();
  const file = body instanceof Blob;
  let res: Response;
  try {
    res = await fetch(`${base}/api${path}`, { method, headers: { authorization: `Bearer ${token}`, ...(body !== undefined && !file ? { 'content-type': 'application/json' } : {}), ...headers }, body: body === undefined ? undefined : file ? body : JSON.stringify(body) });
  } catch { throw new ApiError('offline', 'The server could not be reached. Check your connection and try again.'); }
  if (!res.ok) {
    const e = await res.json().catch(() => null) as { error?: { code: string; message: string } } | null;
    throw new ApiError(e?.error?.code ?? 'internal', e?.error?.message ?? 'Something went wrong. Try again.');
  }
  return res;
}
export const api = async <T = unknown>(method: string, path: string, body?: unknown): Promise<T> => (await send(method, path, body)).json() as Promise<T>;
export const uploadFile = async (file: File, category: string) => (await send('POST', '/documents', file, { 'content-type': 'application/octet-stream', 'x-file-name': encodeURIComponent(file.name), 'x-file-category': category })).json() as Promise<{ documentId: string; alreadySaved: boolean }>;
export const fetchBlob = async (path: string) => (await send('GET', path)).blob();
export async function downloadDocument(id: string, fileName: string) { saveBlob(await fetchBlob(`/documents/${id}/content`), fileName); }
export function saveBlob(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob), a = document.createElement('a');
  a.href = url; a.download = fileName; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
