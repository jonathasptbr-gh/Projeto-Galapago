/**
 * PEDRAS SOLTAS EM MOVIMENTO (MA3b): a pedra miúda que o corpo empurra ao
 * passar pelo chão de pedras (`sim/mapa/chao_pedras`), rola e assenta, e o
 * pequeno deslizamento da encosta solta, em que as pedras escorrem morro
 * abaixo e o passo atrasa um pouco. Puro e determinístico; só desenho e
 * ritmo do passo: nada aqui barra, prende ou derruba a criatura.
 *
 * Unidades de mundo (u, s). Um número fixo de pedras: a nova toma o lugar da
 * mais antiga. A que assentou fica um tempo e some encolhendo no meio das outras.
 */
import { Rng, clamp01, smoothstep } from './rng';

/** Quantas pedras se movem ou descansam ao mesmo tempo. */
export const MAX_SOLTAS = 72;
/** Distância (u) andada entre dois empurrões. */
const PASSO_EMPURRA = 0.24;
/** Até onde (u) do meio do corpo a pedra que já está no chão é empurrada de novo. */
const ALCANCE = 0.24;
/** Tangente da encosta, no rumo do passo, em que ela começa a ceder (~24°) e em que cede por inteiro (~38°). */
const CEDE: readonly [number, number] = [0.45, 0.78];
/** Distância (u) de subida entre dois deslizamentos na encosta que cede por inteiro. */
const ENTRE_DESLIZES: readonly [number, number] = [1.6, 3.2];
/** Pedras de um deslizamento. */
const PEDRAS_DESLIZE: readonly [number, number] = [11, 17];
/** Quanto do passo o deslizamento tira no pior momento, e quanto (s) ele leva para passar. */
export const ATRASO_DESLIZE = 0.35;
export const DURA_DESLIZE = 0.7;
const GRAVIDADE = 9.8;
/** Freio (u/s²) da pedra que rola: cresce com a idade, então toda pedra assenta. */
const FREIO = 2.4;
const FREIO_IDADE = 4.5;
/** Vida (s) no chão e tempo (s) de sumir. */
export const VIDA_SOLTA = 16;
const SOME = 1.5;
/** Salto (u) da criatura entre dois passos que é teleporte, não passo. */
const TELEPORTE = 2;

export interface PassoDaCriatura { x: number; z: number; /** No ar, na água ou parada fora do chão: não mexe em nada. */ noChao: boolean }
/** Altura do chão (u) e quanto dele é pedra solta (0..1). */
export interface ChaoDasPedras { altura(x: number, z: number): number; solta(x: number, z: number): number }

interface Solta {
  x: number; y: number; z: number; vx: number; vy: number; vz: number;
  /** Altura (u) do meio dela quando encosta no chão. */
  piso: number;
  /** O canto de meia unidade em que está, e se ali o chão é de pedra solta. */
  onde: number; solta: boolean;
  raio: number; idade: number; parada: boolean; viva: boolean;
  /** Giro acumulado (quatérnio). */
  q: [number, number, number, number];
}

export class PedrasSoltas {
  /** Matriz 4×4 por pedra (tamanho 0: nenhuma), para o `InstancedMesh`. */
  readonly matrizes = new Float32Array(MAX_SOLTAS * 16);
  /** Alguma pedra mudou no último passo. */
  mudou = false;
  /** Deslizamentos até agora. */
  deslizes = 0;
  private readonly pedras: Solta[] = Array.from({ length: MAX_SOLTAS }, () => ({ x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, piso: 0, onde: NaN, solta: true, raio: 0, idade: 0, parada: true, viva: false, q: [0, 0, 0, 1] }));
  private readonly rng: Rng;
  private proxima = 0;
  private vez = 0;
  private antes: { x: number; z: number } | null = null;
  private andado = 0;
  private subida = 0;
  private limite: number;
  private desdeDeslize = Infinity;

  constructor(semente = 0x3b) {
    this.rng = new Rng(semente);
    this.limite = this.rng.range(...ENTRE_DESLIZES);
  }

  /** Pedras vivas (em movimento ou assentadas). */
  get vivas(): number { return this.pedras.reduce((n, p) => n + (p.viva ? 1 : 0), 0); }
  /** Pedras ainda em movimento. */
  get rolando(): number { return this.pedras.reduce((n, p) => n + (p.viva && !p.parada ? 1 : 0), 0); }

  /** Quanto da velocidade do passo vale agora (1 − `ATRASO_DESLIZE` .. 1). */
  fatorPasso(): number {
    const t = this.desdeDeslize / DURA_DESLIZE;
    return t >= 1 ? 1 : 1 - ATRASO_DESLIZE * smoothstep(0, 0.2, t) * (1 - smoothstep(0.45, 1, t));
  }

  passo(dt: number, c: PassoDaCriatura, chao: ChaoDasPedras): void {
    this.mudou = false;
    if (!(dt > 0)) return;
    this.desdeDeslize += dt;
    this.pisar(dt, c, chao);
    // Uma assentada por passo confere o chão: a cratera aberta embaixo a derruba.
    const conferida = this.pedras[(this.vez = (this.vez + 1) % MAX_SOLTAS)];
    if (conferida.viva && conferida.parada && conferida.y - chao.altura(conferida.x, conferida.z) > conferida.raio + 0.05) this.chutar(conferida, 0, 0, 0);
    // Passos de no máximo 1/30 s: num quadro lento a pedra não atravessa a encosta.
    const n = Math.min(4, Math.ceil(dt * 30));
    for (let i = 0; i < MAX_SOLTAS; i++) {
      const p = this.pedras[i];
      if (!p.viva) continue;
      // A que assenta neste passo ainda grava onde parou.
      const rolava = !p.parada;
      if (rolava) {
        // A encosta é lida uma vez por quadro: a pedra anda centímetros nele.
        const e = 0.15, gx = (chao.altura(p.x + e, p.z) - chao.altura(p.x - e, p.z)) / (2 * e), gz = (chao.altura(p.x, p.z + e) - chao.altura(p.x, p.z - e)) / (2 * e);
        // O freio muda onde acaba a pedra solta: basta ver ao mudar de meia unidade.
        const onde = Math.floor(p.x * 2) * 65536 + Math.floor(p.z * 2);
        if (onde !== p.onde) { p.onde = onde; p.solta = chao.solta(p.x, p.z) > 0; }
        p.piso = chao.altura(p.x, p.z) + p.raio * 0.5;
        for (let k = 0; k < n && !p.parada; k++) this.rolar(p, dt / n, gx, gz, chao);
      }
      p.idade += dt;
      if (p.idade >= VIDA_SOLTA) p.viva = false;
      if (rolava || p.idade > VIDA_SOLTA - SOME) this.escrever(i);
    }
  }

  /** O que o passo da criatura mexe: a pedra que está no caminho, as que o pé levanta e a encosta que cede. */
  private pisar(dt: number, c: PassoDaCriatura, chao: ChaoDasPedras): void {
    const a = this.antes;
    this.antes = c.noChao ? { x: c.x, z: c.z } : null;
    if (!a || !c.noChao) return;
    const dx = c.x - a.x, dz = c.z - a.z, d = Math.hypot(dx, dz);
    if (d < 1e-4 || d > TELEPORTE) return;
    const fx = dx / d, fz = dz / d, v = Math.min(5, d / dt), r = this.rng;
    for (const p of this.pedras) {
      if (!p.viva || !p.parada) continue;
      const px = p.x - c.x, pz = p.z - c.z, l = Math.hypot(px, pz);
      if (l < ALCANCE) this.chutar(p, px / (l || 1) * 0.6 + fx * 0.5, pz / (l || 1) * 0.6 + fz * 0.5, 0.35 * v + 0.3);
    }
    const solta = clamp01(chao.solta(c.x, c.z));
    if (solta <= 0) {
      this.andado = 0;
      this.subida = 0;
      return;
    }
    this.andado += d * solta;
    while (this.andado >= PASSO_EMPURRA) {
      this.andado -= PASSO_EMPURRA;
      const lado = r.chance(0.5) ? 1 : -1, fora = 0.08 + 0.12 * r.next();
      const p = this.nova(c.x - fz * lado * fora + fx * 0.12, c.z + fx * lado * fora + fz * 0.12, 0.022 + 0.035 * r.next(), chao);
      this.chutar(p, -fz * lado * (0.5 + 0.5 * r.next()) + fx * 0.55, fx * lado * (0.5 + 0.5 * r.next()) + fz * 0.55, 0.3 * v + 0.35 * r.next() + 0.2);
    }
    // A encosta cede sob quem sobe: conta a inclinação no rumo do passo.
    const sobe = (chao.altura(c.x + fx * 0.3, c.z + fz * 0.3) - chao.altura(c.x - fx * 0.3, c.z - fz * 0.3)) / 0.6;
    this.subida += d * solta * smoothstep(CEDE[0], CEDE[1], sobe);
    if (this.subida < this.limite) return;
    this.subida = 0;
    this.limite = r.range(...ENTRE_DESLIZES);
    this.desdeDeslize = 0;
    this.deslizes++;
    for (let i = r.int(...PEDRAS_DESLIZE); i > 0; i--) {
      const lado = (r.next() - 0.5) * 0.9, tras = 0.05 + 0.4 * r.next();
      const p = this.nova(c.x - fz * lado - fx * tras, c.z + fx * lado - fz * tras, 0.03 + 0.06 * r.next() ** 1.5, chao);
      this.chutar(p, -fx - fz * lado * 0.6, -fz + fx * lado * 0.6, 0.5 + 0.9 * r.next());
    }
  }

  private nova(x: number, z: number, raio: number, chao: ChaoDasPedras): Solta {
    const p = this.pedras[this.proxima], r = this.rng;
    this.proxima = (this.proxima + 1) % MAX_SOLTAS;
    p.x = x; p.z = z; p.raio = raio; p.y = chao.altura(x, z) + raio * 0.5;
    p.vx = p.vy = p.vz = 0;
    p.idade = 0; p.viva = true;
    const q = [r.next() - 0.5, r.next() - 0.5, r.next() - 0.5, r.next() - 0.5], l = Math.hypot(...q) || 1;
    p.q = [q[0] / l, q[1] / l, q[2] / l, q[3] / l];
    return p;
  }

  private chutar(p: Solta, x: number, z: number, forca: number): void {
    const l = Math.hypot(x, z) || 1;
    p.vx = (x / l) * forca; p.vz = (z / l) * forca; p.vy = 0.35 + 0.45 * this.rng.next();
    p.parada = false;
    p.idade = 0;
  }

  /** Um passo de física de uma pedra: cai, quica pouco, corre pela encosta e freia. */
  private rolar(p: Solta, dt: number, gx: number, gz: number, chao: ChaoDasPedras): void {
    const noChao = p.y <= p.piso + 0.01;
    if (noChao) {
      // A gravidade ao longo da encosta contra o atrito, que cresce com a idade.
      const k = (GRAVIDADE * 0.55) / (1 + gx * gx + gz * gz), v = Math.hypot(p.vx, p.vz);
      p.vx -= gx * k * dt; p.vz -= gz * k * dt;
      const freio = (FREIO + FREIO_IDADE * p.idade) * (p.solta ? 1 : 2) * dt, agora = Math.hypot(p.vx, p.vz);
      const sobra = agora > 0 ? Math.max(0, agora - freio) / agora : 0;
      p.vx *= sobra; p.vz *= sobra;
      if (p.vy <= 0 && p.idade > 0.15 && Math.min(v, agora * sobra) < 0.06) {
        p.parada = true;
        p.y = p.piso;
        return;
      }
    }
    p.vy -= GRAVIDADE * dt;
    const dx = p.vx * dt, dz = p.vz * dt;
    p.x += dx; p.z += dz; p.y += p.vy * dt;
    p.piso = chao.altura(p.x, p.z) + p.raio * 0.5;
    if (p.y < p.piso) {
      p.y = p.piso;
      p.vy = p.vy < -0.8 ? -0.25 * p.vy : 0;
    }
    girar(p.q, dz, -dx, Math.hypot(dx, dz) / Math.max(p.raio, 0.02));
  }

  private escrever(i: number): void {
    const p = this.pedras[i], [x, y, z, w] = p.q, o = i * 16, m = this.matrizes;
    const s = p.viva ? p.raio * (1 - smoothstep(VIDA_SOLTA - SOME, VIDA_SOLTA, p.idade)) : 0;
    // Achatada e estreita: nenhuma é uma bola.
    const sy = s * 0.75, sz = s * 0.85;
    m[o] = (1 - 2 * (y * y + z * z)) * s; m[o + 1] = 2 * (x * y + z * w) * s; m[o + 2] = 2 * (x * z - y * w) * s;
    m[o + 4] = 2 * (x * y - z * w) * sy; m[o + 5] = (1 - 2 * (x * x + z * z)) * sy; m[o + 6] = 2 * (y * z + x * w) * sy;
    m[o + 8] = 2 * (x * z + y * w) * sz; m[o + 9] = 2 * (y * z - x * w) * sz; m[o + 10] = (1 - 2 * (x * x + y * y)) * sz;
    m[o + 12] = p.x; m[o + 13] = p.y; m[o + 14] = p.z; m[o + 15] = 1;
    this.mudou = true;
  }
}

/** Gira `q` por `angulo` em volta do eixo horizontal `(ex, 0, ez)`. */
function girar(q: [number, number, number, number], ex: number, ez: number, angulo: number): void {
  const l = Math.hypot(ex, ez);
  if (l < 1e-9) return;
  const s = Math.sin(angulo / 2) / l, a = ex * s, c = ez * s, w = Math.cos(angulo / 2), [x, y, z, k] = q;
  q[0] = w * x + a * k - c * y;
  q[1] = w * y - a * z + c * x;
  q[2] = w * z + a * y + c * k;
  q[3] = w * k - a * x - c * z;
  const n = Math.hypot(...q) || 1;
  for (let i = 0; i < 4; i++) q[i] /= n;
}
