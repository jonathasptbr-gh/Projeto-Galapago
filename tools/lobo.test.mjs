import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { CLIPES_DO_JOGO, ORIGINAL, SERVIDO, soOsClipes } from './lobo.mjs';

const original = readFileSync(ORIGINAL), servido = readFileSync(SERVIDO);
const abrir = (glb) => {
  const n = glb.readUInt32LE(12), doc = JSON.parse(glb.subarray(20, 20 + n).toString('utf8')), bin = glb.subarray(28 + n);
  const TIPO = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 }, BYTES = { 5121: 1, 5123: 2, 5125: 4, 5126: 4 };
  const ler = (i) => {
    const a = doc.accessors[i], v = doc.bufferViews[a.bufferView], de = (v.byteOffset ?? 0) + (a.byteOffset ?? 0);
    return bin.subarray(de, de + a.count * TIPO[a.type] * BYTES[a.componentType]);
  };
  const clipe = (nome) => {
    const c = doc.animations.find((a) => a.name === nome);
    return c.channels.map((k) => [k.target.node, k.target.path, ler(c.samplers[k.sampler].input), ler(c.samplers[k.sampler].output)]);
  };
  const pele = () => [
    ...doc.meshes.flatMap((m) => m.primitives).flatMap((p) => [ler(p.indices), ...Object.keys(p.attributes).sort().map((k) => ler(p.attributes[k]))]),
    ...doc.skins.map((s) => ler(s.inverseBindMatrices)),
  ];
  return { doc, clipe, pele };
};

test('o lobo servido é o do script', () => assert.ok(soOsClipes(original, CLIPES_DO_JOGO).equals(servido)));

test('malha, ossos e os clipes que ficam são os do original, byte a byte', () => {
  const a = abrir(original), b = abrir(servido);
  assert.equal(servido.readUInt32LE(8), servido.length);
  assert.deepEqual(b.doc.animations.map((c) => c.name).sort(), [...CLIPES_DO_JOGO].sort());
  for (const k of ['nodes', 'materials', 'scenes']) assert.equal(JSON.stringify(b.doc[k]), JSON.stringify(a.doc[k]));
  assert.deepEqual(b.pele(), a.pele());
  for (const c of CLIPES_DO_JOGO) assert.deepEqual(b.clipe(c), a.clipe(c), c);
});

test('clipe do original citado no jogo está no servido (sem ele, `setClip` cairia no Idle calado)', () => {
  const src = new URL('../web/src/', import.meta.url);
  const texto = readdirSync(src, { recursive: true }).filter((f) => f.endsWith('.ts')).map((f) => readFileSync(new URL(f, src), 'utf8')).join('\n');
  const citados = abrir(original).doc.animations.map((c) => c.name).filter((n) => texto.includes(`'${n}'`));
  assert.deepEqual(citados.sort(), [...CLIPES_DO_JOGO].sort());
});
