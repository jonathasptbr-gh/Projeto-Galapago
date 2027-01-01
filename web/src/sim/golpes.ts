/**
 * OS GOLPES DO CORPO (docs/guias/golpes.md): o que um toque, a corrida e o bote fazem a quem está perto, pelos dados do
 * animal (`dados/golpes.json`). Aqui não se sabe que animal é, nem o que é o alvo. Lógica pura, em metros de mundo; quem põe
 * os alvos e a boca no lugar é `sistemas/golpes`.
 */
import DADOS from '../../../dados/golpes.json';
import type { AlvoDeGolpe, CadaAlvo, TipoDeAlvo } from './alvos';
import type { Animal } from './animal';
import { clamp01 } from './rng';
import type { Vec2 } from './vec';

export type PoseDeGolpe = 'mordida';
interface Golpe {
  readonly alcance_m: number;
  readonly alto_m: number;
  readonly atinge: readonly TipoDeAlvo[];
  readonly faz: 'segura' | 'derruba';
  readonly forca_m_s: number;
  readonly zonzo_s: number;
}
export interface GolpeDoToque extends Golpe {
  readonly pose: PoseDeGolpe;
  readonly preparo_s: number;
  readonly volta_s: number;
  readonly pausa_s: number;
  readonly leque_graus: number;
}
export interface GolpesDoAnimal {
  readonly toque?: GolpeDoToque;
  readonly corrida?: Golpe;
  readonly bote?: Golpe & { readonly pouso_m: number };
  /** Com nada, com `livre_kg` e com `maximo_kg`. */
  readonly carrega?: { readonly livre_kg: number; readonly maximo_kg: number; readonly passo: readonly [number, number, number]; readonly giro: readonly [number, number, number] };
}
const SEM_GOLPES: GolpesDoAnimal = {};
export const golpesDe = (animal: Animal): GolpesDoAnimal => (DADOS.animais as unknown as Partial<Record<Animal, GolpesDoAnimal>>)[animal] ?? SEM_GOLPES;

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
/** Os alvos grandes se procuram com esta folga (m) a mais. */
const RAIO_MAIOR = 0.6;
/** O pesado demais a prende na mordida mais isto (s), em dois puxões, que tiram esta parte da pose. */
const PUXA_S = 0.55, PUXAO = 0.45;

export class Golpes {
  /** O que ela leva na boca. */
  preso: AlvoDeGolpe | null = null;
  private presoS = 0;
  private curso: GolpeDoToque | null = null;
  private t = 0;
  private bateu = false;
  private pausa = 0;
  private puxa = 0;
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
    this.curso = toque;
    this.t = 0;
    this.bateu = false;
    this.ponto = ponto && { ...ponto };
    this.alvo = null;
    this.puxa = 0;
    this.avisar(`golpe:${toque.pose}`);
    return 'ok: golpe';
  }
  /** O que ela leva cai onde está. */
  largar(): void {
    const { preso } = this;
    if (!preso) return;
    this.preso = null;
    preso.soltar(this.ela ?? { x: preso.pos.x, z: preso.pos.y });
    this.avisar('golpe:solta');
  }
  /** Ela mudou de corpo ou de lugar: nada do que fazia continua. */
  parar(): void {
    this.largar();
    this.curso = this.alvo = null;
    this.pausa = 0;
    this.antes.x = NaN;
  }

  /** A pose do golpe, de 0 (repouso) a 1 (o bote da cabeça), e se ainda vai. */
  get pose(): { readonly qual: PoseDeGolpe; readonly quanto: number; readonly indo: boolean } | null {
    const { curso, puxa } = this;
    if (!curso) return null;
    const t = this.t - curso.preparo_s;
    if (t < 0) return { qual: curso.pose, quanto: this.t / curso.preparo_s, indo: true };
    return { qual: curso.pose, quanto: t < puxa ? 1 - PUXAO * Math.abs(Math.sin((2 * Math.PI * t) / puxa)) : clamp01(1 - (t - puxa) / curso.volta_s), indo: false };
  }
  /** A boca está cheia, ou no meio de um golpe? */
  get ocupa(): boolean { return !!this.preso || !!this.curso; }
  /** Ela leva mais do que pode correr e pular levando? */
  get pesa(): boolean {
    return !!this.preso && this.preso.kg > (this.deles.carrega?.livre_kg ?? 0);
  }
  private peso(qual: 'passo' | 'giro'): number {
    const c = this.deles.carrega, kg = this.preso?.kg;
    if (!c || kg === undefined) return 1;
    const [nada, livre, cheio] = c[qual];
    return kg <= c.livre_kg ? nada + (livre - nada) * (kg / c.livre_kg) : livre + (cheio - livre) * clamp01((kg - c.livre_kg) / (c.maximo_kg - c.livre_kg));
  }
  /** Quanto lhe resta da velocidade e da curva com o que leva. */
  get passoCom(): number { return this.peso('passo'); }
  get giroCom(): number { return this.peso('giro'); }
  /** Para onde ela se vira enquanto o golpe sai, se está parada. */
  encara(saida: Vec2): boolean {
    const { alvo, ela } = this;
    if (!this.curso || this.bateu || !ela?.parado || !alvo || Math.hypot(alvo.pos.x - ela.x, alvo.pos.y - ela.z) < 0.3) return false;
    saida.x = alvo.pos.x - ela.x;
    saida.y = alvo.pos.y - ela.z;
    return true;
  }

  passo(dt: number, animal: Animal, ela: Readonly<QuemGolpeia>, cada: CadaAlvo): void {
    this.ela = ela;
    const { toque, corrida, bote } = (this.deles = golpesDe(animal));
    this.pausa = Math.max(0, this.pausa - dt);
    if (this.preso) {
      this.presoS += dt;
      const { boca } = ela;
      if (!this.preso.levar(boca, boca.alto, this.presoS >= A_BOCA_S ? 1 : 1 - Math.exp((-3 * dt) / A_BOCA_S))) {
        this.largar();
      } else if (this.pesa && ela.alto > 0.3) this.largar();
    }
    if (toque && this.curso) this.passoDoToque(dt, this.curso, ela, cada);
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

  private passoDoToque(dt: number, g: GolpeDoToque, ela: Readonly<QuemGolpeia>, cada: CadaAlvo): void {
    if (this.t === 0) this.alvo = this.escolher(g, ela, cada);
    this.t += dt;
    if (!this.bateu && this.t >= g.preparo_s) {
      this.bateu = true;
      // Ele se mexeu: vale onde está agora. Sem alvo no começo, o que apareceu.
      this.alvo = this.escolher(g, ela, cada, this.alvo, FOLGA_M) ?? null;
      if (this.alvo) this.acertar(this.alvo, g, this.rumoAte(this.alvo, ela));
      else this.avisar('golpe:vazio');
    }
    if (this.t < g.preparo_s + this.puxa + g.volta_s) return;
    this.curso = this.alvo = null;
    this.pausa = g.pausa_s;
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
      const n = (apontado ? doDedo : 10 + perto) + (a.miudo ? 100 : 0);
      if (n >= nota || !ela.alcanca(a)) return;
      nota = n;
      melhor = a;
    });
    return melhor;
  }

  private acertar(a: AlvoDeGolpe, g: Golpe, dir: Vec2): void {
    const maximo = this.deles.carrega?.maximo_kg ?? 0;
    if (g.faz === 'derruba' || !a.segura) {
      // O que é de arrastar só se move na boca.
      if (a.tipo === 'bicho') a.empurrar(dir, g.forca_m_s, g.zonzo_s);
      this.avisar(`golpe:acerto:${a.id}`);
    } else if (a.kg > maximo) {
      a.ceder?.({ x: -dir.x, y: -dir.y });
      this.puxa = PUXA_S;
      this.avisar('golpe:pesado');
    } else {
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
