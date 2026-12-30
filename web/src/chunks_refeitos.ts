/**
 * OS CHUNKS REFEITOS PELA CRATERA — a fila entre o tiro e a troca na tela.
 *
 * Um selo entrou no campo: os chunks que ele alcança nascem de novo escondidos,
 * esperam os dados do Worker, montam nos quadros seguintes e trocam juntos os
 * velhos, que continuam na tela até lá (o `main` cobre com a nuvem). Dono da
 * fila, do número do lote (um tiro) e do pedido ao Worker. Quem guarda e troca
 * o chunk é o `cache_chunks`.
 */

import type { CacheDeChunks } from './cache_chunks';
import type { FilaDescarte } from './fila_descarte';
import type { ChunkCena, CriarChunk } from './montagem_chunk';
import type { DadosChunks } from './prefetch_worker';
import { TAMANHO_CHUNK, chaveChunk } from './sim/mapa/campo';
import type { FonteChunk } from './sim/mapa/dados_chunk';
import type { EdicaoRelevo } from './sim/mapa/edicao_relevo';
import type { MapaGerado } from './sim/mapa/janela';
import type { MemoChunks } from './sim/mapa/regiao';

/**
 * M-L6: pede ao Worker os dados de chunks (grama, relevo, margem, lâmina,
 * flora) da janela de canto `origem`, com os selos dados; `false` se não há
 * Worker. `responder(null)`: ele falhou.
 */
export type PreparoDeChunks = (
  origem: [number, number],
  chunks: Array<[number, number]>,
  edicoes: readonly EdicaoRelevo[],
  responder: (dados: DadosChunks | null) => void
) => boolean;

/** M-L6: quanto o chunk refeito espera o Worker antes de montar na thread principal. */
const ESPERA_REFEITO_MS = 8000;

/** M-L9: um chunk refeito por um selo, montando escondido até trocar o velho. */
export interface ChunkRefeito<C = ChunkCena> {
  readonly chave: string;
  /** O chunk que estava no cache quando o selo chegou (e continua na tela). */
  readonly velho: C;
  readonly novo: C & { passoJob(): boolean; esperaQuadro?(): boolean };
  /** Os chunks do mesmo tiro trocam juntos (sem meia cratera com a borda do chunk). */
  lote: number;
  /** O novo terminou de montar (espera os outros do lote). */
  pronto?: boolean;
  /** M-L6: os dados do Worker ainda não chegaram: o novo não monta. */
  espera?: () => boolean;
}

/**
 * B32: um selo novo pega o chunk `chave` que ainda montava: ele sai da fila (é
 * devolvido, para o descarte) e os outros do tiro dele passam a esperar o tiro
 * novo, `lote`. Trocando antes, mostrariam a 1ª cratera cortada na divisa.
 */
export function tirarDaFila<C>(fila: Array<ChunkRefeito<C>>, chave: string, lote: number): ChunkRefeito<C> | null {
  const i = fila.findIndex((r) => r.chave === chave);
  if (i < 0) return null;
  const [antigo] = fila.splice(i, 1);
  for (const r of fila) if (r.lote === antigo.lote) r.lote = lote;
  return antigo;
}

/** O que uma passada da fila de chunks refeitos fez. */
export interface RefeitosFeitos {
  /** Chunks trocados na cena nesta passada. */
  trocados: number;
  /** Chunks prontos cujo velho já tinha saído do cache (o novo foi solto). */
  perdidos: number;
  /** Jobs de montagem executados. */
  jobs: number;
}

/**
 * M-L9 (2026-12-14): MONTA OS CHUNKS REFEITOS FORA DO QUADRO DO TIRO. Antes a
 * cratera remontava os chunks alcançados inteiros no mesmo quadro (100–550 ms
 * medidos no node, o pior com água). Agora `refazerChunks` só enfileira e esta
 * passada, uma por quadro, executa jobs (relevo, margem, malha, lâmina, flora,
 * grama) até o orçamento — sempre pelo menos um, para andar. Os chunks
 * de um mesmo tiro (`lote`) trocam juntos, quando o último fica pronto; cada
 * um troca o velho só se o velho AINDA está no cache (`vale`) — senão ele foi
 * despejado ou trocado, e o novo vai para o descarte (`soltar`), sem segurar
 * o resto do lote. `agora` é injetável para o teste medir o orçamento sem
 * relógio real.
 */
export function executarRefeitos<C>(
  fila: Array<ChunkRefeito<C>>,
  orcamentoMs: number,
  vale: (r: ChunkRefeito<C>) => boolean,
  trocar: (r: ChunkRefeito<C>) => void,
  soltar: (r: ChunkRefeito<C>) => void,
  agora: () => number = () => performance.now()
): RefeitosFeitos {
  const t0 = agora();
  const feito: RefeitosFeitos = { trocados: 0, perdidos: 0, jobs: 0 };
  while (fila.length) {
    // O velho saiu antes da troca: não monta (nem espera) mais nada dele.
    for (let i = fila.length - 1; i >= 0; i--) {
      if (vale(fila[i])) continue;
      soltar(fila[i]);
      fila.splice(i, 1);
      feito.perdidos++;
    }
    // Lotes inteiros prontos trocam juntos.
    for (let i = 0; i < fila.length; i++) {
      const lote = fila[i].lote;
      if (!fila.every((r) => r.lote !== lote || r.pronto)) continue;
      for (let j = 0; j < fila.length; ) {
        if (fila[j].lote !== lote) {
          j++;
          continue;
        }
        trocar(fila[j]);
        fila.splice(j, 1);
        feito.trocados++;
      }
      i = -1;
    }
    const r = fila.find((x) => !x.pronto && !x.espera?.() && !x.novo.esperaQuadro?.());
    if (!r) break;
    if (feito.jobs > 0 && agora() - t0 >= orcamentoMs) break;
    feito.jobs++;
    if (r.novo.passoJob()) r.pronto = true;
  }
  return feito;
}

export interface PecasDosRefeitos {
  cache: CacheDeChunks;
  criar: CriarChunk;
  descarte: FilaDescarte;
  /** Os selos até agora, com o do tiro. */
  edicoes: () => readonly EdicaoRelevo[];
  /** A janela na cena (`null` antes da primeira). */
  atual(): FonteChunk | null;
  /** O chunk é da janela na cena? */
  naJanela(c: ChunkCena): boolean;
  /** O chão desenhado mudou (`marcarChaoDaSombra`). */
  chaoMudou(): void;
}

export interface ChunksRefeitos {
  /**
   * T6 — REFAZ SÓ OS CHUNKS SUJOS. Põe na fila cada chunk guardado da lista,
   * para montar de novo sobre o campo já editado. Selo novo num chunk que ainda
   * monta recomeça o novo: os jobs leem os selos ao rodar, mas o primeiro já
   * pode ter rodado. Chunk que nenhuma janela viva cobre só sai do cache, se
   * ninguém o usa: quando voltar, nasce do zero com os selos. `outras`: as
   * janelas em preparo (campo já com o selo). Devolve quantos entraram.
   */
  refazer(lista: ReadonlyArray<readonly [number, number]>, outras?: readonly FonteChunk[]): number;
  /** Monta até o orçamento (pelo menos um job) e troca os lotes prontos. Devolve quantos trocou. */
  processar(orcamentoMs: number): number;
  /** M-L6: liga o pedido ao Worker; sem ele, a cena calcula tudo aqui. */
  ligar(pedir: PreparoDeChunks | null): void;
  readonly pendentes: number;
  pendente(cx: number, cz: number): boolean;
}

/** O campo da janela cobre o chunk inteiro? */
const cobre = (m: MapaGerado, x0: number, z0: number): boolean => {
  const f = m.relevo;
  return !!f &&
    x0 >= f.origem[0] &&
    z0 >= f.origem[1] &&
    x0 + TAMANHO_CHUNK <= f.origem[0] + f.largura &&
    z0 + TAMANHO_CHUNK <= f.origem[1] + f.altura;
};

/** Um chunk na fila com o que o pedido dele ao Worker precisa. */
interface Pedido { cx: number; cz: number; entrada: ChunkRefeito; memo: MemoChunks }

export function criarChunksRefeitos(p: PecasDosRefeitos): ChunksRefeitos {
  const { cache, descarte } = p;
  const fila: ChunkRefeito[] = [];
  /** Cada chamada de `refazer` (um tiro) é um lote: os chunks dele trocam juntos. */
  let ultimoLote = 0;
  let pedir: PreparoDeChunks | null = null;

  /**
   * M-L6: grama, relevo, margem, lâmina e flora vêm do Worker; enquanto não
   * chegam, o chunk espera na fila. Sem Worker, ou se ele falhar ou demorar,
   * monta aqui.
   */
  const pedirDados = (pedirAoWorker: PreparoDeChunks, porMapa: ReadonlyMap<MapaGerado, Pedido[]>): void => {
    const selos = p.edicoes().map((e) => ({ ...e }));
    for (const [mapaFonte, grupo] of porMapa) {
      const desde = performance.now();
      const aguardando = new Set(grupo.map((g) => g.entrada));
      for (const g of grupo) g.entrada.espera = () => aguardando.has(g.entrada) && performance.now() - desde < ESPERA_REFEITO_MS;
      const ok = pedirAoWorker([mapaFonte.origem[0], mapaFonte.origem[1]], grupo.map((g) => [g.cx, g.cz]), selos, (dados) => {
        for (const g of grupo) {
          aguardando.delete(g.entrada);
          if (!dados || !fila.includes(g.entrada)) continue;
          for (const ch of dados.chunksMapa ?? []) if (!g.memo.has(chaveChunk(ch.cx, ch.cz))) g.memo.set(chaveChunk(ch.cx, ch.cz), ch);
          const naLista = <T extends { cx: number; cz: number }>(l?: readonly T[]): T | undefined => l?.find((x) => x.cx === g.cx && x.cz === g.cz);
          g.entrada.novo.receberDados({
            lote: naLista(dados.gramaChunks)?.lote ?? null,
            agua: naLista(dados.margens),
            flora: naLista(dados.floras),
            baseSelos: selos.length,
          });
        }
      });
      if (!ok) aguardando.clear();
    }
  };

  return {
    refazer(lista, outras = []): number {
      const atual = p.atual();
      if (!atual) return 0;
      let refeitos = 0;
      const lote = ++ultimoLote;
      const memoPorMapa = new Map<MapaGerado, MemoChunks>();
      const porMapa = new Map<MapaGerado, Pedido[]>();
      for (const [cx, cz] of lista) {
        const velho = cache.pegar(cx, cz);
        if (!velho) continue;
        const x0 = cx * TAMANHO_CHUNK, z0 = cz * TAMANHO_CHUNK;
        // Um novo deste chunk ainda montando fica velho também: sai da fila.
        const antigo = tirarDaFila(fila, velho.chave, lote);
        if (antigo) descarte.soltar(antigo.novo);
        // B13 (2026-12-14): fora do campo da janela atual, o chunk que a janela
        // em preparo usa é refeito com o campo dela (já com o selo); antes ficava
        // com a normal da divisa velha até ser despejado.
        const fonte = cobre(atual.mapa, x0, z0) ? atual : outras.find((o) => cobre(o.mapa, x0, z0));
        if (!fonte) {
          if (velho.usos > 0) continue;
          cache.tirar(velho);
          p.chaoMudou();
          continue;
        }
        let memo = memoPorMapa.get(fonte.mapa);
        if (!memo) memoPorMapa.set(fonte.mapa, (memo = new Map()));
        const novo = p.criar(cx, cz, fonte, memo);
        const entrada: ChunkRefeito = { chave: velho.chave, velho, novo, lote };
        fila.push(entrada);
        refeitos++;
        let grupo = porMapa.get(fonte.mapa);
        if (!grupo) porMapa.set(fonte.mapa, (grupo = []));
        grupo.push({ cx, cz, entrada, memo });
      }
      if (pedir) pedirDados(pedir, porMapa);
      return refeitos;
    },
    processar(orcamentoMs): number {
      if (!fila.length) return 0;
      const t0 = performance.now();
      const feito = executarRefeitos(
        fila,
        orcamentoMs,
        (r) => cache.vale(r.velho),
        (r) => {
          cache.trocar(r.velho, r.novo, p.naJanela);
          p.chaoMudou();
        },
        (r) => descarte.soltar(r.novo)
      );
      const ms = performance.now() - t0;
      // Um job sozinho passando do orçamento (a margem perto da água) aparece aqui.
      if (ms > 16) {
        console.log('GALAPAGO_REFEITOS', { ...feito, restantes: fila.length, ms: Number(ms.toFixed(1)) });
      }
      return feito.trocados;
    },
    ligar(novo): void {
      pedir = novo;
    },
    get pendentes(): number {
      return fila.length;
    },
    pendente(cx, cz): boolean {
      // L4: chamado por chunk e por quadro: sem fila, sem conta.
      if (!fila.length) return false;
      const chave = chaveChunk(cx, cz);
      return fila.some((r) => r.chave === chave);
    },
  };
}
