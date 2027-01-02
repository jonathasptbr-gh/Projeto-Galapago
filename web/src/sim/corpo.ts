/**
 * O CORPO da criatura — LÓGICA PURA, avançado por `passo(dt, mundo, alvos)`.
 *
 * Porte fiel de `sim/corpo.gd` (v0.48.1). Nada de DOM, three.js ou
 * `Math.random`: o sorteio é o `Rng` (mesma semente = mesmo caminho) e o mundo,
 * a trajetória e os alvos são as classes já portadas em `sim/`.
 *
 * DUAS COISAS ANDAM JUNTAS (é o que este módulo garante):
 *
 * - a **ROTA** (o traço riscado): a criatura segue até o fim. Só perde a rota
 *   se o jogador riscar OUTRA. A rota é uma
 *   SÉRIE DE PONTOS de referência (`Trajetoria.simplificar`) procurados na
 *   ordem; a criatura pode se desviar para contornar OBJETOS. Água, rocha e
 *   altura são BARREIRAS: ela para e a rota continua guardada — um pulo
 *   durante a rota passa por cima e retoma o percurso;
 * - os **OVERLAYS** (pulo, golpes e tiros) acontecem POR CIMA da
 *   rota sem cancelá-la.
 *
 * v0.19 — TOQUE = TIRO CARREGADO com TEMPO CONFIGURÁVEL (`_cmdTiro`): o toque
 * começa a carga (o animal para e `_cargaT` cresce) e o disparo sai sozinho ao
 * completar `cargaTiroS`, ou ao soltar a mira (`mirar`); o TAMANHO é proporcional a esse tempo (0 = base
 * 9/280/24, `tiroCargaMaxS()` = máximo 13,5/448/48). A direção é o DESTINO
 * FINAL capturado no começo, ou o marcador da mira; senão `olhar` — nunca o
 * toque. O SEGUNDO TOQUE, com o tiro solto, é a cratera (`_cmdSegundoToque`).
 * SEGURAR = CORRER (`_cmdSegurar`), com caminho. RAMPA de aceleração (`rota.rampa_s`), INÉRCIA depois do fim, pulo
 * automático e alongado no sprint. O caminho curto (`rota.curto_px`) vai a
 * passo, o longo trota. Sem comando, ela fica onde está.
 */

import {
  type Vec2,
  type Vec2i,
  add,
  angle,
  cellKey,
  clamp,
  distance,
  dot,
  fromAngle,
  hipot,
  length,
  lerp,
  mul,
  normalized,
  rotated,
  sub,
  v2,
  TAU,
  wrapPi,
} from './vec';
import { Manobra, virarSemCruzar } from './reboque';
import { clamp01, Rng, smoothstep } from './rng';
import { type Camada, Mundo, REGRA_RELEVO, SUPERFICIE } from './mundo';
import {
  arcosPontos,
  comprimento,
  descontarInicio,
  limparAmontoados,
  pontoEm,
  simplificar,
} from './trajetoria';
import { type Alvo, empurrar as empurrarAlvo, porId, posDe, reage } from './alvos';
import { medidasDe, type Animal } from './animal';
import { FOLGA_M, RENTE_M, SUBIDA, Voo, type JeitoDeVoar, type Relevo } from './voo';
import { Golpes, golpesDe } from './golpes';
import { ForcaDoCorpo } from './corpo_forca';
import { AINDA_VIRA, Peso, atePararEm, faltaVirar, naCurva, paraEm, passosEmVolta, raioDoArco, raioQueCabe, segueACabeca } from './peso_corpo';
import type { DadosDoEmpurrao } from './empurrao';
import { Desvio, type Desviado, type NoCaminho, type PedidoDeDesvio } from './desvio';
import { bocaNo, type AlvoDeFazer, type DefsFazer, type Fazer } from './interagir';
import { destinoDoBote } from './toque';
import {
  type Colisor,
  type DefsContato,
  type Limites,
  aderePonte,
  alturaEm,
  colisoresDe,
  type Colisores,
  cortar,
  decidir,
  defsContato,
  distanciaAoEixo,
  limitesDoPorte,
  noMeio,
  saidaDoColisor,
  tNoEixo,
} from './contato';
import { chegouNele, deRaspao, noEixo, ondeAcaba, sePega } from './encostar';
import { ESPERA_M, atrair } from './atracao_travessia';
import type { VooNaVista } from './altura_na_vista';
import { chaoMedio } from './chao_medio';
import { ALCANCE_SAIDA, acharSaida } from './saida_rota';
import { DE_LADO_S, PROCURA_M, TRILHO_M, type Trilho, VIRA, VOLTA_MAX_M, pelaPonte, reto } from './trilho';
import { BEIRA_MOLHADA_M, ENTRADA_M, PARTIDA_M, type Rumo, aoLongo, apoio, apoios, eMargem, pedraEm, pisa, pontoNaAgua, pousoNoApoio, rumoNaTravessia } from './travessia';

/** Passo da varredura de TERRENO na rota (v0.11.2). */
const PASSO_TERRENO = 4;
/** Tempo (s) em que o fator da encosta chega a ~63 % do novo. */
const ENCOSTA_AMACIA_S = 0.08;
/** Um passo que anda mais que isto (px) é salto de posição, não movimento (`Corpo.vista`). */
const SALTO_VISTA_PX = 32;
/** Voando, ela olha o relevo a cada tanto (m), tantos segundos à frente; e até onde ele já conta como embaixo dela, e como logo ali (m). */
const VE_CADA_M = 0.6, VE_ADIANTE_S = 2.2, VE_MINIMO_M = 2.4, VE_EMBAIXO_M = 1.8, VE_ALI_M = 1.2;
/** Rente, até onde vai o bico dela (m), a que velocidade (m/s) ela já sobe para o que vem depois dele, até que distância (m) e, daí em diante, quanto por metro: a ladeira comprida ela acompanha, não salta; a pedra e o que sobe mais que isto por metro, sim, a inclinação em que a folga cresce, e quanto passa por cima da pedra e do tronco baixos, que contam a partir desta altura (m). */
const BICO_M = 1.2, RENTE_SOBE = 2.7, RENTE_PERTO_M = 3, RENTE_DEGRAU = 0.75, RENTE_SOBE_MAX = 0.8, RENTE_INGREME = [0.35, 0.9] as const, RENTE_FOLGA_M = 0.2, RENTE_BAIXO_M = 0.06;
/** Caindo no rasante, a árvore a menos que isto (s) ela ainda passa por cima; da mais longe, desvia. */
const VE_CAINDO_S = 0.8;
/** Os rumos em que ela procura onde pousar (graus), até que distância (m), e quanto da rampa vale um grau a mais de giro (m). */
const POUSO_GIROS = [0, 15, -15, 30, -30, 50, -50, 75, -75, 105, -105, 140, -140, 180] as const, POUSO_ALCANCE_M = 24, POUSO_VIRA_M = 0.04;
/** No ar ela vai no mínimo a esta parte do trote, e mira o caminho tantos segundos à frente, para a curva larga caber nele. */
const VOO_MINIMO = 0.75, VOO_MIRA_S = 0.45;
/** Presa no ar por este tempo (s), ela volta por onde veio, a esta velocidade (m/s). */
const RECUA_S = 0.15, RECUA_VEL = 2.2;
/** Voando, ela aperta a curva se em frente não há passagem até esta distância (m). */
const VOO_APERTA_M = 1.2;
/** Ela desvia no ar do que a barra: os giros que tenta (graus), até onde olha (m, e s do voo dela), e quanto vale seguir para o mesmo lado (graus). */
const DESVIO_GIROS = [20, 40, 60, 80, 100, 125, 150, 180] as const, DESVIO_M = 1.6, DESVIO_S = 0.6, DESVIO_LADO = 45;
/** No desvio da corrida: até onde de lado ele procura o que barra (m), quanto da linha vai além do fim do caminho (o embalo, m), o degrau mais comprido (m) e quanto mais depressa o corpo se vira para onde vai, e o rumo para a trilha. */
const VE_DE_LADO_M = 3.2, ALEM_DO_FIM_M = 0.8, DEGRAU_ATE_M = 1.5, OLHA_NA_CURVA = 2.5, SEGUE_A_TRILHA = 1.8;
/** A esta distância (m) do que não tem passagem, ele procura a volta; a esta do fim dela, já está na rota. */
const PROCURA_A_M = 1.3, CHEGA_DA_VOLTA_M = 0.6;
/** No canto apertado da volta ele guarda ao menos tanto da velocidade. */
const NO_CANTO = 0.45;
/** Sem volta, ele encosta a tanto da velocidade. */
const ENCOSTA = 0.22;
/** O embalo da corrida de quem se desvia acaba a tanto (m) do que está na frente. */
const ANTES_DO_FIM_M = 0.06;
/** Sem avançar isto (m) no caminho por este tempo (s), o desvio não serve ali, e o contato de sempre decide. */
const AVANCO_M = 0.3, SEM_AVANCO_S = 0.8;
/** No caminho, a trilha se refaz só pelo tempo: o rumo dele muda a cada curva. */
const RUMO_DA_ROTA: Vec2 = { x: 1, y: 0 };
/** Encostada no que se pega, ela acaba de chegar quando o olha até este cosseno (6°): mais torta e tão perto, a mordida erra a pedra pequena. */
const DE_CARA = 0.995;
/** B75: o passo (px) com que ela segue a parede de um obstáculo. */
const PASSO_PAREDE_PX = 1.5;
/** A que distância (m) além do contato o traço já largou o tronco caído: mais perto que isto, ele segue ao longo dele. */
const FOLGA_TRONCO_M = 0.5;
/** Quanto do traço (m), além do comprimento do tronco, ela lê para saber por onde ele o larga. */
const TRONCO_A_FRENTE_M = 4;
/** PT1: a altura do salto entre pedras (fração da do pulo dela), a da queda na água (px) e quanto (s) a queda dura. */
const ALTURA_PEDRA = 0.6;
const ALTURA_QUEDA_PX = 5;
const QUEDA_S = 0.25;
/** R48: o bote que desce mais que isto (u) até a água é um mergulho: dura o tempo de cair, com esta gravidade (u/s²). */
const MERGULHO_DESCE = 1.5;
const MERGULHO_G = 14;
/** A resposta de `tracar` ao dedo parado no fim do traço que ela já andou. */
export const TRACO_JA_ANDADO = 'ok: traço já andado';
/** B81: quantas vezes o caminho achado pode ser barrado antes de ela desistir. */
const SAIDAS_BARRADAS_MAX = 4;
/** Em quanto tempo (s) a marcha livre chega a ~63 % da velocidade pedida: o dedo que se afasta não dá tranco. */
const LIVRE_AMACIA_S = 0.1;
/** Na marcha livre, a quantos passos normais ela larga o passo pelo trote, e até quantos fica nele: na divisa, não troca sem parar. */
const DEPRESSA_X = 1.5, DEPRESSA_FICA = 1.25;
/** Só anda até o que vai fazer já virada para ele (cosseno do ângulo): de lado, ela escorregaria. */
const DE_FRENTE = 0.98;
/** A esta distância da boca (m), o alvo já está nela. */
const NA_BOCA_M = 0.1;
/** Com algo na frente, ainda se faz dali com o alvo até isto (m) da boca; e até quanto se oferece, com folga para o passo a passo parar mais cedo. */
const LONGE_DA_BOCA_M = 0.3, LONGE_OFERECE_M = 0.2;
/** Comida uma fruta no alto, ela espera isto (s) lá em cima pela próxima. */
const FICA_NO_ALTO_S = 0.2;
/** O ponto a que a boca vai. */
type PontoDeFazer = Pick<AlvoDeFazer, 'x' | 'y' | 'noAlto'>;
/** Quanto (rad) o pulo automático, correndo, vira na decolagem para cair no traço. */
const PULO_VIRA = 0.7;
/** Em quantos passos de `dt` ela voa um arco de `t` segundos (o da decolagem conta). */
const quadrosNoAr = (t: number, dt: number): number => Math.max(Math.ceil(t / Math.max(dt, 1e-6) - 1e-6), 1);
/** Em volta do que é baixo, ele sobe e desce aos poucos nesta distância (m) da beira. */
const BEIRA_DO_BAIXO_M = 0.22;
/** No arco, a que parte do raio o pesado mira à frente, a quanto do fim (m) ele o fecha para chegar, e a quanto da água funda (m) ele para. */
const INVERTEU = 1.75, MIRA_DO_ARCO = 0.8, DOIS_RAIOS = 2, PERTO_DO_FIM_M = 2.5, ANTES_DA_AGUA_M = 0.3;
/** O pesado chegou ao fim a menos disto (px), ou passado este tempo (s) a procurá-lo. */
const PERTO_DO_FIM_PX = 10, FECHA_NO_FIM_S = 2;
const ZERO = (): Vec2 => ({ x: 0, y: 0 });
const RIGHT = (): Vec2 => ({ x: 1, y: 0 });
const degToRad = (graus: number): number => (graus * Math.PI) / 180;
const signf = (v: number): number => (v > 0 ? 1 : v < 0 ? -1 : 0);
/** Godot: `Vector2.orthogonal()` devolve (y, -x). */
const orthogonalGodot = (a: Vec2): Vec2 => ({ x: a.y, y: -a.x });

// ---------------------------------------------------------------- definições

export interface MoverDef {
  velocidade?: number;
  velocidade_caminhada?: number;
}

export interface RotaDef {
  simplificar_px?: number;
  desconto_raio_px?: number;
  desconto_janela_px?: number;
  amontoado_raio_px?: number;
  amontoado_janela_px?: number;
  chegada_px?: number;
  desvio_angulos?: number[];
  desvios_max?: number;
  desvio_folga_px?: number;
  desvio_teimoso_apos?: number;
  desvio_teimoso_px?: number;
  olhar_px?: number;
  alvo_pulo_objeto_px?: number;
  contorno_alcance_px?: number;
  contorno_raio_px?: number;
  projecao_peso?: number;
  estrada_largura_px?: number;
  estrada_desvio_px?: number;
  estrada_onda_px?: number;
  estrada_onda2_px?: number;
  giro_suavidade?: number;
  giro_max_graus_s?: number;
  freio_extra_px?: number;
  freio_sprint_x?: number;
  parada_px?: number;
  rampa_s?: number;
  /** Até isto o caminho é curto: ela o faz a passo, e quem segura com só isto pela frente a trata como parada. */
  curto_px?: number;
}

export interface PularDef {
  fases?: number[];
  altura?: number;
  recarga?: number;
  buffer_s?: number;
  /** Do pouso do pulo pedido ao próximo que se pode pedir (s); `Medidas.pulo.pausa_s` troca a do animal. */
  pausa_s?: number;
  auto_padrao?: boolean;
  sprint_fator?: number;
  /** O salto curto de quem corre encosta acima: tempo no ar (s), altura do arco (px) e fração da corrida, ao longo do chão. */
  encosta?: { dura_s: number; altura: number; fator: number };
  /** E2b: o pulo manual é um BOTE (impulso para cima e para frente). */
  bote?: BoteDef;
}

/** E2b — o BOTE (docs/guias/criatura.md#toque-tiro-e-bote). */
export interface BoteDef {
  /** Comprimento do bote parado (px; 32 px = 1 m). */
  distancia_px?: number;
  /** Raio concentrado do esbarrão do pouso (px). */
  raio_acerto_px?: number;
  /** Empurrão do esbarrão do bote (px). */
  empurrao?: number;
}

export interface SprintDef {
  fator?: number;
  cauda_s?: number;
}

export interface EmbaloDef {
  curto_s?: number;
  curto_fator?: number;
  longo_s?: number;
  longo_fator?: number;
  gatilho_px?: number;
  perseguir_s?: number;
}

export interface CombateDef {
  batida_gatilho_px?: number;
  batida_cruza_px?: number;
  batida_tol_px?: number;
  batida_empurrao?: number;
  tiro_velocidade?: number;
  tiro_alcance?: number;
  tiro_raio?: number;
  tiro_empurrao?: number;
  tiro_recarga_s?: number;
  tiro_pausa_s?: number;
  tiro_carga_s?: number;
  tiro_carga_max_s?: number;
  tiro_carga_alcance_x?: number;
  tiro_carga_raio_x?: number;
  tiro_carga_empurrao_x?: number;
  mira_final_raio?: number;
  mira_final_empurrao?: number;
  // `_escalaCarga` lê grandezas por chave dinâmica (`tiro_carga_*_x`).
  [chave: string]: number | boolean | undefined;
}

/** O que o gesto pode com um tipo de tiro (`tiros` de `acoes.json`). */
export interface GestoDoTiro {
  /** Arrastar enquanto carrega leva o marcador; o tiro sai ao soltar. */
  mira_na_carga: boolean;
  /** O toque depois do disparo abre a cratera. */
  segundo_toque: boolean;
  /** Arrastar depois do disparo leva o marcador; ao soltar, o tiro que voa vai a ele. */
  mira_depois: boolean;
  /** Quantos saem antes de a recarga valer. */
  seguidos: number;
}
/** Arrastando de costas: quanto (rad/s), com a boca vazia, ele se viraria, e o que resta do passo enquanto não está de costas para onde vai: primeiro se vira. */
const VIRA_DE_COSTAS = 4.5, DE_LADO_VAI = 0.12;
/** Com um reboque na boca, o corpo fica pelo menos a isto (rad) dele, levando e de costas, e sai de cima dele a até isto (rad/s). */
const AO_LADO_DELE = 0.42, DE_COSTAS_A_ELE = Math.PI / 4, SAI_DE_CIMA = 6;
/** Arrastando, até quanto (rad) o rumo do outro lado do reboque o faz recuar em vez de dar a volta; e quanto adiante (m), no caminho, ele olha para se virar. */
const RECUA_ATE = 2.1, RECUA_NA_ROTA = 1, OLHA_ADIANTE_M = 2;
/** Recuando, menos que isto do passo, ou o reboque mais preso que isto (1, solto), e ele desiste. */
const RECUOU = 0.5, VEM_SOLTO = 0.7, VIROU = Math.cos(0.005);
/** Dando a volta, quanto do que a boca esticou ele devolve por passo. E, arrastando, a mais que isto (m) ao lado do fim do caminho, é para ele que vai, e não para adiante dele. */
const CEDE_NA_VOLTA = 0.2, AO_LADO_DO_FIM_M = 0.3;
/** Dando a volta nele, a boca é o pé do giro, e o peso não o prende mais que isto (partes do giro de boca vazia). */
const VOLTA_NELE = 0.6;
/** Levando, encostado no reboque à espera de ele se alinhar, anda de lado a esta parte do passo. */
const ENCOSTADO_VAI = 0.5;
/** O tiro dela: o único que há. */
const TIRO_DELA = 'fogo';
const GESTO_DO_TIRO: GestoDoTiro = { mira_na_carga: true, segundo_toque: true, mira_depois: false, seguidos: 1 };

export interface ReacaoDef {
  invencivel_s?: number;
  empurrao_velocidade?: number;
}

export interface AcaoDef {
  fases?: number[];
  alcance?: number;
  arco?: number;
  recarga?: number;
  duracao?: number;
}

/** Como se anda na direção direta. */
export type Marcha = 'livre' | 'trote';

/** O JSON de `dados/acoes.json` (chaves em snake_case, como no Godot). */
export interface Defs {
  mover?: MoverDef;
  rota?: RotaDef;
  combate?: CombateDef;
  tiros?: { [tipo in typeof TIRO_DELA]?: Partial<GestoDoTiro> };
  embalo?: EmbaloDef;
  sprint?: SprintDef;
  reacao?: ReacaoDef;
  pular?: PularDef;
  ataque?: AcaoDef;
  batida?: AcaoDef;
  /** R7: contato fino e pulo automático (`sim/contato.ts`). */
  contato?: DefsContato;
  [nome: string]: unknown;
}

// ---------------------------------------------------------------- tipos de estado

export interface Comando {
  acao?: string;
  pontos?: Vec2[];
  alvo?: Vec2;
  /** R42: para onde vai o tiro sem inimigo marcado (o destino do caminho). */
  destino?: Vec2;
}

/**
 * Regra EXTERNA de terreno (ex.: neve funda/trilha do `superficie`), em
 * coordenadas da SIM (px). É injetada pelo jogo para o `Corpo` continuar
 * puro: ele não importa `superficie` nem sabe o que é neve.
 */
export interface RegraTerreno {
  /** Multiplicador de velocidade (0..1; 1 = chão neutro). */
  fatorVelocidade(x: number, y: number): number;
  /** A força do vento do clima agora. */
  vento?(): number;
}

export interface Marca {
  tipo: string; // hoje só "batida"
  ponto: Vec2;
  alvo_id?: string;
  dir: Vec2;
  chave: string;
}

export interface EfeitoTiro {
  tipo: 'tiro';
  pos: Vec2;
  dir: Vec2;
  /** E2b: o tiro é sempre de fogo (acende onde cai). */
  elemento: 'fogo';
  raio: number;
  andado: number;
  alcance: number;
  /** Distância até o alvo marcado, sem alterar o alcance máximo da carga. */
  distanciaDestino?: number;
  empurrao: number;
  velocidade: number;
}

export interface GolpeAtivo {
  alcance: number;
  arco: number;
  dir: Vec2;
}

export interface Projecao {
  s: number;
}

export interface AlvoVisivel {
  s: number;
  contorno: boolean;
  /** O traço à frente está livre: o chão que a barra (a quina de um barranco) é só ao lado dele. */
  aoLado: boolean;
}

export interface Bloqueio {
  tipo?: 'objeto' | 'terreno';
  celula?: Vec2i;
}

function fasesDe(d: AcaoDef | undefined, padrao: number[]): number[] {
  return d?.fases ?? padrao;
}

export class Corpo {
  // --- estado ---
  defs: Defs = {};
  rotaCfg: RotaDef = {};
  /** posição no chão */
  pos: Vec2 = v2(0, 0);
  /** altura no ar (pulo) */
  z = 0;
  olhar: Vec2 = v2(1, 0);
  velocidade = 110;
  /**
   * A marcha: o caminho curto vai a PASSO (`velocidadeCaminhada`); o que passa
   * de `rota.curto_px`, as teclas e a corrida, a TROTE (`velocidade`), que fica
   * até a rota acabar.
   */
  trote = false;
  velocidadeCaminhada = 28;
  /** A velocidade (px/s) do último passo da física: quem troca de marcha ou de comando parte dela. */
  _vel = 0;
  /**
   * Regra EXTERNA de terreno (neve funda/trilha, ver `RegraTerreno`), em
   * coordenadas da SIM (px). `null` = chão neutro. O jogo liga o adaptador de
   * unidades; a regra vale só para a MARCHA da criatura, não para o pulo,
   * a inércia nem o empurrão.
   */
  terreno: RegraTerreno | null = null;
  /** O voo baixo de quem voa: a altura dele é o `z` do corpo. */
  private readonly _voo = new Voo();
  /** Voando, o último lugar em que ela caberia pousada, e aquele a que ela volta quando nada mais a deixa sair de onde está. */
  private _ondeCabe: Vec2 | null = null;
  private _recua: Vec2 | null = null;
  /** O lado para que ela desvia no ar (1, −1); 0, em frente. */
  private _desvia = 0;

  // rota (pontos de referência)
  rota: Vec2[] = [];
  rotaT = 0;
  totalRota = 0;
  _barrado = false;
  _desvios = 0;
  _desvioLado = 0; // lado do desvio em curso (histerese no tronco)
  _desvioRef = 0; // arco do último desvio (só encerra depois de folga)
  _desvioInicioS = 0; // arco onde o contorno começou (teto de teimosia)
  _desvioAngulo = 0; // ângulo do contorno em curso (anti-tremor)
  /** O ponto do traço (px de arco) a que ela vai em reta depois de barrada; −1, nenhum. */
  _quinaS = -1;
  // DIREÇÃO SUAVE (v0.11.3): o alvo pode mudar 2 px por quadro; a criatura não.
  _dirSuave: Vec2 = v2(0, 0);
  _olharSuave: Vec2 = v2(0, 0);

  // overlays
  _puloT = 0;
  _puloDur = 0;
  _puloAltura = 0;
  /** B1: de onde o pulo saiu — o pouso é julgado contra este ponto. */
  _puloDecolagem: Vec2 = v2(0, 0);
  /** PULO NA FILA (v0.11.4): pedido feito no ar de um pulo AUTOMÁTICO, executado no pouso. */
  _puloFilaT = 0;
  /** O pulo em curso foi pedido, e não automático: ao pousar, ele abre a pausa (`_recargas.pedido`). */
  _puloPedido = false;
  ataque = ''; // "" = nenhum
  ataqueT = 0;
  ataqueDir: Vec2 = v2(1, 0);
  _recargas: Record<string, number> = {};

  // o desenho CRU, as marcas de ataque e os efeitos vivos
  traco: Vec2[] = [];
  tracoT = 0; // arco JÁ ANDADO do traço cru (a linha apaga)
  /** Quantos pontos o desenho ao vivo tinha quando foi adotado, e onde (índice, ponto) o traço de agora começa nele. */
  _tracoN = 0;
  _tracoCorte: { n: number; de: Vec2 } | null = null;
  /**
   * O traço do dedo que ainda está na tela já acabou (chegou ao fim ou foi desfeito):
   * quantos pontos tinha e o último. Com o dedo parado nada recomeça; se ele segue,
   * só o pedaço novo vale.
   */
  _tracoFeito: { n: number; fim: Vec2 } | null = null;
  /** O caminho de agora veio do dedo (`tracar`)? O que ela faz sozinha, ou um botão manda, vem de `mover`. */
  _rotaDoTraco = false;
  /** O dedo ainda desenha o traço de agora (`tracar`)? Quem lê a tela diz quando ele sai. */
  dedoNoTraco = false;
  /** PT1: os encaixes da rota de agora nas travessias, e onde (arco) ela espera o dedo que ainda atravessa a água (`atrair`). */
  _atraiCortes: number[] = [];
  _atraiEspera: number | null = null;
  /** PT1: o desvio até a linha a barrou: o resto deste traço segue como o dedo o fez. */
  _semAtracao = false;
  /** A rota de agora é a ida sozinha com o dedo ainda no fim do traço feito: a chegada dela não mexe em `_tracoFeito`. */
  _idaComDedo = false;
  /** A próxima rota aceita começa do zero: o primeiro pedaço do desenho pode ser curto demais para virar rota. */
  _recomeco: '' | 'traco' | 'pedaco' = '';
  marcas: Marca[] = []; // {tipo, ponto, chave, dir, ...} a acender (batidas)
  efeitos: EfeitoTiro[] = []; // tiros vivos (o jogo desenha)
  /** Onde os tiros bateram. */
  impactos: Vec2[] = [];
  /** Onde o último tiro está, ou caiu; `null` depois do segundo toque. */
  _tiroEm: Vec2 | null = null;
  /** As crateras do segundo toque. */
  crateras: Vec2[] = [];
  miraFinalId = ''; // adversário marcado pelo fim do caminho
  /** E2b: o bote em curso (o pulo manual), de onde para onde. */
  _bote = false;
  /** O alcance (px) deste bote, contado ao longo do chão na subida. */
  _boteAlcance = 0;
  /** MA1: o pouso deste bote já passou por `Mundo.alvoDoBote`. */
  private _boteMirado = false;
  /** R48: o bote de agora é o mergulho da cachoeira. */
  private _mergulha = false;
  _boteDe: Vec2 = v2(0, 0);
  /** A posição e a altura antes do último passo (`vista`). */
  _antes: Vec2 = v2(Number.NaN, Number.NaN);
  _antesZ = 0;
  /** E a altitude, se voava. */
  private _antesY: number | null = null;
  _boteAte: Vec2 = v2(0, 0);
  /**
   * B36: o arco da rota (px) do ponto em que o bote cai, quando ele mira o
   * caminho (−1: não mira), e a rota de quando saiu — no pouso ela segue dali.
   */
  _boteRotaS = -1;
  _boteRota: Vec2[] | null = null;
  /** B37: a última posição finita (o `passo` volta a ela se algo der NaN). */
  _ultimaPosValida: Vec2 = v2(0, 0);
  _perseguindo = false;
  _perseguirT = 0;
  _combate: CombateDef = {};
  _embalo: EmbaloDef = {};
  _arcosRota: number[] = []; // arco acumulado em cada ponto da rota
  _arcosTraco: number[] = []; // o mesmo no traço cru (ver `arcosTraco`)
  _arcosTracoDe: Vec2[] | null = null; // o traço de que `_arcosTraco` saiu; `null`: refazer
  _fase1 = 0; // fases do desvio orgânico (semente da rota)
  _fase2 = 0;
  _pausaT = 0; // pausa curta ao disparar o tiro
  /**
   * TEMPO DA CARGA do tiro do TOQUE (v0.19): 0 = instantâneo/tiro base e
   * `tiroCargaMaxS()` = máximo. Vale `combate.tiro_carga_s`; nada na tela o muda.
   */
  cargaTiroS = 0.5;
  _cargaAtiva = false;
  _cargaT = 0;
  /** A rota de agora é a que a leva a pousar: não desfaz o tiro. */
  _rotaDePouso = false;
  _cargaMaxS = 0.5; // `cargaTiroS` travado no começo da carga
  _cargaPonto: Vec2 | null = null; // R42: o ponto do tiro (destino do caminho)
  /** O marcador que o dedo arrasta: enquanto ele existe, a carga espera. */
  _mira: Vec2 | null = null;
  readonly _gestoDoTiro: GestoDoTiro;
  /** Quantos já saíram desde que a recarga não valia. */
  _tirosSeguidos = 0;
  // SPRINT (v0.11): segurar DURANTE um caminho acelera, sem limite.
  _sprint = false;
  /** O que segurar pediu, em curso. */
  private _fazendo: { oque: Fazer; alvo: AlvoDeFazer | null; t: number; ela: DefsFazer; chegando: boolean } | null = null;
  /** De que animal é o corpo: o alcance e o jeito dele (`FAZER`). */
  animal: Animal = 'lobo';
  /** Quanto ela já está no jeito dela de chegar ao alto (0, no chão; 1, lá): entra só com ela no lugar, e sai sozinho. */
  erguida = 0;
  /** Em quanto tempo (s) ela desce do jeito em que está. */
  private _desceS = 1;
  /** Entre uma bocada e outra (s) ela espera lá em cima. */
  private _ficaT = 0;

  _sprintCfg: SprintDef = {};
  /** RAMPA (v0.18): tempo desde o começo da rota ATUAL. */
  _rampaT = 0;
  /** PULO AUTOMÁTICO (v0.13): a HUD liga/desliga; R7: nasce ligado (`pular.auto_padrao`). Com peso na boca ela não pula. */
  private _puloAuto = false;
  get puloAuto(): boolean { return this._puloAuto && !this.golpes.pesa; }
  set puloAuto(on: boolean) { this._puloAuto = on; }
  /** R7: o porte (a escala do corpo; 1 = adulta) mede os limites. */
  porte = 1;
  _contato: Required<DefsContato>;
  /** A `Mundo` do contato novo (cópia rasa sem as células das árvores), por mundo. */
  _mc: { base: Mundo; objetos: unknown; m: Mundo } | null = null;
  /** A `Mundo` real do quadro (os colisores ficam guardados nela). */
  _mundoReal: Mundo | null = null;
  /** O último colisor que barrou um segmento testado (também os que ela só sonda). */
  _contatoUltimo: Colisor | null = null;
  /**
   * B70: o colisor em que o PASSO RETO dela bateu. As tentativas do contorno
   * (tangente e leque) não contam: elas sondam a árvore ao lado sem tocá-la.
   */
  _tocado: Colisor | null = null;
  /** A inércia de agora veio de uma corrida: a chegada ainda esbarra na árvore. */
  _inerciaCorrendo = false;
  /** Só durante o passo da inércia de uma corrida: o contato é o da corrida. */
  _inerciaPasso = false;
  /** Esbarrão na árvore (corrida): o tempo que falta do tranco. */
  _esbarraoT = 0;
  /** O que resta do passo neste tranco. */
  private _esbarraoF = 1;

  /** O que ele empurra, derruba e o que o para (`empurra`, nos dados do animal). */
  readonly forca = new ForcaDoCorpo();
  /** O peso do animal grande: o arco da curva, e a corrida que demora a pegar e a frear. */
  readonly peso = new Peso();
  /** Árvores já esbarradas (rearmam quando ela se afasta). */
  _esbarradas = new Set<Colisor>();
  /**
   * B48: o último esbarrão na árvore — de onde ela vinha e a base da árvore
   * (px da sim). O `main` balança só aquela árvore (sem sopro) e derruba fruto.
   */
  esbarraoEm: { de: Vec2; arvore: Vec2 } | null = null;
  /** Sem a folga da árvore (o passo com folga não passou). */
  _semFolga = false;
  /** O contorno em curso começou num colisor fino (e não em água/rocha/desnível). */
  _desvioFino = false;
  /** O colisor em que ela escorrega e o lado escolhido (+1/−1): valem até ela se afastar dele. */
  _deslizeC: Colisor | null = null;
  _deslizeLado = 1;
  /** B75: o maior `rotaT` já alcançado, quanto (px) ela contornou desde então e onde o último passo da rota a deixou. */
  _contornoS = 0;
  _contornoPx = 0;
  _contornoPos: Vec2 = ZERO();
  /** B75: rodeando, o ponto do traço (px de arco) depois do obstáculo, que ela quer ver; −1 = não rodeia. */
  _rodeiaS = -1;
  /** Atrás do alvo marcado (sem rota), ela dá a volta por um canto do tronco caído com as raízes. */
  _cantoSemRota = false;
  /**
   * B81: o caminho até o traço (px), achado quando a parede não levou à saída.
   * Vazio: já procurou e não há; `null`: ainda não procurou.
   */
  _saida: Vec2[] | null = null;
  /** O ponto do traço (px de arco) a que a saída leva; vazia, o fim que o traço tinha na busca. */
  _saidaS = 0;
  /** Qual `_rodeiaS` a volta achada correndo serve (−1: nenhuma), e de onde ela foi procurada à toa. */
  private _voltaS = -1;
  /** Ele anda ao lado da volta, e não em cima: a reta até o ponto seguinte pode não passar. */
  private _foraDaVolta = false;
  /** No último passo do caminho, do rumo dele ao ponto que mirava (rad). */
  private _faltaVirar = 0;
  /** O pesado parte do repouso e ainda se vira, em passos curtos. */
  private _emVolta = false;
  /** Até onde ele avançou no caminho (px), e há quanto tempo está ali. */
  private _avancoS = 0;
  private _pertoDoFim = Infinity;
  private _semAvancoT = 0;
  /** Onde do caminho (px), parado, ele já procurou a volta. */
  private _procurouS = -Infinity;
  private _semVolta: { de: Vec2; total: number } | null = null;
  /** Onde o caminho achado foi barrado: a busca seguinte passa longe dali. */
  _saidaBarrada: Vec2[] = [];
  /** B76: os colisores da `Mundo` e a versão deles a que os guardados aqui já foram religados. */
  _religado: { col: Colisores; versao: number } | null = null;
  /** Pulo automático: a velocidade no ar que leva o corpo ao pouso. */
  _puloAutoVel = 0;
  /** O pulo em curso é o salto curto da encosta: voa só na velocidade dele. */
  _puloEncosta = false;
  /** O pouso do pulo automático, escolhido na decolagem: ela voa reto até ele. */
  _puloAte: Vec2 | null = null;
  /** O fator da marcha pela encosta, amaciado: o chão muda de triângulo em triângulo. */
  _encostaF = 1;
  /** B44b: o tronco-ponte em que ela anda agora (o colisor dele não barra). */
  _naPonte: Colisor | null = null;
  /** B44b: a ponte de que ela acabou de descer (só volta a subir depois de se afastar). */
  _ponteSaida: Colisor | null = null;
  /** PT1: em cima de uma travessia (`_naPonte`), o apoio em que ela está (`sim/travessia`). */
  _apoioPedra = 0;
  /** PT1: o bote em curso é o salto da travessia: para que apoio (−1: para a água). */
  _saltoPedra: number | null = null;
  /** B44b: o traço adere a cada ponte perto? (por quadro) */
  _adereCache = new Map<Colisor, boolean>();
  /** CAUDA do sprint (v0.11.4): ao soltar, o embalo cai aos poucos. */
  _sprintCaudaT = 0;
  // EMBALO dos golpes físicos (v0.9.2)
  _turboT = 0;
  _turboDur = 0;
  _turboFator = 1;
  _embaloFinalFeito = false;
  _disparadas: Record<string, boolean> = {}; // chaves de marcas já acesas
  // INÉRCIA do fim (v0.11.1): desacelera FORA da rota
  _inerciaT = 0;
  _inerciaDur = 0;
  _inerciaDir: Vec2 = v2(0, 0);
  _inerciaV0 = 0;
  /**
   * DIREÇÃO DIRETA (as teclas): sem rota nem traço, o
   * corpo anda para `_direta` (unitária), a `_diretaQuanto` (0 a 1) do
   * trote, com a MESMA colisão da rota. A trote valem os fatores dela (rampa,
   * sprint, embalo, pulo); na marcha livre, `_velLivre` segue o pedido.
   */
  _direta: Vec2 = v2(0, 0);
  _diretaQuanto = 1;
  _diretaAtiva = false;
  /** A velocidade (px/s) da marcha livre agora. */
  _velLivre = 0;
  /** Na marcha livre, ela vai depressa demais para o passo. */
  _depressa = false;
  /** Na marcha livre, o caminho curto no rumo do dedo, guardado em `rota`: nela ela tem as ajudas do caminho. */
  _trilho: Trilho | null = null;
  /** A marcha (px/s) deste passo no trilho, a que o dedo pede; 0, a de sempre. */
  _marchaGuiada = 0;
  rng: Rng;

  // GOLPE DO INIMIGO (v0.14): empurrão externo + atordoamento curto.
  atordoadoT = 0;
  _invencivelT = 0;
  _empurraoExt: Vec2 = v2(0, 0);
  _reacaoCfg: ReacaoDef = {};

  eventos: string[] = [];
  /** Os golpes do corpo dela, e o que ela leva na boca. */
  readonly golpes = new Golpes((evento) => void this.eventos.push(evento));
  /** Correndo, o que vem pela frente e a trilha que o contorna; só de quem se desvia. */
  readonly desvio = new Desvio();
  /** O toque atira em vez de golpear: só pelo botão de ⚙, até os elementos chegarem. */
  tiroNoToque = false;

  constructor(definicoes: Defs = {}) {
    this.defs = definicoes;
    const mover = definicoes.mover ?? {};
    this.velocidade = mover.velocidade ?? 110;
    this.velocidadeCaminhada = Math.max(mover.velocidade_caminhada ?? 28, 0);
    this.rotaCfg = definicoes.rota ?? {};
    this._combate = definicoes.combate ?? {};
    this.cargaTiroS = Math.max(this._combate.tiro_carga_s ?? 0.5, 0);
    this._gestoDoTiro = { ...GESTO_DO_TIRO, ...definicoes.tiros?.[TIRO_DELA] };
    this._embalo = definicoes.embalo ?? {};
    this._sprintCfg = definicoes.sprint ?? {};
    this._reacaoCfg = definicoes.reacao ?? {};
    this.puloAuto = definicoes.pular?.auto_padrao ?? false;
    this._contato = defsContato(definicoes.contato);
    // No Godot o `rng` nasce com `RandomNumberGenerator.new()`; aqui a semente
    // padrão é fixa (determinismo) e os testes a trocam por `new Rng(semente)`.
    this.rng = new Rng(1);
  }

  // ---------------------------------------------------------------- consultas

  /** Quanto do pulo já foi (0 a 1); `null`, fora dele. */
  pulo(): number | null {
    return this.noAr() ? clamp(1 - this._puloT / Math.max(this._puloDur, 0.001), 0, 1) : null;
  }

  /** Quanto do que segurar pediu já foi feito (0 a 1, e 0 enquanto ela chega ao alvo) e a altura dele no mundo (m); `null` sem nada em curso. `noAlto`: já no lugar, pede o jeito dela de chegar ao alto. */
  fazendo(): { oque: Fazer; quanto: number; alto: number | null; noAlto: boolean } | null {
    const f = this._fazendo;
    return f && { oque: f.oque, quanto: clamp(f.t / f.ela.dura_s, 0, 1), alto: f.alvo?.alto ?? null, noAlto: this._noAlto() };
  }
  /** Ela está no lugar do que faz, e ele passa da boca dela no chão. */
  private _noAlto(): boolean {
    const f = this._fazendo;
    return f?.alvo?.noAlto !== undefined && !f.chegando && !!f.ela.no_alto;
  }
  /** Do meio dela ao que ela faz (px). */
  longeDoQueFaz(): number {
    return this._fazendo?.alvo ? distance(this._fazendo.alvo, this.pos) : 0;
  }

  /** Quanto do trote dela neste chão ela anda agora (1, o trote inteiro). */
  quantoDoTrote(): number {
    return this._vel / Math.max(this.velocidade * this._fatorTerreno() * this._encostaF, 1e-6);
  }

  /** Segue um caminho; o trilho da direção não é um. */
  emRota(): boolean {
    return this._temTrilha() && !this._diretaAtiva;
  }

  _temTrilha(): boolean {
    return this.rota.length >= 2;
  }

  /** Sem correr, falta pouco do caminho: para quem segura, é como estar parada. */
  quaseNoFim(): boolean {
    return this.emRota() && !this._sprint && this.totalRota - this.rotaT <= this._curtoPx();
  }

  _curtoPx(): number {
    return Math.max(this.rotaCfg.curto_px ?? 45, 1);
  }

  /** R42: o fim do caminho que o jogador desenhou e ela segue agora; indo sozinha, ou parada, `null`. */
  destinoDoTraco(): Vec2 | null {
    return this._rotaDoTraco && this.emRota() ? { ...this.rota[this.rota.length - 1] } : null;
  }

  /** Está FREANDO depois do fim da rota (a mini inércia da v0.11.1)? */
  emInercia(): boolean {
    return this._inerciaT > 0;
  }

  /** Está andando pela DIREÇÃO DIRETA? */
  dirigindo(): boolean {
    return this._diretaAtiva;
  }

  /**
   * DIREÇÃO DIRETA: `dir` no plano do mundo; o comprimento, até 1, é quanto do
   * trote, e ~0 SOLTA. A `'livre'` segue o pedido na hora e para na hora; a
   * `'trote'` tem a rampa e a inércia da rota. Começar a dirigir cancela a rota em curso
   * (como um traço novo) e parte da velocidade em que ela está. A corrida e o
   * pulo continuam sendo comandos à parte: correndo, a marcha é o trote.
   * A `'livre'` tem as ajudas do caminho (`_avancarGuiada`); a `'trote'`, não.
   */
  dirigir(dir: Vec2, marcha: Marcha = 'trote'): void {
    const l = length(dir);
    if (!Number.isFinite(l) || l < 0.01) {
      if (this._diretaAtiva) this._pararDireta();
      return;
    }
    if (!this._diretaAtiva && this.atordoado()) return;
    this._direta = normalized(dir);
    this._diretaQuanto = Math.min(l, 1);
    const comecou = !this._diretaAtiva, trotava = this.trote;
    if (comecou) this._comecarDireta();
    this.trote = marcha === 'trote' || this._sprint;
    if (marcha === 'trote') this._largarTrilho();
    else this._trilho ??= { rumo: ZERO(), preso: false, subiu: false, deLado: 0, falta: 0 };
    // na livre não há embalo de corrida: ela não esbarra nem desliza ao parar
    if (!this.trote) this._sprintCaudaT = 0;
    // e o que ela já trazia (do caminho, até de um bote) cai aos poucos
    if (!this.trote && (comecou || trotava)) {
      this._velLivre = this._vel;
      this._depressa = false;
    }
    if (this.trote && !this._sprint && (comecou || !trotava)) this._rampaT = this._rampaDe(this._vel);
  }

  /** O pesado parte para onde olha, e dali dá os passos curtos em volta; já andando, segue no rumo em que ia. */
  private _rumoDeSaida(): void {
    if (this._vel >= this.velocidadeCaminhada * 0.5 && length(this._dirSuave) > 0.01) return;
    this._dirSuave = { ...this.olhar };
    this._emVolta = true;
    this._faltaVirar = Math.PI;
  }

  _comecarDireta(): void {
    const sprint = this._sprint;
    if (this._cargaAtiva && this.rota.length > 0 && !this._rotaDePouso) this._zerarCarga(); // como o traço novo, desfaz o tiro que ia para o caminho velho
    if (this.rota.length > 0 || this.traco.length > 0 || this._perseguindo) this.cancelarRota();
    this._inerciaT = 0;
    this._diretaAtiva = true;
    this._sprint = sprint;
    this._barrado = false;
    this._desvios = 0;
    if (medidasDe(this.animal).curva) this._rumoDeSaida();
    if (length(this._dirSuave) < 0.01) this._dirSuave = length(this.olhar) > 0.01 ? this.olhar : this._direta;
    if (length(this._olharSuave) < 0.01) this._olharSuave = this._dirSuave;
    this.eventos.push('direta:on');
  }

  /** Solta a direção direta: na livre ela para na hora; do trote e da corrida, freia como no fim de uma rota. */
  _pararDireta(): void {
    const fator = this._fatorSprint();
    const v0 = this.velocidadeBase() * this._fatorEmbalo() * fator * this._fatorRampa();
    let freio = Math.max(this.rotaCfg.freio_extra_px ?? 16, 0);
    if (fator > 1) freio *= Math.max(this.rotaCfg.freio_sprint_x ?? 1.6, 1);
    const dir = length(this._dirSuave) > 0.01 ? this._dirSuave : this.olhar;
    this._diretaAtiva = false;
    this._direta = ZERO();
    this._velLivre = 0;
    this._barrado = false;
    this._largarTrilho();
    if (this._sprint) this.eventos.push('sprint:off');
    this._sprint = false;
    this.eventos.push('direta:off');
    const pesa = medidasDe(this.animal).inercia;
    if (this.trote || (pesa && !this.foraDoChao())) this._iniciarInercia(dir, v0, pesa ? Infinity : freio, fator > 1);
  }

  /**
   * O corpo está se DESLOCANDO agora? Junta à rota as marchas que não são
   * rota: a direção direta, a inércia de chegada e a perseguição final. Ter
   * rota não basta: segurada
   * (`segurada`) ou barrada, ela está parada. A apresentação escolhe por aqui
   * entre andar e parar.
   */
  emDeslocamento(): boolean {
    if (this.segurada()) return false;
    if (this.golpes.finca) return this.golpes.chegando;
    if (this._diretaAtiva || this.emRota()) return !this._barrado;
    if (this.emInercia() || (this._fazendo?.chegando && !this.erguida)) return true;
    return this._perseguindo && !this._barrado;
  }

  /** Parada sem ser pelo caminho, com ou sem rota: atordoada, carregando o tiro ou na pausa dele. */
  segurada(): boolean {
    return this.atordoado() || this._pausaT > 0 || this._cargaAtiva;
  }

  /** O traço ao vivo já foi andado até o fim (ou desfeito), com o dedo ainda na tela? */
  tracoFeito(): boolean {
    return this._tracoFeito !== null;
  }

  /**
   * A carga do tiro do TOQUE, de 0 a 1 (0 quando não está carregando): é o
   * PREENCHIMENTO do preparo (`_cargaT / _cargaMaxS`), NÃO o tamanho do tiro
   * (esse vem de `cargaTiroS`).
   */
  carga(): number {
    if (!this._cargaAtiva) return 0;
    if (this._cargaMaxS <= 0.001) return 1;
    return clamp(this._cargaT / this._cargaMaxS, 0, 1);
  }

  /** O TETO do tempo de carga do tiro, em segundos (`combate.tiro_carga_max_s`). */
  tiroCargaMaxS(): number {
    return Math.max(this._combate.tiro_carga_max_s ?? 1.5, 0.001);
  }

  /** Está CARREGANDO o tiro agora (parada, sem andar)? */
  carregando(): boolean {
    return this._cargaAtiva;
  }

  /** Está parada numa barreira de terreno (a rota continua guardada)? */
  barrado(): boolean {
    return this._barrado;
  }

  /**
   * Golpe valendo agora (fase ativa)? A apresentação usa para desenhar o
   * arco. Devolve `null` quando não há golpe (o `{}` do Godot).
   */
  golpeAtivo(): GolpeAtivo | null {
    if (this.ataque === '') return null;
    const d = this.acaoDef(this.ataque);
    const f = fasesDe(d, [0.1, 0.15, 0.2]);
    if (this.ataqueT < f[0] || this.ataqueT > f[0] + f[1]) return null;
    return { alcance: d.alcance ?? 40, arco: d.arco ?? 80, dir: this.ataqueDir };
  }

  noAr(): boolean {
    return this._puloT > 0;
  }

  /** Está no ar por voar: barram-na a árvore mais alta que ela e o relevo mais alto que o voo ativo. */
  voando(): boolean {
    return this._voo.voando;
  }

  /** Nada do chão a toca, e ela não toca nada: no pulo ou no voo. */
  foraDoChao(): boolean {
    return this.noAr() || this.voando();
  }

  /** No rasante, ela passa rente: o que está no chão está ao alcance do bico. Quem pega mede o chão da ponta dele (`Ator.boca`): na ladeira ela vai um pouco mais alta. */
  aoAlcanceDoChao(): boolean {
    return this._voo.aoAlcance;
  }

  /** Como ela voa agora: quanto já subiu (0 a 1), o jeito, quanto foi do golpe da investida, e quanto a curva a inclina (rad, positivo para a direita dela). */
  voo(): { quanto: number; jeito: JeitoDeVoar; golpe: number | null; fecha: number; inclina: number; sobe: number } | null {
    return this.voando() ? { quanto: this._voo.quanto, jeito: this._voo.jeito, golpe: this._voo.golpe, fecha: this._voo.fecha, inclina: this._voo.inclina, sobe: this._voo.sobe } : null;
  }

  /** A altitude (m) de quem voa, entre os dois últimos passos como a `vista`; `null`, fora do voo. */
  altitude(alfa: number): number | null {
    if (!this.voando()) return null;
    const y = this._voo.altitude, de = this._antesY;
    return de === null ? y : de + (y - de) * clamp(alfa, 0, 1);
  }

  /** Quanto da altura do voo a tela mostra, no mesmo ponto da `altitude`; `null`, fora dele. */
  vooNaVista(alfa: number): VooNaVista | null {
    return this._voo.naVista(this._voo.altitude - (this.altitude(alfa) ?? 0));
  }

  /** O impulso de quem vai levantar voo: agachando (até 1) e esticando as pernas (até −0,5); 0, nenhum. */
  impulso(): number {
    return this._voo.impulso;
  }

  /** Passa a ser outro animal, no lugar e no embalo em que está: o que o de antes fazia com a boca não se completa. */
  vestir(animal: Animal): void {
    if (animal === this.animal) return;
    this.desistir();
    this.golpes.parar();
    this.erguida = 0;
    this.forca.soltar();
    this.peso.largar();
    this.animal = animal;
    this.porte = medidasDe(animal).porte;
    this.velocidade = (this.defs.mover?.velocidade ?? 110) * this._trote();
  }

  /** Posta noutro lugar (TELEPORTE): o caminho, o voo e o que ela fazia acabam aqui, senão o salto a puxaria de volta. */
  porEm(p: Vec2): void {
    this.cancelarRota();
    this.golpes.parar();
    this._puloT = this.z = this._puloFilaT = 0;
    this._puloPedido = false;
    this._voo.parar();
    this._bote = false;
    this._boteRotaS = -1;
    this._puloAte = this._saltoPedra = this._naPonte = this._ponteSaida = this._fazendo = this._recua = this._ondeCabe = null;
    this.erguida = this._ficaT = 0;
    this.forca.soltar();
    this.peso.largar();
    this.desvio.largar();
    if (this._costas) this._dirSuave = this._olharSuave = this.olhar;
    this._costas = null;
    this._comoVai = 1;
    this.pos = { ...p };
  }

  drenarEventos(): string[] {
    const e = this.eventos;
    this.eventos = [];
    return e;
  }

  /** As crateras pedidas desde a última drenagem (em px locais). */
  drenarCrateras(): Vec2[] {
    const crateras = this.crateras;
    this.crateras = [];
    return crateras;
  }

  /** Impactos de tiros desde a última drenagem (em px locais). */
  drenarImpactos(): Vec2[] {
    const impactos = this.impactos;
    this.impactos = [];
    return impactos;
  }

  /**
   * REBASE DA JANELA (streaming): desloca TODAS as posições locais em px.
   *
   * Quando a janela procedural anda `delta` células, a `Mundo` muda de origem e
   * o mesmo ponto de mundo passa a ter `-delta` células de coordenada local. O
   * corpo, o traço, a rota, as marcas, os tiros e os impactos são rebaseados
   * juntos — nenhum efeito fica para trás. A posição de MUNDO não muda.
   */
  rebasear(dxPx: number, dzPx: number): void {
    if (!Number.isFinite(dxPx) || !Number.isFinite(dzPx)) return;
    // CADA PONTO UMA VEZ SÓ (2026-12-03): a rota sai do traço por
    // simplificação e reaproveita os MESMOS objetos de ponto; mexer o traço e
    // depois a rota andava esses pontos duas vezes, e a cada troca de janela o
    // caminho desenhado saltava 16 células e virava uma forma aleatória.
    const movidos = new Set<Vec2>();
    const mexer = (p: Vec2): void => {
      if (movidos.has(p)) return;
      movidos.add(p);
      p.x -= dxPx;
      p.y -= dzPx;
    };
    mexer(this.pos);
    mexer(this._antes);
    for (const p of this.traco) mexer(p);
    // Os pontos andaram no lugar: os arcos são refeitos com as contas da origem nova.
    this._arcosTracoDe = null;
    for (const p of this.rota) mexer(p);
    if (this._tracoCorte) mexer(this._tracoCorte.de);
    if (this._tracoFeito) mexer(this._tracoFeito.fim);
    for (const m of this.marcas) mexer(m.ponto);
    for (const e of this.efeitos) mexer(e.pos);
    for (const p of [...this.impactos, ...this.crateras]) mexer(p);
    if (this._tiroEm) mexer(this._tiroEm);
    if (this._cargaPonto) mexer(this._cargaPonto);
    if (this._mira) mexer(this._mira);
    if (this._fazendo?.alvo) mexer(this._fazendo.alvo);
    // B37: o bote em voo e a decolagem do pulo também são posições locais.
    // Sem isso, a troca de janela no meio do voo puxava o corpo de volta para
    // a reta antiga (16 células de teletransporte, e a troca seguinte de novo).
    mexer(this._boteDe);
    mexer(this._boteAte);
    mexer(this._puloDecolagem);
    if (this._puloAte) mexer(this._puloAte);
    mexer(this._ultimaPosValida);
    if (this._ondeCabe) mexer(this._ondeCabe);
    if (this._recua) mexer(this._recua);
    mexer(this._contornoPos);
    for (const p of this._saida ?? []) mexer(p);
    for (const p of this._saidaBarrada) mexer(p);
    if (this._semVolta) mexer(this._semVolta.de);
    this.desvio.rebasear(dxPx, dzPx);
    // A batida na árvore é lida depois da troca de janela, no mesmo quadro.
    if (this.esbarraoEm) {
      mexer(this.esbarraoEm.de);
      mexer(this.esbarraoEm.arvore);
    }
    // Os colisores são da `Mundo`: anda uma cópia, até `_religarColisores` achar o da nova.
    this._trocarColisores((c) => ({
      ...c,
      a: v2(c.a.x - dxPx, c.a.y - dzPx),
      b: v2(c.b.x - dxPx, c.b.y - dzPx),
      ...(c.pe ? { pe: v2(c.pe.x - dxPx, c.pe.y - dzPx) } : {}),
      ...(c.passos ? { passos: c.passos.map((p) => v2(p.x - dxPx, p.y - dzPx)) } : {}),
    }));
  }

  /**
   * Onde DESENHÁ-LA (px da sim): entre o passo anterior e o último, na fração `alfa` (0 a 1) do passo seguinte
   * que o quadro já acumulou. Sem isto o quadro fora de 1/60 s mostra 0, 1 ou 2 passos, e ela treme. Um salto de
   * posição (teleporte) aparece direto. A regra do jogo lê `pos`.
   */
  vista(alfa: number): { x: number; y: number; z: number } {
    const { x, y } = this.pos;
    if (!(Math.hypot(x - this._antes.x, y - this._antes.y) <= SALTO_VISTA_PX)) return { x, y, z: this.z };
    const a = clamp(alfa, 0, 1);
    return { ...lerp(this._antes, this.pos, a), z: this._antesZ + (this.z - this._antesZ) * a };
  }

  /** A criatura está atordoada (não obedece comando e não anda)? */
  atordoado(): boolean {
    return this.atordoadoT > 0;
  }

  /** PT1: o salto de uma pedra da travessia em curso: de onde, até onde (px) e a fração andada; o corpo vai de um apoio ao outro. */
  saltoDePedra(): { de: Vec2; ate: Vec2; u: number } | null {
    if (!this._bote || this._saltoPedra === null) return null;
    return { de: this._boteDe, ate: this._boteAte, u: clamp(1 - this._puloT / Math.max(this._puloDur, 0.001), 0, 1) };
  }

  /** R48: o mergulho em curso, da borda da cachoeira ao poço: de onde, até onde (px) e a fração andada. */
  mergulho(): { de: Vec2; ate: Vec2; u: number } | null {
    return this._bote && this._mergulha ? { de: this._boteDe, ate: this._boteAte, u: clamp(1 - this._puloT / Math.max(this._puloDur, 0.001), 0, 1) } : null;
  }

  /** Está no SPRINT do segurar (correndo)? Só leitura. */
  correndo(): boolean {
    return this._sprint;
  }

  /** Como ela anda agora: true = TROTE, false = PASSO. Na marcha livre, é a velocidade que diz. */
  trotando(): boolean {
    return this.trote || (this._diretaAtiva && this._depressa);
  }

  /** Velocidade de CRUZEIRO da marcha atual (px/s), sem sprint/rampa/embalo. */
  velocidadeBase(): number {
    return this._marchaGuiada || (this.trote || this.voando() ? this.velocidade : this.velocidadeCaminhada);
  }

  /** Ainda no curto período de invencibilidade depois de um golpe? */
  invencivel(): boolean {
    return this._invencivelT > 0;
  }

  /**
   * O INIMIGO acertou (v0.14): empurra `forcaPx` na direção `dir` e deixa
   * `atordoamentoS` sem agir. Devolve `false` se não valeu (invencível ou já
   * atordoada).
   */
  levarGolpe(dir: Vec2, forcaPx: number, atordoamentoS: number): boolean {
    if (this.atordoadoT > 0 || this._invencivelT > 0) return false;
    if (this.firme()) {
      this.eventos.push('firma:aguenta');
      return false;
    }
    let d = dir;
    if (length(d) < 0.001) d = length(this.olhar) > 0.01 ? mul(this.olhar, -1) : RIGHT();
    this._empurraoExt = add(this._empurraoExt, mul(normalized(d), Math.max(forcaPx, 0)));
    this.atordoadoT = Math.max(this.atordoadoT, Math.max(atordoamentoS, 0));
    this._invencivelT = Math.max(this._reacaoCfg.invencivel_s ?? 0.8, 0);
    // o susto corta o sprint (a rota continua guardada)
    this._sprint = false;
    this._sprintCaudaT = 0;
    this.golpes.parar();
    // o golpe no meio do pulo automático desfaz a mira: ela cai de onde estiver
    this._puloAte = null;
    this.eventos.push('levou:golpe');
    this._cairDaPedra(d, Math.max(forcaPx, 0));
    return true;
  }

  // ---------------------------------------------------------------- comandos

  /**
   * Recebe um comando (`sim/comandos`). Devolve "ok", "ok: <detalhe>" ou
   * "recusado: <motivo>" — quem mostra é a HUD.
   */
  comandar(cmd: Comando, mundo: Mundo, alvos: readonly Alvo[] = []): string {
    if (this.atordoado()) return 'recusado: atordoado';
    const a = cmd.acao ?? '';
    switch (a) {
      case 'mover':
        return this._cmdMover(cmd, mundo, alvos);
      case 'ataque':
        return this._cmdAtaque();
      case 'pular':
        return this._cmdPular();
      case 'tiro':
        return this._cmdTiro(cmd);
      case 'segundo_toque':
        return this._cmdSegundoToque();
      case 'segurar':
        return this._cmdSegurar();
      case 'soltar_segurar':
        return this._cmdSoltarSegurar();
    }
    if (!this._temDef(a)) return `recusado: ação desconhecida (${a})`;
    return 'recusado: nada a fazer';
  }

  _cmdMover(cmd: Comando, mundo: Mundo, alvos: readonly Alvo[]): string {
    const pts = [{ ...this.pos }, ...(cmd.pontos ?? [])];
    if (pts.length < 2) return 'recusado: caminho vazio';
    // O dedo parado no fim do traço já andado não recomeça o traço no meio da ida.
    const feito = this._tracoFeito;
    this.dedoNoTraco = false;
    const r = this._adotarTraco(pts, mundo, true, alvos);
    this._tracoFeito = feito;
    this._idaComDedo = feito !== null;
    if (r.startsWith('ok: rota')) this._rotaDoTraco = false;
    return r;
  }

  /**
   * TRAÇO AO VIVO (v0.7): a rota é refeita a cada quadro com o desenho até
   * agora; a criatura já caminha por ela. `pontos[0]` é a ORIGEM congelada, e a
   * lista só cresce até o próximo `inicio`.
   */
  tracar(pontos: Vec2[], mundo: Mundo, inicio = false, alvos: readonly Alvo[] = []): string {
    const r = this._adotarTraco(pontos, mundo, inicio, alvos);
    // Na ida sozinha, o dedo que ficou no fim do traço já andado não a segura na margem.
    if (r.startsWith('ok: rota')) this.dedoNoTraco = this._rotaDoTraco = true;
    return r;
  }

  /** Guarda o traço cru, monta a rota e as marcas (travessias). */
  _adotarTraco(pontos: Vec2[], mundo: Mundo, inicio: boolean, alvos: readonly Alvo[]): string {
    if (pontos.length < 2) return 'recusado: caminho vazio';
    if (inicio) {
      this._tracoCorte = null;
      this._tracoFeito = null;
      this._idaComDedo = false;
      this._recomeco = 'traco';
      this.tracoT = 0;
    } else if (this._tracoFeito) {
      const { n, fim } = this._tracoFeito;
      // o dedo parado treme uns px: só conta o que passa da folga de chegada
      if (pontos.length <= n || distance(pontos[pontos.length - 1], fim) <= (this.rotaCfg.chegada_px ?? 12)) {
        return TRACO_JA_ANDADO;
      }
      this._tracoCorte = { n, de: { ...this.pos } };
      this._tracoFeito = null;
      this._idaComDedo = false;
      this._recomeco = 'pedaco';
      this.tracoT = 0;
    }
    this._tracoN = pontos.length;
    const corte = this._tracoCorte;
    this.traco = (corte ? [corte.de, ...pontos.slice(corte.n)] : pontos).map((p) => ({ ...p }));
    let nova = this._pontosDeRota(this.traco, this._mundoDoPasso(mundo));
    if (!nova.length) return 'recusado: caminho curto';
    if (this._recomeco === 'traco') {
      // ela andou enquanto o dedo descia: põe NA FRENTE o trecho que a traz de
      // volta ao começo do traço (depois da simplificação).
      const base = { ...this.pos };
      if (distance(base, nova[0]) > (this.rotaCfg.chegada_px ?? 12)) nova = [base, ...nova];
    }
    const recomeca = this._recomeco !== '';
    nova = this._atrair(nova, mundo, recomeca);
    this._guardarRota(nova, recomeca);
    this._recomeco = '';
    this._montarMarcas(alvos);
    return `ok: rota de ${Math.trunc(this.totalRota)} px`;
  }

  /** PT1: a rota que atravessa a água perto de uma travessia ou de um tronco-ponte passa por ele (`atrair`). */
  _atrair(rota: Vec2[], mundo: Mundo, recomeca: boolean): Vec2[] {
    const col = colisoresDe(mundo), pedras = this.puloAuto ? col.travessias : [];
    const linhas = [...pedras, ...col.lista()].filter((k) => k.ponte && (k.tipo === 'tronco' || k.tipo === 'travessia'));
    const agua = mundo.agua;
    if (recomeca) this._semAtracao = false;
    // Quem voa passa por cima.
    if (!linhas.length || !agua || this._semAtracao || medidasDe(this.animal).voo) {
      this._atraiCortes = [];
      this._atraiEspera = null;
      return rota;
    }
    const r = atrair(rota, linhas, (p) => agua.lamina(p) !== null, (p, q) => distance(mundo.limitarSegmento(p, q, SUPERFICIE), q) < 0.01, { vai: recomeca ? 0 : this.rotaT, cortes: recomeca ? [] : this._atraiCortes, emCima: this._naPonte !== null }, mundo.celulaPx);
    this._atraiCortes = r.cortes;
    this._atraiEspera = r.espera;
    return r.rota;
  }

  /** O traço de agora acabou (chegou ou foi desfeito): o dedo que ficou na tela não o recomeça. */
  _encerrarTraco(): void {
    if (this._idaComDedo) return;
    if (this.traco.length) this._tracoFeito = { n: this._tracoN, fim: { ...this.traco[this.traco.length - 1] } };
  }

  /**
   * O traço vira PONTOS DE REFERÊNCIA: DESCONTO INICIAL, Douglas-Peucker e a
   * LIMPEZA DOS AMONTOADOS (v0.11.1).
   */
  _pontosDeRota(pts: Vec2[], mundo: Mundo): Vec2[] {
    if (pts.length < 2) return [];
    let pontos = pts;
    const cortado = descontarInicio(
      pontos,
      this.rotaCfg.desconto_raio_px ?? 44,
      this.rotaCfg.desconto_janela_px ?? 140
    );
    if (cortado.length < pontos.length && cortado.length >= 2) {
      // se a reta até o ponto de alinhamento atravessa parede, o desvio
      // inicial era necessário: não corta.
      if (mundo.caminhoLivre(pontos[0], cortado[1], SUPERFICIE)) pontos = cortado;
    }
    let nova = simplificar(pontos, this.rotaCfg.simplificar_px ?? 10);
    // AMONTOADO: retorno a uma zona do tamanho do animal em poucos px de arco.
    const livre = (a: Vec2, b: Vec2): boolean => mundo.caminhoLivre(a, b, SUPERFICIE);
    nova = limparAmontoados(
      nova,
      this.rotaCfg.amontoado_raio_px ?? 24,
      this.rotaCfg.amontoado_janela_px ?? 100,
      livre
    );
    if (nova.length < 2 || comprimento(nova) < 6) return [];
    return nova;
  }

  /**
   * Adota `nova` como rota. `reiniciar` zera o progresso (rota nova); sem ele
   * o progresso é preservado (o traço ao vivo só CRESCE no fim).
   */
  _guardarRota(nova: Vec2[], reiniciar: boolean): void {
    this._rotaDePouso = false;
    // Sair do repouso decide a marcha de novo; o traço que cresce só passa do passo ao trote.
    const partindo = this.rota.length === 0 && !this.emInercia();
    const andava = !partindo && !this._barrado && !this.segurada();
    this.rota = nova;
    this.totalRota = comprimento(this.rota);
    if (partindo) this.trote = false;
    if (this.totalRota > this._curtoPx() && !this.trote) {
      this.trote = true;
      this._rampaT = this._rampaDe(this._vel);
    }
    this._arcosRota = arcosPontos(this.rota);
    this._inerciaT = 0; // caminho novo cancela a inércia do antigo
    this._diretaAtiva = false; // e a direção direta
    this._direta = ZERO();
    this._trilho = null;
    this._barrado = false;
    // o traço mudou: o ponto depois do obstáculo é procurado de novo (andando pela volta já achada, o que cresceu não a desfaz)
    if (reiniciar || this._correndo() || !this._naVoltaAchada()) this._rodeiaS = -1;
    this._quinaS = -1;
    if (reiniciar) {
      this.rotaT = 0;
      this._largarDesvio();
      this.desvio.largar();
      this._procurouS = -Infinity;
      this._deslizeC = null;
      this._largarSaida();
      this._contornoS = 0;
      this._contornoPx = 0;
      this._contornoPos = this.pos;
      // andando, ela vira a partir do rumo em que vai (o traço para trás a fazia deslizar de costas)
      if (!medidasDe(this.animal).curva) this._dirSuave = (andava || this.voando()) && length(this.olhar) > 0.01 ? { ...this.olhar } : ZERO();
      else this._rumoDeSaida();
      this._olharSuave = ZERO();
      // um traço ao vivo que CONTINUA um SEGURAR não corta o sprint nem a cauda
      if (!this._sprint) this._sprintCaudaT = 0;
      // rota nova joga fora a CARGA
      this._zerarCarga();
      // e parte da velocidade em que ela está: parada, do zero; a passo ou trotando, sem tranco
      if (!this._sprint) this._rampaT = this._rampaDe(this._vel);
      this.marcas = [];
      this._disparadas = {};
      this.miraFinalId = '';
      this._perseguindo = false;
      this._embaloFinalFeito = false;
      this._turboT = 0;
      // a "estrada" ganha fases próprias (mesma semente = mesmo caminho)
      this._fase1 = this.rng.next() * TAU;
      this._fase2 = this.rng.next() * TAU;
      this.eventos.push('rota:nova');
    }
  }

  // ---------------------------------------------------------------- marcas (travessias)

  /** Monta as marcas pendentes: as TRAVESSIAS de alvo na rota. */
  _montarMarcas(alvos: readonly Alvo[]): void {
    // travessias: refeitas a cada atualização (a rota cresce)
    this.marcas = this.marcas.filter((m) => m.tipo !== 'batida');
    this._marcasDeTravessia(alvos);
    // a MARCA do alvo nasce durante o caminho, quando a PONTA do traço o alcança
    if (this.rota.length >= 2) {
      const ponta = this.rota[this.rota.length - 1];
      this._soltarMarcaLongeDaPonta(alvos, ponta);
      this._marcarAlvoNoFim(alvos, ponta);
    }
  }

  _temMarca(chave: string): boolean {
    return this.marcas.some((m) => m.chave === chave);
  }

  /**
   * Alvos que a ROTA atravessa: marca de BATIDA no ponto mais perto da rota.
   */
  _marcasDeTravessia(alvos: readonly Alvo[]): void {
    if (this.rota.length < 2 || alvos.length === 0) return;
    const cruza = this._combate.batida_cruza_px ?? 8;
    for (const a of alvos) {
      if (!a.travavel) continue;
      const alvoP = a.pos;
      const limite = a.raio + cruza;
      let melhor = ZERO();
      let melhorD = limite;
      let melhorDir = ZERO();
      for (let i = 1; i < this.rota.length; i++) {
        const a0 = this.rota[i - 1];
        const a1 = this.rota[i];
        const ab = sub(a1, a0);
        const l2 = dot(ab, ab);
        if (l2 < 0.0001) continue;
        const t = clamp(dot(sub(alvoP, a0), ab) / l2, 0, 1);
        const q = add(a0, mul(ab, t));
        const d = distance(q, alvoP);
        if (d <= melhorD) {
          melhorD = d;
          melhor = q;
          melhorDir = normalized(ab);
        }
      }
      if (melhor.x === 0 && melhor.y === 0 && melhorD >= limite) continue;
      // uma batida por alvo em cada traço: ele anda (e o empurrão o move), e a
      // chave com o ponto renascia a cada quadro com o dedo na tela
      const chave = `batida:${a.id}`;
      if (this._disparadas[chave] || this._temMarca(chave)) continue;
      this.marcas.push({
        tipo: 'batida',
        ponto: melhor,
        alvo_id: a.id,
        dir: melhorDir,
        chave,
      });
    }
  }

  /** O gatilho: a criatura passou pelo ponto da marca (até `batida_gatilho_px`). */
  _checarMarcas(alvos: readonly Alvo[]): void {
    if (this.marcas.length === 0) return;
    const raio = this._combate.batida_gatilho_px ?? 24;
    for (const m of [...this.marcas]) {
      if (distance(this.pos, m.ponto) <= raio) this._disparar(m, alvos);
    }
  }

  _disparar(m: Marca, alvos: readonly Alvo[]): void {
    this.marcas = this.marcas.filter((x) => x !== m);
    this._disparadas[m.chave] = true;
    if (m.tipo === 'batida') {
      const id = m.alvo_id ?? '';
      const a = porId(alvos, id);
      if (!a) return;
      if (distance(this.pos, a.pos) > (this._combate.batida_tol_px ?? 34) + a.raio) return;
      empurrarAlvo(alvos, id, m.dir, this._combate.batida_empurrao ?? 26);
      this._cmdGolpe('batida', m.dir);
      // EMBALO LONGO do empurrão: passa mais rápido e desacelera
      this._iniciarEmbalo(this._embalo.longo_s ?? 0.6, this._embalo.longo_fator ?? 2.0);
      this.eventos.push('batida:' + id);
      this.eventos.push('acerto:' + id);
    }
  }

  /** EMBALO (v0.9.2): um "pico" de velocidade que sobe e desce suave. */
  _iniciarEmbalo(duracao: number, fator: number): void {
    this._turboDur = Math.max(duracao, 0.05);
    this._turboT = this._turboDur;
    this._turboFator = Math.max(fator, 1);
  }

  _fatorEmbalo(): number {
    if (this._turboT <= 0 || this._turboDur <= 0) return 1;
    const u = clamp(1 - this._turboT / this._turboDur, 0, 1);
    return 1 + (this._turboFator - 1) * Math.sin(Math.PI * u);
  }

  /** O trote do animal de agora, em partes do do lobo. */
  _trote(): number {
    return medidasDe(this.animal).trote ?? 1;
  }

  /** Até quanto o animal de agora vira num segundo (graus), e em que ritmo o rumo dele chega ao pedido (por segundo). `arco`: no arco do pesado. */
  _giro(arco: number | null = null): { maximo: number; ritmo: number } {
    const vira = medidasDe(this.animal).vira ?? 1;
    if (arco) return { maximo: arco, ritmo: Math.max(this.rotaCfg.giro_suavidade ?? 10, 0) };
    return { maximo: Math.max(this.rotaCfg.giro_max_graus_s ?? 720, 0) * vira, ritmo: Math.max(this.rotaCfg.giro_suavidade ?? 10, 0) * vira };
  }

  /** Não há lugar para o arco: no ar, na ponte, contornando, ou ainda junto do que o parou. */
  private _noAperto(): boolean {
    return this.foraDoChao() || !!this._naPonte || !!this._trilho?.preso || this._contornando();
  }
  private _contornando(): boolean {
    return this._barrado || !!this._deslizeC || this._desvios > 0 || this._rodeiaS >= 0 || this._quinaS >= 0 || this._esbarradas.size > 0;
  }
  /** Corre de verdade: o pesado que ainda não pegou a corrida, ou que a perdeu, encosta e contorna como andando. */
  private _comCorrida(): boolean {
    return this._correndo() && (!medidasDe(this.animal).inercia || this.peso.corre(this.velocidade / (this._mundoReal?.celulaPx ?? 32)));
  }

  /** O arco de quem é pesado, a `vel` (px/s), de `base` para `alvo`: os graus por segundo e, se ele só passa pelo lado mais comprido, o rumo a seguir (`para`). Sem `graus`, ele vira como os outros: no aperto, na ponte, no ar e contornando. */
  private _arco(mundo: Mundo, base: Vec2, alvo: Vec2, vel: number, fecha: boolean): { graus: number | null; para: Vec2 | null } {
    const { curva } = medidasDe(this.animal), px = mundo.celulaPx;
    if (curva && this._emVolta) return { graus: curva.parado_graus_s, para: null };
    if (!curva || vel <= 0 || this._noAperto()) return { graus: null, para: null };
    // A água funda também o segura, se ele não está nela nem vai a ela: o rumo direto mira longe, e o que conta é logo ali.
    const ali = DOIS_RAIOS * raioDoArco(curva, vel / px) * px, longe = distance(base, alvo), seco = !mundo.sustentadoEm(base) && !mundo.sustentadoEm(longe > ali ? add(base, mul(sub(alvo, base), ali / longe)) : alvo), em = (p: Vec2): Vec2 => add(base, mul(p, px));
    // (nas teclas ele não contorna: se um lado não passa, o outro o tira do vão)
    let molha = false;
    const raio = raioQueCabe(curva, vel / px, this._dirSuave, mul(sub(alvo, base), 1 / px), fecha, (a, b) => {
      const de = em(a), ate = em(b);
      molha = seco && mundo.sustentadoEm(ate);
      return !molha && distance(mundo.limitarSegmento(de, ate, SUPERFICIE), ate) < 0.01;
    }, () => molha || (this._diretaAtiva && !this._trilho));
    if (!raio) return { graus: null, para: null };
    return { graus: (vel / px / Math.abs(raio)) * (180 / Math.PI), para: raio > 0 ? null : fromAngle(angle(this._dirSuave) - (Math.sign(faltaVirar(this._dirSuave, base, alvo)) * Math.PI) / 2) };
  }

  /** A velocidade (px/s) deste passo para a que se `pede`: correndo, o pesado demora a chegar a ela e a perdê-la, freia na curva fechada e para no fim. `falta`: do rumo ao que se pede (rad); `resta`: de caminho (px). */
  private _comPeso(pede: number, falta: number, resta: number, dt: number, px: number): number {
    const { inercia, curva } = medidasDe(this.animal);
    if (curva && this._emVolta && (this._emVolta = Math.abs(falta) > AINDA_VIRA && !this.foraDoChao())) pede = Math.min(pede, passosEmVolta(curva) * px);
    if (this.peso.inverteu && !this.foraDoChao()) {
      this.peso.largar();
      return Math.min(pede, passosEmVolta(curva!) * px);
    }
    if (!inercia || this.foraDoChao()) return pede;
    // no aperto ele não corre; raspar num tronco não é aperto
    const aperto = this._barrado || this._rodeiaS >= 0 || this._quinaS >= 0 || this._esbarradas.size > 0 || this._contornoPx > px;
    const trote = this.velocidade / px, v = aperto ? Math.min(pede / px, trote) : pede / px;
    return this.peso.rumoA(inercia, Math.min(v > trote ? Math.max(trote, v * naCurva(falta)) : v, atePararEm(inercia, resta / px)), this._vel / px, trote, dt) * px;
  }

  /** Quanto falta (px), em linha reta, do pesado ao fim do caminho; dos outros, e no trilho, 0. */
  private _longeDoFim(base: Vec2): number {
    return !(medidasDe(this.animal).curva || this.golpes.arrasta) || this._trilho || !this.rota.length ? 0 : distance(base, this.rota[this.rota.length - 1]);
  }

  /** O corpo se vira para onde andou (`real`, px): o pesado, com a garupa atrás da cabeça. */
  private _acompanhar(real: Vec2, dt: number, suavidade: number, maximo: number, px: number): Vec2 {
    const { curva } = medidasDe(this.animal);
    if (curva) this.peso.inverteu = length(real) > 0.01 && Math.abs(wrapPi(angle(real) - angle(this._olharSuave))) > INVERTEU;
    return curva ? segueACabeca(curva, this._olharSuave, real, this.peso.inverteu ? Infinity : length(real) / px, dt) : this._suavizarDirecao(this._olharSuave, normalized(real), dt, suavidade, maximo);
  }

  /** Quanto o SPRINT acelera AGORA (1 = normal), com a CAUDA caindo aos poucos. Quem trota devagar acelera mais: a corrida é a mesma. */
  _fatorSprint(): number {
    const cheio = Math.max((this._sprintCfg.fator ?? 1.7) / this._trote(), 1);
    if (this._sprint) return cheio;
    if (this._sprintCaudaT <= 0) return 1;
    const dur = Math.max(this._sprintCfg.cauda_s ?? 0.6, 0.01);
    const u = clamp(this._sprintCaudaT / dur, 0, 1);
    return 1 + (cheio - 1) * u;
  }

  /** Duração da RAMPA de aceleração do começo da caminhada. */
  _rampaS(): number {
    return Math.max(this.rotaCfg.rampa_s ?? 0.3, 0.0001);
  }

  /** Quanto da velocidade vale AGORA (ou `daqui` a uns segundos): 0,15 → 1,0 em `_rampaS()`, smoothstep. */
  _fatorRampa(daqui = 0): number {
    const u = clamp((this._rampaT + daqui) / this._rampaS(), 0, 1);
    return 0.15 + 0.85 * smoothstep(0, 1, u);
  }

  /** O ponto da rampa em que a marcha de agora, neste chão, anda a `vel` (px/s). */
  _rampaDe(vel: number): number {
    const cheia = this.velocidadeBase() * this._fatorTerreno() * this._encostaF;
    const f = cheia > 0 ? clamp((vel / cheia - 0.15) / 0.85, 0, 1) : 0;
    // o inverso de `smoothstep`
    return this._rampaS() * (0.5 - Math.sin(Math.asin(1 - 2 * f) / 3));
  }

  /**
   * Fator de velocidade do que ela leva na boca e do TERRENO externo no ponto atual: até 1, ou até o nado de quem nada mais depressa do que anda.
   * Defensivo: sem regra, valor não-finito, NaN ou ≤ 0 → 1 (chão neutro).
   */
  _fatorTerreno(): number {
    const regra = this.terreno, leva = this.golpes.passoCom * this._comoVai;
    if (!regra || this.voando()) return leva;
    const f = regra.fatorVelocidade(this.pos.x, this.pos.y);
    if (!Number.isFinite(f) || f <= 0) return leva;
    return leva * clamp(f, 0, Math.max(1, medidasDe(this.animal).nado ?? 1));
  }

  // ---------------------------------------------------------------- efeitos

  /** Tiros: andam na direção do disparo e param no primeiro alvo. */
  _atualizarEfeitos(dt: number, alvos: readonly Alvo[]): void {
    for (const e of [...this.efeitos]) {
      if (e.tipo !== 'tiro') continue;
      const limite = Math.min(e.alcance, e.distanciaDestino ?? e.alcance);
      const quanto = Math.min(e.velocidade * dt, Math.max(0, limite - e.andado));
      e.pos = add(e.pos, mul(e.dir, quanto));
      e.andado += quanto;
      this._tiroEm = { ...e.pos };
      let bateu = '';
      for (const a of alvos) {
        if (!reage(a)) continue;
        if (distance(e.pos, a.pos) <= e.raio + a.raio) {
          bateu = a.id;
          break;
        }
      }
      if (bateu !== '') {
        // o empurrão do tiro vem do EFEITO (a carga o escala)
        empurrarAlvo(alvos, bateu, e.dir, e.empurrao ?? (this._combate.tiro_empurrao ?? 24));
        this.eventos.push('acerto:' + bateu);
        this.impactos.push({ ...e.pos });
        this.efeitos = this.efeitos.filter((x) => x !== e);
      } else if (e.andado >= limite) {
        this.impactos.push({ ...e.pos });
        this.efeitos = this.efeitos.filter((x) => x !== e);
      }
    }
  }

  /**
   * O FIM do traço: se ele terminou EM CIMA de um adversário, ele fica marcado
   * como alvo do golpe final. Devolve o texto para a HUD.
   */
  finalizarRota(alvos: readonly Alvo[] = []): string {
    this._montarMarcas(alvos);
    this._checarMarcas(alvos);
    if (this.rota.length === 0) return '';
    return this._marcarAlvoNoFim(alvos, this.rota[this.rota.length - 1]);
  }

  /**
   * TOQUE INTERROMPIDO (B2): o caminho que estava sendo desenhado é anulado.
   * Sem golpe final, sem inércia, sem marca e sem mira: o animal para onde
   * está. Não mexe no que veio de OUTRO toque (carga de tiro, pulo, golpe
   * do inimigo). Devolve se havia algo a anular.
   */
  cancelarRota(): boolean {
    this.dedoNoTraco = false;
    const havia =
      this.rota.length > 0 || this.traco.length > 0 || this.emInercia() || this._perseguindo;
    this._encerrarTraco();
    this.rota = [];
    this._arcosRota = [];
    this.rotaT = 0;
    this.totalRota = 0;
    this.traco = [];
    this.tracoT = 0;
    this._barrado = false;
    this._largarDesvio();
    this._inerciaT = 0;
    this.marcas = [];
    this._disparadas = {};
    this.miraFinalId = '';
    this._perseguindo = false;
    this._embaloFinalFeito = false;
    this._sprint = false;
    this._sprintCaudaT = 0;
    if (havia) this.eventos.push('rota:cancelada');
    return havia;
  }

  /**
   * TOQUE INTERROMPIDO (B2) durante um SEGURAR: o sprint para sem cauda.
   */
  cancelarSegurar(): boolean {
    let havia = false;
    if (this._sprint || this._sprintCaudaT > 0) {
      havia = true;
      this._sprint = false;
      this._sprintCaudaT = 0;
      this.eventos.push('sprint:off');
    }
    return havia;
  }

  /**
   * A MARCA do alvo (v0.10): o FIM do caminho alcançou um adversário? A marca
   * ANDA com ele e vale para o TIRO e para o GOLPE FINAL.
   */
  _marcarAlvoNoFim(alvos: readonly Alvo[], fim: Vec2): string {
    let melhor: Alvo | null = null;
    let melhorD = this._combate.mira_final_raio ?? 34;
    for (const a of alvos) {
      if (!reage(a)) continue;
      const d = distance(fim, a.pos) - a.raio;
      if (d <= melhorD) {
        melhor = a;
        melhorD = d;
      }
    }
    if (!melhor) return '';
    if (this.miraFinalId === melhor.id) return 'ok: alvo marcado';
    this.miraFinalId = melhor.id;
    this._embaloFinalFeito = false;
    this.eventos.push('mira_final:' + this.miraFinalId);
    return 'ok: alvo marcado';
  }

  /**
   * v0.11.4 — a MARCA acompanha a PONTA: se o caminho passou por cima e
   * continuou, terminando LONGE dele, a marca SAI.
   */
  _soltarMarcaLongeDaPonta(alvos: readonly Alvo[], ponta: Vec2): void {
    if (this.miraFinalId === '') return;
    const a = porId(alvos, this.miraFinalId);
    if (!a) {
      this.miraFinalId = '';
      this.eventos.push('mira_final:perde');
      return;
    }
    const d = distance(ponta, a.pos) - a.raio;
    if (d > (this._combate.mira_final_raio ?? 34)) {
      this.miraFinalId = '';
      this._embaloFinalFeito = false;
      this.eventos.push('mira_final:');
    }
  }

  /**
   * O golpe físico que FECHA o caminho: perto do alvo marcado, bate e empurra,
   * e a MARCA SAI (ela está ligada ao caminho).
   */
  _golpeFinal(alvos: readonly Alvo[]): void {
    const id = this.miraFinalId;
    this.miraFinalId = '';
    this._perseguindo = false;
    if (id === '') return;
    const a = porId(alvos, id);
    if (!a) {
      this.eventos.push('mira_final:perde');
      return;
    }
    let dir = sub(a.pos, this.pos);
    if (length(dir) < 0.5) dir = this.olhar;
    dir = normalized(dir);
    this._cmdGolpe('ataque', dir);
    empurrarAlvo(alvos, id, dir, this._combate.mira_final_empurrao ?? 44);
    this.eventos.push('acerto:' + id);
    this.eventos.push('golpe_final:' + id);
  }

  _cmdAtaque(): string {
    // a direção do golpe NÃO vem do gesto: é a ROTA (sem rota, o olhar)
    let para = this.olhar;
    if (this.emRota()) para = this._tangenteEmRota(this.rotaT);
    return this._cmdGolpe('ataque', para);
  }

  /** O golpe do toque, no que está em `ponto` (m de mundo) ou no mais perto à frente; com algo na boca, solta. */
  golpear(ponto: { x: number; z: number } | null): string {
    if (this.atordoado()) return 'recusado: atordoado';
    if (this.firme()) return 'recusado: firme';
    // Quem bate o dedo sem parar pediu o pulo ou as patas firmes: o toque que sobra não golpeia.
    if (medidasDe(this.animal).firma && (this._recargas['pedido'] ?? 0) > 0) return 'recusado: pausa do pulo';
    return this.golpes.pedir(this.animal, ponto, !this.foraDoChao() && !this.segurada() && !this._fazendo);
  }
  /** Parada, ela se vira para o que golpeia (`dir`), no ritmo de sempre. */
  encarar(dir: Vec2, dt: number): void {
    this._virarPara(dir, dt);
  }
  /** Este salto é o bote dela, e não a passada de uma pedra a outra. */
  noBote(): boolean {
    return this._bote && this._saltoPedra === null;
  }

  /** Golpe genérico (ataque físico ou batida): mesma máquina de fases e recarga. */
  _cmdGolpe(nome: string, dir: Vec2): string {
    if (!this._temDef(nome)) return `recusado: sem ${nome} definido`;
    if ((this._recargas[nome] ?? 0) > 0) return 'recusado: recarga';
    if (this.ataque !== '') return 'recusado: golpe em curso';
    if (this.voando()) return 'recusado: voando';
    let d = dir;
    if (length(d) < 0.01) d = this.olhar;
    this.ataque = nome;
    this.ataqueT = 0;
    this.ataqueDir = normalized(d);
    this.olhar = this.ataqueDir;
    this.eventos.push('golpe:' + nome);
    return `ok: ${nome === 'ataque' ? 'atacando' : 'batendo'}`;
  }

  /** Parado, o pesado não pula: só no embalo de um caminho, de uma direção ou do fim deles. */
  _temEmbaloDePular(): boolean {
    return !medidasDe(this.animal).pulo?.so_andando || this.emRota() || this._diretaAtiva || this._inerciaT > 0;
  }

  _cmdPular(): string {
    if (this.voando()) return this._voo.rasante() ? 'ok: rasante' : 'recusado: voando';
    if (this.golpes.pesa) return 'recusado: peso na boca';
    if (!this._temEmbaloDePular()) return this._firmar();
    if ((this._recargas['pular'] ?? 0) > 0) return 'recusado: recarga';
    // Um pulo pedido não emenda noutro: o toque repetido não fica guardado.
    if (this._puloPedido || (this._recargas['pedido'] ?? 0) > 0) return 'recusado: pausa do pulo';
    if (this.noAr()) {
      // no ar do pulo AUTOMÁTICO, que ninguém pediu, ele é percebido na hora e sai no pouso
      const buffer = Math.max(this.defs.pular?.buffer_s ?? 0.6, 0);
      if (buffer <= 0) return 'recusado: já está no ar';
      if (this._puloFilaT > 0) return 'ok: pulo já na fila';
      this._puloFilaT = buffer;
      this.eventos.push('pulo:fila');
      return 'ok: pulo na fila';
    }
    this._iniciarPulo(true);
    return this._bote ? 'ok: bote' : 'ok: pulando';
  }

  /** Parado, quem sabe firma as patas; pedido de novo, não recomeça. */
  private _firmar(): string {
    const { firma } = medidasDe(this.animal);
    if (!firma) return 'recusado: parado';
    if (this.firme()) return 'ok: firme';
    if (this.golpes.ocupa || this._fazendo || this.foraDoChao() || this.atordoado() || (this._recargas['pedido'] ?? 0) > 0) return 'recusado: ocupada';
    this.forca.firmeS = firma.dura_s;
    this._empurraoExt = ZERO();
    this.eventos.push('firma:on');
    return 'ok: firmou';
  }
  /** De patas firmes, nada o tira do lugar. */
  firme(): boolean {
    return this.forca.firmeS > 0;
  }

  /**
   * Começa o arco do pulo em si (fases em `dados/acoes.json`). `bote` (E2b):
   * o pulo MANUAL é um bote — impulso para cima e para frente, parado também;
   * o pulo automático do degrau segue o arco antigo, sem impulso.
   */
  _iniciarPulo(bote = false): void {
    const d = this.defs.pular ?? { fases: [0.06, 0.42, 0.06], altura: 26 };
    const f = fasesDe(d, [0.06, 0.42, 0.06]);
    this._puloDur = Math.max(f[1], 0.1);
    this._puloT = this._puloDur;
    this._puloAltura = (d.altura ?? 26) * (medidasDe(this.animal).pulo?.alto ?? 1);
    this._puloDecolagem = { ...this.pos };
    this._puloPedido = bote;
    this._bote = false;
    this._mergulha = false;
    this._puloEncosta = false;
    this._puloAte = this._saltoPedra = null;
    // o pulo passa do ponto a que ela ia: voltar a ele seria um vaivém
    this._quinaS = -1;
    this.eventos.push('pulo:on');
    if (bote && d.bote) this._armarBote();
  }

  /** Comprimento do bote agora: base × embalo da corrida. */
  comprimentoBote(): number {
    const d = this.defs.pular;
    const base = (d?.bote?.distancia_px ?? 0) * (medidasDe(this.animal).pulo?.longo ?? 1);
    const correndo = this._fatorSprint() > 1.001;
    return base * (correndo ? Math.max(d?.sprint_fator ?? 1, 1) : 1);
  }

  /**
   * E2b — o BOTE: escolhe o destino (o ponto do caminho no alcance; senão
   * reto na direção em que vai) e o corpo voa até lá durante o arco.
   */
  _armarBote(): void {
    let dir = this.olhar;
    if (this.emRota()) dir = this._tangenteEmRota(this.rotaT);
    else if (this._diretaAtiva && length(this._dirSuave) > 0.01) dir = this._dirSuave;
    if (length(dir) < 0.01) dir = this.olhar;
    const comprimento = this.comprimentoBote();
    if (this._naPonte?.passos) this._naPonte = null;
    // B36: andando pela rota, o bote mira o ponto do CAMINHO no fim do
    // alcance, contado ao longo da rota a partir de onde ela está (atalho em
    // linha reta, mesmo com curvas); o caminho acabando antes, o fim dele.
    let rotaS = -1;
    if (this.emRota() && this.totalRota > 0) rotaS = Math.min(this.rotaT + comprimento, this.totalRota);
    const naRota = rotaS >= 0 ? this._pontoEmRota(rotaS) : null;
    const mira = destinoDoBote(this.pos, dir, comprimento, naRota);
    // o tronco de árvore em pé no meio do voo: ela para antes dele (baixo, ela passa por cima)
    const ate = this._ateOTronco(mira);
    const parou = distance(ate, mira) > 0.5;
    this._bote = true;
    this._boteMirado = false;
    this._boteDe = { ...this.pos };
    this._boteAte = ate;
    this._boteAlcance = comprimento;
    this._boteRotaS = !naRota || parou ? -1 : rotaS;
    this._boteRota = this._boteRotaS >= 0 ? this.rota : null;
    const v = sub(mira, this.pos);
    if (length(v) > 0.5) this.olhar = normalized(v);
  }

  /** O ponto mais longe do bote até `ate` sem entrar num tronco de árvore em pé. */
  _ateOTronco(ate: Vec2): Vec2 {
    const real = this._mundoReal;
    if (!real || !Number.isFinite(ate.x) || !Number.isFinite(ate.y)) return ate;
    const lim = this.limitesContato();
    const arvores = colisoresDe(real).perto(this.pos, ate, 2 * real.celulaPx).filter((c) => c.tipo === 'arvore');
    return cortar(this.pos, ate, arvores, (c) => this._raioContato(real, c, lim, true)).p;
  }

  /** Um quadro do voo do bote: a posição segue a reta de-até pelo arco. */
  _voarBote(mundo: Mundo): void {
    if (!this._boteMirado) {
      this._boteMirado = true;
      const mira = this._boteAte, ate = Number.isFinite(mira.x) && Number.isFinite(mira.y) ? mundo.alvoDoBote(this._boteDe, mira, this._boteAlcance) : mira;
      // Recuado para a borda, ele não cai no ponto do caminho que mirou: a rota não salta com ele.
      if (ate !== mira) this._boteRotaS = -1;
      this._boteAte = ate;
      const cai = mundo.relevo && this._saltoPedra === null && mundo.agua?.lamina(ate) != null ? mundo.apoioEm(this._boteDe) - mundo.apoioEm(ate) : 0;
      if (cai > MERGULHO_DESCE) {
        const dura = Math.max(this._puloDur, Math.sqrt((2 * cai) / MERGULHO_G));
        this._puloT *= dura / this._puloDur;
        this._puloDur = dura;
        this._mergulha = true;
      }
      // Só agora se sabe onde ele cai: o vento e o corte leem a linha dele por aqui.
      this.eventos.push('bote:on');
    }
    const u = 1 - this._puloT / Math.max(this._puloDur, 0.001);
    const ideal = add(this._boteDe, mul(sub(this._boteAte, this._boteDe), clamp(u, 0, 1)));
    // B37: ponto inválido cancela o voo (o `_sanear` cuida do resto).
    if (!Number.isFinite(ideal.x) || !Number.isFinite(ideal.y)) {
      this._bote = false;
      this._boteRotaS = -1;
      return;
    }
    if (mundo.dentro(mundo.celulaDe(ideal))) this.pos = ideal;
  }

  /**
   * O pouso do bote: se ela não cabe ali (célula não andável, falésia, dentro
   * de um tronco ou de uma pedra alta), recua pela linha do salto até o último
   * ponto em que cabe; depois, o ESBARRÃO concentrado em
   * quem estiver no raio do pouso (o empurrão do bote é maior que o da batida).
   */
  _pousarBote(mundo: Mundo, alvos: readonly Alvo[]): void {
    this._bote = this._mergulha = false;
    if (this._saltoPedra !== null) {
      this._pousarNaPedra(mundo.celulaPx);
      return;
    }
    const real = this._mundoReal ?? mundo, lim = this.limitesContato();
    // dentro do tronco de árvore ou da pedra alta (o tronco-ponte e a pedra da travessia são chão: ela pousa em cima)
    const cabe = (p: Vec2): boolean =>
      !!this._pedraSob(p) || mundo.andavel(mundo.celulaDe(p), SUPERFICIE) &&
      !colisoresDe(real).perto(p, p, 2 * mundo.celulaPx).some((c) => {
        // A pedra de travessia sem apoio (a cratera a desfez, ou é o flanco dela) está sob ela, mas não é chão.
        const flanco = c.passo && c.altura > lim.passaPorCima && !this._pedraDoCaminho(real, c);
        const r = c.ponte ? 0 : flanco ? c.raio + lim.raioCorpo * mundo.celulaPx : this._raioContato(real, c, lim, true);
        return r > 0 && distanciaAoEixo(p, c) < r;
      });
    if (!cabe(this.pos)) {
      const de = this._boteDe;
      const total = distance(de, this.pos);
      const dir = total > 0.01 ? normalized(sub(this.pos, de)) : ZERO();
      let ok = { ...de };
      for (let s = 0; s <= total; s += 4) {
        const p = add(de, mul(dir, s));
        if (cabe(p)) ok = p;
      }
      this.pos = ok;
    }
    this._subirNaPedra(this._pedraSob(this.pos));
    // B36: caiu no ponto do caminho que mirou — a rota segue dali (o arco
    // salta junto; recuado pelo relevo, a projeção de sempre o alcança).
    if (this._boteRotaS >= 0 && this._boteRota === this.rota && this.emRota() && distance(this.pos, this._boteAte) < 6) {
      this.rotaT = Math.max(this.rotaT, Math.min(this._boteRotaS, this.totalRota));
    }
    this._boteRotaS = -1;
    this._boteRota = null;
    // E3d: o pouso do bote espanta a microfauna (quem ouve é o `main`).
    this.eventos.push('bote:pouso');
    const b = this.defs.pular?.bote;
    const raio = b?.raio_acerto_px ?? 20;
    for (const a of alvos) {
      if (!reage(a)) continue;
      if (distance(this.pos, a.pos) > raio + a.raio) continue;
      let dir = sub(a.pos, this.pos);
      if (length(dir) < 0.5) dir = this.olhar;
      empurrarAlvo(alvos, a.id, normalized(dir), b?.empurrao ?? 40);
      this.eventos.push('bote:acerto:' + a.id);
    }
  }

  /**
   * TIRO DO TOQUE (v0.18/v0.19) — **CARREGADO**. Mira `cmd.destino` (R42: o
   * fim do caminho em curso). O toque em si (`cmd.alvo`) não é mira. Sem
   * destino, não há tiro.
   */
  _cmdTiro(cmd: Comando): string {
    if (this._cargaAtiva) return 'ok: carregando';
    const seguido = (this._recargas['tiro'] ?? 0) > 0;
    if (!seguido) this._tirosSeguidos = 0;
    else if (this._tirosSeguidos >= this._gestoDoTiro.seguidos) return 'recusado: recarga';
    if (!cmd.destino) return 'recusado: sem alvo';
    this._cargaPonto = { ...cmd.destino };
    this._mira = null;
    // v0.19: TEMPO 0 = INSTANTÂNEO (tiro base sai agora, sem estado de carga)
    if (this.cargaTiroS <= 0.001) {
      this._dispararCarga();
      return 'ok: tiro';
    }
    if (seguido) {
      // sai logo depois da pausa do anterior, e no ar espera o chão, como todo tiro
      this._cargaAtiva = true;
      this._cargaT = this._cargaMaxS = this.cargaTiroS;
      return 'ok: tiro';
    }
    this._iniciarCarga();
    return 'ok: carregando';
  }

  /** De onde a mira parte e até onde vai (px): dela, enquanto carrega, ou do tiro que ainda voa; `null` se o tiro não a aceita agora. */
  miraDe(): { de: Vec2; ate: number } | null {
    // o que já foi solto e só espera o chão, ou o fim de um golpe, não se mira de novo
    const solto = !this._mira && this._cargaT >= this._cargaMaxS;
    if (this._cargaAtiva) return this._gestoDoTiro.mira_na_carga && !solto ? { de: this.pos, ate: this._alcanceDoTiro(this._forcaDaCarga()) } : null;
    const tiro = this._gestoDoTiro.mira_depois ? this.efeitos.at(-1) : undefined;
    return tiro ? { de: tiro.pos, ate: tiro.alcance - tiro.andado } : null;
  }

  /** O marcador no chão, nunca além do alcance de agora; `null` sem mira. */
  mira(): Vec2 | null {
    const m = this._mira && this.miraDe();
    if (!m) return null;
    const d = sub(this._mira!, m.de), longe = length(d);
    return longe > m.ate ? add(m.de, mul(d, m.ate / longe)) : { ...this._mira! };
  }

  /** Põe o marcador em `ponto`. A carga passa a esperar `dispararNaMira`. */
  mirar(ponto: Vec2): string {
    if (!this.miraDe()) return 'recusado: sem tiro';
    this._mira = { ...ponto };
    return 'ok: mira';
  }

  /** O tiro sai agora para o marcador, sem esperar o resto da carga (no ar, ao pousar); o que já voa muda de rumo. */
  dispararNaMira(): string {
    const ponto = this.mira();
    this._mira = null;
    if (!ponto) return 'recusado: sem mira';
    if (this._cargaAtiva) {
      this._cargaPonto = ponto;
      this._cargaT = this._cargaMaxS;
    } else {
      const tiro = this.efeitos.at(-1)!, d = sub(ponto, tiro.pos);
      if (length(d) > 0.5) tiro.dir = normalized(d);
      tiro.distanciaDestino = tiro.andado + length(d);
    }
    return 'ok: tiro';
  }

  /** A mira deixa de valer, e o tiro que a esperava não sai. */
  largarMira(): void {
    if (this._mira && this._cargaAtiva) this._zerarCarga();
    this._mira = null;
  }

  /** O tiro saiu há menos que a recarga dele, aceita o segundo toque e ainda não o teve. */
  tiroSolto(): boolean {
    return this._gestoDoTiro.segundo_toque && this._tiroEm !== null && (this._recargas['tiro'] ?? 0) > 0;
  }

  /** SEGUNDO TOQUE: o tiro acaba onde está, no ar ou já caído, e ali abre a cratera. Um por tiro. */
  _cmdSegundoToque(): string {
    if (!this._tiroEm) return 'recusado: sem tiro';
    this.crateras.push(this._tiroEm);
    this._tiroEm = null;
    this.efeitos = this.efeitos.filter((e) => e.tipo !== 'tiro');
    return 'ok: cratera';
  }

  /**
   * Cria o projétil. `carga` (0..1) escala `raio`, `alcance` e `empurrao`.
   * `distancia` (px) é a distância até o ponto marcado (>= 0 encurta o voo da
   * tiro dirigido; -1 = sem destino).
   */
  _atirar(dir: Vec2, carga = 0, distancia = -1): void {
    const c = clamp(carga, 0, 1);
    const alcance = this._alcanceDoTiro(c);
    const e: EfeitoTiro = {
      tipo: 'tiro',
      pos: { ...this.pos },
      dir: { ...dir },
      elemento: TIRO_DELA, // E2b: tiro = fogo (acende onde cai)
      raio: (this._combate.tiro_raio ?? 9) * this._escalaCarga(c, 'tiro_carga_raio_x'),
      andado: 0,
      alcance,
      empurrao: (this._combate.tiro_empurrao ?? 24) * this._escalaCarga(c, 'tiro_carga_empurrao_x'),
      velocidade: this._combate.tiro_velocidade ?? 420,
    };
    // O destino marcado encurta o voo; sem alvo o impacto é no fim da rota.
    if (distancia >= 0) e.distanciaDestino = distancia;
    this.efeitos.push(e);
    this._tiroEm = { ...e.pos };
  }

  _alcanceDoTiro(carga: number): number {
    return (this._combate.tiro_alcance ?? 280) * this._escalaCarga(carga, 'tiro_carga_alcance_x');
  }

  /** O TAMANHO do tiro (0..1), do tempo de carga, e não de quanto dele já passou. */
  _forcaDaCarga(): number {
    return clamp(this.cargaTiroS / this.tiroCargaMaxS(), 0, 1);
  }

  /** Quanto uma grandeza do tiro cresce com a carga: `1 + (x - 1) * carga`. */
  _escalaCarga(carga: number, chave: string): number {
    const bruto = this._combate[chave];
    const x = Math.max(typeof bruto === 'number' ? bruto : 1, 1);
    return 1 + (x - 1) * clamp(carga, 0, 1);
  }

  /**
   * SEGURAR (v0.16) — **CORRER**: zera a carga em curso e liga o SPRINT
   * CONTÍNUO. Sem caminho, ou quase no fim dele, recusa.
   */
  _cmdSegurar(): string {
    if (!this._diretaAtiva && (!this.emRota() || this.quaseNoFim())) return 'recusado: parada';
    if (this._cargaAtiva) this._zerarCarga();
    if (this.golpes.pesa) return 'recusado: peso na boca';
    if (this._sprint) return 'ok: já em sprint';
    if (!this.trote) {
      // corrida acelerada não existe a passo
      this.trote = true;
      this._rampaT = this._rampaDe(this._vel);
    }
    this._sprint = true;
    this.eventos.push('sprint:on');
    return 'ok: sprint';
  }

  /** Ela larga o caminho, vira para `alvo`, chega a ele e faz `oque`, no tempo e à distância de `ela`. Outro comando, golpe ou salto interrompe. */
  interagir(oque: Fazer, alvo: AlvoDeFazer | null, ela: DefsFazer): string {
    if (this.foraDoChao() || this.segurada()) return 'recusado: ocupada';
    if (this.golpes.ocupa) return 'recusado: boca cheia';
    this.trote = false;
    if (this._diretaAtiva) this._pararDireta();
    this.cancelarRota();
    this._fazendo = { oque, alvo, t: 0, ela, chegando: !!alvo };
    return `ok: ${oque}`;
  }

  /** O que ela fazia não se completa. */
  desistir(): void {
    this._fazendo = null;
    this._ficaT = 0;
  }

  /** Quanto ela anda (px) até a boca ficar no alvo; negativo, recua. */
  _faltaAteABoca(alvo: PontoDeFazer, ela: DefsFazer, px: number): number {
    return distance(alvo, this.pos) - bocaNo(ela, alvo) * this.porte * px;
  }

  /** Dá para levar a boca até o alvo andando reto, sem tronco, pedra nem paredão no meio? O que está aos pés dela, do lado de cá deles, sempre: ela recua o que der; só no que está no alto ela precisa caber. Da pedra da travessia, e do tronco-ponte, ela não sai para isso. */
  levaABoca(alvo: PontoDeFazer, ela: DefsFazer, mundo: Mundo): boolean {
    const px = mundo.celulaPx, falta = this._faltaAteABoca(alvo, ela, px), lim = this.limitesContato();
    // A boca vai à frente do corpo: sem isto ela passaria por dentro do tronco fino em que o corpo encosta.
    const barra = (c: Colisor): boolean => (c.tipo === 'arvore' ? this._raioContato(mundo, c, lim) > 0 : c.altura > lim.passaPorCima && !(c.tipo === 'tronco' && this.sobTronco()) && !this._emCimaDe(c));
    if (colisoresDe(mundo).perto(this.pos, alvo, 0).some((c) => barra(c) && noMeio(this.pos, alvo, c))) return false;
    const noAlto = alvo.noAlto !== undefined;
    if (this._naPonte || (falta <= 0 && !noAlto)) return (noAlto ? Math.abs(falta) : falta) <= LONGE_OFERECE_M * px;
    const ate = sub(alvo, this.pos), passo = mul(length(ate) > 0.5 ? normalized(ate) : this.olhar, falta);
    return distance(this._rente(passo, this._mundoDoPasso(mundo)), add(this.pos, passo)) <= LONGE_OFERECE_M * px;
  }

  /** Onde ela chega com esse passo, rente ao tronco: a folga dele a deixaria longe do que caiu ao pé. */
  _rente(passo: Vec2, mundo: Mundo): Vec2 {
    this._semFolga = true;
    const ate = mundo.limitarSegmento(this.pos, add(this.pos, passo), SUPERFICIE);
    this._semFolga = false;
    return ate;
  }

  /** De frente para o alvo, dá os passos que faltam, ou os que sobram, até a boca ficar nele. Devolve se ainda está a caminho; barrada indo, e longe dele, desiste. */
  _chegar(alvo: PontoDeFazer, ela: DefsFazer, dt: number, mundo: Mundo): boolean {
    const px = mundo.celulaPx, ate = sub(alvo, this.pos), falta = this._faltaAteABoca(alvo, ela, px);
    if (length(ate) > 0.5 && dot(normalized(ate), this.olhar) < DE_FRENTE) return true;
    if (Math.abs(falta) <= NA_BOCA_M * px) return false;
    // Antes de andar, as quatro patas no chão.
    if (this.erguida) return true;
    const dir = length(ate) > 0.5 ? normalized(ate) : this.olhar, passo = this._naPonte ? 0 : Math.min(Math.abs(falta), ela.chega_m_s * px * dt);
    const novo = this._rente(mul(dir, Math.sign(falta) * passo), mundo);
    const andou = distance(novo, this.pos);
    this.pos = novo;
    if (andou > passo / 2) return true;
    if ((alvo.noAlto === undefined ? falta : Math.abs(falta)) > LONGE_DA_BOCA_M * px) this._fazendo = null;
    return false;
  }

  _avancarFazer(dt: number, mundo: Mundo): void {
    const f = this._fazendo;
    if (!f) return;
    if (this.emRota() || this._diretaAtiva || this._perseguindo || this.foraDoChao() || this.segurada()) {
      this._fazendo = null;
      return;
    }
    // Erguida, só um ajuste: para o que está de lado, antes ela desce.
    if (f.alvo && distance(f.alvo, this.pos) > 0.5 && (!this.erguida || dot(normalized(sub(f.alvo, this.pos)), this.olhar) >= DE_FRENTE)) {
      this._virarPara(sub(f.alvo, this.pos), dt);
      this._dirSuave = this._olharSuave = this.olhar;
    }
    if (f.chegando && ((f.chegando = this._chegar(f.alvo!, f.ela, dt, mundo)) || !this._fazendo)) return;
    // Só enche com a boca lá: no alto, erguida; no chão, de volta a ele.
    if (this.erguida !== Number(this._noAlto())) return;
    f.t += dt;
    if (f.t < f.ela.dura_s) return;
    if (this.erguida) this._ficaT = FICA_NO_ALTO_S;
    this._fazendo = null;
    this.eventos.push(`fez:${f.oque}`);
  }

  /** No lugar de uma coisa no alto, ela se ergue; no resto do tempo, e assim que anda, volta ao chão. */
  _atualizarErguida(dt: number): void {
    const f = this._fazendo, no = this._noAlto() ? f!.ela.no_alto! : null;
    this._ficaT = this.emDeslocamento() || this.noAr() || this.segurada() ? 0 : Math.max(this._ficaT - dt, 0);
    if (no) {
      this._desceS = no.desce_s;
      this.erguida = Math.min(this.erguida + dt / no.sobe_s, 1);
    } else if (f || !this._ficaT) this.erguida = Math.max(this.erguida - dt / this._desceS, 0);
  }

  /** SOLTAR o segurar: desliga o sprint, com a CAUDA mantendo o embalo. */
  _cmdSoltarSegurar(): string {
    if (this._sprint) {
      this._sprint = false;
      this._sprintCaudaT = Math.max(this._sprintCfg.cauda_s ?? 0.6, 0);
      this.eventos.push('sprint:off');
    }
    return 'ok';
  }

  /** Começa a CARGA: o corpo para e `_cargaT` cresce até `cargaTiroS`. */
  _iniciarCarga(): void {
    this._cargaAtiva = true;
    this._cargaT = 0;
    this._cargaMaxS = Math.max(this.cargaTiroS, 0);
    if (this._cargaMaxS > 0.001) this.eventos.push('carga:on');
  }

  /** Zera a carga (depois do disparo, de uma recusa ou de um cancelamento). */
  _zerarCarga(): void {
    this._cargaAtiva = false;
    this._cargaT = 0;
    this._cargaPonto = null;
    this._mira = null;
  }

  /**
   * Dispara a CARGA no teto. Direção: destino do caminho → `olhar`. A carga
   * passada ao `_atirar` é o TAMANHO do tiro.
   */
  _dispararCarga(): void {
    let dir = ZERO();
    let distancia = -1;
    if (this._cargaPonto) {
      dir = sub(this._cargaPonto, this.pos);
      distancia = length(dir);
    }
    if (length(dir) < 0.5) dir = this.olhar;
    if (length(dir) < 0.01) dir = RIGHT();
    dir = normalized(dir);
    this._atirar(dir, this._forcaDaCarga(), distancia);
    this._tirosSeguidos++;
    this.olhar = dir;
    this._recargas['tiro'] = this._combate.tiro_recarga_s ?? 1.0;
    this._pausaT = Math.max(this._pausaT, this._combate.tiro_pausa_s ?? 0.25);
    this.eventos.push('tiro:disparo');
    this._zerarCarga();
  }

  // ---------------------------------------------------------------- avanço

  passo(dt: number, mundo: Mundo, alvos: readonly Alvo[] = []): void {
    this._antes.x = this.pos.x;
    this._antes.y = this.pos.y;
    this._antesZ = this.z;
    this._antesY = this.voando() ? this._voo.altitude : null;
    // B37: um dt inválido (aba voltando, relógio torto) não entra na conta.
    const d = Number.isFinite(dt) ? Math.max(dt, 0) : 0;
    this._esbarraoT = Math.max(0, this._esbarraoT - d);
    this._passoCorpo(d, this._mundoDoPasso(mundo), alvos);
    this._usarAForca(d, mundo);
    this._sanear();
    if (this.voando()) {
      this._voo.sobre(this._altitudeDoApoio(mundo, this.pos));
      this.z = this._voo.acima * mundo.celulaPx;
    }
    const antes = this._vel, px = mundo.celulaPx;
    if (d > 0) this._vel = distance(this.pos, this._antes) / d;
    this.peso.passo(d, medidasDe(this.animal).inercia, this._vel / px, antes / px, this.velocidade / px, this._barrado, this.foraDoChao());
  }

  // ------------------------------------------------------------ R7: contato

  /** Os limites do corpo de agora (m): os do porte, e os que o animal traz. */
  limitesContato(): Limites {
    return { ...limitesDoPorte(this._contato, this.porte), ...medidasDe(this.animal).contato };
  }

  /** Quanto (m) o que é baixo ergue quem passa por cima dele neste lugar; quem não sobe o atravessa, como sempre. */
  sobreOBaixo(p: Vec2, mundo: Mundo): number {
    if (!medidasDe(this.animal).sobe_no_baixo) return 0;
    const px = mundo.celulaPx, { passaPorCima } = this.limitesContato();
    let sobe = 0;
    for (const c of colisoresDe(mundo).perto(p, p, BEIRA_DO_BAIXO_M * px)) {
      if (c.tipo === 'arvore' || c.tipo === 'travessia' || c.altura > passaPorCima || this.forca.solto(c)) continue;
      const d = (distanciaAoEixo(p, c) - c.raio) / px;
      if (d < BEIRA_DO_BAIXO_M) sobe = Math.max(sobe, c.altura * (1 - smoothstep(-Math.min(c.raio / px, BEIRA_DO_BAIXO_M), BEIRA_DO_BAIXO_M, d)));
    }
    return sobe;
  }

  /** Passa por baixo do tronco caído? */
  sobTronco(): boolean {
    return !!medidasDe(this.animal).sob_tronco;
  }

  /** Depois do passo: o que a testa dele derruba, no que ela bate e o que ela empurra. */
  private _usarAForca(dt: number, mundo: Mundo): void {
    const quem = medidasDe(this.animal).empurra, { forca } = this;
    if (!quem || dt <= 0) return;
    if (forca.firmeS > 0) forca.firmeS = this.emDeslocamento() || this.foraDoChao() ? 0 : Math.max(0, forca.firmeS - dt);
    this._encontrar(quem, dt, mundo);
    forca.passo(dt, this._empurrou);
  }
  private _empurrou = false;
  private _encontrar(quem: DadosDoEmpurrao, dt: number, mundo: Mundo): void {
    const { forca } = this, { mundo: cede } = forca;
    this._empurrou = false;
    if (!cede || this.foraDoChao() || this._naPonte || distance(this.pos, this._antes) > SALTO_VISTA_PX) return;
    const px = mundo.celulaPx, rumo = normalized(this.olhar), base = { ...this._antes }, testaEm = (): Vec2 => add(this.pos, mul(rumo, quem.frente_m * px));
    const perto = colisoresDe(mundo).perto(this.pos, testaEm(), px), lim = this.limitesContato(), corre = this._comCorrida() || (this._inerciaCorrendo && this.emInercia());
    if (corre) {
      const caiu = forca.derrubar(perto, this.pos, testaEm(), rumo, quem, px);
      if (caiu) {
        this._tranco(quem.derruba.resta);
        this.esbarraoEm = { de: base, arvore: { ...caiu.a } };
        this.eventos.push('derruba:arvore');
      }
    }
    // Andando sem caminho, a testa também não entra no que ele não atravessa: encosta e para. No caminho, quem dá a volta é ele, e correndo também, no que já o parou.
    const daVolta = this.emRota() && !this._trilho;
    const b = !corre && this.emRota() ? null : forca.bate(perto, testaEm(), rumo, px, (c) => !(daVolta && this._esbarradas.has(c)) && !this._emCimaDe(c) && this._raioContato(mundo, c, lim, true) > 0);
    if (b) {
      const { fundo, nx, ny } = b, volta = Math.min(fundo, Math.max(0, (this.pos.x - base.x) * nx + (this.pos.y - base.y) * ny));
      this.pos = mundo.limitarSegmento(base, { x: this.pos.x - nx * volta, y: this.pos.y - ny * volta }, SUPERFICIE);
      if (corre && !this._esbarradas.has(b.c)) this._baterDeTesta(b.c, base);
    }
    const sobe = perto.find((c) => c.ponte && this._podePonte(c, px));
    const ate = cede.empurrar(quem, base, this.pos, rumo, corre, dt, sobe ? sobe.pe ?? sobe.a : null);
    if (ate === this.pos) return;
    this._empurrou = true;
    this.pos = mundo.limitarSegmento(base, ate, SUPERFICIE);
  }
  /** Correndo, o que é grande demais o para, e o caminho se desfaz, como no esbarrão da árvore. */
  private _baterDeTesta(c: Colisor, base: Vec2): void {
    this._esbarradas.add(c);
    this._tranco(this._contato.esbarrao_fator);
    const t = tNoEixo(base, c);
    this.esbarraoEm = { de: base, arvore: c.tipo === 'arvore' ? { ...c.a } : lerp(c.a, c.b, t) };
    this.eventos.push(c.tipo === 'arvore' ? 'esbarrao:arvore' : 'esbarrao:pedra');
    if (!this._trilho && this.emRota()) this.cancelarRota();
    this._inerciaT = 0;
  }
  private _tranco(resta: number): void {
    this._esbarraoT = Math.max(this._contato.esbarrao_s, 0);
    this._esbarraoF = clamp(resta, 0, 1);
  }

  /** Correndo acelerado (sprint ou a cauda dele)? */
  _correndo(): boolean {
    return this._sprint || this._sprintCaudaT > 0;
  }

  /** Troca cada colisor que o corpo guarda de um quadro para o outro por `por(c)`. */
  _trocarColisores(por: (c: Colisor) => Colisor): void {
    if (this._naPonte) this._naPonte = por(this._naPonte);
    if (this._ponteSaida) this._ponteSaida = por(this._ponteSaida);
    if (this._deslizeC) this._deslizeC = por(this._deslizeC);
    this._esbarradas = new Set([...this._esbarradas].map(por));
  }

  /**
   * B76: a janela nova (ou a flora de um chunk que chega) refaz os colisores.
   * O tronco em que ela anda, a pedra que contorna e a árvore já batida são
   * achados na lista nova pelo lugar. O que não está nela fica como estava: a
   * flora do chunk pode chegar uns quadros depois.
   */
  _religarColisores(col: Colisores): void {
    if (this._religado?.col === col && this._religado.versao === col.versao) return;
    this._religado = { col, versao: col.versao };
    this._trocarColisores((c) => col.noLugarDe(c) ?? c);
  }

  /**
   * A `Mundo` que o corpo usa no quadro (R7, contato fino): uma cópia rasa em
   * que a CÉLULA da árvore é chão (a árvore é o colisor fino) e o
   * `limitarSegmento` corta nos colisores; o resto (água, falésia) é o da
   * `Mundo` de sempre.
   */
  _mundoDoPasso(mundo: Mundo): Mundo {
    this._mundoReal = mundo;
    this._adereCache.clear();
    this._religarColisores(colisoresDe(mundo));
    if (this._naPonte && distanciaAoEixo(this.pos, this._naPonte) > this._naPonte.raio + (this._naPonte.passos ? ENTRADA_M : this.limitesContato().raioCorpo + 0.1) * mundo.celulaPx) {
      this._naPonte = null;
    }
    if (this._mc && this._mc.base === mundo && this._mc.objetos === mundo.objetos) return this._mc.m;
    const col = colisoresDe(mundo);
    // Mapa sem colisores das árvores (teste, mapa antigo): o centro da célula.
    if (!col.tem('arvores')) {
      const px = mundo.celulaPx;
      col.definir(
        'arvores',
        mundo.objetos
          .filter((o) => o.tipo === 'arvore')
          .map((o) => {
            const p = mundo.centro({ x: o.celula[0], y: o.celula[1] });
            return {
              tipo: 'arvore' as const,
              a: p,
              b: { ...p },
              raio: this._contato.raio_arvore_m * px,
              altura: 99,
              celula: { x: o.celula[0], y: o.celula[1] },
            };
          })
      );
    }
    const m = Object.create(mundo) as Mundo;
    const livres = new Set((mundo as unknown as { bloqueadas: Set<string> }).bloqueadas);
    for (const o of mundo.objetos) {
      if (o.tipo === 'arvore') livres.delete(cellKey({ x: o.celula[0], y: o.celula[1] }));
    }
    Object.defineProperty(m, 'bloqueadas', { value: livres });
    const corpo = this; // eslint-disable-line @typescript-eslint/no-this-alias
    m.limitarSegmento = function (this: Mundo, a: Vec2, b: Vec2, camada: Camada): Vec2 {
      const p = Mundo.prototype.limitarSegmento.call(this, a, b, camada);
      return corpo._cortarContato(mundo, a, p);
    };
    m.passoIngreme = (a: Vec2, b: Vec2, camada: Camada): boolean => {
      if (!corpo.voando()) return mundo.passoIngreme(a, b, camada);
      return mundo.falesiaEm(b) && !corpo._sobrevoa(mundo, a, b);
    };
    this._mc = { base: mundo, objetos: mundo.objetos, m };
    return m;
  }

  /** Do meio dele à coisa mais perto que o barra (m), até 1 m; em cima do tronco-ponte ou da pedra, nada. */
  folga(mundo: Mundo): number {
    if (this._naPonte) return 0;
    const px = mundo.celulaPx, lim = this.limitesContato();
    let perto = px;
    for (const c of colisoresDe(mundo).perto(this.pos, this.pos, px)) if (this._raioContato(mundo, c, lim, true) > 0) perto = Math.min(perto, distanciaAoEixo(this.pos, c) - c.raio);
    return Math.max(perto, 0) / px;
  }

  /** Ela está de pé nesta pedra da travessia ou neste tronco-ponte, suba como suba? Dele ela sai para qualquer lado. */
  _emCimaDe(c: Colisor): boolean {
    return c === this._naPonte || (!!(c.passo || c.ponte) && distanciaAoEixo(this.pos, c) < c.raio);
  }

  /** Raio inflado (px) do colisor para ESTE corpo agora; 0 = ela passa. */
  _raioContato(mundo: Mundo, c: Colisor, lim: Limites, semFolga = this._comCorrida() || this._semFolga): number {
    const px = mundo.celulaPx;
    if (c.tipo === 'arvore') {
      // a cratera tirou a árvore: o colisor some junto
      if (c.celula && mundo.bloqueio(c.celula, SUPERFICIE) !== 'objeto') return 0;
      // R31: correndo, o corpo conta mais fino: raspar no tronco não é esbarrão
      if (this.voando() && this._passaVoando(mundo, c)) return 0;
      const quem = medidasDe(this.animal).empurra;
      if (quem && (this._comCorrida() || this._inerciaPasso)) {
        if (this.forca.derruba(c, quem)) return 0;
        // Na que já o parou ele não torna a pôr a testa: dá a volta, como andando.
        if (this._esbarradas.has(c)) return c.raio + (lim.raioCorpo + lim.folgaArvore) * px;
      }
      const corpo = this._comCorrida() || this._inerciaPasso ? lim.raioCorrendo : lim.raioCorpo;
      return c.raio + (corpo + (semFolga ? 0 : lim.folgaArvore)) * px;
    }
    if (c.altura <= lim.passaPorCima || (this.voando() && this._passaVoando(mundo, c)) || (c.tipo === 'tronco' && this.sobTronco())) return 0;
    if (this._emCimaDe(c)) return 0;
    if (c.passo && this._pedraDoCaminho(mundo, c)) return 0;
    if (medidasDe(this.animal).empurra && this.forca.solto(c)) return 0;
    // B44b: a ponte em que ela anda, ou a que o traço segue, não barra
    if (c.ponte && this._podePonte(c, px)) return 0;
    return c.raio + lim.raioCorpo * px;
  }

  // ------------------------------------------------------------ tronco caído

  /** O tronco caído de que `c` faz parte: ele mesmo, ou o que tem estas raízes. */
  _troncoDe(c: Colisor, mundo: Mundo): Colisor | null {
    if (c.tipo === 'tronco') return c;
    const pe = c.pe;
    return pe ? colisoresDe(mundo).perto(pe, pe, 1).find((k) => k.tipo === 'tronco' && distance(k.a, pe) < 1) ?? null : null;
  }

  /**
   * Onde o traço à frente larga o tronco `c` de vez (o primeiro ponto longe
   * dele depois de encostar): de que lado do eixo (−1 ou 1) e em que ponto ao
   * longo (0 no pé, 1 na ponta). `null`: não encosta, ou acaba encostado.
   */
  _saidaDoTraco(c: Colisor, base: Vec2, px: number): { p: Vec2; lado: number; t: number } | null {
    const e = sub(c.b, c.a), l2 = dot(e, e);
    if (l2 < 1e-6) return null;
    const lado = (p: Vec2): number => Math.sign(e.x * (p.y - c.a.y) - e.y * (p.x - c.a.x)) || 1;
    const R = c.raio + this.limitesContato().raioCorpo * px, longe = R + FOLGA_TRONCO_M * px;
    // só o trecho à frente: o traço que volta ao tronco bem depois é outro encontro (e o traço comprido não pesa no quadro)
    const daqui = lado(base), fim = this.totalRota, ate = Math.min(fim, this.rotaT + Math.sqrt(l2) + TRONCO_A_FRENTE_M * px);
    let encostou = false;
    for (let s = this.rotaT; ; s = Math.min(s + px / 8, ate)) {
      const p = this._pontoEmRota(s), d = distanciaAoEixo(p, c);
      // (o traço que já está do outro lado também o cruza)
      encostou ||= d < R || (lado(p) !== daqui && d < longe);
      if (d >= longe && (encostou || lado(p) !== daqui) || (s >= fim && encostou && d >= R)) return { p, lado: lado(p), t: dot(sub(p, c.a), e) / l2 };
      if (s >= ate) return null;
    }
  }

  /** O traço cruza o tronco `c` de um lado ao outro, sem ser pelas pontas? Ao longo dele, ela não o pula. */
  _cruzaTronco(c: Colisor, base: Vec2, px: number): boolean {
    const e = sub(c.b, c.a), t = dot(sub(base, c.a), e) / Math.max(dot(e, e), 1e-6);
    if (t <= 0 || t >= 1) return false;
    const s = this._saidaDoTraco(c, base, px);
    // (rente à ponta, o traço ainda cruza se sai bem para o outro lado)
    return s !== null && (s.t > 0 && s.t < 1 || this._lateralPonte(s.p, c) > c.raio + this.limitesContato().raioCorpo * px)
      && s.lado !== (Math.sign(e.x * (base.y - c.a.y) - e.y * (base.x - c.a.x)) || 1);
  }

  /**
   * Para que ponto ela contorna o tronco caído (ou as raízes dele) em que
   * encostou: a volta mais curta até onde o traço sai — por uma das pontas, ou
   * pelo trecho baixo que, correndo, ela pula. `null`: o lado é o do rumo dela.
   */
  _voltaDoTronco(c: Colisor, base: Vec2, mundo: Mundo, alvo: Vec2): Vec2 | null {
    const real = this._mundoReal ?? mundo, tr = c.tipo === 'tronco' || c.tipo === 'raizes' ? this._troncoDe(c, real) : this._soCorrendo(c) && distance(c.a, c.b) > 1 ? c : null;
    if (!tr) return null;
    const px = mundo.celulaPx, L = distance(tr.a, tr.b), u = mul(sub(tr.b, tr.a), 1 / L), n = v2(-u.y, u.x);
    const x = dot(sub(base, tr.a), u), y = dot(sub(base, tr.a), n);
    const deLado = c.tipo === 'raizes' && Math.abs(y) > distance(c.a, c.b) / 2;
    // no canto entre os dois: por fora das raízes
    if (c.tipo === 'raizes' && x > 0 && !deLado) return add(base, mul(n, (Math.sign(y) || 1) * px));
    // atrás do alvo marcado não há traço: pela frente das raízes, se ele está do outro lado; senão, o rumo dele
    if (!this._temTrilha() && deLado && dot(sub(alvo, tr.a), n) * y < 0) return sub(base, mul(u, px));
    const s = this._temTrilha() ? this._saidaDoTraco(tr, base, px) : null;
    if (!s) return null;
    // na lateral das raízes: pela frente delas, se o traço não segue deste lado do tronco
    if (deLado) return s.lado === Math.sign(y) && s.t > 0 ? s.p : sub(base, mul(u, px));
    // no pé ou na ponta: por aquele em que o traço sai
    if (x <= 0 || x >= L) return add(base, mul(n, s.lado * px));
    if (s.lado === (Math.sign(y) || 1) || s.t <= 0 || s.t >= 1) return s.p;
    const lim = this.limitesContato(), raizes = colisoresDe(real).perto(tr.a, tr.a, 2 * px).find((k) => k.pe && distance(k.pe, tr.a) < 1);
    const fora = lim.raioCorpo * px, passagens = [-(raizes ? distance(raizes.a, raizes.b) / 2 + 2 * raizes.raio : tr.raio) - fora, L + tr.raio + fora];
    if (this.puloAuto && this._correndo()) for (let k = 0; k <= 20; k++) {
      const onde = (L * k) / 20;
      if (alturaEm(tr, add(tr.a, mul(u, onde))) <= lim.sobe) passagens.push(onde);
    }
    const xs = s.t * L, vai = passagens.reduce((m, a) => (Math.abs(a - x) + Math.abs(a - xs) < Math.abs(m - x) + Math.abs(m - xs) ? a : m));
    return Math.abs(vai - x) < 1 ? null : add(base, mul(u, vai - x));
  }

  // ------------------------------------------------------------ andando, o que se pega

  /** Tronco caído ou pedra solta, e ela não corre: não o pula sozinha. */
  private _soCorrendo(c: Colisor): boolean {
    return !this._correndo() && sePega(c);
  }

  /** Arrastando ou rebocando, quem diz para onde ela olha é a carga, e parar forçando a solta: ela não encosta, contorna. */
  private _puxaAlgo(): boolean {
    return this.golpes.arrasta || !!this.golpes.reboque;
  }

  /** Parada ali, ela acaba de se virar para `dir`; `true`, já o olha. */
  private _olharPara(dir: Vec2, dt: number): boolean {
    this._barrado = true;
    this._virarPara(dir, dt);
    this._olharSuave = this.olhar;
    return dot(normalized(this.olhar), normalized(dir)) >= DE_CARA;
  }

  /** No rumo do dedo, andando: de frente para o que se pega, ela encosta e fica; de raspão, desliza ao lado. `null`: nada disso na frente. */
  private _encostarNoRumo(base: Vec2, passo: number, dt: number, mundo: Mundo): Vec2 | null {
    if (!this._trilho || this._correndo() || this.foraDoChao() || this._naPonte || this._rodeiaS >= 0 || this._puxaAlgo()) return null;
    const vai = (d: Vec2): { p: Vec2; c: Colisor | null } => {
      this._contatoUltimo = null;
      return { p: mundo.limitarSegmento(base, add(base, mul(d, passo)), SUPERFICIE), c: this._contatoUltimo };
    };
    const { p, c } = vai(normalized(this._dirSuave));
    if (!c || !this._soCorrendo(c)) return null;
    const u = normalized(this._direta), lado = deRaspao(p, u, c);
    if (!lado) {
      this._largarDesvio();
      this._deslizeC = null;
      this._olharPara(u, dt);
      return p;
    }
    // (no meio do contorno de outra coisa, quem decide é ele)
    if (this._deslizeC || this._desvios > 0) return null;
    let noCanto = false;
    for (const fora of [0, 0.15, 0.35]) {
      const d = normalized(add(lado.ao, mul(lado.fora, fora))), r = vai(d);
      noCanto ||= !!r.c && r.c !== c && this._soCorrendo(r.c);
      if (r.c || distance(r.p, base) < passo - 0.01) continue;
      this._barrado = false;
      this._virarPara(d, dt);
      this._olharSuave = this.olhar;
      return r.p;
    }
    // no canto entre dois que se pegam, fica
    if (!noCanto) return null;
    this._olharPara(u, dt);
    return p;
  }

  /** O traço acaba no que se pega, em que ela encostou andando: para ali, virada para ele. `true`, é o que ela faz agora. */
  private _encostarNoFim(base: Vec2, novo: Vec2, dt: number, mundo: Mundo, alvos: readonly Alvo[]): boolean {
    const baixo = this._baixoNoFim(base, mundo), c = baixo ?? this._deslizeC ?? this._tocado;
    if (!c || this._trilho || !this._rotaDoTraco || this.foraDoChao() || !this._soCorrendo(c)) return false;
    const onde = this._fimNele(c, mundo);
    // O que o cruza e segue: a volta mais curta se procura já, e não depois de andar em torno dele.
    if (!onde && this._rodeiaS < 0) this._procurarAntes(base, mundo);
    if (!onde) return false;
    // Ao longo dele o caminho acaba um passo antes de ela ficar ao lado do fim, e o embalo a levaria adiante.
    const px = mundo.celulaPx, corpo = this.limitesContato().raioCorpo * px, acabando = this.totalRota - this.rotaT <= px / 2 && distance(base, onde) < c.raio + corpo + px / 2;
    if (c !== baixo && !acabando && !chegouNele(base, novo, onde, c, corpo, px)) return false;
    if (this._puxaAlgo() || this._olharPara(sub(noEixo(base, c), base), dt)) {
      this._terminarRota(alvos);
      this._inerciaT = 0;
    }
    return true;
  }

  /** O que se pega e ela pisaria por cima, já na beira dela, com o traço acabando ali. */
  private _baixoNoFim(base: Vec2, mundo: Mundo): Colisor | null {
    if (this._trilho || !this._rotaDoTraco || this._correndo() || this.totalRota - this.rotaT > 2 * mundo.celulaPx) return null;
    return this._baixoNaBeira(base, mundo, (c) => !!this._fimNele(c, mundo));
  }

  /** Quem carrega na boca não para em cima do que se pega: ficaria debaixo dela, ou atrás. Na beira de `p`, o que ela pisaria por cima e `vale`. */
  private _baixoNaBeira(p: Vec2, mundo: Mundo, vale: (c: Colisor) => boolean): Colisor | null {
    const px = mundo.celulaPx, { raioCorpo, passaPorCima } = this.limitesContato();
    if (!golpesDe(this.animal).carrega) return null;
    return colisoresDe(this._mundoReal ?? mundo).perto(p, p, px).find((c) => sePega(c) && c.altura <= passaPorCima && distanciaAoEixo(p, c) <= c.raio + raioCorpo * px && vale(c)) ?? null;
  }

  /** Onde, no eixo do que se pega, acaba o traço que acaba nele. */
  private _fimNele(c: Colisor, mundo: Mundo): Vec2 | null {
    const real = this._mundoReal ?? mundo, px = mundo.celulaPx, tronco = this._troncoDe(c, real);
    const raizes = tronco && colisoresDe(real).perto(tronco.a, tronco.a, 2 * px).find((k) => k.tipo === 'raizes' && sePega(k) && !!k.pe && distance(k.pe, tronco.a) < 1);
    return ondeAcaba([c, ...(tronco && tronco !== c ? [tronco] : []), ...(raizes && raizes !== c ? [raizes] : [])], (s) => this._pontoEmRota(s), this.rotaT, this.totalRota, this.limitesContato().raioCorpo * px, px);
  }

  // ------------------------------------------------------------ B44b: ponte

  /** Ela anda, acabou de andar ou vai andar no tronco-ponte `c`? */
  _podePonte(c: Colisor, px: number): boolean {
    return c === this._naPonte || c === this._ponteSaida || this._adere(c, px);
  }

  /** O traço (rota) adere à ponte `c`? (`aderePonte`, guardado por quadro). */
  _adere(c: Colisor, px: number): boolean {
    if (!this._temTrilha()) return false;
    const guardado = this._adereCache.get(c);
    if (guardado !== undefined) return guardado;
    const frente: Vec2[] = [];
    const passo = 0.1 * px;
    const ate = Math.min(this.totalRota, this.rotaT + this._contato.ponte_olhar_m * px);
    for (let s = this.rotaT; s <= ate + 1e-6; s += passo) frente.push(this._pontoEmRota(s));
    const r = aderePonte(c, frente, this._tangenteEmRota(this.rotaT), this._contato, px);
    this._adereCache.set(c, r);
    return r;
  }

  /** Distância (px) do ponto à RETA do eixo do colisor (o desvio lateral, sem as pontas). */
  _lateralPonte(p: Vec2, c: Colisor): number {
    const e = sub(c.b, c.a);
    const l = length(e);
    if (l < 1e-6) return distance(p, c.a);
    const q = sub(p, c.a);
    return Math.abs(q.x * e.y - q.y * e.x) / l;
  }

  /** O pulinho automático de subir ou descer da ponte (o dos obstáculos baixos). */
  _pulinhoPonte(c: Colisor, px: number, evento: string): void {
    if (!this.puloAuto || this.foraDoChao() || (this._recargas['pular'] ?? 0) > 0) return;
    const alturaPadrao = this.defs.pular?.altura ?? 26;
    this._iniciarPulo();
    this._puloAltura = Math.min(alturaPadrao, Math.max(c.altura * px * 1.6, alturaPadrao * 0.35));
    this.eventos.push('pulo:auto');
    this.eventos.push(evento);
  }

  /**
   * Em cima, o centro dela volta para perto do eixo (até `ponte_centro_fracao` × o raio),
   * no máximo meio passo por passo: o puxão nunca desfaz o passo inteiro, senão, com o
   * traço indo de lado, ela galopava sem sair do lugar em cima do tronco.
   */
  _centrarNaPonte(p: Vec2, c: Colisor, passo: number): Vec2 {
    const e = sub(c.b, c.a);
    const no = add(c.a, mul(e, tNoEixo(p, c)));
    const off = sub(p, no);
    const len = length(off);
    const lim = c.raio * clamp(this._contato.ponte_centro_fracao, 0, 1);
    if (len <= lim) return p;
    const novoLen = Math.max(lim, len - passo * 0.5);
    return add(no, mul(off, novoLen / len));
  }

  /**
   * B44b — a PONTE no passo da rota: perto de um tronco-ponte a que o traço
   * adere, ela SOBE (o pulinho automático) e anda centrada no eixo; quando o
   * traço sai do tronco (ou passa da ponta), ela DESCE (pelo lado, o pulinho;
   * na ponta, andando).
   */
  _seguirPonte(novo: Vec2, mundo: Mundo, passo: number): Vec2 {
    const real = this._mundoReal;
    if (!real || this.voando()) {
      this._naPonte = null;
      return novo;
    }
    const px = mundo.celulaPx;
    const lim = this.limitesContato();
    const dist = this._contato.ponte_dist_m * px;
    const c = this._naPonte;
    if (c) {
      const t = tNoEixo(novo, c);
      const fora = distanciaAoEixo(novo, c) > c.raio + lim.raioCorpo * px;
      // o caminho à frente (além da distância de aderir) ainda corre sobre o tronco?
      const sFrente = Math.min(this.totalRota, this.rotaT + dist + (lim.raioCorpo + 0.2) * px);
      const segue = this._lateralPonte(this._pontoEmRota(sFrente), c) <= dist;
      if (fora || t <= 0 || t >= 1 || !segue) {
        this._naPonte = null;
        this._ponteSaida = c;
        this.eventos.push('ponte:desce');
        if (!fora && t > 0.02 && t < 0.98) this._pulinhoPonte(c, px, 'pulo:ponte:desce');
        return novo;
      }
      return this._centrarNaPonte(novo, c, passo);
    }
    const alcance = Math.max(lim.raioCorpo * px, dist);
    const saida = this._ponteSaida;
    if (saida && distanciaAoEixo(novo, saida) > saida.raio + lim.raioCorpo * px + dist) this._ponteSaida = null;
    for (const k of colisoresDe(real).perto(novo, novo, alcance + px)) {
      if (!k.ponte || k.tipo !== 'tronco' || k === this._ponteSaida) continue;
      const t = tNoEixo(novo, k);
      if (t <= 0 || t >= 1) continue;
      // Só já cabendo em cima: de mais longe ela desceria no passo seguinte.
      if (distanciaAoEixo(novo, k) > k.raio + lim.raioCorpo * px) continue;
      if (!this._podePonte(k, px)) continue;
      this._naPonte = k;
      this.eventos.push('ponte:sobe');
      this._pulinhoPonte(k, px, 'pulo:ponte');
      return this._centrarNaPonte(novo, k, passo);
    }
    return novo;
  }

  // ------------------------------------------------------------ PT1: travessia de pedras

  /** A travessia em cuja pedra o ponto está (com a pedra), ou `null`. */
  _pedraSob(p: Vec2): { t: Colisor; k: number } | null {
    for (const t of this._mundoReal ? colisoresDe(this._mundoReal).travessias : []) {
      const k = t.ponte ? pedraEm(p, t) : 0;
      if (k > 0) return { t, k };
    }
    return null;
  }

  _subirNaPedra(onde: { t: Colisor; k: number } | null): void {
    if (!onde) return;
    this._naPonte = onde.t;
    this._apoioPedra = onde.k;
    this._ponteSaida = null;
  }

  /** Na margem de um dos lados, ou com os pés na beira dela? A que caiu na água só volta às pedras depois de sair em terra. */
  _naEntrada(t: Colisor, px: number): boolean {
    const s = aoLongo(this.pos, t), beira = t === this._ponteSaida ? 0 : BEIRA_MOLHADA_M * px;
    return s <= beira || distance(t.a, t.b) - s <= beira;
  }

  /** A pedra é da travessia em que ela está, ou da que o traço segue e ela ainda vai subir? */
  _pedraDoCaminho(mundo: Mundo, c: Colisor): boolean {
    const t = colisoresDe(mundo).travessias.find((k) => k.passos!.some((p) => distance(p, c.a) < 1));
    if (!t?.ponte) return false;
    return t === this._naPonte || (this.puloAuto && this._naEntrada(t, mundo.celulaPx) && this._adere(t, mundo.celulaPx));
  }

  /** De pé no apoio `k`, o que a rota pede. A ida que ela faz sozinha quer chegar: larga a pedra mais cedo que o traço do jogador. */
  _rumoNaTravessia(t: Colisor, k: number, px: number): Rumo {
    const lateral = this._contato.ponte_dist_m * (this._rotaDoTraco && !eMargem(t, k) ? 2 : 1) * px;
    return rumoNaTravessia(t, k, (s) => this._pontoEmRota(s), this.rotaT, this.totalRota, lateral, px);
  }

  /** O dedo ainda na tela parou logo depois da margem `k`, para dentro do rio? */
  _esperaNaMargem(t: Colisor, k: number): boolean {
    const q = aoLongo(this.rota[this.rota.length - 1], t);
    return this.dedoNoTraco && (k <= 0 ? q > 0 : q < distance(t.a, t.b));
  }

  /** Perto da margem de uma travessia que o traço segue: daqui em diante ela é guiada pelas pedras. */
  _entrarTravessia(mundo: Mundo): boolean {
    const px = mundo.celulaPx, lista = this._mundoReal ? colisoresDe(this._mundoReal).travessias : [];
    if (!lista.length || this.foraDoChao() || !this.puloAuto) return false;
    for (const t of lista) for (const k of [0, apoios(t) - 1]) {
      if (distance(this.pos, apoio(t, k)) > ENTRADA_M * px || !this._naEntrada(t, px) || !this._adere(t, px)) continue;
      const { acao } = this._rumoNaTravessia(t, k, px);
      if (!(acao === 'pula' || (acao === 'fica' && this._esperaNaMargem(t, k))) || !mundo.caminhoLivre(this.pos, apoio(t, k), SUPERFICIE)) continue;
      this._naPonte = t;
      this._apoioPedra = k;
      this._ponteSaida = null;
      return true;
    }
    return false;
  }

  /** Larga a travessia; `caiu`: só volta a ela depois de sair em terra. */
  _largarTravessia(caiu: boolean): void {
    if (!this._naPonte) return;
    this._ponteSaida = caiu ? this._naPonte : null;
    this._naPonte = null;
    this.eventos.push('ponte:desce');
  }

  /** O salto da travessia: um voo reto e certo até `ate`, para o apoio `para` (−1: a água). */
  _saltarPedra(ate: Vec2, para: number, dur: number, altura: number): void {
    this._bote = true;
    this._boteMirado = true;
    this._boteDe = { ...this.pos };
    this._boteAte = ate;
    this._boteRotaS = -1;
    this._boteRota = null;
    this._saltoPedra = para;
    this._puloDur = this._puloT = dur;
    this._puloAltura = altura;
    this._puloDecolagem = { ...this.pos };
    this._barrado = false;
    const v = sub(ate, this.pos);
    if (para >= 0 && length(v) > 0.5) this.olhar = this._dirSuave = this._olharSuave = normalized(v);
  }

  _pousarNaPedra(px: number): void {
    const para = this._saltoPedra!, t = this._naPonte;
    this._saltoPedra = null;
    if (para < 0 || !t) return;
    this._apoioPedra = para;
    // o avanço no traço vem até onde ela pousou
    let melhor = Infinity, s0 = this.rotaT;
    for (let s = this.rotaT; s <= Math.min(this.totalRota, this.rotaT + 3 * px); s += 0.1 * px) {
      const d = distance(this._pontoEmRota(s), this.pos);
      if (d < melhor) [melhor, s0] = [d, s];
    }
    this.rotaT = s0;
    if (eMargem(t, para)) this._largarTravessia(false);
  }

  /** O golpe no meio da travessia a derruba na água, para o lado em que bateu. */
  _cairDaPedra(dir: Vec2, forcaPx: number): void {
    const t = this._naPonte;
    if (!t?.passos || (this._saltoPedra === null && eMargem(t, this._apoioPedra))) return;
    this._largarTravessia(true);
    this._empurraoExt = ZERO();
    this._puloFilaT = 0;
    this._saltarNaAgua(t, dir, forcaPx);
    this.eventos.push('ponte:cai');
  }

  /** Da pedra para a água, no rumo `dir`. */
  _saltarNaAgua(t: Colisor, dir: Vec2, forcaPx: number): void {
    const m = this._mundoReal, corpoPx = (this.limitesContato().raioCorpo + 0.1) * (m?.celulaPx ?? 32);
    this._saltarPedra(pontoNaAgua(this.pos, t, dir, corpoPx, forcaPx, (p) => !m?.agua || m.agua.lamina(p) !== null), -1, QUEDA_S, ALTURA_QUEDA_PX);
  }

  /**
   * Um passo em cima da travessia: vai para o apoio que o traço pede e salta
   * assim que o alcança (o corpo grande, do meio da pedra; o pequeno, da
   * beira). O traço que acaba no rio a deixa de pé na pedra mais perto; o que
   * sai para o lado a leva para a água.
   */
  _avancarTravessia(dt: number, mundo: Mundo, alvos: readonly Alvo[]): Vec2 {
    const t = this._naPonte!, k = this._apoioPedra, px = mundo.celulaPx, base = { ...this.pos };
    if (this.noAr()) return base;
    this._rampaT = Math.min(this._rampaT + dt, this._rampaS());
    const passo = this.velocidadeBase() * this._fatorSprint() * this._fatorRampa() * dt;
    const rumo = this._rumoNaTravessia(t, k, px);
    const ate = (alvo: Vec2): Vec2 => add(base, mul(normalized(sub(alvo, base)), Math.min(passo, distance(alvo, base))));
    const andar = (novo: Vec2): Vec2 => {
      this._barrado = false;
      this._virarPara(sub(novo, base), dt);
      this._atualizarTracoT(dt, novo);
      return novo;
    };
    if (rumo.acao === 'pula') {
      if (eMargem(t, k) && distance(base, apoio(t, k)) > PARTIDA_M * px) return andar(ate(apoio(t, k)));
      const pouso = pousoNoApoio(base, t, rumo.para, this.comprimentoBote() * 0.9, px), meta = apoio(t, rumo.para), novo = ate(meta);
      if (!pouso && pisa(novo, t, k, px)) return andar(novo);
      // esperando o fôlego do pulo, ela segue até a beira
      if ((this._recargas['pular'] ?? 0) > 0) return pisa(novo, t, k, px) ? andar(novo) : base;
      this.rotaT = Math.max(this.rotaT, rumo.s);
      if (eMargem(t, k)) this.eventos.push('ponte:sobe', 'pulo:auto');
      this.eventos.push('pulo:on', 'pulo:pedra');
      this._saltarPedra(pouso ?? { ...meta }, rumo.para, Math.max(fasesDe(this.defs.pular, [0.06, 0.42, 0.06])[1], 0.1), (this.defs.pular?.altura ?? 26) * ALTURA_PEDRA);
      return base;
    }
    if (eMargem(t, k)) {
      // O dedo mal passou da margem: ela espera ali o resto do traço, que ainda pode seguir pelas pedras.
      if (rumo.acao === 'fica' && this._esperaNaMargem(t, k)) return distance(base, apoio(t, k)) > 1 ? andar(ate(apoio(t, k))) : base;
      this._naPonte = null;
      return base;
    }
    if (rumo.acao === 'sai') {
      if ((this._recargas['pular'] ?? 0) > 0) return base;
      const dir = sub(this._pontoEmRota(rumo.s), base);
      this.rotaT = Math.max(this.rotaT, rumo.s);
      this._largarTravessia(true);
      this.eventos.push('pulo:on', 'pulo:ponte:desce');
      this._saltarNaAgua(t, dir, 0);
      return base;
    }
    // o traço acaba aqui: até o ponto dele, sem sair do topo
    const c = apoio(t, k), v = sub(this.rota[this.rota.length - 1], c), novo = ate(add(c, mul(normalized(v), Math.min(length(v), t.raio * 0.5))));
    if (distance(novo, base) > 0.5) return andar(novo);
    this._terminarRota(alvos);
    this._inerciaT = 0;
    return base;
  }

  /** Corta o passo a→b no primeiro colisor em que ele entra. */
  _cortarContato(mundo: Mundo, a: Vec2, b: Vec2): Vec2 {
    const lim = this.limitesContato();
    const px = mundo.celulaPx;
    const cands = colisoresDe(mundo).perto(a, b, (lim.raioCorpo + lim.folgaArvore) * px + px);
    if (!cands.length) return b;
    const r = cortar(a, b, cands, (c) => this._raioContato(mundo, c, lim));
    if (r.c) this._contatoUltimo = r.c;
    return r.p;
  }

  /**
   * R7 — PULO AUTOMÁTICO NO OBSTÁCULO: pedra ou tronco caído logo à frente,
   * BAIXO e LARGO para o porte (`decidir` = 'pula'), com o pouso livre do
   * outro lado e o caminho seguindo depois dele: ela pula sozinha (o arco do
   * pulo, não o bote) com a velocidade que a leva ao pouso. Correndo, na dela.
   * O que se pega (`encostar.ts`), só correndo.
   */
  _tentarPuloObstaculo(mundo: Mundo, base: Vec2, dir: Vec2, passo: number, dt: number): boolean {
    const real = this._mundoReal;
    if (!this.puloAuto || !real || this.foraDoChao()) return false;
    if ((this._recargas['pular'] ?? 0) > 0) return false;
    if (length(dir) < 0.01) return false;
    const px = mundo.celulaPx;
    const lim = this.limitesContato();
    const d = normalized(dir);
    const olhar = passo + (lim.raioCorpo + this._contato.olhar_pulo_m * this.porte) * px;
    const fimOlhar = add(base, mul(d, olhar));
    const cands = colisoresDe(real).perto(base, fimOlhar, lim.raioCorpo * px + 2 * px);
    if (!cands.length) return false;
    const r = cortar(base, fimOlhar, cands, (c) => (c.tipo === 'arvore' ? 0 : this._raioContato(real, c, lim)));
    if (!r.c) return false;
    // a ponte com raízes no pé: ela sobe (e desce) por cima delas
    const tronco = r.c.tipo === 'raizes' ? this._troncoDe(r.c, real) : null;
    const porCima = !!tronco?.ponte && this._podePonte(tronco, px);
    if (!porCima && (this._soCorrendo(r.c) || decidir(r.c, d, lim, px, r.p) !== 'pula')) return false;
    if (r.c.tipo === 'tronco' && !this._cruzaTronco(r.c, base, px)) return false;
    const R = this._raioContato(real, r.c, lim);
    const saida = saidaDoColisor(base, d, r.c, R, olhar + 2 * R + 3 * px);
    if (saida === null) return false;
    const dist = saida + this._contato.pouso_margem_m * this.porte * px;
    if (this.totalRota - this.rotaT < dist * 0.6) return false; // o caminho acaba antes
    const pouso = add(base, mul(d, dist));
    if (mundo.bloqueio(mundo.celulaDe(pouso), SUPERFICIE) !== '') return false;
    if (mundo.relevo && !mundo.pousoValido(base, pouso, SUPERFICIE)) return false;
    const outros = colisoresDe(real).perto(pouso, pouso, 2 * px);
    if (outros.some((c) => distanciaAoEixo(pouso, c) < this._raioContato(real, c, lim))) return false;
    // o pulo por cima do tronco não corta as raízes altas ao lado
    if (!porCima && cortar(base, pouso, cands, (c) => ((c.tipo === 'raizes' && c.altura > lim.sobe) || this._soCorrendo(c) ? this._raioContato(real, c, lim) : 0)).c) return false;
    const alturaPadrao = this.defs.pular?.altura ?? 26;
    this._iniciarPulo();
    this._puloAutoVel = dist / Math.max(this._puloDur, 0.1);
    // por cima das raízes ela sobe no tronco: quem a leva é a ponte
    if (!porCima) this._mirarPouso(mundo, base, pouso, dt);
    // o arco acompanha o obstáculo (o pulinho na pedra baixa não vira salto)
    const alto = alturaEm(r.c, r.p) * px;
    this._puloAltura = porCima ? Math.max(alto * 1.1, alturaPadrao * 0.35) : Math.min(alturaPadrao, Math.max(alto * 1.6, alturaPadrao * 0.35));
    this.eventos.push('pulo:auto');
    this.eventos.push(`pulo:obstaculo:${r.c.tipo}`);
    return true;
  }

  /** A velocidade (px/s) média do pulo automático que sai agora e cai perto de `perto`: ela segue acelerando no ar, e a corrida o alonga. */
  _velNoAr(mundo: Mundo, perto: Vec2): number {
    const corre = this._fatorSprint(), ar = corre > 1.001 ? Math.max(this.defs.pular?.sprint_fator ?? 1, 1) : 1;
    const encosta = (this._encostaF + mundo.fatorInclinacao(perto)) / 2;
    return this.velocidadeBase() * this._fatorEmbalo() * corre * ar * this._fatorRampa(this._puloDur / 2) * this._fatorTerreno() * encosta;
  }

  /**
   * Onde o pulo automático que acaba de sair vai cair. `perto` é o pouso já
   * conferido; se a velocidade dela a leva além dele no tempo do arco, vale o
   * lugar mais longe em que ela cabe, virando para o traço ou reto. Se só cabe
   * antes, o arco encurta, até a metade: no ar ela não freia de repente nem
   * espera. `cruza`: o pouso tem de ficar do outro lado do degrau.
   */
  _mirarPouso(mundo: Mundo, base: Vec2, perto: Vec2, dt: number, cruza = false): void {
    const dur = this._puloDur, l0 = distance(perto, base), rumo = normalized(sub(perto, base));
    const vel = Math.max(this._velNoAr(mundo, perto), l0 / dur), alcance = vel * quadrosNoAr(dur, dt) * dt;
    const v = sub(this._pontoEmRota(this.rotaT + alcance), base);
    const vira = rotated(rumo, clamp(Math.atan2(rumo.x * v.y - rumo.y * v.x, dot(rumo, v)), -PULO_VIRA, PULO_VIRA));
    let ate = perto;
    procura: for (let l = Math.min(alcance, this.totalRota - this.rotaT); l > l0 + PASSO_TERRENO; l -= PASSO_TERRENO) for (const d of [vira, rumo]) {
      const p = add(base, mul(d, l));
      if (!this._pousoLivre(mundo, base, p) || (cruza && mundo.caminhoLivre(base, p, SUPERFICIE))) continue;
      ate = p;
      break procura;
    }
    const l = distance(ate, base);
    this._puloDur = this._puloT = clamp(l / vel, dur / 2, dur);
    this._puloAutoVel = l / this._puloDur;
    this._puloAte = { ...ate };
  }

  /** O pulo automático de `base` cai bem em `p`, sem árvore nem colisor alto no meio do voo? */
  _pousoLivre(mundo: Mundo, base: Vec2, p: Vec2): boolean {
    if (this._ocupado(p, mundo) || !mundo.pousoValido(base, p, SUPERFICIE)) return false;
    const real = this._mundoReal ?? mundo, lim = this.limitesContato();
    return !cortar(base, p, colisoresDe(real).perto(base, p, 2 * mundo.celulaPx), (c) => (c.tipo === 'arvore' || c.altura > lim.sobe || this._soCorrendo(c) ? this._raioContato(real, c, lim) : 0)).c;
  }

  /**
   * Um quadro do pulo automático: reto até o pouso escolhido, em passos iguais.
   * O traço, o toque e o tiro esperam o chão; a rota só anda junto.
   */
  _voarPulo(dt: number, mundo: Mundo): Vec2 {
    const base = { ...this.pos }, v = sub(this._puloAte!, base), resta = length(v);
    const passo = Math.min(resta / quadrosNoAr(this._puloT, dt), this._puloAutoVel * dt);
    this._rampaT = Math.min(this._rampaT + dt, this._rampaS());
    this._fatorEncosta(mundo, dt);
    this._barrado = false;
    if (passo < 0.001) return base;
    this._dirSuave = normalized(v);
    const novo = add(base, mul(this._dirSuave, passo));
    const { ritmo, maximo } = this._giro();
    this._olharSuave = this._suavizarDirecao(length(this._olharSuave) < 0.01 ? this._dirSuave : this._olharSuave, this._dirSuave, dt, ritmo, maximo);
    this.olhar = this._olharSuave;
    this._contornoPos = novo;
    this._contornoPx = 0;
    if (this.emRota()) {
      const esperado = Math.max(passo * 2, 2);
      this.rotaT = clamp(this._projetar(novo, esperado).s, this.rotaT, this.rotaT + Math.max(esperado * 4, 24));
      this._contornoS = Math.max(this._contornoS, this.rotaT);
      this._atualizarTracoT(dt, novo);
    }
    return novo;
  }

  /** O fator da marcha pela encosta, sem saltar de um triângulo do chão para o outro. */
  _fatorEncosta(mundo: Mundo, dt: number): number {
    // Em cima do tronco-ponte a encosta é a de baixo dele.
    this._encostaF += ((this._naPonte || this.voando() ? 1 : mundo.fatorInclinacao(this.pos)) - this._encostaF) * (1 - Math.exp(-Math.max(dt, 0) / ENCOSTA_AMACIA_S));
    return this._encostaF;
  }

  /** Está no salto curto da encosta? */
  naEncostaPulando(): boolean {
    return this._puloEncosta && this.noAr();
  }

  /**
   * PULO DA ENCOSTA: correndo barranco acima, ela sobe em saltos curtos onde são
   * mais depressa que a corrida que a encosta freia. O pouso é chão que se alcança
   * a pé, sem colisor no caminho; `resta` é o que falta do traço (px).
   */
  _tentarPuloEncosta(mundo: Mundo, base: Vec2, dir: Vec2, dt: number, resta = Infinity): boolean {
    const d = this.defs.pular?.encosta;
    if (!d || !mundo.relevo || !this.puloAuto || this._naPonte || this.foraDoChao() || !this._correndo()) return false;
    if ((this._recargas['pular'] ?? 0) > 0 || length(dir) < 0.01) return false;
    const lento = Math.tan(degToRad(REGRA_RELEVO.lentoDeGraus)), px = mundo.celulaPx, rumo = normalized(dir);
    const sobe = (p: Vec2): number => mundo.apoioEm(p) - mundo.apoioEm(base);
    // a subida logo à frente dá o comprimento do salto no plano
    const logo = add(base, mul(rumo, px * 0.25)), m = sobe(logo) / 0.25;
    if (m <= lento) return false;
    // no plano, a mesma conta de `fatorInclinacao`, sem a queda da encosta
    const f = (d.fator * Math.hypot(1, lento)) / Math.hypot(1, m);
    // o empate não paga o salto
    if (f <= mundo.fatorInclinacao(logo) * 1.05) return false;
    const vel = this.velocidadeBase() * this._fatorEmbalo() * this._fatorSprint() * this._fatorTerreno() * f;
    const vai = vel * quadrosNoAr(d.dura_s, dt) * dt, pouso = add(base, mul(rumo, vai));
    if (resta < vai || distance(mundo.limitarSegmento(base, pouso, SUPERFICIE), pouso) >= 0.01) return false;
    this._iniciarPulo();
    this._puloEncosta = true;
    this._puloDur = this._puloT = d.dura_s;
    this._puloAltura = d.altura;
    this._puloAutoVel = vai / d.dura_s;
    this._puloAte = pouso;
    this.eventos.push('pulo:auto', 'pulo:encosta');
    return true;
  }

  /** Correndo por um caminho: a linha é a da rota (ou a do dedo, no trilho), com a onda da estrada. */
  private _desviarNaRota(mundo: Mundo, vel: number): Desviado | null {
    const olhar = Math.max(this.rotaCfg.olhar_px ?? 22, 1), resta = this.totalRota - this.rotaT, fim = this.rota[this.rota.length - 1];
    // O fim coberto por alguma coisa: até onde dá, sem rodear o que o cobre.
    const alem = this._trilho || this._ocupado(fim, mundo) ? 0 : ALEM_DO_FIM_M * mundo.celulaPx;
    return this._desviar(mundo, vel, resta + alem, (_, s) => {
      const em = this.rotaT + s, sobra = Math.max(0, em + olhar - this.totalRota), t = this._tangenteEmRota(em);
      const p = add(this._pontoEmRota(em + olhar), mul(t, sobra));
      return { mira: this._trilho ? p : add(p, mul(orthogonalGodot(t), this._desvioOrganico(em + olhar))), ao: t };
    }, true, this._trilho ? this._direta : undefined);
  }

  /** Correndo, ele se desvia do que vem? */
  private _sagaz(): boolean {
    return !!medidasDe(this.animal).desvia && this._correndo();
  }

  /** Acha de longe a saída que `_rodear` acharia depois de encostar; `false`, não há, e ela segue até onde dá. */
  private _procurarAntes(base: Vec2, mundo: Mundo): boolean {
    // sem volta, só procura de novo mais adiante, ou se o traço crescer
    if (this._saida || (this._semVolta && distance(base, this._semVolta.de) < mundo.celulaPx && this.totalRota < this._semVolta.total + 2 * mundo.celulaPx)) return false;
    this._contornoS = this.rotaT;
    this._rodeiaS = this._depoisDoObstaculo(mundo);
    this._saida = this._procurarSaida(base, mundo, true);
    this._semVolta = this._saida.length ? null : { de: { ...base }, total: this.totalRota };
    if (this._saida.length) {
      this._voltaS = this._rodeiaS;
      return true;
    }
    this._rodeiaS = -1;
    this._saida = null;
    return false;
  }

  /** Ela vai pela volta que `_procurarAntes` achou? */
  private _naVoltaAchada(): boolean {
    return this._rodeiaS >= 0 && this._voltaS === this._rodeiaS && !!this._saida?.length;
  }

  /** Correndo pela volta achada antes de encostar: a linha é ela, e depois a rota. `null`, não está nela. */
  private _voltaCorrendo(base: Vec2, mundo: Mundo, vel: number): Desviado | null {
    const saida = this._saida, px = mundo.celulaPx;
    if (!saida?.length || this._voltaS !== this._rodeiaS || !this._correndo()) return null;
    // o que já passou: o ponto alcançado, ou o trecho seguinte mais perto que ele
    while (saida.length > 1) {
      const d = distance(base, saida[0]), t = distanciaAoEixo(base, { a: saida[0], b: saida[1] });
      if (d > px * 0.3 && (t > d - 0.1 || t > px * CHEGA_DA_VOLTA_M)) break;
      saida.shift();
    }
    if (saida.length === 1 && distance(base, saida[0]) < CHEGA_DA_VOLTA_M * px) {
      this.rotaT = Math.max(this.rotaT, this._saidaS);
      this._acharTraco();
      return this._desviarNaRota(mundo, vel);
    }
    const linha = [base, ...saida], total = comprimento(linha), olhar = Math.max(this.rotaCfg.olhar_px ?? 22, 1);
    const em = (s: number): Vec2 => s <= total ? pontoEm(linha, s) ?? saida[saida.length - 1] : this._pontoEmRota(this._saidaS + s - total);
    const segue = (_: Vec2, s: number): { mira: Vec2; ao: Vec2 } => ({ mira: em(s + olhar), ao: normalized(sub(em(s + olhar), em(s + olhar * 0.5))) });
    const r = this._desviar(mundo, vel, total + this.totalRota - this._saidaS, segue, true);
    // a trilha não cabe ao lado da volta (um canto apertado, a meia-volta): o passo é em cima dela
    this._foraDaVolta ||= !this.desvio.semSaida;
    if (this.desvio.semSaida) return { mira: saida[0], freio: clamp(dot(normalized(this._dirSuave), normalized(sub(saida[0], base))), NO_CANTO, 1) };
    return r ?? { mira: em(olhar), freio: 1 };
  }

  /** O que vem pela frente na corrida, e por onde o contornar; `null`, nada, ou ele não se desvia. `segue`: a linha em que ele ia. */
  private _desviar(mundo: Mundo, vel: number, ate: number, segue: PedidoDeDesvio['segue'], pula: boolean, quer = RUMO_DA_ROTA): Desviado | null {
    const { desvia } = medidasDe(this.animal), real = this._mundoReal ?? mundo;
    if (!desvia || !this._correndo() || this.foraDoChao() || this._naPonte || vel < 1) {
      this.desvio.largar();
      return null;
    }
    const base = this.pos, px = mundo.celulaPx, lim = this.limitesContato(), rumo = normalized(this._dirSuave), { ritmo, maximo } = this._giro();
    const longe = add(base, mul(rumo, Math.min(ate, desvia.olha_s * vel)));
    const obstaculos = (m = VE_DE_LADO_M): NoCaminho[] => colisoresDe(real).perto(base, longe, m * px).flatMap((c) => {
      const raio = this._raioContato(real, c, lim, true);
      if (!(raio > 0)) return [];
      const salta = pula && this.puloAuto && c !== this._deslizeC && alturaEm(c, base) <= lim.sobe && decidir(c, rumo, lim, px, base) === 'pula' && (c.tipo !== 'tronco' || this._cruzaTronco(c, base, px));
      return [{ a: c.a, b: c.b, raio, pula: salta }];
    });
    return this.desvio.passo(base, rumo, quer, px, () => ({
      de: base, rumo, vel, pxPorM: px, ate, segue, obstaculos, rodeia: this._diretaAtiva && (!this._trilho || !!this._semVolta),
      vira: (de, para, dt) => this._suavizarDirecao(de, para, dt, ritmo, maximo),
      barra: (p) => mundo.bloqueio(mundo.celulaDe(p), SUPERFICIE) !== '' || mundo.falesiaEm(p),
      degrau: (a, b) => pula && this.puloAuto && this._degrauDoPulo(mundo, a, b),
      perigos: [...this.desvio.perigos.values()].flat().map((v) => ({ ...v, raio: v.raio + lim.raioCorpo * px })),
    }), desvia);
  }

  /** O relevo que barra de `a` para `b` é um degrau que o pulo automático vence? */
  private _degrauDoPulo(mundo: Mundo, a: Vec2, b: Vec2): boolean {
    const lim = this.limitesContato(), d = normalized(sub(b, a)), px = mundo.celulaPx, h = mundo.alturaEm(a);
    for (let m = 0.5; m <= DEGRAU_ATE_M; m += 0.25) {
      const p = add(a, mul(d, m * px)), sobe = mundo.alturaEm(p) - h;
      if (mundo.bloqueio(mundo.celulaDe(p), SUPERFICIE) === '' && !mundo.falesiaEm(p)) return sobe <= lim.sobe && sobe >= -lim.desce;
    }
    return false;
  }

  /** Correndo, o corpo bateu numa árvore: o esbarrão (uma vez por árvore). */
  _checarEsbarrao(base: Vec2, correndo = this._comCorrida()): boolean {
    const c = this._tocado;
    for (const a of this._esbarradas) {
      if (distanciaAoEixo(base, a) > a.raio + 48) this._esbarradas.delete(a);
    }
    // quem se desvia não bate: o que ainda encosta escorrega, como andando
    if (!c || c.tipo !== 'arvore' || !correndo || medidasDe(this.animal).desvia || this._esbarradas.has(c)) return false;
    this._esbarradas.add(c);
    if (!this.voando() || this._esbarraoT <= 0) this._tranco(this._contato.esbarrao_fator);
    this.esbarraoEm = { de: { ...base }, arvore: { ...c.a } };
    this.eventos.push('esbarrao:arvore');
    return true;
  }

  /**
   * B37 — a PROTEÇÃO: posição, altura e velocidades nunca saem inválidas de
   * um quadro. Posição não finita volta à última boa (e o bote em curso é
   * cancelado); altura e empurrão não finitos zeram; direções viram o olhar.
   */
  _sanear(): void {
    const ok = (v: Vec2): boolean => Number.isFinite(v.x) && Number.isFinite(v.y);
    if (!ok(this.pos)) {
      this.pos.x = this._ultimaPosValida.x;
      this.pos.y = this._ultimaPosValida.y;
      this._bote = false;
      this._boteRotaS = -1;
      this.eventos.push('corpo:saneado');
    } else {
      this._ultimaPosValida.x = this.pos.x;
      this._ultimaPosValida.y = this.pos.y;
    }
    if (!Number.isFinite(this.z)) this.z = 0;
    if (!ok(this.olhar) || length(this.olhar) < 1e-6) this.olhar = v2(1, 0);
    for (const v of [this._empurraoExt, this._dirSuave, this._olharSuave, this._inerciaDir, this._direta]) {
      if (!ok(v)) {
        v.x = 0;
        v.y = 0;
      }
    }
    if (this._bote && (!ok(this._boteDe) || !ok(this._boteAte))) {
      this._bote = false;
      this._boteRotaS = -1;
    }
  }

  _passoCorpo(dt: number, mundo: Mundo, alvos: readonly Alvo[] = []): void {
    this._invencivelT = Math.max(this._invencivelT - dt, 0);
    this.atordoadoT = Math.max(this.atordoadoT - dt, 0);
    for (const k of Object.keys(this._recargas)) {
      this._recargas[k] = Math.max(0, this._recargas[k] - dt);
    }
    this._atualizarVoo(dt, mundo);
    this._atualizarPulo(dt, mundo, alvos);
    this._atualizarAtaque(dt);
    this._atualizarEfeitos(dt, alvos);
    this._avancarFazer(dt, mundo);
    this._atualizarErguida(dt);
    this._turboT = Math.max(this._turboT - dt, 0);
    // o bicho mirado pelo fim do traço foi embora ou morreu: a mira sai, e ela não o persegue
    if (this.miraFinalId !== '' && !this._vivo(alvos, this.miraFinalId)) {
      this.miraFinalId = '';
      this._perseguindo = false;
      this.eventos.push('mira_final:perde');
    }
    this._sprintCaudaT = Math.max(this._sprintCaudaT - dt, 0);
    // o peso pego correndo acaba com a corrida
    if (this.golpes.pesa) this.cancelarSegurar();
    // GOLPE DO INIMIGO (v0.14): o empurrão desliza e, atordoada, ela não anda
    if (length(this._empurraoExt) > 0.01) this._aplicarEmpurrao(dt, mundo);
    if (this.atordoadoT > 0) return;
    // E2b: no ar do bote quem move é o próprio bote; a rota espera o pouso
    if (this._bote) {
      this._checarMarcas(alvos);
      return;
    }
    // o pulo automático também se leva sozinho ao pouso
    if (this._puloAte) {
      this.pos = this._voarPulo(dt, mundo);
      this._checarMarcas(alvos);
      return;
    }
    // puxando o que não sai do lugar, ela só chega até ele; a rota espera
    if (this.golpes.finca && !this.noAr()) {
      const px = mundo.celulaPx, investe = this.golpes.investindo, passo = this.golpes.passoAte(dt) * (investe && (this._naPonte || this.foraDoChao()) ? 0 : px);
      // A investida é um passo novo: o embalo de antes acaba, e é para o alvo que ele fica virado.
      if (investe) {
        this._inerciaT = 0;
        this._dirSuave = this._olharSuave = this.olhar;
      }
      if (passo) this.pos = this._rente(mul(normalized(this.olhar), passo), mundo);
      this._checarMarcas(alvos);
      return;
    }
    // pausa curta do tiro: para para atirar e depois segue (o tiro pedido no ar espera o chão)
    // (voando, ela atira sem parar: no ar não para)
    const voando = this.voando(), de = { ...this.pos }, olhava = this.olhar;
    if (this._pausaT > 0 && !this.noAr()) {
      this._pausaT = Math.max(this._pausaT - dt, 0);
      if (!voando) {
        this._checarMarcas(alvos);
        return;
      }
    }
    // CARGA do tiro do TOQUE: o animal PARA enquanto carrega
    if (this._cargaAtiva && !this.noAr()) {
      this._cargaT = Math.min(this._cargaT + dt, this._cargaMaxS);
      if (!this._mira && this._cargaT >= this._cargaMaxS - 0.0001) this._dispararCarga();
      else if (!voando) this._checarMarcas(alvos);
      if (!voando) return;
    }
    // PT1: com as teclas e atrás de um alvo não há travessia; parada numa pedra dela, ela espera o caminho
    // (a cratera que leva uma das pedras desfaz a travessia)
    if (this._naPonte?.passos && !this._naPonte.ponte && !this.noAr()) this._largarTravessia(true);
    if (this._recua && this.voando()) {
      this._recuar(dt, this._recua, mundo.celulaPx);
      return;
    }
    // No ar não há trilho: ela vai pelo rumo pedido, e volta a ele no chão.
    const guiada = this._diretaAtiva && !!this._trilho && !voando;
    if (voando && this._trilho) {
      if (this._temTrilha()) this._porTrilho([]);
      this._trilho.preso = false;
    }
    if ((this._diretaAtiva && !(guiada && this.puloAuto)) || this._perseguindo) { if (this._naPonte?.passos) this._largarTravessia(false); }
    else if (!this._naPonte && !this.foraDoChao()) this._subirNaPedra(this._pedraSob(this.pos));
    this._passoQuis = 0;
    if (guiada) this._avancarGuiada(dt, mundo, alvos);
    else if (this._diretaAtiva) this._avancarDireta(dt, mundo);
    else if (this.emRota()) this.pos = this._avancarRota(dt, mundo, alvos);
    else if (this.emInercia()) this._avancarInercia(dt, mundo);
    else if (this._perseguindo) this._perseguir(dt, mundo, alvos);
    else this._ficar();
    this._deCostas(dt, de, olhava, mundo);
    this._checarMarcas(alvos);
  }
  /** O rumo em que ele fica enquanto arrasta, e quanto do passo lhe resta pelo lado para que vai. */
  _costas: Vec2 | null = null;
  private _comoVai = 1;
  /** O passo (px) que o comando pediu neste quadro, desse ou não. */
  private _passoQuis = 0;
  private readonly _manobra = new Manobra();
  /** Arrastando o pesado, ele se vira de costas para onde vai; quem anda escolhe o rumo do passo, e não o do corpo. Com um reboque na boca, o corpo dá a volta e não passa por cima dele. */
  private _deCostas(dt: number, de: Vec2, antes: Vec2, mundo: Mundo): void {
    const { arrasta, reboque } = this.golpes;
    if (!arrasta && !reboque) {
      if (this._costas) this._dirSuave = this._olharSuave = this.olhar = this._costas;
      this._costas = this._manobra.faz = null;
      this._comoVai = 1;
      return;
    }
    const olhava = (this._costas ??= normalized(antes)), folga = Math.max(arrasta ? DE_COSTAS_A_ELE : AO_LADO_DELE, reboque?.abre ?? 0);
    let v = v2(this.pos.x - de.x, this.pos.y - de.y);
    const andou = length(v), manobra = arrasta && reboque;
    // Dando a volta, o que fica no lugar é a boca: visto do corpo, que anda em volta dela, o rumo de um ponto perto trocaria de lado.
    const pedido = this._rumoPedido(mundo.celulaPx, manobra ? add(de, mul(olhava, this.golpes.ateABoca * mundo.celulaPx)) : this.pos), d = manobra && pedido ? Math.max(andou, this._passoQuis) : andou;
    if (d > 1e-4) {
      const pede = pedido ?? mul(v, 1 / andou);
      // Preso em alguma coisa, virar-se não o solta: ele anda.
      const { solto, giroCom } = this.golpes, vira = VIRA_DE_COSTAS * (reboque ? Math.max(giroCom, VOLTA_NELE) : giroCom) * solto * dt;
      if (manobra) {
        const a = Manobra.lado(olhava, manobra), q = Manobra.lado(v2(-pede.x, -pede.y), manobra), rota = this.emRota(), ate = rota ? RECUA_NA_ROTA : RECUA_ATE, foi = this.pos;
        let falta = this._manobra.virar(a, q, folga, ate, rota);
        if (andou < 1e-4) v = mul(pede, d);
        if (this._manobra.faz === 'recua' || this._manobra.faz === 'encostado') {
          const para = rotated(mul(olhava, -d), Manobra.torto(a, q, manobra.pe ?? 0));
          this.pos = de;
          this.pos = this._rente(para, mundo);
          if (solto > VEM_SOLTO && dot(sub(this.pos, de), para) > d * d * RECUOU) v = para;
          else {
            this.pos = foi;
            falta = this._manobra.falhou(a, q, folga, ate, rota, solto <= VEM_SOLTO || andou < 1e-4);
          }
        }
        if (this._manobra.faz === 'volta') this.pos = de;
        // De cima dele, sai mais depressa.
        const max = Math.abs(a) < folga ? Math.max(vira, SAI_DE_CIMA * dt) : vira;
        this._costas = rotated(olhava, clamp(falta, -max, max));
      } else this._costas = virarSemCruzar(olhava, arrasta ? v2(-pede.x, -pede.y) : this.olhar, vira, reboque, folga, SAI_DE_CIMA * dt, !arrasta);
      const praOnde = ((this._costas.x * v.x + this._costas.y * v.y) / d) * (arrasta ? -1 : 1 / Math.cos(AO_LADO_DELE)), daVolta = !!manobra && this._manobra.faz === 'volta', volta = (daVolta ? 1 : 1 - clamp01(praOnde)) * this.golpes.ateABoca * mundo.celulaPx, { sobra } = this.golpes, cede = daVolta ? CEDE_NA_VOLTA * mundo.celulaPx : 0;
      // Enquanto se vira, a boca fica onde está, e é o corpo que anda em volta dela; na volta, ela também para de esticar o que está preso.
      if (reboque && volta > 0) this.pos = this._rente(v2((olhava.x - this._costas.x) * volta - sobra.x * cede, (olhava.y - this._costas.y) * volta - sobra.y * cede), mundo);
      const encostado = !arrasta && reboque && -(this._costas.x * reboque.x + this._costas.y * reboque.y) > Math.cos(folga + 0.02), menos = encostado ? ENCOSTADO_VAI : DE_LADO_VAI;
      this._comoVai = Math.max(1 - solto, menos + (1 - menos) * clamp01(praOnde));
      // O passo pedido não deu, mas a manobra anda.
      if (manobra && this._barrado && (distance(this.pos, de) > d * RECUOU || dot(olhava, this._costas) < VIROU)) this._barrado = false;
    } else if (arrasta && !this._diretaAtiva && !this.emRota()) this._dirSuave = v2(-olhava.x, -olhava.y);
    this.olhar = this._costas;
  }

  /** O rumo que se pede, e não o do passo, que só chega lá aos poucos: o do comando, ou o do caminho um pouco adiante. */
  private _rumoPedido(px: number, daqui = this.pos): Vec2 | null {
    if (this._diretaAtiva) return this._direta;
    if (!this.emRota()) return null;
    const em = this.rotaT + OLHA_ADIANTE_M * px, fim = this._pontoEmRota(em), tang = this._tangenteEmRota(em), ate = sub(fim, daqui), sobra = Math.abs(ate.x * tang.y - ate.y * tang.x) > AO_LADO_DO_FIM_M * px ? 0 : Math.max(0, em - this.totalRota), v = add(ate, mul(tang, sobra));
    return length(v) > 1e-3 ? normalized(v) : null;
  }

  /** O caminho longo a levanta, e a direção, depois de andar tanto; no fim ela pousa. */
  private _atualizarVoo(dt: number, mundo: Mundo): void {
    const { voo } = medidasDe(this.animal);
    if (!voo && !this.voando()) return this._voo.parar();
    const px = mundo.celulaPx, falesia = mundo.falesiaEm(this.pos);
    this._voo.passo(dt, voo, {
      chao: this._altitudeDoApoio(mundo, this.pos),
      fim: () => this._altitudeDoApoio(mundo, this.emRota() ? this._pontoEmRota(this.totalRota) : this.pos),
      medio: () => chaoMedio(mundo, this.pos),
      falta: this._faltaNoVoo(px),
      dirigida: this._diretaAtiva,
      paraPouso: this._rotaDePouso,
      traco: this.dedoNoTraco ? this.totalRota / px : null,
      corre: this._sprint,
      vel: this._vel / px,
      vento: this.terreno?.vento?.() ?? 0,
      livre: this.atordoadoT <= 0 && !this.noAr() && !this._perseguindo && !this._fazendo && (this.voando() || !falesia),
      pousa: () => this._daPouso(mundo, this.pos),
      relevo: () => this._relevoAdiante(mundo),
    });
    if (!this.voando()) {
      this._recua = this._ondeCabe = null;
      return;
    }
    if (this._naPonte) this._largarTravessia(false);
    const cabe = this._daPouso(mundo, this.pos);
    // No alto, contra o paredão ou a árvore em que o caminho bate, ela não cai a pique: pousa para outro lado.
    const presa = this._voo.presa > 0 && (!cabe || (!this._diretaAtiva && this._voo.noAlto));
    if (cabe) this._ondeCabe = { ...this.pos };
    if (this._recua) return;
    if (presa && this._voo.presa > RECUA_S) {
      this.cancelarRota();
      this._recua = this._ondeCabe && { ...this._ondeCabe };
      return;
    }
    // Sem caminho nem direção (o dela acabou curto para a altura), ou presa onde não há como pousar, ela vai a um lugar em que caiba.
    if (this._voo.encurtou || (presa && this._voo.presa <= dt) || !(this._diretaAtiva || this.emRota() || this._perseguindo || this._fazendo?.chegando)) this._irPousar(mundo, presa);
  }

  /** Quanto da velocidade a direção pede; no ar, ao menos a que a sustenta. */
  private _quantoPede(): number {
    return this.voando() ? Math.max(this._diretaQuanto, VOO_MINIMO) : this._diretaQuanto;
  }

  /** A velocidade (px/s) de quem voa, se a marcha pede `pede`: cresce aos poucos ao decolar e cai na rampa do pouso. */
  private _velNoVoo(dt: number, pede: number, mundo: Mundo): number {
    return medidasDe(this.animal).voo || this.voando() ? this._voo.velocidade(dt, pede / mundo.celulaPx, this._faltaNoVoo(mundo.celulaPx)) * mundo.celulaPx : pede;
  }

  /** O rumo deste passo no ar, indo para `desejado`, a `longe` px: a curva tem raio. */
  private _virarNoVoo(desejado: Vec2, longe: number, dt: number, mundo: Mundo): Vec2 {
    const px = mundo.celulaPx, de = this._dirSuave, falta = Math.atan2(de.x * desejado.y - de.y * desejado.x, dot(de, desejado));
    const aperta = !mundo.caminhoLivre(this.pos, add(this.pos, mul(de, VOO_APERTA_M * px)), SUPERFICIE);
    return rotated(de, this._voo.virar(dt, falta, this._vel / px, longe / px, aperta));
  }

  /** O rumo dela no ar: o pedido ou, barrado antes de `ate` px, o mais perto dele com passagem. Assim ela não para contra a árvore, nem raspa nela na corrida. */
  private _desvioNoVoo(pede: Vec2, mundo: Mundo, ate = Infinity): Vec2 {
    const longe = Math.min(ate, Math.max(DESVIO_M * mundo.celulaPx, this._vel * DESVIO_S)), livre = (d: Vec2): boolean => mundo.caminhoLivre(this.pos, add(this.pos, mul(d, longe)), SUPERFICIE), dir = normalized(pede);
    const tenta = (lado: number): number => DESVIO_GIROS.find((g) => livre(rotated(dir, degToRad(g * lado)))) ?? Infinity;
    if (livre(dir)) { this._desvia = 0; return pede; }
    const a = tenta(1) - DESVIO_LADO * this._desvia, b = tenta(-1) + DESVIO_LADO * this._desvia;
    if (a === Infinity && b === Infinity) return pede;
    const lado = a <= b ? 1 : -1, g = Math.min(a, b) + DESVIO_LADO * this._desvia * lado;
    this._desvia = lado;
    return rotated(dir, degToRad(g * lado));
  }

  /** O caminho que falta (m); `null`, sem caminho. */
  private _faltaNoVoo(px: number): number | null {
    return this.emRota() ? (this.totalRota - this.rotaT) / px : null;
  }

  /** A altitude (m) do chão em `p`, ou da água. */
  private _altitudeDoApoio(mundo: Mundo, p: Vec2): number {
    return Math.max(mundo.alturaEm(p), mundo.agua?.lamina(p) ?? -Infinity);
  }

  /** Voando, ela passa por cima da falésia em que a reta de `a` a `b` entra? Do que está abaixo dela, sempre; do que sobe, só até o voo ativo, e se ainda há espaço para subir. */
  private _sobrevoa(mundo: Mundo, a: Vec2, b: Vec2): boolean {
    const y = this._voo.altitude - RENTE_M, yb = mundo.alturaEm(b), falta = yb - y;
    if (falta > 0 && (this._voo.pousando || falta > (SUBIDA * distance(this.pos, b)) / mundo.celulaPx)) return false;
    if (falta <= 0 && yb <= mundo.alturaEm(a)) return true;
    return mundo.temCrista(a, b, this._voo.alcanca, Math.max(y, this._voo.alcancaAte));
  }

  /** Voando, ela passa por cima do colisor? Da árvore, só se já vai acima da copa. */
  private _passaVoando(mundo: Mundo, c: Colisor): boolean {
    const y = this._voo.altitude, falta = this._topoDe(mundo, c, this.pos) - y;
    if (c.tipo === 'arvore') return falta <= FOLGA_M;
    return falta <= 0 || (!this._voo.pousando && c.altura <= this._voo.alcanca && falta <= (SUBIDA * Math.max(0, distanciaAoEixo(this.pos, c) - c.raio)) / mundo.celulaPx);
  }

  /** A altitude (m) do alto do colisor, no ponto dele mais perto de `p`. */
  private _topoDe(mundo: Mundo, c: Colisor, p: Vec2): number {
    return mundo.alturaEm(lerp(c.a, c.b, c.a === c.b ? 0 : tNoEixo(p, c))) + (c.tipo === 'arvore' ? c.copa ?? c.altura : c.altura);
  }

  /** O relevo em que ela tem de pensar: o que passa embaixo dela e o que vem pelo caminho, até onde ele a deixa ir. */
  private _relevoAdiante(mundo: Mundo): Relevo {
    const px = mundo.celulaPx, real = this._mundoReal ?? mundo, { altitude: y } = this._voo, { cruza_m: [baixa], rasante: { rente_m } } = medidasDe(this.animal).voo ?? { cruza_m: [RENTE_M], rasante: { rente_m: RENTE_M } }, vel = Math.max(this._vel / px, 1);
    const perto = Math.min(RENTE_SOBE_MAX, RENTE_SOBE / vel), rota = this.emRota(), falta = rota ? (this.totalRota - this.rotaT) / px : Infinity, ate = Math.min(falta, Math.max(VE_MINIMO_M, vel * VE_ADIANTE_S));
    let minima = -Infinity, sobe = -Infinity, topo = -Infinity, rente = -Infinity, segue = -Infinity, aqui = 0, atras = 0, degrau = false, copa = false, antes = this.pos;
    for (let m = 0; m <= ate; m += VE_CADA_M) {
      const p = rota && m > VE_ALI_M ? this._pontoEmRota(this.rotaT + m * px) : add(this.pos, mul(this.olhar, m * px)), chao = this._altitudeDoApoio(mundo, p);
      // O paredão a barra: o que há além dele não é caminho.
      if (m > 0 && mundo.passoIngreme(antes, p, SUPERFICIE)) break;
      antes = p;
      if (m === 0) aqui = atras = chao;
      degrau ||= chao - atras > RENTE_DEGRAU * VE_CADA_M;
      atras = chao;
      let pedra = false, quer = chao + baixa, solido = chao, raso = chao + rente_m + (baixa - rente_m) * smoothstep(...RENTE_INGREME, m > 0 ? (chao - aqui) / m : 0);
      for (const c of colisoresDe(real).perto(p, p, px)) {
        if (distanciaAoEixo(p, c) >= c.raio + 0.3 * px || c.altura <= RENTE_BAIXO_M) continue;
        const alto = this._topoDe(mundo, c, p);
        if (c.tipo !== 'arvore' && c.altura <= this._voo.alcanca) { raso = Math.max(raso, alto + RENTE_FOLGA_M); pedra = true; }
        if (c.altura <= RENTE_M) continue;
        // A árvore ela não sobe para passar: só não afunda na que já está embaixo.
        if (c.tipo === 'arvore' ? alto > y + FOLGA_M : c.altura > this._voo.alcanca) continue;
        solido = Math.max(solido, alto);
        copa ||= c.tipo === 'arvore' && m <= VE_ALI_M;
        // Sobre a copa não há descer antes: abaixo dela, a árvore a barra.
        if (c.tipo === 'arvore' && m < vel * VE_CAINDO_S) rente = Math.max(rente, alto + FOLGA_M);
      }
      const ergue = m > RENTE_PERTO_M && !degrau && !pedra ? RENTE_SOBE_MAX : perto;
      rente = Math.max(rente, raso - ergue * Math.max(0, m - BICO_M));
      if (raso - y > ergue * m && m > 0) segue = Math.max(segue, ((raso - y) * vel) / m);
      quer = Math.max(quer, solido > chao ? solido + FOLGA_M : -Infinity);
      if (m <= VE_EMBAIXO_M) minima = Math.max(minima, quer);
      if (m <= VE_ALI_M) topo = Math.max(topo, solido);
      if (m > 0) sobe = Math.max(sobe, ((quer - y) * vel) / m);
    }
    return { minima, sobe, topo, rente, segue, copa };
  }

  /**
   * O caminho até onde ela pousa: em frente, se der, ou para o lado em que menos precise virar. A rampa se estica até o primeiro chão
   * (ou água) em que ela cabe. `volta`: à frente não há passagem.
   */
  private _irPousar(mundo: Mundo, volta: boolean): void {
    const px = mundo.celulaPx, rumo = length(this.olhar) > 0.01 ? normalized(this.olhar) : RIGHT(), longo = this._voo.paraPousar(this._vel / px) + 0.1;
    let melhor: Vec2 | null = null, custo = Infinity;
    // Sem espaço para o pouso inteiro, um mais curto.
    for (const k of [1, 0.5, 0.2]) for (const g of melhor ? [] : POUSO_GIROS) {
      if (volta && Math.abs(g) < 60) continue;
      const dir = rotated(rumo, degToRad(g)), vira = Math.abs(g) * POUSO_VIRA_M, fim = mundo.limitarSegmento(this.pos, add(this.pos, mul(dir, POUSO_ALCANCE_M * px)), SUPERFICIE), ate = distance(fim, this.pos) / px;
      for (let m = longo * k; m <= ate && m - longo * k + vira < custo; m += 0.5) {
        if (![0, 0.5, 1].every((a) => this._daPouso(mundo, add(this.pos, mul(dir, Math.max(0, m - a) * px))))) continue;
        custo = m - longo * k + vira;
        melhor = add(this.pos, mul(dir, m * px));
      }
    }
    // O tiro que ela carrega sai no ar, e não se perde com o caminho.
    const { _cargaAtiva, _cargaT, _cargaPonto, _mira } = this;
    this.cancelarRota();
    if (melhor) this._guardarRota([{ ...this.pos }, melhor], true);
    Object.assign(this, { _cargaAtiva, _cargaT, _cargaPonto, _mira, _rotaDePouso: true });
  }

  /** Ela volta pelo ar ao lugar de onde veio, há pouco. */
  private _recuar(dt: number, para: Vec2, px: number): void {
    const v = sub(para, this.pos), falta = length(v);
    if (falta < 0.01) return;
    this._virarPara(v, dt);
    this._dirSuave = this._olharSuave = this.olhar;
    this.pos = add(this.pos, mul(v, Math.min(1, (RECUA_VEL * px * dt) / falta)));
  }

  /** Dá para pousar em `p`? Na água funda ela boia; no paredão e em cima do que a barraria no chão, não. */
  private _daPouso(mundo: Mundo, p: Vec2): boolean {
    const real = this._mundoReal ?? mundo, px = mundo.celulaPx, lim = this.limitesContato();
    if (mundo.falesiaEm(p) || mundo.bloqueio(mundo.celulaDe(p), SUPERFICIE) !== '') return false;
    return !colisoresDe(real).perto(p, p, 2 * px).some((c) => c.tipo !== 'arvore' && c.altura > lim.passaPorCima && distanciaAoEixo(p, c) < c.raio + lim.raioCorpo * px);
  }

  /** O alvo `id` ainda existe? O bicho que some segue na lista, com a última posição. */
  _vivo(alvos: readonly Alvo[], id: string): boolean {
    const a = porId(alvos, id);
    return !!a && reage(a);
  }

  /** Desliza o empurrão externo até gastá-lo; o mundo corta o passo. */
  _aplicarEmpurrao(dt: number, mundo: Mundo): void {
    const dir = normalized(this._empurraoExt);
    const quanto = Math.min((this._reacaoCfg.empurrao_velocidade ?? 420) * dt, length(this._empurraoExt));
    const novo = mundo.limitarSegmento(this.pos, add(this.pos, mul(dir, quanto)), SUPERFICIE);
    const andado = distance(novo, this.pos);
    this.pos = novo;
    this._empurraoExt = sub(this._empurraoExt, mul(dir, andado));
    if (andado < 0.01) this._empurraoExt = ZERO();
  }

  /**
   * Avança a rota como uma ESTRADA (v0.9.1/v0.11.1): segue o traço por dentro
   * de uma FAIXA, mira o ponto mais LONGE que a VISÃO alcança andando e vai até
   * o FIM na velocidade normal. Se um passo for barrado, a rota NÃO é apagada.
   */
  _avancarRota(dt: number, mundo: Mundo, alvos: readonly Alvo[]): Vec2 {
    if (this.rota.length === 0 || this.totalRota <= 0.001) return this._terminarRota(alvos);
    if (this._naPonte?.passos || this._entrarTravessia(mundo)) return this._avancarTravessia(dt, mundo, alvos);
    const base = { ...this.pos };
    // PT1: barrada antes de chegar às pedras (o barranco, a pedra), ela larga o desvio e segue o traço
    if (!this._trilho && this._atraiCortes.length && !this._naPonte && !this.noAr() && ((this._barrado && !this._deslizeC) || this._saida?.length === 0)) {
      this._semAtracao = true;
      this._largarSaida();
      this._guardarRota(this._atrair(this._pontosDeRota(this.traco, mundo), mundo, false), false);
      this.rotaT = this._projetar(base).s;
      this._montarMarcas(alvos);
    }
    // PT1: o dedo ainda no meio da água perto das pedras: na beira, ela espera para que lado ele vai
    if (this.dedoNoTraco && this._atraiEspera !== null && !this.foraDoChao() && !this._naPonte && this.rotaT >= this._atraiEspera - ESPERA_M * mundo.celulaPx && mundo.agua?.lamina(base) === null) return base;
    // RAMPA DE ACELERAÇÃO: o começo da caminhada NOVA é mais lento
    this._rampaT = Math.min(this._rampaT + dt, this._rampaS());
    const fatorRampa = this._fatorRampa();
    const fatorSprint = this._fatorSprint();
    // PULO ACELERADO (v0.13): no AR o sprint (ou a cauda) alonga o avanço
    let fatorAr = 1;
    if (this.noAr() && fatorSprint > 1.001) {
      fatorAr = Math.max(this.defs.pular?.sprint_fator ?? 1.0, 1);
    }
    // TERRENO (neve funda/trilha): amostrado UMA vez por quadro. O MESMO fator
    // escala a projeção (`esperado`) e o deslocamento real (`passo`); sem isso
    // o `rotaT` avança mais que o corpo e a rota "foge".
    // ENCOSTA (T3, D2): na íngreme anda mais devagar; o mesmo fator, pelo mesmo motivo.
    const fatorChao = this._fatorTerreno() * this._fatorEncosta(mundo, dt);
    // o avanço esperado desempata a projeção num cruzamento/bico
    const pede = this._velNoVoo(dt, this.velocidadeBase() * this._fatorEmbalo() * fatorSprint * fatorAr * fatorRampa * fatorChao, mundo);
    const anda = this._comPeso(pede, this._faltaVirar, this._trilho || this.dedoNoTraco ? Infinity : Math.max(this.totalRota - this.rotaT, this._longeDoFim(base)), dt, mundo.celulaPx);
    const esperado = Math.max(anda * dt * 2, 2);
    const proj = this._projetar(base, esperado);
    // teto de segurança: um cruzamento/laço não pode "teleportar" para o fim.
    // Piso: o caminho andado não volta. No contorno de um sólido a projeção
    // saltava para a perna já andada, e ela refazia a ponta sem fim.
    this.rotaT = clamp(proj.s, this.rotaT, this.rotaT + Math.max(esperado * 4, 24));
    // (o pesado que passou ao lado do fim ainda fecha o arco até ele)
    if (this.rotaT >= this.totalRota - (this.rotaCfg.parada_px ?? 4) && (this._barrado || this._semAvancoT > FECHA_NO_FIM_S || this._longeDoFim(base) < PERTO_DO_FIM_PX)) {
      return this._terminarRota(alvos);
    }
    // EMBALO CURTO da marcação: acelera para o golpe, uma vez por marca
    if (this.miraFinalId !== '' && !this._embaloFinalFeito) {
      const alvoF = posDe(alvos, this.miraFinalId);
      if ((alvoF.x !== 0 || alvoF.y !== 0) && distance(this.pos, alvoF) <= (this._embalo.gatilho_px ?? 70)) {
        this._iniciarEmbalo(this._embalo.curto_s ?? 0.25, this._embalo.curto_fator ?? 1.7);
        this._embaloFinalFeito = true;
      }
    }
    let passo = anda * dt;
    // R7: o tranco do esbarrão na árvore; no pulo por cima das raízes, a velocidade
    // que a leva ao tronco; depois de um golpe no ar, a que o pulo tinha.
    // No ar ele vem e passa aos poucos.
    if (this._esbarraoT > 0 && !this._trilho) passo *= 1 - (1 - this._esbarraoF) * (this.voando() ? Math.sin((Math.PI * this._esbarraoT) / this._contato.esbarrao_s) : 1);
    if (!this.noAr()) this._puloAutoVel = 0;
    else if (this.naEncostaPulando()) passo = this._puloAutoVel * dt;
    else if (this._puloAutoVel > 0) passo = Math.max(passo, this._puloAutoVel * dt);
    // ALVO: o ponto MAIS LONGE da estrada que a linha reta alcança andando
    let alvo = this._alvoVisivel(base, mundo, anda);
    // Chegou à continuação do traço depois do obstáculo: o avanço passa para lá.
    // Sem isso ele fica preso antes da ponta de um vaivém, e ela gira em volta
    // da mira (o raio é o da curva mais fechada que ela faz nesta velocidade).
    const giroRad = degToRad(Math.max(this._giro().maximo, 1)) * this.golpes.giroCom;
    const raioCurva = Math.max(this.rotaCfg.chegada_px ?? 12, (passo / Math.max(dt, 1e-6) / giroRad) * 1.2);
    if (alvo.contorno && alvo.s > this.rotaT && distance(base, this._pontoEmRota(alvo.s)) <= raioCurva) {
      this.rotaT = alvo.s;
      alvo = this._alvoVisivel(base, mundo, anda);
    }
    const contorno = alvo.contorno;
    const sAlvo = alvo.s;
    const centro = this._pontoEmRota(sAlvo);
    let tang = this._tangenteEmRota(sAlvo);
    if (length(tang) < 0.01) tang = length(this.olhar) > 0.01 ? this.olhar : RIGHT();
    const meia = Math.max((this.rotaCfg.estrada_largura_px ?? 30) * 0.5, 0);
    const desvio = this._trilho || this.voando() ? 0 : clamp(this._desvioOrganico(sAlvo), -meia, meia);
    let destino = centro;
    const paraCentro = sub(centro, base);
    if (Math.abs(desvio) > 0.01 && length(paraCentro) > 0.5) {
      // a onda lateral encolhe quando o alvo está PERTO e nunca puxa para trás
      const escal = clamp(
        length(paraCentro) / Math.max(this.rotaCfg.olhar_px ?? 22, 1),
        0,
        1
      );
      const desviado = add(centro, mul(orthogonalGodot(tang), desvio * escal));
      const dc = normalized(paraCentro);
      const dd = sub(desviado, base);
      if (
        length(dd) > 0.5 &&
        dot(normalized(dd), dc) >= 0.5 &&
        mundo.caminhoLivre(base, desviado, SUPERFICIE) &&
        mundo.bloqueio(mundo.celulaDe(desviado), SUPERFICIE) === ''
      ) {
        destino = desviado;
      }
    }
    let para = sub(destino, base);
    if (length(para) < 0.01) para = tang;
    let desejado = normalized(para);
    // (quem arrasta e passou ao lado do fim ainda vai a ele: avança enquanto chega mais perto)
    const fim = this.golpes.arrasta && this.rotaT >= this.totalRota - (this.rotaCfg.parada_px ?? 4) ? this._longeDoFim(base) : Infinity, chega = fim < this._pertoDoFim - AVANCO_M * mundo.celulaPx;
    if (chega || fim === Infinity) this._pertoDoFim = fim;
    const ali = Math.abs(this.rotaT - this._avancoS) < AVANCO_M * mundo.celulaPx && !chega;
    // (dando a volta no que arrasta ele não avança, mas também não está parado)
    if (this._manobra.faz !== 'volta') this._semAvancoT = ali && !this._trilho && this._rodeiaS < 0 ? this._semAvancoT + dt : 0;
    if (!ali) this._avancoS = this.rotaT;
    const parou = this._semAvancoT > SEM_AVANCO_S;
    if (parou) this.desvio.largar();
    // nem o contato o tirou dali: procura a volta, uma vez por lugar do traço
    if (parou && this._barrado && !this._deslizeC && this._sagaz() && Math.abs(this.rotaT - this._procurouS) >= AVANCO_M * mundo.celulaPx) {
      this._procurouS = this.rotaT;
      this._procurarAntes(base, mundo);
    }
    let desvia = this._quinaS >= 0 || parou ? null : this._rodeiaS < 0 ? this._desviarNaRota(mundo, anda) : this._voltaCorrendo(base, mundo, anda);
    // O que barra a linha não tem passagem ao lado: antes de encostar, procura a volta até o traço depois dele.
    if (desvia && this._rodeiaS < 0 && this.desvio.semSaida && (!this.desvio.relevo || this._barrado) && distance(base, this.desvio.trilha[this.desvio.trilha.length - 1]) < PROCURA_A_M * mundo.celulaPx && this._procurarAntes(base, mundo)) {
      this.desvio.largar();
      desvia = this._voltaCorrendo(base, mundo, anda) ?? desvia;
    }
    if (desvia?.freio === 0 && (!this._trilho || this.desvio.relevo)) {
      // sem volta nenhuma: encosta devagar, e o contato de sempre decide (no trilho, ele espera o dedo)
      desvia = null;
      if (!this._deslizeC && !this._barrado && !this._desvios) passo *= ENCOSTA;
    }
    // barrado nela (o relevo que a grade não viu): daqui em diante, o passo exato
    if (this._barrado && this._rodeiaS >= 0) this._voltaS = -1;
    const naVolta = !!desvia && this._rodeiaS >= 0 && !this.desvio.semSaida && !this._barrado;
    // a trilha vale: o que ele raspou não conta como contorno
    if (desvia && !naVolta && !this.desvio.semSaida && !this._barrado) {
      this._deslizeC = null;
      this._contornoPx = this._desvios = 0;
    }
    if (desvia) {
      destino = desvia.mira;
      desejado = normalized(sub(destino, base));
      passo *= desvia.freio;
    }
    // DIREÇÃO ESTÁVEL: filtra o alvo e limita o giro por quadro
    if (length(this._dirSuave) < 0.01) this._dirSuave = desejado;
    const longe = !this._trilho && this.totalRota - this.rotaT > PERTO_DO_FIM_M * mundo.celulaPx;
    const arco = this._arco(mundo, base, destino, anda, !longe || this._semAvancoT > 0), { ritmo: suavidade, maximo: giroMax } = this._giro(arco.graus);
    this._faltaVirar = faltaVirar(this._dirSuave, base, destino);
    this._dirSuave = this.voando() ? this._virarNoVoo(this._desvioNoVoo(desejado, mundo, distance(base, destino)), distance(base, destino), dt, mundo) : this._suavizarDirecao(this._dirSuave, arco.para ?? desejado, dt, suavidade * (desvia ? SEGUE_A_TRILHA : 1), giroMax);
    if (length(this._olharSuave) < 0.01) {
      this._olharSuave = length(this.olhar) > 0.01 ? this.olhar : desejado;
    }
    // R7: obstáculo baixo e largo logo à frente? pula sozinha (sem o bote).
    // (rodeando não: o pulo a levaria de volta para dentro do grupo)
    if (this._rodeiaS < 0 && !this._tentarPuloObstaculo(mundo, base, this._dirSuave, passo, dt)) this._tentarPuloEncosta(mundo, base, this._dirSuave, dt, this.totalRota - this.rotaT);
    if (this._puloAte) return this._voarPulo(dt, mundo);
    this._tocado = null;
    // B75: outro movimento a tirou do lugar (bote, empurrão): o contorno acabou
    if (distance(base, this._contornoPos) > mundo.celulaPx * 0.5) {
      this._deslizeC = null;
      this._contornoPx = 0;
      this._rodeiaS = this._quinaS = -1;
      this._largarSaida();
    }
    this._contornoPos = base;
    const parada = this._encostarNoRumo(base, passo, dt, mundo);
    if (parada) return parada;
    if (this._rodeiaS < 0 && (this._deslizeC || this._trilho) && this._contornoPx > this._contato.rodeia_m * mundo.celulaPx) this._rodeiaS = this._depoisDoObstaculo(mundo);
    this._passoQuis = passo;
    let novo = this._rodeiaS >= 0 && !naVolta && !this.noAr() ? this._rodear(base, passo, mundo)
      : this._quinaS >= 0 ? this._irAQuina(base, passo, mundo)
      : this._passoComDesvio(base, this._dirSuave, passo, destino, mundo, contorno || alvo.aoLado);
    if (this._encostarNoFim(base, novo, dt, mundo, alvos)) return this.pos;
    const esbarrou = this._checarEsbarrao(base);
    // B48: o esbarrão na árvore interrompe o movimento e desfaz o caminho
    // (o jogador traça de novo); fica o tranco (`_esbarraoT`), parada.
    // No trilho, como nas teclas, ela bate e segue; no ar também.
    if (esbarrou && !this._trilho && !this.voando()) {
      this.cancelarRota();
      return base;
    }
    if (distance(novo, base) < 0.001) {
      this._barrado = true;
      // B75: numa cunha entre pedras nem a tangente nem o leque passam: rodeia já
      // (no trilho, o barranco também: é a saída curta ou parar)
      if ((this._deslizeC || this._trilho) && this._rodeiaS < 0) this._contornoPx = this._contato.rodeia_m * mundo.celulaPx + 1;
      this._atualizarTracoT(dt, base);
      // nem contorno nem pulo, mas há reta livre até o traço logo à frente: vai a ele
      if (!this._tentarPuloAuto(mundo, base, this._dirSuave, passo, dt) && !this.noAr() && this._rodeiaS < 0 && !this._deslizeC && this._acharQuina(base, mundo)) this._barrado = false;
      return base;
    }
    this._barrado = false;
    // B44b: a ponte (sobe, anda centrada no eixo, desce)
    novo = this._seguirPonte(novo, mundo, passo);
    if (this.noAr() || this.rotaT > this._contornoS + 1) {
      this._contornoS = Math.max(this._contornoS, this.rotaT);
      // rodeando, avançar no traço renova o prazo; só ver a saída encerra
      if (this._rodeiaS < 0) this._contornoPx = 0;
      else if (!this.noAr()) this._contornoPx = this._contato.rodeia_m * mundo.celulaPx;
    }
    if (this._deslizeC) this._contornoPx += distance(novo, base);
    this._contornoPos = novo;
    this._olharSuave = this._acompanhar(sub(novo, base), dt, suavidade * (desvia ? OLHA_NA_CURVA : 1), giroMax, mundo.celulaPx);
    this.olhar = this._olharSuave;
    this._atualizarTracoT(dt, novo);
    if (this._passouDoFimCoberto(base, novo, mundo)) {
      this._terminarRota(alvos);
      this._inerciaT = 0;
    }
    return novo;
  }

  /**
   * PULO AUTOMÁTICO (v0.13): a rota parou diante de uma escada de UM nível
   * para CIMA e o desenho CONTINUA em cima dela? Pula sozinho. Aceita a célula
   * bloqueada que já é o degrau ou um VÃO DE ÁGUA curto antes dele.
   */
  _tentarPuloAuto(mundo: Mundo, base: Vec2, dir: Vec2, passo: number, dt: number): boolean {
    if (!this.puloAuto || this.foraDoChao()) return false;
    if ((this._recargas['pular'] ?? 0) > 0) return false;
    if (length(dir) < 0.01 || this.totalRota - this.rotaT < PASSO_TERRENO * 2) return false;
    // olha um pouco ALÉM do passo: a criatura para até 4 px antes da borda
    const olharAlem = Math.max(passo + PASSO_TERRENO * 2, PASSO_TERRENO * 2);
    const bloq = this._primeiroBloqueio(base, add(base, mul(normalized(dir), olharAlem)), mundo);
    if (!bloq.tipo || bloq.tipo !== 'terreno') return false;
    const c = bloq.celula as Vec2i;
    const c0 = mundo.celulaDe(base);
    // Altura de decolagem: com relevo, a do PONTO (contínua); sem, a da célula.
    const h0 = mundo.relevo ? mundo.nivelEm(base) : mundo.altura(c0);
    // formato 1: a própria célula bloqueada é o degrau de 1 nível (com relevo,
    // a falésia: o bloqueio de terreno numa célula andável é a encosta);
    // formato 2: um vão de água (altura 0) curto antes do degrau.
    const degrauNaCelula =
      mundo.andavel(c, SUPERFICIE) && (mundo.relevo ? true : this._umNivelAcima(mundo, c, h0));
    const vaoDeAgua =
      !mundo.andavel(c, SUPERFICIE) &&
      mundo.altura(c) <= 0.01 &&
      mundo.bloqueio(c, SUPERFICIE) === 'terreno';
    if (!degrauNaCelula && !vaoDeAgua) return false;
    // ALCANCE do pulo com os fatores de AGORA (sprint alonga o ar)
    const fs = this._fatorSprint();
    let fatorAr = 1;
    if (fs > 1.001) fatorAr = Math.max(this.defs.pular?.sprint_fator ?? 1.0, 1);
    const dur = Math.max(fasesDe(this.defs.pular, [0.06, 0.42, 0.06])[1], 0.1);
    let alcance = this.velocidadeBase() * fs * fatorAr * this._fatorEmbalo() * dur * 0.9;
    // R7: andando, o pulo automático do degrau ainda alcança 1,5 m × o porte
    // (o arco leva o corpo ao pouso; antes, a passo, ele nem saía do lugar).
    alcance = Math.max(alcance, 1.5 * this.porte * mundo.celulaPx);
    // O PONTO DE POUSO (1 nível acima) adiante na ROTA e a CONTINUAÇÃO depois
    const cp = mundo.celulaPx;
    const fim = Math.min(this.rotaT + cp * 3, this.totalRota - PASSO_TERRENO);
    let s = this.rotaT + PASSO_TERRENO;
    while (s <= fim) {
      const p = this._pontoEmRota(s);
      const pc = mundo.celulaDe(p);
      if (
        (pc.x !== c0.x || pc.y !== c0.y) &&
        mundo.andavel(pc, SUPERFICIE) &&
        mundo.bloqueio(pc, SUPERFICIE) === '' &&
        this._pousoDoPuloAuto(mundo, p, base, h0)
      ) {
        if (distance(p, base) > alcance) return false; // o pulo não chega
        let s2 = s + cp * 0.75;
        while (s2 <= Math.min(this.rotaT + cp * 4, this.totalRota)) {
          const q2 = this._pontoEmRota(s2);
          const p2 = mundo.celulaDe(q2);
          if (
            (p2.x !== pc.x || p2.y !== pc.y) &&
            mundo.andavel(p2, SUPERFICIE) &&
            mundo.bloqueio(p2, SUPERFICIE) === '' &&
            (mundo.relevo
              ? mundo.apoioEm(q2) <= mundo.apoioEm(base) + REGRA_RELEVO.puloSobe + 1e-6
              : mundo.altura(p2) <= h0 + 1.01)
          ) {
            this._iniciarPulo();
            this._mirarPouso(mundo, base, p, dt, true);
            this.eventos.push('pulo:auto');
            this.eventos.push('pulo:degrau');
            return true;
          }
          s2 += PASSO_TERRENO;
        }
        return false; // achou o degrau, mas o caminho acaba em cima dele
      }
      s += PASSO_TERRENO;
    }
    return false;
  }

  /**
   * O ponto `p` da rota serve de pouso do pulo automático? Sem relevo: a célula
   * exatamente UM nível acima (o degrau). Com relevo (T3): o pouso é válido pela
   * regra do pulo (até `puloSobe` acima; descer, qualquer altura), sem pedra nem
   * árvore, e fica do outro lado de uma falésia — de `base` não se chega andando.
   */
  _pousoDoPuloAuto(mundo: Mundo, p: Vec2, base: Vec2, h0: number): boolean {
    if (!mundo.relevo) return this._umNivelAcima(mundo, mundo.celulaDe(p), h0);
    // R7: só o degrau BAIXO para o porte; o alto pede o bote do jogador
    const lim = this.limitesContato();
    const dh = mundo.apoioEm(p) - mundo.apoioEm(base);
    if (dh > lim.sobe + 1e-6 || -dh > lim.desce + 1e-6) return false;
    return this._pousoLivre(mundo, base, p) && !mundo.caminhoLivre(base, p, SUPERFICIE);
  }

  /** A célula `c` está exatamente UM nível acima de `h0`? */
  _umNivelAcima(mundo: Mundo, c: Vec2i, h0: number): boolean {
    const dh = mundo.altura(c) - h0;
    return dh >= 0.99 && dh <= 1.01;
  }

  /**
   * Projeta a criatura na rota somando um desvio de ARCO em relação ao avanço
   * esperado: o ponto certo fica perto DESTA criatura e na CONTINUAÇÃO do
   * trecho já andado. Devolve {s}.
   */
  _projetar(q: Vec2, esperado = -1): Projecao {
    if (this.rota.length < 2 || this._arcosRota.length < 2) return { s: 0 };
    const alvoS = esperado < 0 ? this.rotaT : this.rotaT + esperado;
    const peso = this.rotaCfg.projecao_peso ?? 0.25;
    let melhorCusto = Infinity;
    let melhorS = 0;
    for (let i = 0; i < this.rota.length - 1; i++) {
      const a = this.rota[i];
      const b = this.rota[i + 1];
      const abx = b.x - a.x, aby = b.y - a.y;
      const l2 = abx * abx + aby * aby;
      let t = 0;
      if (l2 > 0.0001) t = clamp(((q.x - a.x) * abx + (q.y - a.y) * aby) / l2, 0, 1);
      const d = hipot(a.x + abx * t - q.x, a.y + aby * t - q.y);
      const s = this._arcosRota[i] + hipot(abx, aby) * t;
      const custo = d + peso * Math.abs(s - alvoS);
      if (custo < melhorCusto) {
        melhorCusto = custo;
        melhorS = s;
      }
    }
    return { s: melhorS };
  }

  /**
   * O ALVO da estrada: o ponto mais LONGE (até `olhar_px`) que a linha reta de
   * `base` alcança ANDANDO. Dois freios: o ponto precisa estar NA FRENTE do
   * sentido atual e o alvo nominal dentro de um tronco é pulado.
   */
  _alvoVisivel(base: Vec2, mundo: Mundo, vel: number): AlvoVisivel {
    const { curva } = medidasDe(this.animal), px = mundo.celulaPx;
    const olharPx = Math.max(this.rotaCfg.olhar_px ?? 22, 1, this.voando() ? this._vel * VOO_MIRA_S : 0, curva && !this._noAperto() ? raioDoArco(curva, vel / px) * MIRA_DO_ARCO * px : 0);
    const sIni = Math.min(this.rotaT + 1, this.totalRota);
    let sNom = Math.min(this.rotaT + olharPx, this.totalRota);
    let pulo = 0;
    const puloMax = Math.max(this.rotaCfg.alvo_pulo_objeto_px ?? 56, 0);
    while (
      sNom < this.totalRota - 0.01 &&
      pulo < puloMax &&
      mundo.bloqueio(mundo.celulaDe(this._pontoEmRota(sNom)), SUPERFICIE) === 'objeto'
    ) {
      sNom = Math.min(sNom + 6, this.totalRota);
      pulo += 6;
    }
    // CONTORNO DE TERRENO (v0.11.2): a ROTA entra em água/rocha perto do
    // horizonte e logo VOLTA a uma célula andável dentro de um raio? Então o
    // destino é a continuação do desenho.
    let contorno = false;
    let sTerra = -1;
    const contornoAlcance = Math.max(this.rotaCfg.contorno_alcance_px ?? 260, 8);
    const contornoRaio = Math.max(this.rotaCfg.contorno_raio_px ?? 128, 8);
    const horizonte = Math.min(this.rotaT + olharPx + 24, this.totalRota);
    const alturaBase = mundo.relevo ? mundo.nivelEm(base) : mundo.altura(mundo.celulaDe(base));
    let sT = Math.min(this.rotaT + 2, this.totalRota);
    let pAntes = this._pontoEmRota(this.rotaT);
    let achouBarreira = false;
    while (sT <= horizonte) {
      const pT = this._pontoEmRota(sT);
      // BARREIRA = não dá para ANDAR da amostra anterior até esta
      if (!mundo.caminhoLivre(pAntes, pT, SUPERFICIE)) {
        achouBarreira = true;
        break;
      }
      pAntes = pT;
      sT += PASSO_TERRENO;
    }
    if (achouBarreira) {
      const fimT = Math.min(this.rotaT + contornoAlcance, this.totalRota);
      let sV = sT + PASSO_TERRENO;
      while (sV <= fimT) {
        const pT = this._pontoEmRota(sV);
        const cT = mundo.celulaDe(pT);
        // a continuação precisa ser ANDÁVEL e de um nível alcançável
        // Com relevo (T3) a altura não decide sozinha: o caminho até lá é que
        // decide (`caminhoLivre` abaixo), pela inclinação.
        const nivelOk = Boolean(mundo.relevo) || mundo.altura(cT) <= alturaBase + 0.5;
        if (
          nivelOk &&
          distance(pT, base) <= contornoRaio &&
          !this._ocupado(pT, mundo)
        ) {
          sTerra = sV;
          contorno = true;
          break;
        }
        sV += PASSO_TERRENO;
      }
    }
    if (contorno) sNom = sTerra;
    let tangAgora = this._tangenteEmRota(this.rotaT);
    if (length(tangAgora) < 0.01) tangAgora = length(this.olhar) > 0.01 ? this.olhar : RIGHT();
    const limite = Math.max(sNom, sIni);
    let melhor = -1;
    let s = sIni;
    while (s <= limite + 0.01) {
      const p = this._pontoEmRota(s);
      const para = sub(p, base);
      // só o que está NA FRENTE: num bico o braço de volta fica atrás
      if (length(para) > 0.5 && dot(normalized(para), tangAgora) < -0.05) {
        s += 2;
        continue;
      }
      if (
        mundo.bloqueio(mundo.celulaDe(p), SUPERFICIE) === '' &&
        mundo.caminhoLivre(base, p, SUPERFICIE)
      ) {
        melhor = s;
      }
      s += 2;
    }
    if (melhor < 0) melhor = sNom; // sem visão: tenta o nominal
    // durante o desvio de um tronco, mantém o alvo ALÉM dele
    if (contorno) melhor = sNom;
    else if (this._desvios > 0 && sNom > melhor) melhor = sNom;
    return { s: melhor, contorno, aoLado: !achouBarreira };
  }

  /** Ponto da rota a `s` px de arco do começo. */
  _pontoEmRota(s: number): Vec2 {
    if (this.rota.length === 0) return ZERO();
    if (s <= 0) return { ...this.rota[0] };
    if (s >= this.totalRota || this._arcosRota.length < 2) {
      return { ...this.rota[this.rota.length - 1] };
    }
    for (let i = 1; i < this.rota.length; i++) {
      if (this._arcosRota[i] >= s) {
        const seg = this._arcosRota[i] - this._arcosRota[i - 1];
        const t = (s - this._arcosRota[i - 1]) / Math.max(seg, 0.0001);
        return lerp(this.rota[i - 1], this.rota[i], t);
      }
    }
    return { ...this.rota[this.rota.length - 1] };
  }

  /** Direção da rota a `s` px de arco. */
  _tangenteEmRota(s: number): Vec2 {
    if (this.rota.length < 2 || this._arcosRota.length < 2) return this.olhar;
    let i = 0;
    while (i < this.rota.length - 2 && this._arcosRota[i + 1] < s) i++;
    const d = sub(this.rota[i + 1], this.rota[i]);
    return length(d) > 0.01 ? normalized(d) : this.olhar;
  }

  /**
   * Desvio lateral do "caminho orgânico": duas senoides de fases sorteadas (a
   * mesma semente dá o mesmo passeio).
   */
  _desvioOrganico(s: number): number {
    const o1 = Math.max(this.rotaCfg.estrada_onda_px ?? 120, 1);
    const o2 = Math.max(this.rotaCfg.estrada_onda2_px ?? 47, 1);
    const amp = this.rotaCfg.estrada_desvio_px ?? 9;
    return (
      amp *
      (0.68 * Math.sin((TAU * s) / o1 + this._fase1) +
        0.32 * Math.sin((TAU * s) / o2 + this._fase2))
    );
  }

  /** Suaviza uma DIREÇÃO: mistura exponencial e limita a velocidade angular. */
  _suavizarDirecao(
    atual: Vec2,
    alvo: Vec2,
    dt: number,
    suavidade: number,
    maxGrausS: number
  ): Vec2 {
    if (length(alvo) < 0.01) return atual;
    const destino = normalized(alvo), { giroCom } = this.golpes;
    if (length(atual) < 0.01) return destino;
    const ang = angle(atual);
    const delta = wrapPi(angle(destino) - ang);
    let passo = delta * clamp(dt * Math.max(suavidade, 0) * giroCom, 0, 1);
    const maxp = degToRad(Math.max(maxGrausS, 0)) * dt * giroCom;
    if (maxp > 0) passo = clamp(passo, -maxp, maxp);
    return fromAngle(ang + passo);
  }

  /**
   * O arco acumulado em cada ponto do traço cru, medido uma vez por traço: o
   * traço é trocado inteiro (nunca cresce no lugar) e só o rebase mexe nos pontos.
   */
  arcosTraco(): readonly number[] {
    if (this._arcosTracoDe !== this.traco) {
      this._arcosTraco = arcosPontos(this.traco);
      this._arcosTracoDe = this.traco;
    }
    return this._arcosTraco;
  }

  /** O comprimento do traço cru (px da sim); 0 sem traço. */
  totalTraco(): number {
    const arcos = this.arcosTraco();
    return arcos.length ? arcos[arcos.length - 1] : 0;
  }

  /**
   * Atualiza o arco ANDADO do traço cru (v0.11.3): a linha apaga o pedaço que
   * a criatura já passou. NUNCA volta.
   */
  _atualizarTracoT(dt: number, pAtual: Vec2): void {
    if (this.traco.length < 2) return;
    const arcos = this.arcosTraco();
    const total = arcos[arcos.length - 1];
    const esperado = Math.max(this.velocidadeBase() * Math.max(dt, 0) * 2, 2);
    const alvo = this.tracoT + esperado;
    const peso = 0.25;
    let melhor = Infinity;
    let melhorS = 0;
    for (let i = 0; i < this.traco.length - 1; i++) {
      const a = this.traco[i];
      const b = this.traco[i + 1];
      const abx = b.x - a.x, aby = b.y - a.y;
      const l2 = abx * abx + aby * aby;
      let t = 0;
      if (l2 > 0.0001) t = clamp(((pAtual.x - a.x) * abx + (pAtual.y - a.y) * aby) / l2, 0, 1);
      const d = hipot(a.x + abx * t - pAtual.x, a.y + aby * t - pAtual.y);
      const s = arcos[i] + hipot(abx, aby) * t;
      const custo = d + peso * Math.abs(s - alvo);
      if (custo < melhor) {
        melhor = custo;
        melhorS = s;
      }
    }
    this.tracoT = Math.max(
      this.tracoT,
      Math.min(melhorS, this.tracoT + Math.max(esperado * 4, 24))
    );
    this.tracoT = clamp(this.tracoT, 0, total);
  }

  /**
   * Um passo em direção a `dir`. No ar (pulo) ignora o chão. No chão, OBJETO
   * pode ser contornado com um pequeno desvio angular; TERRENO para a criatura.
   * R7: a FOLGA da árvore é preferência — se nada passa com ela (duas árvores
   * juntas), o mesmo passo é tentado sem ela, rente aos troncos.
   */
  _passoComDesvio(
    base: Vec2,
    dir: Vec2,
    passo: number,
    alvo: Vec2,
    mundo: Mundo,
    permitirTerreno = false
  ): Vec2 {
    const r = this._passoComDesvio0(base, dir, passo, alvo, mundo, permitirTerreno);
    if (r !== base || this._semFolga) return r;
    this._semFolga = true;
    try {
      return this._passoComDesvio0(base, dir, passo, alvo, mundo, permitirTerreno);
    } finally {
      this._semFolga = false;
    }
  }

  _passoComDesvio0(
    base: Vec2,
    dir: Vec2,
    passo: number,
    alvo: Vec2,
    mundo: Mundo,
    permitirTerreno: boolean
  ): Vec2 {
    const ideal = add(base, mul(dir, passo));
    if (this.noAr()) {
      if (mundo.dentro(mundo.celulaDe(ideal))) return ideal;
      return base;
    }
    // caiu na água/rocha? só outro pulo sai de lá
    if (mundo.bloqueio(mundo.celulaDe(base), SUPERFICIE) === 'terreno') return base;
    // sem rota não há `_rodear`: do canto, segue as raízes até ver o alvo
    if (this._cantoSemRota) {
      const p = !this._temTrilha() && this._deslizeC && distance(mundo.limitarSegmento(base, alvo, SUPERFICIE), alvo) >= 0.01 ? this._seguirParede(base, passo, mundo) : base;
      if (p !== base) return p;
      this._cantoSemRota = false;
    }
    this._contatoUltimo = null;
    const fim = mundo.limitarSegmento(base, ideal, SUPERFICIE);
    const bateu = this._contatoUltimo as Colisor | null;
    this._tocado = bateu;
    // B75: o passo livre não basta para esquecer o lado: escorregando, ela se
    // afasta um pouco da pedra, volta e escolheria o outro, num vaivém sem fim.
    const c = this._deslizeC;
    if (c && !bateu && distance(fim, ideal) < 0.01) {
      const perto = this._raioContato(this._mundoReal ?? mundo, c, this.limitesContato()) + this._contato.esquece_lado_m * mundo.celulaPx;
      if (distanciaAoEixo(ideal, c) > perto) this._deslizeC = null;
    }
    if (distance(fim, ideal) < 0.01) {
      // o passo direto ESTÁ livre; enquanto o contorno não ANDOU uma folga, ele
      // não "volta" para a reta
      if (this._desvios > 0 && this.rotaT - this._desvioRef < (this.rotaCfg.desvio_folga_px ?? 14)) {
        // R7: com o passo direto livre, o leque NÃO renova a folga (antes a
        // renovava a cada quadro: ela nunca saía do contorno e seguia em
        // paralelo ao caminho, a 1–2 m dele, até acabar fora do fim ou travar)
        // (só no contorno de colisor fino; água, rocha e desnível seguem como eram)
        const contorno = this._desvioLeque(base, dir, passo, alvo, mundo, !this._desvioFino);
        if (contorno !== base) return contorno;
      } else this._largarDesvio();
      return fim;
    }
    const bloq = this._primeiroBloqueio(base, ideal, mundo);
    const tipo = bloq.tipo ?? '';
    // no meio de um contorno ele CONTINUA mesmo que o alvo já não veja o lago
    // R7: o passo barrado sem célula bloqueada é um colisor fino
    const fino = tipo === '';
    // R7: barrado por um colisor fino, primeiro ESCORREGA pela tangente dele
    // (contorna o tronco rente, passa entre dois troncos); o leque é o reserva.
    if (fino && bateu) {
      const s = this._deslizar(base, dir, passo, alvo, bateu, mundo, this._semFolga);
      if (s) return s;
      // com a folga, o sentido escolhido não passa: tenta rente aos troncos
      // (o vão entre dois troncos) antes de virar o sentido ou abrir o leque
      if (!this._semFolga) return base;
    }
    if (tipo === 'objeto' || fino || (tipo === 'terreno' && (permitirTerreno || this._desvios > 0))) {
      if (this._desvios === 0) this._desvioFino = fino;
      return this._desvioLeque(base, dir, passo, alvo, mundo);
    }
    return base;
  }

  /** O corpo não cabe em `p`: célula bloqueada, ou dentro de um colisor fino (a célula da árvore é chão). */
  _ocupado(p: Vec2, mundo: Mundo): boolean {
    const real = this._mundoReal ?? mundo, lim = this.limitesContato();
    return mundo.bloqueio(mundo.celulaDe(p), SUPERFICIE) !== ''
      || colisoresDe(real).perto(p, p, 2 * mundo.celulaPx).some((c) => distanciaAoEixo(p, c) < this._raioContato(real, c, lim) + 1);
  }

  /** B75: o primeiro ponto livre do traço (px de arco) depois do obstáculo que a barrou em `_contornoS`. */
  _depoisDoObstaculo(mundo: Mundo): number {
    const px = mundo.celulaPx;
    const ocupado = (s: number): boolean => this._ocupado(this._pontoEmRota(s), mundo);
    const fim = this.totalRota, passo = px / 8;
    let s = Math.min(this._contornoS, fim);
    const naoAchou = Math.min(s + 2 * px, fim);
    while (s < naoAchou && !ocupado(s)) s += passo;
    if (s >= naoAchou) return naoAchou;
    while (s < fim && ocupado(s)) s += passo;
    return Math.min(s, fim);
  }

  /**
   * B75: escorregar e voltar à reta não a tirou dali (tronco com pedra na
   * ponta, canto entre pedras). Ela segue a parede do obstáculo sempre com ele
   * do mesmo lado, passando ao vizinho no canto, até ver em linha reta o ponto
   * do traço depois dele (`_rodeiaS`) ou um pouco adiante, e vai até lá. Passado
   * `desiste_volta_m` sem vê-lo nem avançar no traço, procura a saída (`_irASaida`).
   */
  _rodear(base: Vec2, passo: number, mundo: Mundo): Vec2 {
    // o primeiro à vista: o logo depois da primeira pedra pode ficar num vão fechado do grupo
    // (no trilho, ou se ele se desvia, a saída achada vai até o fim: trocar por ele no meio era um vaivém)
    if (!((this._trilho || this._sagaz() || this._naVoltaAchada()) && this._saida?.length)) for (let s = this._rodeiaS; s < Math.min(this._rodeiaS + this._contato.rodeia_m * mundo.celulaPx, this.totalRota) || s === this._rodeiaS; s += mundo.celulaPx / 2) {
      const alvo = this._pontoEmRota(s);
      if (distance(mundo.limitarSegmento(base, alvo, SUPERFICIE), alvo) >= 0.01) continue;
      const p = this._sagaz() ? this._porCimaDaLasca(base, alvo, passo, mundo) : distance(alvo, base) > passo ? add(base, mul(normalized(sub(alvo, base)), passo)) : alvo;
      if (!p) continue;
      if (p === alvo) this._acharTraco();
      return p;
    }
    if (this._trilho || this._saida?.length || !this._deslizeC || this._contornoPx > this._contato.desiste_volta_m * mundo.celulaPx) return this._irASaida(base, passo, mundo);
    // em passos curtos: o do quadro, correndo, é maior que o vão estreito por onde ela entrou
    const n = Math.max(1, Math.ceil(passo / PASSO_PAREDE_PX));
    let p = base;
    for (let i = 0; i < n; i++) p = this._seguirParede(p, passo / n, mundo);
    return p;
  }

  /** Ela alcançou o traço depois do obstáculo: o contorno acabou. */
  _acharTraco(): void {
    this._deslizeC = null;
    this._contornoPx = 0;
    this._rodeiaS = -1;
    this._largarSaida();
  }

  _largarSaida(): void {
    this._semAvancoT = 0;
    this._semVolta = null;
    this._saida = null;
    this._foraDaVolta = false;
    this._saidaBarrada = [];
  }

  /**
   * B81: a parede que ela seguiu não leva à saída (o grupo é uma ilha entre
   * outros). Procura uma vez o caminho até o traço depois do obstáculo e anda
   * por ele, rente aos troncos; sem caminho, fica (devolve `base`), e só
   * procura de novo se o traço crescer um bom pedaço.
   */
  _irASaida(base: Vec2, passo: number, mundo: Mundo): Vec2 {
    if (this._saida && !this._saida.length && this.totalRota > this._saidaS + 2 * mundo.celulaPx) this._saida = null;
    this._saida ??= this._procurarSaida(base, mundo);
    const saida = this._saida;
    if (!saida.length) return base;
    const semFolga = this._semFolga;
    this._semFolga = true;
    try {
      // passa por cima de cada ponto: cortar a quina raspava no tronco
      let p = base, falta = passo;
      for (;;) {
        const d = distance(saida[0], p), chega = d <= falta;
        const q = chega ? saida[0] : add(p, mul(normalized(sub(saida[0], p)), falta));
        if (distance(mundo.limitarSegmento(p, q, SUPERFICIE), q) >= 0.01) {
          if (this._foraDaVolta) {
            // (daqui a volta é em cima dos pontos: esta busca é uma só)
            this._foraDaVolta = false;
            this._voltaS = -1;
            this._saida = this._procurarSaida(base, mundo, true);
            return base;
          }
          this._saidaBarrada.push(q);
          break;
        }
        if (!chega) return q;
        p = q;
        falta -= d;
        if (saida.length === 1) {
          this.rotaT = Math.max(this.rotaT, this._saidaS);
          this._acharTraco();
          return p;
        }
        saida.shift();
        // (o resto miúdo passaria sem ser conferido)
        if (falta < 0.01 && this._sagaz()) return p;
      }
      // barrada no meio (o chão entre dois pontos da grade): procura outro caminho, umas poucas vezes
      this._saida = this._saidaBarrada.length < SAIDAS_BARRADAS_MAX ? null : [];
      this._saidaS = this.totalRota;
      return base;
    } finally {
      this._semFolga = semFolga;
    }
  }

  _procurarSaida(base: Vec2, mundo: Mundo, fino = false): Vec2[] {
    const real = this._mundoReal ?? mundo, px = mundo.celulaPx, lim = this.limitesContato(), volta = this._trilho ? VOLTA_MAX_M * px : Infinity;
    // o traço logo depois do obstáculo; se nada dele se alcança (um bolso fechado), o primeiro ponto adiante
    const pontos: { s: number; p: Vec2 }[] = [];
    for (let s = this._rodeiaS; s <= this.totalRota; s += px / 4) pontos.push({ s, p: this._pontoEmRota(s) });
    const ate = this._rodeiaS + this._contato.rodeia_m * px;
    const alvos = pontos.filter((a) => a.s <= ate).map((a) => a.p), depois = pontos.filter((a) => a.s > ate).map((a) => a.p);
    const barreiras = colisoresDe(real).perto(base, base, ALCANCE_SAIDA + 2 * px).flatMap((c) => {
      const raio = this._raioContato(real, c, lim, true);
      // correndo o corpo é mais fino, mas ela pode deixar de correr no meio do caminho
      return raio > 0 ? [{ a: c.a, b: c.b, raio: fino ? raio : Math.max(raio, c.raio + lim.raioCorpo * px) }] : [];
    });
    for (const b of this._saidaBarrada) barreiras.push({ a: b, b, raio: px / 5 });
    const saida = acharSaida(base, alvos, barreiras, (p) => mundo.bloqueio(mundo.celulaDe(p), SUPERFICIE) === '' && !mundo.falesiaEm(p), depois, volta) ?? [];
    if (comprimento([base, ...saida]) > volta) saida.length = 0;
    this._saidaS = this.totalRota;
    if (saida.length) {
      const fim = saida[saida.length - 1];
      // o primeiro ali (a grade arredonda até 1,42 px): o traço que volta por cima de si mesmo não perde a ponta
      this._saidaS = pontos.find((a) => distance(a.p, fim) <= 1.5)?.s ?? this._rodeiaS;
    }
    return saida;
  }

  /** B75: um passo rente ao obstáculo que ela rodeia, ou ao vizinho que fecha o canto. */
  _seguirParede(base: Vec2, passo: number, mundo: Mundo): Vec2 {
    const real = this._mundoReal ?? mundo;
    const semFolga = this._semFolga;
    this._semFolga = true;
    try {
      let c = this._deslizeC as Colisor;
      const vistos = new Set<Colisor>();
      while (!vistos.has(c)) {
        vistos.add(c);
        const ab = sub(c.b, c.a);
        const l2 = dot(ab, ab);
        const q = add(c.a, mul(ab, l2 < 1e-9 ? 0 : clamp(dot(sub(base, c.a), ab) / l2, 0, 1)));
        const n = normalized(sub(base, q));
        const tang = mul(v2(-n.y, n.x), this._deslizeLado);
        // rente: a sobra até o contato (quase sem folga: ela sai pelo mesmo vão justo por onde entrou) puxa de volta à parede
        const sobra = this._raioContato(real, c, this.limitesContato()) + 0.02 - distance(base, q);
        let outro: Colisor | null = null;
        for (const fora of [clamp(sobra / Math.max(passo, 0.01), -1, 1), 0.15, 0.35]) {
          const cand = add(base, mul(normalized(add(tang, mul(n, fora))), passo));
          this._contatoUltimo = null;
          if (distance(mundo.limitarSegmento(base, cand, SUPERFICIE), cand) < 0.01) {
            this._deslizeC = c;
            return cand;
          }
          const bateu = this._contatoUltimo as Colisor | null;
          if (bateu && bateu !== c) outro = bateu;
        }
        if (!outro) break;
        c = outro;
      }
    } finally {
      this._semFolga = semFolga;
    }
    // a água ou a falésia fecha este lado: tenta o outro
    this._deslizeLado = -this._deslizeLado;
    this._contornoPx += passo;
    return base;
  }

  /** O passo pela tangente do colisor `c` (o lado que leva ao alvo); null se não passa. */
  _deslizar(base: Vec2, dir: Vec2, passo: number, alvo: Vec2, c: Colisor, mundo: Mundo, virar = true): Vec2 | null {
    const ab = sub(c.b, c.a);
    const l2 = dot(ab, ab);
    const t = l2 < 1e-9 ? 0 : clamp(dot(sub(base, c.a), ab) / l2, 0, 1);
    const q = add(c.a, mul(ab, t));
    let n = sub(base, q);
    if (length(n) < 1e-6) return null;
    n = normalized(n);
    const dn = dot(dir, n);
    if (dn >= 0) return null;
    const perp = v2(-n.y, n.x);
    // o SENTIDO do giro (horário/anti-horário) fica escolhido enquanto ela
    // encosta (sem isso a tangente vira de um lado para o outro diante do
    // tronco); o mesmo sentido contorna um grupo de troncos inteiro
    if (this._deslizeC === null) {
      const cru = sub(dir, mul(n, dn)), fim = !this._trilho && this._rotaDoTraco && this._temTrilha() && this._soCorrendo(c) ? this._fimNele(c, mundo) : null;
      const volta = fim ?? this._voltaDoTronco(c, base, mundo, alvo);
      this._deslizeLado =
        (volta && Math.sign(dot(perp, sub(volta, base)))) ||
        (length(cru) >= 0.15 ? Math.sign(dot(perp, cru)) || 1 : Math.sign(dot(perp, sub(alvo, base))) || this._desvioLado || 1);
    }
    this._deslizeC = c;
    // no canto entre dois troncos o sentido escolhido não passa: vira uma vez
    for (const lado of virar ? [this._deslizeLado, -this._deslizeLado] : [this._deslizeLado]) {
      const tang = mul(perp, lado);
      // um pouco para fora: o arredondado do tronco não prende o passo
      for (const fora of [0, 0.15, 0.35]) {
        const d = normalized(add(tang, mul(n, fora)));
        const cand = add(base, mul(d, passo));
        const fim = mundo.limitarSegmento(base, cand, SUPERFICIE);
        if (distance(fim, cand) < 0.01) {
          this._deslizeLado = lado;
          return cand;
        }
      }
      // o canto entre o tronco caído e as raízes dele: segue por elas, em vez de voltar pelo tronco todo
      const canto = this._contatoUltimo as Colisor | null, real = this._mundoReal ?? mundo;
      // (o traço que acaba encostado ali não pede a volta)
      const acabaAqui = this._temTrilha() && distance(this._pontoEmRota(this.totalRota), base) < mundo.celulaPx && this._ocupado(this._pontoEmRota(this.totalRota), mundo);
      if (lado === this._deslizeLado && !acabaAqui && canto && canto !== c && (canto.tipo === 'raizes' || c.tipo === 'raizes') && this._troncoDe(canto, real) === this._troncoDe(c, real)) {
        const p = this._seguirParede(base, passo, mundo);
        // rodeia já: o passo reto, livre logo ao lado do canto, a traria de volta a ele
        // (pelo `_contornoPx` cheio, que o ponto novo do dedo não apaga)
        if (p !== base) {
          if (this._temTrilha()) {
            this._rodeiaS = this._depoisDoObstaculo(mundo);
            this._contornoPx = this._contato.rodeia_m * mundo.celulaPx;
          } else this._cantoSemRota = true;
          return p;
        }
        this._deslizeLado = lado;
      }
    }
    return null;
  }

  _largarDesvio(): void {
    this._desvios = 0;
    this._desvioLado = 0;
    this._desvioRef = 0;
    this._desvioInicioS = 0;
    this._desvioAngulo = 0;
  }

  /** O primeiro ponto do traço em reta livre até 2 u adiante, com o traço livre por mais 2 u (ou até onde ela cabe) depois dele. */
  _acharQuina(base: Vec2, mundo: Mundo): boolean {
    const px = mundo.celulaPx, livre = (a: Vec2, b: Vec2): boolean => mundo.caminhoLivre(a, b, SUPERFICIE);
    // O fim que uma pedra cobre não conta: ela vai só até onde o corpo cabe.
    let fim = this.totalRota;
    while (fim > this.rotaT && this._ocupado(this._pontoEmRota(fim), mundo)) fim -= PASSO_TERRENO;
    for (let s = this.rotaT + px / 4; s <= Math.min(this.rotaT + 2 * px, fim); s += PASSO_TERRENO) {
      const p = this._pontoEmRota(s), q = this._pontoEmRota(Math.min(s + px, fim)), r = this._pontoEmRota(Math.min(s + 2 * px, fim));
      if (distance(p, base) < px / 6 || !livre(base, p) || !livre(p, q) || !livre(q, r) || this._ocupado(p, mundo)) continue;
      this._quinaS = s;
      return true;
    }
    return false;
  }

  /**
   * Um passo na reta livre até `alvo`; `null`, não passa. A reta se confere de 4 em 4 px e passa
   * por cima da lasca de falésia mais fina que isso, em que o passo miúdo pararia:
   * aí ele cresce o bastante para passá-la.
   */
  private _porCimaDaLasca(base: Vec2, alvo: Vec2, passo: number, mundo: Mundo): Vec2 | null {
    const l = distance(alvo, base), rumo = normalized(sub(alvo, base));
    for (let d = passo; d <= Math.max(passo, 2 * PASSO_TERRENO); d++) {
      const p = d >= l ? alvo : add(base, mul(rumo, d));
      if (mundo.caminhoLivre(base, p, SUPERFICIE)) return p;
    }
    return null;
  }

  /** Um passo na reta até o ponto da quina. Chegando, o avanço no traço passa para lá. */
  _irAQuina(base: Vec2, passo: number, mundo: Mundo): Vec2 {
    const alvo = this._pontoEmRota(this._quinaS), p = this._porCimaDaLasca(base, alvo, passo, mundo);
    if (p === alvo) this.rotaT = Math.max(this.rotaT, this._quinaS);
    if (!p || p === alvo) this._quinaS = -1;
    if (p === alvo) this._largarDesvio();
    return p ?? base;
  }

  /**
   * O LEQUE de desvios (v0.6/v0.11.1): mantém o LADO escolhido (histerese) e
   * troca de lado se aquele não passar. Devolve `base` se nada passar.
   */
  _desvioLeque(base: Vec2, dir: Vec2, passo: number, alvo: Vec2, mundo: Mundo, renovar = true): Vec2 {
    if (this._desvios >= (this.rotaCfg.desvios_max ?? 80)) return base;
    // TEIMOSIA (v0.11.2): contorno que rodeia sem a rota andar PARA na fronteira
    if (
      this._desvios >= (this.rotaCfg.desvio_teimoso_apos ?? 36) &&
      this.rotaT - this._desvioInicioS < (this.rotaCfg.desvio_teimoso_px ?? 6)
    ) {
      return base;
    }
    const angulos = this.rotaCfg.desvio_angulos ?? [
      20, -20, 40, -40, 60, -60, 80, -80, 100, -100, 120, -120,
    ];
    // primeiro o ÂNGULO do quadro anterior: o contorno vira uma linha estável
    const tentativas: number[][] = [];
    if (Math.abs(this._desvioAngulo) > 0.01) tentativas.push([this._desvioAngulo]);
    if (this._desvioLado !== 0) {
      const mesmo = angulos.filter((a) => signf(a) === this._desvioLado);
      if (mesmo.length) tentativas.push(mesmo);
    }
    // No trilho, o lado que não passa é fim de linha: virar para o outro, sem um fim à vista, era um vaivém.
    if (!this._trilho || this._desvioLado === 0) tentativas.push(angulos);
    let melhor = base;
    let melhorD = Infinity;
    let escolhido = 0;
    for (const lista of tentativas) {
      for (const a of lista) {
        const candIdeal = add(base, mul(rotated(dir, degToRad(a)), passo));
        const cand = mundo.limitarSegmento(base, candIdeal, SUPERFICIE);
        if (distance(cand, candIdeal) > 0.01) continue;
        const d = distance(cand, alvo);
        if (d < melhorD) {
          melhor = cand;
          melhorD = d;
          escolhido = a;
        }
      }
      if (melhor !== base) break;
    }
    if (melhor === base) return base;
    if (this._desvios === 0) this._desvioInicioS = this.rotaT;
    this._desvioLado = signf(escolhido);
    this._desvioAngulo = escolhido;
    if (renovar) this._desvioRef = this.rotaT;
    this._desvios += 1;
    return melhor;
  }

  /**
   * A primeira célula DIFERENTE da atual que o passo encontraria e que está
   * bloqueada: devolve {tipo, celula}. Decide entre contornar e parar.
   */
  _primeiroBloqueio(base: Vec2, ideal: Vec2, mundo: Mundo): Bloqueio {
    const dist = distance(base, ideal);
    if (dist < 0.01) return {};
    const passos = Math.max(1, Math.ceil(dist));
    const c0 = mundo.celulaDe(base);
    let anterior = base;
    for (let i = 1; i <= passos; i++) {
      const p = lerp(base, ideal, i / passos);
      const c = mundo.celulaDe(p);
      // Falésia do relevo (T3): a mesma do `Mundo.limitarSegmento`, mas aqui
      // dentro da própria célula também (a encosta não respeita a grade).
      if (mundo.passoIngreme(anterior, p, SUPERFICIE)) {
        const b = mundo.bloqueio(c, SUPERFICIE);
        return { tipo: b === 'objeto' ? 'objeto' : 'terreno', celula: c };
      }
      anterior = p;
      if (c.x === c0.x && c.y === c0.y) continue;
      const b = mundo.bloqueio(c, SUPERFICIE);
      if (b !== '') return { tipo: b, celula: c };
      if (!mundo.podeAndar(c0, c, SUPERFICIE)) return { tipo: 'terreno', celula: c };
      // mesma regra da DIAGONAL do `Mundo.limitarSegmento`
      if (c.x !== c0.x && c.y !== c0.y) {
        const h: Vec2i = { x: c.x, y: c0.y };
        const v: Vec2i = { x: c0.x, y: c.y };
        if (!(mundo.podeAndar(c0, h, SUPERFICIE) || mundo.podeAndar(c0, v, SUPERFICIE))) {
          const bh = mundo.bloqueio(h, SUPERFICIE);
          const bv = mundo.bloqueio(v, SUPERFICIE);
          const tipo = bh === 'objeto' || bv === 'objeto' ? 'objeto' : 'terreno';
          return { tipo, celula: bh !== '' ? h : v };
        }
      }
    }
    return {};
  }

  /**
   * Fim da rota: o GOLPE FINAL (se o fim caiu em cima de um adversário) ou a
   * INÉRCIA (v0.11.1), com o sentido e a velocidade do FIM calculados ANTES de
   * limpar a rota.
   */
  _terminarRota(alvos: readonly Alvo[]): Vec2 {
    const fim = this.rota.length
      ? { ...this.rota[this.rota.length - 1] }
      : { ...this.pos };
    // a rota pode acabar DURANTE o desenho (traço ao vivo): marca aqui também
    if (this.miraFinalId === '' && this.rota.length) this._marcarAlvoNoFim(alvos, fim);
    const mirado = this.miraFinalId !== '';
    let dir = this._tangenteEmRota(this.totalRota);
    if (length(dir) < 0.01) dir = this.olhar;
    const fator = this._fatorSprint();
    // a INÉRCIA sai com a velocidade de CHEGADA
    const v0 = Math.min(this.velocidadeBase() * this._fatorEmbalo() * fator * this._fatorRampa(), this._voo.freada * (this._mundoReal?.celulaPx ?? 32));
    let freio = Math.max(this.rotaCfg.freio_extra_px ?? 16, 0);
    if (fator > 1) freio *= Math.max(this.rotaCfg.freio_sprint_x ?? 1.6, 1);
    this.rota = [];
    this._arcosRota = [];
    this.rotaT = 0;
    this.totalRota = 0;
    this._barrado = false;
    this._largarDesvio();
    this._sprint = false;
    this.marcas = [];
    this._encerrarTraco();
    this.eventos.push('rota:fim');
    if (mirado) this._iniciarFinal(alvos);
    else this._iniciarInercia(dir, v0, freio, fator > 1);
    return this.pos;
  }

  /** O traço acaba em cima do obstáculo em que ela escorrega, e deste passo em diante ela só se afasta do fim. */
  _passouDoFimCoberto(base: Vec2, novo: Vec2, mundo: Mundo): boolean {
    const c = this._deslizeC;
    // só na rota do traço do jogador
    if (!c || !this._rotaDoTraco || this.noAr() || this.totalRota - this.rotaT > mundo.celulaPx) return false;
    const fim = this.rota[this.rota.length - 1];
    return distanciaAoEixo(fim, c) < this._raioContato(mundo, c, this.limitesContato()) && distance(novo, fim) > distance(base, fim);
  }

  /** INÉRCIA (v0.11.1): um "passo extra" fora da rota, desacelerando. */
  _iniciarInercia(dir: Vec2, v0: number, distancia: number, correndo = false): void {
    this._inerciaT = 0;
    const { inercia, curva } = medidasDe(this.animal), pesa = inercia && !this.voando() ? this._mundoReal : null;
    if (pesa) {
      // Ele segue no rumo e na velocidade em que ia, e para antes da água funda e da beira do tronco-ponte.
      const px = pesa.celulaPx;
      v0 = this._vel;
      if (length(this._dirSuave) > 0.01) dir = this._dirSuave;
      // no fim do caminho, do qual quase não passa, o freio é mais forte
      distancia = Math.min(distancia, paraEm(inercia!, v0 / px) * px);
      if (this._naPonte) distancia = Math.min(distancia, (this.rotaCfg.freio_extra_px ?? 16) * 0.5);
      if (!pesa.sustentadoEm(this.pos)) for (let d = PASSO_TERRENO; d <= distancia; d += PASSO_TERRENO) if (pesa.sustentadoEm(add(this.pos, mul(normalized(dir), d)))) distancia = Math.max(0, d - px * ANTES_DA_AGUA_M);
    }
    if (distancia <= 0.01 || v0 <= 1 || this.voando()) return;
    let d = dir;
    if (length(d) < 0.01) d = this.olhar;
    if (length(d) < 0.01) return;
    this._inerciaCorrendo = correndo;
    if (correndo && this._mc && medidasDe(this.animal).desvia) {
      // No meio de uma volta o embalo segue por ela; e acaba antes do que está na frente.
      if (this.desvio.trilha.length && length(this._dirSuave) > 0.01) d = this._dirSuave;
      const { m } = this._mc, vai = distancia + ANTES_DO_FIM_M * m.celulaPx;
      distancia = Math.min(distancia, distance(m.limitarSegmento(this.pos, add(this.pos, mul(normalized(d), vai)), SUPERFICIE), this.pos) - ANTES_DO_FIM_M * m.celulaPx);
      if (distancia <= 0.5) return;
    }
    this._inerciaDir = normalized(d);
    this._dirSuave = this._inerciaDir;
    if (!curva) this._olharSuave = this._inerciaDir;
    this._inerciaV0 = v0;
    this._inerciaDur = Math.max((2 * distancia) / v0, 0.05);
    this._inerciaT = this._inerciaDur;
  }

  /** Anda o pedaço de inércia (desacelerando) e para. */
  _avancarInercia(dt: number, mundo: Mundo): void {
    const u = clamp(1 - this._inerciaT / Math.max(this._inerciaDur, 0.0001), 0, 1);
    const velocidadeAgora = this._inerciaV0 * (1 - u);
    const passo = velocidadeAgora * dt;
    this._inerciaT = Math.max(this._inerciaT - dt, 0);
    if (passo <= 0.001) return;
    const ideal = add(this.pos, mul(this._inerciaDir, passo));
    let novo = ideal;
    if (this.noAr()) {
      if (!mundo.dentro(mundo.celulaDe(ideal))) novo = this.pos;
    } else {
      // A chegada de uma corrida é corrida: sem a folga da árvore, e o tronco esbarra.
      this._contatoUltimo = null;
      this._semFolga = this._inerciaPasso = this._inerciaCorrendo;
      novo = mundo.limitarSegmento(this.pos, ideal, SUPERFICIE);
      this._semFolga = this._inerciaPasso = false;
      this._tocado = this._contatoUltimo;
      if (this._checarEsbarrao({ ...this.pos }, this._inerciaCorrendo)) {
        this.cancelarRota();
        return;
      }
    }
    const { pos } = this;
    if (distance(novo, pos) < 0.001 || (!this._inerciaCorrendo && !this.noAr() && this._baixoNaBeira(novo, mundo, (c) => distanciaAoEixo(novo, c) < distanciaAoEixo(pos, c)))) {
      this._inerciaT = 0;
      return;
    }
    const real = sub(novo, this.pos), { curva } = medidasDe(this.animal);
    this.olhar = curva ? segueACabeca(curva, this.olhar, real, length(real) / mundo.celulaPx, dt) : normalized(real);
    if (curva) this._olharSuave = this.olhar;
    this.pos = novo;
  }

  /** Ela está em cima de um tronco-ponte ou de uma travessia, ou a direção a leva a um? */
  emTravessia(): boolean {
    return this._naPonte !== null || !!this._trilho?.preso;
  }

  /**
   * Um passo da marcha LIVRE (o joystick): a velocidade e a direção são as do dedo, e ela as anda como se anda um
   * caminho, pelo trilho. Não há contorno, pulo nem ponte escritos aqui: são os de `_avancarRota`.
   */
  _avancarGuiada(dt: number, mundo: Mundo, alvos: readonly Alvo[]): void {
    const chao = this._fatorTerreno() * this._encostaF, pedida = this.velocidade * this._quantoPede();
    if (!this.trote) {
      this._velLivre += (pedida * chao - this._velLivre) * (1 - Math.exp(-dt / LIVRE_AMACIA_S));
      this._depressa = this._velLivre > this.velocidadeCaminhada * (this._depressa ? DEPRESSA_FICA : DEPRESSA_X);
      this._rampaT = this._rampaS();
    }
    this._marchaGuiada = this.trote ? pedida : this._velLivre / Math.max(chao, 1e-6);
    if (this._assentarTrilho(dt, mundo)) this.pos = this._avancarRota(dt, mundo, alvos);
    this._marchaGuiada = 0;
  }

  /** `segue`: é o mesmo trilho, e a conta do avanço e do contorno continua. */
  _porTrilho(pontos: Vec2[], segue = false): void {
    this.rota = pontos;
    this._arcosRota = arcosPontos(pontos);
    this.totalRota = comprimento(pontos);
    if (segue) return;
    this.rotaT = this._contornoS = this._contornoPx = 0;
    this._rodeiaS = this._quinaS = -1;
  }

  _largarTrilho(): void {
    if (!this._trilho) return;
    this._trilho = null;
    this._porTrilho([]);
  }

  /**
   * Refaz o trilho para este passo. Livre, ele sai dela; contornando, a acompanha de lado, sem perder a conta do quanto ela
   * avançou no rumo (`rotaT`): é essa conta que a faz parar onde não há passagem. Devolve `false` se ela espera parada.
   */
  _assentarTrilho(dt: number, mundo: Mundo): boolean {
    const u = this._direta, t = this._trilho!, base = { ...this.pos }, px = mundo.celulaPx, longe = TRILHO_M * px;
    if (!this._temTrilha() || dot(u, t.rumo) < VIRA) {
      t.rumo = u;
      t.preso = false;
      t.falta = 0;
      this._largarDesvio();
      this._largarSaida();
      this._deslizeC = null;
      this._contornoPos = base;
      this._rotaDoTraco = true;
      this._porTrilho(reto(base, u, 0, longe));
    }
    if (this.noAr()) return true;
    const ponte = this._naPonte;
    if (ponte) {
      const k = ponte.passos ? this._apoioPedra : 0, por = pelaPonte(ponte, k, base, u, px, t.deLado === 0);
      t.deLado = por ? 0 : t.deLado + dt;
      // O dedo que passa de lado não a joga na água; o que fica, sim.
      if (!por && t.deLado < DE_LADO_S && !(ponte.passos && eMargem(ponte, k))) {
        this._barrado = true;
        this._virarPara(u, dt);
        return false;
      }
      t.preso = t.subiu = true;
      // de volta por onde veio: a curva da virada não cabe em cima dela
      if (por && dot(this._dirSuave, sub(por[1], base)) < 0) this._dirSuave = normalized(sub(por[1], base));
      this._porTrilho(por ?? reto(base, u, 0, longe));
      return true;
    }
    t.deLado = 0;
    if (t.preso) {
      const perdeu = (this._barrado && !this._deslizeC) || this._saida?.length === 0;
      if (!t.subiu && !perdeu && this.totalRota - this.rotaT > 2 * px) return true;
      t.preso = false;
      t.falta = 0;
      this._largarSaida();
      this._porTrilho(reto(base, u, 0, longe));
    }
    if (this._rodeiaS >= 0) return true;
    const contorna = this._deslizeC !== null || this._desvios > 0;
    const s = dot(sub(base, this.rota[0]), normalized(sub(this.rota[1], this.rota[0])));
    // No arco do pesado a linha sai sempre dele: senão ele voltaria a ela, e não ao rumo do dedo.
    const segue = contorna || (s < this.rotaT - 1 && !medidasDe(this.animal).curva);
    if (!segue) t.rumo = u;
    this._porTrilho(reto(base, u, segue ? s : 0, longe), segue);
    t.falta -= this._vel * dt;
    if (contorna || t.falta > 0) return true;
    t.falta = PROCURA_M * px;
    const por = this._atrair(reto(base, u, 0, longe), this._mundoReal ?? mundo, true);
    if (!this._atraiCortes.length) return true;
    t.preso = true;
    t.subiu = false;
    this._porTrilho(por);
    return true;
  }

  /**
   * Um passo da DIREÇÃO DIRETA das teclas: a velocidade é a da marcha da rota
   * (mesmos fatores, mesma ordem), a direção é
   * filtrada pelo mesmo giro e o passo passa pela mesma colisão do mundo. Barrado de frente, ESCORREGA ao
   * longo da parede (o maior dos dois eixos que andar); no ar ignora o chão
   * como o pulo da rota. Não há contorno nem pulo automáticos: o pulo é o Espaço.
   */
  _avancarDireta(dt: number, mundo: Mundo): void {
    const base = { ...this.pos };
    this._rampaT = Math.min(this._rampaT + dt, this._rampaS());
    const fatorSprint = this._fatorSprint();
    let fatorAr = 1;
    if (this.noAr() && fatorSprint > 1.001) {
      fatorAr = Math.max(this.defs.pular?.sprint_fator ?? 1.0, 1);
    }
    const fatorChao = this._fatorTerreno() * this._fatorEncosta(mundo, dt);
    const para = add(base, mul(this._direta, TRILHO_M * mundo.celulaPx));
    let passo = dt * (this.naEncostaPulando() ? this._puloAutoVel : this._comPeso(this._velNoVoo(dt, this.velocidade * this._quantoPede() * fatorChao * this._fatorEmbalo() * fatorSprint * fatorAr * this._fatorRampa(), mundo), faltaVirar(this._dirSuave, base, para), Infinity, dt, mundo.celulaPx));
    const arco = this._arco(mundo, base, para, passo / Math.max(dt, 1e-6), false), { ritmo: suavidade, maximo: giroMax } = this._giro(arco.graus);
    const desvia = this.voando() ? null : this._desviar(mundo, passo / Math.max(dt, 1e-6), Infinity, (p) => ({ mira: add(p, mul(this._direta, mundo.celulaPx)), ao: this._direta }), false, this._direta);
    if (desvia) passo *= desvia.freio;
    this._passoQuis = passo;
    this._dirSuave = this.voando() ? this._virarNoVoo(this._desvioNoVoo(this._direta, mundo), Infinity, dt, mundo) : this._suavizarDirecao(this._dirSuave, desvia ? sub(desvia.mira, base) : arco.para ?? this._direta, dt, suavidade * (desvia ? SEGUE_A_TRILHA : 1), giroMax);
    if (this._tentarPuloEncosta(mundo, base, this._dirSuave, dt)) {
      this.pos = this._voarPulo(dt, mundo);
      return;
    }
    this._contatoUltimo = null;
    let novo = this._passoDireto(base, this._dirSuave, passo, mundo);
    // Correndo no teclado ela também esbarra (balança e solta fruto), mas
    // não para: escorrega, como em qualquer parede.
    this._tocado = this._contatoUltimo;
    this._checarEsbarrao(base);
    if (distance(novo, base) < passo * 0.5) {
      // ESCORREGAR: tenta as duas componentes da direção (parede de lado)
      let melhor = novo;
      for (const eixo of [v2(this._dirSuave.x, 0), v2(0, this._dirSuave.y)]) {
        const l = length(eixo);
        if (l < 0.2) continue;
        const q = this._passoDireto(base, normalized(eixo), passo * l, mundo);
        if (distance(q, base) > distance(melhor, base)) melhor = q;
      }
      novo = melhor;
    }
    if (desvia?.freio === 0 || distance(novo, base) < Math.min(0.001, passo * 0.01)) {
      this._barrado = true;
      return;
    }
    this._barrado = false;
    this._olharSuave = this._acompanhar(sub(novo, base), dt, suavidade * (desvia ? OLHA_NA_CURVA : 1), giroMax, mundo.celulaPx);
    this.olhar = this._olharSuave;
    this.pos = novo;
  }

  /** Passo reto sem contorno: no ar só o limite do mapa; no chão, a colisão. */
  _passoDireto(base: Vec2, dir: Vec2, passo: number, mundo: Mundo): Vec2 {
    const ideal = add(base, mul(dir, passo));
    if (this.noAr()) return mundo.dentro(mundo.celulaDe(ideal)) ? ideal : base;
    if (mundo.bloqueio(mundo.celulaDe(base), SUPERFICIE) === 'terreno') return base;
    return mundo.limitarSegmento(base, ideal, SUPERFICIE);
  }

  /** O alcance de um golpe físico no alvo `a`. */
  _alcanceFinal(a: Alvo): number {
    return (this.defs.ataque?.alcance ?? 40) + a.raio + 10;
  }

  /** O caminho acabou com alvo marcado: bate se já alcança; senão persegue. */
  _iniciarFinal(alvos: readonly Alvo[]): void {
    const a = porId(alvos, this.miraFinalId);
    if (!a) {
      this.miraFinalId = '';
      this.eventos.push('mira_final:perde');
      return;
    }
    if (distance(this.pos, a.pos) <= this._alcanceFinal(a)) {
      this._golpeFinal(alvos);
      return;
    }
    this._perseguindo = true;
    this._perseguirT = Math.max(this._embalo.perseguir_s ?? 3.0, 0.3);
    this._iniciarEmbalo(this._embalo.curto_s ?? 0.25, this._embalo.curto_fator ?? 1.7);
  }

  /** PERSEGUIÇÃO FINAL (v0.10): vai ATRÁS do alvo marcado a pé. */
  _perseguir(dt: number, mundo: Mundo, alvos: readonly Alvo[]): void {
    this._perseguirT -= dt;
    const a = porId(alvos, this.miraFinalId);
    if (!a || this._perseguirT <= 0) {
      this._perseguindo = false;
      this.miraFinalId = '';
      this.eventos.push('mira_final:perde');
      return;
    }
    const alvo = a.pos;
    if (distance(this.pos, alvo) <= this._alcanceFinal(a)) {
      this._golpeFinal(alvos);
      return;
    }
    let dir = sub(alvo, this.pos);
    if (length(dir) < 0.01) {
      this._golpeFinal(alvos);
      return;
    }
    dir = normalized(dir);
    const passo = this.velocidadeBase() * this._fatorEmbalo() * dt;
    const novo = this._passoComDesvio(this.pos, dir, passo, alvo, mundo);
    if (distance(novo, this.pos) < 0.001) {
      this._barrado = true;
      return;
    }
    this._barrado = false;
    this._virarPara(sub(novo, this.pos), dt);
    this.pos = novo;
  }

  /** Vira o olhar para `dir` no ritmo do giro da rota (sem rota: a perseguição). */
  _virarPara(dir: Vec2, dt: number): void {
    const { ritmo, maximo } = this._giro(medidasDe(this.animal).curva?.parado_graus_s);
    this.olhar = this._suavizarDirecao(this.olhar, dir, dt, ritmo, maximo);
  }

  /** Sem comando, ela fica onde está. */
  _ficar(): void {
    this.trote = false;
    if (this._naPonte?.passos && eMargem(this._naPonte, this._apoioPedra)) this._naPonte = null;
  }

  _atualizarPulo(dt: number, mundo?: Mundo, alvos: readonly Alvo[] = []): void {
    this._puloFilaT = Math.max(this._puloFilaT - dt, 0);
    if (this._puloT <= 0) {
      this.z = this._voo.acima * (mundo?.celulaPx ?? 32);
      return;
    }
    // o resto do arredondamento não vale um quadro parada no ar
    this._puloT = this._puloT - dt > 1e-6 ? this._puloT - dt : 0;
    const u = 1 - this._puloT / Math.max(this._puloDur, 0.001);
    this.z = Math.sin(Math.PI * u) * this._puloAltura;
    // E2b: o bote voa sozinho pela reta de-até (a rota espera o pouso)
    if (this._bote && mundo) this._voarBote(mundo);
    if (this._puloT <= 0) {
      this.z = 0;
      // o último passo do pulo automático, se o quadro veio mais longo que os do voo
      if (this._puloAte && distance(this.pos, this._puloAte) <= this._puloAutoVel * dt) this.pos = { ...this._puloAte };
      this._puloAte = null;
      if (mundo) this._validarPouso(mundo);
      if (this._bote && mundo) this._pousarBote(mundo, alvos);
      this._bote = false;
      this._recargas['pular'] = this.defs.pular?.recarga ?? 0.08;
      if (this._puloPedido) this._recargas['pedido'] = medidasDe(this.animal).pulo?.pausa_s ?? this.defs.pular?.pausa_s ?? 0;
      this._puloPedido = false;
      this.eventos.push('pulo:off');
      // o pulo PEDIDO durante o automático sai NESTE quadro
      if (this._puloFilaT > 0) {
        this._puloFilaT = 0;
        if (this._temEmbaloDePular()) this._iniciarPulo(true);
      }
    }
  }

  /**
   * B1: o pouso — do pulo manual, do automático ou da inércia no ar — segue
   * a regra do relevo (`Mundo.pousoValido`): até `puloSobe` acima da
   * decolagem, nunca na falésia (nem fundo demais, na MONTANHA: `desceDemais`). Fora dela, recua pela linha do salto até o
   * pouso válido mais longe (`Mundo.pouso`), ou volta à decolagem. Sem relevo
   * (mapas de teste antigos), nada muda.
   */
  _validarPouso(mundo: Mundo): void {
    if (!mundo.relevo || this.saltoDePedra() || this._pedraSob(this.pos)) return;
    const de = this._puloDecolagem;
    if (!mundo.falesiaEm(this.pos) && !mundo.sobeDemais(de, this.pos) && !mundo.desceDemais(de, this.pos)) return;
    this.pos = mundo.pouso(de, this.pos, distance(de, this.pos), SUPERFICIE);
    this._inerciaT = 0;
  }

  _atualizarAtaque(dt: number): void {
    if (this.ataque === '') return;
    this.ataqueT += dt;
    const f = fasesDe(this.acaoDef(this.ataque), [0.1, 0.15, 0.2]);
    const total = f[0] + f[1] + f[2];
    if (this.ataqueT >= total) {
      const nome = this.ataque;
      this.ataque = '';
      this.ataqueT = 0;
      this._recargas[nome] = this.acaoDef(nome).recarga ?? 0.15;
      this.eventos.push('golpe:fim');
    }
  }

  /** O `defs.has(nome)` do Godot (sem herdar chaves do protótipo). */
  private _temDef(nome: string): boolean {
    return Object.prototype.hasOwnProperty.call(this.defs, nome);
  }

  /** Definição de uma ação/golpe nomeada (vazia quando não existe no JSON). */
  private acaoDef(nome: string): AcaoDef {
    const d = this.defs[nome];
    return d && typeof d === 'object' ? (d as AcaoDef) : {};
  }
}
