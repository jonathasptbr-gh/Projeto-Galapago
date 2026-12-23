/**
 * RT8b: a casca do barranco. Sobre a parede de terra (de rocha, na serra) a
 * malha do terreno ganha uma segunda pele, mais fina que os 0,5 u dela, que sai
 * da parede em ressaltos, torrões e degraus. Entra na própria malha do terreno
 * (`terreno_relevo_view`): o mesmo material, nenhuma chamada a mais. Só
 * desenho: a altura do chão e a colisão não a conhecem.
 *
 * Pura em posição de mundo: dois chunks vizinhos fazem a mesma borda.
 */
import { indiceNivel } from '../niveis';
import { contribuicao, type CampoEditavel } from './edicao_relevo';
import { pesoDaMontanha } from './montanha';
import { RELEVO_NOVO } from './relevo_opcao';
import { chaoDoChunk, type ChunkRelevo } from './relevo_chunk';
import { hash2, ruidoValor, smoothstep } from './ruido';

/** Lados em que a casca parte cada quadrado de 0,5 u. */
const PARTES = 4;
/** A descida (u por u) em que a parede começa a ter casca e em que a tem inteira. */
export const PAREDE_DA_CASCA: readonly [number, number] = [0.8, 1.15];
/** Quanto (u) a parede desce em `VAO` u de cada lado do ponto: a baixa tem ressalto menor. */
const VAO = 0.75;
const DESNIVEL: readonly [number, number] = [0.45, 1.7];
/** Quanto (u) a casca fica sob o chão onde não há parede: a borda dela nunca aparece solta. */
const ENTERRA = 0.09;
/** O ressalto grande: tamanho (u), quanto sai (u) e a fração das células que saem. */
const RESSALTO = 1.5;
const RESSALTO_SAI = 0.36;
const RESSALTO_CHANCE = 0.55;
/** O torrão: tamanho e quanto sai (u). */
const TORRAO = 0.52;
const TORRAO_SAI = 0.15;
/** Degraus: a altura (u) de cada camada, o quanto a linha dela ondula (u) e a fração em que o topo recua. */
const CAMADA = 0.72;
const CAMADA_ONDULA = 1.5;
const CAMADA_VOLTA = 0.28;
/** O que mais (u) a casca sai da parede. */
export const SAI_MAX = 0.75;
/** Faixa (u) da linha d'água em que a casca some; positiva é dentro da água. */
const NA_AGUA: readonly [number, number] = [-0.2, 0.05];
const SAL = 70901;

/** A casca de um chunk: vértices prontos para somar à malha do terreno. */
export interface CascaBarranco {
  pos: Float32Array;
  normais: Float32Array;
  /** Por vértice: quanto é parede e quanto está na sombra da reentrância (0..1). */
  parede: Float32Array;
  /** Por vértice: os três vértices do terreno de onde vêm os outros atributos e o peso deles. */
  de: Uint16Array;
  peso: Float32Array;
  indices: Uint16Array;
}

const h3 = (x: number, y: number, z: number, sal: number): number => hash2(x, z, sal + Math.imul(y, 7919));

/** `[0]`: distância (em células) do ponto à fenda entre a célula dele e a vizinha; `[1]`: a sorte da célula. */
const celula: [number, number] = [0, 0];
function celulas(x: number, y: number, z: number, sal: number): void {
  const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z);
  let d1 = Infinity, d2 = Infinity, sorte = 0;
  for (let c = iz - 1; c <= iz + 1; c++) for (let b = iy - 1; b <= iy + 1; b++) for (let a = ix - 1; a <= ix + 1; a++) {
    const h = h3(a, b, c, sal);
    // Três sortes de um hash só.
    const s = h * 4096, t = (s % 1) * 1024;
    const d = (a + h - x) ** 2 + (b + (s % 1) - y) ** 2 + (c + (t % 1) - z) ** 2;
    if (d < d1) { d2 = d1; d1 = d; sorte = (t * 7.13) % 1; } else if (d < d2) d2 = d;
  }
  celula[0] = Math.sqrt(d2) - Math.sqrt(d1);
  celula[1] = sorte;
}

/** Quanto (u) a casca sai no ponto e a sombra da reentrância (0..1), com a parede inteira. */
const saida: { sai: number; sombra: number } = { sai: 0, sombra: 0 };
function ressalto(x: number, y: number, z: number, declive: number, rocha: number, semente: number): void {
  const s = SAL + semente * 13;
  // O que é grande: blocos que sobressaem, separados por reentrâncias.
  const tx = x + 0.5 * ruidoValor(x / 0.8, z / 0.8, s + 1), tz = z + 0.5 * ruidoValor(x / 0.8, z / 0.8, s + 2);
  celulas(tx / RESSALTO, y / (RESSALTO * 0.8), tz / RESSALTO, s + 3);
  const sobressai = celula[1] < RESSALTO_CHANCE ? 0.55 + 0.45 * (celula[1] / RESSALTO_CHANCE) : 0.12;
  const bloco = sobressai * smoothstep(0, 0.42, celula[0]);
  // Os torrões dele; na rocha, lascas de aresta viva.
  celulas(x / TORRAO, y / (TORRAO * 0.8), z / TORRAO, s + 4);
  const vao = smoothstep(0, 0.1 + 0.22 * (1 - rocha), celula[0]), torrao = vao * (0.3 + 0.7 * celula[1]);
  // As camadas: em manchas, cada uma com a sua força, o topo recua e faz degrau.
  const v = (y + CAMADA_ONDULA * ruidoValor(x / 5, z / 5, s + 5) + 0.35 * ruidoValor(x / 1.1, z / 1.1, s + 6)) / CAMADA, k = Math.floor(v), f = v - k;
  const forca = Math.max(0.45 * rocha, smoothstep(0.42, 0.7, ruidoValor(x / 1.9 + k * 3.7, z / 1.9, s + 7 + k)));
  const degrau = f < 1 - CAMADA_VOLTA ? f / (1 - CAMADA_VOLTA) : (1 - f) / CAMADA_VOLTA;
  const largo = Math.min(0.42, CAMADA / Math.max(1, declive) * 0.75);
  saida.sai = Math.min(SAI_MAX, 0.04 + RESSALTO_SAI * bloco + TORRAO_SAI * torrao + largo * forca * degrau);
  saida.sombra = Math.max(0.75 * (1 - vao), 0.6 * (1 - smoothstep(0.02, 0.3, bloco)) * 0.6, forca * (1 - smoothstep(0, 0.35, f)) * 0.8);
}

/** A casca do chunk, ou `null` sem parede nele. `margem`: a distância à linha d'água por vértice (`margemDoCampo`). */
export function cascaDoBarranco(c: ChunkRelevo, margem: Float32Array | null): CascaBarranco | null {
  if (!RELEVO_NOVO.ligada) return null;
  const { campo, semente } = c, r = campo.resolucao, n = campo.largura * r, lado = n + 1, [ox, oz] = campo.origem;
  let chaoFora: ((x: number, z: number) => number) | null = null;
  const alto = (i: number, j: number): number => i >= -1 && j >= -1 && i <= n + 1 && j <= n + 1
    ? campo.base[indiceNivel(campo, i, j)] : (chaoFora ??= chaoDoChunk(c))(ox + i / r, oz + j / r);
  const selos = (campo as CampoEditavel).selos ?? [];

  // Por vértice da malha, com um de folga: a força da casca, a descida e o tamanho da parede. NaN: ainda não medido.
  const nos = lado + 2, no = (i: number, j: number): number => ((j + 1) * nos + i + 1) * 4;
  const v = new Float32Array(nos * nos * 4).fill(Number.NaN);
  const medir = (i: number, j: number): number => {
    const q = no(i, j);
    if (!Number.isNaN(v[q])) return q;
    const gx = (alto(i + 1, j) - alto(i - 1, j)) * r / 2, gz = (alto(i, j + 1) - alto(i, j - 1)) * r / 2, g = Math.hypot(gx, gz);
    v[q] = 0;
    v[q + 1] = gx;
    v[q + 2] = gz;
    v[q + 3] = 0;
    if (g <= PAREDE_DA_CASCA[0]) return q;
    const x = ox + i / r, z = oz + j / r;
    if (pesoDaMontanha(x, z, semente) > 0 || selos.some((e) => contribuicao(e, x, z) !== 0)) return q;
    const a = Math.round((gx / g) * VAO * r), b = Math.round((gz / g) * VAO * r);
    const m = margem ? margem[Math.min(n, Math.max(0, j)) * lado + Math.min(n, Math.max(0, i))] : -Infinity;
    v[q] = smoothstep(PAREDE_DA_CASCA[0], PAREDE_DA_CASCA[1], g) * (1 - smoothstep(NA_AGUA[0], NA_AGUA[1], m));
    v[q + 3] = smoothstep(DESNIVEL[0], DESNIVEL[1], alto(i + a, j + b) - alto(i - a, j - b));
    return q;
  };
  const celulasCom: number[] = [];
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    if (v[medir(i, j)] > 0 || v[medir(i + 1, j)] > 0 || v[medir(i, j + 1)] > 0 || v[medir(i + 1, j + 1)] > 0) celulasCom.push(j * n + i);
  }
  if (!celulasCom.length) return null;

  // A treliça fina, com um ponto de folga em volta (só para as normais): posição, parede e sombra, feitos quando pedidos.
  const L = n * PARTES + 3, pontos = new Float64Array(L * L * 5).fill(Number.NaN);
  const ponto = (u: number, w: number): number => {
    const q = ((w + 1) * L + u + 1) * 5;
    if (!Number.isNaN(pontos[q])) return q;
    const i = Math.min(n, Math.max(-1, Math.floor(u / PARTES))), j = Math.min(n, Math.max(-1, Math.floor(w / PARTES)));
    const fx = u / PARTES - i, fz = w / PARTES - j, leste = fx >= fz;
    // Os mesmos triângulos do chão: a, o do lado e o oposto.
    const pa = 1 - Math.max(fx, fz), pd = Math.min(fx, fz), pm = Math.abs(fx - fz), im = leste ? i + 1 : i, jm = leste ? j : j + 1;
    const x = ox + u / (PARTES * r), z = oz + w / (PARTES * r), y = alto(i, j) * pa + alto(im, jm) * pm + alto(i + 1, j + 1) * pd;
    const a = medir(i, j), m = medir(im, jm), d = medir(i + 1, j + 1), mistura = (k: number): number => v[a + k] * pa + v[m + k] * pm + v[d + k] * pd;
    const p = mistura(0);
    pontos[q] = x;
    pontos[q + 1] = y - ENTERRA;
    pontos[q + 2] = z;
    pontos[q + 3] = p;
    pontos[q + 4] = 0;
    if (p <= 0) return q;
    const gx = mistura(1), gz = mistura(2), g = Math.hypot(gx, gz) || 1, porte = 0.4 + 0.6 * mistura(3);
    const k = (Math.min(n, Math.max(0, j)) * lado + Math.min(n, Math.max(0, i))) * 4;
    ressalto(x, y, z, g, c.pesos[k + 1] / 255, semente);
    // Sai mais para fora que para cima: o topo do ressalto fica quase a prumo sobre o pé.
    const sai = saida.sai * porte * p - ENTERRA * (1 - p), cima = 0.45;
    const l = Math.hypot(1, cima);
    pontos[q] = x - (gx / g) * (sai / l);
    pontos[q + 1] = y + sai * (cima / l);
    pontos[q + 2] = z - (gz / g) * (sai / l);
    pontos[q + 4] = saida.sombra * p;
    return q;
  };

  const donos = new Map<number, number>(), indices: number[] = [];
  const pos: number[] = [], normais: number[] = [], parede: number[] = [], de: number[] = [], peso: number[] = [];
  const vertice = (u: number, w: number): number => {
    const chave = w * L + u, ja = donos.get(chave);
    if (ja !== undefined) return ja;
    const q = ponto(u, w), id = donos.size;
    donos.set(chave, id);
    pos.push(pontos[q], pontos[q + 1], pontos[q + 2]);
    const e = ponto(u + 1, w), o = ponto(u - 1, w), s = ponto(u, w + 1), t = ponto(u, w - 1);
    const ax = pontos[e] - pontos[o], ay = pontos[e + 1] - pontos[o + 1], az = pontos[e + 2] - pontos[o + 2];
    const bx = pontos[s] - pontos[t], by = pontos[s + 1] - pontos[t + 1], bz = pontos[s + 2] - pontos[t + 2];
    const nx = by * az - bz * ay, ny = bz * ax - bx * az, nz = bx * ay - by * ax, l = Math.hypot(nx, ny, nz) || 1;
    normais.push(nx / l, ny / l, nz / l);
    parede.push(pontos[q + 3], pontos[q + 4]);
    const i = Math.min(n - 1, Math.floor(u / PARTES)), j = Math.min(n - 1, Math.floor(w / PARTES)), fx = u / PARTES - i, fz = w / PARTES - j;
    const base = j * lado + i;
    de.push(base, fx >= fz ? base + 1 : base + lado, base + lado + 1);
    peso.push(1 - Math.max(fx, fz), Math.abs(fx - fz), Math.min(fx, fz));
    return id;
  };
  for (const cel of celulasCom) {
    const u0 = (cel % n) * PARTES, w0 = Math.floor(cel / n) * PARTES;
    for (let w = w0; w < w0 + PARTES; w++) for (let u = u0; u < u0 + PARTES; u++) {
      const a = ponto(u, w), b = ponto(u + 1, w), s = ponto(u, w + 1), d = ponto(u + 1, w + 1);
      // Toda sob o chão: ninguém a vê.
      if (pontos[a + 3] <= 0 && pontos[b + 3] <= 0 && pontos[s + 3] <= 0 && pontos[d + 3] <= 0) continue;
      const va = vertice(u, w), vb = vertice(u + 1, w), vs = vertice(u, w + 1), vd = vertice(u + 1, w + 1);
      indices.push(va, vd, vb, va, vs, vd);
    }
  }
  return {
    pos: Float32Array.from(pos), normais: Float32Array.from(normais), parede: Float32Array.from(parede),
    de: Uint16Array.from(de), peso: Float32Array.from(peso), indices: Uint16Array.from(indices),
  };
}

/** Um atributo do terreno, de `canais` por vértice, estendido à casca pelos vértices de onde ela saiu. */
export function estenderACasca<A extends Float32Array | Uint8Array>(terreno: A, canais: number, casca: CascaBarranco): A {
  const n = terreno.length, total = casca.de.length / 3;
  const out = new (terreno.constructor as new (n: number) => A)(n + total * canais);
  out.set(terreno as never);
  for (let i = 0; i < total; i++) for (let k = 0; k < canais; k++) {
    let soma = 0;
    for (let q = i * 3; q < i * 3 + 3; q++) soma += terreno[casca.de[q] * canais + k] * casca.peso[q];
    out[n + i * canais + k] = soma;
  }
  return out;
}
