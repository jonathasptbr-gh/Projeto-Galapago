/**
 * MA4: todo patamar da montanha tem volta. A área menor que o recanto da regra
 * do pulo (`REGRA_MONTANHA.recanto`) o jogo já recusa; a maior, cercada de
 * parede, prenderia quem cai nela. Aqui se olha a montanha inteira — as áreas
 * ligadas a pé e, entre elas, os pulos que a regra deixa — e, em cada área sem
 * volta, o degrau some numa faixa: a passagem. Uma malha grossa e rigorosa
 * aponta as suspeitas, e a fina, só em volta delas, confirma. Puro.
 */
import { REGRA_MONTANHA, REGRA_RELEVO } from '../mundo';
import { distAoSegmento } from '../rng';
import { TAU } from '../vec';
import { smoothstep } from './ruido';

/** Uma passagem: o segmento (u) que cruza a parede, de dentro do patamar para fora. */
export interface Passagem { ax: number; az: number; bx: number; bz: number }

/** Meia largura (u) em que o degrau some de todo e onde volta inteiro. */
const LARGA: readonly [number, number] = [4, 18];

/** 0..1: quanto `(x, z)` está numa passagem. */
export function naPassagem(passagens: readonly Passagem[], x: number, z: number): number {
  let d = LARGA[1];
  for (const p of passagens) d = Math.min(d, distAoSegmento(x, z, p.ax, p.az, p.bx, p.bz));
  return d >= LARGA[1] ? 0 : 1 - smoothstep(LARGA[0], LARGA[1], d);
}

/** A malha grossa em pontos da fina (1 u), a inclinação (graus) que em cada uma já conta como parede — as duas alisam o chão do jogo, de 0,5 u — e o passo (u) em que se acha onde há degrau. */
const GROSSA = 2;
const PAREDE_DA_GROSSA = 38;
const PAREDE_DA_FINA = 41;
const PASSO_LARGO = 8;
/** O alcance (u) do pulo. */
const PULO = 3;
/** Do recanto da regra, quanto da área já conta: a malha perde a beira. */
const FOLGA_DA_AREA = 0.5;
const DIRECOES = [[1, 0], [0, 1], [1, 1], [1, -1]].flatMap(([a, b]) => [[a, b], [-a, -b]]);
/** A travessia: rumos olhados, o comprimento (u) máximo, quanto (u) entra no chão do outro lado, quanto pesa o desnível e a inclinação (u/u) da encosta sem o degrau. */
const RUMOS_DA_TRAVESSIA = 16;
const CRUZA = 28;
const ENTRA = 5;
const PESO_DO_DESNIVEL = 2;
const ENCOSTA_MANSA = 0.8;
/** Junto (u) de uma travessia íngreme demais não se olha outra de mesmo rumo. */
const PERTO_DA_BRAVA = 4;
/** Lugares que se tentam por passagem, a distância (u) entre eles, e passagens por suspeita. */
const TRAVESSIAS_OLHADAS = 8;
const ENTRE_TENTATIVAS = 9;
const POR_SUSPEITA = 4;
/** A fração da área que uma passagem precisa soltar para não se olharem as outras. */
const QUASE_TUDO = 0.9;

/** O chão da montanha como `abrirPassagens` o lê: com as passagens dadas, e a encosta sem degrau nenhum. */
export interface ChaoDaMontanha {
  com(x: number, z: number, passagens: readonly Passagem[]): number;
  liso(x: number, z: number): number;
  /** Onde pode haver degrau; fora dali tudo é saída. */
  dentro(x: number, z: number): boolean;
}

const PAREDE = -2;
/** Um recorte da malha: `n` × `n` células de `passo` u a partir do ponto `(i0, j0)` da fina; a área de cada célula, o tamanho (u²) e se dela se sai. */
interface Areas { i0: number; j0: number; n: number; passo: number; h: Float32Array; de: Int32Array; tam: number[]; sai: boolean[] }

/** As áreas ligadas a pé no recorte e se de cada uma se chega, andando e pulando, à beira dele ou a `fora`. */
function medirAreas(
  i0: number, j0: number, n: number, passo: number, graus: number,
  alto: (i: number, j: number) => number, fora: (i: number, j: number) => boolean, beiraSai: (i: number, j: number) => boolean,
): Areas {
  const m = n + 1, h = new Float32Array(m * m), de = new Int32Array(n * n).fill(-1), livre = new Uint8Array(n * n), limite = Math.tan((graus * Math.PI) / 180) * passo;
  for (let j = 0, k = 0; j < n; j++) for (let i = 0; i < n; i++, k++) if (fora(i0 + i * passo, j0 + j * passo)) livre[k] = 1;
  for (let j = 0, k = 0; j < m; j++) for (let i = 0; i < m; i++, k++) {
    // Ponto cercado só de fora não se lê: ali não há degrau.
    const c = (a: number, b: number): boolean => a >= 0 && b >= 0 && a < n && b < n && !livre[b * n + a];
    if (c(i, j) || c(i - 1, j) || c(i, j - 1) || c(i - 1, j - 1)) h[k] = alto(i0 + i * passo, j0 + j * passo);
  }
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const k = j * m + i, a = h[k], b = h[k + 1], c = h[k + m], d = h[k + m + 1];
    if (!livre[j * n + i] && (Math.hypot(b - a, d - b) > limite || Math.hypot(d - c, c - a) > limite)) de[j * n + i] = PAREDE;
  }
  const tam: number[] = [], sai: boolean[] = [], fila = new Int32Array(n * n);
  for (let t = 0; t < n * n; t++) {
    if (de[t] !== -1) continue;
    const a = tam.length;
    let fim = 1, solta = false;
    fila[0] = t;
    de[t] = a;
    for (let q = 0; q < fim; q++) {
      const w = fila[q], i = w % n, j = (w - i) / n;
      if (livre[w] || ((i === 0 || j === 0 || i === n - 1 || j === n - 1) && beiraSai(i0 + i * passo, j0 + j * passo))) solta = true;
      if (i > 0 && de[w - 1] === -1) { de[w - 1] = a; fila[fim++] = w - 1; }
      if (i < n - 1 && de[w + 1] === -1) { de[w + 1] = a; fila[fim++] = w + 1; }
      if (j > 0 && de[w - n] === -1) { de[w - n] = a; fila[fim++] = w - n; }
      if (j < n - 1 && de[w + n] === -1) { de[w + n] = a; fila[fim++] = w + n; }
    }
    tam.push(fim * passo * passo);
    sai.push(solta);
  }
  // De quem se pula para quem; a volta se espalha a partir das que já saem.
  const pulos = new Set<number>();
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const a = de[j * n + i];
    if (a < 0 || sai[a]) continue;
    for (const [dx, dz] of DIRECOES) for (let q = 1; q * Math.hypot(dx, dz) * passo <= PULO; q++) {
      const pi = i + dx * q, pj = j + dz * q;
      if (pi < 0 || pj < 0 || pi >= n || pj >= n) break;
      const b = de[pj * n + pi], sobe = h[pj * m + pi] - h[j * m + i];
      // A queda alta em área pequena a regra recusa.
      if (b < 0 || b === a || sobe > REGRA_RELEVO.puloSobe || -sobe > REGRA_MONTANHA.puloDesce || (-sobe > REGRA_RELEVO.puloSobe && tam[b] < REGRA_MONTANHA.recanto)) continue;
      pulos.add(a * tam.length + b);
    }
  }
  for (let mudou = true; mudou;) {
    mudou = false;
    for (const p of pulos) {
      const b = p % tam.length, a = (p - b) / tam.length;
      if (!sai[a] && sai[b]) sai[a] = mudou = true;
    }
  }
  return { i0, j0, n, passo, h, de, tam, sai };
}

const GRANDE = REGRA_MONTANHA.recanto * FOLGA_DA_AREA;
const presas = (a: Areas): number => a.tam.reduce((s, q, k) => s + (!a.sai[k] && q >= GRANDE ? q : 0), 0);

/** As passagens que dão volta a todo patamar do quadrado de meio lado `meio` em volta de `(cx, cz)`. */
export function abrirPassagens(cx: number, cz: number, meio: number, chao: ChaoDaMontanha): Passagem[] {
  // O quadrado que envolve onde há degrau.
  let perto = 0;
  for (let z = -meio; z <= meio; z += PASSO_LARGO) for (let x = -meio; x <= meio; x += PASSO_LARGO) if (chao.dentro(cx + x, cz + z)) perto = Math.max(perto, Math.abs(x), Math.abs(z));
  const n = GROSSA * Math.ceil(Math.min(meio, perto + PASSO_LARGO)), m = n + 1, x0 = cx - n / 2, z0 = cz - n / 2, abertas: Passagem[] = [];
  // A malha fina guardada: cada ponto é lido quando se precisa dele, e de novo se uma passagem o alcança.
  const altos = new Float32Array(m * m).fill(Number.NaN), foras = new Uint8Array(m * m);
  const alto = (i: number, j: number): number => {
    const k = j * m + i;
    if (Number.isNaN(altos[k])) altos[k] = chao.com(x0 + i, z0 + j, abertas);
    return altos[k];
  };
  const fora = (i: number, j: number): boolean => (foras[j * m + i] ||= chao.dentro(x0 + i, z0 + j) ? 1 : 2) === 2;
  const esquecer = (p: Passagem): void => {
    const [xa, xb, za, zb] = [Math.min(p.ax, p.bx), Math.max(p.ax, p.bx), Math.min(p.az, p.bz), Math.max(p.az, p.bz)], r = LARGA[1];
    for (let j = Math.max(0, Math.floor(za - r - z0)); j <= Math.min(n, Math.ceil(zb + r - z0)); j++) altos.fill(Number.NaN, j * m + Math.max(0, Math.floor(xa - r - x0)), j * m + Math.min(n, Math.ceil(xb + r - x0)) + 1);
  };
  const geral = medirAreas(0, 0, n / GROSSA, GROSSA, PAREDE_DA_GROSSA, alto, fora, () => true);
  /** A caixa (na malha fina) de cada suspeita. */
  const caixas = new Map<number, [number, number, number, number]>();
  geral.de.forEach((a, t) => {
    if (a < 0 || geral.sai[a] || geral.tam[a] < GRANDE) return;
    const i = (t % geral.n) * GROSSA, j = Math.floor(t / geral.n) * GROSSA, c = caixas.get(a);
    if (!c) caixas.set(a, [i, j, i, j]);
    else { c[0] = Math.min(c[0], i); c[1] = Math.min(c[1], j); c[2] = Math.max(c[2], i); c[3] = Math.max(c[3], j); }
  });
  // Quem chega à beira do recorte sai, menos por outra suspeita.
  const beiraSai = (i: number, j: number): boolean => {
    const a = geral.de[Math.min(geral.n - 1, Math.floor(j / GROSSA)) * geral.n + Math.min(geral.n - 1, Math.floor(i / GROSSA))];
    return !caixas.has(a);
  };
  for (const c of caixas.values()) {
    const recorte = (borda: number): Areas => {
      const lado = Math.min(n, Math.max(c[2] - c[0], c[3] - c[1]) + GROSSA + 2 * borda);
      return medirAreas(Math.max(0, Math.min(n - lado, c[0] - borda)), Math.max(0, Math.min(n - lado, c[1] - borda)), lado, 1, PAREDE_DA_FINA, alto, fora, beiraSai);
    };
    if (!presas(recorte(PULO + 1))) continue;
    for (let vez = 0; vez < POR_SUSPEITA; vez++) {
      const areas = recorte(CRUZA + ENTRA), antes = presas(areas);
      if (!antes) break;
      let presa = -1;
      areas.tam.forEach((q, a) => { if (!areas.sai[a] && q >= GRANDE && (presa < 0 || q > areas.tam[presa])) presa = a; });
      // A melhor passagem é a que deixa menos chão sem volta; basta a primeira que solta quase tudo.
      let melhor: Passagem | null = null, menos = antes;
      for (const p of travessias(areas, presa, x0, z0, chao)) {
        abertas.push(p);
        esquecer(p);
        const resta = presas(recorte(CRUZA + ENTRA));
        abertas.pop();
        esquecer(p);
        if (resta < menos) { melhor = p; menos = resta; }
        if (resta <= antes - QUASE_TUDO * areas.tam[presa]) break;
      }
      if (!melhor) break;
      abertas.push(melhor);
      esquecer(melhor);
    }
  }
  return abertas;
}

/** Os melhores lugares para cruzar a parede em volta da área `presa`: curtos, de pouco desnível e onde a encosta sem o degrau é mansa. */
function travessias({ i0, j0, n, h, de, sai }: Areas, presa: number, x0: number, z0: number, chao: ChaoDaMontanha): Passagem[] {
  const achadas: Array<{ nota: number; x: number; z: number; c: number; s: number; d: number }> = [], m = n + 1;
  /** Até onde (u) vai a parede no rumo `(c, s)`: 0 se logo ali ainda é o patamar, ou se não acaba. */
  const largura = (i: number, j: number, c: number, s: number): number => {
    let parede = false;
    for (let d = 1; d <= CRUZA; d++) {
      const pi = Math.round(i + c * d), pj = Math.round(j + s * d);
      if (pi < 0 || pj < 0 || pi >= n || pj >= n) return 0;
      const a = de[pj * n + pi];
      if (a === presa) { if (!parede) return 0; } else if (a >= 0 && sai[a]) return d; else parede = true;
    }
    return 0;
  };
  for (let j = 0; j < n; j += 2) for (let i = 0; i < n; i += 2) {
    if (de[j * n + i] !== presa) continue;
    for (let r = 0; r < RUMOS_DA_TRAVESSIA; r++) {
      const c = Math.cos((TAU * r) / RUMOS_DA_TRAVESSIA), s = Math.sin((TAU * r) / RUMOS_DA_TRAVESSIA), d = largura(i, j, c, s);
      if (d) achadas.push({ nota: d + PESO_DO_DESNIVEL * Math.abs(h[Math.round(j + s * d) * m + Math.round(i + c * d)] - h[j * m + i]), x: x0 + i0 + i + 0.5, z: z0 + j0 + j + 0.5, c, s, d });
    }
  }
  achadas.sort((a, b) => a.nota - b.nota);
  const out: Passagem[] = [], bravas: Array<{ x: number; z: number; c: number; s: number }> = [];
  for (const { x, z, c, s, d } of achadas) {
    if (out.length >= TRAVESSIAS_OLHADAS) break;
    if (out.some((o) => Math.hypot(o.ax - x, o.az - z) < ENTRE_TENTATIVAS) || bravas.some((b) => b.c === c && b.s === s && Math.hypot(b.x - x, b.z - z) < PERTO_DA_BRAVA)) continue;
    let mansa = true;
    for (let u = 0; u <= d + ENTRA && mansa; u += 1.5) {
      const px = x + u * c, pz = z + u * s;
      mansa = Math.hypot(chao.liso(px + 1, pz) - chao.liso(px - 1, pz), chao.liso(px, pz + 1) - chao.liso(px, pz - 1)) / 2 <= ENCOSTA_MANSA;
    }
    if (!mansa) bravas.push({ x, z, c, s });
    else out.push({ ax: x, az: z, bx: x + (d + ENTRA) * c, bz: z + (d + ENTRA) * s });
  }
  return out;
}
