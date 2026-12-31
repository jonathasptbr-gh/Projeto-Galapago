import { describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { geometriaNaTela } from '../src/folha_perto';
import camera3dJson from '../../dados/camera3d.json';
import folhagemJson from '../../dados/folhagem.json';
import { criarFolhagem, folhasDaEspecie } from '../src/folhagem_view';
import { criarOclusao } from '../src/oclusao_view';
import type { ChaoUniforms } from '../src/chao_view';
import { gerarJanela } from '../src/sim/mapa/janela';
import { gerarVegetacao } from '../src/sim/mapa/vegetacao';
import { gerarRegiao } from '../src/sim/mapa/regiao';
import type { Arvore } from '../src/sim/natureza';
import { construirMata } from '../src/world_gen';
import { FOLHAGENS, folhagemDaMalha } from '../src/sim/folhas_especie';
import { carregarFloraDetalhada, copaDaMalha, criarSistemaFlora,
  definirCopaEmMassa, validarFlora, type FloraAsset } from '../src/flora_detalhada';
import { DENSIDADE_ARVORES_JOGO, DENSIDADE_SUB_BOSQUE_JOGO } from '../src/sim/mapa/preparo';
import { gerarVegetacaoDaJanela, origemDoSelo } from '../src/mundo_chunks';
import {
  ESCALA_ARVORE,
  ESCALA_FLORA,
  malhasDoPrefixo,
  parDaEspecie,
  peDoTronco,
  planejarFlora,
  variantesDaEspecie,
  type EspecieFlora,
  type FloraTipada,
  type ItemFlora,
  type TipoFlora,
} from '../src/sim/flora_plano';
import { formaDaCaida, troncoDaCaida, troncoDaRecente } from '../src/sim/arvore_deitada';
import { ENTERRA_PE } from '../src/sim/tronco_grosso';
import { criarFloraDeTeste, floraDoJogo } from './apoio/flora';
import { tirarFolhaCaida } from '../src/folha_caida';
import { FOLGA_ESFERA_CURVADA, esferaRetaDe } from '../src/esfera_curvada';

const SEMENTE = 42;
const ORIGEM = origemDoSelo(SEMENTE);
const MAPA = gerarJanela(ORIGEM[0], ORIGEM[1], SEMENTE);
const VEGETACAO = gerarVegetacaoDaJanela(MAPA);
import { malhasDePedra } from '../src/sim/pedra_malha';
import { seFunde } from '../src/sim/pedras_fundidas';
import floraJson from '../public/data/flora.json';
import { compilar } from './apoio/shader';

// As pedras são feitas no jogo, não no asset.
const ASSET = { ...floraJson, meshes: { ...malhasDePedra(), ...floraJson.meshes } } as unknown as FloraAsset;

const ESPECIES = ['mata', 'tilia', 'betula', 'arvoreta', 'salgueiro'] as const satisfies readonly EspecieFlora[];

function vento() {
  return {
    time: { value: 0 },
    dir: { value: new THREE.Vector2(1, 0.18).normalize() },
    force: { value: 0.38 },
  };
}

function alturaDaMalha(nomeMalha: string): number {
  // A copa vai como resumo (`y1`): fim das copas de reserva.
  const m = ASSET.meshes[nomeMalha] as { v: number[]; y1?: number };
  const v = m.v;
  let max = m.y1 ?? -Infinity;
  for (let i = 1; i < v.length; i += 3) max = Math.max(max, v[i]);
  return max;
}

/** Altura do topo da árvore simples que a F6 desenha para a MESMA árvore. */
function alturaDaMataSimples(especie: (typeof ESPECIES)[number]): number {
  const arvore: Arvore = {
    x: 0,
    z: 0,
    yaw: 0,
    escala: 1,
    especie,
    altura: 1,
    largura: 1,
  };
  // Chão no nível 1 (0,4 u), como no mapa de antes.
  const mata = construirMata(vento(), { arvores: [arvore], alturaChao: () => 0.4 });
  const [troncos, copas] = mata.grupo.children as THREE.InstancedMesh[];
  const m = new THREE.Matrix4();
  const p = new THREE.Vector3();
  const q = new THREE.Quaternion();
  const s = new THREE.Vector3();
  let topo = 0;
  troncos.geometry.computeBoundingBox();
  const topoTronco = troncos.geometry.boundingBox?.max.y ?? 1;
  troncos.getMatrixAt(0, m);
  m.decompose(p, q, s);
  topo = Math.max(topo, p.y + s.y * topoTronco);
  for (let i = 0; i < copas.count; i++) {
    copas.getMatrixAt(i, m);
    m.decompose(p, q, s);
    // Icosaedro de raio 1 centrado na origem: topo = posição + escala.
    topo = Math.max(topo, p.y + s.y);
  }
  return topo;
}

function pares(plano: ReturnType<typeof planejarFlora>) {
  const troncos = plano.itens.filter((i) => i.tipo === 'tronco');
  const copas = plano.itens.filter((i) => i.tipo === 'copa');
  return { troncos, copas };
}

describe('flora detalhada — planejamento puro', () => {
  it('pareia tronco e copa da mesma espécie/variante para cada árvore', () => {
    const plano = planejarFlora(MAPA, VEGETACAO, ASSET);
    const { troncos, copas } = pares(plano);
    expect(plano.arvores).toBe(VEGETACAO.arvores.length);
    expect(troncos.length).toBe(VEGETACAO.arvores.length);
    expect(copas.length).toBe(VEGETACAO.arvores.length);
    for (let i = 0; i < troncos.length; i++) {
      const t = troncos[i];
      const c = copas[i];
      expect(t.arvore).toBe(i);
      expect(c.arvore).toBe(i);
      expect(t.malha.startsWith('Troncos_')).toBe(true);
      expect(c.malha).toBe(t.malha.replace('Troncos_', 'Folhas_'));
      // A variante `_0/_1` escolhida tem de ser a mesma nos dois.
      expect(t.malha.slice(t.malha.lastIndexOf('_'))).toBe(c.malha.slice(c.malha.lastIndexOf('_')));
      expect([c.x, c.y, c.z]).toEqual([t.x, t.y, t.z]);
      expect(c.giro).toBe(t.giro);
      expect(c.escala).toEqual(t.escala);
    }
  });

  it('as variantes _0/_1 saem do hash e as duas aparecem na janela', () => {
    const plano = planejarFlora(MAPA, VEGETACAO, ASSET);
    const usadas = new Set(plano.itens.filter((i) => i.tipo === 'tronco').map((i) => i.malha));
    for (const especie of ['mata', 'tilia'] as EspecieFlora[]) {
      const nome = especie[0].toUpperCase() + especie.slice(1);
      const variantes = variantesDaEspecie(ASSET, especie);
      expect(variantes.length).toBeGreaterThan(1);
      for (const v of variantes) expect(usadas.has(`Troncos_${nome}_${v}`)).toBe(true);
    }
    // Toda malha usada existe e tem par no asset.
    for (const item of plano.itens) expect(ASSET.meshes[troncoDaCaida(item.malha) ?? item.malha]).toBeDefined();
    for (const especie of ESPECIES) {
      const variantes = variantesDaEspecie(ASSET, especie);
      expect(variantes.length).toBeGreaterThan(0);
      for (const v of variantes) expect(parDaEspecie(ASSET, especie, v)).not.toBeNull();
    }
  });

  it('coloca a base no piso do nível e não nasce em água', () => {
    const plano = planejarFlora(MAPA, VEGETACAO, ASSET);
    for (const item of plano.itens) {
      const lx = Math.floor(item.x) - MAPA.origem[0];
      const lz = Math.floor(item.z) - MAPA.origem[1];
      // Árvore pode estar na margem de 2 células; o sub-bosque, não.
      if (item.tipo === 'tronco' || item.tipo === 'copa') {
        const a = VEGETACAO.arvores[item.arvore!];
        // B20: o pé desce ENTERRA_PE da altura do pé da malha (na escala da árvore).
        const pe = peDoTronco(ASSET.meshes[item.malha.replace(/^Folhas_/, 'Troncos_')]);
        expect(pe).not.toBeNull();
        expect(pe!.altura).toBeGreaterThan(0);
        expect(item.y).toBeCloseTo(a.nivel * 0.4 - 0.02 - ENTERRA_PE * pe!.altura * item.escala[1], 6);
        expect(item.y).toBeLessThan(a.nivel * 0.4 - 0.02);
      } else if (!item.margem) {
        // A margem viva (A8b) nasce pela linha do rio, meio dentro d'água: teste próprio.

        expect(lx).toBeGreaterThanOrEqual(0);
        expect(lx).toBeLessThan(MAPA.largura);
        expect(lz).toBeGreaterThanOrEqual(0);
        expect(lz).toBeLessThan(MAPA.altura);
        expect(MAPA.celulas[lz][lx]).not.toBe('~');
        expect(item.y).toBeGreaterThan(0);
      }
    }
  });

  it('planta sub-bosque só em chão vegetado (floresta, campo, margem, pântano), fora de POI e de célula de árvore', () => {
    const plano = planejarFlora(MAPA, VEGETACAO, ASSET);
    const celulasDeArvore = new Set(VEGETACAO.arvores.map((a) => `${Math.floor(a.x)},${Math.floor(a.z)}`));
    const todos = plano.itens.filter((i) => i.tipo !== 'tronco' && i.tipo !== 'copa');
    expect(plano.subBosque).toBe(todos.length);
    // A margem viva (A8b) segue a linha do rio, não o bioma da célula.
    const sub = todos.filter((i) => !i.margem);
    expect(sub.length).toBeGreaterThan(0);
    expect(plano.contagens.samambaia).toBeGreaterThan(0);
    expect(plano.contagens.sub_bosque).toBeGreaterThan(0);
    expect(plano.contagens.rocha).toBeGreaterThan(0);
    for (const item of sub as ItemFlora[]) {
      const lx = Math.floor(item.x) - MAPA.origem[0];
      const lz = Math.floor(item.z) - MAPA.origem[1];
      expect(['floresta', 'planicie', 'margem', 'pantano']).toContain(MAPA.biomas[lz][lx]);
      expect(celulasDeArvore.has(`${Math.floor(item.x)},${Math.floor(item.z)}`)).toBe(false);
      // CB7: na clareira do início a planta baixa nasce, menos em cima dela; pedra, tronco e galho não.
      const baixa = ['samambaia', 'sub_bosque', 'arbusto'].includes(item.tipo);
      for (const poi of VEGETACAO.pois) {
        const longe = baixa && poi.tipo === 'inicio' ? 2 : poi.raio + 0.79;
        expect(Math.hypot(item.x - poi.x, item.z - poi.z), `${item.tipo} em ${poi.tipo}`).toBeGreaterThan(longe);
      }
    }
  });

  it('é determinístico e a densidade do sub-bosque desliga sem mexer nas árvores', () => {
    const a = planejarFlora(MAPA, VEGETACAO, ASSET);
    const b = planejarFlora(MAPA, VEGETACAO, ASSET);
    expect(a).toEqual(b);
    const semSub = planejarFlora(MAPA, VEGETACAO, ASSET, { densidadeSubBosque: 0 });
    expect(semSub.subBosque).toBe(0);
    expect(semSub.arvores).toBe(a.arvores);
    expect(semSub.itens.filter((i) => i.tipo === 'tronco')).toEqual(
      a.itens.filter((i) => i.tipo === 'tronco'),
    );
  });

  it('respeita o orçamento da janela e usa só malhas de flora do asset', () => {
    // FL1: o orçamento de 800 mil é o do chão de antes (1×); o 2× e o 3× têm o teto deles em `chao_mata`.
    const plano = planejarFlora(MAPA, VEGETACAO, ASSET, {
      densidadeSubBosque: DENSIDADE_SUB_BOSQUE_JOGO,
      fatorChaoMata: 1,
    });
    console.log(
      `flora janela 42 (jogo): árvores ${plano.arvores} · sub-bosque ${plano.subBosque} · ` +
        `triângulos ${plano.triangulos} · malhas ${plano.malhas.length}`,
      plano.contagens,
    );
    expect(plano.arvores).toBeGreaterThan(120);
    expect(plano.arvores).toBeLessThan(230);
    expect(plano.subBosque).toBeGreaterThan(150);
    expect(plano.triangulos).toBeGreaterThan(370_000);
    // A cena inteira tem ~431 mil triângulos fora da flora (grama ~400 mil +
    // terreno/relevo ~30 mil): flora < 800 mil fecha o total em ~1,20 M.
    expect(plano.triangulos).toBeLessThan(800_000);
    for (const item of plano.itens) {
      expect(item.malha.startsWith('Folhas_no_solo')).toBe(false);
      expect(ASSET.meshes[troncoDaCaida(item.malha) ?? item.malha]).toBeDefined();
    }
    expect(plano.malhas).toEqual([...plano.malhas].sort());
    expect(new Set(plano.malhas)).toEqual(new Set(plano.itens.map((i) => i.malha)));
  });

  it('a árvore detalhada tem a altura da árvore simples que ela substitui', () => {
    for (const especie of ESPECIES) {
      const simple = alturaDaMataSimples(especie);
      const malha = `Folhas_${especie[0].toUpperCase()}${especie.slice(1)}_0`;
      const fator = 0.78 + 0.44 * ((1 - 0.8) / 0.7); // altura=1 → mesmo fator do plano
      // Ambos medidos ACIMA DO CHÃO (o plano assenta a base 0,02 abaixo do piso).
      const detalhada = alturaDaMalha(malha) * ESCALA_ARVORE[especie] * ESCALA_FLORA * fator;
      const simples = simple - 1 * 0.4;
      // A figueira da oficina (2026-12-04) ficou ~16% mais baixa que a
      // histórica; a tília (T2b) herda a escala dela: a tolerância de baixo é 0,8.
      expect(detalhada / simples).toBeGreaterThan(0.8);
      expect(detalhada / simples).toBeLessThan(1.15);
    }
  });

  it('o helper de malhas por prefixo acha Troncos_caidos (sem sufixo numérico)', () => {
    expect(malhasDoPrefixo(ASSET, 'Samambaias')).toEqual([
      'Samambaias_0',
      'Samambaias_1',
      'Samambaias_2',
    ]);
    expect(malhasDoPrefixo(ASSET, 'Troncos_caidos')).toEqual(['Troncos_caidos']);
  });
});

describe('flora detalhada — densidade de árvores do jogo', () => {
  it('densidade do jogo reduz só as árvores, e a mata reduzida é subconjunto da padrão', () => {
    const padrao = gerarVegetacao(MAPA, MAPA.semente);
    const jogo = gerarVegetacaoDaJanela(MAPA);
    console.log(
      `densidade ${DENSIDADE_ARVORES_JOGO}: árvores ${padrao.arvores.length} → ${jogo.arvores.length}`,
    );
    // A janela do início é a mais densa da vizinhança (padrão 856). Com a N6
    // o vale, a planície aterrada e as lagoas tomam chão dela: 137 árvores no
    // jogo (antes > 150). O piso absoluto é do conteúdo da janela, não da
    // regra: baixou para 120 (causa acima); a regra é a fração abaixo.
    expect(jogo.arvores.length).toBeGreaterThan(120);
    expect(jogo.arvores.length).toBeLessThan(250);
    expect(jogo.arvores.length / padrao.arvores.length).toBeGreaterThan(0.12);
    expect(jogo.arvores.length / padrao.arvores.length).toBeLessThan(0.23);
    // Procedural: a mesma fração, o teto e o subconjunto em outras janelas e
    // sementes (medido 0,14–0,18).
    for (const [s, dx, dz] of [[42, 48, 0], [7, 0, 0], [7, 96, 96]]) {
      const [ox, oz] = origemDoSelo(s);
      const m = gerarJanela(ox + dx, oz + dz, s);
      const p = gerarVegetacao(m, m.semente), j = gerarVegetacaoDaJanela(m);
      expect(p.arvores.length, `${s} ${dx},${dz}`).toBeGreaterThan(100);
      // Na floresta longa cabem mais (medido 271).
      expect(j.arvores.length).toBeLessThan(300);
      expect(j.arvores.length / p.arvores.length).toBeGreaterThan(0.12);
      expect(j.arvores.length / p.arvores.length).toBeLessThan(0.23);
      const ps = new Set(p.arvores.map((a) => `${a.x},${a.z},${a.especie},${a.nivel}`));
      for (const a of j.arvores) expect(ps.has(`${a.x},${a.z},${a.especie},${a.nivel}`)).toBe(true);
    }
    expect(jogo.pois).toEqual(padrao.pois);
    // Subconjunto: toda árvore do jogo existe na lista padrão, com os mesmos dados.
    const chave = (a: (typeof padrao.arvores)[number]) => `${a.x},${a.z},${a.especie},${a.nivel}`;
    const padraoSet = new Set(padrao.arvores.map(chave));
    for (const a of jogo.arvores) expect(padraoSet.has(chave(a))).toBe(true);
  });

  it('o padrão continua o mesmo (1 = todas as árvores do bioma)', () => {
    const explicito = gerarVegetacao(MAPA, MAPA.semente, { densidade: 1 });
    const padrao = gerarVegetacao(MAPA, MAPA.semente);
    expect(explicito).toEqual(padrao);
    expect(gerarVegetacao(MAPA, MAPA.semente, { densidade: 0 }).arvores.length).toBe(0);
  });
});

describe('flora detalhada — cena three sem WebGL', () => {
  it('monta um InstancedMesh por malha e desmonta sem soltar geometria', () => {
    const sistema = criarFloraDeTeste(ASSET);
    const esferas = vi.spyOn(THREE.InstancedMesh.prototype, 'computeBoundingSphere');
    const cena = sistema.montar(MAPA, VEGETACAO);
    // A esfera de cada malha sai uma vez só, com as matrizes prontas (também na copa e na deitada).
    expect(esferas).toHaveBeenCalledTimes(cena.drawCalls);
    esferas.mockRestore();
    expect(cena.grupo.name).toBe('flora_detalhada');
    // Fora as camadas de fruto e de cogumelo (item 2/F2), que não contam como malha da flora.
    const daFlora = cena.grupo.children.filter((c) => c.userData.tipo !== 'fruto' && c.userData.tipo !== 'cogumelo');
    expect(daFlora.length).toBe(cena.drawCalls);
    expect(cena.drawCalls).toBeGreaterThan(10);
    const nomes = cena.grupo.children.map((c) => c.name);
    expect(nomes.some((n) => n.startsWith('flora:Troncos_'))).toBe(true);
    expect(nomes.some((n) => n.startsWith('flora:Folhas_'))).toBe(true);
    expect(nomes.some((n) => n.startsWith('flora:Samambaias_'))).toBe(true);
    expect(nomes.some((n) => n.startsWith('flora:Sub_bosque_'))).toBe(true);
    let triangulos = 0;
    for (const filho of daFlora) {
      const inst = filho as THREE.InstancedMesh;
      expect(inst.isInstancedMesh).toBe(true);
      // RC1: cada pedra tem a sua forma, e o plano a conta pela da variante.
      if (inst.userData.pedras) {
        for (const i of cena.plano.itens) if (seFunde(i.malha)) triangulos += (ASSET.meshes[i.malha] as { tri: number }).tri;
        continue;
      }
      expect(inst.geometry.getAttribute('position')).toBeDefined();
      expect(inst.geometry.getAttribute('normal')).toBeDefined();
      expect(inst.geometry.getAttribute('color')).toBeDefined();
      expect(inst.geometry.getAttribute('normal').count).toBe(
        inst.geometry.getAttribute('position').count,
      );
      expect(inst.count).toBe(
        (inst.userData as { quantidade: number }).quantidade,
      );
      // A copa da cena é a T3 (aqui sem rede: vazia); o
      // plano conta os triângulos do resumo da copa clássica.
      const malha = (inst.userData as { malha: string }).malha;
      // RT5b: a caída antiga da espécie conta pela malha própria da forma (o Worker não tem os vértices do tronco).
      const resumida = malha.startsWith('Folhas_') ? malha : troncoDaCaida(malha) && !troncoDaRecente(malha) ? formaDaCaida(malha) : null;
      const contada = resumida && ASSET.meshes[resumida];
      triangulos += contada
        ? (contada.tri ?? contada.c.length / 3) * inst.count
        : (inst.geometry.getAttribute('position').count / 3) * inst.count;
    }
    expect(triangulos).toBe(cena.triangulos);
    // L5: tronco e copa têm geometria própria (o `aCurva` por instância) que
    // divide os atributos da compartilhada; guarda-se o atributo de posição.
    // (A copa, sem rede aqui, fica vazia: fim das copas de reserva.)
    const posicoes = new Set(daFlora.filter((c) => !c.name.startsWith('flora:Folhas_')).map((c) => (c as THREE.InstancedMesh).geometry.getAttribute('position')));
    const envoltas = cena.grupo.children.map((c) => (c as THREE.InstancedMesh).geometry).filter((g) => g.userData.envolta);
    expect(envoltas.length).toBeGreaterThan(0);
    for (const g of envoltas) {
      expect(g.getAttribute('aCurva').count).toBe(g.getAttribute('aCurva').array.length / 4);
      // DS33: os cortes por instância leem a esfera da malha reta.
      const esfera = g.boundingSphere!;
      expect(esfera.radius).toBeCloseTo(esferaRetaDe(esfera)!.radius * (g.userData.curvada ? FOLGA_ESFERA_CURVADA : 1), 6);
    }
    expect(typeof cena.descartar).toBe('function');
    cena.descartar();
    expect(cena.grupo.children.length).toBe(0);
    // `descartarCena` não mata a geometria compartilhada: só o sistema o faz
    // (a própria do chunk só solta o `aCurva`).
    for (const p of posicoes) expect(p.array.length).toBeGreaterThan(0);
    for (const g of envoltas) expect(g.getAttribute('position')).toBeUndefined();
    sistema.descartar();
  });

  it('descartar solta todos os materiais do sistema', () => {
    const chao: ChaoUniforms = {
      tSplat: { value: null },
      tDetalhe: { value: null },
      uChaoOrigem: { value: new THREE.Vector2(...MAPA.origem) },
      uChaoTam: { value: new THREE.Vector2(MAPA.largura, MAPA.altura) },
    };
    const sistema = criarSistemaFlora({ asset: ASSET, wind: vento(), folhagem: criarFolhagem(folhagemJson), oclusao: criarOclusao(camera3dJson), chao });
    const { f2, copas, t3: { pre }, ...soltos } = sistema.materiais;
    // DS33: a copa em cartões perde do índice a folha caída, em pé, deitada e na sombra.
    for (const { t3, deitadaT3, sombraT3 } of copas) {
      const queda = compilar(t3).uniforms.uQuedaT3, antes = queda.value as number;
      queda.value = 1;
      for (const m of [t3, deitadaT3, sombraT3]) {
        const g = new THREE.BufferGeometry().setAttribute('aT3', new THREE.BufferAttribute(new Float32Array(12), 4)).setIndex([0, 1, 2]);
        expect(tirarFolhaCaida(g, new THREE.InstancedMesh(g, m, 1), m)).toBe(false);
      }
      queda.value = antes;
    }
    const vivos = new Map<string, THREE.Material>();
    for (const [grupo, lista] of Object.entries({ soltos, f2, ...Object.fromEntries(copas.map((c, i) => [`copa${i}`, c])), pre: Object.fromEntries([...pre.values()].map((m, i) => [i, m])) })) {
      for (const [nome, m] of Object.entries(lista) as [string, THREE.Material][]) {
        expect(m.isMaterial, `${grupo}.${nome}`).toBe(true);
        vivos.set(`${grupo}.${nome}`, m);
      }
    }
    expect(copas.length).toBe(FOLHAGENS.length);
    for (const [nome, m] of vivos) m.addEventListener('dispose', () => vivos.delete(nome));
    sistema.descartar();
    expect([...vivos.keys()]).toEqual([]);
  });

  it('o tronco recebe luz de casca redonda, a raiz guarda a quina, a folha guarda a normal dela, e só a moita tem forma de perto', () => {
    const asset = floraDoJogo(), sistema = criarFloraDeTeste(asset), nomes = Object.keys(asset.meshes).filter((n) => /^(Troncos_(?!caidos)|Raizes_|Sub_bosque_|F2_)/.test(n));
    const tipoDe = (n: string): TipoFlora => (n.startsWith('Troncos') ? 'tronco' : n.startsWith('Raizes') ? 'raiz' : n.startsWith('Sub') ? 'sub_bosque' : 'arbusto');
    const grupos = nomes.map((malha, inicio) => ({ malha, tipo: tipoDe(malha), sombra: true, inicio, quantidade: 1 })), n = grupos.length;
    const cena = sistema.montarPreparada({
      grupos, matrizes: new Float32Array(n * 16), cores: new Float32Array(n * 3), curvas: new Float32Array(n * 4), frutos: new Float32Array(0),
      arvores: 0, subBosque: 0, contagens: {} as FloraTipada['contagens'], malhas: nomes, triangulos: 0,
    });
    const malhas = cena.grupo.children as THREE.InstancedMesh[], camera = new THREE.OrthographicCamera(-1, 1, 1, -1, -500, 500), a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
    camera.updateMatrixWorld();
    /** A maior diferença (graus) entre a luz do vértice e a face, na mediana dos triângulos. */
    const desvio = (g: THREE.BufferGeometry): number => {
      const p = g.getAttribute('position'), nm = g.getAttribute('normal'), graus: number[] = [];
      for (let t = 0; t < p.count; t += 3) {
        a.fromBufferAttribute(p, t); b.fromBufferAttribute(p, t + 1).sub(a); c.fromBufferAttribute(p, t + 2).sub(a);
        const face = b.cross(c).normalize();
        graus.push(Math.max(...[t, t + 1, t + 2].map((v) => Math.acos(Math.min(1, a.fromBufferAttribute(nm, v).normalize().dot(face))) * 180 / Math.PI)));
      }
      return graus.sort((x, y) => x - y)[graus.length >> 1];
    };
    const medidos: Record<string, number[]> = {};
    for (const m of malhas) {
      const tipo = m.userData.tipo as string, nome = m.name.replace('flora:', ''), nArquivo = (asset.meshes[nome] as { n?: number[] }).n;
      (medidos[tipo] ??= []).push(desvio(m.geometry));
      // A normal que vem do arquivo (a do arbusto) chega à tela como veio.
      if (nArquivo) for (let v = 0; v < nArquivo.length / 3; v += 9) for (const e of [0, 1, 2]) expect(m.geometry.getAttribute('normal').getComponent(v, e), nome).toBeCloseTo(nArquivo[v * 3 + e], 1);
      expect(geometriaNaTela(m, camera) !== m.geometry, m.name).toBe(tipo === 'sub_bosque' || tipo === 'arbusto');
    }
    expect(Object.keys(medidos).sort()).toEqual(['arbusto', 'raiz', 'sub_bosque', 'tronco']);
    expect(Math.min(...medidos.tronco)).toBeGreaterThan(35);
    // O fio da raiz tem três lados: só amacia ao comprido.
    expect(Math.min(...medidos.raiz)).toBeGreaterThan(8);
    expect(Math.max(...medidos.raiz)).toBeLessThan(25);
    expect(Math.max(...medidos.sub_bosque)).toBeLessThan(2);
    // No ARTÍSTICO, a folha de sempre; de volta ao Natural, a de perto.
    const perto = () => malhas.map((m) => geometriaNaTela(m, camera)).filter((g, i) => g !== malhas[i].geometry), antes = perto();
    definirCopaEmMassa(true);
    try { expect(perto()).toEqual([]); } finally { definirCopaEmMassa(false); }
    expect(perto()).toEqual(antes);
    // As formas de perto morrem com o sistema.
    const vivas = new Set(antes);
    for (const g of vivas) g.addEventListener('dispose', () => vivas.delete(g));
    sistema.descartar();
    expect(vivas.size).toBe(0);
  });

  it('as malhas montadas usam os materiais reais com vento/neve/folhagem e oclusão encadeados', () => {
    const wind = vento();
    const folhagem = criarFolhagem(folhagemJson);
    const oclusao = criarOclusao(camera3dJson);
    const chao: ChaoUniforms = {
      tSplat: { value: null },
      tDetalhe: { value: null },
      uChaoOrigem: { value: new THREE.Vector2(...MAPA.origem) },
      uChaoTam: { value: new THREE.Vector2(MAPA.largura, MAPA.altura) },
    };
    const sistema = criarSistemaFlora({ asset: ASSET, wind, folhagem, oclusao, chao });
    const cena = sistema.montar(MAPA, VEGETACAO);
    try {
      const tipos = new Set<string>();
      for (const filho of cena.grupo.children) {
        const inst = filho as THREE.InstancedMesh;
        const tipo = inst.userData.tipo as string;
        if (tipo === 'fruto' || tipo === 'cogumelo') continue; // a camada do item 2/F2
        tipos.add(tipo);
        // Rochas e troncos caídos compartilham a CASCA, sem o cone (B68).
        const esperado = tipo === 'copa' ? sistema.materiais.semCopa // a T3 ainda não chegou
          : tipo === 'samambaia' ? sistema.materiais.samambaia
          : tipo === 'sub_bosque' ? sistema.materiais.subBosque
          : tipo === 'beira' ? sistema.materiais.taboa
          : tipo === 'tronco' ? sistema.materiais.cascaArvore
          : inst.userData.pedras ? sistema.materiais.rochaMontanha
          : sistema.materiais.casca;
        expect(inst.material, inst.name).toBe(esperado);
        // B9: a copa faz sombra com a queda; o tronco, só com a curva.
        if (tipo === 'copa') expect(inst.customDepthMaterial, inst.name).toBe(copaDaMalha(sistema.materiais, inst.name).sombraT3);
        if (tipo === 'tronco') expect(inst.customDepthMaterial, inst.name).toBe(sistema.materiais.sombraArvore);
      }
      expect([...tipos].sort()).toEqual([
        'copa', 'rocha', 'samambaia', 'sub_bosque', 'tronco', 'tronco_caido',
      ]);

      // Executa os hooks dos materiais de produção sobre o Lambert do three:
      // não simula aplicarOclusao.
      const casca = compilar(sistema.materiais.casca);
      const { t3: matCopa, sombraT3 } = copaDaMalha(sistema.materiais, 'Folhas_Mata_0');
      const matSalgueiro = copaDaMalha(sistema.materiais, 'Folhas_Salgueiro_0').t3;
      const tronco = compilar(sistema.materiais.cascaArvore);
      const copa = compilar(matCopa);
      const sub = compilar(sistema.materiais.subBosque);
      for (const shader of [tronco, copa]) {
        for (const [nome, uniforme] of Object.entries(oclusao)) {
          expect(shader.uniforms[nome], nome).toBe(uniforme);
        }
        expect(shader.fragmentShader).toContain('if (hashOclusao(gl_FragCoord.xy) < oclusaoForca) discard;');
        expect(shader.vertexShader).toContain('vOclusaoMundo = (modelMatrix * instanceMatrix');
      }
      expect(tronco.fragmentShader).toContain('oclusaoCone * step(uOclusaoTroncoMinY, vOclusaoMundo.y)');
      expect(copa.fragmentShader).toContain('float oclusaoForca = oclusaoCone;');
      expect(copa.fragmentShader).not.toContain('step(uOclusaoTroncoMinY, vOclusaoMundo.y)');
      // B68: pedra, tronco caído, galho e raiz ficam inteiros em qualquer altitude.
      for (const shader of [sub, casca]) {
        expect(shader.vertexShader).not.toContain('Oclusao');
        expect(shader.fragmentShader).not.toContain('Oclusao');
        for (const nome of Object.keys(oclusao)) expect(shader.uniforms[nome]).toBeUndefined();
      }

      expect(casca.uniforms.uVentoTime).toBe(wind.time);
      expect(casca.uniforms.uVentoDir).toBe(wind.dir);
      expect(casca.uniforms.uVentoForca).toBe(wind.force);
      for (const [nome, uniforme] of Object.entries(chao)) expect(casca.uniforms[nome]).toBe(uniforme);
      expect(casca.fragmentShader).toContain('float neveCobre =');
      for (const shader of [copa, sub]) {
        const [t, d, f] = shader === copa ? ['uWindTime', 'uWindDir', 'uWindForce'] : ['uVentoTime', 'uVentoDir', 'uVentoForca'];
        expect(shader.uniforms[t]).toBe(wind.time);
        expect(shader.uniforms[d]).toBe(wind.dir);
        // A copa lê a força pelo campo das árvores (`sim/vento_arvores`), sem o uniforme.
        if (shader === copa) expect(shader.uniforms[f]).toBeUndefined();
        else expect(shader.uniforms[f]).toBe(wind.force);
        for (const [nome, uniforme] of Object.entries(shader === copa ? folhasDaEspecie(folhagem, folhagemDaMalha('Folhas_Mata_0')) : folhagem)) expect(shader.uniforms[nome]).toBe(uniforme);
        expect(shader.fragmentShader).toContain('float folhaNeve =');
      }
      expect(copa.vertexShader.indexOf('vOclusaoMundo =')).toBeLessThan(
        copa.vertexShader.indexOf('transformed += dobraCopa'),
      );
      expect(sistema.materiais.casca.customProgramCacheKey()).toBe('casca-vento|neve-obj');
      expect(matCopa.customProgramCacheKey()).toBe('leaf-brisa|folhagem-r-t3|copa-esferica|oclusao-folha|curva-arvore|copa-t3|mp0');
      // L5: o tronco da árvore é a casca com a curva; a curva entra antes da
      // oclusão e do vento (eles leem o ponto já curvado), e a sombra também curva.
      expect(sistema.materiais.cascaArvore.customProgramCacheKey()).toBe('casca-vento-copa|neve-obj|casca-betula|oclusao-casca|curva-arvore');
      const cascaArvore = compilar(sistema.materiais.cascaArvore);
      for (const shader of [cascaArvore, copa]) {
        expect(shader.vertexShader).toContain('attribute vec4 aCurva;');
        expect(shader.vertexShader.indexOf('transformed = curvarPonto(transformed, aCurva);')).toBeLessThan(
          shader.vertexShader.indexOf('vOclusaoMundo ='),
        );
        expect(shader.vertexShader).toContain('objectNormal = curvarNormal(objectNormal, position, aCurva);');
      }
      expect(casca.vertexShader).not.toContain('aCurva');
      // T2b: a copa do salgueiro é a copa comum mais o pêndulo, que entra
      // depois do balanço rígido e usa os mesmos uniformes do vento.
      expect(matSalgueiro.customProgramCacheKey()).toBe('leaf-brisa|folhagem-r-t3|copa-esferica|oclusao-folha|curva-arvore|pendulo|copa-t3|mp0');
      const salgueiro = compilar(matSalgueiro);
      expect(salgueiro.vertexShader).toContain('attribute vec3 aPendulo;');
      expect(salgueiro.vertexShader).toContain('transformed = curvarPonto(transformed, aCurva);');
      // B50: a cortina dobra com o galho de onde pende, e o pêndulo soma depois.
      expect(salgueiro.vertexShader).toContain('float alturaDobra = position.y + max(aPendulo.x, 0.0);');
      expect(salgueiro.vertexShader.indexOf('transformed += dobraCopa;')).toBeLessThan(
        salgueiro.vertexShader.indexOf('transformed.xz += pendDesl;'),
      );
      // AC12: o sopro atrasado por mecha é declarado antes do main, depois dos uniformes do sopro.
      expect(salgueiro.vertexShader.indexOf('uniform vec4 uSopro[2];')).toBeLessThan(salgueiro.vertexShader.indexOf('vec2 pendSopro('));
      expect(salgueiro.vertexShader.indexOf('vec2 pendSopro(')).toBeLessThan(salgueiro.vertexShader.indexOf('void main() {'));
      expect(salgueiro.uniforms.uVentoForca).toBe(wind.force);
      for (const u of ['uRajadas', 'uBrisas', 'uVentoBase']) expect(salgueiro.uniforms[u], u).toBeDefined();
      expect(copa.vertexShader).not.toContain('aPendulo');
      const sombra = compilar(sistema.materiais.sombraArvore, THREE.ShaderLib.depth);
      expect(sombra.vertexShader).toContain('transformed = curvarPonto(transformed, aCurva);');
      expect(sombra.vertexShader).not.toContain('uQueda');
      // B9: a sombra da copa some com a mesma queda (`uQuedaT3`, cartão a cartão) do desenho.
      const sombraCopa = compilar(sombraT3, THREE.ShaderLib.depth);
      expect(sombraCopa.vertexShader).toContain('transformed = curvarPonto(transformed, aCurva);');
      expect(sombraCopa.vertexShader).toContain('uniform float uQuedaT3;');
      expect(sombraCopa.vertexShader).toContain('if (t3Sorteio < quedaDaArvore(uQuedaT3, instanceMatrix)) { transformed = vec3(0.0); t3Escala = 0.0; }');
      expect(sombraCopa.vertexShader.indexOf('< quedaDaArvore(')).toBeLessThan(sombraCopa.vertexShader.indexOf('#include <project_vertex>'));
      expect(sombraCopa.uniforms.uQuedaT3).toBe(compilar(matCopa).uniforms.uQuedaT3);
      expect(sombraT3.customProgramCacheKey()).not.toBe(sistema.materiais.sombraArvore.customProgramCacheKey());
      expect(sistema.materiais.subBosque.customProgramCacheKey()).toBe('planta-sub_bosque|folhagem-f|nervura');
    } finally {
      cena.descartar();
      sistema.descartar();
    }
  });

  it('valida o asset e rejeita um JSON sem meshes', () => {
    expect(validarFlora(ASSET).meshes).toBe(ASSET.meshes);
    expect(() => validarFlora({})).toThrow(/meshes/);
    expect(() => validarFlora({ meshes: { X: { v: [0, 0, 0], c: [] } } })).toThrow(/fora de proporção/);
  });

  it('o loader devolve null quando o fetch falha (cai na reserva)', async () => {
    const original = globalThis.fetch;
    // 404: a recusa do servidor não se tenta de novo.
    globalThis.fetch = (() => Promise.resolve(new Response('', { status: 404 }))) as typeof fetch;
    try {
      await expect(carregarFloraDetalhada()).resolves.toBeNull();
      // A promessa fica em cache: nem tenta de novo.
      globalThis.fetch = original;
      await expect(carregarFloraDetalhada()).resolves.toBeNull();
    } finally {
      globalThis.fetch = original;
    }
  });
});

describe('flora por chunk', () => {
  it('o plano de cada chunk, somado, é o plano da janela (fora da margem de 1 célula dela)', () => {
    const ox = -64;
    const oz = -48;
    const mapa = gerarJanela(ox, oz, SEMENTE);
    const vegetacao = gerarVegetacaoDaJanela(mapa);
    const opcoes = { densidadeSubBosque: DENSIDADE_SUB_BOSQUE_JOGO };
    const chave = (i: { tipo: string; malha: string; x: number; z: number }) =>
      `${i.tipo}|${i.malha}|${i.x.toFixed(4)}|${i.z.toFixed(4)}`;
    // A janela também desenhava as árvores da faixa de 2 células FORA dela; no
    // chunk elas são do vizinho (que entra na cena com a janela dele).
    const naJanela = (i: { x: number; z: number }) =>
      Math.floor(i.x) >= ox && Math.floor(i.x) < ox + 80 && Math.floor(i.z) >= oz && Math.floor(i.z) < oz + 80;
    const janela = planejarFlora(mapa, vegetacao, ASSET, opcoes).itens.filter(naJanela).map(chave).sort();
    const porChunk: string[] = [];
    for (let cz = oz / 16; cz < oz / 16 + 5; cz++) {
      for (let cx = ox / 16; cx < ox / 16 + 5; cx++) {
        const x0 = cx * 16;
        const z0 = cz * 16;
        const dentro = (x: number, z: number) =>
          Math.floor(x) >= x0 && Math.floor(x) < x0 + 16 && Math.floor(z) >= z0 && Math.floor(z) < z0 + 16;
        const regiao = gerarRegiao(x0 - 1, z0 - 1, 18, 18, SEMENTE);
        const plano = planejarFlora(
          regiao,
          { arvores: vegetacao.arvores.filter((a) => dentro(a.x, a.z)), pois: vegetacao.pois },
          ASSET,
          opcoes
        );
        porChunk.push(...plano.itens.map(chave));
      }
    }
    // A janela pula a margem de 1 célula dela no sub-bosque; o chunk da beira
    // a planta (a região dele tem a vizinhança). O resto é idêntico.
    const naMargem = (k: string) => {
      const [tipo, , xs, zs] = k.split('|');
      if (tipo === 'tronco' || tipo === 'copa') return false;
      const lx = Math.floor(Number(xs)) - ox;
      const lz = Math.floor(Number(zs)) - oz;
      return lx === 0 || lz === 0 || lx === 79 || lz === 79;
    };
    expect(porChunk.filter((k) => !naMargem(k)).sort()).toEqual(janela);
  });
});
