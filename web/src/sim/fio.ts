/**
 * O FIO: o corpo comprido que passa por onde a cabeça passou. Guarda o caminho dela no mundo, com a altura de cada ponto, e
 * diz onde está cada pedaço do corpo agora. A onda do deslizar fica no chão: o corpo corre por ela, e nada escorrega de
 * lado. O chão se consulta uma vez, quando a cabeça passa. O que passou no ar cai sozinho. Lógica pura.
 */
import { smoothstep } from './rng';
import type { V3 } from './v3';
import { TAU } from './vec';

/** De quanto em quanto (m) o caminho guarda um ponto. */
const PASSO_M = 0.05;
/** Atrás da cauda, quanto do caminho fica (m): recuando, o corpo volta por ele. */
const SOBRA_M = 1;
/** Perto da cabeça, a curva fechada se abre um pouco até esta distância (m): o corpo não dobra num ponto só. */
const MACIA_M = 0.35;
/** Em quantos metros a onda muda de largura (~63 %). */
const LARGA_M = 0.3;
/** Da nuca até aqui (m) a onda cresce: a cabeça vai quase reta. */
const SOLTA_M = 0.5, NA_NUCA = 0.3;
/** A queda (m/s²) do que passou no ar. */
const CAI = 12;

/** Onde a cabeça está: o apoio dela e quanto está acima dele (m, mundo). */
export interface NoChao { readonly x: number; readonly y: number; readonly z: number; readonly noAr: number }
/** A onda do deslizar: a meia-largura e o comprimento (m). */
export interface Onda { readonly larga: number; readonly longa: number }

/** A altura do chão num ponto (m, mundo). */
export type ChaoEm = ((x: number, z: number) => number) | null;

/** `ondaY`: quanto o chão sobe do caminho até onde a onda põe o corpo. `em`: quanto a cabeça já tinha andado (m). */
interface Passou { x: number; y: number; z: number; noAr: number; cai: number; ondaX: number; ondaY: number; ondaZ: number; em: number }

/** Na beira do paredão a onda não desce por ele: até esta rampa. */
const RAMPA_DA_ONDA = 1.6;
/** A altura do lugar para onde a onda leva o ponto. */
function assentar(q: Passou, chao: ChaoEm): void {
  const teto = RAMPA_DA_ONDA * Math.hypot(q.ondaX, q.ondaZ);
  q.ondaY = chao ? Math.max(-teto, Math.min(teto, chao(q.x + q.ondaX, q.z + q.ondaZ) - chao(q.x, q.z))) : 0;
}

export class Fio {
  /** Da cabeça (0) para trás. */
  private passou: Passou[] = [];
  private larga = 0;
  /** Quanto a cabeça já andou, em ondas. */
  fase = 0;
  /** Quanto a cabeça já andou (m). */
  private andado = 0;

  /** `longo`: o comprimento do corpo (m). */
  constructor(private readonly longo: number) {}

  get estendido(): boolean { return this.passou.length > 1; }
  largar(): void { this.passou = []; }

  /** Estende o corpo atrás da cabeça, em ondas, deitado no chão; sem ele, no plano da cabeça. */
  estender(em: NoChao, rumo: number, chao: ChaoEm, onda: Onda): void {
    const dx = Math.cos(rumo), dz = Math.sin(rumo), n = Math.ceil((this.longo + SOBRA_M) / PASSO_M);
    this.passou = [];
    this.larga = onda.larga;
    this.fase = this.andado = 0;
    const naCabeca = chao ? em.y - chao(em.x, em.z) : em.y;
    for (let i = 0; i <= n; i++) {
      const l = i * PASSO_M, x = em.x - dx * l, z = em.z - dz * l, lado = onda.larga * Math.sin((-l / onda.longa) * TAU);
      const q: Passou = { x, y: naCabeca + (chao ? chao(x, z) : 0), z, noAr: em.noAr, cai: 0, ondaX: -dz * lado, ondaY: 0, ondaZ: dx * lado, em: -l };
      assentar(q, chao);
      this.passou.push(q);
    }
  }

  /** A cabeça foi até `em`; `recua`, de costas: o corpo volta pelo caminho dele. */
  andar(em: NoChao, onda: Onda, recua: boolean, chao: ChaoEm): void {
    const p = this.passou;
    if (recua) while (p.length > 2 && Math.hypot(em.x - p[2].x, em.z - p[2].z) < Math.hypot(p[1].x - p[2].x, p[1].z - p[2].z)) p.splice(1, 1);
    let dx = em.x - p[0].x, dz = em.z - p[0].z;
    const andou = Math.hypot(dx, dz), vezes = Math.max(1, Math.ceil(andou / PASSO_M)), de = { ...p[0] };
    for (let i = 1; i <= vezes; i++) {
      const t = i / vezes, d = andou / vezes;
      this.larga += (onda.larga - this.larga) * (1 - Math.exp(-d / LARGA_M));
      this.fase += ((recua ? -1 : 1) * d) / onda.longa;
      this.andado += recua ? -d : d;
      const c: Passou = { x: de.x + (em.x - de.x) * t, y: de.y + (em.y - de.y) * t, z: de.z + (em.z - de.z) * t, noAr: de.noAr + (em.noAr - de.noAr) * t, cai: 0, ondaX: p[0].ondaX, ondaY: p[0].ondaY, ondaZ: p[0].ondaZ, em: this.andado };
      dx = c.x - p[1].x;
      dz = c.z - p[1].z;
      const l = Math.hypot(dx, dz);
      if (!recua && l > 1e-4) {
        const lado = (this.larga * Math.sin(this.fase * TAU)) / l;
        c.ondaX = -dz * lado;
        c.ondaZ = dx * lado;
        assentar(c, chao);
      }
      p[0] = c;
      if (l < PASSO_M || recua) continue;
      p.unshift({ ...c });
      this.amaciar();
    }
    const cabe = Math.ceil((this.longo + SOBRA_M) / PASSO_M) * 2;
    if (p.length > cabe) p.length = cabe;
  }

  private amaciar(): void {
    const p = this.passou, ate = Math.min(p.length - 2, Math.round(MACIA_M / PASSO_M));
    for (let i = 2; i <= ate; i++) {
      p[i].x += 0.25 * (p[i - 1].x + p[i + 1].x - 2 * p[i].x);
      p[i].z += 0.25 * (p[i - 1].z + p[i + 1].z - 2 * p[i].z);
    }
  }

  /** O que passou no ar cai até o apoio; a cabeça, só o pulo a leva. */
  cair(dt: number): void {
    for (let i = 1; i < this.passou.length; i++) {
      const q = this.passou[i];
      if (q.noAr <= 0) continue;
      q.cai += CAI * dt;
      q.noAr = Math.max(0, q.noAr - q.cai * dt);
    }
  }

  /** A linha do corpo agora, da nuca à cauda (m, mundo), quanto cada ponto está acima do apoio, e quanto a cabeça já tinha andado ao passar nele. */
  linha(): { readonly pontos: V3[]; readonly noAr: number[]; readonly em: number[] } {
    const pontos: V3[] = [], noAr: number[] = [], em: number[] = [], p = this.passou;
    let longe = 0, s = 0;
    for (let i = 0; i < p.length && longe < this.longo; i++) {
      const q = p[i];
      if (i > 0) s += Math.hypot(q.x - p[i - 1].x, q.z - p[i - 1].z);
      const k = NA_NUCA + (1 - NA_NUCA) * smoothstep(0, SOLTA_M, s), onde: V3 = [q.x + q.ondaX * k, q.y + q.ondaY * k + q.noAr, q.z + q.ondaZ * k];
      if (i > 0) {
        const antes = pontos[pontos.length - 1], d = Math.hypot(onde[0] - antes[0], onde[1] - antes[1], onde[2] - antes[2]);
        // A cabeça que acabou de deixar um ponto ainda está em cima dele.
        if (d < 1e-3) continue;
        longe += d;
      }
      pontos.push(onde);
      noAr.push(q.noAr);
      em.push(q.em);
    }
    return { pontos, noAr, em };
  }
}

/** Anda pela linha: o ponto a `s` metros do começo dela; além do fim, segue reto. */
export function pelaLinha(pontos: readonly V3[]): (s: number) => V3 {
  const longe = [0], n = pontos.length;
  for (let i = 1; i < n; i++) longe.push(longe[i - 1] + Math.hypot(pontos[i][0] - pontos[i - 1][0], pontos[i][1] - pontos[i - 1][1], pontos[i][2] - pontos[i - 1][2]));
  let i = 1;
  return (s) => {
    while (i < n - 1 && longe[i] < s) i++;
    while (i > 1 && longe[i - 1] > s) i--;
    const t = (s - longe[i - 1]) / Math.max(1e-6, longe[i] - longe[i - 1]), a = pontos[i - 1], b = pontos[i];
    return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
  };
}
