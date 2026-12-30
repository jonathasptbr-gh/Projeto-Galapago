// SIMULAÇÃO DE CORRIDA SEM DESENHO (lote 7): a cena de verdade
// (`construirCenaJanela`, com o asset da flora lido do disco), a fila por
// chunk de verdade e o preparo puro no lugar do Worker, com a latência do
// Worker em quadros. O corpo corre; a câmera (`CameraRig`, retrato) dá a
// pegada como no `main`. Mede a CPU de cada quadro por fase (`deps.medir`) e
// por job da montagem (`definirMedidorJobs`): quadro máximo, trancos e quem
// os causa. Não mede desenho. Node ≠ aparelho: vale a proporção.
// Rodar: `GALAPAGO_CORRIDA=1 tools/bench.sh bench/corrida_cpu.test.ts` (fora do CI:
// ~1–2 min; GALAPAGO_CORRIDA=2 imprime os 6 piores quadros com os jobs;
// GALAPAGO_OTIM_OFF=chave,chave desliga chaves de `otim.ts` para comparar).
import { describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import terrenosJson from '../../dados/terrenos.json';
import aguaJson from '../../dados/agua.json';
import estiloJson from '../../dados/estilo.json';
import { GerenciadorJanela, origemDaJanela } from '../src/sim/mapa/gerenciador';
import { prepararJanela, ParesGuardados, chaveDoPar } from '../src/sim/mapa/preparo';
import { novaMemoriaJanela } from '../src/sim/mapa/janela';
import { trocarMemoriaHidro, type MemoriaHidro } from '../src/sim/mapa/hidrografia';
import { LARGURA_JANELA } from '../src/sim/mapa/campo';
import type { Terrenos } from '../src/sim/mundo';
import * as worldGen from '../src/world_gen';
import { CoordenadorFila, chunksDeOrigem } from '../src/coordenador_fila';
import { PX_CELULA, type EtapaStreaming, type OuvintePreparo } from '../src/streaming_comum';
import type { PedidoPreparo } from '../src/prefetch_worker';
import { CameraRig } from '../src/controls';
import { OTIM } from '../src/otim';
import { NOMES_JOBS } from '../src/registro_desempenho';
import { lerEstilo } from '../src/estilo';
import {
  campoAguaDaJanela,
  construirCenaJanela,
  gerarVegetacaoDaJanela,
  mundoDaJanela,
  resumoFloraAtual,
  superficieDaJanela,
  alturaDoPonto,
  type ConteudoJanela,
} from '../src/mundo_chunks';
import { definirMedidorJobs } from '../src/montagem_chunk';
import { copasDeBuffer, copasParaParticulas } from '../src/sim/mapa/estatico_janela';
import { fogoDaJanela } from '../src/sim/fogo_janela';
import fogoJson from '../../dados/fogo.json';

const TERRENOS = terrenosJson as unknown as Terrenos;
/** Altura (u) do objeto mais alto que a tela pode mostrar acima do chão (árvore de ~12,4 u + folga). */
const ALTURA_OBJETOS = 15;
const ESTILO_GRAMA = lerEstilo(estiloJson).chao;
const DETALHE = process.env.GALAPAGO_CORRIDA === '2';

export interface Corrida {
  semente: number;
  /** Onde a corrida começa (células de mundo; ausente: o meio da janela da origem). */
  inicio?: [number, number];
  /** O relógio da fila anda 1/60 s por quadro, como no jogo, e o corpo espera na borda da `Mundo` (ausente: o relógio do Node, mais rápido). */
  tempoDeJogo?: boolean;
  /** Velocidade em células por quadro (60 Hz). */
  vel: { x: number; z: number };
  quadros: number;
  /** Quadros que o Worker leva por pedido: com os dados da janela e só de chunks (fixos: a corrida se repete). */
  worker: { janela: number; chunks: number };
  /** Altura ortográfica da câmera (8–25) e aspecto da tela. */
  altura?: number;
  aspecto?: number;
  yaw?: number;
  /**
   * Gesto: a câmera adianta o foco `lead` células na direção do movimento (o
   * `syncViews` adianta até 6,2) nos quadros em que `(q % ciclo) < ligado`.
   */
  gesto?: { lead: number; ciclo: number; ligado: number };
  /** Roteiro: no quadro `q`, muda a velocidade, a altura (zoom) ou o giro (rad/quadro). */
  roteiro?: Array<{ q: number; vel?: { x: number; z: number }; altura?: number; giro?: number }>;
}

export interface QuadroMedido {
  q: number;
  ms: number;
  fases: Record<string, number>;
  jobs: Array<{ job: string; ms: number; chunk: [number, number]; dados: boolean }>;
  sinc: number;
  /** Chunks da janela atual que a tela mostra (chão ou objeto de até 15 u) e não estão montados. */
  buracos: number;
}

function servirArquivos(): void {
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (entrada: unknown) => {
    const url = String(entrada).replace(/\?.*$/, '').replace(/^\//, '');
    try {
      const corpo = readFileSync(`public/${url}`);
      return new Response(corpo, { status: 200 });
    } catch {
      return new Response('', { status: 404 });
    }
  });
}

export async function correr(c: Corrida): Promise<{ quadros: QuadroMedido[]; trocas: number; sinc: number; logs: Array<[string, unknown]>; workerMs: number[]; buracos: number; buracosChao: number; adiamentos: number }> {
  servirArquivos();
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  vi.spyOn(console, 'log').mockImplementation(() => {});
  const root = new THREE.Group();
  vi.spyOn(worldGen, 'carregarLobo').mockResolvedValue({
    wolf: { root, mixer: new THREE.AnimationMixer(root), setClip: () => {}, setMarcha: () => {}, foot: 0 },
    foot: 0,
  });
  const canto = c.inicio ? origemDaJanela(Math.floor(c.inicio[0] / 16) * 16 - 32, Math.floor(c.inicio[1] / 16) * 16 - 32) : ([0, 0] as const);
  const gerente = new GerenciadorJanela(canto[0], canto[1], c.semente);
  const veg0 = gerarVegetacaoDaJanela(gerente.mapa);
  const mundo0 = mundoDaJanela(gerente.mapa, TERRENOS, veg0);
  const scene = new THREE.Scene();
  const pos = c.inicio ? { x: (c.inicio[0] - canto[0]) * PX_CELULA, y: (c.inicio[1] - canto[1]) * PX_CELULA } : { x: 40 * PX_CELULA, y: 40 * PX_CELULA };
  const cena = await construirCenaJanela(scene, gerente.mapa, mundo0, { inicio: { ...pos }, vegetacao: veg0 });
  const ant = { ...pos };
  const rig = new CameraRig();
  rig.setHeight(c.altura ?? 18.75);
  rig.setViewport((c.aspecto ?? 0.46) * 1000, 1000);
  rig.yaw = c.yaw ?? 0;
  const fila: Array<{ p: PedidoPreparo; pronto: number; resposta: unknown; ouvinte: OuvintePreparo }> = [];
  const logs: Array<[string, unknown]> = [];
  const memoria = novaMemoriaJanela(c.semente);
  const pares = new ParesGuardados<{ mapa: never; vegetacao: never }>();
  let q = 0;
  let tela: ReturnType<typeof pegadaDoRig> | null = null;
  let quadro: QuadroMedido = { q: 0, ms: 0, fases: {}, jobs: [], sinc: 0, buracos: 0 };
  const somar = (fase: string, ms: number): void => {
    quadro.fases[fase] = (quadro.fases[fase] ?? 0) + ms;
  };
  definirMedidorJobs((job, ms, cx, cz, dados) => quadro.jobs.push({ job: NOMES_JOBS[job] ?? String(job), ms, chunk: [cx, cz], dados }));
  let inicioDoQuadro = performance.now();
  const coord = new CoordenadorFila<ConteudoJanela>({
    agora: () => (c.tempoDeJogo ? (q * 1000) / 60 + performance.now() - inicioDoQuadro : performance.now()),
    gerente,
    cena,
    // A fila pede duas portas (a dela e a do Worker de socorro): cada resposta volta a quem pediu.
    criarPorta: (ouvinte) => {
      return {
        // O "Worker" só recebe aqui; prepara entre os quadros (fora do cronômetro).
        enviar: (p) => {
          fila.push({ p, pronto: Infinity, resposta: null, ouvinte });
        },
        encerrar: () => {},
      };
    },
    construir: {
      vegetacao: (m) => gerarVegetacaoDaJanela(m),
      mundo: (m, v) => mundoDaJanela(m, TERRENOS, v),
      superficie: (m, v, e) => superficieDaJanela(m, v, e),
      agua: (m, e) => campoAguaDaJanela(m, aguaJson, e),
      // Como o `main`: copas do Worker (mesmos selos) e o fogo da janela.
      extras: (m, v, e) => ({
        copas: e?.copas && e.selos === 0 ? copasDeBuffer(e.copas) : copasParaParticulas(v, (x, z) => alturaDoPonto(m, x, z)),
        fogo: fogoDaJanela(m, v, [], fogoJson),
      }),
    },
    corpo: () => pos,
    corpoAnterior: () => ant,
    contarAlvos: () => 0,
    medir: (etapa: EtapaStreaming, ms: number) => somar(etapa, ms),
    pegada: () => {
      const fx = gerente.origem[0] + pos.x / PX_CELULA;
      const fz = gerente.origem[1] + pos.y / PX_CELULA;
      const g = c.gesto;
      const v = Math.hypot(vel.x, vel.z) || 1;
      const lead = g && q % g.ciclo < g.ligado ? g.lead : 0;
      rig.focus.set(fx + (vel.x / v) * lead, 0, fz + (vel.z / v) * lead);
      rig.updatePosition();
      tela = pegadaDoRig(rig, [ALTURA_OBJETOS, 0, -3], 0);
      return pegadaDoRig(rig, [ALTURA_OBJETOS, 0, -3]);
    },
    tela: () => tela,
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
  /** Quando cada Worker (o da fila e o de socorro, em paralelo) acaba o que tem. */
  const livreEm = new Map<OuvintePreparo, number>();
  // Lote 11: o Worker tem a sua memória da hidrografia (bacias, `aguaEm`); a
  // thread principal aquece só a dela. Antes, o preparo do "Worker" no mesmo
  // processo deixava as bacias quentes para os jobs do quadro.
  let hidroWorker: MemoriaHidro | undefined;
  const preparar = (item: (typeof fila)[number]): void => {
    const p = item.p;
    const { id, origemX, origemZ, semente, chunks, edicoes, estatico, soChunks } = p;
    const janela = !soChunks && p.janela !== false;
    const t0 = performance.now();
    const chave = chaveDoPar(semente, origemX, origemZ, edicoes?.length ?? 0);
    const reuso = pares.pegar(chave);
    const hidroPrincipal = trocarMemoriaHidro(hidroWorker);
    const dados = prepararJanela(origemX, origemZ, semente, chunks, edicoes, resumoFloraAtual() ?? undefined, {
      estatico: !!estatico && janela, gramaPorChunk: !!soChunks, memoria, estiloGrama: ESTILO_GRAMA, ...(reuso ? { par: reuso } : {}),
    });
    hidroWorker = trocarMemoriaHidro(hidroPrincipal);
    const ms = performance.now() - t0;
    pares.guardar(chave, { mapa: dados.mapa as never, vegetacao: dados.vegetacao as never });
    if (p.aquecer) {
      // O aquecimento do socorro responde só o tempo.
      item.resposta = { id, ms };
      item.pronto = q;
      return;
    }
    const clone = structuredClone(dados);
    item.resposta = janela
      ? { id, dados: clone, ms }
      : { id, chunks: { gramaChunks: clone.gramaChunks, margens: clone.margens, floras: clone.floras, chunksMapa: clone.chunksMapa }, ms };
    item.pronto = Math.max(q, livreEm.get(item.ouvinte) ?? 0) + (janela ? c.worker.janela : c.worker.chunks);
    livreEm.set(item.ouvinte, item.pronto);
    workerMs.push(ms);
  };
  const workerMs: number[] = [];
  // O preparo pede o resumo da flora: a cena o publica depois do asset.
  coord.iniciarPrefetch();
  const quadros: QuadroMedido[] = [];
  let sinc = 0;
  let buracos = 0;
  let buracosChao = 0;
  let vel = c.vel;
  let giro = 0;
  for (q = 0; q < c.quadros; q++) {
    quadro = { q, ms: 0, fases: {}, jobs: [], sinc: 0, buracos: 0 };
    // O Worker prepara os pedidos novos (um por vez, na ordem) e responde depois da latência.
    for (const item of fila) if (item.resposta === null) preparar(item);
    // Respostas do Worker chegam entre quadros.
    for (const item of fila.filter((i) => i.resposta !== null && i.pronto <= q)) {
      fila.splice(fila.indexOf(item), 1);
      item.ouvinte.resposta(item.resposta as never);
    }
    for (const e of c.roteiro ?? []) {
      if (e.q !== q) continue;
      if (e.vel) vel = e.vel;
      if (e.altura) rig.setHeight(e.altura);
      if (e.giro !== undefined) giro = e.giro;
    }
    if (giro) {
      rig.yaw += giro;
      rig.updatePosition();
    }
    pos.x += vel.x * PX_CELULA;
    pos.y += vel.z * PX_CELULA;
    if (c.tempoDeJogo) for (const e of ['x', 'y'] as const) pos[e] = Math.min((LARGURA_JANELA - 1) * PX_CELULA, Math.max(PX_CELULA, pos[e]));
    inicioDoQuadro = performance.now();
    const n0 = logs.length;
    const t0 = performance.now();
    coord.atualizarJanela();
    coord.atualizarPrefetch();
    cena.processarDescarte?.();
    quadro.ms = performance.now() - t0;
    for (let i = n0; i < logs.length; i++) {
      const [t, d] = logs[i];
      if (t === 'GALAPAGO_CHUNK_SINC' || (t === 'shift' && (d as { prefetch?: boolean; adiado?: boolean }).prefetch === false && !(d as { adiado?: boolean }).adiado)) quadro.sinc++;
    }
    sinc += quadro.sinc;
    // O que a tela mostra neste quadro (sem folga): chão no foco e 3 u abaixo, e árvores de até 15 u.
    {
      const fx = gerente.origem[0] + pos.x / PX_CELULA;
      const fz = gerente.origem[1] + pos.y / PX_CELULA;
      const g = c.gesto;
      const v = Math.hypot(vel.x, vel.z) || 1;
      const lead = g && q % g.ciclo < g.ligado ? g.lead : 0;
      rig.focus.set(fx + (vel.x / v) * lead, 0, fz + (vel.z / v) * lead);
      rig.updatePosition();
      const tela = pegadaDoRig(rig, [ALTURA_OBJETOS, 0, -3], 0);
      const chao = pegadaDoRig(rig, [0, -3], 0);
      for (const [cx, cz] of chunksDeOrigem(gerente.origem[0], gerente.origem[1])) {
        const x0 = cx * 16, z0 = cz * 16;
        if (cena.chunkMontado(cx, cz)) continue;
        if (x0 < tela.x1 && x0 + 16 > tela.x0 && z0 < tela.z1 && z0 + 16 > tela.z0) quadro.buracos++;
        if (x0 < chao.x1 && x0 + 16 > chao.x0 && z0 < chao.z1 && z0 + 16 > chao.z0) buracosChao++;
      }
      buracos += quadro.buracos;
    }
    ant.x = pos.x;
    ant.y = pos.y;
    quadros.push(quadro);
  }
  // As trocas suaves da sombra ainda abertas prendem vagas do módulo: o caso seguinte começaria sem elas.
  for (const ate = performance.now() + 1500; performance.now() < ate;) {
    cena.processarDescarte?.();
    await new Promise((ok) => setTimeout(ok, 50));
  }
  definirMedidorJobs(null);
  const trocas = logs.filter(([t, d]) => t === 'shift' && !(d as { adiado: boolean }).adiado).length;
  cena.conteudoAtual?.dispose();
  scene.clear();
  vi.restoreAllMocks();
  return { quadros, trocas, sinc, logs, workerMs, buracos, buracosChao, adiamentos: coord.adiamentos };
}

/** A pegada do `main` (`pegadaDaCamera`) com o foco em y = 0, sem o sol. */
export function pegadaDoRig(rig: CameraRig, alturas: number[] = [0, -3], margem = 4): { x0: number; z0: number; x1: number; z1: number } {
  const camera = rig.camera;
  camera.updateMatrixWorld();
  const dir = new THREE.Vector3();
  camera.getWorldDirection(dir);
  const p = new THREE.Vector3();
  let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
  for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
    p.set(sx, sy, -1).unproject(camera);
    for (const dy of alturas) {
      const t = (rig.focus.y + dy - p.y) / dir.y;
      const x = p.x + dir.x * t;
      const z = p.z + dir.z * t;
      x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z);
    }
  }
  return { x0: x0 - margem, z0: z0 - margem, x1: x1 + margem, z1: z1 + margem };
}

export function resumir(nome: string, r: Awaited<ReturnType<typeof correr>>, pular = 30): string {
  const qs = r.quadros.slice(pular);
  const ord = [...qs].sort((a, b) => b.ms - a.ms);
  const max = ord[0];
  const acima = (lim: number): number => qs.filter((x) => x.ms > lim).length;
  const linhas = [`[corrida] ${nome}: trocas ${r.trocas} · último recurso/síncronos ${r.sinc} · Worker mediana ${[...r.workerMs].sort((a, b) => a - b)[r.workerMs.length >> 1]?.toFixed(0)} ms · adiamentos ${r.adiamentos} · chunk-quadros faltando na tela ${r.buracos} (no chão ${r.buracosChao}) · máx ${max.ms.toFixed(1)} ms (q${max.q}) · >8 ms: ${acima(8)} · >16 ms: ${acima(16)}`];
  const porFase: Record<string, number> = {};
  for (const x of qs) for (const [f, ms] of Object.entries(x.fases)) porFase[f] = Math.max(porFase[f] ?? 0, ms);
  linhas.push(`  máx por fase: ${Object.entries(porFase).map(([f, ms]) => `${f} ${ms.toFixed(1)}`).join(' · ')}`);
  const porJob: Record<string, number> = {};
  for (const x of qs) for (const j of x.jobs) porJob[j.job + (j.dados ? '' : '*')] = Math.max(porJob[j.job + (j.dados ? '' : '*')] ?? 0, j.ms);
  linhas.push(`  máx por job (* sem dados do Worker): ${Object.entries(porJob).map(([f, ms]) => `${f} ${ms.toFixed(1)}`).join(' · ')}`);
  const dist: Record<string, number[]> = {};
  for (const x of qs) for (const j of x.jobs) (dist[j.job] ??= []).push(j.ms);
  const pct = (v: number[], p: number): number => v[Math.min(v.length - 1, Math.floor(v.length * p))];
  linhas.push(`  job p50/p95/máx: ${Object.entries(dist).map(([f, v]) => { v.sort((a, b) => a - b); return `${f} ${pct(v, 0.5).toFixed(1)}/${pct(v, 0.95).toFixed(1)}/${v[v.length - 1].toFixed(1)}`; }).join(' · ')}`);
  const passos = qs.map((x) => x.fases.prep_passo ?? 0).filter((v) => v > 0).sort((a, b) => a - b);
  if (passos.length) linhas.push(`  prep_passo por quadro p50/p95/máx: ${pct(passos, 0.5).toFixed(1)}/${pct(passos, 0.95).toFixed(1)}/${passos[passos.length - 1].toFixed(1)} (${passos.length} quadros)`);
  if (DETALHE) {
    for (const x of ord.slice(0, 6)) {
      linhas.push(`  q${x.q} ${x.ms.toFixed(1)} ms sinc ${x.sinc} fases ${JSON.stringify(Object.fromEntries(Object.entries(x.fases).map(([k, v]) => [k, Number(v.toFixed(1))])))} jobs ${x.jobs.map((j) => `${j.job}${j.dados ? '' : '*'}@${j.chunk}:${j.ms.toFixed(1)}`).join(' ')}`);
    }
  }
  return linhas.join('\n');
}

// Latência do Worker em quadros a 60 Hz (o aparelho: ~200 ms por troca inteira).
const NORMAL = { janela: 8, chunks: 5 };
const LENTO = { janela: 16, chunks: 10 };
const MUITO_LENTO = { janela: 30, chunks: 18 };
/** Carregamento atrasado (aparelho ocupado, Worker frio): ~1 s por pedido de janela. */
const ATRASADO = { janela: 60, chunks: 40 };
/** B115: o S20 FE com o Worker preso numa conta longa: os dados da janela chegam, os dos chunks levam ~3,5 s. */
const PRESO = { janela: 30, chunks: 200 };
// GALAPAGO_OTIM_OFF=chave1,chave2 desliga chaves (comparar antes/depois).
for (const k of (process.env.GALAPAGO_OTIM_OFF ?? '').split(',').filter(Boolean)) (OTIM as Record<string, boolean>)[k] = false;

describe.skipIf(!process.env.GALAPAGO_CORRIDA)('corrida sem desenho (lote 7)', () => {
  const casos: Array<[string, Corrida]> = [
    ['leste trote, Worker normal', { semente: 42, vel: { x: 0.1, z: 0 }, quadros: 900, worker: NORMAL }],
    ['sul sprint, Worker normal', { semente: 42, vel: { x: 0, z: 0.15 }, quadros: 900, worker: NORMAL }],
    ['diagonal sprint, Worker lento', { semente: 7, vel: { x: 0.11, z: 0.11 }, quadros: 900, worker: LENTO }],
    ['sul sprint, gesto adiantando a câmera', { semente: 42, vel: { x: 0, z: 0.15 }, quadros: 900, worker: NORMAL, gesto: { lead: 6, ciclo: 120, ligado: 60 } }],
    ['leste trote, gesto, Worker lento', { semente: 7, vel: { x: 0.1, z: 0 }, quadros: 900, worker: LENTO, gesto: { lead: 6, ciclo: 90, ligado: 45 } }],
    ['sul sprint, para, afasta e gira', { semente: 42, vel: { x: 0, z: 0.15 }, quadros: 900, worker: NORMAL, roteiro: [{ q: 330, vel: { x: 0, z: 0 } }, { q: 360, altura: 25 }, { q: 400, giro: 0.01 }, { q: 600, vel: { x: 0.1, z: 0.05 }, giro: 0 }] }],
    ['leste, para na troca, gira e afasta', { semente: 7, vel: { x: 0.15, z: 0 }, quadros: 900, worker: LENTO, roteiro: [{ q: 200, vel: { x: 0, z: 0 }, altura: 25 }, { q: 240, giro: 0.02 }, { q: 500, giro: 0, vel: { x: -0.1, z: 0.1 } }] }],
    ['sul trote, perto do chão (zoom 8), Worker lento', { semente: 42, vel: { x: 0, z: 0.1 }, quadros: 900, worker: LENTO, altura: 8 }],
    ['sul sprint, zoom 8, carregamento atrasado', { semente: 42, vel: { x: 0, z: 0.15 }, quadros: 1200, worker: ATRASADO, altura: 8 }],
    ['sul trote, zoom 12, carregamento atrasado', { semente: 7, vel: { x: 0.02, z: 0.1 }, quadros: 1200, worker: ATRASADO, altura: 12 }],
    ['sul sprint, gesto gira a câmera 90° de tempos em tempos', { semente: 42, vel: { x: 0, z: 0.15 }, quadros: 1200, worker: NORMAL, roteiro: [
      { q: 150, giro: 0.03 }, { q: 202, giro: 0 }, { q: 420, giro: -0.03 }, { q: 472, giro: 0 }, { q: 700, giro: 0.03 }, { q: 805, giro: 0 }, { q: 1000, giro: -0.03 }, { q: 1052, giro: 0 },
    ] }],
    ['leste trote, para e gira a câmera', { semente: 7, vel: { x: 0.1, z: 0 }, quadros: 1200, worker: LENTO, roteiro: [
      { q: 300, vel: { x: 0, z: 0 } }, { q: 330, giro: 0.03 }, { q: 435, giro: 0 }, { q: 500, altura: 25 }, { q: 520, giro: -0.02 }, { q: 680, giro: 0 }, { q: 700, vel: { x: 0, z: -0.15 } }, { q: 900, giro: 0.03 }, { q: 1000, giro: 0 },
    ] }],
    ['sul sprint, Worker muito lento', { semente: 42, vel: { x: 0, z: 0.15 }, quadros: 900, worker: MUITO_LENTO }],
    // Lote 11: a semente do registro do aparelho (0.1.28), zoom 25 e giro dele;
    // e a diagonal da semente 7 em zoom 25 (relevo de 61 ms com os pesos calculados aqui).
    ['aparelho (semente 1691292606), zoom 25, rota com curvas', { semente: 1691292606, vel: { x: 0.1, z: 0.06 }, quadros: 1500, worker: NORMAL, altura: 25, yaw: -0.64,
      roteiro: [{ q: 500, vel: { x: -0.05, z: 0.12 } }, { q: 1000, vel: { x: 0.12, z: -0.02 } }] }],
    // B115: a corrida do ensaio na encosta da montanha, e outras sementes, com o Worker preso.
    ['B115: encosta da montanha, Worker preso', { semente: 20261130, tempoDeJogo: true, inicio: [-761, 542], vel: { x: -0.139, z: -0.055 }, quadros: 900, worker: PRESO }],
    ['B115: leste, Worker preso, semente 42', { semente: 42, tempoDeJogo: true, vel: { x: 0.15, z: 0 }, quadros: 900, worker: PRESO }],
    ['B115: diagonal, Worker preso, semente 7', { semente: 7, tempoDeJogo: true, vel: { x: 0.11, z: 0.11 }, quadros: 900, worker: PRESO }],
    ['B115: sul, Worker preso, semente 1691292606', { semente: 1691292606, tempoDeJogo: true, vel: { x: 0, z: 0.15 }, quadros: 900, worker: PRESO }],
    ['diagonal sprint, zoom 25, Worker lento', { semente: 7, vel: { x: 0.11, z: 0.11 }, quadros: 1200, worker: LENTO, altura: 25 }],
  ];
  it.each(casos)('%s', async (nome, c) => {
    const r = await correr(c);
    console.info(resumir(nome, r));
    expect(r.trocas).toBeGreaterThan(0);
    // Nenhum chunk que a tela mostra (chão ou árvore) sem montar.
    expect(r.buracos).toBe(0);
  }, 300_000);
});
