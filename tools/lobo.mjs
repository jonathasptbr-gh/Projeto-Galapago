/**
 * O `Lobo.glb` servido, a partir do original (`arte/modelos/Lobo.glb`): só os clipes que
 * o jogo toca. A malha, os ossos e os clipes que ficam são os mesmos bytes. Um clipe a
 * mais no jogo entra em `CLIPES_DO_JOGO` e o arquivo se refaz: `node tools/lobo.mjs`.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

export const ORIGINAL = new URL('../arte/modelos/Lobo.glb', import.meta.url);
export const SERVIDO = new URL('../web/public/models/Lobo.glb', import.meta.url);
/** Os que `corpo_view.ts` escolhe. O original traz 24: 12 e as cópias deles, `AnimalArmature|*`. */
export const CLIPES_DO_JOGO = ['Attack', 'Gallop', 'Gallop_Jump', 'Walk', 'Idle'];

const JSON_CHUNK = 0x4e4f534a, BIN_CHUNK = 0x004e4942;
const ate4 = (n) => (n + 3) & ~3;

export function soOsClipes(glb, nomes) {
  const tamJson = glb.readUInt32LE(12);
  const doc = JSON.parse(glb.subarray(20, 20 + tamJson).toString('utf8'));
  const bin = glb.subarray(28 + tamJson);
  const falta = nomes.filter((n) => !doc.animations.some((a) => a.name === n));
  if (falta.length) throw new Error(`clipe que o original não tem: ${falta.join(', ')}`);
  doc.animations = doc.animations.filter((a) => nomes.includes(a.name));

  // Os acessores em uso, na ordem do arquivo, e a troca de número de cada um.
  const usos = [
    ...doc.meshes.flatMap((m) => m.primitives).flatMap((p) => [[p, 'indices'], ...Object.keys(p.attributes).map((k) => [p.attributes, k])]),
    ...doc.skins.map((s) => [s, 'inverseBindMatrices']),
    ...doc.animations.flatMap((a) => a.samplers).flatMap((s) => [[s, 'input'], [s, 'output']]),
  ].filter(([o, k]) => o[k] !== undefined);
  const velhos = [...new Set(usos.map(([o, k]) => o[k]))].sort((a, b) => a - b);
  for (const [o, k] of usos) o[k] = velhos.indexOf(o[k]);
  doc.accessors = velhos.map((i) => doc.accessors[i]);
  const vistas = [...new Set(doc.accessors.map((a) => a.bufferView))].sort((a, b) => a - b);
  for (const a of doc.accessors) a.bufferView = vistas.indexOf(a.bufferView);

  const pedacos = [];
  let fim = 0;
  doc.bufferViews = vistas.map((i) => {
    const v = doc.bufferViews[i], de = v.byteOffset ?? 0;
    const p = Buffer.alloc(ate4(v.byteLength));
    bin.copy(p, 0, de, de + v.byteLength);
    pedacos.push(p);
    const nova = { ...v, byteOffset: fim };
    fim += p.length;
    return nova;
  });
  doc.buffers = [{ byteLength: fim }];

  const texto = Buffer.from(JSON.stringify(doc), 'utf8');
  const json = Buffer.alloc(ate4(texto.length), 0x20);
  texto.copy(json);
  const cab = Buffer.alloc(20), cabBin = Buffer.alloc(8);
  glb.copy(cab, 0, 0, 8);
  cab.writeUInt32LE(28 + json.length + fim, 8);
  cab.writeUInt32LE(json.length, 12);
  cab.writeUInt32LE(JSON_CHUNK, 16);
  cabBin.writeUInt32LE(fim, 0);
  cabBin.writeUInt32LE(BIN_CHUNK, 4);
  return Buffer.concat([cab, json, cabBin, ...pedacos]);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const b = soOsClipes(readFileSync(ORIGINAL), CLIPES_DO_JOGO);
  writeFileSync(SERVIDO, b);
  process.stdout.write(`${b.length} bytes, ${CLIPES_DO_JOGO.length} clipes\n`);
}
