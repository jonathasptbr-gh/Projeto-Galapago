import * as THREE from 'three';
import { LARGURA_SOMBRA_ARBUSTO } from './mancha_contato_view';
import { andarDaSombra } from './sombra_cache';
import { ORCAMENTO as DO_RITMO } from './sim/ritmo_quadros';

/*
 * QUANTO A SOMBRA CAI, POR PEDAÇO (DO1).
 *
 * O mapa de sombra guardado se redesenha quando o sol andou o bastante para a
 * sombra mais comprida passar da tolerância (`ATRASO_MAX_PX`), e isso depende
 * da altura entre quem projeta e o chão onde a sombra cai. Medida pela caixa
 * da malha (o chunk inteiro) contra o chão mais baixo da vista, a encosta
 * dava 38 u e redesenhava todo quadro. Aqui a malha é vista em pedaços e o
 * raio de cada um desce sobre uma grade do chão até entrar nele.
 *
 * Tudo é cota para cima: o pedaço conta com a caixa dele, o chão com o ponto
 * mais baixo de cada célula, e num buraco do chão vale o que o chamador já
 * tinha. Fora do chão montado nada se desenha: o raio que sai acaba ali, e o que
 * ainda vai entrar segue. A tolerância não muda.
 */

/** Lado (u) da célula do chão e do pedaço da malha larga. */
export const CELULA_ALTURA = 2;
/** Folga (u) em volta da pegada varrida: cobre o giro do sol enquanto a altura guardada vale. */
const FOLGA_PEGADA = 1;
/** Folga (u) abaixo do chão da malha: a ondulação da beira é do shader. */
const FOLGA_CHAO = 0.3;
/** Pedaços e instâncias que um quadro pode medir; a malha que passa disto termina, e as outras esperam. */
const PEDACOS_POR_QUADRO = 1500;
/** Triângulos que um quadro pode cortar em pedaços; o que não coube espera, com a altura da caixa (a malha maior que isto fica só com as caixas). */
const ORCAMENTO = 12000;
/** Folga (u) acima do topo: na planta, o que o shader e a copa simples põem além da malha; no chão e na pedra, só a neve e a lama. */
const FOLGA_PLANTA = 2;
const FOLGA_FIRME = 0.5;
const FIRME = /^(?:terreno_gerado|pedra-chao|sombra-moita-beira|flora:Pedras_da_agua)$/;
/** A altura (u) que conta para o giro da luz quando a sombra sai do chão conhecido. */
const ALTURA_SEM_FIM = 60;
/** Instância mais larga que isto (u) é cortada em células; a menor vale pela caixa dela. */
const LARGA = 5;

/** O ponto mais baixo do chão em cada célula do mundo. */
export class GradeDoChao {
  /** Muda a cada chão novo: a altura guardada com o de antes não vale. */
  versao = 0;
  private x0 = 0;
  private z0 = 0;
  private nx = 0;
  private nz = 0;
  private min = new Float32Array(0);
  /** O chão mais baixo da grade inteira (−infinito com buraco ou sem chão). */
  baixo = -Infinity;

  /** Nenhum chão montado. */
  get vazia(): boolean {
    return this.min.length === 0;
  }

  /** Refaz a grade com as malhas de chão montadas. Célula sem malha: −infinito (chão desconhecido). */
  refazer(malhas: readonly THREE.Mesh[]): void {
    this.versao++;
    let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
    const grades = malhas.map((m) => celulasDoChao(m));
    for (const g of grades) {
      x0 = Math.min(x0, g.x0); z0 = Math.min(z0, g.z0);
      x1 = Math.max(x1, g.x0 + g.nx); z1 = Math.max(z1, g.z0 + g.nz);
    }
    this.nx = x1 > x0 ? x1 - x0 : 0;
    this.nz = z1 > z0 ? z1 - z0 : 0;
    this.x0 = x0;
    this.z0 = z0;
    if (this.min.length !== this.nx * this.nz) this.min = new Float32Array(this.nx * this.nz);
    this.min.fill(-Infinity);
    for (const g of grades) for (let z = 0; z < g.nz; z++) for (let x = 0; x < g.nx; x++) {
      const v = g.min[z * g.nx + x];
      if (v === Infinity) continue;
      const i = (g.z0 + z - z0) * this.nx + g.x0 + x - x0;
      // Duas malhas na mesma célula (a divisa): a mais baixa.
      this.min[i] = this.min[i] === -Infinity ? v : Math.min(this.min[i], v);
    }
    this.baixo = this.min.length ? Infinity : -Infinity;
    for (const v of this.min) if (v < this.baixo) this.baixo = v;
  }

  /** Alguma parte do retângulo está fora da grade e, andando no sentido (kx, kz), ainda pode entrar? */
  aindaEntra(x0: number, z0: number, x1: number, z1: number, kx: number, kz: number): boolean {
    const X0 = this.x0 * CELULA_ALTURA, Z0 = this.z0 * CELULA_ALTURA;
    const X1 = X0 + this.nx * CELULA_ALTURA, Z1 = Z0 + this.nz * CELULA_ALTURA;
    // Todo de um lado e sem andar para dentro: nunca entra.
    if ((x1 <= X0 && kx <= 0) || (x0 >= X1 && kx >= 0) || (z1 <= Z0 && kz <= 0) || (z0 >= Z1 && kz >= 0)) return false;
    return (x0 < X0 && kx > 0) || (x1 > X1 && kx < 0) || (z0 < Z0 && kz > 0) || (z1 > Z1 && kz < 0);
  }

  /**
   * O chão mais baixo no retângulo. A parte fora da grade não conta (não há nada
   * desenhado lá: infinito se ele está todo fora); buraco dentro dela: −infinito.
   */
  minimo(x0: number, z0: number, x1: number, z1: number): number {
    const a = Math.max(0, Math.floor(x0 / CELULA_ALTURA) - this.x0), b = Math.min(this.nx - 1, Math.floor(x1 / CELULA_ALTURA) - this.x0);
    const c = Math.max(0, Math.floor(z0 / CELULA_ALTURA) - this.z0), d = Math.min(this.nz - 1, Math.floor(z1 / CELULA_ALTURA) - this.z0);
    let y = Infinity;
    for (let z = c; z <= d; z++) for (let x = a; x <= b; x++) {
      const v = this.min[z * this.nx + x];
      if (v < y) y = v;
    }
    return y;
  }
}

interface Celulas { x0: number; z0: number; nx: number; nz: number; min: Float32Array; max: Float32Array }

/** Cada triângulo da malha (em mundo) nas células que a caixa dele toca: o menor e o maior y. */
function celulasDaMalha(geo: THREE.BufferGeometry, mundo: THREE.Matrix4): Celulas {
  const pos = geo.attributes.position, idx = geo.index;
  const p = new Float32Array(pos.count * 3);
  // Lido direto onde dá: o acesso pelo atributo é o mais caro da conta.
  const cru = pos instanceof THREE.BufferAttribute && pos.array instanceof Float32Array && pos.itemSize === 3 ? pos.array : null;
  let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
  const e = mundo.elements;
  for (let i = 0; i < pos.count; i++) {
    const x = cru ? cru[i * 3] : pos.getX(i), y = cru ? cru[i * 3 + 1] : pos.getY(i), z = cru ? cru[i * 3 + 2] : pos.getZ(i);
    const wx = e[0] * x + e[4] * y + e[8] * z + e[12], wz = e[2] * x + e[6] * y + e[10] * z + e[14];
    p[i * 3] = wx;
    p[i * 3 + 1] = e[1] * x + e[5] * y + e[9] * z + e[13];
    p[i * 3 + 2] = wz;
    // Os limites saem do número guardado (32 bits): o arredondado não pode cair fora das células.
    const px = p[i * 3], pz = p[i * 3 + 2];
    if (px < x0) x0 = px;
    if (px > x1) x1 = px;
    if (pz < z0) z0 = pz;
    if (pz > z1) z1 = pz;
  }
  const cx0 = Math.floor(x0 / CELULA_ALTURA), cz0 = Math.floor(z0 / CELULA_ALTURA);
  const nx = pos.count ? Math.floor(x1 / CELULA_ALTURA) - cx0 + 1 : 0, nz = pos.count ? Math.floor(z1 / CELULA_ALTURA) - cz0 + 1 : 0;
  const min = new Float32Array(nx * nz).fill(Infinity), max = new Float32Array(nx * nz).fill(-Infinity);
  const n = idx ? idx.count : pos.count, ix = idx?.array;
  for (let t = 0; t + 2 < n; t += 3) {
    const a = (ix ? ix[t] : t) * 3, b = (ix ? ix[t + 1] : t + 1) * 3, c = (ix ? ix[t + 2] : t + 2) * 3;
    const y0 = Math.min(p[a + 1], p[b + 1], p[c + 1]), y1 = Math.max(p[a + 1], p[b + 1], p[c + 1]);
    const u0 = Math.floor(Math.min(p[a], p[b], p[c]) / CELULA_ALTURA) - cx0, u1 = Math.floor(Math.max(p[a], p[b], p[c]) / CELULA_ALTURA) - cx0;
    const v0 = Math.floor(Math.min(p[a + 2], p[b + 2], p[c + 2]) / CELULA_ALTURA) - cz0, v1 = Math.floor(Math.max(p[a + 2], p[b + 2], p[c + 2]) / CELULA_ALTURA) - cz0;
    for (let v = v0; v <= v1; v++) for (let u = u0; u <= u1; u++) {
      const k = v * nx + u;
      if (y0 < min[k]) min[k] = y0;
      if (y1 > max[k]) max[k] = y1;
    }
  }
  return { x0: cx0, z0: cz0, nx, nz, min, max };
}

/** As células do chão de cada geometria (a do chunk refeito é outra), com a posição em que foram medidas. */
const chaoMedido = new WeakMap<THREE.BufferGeometry, { x: number; y: number; z: number; g: Celulas }>();
function celulasDoChao(m: THREE.Mesh): Celulas {
  const e = m.matrixWorld.elements, tem = chaoMedido.get(m.geometry);
  if (tem && tem.x === e[12] && tem.y === e[13] && tem.z === e[14]) return tem.g;
  const g = celulasDaMalha(m.geometry, m.matrixWorld);
  chaoMedido.set(m.geometry, { x: e[12], y: e[13], z: e[14], g });
  return g;
}

/**
 * Quanto (u) o raio mais alto de um pedaço (pegada `x0..x1 × z0..z1`, topo
 * `topo`) desce no sentido da luz (`dir`, y < 0) até entrar no chão ou sair da
 * grade, para cima. Infinito se passa por um buraco dela.
 */
export function quedaAteOChao(
  chao: GradeDoChao, x0: number, z0: number, x1: number, z1: number, topo: number, dir: THREE.Vector3,
): number {
  if (!(-dir.y > 1e-6) || !(topo < Infinity) || chao.vazia) return Infinity;
  const kx = dir.x / -dir.y, kz = dir.z / -dir.y;
  // Um passo anda no máximo uma célula para o lado e desce no máximo uma.
  const passo = CELULA_ALTURA / Math.max(1, Math.abs(kx), Math.abs(kz));
  for (let d = 0; ; d += passo) {
    const f = d + passo;
    const a = x0 + Math.min(kx * d, kx * f) - FOLGA_PEGADA, b = z0 + Math.min(kz * d, kz * f) - FOLGA_PEGADA;
    const c = x1 + Math.max(kx * d, kx * f) + FOLGA_PEGADA, e = z1 + Math.max(kz * d, kz * f) + FOLGA_PEGADA;
    let g = chao.minimo(a, b, c, e);
    // A parte que ainda vai entrar na grade (o chunk que sai, a copa sobre a borda) pode cair em qualquer chão dela.
    // Sem a folga: o pedaço encostado na borda está dentro, e o sol alinhado a ela o manteria "entrando" até o fundo.
    if (chao.aindaEntra(a + FOLGA_PEGADA, b + FOLGA_PEGADA, c - FOLGA_PEGADA, e - FOLGA_PEGADA, kx, kz)) g = Math.min(g, chao.baixo);
    if (g === -Infinity) return Infinity;
    g -= FOLGA_CHAO;
    // No começo do passo o raio mais alto já está abaixo do chão mais baixo dali: todos entraram.
    if (topo - d <= g) return d;
  }
}

/** `quedaAteOChao` de uma caixa inteira (o lobo). */
export function quedaDaCaixa(chao: GradeDoChao, c: THREE.Box3, dir: THREE.Vector3): number {
  return quedaAteOChao(chao, c.min.x, c.min.z, c.max.x, c.max.z, c.max.y, dir);
}

/** Os pedaços de uma malha em mundo: `[x0, z0, x1, z1, topo]` em sequência. */
interface Medida {
  selo: number[];
  /** Os atributos medidos: a copa e a malha do estilo trocam o objeto na mesma geometria. */
  posicao: unknown;
  curva: unknown;
  /** Triângulos que cortar visitaria. */
  custo: number;
  /** `null`: a malha ainda espera a vez de ser cortada. */
  pedacos: Float32Array | null;
  /** A altura da última conta, e a luz e o chão dela. */
  h: number;
  dir: THREE.Vector3;
  versao: number;
}
const medidas = new WeakMap<THREE.Mesh, Medida>();
const _m = new THREE.Matrix4();
const _caixa = new THREE.Box3();

/** Escreve em `_selo` o que muda os pedaços da malha (sem criar lista: roda por malha e por quadro). */
const _selo: number[] = [];
function selar(malha: THREE.Mesh): void {
  const inst = malha as THREE.InstancedMesh, geo = malha.geometry;
  _selo[0] = geo.id;
  const pos = geo.attributes.position as THREE.BufferAttribute | THREE.InterleavedBufferAttribute;
  _selo[1] = 'data' in pos ? pos.data.version : pos.version;
  _selo[2] = geo.index?.version ?? -1;
  _selo[3] = inst.isInstancedMesh ? inst.count : -1;
  _selo[4] = inst.isInstancedMesh ? inst.instanceMatrix.version : -1;
  const e = malha.matrixWorld.elements;
  for (let i = 0; i < 16; i++) _selo[5 + i] = e[i];
}
function seloIgual(s: readonly number[]): boolean {
  for (let i = 0; i < _selo.length; i++) if (s[i] !== _selo[i]) return false;
  return true;
}

/** A caixa em mundo da instância `i` (ou da malha), com a matriz dela em `_m`. */
function caixaDaInstancia(malha: THREE.Mesh, i: number): THREE.Box3 {
  const inst = malha as THREE.InstancedMesh;
  if (inst.isInstancedMesh) {
    inst.getMatrixAt(i, _m);
    _m.premultiply(malha.matrixWorld);
  } else _m.copy(malha.matrixWorld);
  return _caixa.copy(malha.geometry.boundingBox!).applyMatrix4(_m);
}
/**
 * Quanto (u) o shader de profundidade leva a instância `i` para o lado além da
 * caixa `c`: o arbusto abre em volta do eixo e a árvore da beira pende (`aCurva`).
 */
function desvioDoShader(malha: THREE.Mesh, i: number, c: THREE.Box3): number {
  const prof = malha.customDepthMaterial as THREE.Material | undefined;
  let d = 0;
  // Esmaecendo, o nome é `sombra-arbusto+esmaecer`: a medida feita ali fica guardada.
  if (prof?.name.startsWith('sombra-arbusto')) d = (LARGURA_SOMBRA_ARBUSTO - 1) * Math.max(c.max.x - c.min.x, c.max.z - c.min.z);
  const curva = malha.geometry.attributes.aCurva as THREE.BufferAttribute | undefined;
  if (curva && curva.getZ(i) > 0) {
    const e = _m.elements, escala = Math.max(Math.hypot(e[0], e[1], e[2]), Math.hypot(e[4], e[5], e[6]), Math.hypot(e[8], e[9], e[10]));
    // O eixo nunca passa do ângulo máximo: o ponto na altura y (ou a copa, no encaixe) anda no máximo y · sen A.
    d += Math.max(Math.abs(curva.getW(i)), malha.geometry.boundingBox!.max.y) * Math.sin(curva.getZ(i)) * escala;
  }
  return d;
}
const eLarga = (c: THREE.Box3): boolean => Math.max(c.max.x - c.min.x, c.max.z - c.min.z) > LARGA;

/** Triângulos que cortar a malha visitaria (0: nenhuma instância larga, valem as caixas). */
function custoDe(malha: THREE.Mesh): number {
  const inst = malha as THREE.InstancedMesh, geo = malha.geometry;
  const n = inst.isInstancedMesh ? inst.count : 1, tri = (geo.index ? geo.index.count : geo.attributes.position.count) / 3;
  let custo = 0;
  for (let i = 0; i < n; i++) if (eLarga(caixaDaInstancia(malha, i))) custo += tri;
  return custo;
}

function pedacosDe(malha: THREE.Mesh, cortar: boolean): Float32Array {
  const inst = malha as THREE.InstancedMesh, geo = malha.geometry;
  const saida: number[] = [];
  const n = inst.isInstancedMesh ? inst.count : 1;
  for (let i = 0; i < n; i++) {
    const c = caixaDaInstancia(malha, i);
    if (c.isEmpty()) continue;
    const d = desvioDoShader(malha, i, c);
    if (!cortar || !eLarga(c)) {
      saida.push(c.min.x - d, c.min.z - d, c.max.x + d, c.max.z + d, c.max.y);
      continue;
    }
    // O chão já foi cortado para a grade, na mesma posição.
    const g = malha.name === 'terreno_gerado' && !inst.isInstancedMesh ? celulasDoChao(malha) : celulasDaMalha(geo, _m);
    for (let z = 0; z < g.nz; z++) for (let x = 0; x < g.nx; x++) {
      const topo = g.max[z * g.nx + x];
      if (topo === -Infinity) continue;
      const px = (g.x0 + x) * CELULA_ALTURA, pz = (g.z0 + z) * CELULA_ALTURA;
      saida.push(px - d, pz - d, px + CELULA_ALTURA + d, pz + CELULA_ALTURA + d, topo);
    }
  }
  return Float32Array.from(saida);
}

let saldo = ORCAMENTO;
let saldoPedacos = PEDACOS_POR_QUADRO;
/** Um quadro novo: o orçamento volta. */
export function comecarAlturas(): void {
  saldoPedacos = PEDACOS_POR_QUADRO * DO_RITMO.vezes;
  saldo = ORCAMENTO * DO_RITMO.vezes;
}

/** Uma medida nova da malha selada em `_selo`, ainda sem os pedaços. */
function novaMedida(malha: THREE.Mesh): Medida {
  const geo = malha.geometry;
  if (geo.boundingBox === null) geo.computeBoundingBox();
  const m: Medida = { selo: _selo.slice(), posicao: geo.attributes.position, curva: geo.attributes.aCurva, custo: custoDe(malha), pedacos: null, h: Infinity, dir: new THREE.Vector3(), versao: -1 };
  medidas.set(malha, m);
  return m;
}
const vale = (m: Medida, geo: THREE.BufferGeometry): boolean => m.posicao === geo.attributes.position && m.curva === geo.attributes.aCurva && seloIgual(m.selo);
const cabeCortar = (m: Medida): boolean => m.custo > 0 && m.custo <= ORCAMENTO;

/**
 * DS37: corta a malha de um chunk ainda escondido, para o quadro da troca só descer os raios. O chão
 * também entra aqui, para a grade dele. A malha que mudar depois se mede de novo no passe, como sempre.
 */
export function adiantarMedida(malha: THREE.Mesh): void {
  const geo = malha.geometry;
  if (!geo.attributes.position) return;
  malha.updateWorldMatrix(true, false);
  if (malha.name === 'terreno_gerado') celulasDoChao(malha);
  selar(malha);
  const tem = medidas.get(malha), m = tem && vale(tem, geo) ? tem : novaMedida(malha);
  m.pedacos ??= pedacosDe(malha, cabeCortar(m));
}

/**
 * A altura (u) entre o topo da malha (cada pedaço dela + a folga) e o chão onde
 * a sombra cai, nunca mais que `teto` (a da caixa, que vale enquanto a malha
 * espera a vez de ser medida). Guardada por malha enquanto ela e o chão são os
 * mesmos e o giro da luz anda a sombra menos que a folga da pegada.
 */
export function alturaDaMalha(malha: THREE.Mesh, chao: GradeDoChao, dir: THREE.Vector3, teto: number): number {
  const folga = FIRME.test(malha.name) ? FOLGA_FIRME : FOLGA_PLANTA;
  const geo = malha.geometry;
  if (!geo.attributes.position) return teto;
  selar(malha);
  let m = medidas.get(malha);
  const mesma = m !== undefined && vale(m, geo);
  if (m && mesma && m.versao === chao.versao && !(andarDaSombra(m.dir, dir, Math.min(m.h, ALTURA_SEM_FIM)) > FOLGA_PEGADA)) return Math.min(teto, m.h);
  if (saldoPedacos <= 0) return teto;
  if (!m || !mesma) {
    m = novaMedida(malha);
    saldoPedacos -= Math.max(1, _selo[3]);
  }
  if (m.pedacos === null) {
    const cortar = cabeCortar(m);
    if (cortar) {
      if (m.custo > saldo) return teto;
      saldo -= m.custo;
    }
    m.pedacos = pedacosDe(malha, cortar);
  }
  let h = 0;
  const p = m.pedacos;
  saldoPedacos -= p.length / 5;
  for (let i = 0; i < p.length && h < Infinity; i += 5) {
    // Nem caindo até o chão mais baixo da grade este pedaço passaria do maior: não precisa descer.
    if (p[i + 4] + folga - chao.baixo + FOLGA_CHAO <= h) continue;
    h = Math.max(h, quedaAteOChao(chao, p[i], p[i + 1], p[i + 2], p[i + 3], p[i + 4] + folga, dir));
  }
  m.h = h;
  m.dir.copy(dir);
  m.versao = chao.versao;
  return Math.min(teto, h);
}
