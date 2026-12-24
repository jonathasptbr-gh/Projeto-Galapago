/**
 * MICROFAUNA (E3d do esqueleto, conceito "Comida mínima e microfauna",
 * operador 2026-12-17). Regra pura, sem DOM, `three` nem `Math.random`: a
 * população em volta da criatura, a fuga, a volta quando é seguro e o que ela
 * come. Posições em coordenada de MUNDO (m). Desenho em `microfauna_view.ts`;
 * números em `dados/microfauna.json`.
 *
 * - **Cenário, não NPC:** cada bicho tem um lugar (casa), um refúgio e três
 *   estados — livre, fugindo, escondido. Nada de rota, fome ou memória.
 * - **Comidos ao passar:** a nuvem de insetos e a cigarra somem quando ela
 *   passa por cima (andando ou correndo), se a dieta come e ela não está
 *   saciada.
 * - **Fogem:** rato (para o buraco, visível), pássaro (voa alto), sapo (para
 *   o junco da água) e, na água, peixe (até onde manda o temperamento
 *   dele, num feixe de juncos, entre pedras ou no fundo do lago: `fuga_peixe.ts`). Só o **bote** (com mira automática) ou a **corrida**
 *   (sprint) os pegam; a caminhada não. Nadando ela não pega nada.
 * - **Voltam quando é seguro:** escondido, volta depois de `seguro_s` s com
 *   ela a mais de `longe_m` m, ou parada escondida (arbusto, capim alto,
 *   junco), sem movimento brusco (corrida ou bote).
 * - **População que nunca zera:** células de `celula_m` num anel de `raio_m`;
 *   cada célula tem no máximo um sorteio (um bicho, uma nuvem ou um cardume),
 *   pela regra do lugar (bioma, água), da hora e da estação. O comido volta
 *   depois de `volta_dias` dia de jogo.
 */

import { VISTA_LARGA, tetoNaVista } from './vista_larga';
import microJson from '../../../dados/microfauna.json';
import { hash2 } from './mapa/ruido';
import { clamp01, smoothstep } from './rng';
import {
  DEFS_REACAO, FogoPerto, SEM_VENTO, empurrarDeriva, fugaDoAbalo, novaDeriva, passoDaDeriva, raioDoAbalo, type Abalo, type Deriva, type VentoMicro,
} from './abalo';
import { MOLHADO, desenhoDaAgua } from './agua_editada';
import { aguaVizinha, alcancada, cortaACaminho, disparar, escolherFuga, mapaDeFuga, mapearFuga, rotaPelaAgua, temperamentoDoPeixe, trechoMolhado, type DefsFuga, type Esconderijo, type MapaDeFuga, type PedraNaAgua } from './fuga_peixe';
import { PresencaClima, abrigadoNoClima, limiarDoBicho, type Condicoes } from './clima_fauna';

export type EspecieMicro = 'insetos' | 'cigarra' | 'rato' | 'passaro' | 'sapo' | 'peixe';
export const ESPECIES_MICRO: readonly EspecieMicro[] = ['insetos', 'cigarra', 'rato', 'passaro', 'sapo', 'peixe'];
/** R6: `tronco` — a casca do tronco caído antigo (larvas e insetos). */
export type Habitat = 'campo' | 'mata' | 'pedra' | 'beira' | 'raso' | 'tronco';
export type Captura = 'passar' | 'caca' | 'agua';

export interface DefEspecie {
  captura: Captura;
  habitat: Habitat[];
  densidade: number;
  /** [primavera, verão, outono, inverno]. */
  estacao: [number, number, number, number];
  noite: number;
  susto_m: number;
  fuga_ms: number;
  refugio_m: number;
  cardume?: [number, number];
  /** R18: a fração (0–1) que pousa no alto de uma copa perto da célula (o pássaro). */
  copa?: number;
}

export interface DefsMicro {
  especies: Record<EspecieMicro, DefEspecie>;
  populacao: {
    celula_m: number; raio_m: number; max: number; volta_dias: number; raso_max: number; raso_borda_m: number; beira_m: number; refaz_s: number;
    /** B51c: o teto de células novas lidas do mundo por quadro (a abertura reparte o anel). */
    celulas_por_quadro?: number;
    /** B56: o teto de leituras do mundo por quadro (a busca do lugar do sapo e do peixe para no meio e segue no próximo). */
    leituras_por_quadro?: number;
    /** Até onde (m) dela um bicho pode estar na tela: dali para dentro ninguém surge nem some de uma vez. */
    vista_m: number;
    /** Na virada do dia, cada célula troca de bicho no seu tempo, em até isto (s). */
    virada_s: number;
  };
  captura: { raio_passar_m: number; raio_corrida_m: number; raio_bote_m: number; mira_cone_graus: number; alcance_corpo_m: number };
  volta: {
    longe_m: number; seguro_s: number;
    /** R18c: as espécies que voltam devagar e aos poucos (`dados/microfauna.json`, `_leia_lenta`). */
    lenta: { especies: EspecieMicro[]; seguro_s: number; confia_s: number; perto_x: number; passo_m: [number, number]; pausa_s: [number, number]; anda_ms: number };
  };
  /** R18c: o pássaro — o voo em arco, a volta aos poucos e o chão (`_leia_ave`). */
  ave: {
    altura_m: [number, number, number]; volta_ms: number; confia_s: number; passo_voo_m: [number, number]; pausa_s: [number, number];
    bica_s: [number, number]; p_bica: number; saltito_m: [number, number]; p_saltito: number; parado_s: [number, number];
    caminhada: [number, number]; passo_m: [number, number]; salto_s: number; salto_asa_s: number; raio_m: number;
    abrigo_copa_m: number;
  };
  desenho: { perto_m: number; ponto_m: number };
  /** B51d: o peixe no rio e o esconderijo na beira (`_leia_peixe_rio`). */
  peixe_rio: PeixeRio;
}

/** B51d: os números do peixe no rio e do esconderijo (`dados/microfauna.json`). */
export interface PeixeRio extends DefsFuga {
  /** No rio, o raso conta a partir de `borda_m` para dentro da lâmina (o rio é estreito; no lago vale `raso_borda_m`). */
  borda_m: number;
  /** A corrente forte (m/s): dali para cima ele fica parado no lugar, de frente para ela. */
  forte_ms: number;
  /** A grade de pontos (n × n) em que a célula da beira procura o rio. */
  amostras: number;
  /** O cardume na corrente forte: um atrás do outro, a este passo (m) ao longo dela. */
  fila_m: number;
  /** R25: a velocidade (m/s) da volta, sem pressa, do feixe para casa. */
  volta_ms: number;
}

/** B51d: a que distância dela (m) o peixe já conhece a água em volta (os juncos), antes do susto (`susto_m` 3). */
const ANTECIPA_ESCONDERIJO_M = 16;
/** R25: quantas leituras por quadro o mapa da fuga gasta (do que o anel deixou), e a folga no quadro do susto se ele ainda não acabou. */
const LEITURAS_DA_FUGA = 60, LEITURAS_NO_SUSTO = 12;
/** R25: entre um desvio e outro do peixe que ela cerca (s). */
const DESVIA_S = 0.4;
/** Quantos desvios seguidos ele tenta antes de disparar por um lado, por quanto tempo (s) não muda de ideia nisso, e com quanto (s) sem desvio a conta recomeça. */
const DESVIOS_SEGUIDOS = 2, DISPARA_S = 1, SOSSEGO_S = 2;
/** R25: quantos mapas de fuga ficam guardados (mais que os peixes do anel), e quantos peixes vão embora por rodada. */
const MAPAS_DE_FUGA = 96, PEIXES_QUE_VAO = 4;

/** B51d: os números do peixe no rio. */
export function defsPeixeRio(defs: DefsMicro = DEFS_MICRO): PeixeRio {
  return defs.peixe_rio;
}

/** B51d: a corrente num ponto do rio: a direção (unitária, para onde a água vai) e a velocidade (m/s). */
export interface CorrenteMicro { x: number; z: number; v: number }

export const DEFS_MICRO: Readonly<DefsMicro> = microJson as unknown as DefsMicro;

/** As consultas do mundo (m, mundo). */
export interface MundoMicro {
  /** Profundidade da água no ponto (0 no seco). */
  prof(x: number, z: number): number;
  /**
   * DO1: o mundo a até `raio` m do ponto já dá para ler sem conta cara? `false` enquanto os rios
   * dali ainda vêm do Worker: o anel novo espera, e os bichos de antes seguem. Sem ele, dá.
   */
  entorno?(x: number, z: number, raio: number): boolean;
  /**
   * B51: a distância (m) para dentro da lâmina de água VISÍVEL (negativa fora,
   * `-Infinity` longe de toda água fixa). A grade de 1 m de `prof` molha
   * também a faixa da margem coberta pelo capim; sem esta consulta vale `prof`.
   */
  borda?(x: number, z: number): number;
  /** Rótulo do bioma (margem, montanha, floresta, planicie, pantano, oceano). */
  bioma(x: number, z: number): string;
  /** O pé de junco com água mais perto até `raio` m (a faixa do B40), ou `null`. */
  junco(x: number, z: number, raio: number): { x: number; z: number } | null;
  /** O ponto é água de lago (não de rio nem de poça)? */
  lago?(x: number, z: number): boolean;
  /** As pedras que barram a até `raio` m do ponto. */
  pedras?(x: number, z: number, raio: number): PedraNaAgua[];
  /** R6: o ponto está na casca de um tronco caído antigo (`sim/caidas.troncoAntigoEm`)? */
  troncoAntigo?(x: number, z: number): boolean;
  /** R18: o ponto é esconderijo (a consulta única de esconder-se: copa, caída, moita, junco)? */
  abrigo?(x: number, z: number): boolean;
  /** Na montanha do mapa, o ponto é chão coberto (a serra), com a vida do campo, e não pedra nua? */
  coberta?(x: number, z: number): boolean;
  /** LC5: na mata, o ponto é relva de clareira, com a vida do campo? */
  relva?(x: number, z: number): boolean;
  /** R18: a célula do ponto está em chamas? */
  queimando?(x: number, z: number): boolean;
  /** R18: a copa mais perto até `raio` m: o centro e a altura (m, mundo) onde a copa começa; ou `null`. */
  copa?(x: number, z: number, raio: number): { x: number; z: number; raio: number; topo: number } | null;
  /**
   * B51b: a margem ABERTA no ponto (0–1): 0 sob o tapete de grama; no chão
   * onde a grama não nasce (L17), 0,5 no cascalho e até 1 na lama da beira
   * (a mesma que guarda as pegadas, P1).
   */
  lama?(x: number, z: number): number;
  /**
   * B51d: a corrente do RIO no ponto (a direção e a velocidade desenhadas,
   * rápida no meio e parada na beira); `null` fora do rio (no lago, no seco).
   */
  corrente?(x: number, z: number): CorrenteMicro | null;
  /** B63: há cratera ou aterro que muda a água a até `raio` m do ponto (`sim/agua_editada`)? */
  aguaMudou?(x: number, z: number, raio: number): boolean;
  /** B63: a lâmina no ponto é fina demais para um peixe (a encosta de um aterro, a cratera que começa a encher)? */
  aguaFina?(x: number, z: number): boolean;
  /** A altura (m, mundo) do chão ou da água à vista. */
  altura?(x: number, z: number): number;
}

/** B51b: a margem aberta onde o sapo fica (o chão descoberto, lama ou cascalho). */
export const LAMA_SAPO = 0.5;
/** B51b: o sapo fica onde também é aberto a este raio (m): na borda do tapete, o capim vizinho o cobria. */
export const LAMA_SAPO_FOLGA = 0.7;

/** A criatura neste quadro (m, mundo). */
export interface JogadorMicro {
  x: number;
  z: number;
  /** Andando ou correndo (não parada). */
  movendo: boolean;
  /** Na corrida (sprint ou a cauda dele). */
  correndo: boolean;
  /** No ar (bote ou pulo). */
  noAr: boolean;
  /** Na água funda (nadando): não alcança nada. */
  nadando: boolean;
  /** Parada dentro de arbusto, capim alto ou junco. */
  escondida: boolean;
  /** Até que altura (m) acima do chão dela o pulo pega (sem ele, sem limite). */
  alcanceAlto?: number;
}

/** O que muda com o relógio e a sobrevivência. */
export interface ContextoMicro {
  /** 0 primavera, 1 verão, 2 outono, 3 inverno. */
  estacao: number;
  noite: boolean;
  /** Dias de jogo (contínuo, só cresce). */
  dias: number;
  /** A dieta come essa espécie (e a SOBREVIVÊNCIA está ligada)? */
  come(e: EspecieMicro): boolean;
  /** Ela não está saciada (o comido ao passar só com fome). */
  comFome: boolean;
  /** R18c: as condições do clima agora (`sim/clima_fauna`); sem elas, tempo bom. */
  clima?: Condicoes;
}

/** R18c: o que o pássaro faz no chão. */
export type AcaoAve = 'parado' | 'bica';
/** R18c: um voo do pássaro (fuga, volta, abrigo): de `(sx, sz)` a `(ex, ez)`, a altura de pouso de cada ponta (`null` = o chão). */
export interface VooAve { sx: number; sz: number; ex: number; ez: number; p: number; dur: number; h: number; deY: number | null; paraY: number | null }
/** R18c: um salto no chão (o pássaro saltitando): de `(sx, sz)` a `(ex, ez)`, `u` 0–1, com batida de asa ou não. */
export interface SaltoAve { sx: number; sz: number; ex: number; ez: number; u: number; dur: number; asa: boolean }

export type EstadoBicho = 'livre' | 'fugindo' | 'escondido';

export interface Bicho {
  id: string;
  esp: EspecieMicro;
  /** Onde ele fica (m, mundo). */
  casaX: number;
  casaZ: number;
  x: number;
  z: number;
  /** Altura do voo acima do chão (o pássaro que foge). */
  voo: number;
  estado: EstadoBicho;
  /** O refúgio (buraco, junco) — fixo; o do pássaro e do peixe é escolhido na fuga. */
  refX: number;
  refZ: number;
  /** Segundos seguros escondido (volta em `seguro_s`). */
  seguroS: number;
  /** Sorteio fixo (fase da animação). */
  fase: number;
  /** Posto pelo botão de teste (fica fora da regra do lugar). */
  teste: boolean;
  /** O rato tem buraco visível. */
  buraco: boolean;
  /** R18: o voador (nuvem de insetos, cigarra) levado pelo vento e pelos abalos; `null` nos outros. */
  der: Deriva | null;
  /** R18: o pássaro pousado no alto de uma copa: a altura (m, mundo); `null` no chão. */
  poleiroY: number | null;
  /** R18: para onde foge agora (o abalo: abrigo ou longe), no lugar do refúgio fixo; `null` sem isso. */
  fugaX: number | null;
  fugaZ: number | null;
  /** R18: a fuga do abalo sem abrigo: ao chegar, fica ali à vista (não se esconde). */
  fugaAberta: boolean;
  /** R18c: para onde olha (rad, `atan2(z, x)`), posto pela sim no pássaro e na volta a pé. */
  rumo: number;
  /** R18c: longe de casa depois do susto ou do abrigo: volta devagar, aos poucos. */
  fora: boolean;
  /** R18c: segundos seguros acumulados longe de casa (a confiança). */
  confiaS: number;
  /** R18c: a pausa entre um passo e outro da volta (s). */
  pausaS: number;
  /** R18c: o passo da volta a pé em curso (o alvo), ou `null`. */
  passo: { x: number; z: number } | null;
  /** R18c: o pássaro — o poleiro de casa (`null` no chão), o voo em curso, o salto, a ação no chão e onde ele cisca. */
  casaY: number | null;
  /** B72: a árvore do poleiro de casa (o centro da copa), ou `null` no chão. */
  arvore: { x: number; z: number } | null;
  trajeto: VooAve | null;
  salto: SaltoAve | null;
  acao: AcaoAve;
  acaoS: number;
  passos: number;
  nAcao: number;
  ancX: number;
  ancZ: number;
  /** R18c: abrigado do clima (escondido até o clima deixar) e o limiar fixo dele. */
  abrigo: boolean;
  limiar: number;
  /** A presença visível (0–1): da nuvem de insetos e da cigarra; no rato, a do buraco; no sapo, a de quem sai no seco. */
  alfa: number;
  /** A regra não o quer mais, mas ele está à vista: vai embora (toca, água, copa ou longe) antes de sair da lista. */
  saindo: boolean;
  /** O pássaro já voou nesta rajada: segura-se até ela passar (s que faltam). */
  rajadaS: number;
  /** B51d: a corrente do rio na casa do peixe (`null` no lago): forte, ele fica parado de frente para ela. */
  corrente: CorrenteMicro | null;
  /** R25: o caminho do peixe pela água (os pontos que faltam): fugindo, até o esconderijo; livre, a volta para casa. */
  rota: { x: number; z: number }[] | null;
  /** R25: de que o peixe foge (m, mundo) e se a fuga ainda espera a água ser lida para ser escolhida de novo. */
  medo: { x: number; z: number } | null;
  pensa: boolean;
  /** Onde o peixe some no fim do caminho; `null`: em lugar nenhum, segue à vista. */
  onde: Esconderijo | null;
  /** O penúltimo ponto do caminho: por onde se entra no vão entre as pedras. */
  porta: { x: number; z: number } | null;
  /** R25: quanto falta (s) para ele poder mudar de caminho outra vez (negativo: há quanto tempo já pode), e quantos desvios seguidos já fez. */
  desviaS: number;
  desvios: number;
  /** Quantos sustos o peixe já levou (muda um pouco a fuga de cada vez) e quanto (s) falta para ele reagir a este. */
  sustos: number;
  reageS: number;
}

/** O habitat de um ponto: na água rasa, na beira, nas pedras, na mata ou no campo; `null` sem lugar (fundo, mar). */
export function habitatEm(m: MundoMicro, x: number, z: number, defs: DefsMicro = DEFS_MICRO): Habitat | null {
  const p = m.prof(x, z);
  if (p > 0.03) {
    if (p > defs.populacao.raso_max) return null;
    // B51: o raso é DENTRO da lâmina visível; a faixa molhada sob o capim da margem é beira.
    return !m.borda || m.borda(x, z) >= defs.populacao.raso_borda_m ? 'raso' : 'beira';
  }
  const r = defs.populacao.beira_m;
  for (const [dx, dz] of [[r, 0], [-r, 0], [0, r], [0, -r]]) if (m.prof(x + dx, z + dz) > 0.03) return 'beira';
  if (m.troncoAntigo?.(x, z)) return 'tronco';
  const b = m.bioma(x, z);
  if (b === 'oceano') return null;
  if (b === 'montanha') return m.coberta?.(x, z) ? 'campo' : 'pedra';
  if (b === 'floresta') return m.relva?.(x, z) ? 'campo' : 'mata';
  if (b === 'pantano') return 'beira';
  return 'campo';
}

/** A densidade de uma espécie agora (por célula): a base vezes a estação e a noite. */
export function densidade(e: EspecieMicro, estacao: number, noite: boolean, defs: DefsMicro = DEFS_MICRO): number {
  const d = defs.especies[e];
  const est = d.estacao[((Math.floor(estacao) % 4) + 4) % 4] ?? 1;
  return d.densidade * est * (noite ? d.noite : 1);
}

/** O sorteio da célula: a espécie (ou `null`) para o habitat, a hora e a estação. */
export function sorteioDaCelula(h: number, hab: Habitat, estacao: number, noite: boolean, defs: DefsMicro = DEFS_MICRO): EspecieMicro | null {
  let acc = 0;
  for (const e of ESPECIES_MICRO) {
    if (!defs.especies[e].habitat.includes(hab)) continue;
    acc += densidade(e, estacao, noite, defs);
    if (h < acc) return e;
  }
  return null;
}

/**
 * B56: uma busca no mundo que pode parar no meio: cada `yield` diz quantas
 * leituras (~20 µs cada em Node, na primeira vez) custou a parte que acabou
 * de ser feita. O resultado é o mesmo parando ou não; `deUmaVez` a faz inteira.
 */
type Busca<T> = Generator<number, T, undefined>;
/** R25: o mapa da fuga de um cardume (a casa dele) e a leitura ainda em curso (`null`: lido). */
interface FugaLida { x: number; z: number; mapa: MapaDeFuga; busca: Busca<void> | null }
function deUmaVez<T>(b: Busca<T>): T {
  let r = b.next();
  while (!r.done) r = b.next();
  return r.value;
}
/** B56: quantas leituras vale o habitat de um ponto, o lugar de um peixe, um passo da busca do junco e o junco rente ao sapo. */
export const LEITURAS = { agua: 2, habitat: 2, peixe: 3, junco: 40, juncoRente: 10 } as const;
/** B56: a busca do junco cresce deste passo (m) em passo: cada um lê só os ladrilhos novos. */
const PASSO_JUNCO = 0.5;

/** B56: o pé de junco mais perto até `raio` m (o de `m.junco(x, z, raio)`), de dentro para fora, em partes. */
function* juncoEmPartes(m: MundoMicro, x: number, z: number, raio: number): Busca<{ x: number; z: number } | null> {
  for (let r = PASSO_JUNCO; r <= raio; r += PASSO_JUNCO) {
    const j = m.junco(x, z, r);
    yield LEITURAS.junco;
    if (j) return j;
  }
  return null;
}

/** Os habitats de chão seco e as espécies que seguem a água. */
const SECOS: ReadonlySet<Habitat | null> = new Set<Habitat | null>(['campo', 'mata', 'pedra', 'tronco']);
const DA_AGUA: ReadonlySet<EspecieMicro | null> = new Set<EspecieMicro | null>(['sapo', 'peixe']);
/** Com mais água que isto (m) no lugar dele, o rato e o pássaro do chão saem (a poça da chuva não chega aqui). */
export const ALAGADO_M = 0.15;

/**
 * O habitat para os bichos da TERRA quando a água de uma célula muda (cratera, aterro): o lugar que era
 * seco continua deles com uma poça da chuva por perto. `antes` é o da leitura anterior.
 */
export function habitatDaTerra(antes: Habitat | null | undefined, agora: Habitat | null): Habitat | null {
  return antes !== undefined && SECOS.has(antes) ? antes : agora;
}

/**
 * As células que ela já tem em volta e a hora de cada uma. A virada do dia chega a cada célula no tempo dela
 * (até `emS` s), e não a todas no mesmo quadro; a célula nova (abertura, teleporte) nasce na hora certa.
 */
export class HoraDasCelulas {
  private celulas = new Map<string, boolean>();
  private rodada = new Map<string, boolean>();
  private noite: boolean | null = null;
  /** Segundos desde a virada. */
  private t = Infinity;

  constructor(private readonly emS: number) {}

  avancar(dt: number): void {
    this.t += Math.max(0, dt);
  }

  /** É noite na célula de sorteio `h` (0–1)? `noite` é a do mundo agora. */
  em(chave: string, h: number, noite: boolean): boolean {
    if (noite !== this.noite) {
      this.noite = noite;
      this.t = 0;
    }
    const antes = this.celulas.get(chave);
    const agora = antes === undefined || this.t >= h * this.emS ? noite : antes;
    this.rodada.set(chave, agora);
    return agora;
  }

  /** A célula já estava em volta dela no último anel inteiro? */
  conhece(chave: string): boolean {
    return this.celulas.has(chave);
  }

  /** O anel acabou de ser lido. */
  fechar(): void {
    this.celulas = this.rodada;
    this.rodada = new Map();
  }
}

/** A memória de uma célula. */
interface CelulaMicro {
  hab: Habitat | null; x: number; z: number; sapo?: { x: number; z: number };
  /** O habitat para os bichos da terra (`habitatDaTerra`). */
  terra: Habitat | null;
  /** O lugar seco do pássaro do chão (a célula da beira pode cair na água). */
  seco?: { x: number; z: number };
  /** O pé de junco a até 4 m (só a célula de sapo sem lama consulta: `undefined` = não consultado; B51c). */
  junco?: { x: number; z: number } | null;
  /** B51b: o lugar do sapo na lama aberta e o refúgio dele (a água ou o junco). */
  lama?: { x: number; z: number; refX: number; refZ: number };
  /** B51d: o lugar do peixe no rio da célula (`undefined` = não procurado; `null` = sem rio). */
  rio?: LugarNoRio | null;
  /** B63: o desenho da água quando a célula foi lida (`desenhoDaAgua`; 0 longe de cratera e aterro). */
  agua: number;
}

const SAL = 0xe3d0;
const NENHUM: readonly string[] = [];
const ang = (h: number): number => h * Math.PI * 2;

/** As células de `cel` m com o centro a até `raio` m de `(x, z)`, por coluna e linha; `d` é a distância do centro. */
export function celulasDoAnel(x: number, z: number, raio: number, cel: number): Array<{ i: number; k: number; d: number }> {
  const i0 = Math.floor((x - raio) / cel), i1 = Math.floor((x + raio) / cel);
  const k0 = Math.floor((z - raio) / cel), k1 = Math.floor((z + raio) / cel);
  const out: Array<{ i: number; k: number; d: number }> = [];
  for (let i = i0; i <= i1; i++) {
    for (let k = k0; k <= k1; k++) {
      const d = Math.hypot((i + 0.5) * cel - x, (k + 0.5) * cel - z);
      if (d <= raio) out.push({ i, k, d });
    }
  }
  return out;
}

/** Um comido: a espécie e onde (m, mundo). */
export interface Comido { id: string; esp: EspecieMicro; x: number; z: number; como: 'passar' | 'corrida' | 'bote' | 'pulo' }

/** R18: o que mais chega no quadro — os abalos (pulo, bote, habilidades) e o vento que leva os voadores. */
export interface ExtraMicro {
  abalos?: readonly Abalo[];
  vento?: VentoMicro;
}

/** O que as leituras procuram além da célula do anel (o junco, a lama, a vizinhança da grama), em m. */
const ALEM_DO_ANEL = 40;
/** DO1: dá para refazer o anel de `raio` m em volta dela agora (`MundoMicro.entorno`)? */
export function entornoPronto(m: MundoMicro, j: { x: number; z: number }, raio: number): boolean {
  return m.entorno?.(j.x, j.z, raio + ALEM_DO_ANEL) ?? true;
}

/**
 * A população em volta da criatura. `passo` a cada quadro; `refazer` monta o
 * anel (chamado sozinho a cada `refaz_s`).
 */
export class Microfauna {
  readonly bichos = new Map<string, Bicho>();
  /** id → dia de jogo em que foi comido (volta depois de `volta_dias`). */
  readonly comidos = new Map<string, number>();
  /** Quantos de cada espécie foram comidos (sessão). */
  readonly contagem: Record<EspecieMicro, number> = { insetos: 0, cigarra: 0, rato: 0, passaro: 0, sapo: 0, peixe: 0 };
  /** Memória das células (habitat e refúgios), para não reconsultar o mundo. */
  private readonly celulas = new Map<string, CelulaMicro>();
  /** B63: as células relidas nesta rodada porque a água mudou: o bicho delas vai para o lugar novo. */
  private readonly relidas = new Set<string>();
  /** O habitat da terra das células esquecidas porque a água mudou. */
  private readonly terras = new Map<string, Habitat | null>();
  private readonly horas: HoraDasCelulas;
  /** Onde ela está (m, mundo) e a altura até onde o pulo pega. */
  private ela = { x: 0, z: 0 };
  /** Onde ela estava no último anel inteiro. */
  private centro: { x: number; z: number } | null = null;
  private chaoDela = 0;
  private alcanceAlto = Infinity;
  private refazS = 0;
  /**
   * B56: a rodada de leitura do anel em curso (acaba com o anel inteiro lido, um ou vários quadros
   * depois): as células paradas no meio da busca e os bichos das que já acabaram.
   */
  private readonly buscas = new Map<string, Busca<Bicho[]>>();
  private readonly prontas = new Map<string, Bicho[]>();
  private rodadaAcabou = true;
  /** R18: quantos o fogo queimou (sessão; voltam como o comido). */
  queimados = 0;
  /** R18: os abalos vistos (sessão, por tipo) — medição. */
  readonly abalos: Record<string, number> = {};
  private readonly fogo = new FogoPerto();
  /** R18c: a presença de cada espécie no clima, suavizada no tempo. */
  readonly presenca = new PresencaClima();
  /** R25: a água em volta de cada cardume (por célula), com a leitura em curso; e quantos mapas já se leram (medição). */
  private readonly mapasDeFuga = new Map<string, FugaLida>();
  buscasEsconderijo = 0;
  /** O que resta, neste quadro, do teto de leituras do mundo. */
  private leiturasQueSobram = 0;
  private anelLido = false;

  constructor(readonly semente: number, readonly defs: DefsMicro = DEFS_MICRO) {
    this.horas = new HoraDasCelulas(defs.populacao.virada_s);
  }

  /**
   * Monta o anel em volta de `(x, z)`: tira o que saiu (ou já não cabe na regra) e põe o que falta.
   * B51c: `novas` é o teto de células ainda não lidas do mundo nesta chamada (as mais perto
   * primeiro); as outras ficam para a próxima — a abertura não lê o anel inteiro num quadro só.
   * B56: `leituras` é o teto de leituras do mundo: a busca que passa dele para no meio e segue na próxima.
   * Devolve `true` com o anel inteiro lido.
   */
  refazer(x: number, z: number, m: MundoMicro, ctx: ContextoMicro, novas = Infinity, leituras = Infinity): boolean {
    const P = this.defs.populacao;
    const cel = P.celula_m;
    const r = P.raio_m + VISTA_LARGA.aMais;
    const teto = tetoNaVista(P.max, P.raio_m);
    this.ela.x = x;
    this.ela.z = z;
    const outraHora: ContextoMicro = { ...ctx, noite: !ctx.noite };
    // Volta o comido depois de `volta_dias`.
    for (const [id, dia] of this.comidos) if (ctx.dias - dia >= P.volta_dias || ctx.dias < dia) this.comidos.delete(id);
    // Andando, o anel novo é a continuação do último (na abertura e no teleporte, não).
    const seguiu = this.centro !== null && Math.hypot(x - this.centro.x, z - this.centro.z) < r / 2;
    const desejados: Array<{ d: number; b: Bicho }> = [];
    const anel = celulasDoAnel(x, z, r, cel);
    const aosPoucos = novas < Infinity || leituras < Infinity;
    if (aosPoucos) anel.sort((a, b) => a.d - b.d);
    if (this.rodadaAcabou || !aosPoucos) {
      this.buscas.clear();
      this.prontas.clear();
    }
    let completo = true;
    for (const { i, k } of anel) {
      const chave = `${i},${k}`;
      let bs = this.prontas.get(chave);
      if (!bs) {
        if (leituras > 0 && !this.buscas.has(chave)) leituras -= this.conferirAgua(chave, i, k, m);
        const nova = !this.celulas.has(chave);
        if (leituras <= 0 || (nova && novas <= 0)) {
          completo = false;
          continue;
        }
        if (nova) novas--;
        const naHora = this.horas.em(chave, hash2(i, k, this.semente ^ (SAL + 12)), ctx.noite) === ctx.noite;
        const busca = this.buscas.get(chave) ?? this.lerCelula(i, k, m, naHora ? ctx : outraHora);
        let r = busca.next();
        while (!r.done && (leituras -= r.value) > 0) r = busca.next();
        if (!r.done) {
          this.buscas.set(chave, busca);
          completo = false;
          continue;
        }
        bs = r.value;
        this.prontas.set(chave, bs);
      }
      // (o comido no meio da rodada não volta por ela)
      for (const b of bs) if (!this.comidos.has(b.id)) desejados.push({ d: Math.hypot(b.casaX - x, b.casaZ - z), b });
    }
    this.rodadaAcabou = completo;
    this.leiturasQueSobram = leituras;
    desejados.sort((a, b) => a.d - b.d);
    const ficam = new Set<string>();
    for (const { b } of desejados.slice(0, teto)) ficam.add(b.id);
    let vao = 0;
    for (const [id, b] of this.bichos) {
      if (b.teste) {
        if (Math.hypot(b.x - x, b.z - z) > r) this.bichos.delete(id);
        continue;
      }
      if (ficam.has(id)) {
        b.saindo = false;
        continue;
      }
      // (o peixe que vai embora e não achou esconderijo sai da lista fora da vista)
      if (b.esp === 'peixe' && b.saindo && !this.aVista(b.x, b.z)) {
        this.bichos.delete(id);
        continue;
      }
      // O que está fugindo termina a fuga; o resto sai se a regra não o quer mais (com o anel inteiro lido).
      if (!completo || b.saindo || b.estado === 'fugindo') continue;
      if (b.esp === 'peixe' && this.aVista(b.x, b.z) && m.prof(b.x, b.z) > MOLHADO) {
        // (poucos por vez; o recém-escondido acaba de se apagar no esconderijo)
        if (b.estado === 'escondido') b.saindo = true;
        else if (vao++ < PEIXES_QUE_VAO) this.irEmbora(b, m);
        continue;
      }
      if (this.aVista(b.x, b.z) && b.esp !== 'peixe' && (b.estado === 'livre' || b.buraco)) this.irEmbora(b, m);
      else this.bichos.delete(id);
    }
    if (this.relidas.size) this.mudarDeLugar(desejados, m);
    if (completo) this.relidas.clear();
    let n = this.bichos.size;
    for (const { b } of desejados) {
      if (n >= teto) break;
      if (this.bichos.has(b.id)) continue;
      // R18c: quem o clima esconde agora já nasce abrigado (sai aos poucos quando o clima deixa).
      const chega = (seguiu || this.horas.conhece(celulaDoId(b.id))) && this.aVista(b.casaX, b.casaZ);
      if (abrigadoNoClima(b.limiar, this.presenca.agora(b.esp), false)) {
        nascerAbrigado(b);
        if (chega) b.alfa = 0; // (a toca abre aos poucos)
      } else if (chega) this.chegar(b);
      this.bichos.set(b.id, b);
      n++;
    }
    if (completo) {
      this.horas.fechar();
      this.centro = { x, z };
    }
    return completo;
  }

  /** O ponto pode estar na tela? */
  private aVista(x: number, z: number): boolean {
    return Math.hypot(x - this.ela.x, z - this.ela.z) <= this.defs.populacao.vista_m + VISTA_LARGA.aMais;
  }

  /** O bicho novo numa célula à vista: a nuvem e a cigarra surgem aos poucos, o do chão sai do refúgio e o pássaro vem voando. */
  private chegar(b: Bicho): void {
    if (b.esp === 'peixe') return;
    b.alfa = 0;
    if (b.der) return;
    if (b.esp === 'passaro') {
      this.virVoando(b);
      return;
    }
    b.estado = 'escondido';
    b.x = b.refX;
    b.z = b.refZ;
  }

  /** O pássaro entra em cena voando para casa, de fora da vista. */
  private virVoando(b: Bicho): void {
    const p = this.foraDaVista(b.casaX, b.casaZ, b.fase);
    b.x = p.x;
    b.z = p.z;
    b.poleiroY = null;
    b.alfa = 1;
    b.estado = 'livre';
    this.iniciarVoo(b, b.casaX, b.casaZ, b.casaY, this.defs.especies[b.esp].fuga_ms);
  }

  /** Um ponto logo além da vista, para o lado de `(x, z)`. */
  private foraDaVista(x: number, z: number, fase: number): { x: number; z: number } {
    const a = Math.hypot(x - this.ela.x, z - this.ela.z) > 0.5 ? Math.atan2(z - this.ela.z, x - this.ela.x) + (fase - 0.5) * 0.8 : fase * Math.PI * 2;
    const r = this.defs.populacao.vista_m + VISTA_LARGA.aMais + 2;
    return { x: this.ela.x + Math.cos(a) * r, z: this.ela.z + Math.sin(a) * r };
  }

  /** O que a regra não quer mais, à vista: vai ao refúgio (o pássaro, a uma copa ou para longe) e só então sai da lista. */
  private irEmbora(b: Bicho, m: MundoMicro): void {
    b.saindo = true;
    if (b.esp === 'peixe') {
      this.assustarPeixe(b);
      b.estado = 'fugindo';
      this.fugaDoPeixe(b, this.ela, m);
      return;
    }
    if (b.estado === 'livre' && !b.der) this.abrigar(b, m);
  }

  /** B63: esquece a célula cuja água mudou desde a leitura (será relida nesta rodada). Devolve as leituras gastas. */
  private conferirAgua(chave: string, i: number, k: number, m: MundoMicro): number {
    const c = this.celulas.get(chave);
    if (!c || !m.aguaMudou) return 0;
    const { celula_m: cel, raso_max } = this.defs.populacao;
    const agora = desenhoDaAgua(m, i, k, cel, raso_max, c.x, c.z);
    if (agora !== c.agua) {
      this.celulas.delete(chave);
      if (this.terras.size > 4000) this.terras.clear();
      this.terras.set(chave, c.terra);
      this.relidas.add(chave);
      this.aguaDaFugaMudou((i + 0.5) * cel, (k + 0.5) * cel, m);
    }
    return agora ? LEITURAS.agua : 0;
  }

  /**
   * B63: o bicho de uma célula relida que segue na regra, mas noutro ponto. O sapo vai aos pulos
   * para o lugar novo; o peixe só muda se o dele deixou de ser água de peixe (não atravessa o seco).
   */
  private mudarDeLugar(desejados: ReadonlyArray<{ b: Bicho }>, m: MundoMicro): void {
    for (const { b: novo } of desejados) {
      const b = this.bichos.get(novo.id);
      if (!b || b === novo || b.teste || !this.relidas.has(celulaDoId(novo.id))) continue;
      if (b.esp === 'peixe') {
        // (o que passou a morar longe da célula não volta a ela)
        if (Math.hypot(novo.casaX - b.casaX, novo.casaZ - b.casaZ) > 2 * this.defs.populacao.celula_m && m.prof(b.casaX, b.casaZ) > MOLHADO) continue;
        const fica = b.corrente ? !!aguaDoPeixeNoRio(m, b.casaX, b.casaZ, this.defs) : habitatEm(m, b.casaX, b.casaZ, this.defs) === 'raso';
        if (fica) continue;
        const seco = m.prof(b.x, b.z) <= MOLHADO;
        if (b.estado === 'livre' && !seco) {
          this.bichos.set(b.id, novo);
          continue;
        }
        // (fugindo, escondido ou no seco, é o mesmo peixe: volta depois para a casa nova)
        b.casaX = novo.casaX;
        b.casaZ = novo.casaZ;
        b.corrente = novo.corrente;
        if (seco) this.sairDoSeco(b, m);
        continue;
      }
      if (b.esp !== 'sapo') continue;
      const longe = Math.hypot(novo.casaX - b.casaX, novo.casaZ - b.casaZ) > 0.05;
      b.refX = novo.refX;
      b.refZ = novo.refZ;
      if (!longe) continue;
      b.casaX = novo.casaX;
      b.casaZ = novo.casaZ;
      if (b.estado !== 'livre') continue;
      b.estado = 'fugindo';
      b.fugaX = novo.casaX;
      b.fugaZ = novo.casaZ;
      b.fugaAberta = true;
    }
  }

  /** Os bichos que a célula `(i, k)` quer agora (nenhum, um ou um cardume), sem os comidos. */
  daCelula(i: number, k: number, m: MundoMicro, ctx: ContextoMicro): Bicho[] {
    this.conferirAgua(`${i},${k}`, i, k, m);
    return deUmaVez(this.lerCelula(i, k, m, ctx));
  }

  /** `daCelula` em partes (B56): o que achou fica na memória da célula. */
  private* lerCelula(i: number, k: number, m: MundoMicro, ctx: ContextoMicro): Busca<Bicho[]> {
    const cel = this.defs.populacao.celula_m;
    const chave = `${i},${k}`;
    let c = this.celulas.get(chave);
    if (!c) {
      const px = (i + 0.15 + 0.7 * hash2(i, k, this.semente ^ (SAL + 1))) * cel;
      const pz = (k + 0.15 + 0.7 * hash2(i, k, this.semente ^ (SAL + 2))) * cel;
      const hab = habitatEm(m, px, pz, this.defs);
      c = {
        hab, x: px, z: pz, terra: habitatDaTerra(this.terras.get(chave), hab), agua: desenhoDaAgua(m, i, k, cel, this.defs.populacao.raso_max, px, pz),
      };
      if (this.celulas.size > 4000) this.celulas.clear();
      this.celulas.set(chave, c);
      yield LEITURAS.habitat;
    }
    if (!c.hab) return [];
    const h0 = hash2(i, k, this.semente ^ SAL);
    let esp = sorteioDaCelula(h0, c.hab, ctx.estacao, ctx.noite, this.defs);
    // B51d: o peixe também no rio. O rio é estreito (a lâmina mal passa de 1 m da beira) e a célula
    // dele quase sempre cai na beira: a que ficou sem sorteio (o sapo, o pássaro e a nuvem não mudam)
    // procura o rio dentro dela, uma vez, e tem peixe com a mesma densidade do raso. O peixe do raso
    // que cai num rio também vai para o lugar do rio (a corrente forte, ou a beira calma).
    if (m.corrente && (esp === 'peixe' || (!esp && c.hab === 'beira'))) {
      if (c.rio === undefined) {
        const noRio = esp !== 'peixe' || !!m.corrente(c.x, c.z);
        c.rio = noRio ? yield* lugarNoRioEmPartes(m, i * cel, k * cel, cel, this.defs) : null;
      }
      if (!esp && c.rio && hash2(i, k, this.semente ^ (SAL + 10)) < densidade('peixe', ctx.estacao, ctx.noite, this.defs)) esp = 'peixe';
    }
    if (c.terra === c.hab) return esp ? yield* this.bichosDaEspecie(esp, chave, c, i, k, m) : [];
    // A água chegou perto de um lugar que era seco: o sapo e o peixe seguem a água, e quem é da terra fica.
    const daAgua = DA_AGUA.has(esp) ? esp : null;
    esp = sorteioDaCelula(h0, c.terra!, ctx.estacao, ctx.noite, this.defs);
    if ((esp === 'rato' || esp === 'passaro') && m.prof(c.x, c.z) > ALAGADO_M) esp = null;
    return [
      ...(daAgua ? yield* this.bichosDaEspecie(daAgua, chave, c, i, k, m) : []),
      ...(esp ? yield* this.bichosDaEspecie(esp, chave, c, i, k, m) : []),
    ];
  }

  /** Os bichos da espécie sorteada na célula, sem os comidos. */
  private* bichosDaEspecie(esp: EspecieMicro, chave: string, c: CelulaMicro, i: number, k: number, m: MundoMicro): Busca<Bicho[]> {
    const rio = esp === 'peixe' ? c.rio ?? null : null;
    const PR = defsPeixeRio(this.defs);
    const forte = !!rio && rio.cor.v >= PR.forte_ms;
    // B51b: o sapo fica na lama aberta da margem (à vista) e foge para a água;
    // sem lama perto, na linha d'água ao lado do junco (B51); sem os dois, nenhum.
    // (o achado fica na célula; sem achado, tenta de novo: a malha da beira pode não ter carregado.)
    // B51c: o junco (a consulta mais cara do anel, ~1 ms) só na célula de sapo, uma vez (a busca da lama
    // o consultava a cada ponto aberto sem água, e de novo a cada `refaz_s` na célula sem lama).
    const cc = c;
    const juncoDaCelula = function* (): Busca<{ x: number; z: number } | null> {
      if (cc.junco === undefined) cc.junco = cc.hab === 'beira' ? yield* juncoEmPartes(m, cc.x, cc.z, 4) : null;
      return cc.junco;
    };
    if (esp === 'sapo' && !c.lama && c.hab === 'beira') c.lama = (yield* lamaEmPartes(m, c.x, c.z, juncoDaCelula)) ?? undefined;
    if (esp === 'sapo' && !c.lama) yield* juncoDaCelula();
    if (esp === 'sapo' && !c.lama && !c.junco) return [];
    const d = this.defs.especies[esp];
    const h3 = hash2(i, k, this.semente ^ (SAL + 3));
    const n = d.cardume ? d.cardume[0] + Math.floor(hash2(i, k, this.semente ^ (SAL + 4)) * (d.cardume[1] - d.cardume[0] + 1)) : 1;
    const out: Bicho[] = [];
    for (let j = 0; j < n; j++) {
      const id = `${chave}:${esp}:${j}`;
      if (this.comidos.has(id)) continue;
      const a = ang(hash2(i * 7 + j, k, this.semente ^ (SAL + 5)));
      const off = j === 0 ? 0 : 0.5 + 0.5 * hash2(i, k * 3 + j, this.semente ^ (SAL + 6));
      if (esp === 'sapo' && !c.lama && c.junco) c.sapo ??= yield* beiraEmPartes(m, c.x, c.z, c.junco);
      const base = esp === 'sapo' ? (c.lama ?? c.sapo ?? c) : rio ?? c;
      let x = base.x + Math.cos(a) * off, z = base.z + Math.sin(a) * off;
      if (rio && j) {
        // B51d: no rio o cardume se espalha ao longo da água, não para o meio: na corrente forte em
        // fila, um atrás do outro (cada um de frente para ela); no rio lento, ao longo da beira calma.
        const lado = (hash2(i, k * 3 + j, this.semente ^ (SAL + 6)) - 0.5) * (forte ? 0.5 : 0.2);
        const s = forte ? PR.fila_m * j : (j % 2 ? 1 : -1) * Math.ceil(j / 2) * (0.5 + 0.3 * hash2(i + j, k, this.semente ^ (SAL + 11)));
        x = rio.x + rio.cor.x * s - rio.cor.z * lado;
        z = rio.z + rio.cor.z * s + rio.cor.x * lado;
      }
      if (d.captura === 'agua') yield LEITURAS.peixe;
      // O cardume fica todo no raso (B51d: no rio, o raso do rio).
      if (d.captura === 'agua' && !(rio ? !!aguaDoPeixeNoRio(m, x, z, this.defs) : habitatEm(m, x, z, this.defs) === 'raso')) continue;
      // R18: parte dos pássaros pousa no alto de uma copa perto (na borda, onde se vê).
      let poleiroY: number | null = null;
      let arvore: Bicho['arvore'] = null;
      if (esp === 'passaro' && d.copa && m.copa && hash2(i, k + j, this.semente ^ (SAL + 8)) < d.copa) {
        const cp = m.copa(x, z, 4);
        if (cp) {
          const ac = ang(hash2(i + j, k, this.semente ^ (SAL + 9)));
          x = cp.x + Math.cos(ac) * cp.raio * 0.55;
          z = cp.z + Math.sin(ac) * cp.raio * 0.55;
          poleiroY = cp.topo;
          arvore = { x: cp.x, z: cp.z };
        }
      }
      if (esp === 'passaro' && poleiroY === null && c.hab === 'beira') {
        c.seco ??= yield* chaoSecoEmPartes(m, x, z);
        x = c.seco.x;
        z = c.seco.z;
      }
      const ra = ang(h3);
      let refX = x + Math.cos(ra) * d.refugio_m, refZ = z + Math.sin(ra) * d.refugio_m;
      if (esp === 'sapo' && c.lama) {
        refX = c.lama.refX;
        refZ = c.lama.refZ;
      } else if (esp === 'sapo' && c.junco) {
        refX = c.junco.x;
        refZ = c.junco.z;
      }
      const nb = novoBicho(id, esp, x, z, refX, refZ, hash2(i, k + j, this.semente ^ (SAL + 7)), false);
      nb.poleiroY = nb.casaY = poleiroY;
      nb.arvore = arvore;
      if (rio) nb.corrente = m.corrente?.(x, z) ?? rio.cor;
      out.push(nb);
    }
    return out;
  }

  /**
   * Um quadro. `pouso` é onde o bote acabou de cair (m, mundo), ou `null`.
   * Devolve o que ela comeu neste quadro.
   */
  passo(dt: number, j: JogadorMicro, ctx: ContextoMicro, m: MundoMicro, pouso: { x: number; z: number } | null, extra: ExtraMicro = {}): Comido[] {
    this.horas.avancar(dt);
    this.ela.x = j.x;
    this.ela.z = j.z;
    this.alcanceAlto = j.alcanceAlto ?? Infinity;
    this.chaoDela = m.altura?.(j.x, j.z) ?? 0;
    this.leiturasQueSobram = this.defs.populacao.leituras_por_quadro ?? Infinity;
    if ((this.refazS -= dt) <= 0 && entornoPronto(m, j, this.defs.populacao.raio_m + VISTA_LARGA.aMais)) {
      // B51c, B56: no máximo `celulas_por_quadro` células novas e `leituras_por_quadro` leituras do mundo
      // por quadro; faltando, o resto no quadro seguinte.
      const P = this.defs.populacao;
      const completo = this.refazer(j.x, j.z, m, ctx, P.celulas_por_quadro ?? Infinity, P.leituras_por_quadro ?? Infinity);
      this.refazS = completo ? this.defs.populacao.refaz_s : 0;
      this.anelLido = completo;
    }
    const C = this.defs.captura;
    const V = this.defs.volta;
    const comidos: Comido[] = [];
    // R18c: a presença de cada espécie no clima (uma vez por quadro, suavizada).
    this.presenca.avancar(ESPECIES_MICRO, ctx.clima, dt);
    // R18: os abalos do quadro (pulo, bote, habilidades) antes do susto de sempre; o fogo queima.
    if (extra.abalos) for (const a of extra.abalos) this.abalo(a, j, ctx, m, comidos);
    // R25: só com o anel inteiro lido (a abertura já reparte a leitura do mundo).
    if (this.anelLido) this.anteciparFuga(j, m);
    const queimados = this.passoDoFogo(dt, m);
    // Quem já saiu neste quadro (quase sempre ninguém: sem conjunto).
    let fora: Set<string> | null = null;
    if (queimados.length || comidos.length) {
      fora = new Set<string>(queimados);
      for (const c of comidos) fora.add(c.id);
    }
    for (const b of this.bichos.values()) {
      if (fora !== null && fora.has(b.id)) continue;
      const d = this.defs.especies[b.esp];
      // R18: o vento leva o voador (a nuvem se desfaz) e, sem vento, ele volta para casa.
      let forte = 0;
      if (extra.vento && (b.der || (b.esp === 'passaro' && b.estado === 'livre'))) {
        const w = extra.vento(b.x, b.z);
        if (b.der) {
          forte = passoDaDeriva(b.der, w, dt);
          if (b.estado === 'livre') {
            b.x = b.casaX + b.der.ox;
            b.z = b.casaZ + b.der.oz;
          }
        } else {
          forte = Math.max(0, Math.hypot(w.x, w.z) - DEFS_REACAO.limiar);
          // O pássaro voa a favor do vento forte (sai de onde o vento vem), uma vez por rajada e sem se afastar demais de casa.
          b.rajadaS -= dt;
          if (forte > 0) {
            if (b.rajadaS <= 0 && !b.trajeto) this.voar(b, b.x - w.x, b.z - w.z, m, DEFS_REACAO.deriva_max_m);
            b.rajadaS = ENTRE_RAJADAS_S;
          }
        }
      } else if (b.der) {
        passoDaDeriva(b.der, SEM_VENTO, dt);
        if (b.estado === 'livre') {
          b.x = b.casaX + b.der.ox;
          b.z = b.casaZ + b.der.oz;
        }
      }
      // R18c: o clima esconde (o bicho vai para o abrigo; a nuvem e a cigarra somem aos poucos) e deixa sair.
      const abr = abrigadoNoClima(b.limiar, this.presenca.agora(b.esp), b.abrigo);
      if (abr !== b.abrigo) {
        b.abrigo = abr;
        if (abr && b.estado === 'livre' && !b.der) this.abrigar(b, m);
      }
      // Quem vai embora se apaga no fim: a nuvem e a cigarra onde estão, o buraco com o rato já dentro, o sapo que ficou no seco.
      const apaga = b.der ? b.abrigo || b.saindo : b.saindo && (b.estado === 'escondido' || b.esp === 'sapo' && b.estado === 'livre');
      b.alfa = apaga ? Math.max(0, b.alfa - dt / APAGA_S) : Math.min(1, b.alfa + dt / APAGA_S);
      if (b.saindo && apaga && (b.alfa <= 0 || b.estado === 'escondido' && !b.buraco && b.esp !== 'peixe')) {
        this.bichos.delete(b.id);
        continue;
      }
      const dist = Math.hypot(b.x - j.x, b.z - j.z);
      if (b.estado !== 'escondido' && b.alfa > 0.05 && !this.noAlto(b, 0)) {
        const como = capturaDe(b, d.captura, dist, j, ctx, pouso, C);
        if (como) {
          comidos.push({ id: b.id, esp: b.esp, x: b.x, z: b.z, como });
          continue;
        }
      }
      const lenta = V.lenta.especies.includes(b.esp);
      if (b.estado === 'livre') {
        if (b.saindo && !b.der && b.esp !== 'peixe') {
          // (o abalo o tirou do caminho do refúgio: recomeça; o sapo no seco se apaga ali)
          if (b.esp !== 'sapo') this.abrigar(b, m);
          continue;
        }
        // O susto: ela chega perto andando (parada, ou no ar do bote, não assusta). R18c: quem
        // ainda desconfia (longe de casa) assusta um pouco antes.
        const susto = d.susto_m * (b.fora ? 1.3 : 1) * (b.esp === 'peixe' ? this.temperamento(b).susto : 1);
        if (b.esp === 'peixe') b.desviaS -= dt;
        if (d.captura !== 'passar' && !(b.esp === 'peixe' && b.desviaS > 0) && dist < susto && !j.noAr && (j.movendo || dist < 1.2)) {
          if (b.esp === 'passaro') this.voar(b, j.x, j.z, m);
          else {
            if (b.esp === 'peixe') this.assustarPeixe(b);
            b.estado = 'fugindo';
            b.passo = null;
            if (b.esp === 'peixe') this.fugaDoPeixe(b, j, m);
            else if (d.captura === 'agua') {
              // Mergulha para longe dela.
              const ax = b.x - j.x, az = b.z - j.z, l = Math.hypot(ax, az) || 1;
              b.refX = b.x + (ax / l) * d.refugio_m;
              b.refZ = b.z + (az / l) * d.refugio_m;
            }
          }
          continue;
        }
        if (b.esp === 'passaro') this.passoDaAve(b, dt, j, dist, m);
        else if (lenta && b.fora) this.voltarAPe(b, dt, j, dist);
        else if (b.rota) seguirRota(b, b.rota, defsPeixeRio(this.defs).volta_ms * dt);
        else if (b.esp === 'peixe' && b.fora) this.esperarVolta(b, dt, j, dist, m);
        continue;
      }
      if (b.estado === 'fugindo') {
        if (b.esp === 'passaro') {
          // R18c: o voo em arco; pousa longe, à vista (ou, abrigando-se do clima, some na copa).
          if (this.passoDoVoo(b, dt)) this.pousou(b, m);
          continue;
        }
        if (b.esp === 'peixe') {
          this.fugaEmCurso(b, dt, j, m);
          continue;
        }
        const tx = b.fugaX ?? b.refX, tz = b.fugaZ ?? b.refZ;
        const ax = tx - b.x, az = tz - b.z, l = Math.hypot(ax, az);
        // R18c: indo ao abrigo pelo clima, sem pressa.
        const passo = d.fuga_ms * dt * (b.abrigo || b.saindo ? 0.5 : 1);
        if (l <= passo || l < 0.05) {
          b.x = tx;
          b.z = tz;
          b.fugaX = b.fugaZ = null;
          b.seguroS = 0;
          b.confiaS = 0;
          if (b.fugaAberta && !b.abrigo) {
            // R18: o bicho sem abrigo fica onde parou, à vista; R18c: e volta para casa aos poucos.
            b.estado = 'livre';
            b.fugaAberta = false;
            b.fora = lenta;
            if (!lenta) {
              b.casaX = b.x;
              b.casaZ = b.z;
            }
          } else {
            // (o sapo que vai embora e achou o refúgio seco não tem onde mergulhar: apaga-se ali)
            b.estado = b.saindo && b.esp === 'sapo' && m.prof(b.x, b.z) <= 0.03 ? 'livre' : 'escondido';
            b.fugaAberta = false;
          }
        } else {
          b.x += (ax / l) * passo;
          b.z += (az / l) * passo;
          b.rumo = Math.atan2(az, ax);
        }
        continue;
      }
      // Escondido: volta depois de `seguro_s` seguros (R18c: o lento espera mais e sai aos poucos; o clima segura).
      // (R25: o peixe se esconde longe de casa: ela também não pode estar lá)
      const longe = b.esp === 'peixe' ? Math.min(dist, Math.hypot(b.casaX - j.x, b.casaZ - j.z)) : dist;
      const seguro = longe > V.longe_m || (!j.movendo && j.escondida);
      const brusco = j.correndo || j.noAr;
      b.seguroS = seguro && !brusco && !b.abrigo ? b.seguroS + dt : 0;
      if (b.seguroS >= (lenta ? V.lenta.seguro_s : V.seguro_s)) {
        // (R25: o peixe só volta com a água em volta já lida: o caminho sai do mapa)
        if (b.esp === 'peixe' && !this.lerFugaAosPoucos(this.mapaDaFuga(b, m))) continue;
        b.estado = 'livre';
        b.voo = 0;
        b.seguroS = 0;
        if (lenta) {
          // Sai de onde se escondeu e volta para casa devagar (já confia: esperou escondido).
          b.fora = Math.hypot(b.x - b.casaX, b.z - b.casaZ) > 0.15 || b.poleiroY !== b.casaY;
          b.confiaS = b.esp === 'passaro' ? this.defs.ave.confia_s * 0.5 : V.lenta.confia_s;
          b.pausaS = entre(V.lenta.pausa_s, sorteioDoBicho(b.fase, b.nAcao++, 1));
          b.ancX = b.x;
          b.ancZ = b.z;
          // O pássaro que não está numa copa (abrigou-se fora da vista) volta voando.
          if (b.esp === 'passaro' && b.poleiroY === null) this.virVoando(b);
        } else if (b.esp === 'sapo') {
          // Sai da água aos pulos até a margem.
          b.estado = 'fugindo';
          b.fugaX = b.casaX;
          b.fugaZ = b.casaZ;
          b.fugaAberta = true;
        } else {
          // R25: sai do feixe e volta para casa nadando.
          b.rota = this.voltaDoPeixe(b, m, true);
        }
      }
    }
    for (const c of comidos) {
      const b = this.bichos.get(c.id);
      this.bichos.delete(c.id);
      if (b && !b.teste) this.comidos.set(c.id, ctx.dias);
      this.contagem[c.esp]++;
    }
    // R18: o queimado sai e volta como o comido (não alimenta).
    for (const id of queimados) {
      const b = this.bichos.get(id);
      this.bichos.delete(id);
      if (b && !b.teste) this.comidos.set(id, ctx.dias);
      this.queimados++;
    }
    return comidos;
  }

  /**
   * R18: um abalo (m, mundo). No raio: o pulo em cheio pega o bicho do chão
   * (comida, como no E3d); o voador é empurrado para fora (a nuvem se desfaz);
   * o pássaro levanta voo e pousa longe; o bicho do chão foge para o refúgio
   * ou para o primeiro abrigo; o da água mergulha para longe. O fogo marca o
   * ponto que queima por `queima_s` s.
   */
  abalo(a: Abalo, j: JogadorMicro, ctx: ContextoMicro, m: MundoMicro, comidos: Comido[]): void {
    const R = DEFS_REACAO;
    this.abalos[a.tipo] = (this.abalos[a.tipo] ?? 0) + 1;
    if (a.tipo === 'fogo') this.fogo.marcar(a.x, a.z);
    const raio = raioDoAbalo(a, R);
    for (const b of this.bichos.values()) {
      const dist = Math.hypot(b.x - a.x, b.z - a.z);
      if (dist > raio) continue;
      const d = this.defs.especies[b.esp];
      const chao = d.captura === 'caca' && b.esp !== 'passaro';
      if (a.tipo === 'pouso' && chao && b.estado !== 'escondido' && dist < R.cheio_m && ctx.come(b.esp) && !j.nadando) {
        comidos.push({ id: b.id, esp: b.esp, x: b.x, z: b.z, como: 'pulo' });
        continue;
      }
      if (b.der) {
        const vento = a.tipo === 'vento';
        empurrarDeriva(b.der, a, b.x, b.z, b.fase, vento ? R.vento_forca : R.empurrao, vento ? R.vento_s : R.empurrao_s);
        continue;
      }
      if (b.esp === 'passaro') {
        // (o escondido fora de uma copa não está ali)
        if (b.estado !== 'fugindo' && !(b.estado === 'escondido' && b.poleiroY === null)) this.voar(b, a.x, a.z, m);
        continue;
      }
      if (b.estado === 'escondido') continue;
      if (b.esp === 'peixe') {
        this.assustarPeixe(b);
        b.estado = 'fugindo';
        this.fugaDoPeixe(b, a, m);
        continue;
      }
      if (d.captura === 'agua') {
        const ax = b.x - a.x, az = b.z - a.z, l = Math.hypot(ax, az) || 1;
        b.estado = 'fugindo';
        b.fugaX = b.x + (ax / l) * d.refugio_m;
        b.fugaZ = b.z + (az / l) * d.refugio_m;
        continue;
      }
      if (!chao) continue;
      const f = fugaDoAbalo(b, a, Math.max(d.refugio_m, 2.5), m.abrigo, R);
      b.estado = 'fugindo';
      b.fugaX = f.x;
      b.fugaZ = f.z;
      b.fugaAberta = !f.abrigo;
    }
  }

  /** Como este peixe foge agora: o jeito fixo dele e a variação deste susto. */
  private temperamento(b: Bicho): ReturnType<typeof temperamentoDoPeixe> {
    return temperamentoDoPeixe(b.fase, b.sustos, defsPeixeRio(this.defs));
  }

  /** Um susto novo (o de quem já foge não conta). */
  private assustarPeixe(b: Bicho): void {
    if (b.estado !== 'livre') return;
    b.sustos++;
    b.fora = false;
    b.reageS = this.temperamento(b).reacao;
  }

  /**
   * R25: o peixe assustado por `de` nada pela água até um esconderijo; sem
   * nenhum, para longe (`sim/fuga_peixe`). `cercado`: dispara por um lado.
   */
  private fugaDoPeixe(b: Bicho, de: { x: number; z: number }, m: MundoMicro, cercado = false): void {
    b.medo = { x: de.x, z: de.z };
    // (no seco, primeiro a água)
    if (m.prof(b.x, b.z) <= MOLHADO) {
      this.sairDoSeco(b, m);
      return;
    }
    const f = this.mapaDaFuga(b, m);
    // (o susto antes de a água toda estar lida: lê mais um pouco, usa o que há e escolhe de novo com ela inteira)
    if (f.busca) this.leiturasQueSobram = this.lerFuga(f, this.leiturasQueSobram + LEITURAS_NO_SUSTO) - LEITURAS_NO_SUSTO;
    const fuga = cercado ? { rota: disparar(f.mapa, m, b, de), onde: null }
      : escolherFuga(f.mapa, m, b, de, b.fase, defsPeixeRio(this.defs), this.temperamento(b).alcance);
    this.nadarPor(b, fuga.rota, fuga.onde);
    b.pensa = f.busca !== null;
    if (!b.pensa) this.lerAdiante(b, m);
  }

  /** Indo longe sem esconderijo, a água em volta do fim do caminho já vai sendo lida: dali ele escolhe de novo. */
  private lerAdiante(b: Bicho, m: MundoMicro): void {
    const f = this.mapaDaFuga(b, m);
    if (b.onde || Math.hypot(b.refX - f.x, b.refZ - f.z) < defsPeixeRio(this.defs).esconde_m / 2) return;
    this.novoMapaDeFuga(chaveAdiante(b), b.refX, b.refZ, m);
  }

  /** O peixe foge pelos pontos de `rota` e no último se esconde em `onde` (`null`: segue à vista). */
  private nadarPor(b: Bicho, rota: { x: number; z: number }[], onde: Esconderijo | null): void {
    const fim = rota[rota.length - 1];
    b.onde = onde;
    b.porta = rota[rota.length - 2] ?? null;
    b.rota = rota;
    b.refX = fim.x;
    b.refZ = fim.z;
    b.fugaX = rota[0].x;
    b.fugaZ = rota[0].z;
    b.fugaAberta = false;
  }

  /** O peixe de onde a água saiu corre para a vizinha e dali escolhe o esconderijo; sem nenhuma ao alcance, apaga-se ali. O já escondido surge em casa. */
  private sairDoSeco(b: Bicho, m: MundoMicro): void {
    if (b.estado === 'escondido') {
      if (b.saindo) return;
      b.estado = 'livre';
      b.x = b.casaX;
      b.z = b.casaZ;
      return;
    }
    const agua = aguaVizinha(m, b.x, b.z);
    if (b.estado === 'livre') b.medo = null;
    b.estado = 'fugindo';
    // (sem água ele fica deitado no chão e se apaga ali)
    this.nadarPor(b, [agua ?? { x: b.x, z: b.z }], agua ? null : 'fundo');
    b.pensa = agua !== null;
  }

  /**
   * R25: um quadro da fuga do peixe: segue a água, de ponto em ponto, até o
   * esconderijo. Se ela lhe corta o caminho, ele escolhe outro; com a água
   * ainda por ler, não some antes de escolher com ela inteira. Cercado depois
   * de `DESVIOS_SEGUIDOS`, dispara por um lado. No fim do caminho some só no
   * esconderijo ou fora da vista.
   */
  private fugaEmCurso(b: Bicho, dt: number, j: JogadorMicro, m: MundoMicro): void {
    b.desviaS -= dt;
    const adiante = this.mapasDeFuga.get(chaveAdiante(b));
    if (adiante?.busca && !b.pensa) this.lerFugaAosPoucos(adiante);
    if (b.pensa) {
      // (no seco, primeiro chega à água)
      if ((m.prof(b.x, b.z) > MOLHADO || !b.rota) && this.lerFugaAosPoucos(this.mapaAdiante(b, m))) this.fugaDoPeixe(b, b.medo ?? j, m);
    } else if (b.desviaS <= 0 && b.rota?.length && cortaACaminho(j, b, b.rota[0])) {
      b.desvios = b.desviaS < -SOSSEGO_S ? 1 : b.desvios + 1;
      const cercado = b.desvios > DESVIOS_SEGUIDOS;
      this.fugaDoPeixe(b, j, m, cercado);
      b.desviaS = cercado ? DISPARA_S : DESVIA_S;
    }
    if (b.reageS > 0) {
      b.reageS -= dt;
      return;
    }
    if (seguirRota(b, b.rota ?? [], this.defs.especies.peixe.fuga_ms * this.temperamento(b).velocidade * dt) && !b.pensa) {
      b.seguroS = 0;
      if (b.onde || !this.aVista(b.x, b.z)) {
        b.estado = 'escondido';
        b.desvios = 0;
      } else this.seguirAdiante(b, j, m);
    }
  }

  /** O fim de um trecho sem esconderijo: com a água dali lida, ele acha um, nada para mais longe ou, sem ter para onde, fica à vista. */
  private seguirAdiante(b: Bicho, j: JogadorMicro, m: MundoMicro): void {
    const f = this.mapaAdiante(b, m), D = defsPeixeRio(this.defs);
    if (f.busca) {
      this.nadarPor(b, [{ x: b.x, z: b.z }], null);
      b.medo = { x: j.x, z: j.z };
      b.pensa = true;
      return;
    }
    const fuga = escolherFuga(f.mapa, m, b, j, b.fase, D, D.esconde_m);
    if (!fuga.cercado) {
      this.nadarPor(b, fuga.rota, fuga.onde);
      this.lerAdiante(b, m);
      return;
    }
    b.estado = 'livre';
    b.fora = true;
    b.desviaS = DESVIA_S;
  }

  /** Parado à vista longe de casa: volta quando ela some de perto dos dois. */
  private esperarVolta(b: Bicho, dt: number, j: JogadorMicro, dist: number, m: MundoMicro): void {
    const V = this.defs.volta, longe = Math.min(dist, Math.hypot(b.casaX - j.x, b.casaZ - j.z)) > V.longe_m;
    b.seguroS = longe && !j.correndo && !j.noAr ? b.seguroS + dt : 0;
    if (b.seguroS < V.seguro_s || !this.lerFugaAosPoucos(this.mapaDaFuga(b, m))) return;
    b.fora = false;
    b.seguroS = 0;
    b.rota = this.voltaDoPeixe(b, m);
  }

  /** R25: o caminho do esconderijo para casa, pela água; sem caminho (secou no meio, ou longe demais), o escondido surge em casa e o que está à vista passa a morar ali. */
  private voltaDoPeixe(b: Bicho, m: MundoMicro, some = false): { x: number; z: number }[] | null {
    const casa = { x: b.casaX, z: b.casaZ };
    // (do vão entre as pedras sai por onde entrou)
    const porta = b.onde === 'pedras' ? b.porta : null;
    for (const f of [this.mapasDeFuga.get(b.teste ? b.id : celulaDoId(b.id)), this.mapaDaFuga(b, m)]) {
      const rota = f && rotaPelaAgua(f.mapa, m, porta ?? b, casa);
      if (rota) return porta ? [porta, ...rota] : rota;
    }
    if (!some && this.aVista(b.x, b.z) && m.prof(b.x, b.z) > MOLHADO) {
      b.casaX = b.x;
      b.casaZ = b.z;
      b.corrente = m.corrente?.(b.x, b.z) ?? null;
      return null;
    }
    b.x = b.casaX;
    b.z = b.casaZ;
    return null;
  }

  /**
   * R25: a água em volta do cardume dele (o mapa nasce vazio e é lido em
   * partes: `lerFuga`); longe de casa, ou onde ela não chega (secou no meio), a água em volta dele.
   */
  private mapaDaFuga(b: Bicho, m: MundoMicro): FugaLida {
    const lida = (f: FugaLida): boolean => f.busca === null && alcancada(f.mapa, b.x, b.z);
    const doCardume = b.teste ? b.id : celulaDoId(b.id);
    const f = this.mapasDeFuga.get(doCardume);
    if (!f) return this.novoMapaDeFuga(doCardume, b.casaX, b.casaZ, m);
    const dele = this.mapasDeFuga.get(chaveAdiante(b)), ate = (g: FugaLida): number => Math.hypot(g.x - b.x, g.z - b.z);
    if (lida(f) && !(dele && lida(dele) && ate(dele) < ate(f))) return f;
    if (dele && lida(dele)) return dele;
    return f.busca ? f : dele?.busca ? dele : this.novoMapaDeFuga(chaveAdiante(b), b.x, b.z, m);
  }

  /** A água em volta de onde ele está, mesmo por ler: a que serve para seguir adiante. */
  private mapaAdiante(b: Bicho, m: MundoMicro): FugaLida {
    const perto = (g: FugaLida): boolean => Math.hypot(g.x - b.x, g.z - b.z) <= defsPeixeRio(this.defs).esconde_m / 2;
    const f = this.mapaDaFuga(b, m), dele = this.mapasDeFuga.get(chaveAdiante(b));
    if (perto(f)) return f;
    return dele?.busca && perto(dele) ? dele : this.novoMapaDeFuga(chaveAdiante(b), b.x, b.z, m);
  }

  private novoMapaDeFuga(chave: string, x: number, z: number, m: MundoMicro): FugaLida {
    this.mapasDeFuga.delete(chave);
    if (this.mapasDeFuga.size >= MAPAS_DE_FUGA) this.mapasDeFuga.delete(this.mapasDeFuga.keys().next().value as string);
    const D = defsPeixeRio(this.defs), mapa = mapaDeFuga(x, z, D);
    const f: FugaLida = { x, z, mapa, busca: mapearFuga(mapa, m, D) };
    this.mapasDeFuga.set(chave, f);
    this.buscasEsconderijo++;
    return f;
  }

  /** R25: segue a leitura do mapa até `leituras`; devolve quantas sobraram. */
  private lerFuga(f: FugaLida, leituras: number): number {
    while (f.busca && leituras > 0) {
      const r = f.busca.next();
      if (r.done) f.busca = null;
      else leituras -= r.value;
    }
    return leituras;
  }

  /** R25: lê do mapa o que cabe neste quadro; `true` com ele inteiro lido. */
  private lerFugaAosPoucos(f: FugaLida): boolean {
    const agora = Math.min(LEITURAS_DA_FUGA, this.leiturasQueSobram);
    if (f.busca) this.leiturasQueSobram += this.lerFuga(f, agora) - agora;
    return !f.busca;
  }

  /**
   * R25: antes do susto, a água em volta dos cardumes a até
   * `ANTECIPA_ESCONDERIJO_M` dela já vai sendo lida, um pouco por quadro, o
   * mais perto primeiro (B66: a busca nunca cai inteira num quadro).
   */
  private anteciparFuga(j: JogadorMicro, m: MundoMicro): void {
    let perto: FugaLida | null = null, dMin = ANTECIPA_ESCONDERIJO_M;
    for (const b of this.bichos.values()) {
      if (b.esp !== 'peixe') continue;
      const d = Math.hypot(b.x - j.x, b.z - j.z);
      if (d > dMin) continue;
      const f = this.mapaDaFuga(b, m);
      if (!f.busca) continue;
      dMin = d;
      perto = f;
    }
    if (perto) this.lerFugaAosPoucos(perto);
  }

  /** R25: a água mudou em volta de `(x, z)`: os mapas dali são relidos; quem fugia pelo que secou escolhe outro caminho, quem voltava se esconde de novo e quem ficou no seco sai dele (`sairDoSeco`). */
  private aguaDaFugaMudou(x: number, z: number, m: MundoMicro): void {
    const ate = defsPeixeRio(this.defs).esconde_m + this.defs.populacao.celula_m;
    for (const [chave, f] of this.mapasDeFuga) if (Math.hypot(f.x - x, f.z - z) <= ate) this.mapasDeFuga.delete(chave);
    for (const b of this.bichos.values()) {
      if (b.esp === 'peixe' && (b.estado !== 'livre' || b.rota || b.fora) && m.prof(b.x, b.z) <= MOLHADO) {
        this.sairDoSeco(b, m);
        continue;
      }
      if (!b.rota) continue;
      let de: { x: number; z: number } = b;
      const secou = b.rota.some((p) => {
        const passa = trechoMolhado(m, de, p);
        de = p;
        return !passa;
      });
      if (!secou) continue;
      b.rota = null;
      b.fugaX = b.fugaZ = null;
      b.refX = b.x;
      b.refZ = b.z;
      // (quem voltava procura outro esconderijo, sem sumir ali)
      b.estado = 'fugindo';
      b.onde = null;
      b.pensa = true;
    }
  }

  /**
   * O pássaro não está ao alcance do pulo dela (daqui a `t` s)? Conta a altura do poleiro ou a do voo: quem
   * acabou de sair do chão, ou está pousando nele, ainda se pega.
   */
  private noAlto(b: Bicho, t: number): boolean {
    const c = this.chaoDela, teto = c + this.alcanceAlto;
    if (b.esp !== 'passaro' || teto === Infinity) return false;
    const v = b.trajeto;
    if (!v) return b.poleiroY !== null && b.poleiroY > teto;
    const e = avancoDoVoo(v.p + t / v.dur), de = v.deY ?? c;
    return de + ((v.paraY ?? c) - de) * e + v.h * Math.sin(Math.PI * e) > teto;
  }

  /**
   * R18: o pássaro levanta voo para longe de `(dx, dz)` (o leque abre pela fase) e pousa a `refugio_m`, em chão
   * seco: na água, procura mais para o lado, mais perto ou mais longe; por fim, uma copa. Com `ateDeCasa` (o
   * vento), só vai se o pouso fica a até isso (m) de casa.
   */
  private voar(b: Bicho, dx: number, dz: number, m: MundoMicro, ateDeCasa = Infinity): void {
    const d = this.defs.especies[b.esp];
    let ax = b.x - dx, az = b.z - dz;
    const l = Math.hypot(ax, az);
    if (l < 1e-3) {
      ax = Math.cos(b.fase * 6.283);
      az = Math.sin(b.fase * 6.283);
    } else {
      ax /= l;
      az /= l;
    }
    const base = Math.atan2(az, ax) + (b.fase - 0.5) * 1.2;
    const vento = ateDeCasa < Infinity;
    let alvo: { x: number; z: number; y: number | null } | null = null;
    busca: for (const fd of [1, 1.5, 0.6, 2.2]) {
      for (const da of vento ? [0, 0.5, -0.5] : [0, 0.5, -0.5, 1, -1, 1.5, -1.5]) {
        const x = b.x + Math.cos(base + da) * d.refugio_m * fd, z = b.z + Math.sin(base + da) * d.refugio_m * fd;
        if (Math.hypot(x - b.casaX, z - b.casaZ) > ateDeCasa || !chaoSeco(m, x, z)) continue;
        alvo = { x, z, y: null };
        break busca;
      }
    }
    if (!alvo && vento) return;
    if (!alvo) {
      const cp = m.copa?.(b.x, b.z, this.defs.ave.abrigo_copa_m);
      alvo = cp ? { x: cp.x, z: cp.z, y: cp.topo + ABRIGO_NA_COPA_M }
        : { x: b.x + Math.cos(base) * d.refugio_m, z: b.z + Math.sin(base) * d.refugio_m, y: null };
    }
    b.estado = 'fugindo';
    b.fugaX = alvo.x;
    b.fugaZ = alvo.z;
    this.iniciarVoo(b, alvo.x, alvo.z, alvo.y, d.fuga_ms);
  }

  /**
   * B72: a lista de árvores mudou (cratera, aterro, troca de janela). O pássaro
   * da árvore que saiu voa e passa a ter o lugar dele no chão; o da que subiu ou
   * desceu com o relevo acompanha a copa.
   */
  copasMudaram(m: MundoMicro): void {
    if (!m.copa) return;
    const copa = m.copa.bind(m);
    for (const b of this.bichos.values()) {
      if (b.esp !== 'passaro') continue;
      const casa = b.arvore;
      /** A altura do pouso em (x, z): no poleiro de casa, ou dentro da copa em que se abrigou. */
      const pouso = (x: number, z: number): number | null => {
        if (casa && Math.hypot(x - b.casaX, z - b.casaZ) < 0.15) return copa(casa.x, casa.z, 0.05)?.topo ?? null;
        const c = copa(x, z, 0.05);
        return c ? c.topo + ABRIGO_NA_COPA_M : null;
      };
      if (b.trajeto && b.trajeto.paraY !== null) b.trajeto.paraY = pouso(b.trajeto.ex, b.trajeto.ez);
      const antes = b.poleiroY;
      if (antes !== null) b.poleiroY = pouso(b.x, b.z);
      if (casa) {
        b.casaY = copa(casa.x, casa.z, 0.05)?.topo ?? null;
        if (b.casaY === null) b.arvore = null;
      }
      if (antes !== null && b.poleiroY === null && b.estado === 'livre') {
        b.poleiroY = antes;
        this.voar(b, casa?.x ?? b.x, casa?.z ?? b.z, m);
      }
    }
  }

  /** R18c: começa um voo em arco do pássaro até `(ex, ez)`, pousando a `paraY` (`null`: o chão), a `ms` m/s. */
  private iniciarVoo(b: Bicho, ex: number, ez: number, paraY: number | null, ms: number): void {
    const A = this.defs.ave;
    const L = Math.hypot(ex - b.x, ez - b.z);
    // Saindo do meio de outro voo: parte da altura de pouso dele (o desenho alisa o resto).
    const deY = b.trajeto ? (b.trajeto.paraY ?? b.trajeto.deY) : b.poleiroY;
    b.trajeto = {
      sx: b.x, sz: b.z, ex, ez, p: 0, dur: Math.max(0.6, L / ms), h: Math.min(A.altura_m[2], A.altura_m[0] + A.altura_m[1] * L), deY, paraY,
    };
    b.poleiroY = null;
    b.salto = null;
    if (L > 1e-3) b.rumo = Math.atan2(ez - b.z, ex - b.x);
  }

  /** R18c: um quadro do voo do pássaro; `true` quando pousou. */
  private passoDoVoo(b: Bicho, dt: number): boolean {
    const v = b.trajeto;
    if (!v) return true;
    v.p = Math.min(1, v.p + dt / v.dur);
    const e = avancoDoVoo(v.p);
    b.x = v.sx + (v.ex - v.sx) * e;
    b.z = v.sz + (v.ez - v.sz) * e;
    b.voo = v.h * Math.sin(Math.PI * e);
    if (v.p < 1) return false;
    b.trajeto = null;
    b.voo = 0;
    b.poleiroY = v.paraY;
    return true;
  }

  /** R18c: o pássaro pousou de uma fuga ou de um voo de abrigo: fica à vista e desconfia; abrigando-se, some. */
  private pousou(b: Bicho, m: MundoMicro): void {
    b.fugaX = b.fugaZ = null;
    b.seguroS = 0;
    b.confiaS = 0;
    b.ancX = b.x;
    b.ancZ = b.z;
    b.acao = 'parado';
    b.acaoS = 0.6;
    b.pausaS = entre(this.defs.ave.pausa_s, sorteioDoBicho(b.fase, b.nAcao++, 2));
    b.fora = Math.hypot(b.x - b.casaX, b.z - b.casaZ) > 0.15 || b.poleiroY !== b.casaY;
    b.estado = b.abrigo || b.saindo ? 'escondido' : 'livre';
    // (no chão aberto, à vista, não há onde sumir: segue para uma copa ou para longe)
    if (b.estado === 'escondido' && b.poleiroY === null && this.aVista(b.x, b.z)) this.abrigar(b, m);
  }

  /**
   * R18c: o pássaro livre — no voo calmo (volta) segue o arco; no chão nunca
   * fica parado esperando: bica, saltita procurando e, numa caminhada mais
   * longa, dá pequenos pulos com batida de asa. Longe de casa, depois de
   * `confia_s` s seguros, volta aos poucos: voos curtos com pausa (perto, a pé).
   */
  private passoDaAve(b: Bicho, dt: number, j: JogadorMicro, dist: number, m: MundoMicro): void {
    const A = this.defs.ave;
    const d = this.defs.especies[b.esp];
    if (b.trajeto) {
      if (this.passoDoVoo(b, dt)) this.pousou(b, m);
      return;
    }
    // A confiança: só cresce com ela longe (ou parada) e sem correr nem pular.
    const calmo = (dist > d.susto_m * this.defs.volta.lenta.perto_x || !j.movendo) && !j.correndo && !j.noAr;
    b.confiaS = calmo ? b.confiaS + dt : 0;
    b.pausaS = Math.max(0, b.pausaS - dt);
    if (b.salto) {
      const s = b.salto;
      s.u = Math.min(1, s.u + dt / s.dur);
      b.x = s.sx + (s.ex - s.sx) * s.u;
      b.z = s.sz + (s.ez - s.sz) * s.u;
      if (s.u < 1) return;
      b.salto = null;
      if (b.passos > 0) {
        // Na caminhada, o próximo pulo logo depois.
        b.acaoS = 0.08 + 0.1 * sorteioDoBicho(b.fase, b.nAcao, 3);
        b.acao = 'parado';
        return;
      }
    }
    if ((b.acaoS -= dt) > 0) return;
    // Voltando: chegou em casa?
    if (b.fora && b.poleiroY === b.casaY && Math.hypot(b.x - b.casaX, b.z - b.casaZ) < 0.15) {
      b.fora = false;
      b.ancX = b.casaX;
      b.ancZ = b.casaZ;
    }
    const h = sorteioDoBicho(b.fase, b.nAcao++);
    if (b.passos > 0) {
      // A caminhada: o próximo pulo com batida de asa no mesmo rumo (voltando, sem passar de casa).
      b.passos--;
      let l = entre(A.passo_m, h);
      if (b.fora && b.casaY === null && b.poleiroY === null) {
        const dc = Math.hypot(b.casaX - b.x, b.casaZ - b.z);
        if (dc < 2.2) {
          b.rumo = Math.atan2(b.casaZ - b.z, b.casaX - b.x);
          l = Math.min(dc, l);
        }
      }
      if (l > 0.02) this.saltar(b, b.rumo, l, true, m);
      return;
    }
    if (b.fora && b.confiaS >= A.confia_s && b.pausaS <= 0) {
      // A volta aos poucos: um voo curto para casa (ou o último, para o poleiro dela); perto, a pé.
      const dc = Math.hypot(b.casaX - b.x, b.casaZ - b.z);
      if (b.casaY === null && b.poleiroY === null && dc < 2.2) {
        b.rumo = Math.atan2(b.casaZ - b.z, b.casaX - b.x);
        b.passos = Math.max(0, Math.ceil(dc / A.passo_m[1]) - 1);
        this.saltar(b, b.rumo, Math.min(dc, A.passo_m[1]), true, m);
        b.pausaS = entre(A.pausa_s, h);
        return;
      }
      let L = entre(A.passo_voo_m, h);
      // (com água no meio do caminho, o voo passa dela)
      while (dc - L >= 0.6 && !chaoSeco(m, b.x + ((b.casaX - b.x) / dc) * L, b.z + ((b.casaZ - b.z) / dc) * L)) L += 0.5;
      if (dc - L < 0.6) this.iniciarVoo(b, b.casaX, b.casaZ, b.casaY, A.volta_ms);
      else this.iniciarVoo(b, b.x + ((b.casaX - b.x) / dc) * L, b.z + ((b.casaZ - b.z) / dc) * L, null, A.volta_ms);
      return;
    }
    if (b.poleiroY !== null) {
      // No poleiro: fica (o desenho vira a cabeça); de tempos em tempos se ajeita.
      b.acao = 'parado';
      b.acaoS = entre(A.bica_s, h) * 1.5;
      b.rumo += (sorteioDoBicho(b.fase, b.nAcao, 4) - 0.5) * 1.2;
      return;
    }
    // No chão: bica, saltita ou caminha, sempre perto do lugar dele.
    const ancX = b.fora ? b.ancX : b.casaX, ancZ = b.fora ? b.ancZ : b.casaZ;
    const da = Math.hypot(ancX - b.x, ancZ - b.z);
    const h2 = sorteioDoBicho(b.fase, b.nAcao, 5);
    let rumo = h2 * Math.PI * 2;
    if (da > A.raio_m * 0.6) rumo = Math.atan2(ancZ - b.z, ancX - b.x) + (h2 - 0.5) * 1.2;
    if (h < A.p_bica) {
      b.acao = 'bica';
      b.acaoS = entre(A.bica_s, h2);
    } else if (h < A.p_bica + A.p_saltito) {
      this.saltar(b, rumo, entre(A.saltito_m, h2), false, m);
      b.acaoS += entre(A.parado_s, sorteioDoBicho(b.fase, b.nAcao, 6));
    } else {
      b.passos = Math.round(entre(A.caminhada, h2)) - 1;
      this.saltar(b, rumo, entre(A.passo_m, h2), true, m);
    }
  }

  /** R18c: um pulo no chão do pássaro, de `l` m no `rumo` (com batida de asa na caminhada); à beira da água, para o outro lado. */
  private saltar(b: Bicho, rumo: number, l: number, asa: boolean, m: MundoMicro): void {
    const A = this.defs.ave;
    const molha = (r: number): boolean => !chaoSeco(m, b.x + Math.cos(r) * l, b.z + Math.sin(r) * l);
    if (molha(rumo) && !molha(rumo + Math.PI)) rumo += Math.PI;
    b.rumo = rumo;
    b.acao = 'parado';
    const dur = asa ? A.salto_asa_s : A.salto_s;
    b.salto = { sx: b.x, sz: b.z, ex: b.x + Math.cos(rumo) * l, ez: b.z + Math.sin(rumo) * l, u: 0, dur, asa };
    b.acaoS = dur;
  }

  /**
   * R18c: o bicho do chão longe de casa (saiu do refúgio, ou fugiu sem
   * abrigo) volta devagar e aos poucos: espera `confia_s` s seguros e anda em
   * arrancadas curtas com pausas.
   */
  private voltarAPe(b: Bicho, dt: number, j: JogadorMicro, dist: number): void {
    const L = this.defs.volta.lenta;
    const d = this.defs.especies[b.esp];
    const calmo = (dist > d.susto_m * L.perto_x || !j.movendo) && !j.correndo && !j.noAr;
    b.confiaS = calmo ? b.confiaS + dt : 0;
    if (b.confiaS < L.confia_s) {
      b.passo = null;
      return;
    }
    if (b.passo) {
      const ax = b.passo.x - b.x, az = b.passo.z - b.z, l = Math.hypot(ax, az), s = L.anda_ms * dt;
      if (l <= s) {
        b.x = b.passo.x;
        b.z = b.passo.z;
        b.passo = null;
        b.pausaS = entre(L.pausa_s, sorteioDoBicho(b.fase, b.nAcao++, 7));
      } else {
        b.x += (ax / l) * s;
        b.z += (az / l) * s;
      }
      return;
    }
    if ((b.pausaS -= dt) > 0) return;
    const dc = Math.hypot(b.casaX - b.x, b.casaZ - b.z);
    if (dc < 0.05) {
      b.fora = false;
      b.x = b.casaX;
      b.z = b.casaZ;
      return;
    }
    let l = Math.min(dc, entre(L.passo_m, sorteioDoBicho(b.fase, b.nAcao++, 8)));
    // O último trecho vai até a casa (sem sobra que pule no fim).
    if (dc - l < 0.15) l = dc;
    b.rumo = Math.atan2(b.casaZ - b.z, b.casaX - b.x);
    b.passo = { x: b.x + ((b.casaX - b.x) / dc) * l, z: b.z + ((b.casaZ - b.z) / dc) * l };
  }

  /**
   * R18c: o clima o manda para o abrigo — o bicho do chão vai para o refúgio
   * dele sem pressa; o pássaro voa para a copa mais perto (sem copa, para
   * fora da vista) e some ali.
   */
  private abrigar(b: Bicho, m: MundoMicro): void {
    const d = this.defs.especies[b.esp];
    if (d.captura === 'passar') return;
    b.passo = null;
    if (b.esp === 'passaro') {
      const A = this.defs.ave;
      const cp = m.copa?.(b.x, b.z, A.abrigo_copa_m);
      b.estado = 'fugindo';
      if (cp) {
        b.fugaX = cp.x;
        b.fugaZ = cp.z;
        this.iniciarVoo(b, cp.x, cp.z, cp.topo + ABRIGO_NA_COPA_M, A.volta_ms);
      } else {
        const p = this.foraDaVista(b.x, b.z, b.fase);
        b.fugaX = p.x;
        b.fugaZ = p.z;
        this.iniciarVoo(b, p.x, p.z, null, d.fuga_ms);
      }
      return;
    }
    // O da água (peixe) e o sapo ficam fora da tabela; se um dia entrarem, mergulham no refúgio.
    b.estado = 'fugindo';
    b.fugaX = null;
    b.fugaZ = null;
  }

  /**
   * R18: o fogo queima quem fica a até `queima_m` de um impacto recente e
   * quem está numa célula em chamas (lida a cada 0,25 s). Escapam o
   * escondido (na toca, no junco), o da água e o pássaro no alto.
   * Devolve os ids queimados.
   */
  private passoDoFogo(dt: number, m: MundoMicro): readonly string[] {
    if (!this.fogo.passo(dt, m)) return NENHUM;
    const out: string[] = [];
    for (const b of this.bichos.values()) {
      if (b.estado === 'escondido' || this.defs.especies[b.esp].captura === 'agua') continue;
      if (b.esp === 'passaro' && (b.voo > 1 || b.poleiroY !== null)) continue;
      if (this.fogo.queima(b.x, b.z, m)) out.push(b.id);
    }
    return out;
  }

  /**
   * MIRA AUTOMÁTICA do bote: o bicho que se pega (caça ou água) mais perto,
   * a até `alcance` m de `de` e dentro do cone de `dir`, na posição em que vai
   * estar daqui a `voo` s (a fuga anda). `null`: nenhum.
   */
  alvoDoBote(de: { x: number; z: number }, dir: { x: number; z: number }, alcance: number, voo: number, ctx: ContextoMicro): { x: number; z: number; esp: EspecieMicro } | null {
    const l = Math.hypot(dir.x, dir.z);
    const ux = l > 1e-6 ? dir.x / l : 1, uz = l > 1e-6 ? dir.z / l : 0;
    const cone = Math.cos((this.defs.captura.mira_cone_graus * Math.PI) / 180);
    let melhor: { x: number; z: number; esp: EspecieMicro } | null = null;
    let dMin = alcance;
    for (const b of this.bichos.values()) {
      const d = this.defs.especies[b.esp];
      if (b.estado === 'escondido' || d.captura === 'passar' || !ctx.come(b.esp) || this.noAlto(b, voo)) continue;
      const p = previsto(b, d, voo, b.esp === 'peixe' ? this.temperamento(b).velocidade : 1);
      const ax = p.x - de.x, az = p.z - de.z, dist = Math.hypot(ax, az);
      if (dist > dMin) continue;
      if (dist > 0.3 && (ax * ux + az * uz) / dist < cone) continue;
      dMin = dist;
      melhor = { x: p.x, z: p.z, esp: b.esp };
    }
    return melhor;
  }

  /**
   * Botão de teste: rato, pássaro, sapo e peixe em volta dela (a
   * 2 m), fora da regra do lugar. O peixe só com água rasa a até 12 m.
   * Devolve quantos pôs.
   */
  chamar(x: number, z: number, m: MundoMicro): number {
    const lista: EspecieMicro[] = ['rato', 'passaro', 'sapo', 'peixe'];
    let n = 0;
    lista.forEach((esp, i) => {
      const d = this.defs.especies[esp];
      const a = (i / lista.length) * Math.PI * 2 + 0.3;
      // A 2 m: dentro do bote da bola de pelo (o bote mais curto, fase do E5).
      let px = x + Math.cos(a) * 2, pz = z + Math.sin(a) * 2;
      if (esp === 'peixe') {
        const raso = acharRaso(m, x, z, 12, this.defs);
        if (!raso) return;
        px = raso.x;
        pz = raso.z;
      }
      // O refúgio do lado de fora dela (buraco, junco).
      let refX = px + Math.cos(a) * d.refugio_m, refZ = pz + Math.sin(a) * d.refugio_m;
      if (esp === 'sapo') {
        const jn = m.junco(px, pz, 6);
        if (jn) {
          refX = jn.x;
          refZ = jn.z;
        }
      }
      const id = `teste:${esp}`;
      this.mapasDeFuga.delete(id);
      this.mapasDeFuga.delete(chaveAdiante({ id }));
      this.bichos.set(id, novoBicho(id, esp, px, pz, refX, refZ, 0.37 * (i + 1), true));
      n++;
    });
    return n;
  }

  /** Medição (registro). */
  estado(): Record<string, unknown> {
    const porEsp: Record<string, number> = {};
    const porEstado: Record<EstadoBicho, number> = { livre: 0, fugindo: 0, escondido: 0 };
    for (const b of this.bichos.values()) {
      porEsp[b.esp] = (porEsp[b.esp] ?? 0) + 1;
      porEstado[b.estado]++;
    }
    // R18c: a presença de cada espécie no clima agora (1 = todos fora) e quantos estão abrigados dele.
    const clima: Record<string, number> = {};
    for (const e of ESPECIES_MICRO) if (this.presenca.agora(e) < 0.999) clima[e] = +this.presenca.agora(e).toFixed(2);
    let abrigados = 0, fora = 0;
    for (const b of this.bichos.values()) {
      if (b.abrigo) abrigados++;
      if (b.fora) fora++;
    }
    return {
      total: this.bichos.size, porEsp, porEstado, comidos: { ...this.contagem }, aVoltar: this.comidos.size, queimados: this.queimados, abalos: { ...this.abalos },
      clima, abrigados, longeDeCasa: fora, buscasEsconderijo: this.buscasEsconderijo,
    };
  }
}

/** Quem vai embora ou chega se apaga e acende em tanto (s), e o pássaro que voou com a rajada se segura até ela parar por tanto (s). */
const APAGA_S = 2.5, ENTRE_RAJADAS_S = 3;

/** A célula de um id (`i,k:espécie:n`). */
export const celulaDoId = (id: string): string => id.slice(0, id.indexOf(':'));

/** O ponto é chão seco para o pássaro: fora da água da grade e da lâmina à vista? */
export function chaoSeco(m: MundoMicro, x: number, z: number): boolean {
  return m.prof(x, z) <= 0.03 && !(m.borda && m.borda(x, z) >= 0);
}

/** O chão seco mais perto de `(x, z)` até 4 m; sem nenhum, o próprio ponto. */
function* chaoSecoEmPartes(m: MundoMicro, x: number, z: number): Busca<{ x: number; z: number }> {
  yield LEITURAS.habitat;
  if (chaoSeco(m, x, z)) return { x, z };
  for (let r = 0.5; r <= 4; r += 0.5) {
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * Math.PI * 2, px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r;
      yield LEITURAS.habitat;
      if (chaoSeco(m, px, pz)) return { x: px, z: pz };
    }
  }
  return { x, z };
}

export function novoBicho(id: string, esp: EspecieMicro, x: number, z: number, refX: number, refZ: number, fase: number, teste: boolean): Bicho {
  return {
    id, esp, casaX: x, casaZ: z, x, z, voo: 0, estado: 'livre', refX, refZ, seguroS: 0, fase, teste, buraco: esp === 'rato',
    der: esp === 'insetos' || esp === 'cigarra' ? novaDeriva() : null, poleiroY: null, fugaX: null, fugaZ: null, fugaAberta: false,
    rumo: fase * Math.PI * 2, fora: false, confiaS: 0, pausaS: 0, passo: null,
    casaY: null, arvore: null, trajeto: null, salto: null, acao: 'parado', acaoS: 0.3 + fase, passos: 0, nAcao: 0, ancX: x, ancZ: z,
    abrigo: false, limiar: limiarDoBicho(fase), alfa: 1, saindo: false, rajadaS: 0, corrente: null, rota: null, medo: null, pensa: false, onde: null, porta: null, desviaS: 0, desvios: 0, sustos: 0, reageS: 0,
  };
}

/**
 * R18c: o bicho que nasce no anel com o clima mandando abrigar: já escondido
 * no refúgio (o pássaro, longe; a nuvem e a cigarra, apagadas). Sai aos
 * poucos quando o clima deixa, e volta para casa como quem se escondeu.
 */
function nascerAbrigado(b: Bicho): void {
  b.abrigo = true;
  if (b.der) {
    b.alfa = 0;
    return;
  }
  b.estado = 'escondido';
  b.x = b.refX;
  b.z = b.refZ;
  b.poleiroY = null;
}

/** R18c: quanto acima do começo da copa o pássaro some ao se abrigar (m). */
const ABRIGO_NA_COPA_M = 0.6;

/** R18c: um sorteio fixo (0–1) do bicho ou do ser do cenário para a `n`-ésima escolha (sem `Math.random`). */
export function sorteioDoBicho(fase: number, n: number, sal = 0): number {
  const v = Math.sin(fase * 91.7 + n * 12.9898 + sal * 78.233) * 43758.5453;
  return v - Math.floor(v);
}
/** O ponto `h` (0–1) da faixa. */
export const entre = ([a, b]: readonly [number, number], h: number): number => a + (b - a) * h;

/** R18c: o avanço do voo (0–1) que acelera na saída e desacelera no pouso. */
export function avancoDoVoo(p: number): number {
  return 0.5 * (clamp01(p) + smoothstep(0, 1, p));
}

/**
 * R18c: a altura (m) do pássaro no voo `v` acima da base: o arco (`h`) e a
 * base que vai da altura de partida à de pouso (`chao`: a do chão agora).
 */
export function alturaNoVoo(v: VooAve, chao: number): number {
  const e = avancoDoVoo(v.p);
  const de = v.deY ?? chao, para = v.paraY ?? chao;
  return de + (para - de) * e + v.h * Math.sin(Math.PI * e);
}

/** A chave do mapa da fuga em volta do próprio peixe, longe do cardume. */
const chaveAdiante = (b: Pick<Bicho, 'id'>): string => `adiante:${b.id}`;

/** R25: anda `passo` m pelos pontos de `rota` (gasta os que passa); `true` no fim dela. */
function seguirRota(b: Pick<Bicho, 'x' | 'z' | 'rumo' | 'rota' | 'fugaX' | 'fugaZ'>, rota: { x: number; z: number }[], passo: number): boolean {
  while (rota.length) {
    const p = rota[0], ax = p.x - b.x, az = p.z - b.z, l = Math.hypot(ax, az);
    if (l > 1e-6) b.rumo = Math.atan2(az, ax);
    if (l > passo) {
      b.x += (ax / l) * passo;
      b.z += (az / l) * passo;
      b.fugaX = p.x;
      b.fugaZ = p.z;
      return false;
    }
    b.x = p.x;
    b.z = p.z;
    passo -= l;
    rota.shift();
  }
  b.rota = null;
  b.fugaX = b.fugaZ = null;
  return true;
}

/** Onde o bicho vai estar daqui a `t` s (a fuga anda até o refúgio); `veloz`: vezes a velocidade da espécie. */
function previsto(b: Bicho, d: DefEspecie, t: number, veloz: number): { x: number; z: number } {
  if (b.estado !== 'fugindo') return { x: b.x, z: b.z };
  if (b.rota) {
    const p = { x: b.x, z: b.z, rumo: 0, rota: null, fugaX: null, fugaZ: null };
    seguirRota(p, b.rota.slice(), d.fuga_ms * veloz * Math.max(0, t - b.reageS));
    return { x: p.x, z: p.z };
  }
  const ax = (b.fugaX ?? b.refX) - b.x, az = (b.fugaZ ?? b.refZ) - b.z, l = Math.hypot(ax, az);
  const s = Math.min(l, d.fuga_ms * t);
  return l < 1e-6 ? { x: b.x, z: b.z } : { x: b.x + (ax / l) * s, z: b.z + (az / l) * s };
}

/**
 * Pegou? Ao passar (insetos, cigarra): ela se movendo por cima, com fome. Caça
 * e água: a corrida por cima, ou o pouso do bote perto; nadando, nada.
 */
export function capturaDe(
  b: { x: number; z: number; esp: EspecieMicro },
  captura: Captura,
  dist: number,
  j: JogadorMicro,
  ctx: ContextoMicro,
  pouso: { x: number; z: number } | null,
  C: DefsMicro['captura'] = DEFS_MICRO.captura,
): 'passar' | 'corrida' | 'bote' | null {
  if (!ctx.come(b.esp) || j.nadando) return null;
  if (captura === 'passar') return j.movendo && ctx.comFome && dist < C.raio_passar_m ? 'passar' : null;
  if (pouso && Math.hypot(b.x - pouso.x, b.z - pouso.z) < C.raio_bote_m) return 'bote';
  if (j.correndo && !j.noAr && dist < C.raio_corrida_m) return 'corrida';
  return null;
}

/**
 * B51: onde o sapo fica — na LINHA D'ÁGUA visível AO LADO do junco: o ponto
 * mais perto do pé de junco (anéis de 0,25 m até 2,5 m, do lado da célula
 * primeiro) que está dentro da lâmina (`borda` 0,05–0,6 m: meio corpo na
 * água) e sem haste de junco a menos de 0,45 m — no capim alto da beira (R10)
 * e entre as hastes da touceira o sapo sumia. Sem esse lugar, o primeiro
 * ponto na água; sem água, a 0,5 m do junco, do lado da célula.
 * @soTeste faz de uma vez a busca que o jogo faz em partes (`beiraEmPartes`).
 */
export function beiraDoSapo(m: MundoMicro, x: number, z: number, junco: { x: number; z: number }): { x: number; z: number } {
  return deUmaVez(beiraEmPartes(m, x, z, junco));
}
/** B63: o sapo da cratera não fica em água mais funda que isto (m). */
const SAPO_FUNDO = 0.3;
function* beiraEmPartes(m: MundoMicro, x: number, z: number, junco: { x: number; z: number }): Busca<{ x: number; z: number }> {
  const dx = junco.x - x, dz = junco.z - z, l = Math.hypot(dx, dz);
  if (l < 1e-6) return { x, z };
  const ux = dx / l, uz = dz / l;
  const bordaEm = (px: number, pz: number): number => (m.borda ? m.borda(px, pz) : m.prof(px, pz) > 0.03 ? 0.1 : -1);
  const a0 = Math.atan2(-uz, -ux);
  let naAgua: { x: number; z: number } | null = null;
  for (let r = 0.25; r <= 2.5; r += 0.25) {
    for (let k = 0; k < 16; k++) {
      const a = a0 + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * (Math.PI / 8);
      const px = junco.x + Math.cos(a) * r, pz = junco.z + Math.sin(a) * r;
      const b = bordaEm(px, pz);
      yield 1;
      if (b < 0.05 || b > 0.6) continue;
      // B63: a beira de uma cratera é íngreme: ali a borda sozinha não diz que é raso.
      if (m.aguaMudou?.(px, pz, 0) && m.prof(px, pz) > SAPO_FUNDO) continue;
      naAgua ??= { x: px, z: pz };
      if (r < 0.45) continue;
      const livre = !m.junco(px, pz, 0.45);
      yield LEITURAS.juncoRente;
      if (livre) return { x: px, z: pz };
    }
  }
  if (naAgua) return naAgua;
  const t = Math.max(0, l - 0.5);
  return { x: x + ux * t, z: z + uz * t };
}

/**
 * B51b: onde o sapo fica — na LAMA ABERTA da margem (operador: "ajuste os
 * sapos para ficarem nas regiões de lama que são abertas nas margens dos
 * rios, assim serão mais visíveis"): o ponto mais perto da célula (anéis de
 * 0,5 m até 4 m, 12 rumos) com `lama` ≥ `LAMA_SAPO` e a água visível (`borda`
 * ≥ 0,3 m) a até 3 m — o refúgio é o mergulho ali (com o anel na água); sem
 * água visível, o junco a até 4 m. `null`: sem lama aberta ou sem refúgio
 * (sem a consulta `lama`, sempre `null`, e vale o junco do B51).
 * @soTeste faz de uma vez a busca que o jogo faz em partes (`lamaEmPartes`).
 */
export function lamaDoSapo(m: MundoMicro, x: number, z: number): { x: number; z: number; refX: number; refZ: number } | null {
  return deUmaVez(lamaEmPartes(m, x, z, (px, pz) => juncoEmPartes(m, px, pz, 4)));
}
function* lamaEmPartes(
  m: MundoMicro, x: number, z: number,
  /** B51c: o junco do lugar (a consulta cara): a célula passa a dela, consultada uma vez só. */
  juncoDe: (px: number, pz: number) => Busca<{ x: number; z: number } | null>,
): Busca<{ x: number; z: number; refX: number; refZ: number } | null> {
  if (!m.lama) return null;
  for (let r = 0; r <= 4; r += 0.5) {
    const n = r === 0 ? 1 : 12;
    for (let k = 0; k < n; k++) {
      const a = (k / n) * Math.PI * 2;
      const px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r;
      if (!(yield* margemAbertaEmPartes(m, px, pz))) continue;
      const agua = yield* aguaPerto(m, px, pz, 3);
      if (agua) return { x: px, z: pz, refX: agua.x, refZ: agua.z };
      const jn = yield* juncoDe(px, pz);
      if (jn) return { x: px, z: pz, refX: jn.x, refZ: jn.z };
    }
  }
  return null;
}

/**
 * B51b: margem aberta no ponto e em volta (`LAMA_SAPO_FOLGA`), no seco ou no raso de 5 cm.
 * @soTeste faz de uma vez a busca que o jogo faz em partes (`margemAbertaEmPartes`).
 */
export function margemAberta(m: MundoMicro, x: number, z: number): boolean {
  return deUmaVez(margemAbertaEmPartes(m, x, z));
}
function* margemAbertaEmPartes(m: MundoMicro, x: number, z: number): Busca<boolean> {
  if (!m.lama || m.prof(x, z) > 0.05) return false;
  const aqui = m.lama(x, z);
  yield 1;
  if (aqui < LAMA_SAPO) return false;
  for (let k = 0; k < 8; k++) {
    const a = (k / 8) * Math.PI * 2, px = x + Math.cos(a) * LAMA_SAPO_FOLGA, pz = z + Math.sin(a) * LAMA_SAPO_FOLGA;
    if (m.prof(px, pz) > 0.03) continue;
    const l = m.lama(px, pz);
    yield 1;
    if (l < LAMA_SAPO) return false;
  }
  return true;
}

/** B51b: o ponto mais perto dentro da lâmina visível (`borda` ≥ 0,3 m; sem ela, `prof` > 0,05) a até `raio` m. */
function* aguaPerto(m: MundoMicro, x: number, z: number, raio: number): Busca<{ x: number; z: number } | null> {
  for (let r = 0.5; r <= raio; r += 0.5) {
    for (let k = 0; k < 12; k++) {
      const a = (k / 12) * Math.PI * 2;
      const px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r;
      const agua = m.borda ? m.borda(px, pz) >= 0.3 : m.prof(px, pz) > 0.05;
      yield 1;
      if (agua) return { x: px, z: pz };
    }
  }
  return null;
}

/**
 * B51b: LEVAR AO SAPO NA LAMA — a célula com sapo na lama aberta (pela regra
 * do anel: `daCelula`) mais perto de `(x, z)` até `raio` m; ela fica parada
 * no seco a `afastar` m do sapo, do lado oposto à água (fora do susto).
 */
export function sapoNaLama(
  mf: Microfauna, x: number, z: number, m: MundoMicro, ctx: ContextoMicro, raio = 80, afastar = 3.2,
): { sapo: { x: number; z: number }; lobo: { x: number; z: number } } | null {
  if (!m.lama) return null;
  const cel = mf.defs.populacao.celula_m;
  const cand = celulasDoAnel(x, z, raio, cel).sort((a, b) => a.d - b.d);
  for (const c of cand) {
    const s = mf.daCelula(c.i, c.k, m, ctx).find((b) => b.esp === 'sapo' && m.lama!(b.casaX, b.casaZ) >= LAMA_SAPO);
    if (!s) continue;
    // Do lado oposto ao refúgio (a água), no seco.
    const a0 = Math.atan2(s.casaZ - s.refZ, s.casaX - s.refX);
    for (let k = 0; k < 16; k++) {
      const a = a0 + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * (Math.PI / 8);
      const lx = s.casaX + Math.cos(a) * afastar, lz = s.casaZ + Math.sin(a) * afastar;
      if (m.prof(lx, lz) <= 0.03) return { sapo: { x: s.casaX, z: s.casaZ }, lobo: { x: lx, z: lz } };
    }
  }
  return null;
}

/**
 * B51: LEVAR À ÁGUA COM PEIXES — a célula com peixe (pela mesma regra do
 * anel: `daCelula`) mais perto de `(x, z)` até `raio` m, e um ponto para ela
 * ficar olhando: o mais seco a `afastar` m do peixe (fora do susto de quem
 * está parada, 1,2 m), ou a até +2 m se ali ainda for água; entre os 24 mais
 * perto, o primeiro com chão seco. `null`: nenhum peixe na busca.
 */
export function aguaComPeixes(
  mf: Microfauna, x: number, z: number, m: MundoMicro, ctx: ContextoMicro, raio = 80, afastar = 2.5,
  /** B51d: só a célula cujo peixe passa (o rio de corrente forte, o que tem juncos). Perguntado do mais perto ao mais longe. */
  filtro: (b: Bicho) => boolean = () => true,
): { peixe: { x: number; z: number }; lobo: { x: number; z: number }; n: number } | null {
  const cel = mf.defs.populacao.celula_m;
  const ci = Math.floor(x / cel), ck = Math.floor(z / cel);
  const anel = Math.ceil(raio / cel);
  const achados: Array<{ d: number; bs: Bicho[] }> = [];
  for (let i = ci - anel; i <= ci + anel; i++) {
    for (let k = ck - anel; k <= ck + anel; k++) {
      const bs = mf.daCelula(i, k, m, ctx).filter((b) => b.esp === 'peixe');
      if (!bs.length) continue;
      const d = Math.hypot(bs[0].casaX - x, bs[0].casaZ - z);
      if (d <= raio) achados.push({ d, bs });
    }
  }
  achados.sort((a, b) => a.d - b.d);
  // O mais seco a `afastar` m; no lago largo, um pouco mais longe (até +2 m), ainda na tela.
  const lugar = (p: Bicho): { x: number; z: number; prof: number } => {
    let melhor = { x: p.casaX + afastar, z: p.casaZ, prof: Infinity };
    for (let ex = 0; ex <= 2 && melhor.prof > 0; ex += 1) {
      for (let k = 0; k < 16; k++) {
        const a = (k / 16) * Math.PI * 2;
        const lx = p.casaX + Math.cos(a) * (afastar + ex), lz = p.casaZ + Math.sin(a) * (afastar + ex);
        const pr = m.prof(lx, lz);
        if (pr < melhor.prof - 1e-6) melhor = { x: lx, z: lz, prof: pr };
      }
    }
    return melhor;
  };
  // O peixe mais perto com chão seco ao lado; sem nenhum, o mais perto (ela fica no vau).
  let primeiro: (typeof achados)[number] | null = null, vistos = 0;
  for (const a of achados) {
    if (!filtro(a.bs[0])) continue;
    primeiro ??= a;
    if (vistos++ >= 24) break;
    const l = lugar(a.bs[0]);
    if (l.prof <= 0) return { peixe: { x: a.bs[0].casaX, z: a.bs[0].casaZ }, lobo: { x: l.x, z: l.z }, n: a.bs.length };
  }
  if (!primeiro) return null;
  const a = primeiro;
  const l = lugar(a.bs[0]);
  return { peixe: { x: a.bs[0].casaX, z: a.bs[0].casaZ }, lobo: { x: l.x, z: l.z }, n: a.bs.length };
}

/**
 * R18: LEVAR AOS BICHOS — a célula mais perto de `(x, z)` (até `raio` m, pela
 * regra do anel: `daCelula`) com um pássaro e pelo menos `min` bichos de terra
 * (pássaro, rato, sapo, nuvem de insetos, cigarra) a até 6 m dele;
 * ela fica parada no seco a `afastar` m, fora do susto. `null`: nenhum lugar.
 */
export function lugarComBichos(
  mf: Microfauna, x: number, z: number, m: MundoMicro, ctx: ContextoMicro, raio = 80, afastar = 4, min = 3,
): { centro: { x: number; z: number }; lobo: { x: number; z: number }; n: number; passaros: number } | null {
  const cel = mf.defs.populacao.celula_m;
  const cand = celulasDoAnel(x, z, raio, cel).sort((a, b) => a.d - b.d);
  const deTerra = (b: Bicho): boolean => mf.defs.especies[b.esp].captura !== 'agua';
  for (const c of cand) {
    const p = mf.daCelula(c.i, c.k, m, ctx).find((b) => b.esp === 'passaro');
    if (!p) continue;
    let n = 0, passaros = 0;
    for (let di = -1; di <= 1; di++) {
      for (let dk = -1; dk <= 1; dk++) {
        for (const b of mf.daCelula(c.i + di, c.k + dk, m, ctx)) {
          if (!deTerra(b) || Math.hypot(b.casaX - p.casaX, b.casaZ - p.casaZ) > 6) continue;
          n++;
          if (b.esp === 'passaro') passaros++;
        }
      }
    }
    if (n < min) continue;
    for (let s = 0; s < 16; s++) {
      const a = (s / 16) * Math.PI * 2;
      const lx = p.casaX + Math.cos(a) * afastar, lz = p.casaZ + Math.sin(a) * afastar;
      if (m.prof(lx, lz) <= 0.03) return { centro: { x: p.casaX, z: p.casaZ }, lobo: { x: lx, z: lz }, n, passaros };
    }
  }
  return null;
}

/** A água rasa mais perto de `(x, z)` até `raio` m (anéis de 1 m), ou `null`. */
export function acharRaso(m: MundoMicro, x: number, z: number, raio: number, defs: DefsMicro = DEFS_MICRO): { x: number; z: number } | null {
  for (let r = 1; r <= raio; r += 1) {
    const n = Math.max(8, Math.round(r * 4));
    for (let k = 0; k < n; k++) {
      const a = (k / n) * Math.PI * 2;
      const px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r;
      if (habitatEm(m, px, pz, defs) === 'raso') return { x: px, z: pz };
    }
  }
  return null;
}

/** B51d: o lugar do peixe no rio de uma célula e a corrente ali. */
export interface LugarNoRio { x: number; z: number; cor: CorrenteMicro }

/**
 * B51d: o ponto `(x, z)` é água do peixe no RIO? O raso (até `raso_max` de
 * fundo, mais de 3 cm) a pelo menos `borda_m` para dentro da lâmina, com
 * corrente. Devolve a corrente ali, ou `null`.
 */
export function aguaDoPeixeNoRio(m: MundoMicro, x: number, z: number, defs: DefsMicro = DEFS_MICRO): CorrenteMicro | null {
  if (!m.corrente) return null;
  const p = m.prof(x, z);
  if (p <= 0.03 || p > defs.populacao.raso_max) return null;
  if (m.borda && m.borda(x, z) < defsPeixeRio(defs).borda_m) return null;
  return m.corrente(x, z);
}

/**
 * B51d: onde o peixe fica no rio dentro da célula `[x0, x0+lado]²` (uma
 * grade de `amostras`²): com a corrente forte (≥ `forte_ms` em algum ponto),
 * no ponto de corrente mais forte, parado de frente para ela; no rio lento,
 * no ponto mais perto da beira (a água mais calma). `null`: sem rio raso.
 * @soTeste faz de uma vez a busca que o jogo faz em partes (`lugarNoRioEmPartes`).
 */
export function lugarNoRio(m: MundoMicro, x0: number, z0: number, lado: number, defs: DefsMicro = DEFS_MICRO): LugarNoRio | null {
  return deUmaVez(lugarNoRioEmPartes(m, x0, z0, lado, defs));
}
function* lugarNoRioEmPartes(m: MundoMicro, x0: number, z0: number, lado: number, defs: DefsMicro): Busca<LugarNoRio | null> {
  const PR = defsPeixeRio(defs);
  const n = Math.max(1, PR.amostras);
  let forte: LugarNoRio | null = null, calmo: LugarNoRio | null = null, bordaCalmo = Infinity;
  for (let a = 0; a < n; a++) {
    for (let b = 0; b < n; b++) {
      // No meio metro (a memória da água do mundo só guarda esse passo: a borda e a corrente caem nela).
      const x = meioMetro(x0 + ((a + 0.5) / n) * lado), z = meioMetro(z0 + ((b + 0.5) / n) * lado);
      const cor = aguaDoPeixeNoRio(m, x, z, defs);
      yield LEITURAS.habitat;
      if (!cor) continue;
      if (!forte || cor.v > forte.cor.v) forte = { x, z, cor };
      const bd = m.borda ? m.borda(x, z) : 0;
      if (bd < bordaCalmo) {
        bordaCalmo = bd;
        calmo = { x, z, cor };
      }
    }
  }
  if (!forte) return null;
  if (forte.cor.v >= PR.forte_ms || !calmo || !m.borda) return forte.cor.v >= PR.forte_ms ? forte : calmo;
  // No rio lento, chega mais perto da beira do que a grade (passos de 0,5 m nas 8 direções, ainda no raso do rio).
  let melhor = calmo;
  for (let k = 0; k < 8; k++) {
    const dx = [0.5, 0.5, 0, -0.5, -0.5, -0.5, 0, 0.5][k], dz = [0, 0.5, 0.5, 0.5, 0, -0.5, -0.5, -0.5][k];
    for (let s = 1; s <= 3; s++) {
      const x = calmo.x + dx * s, z = calmo.z + dz * s;
      const cor = aguaDoPeixeNoRio(m, x, z, defs);
      yield LEITURAS.habitat;
      if (!cor) break;
      const bd = m.borda(x, z);
      if (bd < bordaCalmo) {
        bordaCalmo = bd;
        melhor = { x, z, cor };
      }
    }
  }
  return melhor;
}

const meioMetro = (v: number): number => Math.round(v * 2) / 2;

/** R25: o peixe com a casa em `(x, z)` tem um feixe de juncos para onde fugir? */
export function temFeixe(m: MundoMicro, x: number, z: number, defs: DefsMicro = DEFS_MICRO): boolean {
  const D = defsPeixeRio(defs);
  if (!m.junco(x, z, D.esconde_m)) return false;
  const mapa = mapaDeFuga(x, z, D);
  deUmaVez(mapearFuga(mapa, m, D));
  return mapa.juncos.some((j) => Math.hypot(j.x - x, j.z - z) >= 3);
}
