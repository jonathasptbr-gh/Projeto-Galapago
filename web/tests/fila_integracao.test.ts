import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import aguaJson from '../../dados/agua.json';
import { GerenciadorJanela } from '../src/sim/mapa/gerenciador';
import { prepararJanela } from '../src/sim/mapa/preparo';
import { CoordenadorFila, chunksDeOrigem } from '../src/coordenador_fila';
import { PX_CELULA, type OuvintePreparo } from '../src/streaming_comum';
import type { PedidoPreparo } from '../src/prefetch_worker';
import {
  campoAguaDaJanela,
  gerarVegetacaoDaJanela,
  mundoDaJanela,
  superficieDaJanela,
  type ConteudoJanela,
} from '../src/mundo_chunks';
import { GradeDoChao, alturaDaMalha, comecarAlturas } from '../src/sombra_altura';
import { TERRENOS, janelaDoMapa, montarCenaNode } from './apoio/cena_node';

/**
 * L4 (2026-12-15) — A FILA POR CHUNK DE PONTA A PONTA, em Node: a cena de
 * verdade (`construirCenaJanela`), o preparo puro de verdade no lugar do
 * Worker (`prepararJanela`, o mesmo do `prefetch_worker`) e o coordenador da
 * fila. O corpo anda; nenhuma troca cai no síncrono, e na tela só há chunks
 * prontos da janela atual. Não prova imagem nem tempo de quadro.
 */

const SEMENTE = 42;
const A_PINO = new THREE.Vector3(0, -1, 0);

async function caminhar(vel: { x: number; z: number }, quadros: number, respostaACada: number) {
  const gerente = new GerenciadorJanela(0, 0, SEMENTE);
  const { cena, soltar } = await montarCenaNode(janelaDoMapa(gerente.mapa), { inicio: { x: 40 * PX_CELULA, y: 40 * PX_CELULA } });
  let sincronos = 0;
  const atualizar = cena.atualizar.bind(cena);
  cena.atualizar = (...a) => {
    sincronos++;
    return atualizar(...a);
  };
  const pos = { x: 40 * PX_CELULA, y: 40 * PX_CELULA };
  const ant = { ...pos };
  const fila: PedidoPreparo[] = [];
  const socorro: Array<{ p: PedidoPreparo; o: OuvintePreparo }> = [];
  const logs: Array<[string, unknown]> = [];
  let ouvinte: OuvintePreparo | null = null;
  const coord = new CoordenadorFila<ConteudoJanela>({
    agora: () => performance.now(),
    gerente,
    cena,
    criarPorta: (o) => {
      // A primeira porta é a da fila; a segunda, a do socorro (AC18), fica com a sua fila.
      if (ouvinte) return { enviar: (p) => socorro.push({ p, o }), encerrar: () => {} };
      ouvinte = o;
      return { enviar: (p) => fila.push(p), encerrar: () => {} };
    },
    construir: {
      vegetacao: (m) => gerarVegetacaoDaJanela(m),
      mundo: (m, v) => mundoDaJanela(m, TERRENOS, v),
      superficie: (m, v, e) => superficieDaJanela(m, v, e),
      agua: (m, e) => campoAguaDaJanela(m, aguaJson, e),
    },
    corpo: () => pos,
    corpoAnterior: () => ant,
    contarAlvos: () => 0,
    pegada: () => {
      const x = gerente.origem[0] + pos.x / PX_CELULA;
      const z = gerente.origem[1] + pos.y / PX_CELULA;
      return { x0: x - 14, z0: z - 12, x1: x + 14, z1: z + 12 };
    },
    efeitos: {
      rebasear: (dx, dz) => {
        pos.x -= dx * PX_CELULA;
        pos.y -= dz * PX_CELULA;
        ant.x -= dx * PX_CELULA;
        ant.y -= dz * PX_CELULA;
      },
      trocarJanela: () => {},
      refazerAlvos: () => {},
      definirCopas: () => {},
      atualizarUrl: () => {},
      registrarShift: (d) => logs.push(['shift', d]),
    },
    log: { info: (t, d) => logs.push([t, d]), aviso: (t, d) => logs.push([t, d]) },
  });
  coord.iniciarPrefetch();
  for (let q = 0; q < quadros; q++) {
    pos.x += vel.x * PX_CELULA;
    pos.y += vel.z * PX_CELULA;
    coord.atualizarJanela();
    coord.atualizarPrefetch();
    ant.x = pos.x;
    ant.y = pos.y;
    // O "Worker": responde um pedido a cada `respostaACada` quadros.
    if (q % respostaACada !== 0) continue;
    // O de socorro (AC18), em paralelo, no mesmo ritmo.
    const ps = socorro.shift();
    if (ps) ps.o.resposta({ id: ps.p.id, dados: prepararJanela(ps.p.origemX, ps.p.origemZ, SEMENTE, [], ps.p.edicoes ?? [], undefined, { estatico: true }), ms: 1 });
    const p = fila.shift();
    if (!p) continue;
    const d = prepararJanela(p.origemX, p.origemZ, SEMENTE, p.chunks, p.edicoes ?? [], undefined, { estatico: !!p.estatico });
    if (p.janela === false) {
      ouvinte!.resposta({ id: p.id, chunks: { gramaChunks: d.gramaChunks, margens: d.margens, chunksMapa: d.chunksMapa }, ms: 1 } as never);
    } else {
      ouvinte!.resposta({ id: p.id, dados: d, ms: 1 });
    }
  }
  const trocas = logs.filter(([t, d]) => t === 'shift' && !(d as { adiado: boolean }).adiado);
  const atuais = new Set(chunksDeOrigem(gerente.origem[0], gerente.origem[1]).map(([x, z]) => `chunk:${x},${z}`));
  const naTela = cena.grupoChunks.children;
  // DS37: com o orçamento do quadro gasto por outra malha, só a altura já medida sai diferente do teto.
  cena.grupoChunks.updateMatrixWorld(true);
  const chaos: THREE.Mesh[] = [];
  cena.grupoChunks.traverse((o) => {
    if (o.name === 'terreno_gerado') chaos.push(o as THREE.Mesh);
  });
  const grade = new GradeDoChao();
  grade.refazer(chaos);
  const chaoSemMedida = chaos.filter((m) => {
    comecarAlturas();
    alturaDaMalha(new THREE.Mesh(new THREE.PlaneGeometry(9, 9, 77, 77).rotateX(-Math.PI / 2)), grade, A_PINO, 1e9);
    return alturaDaMalha(m, grade, A_PINO, 1e9) === 1e9;
  }).length;
  const resultado = {
    chaos: chaos.length,
    chaoSemMedida,
    sincronos,
    trocas: trocas.length,
    deslocamentos: coord.deslocamentos,
    todosDaAtual: naTela.every((g) => atuais.has(g.name)),
    todosMontados: naTela.every((g) => g.children.length > 0),
  };
  soltar();
  vi.restoreAllMocks();
  return resultado;
}

describe('fila por chunk — de ponta a ponta com a cena de verdade', () => {
  it('andando reto para leste, Worker a cada quadro: trocas sem síncrono', async () => {
    const r = await caminhar({ x: 0.5, z: 0 }, 140, 1);
    expect(r.sincronos).toBe(0);
    expect(r.deslocamentos).toBeGreaterThanOrEqual(3);
    // DS37: o chunk chega à troca com a altura da sombra já medida.
    expect(r.chaos).toBe(25);
    expect(r.chaoSemMedida).toBe(0);
    expect(r.todosDaAtual).toBe(true);
    expect(r.todosMontados).toBe(true);
  });

  it('na diagonal com o Worker lento (um pedido a cada 6 quadros): trocas sem síncrono', async () => {
    const r = await caminhar({ x: 0.35, z: 0.35 }, 140, 6);
    expect(r.sincronos).toBe(0);
    expect(r.deslocamentos).toBeGreaterThanOrEqual(2);
    expect(r.todosDaAtual).toBe(true);
    expect(r.todosMontados).toBe(true);
  });
});
