/**
 * O BAQUE (VF1e) — LÓGICA PURA: a árvore cortada que chega ao chão.
 *
 * - **Quem está no caminho** (`sairDeLado`): sai pelo lado mais perto, só o bastante para o tronco caber, um pouco antes de ele
 *   chegar. Nunca entra em pedra, em outro tronco, em paredão nem em água mais funda do que aguenta; sem saída perto, fica.
 * - **O que salta** (`sortearBaque`): folha da copa (quanto a estação deixou), graveto e poeira do chão, conforme o tamanho.
 *
 * E o bicho que um golpe derrubou (`sortearTombo`).
 *
 * Números: `dados/corte.json` (`baque`) e `dados/golpes.json` (`tombo`). Posições em metros de mundo.
 */
import corteJson from '../../../dados/corte.json';
import golpesJson from '../../../dados/golpes.json';
import type { LeAltura, LeChao } from './ar_vento';
import { Rng, clamp, distAoSegmento, smoothstep } from './rng';
import { TAU } from './vec';
import { tipoDoChao, type AmostraChao } from './vento_visivel';
import ventoJson from '../../../dados/vento_visivel.json';

const B = corteJson.baque, T = golpesJson.tombo;

// ------------------------------------------------------- quem está no caminho
/** Um tronco visto de cima: do pé à ponta, com o raio. */
export interface Faixa { x: number; z: number; x1: number; z1: number; raio: number }
/** O que barra quem sai, como em `ColisorMundo`. */
export interface Barreira { ax: number; az: number; bx: number; bz: number; raio: number; altura: number }
/** Quem pode estar embaixo: o raio e a altura do corpo, o que ele passa por cima e a água em que fica de pé (m). */
export interface Quem { x: number; z: number; raio: number; alto: number; passa: number; fundo: number }
/** O corpo do bicho pequeno do chão. */
export const MIUDO = { raio: 0.12, alto: 0.2, passa: 0.05, fundo: 0.1 } as const;
/** O tronco que desce, neste quadro. */
export interface Vao {
  faixa: Faixa;
  dt: number;
  /** Quanto falta (s) para ele tocar quem tem `alto` m de altura, a `s` m do pé. */
  falta: (s: number, alto: number) => number;
  barra: readonly Barreira[];
  /** O chão dali aguenta um corpo (na janela e sem paredão)? */
  firme: (x: number, z: number) => boolean;
  fundura: (x: number, z: number) => number;
}

/** O ponto está embaixo do tronco, para quem tem este raio? */
export const naFaixa = (f: Faixa, x: number, z: number, raio: number): boolean => distAoSegmento(x, z, f.x, f.z, f.x1, f.z1) < f.raio + raio - 1e-6;

/** De quanto em quanto (m) se confere o caminho de quem sai, e até onde ele pode roçar no que já tocava. */
const PASSO = 0.1, ROCA = 0.3;

/** Para onde `q` vai neste quadro; `null`: não está no caminho, ainda é cedo ou não há saída. */
export function sairDeLado(v: Vao, q: Quem): { x: number; z: number } | null {
  const { faixa: f } = v, L = Math.hypot(f.x1 - f.x, f.z1 - f.z);
  if (!(L > 0) || !naFaixa(f, q.x, q.z, q.raio)) return null;
  const ex = (f.x1 - f.x) / L, ez = (f.z1 - f.z) / L, s = clamp((q.x - f.x) * ex + (q.z - f.z) * ez, 0, L), falta = v.falta(s, q.alto);
  if (falta > B.antes_s) return null;
  // No que ele já está em cima (a ponte, a pedra), ele pode seguir.
  const barra = v.barra.filter((c) => c.altura > q.passa && distAoSegmento(q.x, q.z, c.ax, c.az, c.bx, c.bz) >= c.raio);
  const fundo = Math.max(q.fundo, v.fundura(q.x, q.z));
  const livre = (x: number, z: number): boolean => barra.every((c) => distAoSegmento(x, z, c.ax, c.az, c.bx, c.bz) >= c.raio + q.raio) && v.firme(x, z) && v.fundura(x, z) <= fundo;
  const chega = (x: number, z: number, d: number): boolean => {
    let saiu = false;
    for (let i = 1, n = Math.ceil(d / PASSO); i <= n; i++) {
      const u = i / n;
      if (livre(q.x + (x - q.x) * u, q.z + (z - q.z) * u)) saiu = true;
      else if (saiu || i === n || u * d > ROCA) return false;
    }
    return true;
  };
  const fora = f.raio + q.raio + B.folga_m, saidas: { x: number; z: number; d: number }[] = [];
  for (let a = -B.sai_ate_m; a <= B.sai_ate_m + 1e-9; a += 0.4) for (const lado of [1, -1]) for (let m = 0; m < 2; m += 0.4) {
    const x = f.x + ex * (s + a) - ez * lado * (fora + m), z = f.z + ez * (s + a) + ex * lado * (fora + m), d = Math.hypot(x - q.x, z - q.z);
    if (d <= B.sai_ate_m) saidas.push({ x, z, d });
  }
  // Atrás do pé ou além da ponta, o mais perto é reto para fora, ou um pouco mais, se o toco ainda barra.
  const px = f.x + ex * s, pz = f.z + ez * s, d = Math.hypot(q.x - px, q.z - pz);
  if (d > 1e-6) for (let r = fora; r < fora + 0.3; r += 0.05) saidas.push({ x: px + ((q.x - px) / d) * r, z: pz + ((q.z - pz) / d) * r, d: r - d });
  const melhor = saidas.sort((a, b) => a.d - b.d).find((p) => chega(p.x, p.z, p.d));
  if (!melhor) return null;
  const k = falta <= v.dt ? 1 : v.dt / falta;
  return { x: q.x + (melhor.x - q.x) * k, z: q.z + (melhor.z - q.z) * k };
}

// -------------------------------------------------------------- o que salta
/** A árvore que acabou de bater no chão. */
export interface Baque extends Faixa {
  /** A copa deitada: onde está o meio dela, quanto vai ao longo e para o lado (m), a linha da espécie (`FOLHAGENS`) e quanta folha tem (0 a 1). `null`: o fogo a levou. */
  copa: { x: number; z: number; a: number; b: number; folhagem: number; folhas: number } | null;
}
/** O comprimento da que caiu (m). */
export const tamanhoDoBaque = (b: Faixa): number => Math.hypot(b.x1 - b.x, b.z1 - b.z);

/** Uma folha, um graveto ou uma gota que salta: o lugar, o chão ali, a velocidade (m/s) e o tamanho (m), se não é o de sempre. */
export interface Salto { x: number; y: number; z: number; chao: number; vx: number; vy: number; vz: number; tam?: number }
/** Um tufo de poeira: de onde a onde o ar o leva, com o chão das duas pontas. */
interface Tufo {
  x: number; y: number; z: number; x1: number; y1: number; z1: number;
  sobe: number; vida: number; nasce: number; abre: number; estica: number; giro: number; alfa: number; fase: number;
  cor: readonly number[];
}
type MedidasDoTufo = Readonly<Record<'sobe' | 'vida' | 'nasce' | 'abre' | 'estica' | 'alfa', readonly number[]>>;
export interface SaiDoBaque { folhas: Salto[]; gravetos: Salto[]; gotas: Salto[]; poeira: Tufo[] }

const quantos = (d: { base: number; por_m: number; teto: number }, L: number): number => Math.min(d.teto, d.base + d.por_m * L);

/** O sorteio de um baque. `parte`: que parte de tudo sai (o ARTÍSTICO, metade). */
export function sortearBaque(b: Baque, r: Rng, chao: LeChao, altura: LeAltura, parte = 1): SaiDoBaque {
  const L = tamanhoDoBaque(b), ex = (b.x1 - b.x) / (L || 1), ez = (b.z1 - b.z) / (L || 1), faixa = (f: readonly number[]): number => r.range(f[0], f[1]);
  const out: SaiDoBaque = { folhas: [], gravetos: [], gotas: [], poeira: [] };
  /** Um salto do ponto a `s` m do meio (ao longo) e `l` m de lado, para fora do eixo. */
  const saltar = (cx: number, cz: number, s: number, l: number, alto: number, d: { lado_ms: readonly number[]; sobe_ms: readonly number[] }): Salto | null => {
    const x = cx + ex * s - ez * l, z = cz + ez * s + ex * l, y = altura(x, z), fora = (l < 0 ? -1 : 1) * faixa(d.lado_ms), junto = r.range(-0.6, 0.6) * Math.abs(fora);
    return y === null || !Number.isFinite(y) ? null : { x, y: y + alto, z, chao: y, vx: -ez * fora + ex * junto, vy: faixa(d.sobe_ms), vz: ex * fora + ez * junto };
  };
  const { copa } = b, F = B.folhas, G = B.gravetos, P = B.poeira;
  if (copa) for (let n = Math.round(quantos(F, L) * copa.folhas * parte); n > 0; n--) {
    const a = r.range(0, 2 * Math.PI), d = Math.sqrt(r.next()), p = saltar(copa.x, copa.z, Math.cos(a) * d * copa.a, Math.sin(a) * d * copa.b, r.range(0.1, 0.9) * copa.b, F);
    if (p) out.folhas.push(p);
  }
  for (let n = Math.round(quantos(G, L) * parte); n > 0; n--) {
    // Da copa, onde estão os galhos; sem ela, do tronco inteiro.
    const p = copa ? saltar(copa.x, copa.z, r.range(-1, 1) * copa.a, r.range(-0.7, 0.7) * copa.b, 0.2, G) : saltar((b.x + b.x1) / 2, (b.z + b.z1) / 2, r.range(-0.5, 0.5) * L, r.range(-1, 1) * b.raio, 0.2, G);
    if (p) out.gravetos.push(p);
  }
  for (let n = Math.round(quantos(P, L) * parte), k = 0, fase = r.int(0, 98); k < n; k++) {
    // Um de cada lado, ao longo do tronco inteiro: a poeira sai de baixo dele.
    const s = ((k + r.next()) / n) * L, lado = k % 2 ? 1 : -1, x = b.x + ex * s - ez * lado * b.raio, z = b.z + ez * s + ex * lado * b.raio, c = chao(x, z);
    if (!c || !Number.isFinite(c.y)) continue;
    const tipo = tipoDoChao(c), leva = faixa(P.leva), torto = r.range(-0.5, 0.5) * leva;
    if (tipo === 'agua') {
      for (let i = 0; i < 2; i++) {
        const p = saltar(x, z, 0, lado * 0.1, 0.02, B.gotas);
        if (p) out.gotas.push(p);
      }
      continue;
    }
    out.poeira.push(levantar(x, z, x - ez * lado * leva + ex * torto, z + ex * lado * leva + ez * torto, c, P, r, altura, fase + k * 10));
  }
  return out;
}

/** O tufo que sai de (x, z) e o ar leva até (x1, z1), na cor do chão `c`. */
function levantar(x: number, z: number, x1: number, z1: number, c: AmostraChao, P: MedidasDoTufo, r: Rng, altura: LeAltura, fase: number): Tufo {
  const faixa = (f: readonly number[]): number => r.range(f[0], f[1]), y1 = altura(x1, z1), neve = smoothstep(0.2, 0.6, c.neve);
  const de = tipoDoChao(c) === 'rocha' ? ventoJson.poeira.cor_rocha : ventoJson.poeira.cor_terra, tom = r.range(0.85, 1.05);
  return {
    x, y: c.y, z, x1, y1: y1 !== null && Number.isFinite(y1) ? y1 : c.y, z1,
    sobe: faixa(P.sobe), vida: faixa(P.vida), nasce: faixa(P.nasce), abre: faixa(P.abre), estica: faixa(P.estica), giro: r.range(0, Math.PI),
    // O chão molhado quase não levanta; a neve, sim.
    alfa: faixa(P.alfa) * (1 - (1 - neve) * B.poeira.molhado * smoothstep(0.2, 0.8, c.umidade)), fase: 1 + (fase % 99),
    cor: de.map((v) => (v + (1.05 - v) * neve) * tom),
  };
}

/** O que o bicho derrubado (`sim/golpeado`) levanta onde bate no chão, a `bateu` m/s: lâminas do capim e um pouco de pó; na água, gotas. */
export interface SaiDoTombo { capim: Salto[]; gotas: Salto[]; poeira: Tufo[] }
export function sortearTombo(x: number, z: number, bateu: number, r: Rng, chao: LeChao, altura: LeAltura, parte = 1): SaiDoTombo {
  const out: SaiDoTombo = { capim: [], gotas: [], poeira: [] }, c = chao(x, z), quanto = Math.min(1, bateu / T.cheio_m_s);
  if (!c || !Number.isFinite(c.y)) return out;
  const faixa = (f: readonly number[]): number => r.range(f[0], f[1]), y = c.y, agua = tipoDoChao(c) === 'agua';
  for (let n = agua || c.grama ? Math.round((agua ? T.gotas : T.capim) * quanto * parte) : 0; n > 0; n--) {
    const a = r.range(0, TAU), v = faixa(T.lado_ms), d = r.range(0.03, 0.15);
    (agua ? out.gotas : out.capim).push({ x: x + Math.cos(a) * d, y: y + 0.1, z: z + Math.sin(a) * d, chao: y, vx: Math.cos(a) * v, vy: faixa(T.sobe_ms) * quanto, vz: Math.sin(a) * v });
  }
  if (!agua) for (let n = Math.round(T.poeira.quantos * quanto), k = 0, fase = r.int(0, 98), a0 = r.range(0, TAU); k < n; k++) {
    const a = a0 + (k * TAU) / n, leva = faixa(T.poeira.leva);
    out.poeira.push(levantar(x, z, x + Math.cos(a) * leva, z + Math.sin(a) * leva, c, T.poeira, r, altura, fase + k * 10));
  }
  return out;
}

/** Os tufos que há ao mesmo tempo: dois baques dos grandes. */
export const MAX_POEIRA_DO_BAQUE = 2 * B.poeira.teto;

/** A poeira dos baques no ar. */
export class PoeiraDoBaque {
  private tufos: { t: number; v: Tufo }[] = [];

  get quantos(): number {
    return this.tufos.length;
  }

  por(novos: readonly Tufo[]): void {
    this.tufos.push(...novos.map((v) => ({ t: 0, v })));
    // Acima do teto, somem os mais velhos.
    this.tufos.splice(0, this.tufos.length - MAX_POEIRA_DO_BAQUE);
  }

  passo(dt: number): void {
    for (const o of this.tufos) o.t += dt;
    this.tufos = this.tufos.filter((o) => o.t < o.v.vida);
  }

  /** No formato do vapor do pulo (`AnelDoPulo.preencherVapor`), com a `cor` de cada ponto. Devolve quantos tufos. */
  preencher(origem: { x: number; y: number; z: number }, pos: Float32Array, outro: Float32Array, fita: Float32Array, cor: Float32Array): number {
    this.tufos.forEach(({ t, v }, n) => {
      const u = t / v.vida, vai = 1 - Math.exp(-t / B.poeira.freia_s), meia = v.nasce + (v.abre - v.nasce) * Math.sqrt(u);
      const cx = Math.cos(v.giro) * meia * v.estica, cz = Math.sin(v.giro) * meia * v.estica;
      for (let j = 0; j < 2; j++) {
        const k = n * 2 + j, l = j ? 1 : -1;
        pos[k * 3] = v.x + (v.x1 - v.x) * vai + l * cx - origem.x;
        pos[k * 3 + 1] = v.y + (v.y1 - v.y) * vai + meia * 0.5 + v.sobe * vai - origem.y;
        pos[k * 3 + 2] = v.z + (v.z1 - v.z) * vai + l * cz - origem.z;
        outro[k * 3] = pos[k * 3] + cx;
        outro[k * 3 + 1] = pos[k * 3 + 1];
        outro[k * 3 + 2] = pos[k * 3 + 2] + cz;
        fita.set([meia, v.alfa * smoothstep(0, B.poeira.surge_s, t) * (1 - u) * (1 - u), l, -v.fase - clamp(u, 0.01, 0.99)], k * 4);
        cor.set(v.cor, k * 3);
      }
    });
    return this.tufos.length;
  }
}
