import * as THREE from 'three';
import { MISTURA_DA_SOMBRA } from './sombra_mistura';
import type { CameraVista } from './camera_vista';
import { clamp } from './sim/rng';
import { hipot3 } from './sim/vec';

/*
 * CACHE DO MAPA DE SOMBRA ESTÁTICO + REMENDO DOS DINÂMICOS (L3.5, P1, 2026-12-15).
 *
 * Na mistura de dois mapas (`sombra_mistura`, o jogo de hoje) o relógio diz
 * quando um mapa nasce, e os motivos abaixo só pedem o próximo; sozinhos, eles
 * mandam no caminho de um mapa só.
 *
 * O mapa de sombra do sol (4096²) era redesenhado inteiro em todo quadro. Com
 * o sol quase parado e nada mudando na cena, o desenho sai igual ao do quadro
 * anterior; só o lobo (e o que mais for marcado como dinâmico) se mexe.
 *
 * Aqui ficam o estado do cache, as regras puras (testadas em vitest) e o
 * registro dos produtores. Quem decide e desenha é o envoltório do passe
 * (`sombra_tela.ligarSombraSoDaTela`):
 *
 * - REDESENHO: o mapa inteiro, só com o estático, cortado pela REGIÃO DO
 *   CACHE (o corte da tela com folga, C1); a pose da luz vira a pose do cache.
 *   Depois os dinâmicos entram por cima, como no remendo.
 * - REMENDO: o mapa fica. O retângulo onde os dinâmicos estavam volta ao
 *   estático (cópia de uma reserva de profundidade), o novo é
 *   guardado na reserva e os dinâmicos são desenhados só nele (tesoura, sem
 *   limpar), na pose do cache. A matriz da sombra (receptores e feixes) é a
 *   do cache.
 *
 * O mapa é redesenhado quando (o primeiro motivo que valer conta):
 * - o cache foi invalidado (`invalidarSombra` sem objeto, troca de mapa, de
 *   luz, de chave, pulo noturno) ou um objeto avisado cai na região;
 * - algum uniforme vigiado da profundidade cruzou um limiar (C3, `uQuedaT3`);
 * - o sol está baixo (amanhecer, entardecer) ou andou além da tolerância:
 *   a sombra do topo mais alto da região sobre o chão mais baixo visto andaria
 *   mais que `ATRASO_MAX_PX` (px do buffer; P1);
 * - a vista saiu da região do cache (planos com folga, caixa do mapa) ou o
 *   chão visto desceu abaixo do chão do redesenho (L3.1);
 * - a assinatura da cena na região mudou (comparação exata, abaixo);
 * - os retângulos dos dinâmicos, um por raiz, não cabem na maior reserva ou um deles sai da profundidade da caixa.
 */

/** Folga (u) da região do cache: o corte do redesenho usa raio + MARGEM + esta folga. */
export const FOLGA_CACHE = 2;
/** Atraso tolerado da sombra do sol (px do buffer da cena; escolha do operador). */
export const ATRASO_MAX_PX = 1;
/** Com o sol rápido demais para o cache, a cada tantos quadros ele confere de novo (a altura muda com a vista). */
export const SONDA_SOL = 30;
/**
 * Sol baixo (−dir.y): abaixo disto (~17° de elevação) o mapa é redesenhado em
 * todo quadro (amanhecer, entardecer, sol rasante). Só no caminho de um mapa.
 */
export const SOL_BAIXO = 0.3;
/**
 * Lado da reserva de profundidade do remendo (texels; a cópia só toca o retângulo usado): a de sempre, que o lobo nunca enche,
 * e a maior, que nasce na primeira vez em que algo grande (a árvore que tomba) passa dela.
 */
export const RESERVA = 1024, RESERVA_MAX = 2048;
/** Folga (texels) em volta do retângulo dos dinâmicos. */
export const FOLGA_RETANGULO = 3;
/** Folga (texels) da vista até a borda da caixa do mapa (filtro PCF). */
export const FOLGA_CAIXA_TEXELS = 8;

/** Uma entrada do registro de uniformes da profundidade. */
interface Vigia {
  readonly u: { value: unknown };
  /** Faixa dos limiares (número): só redesenha se a mudança cruzar a faixa. */
  readonly faixa: readonly [number, number] | null;
}

const vigias: Vigia[] = [];

/**
 * Registra um uniforme que entra num material de profundidade (a sombra muda
 * quando ele muda). Com `faixa`, o uniforme é comparado a limiares que ficam
 * dentro dela (C3: `uQuedaT3` contra `mix(aT3.w, hash, 0,25)`): só uma
 * mudança que pode cruzar um limiar redesenha. Sem faixa, qualquer mudança.
 */
export function vigiarNaSombra(u: { value: unknown }, faixa?: readonly [number, number]): void {
  if (vigias.some((v) => v.u === u)) return;
  vigias.push({ u, faixa: faixa ?? null });
}

/**
 * C3: a sombra pode mudar entre o valor do redesenho e o de agora? Conservador:
 * a faixa [min − 1e-4, max + 1e-4] tocando a faixa dos limiares redesenha (o
 * hash `sin` da GPU não se reproduz no JS: o limiar de cada instância é
 * desconhecido dentro da faixa). Valor igual nunca redesenha.
 */
export function limiarCruzado(anterior: number, atual: number, faixa: readonly [number, number] | null): boolean {
  if (anterior === atual) return false;
  if (!Number.isFinite(anterior) || !Number.isFinite(atual) || faixa === null) return true;
  const lo = Math.min(anterior, atual) - 1e-4;
  const hi = Math.max(anterior, atual) + 1e-4;
  return hi >= faixa[0] && lo <= faixa[1];
}

/** Valores dos uniformes vigiados no último redesenho. */
const valoresVigiados: unknown[] = [];

/** Guarda os valores de agora (no redesenho). */
export function guardarVigiados(): void {
  valoresVigiados.length = vigias.length;
  for (let i = 0; i < vigias.length; i++) valoresVigiados[i] = vigias[i].u.value;
}

function mudaramDesde(valores: readonly unknown[]): boolean {
  if (valores.length !== vigias.length) return true;
  for (let i = 0; i < vigias.length; i++) {
    const v = vigias[i];
    const antes = valores[i];
    const agora = v.u.value;
    if (typeof antes === 'number' && typeof agora === 'number') {
      if (limiarCruzado(antes, agora, v.faixa)) return true;
    } else if (antes !== agora) return true;
  }
  return false;
}

/** Algum uniforme vigiado mudou o bastante para mudar a sombra desde o redesenho? */
export function vigiadosMudaram(): boolean {
  return mudaramDesde(valoresVigiados);
}

const valoresDoQuadro: unknown[] = [];
/**
 * Mudou desde o quadro anterior (e guarda os de agora)? Um uniforme andando
 * (a queda das folhas no outono) redesenharia todo quadro: o caminho de antes
 * sai mais barato que o redesenho do cache.
 */
export function vigiadosAndaram(): boolean {
  const r = mudaramDesde(valoresDoQuadro);
  valoresDoQuadro.length = vigias.length;
  for (let i = 0; i < vigias.length; i++) valoresDoQuadro[i] = vigias[i].u.value;
  return r;
}

/** Pedidos de redesenho dos produtores, para o próximo passe. */
export const pedidosSombra = {
  /** Redesenho incondicional pedido (motivo). */
  tudo: '' as string,
  /** Objetos que entraram, saíram ou mudaram: redesenham se caírem na região do cache (C4). */
  objetos: [] as THREE.Object3D[],
};

/**
 * Avisa o cache da sombra que algo que projeta sombra mudou. Sem `objeto`, o
 * próximo passe redesenha o mapa. Com `objeto` (um chunk montado ou tirado,
 * uma copa vestida), só redesenha se alguma malha dele cair na região do
 * cache (C4): um chunk montado longe não invalida. A assinatura da cena é a
 * rede por baixo disto.
 */
export function invalidarSombra(motivo: string, objeto?: THREE.Object3D): void {
  if (objeto === undefined) {
    if (pedidosSombra.tudo === '') pedidosSombra.tudo = motivo;
    return;
  }
  if (pedidosSombra.objetos.length < 256) pedidosSombra.objetos.push(objeto);
  else if (pedidosSombra.tudo === '') pedidosSombra.tudo = motivo;
}

let sempreRefeita: (() => boolean) | null = null;
/** C11: o acelerador do tempo (o sol a 250°/s) redesenha todo quadro, como antes. */
export function definirSombraSempreRefeita(f: (() => boolean) | null): void {
  sempreRefeita = f;
}
export function sombraSempreRefeita(): boolean {
  return sempreRefeita !== null && sempreRefeita();
}

/** Contadores para a captura e o registro (`__GALAPAGO__.cacheSombra`). */
export const estadoCacheSombra = {
  /** Passes de sombra vistos (com o sol desenhando). */
  quadros: 0,
  redesenhos: 0,
  remendos: 0,
  /** Mistura: quanto o mapa de antes pesa neste quadro, e quantos mapas entraram de uma vez. */
  get pesoAntes(): number { return MISTURA_DA_SOMBRA.uPesoAntes.value[0]; },
  secos: 0,
  /** Passes pelo caminho de antes (chave desligada, acelerador, câmera que não dá). */
  inteiros: 0,
  /** Quantas vezes cada motivo redesenhou. */
  motivos: {} as Record<string, number>,
  /** O que o último passe fez: 'redesenho', 'remendo', 'inteiro' ou 'pulo'. */
  ultimo: '',
  ultimoMotivo: '',
  /** Atraso estimado da sombra do sol no último remendo (px do buffer) e o maior visto. */
  atrasoPx: 0,
  atrasoMaxPx: 0,
  /** A altura (u) e os px por u da última conta do atraso. */
  hSol: 0,
  pxPorU: 0,
  /** Quanto o passo do sol de um quadro anda a sombra (px) e quantos passes o foco andando ou o sol rápido mandaram ao caminho de antes. */
  passoSolPx: 0,
  rapidos: 0,
  /** Remendos seguidos desde o último redesenho. */
  seguidos: 0,
  /** Dinâmicos no último passe e o retângulo que junta os deles (texels). */
  dinamicos: 0,
  retangulo: [0, 0, 0, 0] as [number, number, number, number],
  /** Texels copiados (reserva) no último passe. */
  copiados: 0,
  /** L5: o retângulo da tesoura do último passe desenhado (`null`: o mapa inteiro). */
  tesoura: null as [number, number, number, number] | null,
  /**
   * Lote 12: folga (u) entre a região que a vista lê (com as margens do filtro)
   * e a borda da caixa da sombra no último passe com tesoura, e a menor desde
   * o boot. Negativa: a vista leria fora do mapa (sombra cortada no canto).
   */
  folgaCaixa: Number.NaN,
  folgaCaixaMin: Infinity,
  /** Lote 12: a faixa de altura (u, relativa ao foco) da região lida no último passe e os extremos desde o boot. */
  faixaY: [Number.NaN, Number.NaN] as [number, number],
  faixaYMax: [Infinity, -Infinity] as [number, number],
  /** ms de JS da conferência no último remendo. */
  msConferir: 0,
  /** AC2: o mapa guardado está preso ao mundo; faixas desenhadas, texels delas e a região desenhada (`[x0, y0, x1, y1]`). */
  mundo: false,
  faixas: 0,
  texelsFaixas: 0,
  regiao: null as [number, number, number, number] | null,
};

export function contarMotivo(motivo: string): void {
  estadoCacheSombra.motivos[motivo] = (estadoCacheSombra.motivos[motivo] ?? 0) + 1;
  estadoCacheSombra.ultimoMotivo = motivo;
}

/**
 * Quanto a sombra de um ponto `h` acima do chão anda (u, no chão) quando a
 * direção da luz vai de `d0` para `d1` (unitárias, no sentido em que a luz
 * viaja, `y` < 0 de dia): h·|d0.xz/(−d0.y) − d1.xz/(−d1.y)|. Infinito com o
 * sol no horizonte ou abaixo.
 */
export function andarDaSombra(d0: THREE.Vector3, d1: THREE.Vector3, h: number): number {
  if (!(-d0.y > 1e-6 && -d1.y > 1e-6)) return Infinity;
  const ax = d0.x / -d0.y - d1.x / -d1.y;
  const az = d0.z / -d0.y - d1.z / -d1.y;
  return Math.max(0, h) * Math.hypot(ax, az);
}

/**
 * Altura (u) que conta para o atraso da sombra de um objeto: do topo dele ao
 * chão mais baixo onde a sombra pode cair. A pegada xz da `caixa` de mundo do
 * objeto varrida no sentido da luz `dir` até `yRef` (o chão mais baixo que a
 * vista enxerga) toca algumas caixas de chão (`[x0, z0, x1, z1, y0, y1]` em
 * sequência); o chão é o menor y0 delas, nunca abaixo de `yRef` (sem caixa
 * tocada, `yRef`). `topo` é o topo a usar (a caixa com folga, limitada pela esfera).
 */
export function alturaSobreOChao(
  caixa: THREE.Box3,
  topo: number,
  dir: THREE.Vector3,
  yRef: number,
  chao: ArrayLike<number> | null,
): number {
  if (!Number.isFinite(yRef)) return Number.NaN;
  if (!(topo > yRef)) return 0;
  if (!chao || chao.length < 6 || !(-dir.y > 1e-6)) return topo - yRef;
  const t = (topo - yRef) / -dir.y;
  const dx = dir.x * t, dz = dir.z * t;
  const x0 = caixa.min.x + Math.min(0, dx) - 1, x1 = caixa.max.x + Math.max(0, dx) + 1;
  const z0 = caixa.min.z + Math.min(0, dz) - 1, z1 = caixa.max.z + Math.max(0, dz) + 1;
  let y = Infinity;
  for (let i = 0; i + 5 < chao.length; i += 6) {
    if (chao[i] > x1 || chao[i + 2] < x0 || chao[i + 1] > z1 || chao[i + 3] < z0) continue;
    if (chao[i + 4] < y) y = chao[i + 4];
  }
  return topo - (Number.isFinite(y) ? Math.max(y, yRef) : yRef);
}

/**
 * Pixels do buffer por unidade de mundo de uma câmera ortográfica desenhando
 * num alvo `w × h` (o maior dos dois eixos: vale para qualquer direção).
 * Na CÂMERA PRÓXIMA, a do chão mais perto da câmera, a maior da tela; `NaN` nas outras.
 */
export function pxPorUnidade(camera: THREE.Camera, w: number, h: number): number {
  const p = camera.projectionMatrix.elements;
  const px = Math.max(Math.abs(p[0]) * w, Math.abs(p[5]) * h) / 2;
  if ((camera as THREE.OrthographicCamera).isOrthographicCamera) return px;
  const perto = (camera as CameraVista).chaoPerto;
  return perto > 0 ? px / perto : Number.NaN;
}

/**
 * Vértices do pedaço da vista que pode ler a sombra: a caixa da câmera
 * (`cantos`: 4 de perto, depois os 4 de longe, x y z em sequência, o canto k
 * de perto e o de longe no mesmo raio) entre `yBaixo` e `yAlto`. O lado de
 * perto é empurrado para trás (para a câmera) até ficar todo acima de `yAlto`:
 * os feixes marcham para a câmera e o corte não usa o plano de perto. Com
 * `converge` (perspectiva) não: a vista acaba na câmera, e recuar cruzaria os raios. Grava
 * em `saida` (x y z em sequência) e devolve quantos vértices, ou −1 quando a
 * vista não desce (câmera sem inclinação): sem região limitada.
 */
export function verticesDaVista(
  cantos: ArrayLike<number>,
  yBaixo: number,
  yAlto: number,
  saida: number[],
  converge = false,
): number {
  saida.length = 0;
  // Caixa com o perto recuado: a mesma direção nos 4 raios (ortográfica).
  let s = 0;
  for (let k = 0; k < 4; k++) {
    const py = cantos[k * 3 + 1], ly = cantos[12 + k * 3 + 1];
    if (!(py - ly > 1e-6)) return -1;
    s = Math.max(s, (yAlto - py) / (py - ly));
  }
  if (converge) s = 0;
  const c = _caixa;
  for (let k = 0; k < 4; k++) {
    for (let e = 0; e < 3; e++) {
      const p = cantos[k * 3 + e], l = cantos[12 + k * 3 + e];
      c[k * 3 + e] = p + (p - l) * s;
      c[12 + k * 3 + e] = l;
    }
  }
  const dentro = (i: number): boolean => c[i * 3 + 1] >= yBaixo && c[i * 3 + 1] <= yAlto;
  for (let i = 0; i < 8; i++) if (dentro(i)) saida.push(c[i * 3], c[i * 3 + 1], c[i * 3 + 2]);
  for (let a = 0; a < ARESTAS.length; a += 2) {
    const i = ARESTAS[a], j = ARESTAS[a + 1];
    const yi = c[i * 3 + 1], yj = c[j * 3 + 1];
    for (const y of [yBaixo, yAlto]) {
      if (!Number.isFinite(y)) continue;
      if ((yi - y) * (yj - y) >= 0 || yi === yj) continue;
      const t = (y - yi) / (yj - yi);
      saida.push(c[i * 3] + (c[j * 3] - c[i * 3]) * t, y, c[i * 3 + 2] + (c[j * 3 + 2] - c[i * 3 + 2]) * t);
    }
  }
  return saida.length / 3;
}
const _caixa = new Float64Array(24);
/** As 12 arestas da caixa (índices de canto: 0–3 perto, 4–7 longe; bit 0 = x, bit 1 = y). */
const ARESTAS = [0, 1, 1, 3, 3, 2, 2, 0, 4, 5, 5, 7, 7, 6, 6, 4, 0, 4, 1, 5, 2, 6, 3, 7];

/**
 * ASSINATURA POR COMPARAÇÃO EXATA. Cada passe escreve, na mesma ordem, as
 * referências e os números do que projeta sombra na região do cache; a
 * escrita compara com o que estava e marca a diferença. Nada de soma nem de
 * hash: duas listas iguais entrada a entrada.
 */
export class Assinatura {
  private readonly refs: unknown[] = [];
  /** DS23: em vetor tipado e com as contas no lugar: número com vírgula que passa por função vira lixo a cada quadro. */
  private nums = new Float64Array(4096);
  private nNums = 0;
  private readonly lote = new Float64Array(32);
  private ir = 0;
  private inum = 0;
  /** Alguma entrada diferiu desde o `comecar`. */
  mudou = false;

  comecar(): void {
    this.ir = 0;
    this.inum = 0;
    this.mudou = false;
  }

  ref(x: unknown): void {
    const i = this.ir++;
    if (i < this.refs.length && this.refs[i] === x) return;
    this.mudou = true;
    this.refs[i] = x;
  }

  num(x: number): void {
    this.lote[0] = x;
    this.numeros(this.lote, 1);
  }

  /** Os `n` primeiros números de `v`, na ordem. */
  private numeros(v: ArrayLike<number>, n: number): void {
    const i0 = this.inum, fim = (this.inum = i0 + n);
    if (fim > this.nums.length) {
      const maior = new Float64Array(Math.max(fim, this.nums.length * 2));
      maior.set(this.nums);
      this.nums = maior;
    }
    const nums = this.nums, tinha = this.nNums;
    for (let k = 0, i = i0; k < n; k++, i++) {
      if (i < tinha && nums[i] === v[k]) continue;
      this.mudou = true;
      nums[i] = v[k];
    }
    if (fim > tinha) this.nNums = fim;
  }

  /** Fecha a escrita: a lista de antes mais longa também é diferença. */
  terminar(): boolean {
    if (this.ir !== this.refs.length || this.inum !== this.nNums) this.mudou = true;
    this.refs.length = this.ir;
    this.nNums = this.inum;
    return this.mudou;
  }

  /** Esquece tudo (o próximo passe difere). */
  limpar(): void {
    this.refs.length = 0;
    this.nNums = 0;
    this.mudou = true;
  }

  /** Tudo o que importa ao passe de sombra de uma malha (ou linha, pontos). */
  malha(m: THREE.Mesh): void {
    this.ref(m);
    const geo = m.geometry;
    this.ref(geo);
    const mat = m.material as THREE.Material | THREE.Material[];
    if (Array.isArray(mat)) {
      this.num(mat.length);
      for (const x of mat) this.material(x);
    } else this.material(mat);
    const prof = m.customDepthMaterial;
    this.ref(prof);
    if (prof) this.num(prof.version);
    this.num(m.layers.mask);
    this.numeros(m.matrixWorld.elements, 16);
    const at = geo.attributes;
    for (const nome in at) {
      const a = at[nome] as THREE.BufferAttribute | THREE.InterleavedBufferAttribute;
      this.ref(a);
      if ((a as THREE.InterleavedBufferAttribute).isInterleavedBufferAttribute) {
        const d = (a as THREE.InterleavedBufferAttribute).data;
        this.ref(d);
        this.num(d.version);
      } else this.num((a as THREE.BufferAttribute).version);
    }
    const idx = geo.index;
    this.ref(idx);
    if (idx) this.num(idx.version);
    const v = this.lote;
    v[0] = geo.drawRange.start;
    v[1] = geo.drawRange.count;
    v[2] = geo.groups.length;
    this.numeros(v, 3);
    const infl = m.morphTargetInfluences;
    if (infl) this.numeros(infl, infl.length);
    const inst = m as unknown as THREE.InstancedMesh;
    if (inst.isInstancedMesh) {
      this.num(inst.count);
      this.ref(inst.instanceMatrix);
      this.num(inst.instanceMatrix.version);
      this.ref(inst.instanceColor);
      if (inst.instanceColor) this.num(inst.instanceColor.version);
      this.ref(inst.morphTexture);
      if (inst.morphTexture) this.num(inst.morphTexture.version);
    }
  }

  private material(m: THREE.Material): void {
    this.ref(m);
    const v = this.lote;
    v[0] = m.version;
    v[1] = m.side;
    v[2] = m.shadowSide ?? -1;
    v[3] = m.alphaTest;
    v[4] = m.visible ? 1 : 0;
    this.numeros(v, 5);
  }
}

/**
 * Raio (u) de cada osso de uma malha com esqueleto, na pose de ligação: todo
 * vértice que o osso move fica a até esta distância da junta dele (−1: não
 * move nenhum). Calculado uma vez por malha; quem usa multiplica pela escala
 * de agora. `null`: malha sem os atributos do esqueleto.
 */
const raiosLigacao = new WeakMap<THREE.SkinnedMesh, Float64Array | null>();
const _v = new THREE.Vector3();
const _m = new THREE.Matrix4();

function raiosDosOssos(malha: THREE.SkinnedMesh): Float64Array | null {
  let r = raiosLigacao.get(malha);
  if (r === undefined) {
    r = null;
    const geo = malha.geometry;
    const pos = geo.attributes.position;
    const indices = geo.attributes.skinIndex;
    const pesos = geo.attributes.skinWeight;
    const inv = malha.skeleton.boneInverses;
    if (pos && indices && pesos) {
      r = new Float64Array(inv.length).fill(-1);
      for (let i = 0; i < pos.count; i++) {
        for (let k = 0; k < 4; k++) {
          if (pesos.getComponent(i, k) <= 0) continue;
          const b = indices.getComponent(i, k);
          if (!inv[b]) continue;
          _v.fromBufferAttribute(pos, i).applyMatrix4(malha.bindMatrix).applyMatrix4(inv[b]);
          r[b] = Math.max(r[b], _v.length());
        }
      }
    }
    raiosLigacao.set(malha, r);
  }
  return r;
}

/**
 * Cota do maior fator de escala da parte 3×3 de uma matriz afim: a escala
 * exata se for rotação × escala uniforme; senão a norma de Frobenius (que
 * nunca fica abaixo do maior valor singular).
 */
export function escalaMaxima(m: THREE.Matrix4): number {
  const e = m.elements;
  const a = hipot3(e[0], e[1], e[2]), b = hipot3(e[4], e[5], e[6]), c = hipot3(e[8], e[9], e[10]);
  const s = Math.max(a, b, c);
  const tol = 1e-6 * s * s;
  const ortogonal =
    Math.abs(e[0] * e[4] + e[1] * e[5] + e[2] * e[6]) <= tol &&
    Math.abs(e[0] * e[8] + e[1] * e[9] + e[2] * e[10]) <= tol &&
    Math.abs(e[4] * e[8] + e[5] * e[9] + e[6] * e[10]) <= tol;
  if (ortogonal && Math.abs(a - b) <= 1e-6 * s && Math.abs(a - c) <= 1e-6 * s) return s;
  return Math.sqrt(a * a + b * b + c * c);
}

/**
 * Caixa de mundo (`caixa`) que contém tudo o que os dinâmicos `raizes` podem
 * desenhar neste quadro: as esferas dos ossos (junta e raio de ligação) e as
 * esferas das malhas rígidas, ou a caixa da instanciada que a mantém em dia. Falso se algo não dá caixa (o remendo não serve).
 */
export function caixaDosDinamicos(raizes: readonly THREE.Object3D[], caixa: THREE.Box3): boolean {
  caixa.makeEmpty();
  let ok = true;
  const esfera = _esferaDin;
  for (const raiz of raizes) {
    raiz.traverseVisible((o) => {
      const m = o as THREE.Mesh;
      if (!ok || !(m.isMesh && m.castShadow)) return;
      const sk = m as THREE.SkinnedMesh;
      if (sk.isSkinnedMesh && sk.skeleton) {
        // Mundo = matrixWorld · bindMatrixInverse · Σ w·osso·inversa·bind·v.
        _m.multiplyMatrices(sk.matrixWorld, sk.bindMatrixInverse);
        const sm = escalaMaxima(_m);
        const ossos = sk.skeleton.bones, raios = raiosDosOssos(sk);
        if (raios === null || ossos.length === 0) {
          ok = false;
          return;
        }
        // O vértice é a média das posições que cada osso lhe dá: cabe na caixa das esferas dos ossos.
        for (let b = 0; b < ossos.length; b++) {
          if (!(raios[b] >= 0)) continue;
          const raio = raios[b] * escalaMaxima(ossos[b].matrixWorld) * sm;
          _v.setFromMatrixPosition(ossos[b].matrixWorld).applyMatrix4(_m);
          _esferaDin.set(_v, raio);
          caixa.union(_esferaDin.getBoundingBox(_caixaOsso));
        }
        return;
      }
      const geo = m.geometry;
      if (geo.morphAttributes.position) {
        ok = false;
        return;
      }
      if (geo.boundingSphere === null) geo.computeBoundingSphere();
      if (!geo.boundingSphere) {
        ok = false;
        return;
      }
      esfera.copy(geo.boundingSphere).applyMatrix4(m.matrixWorld);
      if ((m as unknown as THREE.InstancedMesh).isInstancedMesh) {
        const inst = m as unknown as THREE.InstancedMesh;
        if (inst.boundingBox !== null) {
          caixa.union(_caixaOsso.copy(inst.boundingBox).applyMatrix4(m.matrixWorld));
          return;
        }
        if (inst.boundingSphere === null) inst.computeBoundingSphere();
        esfera.copy(inst.boundingSphere!).applyMatrix4(m.matrixWorld);
      }
      caixa.expandByPoint(_v.copy(esfera.center).addScalar(esfera.radius));
      caixa.expandByPoint(_v.copy(esfera.center).addScalar(-esfera.radius));
    });
  }
  return ok;
}
const _esferaDin = new THREE.Sphere();
const _caixaOsso = new THREE.Box3();

/**
 * Retângulo de texels `[x, y, w, h]` do mapa `largura × altura` que cobre a
 * caixa de mundo `caixa` vista pela câmera da sombra (`vista` = matrixWorldInverse,
 * `proj` = projeção ortográfica), com `folga` texels, cortado em `ate`
 * (`[x0, y0, x1, y1]`; o mapa inteiro): a sombra que cai fora dali ninguém lê. `null` se sai da profundidade.
 */
export function retanguloNoMapa(
  caixa: THREE.Box3,
  vista: THREE.Matrix4,
  proj: THREE.Matrix4,
  largura: number,
  altura: number,
  folga: number,
  saida: [number, number, number, number],
  ate: readonly [number, number, number, number] = [0, 0, largura, altura],
): [number, number, number, number] | null {
  if (caixa.isEmpty()) return null;
  const p = proj.elements;
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  for (let i = 0; i < 8; i++) {
    _v.set(i & 1 ? caixa.max.x : caixa.min.x, i & 2 ? caixa.max.y : caixa.min.y, i & 4 ? caixa.max.z : caixa.min.z)
      .applyMatrix4(vista);
    const nx = p[0] * _v.x + p[4] * _v.y + p[8] * _v.z + p[12];
    const ny = p[1] * _v.x + p[5] * _v.y + p[9] * _v.z + p[13];
    const nz = p[2] * _v.x + p[6] * _v.y + p[10] * _v.z + p[14];
    x0 = Math.min(x0, nx); x1 = Math.max(x1, nx);
    y0 = Math.min(y0, ny); y1 = Math.max(y1, ny);
    z0 = Math.min(z0, nz); z1 = Math.max(z1, nz);
  }
  if (!(z0 > -1 && z1 < 1)) return null;
  const tx0 = clamp(Math.floor(((x0 + 1) / 2) * largura) - folga, ate[0], ate[2]);
  const tx1 = clamp(Math.ceil(((x1 + 1) / 2) * largura) + folga, ate[0], ate[2]);
  const ty0 = clamp(Math.floor(((y0 + 1) / 2) * altura) - folga, ate[1], ate[3]);
  const ty1 = clamp(Math.ceil(((y1 + 1) / 2) * altura) + folga, ate[1], ate[3]);
  saida[0] = tx0;
  saida[1] = ty0;
  saida[2] = tx1 - tx0;
  saida[3] = ty1 - ty0;
  return saida;
}

/** Um pedaço do mapa que se redesenha todo quadro (`[x, y, w, h]`) e o canto dele na reserva. */
export type Remendo = [x: number, y: number, w: number, h: number, rx: number, ry: number];
const cruzam = (a: Remendo, b: Remendo): boolean => a[0] < b[0] + b[2] && b[0] < a[0] + a[2] && a[1] < b[1] + b[3] && b[1] < a[1] + a[3];

/**
 * Põe os remendos na reserva, sem um sobre o outro (em `rx`, `ry`), e devolve o lado dela: `RESERVA` ou `RESERVA_MAX`; 0, não
 * cabem. Os que se cruzam viram um, se isso não copia mais e cabe; o que não tem texel sai da lista.
 */
export function repartirReserva(lista: Remendo[]): number {
  for (let i = lista.length - 1; i >= 0; i--) if (!(lista[i][2] > 0 && lista[i][3] > 0)) lista.splice(i, 1);
  for (let i = 0; i < lista.length; i++) for (let j = lista.length - 1; j > i; j--) {
    const a = lista[i], b = lista[j];
    if (!cruzam(a, b)) continue;
    const x = Math.min(a[0], b[0]), y = Math.min(a[1], b[1]), w = Math.max(a[0] + a[2], b[0] + b[2]) - x, h = Math.max(a[1] + a[3], b[1] + b[3]) - y;
    if (w > RESERVA_MAX || h > RESERVA_MAX || w * h > a[2] * a[3] + b[2] * b[3]) continue;
    a[0] = x; a[1] = y; a[2] = w; a[3] = h;
    lista.splice(j, 1);
    // O que cresceu pode cruzar um que já passou.
    j = lista.length;
  }
  // Em prateleiras, do mais alto ao mais baixo.
  lista.sort((a, b) => b[3] - a[3]);
  for (const lado of [RESERVA, RESERVA_MAX]) {
    let x = 0, y = 0, alto = 0, cabe = true;
    for (const r of lista) {
      if (x + r[2] > lado) { x = 0; y += alto; alto = 0; }
      if (r[2] > lado || y + r[3] > lado) { cabe = false; break; }
      r[4] = x; r[5] = y;
      x += r[2];
      alto = Math.max(alto, r[3]);
    }
    if (cabe) return lado;
  }
  return 0;
}

/**
 * L5 (tesoura da sombra, chave `tesouraSombra`): o retângulo do mapa
 * (texels, `[x, y, w, h]`, origem embaixo como o `gl.scissor`) que cobre os
 * `n` pontos de `verts` (mundo, x y z em sequência) na base da luz (`pLuz`,
 * `ex`, `ey`: a do `lookAt` da câmera da sombra) e na projeção ortográfica
 * `p` (`elements`), com `mx`/`my` de folga em NDC e `folga` texels em volta.
 * Recortado ao mapa; `null` se não sobra nada. `extremos`: os da
 * `retanguloDosPontos`.
 */
export function tesouraDosPontos(
  verts: ArrayLike<number>,
  n: number,
  pLuz: THREE.Vector3,
  ex: THREE.Vector3,
  ey: THREE.Vector3,
  p: ArrayLike<number>,
  largura: number,
  altura: number,
  mx: number,
  my: number,
  folga: number,
  saida: [number, number, number, number],
  extremos?: number[],
): [number, number, number, number] | null {
  const r = retanguloDosPontos(verts, n, pLuz, ex, ey, p, largura, altura, mx, my, folga, _semCorte, extremos);
  if (r === null) return null;
  const tx0 = Math.max(0, r[0]), ty0 = Math.max(0, r[1]);
  const tx1 = Math.min(largura, r[2]), ty1 = Math.min(altura, r[3]);
  if (!(tx1 > tx0 && ty1 > ty0)) return null;
  saida[0] = tx0;
  saida[1] = ty0;
  saida[2] = tx1 - tx0;
  saida[3] = ty1 - ty0;
  return saida;
}

/*
 * SOMBRA PRESA AO MUNDO (AC2, `OTIM.sombraPresaAoMundo`).
 *
 * O mapa guardado fica na pose do redesenho (presa ao mundo); o foco andando
 * não o derruba. O redesenho desenha a região que a vista lê com uma folga em
 * volta (`FOLGA_MUNDO_U`); a cada quadro a região que o passe de antes
 * desenharia (a lida, cortada pela caixa onde ela iria agora) é levada
 * à pose do mapa e tem de caber na REGIÃO DESENHADA. Quando ela chega a menos
 * da metade da folga da borda, só a faixa que entra é desenhada (tesoura,
 * limpando só ali), e a região cresce até o retângulo que cobre as duas.
 * Retângulos aqui: `[x0, y0, x1, y1]` em texels do mapa, inteiros, x1/y1 fora.
 */

/** Folga (u) em volta da região lida que o redesenho e as faixas desenham. */
export const FOLGA_MUNDO_U = 2;
/** Faixa maior que esta parte da região nova: o redesenho sai mais barato. */
export const FAIXA_MAX_PARTE = 0.6;

export type Ret = [number, number, number, number];
/** O retângulo da `tesouraDosPontos` antes do corte no mapa. */
const _semCorte: Ret = [0, 0, 0, 0];

/**
 * Retângulo de texels (sem cortar no mapa) que cobre os `n` pontos de `verts`
 * (mundo, x y z em sequência) na base da câmera da sombra (`pLuz`, `ex`, `ey`)
 * e na projeção ortográfica `p` (`elements`), com `mx`/`my` de folga em NDC e
 * `folga` texels. `extremos` recebe a região com as margens em coordenadas da
 * caixa (±1 = a borda): `[x0, x1, y0, y1]`.
 */
export function retanguloDosPontos(
  verts: ArrayLike<number>,
  n: number,
  pLuz: THREE.Vector3,
  ex: THREE.Vector3,
  ey: THREE.Vector3,
  p: ArrayLike<number>,
  largura: number,
  altura: number,
  mx: number,
  my: number,
  folga: number,
  saida: Ret,
  extremos?: number[],
): Ret | null {
  if (n <= 0) return null;
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (let i = 0; i < n; i++) {
    const x = verts[i * 3] - pLuz.x, y = verts[i * 3 + 1] - pLuz.y, z = verts[i * 3 + 2] - pLuz.z;
    const nx = p[0] * (x * ex.x + y * ex.y + z * ex.z) + p[12];
    const ny = p[5] * (x * ey.x + y * ey.y + z * ey.z) + p[13];
    if (nx < x0) x0 = nx;
    if (nx > x1) x1 = nx;
    if (ny < y0) y0 = ny;
    if (ny > y1) y1 = ny;
  }
  if (!(Number.isFinite(x0) && Number.isFinite(x1) && Number.isFinite(y0) && Number.isFinite(y1))) return null;
  if (extremos) {
    extremos[0] = x0 - mx;
    extremos[1] = x1 + mx;
    extremos[2] = y0 - my;
    extremos[3] = y1 + my;
  }
  saida[0] = Math.floor(((x0 - mx + 1) / 2) * largura) - folga;
  saida[1] = Math.floor(((y0 - my + 1) / 2) * altura) - folga;
  saida[2] = Math.ceil(((x1 + mx + 1) / 2) * largura) + folga;
  saida[3] = Math.ceil(((y1 + my + 1) / 2) * altura) + folga;
  return saida;
}

/** `a ∩ b` em `saida` (pode ser `a`); `null` se vazio. */
export function intersecao(a: Readonly<Ret>, b: Readonly<Ret>, saida: Ret): Ret | null {
  const x0 = Math.max(a[0], b[0]), y0 = Math.max(a[1], b[1]);
  const x1 = Math.min(a[2], b[2]), y1 = Math.min(a[3], b[3]);
  if (!(x1 > x0 && y1 > y0)) return null;
  saida[0] = x0;
  saida[1] = y0;
  saida[2] = x1;
  saida[3] = y1;
  return saida;
}

/** `a` fica inteiro dentro de `b`? */
export function contido(a: Readonly<Ret>, b: Readonly<Ret>): boolean {
  return a[0] >= b[0] && a[1] >= b[1] && a[2] <= b[2] && a[3] <= b[3];
}

export function area(r: Readonly<Ret>): number {
  return Math.max(0, r[2] - r[0]) * Math.max(0, r[3] - r[1]);
}

/**
 * As faixas que levam a região desenhada `v` ao retângulo `u` que cobre `v` e
 * `n`: embaixo e em cima na largura toda de `u`, à esquerda e à direita na
 * altura de `v`. Juntas cobrem `u − v` sem se sobrepor. Grava `u` em
 * `cobre` e as faixas (4 números cada) em `faixas`; devolve a área delas.
 */
export function faixasNovas(v: Readonly<Ret>, n: Readonly<Ret>, cobre: Ret, faixas: number[]): number {
  faixas.length = 0;
  cobre[0] = Math.min(v[0], n[0]);
  cobre[1] = Math.min(v[1], n[1]);
  cobre[2] = Math.max(v[2], n[2]);
  cobre[3] = Math.max(v[3], n[3]);
  let soma = 0;
  const juntar = (x0: number, y0: number, x1: number, y1: number): void => {
    if (!(x1 > x0 && y1 > y0)) return;
    faixas.push(x0, y0, x1, y1);
    soma += (x1 - x0) * (y1 - y0);
  };
  juntar(cobre[0], cobre[1], cobre[2], v[1]);
  juntar(cobre[0], v[3], cobre[2], cobre[3]);
  juntar(cobre[0], v[1], v[0], v[3]);
  juntar(v[2], v[1], cobre[2], v[3]);
  return soma;
}
