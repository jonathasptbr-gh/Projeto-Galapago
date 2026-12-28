/**
 * CENA DO MUNDO EM CHUNKS — a janela procedural no jogo de verdade.
 *
 * É o caminho único do jogo: a cena exportada do Godot (`cena.json`, em
 * `?mundo=antigo`) foi removida em 2026-12-02 por decisão do operador. Aqui a
 * janela de 80×80 células vira a cena rica do jogo:
 *
 * - terreno contínuo por chunk (T2 do relevo: malha de altura, sem degrau,
 *   fronteiras orgânicas por peso), com o MESMO material do
 *   `chao_view` (detalhe, splat de superfície, tinta da estação e sombra de
 *   nuvem);
 * - casca de relevo (`relevo_view`), grama volumétrica (`grama_view`), mata
 *   (`world_gen.construirMata`) e o mar por chunk, colorido pela
 *   profundidade sobre o relevo contínuo (`terreno_relevo_view`);
 * - lobo (`world_gen.carregarLobo`), luz/sol, vento e nuvens — os sistemas que
 *   o `main` já atualiza por quadro.
 *
 * O que esta camada NÃO faz: clima, HUD, gestos, partículas e superfície são
 * do `main`/`sim`. Ela só entrega um `World` compatível e sabe se reconstruir
 * quando a janela anda, sem recriar o lobo, a luz, o vento ou as nuvens.
 *
 * Coordenadas: a cena é montada em UNIDADES DE MUNDO (`mapa.origem` + local).
 * O corpo, a `Mundo` e o traço continuam em px LOCAIS; o `main` faz a soma. Com
 * isso, quando a janela anda, o ponto de mundo de cada coisa não muda e a
 * câmera não precisa pular: só as posições locais são rebaseadas.
 */

import * as THREE from 'three';
import { artePlana } from './arte_plana';
import type { World } from './world';
import {
  carregarLobo,
  construirMata,
  type MataGerada,
} from './world_gen';
import { receberFormas } from './sim/mapa/formacoes_montanha';
import { pintarRochas } from './rocha_montanha_view';
import {
  comBiomasRelevo,
  geometriaAguaInterior,
  geometriaDaLamina,
  vivaDoChunk,
  malhaTerrenoRelevo,
  terrenoAosPoucos,
  margemDoChunk,
  semearMargemDoChunk,
  tetoDoChunk,
  PALETA_AGUA_INTERIOR,
} from './terreno_relevo_view';
import { ceder } from './ceder';
import { criarChao, type Chao } from './chao_view';
import { configurarEstiloAgua, copiarFundoAgua, ligarSplatAgua, materialAguaRasa } from './agua_relevo_view';
import { andar, type AosPoucos } from './sim/aos_poucos';
import { lerVolume } from './sim/relevo';
import { velocidadeCorrenteza } from './sim/agua_fluidez';
import {
  criarSistemaGrama,
  type CamadasGrama,
  type Grama,
  type MalhasGrama,
  type SistemaGrama,
} from './grama_view';
import { criarMaterialRelevo, criarRelevo, type Relevo } from './relevo_view';
import { criarFolhagem, type UniformesFolhagem } from './folhagem_view';
import { criarOclusao, type UniformesOclusao } from './oclusao_view';
import { criarNuvens, comSombraDeNuvens, type NuvensUniforms } from './nuvens';
import {
  carregarFloraDetalhada,
  carregarFloraF1,
  criarSistemaFlora,
  entradaFloraDoChunk,
  vegetacaoEmVolta,
  resumoDaFlora,
  type CenaFlora,
  type FloraAsset,
  type ResumoFlora,
  type SistemaFlora,
} from './flora_detalhada';
import type { FloraTipada, TipoFlora } from './sim/flora_plano';
import { Agua } from './sim/agua';
import { refazerBolsoes } from './sim/chuva_agua';
import {
  aguaEstaticaDaJanela,
  alturaVisivel,
  aplicarAguaEstatica,
  banhadoDaJanela,
  praiaNoPonto,
  cfgSuperficieDaJanela,
  copasDaSuperficie,
  copasDoChao,
  copasParaParticulas,
  selosDoCampo,
  type EstaticoJanela,
  friezaDaJanela,
} from './sim/mapa/estatico_janela';
import type { ObstaculoAgua } from './sim/agua_fluidez';
import { CONTATO_DADOS, colisoresDasArvores, colisoresDe, type ColisorMundo } from './sim/contato';
import { PASSO_SOMBRA_MOITA, type PlantaChao } from './sim/mapa/mancha_contato';
import { malhaSombraMoitas } from './mancha_contato_view';
import type { FormaCaida } from './sim/caidas';
import { Superficie, type CopaCenario } from './sim/superficie';
import {
  ALTURA_JANELA,
  LARGURA_JANELA,
  TAMANHO_CHUNK,
} from './sim/mapa/campo';
import { inicioDoMundo } from './sim/mapa/inicio';
import type { MapaGerado } from './sim/mapa/janela';
import { gerarVegetacao, type VegetacaoMapa } from './sim/mapa/vegetacao';
import {
  DENSIDADE_ARVORES_JOGO,
  DENSIDADE_SUB_BOSQUE_JOGO,
  chunksDaJanela,
  floraDoChunkAosPoucos,
  type DadosJanelaPreparados,
  type FloraChunk,
  type MargemChunk,
} from './sim/mapa/preparo';
import { quedasDoChunk } from './sim/mapa/traco_queda';
import { gramaDosChunks, gramaDosChunksAosPoucos, type GramaChunk } from './sim/mapa/grama_chunk';
import { type MemoChunks } from './sim/mapa/regiao';
import type { ChunkMapa } from './sim/mapa/chunk';
import type { DadosChunks } from './prefetch_worker';
import { pesoSoltoDoChunk, regiaoDoChunk, relevoDoChunkComRegiao } from './sim/mapa/margem_chunk';
import type { ChunkRelevo } from './sim/mapa/relevo_chunk';
import {
  celulasDoSelo,
  crateras,
  edicoesTocamChunk,
  selosAlcancamChunk,
  trechoSolto,
  fundoDeCratera,
  removerArvoresDasCrateras,
  type CampoEditavel,
  type EdicaoRelevo,
  contribuicao,
} from './sim/mapa/edicao_relevo';
import { aguaFixaEm } from './sim/mapa/relevo';
import {
  alturaChao,
  chaoMedioDaCelula,
} from './sim/mapa/altura_jogo';
import { mascaraGrama } from './sim/vegetacao';
import type { LoteGrama } from './sim/grama_lote';
import { Mundo, SUPERFICIE, type ObjetoMapa, type Terrenos } from './sim/mundo';
import type { Vec2, Vec2i } from './sim/vec';
import type { Arvore } from './sim/natureza';
import { clamp } from './sim/rng';
import folhagemJson from '../../dados/folhagem.json';
import superficieJson from '../../dados/superficie.json';
import camera3dJson from '../../dados/camera3d.json';
import estiloJson from '../../dados/estilo.json';
import { lerEstilo } from './estilo';
import { configurarEstiloChao } from './estilo_chao';
import { congelarFixo, fecharRamo } from './matrizes_fixas';
import { GradeDoChao, adiantarMedida } from './sombra_altura';
import { subidaCheia, subirDaFila } from './subida_adiantada';
import { adiantarCaixa } from './recorte_chunks';
import { adiantarRecorteFlora } from './recorte_flora';
import { adiantarRecorteGrama } from './recorte_grama';
import { podeFazerSombra } from './sombra_chao';
import type { ChaoDaSombra } from './sombra_tela';
import { chaveDoBloco, criarBlocosDaSombra, type GerenteBlocosSombra } from './sombra_blocos';
import { invalidarSombra } from './sombra_cache';
import { adiantarRamo, dividirEmRamos } from './percurso_cena';
import { criarEsmaecer, marcarEsmaecivel } from './sombra_esmaecer';
import { compilarFaltantes, registrarAquecimento } from './aquecer_programas';
import { MONTANHA } from './sim/mapa/montanha';
import { celulasComCapimDaSerra } from './sim/mapa/serra';
import { MEDIUMP_CHAO, comMediumpNoFragmento } from './fragmento_mediump';
import { criarEstiloCriatura } from './criatura_estilo';

/**
 * A vegetação do jogo: a MESMA lista para colisão, alvos, superfície,
 * partículas e cena (`main` e esta camada chamam esta função, não
 * `gerarVegetacao` direto). A redução é só de probabilidade de árvore; a mata
 * reduzida é subconjunto determinístico da padrão.
 */
export function gerarVegetacaoDaJanela(mapa: MapaGerado): VegetacaoMapa {
  const vegetacao = gerarVegetacao(mapa, mapa.semente, { densidade: DENSIDADE_ARVORES_JOGO });
  // T6: árvore no fundo de uma cratera do jogador não existe (nem colide).
  removerArvoresDasCrateras(vegetacao, (mapa.relevo as CampoEditavel | undefined)?.crateras ?? []);
  return vegetacao;
}

/**
 * Resumo do asset da flora que a cena usa (nomes das malhas e triângulos):
 * a thread principal manda UMA vez ao Worker, que então planeja a flora dos
 * chunks novos. `null` até o asset carregar (ou sem asset: mata simples).
 */
let resumoFloraCena: ResumoFlora | null = null;
export function resumoFloraAtual(): ResumoFlora | null {
  return resumoFloraCena;
}
/** B62: o asset inteiro da flora da cena (com os vértices), para quem mede a malha desenhada; `null` como o resumo. */
let assetFloraCena: FloraAsset | null = null;
export function assetFloraAtual(): FloraAsset | null {
  return assetFloraCena;
}

/** Chunks por lado da janela da cena (a mesma 5×5 da simulação). */
const CHUNKS_JANELA_CENA = LARGURA_JANELA / TAMANHO_CHUNK;
/**
 * Chunks além da janela que continuam guardados depois de sair dela (fora da
 * tela): voltar até 1 chunk atrás não remonta nada (2026-12-03).
 */
export const RETENCAO_CHUNKS = 1;

/**
 * Etapas da montagem de um chunk (`criarChunk`): região e relevo do chunk,
 * margem da água, malha do terreno e casca do relevo (L7: cada par em dois
 * jobs), lâmina d'água, flora, plantio, malhas da grama, medidas da sombra e, DS23, cortes e subida à GPU. O progresso da janela conta por elas.
 */
const JOBS_POR_CHUNK = 12;
/** DS23: o job que manda os buffers à GPU (`subida_adiantada`). */
const JOB_SUBIDA = 11;
/** B115: o job do plantio, que a cena adianta quando o Worker atrasa (`plantarAntes`). */
const JOB_PLANTIO = 7;
/** B115: até onde (u) do chunk o plantio lê o chão, com folga. */
const LE_EM_VOLTA = 32;
/** DS23: quanto dura (ms) cada passo do job que adianta os cortes. */
const PASSO_CORTES_MS = 1;
/** DS23: e de cada passo da malha do terreno, do plantio e das malhas da grama. */
const PASSO_MALHAS_MS = 1.5;
const agoraDoPasso = (): number => performance.now();
/** A luz a pino: o declive do chão se mede uma vez e vale para qualquer sol. */
const A_PRUMO = new THREE.Vector3(0, -1, 0);

/**
 * L7: estimativa (ms) de cada job da montagem, média móvel do que ele levou
 * nos últimos chunks (`passoChunks`).
 */
const ESTIMATIVA_JOB: number[] = [];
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

/**
 * Medidor opcional de cada job da montagem de chunk (índice em `NOMES_JOBS`, ms, chunk,
 * se tinha os dados do Worker): a simulação de corrida (`bench/corrida_cpu`)
 * o liga para achar o job que estoura o orçamento. `null` no jogo.
 */
export type MedidorJobs = (job: number, ms: number, cx: number, cz: number, comDados: boolean) => void;
let medidorJobs: MedidorJobs | null = null;
/** @soTeste o bench da corrida (`bench/corrida_cpu`) mede com ele cada job da montagem. */
export function definirMedidorJobs(m: MedidorJobs | null): void {
  medidorJobs = m;
}

// --- conversões puras -------------------------------------------------------

/** Canto de mundo da janela que abriga o selo de início, em múltiplos de 16. */
export function origemDoSelo(semente: number): [number, number] {
  const [x, z] = inicioDoMundo(semente);
  return [
    Math.floor((x - LARGURA_JANELA / 2) / TAMANHO_CHUNK) * TAMANHO_CHUNK,
    Math.floor((z - ALTURA_JANELA / 2) / TAMANHO_CHUNK) * TAMANHO_CHUNK,
  ];
}

/**
 * Altura VISÍVEL do chão num ponto de mundo (T2): o relevo contínuo da janela
 * (o mesmo da malha), ou o mar onde o chão está submerso. Fora do campo da
 * janela, calculada na hora. É o que o lobo e as partículas usam.
 */
export function alturaDoPonto(mapa: MapaGerado, x: number, z: number): number {
  // A regra mora na simulação (M-L8: o Worker usa a mesma nas copas).
  return alturaVisivel(mapa, x, z);
}

/** O chão de verdade no ponto, mesmo sob a água (leito do rio/lago). */
export function alturaDoLeito(mapa: MapaGerado, x: number, z: number): number {
  return alturaChao(mapa.relevo, x, z, mapa.semente);
}

/** Copas para as partículas: a regra mora na simulação (M-L8). */
export { copasDoChao, copasParaParticulas };

/**
 * Árvores da janela no formato do construtor de cena (`natureza.Arvore`).
 * O nível vai na árvore porque a janela pode ter árvores na MARGEM de 2
 * células, fora da `Mundo`; consultar a grade local ali daria altura errada.
 */
export function arvoresDaCena(vegetacao: VegetacaoMapa): Arvore[] {
  return vegetacao.arvores.map((a) => {
    // T1: o porte (`sim/mapa/porte`) multiplica a altura; a largura cresce um
    // pouco mais (o `world_gen` já multiplica o raio pela escala).
    const porte = a.porte ?? 1;
    const escala = (0.78 + 0.44 * clamp((a.altura - 0.8) / 0.7, 0, 1.4)) * porte;
    const largura = (0.9 + 0.2 * clamp((a.raio - 0.55) / 0.4, 0, 1.4)) * ((a.largura ?? 1) / porte);
    return {
      x: a.x,
      z: a.z,
      yaw: a.giro,
      escala,
      especie: a.especie,
      altura: 1,
      largura,
      inclinacao: 0,
      direcao: 0,
      tom: a.tom,
      matiz: (a.tom - 1) * 0.5,
    };
  });
}

/**
 * T6, janela viva: uma cratera nova tira as árvores do fundo dela da lista de
 * vegetação (a cena e a janela usam a mesma) e da colisão da `Mundo`. As
 * janelas geradas depois já nascem sem elas (`gerarVegetacaoDaJanela`).
 * `edicoes` é a lista inteira, com a cratera nova: o chunk refeito conta o
 * rebaixo somado, e duas rasas no mesmo lugar também abrem fundo.
 */
export function limparCrateraDaJanela(
  mapa: MapaGerado,
  vegetacao: VegetacaoMapa,
  mundo: Mundo | null,
  edicoes: readonly EdicaoRelevo[],
): number {
  const crs = crateras(edicoes);
  const saem = vegetacao.arvores.filter((a) => fundoDeCratera(crs, a.x, a.z));
  if (!saem.length) return 0;
  removerArvoresDasCrateras(vegetacao, crs);
  mundo?.removerArvores(saem.map((a) => ({ x: Math.floor(a.x - mapa.origem[0]), y: Math.floor(a.z - mapa.origem[1]) })));
  return saem.length;
}

/** B72: o selo mexe no chão de alguma árvore da lista (as copas dela são refeitas com a altura nova)? */
export function seloMoveArvore(vegetacao: { arvores: readonly { x: number; z: number }[] }, selo: EdicaoRelevo): boolean {
  return vegetacao.arvores.some((a) => contribuicao(selo, a.x, a.z) !== 0);
}

/**
 * Objetos da `Mundo` (colisão) a partir da vegetação: tronco bloqueia a célula.
 * A célula é a local da janela; árvore na margem fica de fora.
 */
export function objetosDaVegetacao(
  origem: [number, number],
  vegetacao: VegetacaoMapa,
  largura = LARGURA_JANELA,
  altura = ALTURA_JANELA,
): ObjetoMapa[] {
  const out: ObjetoMapa[] = [];
  const vistos = new Set<string>();
  for (const a of vegetacao.arvores) {
    const cx = Math.floor(a.x - origem[0]);
    const cz = Math.floor(a.z - origem[1]);
    if (cx < 0 || cz < 0 || cx >= largura || cz >= altura) continue;
    const chave = `${cx},${cz}`;
    if (vistos.has(chave)) continue;
    vistos.add(chave);
    out.push({ tipo: 'arvore', celula: [cx, cz] });
  }
  return out;
}

/** Alvos (traváveis/POIs) da janela: árvores + selo/clareiras/ninhos. */
export function alvosDaJanela(
  origem: [number, number],
  vegetacao: VegetacaoMapa,
  largura = LARGURA_JANELA,
  altura = ALTURA_JANELA,
): ObjetoMapa[] {
  const out = objetosDaVegetacao(origem, vegetacao, largura, altura);
  for (const p of vegetacao.pois) {
    const cx = Math.floor(p.x - origem[0]);
    const cz = Math.floor(p.z - origem[1]);
    if (cx < 0 || cz < 0 || cx >= largura || cz >= altura) continue;
    out.push({ tipo: p.tipo, celula: [cx, cz] });
  }
  return out;
}

/**
 * Legenda do mundo procedural: rio e lago (`~`) são ANDÁVEIS — a criatura
 * entra na água, mais devagar quanto mais funda (`fatorVau`), e nada onde não
 * dá pé (operador, 2026-12-04). Os mapas de teste antigos (com o vau `v`)
 * seguem com a legenda original.
 */
export function legendaDoMundo(terrenos: Terrenos): Terrenos {
  const agua = terrenos['~'];
  return agua ? { ...terrenos, '~': { ...agua, andavel: true } } : terrenos;
}

/** `Mundo` da janela com os troncos da vegetação já bloqueando. */
export function mundoDaJanela(
  mapa: MapaGerado,
  terrenos: Terrenos,
  vegetacao: VegetacaoMapa,
): Mundo {
  const mundo = Mundo.criar(
    {
      ...mapa,
      objetos: objetosDaVegetacao(mapa.origem, vegetacao, mapa.largura, mapa.altura),
    },
    legendaDoMundo(terrenos),
  );
  // R7: o tronco de cada árvore é um colisor fino (o contato novo do corpo).
  const origem = { x: mapa.origem[0], y: mapa.origem[1] };
  colisoresDe(mundo).definir('arvores', colisoresDasArvores(
    vegetacao.arvores.filter((a) => {
      const cx = Math.floor(a.x - origem.x), cz = Math.floor(a.z - origem.y);
      return cx >= 0 && cz >= 0 && cx < mapa.largura && cz < mapa.altura;
    }),
    origem, mundo.celulaPx, CONTATO_DADOS.raio_arvore_m,
  ));
  return mundo;
}

/** Andável e em SECO: onde a criatura e o adversário podem nascer. */
function andavelSeco(mundo: Mundo, c: Vec2i): boolean {
  return mundo.dentro(c) && mundo.andavel(c, SUPERFICIE) && mundo.celulas[c.y]?.[c.x] !== '~';
}

/** Anel de células a partir de uma origem, em ordem determinística. */
function* anel(centro: Vec2i, raio: number): Generator<Vec2i> {
  for (let dz = -raio; dz <= raio; dz++) {
    for (let dx = -raio; dx <= raio; dx++) {
      if (Math.max(Math.abs(dx), Math.abs(dz)) !== raio) continue;
      yield { x: centro.x + dx, y: centro.y + dz };
    }
  }
}

/** Acha a célula andável (e seca) mais próxima de `alvo` (varre anéis). */
export function celulaAndavelPerto(
  mundo: Mundo,
  alvo: Vec2i,
  raioMax = 40,
): Vec2i {
  if (andavelSeco(mundo, alvo)) return alvo;
  for (let raio = 1; raio <= raioMax; raio++) {
    for (const c of anel(alvo, raio)) {
      if (andavelSeco(mundo, c)) return c;
    }
  }
  return alvo;
}

/**
 * Maior região andável conectada da janela (4-vizinhos com caminho livre):
 * rios e lagos repartem a janela em margens, e o início não deve nascer numa
 * nesga entre dois braços d'água. Devolve a máscara da região.
 */
function maiorRegiaoAndavel(mundo: Mundo, largura: number, altura: number): Uint8Array | null {
  const rotulo = new Int32Array(largura * altura).fill(-1);
  let melhor = -1, tamanhoMelhor = 0, proximo = 0;
  const fila: number[] = [];
  for (let inicio = 0; inicio < largura * altura; inicio++) {
    if (rotulo[inicio] >= 0) continue;
    const ix = inicio % largura, iz = (inicio - ix) / largura;
    if (!mundo.andavel({ x: ix, y: iz }, SUPERFICIE)) continue;
    const id = proximo++;
    rotulo[inicio] = id;
    fila.length = 0;
    fila.push(inicio);
    for (let h = 0; h < fila.length; h++) {
      const x = fila[h] % largura, z = (fila[h] - x) / largura;
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = x + dx, nz = z + dz;
        if (nx < 0 || nz < 0 || nx >= largura || nz >= altura) continue;
        const j = nz * largura + nx;
        if (rotulo[j] >= 0 || !mundo.andavel({ x: nx, y: nz }, SUPERFICIE)) continue;
        if (!mundo.caminhoLivre({ x: x * 32 + 16, y: z * 32 + 16 }, { x: nx * 32 + 16, y: nz * 32 + 16 }, SUPERFICIE)) continue;
        rotulo[j] = id;
        fila.push(j);
      }
    }
    if (fila.length > tamanhoMelhor) {
      tamanhoMelhor = fila.length;
      melhor = id;
    }
  }
  if (melhor < 0) return null;
  const mascara = new Uint8Array(largura * altura);
  for (let i = 0; i < mascara.length; i++) if (rotulo[i] === melhor) mascara[i] = 1;
  return mascara;
}

/**
 * Célula de início: o selo mundial, se caiu nesta janela; senão a célula da
 * maior margem andável mais perto do `inicio` local da janela. Sempre andável.
 */
export function celulaInicial(mapa: MapaGerado, mundo: Mundo, semente: number): Vec2i {
  const [sx, sz] = inicioDoMundo(semente);
  const lx = sx - mapa.origem[0];
  const lz = sz - mapa.origem[1];
  if (lx >= 0 && lx < mapa.largura && lz >= 0 && lz < mapa.altura) {
    return celulaAndavelPerto(mundo, { x: lx, y: lz });
  }
  const base = { x: mapa.inicio[0], y: mapa.inicio[1] };
  const regiao = maiorRegiaoAndavel(mundo, mapa.largura, mapa.altura);
  if (!regiao) return celulaAndavelPerto(mundo, base);
  let escolha = base, menor = Infinity;
  for (let i = 0; i < regiao.length; i++) {
    if (!regiao[i]) continue;
    const x = i % mapa.largura, z = (i - x) / mapa.largura;
    if (!andavelSeco(mundo, { x, y: z })) continue;
    const d = (x - base.x) ** 2 + (z - base.y) ** 2;
    if (d < menor) {
      menor = d;
      escolha = { x, y: z };
    }
  }
  return escolha;
}

/** Superfície do chão da janela (splat de neve/umidade/pegada e copas). */
export function superficieDaJanela(mapa: MapaGerado, vegetacao: VegetacaoMapa, estatico?: EstaticoJanela): Superficie {
  // L4: exposição, lama e piso do Worker, se ele viu os mesmos selos (a
  // cratera tira árvores, e com elas a copa): o construtor só os recebe.
  const pronto = estatico?.superficie && estatico.superficie.selos === selosDoCampo(mapa)
    ? estatico.superficie
    : null;
  // Copas e banhado vão também no caminho rápido: se o construtor recusar o
  // estático (chave ou tamanho), ele faz a conta inteira com eles. Só são
  // calculados nesse caso (getters lidos pelo construtor, uma conta cada).
  let copas: CopaCenario[] | null = null;
  let banhado: ReturnType<typeof banhadoDaJanela> | undefined;
  let banhadoFeito = false;
  return new Superficie(cfgSuperficieDaJanela(mapa), {
    largura: mapa.largura,
    altura: mapa.altura,
    celulas: mapa.celulas,
    get copas(): CopaCenario[] {
      return (copas ??= copasDaSuperficie(vegetacao));
    },
    // M-L6: o banhado do Worker (não depende dos selos), ou a conta aqui.
    get banhado() {
      if (!banhadoFeito) {
        banhado = estatico ? estatico.banhado : banhadoDaJanela(mapa);
        banhadoFeito = true;
      }
      return banhado;
    },
    praia: (x, z) => praiaNoPonto(x, z, mapa.semente),
    deOutrosSelos: estatico?.superficie,
    get frieza() {
      return friezaDaJanela(mapa);
    },
  }, pronto);
}

/**
 * Campo de água da janela (rio, lago, chuva e emissão do corpo).
 *
 * O rio/lago fixo vira água comum nas zonas editáveis; o restante funciona
 * como fronteira. O campo guarda níveis e vazão da simulação, e as duas malhas
 * compartilham a mesma faixa visual sem alterar a hidráulica.
 */
export function campoAguaDaJanela(mapa: MapaGerado, cfg: unknown = {}, estatico?: EstaticoJanela): Agua {
  const agua = new Agua(mapa.largura, mapa.altura, cfg);
  // Chão médio, rio/lago fixo (A5: velocidade de Manning; A7e: interiores
  // sobem na cheia) e bolsões da A7d: as contas moram em
  // `sim/mapa/estatico_janela`. M-L6: o Worker já as fez; vale se o campo tem
  // os mesmos selos de quando ele mediu o chão, senão refaz aqui.
  const est = estatico && estatico.agua.selos === selosDoCampo(mapa) ? estatico.agua : aguaEstaticaDaJanela(mapa, cfg);
  aplicarAguaEstatica(agua, est);
  // Rio interativo: o trecho em volta de cada selo é água comum da grade.
  soltarTrechos(agua, mapa, (mapa.relevo as CampoEditavel | undefined)?.selos ?? []);
  return agua;
}

/** Fundura (u) que uma célula fixa precisa ter para ser fonte do trecho solto. */
const FONTE_MIN = 0.03;

/** O rio do MAPA numa célula `~`: nível, rumo e velocidade (não mudam com os selos) e a fundura sobre o chão de agora. */
interface RioDaCelula { nivel: number; dir: { x: number; y: number }; vel: number; prof: number }

/**
 * RIO INTERATIVO (2026-12-04): as células fixas (`~`) a até `raioSoltura` de
 * um selo viram água comum da grade, com a profundidade que tinham; as fixas
 * vizinhas delas viram fronteira que alimenta e sorve (o rio de fora continua
 * entrando e saindo).
 *
 * O trecho que ficaria sem nenhuma fixa de montante com água é o começo do rio:
 * solto inteiro, ele seca. A célula mais alta dele segue fixa, no nível do rio,
 * e alimenta o resto. Só em água que corre: a lagoa solta não tem de onde encher.
 *
 * Função de TODOS os selos do campo e do rio do mapa: a cratera ao vivo, a
 * janela nova e o save chegam ao mesmo trecho e às mesmas fontes, em qualquer
 * ordem de crateras. Devolve quantas células soltou.
 */
export function soltarTrechos(agua: Agua, mapa: MapaGerado, selos: readonly EdicaoRelevo[]): number {
  if (!selos.length) return 0;
  const L = mapa.largura, [ox, oz] = mapa.origem;
  const ehAgua = (x: number, z: number): boolean => mapa.celulas[z]?.[x] === '~';
  const cavadas = new Set(selos.flatMap((e) => celulasDoSelo(e))
    .filter(([x, z]) => x >= ox && x < ox + L && z >= oz && z < oz + mapa.altura).map(([x, z]) => (z - oz) * L + x - ox));
  const chaoDe = (i: number): number =>
    cavadas.has(i) && mapa.relevo ? chaoMedioDaCelula(mapa.relevo, ox + (i % L), oz + Math.floor(i / L)) : agua.chao[i];
  const rios = new Map<number, RioDaCelula>();
  const rio = (i: number): RioDaCelula => {
    let r = rios.get(i);
    if (!r) {
      const a = aguaFixaEm(ox + (i % L) + 0.5, oz + Math.floor(i / L) + 0.5, mapa.semente);
      r = a
        ? { nivel: a.nivel, dir: a.direcao, vel: velocidadeCorrenteza(a.declive, a.tipo), prof: a.nivel - chaoDe(i) }
        : { nivel: -Infinity, dir: { x: 0, y: 1 }, vel: 0, prof: 0 };
      rios.set(i, r);
    }
    return r;
  };
  const solto = new Set<number>();
  for (let z = 0; z < mapa.altura; z++) for (let x = 0; x < L; x++) {
    if (ehAgua(x, z) && trechoSolto(selos, ox + x + 0.5, oz + z + 0.5)) solto.add(z * L + x);
  }
  // A fixa sem água não dá nem passa água.
  const molhada = (x: number, z: number): boolean => ehAgua(x, z) && (solto.has(z * L + x) || rio(z * L + x).prof >= FONTE_MIN);
  // As vizinhas de onde a água passa: pelos lados e, no riacho estreito em
  // diagonal, pela quina (a célula seguinte dele só encosta por ela).
  const vizinhas = (i: number): Array<{ j: number; quina: boolean }> => {
    const x = i % L, z = (i - x) / L, v: Array<{ j: number; quina: boolean }> = [];
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
      if ((!dx && !dz) || !molhada(x + dx, z + dz)) continue;
      const quina = dx !== 0 && dz !== 0;
      if (!quina || (!molhada(x + dx, z) && !molhada(x, z + dz))) v.push({ j: (z + dz) * L + x + dx, quina });
    }
    return v;
  };
  // As nascentes, trecho a trecho.
  const nascentes: number[] = [], visto = new Set<number>();
  for (const i0 of solto) {
    if (visto.has(i0)) continue;
    visto.add(i0);
    const fila = [i0];
    let fonteAlta = -Infinity, alta = -1;
    for (let k = 0; k < fila.length; k++) {
      const i = fila[k], r = rio(i);
      if (r.vel > 0 && r.prof >= FONTE_MIN && (alta < 0 || r.nivel > rio(alta).nivel)) alta = i;
      for (const { j } of vizinhas(i)) {
        if (!solto.has(j)) {
          if (rio(j).nivel >= r.nivel - 1e-4) fonteAlta = Math.max(fonteAlta, rio(j).nivel);
        } else if (!visto.has(j)) {
          visto.add(j);
          fila.push(j);
        }
      }
    }
    // A fixa mais baixa que o topo do trecho está rio abaixo: não o enche.
    if (alta >= 0 && fonteAlta < rio(alta).nivel - FONTE_MIN) nascentes.push(alta);
  }
  let n = 0;
  const cel = (i: number): Vec2i => ({ x: i % L, y: Math.floor(i / L) });
  for (const i of solto) if (!nascentes.includes(i) && agua.soltar(cel(i))) n++;
  for (const i of nascentes) {
    // Um selo anterior pode tê-la soltado, ou este ter cavado o chão dela.
    const r = rio(i);
    if (!agua.rios.has(i) || agua.chao[i] !== Math.fround(chaoDe(i))) {
      agua.soltar(cel(i));
      agua.alterarChao(cel(i), chaoDe(i));
    }
    // No trecho solto o rastro e o desenho leem VAZÃO (velocidade × fundura), como na grade.
    agua.rio(cel(i), r.prof, r.dir, r.vel * r.prof, true);
  }
  // Fronteira: só a fixa de MONTANTE (ou do mesmo nível, como o lago) alimenta;
  // a de jusante só sorve. Assim um aterro no leito corta a água abaixo dele.
  for (const i of solto) {
    if (agua.rios.has(i)) continue;
    for (const { j, quina } of vizinhas(i)) {
      if (agua.rios.has(j) && rio(j).nivel >= rio(i).nivel - 1e-4) agua.alimentar(cel(j));
      if (quina) agua.ligarQuina(cel(i), cel(j));
    }
  }
  return n;
}

/**
 * T6: depois que um selo entrou no campo da janela, o chão da água de grade nas
 * células que ele alcança passa a ser o novo chão médio, e a água dali volta a
 * escorrer (a cratera junta, o aterro represa). O rio/lago fixo a até
 * `raioSoltura` do selo vira água comum antes (rio interativo), então a
 * cratera ao lado do rio enche e o aterro no leito represa. Devolve quantas
 * células de chão mudaram.
 */
export function aguaSobreSelo(agua: Agua, mapa: MapaGerado, selo: EdicaoRelevo): number {
  const relevo = mapa.relevo;
  if (!relevo) return 0;
  // Rio interativo: o trecho em volta do selo solta antes, para o chão novo
  // valer também sob a água que era fixa.
  soltarTrechos(agua, mapa, (relevo as CampoEditavel).selos ?? [selo]);
  let n = 0;
  const mudadas: Vec2i[] = [];
  for (const [wx, wz] of celulasDoSelo(selo)) {
    const c: Vec2i = { x: wx - mapa.origem[0], y: wz - mapa.origem[1] };
    if (!agua.dentro(c) || agua.rios.has(agua.indice(c))) continue;
    const antes = agua.chao[agua.indice(c)];
    agua.alterarChao(c, chaoMedioDaCelula(relevo, wx, wz));
    if (agua.chao[agua.indice(c)] !== antes) n++;
    mudadas.push(c);
  }
  refazerBolsoes(agua, { x: mapa.origem[0], y: mapa.origem[1] }, mapa.semente, mudadas, (x, z) => mapa.celulas[z]?.[x] === '~');
  return n;
}

// --- cena -------------------------------------------------------------------

/**
 * Tempo de cada etapa da reconstrução da janela, em ms (`performance.now`).
 * É o breakdown que o `main` publica no `GALAPAGO_JANELA`: sem ele o total do
 * headless esconde qual camada engasga (o WebGL de software infla o upload e o
 * descarte de GPU, não a semeadura pura).
 */
export interface MedicaoJanela {
  /** Chunks que esta janela montou (os outros já estavam guardados). */
  chunksNovos?: number;
  terrenoMs: number;
  relevoMs: number;
  floraMs: number;
  gramaMs: number;
  marMs: number;
  totalMs: number;
  /** Triângulos do terreno gerado (orçamento). */
  triangulosTerreno: number;
  triangulosGrama: number;
}

/** Os dados puros de uma janela, já calculados (Worker ou fallback síncrono). */
export interface DadosConteudo {
  vegetacao: VegetacaoMapa;
  /**
   * Grama já preparada dos chunks que a cena não tinha (etapa 2, 2026-12-03).
   * Chunk sem lote aqui e fora do cache tem a grama calculada na hora.
   */
  gramaChunks: GramaChunk[];
  /** Chunks do mapa já gerados pelo Worker: semeiam a memória da janela. */
  chunksMapa?: readonly ChunkMapa[];
  /**
   * Margem d'água dos chunks pedidos, calculada pelo Worker. Só é usada se
   * nenhum selo novo apareceu depois do pedido (o relevo é o mesmo); senão o
   * chunk calcula a dele, como antes.
   */
  margens?: readonly MargemChunk[];
  /** Flora dos chunks pedidos, planejada pelo Worker (mesma regra de validade da água). */
  floras?: readonly FloraChunk[];
}

/**
 * UM CHUNK DA CENA (etapa 2, 2026-12-03): terreno + casca, flora e grama
 * de 16×16 células, montado UMA vez e guardado enquanto estiver perto.
 */
export interface ChunkCena {
  readonly chave: string;
  readonly cx: number;
  readonly cz: number;
  /** Grupo do chunk: só entra na cena (`chunks`) quando a janela dele vale. */
  readonly grupo: THREE.Group;
  /** Quantas janelas (a atual e as em preparo) usam este chunk. */
  usos: number;
  readonly pronto: boolean;
  /**
   * L4: o chunk tem os dados do Worker (nasceu com o lote da grama ou os
   * recebeu em `receberDados`). Sem eles, a fila por chunk não o monta: só o
   * último recurso (`montarChunkJa`), que calcula tudo no quadro.
   */
  readonly temDados: boolean;
  /** L4: algum job já rodou (os dados não mudam mais). */
  readonly iniciado: boolean;
  /** B115: o lote da grama está feito (do Worker ou daqui). */
  readonly plantado: boolean;
  /** B115: planta a grama antes dos outros jobs, até o relógio passar de `fim`; o que o Worker mandar no meio ainda vale. Devolve `plantado`. */
  plantar(fim: number): boolean;
  /** L7: o índice do próximo job (0 até `JOBS_POR_CHUNK`). */
  readonly proximoJob: number;
  readonly medicao: {
    terrenoMs: number;
    relevoMs: number;
    floraMs: number;
    gramaMs: number;
    /** Mar do chunk (T2: o mar é por chunk, só onde há chão submerso). */
    marMs: number;
    triangulosTerreno: number;
    triangulosGrama: number;
  };
  readonly grama: MalhasGrama | null;
  readonly relevo: Relevo | null;
  readonly flora: CenaFlora | null;
  /** A5: rochas e troncos caídos da flora deste chunk que tocam a água fixa. */
  readonly obstaculosAgua: readonly ObstaculoAgua[];
  /** R7: pedras e troncos caídos deste chunk como colisores do corpo (m). */
  readonly colisoresCorpo: readonly ColisorMundo[];
  /** R6: as árvores caídas deste chunk (`sim/caidas`). */
  readonly caidas: readonly FormaCaida[];
  /** R14: os arbustos e as moitas deste chunk (abrigo). */
  readonly abrigos: readonly PlantaChao[];
  /** Um job da montagem (terreno, flora, grama). `true` = pronto. */
  passoJob(): boolean;
  /** DS23: o próximo job é a subida, e a GPU já levou o que cabe neste quadro. */
  esperaQuadro(): boolean;
  /** Etapas do descarte, independentes e idempotentes (como as da janela). */
  passosDescarte(): Array<() => void>;
  /**
   * M-L6: dados do Worker que chegaram depois da criação (chunk refeito por
   * uma cratera). Só valem antes do primeiro job; `baseSelos` é quantos selos
   * o Worker viu.
   */
  receberDados(d: DadosDoChunk): boolean;
  /**
   * L4: um selo depois dos dados do Worker alcança o chunk e nenhum job rodou:
   * solta os dados (o chunk volta a "sem dados" e a fila pede de novo ao
   * Worker, em vez de calcular margem, lâmina e flora no quadro). Devolve se
   * soltou.
   */
  soltarDadosVelhos(): boolean;
}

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
export const ESPERA_REFEITO_MS = 8000;

/** M-L6: o que o Worker prepara de um chunk refeito. */
export interface DadosDoChunk {
  lote: LoteGrama | null;
  agua?: MargemChunk;
  flora?: FloraChunk;
  baseSelos: number;
}

/**
 * UMA JANELA MONTADA (ou em montagem), destacada da cena.
 *
 * `passo` avança o preparo em pequenas etapas (um chunk de terreno, a flora, a
 * grama...), para a pré-construção não travar um quadro. `grupo` só entra na
 * cena quando `aplicar` é chamado; até lá nada é desenhado.
 */
export interface ConteudoJanela {
  readonly grupo: THREE.Group;
  readonly mapa: MapaGerado;
  readonly mundo: Mundo;
  readonly vegetacao: VegetacaoMapa;
  /** Os 25 chunks da janela (compartilhados com o cache e outras janelas). */
  readonly chunks: readonly ChunkCena[];
  readonly grama: Grama;
  readonly flora: CenaFlora | null;
  readonly relevo: Relevo | null;
  readonly medicao: MedicaoJanela;
  readonly pronto: boolean;
  /** 0..1, para o relatório da pré-construção. */
  readonly progresso: number;
  /** Avança até o orçamento (ms) ou até acabar. `Infinity` monta tudo. */
  passo(orcamentoMs: number): boolean;
  /**
   * L4: os trabalhos DA JANELA (máscara da grama, mata simples) feitos. Os
   * chunks a fila por chunk consulta na cena (`chunkMontado`).
   */
  readonly janelaPronta: boolean;
  /** L4: roda o próximo trabalho da janela (não os dos chunks); devolve `janelaPronta`. */
  passoJanela(): boolean;
  /**
   * Etapas do descarte, na ordem: terreno (geometria), flora, mata (grupo e
   * objetos) e grama (malhas + máscara). O mar é dos chunks (T2).
   *
   * Cada etapa é INDEPENDENTE — não depende de o grupo estar no pai; `aplicar`
   * e `descartarConteudo` já tiraram — e IDEMPOTENTE: soltar o que já foi solto
   * não estraga nada. É o que deixa a fila executá-las uma por vez, em quadros
   * diferentes, em vez de soltar uma janela inteira por quadro.
   */
  passosDescarte(): Array<() => void>;
  /** Devolve o uso dos chunks (idempotente); o cache solta os que ficaram longe. */
  liberar(): void;
  /**
   * Tira da cena (se ainda estiver) e executa TODAS as etapas agora. É o atalho
   * síncrono (boot/erro e teste); o caminho normal do jogo enfileira
   * `passosDescarte` e fatia pelo orçamento.
   */
  dispose(): void;
}

/**
 * Uma janela na fila de descarte: as etapas que faltam e onde elas pararam.
 */
export interface JanelaEmDescarte {
  passos: Array<() => void>;
  /** Índice da PRÓXIMA etapa a executar. */
  proximo: number;
}

/** O que uma passada da fila de descarte fez. */
export interface DescarteFeito {
  /** Janelas que terminaram de ser soltas nesta passada. */
  janelas: number;
  /** Etapas executadas nesta passada. */
  etapas: number;
}

/**
 * DESCARTA FATIADO (2026-11-30): solta as janelas antigas em ETAPAS.
 *
 * Antes a fila era uma janela por vez e `processarDescarte` executava no mínimo
 * uma janela inteira por quadro, mesmo estourando o orçamento — então logo
 * depois de cada shift havia outro engasgo, com terreno, flora, grama e mar
 * (GPU e textura) caindo todos no mesmo quadro.
 *
 * Executa etapas enquanto houver fila e o orçamento permitir; se o orçamento já
 * estourou, executa UMA etapa e para: progresso garantido, mas pequeno. Com
 * orçamento 0 cada chamada solta exatamente uma etapa — é o caso do teste.
 * `agora` é injetável para o teste medir o orçamento sem relógio real.
 */
export function executarDescarte(
  fila: JanelaEmDescarte[],
  orcamentoMs: number,
  agora: () => number = () => performance.now()
): DescarteFeito {
  const t0 = agora();
  let janelas = 0;
  let etapas = 0;
  while (fila.length) {
    if (etapas > 0 && agora() - t0 >= orcamentoMs) break;
    const janela = fila[0];
    if (janela.proximo >= janela.passos.length) {
      // Janela sem etapas (ou já terminada): sai da fila sem gastar orçamento.
      fila.shift();
      janelas++;
      continue;
    }
    const passo = janela.passos[janela.proximo];
    janela.proximo++;
    etapas++;
    passo();
    if (janela.proximo >= janela.passos.length) {
      fila.shift();
      janelas++;
    }
  }
  return { janelas, etapas };
}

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

export interface CenaJanela extends World {
  readonly origem: [number, number];
  /**
   * Altura VISÍVEL do chão num ponto de MUNDO (T2): o relevo contínuo da janela
   * atual (a mesma malha desenhada) ou o mar, onde o chão está submerso.
   */
  alturaChao(x: number, z: number): number;
  readonly vegetacao: VegetacaoMapa;
  /** Chunks guardados pela cena (na tela ou retidos por perto). */
  readonly chunksGuardados: number;
  /** Chunks da janela de canto `(origemX, origemZ)` que a cena ainda não tem. */
  chunksFaltando(origemX: number, origemZ: number): Array<[number, number]>;
  /** Flora detalhada da janela (null quando o asset não veio e caiu na F6). */
  readonly flora: CenaFlora | null;
  /** A5: rochas e troncos caídos tocando a água nos chunks da janela atual. */
  obstaculosAgua(): ObstaculoAgua[];
  /** R7: pedras e troncos caídos (colisores do corpo, m) nos chunks da janela atual. */
  colisoresCorpo(): readonly ColisorMundo[];
  /** R6: as árvores caídas nos chunks da janela atual (abrigo, ponte, obstáculo do R7). */
  caidas(): FormaCaida[];
  /** R14: os arbustos e as moitas nos chunks da janela atual (abrigo para esconder-se e para a microfauna). */
  abrigosPlantas(): readonly PlantaChao[];
  /** Breakdown da última reconstrução (null antes da primeira). */
  readonly ultimaMedicao: MedicaoJanela | null;
  /** Janela que está na cena agora (para a pré-construção comparar). */
  readonly conteudoAtual: ConteudoJanela | null;
  /** Reconstrói terreno/vegetação/grama/mar para uma janela nova (síncrono). */
  atualizar(mapa: MapaGerado, mundo: Mundo, vegetacao?: VegetacaoMapa): VegetacaoMapa;
  /**
   * Monta uma janela DESTACADA, em etapas. O chamador avança com `passo` nos
   * quadros seguintes e troca com `aplicar` quando a hora chegar.
   */
  preparar(mapa: MapaGerado, mundo: Mundo, dados: DadosConteudo): ConteudoJanela;
  /** Troca a janela da cena pela preparada (a antiga é descartada depois). */
  aplicar(prep: ConteudoJanela): void;
  /** Enfileira o descarte de um conteúdo que NÃO entrou na cena (previsão furada). */
  descartarConteudo(prep: ConteudoJanela): void;
  /**
   * Solta as etapas pendentes das janelas antigas fora do quadro do shift, até o
   * orçamento. Devolve quantas janelas terminou de soltar.
   */
  processarDescarte(orcamentoMs?: number): number;
  /** Marca a janela que a cena está desenhando (o `main` já moveu a `Mundo`). */
  readonly grupoConteudo: THREE.Group;
  /** Uma instância degenerada de cada material da flora na cena, até a função devolvida rodar: a troca do MODO compila com ela o que a janela não tem. */
  porFloraDeAquecer(): () => void;
  /** L3.2: o grupo cujos filhos são os chunks na cena (`recorte_chunks`). */
  readonly grupoChunks: THREE.Group;
  /**
   * T6: põe na fila os chunks guardados da lista para montar de novo sobre o
   * campo (já editado) da janela atual. M-L9: a montagem e a troca acontecem
   * em `processarRefeitos`, nos quadros seguintes. Devolve quantos entraram.
   */
  refazerChunks(
    chunks: ReadonlyArray<readonly [number, number]>,
    /** B13: janelas em preparo (campo já com o selo) para os chunks fora da atual. */
    outras?: ReadonlyArray<{ mapa: MapaGerado; vegetacao: VegetacaoMapa }>
  ): number;
  /**
   * M-L9: monta os chunks refeitos até o orçamento (pelo menos um job) e troca
   * na cena os que ficaram prontos. Devolve quantos trocou.
   */
  processarRefeitos(orcamentoMs?: number): number;
  /**
   * M-L6: liga o pedido dos chunks refeitos ao Worker (o coordenador do
   * streaming). Sem isto, a cena calcula tudo na thread principal.
   */
  ligarPreparoDeChunks(pedir: PreparoDeChunks | null): void;
  /** Chunks refeitos ainda montando (a cena mostra o velho). */
  readonly refeitosPendentes: number;
  /** O chunk `(cx, cz)` está na fila de refeitos? */
  refeitoPendente(cx: number, cz: number): boolean;
  /**
   * L3.1: caixas de mundo das malhas de chão na cena (`sombra_tela` limita o
   * rastro da sombra ao chão sob a vista). Refeitas só quando o chão muda.
   */
  chaoDaSombra(): ChaoDaSombra;
  /** L3.1: o chão mudou fora dos pontos que a cena já vê (rebase): refazer as caixas. */
  marcarChaoDaSombra(): void;
  /** L3.3: a sombra da flora por bloco de 2×2 chunks (`sombra_blocos`). */
  readonly blocosSombra: GerenteBlocosSombra;
  // --- L4: montagem por chunk (a fila do `coordenador_fila`) ---------------
  /**
   * Garante o chunk no cache: cria (com `fonte`, a janela cujo campo o cobre)
   * ou, se já existe e nenhum job rodou, entrega os dados do Worker. Devolve
   * `true` se os dados foram aceitos (sem dados: `false`).
   */
  garantirChunk(cx: number, cz: number, fonte: FonteChunk, dados?: DadosDoChunk): boolean;
  /** O chunk está no cache e montado. */
  chunkMontado(cx: number, cz: number): boolean;
  /** O chunk está no cache com os dados do Worker (ou já montando/montado). */
  chunkTemDados(cx: number, cz: number): boolean;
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
  /** B115: o plantio do chunk lê algo que um Worker ainda faz (`esperaPlantio`)? */
  plantioEspera(cx: number, cz: number): boolean;
  /** Último recurso: monta o chunk inteiro agora (calcula o que faltar no quadro). */
  montarChunkJa(cx: number, cz: number, fonte: FonteChunk): void;
  /**
   * Lote 8: o job mais lento do último `passoChunks`/`montarChunkJa` (o
   * mesmo objeto, reescrito a cada chamada: nada alocado).
   */
  readonly picoPasso?: PicoPasso;
  /** Chunks do mapa que o Worker gerou: entram na memória da cena (com teto). */
  guardarMapa(chunks: readonly ChunkMapa[]): void;
  /** Chunks que `despejar` não solta (janelas em preparo, dados pedidos). */
  protegerChunks(chaves: ReadonlySet<string>): void;
  /**
   * Um selo novo alcança o chunk guardado que tem dados do Worker e ainda não
   * começou: os dados voltam a faltar (`ChunkCena.soltarDadosVelhos`).
   */
  soltarDadosVelhos(cx: number, cz: number): boolean;
}

/** L4: a janela cujo campo e vegetação um chunk usa para nascer. */
export interface FonteChunk {
  mapa: MapaGerado;
  vegetacao: VegetacaoMapa;
}

/** L4: teto da memória dos chunks do mapa da cena (entre `preparar`s). */
export const TETO_MEMO_CENA = 160;

/** L4: memória de chunks do mapa com teto (sai o mais antigo). */
class MemoComTeto extends Map<string, ChunkMapa> {
  teto = Infinity;
  override set(chave: string, valor: ChunkMapa): this {
    super.set(chave, valor);
    while (this.size > this.teto) {
      const primeiro = this.keys().next().value;
      if (primeiro === undefined) break;
      this.delete(primeiro);
    }
    return this;
  }
}

export function descartarObjetos(raiz: THREE.Object3D): void {
  raiz.traverse((o) => {
    const malha = o as THREE.Mesh;
    if (!malha.isMesh) return;
    // B20: a `InstancedMesh` (mata simples) solta `instanceMatrix` e
    // `instanceColor` só no `dispose` dela; sem isto sobravam para o GC.
    if ((malha as THREE.InstancedMesh).isInstancedMesh) (malha as THREE.InstancedMesh).dispose();
    malha.geometry?.dispose();
    const materiais = Array.isArray(malha.material) ? malha.material : [malha.material];
    for (const mat of materiais) {
      if (!mat) continue;
      // Texturas próprias de material (o carpete da grama tem a dele) não
      // morrem com `material.dispose`; sem isto cada shift deixaria uma na GPU.
      const comMapas = mat as unknown as Record<string, THREE.Texture | null | undefined>;
      for (const chave of ['map', 'alphaMap', 'normalMap', 'emissiveMap', 'roughnessMap', 'metalnessMap']) {
        const tex = comMapas[chave];
        if (tex && typeof tex.dispose === 'function') tex.dispose();
      }
      mat.dispose();
    }
  });
}

/** Quantos triângulos as malhas instanciadas de um grupo desenham. */
function triangulosDoGrupo(grupo: THREE.Object3D): number {
  let total = 0;
  grupo.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh || !m.geometry?.index) return;
    // A gêmea do pré-passe (L2.2, `…:pre`) repete os triângulos do cartão.
    if (m.name.endsWith(':pre')) return;
    total += (m.geometry.index.count / 3) * ((m as THREE.InstancedMesh).count ?? 1);
  });
  return total;
}

export interface OpcoesCenaJanela {
  /** Início em px LOCAIS da janela (posição inicial do lobo). */
  inicio: Vec2;
  /**
   * T6: os selos de cratera/aterro feitos até agora, lidos na hora (a lista
   * cresce). O chunk montado fora do campo da janela os soma ao próprio campo;
   * a grama que veio de um preparo anterior a um selo que a alcança é refeita.
   */
  edicoes?: () => readonly EdicaoRelevo[];
  /** A vegetação da janela, se o `main` já a gerou (a cena não gera de novo). */
  vegetacao?: VegetacaoMapa;
  /**
   * M-L3 (2026-12-14): os dados do boot preparados pelo Worker (grama,
   * relevo, margem, lâmina e flora dos 25 chunks). Recebe o resumo do asset
   * da flora assim que ele carrega; `null` (sem Worker, ou ele falhou): a cena
   * calcula tudo na thread principal, como antes.
   */
  preparo?: (resumo: ResumoFlora | null) => Promise<DadosJanelaPreparados | null>;
  /** B115: algo que o plantio neste retângulo lê ainda vem de um Worker, e fazê-lo aqui para o jogo por segundos? O plantio adiantado espera. */
  esperaPlantio?: (x0: number, z0: number, x1: number, z1: number) => boolean;
}

/**
 * O asset da flora que a cena usa (F1 somada ao congelado, ou só o congelado),
 * memorizado: o boot pede cedo, para o resumo ir ao Worker antes da cena.
 */
export async function carregarFloraDaCena(): Promise<FloraAsset | null> {
  return (await carregarFloraF1()) ?? await carregarFloraDetalhada();
}

/**
 * Lote 8: a geometria compartilhada de cada malha da
 * flora (o tronco do asset, a versão do estilo e a copa T3, ~15 mil vértices
 * com a cor em texto) nasce na PRIMEIRA vez que a malha aparece num chunk —
 * dentro do job `flora` da montagem. No Node isso leva 2–7 ms por malha
 * (bench `geometria_fria`); no aparelho, ~3×, e o chunk que entra numa mata
 * nova traz duas ou três espécies de uma vez: o `prep_passo` de 53–65 ms.
 * Aqui, no boot, um plano sintético com um grupo vazio por malha passa pelo
 * mesmo `montarPreparada` e é solto em seguida: as geometrias ficam no cache
 * do sistema (iguais às que o job faria) e nenhuma instância sobra. A copa
 * T3 que ainda não chegou é vestida pelo sistema quando chega (também no boot).
 */
export function aquecerGeometriasFlora(sistema: SistemaFlora, asset: FloraAsset): number {
  const nomes = Object.keys(asset.meshes).sort();
  const vazio = new Float32Array(0);
  const grupos = nomes.map((malha) => ({
    malha,
    tipo: (malha.startsWith('Folhas_') ? 'copa' : /^Troncos_(?!caidos)/.test(malha) ? 'tronco' : 'rocha') as TipoFlora,
    sombra: true,
    inicio: 0,
    quantidade: 0,
  }));
  const cena = sistema.montarPreparada({
    grupos,
    matrizes: vazio,
    cores: vazio,
    curvas: vazio,
    frutos: vazio,
    arvores: 0,
    subBosque: 0,
    contagens: {} as FloraTipada['contagens'],
    malhas: nomes,
    triangulos: 0,
  });
  cena.descartar();
  return nomes.length;
}

/** Fatia da montagem do boot com os dados do Worker, por tarefa (ms). */
const FATIA_BOOT_MS = 24;

/**
 * Monta a cena da janela. O lobo nasce no `inicio`; o `main` o move por quadro
 * com `syncViews`, então a posição aqui é só o ponto de partida (e o `foot`).
 */
export async function construirCenaJanela(
  scene: THREE.Scene,
  mapa: MapaGerado,
  mundo: Mundo,
  opcoes: OpcoesCenaJanela
): Promise<CenaJanela> {
  scene.background = new THREE.Color('#9fd3e6');

  const hemi = new THREE.HemisphereLight(0xb8dcc8, 0x3a2a1a, 1.25);
  scene.add(hemi);

  const sun = new THREE.DirectionalLight(0xfff0cf, 2.2);
  sun.castShadow = true;
  sun.shadow.mapSize.set(4096, 4096);
  sun.shadow.camera.left = -34;
  sun.shadow.camera.right = 34;
  sun.shadow.camera.top = 46;
  sun.shadow.camera.bottom = -46;
  sun.shadow.camera.near = 1;
  sun.shadow.camera.far = 180;
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.04;
  sun.shadow.radius = 2;
  scene.add(sun);
  scene.add(sun.target);

  const wind = {
    time: { value: 0 },
    dir: { value: new THREE.Vector2(1, 0.18).normalize() },
    force: { value: 0.38 },
  };

  const nuvens: NuvensUniforms = criarNuvens();
  const grupo = new THREE.Group();
  grupo.name = 'mundo_chunks';
  congelarFixo(grupo);
  scene.add(grupo);
  const conteudo = new THREE.Group();
  conteudo.name = 'janela_conteudo';
  congelarFixo(conteudo);
  grupo.add(conteudo);

  // O chão é UM material para todas as janelas: o `chao_view` é um patch de
  // shader com os uniforms vivos (splat sobe, origem/tamanho mudam) e recriar
  // o material a cada shift recompilaria o programa sem necessidade.
  const chaoMat = new THREE.MeshLambertMaterial();
  chaoMat.name = 'chao';
  comSombraDeNuvens(chaoMat, nuvens);
  const chao: Chao = criarChao(chaoMat, superficieJson, nuvens);
  // T2: a cor de base do chão sai dos 4 pesos de material por vértice, com a
  // borda orgânica no fragmento (o patch entra DEPOIS do `chao_view`).
  comBiomasRelevo(chaoMat);
  // AC5: mediump no fragmento do chão, por último na cadeia.
  comMediumpNoFragmento(chaoMat, MEDIUMP_CHAO);
  artePlana.com(chaoMat);
  // Um sistema de grama para a cena inteira: materiais/geometrias/textura
  // compartilhados entre a janela atual e a preparada (o shift seguinte não
  // recompila programa nem reenvia textura).
  const sistemaGrama: SistemaGrama = criarSistemaGrama(chao.uniforms, superficieJson, nuvens);
  scene.add(sistemaGrama.folhasNoAr);
  // E5: números do chão e da grama pintados.
  const estiloCena = lerEstilo(estiloJson);
  const estiloChao = estiloCena.chao;
  configurarEstiloChao(chao.uniforms, estiloChao);
  // E6: água e sombra das nuvens (tinta azul-acinzentada, não preta).
  configurarEstiloAgua(estiloCena.agua);
  // A7c: a lâmina com contorno sobe junto com a casca de lama do chão.
  const volume = lerVolume((superficieJson as { visual?: { volume?: unknown } }).visual?.volume);
  ligarSplatAgua(chao.uniforms, volume.lama_altura, volume.neve_borda);
  nuvens.uNuvemTinta.value.set(estiloCena.ceu.nuvemSombra);
  sistemaGrama.configurarEstilo(estiloChao);
  // Recursos de cena compartilhados por TODAS as janelas: mudam só os buffers
  // de instância (flora/grama) e a textura do mar. Sem isto cada shift
  // criava material novo e o programa era recompilado na troca.
  const materialRelevo = criarMaterialRelevo(chao.uniforms, superficieJson, nuvens);
  const atualizarCasca = materialRelevo.userData.atualizarCasca as ((t: Uint8Array) => void) | undefined;
  // A8c: chunk com beira d'água tem lama de beira na casca mesmo sem neve nem
  // chuva: material próprio, que a otimização do splat não esconde.
  const materialRelevoBeira = criarMaterialRelevo(chao.uniforms, superficieJson, nuvens);
  if (atualizarCasca) chao.aoSubirSplat(atualizarCasca);
  // Lagos e afluentes: o material das poças em modo contorno (água A1: linha
  // d'água pela distância à margem, espuma fina, transparência pela profundidade).
  const matAguaInterior = materialAguaRasa(PALETA_AGUA_INTERIOR, { fixa: true });
  const folhagem: UniformesFolhagem = criarFolhagem(folhagemJson);
  const oclusao: UniformesOclusao = criarOclusao(camera3dJson);

  // FLORA DETALHADA: asset separado de ~2,3 MB (árvores da oficina F0),
  // buscado UMA vez (o `cena.json` de 8 MB de onde ele saiu foi removido com o
  // mundo antigo em 2026-12-02; o `flora.json` é agora o asset-fonte).
  // Sem o asset — rede fora, arquivo faltando — o `montar` cai na mata
  // simples da F6; o jogo não quebra.
  // F1 (oficial): soma as árvores novas ao asset congelado; se faltar, fica o de
  // antes (a árvore F1 cai na espécie-base, nunca some).
  const assetFlora = await carregarFloraDaCena();
  const sistemaFlora: SistemaFlora | null = assetFlora
    ? criarSistemaFlora({
        asset: assetFlora,
        wind,
        folhagem,
        oclusao,
        chao: chao.uniforms,
        // L13: a passada do animal abre a taboa, a samambaia e o sub-bosque
        // com os MESMOS uniformes da grama (o `main` os enche a cada quadro).
        passagem: {
          uPassagem: sistemaGrama.uniforms.uPassagem as { value: Float32Array },
          uPassagemCaixa: sistemaGrama.uniforms.uPassagemCaixa as { value: Float32Array },
          uPassagemGrupos: sistemaGrama.uniforms.uPassagemGrupos as { value: Float32Array },
          uRajadas: sistemaGrama.uniforms.uRajadas as { value: Float32Array },
          uBrisas: sistemaGrama.uniforms.uBrisas as { value: Float32Array },
          uVentoBase: sistemaGrama.uniforms.uVentoBase as { value: number },
          uSopro: sistemaGrama.uniforms.uSopro as { value: Float32Array },
        },
      })
    : null;
  assetFloraCena = assetFlora;
  resumoFloraCena = assetFlora ? resumoDaFlora(assetFlora) : null;

  // O vento da grama é o MESMO objeto do vento das árvores, ligado UMA vez no
  // sistema (antes de qualquer programa compilar): todo chunk o herda.
  sistemaGrama.uniforms.uVentoTime = wind.time;
  sistemaGrama.uniforms.uVentoDir = wind.dir;

  let origem: [number, number] = [mapa.origem[0], mapa.origem[1]];
  let vegetacao: VegetacaoMapa = opcoes.vegetacao ?? gerarVegetacaoDaJanela(mapa);
  let conteudoAtual: ConteudoJanela | null = null;
  /** N1: os obstáculos achatados da janela e as listas dos chunks de onde vieram. */
  const memoObstaculos = { chunks: null as readonly ChunkCena[] | null, listas: [] as (readonly ObstaculoAgua[])[], lista: [] as ObstaculoAgua[] };
  const memoColisores = { chunks: null as readonly ChunkCena[] | null, listas: [] as (readonly ColisorMundo[])[], lista: [] as ColisorMundo[] };
  const memoAbrigos = { chunks: null as readonly ChunkCena[] | null, listas: [] as (readonly PlantaChao[])[], lista: [] as PlantaChao[] };
  const memoCaidas = { chunks: null as readonly ChunkCena[] | null, listas: [] as (readonly FormaCaida[])[], lista: [] as FormaCaida[] };
  let ultimaMedicao: MedicaoJanela | null = null;
  let floraLogada = false;
  const filaDescarte: JanelaEmDescarte[] = [];
  /** M-L9: chunks refeitos por selos, montando nos quadros seguintes ao tiro. */
  const filaRefeitos: ChunkRefeito[] = [];
  /** Cada chamada de `refazerChunks` (um tiro) é um lote: os chunks dele trocam juntos. */
  let loteRefeitos = 0;
  /** M-L6: quem pede ao Worker os dados dos chunks refeitos. */
  let preparoDeChunks: PreparoDeChunks | null = null;

  // --- CACHE DE CHUNKS (etapa 2, 2026-12-03) --------------------------------
  //
  // Antes cada troca de janela remontava os 25 chunks — terreno, flora,
  // grama — para andar 16 células. Agora cada chunk é montado UMA vez e
  // guardado: a janela seguinte reaproveita os 20 que continuam e só monta os
  // 5 novos. Cada chunk é um grupo com as suas malhas (e as suas caixas): a
  // câmera descarta o que está fora da tela, e a GPU só recebe o que aparece.
  //
  // Os grupos dos chunks vivem em `chunksGrupo`; `aplicar` põe nele os da
  // janela atual e tira os outros (que ficam guardados se estiverem a até
  // `RETENCAO_CHUNKS` da janela — voltar atrás não remonta nada).
  const chunksGrupo = new THREE.Group();
  chunksGrupo.name = 'chunks';
  congelarFixo(chunksGrupo);
  dividirEmRamos(chunksGrupo);
  conteudo.add(chunksGrupo);
  // AC13: a sombra da faixa que entra aparece aos poucos e a da que sai se
  // apaga (os fantasmas: a flora que saiu, só no passe de sombra, por ~1 s).
  const esmaecer = criarEsmaecer();
  congelarFixo(esmaecer.fantasmas);
  conteudo.add(esmaecer.fantasmas);
  // DS23: o que é da janela, num grupo dividido: a troca não refaz as listas do resto da cena.
  const janelasGrupo = new THREE.Group();
  janelasGrupo.name = 'janelas';
  congelarFixo(janelasGrupo);
  dividirEmRamos(janelasGrupo);
  conteudo.add(janelasGrupo);
  /** AC13: já houve uma troca de janela de verdade (o boot e o teleporte não esmaecem). */
  let esmaecerLigado = false;
  // L3.1: as caixas do chão montado para o rastro da sombra (`sombra_tela`).
  // Toda entrada e saída de chunk passa por `chunksGrupo` (aplicar, troca do
  // refeito, despejo); `aplicar`, `refazerChunks` e o rebase também marcam.
  // Um anel de chunks fora da janela, se vier, entra nesta mesma lista.
  const chaoSombra = { caixas: [] as number[], grade: new GradeDoChao() };
  const malhasDoChao: THREE.Mesh[] = [];
  let chaoSujo = true;
  const marcarChao = (): void => {
    chaoSujo = true;
  };
  chunksGrupo.addEventListener('childadded', marcarChao);
  chunksGrupo.addEventListener('childremoved', marcarChao);
  // L3.5: chunk (aplicar, refeito de cratera, despejo) ou conteúdo da janela
  // que entra ou sai avisa o cache da sombra; só redesenha se cair na região
  // do mapa guardado (C4). A assinatura da cena é a rede.
  const avisarSombra = (e: { child: THREE.Object3D }): void => invalidarSombra('chunks', e.child);
  chunksGrupo.addEventListener('childadded', avisarSombra);
  chunksGrupo.addEventListener('childremoved', avisarSombra);
  for (const g of [conteudo, janelasGrupo]) {
    g.addEventListener('childadded', avisarSombra);
    g.addEventListener('childremoved', avisarSombra);
  }
  const caixaChao = new THREE.Box3();
  const chaoDaSombra = (): ChaoDaSombra => {
    if (!chaoSujo) return chaoSombra;
    chaoSujo = false;
    const caixas = chaoSombra.caixas;
    caixas.length = 0;
    malhasDoChao.length = 0;
    for (const grupoChunk of chunksGrupo.children) {
      if (!grupoChunk.visible) continue;
      for (const o of grupoChunk.children) {
        const m = o as THREE.Mesh;
        if (!m.isMesh || !m.visible || m.name !== 'terreno_gerado') continue;
        const geo = m.geometry;
        if (geo.boundingBox === null) geo.computeBoundingBox();
        caixaChao.copy(geo.boundingBox!).applyMatrix4(m.matrixWorld);
        caixas.push(caixaChao.min.x, caixaChao.min.z, caixaChao.max.x, caixaChao.max.z, caixaChao.min.y, caixaChao.max.y);
        malhasDoChao.push(m);
      }
    }
    chaoSombra.grade.refazer(malhasDoChao);
    malhasDoChao.length = 0;
    return chaoSombra;
  };
  // L3.3: as malhas só de sombra da flora por bloco de 2×2 chunks. O grupo
  // fica invisível (nenhuma câmera o vê) e só aparece dentro do passe de
  // sombra; os blocos são refeitos lá, quando os chunks do bloco mudam.
  const blocosSombra = criarBlocosDaSombra();
  fecharRamo(blocosSombra.grupo);
  // Um bloco montado ou solto não refaz a lista do resto da cena.
  dividirEmRamos(blocosSombra.grupo);
  conteudo.add(blocosSombra.grupo);
  const cache = new Map<string, ChunkCena>();
  const edicoesRelevo = opcoes.edicoes ?? ((): readonly EdicaoRelevo[] => []);
  /**
   * T6: as janelas vivas (a atual e as em preparo) e como trocar um chunk
   * nelas. Um chunk refeito por uma edição do relevo substitui o velho em
   * todas, para nenhuma pôr de volta na tela a malha de antes da cratera.
   */
  const trocasVivas = new Set<(velho: ChunkCena, novo: ChunkCena) => void>();
  /** L4: chunks que `despejar` não solta (o coordenador da fila diz quais). */
  let protegidos: ReadonlySet<string> = new Set();
  /**
   * L4: a memória dos chunks do mapa da cena, entre `preparar`s (os do
   * Worker e os gerados aqui), com teto. Usada pelos chunks da fila por chunk.
   */
  const memoCena = new MemoComTeto();
  memoCena.teto = TETO_MEMO_CENA;

  const chaveDe = (cx: number, cz: number): string => `${cx},${cz}`;
  const congelarMatrizes = (raiz: THREE.Object3D): void => {
    raiz.traverse((o) => {
      if (!o.matrixAutoUpdate) return;
      o.updateMatrix();
      o.matrixAutoUpdate = false;
    });
  };

  /** As malhas do chunk que projetam sombra. */
  const malhasComSombra = (raiz: THREE.Object3D): THREE.Mesh[] => {
    const saida: THREE.Mesh[] = [];
    raiz.traverse((o) => {
      if ((o as THREE.Mesh).isMesh && o.castShadow) saida.push(o as THREE.Mesh);
    });
    return saida;
  };

  /** As malhas que o desenho do chunk visita (o que está escondido sobe quando aparecer). */
  const malhasVisiveis = (raiz: THREE.Object3D): THREE.Mesh[] => {
    const saida: THREE.Mesh[] = [];
    raiz.traverseVisible((o) => {
      if ((o as THREE.Mesh).isMesh) saida.push(o as THREE.Mesh);
    });
    return saida;
  };

  /** Um chunk: terreno + casca, flora e grama, montados em etapas. */
  const criarChunk = (
    cx: number,
    cz: number,
    mapaJanela: MapaGerado,
    vegetacaoJanela: VegetacaoMapa,
    loteDado: LoteGrama | null,
    memo: MemoChunks,
    /** Água (margem + lâmina) calculada pelo Worker (`undefined`: não veio, calcula aqui). */
    aguaDada?: MargemChunk,
    /** Flora (plano em buffers + anéis na água) feita pelo Worker. */
    floraDada?: FloraChunk,
    /**
     * Quantos selos os dados do Worker viram. Ausente: os do mapa da janela
     * (`edicoesGrama`, o pedido da janela inteira).
     */
    baseSelos?: number,
    /** L4: nasce com os dados do Worker (padrão: veio o lote da grama). */
    comDados: boolean = loteDado !== null
  ): ChunkCena => {
    /** LC5: a trilha que o Worker já calculou, para o chunk refeito por um selo. */
    let trilhaDada: MargemChunk['trilha'];
    /** R48: e as cachoeiras dele. */
    let quedasDadas: MargemChunk['quedas'];
    if (mapaJanela.montanha) {
      receberFormas(mapaJanela.semente, mapaJanela.montanha);
      pintarRochas(mapaJanela.montanha.plano.divisa);
    }
    let temDados = comDados;
    const x0 = cx * TAMANHO_CHUNK;
    const z0 = cz * TAMANHO_CHUNK;
    const grupoChunk = new THREE.Group();
    grupoChunk.name = `chunk:${cx},${cz}`;
    fecharRamo(grupoChunk);
    // L3.3: o bloco de sombra da flora deste chunk (`sombra_blocos`).
    grupoChunk.userData.blocoSombra = chaveDoBloco(cx, cz);
    let terreno: THREE.Mesh | null = null;
    let relevo: Relevo | null = null;
    let flora: CenaFlora | null = null;
    let obstaculos: ObstaculoAgua[] = [];
    let colisoresCorpo: ColisorMundo[] = [];
    let caidas: FormaCaida[] = [];
    let abrigos: PlantaChao[] = [];
    // R14b: a sombra do sol das moitas da beira (só no passe de sombra).
    let sombraMoitas: THREE.Mesh | null = null;
    let grama: MalhasGrama | null = null;
    let aguaInterior: THREE.Mesh | null = null;
    let lote = loteDado;
    let regiao: MapaGerado | null = null;
    let relevoChunk: ChunkRelevo | null = null;
    let selosDoRelevo: readonly EdicaoRelevo[] = [];
    /** A água que o Worker mandou vale para este relevo (ver etapa 1b)? */
    let aguaDoWorker = false;
    /** B115: a flora planejada aqui, sem a do Worker (a obra e o resultado), e quantos selos ela viu. */
    let obraFlora: AosPoucos<FloraChunk> | null = null;
    let floraDaqui: FloraChunk | null = null;
    let selosDaFlora = 0;
    const medicao = {
      terrenoMs: 0,
      relevoMs: 0,
      floraMs: 0,
      gramaMs: 0,
      marMs: 0,
      triangulosTerreno: 0,
      triangulosGrama: 0,
    };
    // Os dados da janela que o chunk precisa (árvores e POIs DELE) são
    // copiados agora. O mapa e a memória de chunks da janela de origem, não: os
    // jobs leem `mapaJanela` e `memo`, e o chunk os retém enquanto está no cache.
    // O recorte é o mesmo do Worker (`entradaFloraDoChunk`): árvores com
    // tronco no chunk e os POIs cuja clareira alcança a beira dele.
    const entradaFlora = entradaFloraDoChunk(cx, cz, TAMANHO_CHUNK, vegetacaoJanela);
    const vegetacaoFlora = entradaFlora.vegetacao;
    const floraDaGrama = { vegetacao: vegetacaoEmVolta(cx, cz, TAMANHO_CHUNK, vegetacaoJanela), densidadeSub: DENSIDADE_SUB_BOSQUE_JOGO, densidadeArvores: DENSIDADE_ARVORES_JOGO };
    /**
     * L4: a partir de qual selo os dados do Worker podem estar velhos: os que
     * ele viu (`baseSelos`) e os que o campo da janela já tem (o relevo do
     * chunk sai dele), o menor dos dois.
     */
    const desdeDoWorker = (): number => {
      const n = baseSelos ?? mapaJanela.edicoesGrama ?? 0;
      const campoEdicoes = (mapaJanela.relevo as CampoEditavel | undefined)?.edicoes ?? 0;
      return Math.min(n, campoEdicoes);
    };

    /**
     * L11: os pesos do relevo que o Worker mandou com a margem, se valem pela
     * regra dela (etapa 1b: nenhum selo que ele não viu alcança o chunk);
     * senão `undefined` e o relevo os calcula aqui.
     */
    const pesosDoWorker = (): Uint8Array | undefined =>
      aguaDada?.pesos && !selosAlcancamChunk(selosDoRelevo, desdeDoWorker(), cx, cz)
        ? aguaDada.pesos
        : undefined;
    /** B115: o plantio desta thread, a meio, e quantos selos havia quando começou. */
    let obraPlantio: AosPoucos<GramaChunk[]> | null = null;
    let selosDoPlantio = 0;
    let plantioFalhou = false;
    const largarPlantio = (): void => {
      obraPlantio?.return([]);
      obraPlantio = null;
    };
    /** Anda com o plantio até o relógio passar de `fim`; `true` com o lote feito. Um selo que alcança o chunk no meio recomeça a conta: o chão mudou. */
    const plantarAte = (fim: number): boolean => {
      if (lote) return true;
      if (obraPlantio && selosAlcancamChunk(edicoesRelevo(), selosDoPlantio, cx, cz)) largarPlantio();
      if (!obraPlantio) {
        selosDoPlantio = edicoesRelevo().length;
        obraPlantio = gramaDosChunksAosPoucos([[cx, cz]], mapaJanela.semente, memo, mapaJanela.relevo, estiloChao, floraDaGrama);
      }
      // Guardada só depois de andar: a conta que falha não fica para o quadro seguinte.
      const obra = obraPlantio;
      obraPlantio = null;
      const r = andar(obra, agoraDoPasso, fim);
      if (!r.done) {
        obraPlantio = obra;
        return false;
      }
      lote = r.value[0].lote;
      baseSelos = selosDoPlantio;
      return true;
    };
    /** A casca do relevo sobre a malha do terreno (neve, lama). */
    const cascaDoChunk = (): void => {
      if (!terreno) return;
      const tr = performance.now();
      const beira = terreno.geometry.getAttribute('beiraAgua')?.array as ArrayLike<number> | undefined;
      let temBeira = false;
      if (beira) for (let i = 0; i < beira.length && !temBeira; i++) temBeira = beira[i] > 0 && beira[i] <= 1;
      relevo = criarRelevo(terreno, chao.uniforms, superficieJson, nuvens, temBeira ? materialRelevoBeira : materialRelevo);
      grupoChunk.add(relevo.mesh);
      medicao.relevoMs += performance.now() - tr;
    };
    // Um job que devolve `true` continua na chamada seguinte (DO1).
    const jobs: Array<() => boolean | void> = [
      // 1. Terreno do chunk (T2): a malha de altura do relevo contínuo, com
      //    as alturas copiadas do campo da janela (a mesma treliça global, então
      //    a divisa com o vizinho é idêntica) e os pesos das células da regra,
      //    lidos de UMA célula de vizinhança (os vizinhos são puros). A água
      //    do chunk entra depois, só onde há lago/rio.
      //    Em QUATRO etapas (2026-12-12): dados do relevo, margem da água,
      //    malha do terreno e lâmina d'água — cada uma num quadro, em vez de
      //    um bloco só que estourava o orçamento do passo. Mesmas funções, na
      //    mesma ordem e com os mesmos selos (lidos uma vez, na 1ª etapa): a
      //    geometria sai idêntica.
      () => {
        const t = performance.now();
        selosDoRelevo = edicoesRelevo();
        // A mesma chamada do Worker (`sim/mapa/margem_chunk`); a memória já
        // traz os chunks do mapa que ele gerou. L7: a região aqui e o relevo
        // sobre ela no job seguinte (as mesmas contas).
        regiao = regiaoDoChunk(cx, cz, mapaJanela, memo);
        medicao.terrenoMs += performance.now() - t;
      },
      () => {
        if (!regiao) return;
        const t = performance.now();
        relevoChunk = relevoDoChunkComRegiao(cx, cz, mapaJanela, regiao, selosDoRelevo, pesosDoWorker(), aguaDada ? aguaDada.trilha : trilhaDada);
        if (aguaDada?.blocos !== undefined) relevoChunk.blocos = aguaDada.blocos;
        medicao.terrenoMs += performance.now() - t;
      },
      // 1b. Distância à margem da água (um `aguaComBordaEm` por vértice do
      //     halo + o campo de distância): memorizada por chunk, a malha do
      //     terreno e a lâmina leem esta mesma.
      () => {
        if (!relevoChunk) return;
        const t = performance.now();
        // A margem do Worker vale se o relevo DESTE chunk é o mesmo que ele
        // viu: nenhum selo além dos que ele e o campo da janela já têm alcança
        // o chunk (L4: antes, qualquer selo em qualquer lugar fazia todo chunk
        // pré-buscado refazer margem, lâmina e flora aqui).
        aguaDoWorker = aguaDada !== undefined && !selosAlcancamChunk(selosDoRelevo, desdeDoWorker(), cx, cz);
        if (aguaDada && aguaDoWorker) {
          semearMargemDoChunk(relevoChunk, aguaDada.margem, aguaDada.viva, aguaDada.teto);
        } else {
          margemDoChunk(relevoChunk);
        }
        medicao.terrenoMs += performance.now() - t;
      },
      // 1c. Malha do terreno e casca do relevo.
      () => {
        if (!relevoChunk) return;
        const t = performance.now(), r = andar((obraTerreno ??= terrenoAosPoucos(relevoChunk)), agoraDoPasso, t + PASSO_MALHAS_MS);
        if (!r.done) {
          medicao.terrenoMs += performance.now() - t;
          return true;
        }
        obraTerreno = null;
        terreno = malhaTerrenoRelevo(relevoChunk, chaoMat, r.value);
        grupoChunk.add(terreno);
        medicao.triangulosTerreno = (terreno.geometry.index?.count ?? 0) / 3;
        medicao.terrenoMs += performance.now() - t;
      },
      // 1c'. L7: a casca do relevo no job seguinte.
      cascaDoChunk,

      // 1d. Lâmina de lago/rio do chunk (`aguaFixaEm` e fluxo por vértice).
      () => {
        if (!relevoChunk) return;
        const t = performance.now();
        // A lâmina do Worker (mesmo relevo e mesmos selos: etapa 1b) só vira
        // malha aqui; sem ela, a conta inteira. Rio interativo: o trecho em
        // volta dos selos é desenhado pela lâmina da água de grade.
        const geoAgua = aguaDada && aguaDoWorker
          ? aguaDada.lamina && geometriaDaLamina(aguaDada.lamina, margemDoChunk(relevoChunk), vivaDoChunk(relevoChunk), tetoDoChunk(relevoChunk))
          : geometriaAguaInterior(relevoChunk, pesoSoltoDoChunk(selosDoRelevo, cx, cz));
        if (geoAgua) {
          aguaInterior = new THREE.Mesh(geoAgua, matAguaInterior);
          aguaInterior.name = 'lago_rio';
          // Ordem fixa da lâmina: depois do opaco, antes das poças (3).
          aguaInterior.renderOrder = 2;
          // A2: a primeira lâmina do quadro copia a cena opaca (refração).
          aguaInterior.onBeforeRender = copiarFundoAgua;
          grupoChunk.add(aguaInterior);
        }
        // R48: as cachoeiras do chunk; quem as desenha é `quedas_view`, todas juntas.
        grupoChunk.userData.quedas = aguaDada?.quedas ?? quedasDadas ?? quedasDoChunk(x0, z0, TAMANHO_CHUNK, mapaJanela.semente);
        medicao.marMs += performance.now() - t;
      },
      // 2. Flora detalhada: as árvores do chunk e o sub-bosque das células
      //    dele (a região tem 1 célula de margem, que o plano pula).
      () => {
        if (!sistemaFlora || !resumoFloraCena || !regiao || !relevoChunk) return;
        const t = performance.now();
        const selos = edicoesRelevo();
        // O plano do Worker vale com a regra da água (etapa 1b) e se nenhum
        // selo que chegou desde então alcança o chunk; senão planeja aqui
        // (caminho de reserva; B115: uma parte do plano por passo, e as malhas depois).
        const doWorker = floraDada && aguaDoWorker && !selosAlcancamChunk(selos, desdeDoWorker(), cx, cz) ? floraDada : null;
        const dados = doWorker ?? (floraDaqui && !selosAlcancamChunk(selos, selosDaFlora, cx, cz) ? floraDaqui : null);
        if (!dados) {
          if (!obraFlora || selosAlcancamChunk(selos, selosDaFlora, cx, cz)) {
            selosDaFlora = selos.length;
            obraFlora = floraDoChunkAosPoucos(cx, cz, mapaJanela, regiao, relevoChunk, vegetacaoFlora, floraDaGrama, resumoFloraCena, [...selos], memo);
          }
          const r = andar(obraFlora, agoraDoPasso, t + PASSO_MALHAS_MS);
          if (r.done) {
            floraDaqui = r.value;
            obraFlora = null;
          }
          medicao.floraMs += performance.now() - t;
          return true;
        }
        // DO1: a árvore caída de espécie nova é feita antes, uma malha por vez.
        if (sistemaFlora.prepararMalha(dados.flora)) {
          medicao.floraMs += performance.now() - t;
          return true;
        }
        flora = sistemaFlora.montarPreparada(dados.flora);
        floraDaqui = null;
        obstaculos = dados.obstaculos;
        colisoresCorpo = dados.colisores ?? [];
        caidas = dados.caidas ?? [];
        abrigos = dados.abrigos ?? [];
        sombraMoitas = malhaSombraMoitas(dados.sombraMoitas);
        // AC13: a sombra da flora e das moitas da beira entra e sai aos poucos (`sombra_esmaecer`).
        marcarEsmaecivel(flora.grupo);
        grupoChunk.add(flora.grupo);
        if (sombraMoitas) {
          // As da mata que ficaram, para as etapas da GPU saberem quanto da malha é delas.
          sombraMoitas.userData.moitasMata = abrigos.filter((a) => a.mata);
          marcarEsmaecivel(sombraMoitas);
          grupoChunk.add(sombraMoitas);
        }
        medicao.floraMs += performance.now() - t;
      },
      // 3. Grama: o lote veio do Worker; sem ele (corrida rara, ou chunk
      //    refeito por um selo), calcula aqui — num job só dele (M-L9: o
      //    plantio e as malhas juntos chegavam a ~100 ms num quadro).
      () => {
        const t = performance.now();
        // T6: lote semeado antes de um selo que alcança este chunk plantaria a
        // grama no chão velho (flutuando sobre a cratera, enterrada no aterro).
        if (lote && edicoesTocamChunk(edicoesRelevo(), baseSelos ?? mapaJanela.edicoesGrama ?? 0, cx, cz)) lote = null;
        const feito = plantarAte(t + PASSO_MALHAS_MS);
        medicao.gramaMs += performance.now() - t;
        return !feito;
      },
      () => {
        const t = performance.now();
        if (!lote) return;
        const r = andar((obraGrama ??= sistemaGrama.malhasAosPoucos(lote, [x0, z0])), agoraDoPasso, t + PASSO_MALHAS_MS);
        if (!r.done) {
          medicao.gramaMs += performance.now() - t;
          return true;
        }
        obraGrama = null;
        grama = r.value;
        grupoChunk.add(grama.grupo);
        if (grama.pedras) {
          marcarEsmaecivel(grama.pedras);
          grupoChunk.add(grama.pedras);
        }
        medicao.gramaMs += performance.now() - t;
        medicao.triangulosGrama = triangulosDoGrupo(grama.grupo);
        lote = null;
      },
      // 4. DS37: as alturas que a sombra mede de cada malha, uma malha por vez: no quadro da troca, vinham todas juntas.
      () => {
        aMedir ??= malhasComSombra(grupoChunk);
        const m = aMedir.pop();
        if (m) {
          adiantarMedida(m);
          podeFazerSombra(m, A_PRUMO);
        }
        return aMedir.length > 0;
      },
      // 5. DS23: o que o primeiro desenho faria de cada malha (caixas, listas e esferas dos cortes), aos poucos: na
      //    troca, os chunks que caem na vista juntos o faziam num quadro só.
      () => {
        if (!aCortar) {
          grupoChunk.updateMatrixWorld(true);
          // Na ordem da cena: a dona antes da gêmea dela.
          aCortar = malhasVisiveis(grupoChunk).reverse();
          return true;
        }
        for (const t = performance.now(); aCortar.length && performance.now() - t < PASSO_CORTES_MS;) {
          const m = aCortar.pop()!;
          const inst = m as THREE.InstancedMesh;
          if (inst.isInstancedMesh ? inst.boundingSphere === null : m.geometry.boundingSphere === null) (inst.isInstancedMesh ? inst : m.geometry).computeBoundingSphere();
          // A gêmea do pré-passe não sobe: divide tudo com a dona (e o material dela não se troca).
          if (adiantarRecorteFlora(m) || adiantarRecorteGrama(m)) comCorte.add(inst.instanceMatrix);
          else if (inst.isInstancedMesh && comCorte.has(inst.instanceMatrix)) continue;
          aSubir.push(m);
        }
        if (aCortar.length) return true;
        if (!comRamo) {
          comRamo = true;
          adiantarRamo(grupoChunk);
          return true;
        }
        adiantarCaixa(grupoChunk);
        return false;
      },
      // 6. DS23: os buffers das malhas à GPU, o que cabe em cada quadro.
      () => {
        subirDaFila(aSubir);
        return aSubir.length > 0;
      },
    ];
    let feitos = 0;
    let obraTerreno: AosPoucos<THREE.BufferGeometry> | null = null;
    let obraGrama: AosPoucos<MalhasGrama> | null = null;
    let aCortar: THREE.Mesh[] | null = null;
    let comRamo = false;
    const aSubir: THREE.Mesh[] = [];
    const comCorte = new Set<THREE.InstancedBufferAttribute>();
    let aMedir: THREE.Mesh[] | null = null;

    const chunk: ChunkCena = {
      chave: chaveDe(cx, cz),
      cx,
      cz,
      grupo: grupoChunk,
      usos: 0,
      medicao,
      get pronto(): boolean {
        return feitos >= jobs.length;
      },
      get temDados(): boolean {
        return temDados;
      },
      get iniciado(): boolean {
        return feitos > 0;
      },
      get plantado(): boolean {
        return feitos > JOB_PLANTIO || lote !== null || plantioFalhou;
      },
      plantar(fim: number): boolean {
        if (feitos > JOB_PLANTIO) return true;
        const t = performance.now();
        let feito = true;
        try {
          feito = plantarAte(fim);
          plantioFalhou = false;
        } catch (e) {
          // Uma vez só: o chunk segue, e o job do plantio tenta de novo e passa adiante (`passoJob`).
          plantioFalhou = true;
          throw e;
        } finally {
          medicao.gramaMs += performance.now() - t;
        }
        return feito;
      },
      get proximoJob(): number {
        return feitos;
      },
      get grama(): MalhasGrama | null {
        return grama;
      },
      get relevo(): Relevo | null {
        return relevo;
      },
      get flora(): CenaFlora | null {
        return flora;
      },
      get colisoresCorpo(): readonly ColisorMundo[] {
        return colisoresCorpo;
      },
      get obstaculosAgua(): readonly ObstaculoAgua[] {
        return obstaculos;
      },
      get abrigos(): readonly PlantaChao[] {
        return abrigos;
      },
      get caidas(): readonly FormaCaida[] {
        return caidas;
      },
      esperaQuadro: () => feitos === JOB_SUBIDA && subidaCheia(),
      passoJob(): boolean {
        if (feitos >= jobs.length) return true;
        const k = feitos;
        const tj = medidorJobs ? performance.now() : 0;
        let continua: boolean | void = false;
        try {
          continua = jobs[k]();
        } finally {
          // Também no erro: o job que falha não se repete todo quadro.
          if (!continua) feitos++;
        }
        medidorJobs?.(k, performance.now() - tj, cx, cz, temDados);
        // Nada dentro de um chunk se move depois de montado (vento, neve, fogo
        // e oclusão mexem em shader/instâncias, não no objeto): a matriz é
        // feita uma vez e o three deixa de recompor centenas delas por quadro.
        congelarMatrizes(grupoChunk);
        return feitos >= jobs.length;
      },
      receberDados(d: DadosDoChunk): boolean {
        if (feitos > 0) return false;
        largarPlantio();
        lote = d.lote;
        aguaDada = d.agua;
        floraDada = d.flora;
        baseSelos = d.baseSelos;
        temDados = true;
        return true;
      },
      soltarDadosVelhos(): boolean {
        if (feitos > 0 || !temDados) return false;
        if (!selosAlcancamChunk(edicoesRelevo(), desdeDoWorker(), cx, cz)) return false;
        lote = null;
        // LC5: a trilha não depende dos selos.
        if (aguaDada) trilhaDada = aguaDada.trilha;
        if (aguaDada) quedasDadas = aguaDada.quedas;
        aguaDada = undefined;
        floraDada = undefined;
        baseSelos = undefined;
        temDados = false;
        return true;
      },
      passosDescarte(): Array<() => void> {
        return [
          () => {
            grupoChunk.removeFromParent();
            terreno?.geometry.dispose();
            terreno = null;
            relevo = null;
            relevoChunk = null;
            aguaInterior?.geometry.dispose();
            aguaInterior = null;
          },
          () => {
            obraFlora = floraDaqui = null;
            if (!flora) return;
            flora.descartar();
            flora = null;
            obstaculos = [];
            colisoresCorpo = [];
            caidas = [];
            abrigos = [];
            if (sombraMoitas) {
              sombraMoitas.removeFromParent();
              sombraMoitas.geometry.dispose();
              sombraMoitas = null;
            }
          },
          () => {
            largarPlantio();
            obraGrama?.return(undefined as never);
            obraGrama = null;
            if (!grama) return;
            grama.dispose();
            grama = null;
          },
        ];
      },
    };
    return chunk;
  };

  /**
   * Solta os chunks sem uso que ficaram longe da janela atual (mais de
   * `RETENCAO_CHUNKS` chunks fora dela): saem do cache e vão para a fila de
   * descarte em etapas, como as janelas.
   */
  const despejar = (): void => {
    const cx0 = Math.floor(origem[0] / TAMANHO_CHUNK) - RETENCAO_CHUNKS;
    const cz0 = Math.floor(origem[1] / TAMANHO_CHUNK) - RETENCAO_CHUNKS;
    const lado = CHUNKS_JANELA_CENA + 2 * RETENCAO_CHUNKS;
    for (const [chave, c] of cache) {
      if (c.usos > 0 || protegidos.has(chave)) continue;
      const perto = c.cx >= cx0 && c.cx < cx0 + lado && c.cz >= cz0 && c.cz < cz0 + lado;
      if (perto) continue;
      cache.delete(chave);
      c.grupo.removeFromParent();
      filaDescarte.push({ passos: c.passosDescarte(), proximo: 0 });
    }
  };

  /** Lote 8: o job mais lento da última chamada de montagem (reescrito, nunca recriado). */
  const picoPasso: PicoPasso = { job: -1, ms: 0, cx: 0, cz: 0, dados: false, jobs: 0 };
  /** O chunk do cache; sem ele, um novo, sem dados. */
  const noCache = (cx: number, cz: number, fonte: FonteChunk): ChunkCena => {
    const chave = chaveDe(cx, cz);
    let c = cache.get(chave);
    if (!c) cache.set(chave, (c = criarChunk(cx, cz, fonte.mapa, fonte.vegetacao, null, memoCena)));
    return c;
  };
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

  /**
   * L4: um chunk da janela ATUAL que terminou depois da troca entra na cena
   * agora, inteiro (nada de chunk pela metade na tela).
   */
  const aoTerminarChunk = (c: ChunkCena): void => {
    if (!c.pronto || c.grupo.parent === chunksGrupo) return;
    // AC18: o chunk montado escondido (a janela seguinte) começa a compilar o
    // material que ainda não tem programa agora, não no desenho da troca.
    compilarFaltantes(c.grupo);
    if (!conteudoAtual?.chunks.includes(c)) return;
    chunksGrupo.add(c.grupo);
    // AC13: o chunk da faixa nova que terminou depois da troca também esmaece.
    if (esmaecerLigado) esmaecer.entrar([c.grupo], performance.now());
  };

  /**
   * A FÁBRICA: uma janela montada em etapas. Ela não toca em nada da cena
   * (nem nos uniforms do chão) — pega os chunks que já existem e monta só os
   * que faltam. É o que deixa a pré-construção preparar a janela SEGUINTE sem
   * perturbar a atual.
   */
  const criarConteudo = (
    novoMapa: MapaGerado,
    novoMundo: Mundo,
    dados: DadosConteudo
  ): ConteudoJanela => {
    const novoOrigem: [number, number] = [novoMapa.origem[0], novoMapa.origem[1]];
    const grupoJanela = new THREE.Group();
    grupoJanela.name = 'janela_conteudo_montada';
    congelarFixo(grupoJanela);
    const medicao: MedicaoJanela = {
      chunksNovos: 0,
      terrenoMs: 0,
      relevoMs: 0,
      floraMs: 0,
      gramaMs: 0,
      marMs: 0,
      totalMs: 0,
      triangulosTerreno: 0,
      triangulosGrama: 0,
    };

    // Os 25 chunks da janela: os guardados entram como estão; os outros são
    // criados agora (com o lote do Worker quando veio) e montados em etapas.
    const lotes = new Map<string, LoteGrama>();
    for (const g of dados.gramaChunks) lotes.set(chaveDe(g.cx, g.cz), g.lote);
    const chunks: ChunkCena[] = [];
    const aMontar: ChunkCena[] = [];
    // Chunks do mapa gerados para as regiões dos chunks novos desta janela
    // (vizinhos se repetem). Não cresce depois: morre com a janela e com os
    // chunks que ela criou (cada um a retém enquanto está no cache).
    const memo: MemoChunks = new Map();
    // Os que o Worker já gerou entram prontos (a geração é pura: dá o mesmo).
    for (const ch of dados.chunksMapa ?? []) memo.set(chaveDe(ch.cx, ch.cz), ch);
    const margens = new Map<string, MargemChunk>();
    for (const m of dados.margens ?? []) margens.set(chaveDe(m.cx, m.cz), m);
    const floras = new Map<string, FloraChunk>();
    for (const f of dados.floras ?? []) floras.set(chaveDe(f.cx, f.cz), f);
    for (const [cx, cz] of chunksDaJanela(novoOrigem[0], novoOrigem[1])) {
      const chave = chaveDe(cx, cz);
      let c = cache.get(chave);
      if (!c) {
        c = criarChunk(cx, cz, novoMapa, dados.vegetacao, lotes.get(chave) ?? null, memo, margens.get(chave), floras.get(chave));
        cache.set(chave, c);
      }
      if (!c.pronto) aMontar.push(c);
      c.usos++;
      chunks.push(c);
    }
    medicao.chunksNovos = aMontar.length;
    // Os chunks mais perto do centro da janela primeiro.
    const centroX = novoOrigem[0] / TAMANHO_CHUNK + CHUNKS_JANELA_CENA / 2;
    const centroZ = novoOrigem[1] / TAMANHO_CHUNK + CHUNKS_JANELA_CENA / 2;
    aMontar.sort(
      (a, b) =>
        Math.hypot(a.cx + 0.5 - centroX, a.cz + 0.5 - centroZ) -
        Math.hypot(b.cx + 0.5 - centroX, b.cz + 0.5 - centroZ)
    );
    const trocar = (velho: ChunkCena, novo: ChunkCena): void => {
      const i = chunks.indexOf(velho);
      if (i >= 0) chunks[i] = novo;
      const j = aMontar.indexOf(velho);
      if (j >= 0) aMontar[j] = novo;
    };
    trocasVivas.add(trocar);
    let liberado = false;
    const liberar = (): void => {
      if (liberado) return;
      liberado = true;
      trocasVivas.delete(trocar);
      for (const c of chunks) c.usos = Math.max(0, c.usos - 1);
    };

    // Da janela (não do chunk): a máscara de grama do chão e, sem o asset da
    // flora, a mata simples. O mar é dos chunks desde a T2 do relevo.
    let mascara: THREE.DataTexture | null = null;
    let mata: MataGerada | null = null;
    const grupoGrama = new THREE.Group();
    grupoGrama.name = 'grama';
    congelarFixo(grupoGrama);
    grupoJanela.add(grupoGrama);
    const jobsJanela: Array<() => void> = [
      () => {
        const t = performance.now();
        mascara = sistemaGrama.mascara(mascaraGrama(celulasComCapimDaSerra(novoMapa.celulas, novoMapa.origem, novoMapa.semente)), novoMapa.largura, novoMapa.altura);
        medicao.gramaMs += performance.now() - t;
      },
      () => {
        if (sistemaFlora) return;
        const t = performance.now();
        mata = construirMata(wind, {
          arvores: arvoresDaCena(dados.vegetacao),
          alturaChao: (x: number, z: number) => alturaChao(novoMapa.relevo, x, z, novoMapa.semente),
        }, folhagem, chao.uniforms, oclusao);
        grupoJanela.add(mata.grupo);
        medicao.floraMs += performance.now() - t;
      },
    ];
    let feitosJanela = 0;
    let pronto = false;
    let msTrabalho = 0;
    const totalPassos = (): number => aMontar.length * JOBS_POR_CHUNK + jobsJanela.length;
    let passosFeitos = 0;

    /** Um job: o próximo do chunk em montagem, ou o próximo da janela. */
    const proximoJob = (): boolean => {
      for (const c of aMontar) {
        if (c.pronto) continue;
        const antes = { ...c.medicao };
        const k = c.proximoJob;
        c.passoJob();
        medicao.terrenoMs += c.medicao.terrenoMs - antes.terrenoMs;
        medicao.relevoMs += c.medicao.relevoMs - antes.relevoMs;
        medicao.floraMs += c.medicao.floraMs - antes.floraMs;
        medicao.gramaMs += c.medicao.gramaMs - antes.gramaMs;
        medicao.marMs += c.medicao.marMs - antes.marMs;
        if (c.proximoJob !== k) passosFeitos++;
        aoTerminarChunk(c);
        return true;
      }
      if (feitosJanela < jobsJanela.length) {
        jobsJanela[feitosJanela++]();
        passosFeitos++;
        return true;
      }
      return false;
    };

    const camadas = (): CamadasGrama => {
      const out: CamadasGrama = { cartoes: [], tufos: [], flores: [], beira: [] };
      for (const c of chunks) {
        const g = c.grama;
        if (!g) continue;
        out.cartoes.push(...g.camadas.cartoes);
        out.tufos.push(...g.camadas.tufos);
        out.flores.push(...g.camadas.flores);
        out.beira.push(...g.camadas.beira);
      }
      return out;
    };
    const soma = (f: (g: MalhasGrama) => number): number =>
      chunks.reduce((t, c) => t + (c.grama ? f(c.grama) : 0), 0);
    const gramaJanela: Grama = {
      mesh: grupoGrama,
      get camadas(): CamadasGrama {
        return camadas();
      },
      get mascara(): THREE.DataTexture {
        if (!mascara) throw new Error('máscara da grama ainda não montada');
        return mascara;
      },
      atualizar: (estacao, clima) => sistemaGrama.atualizar(estacao, clima),
      uniforms: sistemaGrama.uniforms,
      quenteEm: sistemaGrama.quenteEm,
      get tufos(): number {
        return soma((g) => g.tufos);
      },
      get cartoes(): number {
        return soma((g) => g.cartoes);
      },
      get flores(): number {
        return soma((g) => g.flores);
      },
      dispose: (): void => {
        mascara?.dispose();
        mascara = null;
      },
    };

    const floraJanela = (): CenaFlora | null => {
      if (!sistemaFlora) return null;
      const contagens = { tronco: 0, copa: 0, samambaia: 0, sub_bosque: 0, rocha: 0, tronco_caido: 0, galho: 0, raiz: 0, beira: 0, arbusto: 0, copa_caida: 0, cova: 0, urze: 0 };
      let arvores = 0;
      let subBosque = 0;
      let triangulos = 0;
      let drawCalls = 0;
      let ms = 0;
      const malhas = new Set<string>();
      for (const c of chunks) {
        const f = c.flora;
        if (!f) continue;
        arvores += f.plano.arvores;
        subBosque += f.plano.subBosque;
        triangulos += f.triangulos;
        drawCalls += f.drawCalls;
        ms += f.ms;
        for (const k of Object.keys(contagens) as Array<keyof typeof contagens>) contagens[k] += f.plano.contagens[k];
        for (const m of f.plano.malhas) malhas.add(m);
      }
      return {
        grupo: chunksGrupo,
        plano: { itens: [], arvores, subBosque, contagens, malhas: [...malhas].sort(), triangulos, frutos: [] },
        triangulos,
        drawCalls,
        ms,
        descartar: (): void => {
          // A flora é de cada chunk; o cache a solta com ele.
        },
      };
    };

    const prep: ConteudoJanela = {
      grupo: grupoJanela,
      mapa: novoMapa,
      mundo: novoMundo,
      vegetacao: dados.vegetacao,
      chunks,
      get grama(): Grama {
        return gramaJanela;
      },
      get flora(): CenaFlora | null {
        return floraJanela();
      },
      get relevo(): Relevo | null {
        for (const c of chunks) if (c.relevo) return c.relevo;
        return null;
      },
      medicao,
      get pronto(): boolean {
        return pronto;
      },
      get progresso(): number {
        const total = totalPassos();
        return total ? Math.min(1, passosFeitos / total) : 1;
      },
      passo(orcamentoMs: number): boolean {
        if (pronto) return true;
        const t0 = performance.now();
        do {
          const tJob = performance.now();
          const andou = proximoJob();
          msTrabalho += performance.now() - tJob;
          if (!andou) {
            pronto = true;
            break;
          }
        } while (performance.now() - t0 < orcamentoMs);
        if (!pronto && aMontar.every((c) => c.pronto) && feitosJanela >= jobsJanela.length) pronto = true;
        if (pronto) {
          medicao.totalMs = Number(msTrabalho.toFixed(1));
          medicao.triangulosTerreno = chunks.reduce((t, c) => t + c.medicao.triangulosTerreno, 0);
          medicao.triangulosGrama = chunks.reduce((t, c) => t + c.medicao.triangulosGrama, 0);
        }
        return pronto;
      },
      get janelaPronta(): boolean {
        return feitosJanela >= jobsJanela.length;
      },
      passoJanela(): boolean {
        if (feitosJanela < jobsJanela.length) {
          jobsJanela[feitosJanela++]();
          passosFeitos++;
        }
        return feitosJanela >= jobsJanela.length;
      },
      liberar,
      // DESCARTE EM ETAPAS: só o que é DA JANELA (máscara, mata simples, mar).
      // Os chunks são do cache: `liberar` devolve o uso deles e `despejar` solta
      // os que ficaram longe.
      passosDescarte(): Array<() => void> {
        return [
          () => {
            grupoJanela.removeFromParent();
          },
          () => {
            if (!mata) return;
            mata.grupo.removeFromParent();
            descartarObjetos(mata.grupo);
            mata = null;
          },
          () => {
            gramaJanela.dispose();
          },
        ];
      },
      dispose(): void {
        grupoJanela.removeFromParent();
        liberar();
        for (const passo of prep.passosDescarte()) passo();
      },
    };
    return prep;
  };

  /** Troca a janela da cena; a antiga vai para a fila de descarte. */
  const aplicar = (prep: ConteudoJanela): void => {
    // AC13: a transição anterior termina (os fantasmas voltam aos chunks) antes
    // de qualquer chunk sair ou ser despejado.
    esmaecer.concluir();
    const naCena = new Set<THREE.Object3D>(chunksGrupo.children);
    const anterior = conteudoAtual;
    if (anterior && anterior !== prep) {
      anterior.grupo.removeFromParent();
      anterior.liberar();
      filaDescarte.push({ passos: anterior.passosDescarte(), proximo: 0 });
    }
    janelasGrupo.add(prep.grupo);
    // Os chunks da janela nova entram; os que saíram ficam guardados (fora da
    // tela) ou, longe, vão para o descarte.
    const grupos = new Set<THREE.Object3D>(prep.chunks.map((c) => c.grupo));
    for (const filho of [...chunksGrupo.children]) {
      if (!grupos.has(filho)) filho.removeFromParent();
    }
    // L4: só os chunks PRONTOS; os que ainda montam entram ao terminar
    // (`aoTerminarChunk`). No caminho de antes a janela chega inteira.
    for (const c of prep.chunks) if (c.pronto && c.grupo.parent !== chunksGrupo) chunksGrupo.add(c.grupo);
    // AC13: só na troca que anda (chunks que continuam); o boot e o teleporte
    // (nenhum chunk em comum) chegam inteiros.
    const ficaram = prep.chunks.some((c) => naCena.has(c.grupo));
    esmaecerLigado = ficaram;
    if (anterior && anterior !== prep && ficaram) {
      const agora = performance.now();
      esmaecer.entrar(prep.chunks.filter((c) => c.grupo.parent === chunksGrupo && !naCena.has(c.grupo)).map((c) => c.grupo), agora);
      esmaecer.sair([...naCena].filter((g) => !grupos.has(g)), agora);
    }
    marcarChao();
    conteudoAtual = prep;
    origem = [prep.mapa.origem[0], prep.mapa.origem[1]];
    vegetacao = prep.vegetacao;
    despejar();
    (chao.uniforms.uChaoOrigem.value as THREE.Vector2).set(origem[0], origem[1]);
    (chao.uniforms.uChaoTam.value as THREE.Vector2).set(prep.mapa.largura, prep.mapa.altura);
    chao.uniforms.tMascaraGrama.value = prep.grama.mascara;
    ultimaMedicao = { ...prep.medicao };
    if (!floraLogada) {
      floraLogada = true;
      const f = prep.flora;
      console.log('GALAPAGO_FLORA', {
        detalhada: Boolean(f),
        arvores: f?.plano.arvores ?? prep.vegetacao.arvores.length,
        subBosque: f?.plano.subBosque ?? 0,
        malhas: f?.plano.malhas.length ?? 0,
        drawCalls: f?.drawCalls ?? 0,
        triangulos: f?.triangulos ?? 0,
        chunks: cache.size,
      });
    }
  };

  /**
   * T6 — REFAZ SÓ OS CHUNKS SUJOS. Depois que um selo de cratera/aterro entrou
   * no campo da janela atual, cada chunk guardado que ele alcança é montado de
   * novo (terreno, casca, mar, lago, flora e grama) sobre o campo editado
   * e troca o velho no cache, na tela e nas janelas em preparo. O velho vai
   * para a fila de descarte. Chunk fora da janela atual (não acontece com o
   * selo junto da criatura) só sai do cache se ninguém o usa: quando voltar,
   * nasce do zero com os selos.
   *
   * M-L9 (2026-12-14): aqui o chunk novo só ENTRA NA FILA; `processarRefeitos`
   * monta e troca nos quadros seguintes (a cena mostra o velho até lá; o `main`
   * cobre com a nuvem da cratera). Selo novo num chunk que ainda monta
   * recomeça o novo: os jobs leem os selos ao rodar, mas o primeiro já pode
   * ter rodado. Devolve quantos chunks entraram na fila.
   */
  const refazerChunks = (
    lista: ReadonlyArray<readonly [number, number]>,
    outras: ReadonlyArray<{ mapa: MapaGerado; vegetacao: VegetacaoMapa }> = []
  ): number => {
    const atual = conteudoAtual;
    if (!atual) return 0;
    let refeitos = 0;
    const lote = ++loteRefeitos;
    const memoPorMapa = new Map<MapaGerado, MemoChunks>();
    const porMapa = new Map<MapaGerado, Array<{ cx: number; cz: number; entrada: ChunkRefeito; memo: MemoChunks }>>();
    const cobre = (m: MapaGerado, x0: number, z0: number): boolean => {
      const f = m.relevo;
      return !!f &&
        x0 >= f.origem[0] &&
        z0 >= f.origem[1] &&
        x0 + TAMANHO_CHUNK <= f.origem[0] + f.largura &&
        z0 + TAMANHO_CHUNK <= f.origem[1] + f.altura;
    };
    for (const [cx, cz] of lista) {
      const chave = chaveDe(cx, cz);
      const velho = cache.get(chave);
      if (!velho) continue;
      const x0 = cx * TAMANHO_CHUNK, z0 = cz * TAMANHO_CHUNK;
      // Um novo deste chunk ainda montando fica velho também: sai da fila.
      const antigo = tirarDaFila(filaRefeitos, chave, lote);
      if (antigo) filaDescarte.push({ passos: antigo.novo.passosDescarte(), proximo: 0 });
      // B13 (2026-12-14): fora do campo da janela atual, o chunk que a janela
      // em preparo usa é refeito com o campo dela (já com o selo); antes ficava
      // com a normal da divisa velha até ser despejado.
      const fonte = cobre(atual.mapa, x0, z0)
        ? { mapa: atual.mapa, vegetacao: atual.vegetacao }
        : outras.find((o) => cobre(o.mapa, x0, z0));
      if (!fonte) {
        if (velho.usos > 0) continue;
        cache.delete(chave);
        velho.grupo.removeFromParent();
        marcarChao();
        filaDescarte.push({ passos: velho.passosDescarte(), proximo: 0 });
        continue;
      }
      let memo = memoPorMapa.get(fonte.mapa);
      if (!memo) memoPorMapa.set(fonte.mapa, (memo = new Map()));
      const novo = criarChunk(cx, cz, fonte.mapa, fonte.vegetacao, null, memo);
      const entrada: ChunkRefeito = { chave, velho, novo, lote };
      filaRefeitos.push(entrada);
      refeitos++;
      if (preparoDeChunks) {
        let grupo = porMapa.get(fonte.mapa);
        if (!grupo) porMapa.set(fonte.mapa, (grupo = []));
        grupo.push({ cx, cz, entrada, memo });
      }
    }
    // M-L6: grama, relevo, margem, lâmina e flora dos chunks refeitos vêm do
    // Worker; enquanto não chegam, o chunk espera na fila (a nuvem cobre).
    // Sem Worker, ou se ele falhar ou demorar, monta aqui, como antes.
    const pedir = preparoDeChunks;
    if (pedir) {
      const selos = edicoesRelevo().map((e) => ({ ...e }));
      for (const [mapaFonte, grupo] of porMapa) {
        const desde = performance.now();
        const aguardando = new Set(grupo.map((g) => g.entrada));
        for (const g of grupo) g.entrada.espera = () => aguardando.has(g.entrada) && performance.now() - desde < ESPERA_REFEITO_MS;
        const ok = pedir([mapaFonte.origem[0], mapaFonte.origem[1]], grupo.map((g) => [g.cx, g.cz]), selos, (dados) => {
          for (const g of grupo) {
            aguardando.delete(g.entrada);
            if (!dados || !filaRefeitos.includes(g.entrada)) continue;
            for (const ch of dados.chunksMapa ?? []) if (!g.memo.has(chaveDe(ch.cx, ch.cz))) g.memo.set(chaveDe(ch.cx, ch.cz), ch);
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
    }
    return refeitos;
  };

  /** M-L9: o chunk refeito pronto troca o velho no cache, na tela e nas janelas vivas. */
  const trocarRefeito = ({ chave, velho, novo }: ChunkRefeito): void => {
    novo.usos = velho.usos;
    cache.set(chave, novo);
    for (const trocar of trocasVivas) trocar(velho, novo);
    // L4: o velho podia ainda não estar na cena (chunk da janela atual montando).
    if (velho.grupo.parent === chunksGrupo || conteudoAtual?.chunks.includes(novo)) chunksGrupo.add(novo.grupo);
    velho.grupo.removeFromParent();
    marcarChao();
    filaDescarte.push({ passos: velho.passosDescarte(), proximo: 0 });
  };

  /** Caminho síncrono (boot e fallback): monta tudo e troca. */
  const montar = (
    novoMapa: MapaGerado,
    novoMundo: Mundo,
    vegetacaoDados?: VegetacaoMapa
  ): VegetacaoMapa => {
    const dadosVegetacao = vegetacaoDados ?? gerarVegetacaoDaJanela(novoMapa);
    // A grama dos chunks que faltam, numa região só (o boot paga uma vez).
    const faltando = chunksDaJanela(novoMapa.origem[0], novoMapa.origem[1]).filter(
      ([cx, cz]) => !cache.has(chaveDe(cx, cz))
    );
    // Com o campo da janela (T6: já editado), a grama planta no chão de verdade.
    const gramaChunks = gramaDosChunks(faltando, novoMapa.semente, undefined, novoMapa.relevo, estiloChao, { vegetacao: dadosVegetacao, densidadeSub: DENSIDADE_SUB_BOSQUE_JOGO, densidadeArvores: DENSIDADE_ARVORES_JOGO });
    novoMapa.edicoesGrama = (novoMapa.relevo as CampoEditavel | undefined)?.edicoes ?? 0;
    const prep = criarConteudo(novoMapa, novoMundo, { vegetacao: dadosVegetacao, gramaChunks });
    while (!prep.passo(Infinity)) {
      // monta até o fim
    }
    aplicar(prep);
    return dadosVegetacao;
  };

  // AC18 (`aquecer_programas`): o desenho de aquecimento do boot desenha
  // também a flora de todos os materiais (uma instância degenerada de cada,
  // `montarAquecimento`) e a sombra das moitas, com as variantes do
  // esmaecer vestidas em todo lançador: os programas da primeira troca e da
  // espécie que a janela do boot não tem compilam atrás da tela de carregamento.
  registrarAquecimento('flora-e-esmaecer', () => {
    // Duas cópias: uma com a sombra de sempre (os programas de profundidade de
    // cada material) e outra vestida com o esmaecer (as variantes), como os
    // chunks da janela (o mesmo caminho da troca).
    const grupo = new THREE.Group();
    grupo.name = 'aquecer-programas';
    const vestido = new THREE.Group();
    vestido.name = 'aquecer-programas-esmaecer';
    grupo.add(vestido);
    const soltar: Array<() => void> = [];
    for (const alvo of [grupo, vestido]) {
      const flora = sistemaFlora?.montarAquecimento() ?? null;
      if (flora) {
        if (alvo === vestido) marcarEsmaecivel(flora.grupo);
        alvo.add(flora.grupo);
        soltar.push(() => flora.descartar());
      }
      const casca = malhaSombraMoitas(new Float32Array(4 * PASSO_SOMBRA_MOITA));
      if (casca) {
        if (alvo === vestido) marcarEsmaecivel(casca);
        alvo.add(casca);
        soltar.push(() => casca.geometry.dispose());
      }
    }
    if (MONTANHA.ligada) for (const alvo of [grupo, vestido]) {
      const pedras = sistemaGrama.pedrasDeAquecer();
      if (alvo === vestido) marcarEsmaecivel(pedras.grupo);
      alvo.add(pedras.grupo);
      soltar.push(pedras.soltar);
    }
    const folhas = sistemaGrama.folhasDeAquecer();
    grupo.add(folhas.grupo);
    soltar.push(folhas.soltar);
    conteudo.add(grupo);
    esmaecer.entrar([vestido, chunksGrupo], performance.now(), true);
    return {
      // Vestir de novo marca as variantes (`needsUpdate`), como na troca: o
      // segundo desenho compila a delas com a gêmea indexada da sombra.
      entre: () => {
        esmaecer.concluir();
        esmaecer.entrar([vestido, chunksGrupo], performance.now(), true);
      },
      desfazer: () => {
        esmaecer.concluir();
        grupo.removeFromParent();
        for (const f of soltar) f();
      },
    };
  });

  // Janela inicial: a tela de carregamento paga o custo uma vez.
  // M-L3 (2026-12-14): com os dados do Worker (grama, relevo, margem, lâmina
  // e flora dos 25 chunks), a thread principal só monta as malhas, em fatias
  // que devolvem a vez ao navegador; sem eles, o caminho síncrono de sempre.
  // Lote 8: as geometrias da flora antes de esperar o Worker (o tempo dele cobre).
  if (sistemaFlora && assetFlora) {
    const t = performance.now();
    const malhas = aquecerGeometriasFlora(sistemaFlora, assetFlora);
    console.log('GALAPAGO_BOOT', { aquecerFlora: malhas, ms: Number((performance.now() - t).toFixed(1)) });
  }
  const dadosBoot = opcoes.preparo ? await opcoes.preparo(resumoFloraCena) : null;
  if (dadosBoot) {
    const t0 = performance.now();
    mapa.edicoesGrama = (mapa.relevo as CampoEditavel | undefined)?.edicoes ?? 0;
    const prep = criarConteudo(mapa, mundo, {
      vegetacao,
      gramaChunks: dadosBoot.gramaChunks,
      ...(dadosBoot.chunksMapa ? { chunksMapa: dadosBoot.chunksMapa } : {}),
      ...(dadosBoot.margens ? { margens: dadosBoot.margens } : {}),
      ...(dadosBoot.floras ? { floras: dadosBoot.floras } : {}),
    });
    let fatias = 0;
    let maiorFatia = 0;
    for (;;) {
      const t = performance.now();
      const pronto = prep.passo(FATIA_BOOT_MS);
      maiorFatia = Math.max(maiorFatia, performance.now() - t);
      fatias++;
      if (pronto) break;
      await ceder();
    }
    aplicar(prep);
    console.log('GALAPAGO_BOOT', {
      worker: true,
      workerMs: dadosBoot.ms.totalMs,
      montagemMs: Number((performance.now() - t0).toFixed(1)),
      fatias,
      maiorFatiaMs: Number(maiorFatia.toFixed(1)),
    });
  } else {
    montar(mapa, mundo, vegetacao);
  }

  const worldX = origem[0] + opcoes.inicio.x / 32;
  const worldZ = origem[1] + opcoes.inicio.y / 32;
  const chaoInicio = alturaDoPonto(mapa, worldX, worldZ);
  const { wolf } = await carregarLobo(scene, worldX, worldZ, chaoInicio);
  wolf.pelo = criarEstiloCriatura(wolf.root, estiloCena.criatura, estiloCena.artistico.loboNeve);

  const sunDir = new THREE.Vector3(-34, 58, 26).normalize();
  const target = new THREE.Vector3(worldX, 0, worldZ);
  const updateSun = (focus: THREE.Vector3): void => {
    target.copy(focus);
    sun.target.position.copy(target);
    sun.position.copy(target).addScaledVector(sunDir, 70);
    sun.target.updateMatrixWorld();
    sun.shadow.camera.updateMatrixWorld();
  };
  updateSun(new THREE.Vector3(worldX, 0, worldZ));

  const cena: CenaJanela = {
    group: grupo,
    wolf,
    wind,
    sun,
    hemi,
    sunDir,
    nuvens,
    chao,
    get grama(): Grama {
      if (!conteudoAtual) throw new Error('grama indisponível');
      return conteudoAtual.grama;
    },
    folhagem,
    oclusao,

    updateSun,
    alturaChao(x: number, z: number): number {
      const mapaAtual = conteudoAtual?.mapa ?? mapa;
      return alturaDoPonto(mapaAtual, x, z);
    },
    get origem(): [number, number] {
      return [origem[0], origem[1]];
    },
    get vegetacao(): VegetacaoMapa {
      return vegetacao;
    },
    get flora(): CenaFlora | null {
      return conteudoAtual?.flora ?? null;
    },
    caidas(): FormaCaida[] {
      if (!conteudoAtual) return [];
      // A lista achatada muda só com a janela ou com a de algum chunk (trocada inteira).
      const chunks = conteudoAtual.chunks;
      let igual = memoCaidas.chunks === chunks && memoCaidas.listas.length === chunks.length;
      for (let i = 0; igual && i < chunks.length; i++) igual = memoCaidas.listas[i] === chunks[i].caidas;
      if (!igual) {
        memoCaidas.chunks = chunks;
        memoCaidas.listas = chunks.map((c) => c.caidas);
        memoCaidas.lista = chunks.flatMap((c) => c.caidas);
      }
      return memoCaidas.lista;
    },
    obstaculosAgua(): ObstaculoAgua[] {
      if (!conteudoAtual) return [];
      // N1: a lista achatada muda só com a janela ou com a lista de algum
      // chunk (cada uma é trocada inteira, nunca mexida): parada, é a mesma.
      const chunks = conteudoAtual.chunks;
      let igual = memoObstaculos.chunks === chunks && memoObstaculos.listas.length === chunks.length;
      for (let i = 0; igual && i < chunks.length; i++) igual = memoObstaculos.listas[i] === chunks[i].obstaculosAgua;
      if (!igual) {
        memoObstaculos.chunks = chunks;
        memoObstaculos.listas = chunks.map((c) => c.obstaculosAgua);
        memoObstaculos.lista = chunks.flatMap((c) => c.obstaculosAgua);
      }
      return memoObstaculos.lista;
    },
    colisoresCorpo(): readonly ColisorMundo[] {
      if (!conteudoAtual) return [];
      // a lista nova só quando a janela ou a lista de algum chunk muda
      const chunks = conteudoAtual.chunks;
      let igual = memoColisores.chunks === chunks && memoColisores.listas.length === chunks.length;
      for (let i = 0; igual && i < chunks.length; i++) igual = memoColisores.listas[i] === chunks[i].colisoresCorpo;
      if (!igual) {
        memoColisores.chunks = chunks;
        memoColisores.listas = chunks.map((c) => c.colisoresCorpo);
        memoColisores.lista = chunks.flatMap((c) => c.colisoresCorpo);
      }
      return memoColisores.lista;
    },
    abrigosPlantas(): readonly PlantaChao[] {
      if (!conteudoAtual) return [];
      // a lista nova só quando a janela ou a lista de algum chunk muda
      const chunks = conteudoAtual.chunks;
      let igual = memoAbrigos.chunks === chunks && memoAbrigos.listas.length === chunks.length;
      for (let i = 0; igual && i < chunks.length; i++) igual = memoAbrigos.listas[i] === chunks[i].abrigos;
      if (!igual) {
        memoAbrigos.chunks = chunks;
        memoAbrigos.listas = chunks.map((c) => c.abrigos);
        memoAbrigos.lista = chunks.flatMap((c) => c.abrigos);
      }
      return memoAbrigos.lista;
    },
    get chunksGuardados(): number {
      return cache.size;
    },
    chunksFaltando(origemX: number, origemZ: number): Array<[number, number]> {
      return chunksDaJanela(origemX, origemZ).filter(([cx, cz]) => !cache.has(chaveDe(cx, cz)));
    },
    get ultimaMedicao(): MedicaoJanela | null {
      return ultimaMedicao;
    },
    get conteudoAtual(): ConteudoJanela | null {
      return conteudoAtual;
    },
    get grupoConteudo(): THREE.Group {
      return conteudo;
    },
    get grupoChunks(): THREE.Group {
      return chunksGrupo;
    },
    atualizar(novoMapa: MapaGerado, novoMundo: Mundo, dados?: VegetacaoMapa): VegetacaoMapa {
      return montar(novoMapa, novoMundo, dados);
    },
    preparar(novoMapa: MapaGerado, novoMundo: Mundo, dados: DadosConteudo): ConteudoJanela {
      return criarConteudo(novoMapa, novoMundo, dados);
    },
    aplicar(prep: ConteudoJanela): void {
      aplicar(prep);
    },
    refazerChunks(
      lista: ReadonlyArray<readonly [number, number]>,
      outras?: ReadonlyArray<{ mapa: MapaGerado; vegetacao: VegetacaoMapa }>
    ): number {
      return refazerChunks(lista, outras);
    },
    ligarPreparoDeChunks(pedir: PreparoDeChunks | null): void {
      preparoDeChunks = pedir;
    },
    processarRefeitos(orcamentoMs = 4): number {
      if (!filaRefeitos.length) return 0;
      const t0 = performance.now();
      const feito = executarRefeitos(
        filaRefeitos,
        orcamentoMs,
        (r) => cache.get(r.chave) === r.velho,
        trocarRefeito,
        (r) => filaDescarte.push({ passos: r.novo.passosDescarte(), proximo: 0 })
      );
      const ms = performance.now() - t0;
      // Um job sozinho passando do orçamento (a margem perto da água) aparece aqui.
      if (ms > 16) {
        console.log('GALAPAGO_REFEITOS', { ...feito, restantes: filaRefeitos.length, ms: Number(ms.toFixed(1)) });
      }
      return feito.trocados;
    },
    get refeitosPendentes(): number {
      return filaRefeitos.length;
    },
    chaoDaSombra,
    marcarChaoDaSombra: marcarChao,
    porFloraDeAquecer: () => {
      const flora = sistemaFlora?.montarAquecimento() ?? null;
      if (!flora) return () => {};
      // As lajes e as pedras da montanha também, que a janela pode não ter.
      const pedras = MONTANHA.ligada ? sistemaGrama.pedrasDeAquecer() : null;
      if (pedras) conteudo.add(pedras.grupo);
      conteudo.add(flora.grupo);
      return () => {
        flora.grupo.removeFromParent();
        flora.descartar();
        pedras?.soltar();
      };
    },
    blocosSombra,
    garantirChunk(cx: number, cz: number, fonte: FonteChunk, dados?: DadosDoChunk): boolean {
      const chave = chaveDe(cx, cz);
      const c = cache.get(chave);
      if (!c) {
        cache.set(
          chave,
          criarChunk(cx, cz, fonte.mapa, fonte.vegetacao, dados?.lote ?? null, memoCena, dados?.agua, dados?.flora, dados?.baseSelos, !!dados)
        );
        return !!dados;
      }
      return dados ? c.receberDados(dados) : false;
    },
    chunkMontado(cx: number, cz: number): boolean {
      return cache.get(chaveDe(cx, cz))?.pronto ?? false;
    },
    chunkTemDados(cx: number, cz: number): boolean {
      const c = cache.get(chaveDe(cx, cz));
      return !!c && (c.pronto || c.iniciado || c.temDados);
    },
    passoChunks(orcamentoMs: number, ordem: ReadonlyArray<readonly [number, number]>, obrigatorio = true): number {
      const t0 = performance.now();
      let jobs = 0;
      zerarPico();
      proximo: for (const [cx, cz] of ordem) {
        const c = cache.get(chaveDe(cx, cz));
        // Sem dados do Worker nem a grama plantada aqui (`plantarAntes`) o chunk espera: o plantio custa 200–400 ms no celular.
        if (!c || c.pronto || !(c.temDados || c.iniciado || c.plantado)) continue;
        while (!c.pronto) {
          const gasto = performance.now() - t0;
          const k = c.proximoJob;
          if ((jobs > 0 || !obrigatorio) && gasto + (ESTIMATIVA_JOB[k] ?? 0) > orcamentoMs) return jobs;
          // Este espera, e o seguinte da lista anda.
          if (c.esperaQuadro()) continue proximo;
          const tj = performance.now();
          c.passoJob();
          const ms = performance.now() - tj;
          ESTIMATIVA_JOB[k] = ESTIMATIVA_JOB[k] === undefined ? ms : ESTIMATIVA_JOB[k] + (ms - ESTIMATIVA_JOB[k]) * PESO_ESTIMATIVA;
          notarPico(k, ms, c);
          jobs++;
        }
        aoTerminarChunk(c);
      }
      return jobs;
    },
    plantioEspera(cx: number, cz: number): boolean {
      const x0 = cx * TAMANHO_CHUNK - LE_EM_VOLTA, z0 = cz * TAMANHO_CHUNK - LE_EM_VOLTA, lado = TAMANHO_CHUNK + 2 * LE_EM_VOLTA;
      return opcoes.esperaPlantio?.(x0, z0, x0 + lado, z0 + lado) ?? false;
    },
    plantarAntes(cx: number, cz: number, fonte: FonteChunk, orcamentoMs: number): boolean {
      zerarPico();
      const c = noCache(cx, cz, fonte), t = performance.now();
      if (c.plantado) return true;
      const feito = c.plantar(t + orcamentoMs);
      notarPico(JOB_PLANTIO, performance.now() - t, c);
      return feito;
    },
    montarChunkJa(cx: number, cz: number, fonte: FonteChunk): void {
      const c = noCache(cx, cz, fonte);
      zerarPico();
      for (;;) {
        const k = c.proximoJob;
        const tj = performance.now();
        const pronto = c.passoJob();
        notarPico(k, performance.now() - tj, c);
        if (pronto) break;
      }
      aoTerminarChunk(c);
    },
    picoPasso,
    guardarMapa(chunks: readonly ChunkMapa[]): void {
      for (const ch of chunks) {
        const chave = chaveDe(ch.cx, ch.cz);
        if (!memoCena.has(chave)) memoCena.set(chave, ch);
      }
    },
    protegerChunks(chaves: ReadonlySet<string>): void {
      protegidos = chaves;
    },
    soltarDadosVelhos(cx: number, cz: number): boolean {
      return cache.get(chaveDe(cx, cz))?.soltarDadosVelhos() ?? false;
    },
    refeitoPendente(cx: number, cz: number): boolean {
      // L4: chamado por chunk e por quadro pela fila: sem fila, sem conta.
      if (!filaRefeitos.length) return false;
      const chave = chaveDe(cx, cz);
      return filaRefeitos.some((r) => r.chave === chave);
    },
    descartarConteudo(prep: ConteudoJanela): void {
      // DECISÃO: a janela descartada (previsão furada) entra na fila de ETAPAS,
      // não é solta na hora. Ela costuma ter pouco montado — as etapas viram
      // no-op —, mas quando a discordância acontece com a janela quase pronta
      // soltar tudo de uma vez era justamente o engasgo que a fila evita.
      prep.grupo.removeFromParent();
      prep.liberar();
      filaDescarte.push({ passos: prep.passosDescarte(), proximo: 0 });
      despejar();
    },
    processarDescarte(orcamentoMs = 2): number {
      // AC13: o esmaecer anda a cada quadro (o `main` chama o descarte todo quadro).
      esmaecer.quadro(performance.now());
      if (!filaDescarte.length) return 0;
      const t0 = performance.now();
      const { janelas, etapas } = executarDescarte(filaDescarte, orcamentoMs);
      const ms = performance.now() - t0;
      // O descarte é o único trabalho que fica para os quadros seguintes ao
      // shift; se um dia pesar, este log mostra (fora do quadro da troca). Antes
      // ele soltava no mínimo UMA janela por quadro; agora conta etapas.
      if (ms > 10) {
        console.log('GALAPAGO_DESCARTE', {
          janelas,
          etapas,
          restantes: filaDescarte.length,
          ms: Number(ms.toFixed(1)),
        });
      }
      return janelas;
    },
  };
  return cena;
}
