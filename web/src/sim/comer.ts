/**
 * COMER E BEBER (E2 do esqueleto, 2026-12-16) — regra pura, sem DOM nem
 * `three`. A criatura come o fruto maduro (ou caído), a planta de chão e o
 * cogumelo da camada de fruto (`sim/frutos`, F1/F2) e bebe na beira de
 * qualquer água. A forma é a mais simples de jogar no celular: **parar perto**
 * — parada há `parado_para_agir` s, ela morde o comestível mais perto ao
 * alcance a cada `segundos_por_mordida` e, na beira, bebe enquanto ficar.
 *
 * O que foi comido some da planta e volta pela regra da janela: o registro
 * (`Comidos`) só esconde o fruto enquanto ele ainda estaria comível (maduro
 * ou no chão) neste ciclo; quando o calendário o leva para fora disso, o
 * registro o esquece e no ano seguinte ele cresce de novo. É só memória da
 * sessão — nada vai ao save (a memória do mundo é músculo).
 */

import registro from '../../../dados/flora_especies.json';
import { estadoAgora, fenologiaDe, type FaseFruto, type RegistroQuedas } from './frutos';

/** O que a mordida faz, por espécie da camada de fruto (`dados/frutos.json`). */
export interface Comida {
  /** Nome do item no registro (`maca`, `amora`, `boleto`…). */
  item: string;
  /** `comestivel`, `toxico` ou `nao_comestivel` (o scanner do registro). */
  scanner: string;
}

interface EspJson { comida?: { item: string; scanner: string } }
const REG = registro as unknown as Record<string, Record<string, EspJson> | unknown>;

/** As comidas por espécie de fruto: árvores (F1), moitas e chão (F2), cogumelos. */
export const COMIDAS: Readonly<Record<string, Comida>> = (() => {
  const out: Record<string, Comida> = {};
  for (const grupo of ['especies', 'f2', 'cogumelos', 'frias']) {
    const g = REG[grupo] as Record<string, EspJson> | undefined;
    if (!g || typeof g !== 'object') continue;
    for (const [chave, e] of Object.entries(g)) {
      if (e && typeof e === 'object' && e.comida) out[chave] = { item: e.comida.item, scanner: e.comida.scanner };
    }
  }
  return out;
})();

/** A fruta é algo que se come (comestível ou tóxico); a pinha não. */
export function seCome(especie: string): boolean {
  const c = COMIDAS[especie];
  return !!c && (c.scanner === 'comestivel' || c.scanner === 'toxico');
}
export function ehToxico(especie: string): boolean {
  return COMIDAS[especie]?.scanner === 'toxico';
}

/** As fases em que o fruto se come: maduro na planta ou caído (E3c: também o podre, que faz mal). */
export function faseComivel(f: FaseFruto): boolean {
  return f === 'maduro' || f === 'chao' || f === 'podre';
}

export interface DefsComer {
  /** Segundos parada antes de começar a comer ou beber. */
  parado_para_agir: number;
  segundos_por_mordida: number;
  /** Distância horizontal (u) da criatura até o que ela alcança. */
  alcance: number;
  /** Altura (u) acima do chão dela que ela alcança (o fruto da copa não). */
  alcance_alto: number;
  /** Fome reposta por mordida: `padrao` e, por espécie, outro valor. */
  fome_por_mordida: { padrao: number } & Record<string, number>;
  /** Com a fome acima disso ela não come (saciada). */
  saciada: number;
  /** O tóxico (E3b): segundos reais de envenenado por mordida e fome reposta (pouca ou nenhuma). */
  toxico_veneno_s: number;
  toxico_fome: number;
  /** E3c: o podre acende o envenenado por isto (s reais) e repõe esta fração da fome da espécie. */
  podre_veneno_s: number;
  podre_fome_x: number;
  /** E3b: a fruta suculenta repõe também sede, por espécie (`padrao` para as outras). */
  sede_por_mordida: { padrao: number } & Record<string, number>;
  /** Sede reposta por segundo bebendo (inteira em 1 / isso s). */
  sede_por_segundo: number;
  /** Raio (u) em volta da criatura onde a água conta como beira. */
  beira: number;
}

export function fomeDaMordida(defs: DefsComer, especie: string): number {
  if (ehToxico(especie)) return defs.toxico_fome;
  const v = defs.fome_por_mordida[especie];
  return typeof v === 'number' ? v : defs.fome_por_mordida.padrao;
}

/** E3b: sede reposta pela mordida (a fruta suculenta; o tóxico não). */
export function sedeDaMordida(defs: DefsComer, especie: string): number {
  if (ehToxico(especie)) return 0;
  const v = defs.sede_por_mordida[especie];
  return typeof v === 'number' ? v : defs.sede_por_mordida.padrao;
}

// --- o que foi comido ---------------------------------------------------------

/** Quantos comidos guardar no máximo (os mais velhos saem primeiro). */
const MAX_COMIDOS = 4096;

/**
 * Os frutos comidos nesta sessão: pela semente do fruto (a do buffer) e pelo
 * lugar (x, z) dele, para a semente repetida noutra árvore não sumir junto.
 */
export class Comidos {
  private readonly porSemente = new Map<number, Array<[number, number]>>();
  private n = 0;
  /** Muda a cada marca ou esquecimento (o desenho refaz quando muda). */
  versao = 0;

  get tamanho(): number {
    return this.n;
  }

  marcar(semente: number, x: number, z: number): void {
    if (this.n >= MAX_COMIDOS) this.limpar();
    const l = this.porSemente.get(semente) ?? [];
    l.push([x, z]);
    this.porSemente.set(semente, l);
    this.n++;
    this.versao++;
  }

  /** O fruto (semente, lugar do galho ou do chão) foi comido? */
  tem(semente: number, x: number, z: number): boolean {
    if (this.n === 0) return false;
    const l = this.porSemente.get(semente);
    if (!l) return false;
    for (const [a, b] of l) if (Math.abs(a - x) < 0.02 && Math.abs(b - z) < 0.02) return true;
    return false;
  }

  /** Esquece o fruto (a janela dele passou: volta a crescer no próximo ciclo). */
  esquecer(semente: number, x: number, z: number): void {
    const l = this.porSemente.get(semente);
    if (!l) return;
    const i = l.findIndex(([a, b]) => Math.abs(a - x) < 0.02 && Math.abs(b - z) < 0.02);
    if (i < 0) return;
    l.splice(i, 1);
    if (!l.length) this.porSemente.delete(semente);
    this.n--;
    this.versao++;
  }

  limpar(): void {
    this.porSemente.clear();
    this.n = 0;
    this.versao++;
  }
}

/** O registro da sessão (um só: a camada de fruto e a criatura o dividem). */
export const COMIDOS = new Comidos();

/**
 * A regra da janela: o fruto comido fica escondido enquanto ainda estaria
 * comível neste ciclo. Devolve true se ele deve sumir do desenho; quando a
 * fase sai de maduro/chão, esquece-o (no próximo ano ele cresce de novo).
 */
export function escondidoPorComido(
  comidos: Comidos,
  semente: number,
  x: number,
  z: number,
  fase: FaseFruto,
): boolean {
  if (!comidos.tem(semente, x, z)) return false;
  if (faseComivel(fase)) return true;
  comidos.esquecer(semente, x, z);
  return false;
}

// --- a procura ----------------------------------------------------------------

/** Um comível ao alcance. */
export interface Achado {
  especie: string;
  semente: number;
  /** O lugar que marca o comido (o do galho; o do chão é o mesmo fruto). */
  x: number;
  z: number;
  /** Distância horizontal até a criatura. */
  d: number;
  /** E3c: onde ele está de fato (no galho ou no chão), para a marca e a ida. */
  px: number;
  pz: number;
  /** E3c: podre (no chão depois dos dias bons): faz mal leve. */
  podre: boolean;
}

/**
 * E3c: o que a mordida do podre faz — a fração `podre_fome_x` da fome da
 * espécie, nenhuma sede, e o envenenado curto (`podre_veneno_s`).
 */
export function mordidaPodre(defs: DefsComer, especie: string): { fome: number; sede: number; venenoS: number } {
  return { fome: fomeDaMordida(defs, especie) * defs.podre_fome_x, sede: 0, venenoS: defs.podre_veneno_s };
}

/** Floats por fruto no buffer da camada (`sim/frutos.PASSO_FRUTO`). */
const PASSO = 12;

/**
 * O comível mais perto de `(px, chaoY, pz)` num buffer de pontos da camada de
 * fruto (coordenadas do buffer), na fração do ano `fracao`: na fase maduro
 * (no galho) ou no chão, até `alcance` u na horizontal e `alcanceAlto` acima
 * do chão da criatura, não comido. `melhor` é o achado de outro buffer (o mais
 * perto vence); devolve o novo melhor.
 */
export function procurarNoBuffer(
  pontos: ArrayLike<number>,
  fracao: number,
  px: number,
  chaoY: number,
  pz: number,
  alcance: number,
  alcanceAlto: number,
  especies: readonly string[],
  comidos: Comidos,
  melhor: Achado | null,
  /** E3b: filtro da espécie (o instinto ignora o que ela recusa). */
  aceita?: (especie: string) => boolean,
  /** E3c: os derrubados (o estado do chão desde a queda). */
  quedas?: RegistroQuedas | null,
): Achado | null {
  const total = Math.floor(pontos.length / PASSO);
  let dMax = melhor ? melhor.d : alcance;
  for (let i = 0; i < total; i++) {
    const o = i * PASSO;
    // Peneira barata antes do calendário: o galho e o chão longe demais.
    const gx = pontos[o], gz = pontos[o + 2];
    const cx = pontos[o + 3], cz = pontos[o + 5];
    const dg = Math.hypot(gx - px, gz - pz), dc = Math.hypot(cx - px, cz - pz);
    if (dg > dMax && dc > dMax) continue;
    const especie = especies[pontos[o + 10]];
    if (!especie || !seCome(especie) || (aceita && !aceita(especie))) continue;
    const fen = fenologiaDe(pontos[o + 10]);
    if (!fen) continue;
    const s = pontos[o + 11] | 0;
    const e = estadoAgora(fen, fracao, s, gx, gz, quedas);
    if (!faseComivel(e.fase) || e.tamanho <= 0.02) continue;
    if (comidos.tem(s, gx, gz)) continue;
    const noChao = e.fase !== 'maduro';
    let d: number, y: number;
    if (noChao) {
      if (!Number.isFinite(pontos[o + 4])) continue; // caiu na água
      d = dc; y = pontos[o + 4];
    } else {
      d = dg; y = pontos[o + 1];
    }
    if (d > dMax || y - chaoY > alcanceAlto) continue;
    dMax = d;
    melhor = { especie, semente: s, x: gx, z: gz, d, px: noChao ? cx : gx, pz: noChao ? cz : gz, podre: e.fase === 'podre' };
  }
  return melhor;
}

// --- beber --------------------------------------------------------------------

/**
 * Na beira: a criatura está na água ou há água num dos oito pontos em volta
 * dela a `raio` u (e no meio do caminho). `prof(x, z)` é a profundidade da
 * água no ponto (coordenadas do mapa).
 */
export function naBeira(prof: (x: number, z: number) => number, x: number, z: number, raio: number): boolean {
  if (prof(x, z) > 0.01) return true;
  for (let k = 0; k < 8; k++) {
    const a = (k / 8) * Math.PI * 2;
    for (const r of [raio * 0.5, raio]) {
      if (prof(x + Math.cos(a) * r, z + Math.sin(a) * r) > 0.01) return true;
    }
  }
  return false;
}

// --- a decisão do quadro ------------------------------------------------------

export type AcaoComer = 'nada' | 'morder' | 'beber';

/**
 * O que a criatura faz neste quadro. Desligada, morta ou andando: nada. Parada
 * há tempo: bebe se está na beira e com sede; senão morde se há comível e
 * ela não está saciada (e já passou o intervalo da mordida).
 */
export function decidirComer(c: {
  ligada: boolean;
  morta: boolean;
  parada: boolean;
  paradaS: number;
  desdeMordidaS: number;
  fome: number;
  sede: number;
  naBeira: boolean;
  temComida: boolean;
  /** E3b: já está bebendo (segue até encher); senão só começa abaixo de `saciada`. */
  bebendo?: boolean;
}, defs: DefsComer): AcaoComer {
  if (!c.ligada || c.morta || !c.parada || c.paradaS < defs.parado_para_agir) return 'nada';
  // E3b: a sede que mal caiu (cheia) não prende ela na beira: começa abaixo de saciada.
  if (c.naBeira && c.sede < 1 && (c.bebendo || c.sede < defs.saciada)) return 'beber';
  if (c.temComida && c.fome < defs.saciada && c.desdeMordidaS >= defs.segundos_por_mordida) return 'morder';
  return 'nada';
}

/** Nome do item para o aviso (`raiz_de_cenoura` → `RAIZ DE CENOURA`, `maca` → `MAÇÃ`). */
export function nomeDoItem(especie: string): string {
  const item = COMIDAS[especie]?.item ?? especie;
  const acentos: Record<string, string> = { maca: 'MAÇÃ', raiz_de_cenoura: 'RAIZ DE CENOURA', mata_moscas: 'MATA-MOSCAS', rosa_mosqueta: 'ROSA-MOSQUETA' };
  return acentos[item] ?? item.replace(/_/g, ' ').toUpperCase();
}
