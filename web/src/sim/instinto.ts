/**
 * COMER, BEBER, DORMIR E AFINIDADE MÍNIMA (E3b do esqueleto,
 * 2026-12-17; docs/guias/criatura.md#comer-beber-dormir-e-afinidade-e3b). Regra pura, sem DOM, `three` nem `Math.random`: quem
 * chama passa o sorteio (`r` em 0..1). Números nos blocos `instinto` e
 * `afinidade` de `dados/necessidades.json`.
 *
 * - **Afinidade oculta e sutil** (0..1): sobe ao atender uma necessidade
 *   baixa e com o tempo andando junto; desce sobretudo com trecho baixo sem
 *   atender, com comandos demais e ao mandar comer o recusado. O **sono
 *   controlado** soma um bônus enquanto dura (afinidade efetiva).
 * - **Pesa em:** seguir a marca sozinha, hesitar (e às vezes largar) o traço
 *   e obedecer comer o recusado.
 * - **Instinto de fome:** fraco com a fome alta e cada vez mais forte
 *   conforme ela cai; leva-a sozinha ao comível mais perto (que ela não
 *   recusa) e a faz ignorar os comandos que a afastam dele.
 * - **Recusa em graus:** cada vez que passa mal com uma espécie, o grau
 *   sobe; para comer o recusado, só marcado e com afinidade acima do limiar
 *   do grau.
 */

import { clamp01Seguro } from './rng';

export interface DefsInstinto {
  /** Abaixo desta fome (fração da caixa) o instinto existe; acima é zero. */
  inicio: number;
  /** Raio (m) em que ela enxerga comida com o instinto fraco e com ele cheio. */
  raio_min_m: number;
  raio_max_m: number;
  /** A força a partir da qual ela desvia sozinha para o comível. */
  forca_desvia: number;
  /** Segundos reais entre as procuras (a procura custa: chunks de fruto). */
  procura_s: number;
  /** A ida sozinha desiste depois de `ida_prazo_s` s reais e evita aquele alvo por `ida_evita_s`. */
  ida_prazo_s: number;
  ida_evita_s: number;
  /** Sono zerado: raio (m) da procura de copa e prazo (s reais) até desmaiar onde está. */
  abrigo_raio_m: number;
  abrigo_copa: number;
  abrigo_prazo_s: number;
}

export interface DefsAfinidade {
  inicial: number;
  /** Ganhos pontuais por necessidade baixa atendida (comer, beber, dormir). */
  atendida: number;
  /** Trecho abaixo disto, na hora de atender, conta como necessidade atendida. */
  atendida_abaixo: number;
  /** Ganho por dia de jogo andando junto. */
  explorar_dia: number;
  /** Perda por dia de jogo e por trecho abaixo de `baixo`. */
  baixo_dia: number;
  baixo: number;
  /** Comandos demais: mais de `comandos_max` em `comandos_janela_s` s reais; cada um a mais custa `comando_demais`. */
  comandos_max: number;
  comandos_janela_s: number;
  comando_demais: number;
  /** Mandar comer o recusado: perda quando ela obedece (veneno) e quando recusa. */
  recusado_obedece: number;
  recusado_recusa: number;
  /** O sono controlado: com o sono acima de `sono_controlado`, soma `bonus_sono`. */
  sono_controlado: number;
  bonus_sono: number;
  /** Efetiva a partir disto: ela vai sozinha à comida marcada. */
  seguir_marca: number;
  /** Efetiva abaixo disto: hesita no traço (até `hesita_max_s`) e larga a rota com chance até `larga_max`. */
  hesita_abaixo: number;
  hesita_max_s: number;
  larga_max: number;
  /** Limiar de afinidade efetiva para obedecer comer o recusado, por grau (1, 2, 3+). */
  recusa_limiar: number[];
  /** Valores do botão de teste (NORMAL não força). */
  teste: { alta: number; baixa: number };
}

// --------------------------------------------------------------- afinidade

export type Atendida = 'comer' | 'beber' | 'dormir';

export class Afinidade {
  valor: number;
  /** Instantes (s reais) dos últimos comandos, para "comandos demais". */
  private comandos: number[] = [];
  private agoraS = 0;

  constructor(private readonly d: DefsAfinidade) {
    this.valor = d.inicial;
  }

  /**
   * Um passo: `dias` de jogo (já com o relógio de teste), `dtReal` em s reais.
   * `trechos` são fome, sede e sono (fração da caixa); `andando` = explorando junto.
   */
  passo(dias: number, dtReal: number, trechos: readonly number[], andando: boolean): void {
    this.agoraS += Math.max(0, dtReal);
    let dv = 0;
    for (const t of trechos) if (t < this.d.baixo) dv -= this.d.baixo_dia * dias;
    if (andando) dv += this.d.explorar_dia * dias;
    this.valor = clamp01Seguro(this.valor + dv);
  }

  /** Uma necessidade atendida: sobe só se o trecho estava baixo. */
  atender(_o: Atendida, trechoAntes: number): boolean {
    if (trechoAntes >= this.d.atendida_abaixo) return false;
    this.valor = clamp01Seguro(this.valor + this.d.atendida);
    return true;
  }

  /** Um comando do jogador: além de `comandos_max` na janela, desce um pouco. */
  comando(): void {
    const j = this.d.comandos_janela_s;
    this.comandos.push(this.agoraS);
    while (this.comandos.length && this.agoraS - this.comandos[0] > j) this.comandos.shift();
    if (this.comandos.length > this.d.comandos_max) this.valor = clamp01Seguro(this.valor - this.d.comando_demais);
  }

  /** Mandou comer o recusado: `obedeceu` (comeu o que faz mal) desce mais. */
  mandouRecusado(obedeceu: boolean): void {
    this.valor = clamp01Seguro(this.valor - (obedeceu ? this.d.recusado_obedece : this.d.recusado_recusa));
  }

  /** A afinidade que vale agora: o sono controlado soma um bônus temporário. */
  efetiva(sono: number): number {
    return clamp01Seguro(this.valor + (sono >= this.d.sono_controlado ? this.d.bonus_sono : 0));
  }
}

/** Ela vai sozinha até a comida marcada? */
export function segueMarca(efetiva: number, d: DefsAfinidade): boolean {
  return efetiva >= d.seguir_marca;
}

/**
 * O traço com afinidade baixa: `esperaS` parada antes de sair (hesita) e se
 * larga a rota no meio (`larga`, com o sorteio `r`). Afinidade alta: segue na
 * hora. Nunca trava o jogo: a espera tem teto e a maioria dos traços vale.
 */
export function hesitacaoDoTraco(efetiva: number, r: number, d: DefsAfinidade): { esperaS: number; larga: boolean } {
  if (efetiva >= d.hesita_abaixo) return { esperaS: 0, larga: false };
  const k = clamp01Seguro((d.hesita_abaixo - efetiva) / d.hesita_abaixo);
  return { esperaS: k * d.hesita_max_s, larga: r < k * d.larga_max };
}

// ---------------------------------------------------------------- recusas

/** Recusa em graus por espécie (memória da vida: a morte zera). */
export class Recusas {
  private readonly graus = new Map<string, number>();

  grau(especie: string): number {
    return this.graus.get(especie) ?? 0;
  }

  /** Passou mal com a espécie: o grau sobe. */
  passouMal(especie: string): number {
    const g = this.grau(especie) + 1;
    this.graus.set(especie, g);
    return g;
  }

  /** Ela recusa a espécie quando não foi mandada (o instinto a ignora). */
  recusa(especie: string): boolean {
    return this.grau(especie) > 0;
  }

  /** Mandada (marcada), ela obedece com a afinidade efetiva acima do limiar do grau. */
  obedece(especie: string, efetiva: number, d: DefsAfinidade): boolean {
    const g = this.grau(especie);
    if (g <= 0) return true;
    const l = d.recusa_limiar;
    return efetiva >= l[Math.min(g, l.length) - 1];
  }

  estado(): Record<string, number> {
    return Object.fromEntries(this.graus);
  }

  /** E5c: volta do save (graus inteiros > 0). */
  importar(graus: Record<string, number>): void {
    this.graus.clear();
    for (const [k, g] of Object.entries(graus ?? {})) if (Number.isFinite(g) && g >= 1) this.graus.set(k, Math.floor(g));
  }
}

// ---------------------------------------------------------------- instinto

/** Força do instinto de fome (0..1): zero acima de `inicio`, cheia com a fome zerada. */
export function forcaInstinto(fome: number, d: DefsInstinto): number {
  if (fome >= d.inicio) return 0;
  return clamp01Seguro((d.inicio - fome) / d.inicio);
}

/** Até onde ela enxerga comida com esta força. */
export function raioDoInstinto(forca: number, d: DefsInstinto): number {
  return d.raio_min_m + (d.raio_max_m - d.raio_min_m) * clamp01Seguro(forca);
}

/**
 * Um comando que a afasta da comida do instinto é ignorado? `dirComando` é
 * para onde o traço leva, `dirComida` para onde está a comida (qualquer
 * escala); afasta quando o ângulo passa de 90°. Ignora com chance = força.
 */
export function ignoraComando(forca: number, dirComando: { x: number; y: number }, dirComida: { x: number; y: number } | null, r: number): boolean {
  if (!dirComida || forca <= 0) return false;
  const dot = dirComando.x * dirComida.x + dirComando.y * dirComida.y;
  if (dot >= 0) return false;
  return r < forca;
}

export type Ida = { ir: false } | { ir: true; por: 'marca' | 'instinto' };

/**
 * Ela vai sozinha até a comida? Pela MARCA, com a afinidade efetiva alta (ou o
 * sono controlado) e sem recusar a espécie marcada; pelo INSTINTO, com a força
 * acima de `forca_desvia` e um comível que ela não recusa à vista. Ocupada
 * (apagada, dormindo, num traço do jogador) ou saciada, não vai.
 */
export function decidirIda(c: {
  ocupada: boolean;
  saciada: boolean;
  marcada: { especie: string } | null;
  instinto: { especie: string } | null;
  forca: number;
  efetiva: number;
  recusas: Recusas;
  /** Bebendo, ou com sede e na beira: o instinto espera ela acabar (a marca do jogador, não). */
  bebe: boolean;
}, di: DefsInstinto, da: DefsAfinidade): Ida {
  if (c.ocupada || c.saciada) return { ir: false };
  if (c.marcada && segueMarca(c.efetiva, da) && c.recusas.obedece(c.marcada.especie, c.efetiva, da)) return { ir: true, por: 'marca' };
  if (!c.bebe && c.instinto && c.forca >= di.forca_desvia && !c.recusas.recusa(c.instinto.especie)) return { ir: true, por: 'instinto' };
  return { ir: false };
}

/**
 * Ela morde o comível ao alcance? Marcado: se não recusa ou obedece pelo grau.
 * Sem marca: só com o instinto ativo e se não recusa a espécie. Sem marca nem
 * instinto, parar perto não come (a marca é o jeito de mandar comer).
 */
export function decidirMordida(c: {
  especie: string;
  marcada: boolean;
  forca: number;
  efetiva: number;
  recusas: Recusas;
}, da: DefsAfinidade): 'morde' | 'recusa' | 'nada' {
  if (c.marcada) return c.recusas.obedece(c.especie, c.efetiva, da) ? 'morde' : 'recusa';
  if (c.forca <= 0) return 'nada';
  return c.recusas.recusa(c.especie) ? 'nada' : 'morde';
}

// ----------------------------------------------------------------- dormir

/**
 * Sono zerado: ela procura a copa mais perto e deita; se não achar, ou se
 * demorar mais que o prazo, desmaia onde estiver.
 */
export function decidirApagar(c: { abrigo: boolean; procurandoS: number; chegou: boolean }, d: DefsInstinto): 'procura' | 'deita' {
  if (c.chegou || !c.abrigo) return 'deita';
  return c.procurandoS >= d.abrigo_prazo_s ? 'deita' : 'procura';
}
