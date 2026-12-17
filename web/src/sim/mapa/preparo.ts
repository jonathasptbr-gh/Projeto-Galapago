/**
 * PREPARO PURO DA PRÓXIMA JANELA — o trabalho pesado do streaming fora do quadro.
 *
 * O shift síncrono da F6 custava ~0,5–1,5 s porque TUDO era refeito no mesmo
 * quadro: mapa, vegetação, campos da grama (4×4 amostras por célula), semeio e
 * malhas. Aqui está a parte que pode rodar antes da borda — e, no jogo, dentro
 * de um Worker:
 *
 * - `gerarJanela` (mapa 80×80, determinístico);
 * - `gerarVegetacao` com a densidade do jogo (a MESMA lista para colisão,
 *   alvos, superfície, partículas e cena);
 * - a grama dos chunks que a cena ainda não tem (`gramaDosChunks`: campos e
 *   matrizes das três camadas por chunk, 2026-12-03 — antes era a janela
 *   inteira a cada troca).
 *
 * Nada aqui usa DOM, `three` ou `Math.random`: a thread principal recebe
 * buffers e só embrulha em `InstancedMesh`/`BufferGeometry`. O resultado é
 * idêntico ao caminho síncrono (`mundo_chunks` usa as mesmas funções no
 * fallback).
 */

import superficieJson from '../../data/superficie.json';
import { instanciarGrama, type CamposGrama, type LoteGrama } from '../grama_lote';
import type { ParamsEstiloGrama } from '../grama_estilo';
import { ALTURA_NIVEL, NIVEL_CHAO } from '../natureza';
import { CHUNKS_JANELA, TAMANHO_CHUNK } from './campo';
import { buffersDoLote, gramaDosChunks, margemDaGramaNaArea, type GramaChunk } from './grama_chunk';
import { chunkDaMemoria, gerarJanela, type MapaGerado, type MemoriaJanela } from './janela';
import type { MemoChunks } from './regiao';
import type { ChunkMapa } from './chunk';
import {
  laminaDoCampo,
  margemETetoDoCampo,
  vivaDoCampo,
  pesoSoltoDoChunk,
  relevoDoChunkNaJanela,
  type LaminaAgua,
} from './margem_chunk';
import { aplicarEdicoes, crateras, removerArvoresDasCrateras, type EdicaoRelevo } from './edicao_relevo';
import { gerarVegetacao, type VegetacaoMapa } from './vegetacao';
import { buffersDoEstatico, estaticoDaJanela, type EstaticoJanela } from './estatico_janela';
import { alturaChao } from './altura_jogo';
import { aguaFixaEm } from './relevo';
import { obstaculosNaAgua, type ObstaculoAgua } from '../agua_fluidez';
import { colisoresDaFlora, type ColisorMundo } from '../contato';
import { manchaDoPlano, moitasDaBeiraDoChunk, plantasDeAbrigo, sombraDasMoitas, type PlantaChao } from './mancha_contato';
import { formasDeCaidas, type FormaCaida } from '../caidas';
import {
  craterasDoChunk,
  entradaFloraDoChunk,
  floraTipada,
  planejarFlora,
  type FloraTipada,
  type ResumoFlora,
} from '../flora_plano';

/**
 * Densidade de árvores do jogo: a G1 alterou as áreas de floresta e, com a
 * densidade anterior (0,28), a janela da semente 42 subiu a 243 árvores e
 * 1,14 M triângulos de flora. A 0,18 há 152 árvores; com sub-bosque 0,5,
 * são ~747 mil triângulos, abaixo do orçamento de 800 mil para flora.
 * É um subconjunto determinístico por célula, não um corte por janela.
 */
export const DENSIDADE_ARVORES_JOGO = 0.18;

/** Sub-bosque: 0,5 do padrão para manter o orçamento da flora após a G1. */
export const DENSIDADE_SUB_BOSQUE_JOGO = 0.5;

/** Altura do plantio: o piso do nível 1 é 0,4; a grama nasce 2 cm abaixo. */
export const Y_NIVEL_1_JOGO = NIVEL_CHAO * ALTURA_NIVEL;

/**
 * A grama do JOGO numa região: densidade de projeto, sem o teto por janela
 * (decisão do operador, 2026-12-03). A cena em chunks usa `gramaDosChunks`,
 * que passa pela mesma porta (`semTeto`); esta fica para quem semeia uma região
 * já preparada (testes e ferramentas).
 */
export function instanciarGramaDoJogo(
  campos: CamposGrama,
  semente?: number,
  /** R2: com o chão, a grama some na parede íngreme perto da água, como nos chunks. */
  alturaChao?: (x: number, z: number) => number,
): LoteGrama {
  // Com a semente, a grama encolhe pela distância à água (A8b), como nos chunks.
  // R1: e deita na água rasa do gramado (as células já vêm de `celulasComGramaNaAgua`).
  const beira = semente === undefined ? undefined
    : margemDaGramaNaArea(campos.origem[0], campos.origem[1], campos.largura, campos.altura, semente);
  return instanciarGrama(campos, superficieJson, { semTeto: true, alturaChao, pertoDaAgua: beira?.perto, deitarNaAgua: beira?.deitar, crescerNaAgua: beira?.crescer, gastarNaAgua: beira?.gastar });
}

export interface TempoPreparo {
  mapaMs: number;
  vegetacaoMs: number;
  /** Campos + semeio da grama dos chunks pedidos (uma região só). */
  gramaMs: number;
  totalMs: number;
  /** Quantos chunks tiveram a grama preparada. */
  chunks: number;
  /** Relevo + margem d'água dos chunks pedidos (a conta pesada do terreno). */
  relevoMs?: number;
  /** Plano da flora dos chunks pedidos (com o resumo do asset). */
  floraMs?: number;
  /** M-L6: banhado e água fixa da janela (o estático da fase `dados`). */
  estaticoMs?: number;
}

/**
 * Água de um chunk pedido, calculada fora do quadro: a margem
 * (`margemDoCampo`) e a lâmina de lago/rio (`laminaDoCampo`).
 */
export interface MargemChunk {
  cx: number;
  cz: number;
  margem: Float32Array | null;
  /** A8b/R1/R2: margem viva (`CANAIS_VIVA` por vértice, ver `vivaDoCampo`). */
  viva: Float32Array | null;
  /** B6: teto do recuo da linha d'água (`margemETetoDoCampo`); ausente em dados antigos. */
  teto?: Float32Array | null;
  lamina: LaminaAgua | null;
  /**
   * Lote 11: os pesos do relevo do chunk (`ChunkRelevo.pesos`, 33×33 RGBA) que
   * o Worker calculou para a margem: a thread principal não lê a hidrografia
   * para eles (`OTIM.pesosDoWorker`). Ausente em dados antigos.
   */
  pesos?: Uint8Array;
}

/**
 * Flora de um chunk pedido, planejada fora do quadro com as MESMAS entradas da
 * cena (`entradaFloraDoChunk`, `craterasDoChunk`, o chão do relevo do chunk):
 * a thread principal só cria os `InstancedMesh`.
 */
export interface FloraChunk {
  cx: number;
  cz: number;
  flora: FloraTipada;
  /** A5: anéis na água em volta das rochas/troncos da margem. */
  obstaculos: ObstaculoAgua[];
  /** R7: pedras e troncos caídos do chunk como colisores do corpo (m). */
  colisores?: ColisorMundo[];
  /** R6: a forma das árvores caídas do chunk (abrigo, ponte; o obstáculo do R7). */
  caidas: FormaCaida[];
  /** R14: a malha da mancha de contato das plantas baixas do chunk (`sim/mapa/mancha_contato`). */
  mancha?: Float32Array;
  /** R14: os arbustos e as moitas do chunk (abrigo para esconder-se e para a microfauna). */
  abrigos?: PlantaChao[];
  /** R14b: a casca da sombra do sol das moitas da beira do chunk (`sombraDasMoitas`). */
  sombraMoitas?: Float32Array;
}

/**
 * O que a janela seguinte precisa antes de virar cena (2026-12-03, etapa 2):
 * o mapa e a vegetação da janela (a simulação, os alvos e as copas vivem na
 * janela) e a grama SÓ dos chunks que a cena ainda não tem.
 */
export interface DadosJanelaPreparados {
  mapa: MapaGerado;
  vegetacao: VegetacaoMapa;
  gramaChunks: GramaChunk[];
  /**
   * Os chunks do mapa que o Worker gerou (memória de `gerarRegiao`): a cena
   * semeia a memória dela com eles e não gera de novo no quadro. Ausente nos
   * dados montados à mão (testes): a cena gera.
   */
  chunksMapa?: ChunkMapa[];
  /** Margem d'água dos chunks pedidos, na mesma ordem. Ausente: a cena calcula. */
  margens?: MargemChunk[];
  /**
   * Flora detalhada dos chunks pedidos (plano em buffers + anéis na água), na
   * mesma ordem. Ausente (sem o resumo do asset): a cena planeja no quadro.
   */
  floras?: FloraChunk[];
  /**
   * M-L6: o banhado e a água fixa da janela (chão, rios, bolsões), pedidos
   * pelo streaming: a fase `dados` da thread principal só os repassa.
   */
  estatico?: EstaticoJanela;
  ms: TempoPreparo;
}

/** Opções do preparo além dos chunks. */
export interface OpcoesPreparo {
  /** M-L6: calcular também o estático da janela (`estaticoDaJanela`). */
  estatico?: boolean;
  /**
   * M-L6: a grama de cada chunk numa região só dele (a dos chunks refeitos
   * pela cratera na thread principal). Os cartões de chunks plantados juntos
   * numa região não saem iguais aos de cada um sozinho.
   */
  gramaPorChunk?: boolean;
  /**
   * M-L4: a memória do Worker entre pedidos (chunks do mapa e campo de
   * relevo da janela anterior). Os chunks do mapa que saem no preparo são
   * cópias: os guardados nunca atravessam.
   */
  memoria?: MemoriaJanela;
  /**
   * L2.3: os números do estilo do chão (`dados/estilo.json`, os mesmos da
   * cena): a grama de cada chunk sai com o estilo por instância e sem as
   * instâncias que a clareira apaga.
   */
  estiloGrama?: ParamsEstiloGrama;
  /**
   * L4: o mapa (já com os selos do pedido) e a vegetação desta MESMA janela,
   * guardados de um pedido anterior com a mesma origem e os mesmos selos: um
   * pedido só de chunks não gera o mapa de novo. Quem passa garante a chave
   * (origem, semente, número de selos, perfil da flora).
   */
  par?: { mapa: MapaGerado; vegetacao: VegetacaoMapa };
}

/**
 * M-L4: memória das regiões que lê e grava na memória do Worker: um chunk
 * do mapa já gerado (pela janela ou por outro pedido) não é gerado de novo.
 */
class MemoComMemoria extends Map<string, ChunkMapa> {
  constructor(private readonly memoria: MemoriaJanela) {
    super();
  }
  override get(chave: string): ChunkMapa | undefined {
    let c = super.get(chave);
    if (!c) {
      const [cx, cz] = chave.split(',').map(Number);
      c = chunkDaMemoria(this.memoria, cx, cz);
      super.set(chave, c);
    }
    return c;
  }
}

function copiaDoChunk(c: ChunkMapa): ChunkMapa {
  return {
    cx: c.cx,
    cz: c.cz,
    h: c.h.slice(),
    nivel: c.nivel.slice(),
    bioma: c.bioma.slice(),
    pesos: c.pesos.slice(),
    haloH: c.haloH.slice(),
    haloNivel: c.haloNivel.slice(),
    haloBioma: c.haloBioma.slice(),
  };
}

/** Os 25 chunks da janela de canto `(origemX, origemZ)`, em ordem z, x. */
export function chunksDaJanela(origemX: number, origemZ: number): Array<[number, number]> {
  const out: Array<[number, number]> = [];
  const cx0 = Math.floor(origemX / TAMANHO_CHUNK);
  const cz0 = Math.floor(origemZ / TAMANHO_CHUNK);
  for (let cz = 0; cz < CHUNKS_JANELA; cz++) {
    for (let cx = 0; cx < CHUNKS_JANELA; cx++) out.push([cx0 + cx, cz0 + cz]);
  }
  return out;
}

/**
 * Tudo o que uma janela precisa antes de virar cena (puro e determinístico).
 * `chunks`: de quais chunks preparar a grama (padrão: os 25 da janela).
 */
export function prepararJanela(
  origemX: number,
  origemZ: number,
  semente: number,
  chunks: ReadonlyArray<readonly [number, number]> = chunksDaJanela(origemX, origemZ),
  edicoes: readonly EdicaoRelevo[] = [],
  perfilFlora?: 'f1',
  /** Nomes e triângulos das malhas da flora (o asset fica na thread principal). */
  resumoFlora?: ResumoFlora,
  opcoes: OpcoesPreparo = {}
): DadosJanelaPreparados {
  const t0 = performance.now();
  const memoria = opcoes.memoria && opcoes.memoria.semente === semente ? opcoes.memoria : undefined;
  const memo: MemoChunks = memoria ? new MemoComMemoria(memoria) : new Map();
  const par = opcoes.par && opcoes.par.mapa.origem[0] === origemX && opcoes.par.mapa.origem[1] === origemZ
    && opcoes.par.mapa.semente === semente ? opcoes.par : undefined;
  const mapa = par ? par.mapa : gerarJanela(origemX, origemZ, semente, memoria);
  // T6: cratera/aterro entram no campo antes da grama, que planta na altura dele.
  if (mapa.relevo && !par) {
    aplicarEdicoes(mapa.relevo, edicoes);
    mapa.edicoesGrama = edicoes.length;
  }
  const tMapa = performance.now();
  let vegetacao: VegetacaoMapa;
  if (par) {
    vegetacao = par.vegetacao;
  } else {
    vegetacao = gerarVegetacao(mapa, semente, {
      densidade: DENSIDADE_ARVORES_JOGO,
      semTufos: true,
      ...(perfilFlora ? { perfilFlora } : {}),
    });
    // B2 (2026-12-14): árvore no fundo de cratera não existe, como no caminho
    // síncrono (`gerarVegetacaoDaJanela`); sem isto ela voltava na `Mundo`.
    removerArvoresDasCrateras(vegetacao, crateras(edicoes));
  }
  const tVegetacao = performance.now();
  const gramaChunks = opcoes.gramaPorChunk
    ? chunks.map((c) => gramaDosChunks([c], semente, memo, mapa.relevo, opcoes.estiloGrama)[0])
    : gramaDosChunks(chunks, semente, memo, mapa.relevo, opcoes.estiloGrama);
  const tGrama = performance.now();
  // Relevo e margem d'água de cada chunk pedido: a mesma chamada da cena
  // (`relevoDoChunkNaJanela`, com o mapa já editado), então a margem bate com a
  // que a thread principal calcularia.
  const floras: FloraChunk[] = [];
  let floraMs = 0;
  const margens: MargemChunk[] = chunks.map(([cx, cz]) => {
    const { regiao, relevo } = relevoDoChunkNaJanela(cx, cz, mapa, memo, edicoes);
    if (resumoFlora) {
      // A flora do chunk: a mesma chamada da etapa "flora" de `criarChunk`.
      const tf = performance.now();
      const plano = planejarFlora(regiao, entradaFloraDoChunk(cx, cz, TAMANHO_CHUNK, vegetacao).vegetacao, resumoFlora, {
        densidadeSubBosque: DENSIDADE_SUB_BOSQUE_JOGO,
        alturaChao: (x, z) => alturaChao(relevo.campo, x, z, semente),
        crateras: craterasDoChunk(cx, cz, TAMANHO_CHUNK, edicoes),
      });
      // R14b: as moitas da beira (cartões da grama): mancha, abrigo e sombra do sol.
      const chao = (x: number, z: number): number => alturaChao(relevo.campo, x, z, semente);
      const moitas = moitasDaBeiraDoChunk(cx, cz, semente);
      const sombraMoitas = sombraDasMoitas(moitas, chao);
      floras.push({
        cx,
        cz,
        flora: floraTipada(plano),
        obstaculos: obstaculosNaAgua(plano.itens, (x, z) => aguaFixaEm(x, z, semente)),
        colisores: colisoresDaFlora(plano.itens),
        caidas: formasDeCaidas(plano.itens),
        ...comMancha(manchaDoPlano(plano.itens, chao, moitas)),
        abrigos: [...plantasDeAbrigo(plano.itens), ...moitas],
        ...(sombraMoitas ? { sombraMoitas } : {}),
      });
      floraMs += performance.now() - tf;
    }
    const mt = margemETetoDoCampo(relevo);
    const margem = mt?.margem ?? null;
    return {
      cx,
      cz,
      margem,
      teto: mt?.teto ?? null,
      viva: vivaDoCampo(relevo, margem),
      lamina: laminaDoCampo(relevo, pesoSoltoDoChunk(edicoes, cx, cz)),
      pesos: relevo.pesos,
    };
  });
  const tRelevo = performance.now();
  // M-L6: o estático da fase `dados` (no campo já com os selos do pedido).
  const estatico = opcoes.estatico ? estaticoDaJanela(mapa, {}, vegetacao) : undefined;
  const tEstatico = performance.now();
  return {
    mapa,
    vegetacao,
    gramaChunks,
    chunksMapa: memoria ? [...memo.values()].map(copiaDoChunk) : [...memo.values()],
    margens,
    ...(resumoFlora ? { floras } : {}),
    ...(estatico ? { estatico } : {}),
    ms: {
      mapaMs: Number((tMapa - t0).toFixed(1)),
      vegetacaoMs: Number((tVegetacao - tMapa).toFixed(1)),
      gramaMs: Number((tGrama - tVegetacao).toFixed(1)),
      totalMs: Number((tGrama - t0).toFixed(1)),
      chunks: gramaChunks.length,
      relevoMs: Number((tRelevo - tGrama - floraMs).toFixed(1)),
      floraMs: Number(floraMs.toFixed(1)),
      ...(estatico ? { estaticoMs: Number((tEstatico - tRelevo).toFixed(1)) } : {}),
    },
  };
}

/**
 * L4: quantos pares (mapa, vegetação) o Worker guarda. A fila por chunk pede,
 * em ordem, os dados de W1, os de W2 sozinhos, os chunks de W1 e os de W2:
 * com um par só, cada pedido gerava de novo o mapa do anterior.
 */
export const TETO_PARES_WORKER = 3;

/** L4: a chave do par guardado: semente, origem, número de selos e perfil da flora. */
export function chaveDoPar(semente: number, origemX: number, origemZ: number, selos: number, perfilFlora?: string): string {
  return `${semente}:${origemX},${origemZ}:${selos}:${perfilFlora ?? ''}`;
}

/** L4: os pares guardados por chave, até o teto; sai o usado há mais tempo (LRU). */
export class ParesGuardados<P> {
  private readonly pares = new Map<string, P>();
  constructor(readonly teto = TETO_PARES_WORKER) {}

  get tamanho(): number {
    return this.pares.size;
  }

  /** O par da chave (e ele passa a ser o mais recente). */
  pegar(chave: string): P | undefined {
    const p = this.pares.get(chave);
    if (p !== undefined) {
      this.pares.delete(chave);
      this.pares.set(chave, p);
    }
    return p;
  }

  guardar(chave: string, p: P): void {
    this.pares.delete(chave);
    this.pares.set(chave, p);
    while (this.pares.size > this.teto) {
      const velho = this.pares.keys().next().value;
      if (velho === undefined) break;
      this.pares.delete(velho);
    }
  }
}

/** R14: a mancha do chunk só quando há (o campo fica fora sem planta baixa). */
function comMancha(m: Float32Array | undefined): { mancha?: Float32Array } {
  return m ? { mancha: m } : {};
}

/** Buffers que podem atravessar o Worker sem cópia (transferables). */
export function buffersDePreparo(
  dados: DadosJanelaPreparados,
  /**
   * L4: o Worker guarda o mapa para o pedido seguinte da mesma janela: os
   * buffers dele são copiados na mensagem, não transferidos (transferir os
   * soltaria do lado de quem guarda).
   */
  manterMapa = false
): ArrayBuffer[] {
  const out: ArrayBuffer[] = manterMapa ? [] : [dados.mapa.pesos.buffer as ArrayBuffer];
  if (dados.mapa.relevo && !manterMapa) out.push(dados.mapa.relevo.base.buffer as ArrayBuffer);
  if (dados.estatico) out.push(...buffersDoEstatico(dados.estatico));
  out.push(...buffersDosChunks(dados));
  // Um buffer só pode aparecer uma vez na lista de transferência.
  return [...new Set(out)];
}

/** Os buffers do que é por chunk (grama, margem, lâmina, flora, mapa do chunk). */
export function buffersDosChunks(dados: Pick<DadosJanelaPreparados, 'gramaChunks' | 'margens' | 'floras' | 'chunksMapa'>): ArrayBuffer[] {
  const out: ArrayBuffer[] = [];
  for (const g of dados.gramaChunks) out.push(...buffersDoLote(g.lote));
  for (const m of dados.margens ?? []) {
    if (m.margem) out.push(m.margem.buffer as ArrayBuffer);
    if (m.viva) out.push(m.viva.buffer as ArrayBuffer);
    if (m.teto) out.push(m.teto.buffer as ArrayBuffer);
    if (m.pesos) out.push(m.pesos.buffer as ArrayBuffer);
    const l = m.lamina;
    if (l) for (const a of [l.pos, l.comNivel, l.mistura, l.alfa, l.prof, l.fluxo, l.turvo, l.anel, l.indices]) out.push(a.buffer as ArrayBuffer);
  }
  for (const f of dados.floras ?? []) {
    out.push(f.flora.matrizes.buffer as ArrayBuffer, f.flora.cores.buffer as ArrayBuffer, f.flora.curvas.buffer as ArrayBuffer, f.flora.frutos.buffer as ArrayBuffer);
    if (f.mancha) out.push(f.mancha.buffer as ArrayBuffer);
    if (f.sombraMoitas) out.push(f.sombraMoitas.buffer as ArrayBuffer);
  }
  for (const c of dados.chunksMapa ?? []) {
    for (const a of [c.h, c.nivel, c.bioma, c.pesos, c.haloH, c.haloNivel, c.haloBioma]) {
      out.push(a.buffer as ArrayBuffer);
    }
  }
  // Um buffer só pode aparecer uma vez na lista de transferência.
  return [...new Set(out)];
}
