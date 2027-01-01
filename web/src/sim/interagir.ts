/**
 * INTERAGIR — o que segurar faz no mundo (docs/guias/criatura.md#segurar-é-o-mundo): o que ela alcança com a boca, quando há
 * ícone e qual é o alvo dele. Pontos em metros, no mesmo plano de quem chama.
 *
 * O que foi comido some da planta e volta com o calendário: o registro só esconde o fruto enquanto ele ainda se comeria neste
 * ciclo. É memória da sessão: nada vai ao save.
 */
import interagirJson from '../../../dados/interagir.json';
import type { Corpo } from './corpo';
import { FORMAS_COGUMELO, PASSO_FRUTO, estadoAgora, fenologiaDe, frutoDoGalho, seCome, type FaseFruto, type GalhoQueimado, type RegistroQuedas } from './frutos';
import { RegistroPorLugar } from './registro_lugar';
import { PX_POR_MM } from './gestos';
import { clamp, type Vec2 } from './vec';

/** O que segurar faz, pelo que há por perto. Coisa nova é uma entrada nos dados, o desenho dela e quem a procura (`sistemas/interacao`). */
export type Fazer = keyof typeof interagirJson.fazer;
/** De quem é o corpo. */
export type Animal = keyof typeof interagirJson.corpos;
/** O movimento com que um corpo chega ao que está pouco acima dele; a pose de cada um é de `pose_corpo`. */
export type Jeito = 'patas_de_tras';

/** Uma coisa que segurar faz, em qualquer corpo. */
interface DefsCoisa {
  /** Quanto leva (s). */
  dura_s: number;
  /** Continuar segurando faz outra. */
  repete: boolean;
}
/** Até onde um corpo chega, e como. */
interface DefsAlcance {
  /** Do meio dela até onde alcança, na horizontal, e para cima e para baixo do chão dela (m). */
  alcance_m: number;
  alto_m: number;
  baixo_m: number;
  /** A boca fica isto à frente do meio dela (m, × o porte): anda até o alvo ficar aí. */
  boca_m: number;
  /** A que velocidade ela dá esses passos (m/s). */
  chega_m_s: number;
  /** O que passa de `alto_m`, até `ate_m`: o corpo que não tem isto não chega lá. `boca_m`: a boca nas duas alturas; `pe_m`: o pé que o sustenta, atrás do meio dele. Entra em `sobe_s` e sai em `desce_s`. */
  no_alto?: { jeito: Jeito; ate_m: number; boca_m: readonly number[]; pe_m: number; sobe_s: number; desce_s: number };
}
export type DefsFazer = DefsCoisa & DefsAlcance;
/** O ponto do que se faz: no plano dela (px), com a altura no mundo (m). `noAlto`: passa da boca dela no chão, e fica isto (m) acima do pé de quem o pega. */
export interface AlvoDeFazer extends Vec2 { alto: number; noAlto?: number }
/** Os números que se acertam no aparelho (`dados/interagir.json`). */
export interface DefsInteragir {
  /** Quanto além do alcance o alvo que o dedo escolheu ainda vale (m): ela anda um pouco enquanto ele decide. */
  folga_m: number;
  /** Até onde o dedo escolhe um item (m), mesmo antes de ela chegar. */
  mira_m: number;
  /** O alvo do ícone só troca por outro mais perto do que isto (m). */
  troca_m: number;
  fazer: Record<Fazer, DefsCoisa>;
  corpos: Record<Animal, Record<Fazer, DefsAlcance>>;
  /** O dedo escolhe o item até esta distância dele na tela (mm). */
  dedo_mm: number;
}
export const INTERAGIR: Readonly<DefsInteragir> = interagirJson as DefsInteragir;
/** O que cada animal faz ao segurar, com o alcance dele. */
export const FAZER = Object.fromEntries(Object.entries(INTERAGIR.corpos).map(([animal, dele]) => [
  animal, Object.fromEntries(Object.entries(dele).map(([oque, d]) => [oque, { ...INTERAGIR.fazer[oque as Fazer], ...d }])),
])) as unknown as Readonly<Record<Animal, Record<Fazer, DefsFazer>>>;
/** A que distância do meio dela (m, × o porte) a boca fica no alvo. */
export function bocaNo({ alto_m, boca_m, no_alto }: DefsFazer, { noAlto }: Pick<AlvoDeFazer, 'noAlto'>): number {
  if (!no_alto || noAlto === undefined) return boca_m;
  const [embaixo, emCima] = no_alto.boca_m;
  return embaixo + (emCima - embaixo) * clamp((noAlto - alto_m) / (no_alto.ate_m - alto_m), 0, 1);
}
/** O raio do dedo sobre um item (px de CSS). */
export const DEDO_NO_ITEM_PX = INTERAGIR.dedo_mm * PX_POR_MM;

// --------------------------------------------------------------- o que foi comido
/** As fases em que o fruto se come: maduro na planta ou bom no chão. */
export const faseComivel = (f: FaseFruto): boolean => f === 'maduro' || f === 'chao';

/** Isto depois de comido (fração do ano), o ciclo dele já passou, também o do zimbro, que se come por mais de meio ano. */
const VOLTA_EM = 0.6;
/** Daqui em diante, é o calendário que voltou um pouco. */
const RECUO_DE = 0.9;
/** Guarda a fração do ano em que cada um foi comido. */
export class Comidos extends RegistroPorLugar<number> {
  marcar(semente: number, x: number, z: number, fracao: number): void {
    this.guardar(semente, x, z, fracao);
  }
  /** O calendário andou: esquece os de um ciclo que já passou, também os de um chunk que não está na tela. */
  passar(fracao: number): void {
    this.esquecerSe((quando) => {
      const ha = (fracao - quando + 1) % 1;
      return ha > VOLTA_EM && ha < RECUO_DE;
    });
  }
  tem(semente: number, x: number, z: number): boolean {
    return this.buscar(semente, x, z) !== undefined;
  }
  /** Some do desenho? Quando ele já teria sumido sozinho, esquece-o: no ciclo seguinte ele cresce de novo. */
  esconde(semente: number, x: number, z: number, fase: FaseFruto): boolean {
    if (!this.tem(semente, x, z)) return false;
    if (faseComivel(fase) || fase === 'podre') return true;
    this.esquecer(semente, x, z);
    return false;
  }
}
/** O da sessão: o desenho dos frutos e quem come o dividem. */
export const COMIDOS = new Comidos();

// -------------------------------------------------------------------- o alcance
export type Alcance = Pick<DefsFazer, 'alcance_m' | 'alto_m' | 'baixo_m'>;
/** Um comível que a boca alcança. */
export interface Achado {
  especie: string;
  semente: number;
  /** O lugar que o identifica (o do galho, mesmo caído). */
  x: number;
  z: number;
  /** Onde ele está agora: no galho ou no chão. */
  onde: { x: number; y: number; z: number };
  /** Distância horizontal até ela. */
  d: number;
}

/**
 * Põe em `saida` tudo o que se come num buffer de pontos da camada de fruto (`sim/frutos`), na fração do ano `fracao`, até
 * `alcance_m` de `(px, pz)` na horizontal e entre `baixo_m` e `alto_m` do chão dela (`chaoY`): maduro no galho ou caído, e
 * ainda não comido. `cogumelos`: só eles, só o resto ou, ausente, tudo.
 */
export function aoAlcance(
  pontos: ArrayLike<number>, fracao: number, px: number, chaoY: number, pz: number, { alcance_m: alcance, alto_m, baixo_m }: Alcance,
  especies: readonly string[], comidos: Comidos, saida: Achado[], quedas?: RegistroQuedas | null, queimado?: GalhoQueimado | null, cogumelos?: boolean,
): Achado[] {
  for (let o = 0; o + PASSO_FRUTO <= pontos.length; o += PASSO_FRUTO) {
    // Peneira barata antes do calendário.
    const gx = pontos[o], gz = pontos[o + 2], cx = pontos[o + 3], cz = pontos[o + 5];
    const noGalho = Math.hypot(gx - px, gz - pz), caido = Math.hypot(cx - px, cz - pz);
    if (noGalho > alcance && !(caido <= alcance)) continue;
    const especie = especies[pontos[o + 10]], fen = fenologiaDe(pontos[o + 10]);
    if (!especie || !fen || !seCome(especie) || (cogumelos !== undefined && FORMAS_COGUMELO.has(fen.forma) !== cogumelos)) continue;
    const s = pontos[o + 11] | 0, e = estadoAgora(fen, fracao, s, gx, gz, quedas);
    if (!faseComivel(e.fase) || e.tamanho <= 0.02 || comidos.tem(s, gx, gz)) continue;
    if (queimado && frutoDoGalho(fen) && queimado(pontos[o + 6], pontos[o + 8], s, fen.naCopa)) continue;
    const pendura = e.fase === 'maduro', d = pendura ? noGalho : caido, y = pendura ? pontos[o + 1] : pontos[o + 4];
    // O que caiu na água não tem altura.
    if (!(d <= alcance) || !Number.isFinite(y) || y - chaoY > alto_m || chaoY - y > baixo_m) continue;
    saida.push({ especie, semente: s, x: gx, z: gz, onde: { x: pendura ? gx : cx, y, z: pendura ? gz : cz }, d });
  }
  return saida;
}

/** O mesmo fruto, pela semente e pelo lugar no chunk. */
export const mesmoFruto = (a: Pick<Achado, 'semente' | 'x' | 'z'>, b: Pick<Achado, 'semente' | 'x' | 'z'>): boolean =>
  a.semente === b.semente && Math.abs(a.x - b.x) < 0.02 && Math.abs(a.z - b.z) < 0.02;

/** O mais perto; o de antes fica enquanto nenhum outro ganhar dele por `troca`, para o ícone não pular de um a outro. */
export function escolher<T extends { d: number }>(itens: readonly T[], eraEste: (i: T) => boolean, troca: number): T | null {
  let melhor: T | null = null, antes: T | null = null;
  for (const i of itens) {
    if (!melhor || i.d < melhor.d) melhor = i;
    if (eraEste(i)) antes = i;
  }
  return antes && melhor && antes.d - melhor.d <= troca ? antes : melhor;
}

// ------------------------------------------------------------------ há ícone?
/** Mais depressa do que isto (do trote), ela ainda traz o embalo da corrida. */
const FOLGA_DO_TROTE = 1.05;
/** O que a regra lê do corpo. */
export type Andar = Pick<Corpo, 'dirigindo' | 'emRota' | 'correndo' | 'noAr' | 'segurada' | 'quaseNoFim' | 'quantoDoTrote'>;

/**
 * Ela pode dar atenção ao mundo? Parada, ou com pouco caminho pela frente. Na direção direta, na corrida e no embalo dela, no
 * ar ou presa, não.
 */
export function atenta(corpo: Andar): boolean {
  if (corpo.correndo() || corpo.quantoDoTrote() > FOLGA_DO_TROTE || corpo.noAr() || corpo.segurada() || corpo.dirigindo()) return false;
  return !corpo.emRota() || corpo.quaseNoFim();
}
