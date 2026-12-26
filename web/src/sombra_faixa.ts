import * as THREE from 'three';
import { novoContorno, type Contorno } from './sombra_contorno';
import { aoMorrer, soltarGeometria } from './sombra_indexada';

/*
 * A MALHA JUNTA, CORTADA POR DENTRO (DS33).
 *
 * A sombra das moitas da beira e as pedras da água são uma malha só por chunk
 * (ou por bloco): o contorno as levava inteiras, com dois terços dos
 * triângulos fora dele. Aqui o índice delas ganha duas ordens, por x e por z,
 * em `FATIAS` fatias com a caixa de cada uma; o passe desenha, da ordem que
 * pede menos, o trecho da primeira à última fatia que alcança o contorno. São
 * os mesmos triângulos noutra ordem, e o mapa guarda a menor profundidade.
 */

/** As malhas que se cortam por dentro, soltas ou juntas por bloco. */
const FATIAVEL = /^(?:sombra-junta:.*\|)?sombra-moita-beira$|^flora:Pedras_da_agua$/;
const FATIAS = 32;
/** Folga (u) do arredondamento em volta da caixa de cada fatia. */
const FOLGA_FATIA = 0.05;

interface Ordem {
  geo: THREE.BufferGeometry;
  /** Onde começa cada fatia no índice (`FATIAS + 1`). */
  inicios: Uint32Array;
  /** Mínimo e máximo (x, y, z) de cada fatia; vazia: infinitos trocados. */
  caixas: Float64Array;
}
interface Fatiada { indice: THREE.BufferAttribute; posicao: THREE.BufferAttribute; versao: number; versaoIndice: number; ordens: Ordem[] }
const fatiadas = new WeakMap<THREE.BufferGeometry, Fatiada>();

/** O índice de `geo` em fatias do eixo `eixo` (0 = x, 2 = z) pelo centro do triângulo, e onde cada uma começa. */
export function fatiar(indice: ArrayLike<number>, pos: ArrayLike<number>, eixo: 0 | 2): { indice: Uint32Array; inicios: Uint32Array } {
  const tris = Math.floor(indice.length / 3), soma = new Float64Array(tris), fatia = new Uint8Array(tris), inicios = new Uint32Array(FATIAS + 1);
  let min = Infinity, max = -Infinity;
  for (let t = 0; t < tris; t++) {
    const s = (soma[t] = pos[indice[t * 3] * 3 + eixo] + pos[indice[t * 3 + 1] * 3 + eixo] + pos[indice[t * 3 + 2] * 3 + eixo]);
    if (s < min) min = s;
    if (s > max) max = s;
  }
  const passo = max > min ? FATIAS / (max - min) : 0;
  for (let t = 0; t < tris; t++) inicios[(fatia[t] = Math.min(FATIAS - 1, Math.floor((soma[t] - min) * passo))) + 1] += 3;
  for (let f = 0; f < FATIAS; f++) inicios[f + 1] += inicios[f];
  const saida = new Uint32Array(tris * 3), cursor = inicios.slice(0, FATIAS);
  for (let t = 0; t < tris; t++) {
    const o = cursor[fatia[t]];
    cursor[fatia[t]] += 3;
    for (let k = 0; k < 3; k++) saida[o + k] = indice[t * 3 + k];
  }
  return { indice: saida, inicios };
}

function medir(o: Ordem, pos: ArrayLike<number>): void {
  const indice = o.geo.index!.array, c = o.caixas;
  for (let f = 0; f < FATIAS; f++) {
    c.fill(Infinity, f * 6, f * 6 + 3);
    c.fill(-Infinity, f * 6 + 3, f * 6 + 6);
    for (let j = o.inicios[f]; j < o.inicios[f + 1]; j++) {
      for (let k = 0; k < 3; k++) {
        const x = pos[indice[j] * 3 + k];
        if (x < c[f * 6 + k]) c[f * 6 + k] = x;
        if (x > c[f * 6 + 3 + k]) c[f * 6 + 3 + k] = x;
      }
    }
  }
}

function deGeometria(geo: THREE.BufferGeometry): Fatiada | null {
  const indice = geo.index, posicao = geo.attributes.position as THREE.BufferAttribute | undefined;
  if (indice === null || !(posicao?.array instanceof Float32Array) || posicao.itemSize !== 3) return null;
  let r = fatiadas.get(geo);
  if (r !== undefined && (r.indice !== indice || r.versaoIndice !== indice.version || r.posicao !== posicao)) {
    for (const o of r.ordens) soltarGeometria(o.geo);
    r = undefined;
  }
  if (r === undefined) {
    const ordens = ([0, 2] as const).map((eixo): Ordem => {
      const { indice: novo, inicios } = fatiar(indice.array, posicao.array, eixo), g = new THREE.BufferGeometry();
      g.name = `${geo.name}|sombra-fatias`;
      for (const nome in geo.attributes) g.setAttribute(nome, geo.attributes[nome]);
      g.setIndex(new THREE.BufferAttribute(indice.array instanceof Uint32Array ? novo : new Uint16Array(novo), 1));
      return { geo: g, inicios, caixas: new Float64Array(FATIAS * 6) };
    });
    if (!fatiadas.has(geo)) {
      aoMorrer(geo, () => {
        for (const o of fatiadas.get(geo)?.ordens ?? []) soltarGeometria(o.geo);
        fatiadas.delete(geo);
      });
    }
    fatiadas.set(geo, (r = { indice, posicao, versao: Number.NaN, versaoIndice: indice.version, ordens }));
  }
  // A moita que o fogo levou muda a posição no lugar: a fatia é a mesma, a caixa não.
  if (r.versao !== posicao.version) {
    r.versao = posicao.version;
    for (const o of r.ordens) medir(o, posicao.array);
  }
  return r;
}

const _planos = new Float64Array(novoContorno().planos.length);
/** Os planos do contorno no espaço da malha. */
function planosLocais(c: Contorno, m: THREE.Matrix4): void {
  const p = c.planos, e = m.elements;
  for (let o = 0; o < p.length; o += 4) {
    for (let k = 0; k < 3; k++) _planos[o + k] = p[o] * e[k * 4] + p[o + 1] * e[k * 4 + 1] + p[o + 2] * e[k * 4 + 2];
    _planos[o + 3] = p[o] * e[12] + p[o + 1] * e[13] + p[o + 2] * e[14] + p[o + 3] + FOLGA_FATIA;
  }
}
/** Falso só com a caixa `f` inteira além de um lado do contorno. */
function alcanca(c: Float64Array, f: number): boolean {
  const i = f * 6, p = _planos;
  for (let o = 0; o < p.length; o += 4) {
    const x = p[o] * c[p[o] > 0 ? i + 3 : i], y = p[o + 1] * c[p[o + 1] > 0 ? i + 4 : i + 1], z = p[o + 2] * c[p[o + 2] > 0 ? i + 5 : i + 2];
    if (x + y + z + p[o + 3] < 0) return false;
  }
  return true;
}

/**
 * A geometria com que `m` se desenha dentro do contorno: `null` com a dela
 * mesma; `n` são as posições do índice que vão (0: nada dela alcança).
 */
export function cortarPorDentro(m: THREE.Mesh, c: Contorno): { geo: THREE.BufferGeometry; n: number } | null {
  if (!FATIAVEL.test(m.name)) return null;
  // Uma malha solta com trecho pedido (a etapa de medição que tira a moita da mata) vai como pediu; o da junta é o corte por chunk, que a fatia faz melhor.
  const { drawRange, index } = m.geometry;
  if (index !== null && drawRange.count < index.count && !m.name.startsWith('sombra-junta:')) return null;
  const r = deGeometria(m.geometry);
  if (r === null) return null;
  planosLocais(c, m.matrixWorld);
  const total = Math.min(m.geometry.drawRange.count, r.indice.count);
  let melhor: Ordem | null = null, inicio = 0, n = total;
  for (const o of r.ordens) {
    let a = 0, b = FATIAS - 1;
    const vai = (f: number): boolean => o.inicios[f + 1] > o.inicios[f] && alcanca(o.caixas, f);
    while (a <= b && !vai(a)) a++;
    while (b >= a && !vai(b)) b--;
    const trecho = a > b ? 0 : o.inicios[b + 1] - o.inicios[a];
    if (trecho >= n) continue;
    melhor = o;
    inicio = trecho === 0 ? 0 : o.inicios[a];
    n = trecho;
  }
  if (melhor === null) return null;
  melhor.geo.setDrawRange(inicio, n);
  melhor.geo.boundingSphere = m.geometry.boundingSphere;
  melhor.geo.boundingBox = m.geometry.boundingBox;
  return { geo: melhor.geo, n };
}
