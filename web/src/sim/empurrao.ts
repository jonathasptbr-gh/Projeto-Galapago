/**
 * O QUE O CORPO EMPURRA (docs/guias/forca.md): uma coisa solta no chão, vista de cima como uma vara com raio. Ela anda e gira
 * pelo ponto em que o corpo encosta: pelo meio vai inteira; pela ponta, gira, e pesa menos (`peso_sentido`). Lógica pura, em metros e quilos.
 */
import { pesoSentido } from './peso_sentido';
import { clamp01 } from './rng';
import type { Vara } from './tronco_levado';

/** Quem empurra, em `dados/corpos.json`. */
export interface DadosDoEmpurrao {
  /** Do ponto do jogo ao ponto da testa em que ele empurra, e meia largura dele (m). */
  readonly frente_m: number;
  readonly meia_m: number;
  /** Do ponto do jogo à testa baixa, a que encosta no que ele empurra (m). */
  readonly encosta_m: number;
  /** O peso (kg) que lhe tira metade do passo, andando e correndo, e o menos que lhe resta dele. */
  readonly meio_kg: { readonly anda: number; readonly corre: number };
  readonly minimo: number;
  /** A pedra solta que ele move, da mais leve (menor, ele passa por cima) à mais pesada (kg). */
  readonly pedra_kg?: readonly [number, number];
  /** A árvore de pé que ele derruba correndo: até esta grossura (raio do tronco, na altura do corte) e esta altura (m); e o que lhe resta do passo no tranco. */
  readonly derruba: { readonly raio_m: number; readonly alto_m: number; readonly resta: number };
  /** Com que força a árvore que não cai balança (1: a do lobo). */
  readonly abala: number;
}

/** O que está solto: a vara, o raio e o peso, com a velocidade do meio (m/s) e o giro (rad/s). */
export interface Solta {
  vara: Vara;
  readonly raio: number;
  readonly kg: number;
  /** O centro de massa (m da raiz); sem ele, o meio. */
  readonly centro?: number;
  /** As raízes de pé, atravessadas no pé da vara: onde ao longo dela, meio comprimento e raio (m). */
  readonly raizes?: { readonly x: number; readonly meio: number; readonly raio: number };
  /** O miolo da copa da cortada, ao longo da vara: de onde começa, o comprimento e o raio (m). O corpo passa por ela; o que barra a vara, não. */
  readonly copa?: { readonly x: number; readonly L: number; readonly raio: number };
  vx: number;
  vz: number;
  w: number;
  /** O que ela perde arrastando (m/s²), se não é o do tronco. */
  atrito?: number;
  /**
   * Curta: enquanto o meio dela, em `m`, está na largura da testa, vai reto para a frente; senão, escaparia de lado ao menor desvio.
   * Quanto (m) um círculo de raio `r`, com o meio em `c` e indo para `rumo`, entrou na forma dela; negativo, o que falta.
   */
  readonly reta?: (m: Ponto, c: Ponto, r: number, rumo: Ponto) => number;
}
export interface Ponto { x: number; z: number }

/** Arrastando no chão, ela perde isto (m/s²); abaixo desta velocidade (m/s), para. */
const ATRITO = 10, PARADA = 0.06;
/** O mais que ela sai do caminho num passo, além do que o corpo andou (m): quem aparece dentro dela não a arremessa. */
const SAI_M = 0.03;
/** A coisa curta está diante da testa (cosseno). */
const DIANTE_DA_TESTA = 0.7;

const meioDe = ({ x, z, dx, dz, L }: Vara): Ponto => ({ x: x + (dx * L) / 2, z: z + (dz * L) / 2 });
/** O momento de inércia sobre o peso (m²). */
const giroDe = (s: Solta): number => (s.vara.L * s.vara.L) / 12 + (s.raio * s.raio) / 2;
/** A vara com o meio andado de `(ax, az)` e girada de `a` (rad). */
export function andada(v: Vara, ax: number, az: number, a: number): Vara {
  const m = meioDe(v), c = Math.cos(a), s = Math.sin(a), dx = v.dx * c - v.dz * s, dz = v.dx * s + v.dz * c, l = Math.hypot(dx, dz) || 1;
  return { x: m.x + ax - (dx * v.L) / (2 * l), z: m.z + az - (dz * v.L) / (2 * l), dx: dx / l, dz: dz / l, L: v.L };
}

/** Onde um círculo do corpo toca a coisa: quanto entrou nela (m), o rumo dele para ela, o braço até o meio dela (m, com sinal) e o ponto tocado. */
interface Toque { fundo: number; nx: number; nz: number; braco: number; x: number; z: number }
function tocarEm(ax: number, az: number, bx: number, bz: number, raio: number, m: Ponto, p: Ponto, r: number, melhor: Toque | null): Toque | null {
  const ux = bx - ax, uz = bz - az, l2 = ux * ux + uz * uz, t = l2 > 1e-12 ? clamp01(((p.x - ax) * ux + (p.z - az) * uz) / l2) : 0;
  const qx = ax + ux * t, qz = az + uz * t, d = Math.hypot(qx - p.x, qz - p.z), fundo = r + raio - d;
  if (fundo <= (melhor?.fundo ?? 0)) return melhor;
  // Com o meio dele em cima do eixo, sai para o lado do meio dela.
  const nx = d > 1e-6 ? (qx - p.x) / d : -uz / Math.sqrt(l2 || 1), nz = d > 1e-6 ? (qz - p.z) / d : ux / Math.sqrt(l2 || 1);
  return { fundo, nx, nz, braco: (qx - m.x) * nz - (qz - m.z) * nx, x: qx, z: qz };
}
function tocar(s: Solta, p: Ponto, rumo: Ponto, quem: DadosDoEmpurrao): Toque | null {
  const { vara: v, raio, raizes: r } = s, m = meioDe(v), frente = quem.encosta_m - quem.meia_m, testa = { x: p.x + rumo.x * frente, z: p.z + rumo.z * frente };
  let melhor: Toque | null = null;
  if (s.reta) {
    const ox = m.x - p.x, oz = m.z - p.z;
    if (ox * rumo.x + oz * rumo.z > DIANTE_DA_TESTA * Math.hypot(ox, oz) && Math.abs(ox * rumo.z - oz * rumo.x) < quem.meia_m) {
      const fundo = s.reta(m, testa, quem.meia_m, rumo);
      return fundo > 0 ? { fundo, nx: rumo.x, nz: rumo.z, braco: 0, x: m.x, z: m.z } : null;
    }
  }
  for (const c of [testa, p]) {
    melhor = tocarEm(v.x, v.z, v.x + v.dx * v.L, v.z + v.dz * v.L, raio, m, c, quem.meia_m, melhor);
    if (r) melhor = tocarEm(v.x + v.dx * r.x - v.dz * r.meio, v.z + v.dz * r.x + v.dx * r.meio, v.x + v.dx * r.x + v.dz * r.meio, v.z + v.dz * r.x - v.dx * r.meio, r.raio, m, c, quem.meia_m, melhor);
  }
  return melhor;
}
/** O quanto ela pesa (kg) a quem a empurra neste ponto. */
export const pesoNoPonto = ({ kg, vara: v, centro }: Solta, p: Ponto): number => pesoSentido(kg, v.L, centro ?? v.L / 2, (p.x - v.x) * v.dx + (p.z - v.z) * v.dz);
/** O que resta do passo de quem empurra este peso. */
export const passoCom = (quem: DadosDoEmpurrao, kg: number, corre: boolean): number => Math.max(quem.minimo, 1 / (1 + kg / quem.meio_kg[corre ? 'corre' : 'anda']));

/** Encostado nela sem entrar mais que isto (m), ele não a empurra: ela pode ficar onde está. */
const ENCOSTA_M = 0.003;
/** O corpo entrou nela, neste lugar? */
export const encosta = (s: Solta, p: Ponto, rumo: Ponto, quem: DadosDoEmpurrao): boolean => (tocar(s, p, rumo, quem)?.fundo ?? 0) > ENCOSTA_M;
/** Ela se move? */
export const anda = (s: Solta): boolean => Math.hypot(s.vx, s.vz) + Math.abs(s.w) * (s.vara.L / 4 + s.raio) >= PARADA;

/**
 * Um passo do corpo, de `de` a `ate`, olhando para `rumo` (unitário): ela sai da frente e fica com a velocidade do empurrão.
 * `cabe`: a vara pode ficar ali? Devolve até onde ele vai; `preso`, ela não tem para onde ir.
 */
export function empurrar(s: Solta, quem: DadosDoEmpurrao, de: Ponto, ate: Ponto, rumo: Ponto, corre: boolean, dt: number, cabe: (v: Vara) => boolean): { x: number; z: number; preso: boolean } | null {
  let t = tocar(s, ate, rumo, quem);
  if (!t) return null;
  let { x, z } = ate, preso = false;
  const antes = s.vara, anda = (x - de.x) * t.nx + (z - de.z) * t.nz;
  if (anda > 0) {
    const perde = anda * (1 - passoCom(quem, pesoNoPonto(s, t), corre));
    x -= t.nx * perde;
    z -= t.nz * perde;
  }
  let sobra = Math.hypot(ate.x - de.x, ate.z - de.z) + SAI_M;
  for (let k = 0; k < 3 && sobra > 1e-5; k++) {
    t = tocar(s, { x, z }, rumo, quem);
    if (!t || t.fundo < 1e-5) break;
    const d = Math.min(t.fundo, sobra), i = giroDe(s), parte = 1 / (1 + (t.braco * t.braco) / i), giro = (d * parte * t.braco) / i;
    sobra -= d;
    // Barrada de um jeito, ela ainda pode ir sem virar, ou só girar.
    const { nx, nz, braco } = t, jeitos = [() => andada(s.vara, nx * d * parte, nz * d * parte, giro), () => andada(s.vara, nx * d, nz * d, 0), () => andada(s.vara, 0, 0, Math.abs(braco) > 0.2 ? d / braco : 0)];
    const livre = jeitos.map((j) => j()).find((v, j) => (j < 2 || Math.abs(braco) > 0.2) && cabe(v));
    if (livre) s.vara = livre;
    else {
      // Ela não sai: é ele que não passa.
      const volta = Math.min(t.fundo, Math.max(0, (x - de.x) * nx + (z - de.z) * nz));
      x -= nx * volta;
      z -= nz * volta;
      preso = true;
      break;
    }
  }
  const a = meioDe(antes), b = meioDe(s.vara);
  s.vx = (b.x - a.x) / dt;
  s.vz = (b.z - a.z) / dt;
  s.w = Math.asin(Math.max(-1, Math.min(1, antes.dx * s.vara.dz - antes.dz * s.vara.dx))) / dt;
  return { x, z, preso };
}

/** Um golpe de quem pesa `kg`, a `forca` (m/s), no ponto `em` dela, para `dir` (unitário): a leve sai na velocidade dele, a pesada mal anda. */
export function golpear(s: Solta, em: Ponto, dir: Ponto, forca: number, kg: number): void {
  const m = meioDe(s.vara), braco = (em.x - m.x) * dir.z - (em.z - m.z) * dir.x, 
    // O ponto sai nesta velocidade, e a coisa anda e gira o que lhe cabe para isso.
    vai = (forca * kg) / (kg + pesoNoPonto(s, em)), j = (vai * s.kg) / (1 + (braco * braco) / giroDe(s));
  s.vx += (dir.x * j) / s.kg;
  s.vz += (dir.z * j) / s.kg;
  s.w += (j * braco) / (s.kg * giroDe(s));
}

/** Um passo dela sozinha, escorregando até parar; o que a barra a para. `false`: já está parada. */
export function escorregar(s: Solta, dt: number, cabe: (v: Vara) => boolean): boolean {
  const vel = Math.hypot(s.vx, s.vz) + Math.abs(s.w) * (s.vara.L / 4 + s.raio);
  if (!anda(s)) {
    s.vx = s.vz = s.w = 0;
    return false;
  }
  const livre = ([[1, 1], [1, 0], [0, 1]] as const).find(([anda, gira]) => {
    const v = andada(s.vara, s.vx * dt * anda, s.vz * dt * anda, s.w * dt * gira);
    if (!cabe(v)) return false;
    s.vara = v;
    return true;
  });
  const k = Math.max(0, 1 - ((s.atrito ?? ATRITO) * dt) / vel);
  s.vx *= livre?.[0] ? k : 0;
  s.vz *= livre?.[0] ? k : 0;
  s.w *= livre?.[1] ? k : 0;
  return true;
}
