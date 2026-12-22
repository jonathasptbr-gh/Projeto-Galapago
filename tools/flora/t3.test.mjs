import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { emCartoes, emRamos } from './geometry.mjs';
import { ARVORES, generate } from './cli.mjs';
import { gerarArvoreF1 } from './f1.mjs';
import zlib from 'node:zlib';
import { lerFloraT3 } from '../../web/src/flora_t3_bin.ts';
import { PACK_T3 } from './cli-estilo.mjs';
import { binarioT3, empacotarT3 } from './t3_pack.mjs';
import { ATLAS, CELULA, ESPECIES_T3, T3, cobertura, copaT3, coberto, especieDaCopa, galhoForaDaFolhagem, gerarAtlas, vaosDoRamo } from './t3.mjs';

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
/** O atlas do jogo, gerado uma vez: os testes só leem. */
const ATLAS_JOGO = gerarAtlas();
const PACOTE = empacotarT3(registro, ATLAS_JOGO);
/** O arquivo do jogo, descomprimido. */
const PACK_CRU = zlib.gunzipSync(fs.readFileSync(PACK_T3));

test('T3: o pacote e o atlas do jogo saem da oficina', () => {
  assert.ok(PACK_CRU.equals(binarioT3(PACOTE, ATLAS_JOGO)), 'flora_t3.bin difere: rode node tools/flora/cli-estilo.mjs');
});

test('DS5: o que o jogo lê do binário é o que a oficina fez, número por número', () => {
  const lido = lerFloraT3(PACK_CRU);
  assert.deepEqual([...lido.nomes], Object.keys(PACOTE.meshes));
  assert.deepEqual(lido.contornos, JSON.parse(JSON.stringify(PACOTE.contornos)));
  for (const nome of lido.nomes) assert.deepEqual(lido.malha(nome), JSON.parse(JSON.stringify(PACOTE.meshes[nome])), nome);
  assert.equal(lido.malha('Folhas_Nenhuma_0'), null);
  const { largura, altura, dados } = lido.atlas;
  assert.deepEqual([largura, altura, dados.length], [ATLAS_JOGO.largura, ATLAS_JOGO.altura, largura * altura * 2]);
  let fora = 0;
  for (let i = 0; i < largura * altura; i++) if (dados[i * 2] !== ATLAS_JOGO.rgba[i * 4] || dados[i * 2 + 1] !== ATLAS_JOGO.rgba[i * 4 + 3]) fora++;
  assert.equal(fora, 0);
});

test('DS5: binário cortado, de outro formato ou com número que não cabe é recusado', () => {
  assert.throws(() => lerFloraT3(PACK_CRU.subarray(0, PACK_CRU.length - 1)), /tamanho errado/);
  assert.throws(() => lerFloraT3(Buffer.from('<!doctype html>')), /formato desconhecido/);
  const com = (x) => ({ contornos: {}, meshes: { Folhas_X_0: { v: [x, 0, 0], c: ['#000000'], n: [0, 0, 1], uv: [0, 0], b: [0, 0, 0, 0] } } });
  const nada = { largura: 0, altura: 0, rgba: new Uint8Array(0) };
  assert.throws(() => binarioT3(com(0.1234), nada), /3 casas/);
  assert.throws(() => binarioT3(com(40), nada), /não cabe/);
});

test('T3b: todas as espécies têm copa e atlas; o ramo tem folhas soltas, com vãos, em variantes', () => {
  for (const e of ESPECIES_T3) assert.ok(lerFloraT3(PACK_CRU).nomes.some(n => especieDaCopa(n) === e), e);
  const atlas = ATLAS_JOGO;
  const celula = cel => { const C = ATLAS.celula, cx = cel % ATLAS.colunas, cy = Math.floor(cel / ATLAS.colunas), out = []; for (let y = 0; y < C; y++) for (let x = 0; x < C; x++) out.push(atlas.rgba[((cy * C + y) * ATLAS.largura + cx * C + x) * 4 + 3]); return out.join(); };
  for (const e of ESPECIES_T3) {
    let vaos = 0;
    for (let v = 0; v < ATLAS.variantesRamo; v++) {
      const c = cobertura(atlas, e, v);
      // Folhas soltas: nada de massa sólida (o T3 cobria ~50% do triângulo).
      assert.ok(c.ramo.opaco > 0.1 && c.ramo.opaco < 0.4, `${e}/${v}: ramo ${c.ramo.opaco}`);
      // O desenho não escurece nem clareia demais a copa.
      assert.ok(c.ramo.brilho > 0.75 && c.ramo.brilho < 1.12, `${e}/${v}: brilho ${c.ramo.brilho}`);
      vaos += vaosDoRamo(atlas, e, v);
    }
    assert.ok(vaos >= 2, `${e}: ${vaos} vãos fechados nos ramos`);
    for (let v = 0; v < ATLAS.variantesTufo; v++) {
      const c = cobertura(atlas, e, v);
      assert.ok(c.tufo.opaco > 0.4 && c.tufo.opaco < 0.85, `${e}/${v}: tufo ${c.tufo.opaco}`);
    }
    const k = ESPECIES_T3.indexOf(e);
    assert.notEqual(celula(CELULA.ramo(k, 0)), celula(CELULA.ramo(k, 1)), `${e}: variantes iguais`);
  }
});

test('T3b: 2–3 cartões menores por folha de fora, ~2× billboards no miolo, camadas no salgueiro', () => {
  let antes = 0, depois = 0;
  for (const lista of TODAS) for (const { nome, t3, e3 } of lista) {
    const v = t3.volume, esp = especieDaCopa(nome);
    assert.ok(Math.abs(v.folhasFora - v.folhas * T3.fora) <= 1, `${nome}: ${v.folhasFora} de fora de ${v.folhas}`);
    assert.equal(v.cartoes, v.folhasFora * (T3.porFolhaEspecie[esp] ?? T3.porFolha), `${nome}: cartões`);
    assert.ok(v.cartoes >= 2 * v.folhasFora, `${nome}: ${v.cartoes} cartões`);
    // O T3 punha 1 billboard por 18 folhas de dentro; agora 1 por porBillboard (≥ 2×).
    assert.ok(T3.porBillboard * 2 <= 18 && v.billboards - v.capa >= Math.round((v.folhas - v.folhasFora) / 18) * 2 - 1, `${nome}: billboards ${v.billboards}`);
    if (esp === 'Salgueiro') assert.ok(v.camadas >= 30, `${nome}: ${v.camadas} camadas de cortina`);
    else assert.equal(v.camadas, 0, nome);
    for (let i = 2; i < t3.b.length; i += 4) assert.ok(t3.b[i] === 0 || t3.b[i] >= 0.3, `${nome}: lado ${t3.b[i]}`);
    antes += e3.tri; depois += t3.tri;
  }
  // Orçamento: no máximo 2,5× os triângulos das copas do estilo (E3).
  assert.ok(depois < antes * 2.5, `${depois} ≥ 2,5× ${antes}`);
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
