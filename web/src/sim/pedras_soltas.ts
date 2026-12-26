/**
 * PEDRAS SOLTAS EM MOVIMENTO (MA3b): o cascalho que a pata joga para trás ao
 * pisar no chão de pedras (`sim/mapa/chao_pedras`) e o pequeno deslizamento
 * da encosta solta, em que ele escorre morro abaixo e o passo atrasa um pouco.
 * É um chute seco: a pedra sai rápido, dá um ou dois quiques, o atrito a para
 * em cerca de um segundo e ela fica onde parou. Puro e determinístico; só
 * desenho e ritmo do passo: nada aqui barra, prende ou derruba a criatura.
 *
 * Unidades de mundo (u, s). Um número fixo de pedras: a nova toma o lugar da
 * mais antiga. A que assentou fica um tempo e some encolhendo no meio das outras.
 */
import { Rng, clamp01, naFaixa, smoothstep } from './rng';
import { hipot } from './vec';

/** Quantas pedras se movem ou descansam ao mesmo tempo. */
export const MAX_SOLTAS = 192;
/** Quantas das mais antigas já estão encolhendo, para nenhuma sumir de uma vez quando a nova toma o lugar. */
const FOLGA_SOLTAS = 64;
/** Velocidade (u/s) do corpo em que a pata mal raspa e em que joga com toda a força. */
const FORCA: readonly [number, number] = [0.4, 4.5];
/** Pedras miúdas que uma pata joga, devagar e na corrida. */
const POR_PATA: readonly [number, number] = [0.5, 4.5];
/** Meia largura (u) da pedra miúda. */
const MIUDA: readonly [number, number] = [0.016, 0.034];
/** A pedra destacada: meia largura (u), a chance por pata devagar e na corrida, e quanto do chute ela leva. */
const DESTACADA = { raio: [0.045, 0.07], chance: [0.02, 0.09], leva: 0.4 } as const;
/** Velocidade (u/s) com que a miúda sai para trás, devagar e na corrida. */
const CHUTE: readonly [number, number] = [0.6, 2.8];
/** O quanto (rad) o chute abre para os lados, no máximo. */
const ABRE = 0.6;
/** Até onde (u) da pata a pedra que já estava no chão é jogada de novo. */
const ALCANCE = 0.14;
/** Tangente da encosta, no rumo do passo, em que ela começa a ceder (~24°) e em que cede por inteiro (~38°). */
const CEDE: readonly [number, number] = [0.45, 0.78];
/** Distância (u) de subida entre dois deslizamentos na encosta que cede por inteiro. */
const ENTRE_DESLIZES: readonly [number, number] = [1.6, 3.2];
/** Pedras de um deslizamento. */
const PEDRAS_DESLIZE: readonly [number, number] = [5, 8];
/** Quanto do passo o deslizamento tira no pior momento, e quanto (s) ele leva para passar. */
export const ATRASO_DESLIZE = 0.35;
export const DURA_DESLIZE = 0.7;
const GRAVIDADE = 9.8;
/** Atrito (u/s²) da pedra no cascalho: maior que a queda da encosta mais íngreme em que se anda, então toda pedra para. */
const ATRITO = 8;
/** Quiques de uma pedra, quanto da queda cada um devolve e quanto do andar ele deixa. */
const QUIQUES = 2;
const DEVOLVE = 0.32;
const DEIXA = 0.6;
/** Degrau (u) que ela não sobe rolando nem voando mais baixo que ele. */
const BEIRA = 0.22;
/** O quanto (u/s), no máximo, o chão que sobe sob a pedra a levanta: no degrau ela bate, não voa. */
const LEVANTA = 1.2;
/** Vida (s) no chão e tempo (s) de sumir. */
export const VIDA_SOLTA = 16;
const SOME = 0.8;
/** Salto (u) da criatura entre dois passos que é teleporte, não passo. */
export const TELEPORTE = 2;

export interface PassoDaCriatura { x: number; z: number; /** No ar, na água ou parada fora do chão: não mexe em nada. */ noChao: boolean; /** As patas que tocaram o chão neste quadro. */ patas: ReadonlyArray<{ x: number; z: number }> }
/** Altura do chão (u) e quanto dele é pedra solta (0..1). */
export interface ChaoDasPedras { altura(x: number, z: number): number; solta(x: number, z: number): number }

interface Solta {
  x: number; y: number; z: number; vx: number; vy: number; vz: number;
  /** Altura (u) do meio dela quando encosta no chão. */
  piso: number;
  /** O canto de meia unidade em que está, e se ali o chão é de pedra solta. */
  onde: number; solta: boolean;
  raio: number; idade: number; quiques: number; parada: boolean; viva: boolean;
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
  private readonly pedras: Solta[] = Array.from({ length: MAX_SOLTAS }, () => ({ x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, piso: 0, onde: NaN, solta: true, raio: 0, idade: 0, quiques: 0, parada: true, viva: false, q: [0, 0, 0, 1] }));
  private readonly rng: Rng;
  private proxima = 0;
  private vez = 0;
  /** Onde ela estava no passo anterior, se no chão. */
  private readonly antes = { vale: false, x: 0, z: 0 };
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
    if (conferida.viva && conferida.parada && conferida.y - chao.altura(conferida.x, conferida.z) > conferida.raio + 0.05) this.chutar(conferida, 0, 0, 0, 0);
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

  /** O que o passo da criatura mexe: o que cada pata joga para trás e a encosta que cede. */
  private pisar(dt: number, c: PassoDaCriatura, chao: ChaoDasPedras): void {
    const a = this.antes, havia = a.vale, dx = c.x - a.x, dz = c.z - a.z;
    a.vale = c.noChao;
    a.x = c.x;
    a.z = c.z;
    if (!havia || !c.noChao) return;
    const d = hipot(dx, dz);
    if (d < 1e-4 || d > TELEPORTE) return;
    const fx = dx / d, fz = dz / d, v = d / dt, r = this.rng;
    const forca = smoothstep(FORCA[0], FORCA[1], v);
    for (const pata of c.patas) this.raspar(pata, fx, fz, forca, chao);
    const solta = clamp01(chao.solta(c.x, c.z));
    if (solta <= 0) {
      this.subida = 0;
      return;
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
      const lado = (r.next() - 0.5) * 0.7, tras = 0.05 + 0.4 * r.next();
      const p = this.nova(c.x - fz * lado - fx * tras, c.z + fx * lado - fz * tras, MIUDA[0] + (DESTACADA.raio[0] - MIUDA[0]) * r.next(), chao);
      this.chutar(p, -fx - fz * lado * 0.6, -fz + fx * lado * 0.6, 0.8 + 1.2 * r.next(), 0.3 + 0.4 * r.next());
    }
  }

  /** Uma pata toca o chão e joga cascalho para trás do passo `(fx, fz)`. */
  private raspar(pata: { x: number; z: number }, fx: number, fz: number, forca: number, chao: ChaoDasPedras): void {
    const r = this.rng;
    const joga = (p: Solta, leva: number): void => {
      // A soma de dois sorteios: quase todas saem perto do rumo, poucas bem abertas.
      const a = (r.next() + r.next() - 1) * ABRE, s = Math.sin(a), k = Math.cos(a);
      const x = -fx * k + fz * s, z = -fz * k - fx * s, sai = naFaixa(CHUTE, forca) * leva * (0.6 + 0.6 * r.next());
      // Rente ao chão: na encosta o chute acompanha a ladeira, sem voar por cima dela.
      const e = 0.15, ladeira = (chao.altura(pata.x + x * e, pata.z + z * e) - chao.altura(pata.x - x * e, pata.z - z * e)) / (2 * e);
      this.chutar(p, x, z, sai, (0.35 + 1.6 * forca * r.next()) * leva, ladeira);
    };
    for (const p of this.pedras) if (p.viva && p.parada && p.idade < VIDA_SOLTA - SOME && hipot(p.x - pata.x, p.z - pata.z) < ALCANCE) joga(p, p.raio < DESTACADA.raio[0] ? 1 : DESTACADA.leva);
    const solta = clamp01(chao.solta(pata.x, pata.z));
    if (solta <= 0) return;
    const poe = (raio: number, leva: number): void => joga(this.nova(pata.x + (r.next() - 0.5) * 0.1, pata.z + (r.next() - 0.5) * 0.1, raio, chao), leva);
    for (let n = Math.floor(naFaixa(POR_PATA, forca) * solta + r.next()); n > 0; n--) poe(naFaixa(MIUDA, r.next()), 1);
    if (r.chance(naFaixa(DESTACADA.chance, forca) * solta)) poe(naFaixa(DESTACADA.raio, r.next()), DESTACADA.leva);
  }

  private nova(x: number, z: number, raio: number, chao: ChaoDasPedras): Solta {
    const p = this.pedras[this.proxima], r = this.rng;
    this.proxima = (this.proxima + 1) % MAX_SOLTAS;
    const antiga = this.pedras[(this.proxima + FOLGA_SOLTAS) % MAX_SOLTAS];
    if (antiga.viva) antiga.idade = Math.max(antiga.idade, VIDA_SOLTA - SOME);
    p.x = x; p.z = z; p.raio = raio; p.y = chao.altura(x, z) + raio * 0.5;
    p.vx = p.vy = p.vz = 0;
    p.idade = 0; p.viva = true;
    const q = [r.next() - 0.5, r.next() - 0.5, r.next() - 0.5, r.next() - 0.5], l = Math.hypot(...q) || 1;
    p.q = [q[0] / l, q[1] / l, q[2] / l, q[3] / l];
    return p;
  }

  /** Põe a pedra em movimento no rumo `(x, z)`, a `forca` u/s, e `sobe` u/s acima do chão, que nesse rumo sobe `ladeira`. */
  private chutar(p: Solta, x: number, z: number, forca: number, sobe: number, ladeira = 0): void {
    const l = hipot(x, z) || 1;
    p.vx = (x / l) * forca; p.vz = (z / l) * forca; p.vy = sobe + Math.min(LEVANTA, ladeira * forca);
    p.parada = false;
    p.idade = 0;
    p.quiques = 0;
  }

  /** Um passo de física de uma pedra: voa, quica no máximo `QUIQUES` vezes, raspa no chão e para. */
  private rolar(p: Solta, dt: number, gx: number, gz: number, chao: ChaoDasPedras): void {
    // O chão sobe ou desce sob ela a esta velocidade: o voo e o quique se medem em relação a ele.
    const chaoSobe = p.vx * gx + p.vz * gz;
    if (p.vy <= chaoSobe + 0.01 && p.y <= p.piso + 0.01) {
      // A queda ao longo da encosta contra o atrito, que na água e no gramado é maior.
      const k = GRAVIDADE / (1 + gx * gx + gz * gz);
      p.vx -= gx * k * dt; p.vz -= gz * k * dt;
      const agora = hipot(p.vx, p.vz), sobra = agora - ATRITO * (p.solta ? 1 : 1.8) * dt;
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
    p.piso = chao.altura(p.x, p.z) + p.raio * 0.5;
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

  private escrever(i: number): void {
    const p = this.pedras[i], q = p.q, x = q[0], y = q[1], z = q[2], w = q[3], o = i * 16, m = this.matrizes;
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
