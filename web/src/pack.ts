/** Loads the bundled 3D data of the hosted copy, then answers requests for it from memory and points images at their short names. */
export async function loadPack(progress: (part: number) => void): Promise<void> {
  const { size, index, images } = (await (await fetch('./hall.json')).json()) as { size: number; index: Record<string, [at: number, length: number]>; images: Record<string, number> };
  const r = await fetch('./hall.bin'); if (!r.ok) throw new Error(`Download failed (${r.status})`); const pack = new Uint8Array(size), reader = r.body!.getReader(); let at = 0;
  for (;;) { const { done, value } = await reader.read(); if (done) break; pack.set(value, at); at += value.length; progress(at / size); }
  if (at !== size) throw new Error('The download was cut short');
  const key = (url: string) => { const m = /(?:^|\/)((?:people|models|photos|tex|env)\/[\w.-]+)$/.exec(url); return m ? `./${m[1]}` : ''; };
  const real = window.fetch.bind(window); window.fetch = (input, init) => { const e = index[key(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url)]; return e ? Promise.resolve(new Response(pack.slice(e[0], e[0] + e[1]))) : real(input, init); };
  const src = Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, 'src')!;
  Object.defineProperty(HTMLImageElement.prototype, 'src', { ...src, set(this: HTMLImageElement, v: string) { const i = images[key(String(v))]; src.set!.call(this, i === undefined ? v : `./i/${i}.webp`); } });
}
