/**
 * A MONTANHA DE PEDRA: todo ponto da montanha é uma de duas coisas, rocha com
 * volume ou chão vivo (caminho, clareira, beira d'água). Primeiro se traça a
 * rede de caminhos, do cume ao pé, dando a volta; o resto é partido em rochas
 * de três portes, encostadas umas nas outras (cada divisa é uma reta, e a maior
 * empurra a menor), com o topo num dos andares da montanha. O chão do jogo é o topo do bloco, e a malha
 * (`malha_pedra`) desenha só a face que passa do vizinho. Puro em `(x, z, semente)`.
 */
import { sal } from './campo';
import { RAIO_MACICO, chaveDoMundo, primeiraMontanha, somaDaMontanha } from './montanha';
import type { LongeDaAgua } from './paredoes';
import { clamp01, hash2, ruidoValor, smoothstep } from './ruido';

/** Os caminhos: quantos, o passo (u) do traço, a inclinação (u/u) buscada e a maior, e a folga (u) até a água em que ele volta. */
const CAMINHOS = 3;
const PASSO_DO_TRACO = 2;
const PASSOS = 700;
const DESCE = 0.21;
const DESCE_MAX = 0.4;
const FOLGA_DA_AGUA = 13;
/** Uma perna (u) antes de ele voltar por si, e a menor. */
const PERNA: readonly [number, number] = [150, 330];
const PERNA_MENOR = 24;
/** Meia largura (u) do caminho e a da clareira, nas voltas e de tanto em tanto (u). */
const LARGO: readonly [number, number] = [2.1, 3.7];
const CLAREIRA: readonly [number, number] = [5.5, 8.5];
const ENTRE_CLAREIRAS: readonly [number, number] = [70, 150];
/** O caminho acaba onde a montanha soma menos que isto (u). */
const FIM = 5;
/** Abaixo desta soma (u) ele larga a encosta e sai reto para o campo. */
const SAI = 15;
/** Até onde (u) se procura o caminho em volta de um ponto, e a malha da busca. */
const ALCANCE = 16;
const GRADE = 16;

/** A soma (u) do maciço em que a rocha começa, e o quanto o ruído a move. */
const ROCHA_DE = 11;
const ROCHA_RUIDO = 9;
/**
 * Os quatro portes: o lado (u) da grade, o raio (u) e a chance de haver um na
 * casa, no pedregal e no paredão. As gigantes e as grandes fazem o paredão, as
 * médias o apoiam, e as pequenas enchem só o que sobra: o contorno, as juntas,
 * o pé e as beiradas.
 */
const PORTES = [
  { lado: 1.75, chance: [0.85, 0.6], raio: [0.2, 0.95] },
  { lado: 4.4, chance: [0.85, 0.6], raio: [1.3, 2.6] },
  { lado: 7.8, chance: [0.55, 0.97], raio: [2.6, 4.6] },
  { lado: 13, chance: [-0.2, 0.95], raio: [4.8, 6.8] },
] as const;
const GIGANTE = PORTES.length - 1;
/** A queda (u por u) da encosta que faz dela pedregal ou paredão, e o quanto o ruído do lugar muda isso. */
const PAREDAO: readonly [number, number] = [0.3, 1.05];
const LUGAR = 1.1;
/** O quanto (u) o chão passa da média em volta para ser crista, e o pico (u) que a rocha dali ganha. */
const CRISTA: readonly [number, number] = [0.8, 3.2];
const EM_VOLTA = 11;
const PICO = 5.5;
const TREME = 0.7;
/** O rumo da grade: as fendas não correm com os eixos da tela; e o quanto (casas) uma fiada foge da outra. */
const GIRO: readonly [number, number] = [Math.cos(0.45), Math.sin(0.45)];
const FIADA = 0.4;
/** Quanto do quadrado do raio a rocha pesa na divisa com a vizinha, e a folga (u) dela até a menor mais próxima. */
const PESA = 0.92;
const FOLGA = 0.4;
/** Em volta das maiores (u), a chance de a pequena faltar: ali a maior encosta direto na outra. */
const COROA = 2.2;
const FALTA_NA_COROA = 0.72;
/** Até onde (u) da maior a menor é contorno dela: sobe só uma parte da parede. */
const CONTORNO = 2.2;

/** A altura (u) de um andar, a parte dele que é patamar, e o degrau (fração) no pé da parede. */
const ANDAR = 9;
const PATAMAR = 0.46;
/** Largura (u) de chão vivo na beira d'água, e até onde (u) a rocha dali segue o chão, sem andar. */
const BEIRA: readonly [number, number] = [2.6, 6];
const JUNTO_DA_AGUA: readonly [number, number] = [5, 16];

/** O `verde` do bloco a partir do qual a grama do jogo nasce no topo dele. */
export const TOPO_GRAMADO = 0.5;

const S = 91009;

export interface Caminho { x: Float64Array; z: Float64Array; h: Float64Array; meia: Float64Array }

/** Uma rocha: o sítio, o porte (0 a 3), o raio e o que pesa na divisa; se é rocha ou chão vivo; e o plano do topo (altura no sítio e a queda por u em x e z). */
export interface Bloco { x: number; z: number; porte: number; raio: number; peso: number; rocha: boolean; feito: boolean; y: number; a: number; b: number; verde: number; cortes: readonly Corte[]; soltas: readonly Solta[] | null; i: number; j: number }
/** Uma rocha pousada noutra: o eixo dela e o quanto se alonga nele, os lados (rumo e distância), o fundo, a cintura e o topo, que se inclina. */
export interface Solta { x: number; z: number; c: number; s: number; longa: number; lados: ReadonlyArray<readonly [number, number, number]>; fundo: number; meio: number; y: number; a: number; b: number; tom: number }
/** Uma quebra do topo: do lado de lá da reta (normal e distância ao sítio) ele sobe `sobe` u e mais `torce` por u. */
export interface Corte { nx: number; nz: number; d: number; sobe: number; torce: number }

interface Mundo {
  caminhos: Caminho[];
  grade: Map<number, number[]>;
  /** Por porte, a rocha de cada casa; os sítios de cada telha; e quem pode ser dono de um ponto de cada azulejo. */
  casas: Array<Map<number, Bloco | null>>;
  telhas: Map<number, Bloco[]>;
  donos: Map<number, Bloco[]>;
}
const mundos = new Map<number, Mundo>();
const chave = (i: number, j: number): number => (i + 32768) * 65536 + j + 32768;
/** O lado (u) da telha e o do azulejo, e o maior alcance (u) de uma rocha. */
const TELHA = 8;
const AZULEJO = 2;
export const ALCANCE_DA_ROCHA = 13;

/** Quantos rumos se tentam para cada caminho; a que distância (u) dois trechos já se atrapalham, e a quantos passos do cume isso começa a contar. */
const RUMOS = 9;
const JUNTOS = 9;
const NO_CUME = 24;
/** A até quanto (u) de outro caminho este já corre no nível dele. */
const ENCONTRO = 8;

/** O melhor caminho `k`: o primeiro que chega ao campo sem pisar em água nem voltar para junto de si ou dos outros. */
function escolher(semente: number, longe: LongeDaAgua, k: number, outros: readonly Caminho[]): Caminho {
  const m = primeiraMontanha(semente), h = (q: number): number => hash2(k, q, sal(S, semente)), rumos: Array<[number, number]> = [];
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2 + h(0), c = Math.cos(a), s = Math.sin(a);
    let seco = 0;
    for (let r = 20; r <= 180; r += 20) seco += longe(m.x + r * c, m.z + r * s, 40, semente);
    // O rumo de quem já saiu: para onde ele vai no fim da primeira perna.
    if (outros.some((o) => ((o.x[8] - m.x) * c + (o.z[8] - m.z) * s) / Math.hypot(o.x[8] - m.x, o.z[8] - m.z) > 0.2)) continue;
    rumos.push([seco, a]);
  }
  rumos.sort((a, b) => b[0] - a[0]);
  let melhor: Traco | null = null, menor = Infinity;
  for (const [, rumo] of rumos.slice(0, RUMOS)) for (const lado of h(1) < 0.5 ? [1, -1] : [-1, 1]) {
    const t = tracar(semente, longe, k, rumo, lado);
    let ruim = t.chegou ? 0 : 400;
    for (let i = NO_CUME; i < t.x.length; i++) {
      if (longe(t.x[i], t.z[i], 2, semente) < 1) ruim += 8;
      let junto = false;
      for (let j = 0; j < i - 20 && !junto; j++) junto = Math.hypot(t.x[i] - t.x[j], t.z[i] - t.z[j]) < JUNTOS;
      for (const o of outros) for (let j = NO_CUME; j < o.x.length && !junto; j++) junto = Math.hypot(t.x[i] - o.x[j], t.z[i] - o.z[j]) < JUNTOS;
      if (junto) ruim++;
    }
    if (ruim < menor) { menor = ruim; melhor = t; }
    if (!ruim) break;
  }
  return nivelar(semente, longe, k, melhor!, outros);
}

interface Traco { x: number[]; z: number[]; voltas: Set<number>; chegou: boolean }

/** O traço de um caminho: do cume, no rumo `rumo`, pela encosta, sempre descendo `DESCE`; volta antes da água. */
function tracar(semente: number, longe: LongeDaAgua, k: number, rumo: number, lado: number): Traco {
  const m = primeiraMontanha(semente), s0 = sal(S, semente), h = (q: number): number => hash2(k, q, s0), chao = (x: number, z: number): number => longe.chao(x, z, semente);
  let chegou = false;
  const xs = [m.x], zs = [m.z], voltas = new Set<number>([0]);
  let x = m.x, z = m.z, cx = Math.cos(rumo), cz = Math.sin(rumo), perna = 0, longa = PERNA[0] + (PERNA[1] - PERNA[0]) * h(2);
  for (let n = 1; n < PASSOS; n++) {
    const e = 7, gx = chao(x - e, z) - chao(x + e, z), gz = chao(x, z - e) - chao(x, z + e), g = Math.hypot(gx, gz) || 1, queda = g / (2 * e), c = gx / g, s = gz / g;
    if (n * PASSO_DO_TRACO > 16) {
      const desce = Math.min(1, DESCE / Math.max(queda, 1e-3)), ao = Math.sqrt(1 - desce * desce) * lado;
      let px = c * desce - s * ao, pz = s * desce + c * ao;
      if (n > 60 && somaDaMontanha(x, z, semente) < SAI) {
        // No sopé, para fora.
        const l = Math.hypot(x - m.x, z - m.z);
        lado = 0;
        px = (x - m.x) / l;
        pz = (z - m.z) / l;
      }
      perna += PASSO_DO_TRACO;
      const la = longe(x + px * 14, z + pz * 14, FOLGA_DA_AGUA, semente);
      if (lado && perna > PERNA_MENOR && (la < FOLGA_DA_AGUA || perna > longa)) {
        lado = -lado;
        perna = 0;
        longa = PERNA[0] + (PERNA[1] - PERNA[0]) * h(10 + n);
        voltas.add(n);
        px = c * desce + s * ao;
        pz = s * desce - c * ao;
      }
      const l = Math.hypot(cx * 2.4 + px, cz * 2.4 + pz) || 1;
      cx = (cx * 2.4 + px) / l;
      cz = (cz * 2.4 + pz) / l;
    }
    x += cx * PASSO_DO_TRACO;
    z += cz * PASSO_DO_TRACO;
    if (Math.hypot(x - m.x, z - m.z) > RAIO_MACICO - 20 || (n > 30 && somaDaMontanha(x, z, semente) < FIM)) { chegou = true; break; }
    xs.push(x);
    zs.push(z);
  }
  return { x: xs, z: zs, voltas, chegou };
}

/** A altura e a largura do caminho ao longo do traço. */
function nivelar(semente: number, longe: LongeDaAgua, k: number, { x: xs, z: zs, voltas }: Traco, outros: readonly Caminho[]): Caminho {
  const s0 = sal(S, semente), h = (q: number): number => hash2(k, q, s0), chao = (x: number, z: number): number => longe.chao(x, z, semente);
  const n = xs.length, alto = Float64Array.from(xs, (_, i) => chao(xs[i], zs[i])), meia = new Float64Array(n);
  const clareiras: number[] = [...voltas];
  for (let i = 1, proxima = ENTRE_CLAREIRAS[0]; i < n; i++) if (i * PASSO_DO_TRACO > proxima) { clareiras.push(i); proxima += ENTRE_CLAREIRAS[0] + (ENTRE_CLAREIRAS[1] - ENTRE_CLAREIRAS[0]) * h(3000 + i); }
  // A clareira é um patamar.
  for (const c of clareiras) for (let i = Math.max(0, c - 4); i <= Math.min(n - 1, c + 4); i++) alto[i] = chao(xs[c], zs[c]);
  // Junto da água o chão é o dela, e no encontro com outro caminho é o dele: este desce ou sobe até lá.
  for (let i = 0; i < n; i++) {
    let y = longe(xs[i], zs[i], 3, semente) < 3 ? chao(xs[i], zs[i]) : NaN, perto = ENCONTRO;
    for (const o of outros) for (let j = 0; j < o.x.length; j++) { const d = Math.hypot(o.x[j] - xs[i], o.z[j] - zs[i]); if (d < perto) { perto = d; y = o.h[j]; } }
    if (y === y) for (let j = Math.max(0, i - 40); j < Math.min(n, i + 41); j++) {
      const d = Math.abs(i - j) * PASSO_DO_TRACO * DESCE_MAX * 0.9;
      alto[j] = Math.max(y - d, Math.min(y + d, alto[j]));
    }
  }
  alto[0] = chao(xs[0], zs[0]);
  // A altura é a da encosta, sem subir nem descer mais que `DESCE_MAX`.
  for (let v = 0; v < 2; v++) {
    for (let i = 1; i < n; i++) alto[i] = Math.max(alto[i - 1] - DESCE_MAX * PASSO_DO_TRACO, Math.min(alto[i - 1] + DESCE_MAX * PASSO_DO_TRACO, alto[i]));
    for (let i = n - 2; i > 0; i--) alto[i] = Math.max(alto[i + 1] - DESCE_MAX * PASSO_DO_TRACO, Math.min(alto[i + 1] + DESCE_MAX * PASSO_DO_TRACO, alto[i]));
  }


  for (let i = 0; i < n; i++) meia[i] = LARGO[0] + (LARGO[1] - LARGO[0]) * ruidoValor(i / 9, k, s0 + 5);
  for (const c of clareiras) {
    const r = CLAREIRA[0] + (CLAREIRA[1] - CLAREIRA[0]) * h(6000 + c);
    for (let i = Math.max(0, c - 5); i <= Math.min(n - 1, c + 5); i++) meia[i] = Math.max(meia[i], Math.sqrt(Math.max(0, r * r - ((i - c) * PASSO_DO_TRACO) ** 2)));
  }
  return { x: Float64Array.from(xs), z: Float64Array.from(zs), h: alto, meia };
}


/** Os cantos da treliça do chunk em chão vivo (1) e na rocha (0), e a altura do chão vivo em todos: o que se desenha de chão. */
export function soloDoChunk(x0: number, z0: number, largura: number, altura: number, r: number, semente: number, longe: LongeDaAgua): { vivo: Uint8Array; alto: Float32Array } {
  const w = mundoDe(semente, longe), nx = largura * r + 1, nz = altura * r + 1, vivo = new Uint8Array(nx * nz), alto = new Float32Array(nx * nz).fill(Number.NaN);
  // A tira de chão mais estreita que a malha também conta: onde há sítio vivo por perto, olha-se em volta do ponto.
  const meio = 0.5 / r, em = [[meio, 0], [-meio, 0], [0, meio], [0, -meio]];
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const x = x0 + i / r, z = z0 + j / r;
    if (!celulaEm(w, x, z, semente, longe).rocha) vivo[j * nx + i] = 1;
    else if (w.donos.get(chave(Math.floor(x / AZULEJO), Math.floor(z / AZULEJO)))!.some((c) => !c.rocha) && em.some(([a, b]) => !celulaEm(w, x + a, z + b, semente, longe).rocha)) vivo[j * nx + i] = 2;
  }
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const k = j * nx + i;
    let perto = false;
    for (let b = -1; b <= 1 && !perto; b++) for (let a = -1; a <= 1; a++) if (i + a >= 0 && j + b >= 0 && i + a < nx && j + b < nz && vivo[k + a + b * nx]) perto = true;
    if (perto) alto[k] = chaoVivo(w, x0 + i / r, z0 + j / r, semente, longe);
  }
  return { vivo, alto };
}

function mundoDe(semente: number, longe: LongeDaAgua): Mundo {
  const c = chaveDoMundo(semente);
  let w = mundos.get(c);
  if (w) return w;
  const caminhos: Caminho[] = [];
  for (let k = 0; k < CAMINHOS; k++) caminhos.push(escolher(semente, longe, k, caminhos));
  const grade = new Map<number, number[]>();
  // Duas pernas lado a lado em níveis diferentes dão lugar à rocha entre elas.
  caminhos.forEach((p, q) => caminhos.forEach((o, r) => {
    for (let i = 0; i < p.x.length; i++) for (let k = 0; k < o.x.length; k++) {
      if ((q === r && Math.abs(i - k) <= MESMA_PERNA) || Math.abs(p.h[i] - o.h[k]) < OUTRO_NIVEL) continue;
      const d = Math.hypot(p.x[i] - o.x[k], p.z[i] - o.z[k]);
      if (d < 24) p.meia[i] = Math.min(p.meia[i], Math.max(APERTADO, d / 2 - MURO));
    }
  }));
  // O cume é de todos: um terreiro.
  for (const p of caminhos) for (let i = 0; i < 3; i++) p.meia[i] = CLAREIRA[0];
  caminhos.forEach((p, q) => {
    for (let i = 0; i + 1 < p.x.length; i++) {
      const [a0, a1, b0, b1] = [Math.min(p.x[i], p.x[i + 1]), Math.max(p.x[i], p.x[i + 1]), Math.min(p.z[i], p.z[i + 1]), Math.max(p.z[i], p.z[i + 1])];
      for (let b = Math.floor((b0 - ALCANCE) / GRADE); b <= Math.floor((b1 + ALCANCE) / GRADE); b++) for (let a = Math.floor((a0 - ALCANCE) / GRADE); a <= Math.floor((a1 + ALCANCE) / GRADE); a++) {
        const e = chave(a, b), l = grade.get(e);
        if (l) l.push(q * 65536 + i); else grade.set(e, [q * 65536 + i]);
      }
    }
  });
  if (mundos.size > 6) mundos.clear();
  mundos.set(c, w = { caminhos, grade, casas: PORTES.map(() => new Map<number, Bloco | null>()), telhas: new Map(), donos: new Map() });
  return w;
}

/** Os caminhos da montanha da semente. */
export const caminhosDaMontanha = (semente: number, longe: LongeDaAgua): readonly Caminho[] => mundoDe(semente, longe).caminhos;

/** O caminho mais perto do ponto: a distância (u) à beira dele (negativa dentro), à linha do meio e a altura ali. */
export interface NoCaminho { beira: number; meio: number; h: number; id: number }
/** Trechos a até isto (em passos) são da mesma perna; e quanto (u) mais longe um deles ainda pesa na altura. */
const MESMA_PERNA = 15;
const MISTURA = 3;
/** A meia largura (u) de que uma perna não passa para baixo quando outra corre ao lado, noutro nível, e a rocha que fica entre as duas. */
const APERTADO = 1.5;
const MURO = 1.6;
/** Duas pernas do caminho a mais que isto (u) de altura uma da outra pedem rocha entre elas, até esta distância (u) de onde se encontram. */
const OUTRO_NIVEL = 1.2;
const ENTRE_PERNAS = 2.6;

/** O ponto está onde duas pernas do caminho, em níveis diferentes, se encostam? */
function entrePernas(w: Mundo, x: number, z: number, c: NoCaminho): boolean {
  for (const id of w.grade.get(chave(Math.floor(x / GRADE), Math.floor(z / GRADE))) ?? []) {
    const p = w.caminhos[id >> 16], i = id & 65535;
    if (Math.abs(id - c.id) > MESMA_PERNA && Math.abs(p.h[i] - c.h) > OUTRO_NIVEL && Math.hypot(x - p.x[i], z - p.z[i]) - p.meia[i] < c.beira + ENTRE_PERNAS && c.meio > APERTADO) return true;
  }
  return false;
}

function noCaminho(w: Mundo, x: number, z: number): NoCaminho {
  const o: NoCaminho = { beira: Infinity, meio: Infinity, h: 0, id: -1 }, perto: number[] = [];
  for (const id of w.grade.get(chave(Math.floor(x / GRADE), Math.floor(z / GRADE))) ?? []) {
    const p = w.caminhos[id >> 16], i = id & 65535, dx = p.x[i + 1] - p.x[i], dz = p.z[i + 1] - p.z[i];
    const t = clamp01(((x - p.x[i]) * dx + (z - p.z[i]) * dz) / (dx * dx + dz * dz)), d = Math.hypot(x - p.x[i] - t * dx, z - p.z[i] - t * dz), b = d - p.meia[i] - t * (p.meia[i + 1] - p.meia[i]);
    if (d < o.meio) o.meio = d;
    if (b < o.beira) { o.beira = b; o.id = id; }
    perto.push(b, p.h[i] + t * (p.h[i + 1] - p.h[i]), id);
  }
  // A altura é a média dos trechos quase tão perto quanto o primeiro, da mesma perna: sem degrau na passagem de um ao outro.
  let soma = 0, peso = 0;
  for (let k = 0; k < perto.length; k += 3) {
    const q = Math.max(0, o.beira + MISTURA - perto[k]) ** 2;
    if (!q || Math.abs(perto[k + 2] - o.id) > MESMA_PERNA) continue;
    soma += q * perto[k + 1];
    peso += q;
  }
  o.h = peso ? soma / peso : 0;
  return o;
}

/** O chão vivo no ponto: o da montanha, com o caminho aplainado nele. */
function chaoVivo(w: Mundo, x: number, z: number, semente: number, longe: LongeDaAgua): number {
  const c = noCaminho(w, x, z), h = longe.chao(x, z, semente);
  if (c.beira > 7) return h;
  const seco = smoothstep(0.4, 2.4, longe(x, z, 3, semente));
  // No campo do pé o caminho se desfaz no chão em volta; junto da rocha segue plano até ela.
  return h + (c.h - h) * (1 - smoothstep(2.4, 7, c.beira)) * seco;
}

/** O sítio é rocha? Fora do caminho, da beira d'água e do campo do pé. */
function ehRocha(w: Mundo, x: number, z: number, semente: number, longe: LongeDaAgua): boolean {
  const s0 = sal(S + 1, semente);
  if (somaDaMontanha(x, z, semente) < ROCHA_DE + ROCHA_RUIDO * (ruidoValor(x / 26, z / 26, s0) - 0.5) + 5 * (ruidoValor(x / 7, z / 7, s0 + 1) - 0.5)) return false;
  const c = noCaminho(w, x, z);
  if (c.beira < 0.5) return c.beira < Infinity && entrePernas(w, x, z, c);
  return longe(x, z, BEIRA[1] + 1, semente) > BEIRA[0] + (BEIRA[1] - BEIRA[0]) * smoothstep(0.35, 0.75, ruidoValor(x / 19, z / 19, s0 + 2));
}

/** Quanto o lugar é paredão (1) ou pedregal (0): a queda da encosta, com trechos de um e de outro. */
function paredaoAli(x: number, z: number, semente: number, longe: LongeDaAgua): number {
  const e = 5, queda = Math.hypot(longe.chao(x + e, z, semente) - longe.chao(x - e, z, semente), longe.chao(x, z + e, semente) - longe.chao(x, z - e, semente)) / (2 * e);
  return clamp01(smoothstep(PAREDAO[0], PAREDAO[1], queda) + LUGAR * (ruidoValor(x / 31, z / 31, sal(S + 3, semente)) - 0.5)) * smoothstep(ROCHA_DE, 34, somaDaMontanha(x, z, semente));
}

/** A rocha da casa `(i, j)` do porte, ou nada: a que falta, a que cai dentro de uma maior e a grande que não cabe inteira. */
function naCasa(w: Mundo, porte: number, i: number, j: number, semente: number, longe: LongeDaAgua): Bloco | null {
  const e = chave(i, j), m = w.casas[porte], ja = m.get(e);
  if (ja !== undefined) return ja;
  if (m.size > 200_000) m.clear();
  const c = fazer(w, porte, i, j, semente, longe);
  m.set(e, c);
  return c;
}

/** A chance de a grande deixar tira para as menores, a largura (u) dela, e até onde (u) da grama a pequena não falta. */
const COM_DEGRAUS = 0.75;
const DEGRAUS: readonly [number, number] = [0.8, 2.6];
const BORDA = 2;
/** O quanto (u) a menor junto da grama passa dela. */
const DEGRAU: readonly [number, number] = [0.15, 1.3];
const naBorda = (w: Mundo, x: number, z: number, semente: number, longe: LongeDaAgua): boolean => [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([a, b]) => !ehRocha(w, x + BORDA * a, z + BORDA * b, semente, longe));

function fazer(w: Mundo, porte: number, i: number, j: number, semente: number, longe: LongeDaAgua): Bloco | null {
  const { lado, chance, raio } = PORTES[porte], h = (q: number): number => hash2(i, j, S + 7 + 1000 * porte + q + semente);
  if (h(0) > Math.max(chance[0], chance[1])) return null;
  const u = (i + 0.5 + FIADA * ((j & 1) - 0.5) + TREME * (h(1) - 0.5)) * lado, v = (j + 0.5 + TREME * (h(2) - 0.5)) * lado, x = u * GIRO[0] - v * GIRO[1], z = u * GIRO[1] + v * GIRO[0];
  if (h(0) > chance[0] + (chance[1] - chance[0]) * paredaoAli(x, z, semente, longe)) return null;
  let r = raio[0] + (raio[1] - raio[0]) * h(3);
  for (let p = porte + 1; p < PORTES.length; p++) for (const g of dasCasas(w, p, x, z, PORTES[p].raio[1] + r + 1, semente, longe)) {
    const d = Math.hypot(g.x - x, g.z - z) - g.raio;
    if (d < FOLGA + (porte ? 0.7 * r : 0) || (!porte && d < COROA && h(4) < FALTA_NA_COROA && !naBorda(w, x, z, semente, longe))) return null;
  }
  const rocha = ehRocha(w, x, z, semente, longe);
  if (porte) {
    // Cabe inteira na rocha, ou encolhe, ou não nasce: não tapa caminho nem água.
    const cabe = (q: number): boolean => Array.from({ length: 10 }, (_, k) => (k * Math.PI) / 5).every((g) => ehRocha(w, x + q * Math.cos(g), z + q * Math.sin(g), semente, longe) && ehRocha(w, x + 0.5 * q * Math.cos(g), z + 0.5 * q * Math.sin(g), semente, longe));
    if (!rocha) return null;
    // A maioria das grandes deixa entre ela e a grama uma tira para as menores.
    const folga = 0.5 + (porte > 1 && h(6) < COM_DEGRAUS ? DEGRAUS[0] + (DEGRAUS[1] - DEGRAUS[0]) * h(8) : 0);
    while (!cabe(r + folga)) { r *= 0.8; if (r < 0.9 * PORTES[porte].raio[0]) return null; }
  }
  return { x, z, porte, raio: r, peso: PESA * r * r, rocha, feito: false, y: 0, a: 0, b: 0, verde: 0, cortes: [], soltas: null, i, j };
}

/** As rochas do porte com o sítio a até `alcance` u do ponto. */
function dasCasas(w: Mundo, porte: number, x: number, z: number, alcance: number, semente: number, longe: LongeDaAgua): Bloco[] {
  const L = PORTES[porte].lado, u = (x * GIRO[0] + z * GIRO[1]) / L, v = (z * GIRO[0] - x * GIRO[1]) / L, r = alcance / L + 0.6, out: Bloco[] = [];
  for (let j = Math.floor(v - r); j <= v + r; j++) for (let i = Math.floor(u - r); i <= u + r; i++) {
    const c = naCasa(w, porte, i, j, semente, longe);
    if (c && Math.hypot(c.x - x, c.z - z) <= alcance) out.push(c);
  }
  return out;
}

/** Os sítios de todos os portes numa telha. */
function daTelha(w: Mundo, i: number, j: number, semente: number, longe: LongeDaAgua): Bloco[] {
  const e = chave(i, j);
  let t = w.telhas.get(e);
  if (!t) {
    if (w.telhas.size > 8000) w.telhas.clear();
    const x = (i + 0.5) * TELHA, z = (j + 0.5) * TELHA;
    t = [3, 2, 1, 0].flatMap((p) => dasCasas(w, p, x, z, 0.71 * TELHA, semente, longe)).filter((c) => Math.floor(c.x / TELHA) === i && Math.floor(c.z / TELHA) === j);
    w.telhas.set(e, t);
  }
  return t;
}

/** Os sítios a até `alcance` u do ponto. */
function perto(w: Mundo, x: number, z: number, alcance: number, semente: number, longe: LongeDaAgua): Bloco[] {
  const out: Bloco[] = [];
  for (let j = Math.floor((z - alcance) / TELHA); j <= Math.floor((z + alcance) / TELHA); j++) for (let i = Math.floor((x - alcance) / TELHA); i <= Math.floor((x + alcance) / TELHA); i++) for (const c of daTelha(w, i, j, semente, longe)) if ((c.x - x) ** 2 + (c.z - z) ** 2 <= alcance * alcance) out.push(c);
  return out;
}

/** O andar em que fica o topo de um bloco cuja encosta está em `y`: patamar e parede, com o pé dela em dois degraus. */
function andar(x: number, z: number, y: number, s0: number): number {
  // Onde o ruído manda, dois andares numa parede só.
  const alto = ANDAR * (ruidoValor(x / 60, z / 60, s0 + 10) > 0.56 ? 1.8 : 1), u = y / alto + 0.7 * (ruidoValor(x / 38, z / 38, s0 + 11) - 0.5) + 0.22 * (ruidoValor(x / 9, z / 9, s0 + 12) - 0.5), k = Math.floor(u), f = u - k;
  const p = f < PATAMAR ? 0.12 * (f / PATAMAR) : f < PATAMAR + 0.12 ? 0.26 : f < PATAMAR + 0.24 ? 0.5 : 1;
  return y + alto * (k + p - u + 0.42);
}

/**
 * As quebras do topo, que dão a forma à rocha: nenhuma é um tampo liso. A
 * família sai do lugar: na crista, o dente (duas águas) e a cunha (uma só);
 * no paredão e no pé, a de ombros gastos e a de dois ou mais níveis, com
 * juntas e cantos lascados. A gramada só se parte em níveis.
 */
function quebrar(c: Bloco, h: (q: number) => number, crista: number): Corte[] {
  const out: Corte[] = [], verde = c.verde > TOPO_GRAMADO, corte = (g: number, d: number, sobe: number, torce: number): void => { out.push({ nx: Math.cos(g), nz: Math.sin(g), d: d * c.raio, sobe, torce }); };
  if (!c.porte) { if (h(20) < 0.5) corte(h(21) * Math.PI * 2, 0.1, 0, -0.3 - 0.5 * h(22)); return out; }
  const g = h(21) * Math.PI * 2, grande = c.porte > 1, familia = h(19) - 0.45 * crista;
  if (!verde && familia < 0.17) {
    // Dente: duas águas, e um ombro na ponta.
    corte(g, 0.05 + 0.2 * h(23), 0, -0.55 - 0.6 * h(24));
    corte(g + Math.PI - 0.5 + h(25), 0.1 + 0.25 * h(26), 0, -0.4 - 0.6 * h(27));
    corte(g + 1.2 + 0.7 * h(28), 0.45, 0, -0.5 - 0.4 * h(29));
    return out;
  }
  if (!verde && familia < 0.34) {
    // Cunha: uma água só, com uma lasca saindo no alto dela.
    corte(g, -0.35 + 0.3 * h(23), 0, -0.45 - 0.4 * h(24));
    corte(g + Math.PI - 0.6 + 1.2 * h(25), 0.3 + 0.2 * h(26), -0.3 - (grande ? 1.4 : 0.6) * h(27), -0.15);
    return out;
  }
  if (!verde && familia < 0.68) {
    // Ombros: o alto é pequeno, e a rocha cai em facetas para todo lado, com um degrau dentro.
    for (let k = 0; k < 3; k++) corte(g + (k * Math.PI * 2) / 3 + 0.9 * h(23 + k), 0.12 + 0.38 * h(26 + k), 0, -0.3 - 0.65 * h(29 + k));
    if (grande) corte(g + 1 + 4 * h(33), 0.3 * h(34), -0.4 - 1.1 * h(35), 0);
    if (c.porte === GIGANTE) corte(g + 2.4 + 2 * h(36), 0.15 + 0.3 * h(37), -0.5 - 1.2 * h(38), 0.2 * (h(39) - 0.5));
    return out;
  }
  if (grande || h(22) < 0.4) corte(g, 0.5 * h(23) - 0.25, (h(24) < 0.5 ? -1 : 1) * (0.3 + 0.65 * h(25)), verde ? 0 : 0.26 * (h(26) - 0.5));
  if (c.porte === GIGANTE) corte(g + (h(50) < 0.5 ? 0.25 : Math.PI - 0.25), 0.4 + 0.15 * h(51), -0.5 - 1.1 * h(52), verde ? 0 : 0.2 * (h(53) - 0.5));
  if (grande && !verde) corte(g + 1.2 + 0.8 * h(27), 0.45 * h(28) - 0.1, (h(29) < 0.5 ? -1 : 1) * (0.25 + 0.6 * h(30)), 0.26 * (h(31) - 0.5));
  for (let k = 0; k < (grande && !verde ? 3 : 1); k++) if (h(32 + k) < 0.75) corte(g + 0.7 + (k * Math.PI * 2) / 3 + 1.3 * h(36 + k), 0.42 + 0.3 * h(40 + k), -(0.5 + (grande ? 2.6 : 0.9) * h(44 + k) ** 1.5), -0.25 * h(48 + k));
  return out;
}

/** O topo da rocha `c`, na primeira vez que se pergunta. */
function comTopo(w: Mundo, c: Bloco, semente: number, longe: LongeDaAgua): Bloco {
  if (c.feito) return c;
  c.feito = true;
  if (!c.rocha) return c;
  const { x, z } = c, s0 = sal(S + 2, semente), h = (q: number): number => hash2(c.i, c.j, S + 40 + 1000 * c.porte + q + semente), encosta = longe.chao(x, z, semente), caminho = noCaminho(w, x, z);
  const seco = smoothstep(JUNTO_DA_AGUA[0], JUNTO_DA_AGUA[1], longe(x, z, JUNTO_DA_AGUA[1], semente)), base = encosta + 0.35 + (andar(x, z, encosta, s0) - encosta) * seco;
  let y = base + (0.5 + 0.6 * c.porte) * (h(0) - 0.4);
  c.verde = (1 - smoothstep(62, 92, y)) * smoothstep(0.46, 0.54, 0.86 * ruidoValor(x / 13, z / 13, s0 + 14) + 0.14 * h(7));
  let deita = 0.05 + 0.26 * h(3) ** 1.5;
  if (c.verde > TOPO_GRAMADO) { y = base + 0.3 * (h(0) - 0.5); deita = 0.03; }
  // O contorno: a menor encostada na maior, morro abaixo dela, sobe só uma parte da parede, em degraus.
  let pai: Bloco | null = null, d = CONTORNO;
  if (c.porte < GIGANTE) for (const g of perto(w, x, z, PORTES[GIGANTE].raio[1] + CONTORNO, semente, longe)) {
    const q = Math.hypot(g.x - x, g.z - z) - g.raio;
    if (g.porte > c.porte && q < d) { d = q; pai = g; }
  }
  if (pai) {
    comTopo(w, pai, semente, longe);
    const pe = Math.min(base, encosta + 0.4), sobe = pai.y - pe;
    if (encosta < longe.chao(pai.x, pai.z, semente) + 0.3 && sobe > 1.2) {
      y = Math.min(y, pe + sobe * (0.08 + (0.25 + 0.25 * c.porte) * h(8)));
      if (h(9) < 0.75) c.verde = 0;
      if (!c.verde) deita = 0.1 + 0.3 * h(3);
    }
  }
  const g = h(4) * Math.PI * 2;
  c.a = deita * Math.cos(g);
  c.b = deita * Math.sin(g);
  // Na crista as maiores sobem em picos; as outras ficam no pé deles.
  const media = (longe.chao(x + EM_VOLTA, z, semente) + longe.chao(x - EM_VOLTA, z, semente) + longe.chao(x, z + EM_VOLTA, semente) + longe.chao(x, z - EM_VOLTA, semente)) / 4, crista = smoothstep(CRISTA[0], CRISTA[1], encosta - media) * seco;
  if (c.porte) y += crista * PICO * h(10) ** 2 * (c.porte > 1 ? 1 : 0.5);
  c.cortes = quebrar(c, h, crista);
  // O caminho é um banco na encosta: morro acima a rocha é parede; abaixo, uma beirada de blocos que não o tapa.
  const beira = caminho.beira - c.raio;
  if (beira < 6) {
    const junto = 1 - smoothstep(2.2, 6, beira);
    if (encosta >= caminho.h - 0.2) y = Math.max(y, caminho.h + (0.6 + (0.9 + 1.6 * c.porte) * h(5)) * (0.35 + junto));
    else y = Math.min(y, caminho.h + 0.1 + 0.35 * h(5) + 6 * (1 - junto));
  }
  // Ao lado do chão vivo a rocha nunca fica abaixo dele: a grama não termina no ar.
  const vivos = perto(w, x, z, c.raio + 3.6, semente, longe).filter((v) => !v.rocha);
  if (vivos.length && c.porte < 2) {
    // As menores junto da grama são os degraus: descem da parede até ela.
    const v = vivos.reduce((p, q) => (Math.hypot(p.x - x, p.z - z) <= Math.hypot(q.x - x, q.z - z) ? p : q));
    y = Math.min(y, chaoVivo(w, v.x, v.z, semente, longe) + (DEGRAU[0] + (DEGRAU[1] - DEGRAU[0]) * h(11)) * (1 + 0.8 * c.porte) + 0.5 * Math.max(0, Math.hypot(v.x - x, v.z - z) - c.raio - 1));
  }
  c.y = y;
  let falta = 0;
  for (const v of vivos) {
    // Na divisa com ele, e um pouco para cada lado e para lá.
    const dx = v.x - x, dz = v.z - z, l = Math.hypot(dx, dz), ate = (l * l + c.peso - v.peso) / (2 * l), piso = chaoVivo(w, v.x, v.z, semente, longe) + 0.12 + 0.3 * h(6);
    for (const [q, lado] of [[ate, 0], [ate, 1.2], [ate, -1.2], [ate + 0.7, 0]]) falta = Math.max(falta, piso - topoDoBloco(c, x + (dx * q - dz * lado) / l, z + (dz * q + dx * lado) / l));
  }
  c.y += falta;
  return c;
}

/** Quantas tentativas de rocha pousada, por porte da de baixo; o raio (u) delas; e a folga (u) até o caminho. */
const TENTA = [0, 1, 3, 5] as const;
const SOLTA: readonly [number, number] = [0.45, 1.7];
const LONGE_DO_CAMINHO = 1.4;
/** A fração do contorno em que fica o topo da pousada; dali para fora ela cai até a cintura. */
const ALTO_DA_SOLTA = 0.66;

/** O ponto no contorno da pousada: 0 no meio, 1 na beira. */
function dentroDaSolta(p: Solta, x: number, z: number): number {
  const u = ((x - p.x) * p.c + (z - p.z) * p.s) / p.longa, v = (z - p.z) * p.c - (x - p.x) * p.s;
  let q = 0;
  for (const [nx, nz, d] of p.lados) q = Math.max(q, (nx * u + nz * v) / d);
  return q;
}

/** Os cantos da pousada, na ordem dos lados. */
export function cantosDaSolta(p: Solta): Array<[number, number]> {
  return p.lados.map(([ax, az, ad], i) => {
    const [bx, bz, bd] = p.lados[(i + 1) % p.lados.length], det = ax * bz - az * bx, u = ((ad * bz - bd * az) / det) * p.longa, v = (bd * ax - ad * bx) / det;
    return [p.x + u * p.c - v * p.s, p.z + u * p.s + v * p.c];
  });
}

/** A altura `y` do apoio em `(x, z)` com as rochas pousadas nele. */
function comSoltas(y: number, soltas: readonly Solta[], x: number, z: number): number {
  for (const p of soltas) {
    const q = dentroDaSolta(p, x, z);
    if (q < 1) y = Math.max(y, p.y + p.a * (x - p.x) + p.b * (z - p.z) - (p.y - p.meio) * clamp01((q - ALTO_DA_SOLTA) / (1 - ALTO_DA_SOLTA)));
  }
  return y;
}

/** A pedra caída no gramado do pé da parede: a chance, o raio (u) e a folga (u) até a trilha. */
const CAIDA = 0.6;
const CAIDA_RAIO: readonly [number, number] = [0.35, 0.8];
const LONGE_DA_TRILHA = 1.3;

/** As rochas pousadas em `c`: encostadas na parede de uma vizinha mais alta, ou soltas no topo, e umas sobre as outras; no chão vivo, só as caídas no pé da parede. Só onde há apoio. */
export function soltasDe(c: Bloco, semente: number, longe: LongeDaAgua): readonly Solta[] {
  if (c.soltas) return c.soltas;
  const out: Solta[] = [];
  c.soltas = out;
  const w = mundoDe(semente, longe), h = (q: number): number => hash2(c.i, c.j, S + 500 + 1000 * c.porte + q + semente);
  const caminho = noCaminho(w, c.x, c.z), chao = (x: number, z: number): number => (c.rocha ? topoDoBloco(c, x, z) : chaoVivo(w, x, z, semente, longe));
  if (c.rocha ? !c.porte || caminho.beira < c.raio + LONGE_DO_CAMINHO : h(39) > CAIDA || caminho.meio < LONGE_DA_TRILHA + CAIDA_RAIO[1]) return out;
  if (!c.rocha && (somaDaMontanha(c.x, c.z, semente) <= 0 || longe(c.x, c.z, 4, semente) < 4)) return out;
  const vizinhas = perto(w, c.x, c.z, c.raio + ALCANCE_DA_ROCHA, semente, longe).filter((v) => v !== c).map((v) => {
    const l = Math.hypot(v.x - c.x, v.z - c.z);
    return { v: comTopo(w, v, semente, longe), nx: (v.x - c.x) / l, nz: (v.z - c.z) / l, ate: (l * l + c.peso - v.peso) / (2 * l) };
  }).filter((v) => v.ate < 1.6 * c.raio + 1);
  const paredes = vizinhas.filter((v) => v.v.rocha && v.ate < c.raio + 0.6 && topoDoBloco(v.v, c.x + v.nx * v.ate, c.z + v.nz * v.ate) - chao(c.x + v.nx * v.ate, c.z + v.nz * v.ate) > 1.8);
  if (!c.rocha && !paredes.length) return out;
  for (let t = 0; t < (c.rocha ? TENTA[c.porte] : 2); t++) {
    const q = 40 * t, sobre = out.length && h(q) < 0.4 ? out[out.length - 1] : null;
    if (!sobre && h(q + 1) > (paredes.length ? 0.85 : 0.4)) continue;
    const r = sobre ? 0.62 * sobre.lados[0][2] : !c.rocha ? CAIDA_RAIO[0] + (CAIDA_RAIO[1] - CAIDA_RAIO[0]) * h(q + 2) : (SOLTA[0] + (SOLTA[1] - SOLTA[0]) * h(q + 2) ** 1.6) * (c.porte > 1 ? 1 : 0.6), longa = 1 + 0.7 * h(q + 3), g = h(q + 4) * Math.PI * 2, n = 5 + Math.floor(3 * h(q + 5));
    let x = c.x, z = c.z;
    if (sobre) { x = sobre.x + 0.25 * r * Math.cos(g); z = sobre.z + 0.25 * r * Math.sin(g); }
    else if (paredes.length) {
      const p = paredes[Math.floor(h(q + 6) * paredes.length)], d = p.ate - 0.75 * r, lado = 0.8 * c.raio * (h(q + 7) - 0.5);
      x += p.nx * d - p.nz * lado; z += p.nz * d + p.nx * lado;
    } else { const d = 0.6 * c.raio * h(q + 7); x += d * Math.cos(g * 3); z += d * Math.sin(g * 3); }
    const lados = Array.from({ length: n }, (_, k): [number, number, number] => { const a = ((k + 0.3 * (h(q + 10 + k) - 0.5)) * Math.PI * 2) / n; return [Math.cos(a), Math.sin(a), r * (0.88 + 0.17 * h(q + 18 + k))]; });
    const deita = 0.1 + 0.4 * h(q + 26), rumo = h(q + 27) * Math.PI * 2, p: Solta = { x, z, c: Math.cos(g), s: Math.sin(g), longa, lados, fundo: 0, meio: 0, y: 0, a: deita * Math.cos(rumo), b: deita * Math.sin(rumo), tom: 0.84 + 0.34 * h(q + 28) };
    let baixo = Infinity, alto = comSoltas(chao(x, z), out, x, z), cabe = true;
    for (const [px, pz] of cantosDaSolta(p)) {
      const y = comSoltas(chao(px, pz), out, px, pz);
      // Passa da divisa só para dentro de quem é mais alta que ela.
      for (const v of vizinhas) if ((px - c.x) * v.nx + (pz - c.z) * v.nz > v.ate - 0.1 && (!v.v.rocha || topoDoBloco(v.v, px, pz) < y + 1.6 * r)) cabe = false;
      baixo = Math.min(baixo, y);
      alto = Math.max(alto, y);
    }
    if (!cabe || alto - baixo > 1.1 * r || (sobre && comSoltas(chao(x, z), out, x, z) < sobre.meio)) continue;
    const alta = r * (0.7 + 0.8 * h(q + 29));
    p.fundo = baixo - 0.15;
    p.y = alto + alta;
    p.meio = alto + 0.4 * alta;
    out.push(p);
  }
  return out;
}

/** Quem é dono do ponto: a rocha de menor distância ao quadrado menos o peso. As divisas são retas, e a maior empurra a menor. */
function celulaEm(w: Mundo, x: number, z: number, semente: number, longe: LongeDaAgua): Bloco {
  const i = Math.floor(x / AZULEJO), j = Math.floor(z / AZULEJO), e = chave(i, j);
  let l = w.donos.get(e);
  if (!l) {
    if (w.donos.size > 60_000) w.donos.clear();
    const cx = (i + 0.5) * AZULEJO, cz = (j + 0.5) * AZULEJO, m = 0.7072 * AZULEJO, todos = perto(w, cx, cz, ALCANCE_DA_ROCHA, semente, longe);
    let teto = Infinity;
    for (const c of todos) teto = Math.min(teto, (Math.hypot(c.x - cx, c.z - cz) + m) ** 2 - c.peso);
    w.donos.set(e, l = todos.filter((c) => Math.max(0, Math.hypot(c.x - cx, c.z - cz) - m) ** 2 - c.peso <= teto));
  }
  let melhor = l[0], d = Infinity;
  for (const c of l) {
    const q = (c.x - x) ** 2 + (c.z - z) ** 2 - c.peso;
    if (q < d) { d = q; melhor = c; }
  }
  return comTopo(w, melhor, semente, longe);
}

/** O topo do bloco `c` em `(x, z)`. */
export function topoDoBloco(c: Bloco, x: number, z: number): number {
  let y = c.y + c.a * (x - c.x) + c.b * (z - c.z);
  for (const k of c.cortes) {
    const q = k.nx * (x - c.x) + k.nz * (z - c.z) - k.d;
    if (q > 0) y += k.sobe + k.torce * q;
  }
  return y;
}

/** O que há em `(x, z)`: rocha (e o bloco) ou chão vivo, a altura, e se é a de uma pousada. */
export function pedraEm(x: number, z: number, semente: number, longe: LongeDaAgua): { bloco: Bloco | null; alto: number; solta: boolean } {
  const w = mundoDe(semente, longe), c = celulaEm(w, x, z, semente, longe);
  const nua = c.rocha ? topoDoBloco(c, x, z) : chaoVivo(w, x, z, semente, longe), alto = comSoltas(nua, soltasDe(c, semente, longe), x, z);
  return { bloco: c.rocha ? c : null, alto, solta: alto > nua };
}

/** A altura do chão vivo no ponto, haja rocha nele ou não: a grama entra por baixo do bloco. */
export const vivoEm = (x: number, z: number, semente: number, longe: LongeDaAgua): number => chaoVivo(mundoDe(semente, longe), x, z, semente, longe);
export const caminhoEm = (x: number, z: number, semente: number, longe: LongeDaAgua): NoCaminho => noCaminho(mundoDe(semente, longe), x, z);
/** As rochas e os sítios de chão vivo a até `alcance` u do ponto, com o topo. */
export function rochasPerto(x: number, z: number, alcance: number, semente: number, longe: LongeDaAgua): Bloco[] {
  const w = mundoDe(semente, longe);
  return perto(w, x, z, alcance, semente, longe).map((c) => comTopo(w, c, semente, longe));
}
