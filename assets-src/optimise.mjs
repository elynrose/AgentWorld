// Shrinks the third-party models for the web. Usage: node assets-src/optimise.mjs <folder with the original .glb files>
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { dedup, flatten, join, prune, quantize, simplify, textureCompress, unpartition, weld } from '@gltf-transform/functions';
import { MeshoptSimplifier } from 'meshoptimizer';
import sharp from 'sharp';
import fs from 'node:fs';
const [src] = process.argv.slice(2), out = new URL('../web/public/models/', import.meta.url).pathname, io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
await MeshoptSimplifier.ready;
const jobs = [['SheenChair', 'armchair', 1024, 0.5], ['SheenWoodLeatherSofa', 'sofa', 1024, 0.35], ['CarConcept', 'car', 1024, 0.45], ['DiffuseTransmissionPlant', 'pothos', 1024, 0.5], ['CommercialRefrigerator', 'fridge', 1024, 0.4], ['GlassVaseFlowers', 'flowers', 512, 0.5]];
for (const [name, to, size, ratio] of jobs) {
  const doc = await io.read(`${src}/kh-${name}.glb`), root = doc.getRoot();
  for (const m of root.listMaterials()) {
    // Real refraction needs an extra render pass per frame. Tinted alpha glass reads the same at this distance.
    const t = m.getExtension('KHR_materials_transmission');
    if (t && t.getTransmissionFactor() > 0.3) { m.setAlphaMode('BLEND'); const c = m.getBaseColorFactor(); m.setBaseColorFactor([c[0], c[1], c[2], Math.min(c[3], name === 'CarConcept' ? 0.55 : 0.28)]); m.setRoughnessFactor(Math.min(m.getRoughnessFactor(), 0.1)); }
    for (const e of ['KHR_materials_transmission', 'KHR_materials_volume', 'KHR_materials_diffuse_transmission', 'KHR_materials_iridescence', 'KHR_materials_variants', 'KHR_materials_anisotropy', 'KHR_materials_ior', 'KHR_materials_volume_scatter']) m.setExtension(e, null);
  }
  for (const a of root.listAnimations()) a.dispose();
  for (const c of root.listCameras()) c.dispose();
  for (const e of root.listExtensionsUsed()) if (['KHR_materials_variants', 'KHR_lights_punctual', 'KHR_xmp_json_ld'].includes(e.extensionName)) e.dispose();
  await doc.transform(dedup(), flatten(), join(), weld(), simplify({ simplifier: MeshoptSimplifier, ratio, error: 0.002 }), textureCompress({ encoder: sharp, targetFormat: 'webp', resize: [size, size], quality: 82 }), prune(), quantize(), unpartition());
  await io.write(`${out}${to}.glb`, doc);
  let tris = 0; for (const m of root.listMeshes()) for (const p of m.listPrimitives()) tris += (p.getIndices()?.getCount() ?? 0) / 3;
  console.log(to, `${Math.round(fs.statSync(`${out}${to}.glb`).size / 1024)} KB`, `${tris} tris`, root.listMaterials().map((m) => m.getName()).join('|').slice(0, 300), root.listExtensionsUsed().map((e) => e.extensionName).join(','));
}
