import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { emCartoes, emRamos } from './geometry.mjs';
import { ARVORES, generate } from './cli.mjs';
import { gerarArvoreF1 } from './f1.mjs';
import { ATLAS_T3, PACK_T3 } from './cli-estilo.mjs';
import { atlasPng, empacotarT3 } from './t3_pack.mjs';
import { ESPECIES_T3, FOLHA_T3, T3, cobertura, copaT3, coberto, especieDaCopa, galhoForaDaFolhagem, gerarAtlas } from './t3.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const registro = JSON.parse(fs.readFileSync(path.join(root, 'dados/flora_especies.json'), 'utf8'));
const SEMENTES = [20261126, 7, 424242];
const titulo = k => k[0].toUpperCase() + k.slice(1);

/** Uma árvore de cada espécie por semente: a copa T3 e a do E3 (mesmo sorteio). */
function arvores(semente) {
  const out = [];
  for (const especie of ARVORES) {
    const t = emRamos(() => generate(especie, semente, 0));
    const e3 = emCartoes(() => generate(especie, semente, 0));
    const nome = Object.keys(t).find(n => n.startsWith('Folhas_'));
    out.push({ nome, t3: copaT3(t[nome], especieDaCopa(nome)), e3: e3[nome], galhos: t[nome].t3.galhos });
  }
  for (const [key, esp] of Object.entries(registro.especies)) {
    const nome = `Folhas_${titulo(key)}_0`;
    const t = emRamos(() => gerarArvoreF1(esp.forma, semente));
    const e3 = emCartoes(() => gerarArvoreF1(esp.forma, semente));
    out.push({ nome, t3: copaT3(t.folhas, especieDaCopa(nome)), e3: e3.folhas, galhos: t.folhas.t3.galhos });
  }
  return out;
}
const TODAS = SEMENTES.map(arvores);

test('T3: o pacote e o atlas do jogo saem da oficina', () => {
  assert.deepEqual(JSON.parse(fs.readFileSync(PACK_T3, 'utf8')), JSON.parse(JSON.stringify(empacotarT3(registro))));
  assert.ok(fs.readFileSync(ATLAS_T3).equals(atlasPng()), 'flora_t3_atlas.png difere: rode node tools/flora/cli-estilo.mjs');
});

test('T3: todas as espécies têm copa e atlas (ramo de 7–10 folhas; agulha na conífera)', () => {
  const pack = JSON.parse(fs.readFileSync(PACK_T3, 'utf8'));
  for (const e of ESPECIES_T3) assert.ok(Object.keys(pack.meshes).some(n => especieDaCopa(n) === e), e);
  const atlas = gerarAtlas();
  for (const e of ESPECIES_T3) {
    if (FOLHA_T3[e].forma !== 'agulha') assert.ok(FOLHA_T3[e].n >= 7 && FOLHA_T3[e].n <= 10, `${e}: ${FOLHA_T3[e].n} folhas no ramo`);
    const c = cobertura(atlas, e);
    assert.ok(c.ramo.opaco > 0.35 && c.ramo.opaco < 0.65, `${e}: ramo ${c.ramo.opaco}`);
    assert.ok(c.tufo.opaco > 0.6, `${e}: tufo ${c.tufo.opaco}`);
    // O desenho não clareia a copa: brilho médio da folha perto de 1 (o tufo do miolo, mais escuro).
    assert.ok(c.ramo.brilho > 0.85 && c.ramo.brilho < 1.05, `${e}: brilho ${c.ramo.brilho}`);
  }
});

test('T3: 55% de cartões de fora, 1,75× maiores, billboards no miolo, menos triângulos', () => {
  let antes = 0, depois = 0;
  for (const lista of TODAS) for (const { nome, t3, e3 } of lista) {
    const v = t3.volume;
    assert.ok(Math.abs(v.cartoes - v.folhas * T3.fora) <= 1, `${nome}: ${v.cartoes} cartões de ${v.folhas}`);
    assert.ok(v.billboards >= 3, `${nome}: billboards ${v.billboards}`);
    for (let i = 2; i < t3.b.length; i += 4) assert.ok(t3.b[i] === 0 || t3.b[i] >= 0.5, `${nome}: lado ${t3.b[i]}`);
    antes += e3.tri; depois += t3.tri;
  }
  assert.ok(depois < antes * 0.85, `${depois} ≥ 85% de ${antes}`);
});

test('T3: os galhos ficam dentro do volume de folhas (várias sementes, todas as espécies)', () => {
  const linhas = [];
  for (const [s, lista] of TODAS.entries()) for (const { nome, t3, e3, galhos } of lista) {
    const g = galhoForaDaFolhagem(t3);
    assert.ok(g.total > 1, `${nome}: esqueleto vazio`);
    assert.ok(g.fracao < 0.02, `semente ${SEMENTES[s]} ${nome}: ${(g.fracao * 100).toFixed(1)}% do galho fora das folhas`);
    // O E3 de hoje, medido igual (esfera de cada cartão), para o relatório: os galhos saem.
    const v = e3.v, el = [];
    for (let i = 0; i < v.length; i += 9) {
      const c = [0, 1, 2].map(k => (v[i + k] + v[i + 3 + k] + v[i + 6 + k]) / 3);
      const l = Math.max(...[0, 3, 6].map(o => Math.hypot(v[i + o] - c[0], v[i + o + 1] - c[1], v[i + o + 2] - c[2])));
      el.push({ c, r: l * 0.9 });
    }
    const hoje = galhoForaDaFolhagem({ volume: { elementos: el, galhos, baseCopa: t3.volume.baseCopa } });
    linhas.push(`${SEMENTES[s]} ${nome}: ${(hoje.fracao * 100).toFixed(1)}% → ${(g.fracao * 100).toFixed(2)}%`);
  }
  if (process.env.T3_RELATORIO) console.log(linhas.join('\n'));
});

test('T3: a capa cobre o galho que sai da copa (ponta fora ganha tufo)', () => {
  assert.equal(coberto([0, 0, 0], [{ c: [0, 0.3, 0], r: 0.4 }]), true);
  assert.equal(coberto([0, 1, 0], [{ c: [0, 0.3, 0], r: 0.4 }]), false);
});
