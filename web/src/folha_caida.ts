import * as THREE from 'three';
import { PORTE_NOVA } from './sim/folhas_especie';
import { smoothstep } from './sim/rng';

/*
 * FOLHA CAÍDA FORA DO ÍNDICE (DS33).
 *
 * O vértice da copa T3 leva o cartão que já caiu a um ponto só
 * (`QUEDA_T3_CODIGO`): ele não pinta nada, mas os vértices dele rodavam na
 * sombra, no pré-passe e na cor. Aqui a gêmea indexada da copa troca o índice
 * por um sem esses triângulos, na mesma ordem: a imagem e o mapa são os
 * mesmos.
 *
 * Só sai o que caiu com certeza: o sorteio do cartão é `mix(aT3.w, hash, 0,25)`,
 * e o `hash` por seno da GPU não se reproduz aqui; vale o pior caso, 1. Da
 * árvore nova, que segura parte da folha, conta a retenção da que mais segura
 * na malha, em `DEGRAUS_RETEM` degraus (poucos índices por copa). A copa
 * deitada divide a geometria entre os chunks: vale a retenção inteira.
 */

/** Os uniformes que o vértice da copa lê para a queda (`QUEDA_DECL`). */
interface Queda {
  uQuedaT3: { value: number };
  uRetem: { value: THREE.Vector2 };
}
const quedas = new WeakMap<THREE.Material, Queda>();
/** `mat` leva `QUEDA_T3_CODIGO` com estes uniformes, por último antes do `project_vertex`. */
export function registrarQueda(mat: THREE.Material, { uQuedaT3, uRetem }: Queda): void {
  quedas.set(mat, { uQuedaT3, uRetem });
}

/** `para` é `de` com outro fragmento (o esmaecer da sombra): a mesma queda. */
export function herdarQueda(de: THREE.Material, para: THREE.Material): void {
  const q = quedas.get(de);
  if (q !== undefined) quedas.set(para, q);
}

/** O peso do `hash` da árvore no sorteio do cartão (`QUEDA_T3_CODIGO`). */
const PESO_DO_HASH = 0.25;
/** Sobra para a conta em float32 da GPU. */
const EPS = 0.003;
/** O limiar anda em degraus: o índice só se refaz algumas dezenas de vezes no outono inteiro. */
const NIVEIS = 64;

/** O degrau (0 a `NIVEIS`) da queda `queda`: todo cartão com `aT3.w` abaixo de `limiarDoNivel` caiu, seja qual for o `hash`. */
export function nivelDaQueda(queda: number): number {
  return Math.min(NIVEIS, Math.max(0, Math.floor(((queda - PESO_DO_HASH) / (1 - PESO_DO_HASH)) * NIVEIS + 1e-6)));
}
export const limiarDoNivel = (nivel: number): number => nivel / NIVEIS - EPS;

/** O índice sem os triângulos cujos três vértices sorteiam (`w`) abaixo de `limiar`, na mesma ordem. */
export function semCaidos(indice: Uint16Array | Uint32Array, w: (vertice: number) => number, limiar: number): Uint16Array | Uint32Array {
  const saida = indice.slice();
  let n = 0;
  for (let i = 0; i + 2 < indice.length; i += 3) {
    if (w(indice[i]) < limiar && w(indice[i + 1]) < limiar && w(indice[i + 2]) < limiar) continue;
    saida[n++] = indice[i];
    saida[n++] = indice[i + 1];
    saida[n++] = indice[i + 2];
  }
  return saida.slice(0, n);
}

interface Porte { versao: number; matriz: unknown; n: number; retem: number; escala: number; solta: number }
const portes = new WeakMap<THREE.InstancedMesh, Porte>();
/** Em quantos degraus (para menos folha tirada) anda a retenção da malha. */
const DEGRAUS_RETEM = 3;
/** A menor fração da queda que vale numa árvore da malha (`quedaDaArvore`): 1 sem árvore nova. */
function menorSolta(m: THREE.InstancedMesh, { x: retem, y: escala }: THREE.Vector2): number {
  if (!(retem > 0)) return 1;
  const a = m.instanceMatrix, p = portes.get(m);
  if (p !== undefined && p.matriz === a && p.versao === a.version && p.n === m.count && p.retem === retem && p.escala === escala) return p.solta;
  let segura = 0;
  for (let i = 0; i < m.count; i++) {
    const o = i * 16 + 4, porte = Math.hypot(a.array[o], a.array[o + 1], a.array[o + 2]) * escala;
    segura = Math.max(segura, 1 - smoothstep(PORTE_NOVA[0], PORTE_NOVA[1], porte));
  }
  const solta = 1 - (retem * Math.ceil(segura * DEGRAUS_RETEM)) / DEGRAUS_RETEM;
  portes.set(m, { versao: a.version, matriz: a, n: m.count, retem, escala, solta });
  return solta;
}

/** O índice inteiro de cada gêmea, e os cortados dele por degrau (os últimos usados). */
const inteiros = new WeakMap<THREE.BufferGeometry, THREE.BufferAttribute>();
const cortados = new WeakMap<THREE.BufferAttribute, Map<number, THREE.BufferAttribute>>();
const GUARDADOS = 2 * (DEGRAUS_RETEM + 1);
/** O índice de `geo` com toda a folha, também se a sombra ou a tela já a cortou para a árvore e a data delas. */
export const indiceInteiro = (geo: THREE.BufferGeometry): THREE.BufferAttribute | null => inteiros.get(geo) ?? geo.index;

/**
 * Põe em `gemea` (a geometria indexada com que `malha` se desenha com `mat`) o
 * índice sem a folha caída. Falso se não sobrou triângulo nenhum.
 */
export function tirarFolhaCaida(gemea: THREE.BufferGeometry, malha: THREE.Mesh, mat: THREE.Material): boolean {
  const q = quedas.get(mat);
  let base = inteiros.get(gemea);
  if (q === undefined || gemea.index === null || !(malha as THREE.InstancedMesh).isInstancedMesh) {
    // Sem queda não vale o índice que outro material deixou na gêmea.
    if (base !== undefined && gemea.index !== base) gemea.setIndex(base);
    return true;
  }
  if (base === undefined) inteiros.set(gemea, (base = gemea.index));
  const queda = q.uQuedaT3.value, retem = q.uRetem.value;
  // Só a árvore em pé (`aCurva`) tem geometria do chunk: a dividida leva um índice que serve a todos.
  const solta = gemea.attributes.aCurva === undefined ? 1 - retem.x : menorSolta(malha as THREE.InstancedMesh, retem);
  const nivel = queda > PESO_DO_HASH ? nivelDaQueda(queda * solta) : 0;
  const novo = nivel === 0 ? base : cortado(base, gemea.attributes.aT3, nivel);
  if (gemea.index !== novo) gemea.setIndex(novo);
  return novo.count > 0;
}

function cortado(base: THREE.BufferAttribute, sorteio: THREE.BufferAttribute | THREE.InterleavedBufferAttribute | undefined, nivel: number): THREE.BufferAttribute {
  if (sorteio === undefined) return base;
  let porNivel = cortados.get(base);
  if (porNivel === undefined) cortados.set(base, (porNivel = new Map()));
  let r = porNivel.get(nivel);
  if (r === undefined) {
    r = new THREE.BufferAttribute(semCaidos(base.array as Uint16Array, (v) => sorteio.getW(v), limiarDoNivel(nivel)), 1);
    // O mais antigo sai: a data anda para um lado só, e cada data usa até `DEGRAUS_RETEM + 1`.
    if (porNivel.size >= GUARDADOS) porNivel.delete(porNivel.keys().next().value!);
    porNivel.set(nivel, r);
  }
  return r;
}
