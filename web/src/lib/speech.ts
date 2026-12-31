import type { TalkSession } from '../../../shared/src/exhibition';
import { fetchBlob } from './api';
import { get } from './store';

let audio: HTMLAudioElement | null = null, turn = 0;
export const canSpeak = () => 'speechSynthesis' in window;
export function hush() { turn++; if (canSpeak()) speechSynthesis.cancel(); audio?.pause(); audio = null; }
/** Speaks one line. Captions are always on screen, so a missing voice never hides the talk. */
export async function speak(sessionId: string, talk: TalkSession, index: number): Promise<void> {
  hush();
  const mine = turn, line = talk.lines[index];
  if (!line) return;
  if (get().session?.tts === 'google') {
    try {
      const url = URL.createObjectURL(await fetchBlob(`/talks/${sessionId}/audio/${index}`));
      if (mine !== turn) { URL.revokeObjectURL(url); return; }
      audio = new Audio(url); audio.onended = () => URL.revokeObjectURL(url);
      await audio.play(); return;
    } catch { if (mine !== turn) return; }
  }
  if (!canSpeak()) return;
  const u = new SpeechSynthesisUtterance(line.text);
  u.lang = talk.voice.lang; u.rate = talk.voice.rate; u.pitch = talk.voice.pitch;
  const voice = speechSynthesis.getVoices().find((v) => v.lang.replace('_', '-') === talk.voice.lang) ?? speechSynthesis.getVoices().find((v) => v.lang.startsWith(talk.voice.lang.slice(0, 2)));
  if (voice) u.voice = voice;
  speechSynthesis.speak(u);
}
