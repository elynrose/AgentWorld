// Bundles the hall's 3D data into one file with an index and gives the images short names, so a hosted copy has fewer files and can show progress.
import fs from 'node:fs';
const D = new URL('./demo-dist/', import.meta.url).pathname, index = {}, images = {}, pack = []; let size = 0, n = 0; fs.mkdirSync(`${D}i`);
for (const dir of ['people', 'models', 'photos', 'tex', 'env']) for (const f of fs.readdirSync(D + dir)) {
  if (f.endsWith('.webp')) { if (f.startsWith('portrait-')) continue; fs.copyFileSync(`${D}${dir}/${f}`, `${D}i/${n}.webp`); images[`./${dir}/${f}`] = n++; continue; }
  const b = fs.readFileSync(`${D}${dir}/${f}`); index[`./${dir}/${f}`] = [size, b.length]; pack.push(b); size += b.length;
}
fs.writeFileSync(`${D}hall.bin`, Buffer.concat(pack)); fs.writeFileSync(`${D}hall.json`, JSON.stringify({ size, index, images }));
for (const dir of ['people', 'models', 'photos', 'tex', 'env']) fs.rmSync(D + dir, { recursive: true }); console.log('images', n, 'pack MB', (size / 1e6).toFixed(1));
