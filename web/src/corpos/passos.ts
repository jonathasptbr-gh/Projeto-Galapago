/**
 * OS PASSOS de quem tem quatro patas: a que pousou fica no lugar do mundo em que pousou até subir, reto, na curva, freando ou de
 * lado; a que sobe vai pousar onde o corpo vai estar. Parado, ele ajeita uma pata de cada vez. Sem `three`.
 */
import { clamp, smoothstep } from '../sim/rng';
import { wrapPi } from '../sim/vec';

/** Um lugar no corpo (m): de lado (a esquerda positiva) e à frente do ponto do jogo. */
export interface NoCorpo { readonly x: number; readonly z: number }
/** Onde o corpo está (m, mundo), para onde olha (rad) e quanto do comprimento dele aparece no plano. */
export interface Posto { readonly x: number; readonly z: number; readonly rumo: number; readonly noPlano: number }
/** O que cada pata faz neste quadro: onde a pose a põe; no ar, quanto do voo já foi (0 a 1); `null`, no chão. */
export interface PataDaPose extends NoCorpo { readonly voo: number | null }

/** A pata não passa disto (m) do lugar em que a pose a põe: dali, o corpo a leva. */
const ALCANCE = 0.5;
/** Parado: a pata a mais que isto (m) do lugar dela dá um passo, e, com as outras quietas, a mais que isto; quanto ele dura (s) e sobe (m); acima do terceiro, duas vão juntas. */
const SAI_M = 0.16, AJEITA_M = 0.035, PASSO_S = 0.24, SOBE_M = 0.07, CORRE_M = 0.32;
/** Andando: a pata presa que o corpo deixou a mais que isto (m) do lugar dela se adianta, neste tempo (s). */
const DEIXADA_M = 0.2, ADIANTA_S = 0.14;
/** O giro e a velocidade se amaciam em torno deste tempo (s), e a pata que dava um passo desce neste. */
const MACIO_S = 0.06, DESCE_S = 0.04;

/** Quanto a pata sai do lugar da pose (m): de lado, à frente e para cima. */
export interface Fora { x: number; z: number; y: number }

interface Pata { preso: { x: number; z: number } | null; de: { x: number; z: number }; u: number | null; fora: { x: number; z: number }; y: number; cedo: number | null }

export class Passos {
  private patas: Pata[] = [];
  private antes: Posto | null = null;
  /** Quanto ele gira (rad/s), e a velocidade dele no corpo: de lado e à frente (m/s). */
  gira = 0;
  private lado = 0;
  private frente = 0;
  /** Do rumo do corpo ao rumo em que ele vai (rad, à esquerda positivo); de costas, zero. */
  get desvia(): number { return Math.hypot(this.lado, this.frente) < 0.2 || this.frente < 0 ? 0 : Math.atan2(this.lado, this.frente); }

  largar(): void {
    this.patas = [];
    this.antes = null;
    this.gira = this.lado = this.frente = 0;
  }

  /** O que o corpo andou e girou neste quadro. */
  seguir(dt: number, p: Posto): void {
    const a = this.antes, k = 1 - Math.exp(-dt / MACIO_S);
    this.antes = p;
    if (!a || dt <= 0) return;
    const dx = p.x - a.x, dz = p.z - a.z, c = Math.cos(p.rumo), s = Math.sin(p.rumo);
    this.gira += (wrapPi(p.rumo - a.rumo) / dt - this.gira) * k;
    this.frente += ((dx * c + dz * s) / dt - this.frente) * k;
    this.lado += ((dx * s - dz * c) / dt - this.lado) * k;
  }

  private noMundo({ x, z, rumo, noPlano }: Posto, p: NoCorpo): { x: number; z: number } {
    const c = Math.cos(rumo), s = Math.sin(rumo), f = p.z * noPlano;
    return { x: x + c * f + s * p.x, z: z + s * f - c * p.x };
  }
  private noCorpo({ x, z, rumo, noPlano }: Posto, p: NoCorpo): { x: number; z: number } {
    const c = Math.cos(rumo), s = Math.sin(rumo), dx = p.x - x, dz = p.z - z;
    return { x: dx * s - dz * c, z: (dx * c + dz * s) / noPlano };
  }

  /** Quanto longe do lugar da pose a pata tem de pousar para, em `s` segundos, o corpo estar em cima dela. `meio`: o lugar dela no meio do apoio. */
  private adianta(meio: NoCorpo, s: number): { x: number; z: number } {
    // O rumo cresce para a direita, e o lado, para a esquerda.
    const g = clamp(-this.gira * s, -0.9, 0.9), c = Math.cos(g), n = Math.sin(g), v = Math.hypot(this.lado, this.frente) * s * (this.frente < 0 ? -1 : 1), d = this.desvia + g / 2;
    return { x: meio.x * c + meio.z * n + v * Math.sin(d) - meio.x, z: meio.z * c - meio.x * n + v * Math.cos(d) - meio.z - v };
  }
  private prende(o: { x: number; z: number }): { x: number; z: number } {
    const l = Math.hypot(o.x, o.z);
    return l > ALCANCE ? { x: (o.x * ALCANCE) / l, z: (o.z * ALCANCE) / l } : o;
  }

  /** Na marcha: quanto cada pata sai do lugar da pose (m), e quais pousaram agora. `meios`: o lugar de cada uma no meio do apoio; `apoioS`: quanto ele dura (s). */
  marcha(dt: number, em: Posto, pose: readonly PataDaPose[], meios: readonly NoCorpo[], apoioS: number): { fora: Fora[]; pousou: number[] } {
    const pousou: number[] = [];
    const fora = pose.map((p, i) => {
      const t = this.pata(i), y = (t.y *= Math.exp(-dt / DESCE_S));
      if (p.voo !== null) {
        if (t.preso || t.u === null) { t.de = t.fora; t.preso = t.cedo = null; }
        t.u = p.voo;
        const a = this.adianta(meios[i], apoioS / 2), k = smoothstep(0, 1, p.voo);
        t.fora = this.prende({ x: t.de.x + (a.x - t.de.x) * k, z: t.de.z + (a.z - t.de.z) * k });
        return { ...t.fora, y };
      }
      if (!t.preso) {
        if (t.u !== null) pousou.push(i);
        t.preso = this.noMundo(em, { x: p.x + t.fora.x, z: p.z + t.fora.z });
      }
      t.u = null;
      const l = this.noCorpo(em, t.preso), o = { x: l.x - p.x, z: l.z - p.z };
      if (t.cedo === null && Math.hypot(o.x, o.z) > DEIXADA_M) { t.cedo = 0; t.de = o; }
      if (t.cedo !== null) {
        t.cedo = Math.min(1, t.cedo + dt / ADIANTA_S);
        const k = 1 - smoothstep(0, 1, t.cedo);
        t.fora = { x: t.de.x * k, z: t.de.z * k };
        t.preso = this.noMundo(em, { x: p.x + t.fora.x, z: p.z + t.fora.z });
        t.y = SOBE_M * Math.sin(Math.PI * t.cedo);
        if (t.cedo >= 1) { t.cedo = null; pousou.push(i); }
        return { ...t.fora, y: t.y };
      }
      t.fora = this.prende(o);
      if (t.fora !== o) t.preso = this.noMundo(em, { x: p.x + t.fora.x, z: p.z + t.fora.z });
      return { ...t.fora, y };
    });
    return { fora, pousou };
  }

  /** Sem andar: as patas ficam onde estão, e a que está fora do lugar dá um passo até ele. `y`: quanto cada uma sobe (m). */
  parado(dt: number, em: Posto, pose: readonly NoCorpo[]): Fora[] {
    const patas = pose.map((_, i) => Object.assign(this.pata(i), { cedo: null })), falta = patas.map((t, i) => {
      t.preso ??= this.noMundo(em, { x: pose[i].x + t.fora.x, z: pose[i].z + t.fora.z });
      const l = this.noCorpo(em, t.preso);
      t.fora = { x: l.x - pose[i].x, z: l.z - pose[i].z };
      return Math.hypot(t.fora.x, t.fora.z);
    });
    const noAr = patas.filter((t) => t.u !== null).length, pior = falta.reduce((m, f, i) => (patas[i].u === null && (m < 0 || f > falta[m]) ? i : m), -1);
    if (pior >= 0 && falta[pior] > (noAr ? CORRE_M : Math.abs(this.gira) > 0.1 ? SAI_M : AJEITA_M) && noAr < 2) { patas[pior].u = 0; patas[pior].de = patas[pior].fora; }
    return patas.map((t, i) => {
      if (t.u === null) { t.fora = this.prende(t.fora); return { ...t.fora, y: (t.y *= Math.exp(-dt / DESCE_S)) }; }
      t.u = Math.min(1, t.u + dt / PASSO_S);
      const a = this.adianta(pose[i], PASSO_S / 2), k = smoothstep(0, 1, t.u), y = (t.y = SOBE_M * Math.sin(Math.PI * t.u));
      t.fora = this.prende({ x: t.de.x + (a.x - t.de.x) * k, z: t.de.z + (a.z - t.de.z) * k });
      t.preso = this.noMundo(em, { x: pose[i].x + t.fora.x, z: pose[i].z + t.fora.z });
      if (t.u >= 1) t.u = null;
      return { ...t.fora, y };
    });
  }

  /** No que não é andar nem ficar de pé, elas voltam à pose aos poucos. */
  soltas(dt: number, n: number): Fora[] {
    return Array.from({ length: n }, (_, i) => {
      const t = this.pata(i), k = Math.exp(-dt / MACIO_S);
      t.preso = t.u = t.cedo = null;
      t.fora = { x: t.fora.x * k, z: t.fora.z * k };
      return { ...t.fora, y: (t.y *= k) };
    });
  }
  private pata(i: number): Pata { return (this.patas[i] ??= { preso: null, de: { x: 0, z: 0 }, u: null, fora: { x: 0, z: 0 }, y: 0, cedo: null }); }
}
