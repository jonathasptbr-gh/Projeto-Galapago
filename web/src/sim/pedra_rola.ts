/**
 * UMA PEDRA QUE ROLA: voa, quica no máximo `QUIQUES` vezes, raspa no chão e para. É o corpo comum do cascalho da montanha
 * (`pedras_soltas`) e do que está solto na terra (`terra_solta_mov`). Puro e determinístico. Unidades de mundo (u, s).
 */
import { hipot } from './vec';

export const GRAVIDADE = 9.8;
/** Quiques de uma pedra, quanto da queda cada um devolve e quanto do andar ele deixa. */
const QUIQUES = 2;
const DEVOLVE = 0.32;
const DEIXA = 0.6;
/** Degrau (u) que ela não sobe rolando nem voando mais baixo que ele. */
const BEIRA = 0.22;
/** O quanto (u/s), no máximo, o chão que sobe sob a pedra a levanta: no degrau ela bate, não voa. */
const LEVANTA = 1.2;

export type Quaternio = [number, number, number, number];
export interface PedraQueRola {
  x: number; y: number; z: number; vx: number; vy: number; vz: number;
  /** Altura (u) do meio dela quando encosta no chão, e quanto o meio fica acima dele. */
  piso: number; meio: number;
  raio: number; quiques: number; parada: boolean;
  /** Giro acumulado (quatérnio). */
  q: Quaternio;
}

/** Põe a pedra em movimento no rumo `(x, z)`, a `forca` u/s, e `sobe` u/s acima do chão, que nesse rumo sobe `ladeira`. */
export function chutarPedra(p: PedraQueRola, x: number, z: number, forca: number, sobe: number, ladeira = 0): void {
  const l = hipot(x, z) || 1;
  p.vx = (x / l) * forca; p.vz = (z / l) * forca; p.vy = sobe + Math.min(LEVANTA, ladeira * forca);
  p.parada = false;
  p.quiques = 0;
}

/** Um passo de física: `(gx, gz)` é a encosta sob ela, e `atrito`, o freio do chão (u/s²). */
export function rolarPedra(p: PedraQueRola, dt: number, gx: number, gz: number, atrito: number, altura: (x: number, z: number) => number): void {
  // O chão sobe ou desce sob ela a esta velocidade: o voo e o quique se medem em relação a ele.
  const chaoSobe = p.vx * gx + p.vz * gz;
  if (p.vy <= chaoSobe + 0.01 && p.y <= p.piso + 0.01) {
    // A queda ao longo da encosta contra o atrito.
    const k = GRAVIDADE / (1 + gx * gx + gz * gz);
    p.vx -= gx * k * dt; p.vz -= gz * k * dt;
    const agora = hipot(p.vx, p.vz), sobra = agora - atrito * dt;
    if (sobra < 0.05) {
      p.parada = true;
      p.y = p.piso;
      return;
    }
    p.vx *= sobra / agora; p.vz *= sobra / agora;
  }
  p.vy -= GRAVIDADE * dt;
  const dx = p.vx * dt, dz = p.vz * dt;
  p.x += dx; p.z += dz; p.y += p.vy * dt;
  const antes = p.piso;
  p.piso = altura(p.x, p.z) + p.meio;
  if (p.piso - antes > BEIRA && p.piso - p.y > BEIRA) {
    // A beira de uma laje, mais alta que ela: bate e cai ali, em vez de subir.
    p.x -= dx; p.z -= dz; p.piso = antes;
    p.y = Math.max(p.y, antes);
    p.vx = p.vz = p.vy = 0;
    return;
  }
  if (p.y < p.piso) {
    p.y = p.piso;
    const bate = p.vy - chaoSobe, quica = bate < -0.5 && p.quiques < QUIQUES;
    if (quica) { p.quiques++; p.vx *= DEIXA; p.vz *= DEIXA; }
    p.vy = Math.min(LEVANTA, p.vx * gx + p.vz * gz) - (quica ? DEVOLVE * bate : 0);
  }
  girar(p.q, dz, -dx, hipot(dx, dz) / Math.max(p.raio, 0.02));
}

/** Escreve em `m`, a partir de `o`, a matriz 4×4 de uma peça girada por `q`, de tamanho `(sx, sy, sz)`, com o meio em `(x, y, z)`. */
export function matrizGirada(m: Float32Array, o: number, [x, y, z, w]: Quaternio, sx: number, sy: number, sz: number, px: number, py: number, pz: number): void {
  m[o] = (1 - 2 * (y * y + z * z)) * sx; m[o + 1] = 2 * (x * y + z * w) * sx; m[o + 2] = 2 * (x * z - y * w) * sx;
  m[o + 4] = 2 * (x * y - z * w) * sy; m[o + 5] = (1 - 2 * (x * x + z * z)) * sy; m[o + 6] = 2 * (y * z + x * w) * sy;
  m[o + 8] = 2 * (x * z + y * w) * sz; m[o + 9] = 2 * (y * z - x * w) * sz; m[o + 10] = (1 - 2 * (x * x + y * y)) * sz;
  m[o + 12] = px; m[o + 13] = py; m[o + 14] = pz; m[o + 15] = 1;
}

/** Gira `q` por `angulo` em volta do eixo horizontal `(ex, 0, ez)`. */
function girar(q: Quaternio, ex: number, ez: number, angulo: number): void {
  const l = hipot(ex, ez);
  if (l < 1e-9) return;
  const s = Math.sin(angulo / 2) / l, a = ex * s, c = ez * s, w = Math.cos(angulo / 2), x = q[0], y = q[1], z = q[2], k = q[3];
  q[0] = w * x + a * k - c * y;
  q[1] = w * y - a * z + c * x;
  q[2] = w * z + a * y + c * k;
  q[3] = w * k - a * x - c * z;
  const n = Math.hypot(...q) || 1;
  for (let i = 0; i < 4; i++) q[i] /= n;
}
