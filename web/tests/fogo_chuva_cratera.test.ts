import * as THREE from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import fogoJson from '../../dados/fogo.json';
import { criarFogoView } from '../src/fogo_view';
import { arvoresDeFrutoPerto, atualizarFrutos, balancarArvores, criarCamadasFruto } from '../src/frutos_view';
import { criarSistemaGrama } from '../src/grama_view';
import { gerarVegetacaoDaJanela, limparCrateraDaJanela } from '../src/mundo_chunks';
import { eixoDaCaida } from '../src/sim/caidas';
import { planejarFlora, resumoDaFlora } from '../src/sim/flora_plano';
import { AMBIENTE_NEUTRO, Fogo, fichaDaCelula, type AmbienteFogo } from '../src/sim/fogo';
import { fogoDaJanela } from '../src/sim/fogo_janela';
import { ESPECIES_FRUTO, PASSO_FRUTO, contagemVazia, novosBuffersFruto, pontosDoFruto, preencherFrutos } from '../src/sim/frutos';
import { alturaJogoEm } from '../src/sim/mapa/altura_jogo';
import { aplicarEdicoes, contribuicao, crateras, fundoDeCratera, type EdicaoRelevo } from '../src/sim/mapa/edicao_relevo';
import { gerarJanela } from '../src/sim/mapa/janela';
import superficieJson from '../../dados/superficie.json';
import { floraDoJogo } from './apoio/flora';
import { Glsl, type Textura } from './apoio/glsl';
import { materiaisDaGrama } from './apoio/grama';
import { JANELAS_4_SEMENTES, janelaComVegetacao } from './apoio/janelas_flora';
import { compilar } from './apoio/shader';

/** CB4 — o fogo com a chuva e a neve; a copa, o fruto, a grama e a cratera junto dele. */

const SECO: AmbienteFogo = { ...AMBIENTE_NEUTRO, secura: 0.9, crescimento: 0 };
const SEMENTES = [42, 7, 1234, 99];

/** Uma mata em chamas há 20 s, a partir de (6, 6). */
function mata(semente: number, bioma: 'floresta' | 'campo' = 'floresta'): Fogo {
  const f = new Fogo(13, 13, [semente % 50, 3], semente, fogoJson);
  for (let y = 0; y < 13; y++) for (let x = 0; x < 13; x++) f.definirCelula({ x, y }, fichaDaCelula(bioma, 'mata', false, fogoJson));
  f.acender({ x: 6, y: 6 }, SECO);
  rodar(f, 20, SECO);
  return f;
}
const rodar = (f: Fogo, s: number, amb: AmbienteFogo): void => { for (let t = 0; t < s; t += 0.1) f.passo(0.1, amb); };
/** Quantos segundos até nada queimar (até 400). */
function ateApagar(f: Fogo, amb: AmbienteFogo): number {
  for (let t = 0; t < 400; t += 0.5) { if (!f.queimando()) return t; rodar(f, 0.5, amb); }
  return 400;
}

describe('a chuva e a neve no fogo', () => {
  it.each(SEMENTES)('a chuva comum apaga devagar, a tempestade depressa e a garoa não (semente %i)', (s) => {
    const sem = ateApagar(mata(s), SECO), garoa = ateApagar(mata(s), { ...SECO, chuva: 0.2 });
    const chuva = [0.47, 0.55].map((c) => ateApagar(mata(s), { ...SECO, chuva: c })), tempestade = ateApagar(mata(s), { ...SECO, chuva: 0.95 });
    expect(garoa).toBeGreaterThan(20);
    for (const c of chuva) {
      expect(c).toBeGreaterThan(5);
      expect(c).toBeLessThan(20);
      expect(c).toBeLessThan(sem);
    }
    expect(tempestade).toBeLessThan(6);
    // Apagou antes de o fogo levar a árvore.
    const f = mata(s);
    rodar(f, 20, { ...SECO, chuva: 0.55 });
    expect(f.resta.arvore[6 * 13 + 6]).toBeGreaterThan(0.75);
  });

  it.each(SEMENTES)('a neve caindo só enfraquece; a do chão apaga a célula dela (semente %i)', (s) => {
    const livre = mata(s), neva = mata(s);
    rodar(livre, 6, SECO);
    rodar(neva, 6, { ...SECO, neve: 1 });
    const c = 6 * 13 + 6;
    expect(neva.calor[c]).toBeGreaterThan(0.3);
    expect(neva.calor[c]).toBeLessThan(0.7 * livre.calor[c]);
    // O chão coberto só de um lado: ali apaga, do outro segue.
    const meio = mata(s, 'campo');
    for (let k = 0; k < 600 && !meio.ativos().some((i) => meio.calor[i] > 0 && i % 13 < 6); k++) rodar(meio, 0.1, SECO);
    const antes = meio.ativos().filter((i) => meio.calor[i] > 0);
    expect(antes.some((i) => i % 13 < 6) && antes.some((i) => i % 13 >= 6)).toBe(true);
    rodar(meio, 0.3, { ...SECO, secura: 0.1, neveEm: (x) => (x < 6 ? 1 : 0) });
    const depois = meio.ativos().filter((i) => meio.calor[i] > 0);
    expect(depois.some((i) => i % 13 < 6)).toBe(false);
    expect(depois.some((i) => i % 13 >= 6)).toBe(true);
    // E por linha: cada célula lê a neve do lugar dela.
    const lidas = new Set<string>();
    const outro = mata(s, 'campo'), acesas = outro.ativos().filter((i) => outro.calor[i] > 0);
    outro.passo(0.1, { ...SECO, neveEm: (x, z) => { lidas.add(`${x},${z}`); return 0; } });
    for (const i of acesas) expect(lidas).toContain(`${i % 13},${Math.floor(i / 13)}`);
  });

  it('no inverno a cratera leva a marca da queimada', () => {
    const f = mata(42), c = { x: 6, y: 6 };
    rodar(f, 200, SECO);
    expect(f.estado(c)).not.toBe('viva');
    f.removerCombustivel(c, true);
    rodar(f, 1, SECO);
    expect(f.estado(c)).toBe('viva');
    expect(f.ativos()).not.toContain(6 * 13 + 6);
  });
});

describe('duas crateras rasas no mesmo lugar', () => {
  it.each(JANELAS_4_SEMENTES)('a janela perde as mesmas árvores que o mundo refeito, e o chão delas não queima (%i, %i, %i)', (s, x, z) => {
    const mapa = gerarJanela(x, z, s), veg = gerarVegetacaoDaJanela(mapa);
    const alvo = veg.arvores.filter((a) => a.x > x + 10 && a.x < x + 70 && a.z > z + 10 && a.z < z + 70)
      .find((a) => !veg.arvores.some((b) => b !== a && Math.hypot(a.x - b.x, a.z - b.z) < 1))!;
    // Cada uma rebaixa menos que o fundo sem planta; as duas somadas passam dele.
    const selos: EdicaoRelevo[] = [-2.4, 2.4].map((d) => ({ x: alvo.x + d, z: alvo.z, raio: 3, altura: -0.8 }));
    for (const e of selos) expect(fundoDeCratera(crateras([e]), alvo.x, alvo.z)).toBe(false);
    const edicoes: EdicaoRelevo[] = [];
    for (const e of selos) { edicoes.push(e); aplicarEdicoes(mapa.relevo!, edicoes); limparCrateraDaJanela(mapa, veg, null, edicoes); }
    expect(veg.arvores).not.toContain(alvo);
    expect(veg.arvores.map((a) => `${a.x},${a.z}`)).toEqual(gerarVegetacaoDaJanela(mapa).arvores.map((a) => `${a.x},${a.z}`));
    const f = fogoDaJanela(mapa, veg, edicoes, fogoJson);
    for (let j = 0; j < 80; j++) for (let i = 0; i < 80; i++) {
      if (fundoDeCratera(crateras(edicoes), x + i + 0.5, z + j + 0.5)) expect(f.combustivel(j * 80 + i)).toBe(0);
    }
  });
});

describe('a cratera na ponta de um tronco caído', () => {
  const RESUMO = resumoDaFlora(floraDoJogo({ estilo: false }));
  // Uma janela por preparo: as quatro num caso só passavam do limite de tempo no CI.
  const provados: { onde: string; ficou: boolean }[] = [];
  for (const [s, x, z] of JANELAS_4_SEMENTES) beforeAll(() => {
    const { mapa, veg } = janelaComVegetacao(s, x, z);
    const chao = (px: number, pz: number): number => alturaJogoEm(px, pz, s);
    const caidas = (o: object) => planejarFlora(mapa, veg, RESUMO, { alturaChao: chao, ...o } as never).itens.filter((i) => i.tipo === 'tronco_caido' && !i.margem);
    for (const t of caidas({}).slice(0, 3)) {
      const e = eixoDaCaida(t), d = Math.min(2.6, e.L);
      const selo: EdicaoRelevo = { x: t.x + e.dx * d, z: t.z + e.dz * d, raio: 3, altura: -0.8 };
      if (fundoDeCratera([selo], t.x, t.z)) continue;
      const depois = caidas({ alturaChao: (px: number, pz: number) => chao(px, pz) + contribuicao(selo, px, pz), crateras: [selo] });
      provados.push({ onde: `semente ${s}, tronco em ${t.x.toFixed(1)}, ${t.z.toFixed(1)}`, ficou: depois.some((o) => o.x === t.x && o.z === t.z) });
    }
  });
  it('não o tira do lugar, em várias sementes', () => {
    for (const p of provados) expect(p.ficou, p.onde).toBe(true);
    expect(provados.length).toBeGreaterThan(3);
  });
});

describe('a árvore que queima', () => {
  const ESPECIE = ESPECIES_FRUTO.find((e) => e === 'macieira') ?? ESPECIES_FRUTO[0];

  /** Uma árvore de fruto na célula (4, 4) do mundo, com a copa entre 3 e 5 u, os frutos e o fogo. */
  function cena(semente: number, especie = ESPECIE) {
    const raiz = new THREE.Group(), chunk = new THREE.Group();
    raiz.add(chunk);
    const pe = [4.3, 0.2, 4.6];
    const copa = (): THREE.InstancedMesh => {
      const m = new THREE.InstancedMesh(new THREE.BoxGeometry(2, 2, 2).translate(0, 4, 0), new THREE.MeshBasicMaterial(), 1);
      m.name = 'flora:copa';
      m.userData = { tipo: 'copa' };
      m.setMatrixAt(0, new THREE.Matrix4().compose(new THREE.Vector3(...pe), new THREE.Quaternion(), new THREE.Vector3(1.3, 1.1, 1.3)));
      m.setColorAt(0, new THREE.Color(0.3, 0.6, 0.2));
      return m;
    };
    const saida: number[] = [];
    const ancoras = Array.from({ length: 30 }, (_, i) => [Math.cos(i) * 0.9, 1 + (i % 5) * 0.1, Math.sin(i) * 0.9]);
    pontosDoFruto({ especie, ancoras, x: pe[0], y: pe[1], z: pe[2], giro: semente, escala: [1, 1, 1] }, () => 0, null, saida);
    const pontos = Float32Array.from(saida), buf = novosBuffersFruto(pontos.length / PASSO_FRUTO);
    let fracao = 0, melhor = 0;
    for (let t = 0; t < 1; t += 1 / 400) { const c = contagemVazia(); preencherFrutos(pontos, t, buf, c); if (c.maduro > melhor) { melhor = c.maduro; fracao = t; } }
    const [frutos] = criarCamadasFruto(pontos, new THREE.MeshLambertMaterial(), null);
    chunk.add(copa(), frutos.malha);
    raiz.updateMatrixWorld(true);
    atualizarFrutos(fracao);
    const fogo = new Fogo(9, 9, [0, 0], semente, fogoJson);
    fogo.definirCelula({ x: 4, y: 4 }, { capim: 1, arbusto: 0, arvore: 1, umidade: 0 });
    const view = criarFogoView(raiz);
    let t = 0;
    const andar = (s: number, amb = SECO): void => { for (let k = 0; k < s * 10; k++) { fogo.passo(0.1, amb); view.atualizar(fogo, (t += 0.1), 0.1, { x: 4, z: 4 }, () => 0); } };
    return { raiz, chunk, copa, frutos, fogo, view, andar, fracao, melhor, soltar: () => frutos.descartar() };
  }
  /** A altura do meio da copa desenhada e a escala vertical dela. */
  const meio = (m: THREE.InstancedMesh): { y: number; s: number; x: number } => { const a = new THREE.Matrix4(); m.getMatrixAt(0, a); const e = a.elements; return { y: e[13] + 4 * e[5], s: e[5], x: e[12] }; };

  it.each(SEMENTES)('encolhe em torno do meio da copa, e o fruto do galho vai com ela e volta (semente %i)', (s) => {
    const { chunk, frutos, fogo, andar, fracao, melhor, soltar } = cena(s);
    const copa = chunk.children[0] as THREE.InstancedMesh;
    const inteira = meio(copa);
    expect(frutos.visiveis).toBe(melhor);
    fogo.acender({ x: 4, y: 4 }, SECO);
    let anterior = frutos.visiveis;
    for (let k = 0; k < 14; k++) {
      andar(12);
      const m = meio(copa);
      expect(m.y).toBeCloseTo(inteira.y, 4);
      expect(m.x).toBe(inteira.x);
      expect(frutos.visiveis).toBeLessThanOrEqual(anterior);
      anterior = frutos.visiveis;
    }
    expect(frutos.visiveis).toBe(0);
    // Dias depois, o que queimou não aparece caído sob a árvore.
    for (let d = 2; d <= 28; d += 2) {
      atualizarFrutos((fracao + d / 112) % 1);
      expect(frutos.visiveis, `dia +${d}`).toBe(0);
    }
    atualizarFrutos(fracao);
    // Não se derruba o que queimou.
    expect(balancarArvores(arvoresDeFrutoPerto(4.3, 4.6, 3), fracao, 'corrida')).toBe(0);
    andar(20);
    andar(20, { ...SECO, crescimento: 1, dias: 0.5 });
    andar(5, { ...SECO, crescimento: 1, dias: 0.5 });
    expect(meio(copa)).toEqual(inteira);
    expect(frutos.visiveis).toBe(melhor);
    soltar();
  });

  it.each(['tilia', 'pinheiro'].filter((e) => (ESPECIES_FRUTO as readonly string[]).includes(e)))('%s, que não dá fruto de comer, também perde o que tem na copa', (especie) => {
    const { frutos, fogo, andar, melhor, soltar } = cena(7, especie as typeof ESPECIE);
    expect(frutos.visiveis).toBe(melhor);
    expect(melhor).toBeGreaterThan(0);
    fogo.acender({ x: 4, y: 4 }, SECO);
    andar(160);
    expect(frutos.visiveis).toBe(0);
    soltar();
  });

  it('o chunk refeito entra já queimado, sem piscar inteiro', () => {
    const { chunk, copa, fogo, view, andar, soltar } = cena(7);
    fogo.acender({ x: 4, y: 4 }, SECO);
    andar(170);
    const nova = copa();
    chunk.children[0].removeFromParent();
    chunk.add(nova);
    view.floraMudou();
    view.atualizar(fogo, 99, 1 / 60, { x: 4, z: 4 }, () => 0);
    expect(meio(nova).s).toBeLessThan(0.01);
    soltar();
  });
});

describe('a grama queimada', () => {
  it('encurta onde o capim queimou, volta com a rebrota e, sem fogo, o shader não lê a textura', async () => {
    const { GLSL_QUEIMA, UNIFORMES_QUEIMA: { tQueima, uQueimaCaixa } } = await import('../src/queima_grama');
    /** O que o shader devolve no ponto, com a textura lida no texel. */
    const sobra = (x: number, z: number): number => {
      const { data, width: L, height: A } = tQueima.value.image;
      const textura: Textura = { em: (u, v) => { lidas++; return [(data as Uint8Array)[(Math.floor(v * A) * L + Math.floor(u * L)) * 4] / 255, 0, 0, 0.5]; } };
      return new Glsl(GLSL_QUEIMA).por({ tQueima: textura, uQueimaCaixa: uQueimaCaixa.value.toArray() }).funcao('sobraDaQueima')([x, z]);
    };
    let lidas = 0;
    for (const s of SEMENTES) {
      const f = mata(s, 'campo'), view = criarFogoView(new THREE.Group());
      const pintar = (): void => { for (let k = 0; k < 3; k++) view.atualizar(f, k, 0.3, { x: 0, z: 0 }, () => 0); };
      const lido = (i: number): number => (tQueima.value.image.data as Uint8Array)[i * 4] / 255;
      // No verde: a queimada é pequena, e o canto da grade fica de pé.
      rodar(f, 300, { ...SECO, secura: 0.3 });
      pintar();
      expect(uQueimaCaixa.value.toArray()).toEqual([s % 50, 3, 1 / 13, 1 / 13]);
      const c = 6 * 13 + 6;
      expect(lido(c)).toBe(1);
      expect(sobra((s % 50) + 6.5, 9.5)).toBeCloseTo(0.06, 3);
      expect(sobra((s % 50) + 0.5, 3.5)).toBe(1);
      expect(sobra((s % 50) - 5, 9.5)).toBe(1);
      for (let i = 0; i < 169; i++) expect(lido(i)).toBeCloseTo(f.capimQueimado(i), 2);
      expect(lido(0)).toBe(0);
      rodar(f, 1, { ...SECO, crescimento: 1, dias: 0.15 });
      pintar();
      expect(lido(c)).toBeGreaterThan(0.3);
      expect(lido(c)).toBeLessThan(0.7);
      for (let k = 0; k < 400; k++) rodar(f, 0.1, { ...SECO, crescimento: 1, dias: 1 });
      f.versao++;
      pintar();
      expect(uQueimaCaixa.value.z).toBe(0);
      lidas = 0;
      expect(sobra((s % 50) + 6.5, 9.5)).toBe(1);
      expect(lidas).toBe(0);
    }
  });

  it.each(SEMENTES)('encurta junto com o capim que arde, também sob chuva, e a queimada fria não sobe à GPU (semente %i)', async (s) => {
    const { UNIFORMES_QUEIMA: { tQueima } } = await import('../src/queima_grama');
    for (const amb of [SECO, { ...SECO, chuva: 0.55 }]) {
      const f = mata(s), view = criarFogoView(new THREE.Group());
      for (let k = 0; k < 900; k++) {
        f.passo(1 / 30, amb);
        view.atualizar(f, k / 30, 1 / 30, { x: 0, z: 0 }, () => 0);
        if (k > 10) expect(Math.abs((tQueima.value.image.data as Uint8Array)[(6 * 13 + 6) * 4] / 255 - f.capimQueimado(6 * 13 + 6))).toBeLessThan(0.15);
      }
      rodar(f, 300, SECO);
      for (let k = 0; k < 20; k++) view.atualizar(f, k, 0.1, { x: 0, z: 0 }, () => 0);
      const v = tQueima.value.version;
      for (let k = 0; k < 50; k++) view.atualizar(f, k, 0.1, { x: 0, z: 0 }, () => 0);
      expect(tQueima.value.version).toBe(v);
    }
  });

  it('o capim cortado fica rente e verde nos dois MODOS, sem flor; queimado, é a queima que se vê', async () => {
    const { GLSL_QUEIMA, UNIFORMES_QUEIMA: { tQueima, uQueimaCaixa } } = await import('../src/queima_grama');
    const f = new Fogo(13, 13, [SEMENTES[0] % 50, 3], 1, fogoJson), ox = SEMENTES[0] % 50, mato = new Set([`${ox + 6},9`, `${ox + 7},9`, '900,900']), corte = { versao: 1, derrubadas: new Set<string>(), entalhadas: new Set<string>(), mato }, view = criarFogoView(new THREE.Group(), () => corte);
    const ler = (nome: string, x: number, z: number): number => {
      const { data, width: L, height: A } = tQueima.value.image;
      const textura: Textura = { em: (u, v) => [0, 1, 2, 3].map((k) => (data as Uint8Array)[(Math.floor(v * A) * L + Math.floor(u * L)) * 4 + k] / 255) as [number, number, number, number] };
      return new Glsl(GLSL_QUEIMA).por({ tQueima: textura, uQueimaCaixa: uQueimaCaixa.value.toArray(), uQueimaSorteia: 0 }).funcao(nome)([x, z]);
    };
    for (let y = 0; y < 13; y++) for (let x = 0; x < 13; x++) f.definirCelula({ x, y }, fichaDaCelula('campo', 'mata', false, fogoJson));
    view.atualizar(f, 0, 0.3, { x: 0, z: 0 }, () => 0);
    expect(ler('sobraDaQueima', ox + 6.5, 9.5)).toBeCloseTo(0.22, 2);
    expect(ler('florNaQueima', ox + 6.5, 9.5)).toBe(0);
    expect([ler('sobraDaQueima', ox + 4.5, 9.5), ler('florNaQueima', ox + 4.5, 9.5)]).toEqual([1, 1]);
    // Parado, não sobe de novo.
    const v = tQueima.value.version;
    for (let k = 1; k < 30; k++) view.atualizar(f, k, 0.3, { x: 0, z: 0 }, () => 0);
    expect(tQueima.value.version).toBe(v);
    // O fogo só o encurta mais.
    f.acender({ x: 6, y: 6 }, SECO);
    for (let k = 0, antes = 0.23; k < 600; k++) {
      rodar(f, 0.1, SECO);
      view.atualizar(f, 40 + k / 10, 0.1, { x: 0, z: 0 }, () => 0);
      const agora = ler('sobraDaQueima', ox + 6.5, 9.5);
      expect(agora).toBeLessThanOrEqual(antes);
      antes = agora + 1e-6;
    }
    expect(ler('sobraDaQueima', ox + 6.5, 9.5)).toBeLessThan(0.03);
    // Sem nada cortado nem queimado na janela, o vértice não lê a textura.
    mato.clear();
    corte.versao++;
    view.atualizar(new Fogo(13, 13, [ox, 3], 1, fogoJson), 50, 0.3, { x: 0, z: 0 }, () => 0);
    expect(uQueimaCaixa.value.z).toBe(0);
  });

  it('a cerda, o cartão, a moita e a flor leem a mesma queima', () => {
    const m = materiaisDaGrama(criarSistemaGrama({}, superficieJson));
    for (const [mat, conta] of [[m.tufos, 'laminaNaQueima(gramaMundo.xz, vQueima);'], [m.cartoes, 'laminaNaQueima(cartaoMundo.xz, vQueima);'], [m.flores, 'florNaQueima(florMundo);'], [m.beira, 'sobraDaQueima(beiraBaseMundo.xz) : 1.0;']] as const) {
      const vs = compilar(mat).vertexShader;
      expect(vs.split('vec4 queimaEm(').length - 1).toBe(1);
      expect(vs).toContain(conta);
    }
  });
});
