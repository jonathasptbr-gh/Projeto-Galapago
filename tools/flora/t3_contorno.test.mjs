// AC7b: o cartão ajustado ao contorno nas copas T3 (`contornosT3`).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import zlib from 'node:zlib';
import { lerFloraT3 } from '../../web/src/flora_t3_bin.ts';
import { PACK_T3 } from './cli-estilo.mjs';
import {
  ATLAS, CELULA, CONTORNO_T3, ESPECIES_T3, FORMA_RAMO, FORMA_TUFO, alfaBilinear, areaPoligono, contornosT3, corteDoNivel,
  dentroDoConvexo, gerarAtlas, mipsDoAtlas, uvDaCelula,
} from './t3.mjs';

const atlas = gerarAtlas();
const niveis = mipsDoAtlas(atlas);
const contornos = contornosT3(atlas);
const celulas = [];
ESPECIES_T3.forEach((e, k) => {
  for (let v = 0; v < ATLAS.variantesRamo; v++) celulas.push({ nome: `${e}/ramo${v}`, cel: CELULA.ramo(k, v), forma: FORMA_RAMO, teto: CONTORNO_T3.verticesRamo });
  for (let v = 0; v < ATLAS.variantesTufo; v++) celulas.push({ nome: `${e}/tufo${v}`, cel: CELULA.tufo(k, v), forma: FORMA_TUFO, teto: CONTORNO_T3.verticesTufo });
});

test('AC7b: o pacote leva os contornos da oficina, uma célula de ramo e de tufo cada', () => {
  const pack = lerFloraT3(zlib.gunzipSync(fs.readFileSync(PACK_T3)));
  assert.deepEqual(pack.contornos, JSON.parse(JSON.stringify(contornos)));
  assert.equal(Object.keys(contornos.celulas).length, celulas.length);
  assert.equal(contornos.recuo, 1.5 / ATLAS.celula);
});

test('AC7b: o polígono cobre todo alfa acima do corte (mips 0..4, grade 2× mais fina) e fica dentro da forma de antes', () => {
  const G = CONTORNO_T3.grade * 2;
  for (const { nome, cel, forma } of celulas) {
    const p = contornos.celulas[cel];
    assert.ok(areaPoligono(p) > 0, `${nome}: sentido`);
    for (const q of p) assert.ok(dentroDoConvexo(forma, q, 2e-4), `${nome}: ${q} fora da forma`);
    const [u0, v0] = uvDaCelula(cel, 0, 0), [u1, v1] = uvDaCelula(cel, 1, 1);
    // Arestas do polígono (a, b) para o teste rápido de dentro; a forma: o triângulo do ramo ou o quadrado.
    const arestas = p.map((a, k) => [a, p[(k + 1) % p.length]]);
    const naForma = forma === FORMA_RAMO ? (x, y) => Math.abs(x - 0.5) <= 0.5 * y : () => true;
    let fora = 0;
    for (let L = 0; L <= CONTORNO_T3.niveis; L++) {
      const corte = corteDoNivel(L);
      for (let j = 0; j <= G; j++) for (let i = 0; i <= G; i++) {
        const x = i / G, y = j / G;
        if (!naForma(x, y)) continue;
        if (alfaBilinear(niveis[L], u0 + (u1 - u0) * x, v0 + (v1 - v0) * y) < corte) continue;
        if (arestas.some(([a, b]) => (b[0] - a[0]) * (y - a[1]) - (b[1] - a[1]) * (x - a[0]) < -1e-7)) fora++;
      }
    }
    assert.equal(fora, 0, `${nome}: ${fora} pontos de alfa visível fora do polígono`);
  }
});

test('AC7b: a área cai na proporção medida e os vértices ficam no teto', () => {
  const media = forma => {
    const l = celulas.filter(c => c.forma === forma);
    for (const c of l) assert.ok(contornos.celulas[c.cel].length <= c.teto && contornos.celulas[c.cel].length >= 3, `${c.nome}: ${contornos.celulas[c.cel].length} vértices`);
    return l.reduce((s, c) => s + areaPoligono(contornos.celulas[c.cel]), 0) / l.length / areaPoligono(forma);
  };
  const ramo = media(FORMA_RAMO), tufo = media(FORMA_TUFO);
  if (process.env.T3_RELATORIO) console.log(`ramo ${(ramo * 100).toFixed(1)} %, tufo ${(tufo * 100).toFixed(1)} %`);
  // Medido: ramo 78,9 % do triângulo (4 vértices), tufo 84,4 % do quadrado (6 vértices).
  assert.ok(ramo > 0.75 && ramo < 0.82, `ramo: ${ramo}`);
  assert.ok(tufo > 0.8 && tufo < 0.87, `tufo: ${tufo}`);
  assert.equal(CONTORNO_T3.verticesRamo, 4);
  assert.equal(CONTORNO_T3.verticesTufo, 6);
});
