import { createHash } from 'node:crypto';
import { applicationDefault } from 'firebase-admin/app';
import type { TalkSession } from '../../../shared/src/exhibition';
import { config } from '../config';
import { AppError } from '../errors';
import { bucket } from '../firebase';

/** Optional server-side speech. Each line is synthesised once, then replayed from Storage for every listener. */
export async function lineAudio(eventId: string, talk: TalkSession, index: number): Promise<Buffer> {
  if (config.TTS_PROVIDER !== 'google') throw new AppError(404, 'browser_tts', 'This server uses browser voices.');
  const line = talk.lines[index];
  if (!line) throw new AppError(404, 'not_found', 'That line does not exist.');
  const id = createHash('sha256').update(JSON.stringify([line.text, talk.voice])).digest('hex');
  const file = bucket.file(`exhibitions/${eventId}/audio/${id}.mp3`);
  if ((await file.exists())[0]) return (await file.download())[0];
  const { access_token } = await applicationDefault().getAccessToken();
  const res = await fetch('https://texttospeech.googleapis.com/v1/text:synthesize', {
    method: 'POST', signal: AbortSignal.timeout(20_000),
    headers: { authorization: `Bearer ${access_token}`, 'content-type': 'application/json', 'x-goog-user-project': config.FIREBASE_PROJECT_ID },
    body: JSON.stringify({ input: { text: line.text }, voice: { languageCode: talk.voice.lang }, audioConfig: { audioEncoding: 'MP3', speakingRate: talk.voice.rate, pitch: (talk.voice.pitch - 1) * 10 } }),
  });
  if (!res.ok) throw new AppError(502, 'tts_failed', 'Speech is unavailable right now. Captions still work.');
  const bytes = Buffer.from(((await res.json()) as { audioContent: string }).audioContent, 'base64');
  await file.save(bytes, { resumable: false, contentType: 'audio/mpeg' });
  return bytes;
}
