/** Loads the 3D data of the hosted copy, then answers requests for it from memory and points images at their short names. */
type Native = typeof Uint8Array & { fromBase64?: (s: string) => Uint8Array<ArrayBuffer> };
const decode = (s: string): Uint8Array<ArrayBuffer> => { const f = (Uint8Array as Native).fromBase64; if (f) return f.call(Uint8Array, s); const t = atob(s), out = new Uint8Array(t.length); for (let i = 0; i < t.length; i++) out[i] = t.charCodeAt(i); return out; };
export async function loadPack(progress: (part: number) => void): Promise<void> {
  const { sizes, images } = (await (await fetch('./hall.json')).json()) as { sizes: number[]; images: Record<string, number> }, total = sizes.reduce((a, b) => a + b, 0), data = new Map<string, string>(); let got = 0;
  const part = async (i: number, tries = 3): Promise<void> => {
    let mine = 0;
    try {
      const r = await fetch(`./hall-${i}.json`); if (!r.ok) throw new Error(`part ${i + 1}, error ${r.status}`); const reader = r.body!.getReader(), text = new TextDecoder(), chunks: string[] = [];
      for (;;) { const { done, value } = await reader.read(); if (done) break; mine += value.length; got += value.length; progress(Math.min(1, got / total)); chunks.push(text.decode(value, { stream: true })); }
      for (const [k, v] of Object.entries(JSON.parse(chunks.join('')) as Record<string, string>)) data.set(k, v);
    } catch (e) { got -= mine; if (tries <= 1) throw e; await new Promise((r) => setTimeout(r, 800)); return part(i, tries - 1); }
  };
  await Promise.all(sizes.map((_, i) => part(i)));
  const key = (url: string) => { const m = /(?:^|\/)((?:people|models|photos|tex|env)\/[\w.-]+)$/.exec(url.split(/[?#]/)[0]!); return m ? `./${m[1]}` : ''; };
  const real = window.fetch.bind(window); window.fetch = (input, init) => { const s = data.get(key(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url)); return s === undefined ? real(input, init) : Promise.resolve(new Response(decode(s))); };
  const src = Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, 'src')!;
  Object.defineProperty(HTMLImageElement.prototype, 'src', { ...src, set(this: HTMLImageElement, v: string) { const i = images[key(String(v))]; src.set!.call(this, i === undefined ? v : `./i/${i}.webp`); } });
}
