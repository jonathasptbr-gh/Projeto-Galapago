import * as THREE from 'three';
import { GeometriaCortada, SelecaoInstancias } from './recorte_instancias';
import { esferaDaArvore } from './esfera_curvada';
import { ehInstancia } from './sombra_indexada';

/*
 * CONTORNO DA SOMBRA (DS19, `OTIM.contornoSombra`).
 *
 * O que a vista lê do mapa de sombra é um polígono torto no plano da luz (a
 * caixa da vista entre o chão visto e o topo de quem projeta), e o retângulo da
 * tesoura que o cobre tem o dobro da área. Aqui o polígono vira até 6 planos
 * de mundo paralelos à luz: a malha inteira além de um deles sai do passe, e
 * das instâncias de cada malha só vão as que o alcançam. Fora do contorno
 * ninguém lê; dentro, só falta quem está depois da vista (abaixo).
 *
 * Preso ao mundo, o contorno vale enquanto a vista cabe nele; a folga em volta
 * (`FOLGA_CONTORNO_U`) só precisa durar até o sol pedir o próximo redesenho.
 *
 * O contorno só olha o plano da luz: quem está DEPOIS da vista no sentido dela
 * (o sol à esquerda, a árvore além da borda direita) cai dentro dele, e a sombra
 * dessa árvore se afasta da tela. `fecharDepoisDaVista` acrescenta os lados da
 * vista que a luz atravessa para fora: quem está além de um deles, com todo o
 * rastro, não faz sombra em nada que se leia. Ali o mapa muda (guarda um chão
 * mais fundo ou nada), sempre abaixo de quem lê.
 *
 * DS38: da copa T3 que o contorno atravessa, sai também cada cartão inteiro fora
 * dele, no vértice (`uContornoSombra`): o recorte por alfa é caro pela área.
 */

/** Folga (u) em volta do que a vista lê, no mapa guardado. */
export const FOLGA_CONTORNO_U = 1;
/** Com o sol pedindo o redesenho a até tantos quadros, o contorno; mais longe, o retângulo, que cresce por faixas. */
export const QUADROS_DO_SOL = 12;
/** Folga (u) da esfera de cada instância: a moita, o sub-bosque e a samambaia crescem na profundidade (`criarSombraArbusto`), até ~0,45 u além dela. */
const FOLGA_INSTANCIA = 1;
/** Na árvore a esfera já conta o que a profundidade desloca (a curva e o billboard; a sombra não tem vento): sobra a do arredondamento. */
export const FOLGA_ARVORE = 0.05;
/** Malha com menos vértices que isto no passe não paga a cópia das instâncias. */
const MIN_VERTICES = 600;
/** Lados do contorno, paralelos à luz. */
export const LADOS = 6;
/** E mais, em volta da vista: os 4 lados dela e o chão mais baixo. */
const PLANOS = LADOS + 5;
/** Folga (u) mínima dos lados da vista: os feixes, em meia resolução, leem o ar um pouco além da borda da tela. */
const FOLGA_DA_VISTA = 1;
/** Folga (u) do chão mais baixo: ele muda de caixa em caixa enquanto a vista anda, e cortar mais fundo quase não custa. */
const FOLGA_DO_CHAO = 4;

/** O contorno: planos (nx, ny, nz, d) em mundo, unitários, para dentro; e quanto dentro de cada um a vista tem de ficar. */
export interface Contorno {
  /** `LADOS` paralelos à luz e depois os da vista, 4 números cada; os que sobram são (0, 0, 0, 1): tudo dentro. */
  planos: Float64Array;
  margens: Float64Array;
}

export function novoContorno(): Contorno {
  const c = { planos: new Float64Array(PLANOS * 4), margens: new Float64Array(PLANOS) };
  for (let i = 0; i < PLANOS; i++) semPlano(c, i);
  return c;
}

function semPlano(c: Contorno, i: number): void {
  c.planos.fill(0, i * 4, i * 4 + 3);
  c.planos[i * 4 + 3] = 1;
  c.margens[i] = 0;
}

/** O contorno do passe nos eixos da câmera da sombra: 6 × (nx, ny, d), lido pelo vértice da copa (`CORTE_NO_VERTICE`). Sem contorno, tudo dentro. */
export const uContornoSombra = { value: new Float32Array(LADOS * 3) };

/** Leva `c` (`null`: sem corte) a `uContornoSombra`, na base da luz (`ex`, `ey`, posição). Perto da câmera os números são pequenos: em mundo, longe da origem, faltaria precisão. */
export function levarContornoAoVertice(c: Contorno | null, ex: THREE.Vector3, ey: THREE.Vector3, luz: THREE.Vector3): void {
  const u = uContornoSombra.value;
  for (let i = 0; i < LADOS; i++) {
    if (c === null) {
      u[i * 3] = u[i * 3 + 1] = 0;
      u[i * 3 + 2] = 1;
      continue;
    }
    const [x, y, z, d] = c.planos.subarray(i * 4, i * 4 + 4);
    u[i * 3] = x * ex.x + y * ex.y + z * ex.z;
    u[i * 3 + 1] = x * ey.x + y * ey.y + z * ey.z;
    u[i * 3 + 2] = x * luz.x + y * luz.y + z * luz.z + d;
  }
}

const _pts: [number, number][] = [];

/** O fecho convexo de `pts` (que ele ordena), no sentido anti-horário, sem pontos alinhados. */
export function fechoConvexo(pts: [number, number][]): [number, number][] {
  pts.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const lado = (r: [number, number][], volta: boolean): void => {
    const base = r.length;
    for (let k = 0; k < pts.length; k++) {
      const q = pts[volta ? pts.length - 1 - k : k];
      while (r.length - base >= 2) {
        const o = r[r.length - 2], a = r[r.length - 1];
        const lx = a[0] - o[0], ly = a[1] - o[1], qx = q[0] - o[0], qy = q[1] - o[1];
        if (lx * qy - ly * qx > 1e-6 * Math.hypot(qx, qy)) break;
        r.pop();
      }
      r.push(q);
    }
    r.pop();
  };
  const r: [number, number][] = [];
  lado(r, false);
  lado(r, true);
  return r;
}

/**
 * O contorno dos `n` pontos de `verts` (mundo, x y z em sequência) no plano da
 * luz (`ex`, `ey` unitários), com `lidoX`/`lidoY` (u) de margem do filtro em
 * cada eixo do mapa e `folga` (u) a mais. Com mais de 6 lados, ficam os 6
 * maiores: a região só cresce. Sai sem os lados da vista. Falso sem um polígono.
 */
export function contornoDosPontos(
  verts: ArrayLike<number>, n: number, ex: THREE.Vector3, ey: THREE.Vector3,
  lidoX: number, lidoY: number, folga: number, saida: Contorno,
): boolean {
  _pts.length = 0;
  for (let i = 0; i < n; i++) {
    const x = verts[i * 3], y = verts[i * 3 + 1], z = verts[i * 3 + 2];
    const a = x * ex.x + y * ex.y + z * ex.z, b = x * ey.x + y * ey.y + z * ey.z;
    if (!Number.isFinite(a) || !Number.isFinite(b)) return false;
    _pts.push([a, b]);
  }
  const f = fechoConvexo(_pts);
  if (f.length < 3) return false;
  const lados = f.map((a, i) => {
    const b = f[(i + 1) % f.length];
    return { a, dx: b[0] - a[0], dy: b[1] - a[1], comprimento: Math.hypot(b[0] - a[0], b[1] - a[1]) };
  });
  if (lados.length > LADOS) lados.sort((a, b) => b.comprimento - a.comprimento).length = LADOS;
  const { planos, margens } = saida;
  for (let i = LADOS; i < PLANOS; i++) semPlano(saida, i);
  for (let i = 0; i < LADOS; i++) {
    const l = lados[i], o = i * 4;
    if (l === undefined) {
      semPlano(saida, i);
      continue;
    }
    // Anti-horário: a normal para dentro é a direção do lado girada 90° à esquerda.
    const nx = -l.dy / l.comprimento, ny = l.dx / l.comprimento;
    planos[o] = nx * ex.x + ny * ey.x;
    planos[o + 1] = nx * ex.y + ny * ey.y;
    planos[o + 2] = nx * ex.z + ny * ey.z;
    margens[i] = Math.abs(nx) * lidoX + Math.abs(ny) * lidoY;
    planos[o + 3] = -(nx * l.a[0] + ny * l.a[1]) + margens[i] + folga;
  }
  return true;
}

/**
 * Acrescenta a `c` os 4 lados da `vista` (planos de mundo para dentro, sem o de
 * perto e o de longe) e o chão `yBaixo` (`NaN`: não se sabe) que a luz
 * (`dir`, unitária) atravessa para fora. Quem faz sombra num ponto lido está nele
 * ou antes dele, contra a luz: nunca além de um desses.
 */
export function fecharDepoisDaVista(
  c: Contorno, vista: readonly THREE.Plane[], yBaixo: number, dir: THREE.Vector3, ex: THREE.Vector3, ey: THREE.Vector3,
  lidoX: number, lidoY: number, folga: number,
): void {
  let i = LADOS;
  const por = (n: THREE.Vector3, d: number, f: number): void => {
    if (!(n.dot(dir) <= 0)) return;
    c.margens[i] = Math.abs(n.dot(ex)) * lidoX + Math.abs(n.dot(ey)) * lidoY;
    n.toArray(c.planos, i * 4);
    c.planos[i * 4 + 3] = d + c.margens[i] + f;
    i++;
  };
  for (const p of vista) por(p.normal, p.constant, Math.max(folga, FOLGA_DA_VISTA));
  if (Number.isFinite(yBaixo)) por(_cima, -yBaixo, Math.max(folga, FOLGA_DO_CHAO));
}
const _cima = new THREE.Vector3(0, 1, 0);

/** Os `n` pontos, cada um com a margem do filtro e mais `sobra` (u), ficam dentro do contorno? `sobra` negativa perdoa. */
export function cabeNoContorno(c: Contorno, verts: ArrayLike<number>, n: number, sobra = 0): boolean {
  const p = c.planos;
  for (let i = 0; i < PLANOS; i++) {
    const o = i * 4;
    // Lado que o polígono não tem: nada fica fora dele, nem com sobra.
    if (p[o] === 0 && p[o + 1] === 0 && p[o + 2] === 0) continue;
    for (let k = 0; k < n; k++) {
      if (!(p[o] * verts[k * 3] + p[o + 1] * verts[k * 3 + 1] + p[o + 2] * verts[k * 3 + 2] + p[o + 3] >= c.margens[i] + (i < LADOS ? sobra : Math.min(0, sobra)))) return false;
    }
  }
  return true;
}

/** A esfera inteira fica além de algum plano do contorno? (a sombra dela anda com a luz, que é paralela a ele ou sai por ele) */
export function foraDoContorno(c: Contorno, centro: THREE.Vector3, raio: number): boolean {
  const p = c.planos;
  for (let o = 0; o < PLANOS * 4; o += 4) {
    if (p[o] * centro.x + p[o + 1] * centro.y + p[o + 2] * centro.z + p[o + 3] < -raio) return true;
  }
  return false;
}

class CorteDaMalha {
  readonly sel = new SelecaoInstancias();
  readonly cortada: GeometriaCortada;
  private matriz: unknown = null;
  private versao = -1;
  private n = -1;
  private readonly esfera = new THREE.Sphere(undefined, Number.NaN);
  private readonly mundo = new THREE.Matrix4();

  constructor(readonly malha: THREE.InstancedMesh) {
    this.cortada = new GeometriaCortada(malha);
  }

  /** As esferas de mundo das instâncias, refeitas só quando a fonte muda. */
  conferir(geo: THREE.BufferGeometry, esfera: THREE.Sphere): void {
    const m = this.malha, a = m.instanceMatrix;
    if (a === this.matriz && a.version === this.versao && m.count === this.n && esfera.equals(this.esfera) && m.matrixWorld.equals(this.mundo)) return;
    this.matriz = a;
    this.versao = a.version;
    this.n = m.count;
    this.esfera.copy(esfera);
    this.mundo.copy(m.matrixWorld);
    const s = this.sel;
    if (s.esferas.length < this.n * 4) s.esferas = new Float32Array(this.n * 4);
    for (let i = 0; i < this.n; i++) {
      const arvore = esferaDaArvore(geo, esfera, i, _e);
      _e.applyMatrix4(_m.fromArray(a.array, i * 16).premultiply(m.matrixWorld));
      s.esferas[i * 4] = _e.center.x;
      s.esferas[i * 4 + 1] = _e.center.y;
      s.esferas[i * 4 + 2] = _e.center.z;
      s.esferas[i * 4 + 3] = _e.radius + (arvore ? FOLGA_ARVORE : FOLGA_INSTANCIA);
    }
    s.agrupar(this.n);
  }
}
const _e = new THREE.Sphere();
const _m = new THREE.Matrix4();
const cortes = new WeakMap<THREE.InstancedMesh, CorteDaMalha>();

/** Dá para compactar as instâncias: todo atributo de instância é Float32 e do tamanho da matriz. */
function compactavel(m: THREE.InstancedMesh, geo: THREE.BufferGeometry): boolean {
  if (m.morphTexture !== null) return false;
  for (const nome in geo.attributes) {
    const a = geo.attributes[nome] as THREE.BufferAttribute;
    if (ehInstancia(a) && !(a.array instanceof Float32Array && a.count === m.instanceMatrix.count && a.meshPerAttribute === 1)) return false;
  }
  return true;
}

/**
 * As instâncias de `m` que alcançam o contorno, desenhando `geo`: a geometria
 * com as cópias compactas delas e quantas são. `null`: vão todas, com `geo`.
 */
export function cortarInstancias(m: THREE.InstancedMesh, geo: THREE.BufferGeometry, c: Contorno): { geo: THREE.BufferGeometry; n: number } | null {
  const vertices = geo.attributes.position?.count ?? 0, esfera = geo.boundingSphere;
  if (m.count < 2 || m.count * vertices < MIN_VERTICES || esfera === null || !(esfera.radius > 0) || !compactavel(m, geo)) return null;
  let r = cortes.get(m);
  if (r === undefined) {
    const novo = (r = new CorteDaMalha(m));
    cortes.set(m, novo);
    const solta = (): void => {
      m.removeEventListener('dispose', solta);
      novo.cortada.soltar();
      cortes.delete(m);
    };
    m.addEventListener('dispose', solta);
  }
  r.conferir(geo, esfera);
  if (r.sel.testar(c.planos)) r.cortada.marcar();
  const n = r.sel.k;
  if (n === m.count) return null;
  if (n > 0) r.cortada.encher(geo, r.sel.sel, n);
  return { geo: r.cortada.geo ?? geo, n };
}
