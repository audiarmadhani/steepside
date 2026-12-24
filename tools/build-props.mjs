// node tools/build-props.mjs <polyhaven dir>   Shrinks CC0 scanned props to game size.
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { dedup, prune, simplify, textureCompress, weld, flatten, join } from '@gltf-transform/functions';
import { MeshoptSimplifier } from 'meshoptimizer';
import sharp from 'sharp';
const PH = process.argv[2];
await MeshoptSimplifier.ready;
const KEEP = { street_lamp_01: [1500, 512], fire_hydrant: [1600, 512], metal_trash_can: [1800, 512], concrete_road_barrier: [900, 512], covered_car: [5000, 1024], modular_fire_escape: [11000, 512], utility_box_01: [700, 512], outdoor_table_chair_set_01: [2400, 512], planter_box_02: [900, 512], exterior_aircon_unit: [4000, 512], namaqualand_cliff_02: [5000, 1024], rock_face_01: [2600, 1024], rock_face_02: [2600, 1024], namaqualand_boulder_02: [900, 512], shrub_02: [9000, 1024], shrub_03: [6000, 1024], fern_02: [900, 512], cardboard_box_01: [1500, 512], trashbag: [500, 512], WetFloorSign_01: [300, 512], plastic_crate_01: [800, 512], painted_wooden_bench: [700, 512] };
const count = (doc) => doc.getRoot().listMeshes().flatMap((m) => m.listPrimitives()).reduce((s, p) => s + (p.getIndices()?.getCount() ?? 0) / 3, 0);
await Promise.all(Object.entries(KEEP).map(async ([name, [tris, size]]) => {
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS), doc = await io.read(`${PH}/mod/${name}/${name}.gltf`);
  await doc.transform(dedup(), weld(), flatten(), join());
  const before = count(doc);
  if (before > tris) await doc.transform(simplify({ simplifier: MeshoptSimplifier, ratio: tris / before, error: 0.08 }));
  await doc.transform(prune(), textureCompress({ encoder: sharp, targetFormat: 'webp', resize: [size, size], quality: 86 }));
  await io.write(`public/props/${name}.glb`, doc);
  console.log(name, Math.round(before), '->', Math.round(count(doc)), doc.getRoot().listNodes().map((n) => n.getName()).slice(0, 5).join(','));
}));
