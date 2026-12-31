// Prepares the hosted copy. Hosts often serve only web formats, so 3D data becomes JSON (file name -> base64), split into
// parts that download side by side. Images stay ordinary .webp files under short names.
import fs from 'node:fs';
const D = new URL('./demo-dist/', import.meta.url).pathname, images = {}, parts = [{}, {}, {}, {}], size = [0, 0, 0, 0]; let n = 0; fs.mkdirSync(`${D}i`); fs.mkdirSync(`${D}p`); const files = [];
for (const dir of ['people', 'models', 'photos', 'tex', 'env']) for (const f of fs.readdirSync(D + dir)) {
  if (f.endsWith('.webp')) { if (f.startsWith('portrait-')) { fs.copyFileSync(`${D}${dir}/${f}`, `${D}p/${f.slice(9)}`); continue; } fs.copyFileSync(`${D}${dir}/${f}`, `${D}i/${n}.webp`); images[`./${dir}/${f}`] = n++; } else files.push([`./${dir}/${f}`, fs.readFileSync(`${D}${dir}/${f}`)]);
}
for (const [name, b] of files.sort((a, b) => b[1].length - a[1].length)) { const i = size.indexOf(Math.min(...size)); parts[i][name] = b.toString('base64'); size[i] += b.length; }
const sizes = parts.map((p, i) => { const s = JSON.stringify(p); fs.writeFileSync(`${D}hall-${i}.json`, s); return s.length; });
fs.writeFileSync(`${D}hall.json`, JSON.stringify({ sizes, images }));
for (const dir of ['people', 'models', 'photos', 'tex', 'env']) fs.rmSync(D + dir, { recursive: true }); console.log('images', n, 'parts MB', sizes.map((s) => (s / 1e6).toFixed(1)).join(' '));
