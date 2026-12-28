/**
 * R49: a trama de trilhas da montanha. As paradas (o cume, os cumes menores,
 * os lagos do alto, os platôs e as saídas do pé) ligam-se às vizinhas pelo
 * caminho mais fácil da encosta: ele sobe aos poucos, cruza o rio só a vau e
 * aproveita a trilha que já passa ali, e por isso as trilhas se bifurcam, se
 * cruzam e se reencontram. Quem assenta a pedra em volta é `montanha_pedra`.
 * Puro na semente.
 */
import { sal } from './campo';
import { primeiraMontanha, somaDaMontanha } from './montanha';
import type { LongeDaAgua } from './paredoes';
import { hash2, ruidoValor } from './ruido';
import { hipot } from '../vec';

/** Uma trilha, ponto a ponto (`PASSO_DO_TRACO` u): o lugar, a altura (u) e a meia largura (u). As que vão ao cume ou ao pé começam em cima. */
export interface Caminho { x: Float64Array; z: Float64Array; h: Float64Array; meia: Float64Array }

/** Um vau: as duas margens (u), em terra firme, de cada lado de um trecho manso do rio. */
export type Vau = readonly [number, number, number, number];
/** O que a trama lê dos rios: onde se passa a vau e a beira de cada lago do alto. */
export interface AguasDaTrama { vaus: readonly Vau[]; lagos: ReadonlyArray<readonly [number, number]> }

/** O passo (u) do traço e a maior inclinação (u/u) da trilha. */
export const PASSO_DO_TRACO = 2;
export const DESCE_MAX = 0.4;
/** Meia largura (u) da trilha, a do encontro de duas, a do platô e a do terreiro do cume. */
const LARGO: readonly [number, number] = [1.8, 3.2];
const ENCONTRO_LARGO: readonly [number, number] = [3.4, 5];
const PLATO: readonly [number, number] = [7, 10.5];
const CUME_LARGO = 5.5;

/** As paradas: a que distância (u) uma da outra, até onde do cume, e a altura (soma do maciço, u) a partir da qual há platô. */
const ENTRE_PARADAS = 62;
const PARADAS_ATE = 250;
const PLATO_SOMA = 14;
/** Por quantos lados se sai do cume. */
const DO_CUME = 3;
/** As saídas do pé: quantas, e a soma (u) do maciço em que a trilha acaba no campo. */
const SAIDAS = 7;
export const FIM_DA_TRILHA = 5;

/** A malha (u) da busca, até onde (u, do cume) ela vai, e os 16 rumos de um passo. */
const MALHA = 4;
const ATE = 348;
const RUMOS = [[1, 0], [2, 1], [1, 1], [1, 2], [0, 1], [-1, 2], [-1, 1], [-2, 1], [-1, 0], [-2, -1], [-1, -1], [-1, -2], [0, -1], [1, -2], [1, -1], [2, -1]] as const;
/** A inclinação (u/u) que a trilha procura; a que ela já corta na encosta; e o preço dela, por u/u. */
const PROCURA = 0.3;
const PARTE = 0.4;
const PRECO_DO_CORTE = 40;
/** O preço (u) de virar um rumo e dois; o de cruzar um rio. */
const VIRA = [0, 1.2, 4] as const;
const PRECO_DO_VAU = 10;
/** A que distância (u) da água a trilha passa. */
const DA_AGUA = 3.4;
/** A até quantos u de outra trilha se está nela; até quantos se está ao lado, com o preço de correr ali no mesmo nível e noutro. */
const NELA = 2.9;
const AO_LADO = 12;
const PRECO_NELA = 0.42;
const PRECO_AO_LADO: readonly [number, number] = [1.5, 5];
const OUTRO_NIVEL = 1.2;
/** O preço de a trilha do cume correr em outra ou ao lado dela: cada uma desce pela sua encosta. */
const PRECO_SOZINHA = 6;
/** Quanto a busca se apressa para o fim (o preço, por u, do que falta): mais, ela é rápida e aproveita menos o que já existe. */
const PRESSA = 0.8;
/** A até quantos u da borda de uma queda a trilha só passa na altura da água, com tanto (u) de diferença. */
const DA_QUEDA = 10.5;
const VAU_ALTO = 2;

const S = 91127;

interface Parada { x: number; z: number; tipo: 'cume' | 'menor' | 'lago' | 'plato' | 'pe' }

/** A malha da busca: o chão, a distância à água e a trilha mais perto de cada nó. */
interface Malha { n: number; x0: number; z0: number; chao: Float32Array; agua: Float32Array; trilha: Float32Array; nivel: Float32Array; ponto: Int32Array }

/** As paradas da montanha, da mais importante à mais comum; nenhuma a menos de `ENTRE_PARADAS` de outra que veio antes, fora a folga das primeiras. */
function paradas(semente: number, longe: LongeDaAgua, lagos: AguasDaTrama['lagos']): Parada[] {
  const m = primeiraMontanha(semente), s0 = sal(S, semente), out: Parada[] = [{ x: m.x, z: m.z, tipo: 'cume' }];
  const cabe = (x: number, z: number, folga: number): boolean => out.every((p) => hipot(p.x - x, p.z - z) >= folga);
  for (const c of m.cumes.slice(1)) if (cabe(c.x, c.z, 0.7 * ENTRE_PARADAS)) out.push({ x: c.x, z: c.z, tipo: 'menor' });
  for (const [x, z] of lagos) if (hipot(x - m.x, z - m.z) < PARADAS_ATE && cabe(x, z, 0.6 * ENTRE_PARADAS)) out.push({ x, z, tipo: 'lago' });
  // Os platôs: em cada casa, o lugar mais plano; dos planos, os que cabem.
  const casa = ENTRE_PARADAS / 2, k = Math.ceil(PARADAS_ATE / casa), planos: Array<[number, number, number]> = [];
  for (let j = -k; j <= k; j++) for (let i = -k; i <= k; i++) {
    let melhor: [number, number, number] | null = null;
    for (let q = 0; q < 6; q++) {
      const x = m.x + (i + hash2(i * 7 + q, j, s0)) * casa, z = m.z + (j + hash2(i * 7 + q, j, s0 + 1)) * casa;
      if (hipot(x - m.x, z - m.z) > PARADAS_ATE || somaDaMontanha(x, z, semente) < PLATO_SOMA || longe(x, z, 12, semente) < 12) continue;
      const y = (a: number, b: number): number => longe.chao(x + a, z + b, semente), g = hipot(y(6, 0) - y(-6, 0), y(0, 6) - y(0, -6)) / 12;
      if (!melhor || g < melhor[0]) melhor = [g, x, z];
    }
    if (melhor) planos.push(melhor);
  }
  for (const [, x, z] of planos.sort((a, b) => a[0] - b[0])) if (cabe(x, z, ENTRE_PARADAS)) out.push({ x, z, tipo: 'plato' });
  for (let i = 0; i < SAIDAS; i++) {
    const a = ((i + 0.6 * hash2(i, 3, s0)) / SAIDAS) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
    let r = ATE - 12;
    while (r > 150 && somaDaMontanha(m.x + r * c, m.z + r * s, semente) < FIM_DA_TRILHA) r -= 2;
    // Fora da água.
    while (r < ATE - 8 && longe(m.x + r * c, m.z + r * s, 6, semente) < 6) r += 2;
    out.push({ x: m.x + r * c, z: m.z + r * s, tipo: 'pe' });
  }
  return out;
}

/** Os pares de paradas vizinhas: nenhuma terceira está mais perto das duas do que elas entre si. A saída do pé liga-se só à parada mais perto. */
function pares(lista: readonly Parada[], chao: (x: number, z: number) => number): Array<readonly [Parada, Parada]> {
  const alto = lista.map((p) => chao(p.x, p.z)), out: Array<{ d: number; par: readonly [Parada, Parada] }> = [];
  // Subir custa: a vizinha é a que se alcança andando de lado.
  const d = (i: number, j: number): number => hipot(hipot(lista[i].x - lista[j].x, lista[i].z - lista[j].z), 2.2 * (alto[i] - alto[j]));
  lista.forEach((p, i) => {
    if (p.tipo === 'pe') {
      let perto = -1;
      lista.forEach((o, j) => { if (o.tipo !== 'pe' && (perto < 0 || d(i, j) < d(i, perto))) perto = j; });
      if (perto >= 0) out.push({ d: 1e4 + d(i, perto), par: [lista[perto], p] });
      return;
    }
    for (let j = 0; j < i; j++) {
      const o = lista[j], q = d(i, j);
      if (o.tipo === 'pe' || lista.some((t, k) => k !== i && k !== j && t.tipo !== 'pe' && Math.max(d(i, k), d(j, k)) < 0.94 * q)) continue;
      out.push({ d: q, par: alto[j] >= alto[i] ? [o, p] : [p, o] });
    }
  });
  // De cada parada se sai por mais de um lado, e do cume por `DO_CUME`: as vizinhas que faltam, cada uma para um rumo.
  lista.forEach((p, i) => {
    if (p.tipo === 'pe') return;
    const rumo = (o: Parada): readonly [number, number] => { const l = hipot(o.x - p.x, o.z - p.z); return [(o.x - p.x) / l, (o.z - p.z) / l]; };
    const saem = out.filter(({ par }) => par.includes(p)).map(({ par: [a, b] }) => rumo(a === p ? b : a));
    const outras = lista.map((_, j) => j).filter((j) => j !== i && lista[j].tipo !== 'pe').sort((a, b) => d(i, a) - d(i, b));
    for (const j of outras) {
      if (saem.length >= (p.tipo === 'cume' ? DO_CUME : 2)) break;
      const v = rumo(lista[j]);
      if (saem.some(([a, b]) => a * v[0] + b * v[1] > 0.5)) continue;
      saem.push(v);
      out.push({ d: d(i, j), par: alto[j] >= alto[i] ? [lista[j], p] : [p, lista[j]] });
    }
  });
  // As do cume primeiro: cada uma desce pelo seu lado, e as outras é que as encontram.
  return out.sort((a, b) => Number(b.par.includes(lista[0])) - Number(a.par.includes(lista[0])) || a.d - b.d).map((o) => o.par);
}

/** Fila de prioridade: o estado de menor custo sai primeiro. */
class Fila {
  private readonly c: number[] = [];
  private readonly v: number[] = [];
  get vazia(): boolean { return !this.v.length; }
  por(custo: number, valor: number): void {
    const { c, v } = this;
    let i = v.length;
    c.push(custo); v.push(valor);
    while (i) {
      const p = (i - 1) >> 1;
      if (c[p] <= custo) break;
      c[i] = c[p]; v[i] = v[p]; i = p;
    }
    c[i] = custo; v[i] = valor;
  }
  tirar(): number {
    const { c, v } = this, topo = v[0], custo = c.pop()!, valor = v.pop()!, n = v.length;
    if (n) {
      let i = 0;
      for (;;) {
        let f = 2 * i + 1;
        if (f >= n) break;
        if (f + 1 < n && c[f + 1] < c[f]) f++;
        if (c[f] >= custo) break;
        c[i] = c[f]; v[i] = v[f]; i = f;
      }
      c[i] = custo; v[i] = valor;
    }
    return topo;
  }
}

/** A busca do caminho mais fácil entre dois nós, com a memória de trabalho de uma montanha. */
class Busca {
  private readonly custo: Float32Array;
  private readonly veio: Int32Array;
  private readonly vez: Uint16Array;
  private rodada = 0;
  /** Por nó, os vaus que começam nele: o nó do outro lado e o rumo da passagem. */
  private readonly vaus = new Map<number, Array<readonly [number, number]>>();

  constructor(private readonly g: Malha, vaus: readonly Vau[]) {
    const t = g.n * g.n * 16;
    this.custo = new Float32Array(t);
    this.veio = new Int32Array(t);
    this.vez = new Uint16Array(t);
    const no = (x: number, z: number): number => Math.round((z - g.z0) / MALHA) * g.n + Math.round((x - g.x0) / MALHA);
    for (const [ax, az, bx, bz] of vaus) {
      const a = no(ax, az), b = no(bx, bz), r = Math.round((Math.atan2(bz - az, bx - ax) / Math.PI) * 8);
      if (a === b || !(g.agua[a] >= DA_AGUA && g.agua[b] >= DA_AGUA)) continue;
      for (const [p, q, rumo] of [[a, b, r & 15], [b, a, (r + 8) & 15]]) this.vaus.set(p, [...this.vaus.get(p) ?? [], [q, rumo]]);
    }
  }

  /** Os nós do caminho de `de` a `ate`, ou `null` se não há; `sozinha`, a trilha se afasta das outras em vez de as aproveitar. */
  achar(de: number, ate: number, sozinha: boolean): number[] | null {
    const { n, chao, agua, trilha, nivel } = this.g, { custo, veio, vez } = this, fila = new Fila(), agora = ++this.rodada;
    const ax = ate % n, az = Math.floor(ate / n), falta = (no: number): number => PRESSA * MALHA * hipot((no % n) - ax, Math.floor(no / n) - az);
    const chega = (e: number, c: number, pai: number): void => {
      if (vez[e] === agora && custo[e] <= c) return;
      vez[e] = agora; custo[e] = c; veio[e] = pai;
      fila.por(c + falta(e >> 4), e);
    };
    for (let r = 0; r < 16; r++) chega(de * 16 + r, 0, -1);
    while (!fila.vazia) {
      const e = fila.tirar(), no = e >> 4, rumo = e & 15, c = custo[e];
      if (no === ate) {
        const out: number[] = [];
        for (let p = e; p >= 0; p = veio[p]) if (out[out.length - 1] !== p >> 4) out.push(p >> 4);
        return out.reverse();
      }
      for (const [q, r] of this.vaus.get(no) ?? []) {
        const v = Math.min((r - rumo) & 15, (rumo - r) & 15);
        if (v <= 3) chega(q * 16 + r, c + PRECO_DO_VAU + MALHA * hipot((no % n) - (q % n), Math.floor(no / n) - Math.floor(q / n)) + 2 * v, e);
      }
      const i = no % n, j = Math.floor(no / n);
      for (let v = -2; v <= 2; v++) {
        const r = (rumo + v) & 15, [dx, dz] = RUMOS[r], a = i + dx, b = j + dz;
        if (a < 0 || b < 0 || a >= n || b >= n) continue;
        const q = b * n + a, d = MALHA * hipot(dx, dz);
        // Entre os dois nós pode haver um fio d'água: só se as duas distâncias a ele não cabem no passo é certo que não.
        if (agua[q] < DA_AGUA || agua[no] + agua[q] <= d + 1.5) continue;
        const g = Math.abs(chao[q] - chao[no]) / d;
        let p = d * (1 + (g / PROCURA) ** 2 + (g > PARTE ? PRECO_DO_CORTE * (g - PARTE) : 0));
        if (sozinha) p *= trilha[q] < AO_LADO ? PRECO_SOZINHA : 1;
        else if (trilha[q] < NELA && trilha[no] < NELA) p = d * PRECO_NELA * (1 + (g / PROCURA) ** 2);
        else if (trilha[q] < AO_LADO) p *= PRECO_AO_LADO[Math.abs(nivel[q] - chao[q]) > OUTRO_NIVEL ? 1 : 0];

        chega(q * 16 + r, c + p + VIRA[Math.abs(v)], e);
      }
    }
    return null;
  }
}

/** A linha por perto dos pontos, sem quina, com as pontas neles e um ponto a cada `PASSO_DO_TRACO`. */
function curva(px: readonly number[], pz: readonly number[]): { x: number[]; z: number[] } {
  const n = px.length, em = (v: readonly number[], i: number): number => v[Math.max(0, Math.min(n - 1, i))], fx: number[] = [], fz: number[] = [];
  for (let i = -2; i < n; i++) for (let k = 0; k < 8; k++) {
    const t = k / 8, a = (1 - t) ** 3 / 6, b = (3 * t ** 3 - 6 * t * t + 4) / 6, c = (-3 * t ** 3 + 3 * t * t + 3 * t + 1) / 6, d = t ** 3 / 6;
    fx.push(a * em(px, i) + b * em(px, i + 1) + c * em(px, i + 2) + d * em(px, i + 3));
    fz.push(a * em(pz, i) + b * em(pz, i + 1) + c * em(pz, i + 2) + d * em(pz, i + 3));
  }
  fx.push(px[n - 1]);
  fz.push(pz[n - 1]);
  let total = 0;
  for (let i = 1; i < fx.length; i++) total += hipot(fx[i] - fx[i - 1], fz[i] - fz[i - 1]);
  const partes = Math.max(1, Math.round(total / PASSO_DO_TRACO)), passo = total / partes, x = [px[0]], z = [pz[0]];
  for (let i = 1, anda = 0; i < fx.length && x.length < partes; i++) {
    const d = hipot(fx[i] - fx[i - 1], fz[i] - fz[i - 1]);
    while (anda + d >= passo * x.length && x.length < partes) {
      const t = (passo * x.length - anda) / d;
      x.push(fx[i - 1] + t * (fx[i] - fx[i - 1]));
      z.push(fz[i - 1] + t * (fz[i] - fz[i - 1]));
    }
    anda += d;
  }
  x.push(px[n - 1]);
  z.push(pz[n - 1]);
  return { x, z };
}

/** As alturas da trilha, as pontas paradas, sem subir nem descer mais que `DESCE_MAX`. */
function alisar(alto: Float64Array): void {
  const n = alto.length, d = DESCE_MAX * PASSO_DO_TRACO, fim = alto[n - 1];
  for (let i = 1; i < n; i++) alto[i] = Math.max(alto[i - 1] - d, Math.min(alto[i - 1] + d, alto[i]));
  alto[n - 1] = Math.max(alto[0] - d * (n - 1), Math.min(alto[0] + d * (n - 1), fim));
  for (let i = n - 2; i > 0; i--) alto[i] = Math.max(alto[i + 1] - d, Math.min(alto[i + 1] + d, alto[i]));
}

/** Quanto (u) abaixo da água a trilha chega ao vau: mais fundo, ela cortaria a margem. */
const VAU_FUNDO = 0.3;
/** A até quanto (u) de outra trilha esta já corre no nível dela, e a de uma parada, no nível da parada. */
const ENCONTRO = 4.5;
const NA_PARADA = 8;

/** A altura e a largura da trilha `k` ao longo do traço, dadas as que já existem. */
function nivelar(semente: number, longe: LongeDaAgua, k: number, xs: readonly number[], zs: readonly number[], outras: readonly Caminho[], lista: readonly Parada[]): Caminho {
  const s0 = sal(S, semente), chao = (x: number, z: number): number => longe.chao(x, z, semente);
  const n = xs.length, alto = Float64Array.from(xs, (_, i) => chao(xs[i], zs[i])), meia = new Float64Array(n);
  for (const p of lista) if (p.tipo !== 'pe' && p.tipo !== 'lago') for (let i = 0; i < n; i++) if (hipot(p.x - xs[i], p.z - zs[i]) < NA_PARADA) alto[i] = chao(p.x, p.z);
  // No encontro com outra trilha a altura é a dela e, junto da água, a da água, que manda: esta desce ou sobe até lá.
  for (const naAgua of [false, true]) for (let i = 0; i < n; i++) {
    let y = NaN, perto = ENCONTRO;
    if (naAgua) { if (longe(xs[i], zs[i], 3, semente) < 3) y = Math.max(chao(xs[i], zs[i]), (longe.nivel(xs[i], zs[i], semente) ?? -Infinity) - VAU_FUNDO); }
    else for (const o of outras) for (let j = 0; j < o.x.length; j++) { const d = hipot(o.x[j] - xs[i], o.z[j] - zs[i]); if (d < perto) { perto = d; y = o.h[j]; } }
    if (y === y) for (let j = Math.max(0, i - 40); j < Math.min(n, i + 41); j++) {
      const d = Math.abs(i - j) * PASSO_DO_TRACO * DESCE_MAX * 0.9;
      alto[j] = Math.max(y - d, Math.min(y + d, alto[j]));
    }
  }
  for (let v = 0; v < 2; v++) alisar(alto);
  for (let i = 0; i < n; i++) meia[i] = LARGO[0] + (LARGO[1] - LARGO[0]) * ruidoValor(i / 9, k, s0 + 5);
  return { x: Float64Array.from(xs), z: Float64Array.from(zs), h: alto, meia };
}

/** Os dois trechos a menos disto (u) se tocam; e o desnível (u) que ali se deixa: tanto no encontro e tanto por u de distância. */
const TOCAM = 3;
const DESNIVEL: readonly [number, number] = [0.1, 0.3];
/** Trechos a até isto (em passos) são da mesma perna. */
export const MESMA_PERNA = 15;

/** Onde duas trilhas se tocam, as duas vão ao encontro da mesma altura, aos poucos, sem passar de `DESCE_MAX`. */
function acertarCruzamentos(caminhos: readonly Caminho[], parado: (x: number, z: number) => boolean): void {
  const pares: Array<{ p: Float64Array; i: number; o: Float64Array; k: number; cabe: number }> = [], fixas = new Map<Float64Array, Set<number>>();
  for (const c of caminhos) fixas.set(c.h, new Set([...c.x.keys()].filter((i) => parado(c.x[i], c.z[i]))));
  caminhos.forEach((p, q) => caminhos.slice(q).forEach((o, r) => {
    for (let i = 0; i < p.x.length; i++) for (let k = r ? 0 : i + MESMA_PERNA + 1; k < o.x.length; k++) {
      const d = hipot(p.x[i] - o.x[k], p.z[i] - o.z[k]);
      if (d < TOCAM) pares.push({ p: p.h, i, o: o.h, k, cabe: DESNIVEL[0] + DESNIVEL[1] * d });
    }
  }));
  for (const { h } of caminhos) for (let i = 1; i < h.length; i++) pares.push({ p: h, i: i - 1, o: h, k: i, cabe: DESCE_MAX * PASSO_DO_TRACO });
  // Aproxima as duas alturas, meio a meio, até caberem; as paradas não saem do lugar.
  for (let v = 0, corta = true; corta && v < 2000; v++) {
    corta = false;
    for (const { p, i, o, k, cabe } of pares) {
      const passa = Math.abs(p[i] - o[k]) - cabe;
      if (passa <= 0.02) continue;
      const move = Math.sign(o[k] - p[i]) * passa, a = fixas.get(p)!.has(i), b = fixas.get(o)!.has(k);
      if (a && b) continue;
      corta = true;
      if (!a) p[i] += b ? move : move / 2;
      if (!b) o[k] -= a ? move : move / 2;
    }
  }
}

/** A trama de trilhas da montanha da semente. */
export function tracarTrilhas(semente: number, longe: LongeDaAgua, { vaus, lagos }: AguasDaTrama): Caminho[] {
  const m = primeiraMontanha(semente), s0 = sal(S, semente), n = Math.ceil((2 * ATE) / MALHA) + 1, x0 = m.x - (MALHA * (n - 1)) / 2, z0 = m.z - (MALHA * (n - 1)) / 2, t = n * n;
  const g: Malha = { n, x0, z0, chao: new Float32Array(t), agua: new Float32Array(t), trilha: new Float32Array(t).fill(Infinity), nivel: new Float32Array(t), ponto: new Int32Array(t) };
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const x = x0 + i * MALHA, z = z0 + j * MALHA, q = j * n + i;
    if (hipot(x - m.x, z - m.z) > ATE) continue;
    g.chao[q] = longe.chao(x, z, semente);
    g.agua[q] = longe(x, z, 12, semente);
  }
  // Ao lado de uma queda, mais baixa ela cortaria a margem, e mais alta aterraria a borda.
  for (const { linha: [[x, z]], topo } of longe.quedas(m.x - ATE, m.z - ATE, m.x + ATE, m.z + ATE, semente)) {
    const r = Math.ceil(DA_QUEDA / MALHA), u = Math.round((x - x0) / MALHA), v = Math.round((z - z0) / MALHA);
    for (let b = Math.max(0, v - r); b <= Math.min(n - 1, v + r); b++) for (let a = Math.max(0, u - r); a <= Math.min(n - 1, u + r); a++) {
      if (hipot(x0 + a * MALHA - x, z0 + b * MALHA - z) < DA_QUEDA && Math.abs(g.chao[b * n + a] - topo) > VAU_ALTO) g.agua[b * n + a] = 0;
    }
  }
  const lista = paradas(semente, longe, lagos), busca = new Busca(g, vaus), caminhos: Caminho[] = [];
  const no = (p: { x: number; z: number }): number => Math.round((p.z - z0) / MALHA) * n + Math.round((p.x - x0) / MALHA);
  /** Põe a trilha na malha: quem vier depois a aproveita ou se afasta. */
  const marcar = (c: Caminho, k: number): void => {
    const r = Math.ceil(AO_LADO / MALHA);
    for (let i = 0; i < c.x.length; i++) {
      const u = Math.round((c.x[i] - x0) / MALHA), v = Math.round((c.z[i] - z0) / MALHA);
      for (let b = Math.max(0, v - r); b <= Math.min(n - 1, v + r); b++) for (let a = Math.max(0, u - r); a <= Math.min(n - 1, u + r); a++) {
        const q = b * n + a, d = hipot(x0 + a * MALHA - c.x[i], z0 + b * MALHA - c.z[i]);
        if (d < g.trilha[q]) { g.trilha[q] = d; g.nivel[q] = c.h[i]; g.ponto[q] = k * 65536 + i; }
      }
    }
  };
  const naTrilha = (q: number): boolean => g.trilha[q] < NELA;
  const lugar = (q: number): readonly [number, number] => {
    if (!naTrilha(q)) return [x0 + (q % n) * MALHA, z0 + Math.floor(q / n) * MALHA];
    const c = caminhos[g.ponto[q] >> 16], i = g.ponto[q] & 65535;
    return [c.x[i], c.z[i]];
  };
  for (const [a, b] of pares(lista, (x, z) => longe.chao(x, z, semente))) {
    const nos = busca.achar(no(a), no(b), a.tipo === 'cume' || b.tipo === 'cume');
    if (!nos) continue;
    // Só o que ainda não é trilha vira trilha nova, presa às pontas na que já existe.
    for (let i = 0; i + 1 < nos.length;) {
      if (naTrilha(nos[i]) && naTrilha(nos[i + 1])) { i++; continue; }
      let j = i + 1;
      while (j + 1 < nos.length && !naTrilha(nos[j])) j++;
      const pts = nos.slice(i, j + 1).map(lugar);
      if (!i && !naTrilha(nos[0])) pts[0] = [a.x, a.z];
      if (j === nos.length - 1 && !naTrilha(nos[j])) pts[pts.length - 1] = [b.x, b.z];
      i = j;
      const { x, z } = curva(pts.map((p) => p[0]), pts.map((p) => p[1]));
      if (x.length < 4) continue;
      const c = nivelar(semente, longe, caminhos.length, x, z, caminhos, lista);
      marcar(c, caminhos.length);
      caminhos.push(c);
    }
  }
  // Não se mexem o cume nem o vau: ali a altura é a da água.
  acertarCruzamentos(caminhos, (x, z) => hipot(x - m.x, z - m.z) < 0.1 || longe(x, z, 1, semente) < 1);
  // O terreiro de cada parada, redondo; e um alargamento onde uma trilha sai de outra.
  const abrir = (x: number, z: number, r: number, h: number): void => {
    for (const c of caminhos) for (let i = 0; i < c.x.length; i++) {
      const d = hipot(c.x[i] - x, c.z[i] - z);
      if (d < r && Math.abs(c.h[i] - h) < OUTRO_NIVEL) c.meia[i] = Math.max(c.meia[i], Math.sqrt(r * r - d * d));
    }
  };
  const alturaEm = (p: { x: number; z: number }): number => { const q = no(p); return naTrilha(q) ? caminhos[g.ponto[q] >> 16].h[g.ponto[q] & 65535] : Number.NaN; };
  lista.forEach((p, i) => {
    const s = hash2(i, 9, s0);
    if (p.tipo !== 'pe') abrir(p.x, p.z, p.tipo === 'plato' ? PLATO[0] + (PLATO[1] - PLATO[0]) * s : CUME_LARGO, alturaEm(p));
  });
  caminhos.forEach((c, k) => { for (const i of [0, c.x.length - 1]) if (somaDaMontanha(c.x[i], c.z[i], semente) > FIM_DA_TRILHA + 2) abrir(c.x[i], c.z[i], ENCONTRO_LARGO[0] + (ENCONTRO_LARGO[1] - ENCONTRO_LARGO[0]) * hash2(k, i ? 1 : 0, s0 + 2), c.h[i]); });
  return caminhos;
}
