// Grows the planting with ez-tree (MIT). Usage: node assets-src/build_trees.mjs
const el = () => ({ addEventListener() {}, removeEventListener() {}, setAttribute() {}, style: {} });
globalThis.document = { createElement: el, createElementNS: el }; globalThis.self = globalThis; globalThis.Image = class { addEventListener() {} };
const { Tree, TreePreset } = await import('@dgreenheck/ez-tree');
import { Document, NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { quantize, weld } from '@gltf-transform/functions';
import sharp from 'sharp';
import fs from 'node:fs';
import path from 'node:path';
const lib = path.resolve('node_modules/@dgreenheck/ez-tree/src/lib/assets'), out = new URL('../web/public/models/', import.meta.url).pathname, io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
const jpg = (f, s, q = 80) => sharp(`${lib}/${f}`).resize(s, s).webp({ quality: q }).toBuffer();
async function grow(name, preset, tweak, leafTex, bark, height, tint) {
  const t = new Tree(); t.loadPreset(preset); tweak(t.options); t.generate();
  const doc = new Document(), buf = doc.createBuffer(), scene = doc.createScene(), node = doc.createNode(name); scene.addChild(node); const mesh = doc.createMesh(name); node.setMesh(mesh);
  const b = t.branchesMesh.geometry, l = t.leavesMesh.geometry; let top = 0; for (const g of [b, l]) { const p = g.attributes.position; for (let i = 0; i < p.count; i++) top = Math.max(top, p.getY(i)); }
  const k = height / top, add = (g, mat, soft) => {
    const p = g.attributes.position, n = g.attributes.normal, P = new Float32Array(p.count * 3), N = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i) * k, y = p.getY(i) * k, z = p.getZ(i) * k; P.set([x, y, z], i * 3); let nx = n.getX(i), ny = n.getY(i), nz = n.getZ(i);
      // Leaves take most of their shading from the crown as a whole, which reads as soft foliage instead of flat cards.
      if (soft) { const cx = x, cy = y - height * 0.62, cz = z, L = Math.hypot(cx, cy, cz) || 1, s = 0.9; nx = nx * (1 - s) + (cx / L) * s; ny = Math.abs(ny) * (1 - s) + (cy / L * 0.8 + 0.35) * s; nz = nz * (1 - s) + (cz / L) * s; }
      const q = Math.hypot(nx, ny, nz) || 1; N.set([nx / q, ny / q, nz / q], i * 3);
    }
    const acc = (type, a) => doc.createAccessor().setType(type).setArray(a).setBuffer(buf), ix = g.index.array;
    mesh.addPrimitive(doc.createPrimitive().setAttribute('POSITION', acc('VEC3', P)).setAttribute('NORMAL', acc('VEC3', N)).setAttribute('TEXCOORD_0', acc('VEC2', new Float32Array(g.attributes.uv.array))).setIndices(acc('SCALAR', p.count > 65535 ? new Uint32Array(ix) : new Uint16Array(ix))).setMaterial(mat));
    return ix.length / 3;
  };
  const tex = (n, d) => doc.createTexture(n).setImage(new Uint8Array(d)).setMimeType('image/webp');
  const wood = doc.createMaterial('bark').setBaseColorTexture(tex('bark', await jpg(`bark/${bark}_color_1k.jpg`, 512))).setNormalTexture(tex('barkn', await jpg(`bark/${bark}_normal_1k.jpg`, 512))).setRoughnessFactor(0.9).setMetallicFactor(0);
  const leaf = doc.createMaterial('leaf').setBaseColorTexture(tex('leaf', await sharp(`${lib}/leaves/${leafTex}_color.png`).resize(512, 512).webp({ quality: 86, alphaQuality: 92, exact: true }).toBuffer())).setBaseColorFactor([...tint, 1]).setRoughnessFactor(0.62).setMetallicFactor(0).setAlphaMode('MASK').setAlphaCutoff(0.45).setDoubleSided(true);
  const a = add(b, wood, false), c = add(l, leaf, true); doc.createExtension(ALL_EXTENSIONS.find((e) => e.EXTENSION_NAME === 'EXT_texture_webp')).setRequired(true);
  await doc.transform(weld(), quantize()); await io.write(`${out}${name}.glb`, doc); console.log(name, `${a}+${c} tris`, `${Math.round(fs.statSync(`${out}${name}.glb`).size / 1024)} KB`);
}
console.log(Object.keys(TreePreset ?? {}).join(' '));
const dense = (o) => { o.branch.sections = { 0: 8, 1: 5, 2: 4, 3: 2 }; o.branch.segments = { 0: 9, 1: 5, 2: 3, 3: 3 }; o.leaves.start = 0; };
await grow('ficus', 'Ash Medium', (o) => { dense(o); o.seed = 4211; o.branch.children = { 0: 11, 1: 6, 2: 4 }; o.branch.start = { 1: 0.42, 2: 0.18, 3: 0 }; o.branch.length = { 0: 40, 1: 19, 2: 9, 3: 5 }; o.branch.angle = { 1: 58, 2: 62, 3: 55 }; o.branch.radius[1] = 0.5; o.leaves.count = 14; o.leaves.size = 2.35; }, 'ash', 'oak', 4.9, [0.8, 0.95, 0.72]);
await grow('olive', 'Ash Medium', (o) => { dense(o); o.seed = 77; o.branch.children = { 0: 8, 1: 5, 2: 4 }; o.branch.start = { 1: 0.36, 2: 0.15, 3: 0 }; o.branch.length = { 0: 30, 1: 18, 2: 9, 3: 5 }; o.branch.angle = { 1: 52, 2: 60, 3: 55 }; o.branch.radius[1] = 0.5; o.leaves.count = 14; o.leaves.size = 2.5; }, 'ash', 'willow', 3.7, [0.86, 0.95, 0.78]);
// Seen only through glass or from high above, so a fraction of the detail is enough
await grow('treefar', 'Ash Medium', (o) => { o.seed = 4211; o.branch.levels = 2; o.branch.sections = { 0: 5, 1: 3, 2: 2, 3: 2 }; o.branch.segments = { 0: 6, 1: 4, 2: 3, 3: 3 }; o.branch.children = { 0: 11, 1: 6, 2: 0 }; o.branch.start = { 1: 0.32, 2: 0.1, 3: 0 }; o.branch.length = { 0: 40, 1: 20, 2: 10, 3: 5 }; o.branch.angle = { 1: 58, 2: 62, 3: 55 }; o.branch.radius[1] = 0.5; o.leaves.start = 0; o.leaves.count = 11; o.leaves.size = 5.2; }, 'ash', 'oak', 4.9, [0.8, 0.95, 0.72]);
await grow('shrub', 'Bush 1', (o) => { o.seed = 12; o.branch.segments = { 0: 3, 1: 3, 2: 3, 3: 3 }; for (const k of [0, 1, 2, 3]) o.branch.sections[k] = Math.max(2, Math.round(o.branch.sections[k] / 3)); }, 'ash', 'oak', 1.0, [0.55, 0.72, 0.5]);
