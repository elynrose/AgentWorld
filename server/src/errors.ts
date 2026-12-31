/** An error whose message is safe to show to a user or an agent. */
export class AppError extends Error {
  constructor(public status: number, public code: string, message: string) { super(message); }
}
export const notFound = (what: string) => new AppError(404, 'not_found', `${what} was not found in this account.`);
export const invalid = (message: string, code = 'invalid') => new AppError(400, code, message);
export const conflict = (message: string, code = 'conflict') => new AppError(409, code, message);

/** Firestore IDs that came from outside. Rejecting slashes stops a crafted ID from reaching another path. */
export function safeId(id: string, what = 'ID'): string {
  if (!/^[A-Za-z0-9_-]{1,80}$/.test(id)) throw invalid(`That ${what} is not valid.`, 'bad_id');
  return id;
}
