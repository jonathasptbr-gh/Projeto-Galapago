/**
 * O PASSO DA FILA POR CHUNK (L4) — que chunk anda agora, e se cabe mais um job.
 *
 * Três motores com uma conta só (estimativa e pico): a fila do coordenador
 * dentro do orçamento do quadro (`passoChunks`), o plantio que se adianta quando
 * o Worker atrasa (`plantarAntes`) e o último recurso, que monta tudo já
 * (`montarChunkJa`, o único que não pergunta `esperaQuadro`: não há quadro
 * seguinte para esperar). A fila da janela em preparo é da janela
 * (`mundo_chunks`) e a da cratera, do `chunks_refeitos`: cada uma tem a sua
 * política.
 */

import { JOB_PLANTIO, type ChunkCena } from './montagem_chunk';
import type { CacheDeChunks } from './cache_chunks';
import type { FonteChunk } from './sim/mapa/dados_chunk';

const PESO_ESTIMATIVA = 0.3;

/**
 * Lote 8: o job mais lento de uma chamada de montagem (índice em
 * `registro_desempenho.NOMES_JOBS`, a ordem dos jobs do chunk; −1 = nenhum).
 */
export interface PicoPasso {
  job: number;
  ms: number;
  cx: number;
  cz: number;
  /** O chunk tinha os dados do Worker. */
  dados: boolean;
  /** Jobs rodados na chamada. */
  jobs: number;
}

export interface PassoDosChunks {
  /**
   * Roda jobs dos chunks da lista, na ordem, que tenham dados, até o orçamento
   * (pelo menos um, se houver). Devolve quantos jobs rodou.
   *
   * L7: com `obrigatorio` falso (o quadro já fez outro trabalho), nem o
   * primeiro job roda se a estimativa dele (média móvel do mesmo job) passa
   * do orçamento; e entre jobs, o próximo só roda se a estimativa cabe no que
   * resta.
   */
  passoChunks(orcamentoMs: number, ordem: ReadonlyArray<readonly [number, number]>, obrigatorio?: boolean): number;
  /**
   * B115: planta aqui, até o orçamento, a grama do chunk que o Worker ainda não mandou (o trabalho mais longo sem os dados
   * dele); `true` com ela feita, e daí `passoChunks` o monta. O que o Worker mandar antes do primeiro job ainda vale.
   */
  plantarAntes(cx: number, cz: number, fonte: FonteChunk, orcamentoMs: number): boolean;
  /** Último recurso: monta o chunk inteiro agora (calcula o que faltar no quadro). */
  montarChunkJa(cx: number, cz: number, fonte: FonteChunk): void;
  /**
   * Lote 8: o job mais lento da última chamada (o mesmo objeto, reescrito a
   * cada uma: nada alocado).
   */
  readonly picoPasso: PicoPasso;
}

export interface PecasDoPasso {
  cache: CacheDeChunks;
  /** O chunk do cache; sem ele, um novo, sem dados. */
  noCache(cx: number, cz: number, fonte: FonteChunk): ChunkCena;
  /** O chunk acabou de montar (ou já estava montado). */
  terminou(c: ChunkCena): void;
}

export function criarPassoDosChunks(p: PecasDoPasso): PassoDosChunks {
  /** L7: estimativa (ms) de cada job, média móvel do que ele levou nos últimos chunks. */
  const estimativa: number[] = [];
  const picoPasso: PicoPasso = { job: -1, ms: 0, cx: 0, cz: 0, dados: false, jobs: 0 };
  const zerarPico = (): void => {
    picoPasso.job = -1;
    picoPasso.ms = 0;
    picoPasso.jobs = 0;
  };
  const notarPico = (job: number, ms: number, c: ChunkCena): void => {
    picoPasso.jobs++;
    if (ms <= picoPasso.ms) return;
    picoPasso.job = job;
    picoPasso.ms = ms;
    picoPasso.cx = c.cx;
    picoPasso.cz = c.cz;
    picoPasso.dados = c.temDados;
  };

  return {
    passoChunks(orcamentoMs, ordem, obrigatorio = true): number {
      const t0 = performance.now();
      let jobs = 0;
      zerarPico();
      proximo: for (const [cx, cz] of ordem) {
        const c = p.cache.pegar(cx, cz);
        // Sem dados do Worker nem a grama plantada aqui (`plantarAntes`) o chunk espera: o plantio custa 200–400 ms no celular.
        if (!c || c.pronto || !(c.temDados || c.iniciado || c.plantado)) continue;
        while (!c.pronto) {
          const gasto = performance.now() - t0;
          const k = c.proximoJob;
          if ((jobs > 0 || !obrigatorio) && gasto + (estimativa[k] ?? 0) > orcamentoMs) return jobs;
          // Este espera, e o seguinte da lista anda.
          if (c.esperaQuadro()) continue proximo;
          const tj = performance.now();
          c.passoJob();
          const ms = performance.now() - tj;
          estimativa[k] = estimativa[k] === undefined ? ms : estimativa[k] + (ms - estimativa[k]) * PESO_ESTIMATIVA;
          notarPico(k, ms, c);
          jobs++;
        }
        p.terminou(c);
      }
      return jobs;
    },
    plantarAntes(cx, cz, fonte, orcamentoMs): boolean {
      zerarPico();
      const c = p.noCache(cx, cz, fonte), t = performance.now();
      if (c.plantado) return true;
      const feito = c.plantar(t + orcamentoMs);
      notarPico(JOB_PLANTIO, performance.now() - t, c);
      return feito;
    },
    montarChunkJa(cx, cz, fonte): void {
      const c = p.noCache(cx, cz, fonte);
      zerarPico();
      for (;;) {
        const k = c.proximoJob;
        const tj = performance.now();
        const pronto = c.passoJob();
        notarPico(k, performance.now() - tj, c);
        if (pronto) break;
      }
      p.terminou(c);
    },
    picoPasso,
  };
}
