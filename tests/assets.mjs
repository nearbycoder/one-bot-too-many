// The model bank: valid glTF from Bloodshot, and nothing lost in packing.
// The GLB exists after npm run assets; the packed file is always in the repository.
import fs from 'node:fs';
import zlib from 'node:zlib';
import { K } from '../host/abi.ts';
let bad = 0;
const ok = (n, v, note = '') => {
  if (!v) bad++;
  console.log(v ? 'ok  ' : 'FAIL', n, note);
};
const glb = new URL('../build/onebot.glb', import.meta.url);
if (fs.existsSync(glb)) {
  const { default: validator } = await import('gltf-validator');
  const r = await validator.validateBytes(new Uint8Array(fs.readFileSync(glb)), { maxIssues: 20 });
  ok('Bloodshot wrote valid glTF', r.issues.numErrors === 0, `${r.issues.numErrors} errors, ${r.issues.numWarnings} warnings`);
} else console.log('skip build/onebot.glb is not here; run npm run assets to check it');
const pack = zlib.gunzipSync(fs.readFileSync(new URL('../public/models/onebot.pack.gz', import.meta.url)));
const head = JSON.parse(pack.subarray(8, 8 + pack.readUInt32LE(4)).toString());
/** Rows of [mesh number, name, size, height, [[first index, count, base vertex] × 3]]. */
const list = head.meshes;
ok(
  'every packed mesh has three levels of detail',
  list.every((m) => m[4].length === 3),
  `${list.length} meshes`,
);
ok(
  'levels only get simpler',
  list.every((m) => m[4][0][1] >= m[4][1][1] && m[4][1][1] >= m[4][2][1]),
);
ok(
  'mesh numbers fit the engine',
  list.every((m) => m[0] < K.MESHES),
);
process.exit(bad ? 1 : 0);
