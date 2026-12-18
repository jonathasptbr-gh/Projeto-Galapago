import { describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import terrenosJson from '../src/data/terrenos.json';
import aguaJson from '../src/data/agua.json';
import { GerenciadorJanela } from '../src/sim/mapa/gerenciador';
import { prepararJanela } from '../src/sim/mapa/preparo';
import type { Terrenos } from '../src/sim/mundo';
import * as worldGen from '../src/world_gen';
import { CoordenadorFila, chunksDeOrigem } from '../src/coordenador_fila';
import { PX_CELULA, type OuvintePreparo } from '../src/coordenador_janela';
import type { PedidoPreparo } from '../src/prefetch_worker';
import {
  campoAguaDaJanela,
  construirCenaJanela,
  gerarVegetacaoDaJanela,
  mundoDaJanela,
  superficieDaJanela,
  type ConteudoJanela,
} from '../src/mundo_chunks';

/**
 * L4 (2026-12-15) — A FILA POR CHUNK DE PONTA A PONTA, em Node: a cena de
 * verdade (`construirCenaJanela`), o preparo puro de verdade no lugar do
 * Worker (`prepararJanela`, o mesmo do `prefetch_worker`) e o coordenador da
 * fila. O corpo anda; nenhuma troca cai no síncrono, e na tela só há chunks
 * prontos da janela atual. Não prova imagem nem tempo de quadro.
 */

const TERRENOS = terrenosJson as unknown as Terrenos;
const SEMENTE = 42;

async function caminhar(vel: { x: number; z: number }, quadros: number, respostaACada: number) {
  vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('offline'));
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  vi.spyOn(console, 'log').mockImplementation(() => {});
  const root = new THREE.Group();
  vi.spyOn(worldGen, 'carregarLobo').mockResolvedValue({
    wolf: { root, mixer: new THREE.AnimationMixer(root), setClip: () => {}, setMarcha: () => {}, clips: [], foot: 0 },
    foot: 0,
  });
  const gerente = new GerenciadorJanela(0, 0, SEMENTE);
  const veg0 = gerarVegetacaoDaJanela(gerente.mapa);
  const mundo0 = mundoDaJanela(gerente.mapa, TERRENOS, veg0);
  const scene = new THREE.Scene();
  const cena = await construirCenaJanela(scene, gerente.mapa, mundo0, { inicio: { x: 40 * PX_CELULA, y: 40 * PX_CELULA }, vegetacao: veg0 });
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
    if (ps) ps.o.resposta({ id: ps.p.id, dados: prepararJanela(ps.p.origemX, ps.p.origemZ, SEMENTE, [], ps.p.edicoes ?? [], undefined, undefined, { estatico: true }), ms: 1 });
    const p = fila.shift();
    if (!p) continue;
    const d = prepararJanela(p.origemX, p.origemZ, SEMENTE, p.chunks, p.edicoes ?? [], undefined, undefined, { estatico: !!p.estatico });
    if (p.janela === false) {
      ouvinte!.resposta({ id: p.id, chunks: { gramaChunks: d.gramaChunks, margens: d.margens, chunksMapa: d.chunksMapa }, ms: 1 } as never);
    } else {
      ouvinte!.resposta({ id: p.id, dados: d, ms: 1 });
    }
  }
  const trocas = logs.filter(([t, d]) => t === 'shift' && !(d as { adiado: boolean }).adiado);
  const atuais = new Set(chunksDeOrigem(gerente.origem[0], gerente.origem[1]).map(([x, z]) => `chunk:${x},${z}`));
  const naTela = cena.grupoChunks.children;
  const resultado = {
    sincronos,
    trocas: trocas.length,
    deslocamentos: coord.deslocamentos,
    todosDaAtual: naTela.every((g) => atuais.has(g.name)),
    todosMontados: naTela.every((g) => g.children.length > 0),
  };
  cena.conteudoAtual?.dispose();
  scene.clear();
  vi.restoreAllMocks();
  return resultado;
}

describe('fila por chunk — de ponta a ponta com a cena de verdade', () => {
  it('andando reto para leste, Worker a cada quadro: trocas sem síncrono', async () => {
    const r = await caminhar({ x: 0.5, z: 0 }, 140, 1);
    expect(r.sincronos).toBe(0);
    expect(r.deslocamentos).toBeGreaterThanOrEqual(3);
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
