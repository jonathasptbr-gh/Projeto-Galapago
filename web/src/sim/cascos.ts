/**
 * OS CASCOS NO CHÃO (docs/guias/peso.md#cascos-no-chão): o pesado deixa um buraco do tamanho da pata em
 * cada pisada; a que desliza risca um sulco. A fundura sai do peso sobre a área da pata e do chão; some com o tempo, e mais depressa na chuva. Em metros.
 */
import dados from '../../../dados/cascos.json';
import type { Rgb } from './cor';
import type { FundoDaAgua } from './cor_do_chao';
import { clamp, clamp01 } from './rng';

export type ChaoDoCasco = keyof typeof dados.chao;
/** A pata de quem afunda o chão (`casco`, em corpos.json), em metros; o peso é o `kg` do animal. */
export interface DadosDoCasco { readonly largo_m: number; readonly longo_m: number }
/** Uma pata que desliza no chão agora. */
export interface Deslize { /** Sempre o mesmo número para a mesma pata. */ readonly pata: number; /** Onde ela está: metros de mundo. */ readonly x: number; readonly z: number; /** Quanto ela carrega, de 0 a 1. */ readonly forca: number }
/** Como ele vinha quando pisou. */
export type JeitoDePisar = keyof typeof dados.jeitos;
/** O que há sob a pata, de 0 a 1. */
export interface SobOCasco { readonly lama: number; readonly laje: boolean; readonly rocha: number; /** Pedrinha solta. */ readonly solta: number; readonly areia: number; readonly capim: boolean }

/** Uma marca. `id` a escolhe entre os desenhos. */
export interface Casco {
  readonly x: number; readonly y: number; readonly z: number;
  readonly rumo: number;
  /** Quanto o chão sobe por metro, em x e em z. */
  readonly sobe: readonly [number, number];
  readonly largo: number; readonly longo: number;
  readonly fundo: number; readonly borda: number; readonly escuro: number;
  /** Quanto a terra mexida cobre a cor do chão. */
  readonly cobre: number;
  /** A de quem anda: conta à parte, para não tomar o lugar das fundas. */
  readonly leve: boolean;
  /** É um sulco: `longo` vai do meio da pata onde travou ao meio dela onde está, e `x`, `z` é o meio dele. */
  readonly sulco?: { /** A fundura no fim, em partes da do começo, e a cor de lá. */ readonly fim: number; readonly cor: Readonly<Rgb>; /** A ponta é a da pata, e não a emenda com outro trecho. */ readonly comeca: boolean; readonly termina: boolean };
  readonly cor: Readonly<Rgb>;
  readonly meiaVidaH: number;
  readonly id: number;
  /** De 1 a 0, conforme se desfaz. */
  forca: number;
}

/** O que há sob a pata quando a água cobre o chão: o da margem vira o fundo aos poucos. O lodo e a folha podre são lama; a areia e a terra das plantas, terra; o do rio e o de pedra, cascalho. */
export function comFundo(s: SobOCasco, f: FundoDaAgua): SobOCasco {
  const vira = (seco: number, fundo: number): number => seco + (fundo - seco) * f.quanto;
  return {
    lama: vira(s.lama, Math.min(1, f.lama + f.folhas)), laje: s.laje || f.laje > 0.5, rocha: vira(s.rocha, 0),
    solta: vira(s.solta, clamp01(1 - f.lama - f.folhas - f.plantas - f.areia)), areia: vira(s.areia, 0), capim: s.capim && f.quanto < 0.5,
  };
}

/** O chão que o casco abre; `null` na pedra e na rocha, que não guardam marca (regra do operador). */
export function chaoDoCasco(s: SobOCasco): ChaoDoCasco | null {
  if (s.laje || s.rocha >= (s.capim ? 0.9 : 0.5)) return null;
  if (s.lama > 0.3) return 'lama';
  if (s.capim) return 'grama';
  return s.solta > 0.25 || s.areia > 0.4 ? 'cascalho' : 'terra';
}

/** Quanto da fundura resta ao sulco depois de deslizar `m` metros: crava ao travar e vai subindo. */
export const fundoDoSulco = (m: number): number => dados.sulco.fim + (1 - dados.sulco.fim) * Math.exp(-m / dados.sulco.larga_m);

/** A fundura e a borda (m) do casco nesse chão. O peso conta pela raiz: o dobro dele na mesma pata não afunda o dobro. */
export function fundura(c: DadosDoCasco, kg: number, chao: ChaoDoCasco, jeito: JeitoDePisar): { fundo: number; borda: number } {
  const k = Math.sqrt(kg / (c.largo_m * c.longo_m) / dados.base_kg_m2) * dados.jeitos[jeito].fundo, d = dados.chao[chao];
  return { fundo: d.fundo_m * k, borda: d.borda_m * k };
}

/** O que se lê do chão onde a pata está. */
export type LugarDoCasco = Pick<Casco, 'x' | 'y' | 'z' | 'sobe' | 'cor'>;
type Trecho = { -readonly [k in keyof Casco]: Casco[k] } & { sulco: { fim: number; cor: Readonly<Rgb>; comeca: boolean; termina: boolean } };
/** O sulco de uma pata: `de` onde começou, `ate` a ponta a que chegou. */
interface Aberto { m: Trecho; readonly chao: ChaoDoCasco; readonly de: LugarDoCasco; ate: LugarDoCasco; /** Quanto já deslizou (m) desde que travou. */ anda: number; readonly cheio: number; /** A pata tornou a ele, em vez de o estar abrindo. */ volta: boolean }
/** Este ponto já está riscado por ele? No que a pata abre agora, passar da ponta é crescer; naquele a que ela tornou, ainda não. */
function riscado({ m, de, ate, volta }: Aberto, { x, z }: LugarDoCasco): boolean {
  const dx = ate.x - de.x, dz = ate.z - de.z, l = Math.hypot(dx, dz), c = l ? dx / l : 1, s = l ? dz / l : 0, ao = (x - de.x) * c + (z - de.z) * s, lado = (z - de.z) * c - (x - de.x) * s, folga = m.largo / 2;
  return (volta || (l > folga && ao < l)) && Math.hypot(ao - clamp(ao, 0, l), lado) < folga;
}
/** O trecho se fecha e outro continua quando o caminho entorta mais que isto (m). */
const ENTORTA_M = 0.03;
/** Mais longe que isto (m) num passo, a pata não deslizou: apareceu lá. */
const SALTA_M = 1;
/** Os sulcos de cada pata a que ela pode tornar. */
const LEMBRA = 12;

export class Cascos {
  private readonly vivas: Casco[] = [];
  private readonly abertos = new Map<number, Aberto>();
  /** Os de cada pata, do mais novo ao mais velho: quem derrapa no lugar torna a passar neles. */
  private readonly feitos = new Map<number, readonly Aberto[]>();
  private proximo = 0;
  /** Sobe a cada marca que entra ou sai, ou que desbotou o bastante para se ver. */
  versao = 0;
  private desbotou = 0;
  constructor(private readonly fundas = dados.max, private readonly leves = dados.leves) {}
  /** Quantas há, no máximo. */
  get max(): number { return this.fundas + this.leves; }
  /** Da mais velha à mais nova. */
  get lista(): readonly Casco[] { return this.vivas; }

  marcar(c: DadosDoCasco, kg: number, chao: ChaoDoCasco, jeito: JeitoDePisar, onde: LugarDoCasco & Pick<Casco, 'rumo'>): void {
    const { escuro, cobre, dura_h } = dados.chao[chao];
    this.entrar({ ...onde, ...fundura(c, kg, chao, jeito), escuro, cobre: cobre * dados.jeitos[jeito].cobre, largo: c.largo_m, longo: c.longo_m, leve: jeito === 'anda', meiaVidaH: dura_h * dados.jeitos[jeito].dura, id: this.proximo++, forca: 1 });
  }
  private entrar(m: Casco): void {
    const destas = this.vivas.filter((o) => o.leve === m.leve);
    if (destas.length >= (m.leve ? this.leves : this.fundas)) this.vivas.splice(this.vivas.indexOf(destas[0]), 1);
    this.vivas.push(m);
    this.versao++;
  }
  /** Saem as que não `ficam`. */
  peneirar(ficam: (m: Casco) => boolean): void {
    const n = this.vivas.length;
    this.vivas.splice(0, n, ...this.vivas.filter(ficam));
    if (this.vivas.length < n) this.versao++;
  }

  /** A `pata` que desliza está `em`: abre o sulco dela, ou o leva até ali. `forca`: quanto ela carrega (0 a 1). Em `chao` nulo, fecha. */
  deslizar(c: DadosDoCasco, kg: number, pata: number, chao: ChaoDoCasco | null, forca: number, em: LugarDoCasco): void {
    if (!chao) return this.soltar(pata);
    const vale = (o: Aberto | undefined): o is Aberto => !!o && this.vivas.includes(o.m), aberto = this.abertos.get(pata), a = vale(aberto) ? aberto : null;
    // Recuou além do começo.
    const atras = !!a && (em.x - a.de.x) * (a.ate.x - a.de.x) + (em.z - a.de.z) * (a.ate.z - a.de.z) < 0;
    const ja = a && riscado(a, em) && a.chao === chao ? a : !a || a.volta || atras || a.chao !== chao ? (this.feitos.get(pata) ?? []).find((o) => vale(o) && o.chao === chao && riscado(Object.assign(o, { volta: true }), em)) : null;
    if (ja) {
      if (ja.m.forca < 0.98) this.versao++;
      ja.m.forca = 1;
      this.abertos.set(pata, ja);
      return;
    }
    if (!a) return this.abrir(c, kg, pata, chao, forca, em, em, 0);
    if (atras) {
      const perto = Math.hypot(em.x - a.de.x, em.z - a.de.z) < SALTA_M;
      if (perto) a.m.sulco.comeca = false;
      // Outro, do mesmo começo para trás, sem ponta na emenda.
      return this.abrir(c, kg, pata, chao, forca, perto ? a.de : em, em, perto ? 1e-6 : 0);
    }
    const dx = em.x - a.ate.x, dz = em.z - a.ate.z, passo = Math.hypot(dx, dz);
    if (passo < 0.01) return;
    const tx = em.x - a.de.x, tz = em.z - a.de.z, longo = Math.hypot(tx, tz), torto = Math.abs((a.ate.x - a.de.x) * tz - (a.ate.z - a.de.z) * tx) / (longo || 1), muda = chao !== a.chao || torto > ENTORTA_M;
    // Saiu de lado de um a que tinha tornado, ou apareceu longe: é outro, e não a continuação.
    if (passo > SALTA_M || (a.volta && muda)) return this.abrir(c, kg, pata, chao, forca, em, em, 0);
    if (muda || longo > dados.sulco.trecho_m) {
      a.m.sulco.termina = false;
      return this.abrir(c, kg, pata, chao, forca, a.ate, em, a.anda);
    }
    this.levar(a, forca, em, passo);
  }
  /** A pata soltou: o sulco fica como está. */
  soltar(pata: number): void { this.abertos.delete(pata); }

  private abrir(c: DadosDoCasco, kg: number, pata: number, chao: ChaoDoCasco, forca: number, de: LugarDoCasco, em: LugarDoCasco, anda: number): void {
    const { escuro, cobre, dura_h } = dados.chao[chao], f = fundura(c, kg, chao, 'corre'), k = dados.sulco.fundo * dados.sulco.chao[chao];
    const m: Trecho = {
      ...de, rumo: 0, fundo: f.fundo * k * fundoDoSulco(anda) * forca, borda: f.borda * Math.sqrt(k * forca), escuro, cobre, largo: c.largo_m, longo: 0, leve: false, meiaVidaH: dura_h, id: this.proximo++, forca: 1,
      sulco: { fim: 1, cor: de.cor, comeca: anda === 0, termina: true },
    };
    const a: Aberto = { m, chao, de, ate: de, anda, cheio: f.fundo * k, volta: false };
    this.abertos.set(pata, a);
    this.feitos.set(pata, [a, ...(this.feitos.get(pata) ?? [])].slice(0, LEMBRA));
    this.entrar(m);
    if (em !== de) this.levar(a, forca, em, Math.hypot(em.x - de.x, em.z - de.z));
  }
  private levar(a: Aberto, forca: number, em: LugarDoCasco, passo: number): void {
    const { m, de } = a, dx = em.x - de.x, dz = em.z - de.z, longo = Math.hypot(dx, dz) || 1e-3, c = dx / longo, s = dz / longo;
    a.ate = em;
    a.volta = false;
    a.anda += passo;
    // Ao longo, a subida é a das duas pontas; de lado, a do chão.
    const sobe = (em.y - de.y) / longo, lado = ((de.sobe[1] + em.sobe[1]) * c - (de.sobe[0] + em.sobe[0]) * s) / 2;
    Object.assign(m, { x: (de.x + em.x) / 2, y: (de.y + em.y) / 2, z: (de.z + em.z) / 2, rumo: Math.atan2(dz, dx), longo, sobe: [sobe * c - lado * s, sobe * s + lado * c] });
    m.sulco.cor = em.cor;
    m.sulco.fim = m.fundo > 0 ? (a.cheio * fundoDoSulco(a.anda) * forca) / m.fundo : 1;
    this.versao++;
  }

  /** `s`: segundos do calendário; `chuva`: a de agora (0 a 1), que não alcança a marca `submersa`. */
  passo(s: number, chuva: number, submersa: (m: Casco) => boolean): void {
    if (!(s > 0) || !this.vivas.length) return;
    const seca = s / 3600, chove = seca * (1 + dados.chuva * clamp01(chuva));
    let n = 0;
    for (const m of this.vivas) {
      m.forca *= 0.5 ** ((chove > seca && !submersa(m) ? chove : seca) / m.meiaVidaH);
      if (m.forca >= dados.some_abaixo) this.vivas[n++] = m;
    }
    this.desbotou += chove;
    if (n === this.vivas.length && this.desbotou < 0.1) return;
    this.vivas.length = n;
    this.desbotou = 0;
    this.versao++;
  }
}
