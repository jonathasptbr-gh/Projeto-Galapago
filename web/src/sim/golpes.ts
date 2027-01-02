/**
 * OS GOLPES DO CORPO (docs/guias/golpes.md): o que um toque, a corrida e o bote fazem a quem está perto, pelos dados do
 * animal (`dados/golpes.json`). Aqui não se sabe que animal é, nem o que é o alvo. Lógica pura, em metros de mundo; quem põe
 * os alvos e a boca no lugar é `sistemas/golpes`.
 */
import DADOS from '../../../dados/golpes.json';
import type { AlvoDeGolpe, CadaAlvo, TipoDeAlvo } from './alvos';
import { type Animal, medidasDe } from './animal';
import { clamp01, smoothstep } from './rng';
import type { Vec2 } from './vec';

export type PoseDeGolpe = 'mordida' | 'copia' | 'cabecada';
interface Golpe {
  readonly alcance_m: number;
  readonly alto_m: number;
  readonly atinge: readonly TipoDeAlvo[];
  /** `arremessa`: tudo o que está à frente, de uma vez; o que é de arrastar, pelo peso de quem bate. */
  readonly faz: 'segura' | 'derruba' | 'arremessa';
  readonly forca_m_s: number;
  readonly zonzo_s: number;
}
/** O gesto de um toque: a pose e os tempos dela. */
interface Gesto {
  readonly pose: PoseDeGolpe;
  readonly preparo_s: number;
  readonly volta_s: number;
  readonly pausa_s: number;
}
export interface GolpeDoToque extends Golpe, Gesto {
  readonly leque_graus: number;
  /** O que não sai do lugar: com que passo ela chega a boca até ele, e por quanto tempo puxa. */
  readonly chega_m_s: number;
  readonly puxa_s: number;
  /** `arremessa`: do meio dele à testa no golpe, e a meia largura dela (m). Só voa o que ela toca: no preparo ele avança (ou recua), com passo de até `chega_m_s`, até ela chegar. */
  readonly testa_m?: number;
  readonly meia_testa_m?: number;
}
/** O toque que não procura ninguém: no fim do preparo sai o evento `golpe:<faz>`, e quem o lê faz o resto. */
export interface GestoDoToque extends Gesto { readonly faz: 'camufla' }
const procura = (g: GolpeDoToque | GestoDoToque): g is GolpeDoToque => g.faz !== 'camufla';
export interface GolpesDoAnimal {
  readonly toque?: GolpeDoToque | GestoDoToque;
  readonly corrida?: Golpe;
  readonly bote?: Golpe & { readonly pouso_m: number };
  readonly peso_kg?: number;
  /** `passo` e `giro`: com nada, com `livre_kg`, com `leva_kg` e com `maximo_kg`. */
  readonly carrega?: { readonly livre_kg: number; /** Até isto vai com ela, para a frente; daí a `maximo_kg`, ela arrasta de costas. */ readonly leva_kg: number; readonly maximo_kg: number; readonly passo: readonly [number, number, number, number]; readonly giro: readonly [number, number, number, number] };
}
const SEM_GOLPES: GolpesDoAnimal = {};
/** O que a boca leva, nos dados: em partes do peso do animal. */
interface EmPesos { readonly livre: number; readonly leva: number; readonly maximo: number; readonly passo: readonly [number, number, number, number]; readonly giro: readonly [number, number, number, number] }
const DELES = new Map(Object.entries(DADOS.animais as unknown as Record<string, Omit<GolpesDoAnimal, 'carrega' | 'peso_kg'> & { readonly carrega?: EmPesos }>).map(([animal, { carrega: c, ...golpes }]): [string, GolpesDoAnimal] => {
  const kg = medidasDe(animal as Animal).kg ?? 0;
  return [animal, { ...golpes, peso_kg: kg, ...(c ? { carrega: { livre_kg: c.livre * kg, leva_kg: c.leva * kg, maximo_kg: c.maximo * kg, passo: c.passo, giro: c.giro } } : {}) }];
}));
export const golpesDe = (animal: Animal): GolpesDoAnimal => DELES.get(animal) ?? SEM_GOLPES;

/** Quem golpeia, neste quadro. */
export interface QuemGolpeia {
  x: number;
  z: number;
  /** Para onde olha (unitário). */
  rx: number;
  rz: number;
  /** Do meio dele ao focinho (m), e quanto está acima do chão (m). */
  adiante: number;
  alto: number;
  /** Não anda: pode virar-se para o alvo. */
  parado: boolean;
  /** Quer andar, e o que está no caminho não deixa. */
  barrado?: boolean;
  /** Corre de verdade; salta o bote; acabou de pousar dele. */
  corre: boolean;
  bote: boolean;
  pousou: boolean;
  /** Onde a boca está agora, e a que altura do chão. */
  boca: { x: number; z: number; alto: number };
  /** Está no mesmo chão que ela, sem nada entre os dois? */
  alcanca(a: AlvoDeGolpe): boolean;
}

/** O alvo andou enquanto o golpe saía: até isto (m) além do alcance ele ainda pega. */
const FOLGA_M = 0.35;
/** Em quanto tempo (s) quem é pego chega à boca. */
const A_BOCA_S = 0.12;
/** Quanto o esbarrão joga para o lado, em partes do que joga para a frente. */
const DE_LADO = 0.7;
/** Na cabeçada, quanto do lado em que o alvo está entra no rumo em que ele sai. */
const PARA_O_LADO = 0.5;
/** Ele avança para a cabeçada quando falta esta parte do preparo, e chega isto (s) antes do golpe: o corpo que se vê vem um quadro atrás. A `TOCA_M` (m), a testa já encosta. */
const INVESTE = 0.6, CHEGA_S = 0.04, TOCA_M = 0.08;
/** E só com o alvo a menos disto (cosseno) do rumo dele; até lá, se vira por no máximo isto (s). */
const INVESTE_DE_FRENTE = 0.9, VIRA_S = 0.8;
/** Mais perto que isto (m) do meio dela, o alvo não tem lado: ela não se vira. */
const DEBAIXO_M = 0.3;
/** O que não se leva de um bote ela ainda encara a isto (m), e recua até a boca chegar nele. */
const ENCARA_M = 0.1;
/** O raio do bicho tem folga para a mordida: o corpo que se vê é esta parte dele. */
const NO_BICHO = 0.3;
/** Os alvos grandes se procuram com esta folga (m) a mais. */
const RAIO_MAIOR = 0.6;
/** O pesado demais: a boca o pega por cima, do lado dela, a esta altura da curva da casca (rad). */
const PEGA = 0.9, PEGA_LADO = Math.cos(PEGA), PEGA_ALTO = Math.sin(PEGA);
/** A boca baixa alcança isto, em partes do que vai do meio dela ao focinho, e de pescoço esticado, isto: o tronco desenhado é torto, e o que a barra é reto. Ela chega até faltar só isto (m), de frente (cosseno); barrada tanto (s), ou ao fim de tanto, morde se alcança, ou desiste. */
const MORDE = 0.62, ESTICADA = 1.3, NA_BOCA_M = 0.04, DE_FRENTE = 0.985, SEM_ANDAR_S = 0.1, DESISTE_S = 1.6;
/** Os puxões, e quanto da força fica entre um e outro. */
const PUXOES = 2, ENTRE = 0.25;
/** A força (0 a 1) na parte `u` da puxada: cada puxão cresce, segura e afrouxa; o último solta. */
function forcaDoPuxao(u: number): number {
  const n = Math.min(PUXOES - 1, Math.floor(u * PUXOES)), v = u * PUXOES - n, de = n > 0 ? ENTRE : 0, ate = n < PUXOES - 1 ? ENTRE : 0;
  return v < 0.7 ? de + (1 - de) * smoothstep(0, 0.4, v) : ate + (1 - ate) * (1 - smoothstep(0.7, 1, v));
}
/** Arrastando: o mais depressa (m/s) que o que ficara preso volta à boca; quanto da força se vê nela andando e parada; o que fica preso além disto (m) da boca escapa já, e além do outro (m), depois de tanto (s) andando sem ele. */
const VEM_M_S = 2.5, ARRASTA = 0.55, SEGURA = 0.15, ESCAPA_M = 0.3, ESTICA_M = 0.05, ESCAPA_S = 0.9;
/** Com o que arrasta ficando para trás, sobra pelo menos isto do passo. */
const PASSO_PRESA = 0.1;
/** Em quanto tempo (s) a boca que pegou o que se ergue sobe com ele, e em quanto deixa o que soltou. */
const ERGUE_S = 0.35, DEIXA_S = 0.2;
/** Sem o dedo nela, o que há na pedra perde (m) para o bicho e o tronco ao alcance. */
const PEDRA_POR_ULTIMO = 2;
/** A boca presa no que não sai do lugar: onde (m, mundo), com quanta força puxa e quanto ela já pegou (0 a 1). */
export interface Puxada { x: number; y: number; z: number; forca: number; firme: number }

export class Golpes {
  /** O que ela leva na boca. */
  preso: AlvoDeGolpe | null = null;
  private presoS = 0;
  private curso: GolpeDoToque | GestoDoToque | null = null;
  private t = 0;
  private bateu = false;
  private pausa = 0;
  private puxa = 0;
  /** O que ela puxa sem levar: para onde (unitário), quanto falta (m) para a boca chegar, há quanto (s) tenta (`NaN`, já chegou), o que devia faltar agora se nada a barrasse e há quanto (s) algo a barra. */
  private pesado: AlvoDeGolpe | null = null;
  private readonly rumo: Vec2 = { x: 0, y: 0 };
  private falta = 0;

  /** Este golpe leva o corpo até o alvo (correndo, não: ele segue, e acerta o que a testa tocar); e há quanto (s) se vira para ele. */
  private investe = false;
  private viraS = 0;
  private tentaS = NaN;
  private devia = NaN;
  private barradaS = 0;
  private cedeu = 0;
  private readonly pega: Puxada = { x: 0, y: 0, z: 0, forca: 0, firme: 0 };
  /** Arrastando (0, não): do meio dela ao ponto em que a boca pegou (m); quanto (m) esse ponto ficou para trás dela, e há quanto (s). */
  private braco = 0;
  private estica = 0;
  /** O que a boca esticou (m), do que ela segura até ela. */
  readonly sobra: Vec2 = { x: 0, y: 0 };
  private esticaS = 0;
  /** A boca sai aos poucos do que pegou: erguendo-o, ou tendo-o soltado. */
  private deixaS = 0;
  /** O que o dedo apontou (m), e o alvo do golpe em curso. */
  private ponto: { x: number; z: number } | null = null;
  private alvo: AlvoDeGolpe | null = null;
  private ela: Readonly<QuemGolpeia> | null = null;
  private antes = { x: NaN, z: NaN };
  private deles: GolpesDoAnimal = SEM_GOLPES;

  /** `avisar`: os eventos do corpo. */
  constructor(private readonly avisar: (evento: string) => void) {}

  /** O toque. `ponto`: o chão sob o dedo (m), ou `null`. */
  pedir(animal: Animal, ponto: { x: number; z: number } | null, podeAgora: boolean): string {
    const { toque } = golpesDe(animal);
    if (!toque) return 'recusado: sem golpe';
    if (this.preso) {
      this.largar();
      return 'ok: soltou';
    }
    if (this.curso || this.pausa > 0) return 'recusado: golpe em curso';
    if (!podeAgora) return 'recusado: ocupada';
    if (!procura(toque) && this.ela?.corre) return 'recusado: correndo';
    this.curso = toque;
    this.t = 0;
    this.bateu = false;
    this.ponto = ponto && { ...ponto };
    this.alvo = null;
    this.investe = false;
    this.viraS = 0;
    this.desprender();
    this.avisar(`golpe:${toque.pose}`);
    return 'ok: golpe';
  }
  /** O que ela leva cai onde está. */
  largar(): void {
    const { preso } = this;
    if (!preso) return;
    this.preso = null;
    // Quem arrastava está com a boca longe de onde o corpo a levaria: ela volta aos poucos.
    this.deixaS = this.braco ? DEIXA_S : 0;
    this.braco = this.estica = this.esticaS = 0;
    preso.soltar(this.ela ?? { x: preso.pos.x, z: preso.pos.y });
    this.avisar('golpe:solta');
  }
  private desprender(): void {
    if (this.puxa) this.pesado?.ceder?.(this.rumo, 0);
    this.pesado = null;
    this.puxa = this.falta = this.cedeu = 0;
    this.tentaS = NaN;
  }
  /** Ela mudou de corpo ou de lugar: nada do que fazia continua. */
  parar(): void {
    this.largar();
    this.desprender();
    this.curso = this.alvo = null;
    this.pausa = this.deixaS = 0;
    this.antes.x = NaN;
  }

  /** A pose do golpe, de 0 (repouso) a 1 (o bote da cabeça), e se ainda vai. */
  get pose(): { readonly qual: PoseDeGolpe; readonly quanto: number; readonly indo: boolean } | null {
    const { curso, puxa } = this;
    if (!curso) return null;
    const t = this.t - curso.preparo_s;
    if (t < 0) return { qual: curso.pose, quanto: this.t / curso.preparo_s, indo: true };
    return { qual: curso.pose, quanto: clamp01(1 - (t - puxa) / curso.volta_s), indo: false };
  }
  /** A boca no que não sai do lugar, de quando desce até ele a quando volta. */
  get puxada(): Readonly<Puxada> | null { return ((this.pesado && !this.chegando) || this.braco > 0 || this.deixaS > 0) && this.pega.firme > 0 ? this.pega : null; }
  /** O que ela tem na boca pesa demais para ir à frente: anda de costas, e ele vem. */
  get arrasta(): boolean { return this.braco > 0; }
  /** Onde a boca está, do meio dela (m), enquanto arrasta. */
  get bracoDaBoca(): number { return this.braco; }
  /** Ela vai até o que não sai do lugar, para a boca chegar; e dali até soltar, não sai de onde está. */
  get chegando(): boolean { return this.indoAoPesado || (this.investindo && Math.abs(this.falta) > NA_BOCA_M); }
  private get indoAoPesado(): boolean { return !!this.pesado && !Number.isNaN(this.tentaS); }
  /** No preparo de um golpe que atinge com a testa, com alvo: é ele que leva o corpo até lá. */
  get investindo(): boolean { return this.investe && !!this.alvo && !this.bateu; }
  get finca(): boolean { return this.investindo || (!!this.pesado && !!this.curso && (!this.bateu || this.t < this.curso.preparo_s + this.puxa)); }
  /** O passo (m; para trás, negativo) que ela dá até ele, de no máximo o que anda em `dt`. */
  passoAte(dt: number): number {
    if (!this.chegando || !this.curso || !procura(this.curso)) return 0;
    if (this.investindo) {
      // Recolhido, ele ainda não avança; daí em diante, o que falta se divide pelos quadros até o golpe.
      const resta = this.curso.preparo_s - this.t, mais = this.curso.chega_m_s * dt;
      if (this.falta > 0 && resta > this.curso.preparo_s * INVESTE) return 0;
      const passo = Math.max(-mais, Math.min(mais, this.falta / Math.max(1, Math.ceil((resta - CHEGA_S) / dt - 1e-6))));
      this.falta -= passo;
      return passo;
    }
    const d = Math.max(-1, Math.min(1, this.falta / (this.curso.chega_m_s * dt || 1))) * this.curso.chega_m_s * dt;
    this.falta -= d;
    this.devia = d ? this.falta + d / 2 : NaN;
    return d;
  }
  /** A boca está cheia, ou no meio de um golpe? */
  get ocupa(): boolean { return !!this.preso || !!this.curso; }
  /** Ela leva mais do que pode correr e pular levando, ou puxa o que nem sai do lugar? */
  get pesa(): boolean {
    return this.finca || this.arrasta || (!!this.preso && this.preso.kg > (this.deles.carrega?.livre_kg ?? 0));
  }
  private peso(qual: 'passo' | 'giro'): number {
    const c = this.deles.carrega, { preso } = this;
    if (!c || !preso) return 1;
    const [nada, livre, leva, cheio] = c[qual], ate = c.leva_kg, kg = this.arrasta ? Math.max(preso.kg, ate) : preso.kg;
    if (kg <= c.livre_kg) return nada + (livre - nada) * (kg / c.livre_kg);
    return kg <= ate ? livre + (leva - livre) * clamp01((kg - c.livre_kg) / (ate - c.livre_kg)) : leva + (cheio - leva) * clamp01((kg - ate) / (c.maximo_kg - ate));
  }
  /** Quanto lhe resta da velocidade e da curva com o que leva. */
  get passoCom(): number { return this.peso('passo') * Math.max(PASSO_PRESA, this.solto); }
  /** O que ela arrasta vem (1), ou ficou preso, e a boca está quase a largá-lo (0)? */
  get solto(): number { return clamp01(1 - this.estica / ESCAPA_M); }
  /** Do corpo à boca que segura (m). */
  get ateABoca(): number { return this.braco || (this.ela ? Math.hypot(this.ela.boca.x - this.ela.x, this.ela.boca.z - this.ela.z) : 0); }
  /** Para onde, da boca, vai o que ela reboca. */
  get reboque(): ReturnType<NonNullable<AlvoDeGolpe['atras']>> { return this.preso?.atras?.() ?? null; }
  get giroCom(): number { return this.peso('giro'); }
  /** Para onde ela se vira enquanto o golpe sai, se está parada. */
  encara(saida: Vec2): boolean {
    const { alvo, ela } = this;
    if (!this.curso || this.bateu || !ela || !(ela.parado || this.finca) || !alvo || Math.hypot(alvo.pos.x - ela.x, alvo.pos.y - ela.z) < (this.pesado ? ENCARA_M : DEBAIXO_M)) return false;
    saida.x = alvo.pos.x - ela.x;
    saida.y = alvo.pos.y - ela.z;
    return true;
  }

  passo(dt: number, animal: Animal, ela: Readonly<QuemGolpeia>, cada: CadaAlvo): void {
    this.ela = ela;
    const { toque, corrida, bote } = (this.deles = golpesDe(animal));
    this.pausa = Math.max(0, this.pausa - dt);
    if (this.deixaS > 0) {
      this.deixaS = Math.max(0, this.deixaS - dt);
      this.pega.firme = this.deixaS / (this.preso ? ERGUE_S : DEIXA_S);
      this.preso?.mordido?.(this.pega);
    }
    if (this.preso && this.braco) this.arrastar(dt, this.preso, ela);
    else if (this.preso) {
      this.presoS += dt;
      const { boca } = ela;
      if (!this.preso.levar(boca, boca.alto, this.presoS >= A_BOCA_S ? 1 : 1 - Math.exp((-3 * dt) / A_BOCA_S))) {
        this.largar();
      } else if (this.pesa && ela.alto > 0.3) this.largar();
    }
    if (toque && this.curso) {
      if (procura(this.curso)) this.passoDoToque(dt, this.curso, ela, cada);
      else this.passoDoGesto(dt, this.curso);
    }
    const { antes } = this;
    if (!(Math.hypot(ela.x - antes.x, ela.z - antes.z) < 3)) {
      antes.x = ela.x;
      antes.z = ela.z;
    }
    // De boca cheia ela não derruba ninguém.
    if (!this.preso) {
      if (bote && ela.pousou) this.esbarrar(bote, bote.pouso_m, ela, cada);
      else if (bote && ela.bote) this.esbarrar(bote, bote.alcance_m, ela, cada);
      else if (corrida && ela.corre) this.esbarrar(corrida, corrida.alcance_m, ela, cada);
    }
    antes.x = ela.x;
    antes.z = ela.z;
  }

  private passoDoGesto(dt: number, g: GestoDoToque): void {
    this.t += dt;
    if (!this.bateu && this.t >= g.preparo_s) {
      this.bateu = true;
      this.avisar(`golpe:${g.faz}`);
    }
    if (this.t >= g.preparo_s + g.volta_s) this.acabar(g);
  }
  private passoDoToque(dt: number, g: GolpeDoToque, ela: Readonly<QuemGolpeia>, cada: CadaAlvo): void {
    if (this.t === 0 && !this.pesado && !this.alvo) {
      this.alvo = this.escolher(g, ela, cada);
      if (this.alvo) this.irAoPesado(this.alvo, g);
      this.investe = g.faz === 'arremessa' && !ela.corre;
    }
    // De lado ou de costas para ele, primeiro se vira.
    if (this.investindo && this.t === 0 && this.viraS < VIRA_S && !this.mirarATesta(g, ela, cada) && this.alvo) {
      this.viraS += dt;
      return;
    }
    if (this.indoAoPesado && !this.chegou(dt, g, ela, cada)) return;
    this.t += dt;
    if (this.investindo) this.mirarATesta(g, ela, cada);
    if (!this.bateu && this.t >= g.preparo_s) {
      this.bateu = true;
      if (this.pesado && this.pesado.kg <= (this.deles.carrega?.maximo_kg ?? 0)) {
        this.levarOPesado(this.pesado, ela);
        return;
      }
      if (this.pesado) {
        this.puxa = g.puxa_s;
        this.avisar('golpe:pesado');
        return;
      }
      if (g.faz === 'arremessa') {
        this.arremessar(g, ela, cada);
        return;
      }
      // Ele se mexeu: vale onde está agora. Sem alvo no começo, o que apareceu.
      this.alvo = this.escolher(g, ela, cada, this.alvo, FOLGA_M) ?? null;
      if (this.alvo) this.acertar(this.alvo, g, this.rumoAte(this.alvo, ela));
      else this.avisar('golpe:vazio');
    }
    if (this.pesado) this.puxar(this.pesado, g);
    else if (this.deixaS > 0 && !this.preso) this.pega.forca = 0;
    if (this.t < g.preparo_s + this.puxa + g.volta_s) return;
    this.acabar(g);
  }
  private acabar(g: Gesto): void {
    this.desprender();
    this.curso = this.alvo = null;
    this.pausa = g.pausa_s;
  }
  /** A boca já está nele: o que se ergue sai do chão com ela; o mais pesado, daqui em diante ela arrasta. */
  private levarOPesado(a: AlvoDeGolpe, ela: Readonly<QuemGolpeia>): void {
    const { pega, deles } = this, arrasta = !!a.soPuxado || a.kg > (deles.carrega?.leva_kg ?? 0);
    this.pesado = null;
    a.prender(pega, arrasta);
    this.preso = a;
    this.presoS = this.estica = this.esticaS = this.sobra.x = this.sobra.y = 0;
    this.braco = arrasta ? Math.hypot(pega.x - ela.x, pega.z - ela.z) : 0;
    this.deixaS = arrasta ? 0 : ERGUE_S;
    pega.firme = 1;
    pega.forca = 0;
    this.avisar(`golpe:segura:${a.id}`);
  }
  /** Um quadro de costas: a boca vai com o corpo, e ele, com a boca. O que ficou preso a segura, e acaba escapando: ela nunca fica presa a ele. */
  private arrastar(dt: number, a: AlvoDeGolpe, ela: Readonly<QuemGolpeia>): void {
    const { pega } = this, { boca } = ela, falta = Math.hypot(boca.x - pega.x, boca.z - pega.z), vai = a.levar(boca, boca.alto, Math.min(1, (VEM_M_S * dt) / (falta || 1))) && a.mordido?.(pega);
    this.estica = vai ? Math.max(0, Math.hypot(boca.x - pega.x, boca.z - pega.z) - 1e-3) : Infinity;
    this.sobra.x = boca.x - pega.x;
    this.sobra.y = boca.z - pega.z;
    this.esticaS = ela.barrado || (this.estica > ESTICA_M && !ela.parado) ? this.esticaS + dt : 0;
    pega.firme = 1;
    pega.forca += ((ela.parado ? SEGURA : ARRASTA) - pega.forca) * (1 - Math.exp(-dt / A_BOCA_S));
    if (this.estica <= ESCAPA_M && this.esticaS < ESCAPA_S && ela.alto <= 0.3) return;
    this.largar();
    this.avisar('golpe:escapa');
  }
  /** O que não se leva de um bote: antes de morder, chega a boca até ele. */
  private irAoPesado(a: AlvoDeGolpe, g: Golpe): boolean {
    if (g.faz !== 'segura' || !a.segura || (!a.inteiro && !a.soPuxado && a.kg <= (this.deles.carrega?.leva_kg ?? 0))) return false;
    this.deixaS = 0;
    this.pesado = a;
    this.tentaS = this.barradaS = this.falta = this.t = this.pega.firme = this.pega.forca = 0;
    this.devia = NaN;
    this.bateu = false;
    return true;
  }
  /** Virada para ele e a um passo da boca? O que não dá para alcançar ela larga. */
  private chegou(dt: number, g: GolpeDoToque, ela: Readonly<QuemGolpeia>, cada: CadaAlvo): boolean {
    const a = this.escolher(g, ela, cada, this.pesado, FOLGA_M);
    this.tentaS += dt;
    let desiste = this.tentaS >= DESISTE_S;
    if (a) {
      const dir = this.rumoAte(a, ela), { pega } = this;
      if (!a.casca?.(ela, pega)) {
        pega.x = a.pos.x - dir.x * a.raio * PEGA_LADO;
        pega.z = a.pos.y - dir.y * a.raio * PEGA_LADO;
        pega.y = (a.y ?? 0) + a.raio * PEGA_ALTO;
      }
      const longe = (pega.x - ela.x) * dir.x + (pega.z - ela.z) * dir.y - ela.adiante * MORDE;
      const deFrente = dir.x * ela.rx + dir.y * ela.rz >= DE_FRENTE;
      // Andou menos de metade do passo que pediu.
      this.barradaS = deFrente && Math.abs(longe) > Math.abs(this.devia) ? this.barradaS + dt : 0;
      desiste ||= this.barradaS >= SEM_ANDAR_S;
      this.alvo = a;
      this.falta = deFrente ? longe : 0;
      if (deFrente && Math.abs(longe) <= (desiste ? ela.adiante * (ESTICADA - MORDE) : NA_BOCA_M)) {
        this.rumo.x = -dir.x;
        this.rumo.y = -dir.y;
        this.tentaS = NaN;
        return true;
      }
      if (!desiste) return false;
    }
    this.avisar('golpe:vazio');
    this.acabar(g);
    return false;
  }
  /** A força do puxão agora, e o quanto ele cede a ela: a boca vai junto. */
  private puxar(a: AlvoDeGolpe, g: GolpeDoToque): void {
    const { pega, rumo } = this, t = this.t - g.preparo_s, antes = this.cedeu;
    pega.firme = t < 0 ? this.t / g.preparo_s : clamp01(1 - (t - this.puxa) / g.volta_s);
    pega.forca = t > 0 && t < this.puxa ? forcaDoPuxao(t / this.puxa) : 0;
    this.cedeu = (t > 0 && a.ceder?.(rumo, pega.forca)) || 0;
    pega.x += rumo.x * (this.cedeu - antes);
    pega.z += rumo.y * (this.cedeu - antes);
  }
  private rumoAte(a: AlvoDeGolpe, ela: Readonly<QuemGolpeia>): Vec2 {
    const x = a.pos.x - ela.x, y = a.pos.y - ela.z, l = Math.hypot(x, y);
    return l > 0.05 ? { x: x / l, y: y / l } : { x: ela.rx, y: ela.rz };
  }

  /** O que o dedo apontou; sem ele, o mais perto à frente. `so`: só este. */
  private escolher(g: GolpeDoToque, ela: Readonly<QuemGolpeia>, cada: CadaAlvo, so: AlvoDeGolpe | null = null, folga = 0): AlvoDeGolpe | null {
    const meio = Math.cos(((g.leque_graus / 2) * Math.PI) / 180), { ponto } = this, alcance = g.alcance_m + folga;
    let melhor: AlvoDeGolpe | null = null, nota = Infinity;
    cada(ela.x, ela.z, alcance + RAIO_MAIOR, g.atinge, (a) => {
      if (a.alto > g.alto_m || (so && a.id !== so.id)) return;
      const x = a.pos.x - ela.x, z = a.pos.y - ela.z, d = Math.hypot(x, z), perto = Math.max(0, d - a.raio);
      if (perto > alcance) return;
      const aFrente = d < 0.3 || (x * ela.rx + z * ela.rz) / d >= meio;
      const doDedo = ponto ? Math.hypot(a.pos.x - ponto.x, a.pos.y - ponto.z) - a.raio : Infinity;
      const apontado = doDedo <= DADOS.mira_m && (aFrente || ela.parado);
      if (!apontado && !aFrente && !so) return;
      const n = (apontado ? doDedo : 10 + perto) + (a.miudo ? 100 : 0) + (a.tipo === 'pedra' ? PEDRA_POR_ULTIMO : 0);
      if (n >= nota || !ela.alcanca(a)) return;
      nota = n;
      melhor = a;
    });
    return melhor;
  }

  /** Quanto falta (m) para a testa dar na casca do alvo, onde ele está agora. O que fugiu do alcance, ela larga; fora da frente dele, não se avança. Devolve se já pode bater. */
  private mirarATesta(g: GolpeDoToque, ela: Readonly<QuemGolpeia>, cada: CadaAlvo): boolean {
    this.alvo = this.escolher(g, ela, cada, this.alvo, FOLGA_M);
    const dir = this.alvo && this.rumoAte(this.alvo, ela), deFrente = !!dir && dir.x * ela.rx + dir.y * ela.rz >= INVESTE_DE_FRENTE;
    this.falta = this.alvo && deFrente ? Math.hypot(this.alvo.pos.x - ela.x, this.alvo.pos.y - ela.z) - this.alvo.raio * (this.alvo.tipo === 'bicho' ? NO_BICHO : 1) - (g.testa_m ?? 0) : 0;
    return deFrente || (!!this.alvo && Math.hypot(this.alvo.pos.x - ela.x, this.alvo.pos.y - ela.z) < DEBAIXO_M);
  }
  /** Tudo o que a testa toca, do peito dele à ponta dela, sai para a frente, e um pouco para o lado em que está. */
  private arremessar(g: GolpeDoToque, ela: Readonly<QuemGolpeia>, cada: CadaAlvo): void {
    const meia = g.meia_testa_m ?? 0, longe = (g.testa_m ?? g.alcance_m) - meia, x0 = ela.x + ela.rx * longe, z0 = ela.z + ela.rz * longe;
    let acertou = false;
    cada(x0, z0, longe + meia + RAIO_MAIOR, g.atinge, (a) => {
      const x = a.pos.x - ela.x, z = a.pos.y - ela.z, frente = x * ela.rx + z * ela.rz, u = Math.max(0, Math.min(longe, frente));
      if (a.alto > g.alto_m || frente < 0 || Math.hypot(x - ela.rx * u, z - ela.rz * u) > meia + a.raio + TOCA_M || !ela.alcanca(a)) return;
      const dele = this.rumoAte(a, ela), dx = ela.rx + dele.x * PARA_O_LADO, dy = ela.rz + dele.y * PARA_O_LADO, l = Math.hypot(dx, dy) || 1;
      a.empurrar({ x: dx / l, y: dy / l }, g.forca_m_s, g.zonzo_s, this.deles.peso_kg);
      this.avisar(`golpe:acerto:${a.id}`);
      acertou = true;
    });
    if (!acertou) this.avisar('golpe:vazio');
  }
  private acertar(a: AlvoDeGolpe, g: Golpe, dir: Vec2): void {
    if (g.faz === 'derruba' || !a.segura) {
      // O que é de arrastar só se move na boca.
      if (a.tipo === 'bicho') a.empurrar(dir, g.forca_m_s, g.zonzo_s);
      this.avisar(`golpe:acerto:${a.id}`);
    } else if (!this.irAoPesado(a, g)) {
      a.prender();
      this.preso = a;
      this.presoS = 0;
      this.avisar(`golpe:segura:${a.id}`);
    }
  }

  /** O corpo que passa: do meio dele no quadro anterior ao focinho de agora. */
  private esbarrar(g: Golpe, raio: number, ela: Readonly<QuemGolpeia>, cada: CadaAlvo): void {
    const { antes, trecho: v } = this;
    v.x = ela.x + ela.rx * ela.adiante - antes.x;
    v.z = ela.z + ela.rz * ela.adiante - antes.z;
    v.raio = raio;
    v.golpe = g;
    cada(antes.x + v.x / 2, antes.z + v.z / 2, Math.hypot(v.x, v.z) / 2 + raio + RAIO_MAIOR, g.atinge, this.aoPassar);
  }
  /** O trecho de agora: roda todo quadro da corrida, sem objeto novo. */
  private readonly trecho: { x: number; z: number; raio: number; golpe: Golpe | null } = { x: 0, z: 0, raio: 0, golpe: null };
  private readonly aoPassar = (a: AlvoDeGolpe): void => {
    const { antes, ela, trecho: v } = this, g = v.golpe;
    // Quem já está no chão não cai de novo.
    if (!g || !ela || a.caido || Math.abs(a.alto - ela.alto) > g.alto_m) return;
    const dx = a.pos.x - antes.x, dz = a.pos.y - antes.z, l2 = v.x * v.x + v.z * v.z, u = l2 > 0 ? clamp01((dx * v.x + dz * v.z) / l2) : 0;
    if (Math.hypot(dx - v.x * u, dz - v.z * u) > v.raio + a.raio || !ela.alcanca(a)) return;
    const lado = Math.sign((a.pos.y - ela.z) * ela.rx - (a.pos.x - ela.x) * ela.rz) || 1, k = Math.hypot(1, DE_LADO);
    this.acertar(a, g, { x: (ela.rx - ela.rz * lado * DE_LADO) / k, y: (ela.rz + ela.rx * lado * DE_LADO) / k });
  };
}
