// Entry for the hosted copy: fetch the assets first, then load the hall, because its textures start loading on import.
import { createRoot } from 'react-dom/client';
import { loadPack } from './pack';
import './styles.css';

const line = document.querySelector('#wait small')!;
try {
  await loadPack((p) => { line.textContent = `Downloading, ${Math.round(p * 100)}%`; });
  const { default: App } = await import('./demo-app');
  await Promise.race([Promise.allSettled([document.fonts.load('800 60px "Archivo Variable"'), document.fonts.load('500 60px "Archivo Variable"')]), new Promise((r) => setTimeout(r, 4000))]);
  createRoot(document.getElementById('root')!).render(<App />);
} catch (e) { line.textContent = `The hall could not be opened. Check your connection and reload. (${(e as Error).message})`; }
