// GL3a: as espécies frias na oficina — silhuetas distintas, custo, chão baixo,
// líquen na rocha, a copa T3 cobre os galhos e os dados do GL3 completos.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { emRamos, rochaEstilo } from './geometry.mjs';
import { gerarArvoreF1 } from './f1.mjs';
import { GERADORES_FRIOS, generateFrias, gerarArvoreFria } from './frias.mjs';
import { ATLAS_FRIAS_PNG, PACK_FRIAS, atlasFriasPng, empacotarFrias } from './cli-estilo.mjs';
import { ATLAS, ESPECIES_FRIAS_T3, cobertura, copaT3, galhoForaDaFolhagem, gerarAtlas, noAtlasFrio, vaosDoRamo } from './t3.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const registro = JSON.parse(fs.readFileSync(path.join(root, 'dados/flora_especies.json'), 'utf8'));
const SEMENTES = [20261126, 7, 424242];
/** O atlas das agulhas, gerado uma vez: os testes só leem. */
const ATLAS_FRIO = noAtlasFrio(gerarAtlas);
const FAIXAS = ['temperada_fria', 'boreal', 'tundra'];

// Um eixo por vez, com comparação simples: num laço só, com `Math.min` e `Math.max`, saiu caixa errada da malha certa em ~1% das execuções no Node 24.22 (suspeita: o otimizador do V8).
function caixa(m) {
  const mn = [m.v[0], m.v[1], m.v[2]], mx = [...mn];
  for (let k = 0; k < 3; k++) for (let i = k; i < m.v.length; i += 3) {
    const x = m.v[i];
    if (x < mn[k]) mn[k] = x;
    if (x > mx[k]) mx[k] = x;
  }
  return { mn, mx, largura: Math.max(mx[0] - mn[0], mx[2] - mn[2]), altura: mx[1] - mn[1] };
}

test('GL3a: o flora_frias.json sai da oficina', () => {
  assert.deepEqual(JSON.parse(fs.readFileSync(PACK_FRIAS, 'utf8')), JSON.parse(JSON.stringify(empacotarFrias(registro))));
  assert.ok(fs.readFileSync(ATLAS_FRIAS_PNG).equals(atlasFriasPng(ATLAS_FRIO)), 'flora_frias_atlas.png difere: rode node tools/flora/cli-estilo.mjs');
});

test('GL3a: atlas próprio das agulhas — as mesmas regras do T3b, o do jogo intacto', () => {
  assert.equal(ATLAS.altura, 1024, 'o atlas do jogo não muda');
  noAtlasFrio(() => {
    assert.equal(ATLAS.altura, 256);
    const atlas = ATLAS_FRIO;
    for (const e of ESPECIES_FRIAS_T3) {
      let vaos = 0;
      for (let v = 0; v < ATLAS.variantesRamo; v++) {
        const c = cobertura(atlas, e, v);
        assert.ok(c.ramo.opaco > 0.1 && c.ramo.opaco < 0.4, `${e}/${v}: ramo ${c.ramo.opaco}`);
        assert.ok(c.ramo.brilho > 0.75 && c.ramo.brilho < 1.12, `${e}/${v}: brilho ${c.ramo.brilho}`);
        vaos += vaosDoRamo(atlas, e, v);
      }
      assert.ok(vaos >= 2, `${e}: vãos`);
      for (let v = 0; v < ATLAS.variantesTufo; v++) {
        const c = cobertura(atlas, e, v);
        assert.ok(c.tufo.opaco > 0.4 && c.tufo.opaco < 0.85, `${e}/${v}: tufo ${c.tufo.opaco}`);
      }
    }
  });
});

test('GL3a: abeto estreito, pinheiro de fuste nu e copa chata — distintos da conífera atual', () => {
  for (const s of SEMENTES) {
    const conifera = caixa(gerarArvoreF1(registro.especies.conifera.forma, s).folhas);
    const abeto = gerarArvoreFria(registro.frias.abeto.forma, s), pinheiro = gerarArvoreFria(registro.frias.pinheiro.forma, s);
    const a = caixa(abeto.folhas), p = caixa(pinheiro.folhas), pl = caixa(pinheiro.madeira);
    // Abeto: flecha (≥ 2,6 × mais alta que larga) e a copa desce até perto do chão.
    assert.ok(a.mx[1] / a.largura > 2.6, `abeto ${s}: ${(a.mx[1] / a.largura).toFixed(2)}`);
    assert.ok(a.mn[1] < 0.1 * a.mx[1], `abeto ${s}: a copa começa em ${a.mn[1]}`);
    // A conífera de hoje é um cone largo (~1,6): não se confunde com nenhuma das duas.
    assert.ok(conifera.mx[1] / conifera.largura < 2, `conífera ${s}`);
    // Pinheiro: fuste nu até mais da metade, copa mais larga que alta.
    assert.ok(p.mn[1] > 0.55 * pl.mx[1], `pinheiro ${s}: a copa começa em ${p.mn[1].toFixed(2)} de ${pl.mx[1].toFixed(2)}`);
    assert.ok(p.largura > 1.1 * p.altura, `pinheiro ${s}: copa ${p.largura.toFixed(2)} × ${p.altura.toFixed(2)}`);
    for (const [nome, f] of [['abeto', abeto], ['pinheiro', pinheiro]]) {
      const tri = f.madeira.tri + f.folhas.tri;
      assert.ok(tri <= registro.frias[nome].forma.limite_triangulos, `${nome} ${s}: ${tri}`);
      assert.ok([...f.madeira.v, ...f.folhas.v].every(Number.isFinite), `${nome} ${s}: NaN`);
      const c = nome === 'abeto' ? a : p;
      assert.ok(f.ancoras.length >= 3, `${nome} ${s}: pinhas`);
      for (const q of f.ancoras) assert.ok(q[1] > c.mn[1] - 0.3 && q[1] < c.mx[1] && Math.hypot(q[0], q[2]) < c.largura, `${nome} ${s}: pinha fora da copa`);
    }
  }
});

test('GL3a: a copa T3 de abeto e pinheiro cobre os galhos (< 2% de fora)', () => {
  for (const s of SEMENTES) for (const nome of ['abeto', 'pinheiro']) {
    const f = emRamos(() => gerarArvoreFria(registro.frias[nome].forma, s));
    const especie = nome[0].toUpperCase() + nome.slice(1);
    const g = noAtlasFrio(() => galhoForaDaFolhagem(copaT3(f.folhas, especie)));
    assert.ok(g.total > 1 && g.fracao < 0.02, `${nome} ${s}: ${(g.fracao * 100).toFixed(1)}%`);
  }
});

test('GL3a: anãs da tundra baixas e rasteiras; musgo e líquen são tapete', () => {
  for (const s of SEMENTES) {
    const { meshes, ancoras } = generateFrias(registro, s);
    const b = caixa(meshes.Frio_Betula_ana_0), sa = caixa(meshes.Frio_Salgueiro_anao_0);
    assert.ok(b.mx[1] > 0.25 && b.mx[1] < 0.6 && b.largura > 0.7 && b.largura > 1.5 * b.mx[1], `bétula-anã ${s}`);
    assert.ok(sa.mx[1] < 0.15 && sa.largura > 0.6, `salgueiro-anão ${s}`);
    assert.ok(ancoras.Frio_Salgueiro_anao_0.length >= 3, 'amentos');
    assert.ok(!ancoras.Frio_Betula_ana_0, 'bétula-anã sem fruto');
    for (const n of ['Frio_Musgo_0', 'Frio_Liquen_0']) {
      const c = caixa(meshes[n]);
      assert.ok(c.mx[1] < 0.13 && c.mn[1] >= -0.02 && c.largura > 0.4, `${n} ${s}: ${c.mx[1]}`);
      assert.equal(meshes[n].n.length, meshes[n].v.length, `${n}: normal por vértice`);
    }
    for (const m of Object.values(meshes)) assert.ok(m.v.every(Number.isFinite));
  }
});

test('GL3a: o líquen da rocha é a mesma rocha, com crosta pálida e alaranjada', () => {
  for (const s of SEMENTES) {
    const { meshes } = generateFrias(registro, s);
    for (let i = 0; i < 3; i++) {
      const l = meshes[`Frio_Rocha_liquen_${i}`], r = rochaEstilo(s + i);
      assert.deepEqual(l.v, r.v);
      assert.notDeepEqual(l.c, r.c);
      const rgb = h => [1, 3, 5].map(k => parseInt(h.slice(k, k + 2), 16));
      assert.ok(l.c.some(h => { const [R, G, B] = rgb(h); return R > G + 15 && G > B + 15; }), `rocha ${s}/${i}: sem laranja`);
    }
  }
  // A rocha do E4 fica como era (o líquen é opcional no gerador).
  assert.deepEqual(JSON.parse(JSON.stringify(rochaEstilo(5))), JSON.parse(JSON.stringify(rochaEstilo(5, {}))));
});

test('GL3a: os dados do GL3 de cada espécie fria estão no registro', () => {
  const frias = registro.frias;
  assert.deepEqual(Object.keys(frias).sort(), ['abeto', 'betula_ana', 'liquen', 'musgo', 'pinheiro', 'salgueiro_anao']);
  for (const [k, e] of Object.entries(frias)) {
    assert.ok(e.nome && ['arvore', 'planta'].includes(e.tipo), k);
    assert.ok(e.faixas.length && e.faixas.every(f => FAIXAS.includes(f)), `${k}: faixas`);
    for (const f of Object.keys(e.nicho)) assert.ok(f === 'ambiente' || e.faixas.includes(f), `${k}: nicho ${f}`);
    assert.ok(e.estacoes?.folha && e.estacoes.flor && e.estacoes.fruto, `${k}: fenologia`);
    assert.ok(e.vento && e.passagem && e.porte && e.altura_mundo, `${k}: vento, passagem, porte`);
    if (e.tipo === 'arvore') {
      assert.equal(e.estacoes.folha, 'perene', `${k}: perene`);
      assert.equal(e.vento, 'copa');
    } else {
      assert.ok(GERADORES_FRIOS[e.malha], `${k}: malha ${e.malha}`);
      assert.ok(['baixo', 'chao'].includes(e.forma), `${k}: forma`);
    }
  }
  assert.equal(frias.betula_ana.comida, null, 'bétula-anã sem fruto comestível');
  assert.deepEqual(frias.betula_ana.faixas.includes('tundra') && frias.salgueiro_anao.faixas, ['tundra']);
  // O mirtilo (F2) já sobe até a tundra.
  assert.ok(registro.f2.mirtilo.faixas.includes('tundra'));
});
