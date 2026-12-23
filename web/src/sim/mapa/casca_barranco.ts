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

/** Lados em que a casca parte cada quadrado de 0,5 u: inteiro na parede a prumo (que na planta é estreita), metade na mais deitada. */
const PARTES = 8;
const A_PRUMO = 2;
/** A descida (u por u) em que a parede começa a ter casca e em que a tem inteira. */
export const PAREDE_DA_CASCA: readonly [number, number] = [0.85, 1.15];
/** Quanto (u) a parede desce em `VAO` u de cada lado do ponto: a baixa tem ressalto menor. */
const VAO = 0.75;
const DESNIVEL: readonly [number, number] = [0.45, 1.7];
/** Quanto (u) a casca fica sob o chão onde não há parede: a borda dela nunca aparece solta. */
const ENTERRA = 0.09;
/** O bloco: tamanho e quanto sai (u). */
const RESSALTO = 1.25;
const RESSALTO_SAI = 0.6;
/** O torrão: tamanho e quanto sai (u). */
const TORRAO = 0.62;
const TORRAO_SAI = 0.17;
/** Degraus: a altura (u) de cada camada, o quanto a linha dela ondula (u) e a fração em que o topo recua. */
const CAMADA = 0.85;
const CAMADA_ONDULA = 1.5;
const CAMADA_VOLTA = 0.24;
/** Quanto do que olha para cima, a mais que a parede, clareia: na sombra do morro é ele que mostra o degrau. */
const CLAREIA_EM_CIMA = 0.9;
/** O claro e o escuro mais fortes da sombra pintada. */
const SOMBRA: readonly [number, number] = [-1, 1];
/** O que mais (u) a casca sai da parede. */
export const SAI_MAX = 0.85;
/** Faixa (u) da linha d'água em que a casca some; positiva é dentro da água. */
const NA_AGUA: readonly [number, number] = [-0.2, 0.05];
const SAL = 70901;

/** A casca de um chunk: vértices prontos para somar à malha do terreno. */
export interface CascaBarranco {
  pos: Float32Array;
  normais: Float32Array;
  /** Por vértice: quanto é parede (0..1) e a sombra pintada dela: positiva na reentrância, negativa no que sobressai ou olha para cima. */
  parede: Float32Array;
  /** Por vértice: os três vértices do terreno de onde vêm os outros atributos e o peso deles. */
  de: Uint16Array;
  peso: Float32Array;
  indices: Uint16Array;
}

const h3 = (x: number, y: number, z: number, sal: number): number => hash2(x, z, sal + Math.imul(y, 7919));

/** A célula do ponto: a distância (em células) à fenda com a vizinha, a sorte dela e onde o ponto está nela, a partir do centro. */
const celula = { fenda: 0, sorte: 0, x: 0, y: 0, z: 0 };
/** A própria célula primeiro: ela descarta quase todas as vizinhas. */
const VIZINHAS = [0, -1, 1] as const;
const longe = (f: number, d: number): number => (d === 0 ? 0 : d < 0 ? f * f : (1 - f) * (1 - f));
function celulas(x: number, y: number, z: number, sal: number): void {
  const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z);
  let d1 = Infinity, d2 = Infinity;
  for (const k of VIZINHAS) for (const j of VIZINHAS) for (const i of VIZINHAS) {
    // O canto mais perto da vizinha já está mais longe que a segunda.
    if (longe(x - ix, i) + longe(y - iy, j) + longe(z - iz, k) >= d2) continue;
    const a = ix + i, b = iy + j, c = iz + k;
    // Três sortes de um hash só.
    const h = h3(a, b, c, sal), s = (h * 4096) % 1, t = (s * 1024) % 1;
    const dx = x - a - h, dy = y - b - s, dz = z - c - t, d = dx * dx + dy * dy + dz * dz;
    if (d < d1) {
      d2 = d1;
      d1 = d;
      celula.sorte = (t * 71.3) % 1;
      celula.x = dx;
      celula.y = dy;
      celula.z = dz;
    } else if (d < d2) d2 = d;
  }
  celula.fenda = Math.sqrt(d2) - Math.sqrt(d1);
}

/** Quanto (u) a casca sai no ponto e a sombra pintada dele, com a parede inteira. */
const saida: { sai: number; sombra: number } = { sai: 0, sombra: 0 };
function ressalto(x: number, y: number, z: number, declive: number, rocha: number, semente: number): void {
  const s = SAL + semente * 13;
  // Os blocos: cada um sai o seu tanto, de face torta, com uma fenda em volta.
  const tx = x + 0.7 * ruidoValor(x / 0.9, z / 0.9, s + 1), tz = z + 0.7 * ruidoValor(x / 0.9, z / 0.9, s + 2), ty = y + 0.5 * ruidoValor(x / 1.3, z / 1.3, s + 8);
  celulas(tx / RESSALTO, ty / (RESSALTO * 0.75), tz / RESSALTO, s + 3);
  const { sorte, y: altoNele } = celula, noBloco = smoothstep(0, 0.3, celula.fenda), giro = sorte * 40;
  const torto = 0.35 * (celula.x * Math.cos(giro) + celula.z * Math.sin(giro)) + 0.3 * altoNele;
  const bloco = noBloco * Math.max(0.05, 0.15 + 0.85 * sorte + torto);
  // Os torrões dele; na rocha, lascas de aresta viva.
  celulas(x / TORRAO, y / (TORRAO * 0.8), z / TORRAO, s + 4);
  const vao = smoothstep(0, 0.25 + 0.2 * (1 - rocha), celula.fenda), torrao = vao * (0.2 + 0.8 * celula.sorte);
  // As camadas: só em trechos, cada uma com a sua força, o topo recua e faz degrau.
  const v = (y + CAMADA_ONDULA * ruidoValor(x / 5, z / 5, s + 5) + 0.35 * ruidoValor(x / 1.1, z / 1.1, s + 6)) / CAMADA, k = Math.floor(v), f = v - k;
  const forca = Math.max(0.5 * rocha, smoothstep(0.5, 0.75, ruidoValor(x / 1.9 + k * 3.7, z / 1.9, s + 7 + k)));
  const degrau = f < 1 - CAMADA_VOLTA ? f / (1 - CAMADA_VOLTA) : (1 - f) / CAMADA_VOLTA;
  const largo = Math.min(0.4, (CAMADA / Math.max(1, declive)) * 0.75);
  saida.sai = Math.min(SAI_MAX, 0.04 + RESSALTO_SAI * bloco + TORRAO_SAI * torrao + largo * forca * degrau);
  // O bloco clareia para cima e escurece para baixo e na fenda; cada um e cada torrão com o seu tom.
  saida.sombra = 0.75 * (1 - noBloco) + 0.4 * (1 - vao) - 0.95 * noBloco * altoNele + 0.35 * (0.5 - sorte) + 0.3 * vao * (0.5 - celula.sorte)
    - 0.35 * vao * celula.y + 0.35 * forca * (1 - smoothstep(0, 0.35, f));
}

/** Os pontos da treliça fina, reaproveitados de um chunk ao outro (~2,7 MB). */
let rascunho = new Float64Array(0);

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

  /** O passo da casca no quadrado da malha: 1, a prumo; 2, mais deitado. Só pela descida: o vizinho de outro chunk dá o mesmo. */
  const passoDe = (i: number, j: number): number => {
    const de = (a: number, b: number): boolean => { const q = medir(a, b); return Math.hypot(v[q + 1], v[q + 2]) > A_PRUMO; };
    return de(i, j) || de(i + 1, j) || de(i, j + 1) || de(i + 1, j + 1) ? 1 : 2;
  };
  // A treliça fina, com um ponto de folga em volta (só para as normais): posição, parede e sombra, feitos quando pedidos.
  const L = n * PARTES + 5, pontos = rascunho.length === L * L * 5 ? rascunho : (rascunho = new Float64Array(L * L * 5));
  pontos.fill(Number.NaN);
  const ponto = (u: number, w: number): number => {
    const q = ((w + 2) * L + u + 2) * 5;
    if (!Number.isNaN(pontos[q])) return q;
    // Na divisa de um quadrado fino com um grosso, o ponto do meio fica na reta do grosso: sem fresta.
    const naU = u % PARTES === 0, naW = w % PARTES === 0;
    if (naU !== naW && (naU ? w : u) % 2 !== 0) {
      const i = Math.floor(u / PARTES), j = Math.floor(w / PARTES);
      if (passoDe(i, j) !== passoDe(naU ? i - 1 : i, naW ? j - 1 : j)) {
        const a = naU ? ponto(u, w - 1) : ponto(u - 1, w), b = naU ? ponto(u, w + 1) : ponto(u + 1, w);
        for (let k = 0; k < 5; k++) pontos[q + k] = (pontos[a + k] + pontos[b + k]) / 2;
        return q;
      }
    }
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

  /** A descida (u por u) da parede no ponto da treliça fina. */
  const declive = (u: number, w: number): number => {
    const q = medir(Math.round(u / PARTES), Math.round(w / PARTES));
    return Math.hypot(v[q + 1], v[q + 2]);
  };
  const donos = new Map<number, number>(), indices: number[] = [];
  const pos: number[] = [], normais: number[] = [], parede: number[] = [], de: number[] = [], peso: number[] = [];
  const vertice = (u: number, w: number): number => {
    const chave = w * L + u, ja = donos.get(chave);
    if (ja !== undefined) return ja;
    const q = ponto(u, w), id = donos.size;
    donos.set(chave, id);
    pos.push(pontos[q], pontos[q + 1], pontos[q + 2]);
    const e = ponto(u + 2, w), o = ponto(u - 2, w), s = ponto(u, w + 2), t = ponto(u, w - 2);
    const ax = pontos[e] - pontos[o], ay = pontos[e + 1] - pontos[o + 1], az = pontos[e + 2] - pontos[o + 2];
    const bx = pontos[s] - pontos[t], by = pontos[s + 1] - pontos[t + 1], bz = pontos[s + 2] - pontos[t + 2];
    const nx = by * az - bz * ay, ny = bz * ax - bx * az, nz = bx * ay - by * ax, l = Math.hypot(nx, ny, nz) || 1;
    normais.push(nx / l, ny / l, nz / l);
    // Em relação à parede lisa dali: o degrau clareia, a barriga de baixo escurece.
    const p = pontos[q + 3], g = declive(u, w), reta = 1 / Math.hypot(1, g);
    parede.push(p, Math.min(SOMBRA[1], Math.max(SOMBRA[0], pontos[q + 4] - CLAREIA_EM_CIMA * p * (ny / l - reta))));
    const i = Math.min(n - 1, Math.floor(u / PARTES)), j = Math.min(n - 1, Math.floor(w / PARTES)), fx = u / PARTES - i, fz = w / PARTES - j;
    const base = j * lado + i;
    de.push(base, fx >= fz ? base + 1 : base + lado, base + lado + 1);
    peso.push(1 - Math.max(fx, fz), Math.abs(fx - fz), Math.min(fx, fz));
    return id;
  };
  for (const cel of celulasCom) {
    const u0 = (cel % n) * PARTES, w0 = Math.floor(cel / n) * PARTES, k = passoDe(cel % n, Math.floor(cel / n));
    for (let w = w0; w < w0 + PARTES; w += k) for (let u = u0; u < u0 + PARTES; u += k) {
      const a = ponto(u, w), b = ponto(u + k, w), s = ponto(u, w + k), d = ponto(u + k, w + k);
      // Toda sob o chão: ninguém a vê.
      if (pontos[a + 3] <= 0 && pontos[b + 3] <= 0 && pontos[s + 3] <= 0 && pontos[d + 3] <= 0) continue;
      const va = vertice(u, w), vb = vertice(u + k, w), vs = vertice(u, w + k), vd = vertice(u + k, w + k);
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
