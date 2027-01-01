/**
 * GRAMA — O LOTE DE INSTÂNCIAS (lado puro, sem `three`).
 *
 * O semeio da grama era a etapa mais cara do shift: campos de densidade/altura
 * (8×8 amostras por célula) e ~114 mil instâncias (cartões + cerdas + flores).
 * Aqui ele fica PURO e destacado da camada de desenho:
 *
 * 1. `prepararCamposGramaAosPoucos` monta a máscara e os quatro campos que o semeio lê.
 * 2. `instanciarGramaAosPoucos` semeia as três camadas e devolve as MATRIZES de
 *    instância já compostas em `Float32Array` (coluna a coluna, o mesmo layout
 *    do `InstancedBufferAttribute` do three).
 *
 * Por que matrizes puras: o mesmo lote pode ser calculado num Worker (fora do
 * quadro) e a camada de desenho só embrulha os buffers num `InstancedMesh`.
 * Nada aqui usa DOM, `three` ou `Math.random`; a semente é fixa e a mesma
 * janela dá sempre as mesmas matrizes — a grama não pisca no streaming.
 */

import {
  alturaEm,
  bloqueioGrama,
  campoAgua,
  campoAltura,
  campoDensidadeAosPoucos,
  campoInterior,
  lerFlor,
  lerGrama,
  mascaraGrama,
  medidasDe,
  semearCartoesAosPoucos,
  semearFlores,
  semearTufosAosPoucos,
  type Campo,
  type Cartao,
  type Flor,
  type Tufo,
} from './vegetacao';
import relevoJson from '../../../dados/relevo.json';
import type { AosPoucos } from './aos_poucos';
import { clamp01, ruidoValor, smoothstep } from './mapa/ruido';
import { CARTAO_JUNCO, JUNCO_ENTERRA, quadrosDoJunco, tufosDoCartao, type CartaoBeira } from './mapa/beira_plantas';
import { chaveDoPe, fioNaBorda, fiosSoltos, painelNaBorda, TOUCEIRA, type NaBorda } from './grama_borda';
import type { ParamsEstiloGrama } from './grama_estilo';
import type { LoteFolhas } from './mapa/folhas_chao';
import type { CartaoSolto, TufoSolto } from './arvore_deitada';
import type { LotePedras } from './mapa/chao_pedras';

/** O que a cena sabe do terreno além das células (2026-11-30). */
export interface GramaOpcoes {
  /** Legenda `terrenos.json`: dá a `altura` (em níveis) de cada símbolo. */
  terrenos?: unknown;
  /** Y do nível 1 (chão andável). A cena detalhada tem 0; a gerada, 0,4. */
  yNivel1?: number;
  /**
   * Nível por célula (linhas `z`) da janela procedural. Vence a legenda: uma
   * célula `,` pode estar no nível 1 ou 8, e a grama precisa nascer no piso
   * certo. Mar (0) fica sem dado.
   */
  niveis?: number[][];
}

/** O que o semeio precisa do mapa: máscara + campos contínuos. */
export interface CamposGrama {
  largura: number;
  altura: number;
  /** Canto de MUNDO do canto local `[0,0]` (o mesmo do chão). */
  origem: [number, number];
  /** 1 byte por célula: 255 onde a célula é grama. */
  mascara: Uint8Array;
  /** 1 byte por célula: água/rocha/areia/vau, onde nem a franja nasce. */
  bloqueio: Uint8Array;
  densidade: Campo;
  interior: Campo;
  agua: Campo;
  alturaCampo: Campo;
}

/** Lado do balde de desenho da grama, em células (o mesmo do chunk do mapa). */
export const LADO_BALDE_GRAMA = 16;

/**
 * BALDES (2026-12-03): as instâncias de cada camada vêm ORDENADAS por balde
 * de `LADO_BALDE_GRAMA` células, para a cena desenhar uma malha por balde com
 * a sua caixa — a câmera descarta o que está fora da tela. Antes as três
 * camadas eram três malhas do tamanho da janela, desenhadas inteiras sempre.
 *
 * `cortesX[b]..cortesX[b+1]` são as instâncias do balde `b = bz * colunas + bx`
 * na camada X; `yMin[b]`/`yMax[b]` cobrem a altura de plantio das três.
 */
export interface BaldesGrama {
  colunas: number;
  linhas: number;
  lado: number;
  cortesCartoes: Uint32Array;
  cortesTufos: Uint32Array;
  cortesFlores: Uint32Array;
  /** N3b: os cartões dos molhos de junco e ciperácea. */
  cortesBeira: Uint32Array;
  yMin: Float32Array;
  yMax: Float32Array;
  /**
   * L2.1/C7: o alcance real da forma em repouso por camada (cartões, tufos,
   * flores, beira) e balde, `EXTENSAO_POR_BALDE` números cada
   * (`sim/grama_caixas`). Só o lote por chunk tem; sem ela a vista usa a
   * folga fixa.
   */
  extensao?: Float32Array;
  /**
   * L2.1: só no lote do chunk (`sim/mapa/repartir_grama`, um balde de 16 u): os
   * cortes, os y e a extensão são por TRECHO contíguo da ordem do balde, e
   * aqui vem o retângulo das posições de cada trecho (x0, z0, x1, z1 de
   * mundo, piso das células; 0 no trecho vazio).
   */
  trechos?: Float32Array;
}

/** Quatro buffers de matriz (n × 16) e as contagens de cada camada. */
export interface LoteGrama {
  matrizesCartoes: Float32Array;
  cartoes: number;
  matrizesTufos: Float32Array;
  tufos: number;
  matrizesFlores: Float32Array;
  flores: number;
  /**
   * N3b: a camada da beira — cartões cruzados dos molhos de junco e
   * ciperácea (`sim/mapa/beira_plantas.cartoesDaBeira`). `tonsBeira` tem 3
   * números por cartão (vira o `instanceColor`): o tipo (coluna do atlas), a
   * variação de tom e o par (`CartaoBeira.par`; 0 nos outros).
   */
  matrizesBeira: Float32Array;
  tonsBeira: Float32Array;
  /**
   * R5b (pedido na 0.1.77): 1 número por cartão da beira — o nível da água em volta do
   * junco (`NaN` sem água perto e nos outros cartões). A sombra do facho
   * deita na superfície quando o pé está submerso. Ausente em lote antigo.
   */
  aguaBeira?: Float32Array;
  /**
   * B40: a faixa escura da água ao longo da touceira de junco do chunk
   * (`sim/mapa/abrigo_junco.faixaDoJunco`: triângulos soltos, 6 números por
   * vértice). Ausente sem junco com água perto.
   */
  faixaJunco?: Float32Array;
  beira: number;
  /** MA3b: a pedra solta do chão da montanha (`sim/mapa/chao_pedras`). Ausente fora dela. */
  pedras?: LotePedras;
  /** R32: as folhas que caem no chunk no outono (`sim/mapa/folhas_chao`). Ausente sem árvore que as perca. */
  folhas?: LoteFolhas;
  baldes: BaldesGrama;
  /**
   * L2.3: o estilo estático por instância (`sim/grama_estilo`), 2 números
   * (quente, terra) por cartão e por tufo, na ordem das matrizes. Ausente: o
   * lote não foi estilizado (a vista estiliza na montagem).
   */
  estiloCartoes?: Float32Array;
  estiloTufos?: Float32Array;
  /** L2.3: os números do estilo com que `estiloCartoes`/`estiloTufos` foram feitos. */
  estiloDe?: ParamsEstiloGrama;
  /** B87: a semente do mundo do lote do chunk: o tom do lugar (`estilo_no_lugar`) sai dela. */
  semente?: number;
  /** Os pés (`chaveDoPe`) na borda da beira, e quanto cada um leva a cor da terra (0 a 1). */
  peNaLama?: ReadonlyMap<number, number>;
  /** R36: os pés (`x,z` em float32) dos tufos e cartões das touceiras: têm terra própria, e a clareira não os tira. */
  touceiras?: ReadonlySet<string>;
  /** L2.3: quantas instâncias saíram por `some = 1` (contador). */
  estiloSumiram?: number;
}

/**
 * Fator da margem viva abaixo do qual a grama não nasce (A8b). Chão da beira
 * (2026-12-13): o MESMO limiar para os fios e o tapete — antes o cartão
 * sumia em 0,8 e o fio só em 0,3, e na faixa entre os dois o solo ficava nu
 * com fios curtos soltos por cima. Onde a grama some, some inteira; a borda
 * é recortada por um ruído de ~0,6 u (`RECORTE`), não por fios avulsos.
 */
export const GRAMA_SOME = 0.45;
/** Largura do recorte: o limiar anda ± metade disto. */
export const RECORTE = 0.25;
const S_RECORTE = 71057;
/** A grama de altura `k` (0..1) ainda nasce neste ponto da borda? O ruído de posição leva junto o fio e o cartão vizinhos. */
export const gramaNaBorda = (k: number, x: number, z: number, some = GRAMA_SOME): boolean => recortada(k, x, z) >= some;
const recortada = (k: number, x: number, z: number): number => k + (ruidoValor(x / 0.6, z / 0.6, S_RECORTE) - 0.5) * RECORTE;
/** CB3: fração dos fios que somem no miolo do trilho do bebedouro. */
const TRILHO_RALEIA = 0.65;
const S_GASTO = 71093;
/** Quanto o cartão encolhe no limiar (encolhido demais vira borrão). */
const CARPETE_BASE = 0.7;

export interface OpcoesInstanciar {
  /**
   * Altura do chão em unidades de mundo (T2 do relevo): quando dada, a grama
   * nasce nela (2 cm abaixo) em vez do campo de altura por nível. É a MESMA
   * consulta triangular da malha do terreno, então a grama não flutua nem
   * afunda na encosta.
   */
  alturaChao?: (x: number, z: number) => number;
  /** R62: o chão que vale também fora do campo, para o segundo tufo da moita na divisa. Sem ele, `alturaChao`. */
  chaoExato?: (x: number, z: number) => number;
  /**
   * Margem viva (A8b): fator 0..1 da grama pela distância REAL à linha d'água
   * (0 na água, 1 longe dela). Dado, ele substitui o corte pela célula `~`: a
   * grama encolhe aos poucos até a beira em vez de parar num degrau.
   */
  pertoDaAgua?: (x: number, z: number) => number;
  /** A grama pode acabar a um cartão deste ponto, pela água, pela lama ou pela praia? Só ali se procura a borda (`grama_borda`). */
  acabaPerto?: (x: number, z: number) => boolean;
  /** A borda da beira se desfaz em fio solto: pode nascer um no ponto? */
  soltaNaBeira?: (x: number, z: number) => boolean;
  /**
   * `pertoDaAgua` em duas partes: `fator`, sem a trilha de bicho, e `trilha`, quanto da grama ela deixa. O fio solto procura a linha
   * sem ela, que não é o fim do gramado: ele some na terra dela e onde o único painel por perto estava nela; o painel e a cerda se desfazem também nela. Sem isto, não há trilha.
   */
  linhaDaBeira?: { fator: (x: number, z: number) => number; trilha: (x: number, z: number) => number };
  /** As células da região, em volta dos chunks pedidos, que são só vizinhança: a planta que nasce nelas sai depois, e a borda não a trata. */
  vizinhanca?: number;
  /** O ponto está em terra, fora do alcance da onda? */
  secoNaBeira?: (x: number, z: number) => boolean;
  /**
   * Gramado até a água (R1): 0..1, quanto o fio deita — 1 na água rasa. O
   * fio tomba até `DEITA_MAX` para um lado sorteado (o vento e a pegada do
   * shader continuam sobre ele).
   */
  deitarNaAgua?: (x: number, z: number) => number;
  /**
   * Beira exuberante (CB2): fator da altura da grama perto da água (1 longe;
   * maior rente a ela; baixo na descida da lama). Multiplica a altura dos
   * fios e dos cartões; a largura cresce `CRESCE_LARGURA` disso.
   */
  crescerNaAgua?: (x: number, z: number) => number;
  /**
   * CB3: o trilho de grama gasta do bebedouro, 0..1. No miolo dele somem
   * `TRILHO_RALEIA` dos fios (sobra o tapete baixo, ralo) e as flores.
   */
  gastarNaAgua?: (x: number, z: number) => number;
  /** O ponto está debaixo de planta fechada (a urze da serra)? Ali nasce o tapete, e não a cerda, que não se veria. */
  sobPlanta?: (x: number, z: number) => boolean;
  /** LC5: quantas vezes a chance da flor vale no lugar (a clareira da mata). */
  florir?: (x: number, z: number) => number;
  /** N3b: os cartões da beira (junco e ciperácea), já abertos em molhos. */
  beira?: readonly CartaoBeira[];
  /** R36: a cova da árvore caída (sem grama) e os tufos e cartões da touceira dela (`sim/arvore_deitada`). */
  recentes?: { tira: (x: number, z: number, folga: number) => boolean; tufos: readonly TufoSolto[]; cartoes: readonly CartaoSolto[] };
}

/** CB2: fração do crescimento da altura que vai para a largura (capim cheio, não fino). */
const CRESCE_LARGURA = 0.3;
/**
 * CB2: onde a grama cresce (fator > 1), quanto do encolhimento da orla da
 * beira (`encolher`, A8b/N1) ela desfaz. Medido na CB: rente à água a orla
 * deixava o fio a ~0,37 do campo (era isso o "tapete raso"); sem desfazer,
 * nem ×2,2 passava de ~0,8–1,3 do campo.
 */
const CRESCE_DESFAZ_ORLA = 0.75;
/** O fator de crescimento é 1 longe da água, fora da grama alta (R27); a orla desfeita é proporcional a `k − 1` até 1. */
function orlaCrescida(orla: number, k: number): number {
  const c = clamp01(k - 1) * CRESCE_DESFAZ_ORLA;
  return orla + (1 - orla) * c;
}

/** Inclinação máxima (rad) do fio deitado na água rasa (R1): ~52°, a ponta ainda fura a lâmina. */
const DEITA_MAX = 0.9;

/**
 * Sem o teto de orçamento da janela (2026-12-03, decisão do operador): a
 * densidade de projeto em todo lugar. O teto espaçava a lista da JANELA
 * inteira, então a mesma área tinha grama diferente em janelas diferentes. O
 * custo é pago pelo descarte por balde (a câmera vê uma fração da janela).
 * Este teto, na prática, não corta: finito, porque o cfg só aceita finito.
 */
const SEM_TETO = 2 ** 31 - 1;

/**
 * Reordena as matrizes (n × 16) por balde, estável, e devolve os cortes.
 * `baldeDe` recebe x, z de MUNDO da instância.
 */
function ordenarPorBalde(
  matrizes: Float32Array,
  n: number,
  nb: number,
  baldeDe: (x: number, z: number) => number,
  yMin: Float32Array,
  yMax: Float32Array,
  /** N3b: um buffer paralelo (`passo` números por instância) reordenado junto. */
  extra?: { dados: Float32Array; passo: number }
): { matrizes: Float32Array; cortes: Uint32Array; extra?: Float32Array } {
  const balde = new Uint32Array(n);
  const contagem = new Uint32Array(nb + 1);
  for (let i = 0; i < n; i++) {
    const o = i * 16;
    const b = baldeDe(matrizes[o + 12], matrizes[o + 14]);
    balde[i] = b;
    contagem[b + 1]++;
    const y = matrizes[o + 13];
    if (y < yMin[b]) yMin[b] = y;
    if (y > yMax[b]) yMax[b] = y;
  }
  for (let b = 0; b < nb; b++) contagem[b + 1] += contagem[b];
  const cortes = contagem.slice();
  const saida = new Float32Array(n * 16);
  const cursor = contagem.slice(0, nb);
  const p = extra?.passo ?? 0;
  const saidaExtra = extra ? new Float32Array(n * p) : undefined;
  for (let i = 0; i < n; i++) {
    const destino = cursor[balde[i]]++;
    saida.set(matrizes.subarray(i * 16, i * 16 + 16), destino * 16);
    if (saidaExtra) saidaExtra.set(extra!.dados.subarray(i * p, i * p + p), destino * p);
  }
  return { matrizes: saida, cortes, extra: saidaExtra };
}

/** Opções do preparo dos campos (o necessário para semear no piso certo). */
export interface OpcoesCamposGrama extends GramaOpcoes {
  /** Canto de mundo do canto local `[0,0]`; padrão `X0, Z0`. */
  origem?: [number, number];
}

/**
 * Máscara + campos de borda/água/altura de uma região. É a metade "dados" da
 * grama: o preparo pode rodar num Worker e o resultado (buffers tipados)
 * atravessa para a thread principal sem tocar no desenho.
 * B115: em pedaços; parando ou não, o resultado é o mesmo.
 */
export function* prepararCamposGramaAosPoucos(celulas: string[], opcoes: OpcoesCamposGrama = {}): AosPoucos<CamposGrama> {
  const { largura, altura } = medidasDe(celulas);
  const [x0, z0] = opcoes.origem ?? [0, 0];
  const origem: [number, number] = [x0, z0];
  const bytes = mascaraGrama(celulas), bloqueio = bloqueioGrama(celulas);
  yield;
  const densidade = yield* campoDensidadeAosPoucos(bytes, largura, altura, origem);
  yield;
  const interior = campoInterior(bytes, largura, altura, origem);
  yield;
  const agua = campoAgua(celulas, origem);
  yield;
  return {
    largura,
    altura,
    origem,
    mascara: bytes.length ? bytes : new Uint8Array(1),
    bloqueio,
    densidade,
    interior,
    agua,
    alturaCampo: campoAltura(celulas, opcoes.terrenos, {
      origem,
      yNivel1: opcoes.yNivel1,
      niveis: opcoes.niveis,
    }),
  };
}

/** Composição de matriz coluna a coluna, igual a `Matrix4.compose`. */
function compor(
  out: Float32Array,
  i: number,
  x: number,
  y: number,
  z: number,
  giro: number,
  sX: number,
  sY: number,
  sZ: number,
  /** R1: tombo (rad) em volta do eixo x local — o fio deita para o z local. */
  tombo = 0
): void {
  const c = Math.cos(giro);
  const s = Math.sin(giro);
  const ct = Math.cos(tombo);
  const st = Math.sin(tombo);
  const o = i * 16;
  out[o] = sX * c;
  out[o + 1] = 0;
  out[o + 2] = -sX * s;
  out[o + 3] = 0;
  // Sem tombo, os zeros exatos de antes (nada de −0 nas matrizes).
  out[o + 4] = st ? sY * st * s : 0;
  out[o + 5] = sY * ct;
  out[o + 6] = st ? sY * st * c : 0;
  out[o + 7] = 0;
  out[o + 8] = sZ * ct * s;
  out[o + 9] = st ? -sZ * st : 0;
  out[o + 10] = sZ * ct * c;
  out[o + 11] = 0;
  out[o + 12] = x;
  out[o + 13] = y;
  out[o + 14] = z;
  out[o + 15] = 1;
}

/** Pontos por unidade da grade em que a planta da beira procura a borda, e quanto (u) ela passa da região. */
const BORDA_POR_U = 8, BORDA_FOLGA = 2;
/**
 * Nasce grama no ponto? `k`: o fator da grama já com o recorte da borda (a linha é a mesma de `gramaNaBorda`), lido uma vez por
 * ponto de uma grade do mundo (a mesma em qualquer região), só onde se pergunta: cada planta da beira pergunta dezenas de
 * vezes, quase sempre nos mesmos lugares. `aros` responde pelo ponto da grade mais perto: basta a quem só procura a linha em volta.
 */
function bordaNaGrade(k: (x: number, z: number) => number, [x0, z0]: readonly [number, number], largura: number, altura: number): { nasce: (x: number, z: number) => boolean; aros: (x: number, z: number) => boolean } {
  const nx = (largura + 2 * BORDA_FOLGA) * BORDA_POR_U + 1, nz = (altura + 2 * BORDA_FOLGA) * BORDA_POR_U + 1;
  const lido = new Float32Array(nx * nz).fill(NaN), ox = x0 - BORDA_FOLGA, oz = z0 - BORDA_FOLGA;
  const em = (i: number, j: number): number => {
    const q = j * nx + i;
    if (Number.isNaN(lido[q])) lido[q] = k(ox + i / BORDA_POR_U, oz + j / BORDA_POR_U);
    return lido[q];
  };
  // 1 com grama, 2 sem: dezenas de leituras por planta, e quase todas repetidas.
  const perto = new Uint8Array(nx * nz);
  const aros = (x: number, z: number): boolean => {
    const i = ((x - ox) * BORDA_POR_U + 0.5) | 0, j = ((z - oz) * BORDA_POR_U + 0.5) | 0, q = j * nx + i;
    return (perto[q] || (perto[q] = em(i, j) >= GRAMA_SOME ? 1 : 2)) === 1;
  };
  const nasce = (x: number, z: number): boolean => {
    const u = Math.min(nx - 1.001, Math.max(0, (x - ox) * BORDA_POR_U)), v = Math.min(nz - 1.001, Math.max(0, (z - oz) * BORDA_POR_U));
    const i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j;
    return (em(i, j) * (1 - a) + em(i + 1, j) * a) * (1 - b) + (em(i, j + 1) * (1 - a) + em(i + 1, j + 1) * a) * b >= GRAMA_SOME;
  };
  return { nasce, aros };
}

/** Até onde (u) do lugar dele o pedaço de um painel vai: o do chunk vizinho pode cair neste. */
const UMA_PLANTA = 1;

/**
 * Há painel do carpete a menos de `raio` u (até `UMA_PLANTA`) do ponto? Pelo pé do semeio, antes de a borda o partir: um chunk
 * sozinho os conhece até essa distância da touceira mais de fora que ainda deixa fio nele, e a resposta é a mesma em qualquer região.
 */
function tapeteAte(cartoes: readonly { x: number; z: number }[]): (x: number, z: number, raio: number) => boolean {
  const casas = new Map<number, number[]>(), casa = (i: number, j: number): number => i * 2 ** 26 + j;
  for (const { x, z } of cartoes) {
    const k = casa(Math.floor(x), Math.floor(z)), l = casas.get(k);
    if (l) l.push(x, z); else casas.set(k, [x, z]);
  }
  return (x, z, raio) => {
    const i = Math.floor(x), j = Math.floor(z), r2 = raio * raio;
    for (let a = i - 1; a <= i + 1; a++) for (let b = j - 1; b <= j + 1; b++) {
      const l = casas.get(casa(a, b));
      if (l) for (let n = 0; n < l.length; n += 2) if ((l[n] - x) ** 2 + (l[n + 1] - z) ** 2 < r2) return true;
    }
    return false;
  };
}

/** Tomba a instância `i` de altura `h`: o pé fica, e o topo vai para o lado da borda. */
function tombar(out: Float32Array, i: number, h: number, { tombo, dx, dz }: NaBorda): void {
  const o = i * 16, s = Math.sin(tombo) * h;
  out[o + 4] = s * dx;
  out[o + 5] = Math.cos(tombo) * h;
  out[o + 6] = s * dz;
}

/** Quantos vértices do chão por unidade: a treliça de `niveis.alturaEm`. */
const TRELICA = relevoJson.resolucao;
/** A maior subida (u por u) que a planta acompanha; dali à da parede em que a grama já sumiu, ela volta a ficar reta. */
export const ENCOSTA_MAX = 1;
const ENCOSTA_PAREDE = 1.6;
/**
 * A subida do chão (dy por u em x e em z) no triângulo do ponto, em `out`. Lê só os
 * três vértices dele: não passa da borda do campo, então vale igual em qualquer janela.
 */
export function subidaDoChao(chao: (x: number, z: number) => number, x: number, z: number, out: [number, number]): [number, number] {
  const u = x * TRELICA, v = z * TRELICA, ix = Math.floor(u), iz = Math.floor(v);
  const x0 = ix / TRELICA, z0 = iz / TRELICA, x1 = (ix + 1) / TRELICA, z1 = (iz + 1) / TRELICA;
  const a = chao(x0, z0), d = chao(x1, z1);
  if (u - ix >= v - iz) {
    const b = chao(x1, z0);
    out[0] = (b - a) * TRELICA; out[1] = (d - b) * TRELICA;
  } else {
    const s = chao(x0, z1);
    out[0] = (d - s) * TRELICA; out[1] = (s - a) * TRELICA;
  }
  return out;
}
/** Cisalha os eixos x e z locais da instância `i`: a base acompanha um plano que sobe `gx`, `gz` por u, e o eixo y não muda. */
function cisalhar(out: Float32Array, i: number, gx: number, gz: number): void {
  const o = i * 16;
  out[o + 1] += gx * out[o] + gz * out[o + 2];
  out[o + 9] += gx * out[o + 8] + gz * out[o + 10];
}
/**
 * Deita a base da instância `i` na encosta; a altura segue em pé.
 * De base horizontal, metade do cartão entrava no morro e a outra metade ficava no ar, com o chão à vista.
 */
function seguirEncosta(out: Float32Array, i: number, [sx, sz]: readonly [number, number]): void {
  // Na quina do barranco o triângulo é quase em pé: seguindo-o, o cartão esticava e ficava pendurado.
  const k = 1 - smoothstep(ENCOSTA_MAX, ENCOSTA_PAREDE, Math.hypot(sx, sz));
  cisalhar(out, i, k * sx, k * sz);
}

/** L7: o junco segue a encosta até esta inclinação do chão (dy por u de distância). */
const JUNCO_ENCOSTA_MAX = 1;

/**
 * L7 (B12, B14): a matriz de uma instância de junco. A base dos dois planos
 * segue a encosta do chão (cisalha os eixos x e z locais pelo gradiente,
 * como o que boia segue o nível) e fica `JUNCO_ENTERRA` abaixo do chão em
 * TODOS os pontos da base (pontas e meio de cada plano), então o corte reto
 * do cartão some no solo; a altura cresce o mesmo. O eixo y pende para o
 * rumo do molho (`pende`), igual nos dois planos.
 */
export function juncoNoChao(out: Float32Array, i: number, b: CartaoBeira, chao: (x: number, z: number) => number): void {
  const sY = b.altura + JUNCO_ENTERRA;
  compor(out, i, b.x, 0, b.z, b.giro, b.largura, sY, b.largura);
  const o = i * 16;
  const lim = (v: number): number => Math.max(-JUNCO_ENCOSTA_MAX, Math.min(JUNCO_ENCOSTA_MAX, v));
  const gx = lim((chao(b.x + 0.15, b.z) - chao(b.x - 0.15, b.z)) / 0.3);
  const gz = lim((chao(b.x, b.z + 0.15) - chao(b.x, b.z - 0.15)) / 0.3);
  cisalhar(out, i, gx, gz);
  const [px, pz] = b.pende ?? [0, 0];
  out[o + 4] = sY * px;
  out[o + 5] = sY * Math.sqrt(Math.max(0, 1 - px * px - pz * pz));
  out[o + 6] = sY * pz;
  let y = Infinity;
  for (const [p0, p1] of quadrosDoJunco(b)) {
    for (const t of [0, 0.25, 0.5, 0.75, 1]) {
      const x = p0[0] + (p1[0] - p0[0]) * t, z = p0[1] + (p1[1] - p0[1]) * t;
      y = Math.min(y, chao(x, z) - gx * (x - b.x) - gz * (z - b.z));
    }
  }
  out[o + 13] = y - JUNCO_ENTERRA;
}

/** B115: quantas plantas entre uma parada e a seguinte. */
const PLANTAS_POR_PASSO = 48;

/**
 * Semeia as três camadas e devolve as matrizes prontas, sem `InstancedMesh`
 * — o desenho (`criarSistemaGrama().malhas`) só copia o buffer.
 * B115: em pedaços; parando ou não, o resultado é o mesmo.
 */
export function* instanciarGramaAosPoucos(campos: CamposGrama, cfg: unknown, opcoes: OpcoesInstanciar = {}): AosPoucos<LoteGrama> {
  const g = lerGrama(cfg);
  const f = lerFlor(cfg);
  const origem = campos.origem;
  g.origem = origem;
  f.origem = origem;
  g.limite = SEM_TETO;
  g.limite_cartoes = SEM_TETO;
  f.limite = SEM_TETO;

  const perto = opcoes.pertoDaAgua, perdeGrama = opcoes.acabaPerto;
  const chao = opcoes.alturaChao;
  /** Nasce grama no ponto? O que a planta da beira pergunta em volta do pé; `naLinha`: o mesmo sem a trilha de bicho, para o fio solto. */
  let naGrama: ((x: number, z: number) => boolean) | undefined, naLinha: ReturnType<typeof bordaNaGrade> | undefined, soltaNaBorda: ((x: number, z: number) => boolean) | undefined;
  const peNaLama = new Map<number, number>();
  const marcarPe = (m: Float32Array, i: number, terra: number): void => { peNaLama.set(chaveDoPe(m[i * 16 + 12], m[i * 16 + 14]), terra); };
  /** O ponto cai nos chunks pedidos, ou a até `folga` u deles? */
  const viz = opcoes.vizinhanca ?? 0;
  const noMiolo = (x: number, z: number, folga: number): boolean =>
    x >= origem[0] + viz - folga && z >= origem[1] + viz - folga && x <= origem[0] + campos.largura - viz + folga && z <= origem[1] + campos.altura - viz + folga;
  const sub: [number, number] = [0, 0];
  const extras = {
    densidade: campos.densidade,
    interior: campos.interior,
    agua: perto ? undefined : campos.agua,
    bloqueio: campos.bloqueio,
  };
  let tufos: Array<Tufo & { borda?: NaBorda }> = yield* semearTufosAosPoucos(campos.mascara, campos.largura, campos.altura, g, extras);
  yield;
  let cartoes: Array<Cartao & { borda?: NaBorda }> = yield* semearCartoesAosPoucos(campos.mascara, campos.largura, campos.altura, g, extras);
  yield;
  let flores = semearFlores(campos.mascara, campos.largura, campos.altura, f, opcoes.florir);
  yield;
  const ficam = function* <T>(lista: T[], fica: (it: T) => boolean): AosPoucos<T[]> {
    const out: T[] = [];
    for (let i = 0; i < lista.length; i++) {
      if (i % PLANTAS_POR_PASSO === PLANTAS_POR_PASSO - 1) yield;
      if (fica(lista[i])) out.push(lista[i]);
    }
    return out;
  };
  if (viz > UMA_PLANTA) {
    // A volta só dá contexto ao semeio: o que nasce longe dos chunks pedidos não cai neles, e as contas do lugar são o caro daqui.
    const cabe = (p: { x: number; z: number }): boolean => noMiolo(p.x, p.z, UMA_PLANTA);
    tufos = tufos.filter(cabe);
    // O painel, um pouco mais longe: a touceira de centro logo fora do chunk, que deixa fio nele, também procura o dela (`tapeteAte`).
    cartoes = cartoes.filter((p) => noMiolo(p.x, p.z, UMA_PLANTA + TOUCEIRA));
    flores = flores.filter(cabe);
    yield;
  }
  if (perto) {
    // R2 (ajuste do operador): na parede de terra perto da água (o barranco)
    // não nasce grama — a encosta do chão desenhado acima de ~45° apaga o fio
    // aos poucos até ~58°.
    // Fora dos chunks pedidos o chão do campo é grampeado na borda dele: ali vale o exato, até onde os aros da última planta
    // chegam (`grama_borda`), e a divisa é a mesma dos dois lados.
    const encosta = chao
      ? (x: number, z: number): number => {
          const alto = opcoes.chaoExato && !noMiolo(x, z, -0.15) && noMiolo(x, z, UMA_PLANTA + 1.5) ? opcoes.chaoExato : chao;
          const gx = (alto(x + 0.15, z) - alto(x - 0.15, z)) / 0.3;
          const gz = (alto(x, z + 0.15) - alto(x, z - 0.15)) / 0.3;
          return 1 - smoothstep(0, 1, (Math.hypot(gx, gz) - 1) / 0.6);
        }
      : (): number => 1;
    if (perdeGrama) {
      const { fator, trilha } = opcoes.linhaDaBeira ?? { fator: perto, trilha: undefined };
      const linha = naLinha = bordaNaGrade((x, z) => {
        const k = fator(x, z), v = k > 0 ? recortada(k, x, z) : 0;
        // A encosta só tira: onde já não há grama, não se lê o chão.
        return v < GRAMA_SOME ? v : recortada(k * encosta(x, z), x, z);
      }, origem, campos.largura, campos.altura);
      // A trilha só tira: fora dela vale a resposta da linha, sem refazer a conta.
      naGrama = (trilha ? bordaNaGrade((x, z) => {
        if (!linha.aros(x, z)) return 0;
        const t = trilha(x, z);
        return t < 1 ? recortada(fator(x, z) * t * encosta(x, z), x, z) : 1;
      }, origem, campos.largura, campos.altura) : linha).aros;
    }
    // A8b: a orla da água encolhe a grama (o mesmo `orla` da borda do
    // gramado); abaixo de `GRAMA_SOME` ela sai. Flor só longe da lama.
    // O cartão do carpete encolhido vira borrão (textura minúscula): encolhe
    // pouco (`CARPETE_BASE`); os fios levam o degradê até o limiar.
    const encolher = <T extends { x: number; z: number; orla: number }>(lista: T[], some: number, base: number): AosPoucos<T[]> => ficam(lista, (it) => {
      const plano = perto(it.x, it.z);
      if (plano < 1 && !gramaNaBorda(plano, it.x, it.z, some)) return false;
      const k = plano * encosta(it.x, it.z);
      if (k >= 1) return true;
      // A borda: o mesmo limiar para fios e cartões, recortado pelo ruído.
      if (!gramaNaBorda(k, it.x, it.z, some)) return false;
      it.orla *= base + (1 - base) * k;
      return true;
    });
    tufos = yield* encolher(tufos, GRAMA_SOME, 0);
    cartoes = yield* encolher(cartoes, GRAMA_SOME, CARPETE_BASE);
    soltaNaBorda = naGrama && opcoes.soltaNaBeira ? (x, z) => opcoes.soltaNaBeira!(x, z) && encosta(x, z) > 0.7 : undefined;
    flores = yield* ficam(flores, (fl) => perto(fl.x, fl.z) > 0.7 && encosta(fl.x, fl.z) > 0.7);
  }
  const gastar = opcoes.gastarNaAgua;
  if (gastar) {
    // CB3: o trilho pisado tem fios ralos e nenhuma flor; o sorteio é pela
    // posição (o mesmo em qualquer chunk ou janela).
    tufos = yield* ficam(tufos, (t) => ruidoValor(t.x / 0.21, t.z / 0.21, S_GASTO) >= TRILHO_RALEIA * gastar(t.x, t.z));
    flores = flores.filter((fl) => gastar(fl.x, fl.z) < 0.15);
  }

  const sobPlanta = opcoes.sobPlanta;
  if (sobPlanta) tufos = yield* ficam(tufos, (t) => !sobPlanta(t.x, t.z));

  const recentes = opcoes.recentes;
  if (recentes) {
    tufos = tufos.filter((t) => !recentes.tira(t.x, t.z, 0));
    cartoes = cartoes.filter((c) => !recentes.tira(c.x, c.z, 0.05));
    flores = flores.filter((fl) => !recentes.tira(fl.x, fl.z, 0));
  }

  const plantarEm = chao
    ? (x: number, z: number): number => chao(x, z) - 0.02
    : (x: number, z: number): number => alturaEm(campos.alturaCampo, x, z) - 0.02;

  const crescer = opcoes.crescerNaAgua;
  const larguraCartao = g.cartao_largura * g.escala_cartao;
  if (naGrama && naLinha && soltaNaBorda) {
    const aros = naGrama, solta = soltaNaBorda, seco = opcoes.secoNaBeira ?? ((): boolean => true);
    const perdeu = (x: number, z: number): boolean => noMiolo(x, z, UMA_PLANTA) && perdeGrama!(x, z);
    // O solto segue as tiradas do semeio: a cova, a urze e o trilho do bebedouro, onde ele rareia como a cerda.
    const nasceSolto = (x: number, z: number): boolean => solta(x, z) && !recentes?.tira(x, z, 0) && !sobPlanta?.(x, z)
      && (!gastar || ruidoValor(x / 0.21, z / 0.21, S_GASTO) >= TRILHO_RALEIA * gastar(x, z));
    const tapete = tapeteAte(cartoes);
    const partidos: typeof cartoes = [];
    for (let i = 0; i < cartoes.length; i++) {
      if (i % PLANTAS_POR_PASSO === PLANTAS_POR_PASSO - 1) yield;
      const c = cartoes[i], w = larguraCartao * c.escala * c.orla;
      const pedacos = perdeu(c.x, c.z) ? painelNaBorda(aros, seco, c.x, c.z, w, c.giro) : null;
      if (pedacos) for (const p of pedacos) partidos.push({ ...c, x: p.x, z: p.z, giro: p.giro, borda: p.em });
      else partidos.push(c);
    }
    cartoes = partidos;
    for (let i = 0; i < tufos.length; i++) {
      if (i % PLANTAS_POR_PASSO === PLANTAS_POR_PASSO - 1) yield;
      const t = tufos[i], borda = perdeu(t.x, t.z) ? fioNaBorda(aros, t.x, t.z) : null;
      if (borda) tufos[i] = { ...t, borda };
    }
    const soltos: typeof tufos = [];
    const fora = Math.max(0, viz - UMA_PLANTA);
    for (const fios of fiosSoltos(naLinha.nasce, naLinha.aros, perdeu, nasceSolto, tapete, origem[0] + fora, origem[1] + fora, campos.largura - 2 * fora, campos.altura - 2 * fora)) {
      for (const p of fios) soltos.push({ x: p.x, z: p.z, giro: p.giro, escala: 1, orla: 1, linha: Math.floor(p.z), borda: p.em });
      if (soltos.length % PLANTAS_POR_PASSO < fios.length) yield;
    }
    // Linha a linha, como o semeio: o trecho do chunk é um pedaço seguido da lista. A linha é a da célula, não a do pé: a ordem
    // dos que já estavam não muda, e é a mesma em qualquer região.
    if (soltos.length) tufos = [...tufos, ...soltos].sort((p, q) => p.linha! - q.linha!);
  }
  // --- carpete -------------------------------------------------------------
  const alturaCartao = g.cartao_altura * g.escala_cartao;
  const painel = recentes?.cartoes ?? [], totalCartoes = cartoes.length + painel.length;
  const matrizesCartoes = new Float32Array(totalCartoes * 16);
  for (let i = 0; i < cartoes.length; i++) {
    if (i % PLANTAS_POR_PASSO === PLANTAS_POR_PASSO - 1) yield;
    const c = cartoes[i];
    // Espelhar a largura em metade dos cartões dobra a variedade da textura
    // (a mesma 128×128 serve sem repetir o padrão no olho).
    const espelho = i % 2 === 0 ? 1 : -1;
    const k = crescer ? crescer(c.x, c.z) : 1;
    const kw = 1 + CRESCE_LARGURA * (k - 1);
    // `orla` < 1 na fronteira do gramado: o painel de 1,05 unidade vira um tufo
    // pequeno e a borda deixa de ler como recorte de billboard.
    const orla = orlaCrescida(c.orla, k);
    const w = Math.max(0.05, larguraCartao * c.escala * orla * kw * (c.borda?.larg ?? 1)) * espelho;
    const h = Math.max(0.02, alturaCartao * c.altura * orla * k * (c.borda?.alto ?? 1));
    compor(matrizesCartoes, i, c.x, plantarEm(c.x, c.z), c.z, c.giro, w, h, Math.abs(w));
    if (c.borda) { tombar(matrizesCartoes, i, h, c.borda); marcarPe(matrizesCartoes, i, c.borda.terra); }
    if (chao) seguirEncosta(matrizesCartoes, i, subidaDoChao(chao, c.x, c.z, sub));
  }
  // O carpete e os tufos da touceira crescem o mesmo que a grama do lugar dela.
  const noLugar = (s: TufoSolto): number => (crescer ? Math.max(1, crescer(s.x, s.z)) : 1);
  painel.forEach((s, i) => compor(matrizesCartoes, cartoes.length + i, s.x, s.y, s.z, s.giro,
    larguraCartao * s.tam * (i % 2 ? -1 : 1), alturaCartao * s.alto * noLugar(s), larguraCartao * s.tam, s.tombo));

  // --- cerdas --------------------------------------------------------------
  const alturaDe = (t: Tufo): number => {
    // A escala da moita mapeia 0,8..1,25 na altura; fora dessa faixa grampeia.
    const u = clamp01((t.escala - 0.8) / 0.45);
    return g.altura[0] + (g.altura[1] - g.altura[0]) * u;
  };
  const soltos = recentes?.tufos ?? [];
  const totalTufos = tufos.length + soltos.length;
  const matrizesTufos = new Float32Array(totalTufos * 16);
  const deitar = opcoes.deitarNaAgua;
  for (let i = 0; i < tufos.length; i++) {
    if (i % PLANTAS_POR_PASSO === PLANTAS_POR_PASSO - 1) yield;
    const t = tufos[i];
    const k = crescer ? crescer(t.x, t.z) : 1;
    const orla = orlaCrescida(t.orla, k);
    const escala = t.escala * orla * (1 + CRESCE_LARGURA * (k - 1)) * (t.borda?.larg ?? 1), h = Math.max(0.02, alturaDe(t) * orla * k * (t.borda?.alto ?? 1));
    const tombo = deitar && !t.borda ? DEITA_MAX * deitar(t.x, t.z) : 0;
    compor(
      matrizesTufos,
      i,
      t.x,
      plantarEm(t.x, t.z),
      t.z,
      t.giro,
      escala,
      h,
      escala,
      tombo
    );
    if (t.borda) { tombar(matrizesTufos, i, h, t.borda); marcarPe(matrizesTufos, i, t.borda.terra); }
    if (chao) seguirEncosta(matrizesTufos, i, subidaDoChao(chao, t.x, t.z, sub));
  }

  const alturaMedia = (g.altura[0] + g.altura[1]) / 2;
  soltos.forEach((s, i) => compor(matrizesTufos, tufos.length + i, s.x, s.y, s.z, s.giro, s.tam, alturaMedia * s.tam * noLugar(s), s.tam, s.tombo));

  yield;
  // --- flores --------------------------------------------------------------
  const matrizesFlores = new Float32Array(flores.length * 16);
  for (let i = 0; i < flores.length; i++) {
    const fl: Flor = flores[i];
    const s = Math.max(0.02, f.tamanho * fl.escala);
    compor(matrizesFlores, i, fl.x, plantarEm(fl.x, fl.z), fl.z, fl.giro, s, s, s);
  }

  // --- beira (N3b): molhos de junco e ciperácea -----------------------------
  // Cartão cruzado: a matriz leva a largura nos dois quadrados (x e z locais)
  // e a altura em y; finca no chão (no raso, no fundo: o molho sai da água).
  const beira = opcoes.beira ?? [];
  const matrizesBeira = new Float32Array(beira.length * 16);
  const tonsBeira = new Float32Array(beira.length * 3);
  for (let i = 0; i < beira.length; i++) {
    const b = beira[i];
    if (b.tipo === CARTAO_JUNCO && b.pende) {
      juncoNoChao(matrizesBeira, i, b, plantarEm);
      tonsBeira[i * 3] = b.tipo;
      tonsBeira[i * 3 + 1] = b.tom;
      tonsBeira[i * 3 + 2] = b.par ?? 0;
      continue;
    }
    // O nenúfar boia no nível dele (o cartão plano: altura 1, o shader deita).
    const y = Number.isFinite(b.nivel) ? b.nivel : plantarEm(b.x, b.z);
    compor(matrizesBeira, i, b.x, y, b.z, b.giro, b.largura, b.altura, b.largura);
    // B2/R6b: o que boia deita na superfície — cisalha os eixos x e z locais
    // pela inclinação do nível (o rio desce na correnteza): y += gx·dx + gz·dz.
    if (b.inclina) cisalhar(matrizesBeira, i, ...b.inclina);
    // R62: o segundo tufo da moita finca no chão dele, também do outro lado de um degrau.
    else if (b.par !== undefined) {
      const { x, z } = tufosDoCartao(b)[1], dx = x - b.x, dz = z - b.z;
      const sobe = ((opcoes.chaoExato ? opcoes.chaoExato(x, z) - 0.02 : plantarEm(x, z)) - y) / Math.max(dx * dx + dz * dz, 1e-6);
      cisalhar(matrizesBeira, i, sobe * dx, sobe * dz);
    }
    tonsBeira[i * 3] = b.tipo;
    tonsBeira[i * 3 + 1] = b.tom;
    // O segundo tufo da moita (R62); o junco (L7) leva o segundo plano, acima.
    tonsBeira[i * 3 + 2] = b.par ?? 0;
  }

  yield;
  // --- baldes de desenho ----------------------------------------------------
  const lado = LADO_BALDE_GRAMA;
  const colunas = Math.max(1, Math.ceil(campos.largura / lado));
  const linhas = Math.max(1, Math.ceil(campos.altura / lado));
  const nb = colunas * linhas;
  const baldeDe = (x: number, z: number): number => {
    const bx = Math.min(colunas - 1, Math.max(0, Math.floor((x - origem[0]) / lado)));
    const bz = Math.min(linhas - 1, Math.max(0, Math.floor((z - origem[1]) / lado)));
    return bz * colunas + bx;
  };
  const yMin = new Float32Array(nb).fill(Infinity);
  const yMax = new Float32Array(nb).fill(-Infinity);
  const c = ordenarPorBalde(matrizesCartoes, totalCartoes, nb, baldeDe, yMin, yMax);
  const t = ordenarPorBalde(matrizesTufos, totalTufos, nb, baldeDe, yMin, yMax);
  const fl = ordenarPorBalde(matrizesFlores, flores.length, nb, baldeDe, yMin, yMax);
  // R5b: o nível da água do junco vai junto dos tons (4º número) e se separa
  // depois da ordem.
  const tonsAgua = new Float32Array(beira.length * 4);
  for (let i = 0; i < beira.length; i++) {
    tonsAgua.set(tonsBeira.subarray(i * 3, i * 3 + 3), i * 4);
    const a = beira[i].agua;
    tonsAgua[i * 4 + 3] = a !== undefined && Number.isFinite(a) ? a : Number.NaN;
  }
  const be = ordenarPorBalde(matrizesBeira, beira.length, nb, baldeDe, yMin, yMax, { dados: tonsAgua, passo: 4 });
  const tonsBeiraOrdem = new Float32Array(beira.length * 3);
  const aguaBeira = new Float32Array(beira.length);
  for (let i = 0; i < beira.length; i++) {
    tonsBeiraOrdem.set(be.extra!.subarray(i * 4, i * 4 + 3), i * 3);
    aguaBeira[i] = be.extra![i * 4 + 3];
  }
  for (let b = 0; b < nb; b++) {
    if (yMin[b] > yMax[b]) {
      yMin[b] = 0;
      yMax[b] = 0;
    }
  }

  return {
    matrizesCartoes: c.matrizes,
    cartoes: totalCartoes,
    matrizesTufos: t.matrizes,
    tufos: totalTufos,
    matrizesFlores: fl.matrizes,
    flores: flores.length,
    matrizesBeira: be.matrizes,
    tonsBeira: tonsBeiraOrdem,
    aguaBeira,
    beira: beira.length,
    peNaLama,
    baldes: {
      colunas,
      linhas,
      lado,
      cortesCartoes: c.cortes,
      cortesTufos: t.cortes,
      cortesFlores: fl.cortes,
      cortesBeira: be.cortes,
      yMin,
      yMax,
    },
  };
}
