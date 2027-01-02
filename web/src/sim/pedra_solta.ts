/**
 * A PEDRA SOLTA QUE SAI DO LUGAR (docs/guias/pedras.md): quanto pesa, como se apoia no chão, quando arrasta e quando rola, e como se
 * deita onde para. É o casco da malha dela (`pedra_unica`), sempre por cima do chão em todos os pontos. Lógica pura, em metros de mundo.
 */
import type { ObstaculoAgua } from './agua_fluidez';
import type { ColisorMundo } from './contato';
import { andada, anda, escorregar, type Ponto, type Solta } from './empurrao';
import { fechoConvexo } from './fecho_convexo';
import { G } from './mapa/traco_queda';
import { comporGiroY, comporInclinado, type ItemFlora } from './flora_plano';
import { PREFIXO_PEDRA, direcoes } from './pedra_malha';
import { FUNDO_ARRANCADA, MIUDA_UNICA, NO_CORPO, TOPO_UNICA, malhaUnica, sementeDoLugar } from './pedra_unica';
import { FICAM, chaveDoTronco, type Vara } from './tronco_levado';

export type PedraDoPlano = Pick<ItemFlora, 'tipo' | 'malha' | 'x' | 'y' | 'z' | 'giro' | 'escala' | 'inclina' | 'cor' | 'tinta' | 'sombra'>;
/** As pedras soltas de um plano. A rocha de outra forma está presa no chão, e a encravada na parede também. */
export const pedrasNoChao = (itens: readonly ItemFlora[]): PedraDoPlano[] =>
  itens.filter((it) => it.malha.startsWith(PREFIXO_PEDRA.solta) && !it.solta).map(({ tipo, malha, x, y, z, giro, escala, inclina, cor, tinta, sombra }) => ({ tipo, malha, x, y, z, giro, escala, cor, sombra, ...(inclina ? { inclina } : {}), ...(tinta ? { tinta } : {}) }));

/** Quilos por metro cúbico da rocha, e que parte da caixa da pegada ela enche. */
const KG_M3 = 2600, CHEIA = 0.6;
const varianteDe = ({ malha }: Pick<PedraDoPlano, 'malha'>): number => Number(malha.slice(malha.lastIndexOf('_') + 1));
const formaDe = (it: Pick<PedraDoPlano, 'malha' | 'x' | 'z' | 'escala'>, arrancada = false): ReturnType<typeof malhaUnica> => malhaUnica(sementeDoLugar(it.x, it.z), varianteDe(it), Math.max(it.escala[0], it.escala[2]) < MIUDA_UNICA, arrancada);
export function pesoDaPedra(it: Pick<PedraDoPlano, 'malha' | 'x' | 'z' | 'escala'>): number {
  const [, , meia, r] = formaDe(it).pegada, [s, sy] = it.escala;
  return KG_M3 * CHEIA * (Math.PI * r * r + 4 * r * meia) * s * s * TOPO_UNICA * sy;
}

/** A malha inteira dela, com fundo, no lugar do plano (3 números por ponto). */
export function pontosDaPedra(it: PedraDoPlano): Float64Array {
  const { v } = formaDe(it, true), m = new Float32Array(16), [sx, sy, sz] = it.escala, out = new Float64Array(v.length);
  if (it.inclina) comporInclinado(m, 0, it.x, it.y, it.z, it.giro, ...it.inclina, sx, sy, sz);
  else comporGiroY(m, 0, it.x, it.y, it.z, it.giro, sx, sy, sz);
  for (let i = 0; i < v.length; i += 3) for (let k = 0; k < 3; k++) out[i + k] = m[k] * v[i] + m[4 + k] * v[i + 1] + m[8 + k] * v[i + 2] + [it.x, it.y, it.z][k];
  return out;
}

/** O giro dela desde onde nasceu: (x, y, z, w). */
export type Giro = [number, number, number, number];
const vezes = ([ax, ay, az, aw]: Giro, [bx, by, bz, bw]: Giro): Giro => {
  const q: Giro = [aw * bx + ax * bw + ay * bz - az * by, aw * by - ax * bz + ay * bw + az * bx, aw * bz + ax * by - ay * bx + az * bw, aw * bw - ax * bx - ay * by - az * bz], l = Math.hypot(...q);
  return q.map((n) => n / l) as Giro;
};
const emVoltaDe = (x: number, y: number, z: number, a: number): Giro => [x * Math.sin(a / 2), y * Math.sin(a / 2), z * Math.sin(a / 2), Math.cos(a / 2)];
function girar([x, y, z, w]: Giro, px: number, py: number, pz: number, out: Float64Array, o: number): void {
  const tx = 2 * (y * pz - z * py), ty = 2 * (z * px - x * pz), tz = 2 * (x * py - y * px);
  out[o] = px + w * tx + y * tz - z * ty;
  out[o + 1] = py + w * ty + z * tx - x * tz;
  out[o + 2] = pz + w * tz + x * ty - y * tx;
}

/** Os rumos em que se procura a ponta do casco: as que sobram bastam para o apoio. */
const RUMOS = direcoes(90, 0, () => 0.5);
/** Os rumos em que a pegada se mede e em que ela pode tombar. */
const DA_PEGADA = 12, TOMBA_PARA = Array.from({ length: 8 }, (_, k) => ({ x: Math.cos((k * Math.PI) / 4), z: Math.sin((k * Math.PI) / 4) }));
/** Lado da grade em que se lê o chão embaixo dela. */
const GRADE = 7;
/** O que ela perde (m/s²) arrastando e rolando; quanto da pancada ergue o que é jogado; e o mais depressa que rola (m/s). */
const ARRASTA = 6, ROLA = 2.4, SALTA = 0.3, VEL_MAX = 6;
/** Da energia do movimento, a parte que a faz passar por cima da própria beira, sozinha e com alguém ainda a empurrar; já rolando, só para abaixo disto (m/s). */
const TOMBA_E = 0.6, EMPURRADA_E = 1.07, ROLANDO_M_S = 0.35;
/** O mais depressa que ela gira (rad/s) e que a beira dela corre (m/s): daí em diante, rola e escorrega. */
const GIRA_MAX = 11, BEIRA_M_S = 3.5;
/** Caindo para o lado em que se deita, ganha isto (rad/s²), até isto (rad/s). O menor giro que se procura (rad), e o que tem de baixar para valer, em partes do giro (m). */
const CAI_RAD_S2 = 16, CAI_MAX = 5, GIRO_MIN = 0.002, BAIXA_M = 0.01;
/** A que nasceu meio enterrada sobe isto por metro andado. */
const AFLORA = 0.9;
/** Em quantas retas de cada lado do meio da testa se procura a face dela. */
const NA_TESTA = 4;
/** Ela não cola no chão que desce mais que isto por metro andado. */
const COLA = 1.4;

export class PedraSolta implements Pick<Solta, 'kg'> {
  readonly kg: number;
  /** O casco, em volta do meio dela, como nasceu e como está. */
  private readonly casco: Float64Array;
  private readonly agora: Float64Array;
  private readonly provisorio: Float64Array;
  x: number; y: number; z: number;
  readonly de: { readonly x: number; readonly y: number; readonly z: number };
  giro: Giro = [0, 0, 0, 1];
  /** Como o corpo a empurra, vista de cima. */
  readonly solta: Solta & { raio: number; atrito: number };
  /** Ainda metida no chão (m). */
  enterro = NaN;
  rola = false;
  private vy = 0;
  private cai = 0;
  noAr = false;
  private contorno: readonly (readonly [number, number])[] = [];
  private readonly alcance: number;
  private readonly chao = new Float64Array(GRADE * GRADE);
  private canto = { x: NaN, z: NaN, passo: 1 };

  constructor(readonly it: PedraDoPlano) {
    this.kg = pesoDaPedra(it);
    const v = pontosDaPedra(it), meio = ((TOPO_UNICA - FUNDO_ARRANCADA) / 2) * it.escala[1], pende = it.inclina, l = pende ? Math.hypot(pende[1], pende[2]) || 1 : 1;
    this.x = it.x + (pende ? (meio * Math.sin(pende[0]) * pende[1]) / l : 0);
    this.y = it.y + meio * (pende ? Math.cos(pende[0]) : 1);
    this.z = it.z + (pende ? (meio * Math.sin(pende[0]) * pende[2]) / l : 0);
    this.de = { x: this.x, y: this.y, z: this.z };
    const pontas = new Set<number>();
    for (const [a, b, c] of RUMOS) {
      let q = 0, longe = -Infinity;
      for (let i = 0; i < v.length; i += 3) {
        const d = v[i] * a + v[i + 1] * b + v[i + 2] * c;
        if (d > longe) { longe = d; q = i; }
      }
      pontas.add(q);
    }
    this.casco = Float64Array.from([...pontas].flatMap((i) => [v[i] - this.x, v[i + 1] - this.y, v[i + 2] - this.z]));
    this.agora = this.casco.slice();
    this.provisorio = this.casco.slice();
    let longe = 0;
    for (let i = 0; i < this.casco.length; i += 3) longe = Math.max(longe, Math.hypot(this.casco[i], this.casco[i + 1], this.casco[i + 2]));
    this.alcance = longe;
    this.solta = { vara: { x: 0, z: 0, dx: 1, dz: 0, L: 0 }, raio: 0, kg: this.kg, vx: 0, vz: 0, w: 0, atrito: ARRASTA, reta: (m, c, r, rumo) => this.entrou(m, c, r, rumo) };
    this.medir();
  }

  /** O contorno visto de cima, com o meio nela. */
  private medir(): void {
    const longe = new Float64Array(DA_PEGADA), p = this.agora;
    for (let i = 0; i < p.length; i += 3) for (let k = 0; k < DA_PEGADA; k++) {
      const a = (k * Math.PI) / DA_PEGADA;
      longe[k] = Math.max(longe[k], Math.abs(p[i] * Math.cos(a) + p[i + 2] * Math.sin(a)));
    }
    this.contorno = fechoConvexo(Array.from({ length: p.length / 3 }, (_, i) => [p[3 * i], p[3 * i + 2]]));
    const k = longe.indexOf(Math.max(...longe)), a = (k * Math.PI) / DA_PEGADA, r = NO_CORPO * longe[(k + DA_PEGADA / 2) % DA_PEGADA], meia = Math.max(0.01, NO_CORPO * longe[k] - r);
    this.solta.raio = r;
    this.solta.vara = { x: this.x - Math.cos(a) * meia, z: this.z - Math.sin(a) * meia, dx: Math.cos(a), dz: Math.sin(a), L: 2 * meia };
  }
  /** Com o meio em `m`: quanto (m) o círculo de raio `r` em `c`, indo para `rumo`, entrou no contorno dela visto de cima. */
  private entrou(m: Ponto, c: Ponto, r: number, rumo: Ponto): number {
    const beira = this.contorno.map(([x, z]): readonly [number, number] => [(m.x + x - c.x) * rumo.x + (m.z + z - c.z) * rumo.z, (m.z + z - c.z) * rumo.x - (m.x + x - c.x) * rumo.z]);
    let fundo = -Infinity;
    for (let k = -NA_TESTA; k <= NA_TESTA; k++) {
      // A face de cá, nesta reta: a mais perto das duas arestas que ela cruza.
      const y = (r * k) / (NA_TESTA + 1);
      let face = Infinity;
      beira.forEach(([f, l], i) => {
        const [g, n] = beira[(i + 1) % beira.length];
        if (l <= y !== n <= y) face = Math.min(face, f + ((g - f) * (y - l)) / (n - l));
      });
      fundo = Math.max(fundo, Math.sqrt(r * r - y * y) - face);
    }
    return fundo;
  }
  /** Do meio ao alto dela (m). */
  get alto(): number {
    let y = 0;
    for (let i = 1; i < this.agora.length; i += 3) y = Math.max(y, this.agora[i]);
    return y;
  }

  /** Lê o chão embaixo dela: daqui em diante é a grade que se pergunta. */
  lerChao(alto: (x: number, z: number) => number): void {
    const meia = this.alcance * 1.1 + 0.05, passo = (2 * meia) / (GRADE - 1), x0 = this.x - meia, z0 = this.z - meia;
    for (let j = 0; j < GRADE; j++) for (let i = 0; i < GRADE; i++) this.chao[j * GRADE + i] = alto(x0 + i * passo, z0 + j * passo);
    this.canto = { x: x0, z: z0, passo };
    if (Number.isNaN(this.enterro)) this.enterro = Math.max(0, this.apoio() - this.y);
  }
  private em(x: number, z: number): number {
    const { canto: c, chao } = this, u = Math.max(0, Math.min(GRADE - 1.0001, (x - c.x) / c.passo)), v = Math.max(0, Math.min(GRADE - 1.0001, (z - c.z) / c.passo)), i = Math.floor(u), j = Math.floor(v), o = j * GRADE + i, a = u - i, b = v - j;
    return (chao[o] * (1 - a) + chao[o + 1] * a) * (1 - b) + (chao[o + GRADE] * (1 - a) + chao[o + GRADE + 1] * a) * b;
  }
  /** A altura do meio dela com o casco encostado no chão, sem furá-lo em ponto nenhum. */
  apoio(p = this.agora, x = this.x, z = this.z): number {
    let y = -Infinity;
    for (let i = 0; i < p.length; i += 3) y = Math.max(y, this.em(x + p[i], z + p[i + 2]) - p[i + 1]);
    return y;
  }
  private virar(g: Giro, para = this.agora): Giro {
    const q = vezes(g, this.giro);
    for (let i = 0; i < para.length; i += 3) girar(q, this.casco[i], this.casco[i + 1], this.casco[i + 2], para, i);
    return q;
  }
  private porGiro(g: Giro): void { this.giro = this.virar(g); }

  /** A vara andou por causa de alguém, ou sozinha: ela vai junto, arrastada ou rolando. */
  private seguirAVara(antes: Vara, dt: number, pode: boolean, energia = TOMBA_E): number {
    const { vara: v } = this.solta, dx = v.x + (v.dx * v.L) / 2 - this.x, dz = v.z + (v.dz * v.L) / 2 - this.z, d = Math.hypot(dx, dz), gira = Math.atan2(antes.dx * v.dz - antes.dz * v.dx, antes.dx * v.dx + antes.dz * v.dz);
    if (gira) this.porGiro(emVoltaDe(0, 1, 0, -gira));
    if (d > 1e-6) {
      const ux = dx / d, uz = dz / d;
      this.rola = pode && !this.noAr ? this.tomba(ux, uz, d / dt, energia) : this.rola && this.noAr;
      if (this.rola) this.porGiro(emVoltaDe(uz, 0, -ux, Math.min(Math.min(GIRA_MAX, BEIRA_M_S / this.alcance) * dt, d / Math.max(0.3 * this.alcance, this.noAr ? this.alcance : this.y - this.em(this.x, this.z)))));
      this.x += dx;
      this.z += dz;
      this.enterro = Math.max(0, this.enterro - d * AFLORA);
    } else this.rola = false;
    return d;
  }
  /** Indo para `(ux, uz)` a `vel`, ela passa por cima da beira em que se apoia? Conta a forma, e a ladeira. */
  private tomba(ux: number, uz: number, vel: number, energia: number): boolean {
    if (this.rola && vel > ROLANDO_M_S) return true;
    const aqui = this.em(this.x, this.z), h = Math.max(0.02, this.y - aqui);
    let beira = 0;
    for (let i = 0; i < this.agora.length; i += 3) {
      const [px, py, pz] = [this.agora[i], this.agora[i + 1], this.agora[i + 2]];
      if (this.y + py - this.em(this.x + px, this.z + pz) < 0.15 * h) beira = Math.max(beira, px * ux + pz * uz);
    }
    const desce = aqui - this.em(this.x + ux * this.alcance, this.z + uz * this.alcance);
    return 0.5 * vel * vel * energia > G * (Math.hypot(beira, h) - h - (beira * desce) / this.alcance);
  }

  /** Deita-se para onde o meio dela desce mais, até não haver para onde. `false`: já está deitada. */
  private deitar(dt: number, cabe: (v: Vara) => boolean): boolean {
    this.cai = Math.min(CAI_MAX, this.cai + CAI_RAD_S2 * dt);
    const aqui = this.apoio();
    for (let a = Math.max(GIRO_MIN, this.cai * dt); a >= GIRO_MIN / 2; a /= 3) {
      let melhor: { x: number; z: number } | null = null, y = aqui - BAIXA_M * a;
      for (const r of TOMBA_PARA) {
        this.virar(emVoltaDe(r.z, 0, -r.x, a), this.provisorio);
        const q = this.apoio(this.provisorio);
        if (q < y) { y = q; melhor = r; }
      }
      if (!melhor) continue;
      const anda = a * Math.max(0, this.y - this.em(this.x, this.z)), { vara } = this.solta, nova = { ...vara, x: vara.x + melhor.x * anda, z: vara.z + melhor.z * anda };
      this.porGiro(emVoltaDe(melhor.z, 0, -melhor.x, a));
      if (cabe(nova)) { this.x += melhor.x * anda; this.z += melhor.z * anda; }
      this.medir();
      return true;
    }
    this.cai = 0;
    return false;
  }

  /**
   * Um passo dela: o que a vara andou com quem a empurrou (`antes`, a de antes do empurrão) ou o que ela anda sozinha, a queda e o
   * deitar-se. `puxada`: presa a uma boca, só arrasta. `false`: está quieta.
   */
  passo(dt: number, antes: Vara | null, cabe: (v: Vara) => boolean, alto: (x: number, z: number) => number, puxada = false): boolean {
    const { solta: s } = this;
    let d = 0;
    if (antes) d = this.seguirAVara(antes, dt, !puxada, EMPURRADA_E);
    else {
      const e = this.alcance, gx = (this.em(this.x - e, this.z) - this.em(this.x + e, this.z)) / (2 * e), gz = (this.em(this.x, this.z - e) - this.em(this.x, this.z + e)) / (2 * e);
      if (this.noAr) s.atrito = 0;
      else {
        s.atrito = this.rola ? ROLA : ARRASTA;
        // Na ladeira ela só não se põe a andar sozinha.
        if (anda(s)) { const k = (G * dt) / (1 + gx * gx + gz * gz); s.vx += gx * k; s.vz += gz * k; }
      }
      const vel = Math.hypot(s.vx, s.vz);
      if (vel > VEL_MAX) { s.vx *= VEL_MAX / vel; s.vz *= VEL_MAX / vel; }
      const era = s.vara;
      if (escorregar(s, dt, cabe)) d = this.seguirAVara(era, dt, true);
      else this.rola = false;
    }
    if (d) this.lerChao(alto);
    if (this.rola) this.medir();
    let mexe = d > 1e-5;
    const chao = this.apoio() - this.enterro;
    if (this.vy <= 0 && !this.noAr && this.y - chao < COLA * d + 0.004) this.y = chao;
    else {
      this.vy -= G * dt;
      this.y += this.vy * dt;
      this.noAr = this.y > chao;
      if (!this.noAr) { this.y = chao; this.vy = 0; }
      mexe = true;
    }
    if (!this.noAr && !this.rola && this.deitar(dt, cabe)) {
      // Deitando-se, o meio desce com ela.
      this.y = this.apoio() - this.enterro;
      mexe = true;
    }
    return mexe;
  }

  /** Erguida numa boca, a `(x, y, z)`, girada de `gira` (rad) desde o último quadro: nunca abaixo do chão. */
  erguer(x: number, y: number, z: number, gira: number, alto: (x: number, z: number) => number): void {
    if (gira) this.porGiro(emVoltaDe(0, 1, 0, -gira));
    this.x = x;
    this.z = z;
    this.enterro = 0;
    this.lerChao(alto);
    this.y = Math.max(y, this.apoio());
    this.noAr = true;
    this.vy = this.cai = this.solta.vx = this.solta.vz = this.solta.w = 0;
    this.medir();
  }
  /** Onde ela iria com o ponto mordido em `(x, z)`, girada de `gira` (rad) em volta dele. */
  varaCom(dx: number, dz: number, gira: number): Vara { return andada(this.solta.vara, dx, dz, gira); }
  /** O golpe a tira do chão um pouco, a leve mais. */
  saltar(): void {
    this.vy = Math.max(this.vy, SALTA * Math.hypot(this.solta.vx, this.solta.vz));
    this.noAr = true;
  }

  /** Um ponto do mundo, no corpo dela, e de volta. */
  paraDentro(p: { x: number; y: number; z: number }): readonly [number, number, number] {
    const out = new Float64Array(3), [x, y, z, w] = this.giro;
    girar([-x, -y, -z, w], p.x - this.x, p.y - this.y, p.z - this.z, out, 0);
    return [out[0], out[1], out[2]];
  }
  paraFora([x, y, z]: readonly [number, number, number], saida: { x: number; y: number; z: number }): void {
    const out = new Float64Array(3);
    girar(this.giro, x, y, z, out, 0);
    saida.x = this.x + out[0];
    saida.y = this.y + out[1];
    saida.z = this.z + out[2];
  }

  /** O que ela é parada: o que barra, e o que a água contorna. */
  colisor(chao: number): ColisorMundo {
    const { vara: v, raio } = this.solta;
    return { tipo: 'pedra', ax: v.x, az: v.z, bx: v.x + v.dx * v.L, bz: v.z + v.dz * v.L, raio, altura: Math.max(0.02, this.y + this.alto - chao), pe: { x: this.x, z: this.z } };
  }
  /** O item do plano no lugar novo, para quem só quer o tamanho e onde está. */
  item(): PedraDoPlano {
    const { dx, dz } = this.solta.vara, { inclina: _, ...it } = this.it;
    return { ...it, x: this.x, y: this.y + this.alto - TOPO_UNICA * it.escala[1], z: this.z, giro: Math.atan2(-dz, dx) };
  }
}

/** As listas da janela sem as que saíram do lugar. `fora`: as chaves delas. */
export const PEDRAS_QUE_FICAM = {
  itens: FICAM.itens,
  colisores: (c: ColisorMundo, fora: ReadonlySet<string>): boolean => c.tipo !== 'pedra' || !c.pe || !fora.has(chaveDoTronco(c.pe.x, c.pe.z)),
  obstaculos: (o: ObstaculoAgua, fora: ReadonlySet<string>): boolean => !o.pedra || !fora.has(chaveDoTronco(o.x, o.z)),
};
