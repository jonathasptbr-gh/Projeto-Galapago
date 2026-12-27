import * as THREE from 'three';
import { novoTipo } from './percurso_cena';
import { copiarDaOriginal, ehInstancia } from './sombra_indexada';

/*
 * RECORTE POR INSTÂNCIA — as peças comuns da flora (`recorte_flora`), da
 * grama (`recorte_grama`) e da sombra (`sombra_contorno`): quem escolhe as
 * instâncias e a geometria com as cópias compactas delas. As trocas do
 * quadro, devolvidas no fim do desenho, são só da flora e da grama.
 */

/** Lado do balde (u). */
const BALDE = 4;
/** Malha com menos instâncias que isto: sem baldes (cada instância é testada). */
const MIN_BALDES = 12;

/** Fonte de um atributo de instância da geometria e a cópia compacta. */
interface Compacto {
  fonte: THREE.BufferAttribute;
  versao: number;
  destino: THREE.InstancedBufferAttribute;
}

/**
 * As esferas e os baldes de uma malha. Puro (sem three além dos números):
 * o teste em `tests/recorte_flora.test.ts` monta um sem malha.
 */
export class SelecaoInstancias {
  /** x, y, z, r de cada instância (mundo, já com a folga). */
  esferas = new Float32Array(0);
  n = 0;
  /** Balde de cada instância e, por balde: esfera (x, y, z, r), início e fim em `ordem`. */
  baldeDe = new Uint16Array(0);
  baldes = new Float32Array(0);
  faixas = new Int32Array(0);
  ordem = new Int32Array(0);
  nBaldes = 0;
  /** −1 fora, 1 dentro, 0 cortado pela borda; por instância (só vale nos cortados). */
  estado = new Int8Array(0);
  dentro = new Uint8Array(0);
  /** Seleção (índices em ordem crescente) e quantas. */
  sel = new Int32Array(0);
  k = 0;
  valida = false;

  /** Refaz os baldes depois de preencher `esferas` com `n` instâncias. */
  agrupar(n: number): void {
    this.n = n;
    if (this.baldeDe.length < n) {
      this.baldeDe = new Uint16Array(n);
      this.dentro = new Uint8Array(n);
      this.sel = new Int32Array(n);
      this.ordem = new Int32Array(n);
    }
    const e = this.esferas;
    const chaves = new Map<number, number>();
    let nb = 0;
    if (n < MIN_BALDES) {
      // Um balde por instância: o teste é o da própria esfera.
      for (let i = 0; i < n; i++) this.baldeDe[i] = i;
      nb = n;
    } else {
      for (let i = 0; i < n; i++) {
        const bx = Math.floor(e[i * 4] / BALDE), bz = Math.floor(e[i * 4 + 2] / BALDE);
        const ch = (bx + 32768) * 65536 + (bz + 32768);
        let b = chaves.get(ch);
        if (b === undefined) chaves.set(ch, (b = nb++));
        this.baldeDe[i] = b;
      }
    }
    this.nBaldes = nb;
    if (this.estado.length < nb) {
      this.estado = new Int8Array(nb);
      this.baldes = new Float32Array(nb * 4);
      this.faixas = new Int32Array(nb * 2);
    }
    // Contagem por balde → faixas em `ordem` (ordem crescente dentro do balde).
    const cont = new Int32Array(nb + 1);
    for (let i = 0; i < n; i++) cont[this.baldeDe[i] + 1]++;
    for (let b = 0; b < nb; b++) cont[b + 1] += cont[b];
    for (let b = 0; b < nb; b++) {
      this.faixas[b * 2] = cont[b];
      this.faixas[b * 2 + 1] = cont[b + 1];
    }
    const pos = cont.slice(0, nb);
    for (let i = 0; i < n; i++) this.ordem[pos[this.baldeDe[i]]++] = i;
    // Esfera de cada balde: a caixa das esferas das instâncias, pela diagonal.
    for (let b = 0; b < nb; b++) {
      let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
      for (let j = this.faixas[b * 2]; j < this.faixas[b * 2 + 1]; j++) {
        const o = this.ordem[j] * 4, r = e[o + 3];
        x0 = Math.min(x0, e[o] - r); x1 = Math.max(x1, e[o] + r);
        y0 = Math.min(y0, e[o + 1] - r); y1 = Math.max(y1, e[o + 1] + r);
        z0 = Math.min(z0, e[o + 2] - r); z1 = Math.max(z1, e[o + 2] + r);
      }
      this.baldes[b * 4] = (x0 + x1) / 2;
      this.baldes[b * 4 + 1] = (y0 + y1) / 2;
      this.baldes[b * 4 + 2] = (z0 + z1) / 2;
      this.baldes[b * 4 + 3] = Math.hypot(x1 - x0, y1 - y0, z1 - z0) / 2;
    }
    this.valida = false;
  }

  /**
   * Testa contra os planos (`p`: N × (nx, ny, nz, d), normais para dentro,
   * como o `THREE.Frustum`). Devolve se a seleção mudou (e a refaz).
   */
  testar(p: ArrayLike<number>): boolean {
    let mudou = !this.valida;
    const e = this.esferas, bs = this.baldes;
    for (let b = 0; b < this.nBaldes; b++) {
      const st = classificar(p, bs[b * 4], bs[b * 4 + 1], bs[b * 4 + 2], bs[b * 4 + 3]);
      if (st !== this.estado[b]) {
        this.estado[b] = st;
        mudou = true;
      }
      if (st !== 0) continue;
      for (let j = this.faixas[b * 2]; j < this.faixas[b * 2 + 1]; j++) {
        const i = this.ordem[j], o = i * 4;
        const d = classificar(p, e[o], e[o + 1], e[o + 2], e[o + 3]) >= 0 ? 1 : 0;
        if (d !== this.dentro[i]) {
          this.dentro[i] = d;
          mudou = true;
        }
      }
    }
    if (!mudou) return false;
    let k = 0;
    for (let i = 0; i < this.n; i++) {
      const st = this.estado[this.baldeDe[i]];
      if (st === 1 || (st === 0 && this.dentro[i] === 1)) this.sel[k++] = i;
    }
    this.k = k;
    this.valida = true;
    return true;
  }
}

/** Os planos da vista de uma câmera, refeitos só quando ela muda. */
export class PlanosDaVista {
  /** 6 × nx, ny, nz, d, em mundo, normais para dentro. Em dupla: a cena está em unidades de mundo, até ~10⁵ da origem. */
  readonly planos = new Float64Array(24);
  /** Sobe a cada mudança da vista: o que se testou vale só na geração em que foi testado. */
  geracao = 0;
  private readonly antes = new Float64Array(16).fill(Number.NaN);
  private readonly pv = new THREE.Matrix4();
  private readonly vista = new THREE.Frustum();

  atualizar(camera: THREE.Camera): void {
    const pe = this.pv.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).elements;
    let parada = true;
    for (let i = 0; i < 16; i++) if (pe[i] !== this.antes[i]) { parada = false; break; }
    if (parada) return;
    this.geracao++;
    this.antes.set(pe);
    this.vista.setFromProjectionMatrix(this.pv, camera.coordinateSystem, (camera as { reversedDepth?: boolean }).reversedDepth);
    for (let i = 0; i < 6; i++) {
      const pl = this.vista.planes[i];
      this.planos[i * 4] = pl.normal.x;
      this.planos[i * 4 + 1] = pl.normal.y;
      this.planos[i * 4 + 2] = pl.normal.z;
      this.planos[i * 4 + 3] = pl.constant;
    }
  }
}

/** −1 fora de algum plano, 1 dentro de todos com o raio inteiro, 0 cortada pela borda. */
export function classificar(p: ArrayLike<number>, x: number, y: number, z: number, r: number): number {
  let st = 1;
  for (let i = 0; i < p.length; i += 4) {
    const d = p[i] * x + p[i + 1] * y + p[i + 2] * z + p[i + 3];
    if (d < -r) return -1;
    if (d < r) st = 0;
  }
  return st;
}

/**
 * A geometria de desenho de uma malha cortada: divide os atributos por vértice
 * da geometria da tela e leva cópias compactas dos de instância (matriz, cor e
 * os da geometria), só com as escolhidas, na ordem de antes.
 */
export class GeometriaCortada {
  geo: THREE.BufferGeometry | null = null;
  /** O que a geometria copiou: a da tela, os atributos dela e os da malha. */
  private base: THREE.BufferGeometry | null = null;
  private attrsBase: unknown[] = [];
  private indiceBase: THREE.BufferAttribute | null = null;
  private matriz: unknown = null;
  private cor: unknown = null;
  private compactos: Compacto[] = [];
  /** As cópias ainda não refletem a seleção. */
  private sujo = true;

  constructor(readonly malha: THREE.InstancedMesh) {}

  /** A seleção mudou: o próximo `encher` recopia. */
  marcar(): void {
    this.sujo = true;
  }

  /** A geometria sobre `base` (a da tela neste quadro): refeita se a base ou os atributos mudaram. */
  private conferir(base: THREE.BufferGeometry): void {
    const m = this.malha;
    let igual = this.geo !== null && base === this.base && base.index === this.indiceBase
      && m.instanceMatrix === this.matriz && m.instanceColor === this.cor;
    if (igual) {
      let k = 0;
      for (const nome in base.attributes) {
        if (k >= this.attrsBase.length || this.attrsBase[k] !== base.attributes[nome]) { igual = false; break; }
        k++;
      }
      igual = igual && k === this.attrsBase.length;
    }
    if (igual) {
      copiarDaOriginal(this.geo!, base);
      return;
    }
    this.soltar();
    const g = new THREE.BufferGeometry();
    g.name = `${base.name}|recorte-tela`;
    if (base.index !== null) g.setIndex(base.index);
    this.attrsBase = [];
    const n = m.instanceMatrix.count;
    const compacto = (nome: string, fonte: THREE.BufferAttribute): void => {
      const destino = new THREE.InstancedBufferAttribute(new Float32Array(fonte.array.length), fonte.itemSize);
      destino.setUsage(THREE.DynamicDrawUsage);
      this.compactos.push({ fonte, versao: -1, destino });
      g.setAttribute(nome, destino);
    };
    for (const nome in base.attributes) {
      const a = base.attributes[nome] as THREE.BufferAttribute;
      this.attrsBase.push(a);
      if (ehInstancia(a) && a.count === n && a.array instanceof Float32Array) compacto(nome, a);
      else g.setAttribute(nome, a);
    }
    compacto('instanceMatrix', m.instanceMatrix);
    if (m.instanceColor !== null) compacto('instanceColor', m.instanceColor);
    copiarDaOriginal(g, base);
    this.base = base;
    this.indiceBase = base.index;
    this.matriz = m.instanceMatrix;
    this.cor = m.instanceColor;
    this.geo = g;
    this.sujo = true;
  }

  /** Deixa `geo` pronta sobre `base` com as `k` primeiras de `sel`. Devolve se subiu cópias. */
  encher(base: THREE.BufferGeometry, sel: Int32Array, k: number): boolean {
    this.conferir(base);
    // A fonte dos atributos (fogo, estação) mudou: recopiar.
    for (const c of this.compactos) if (c.fonte.version !== c.versao) this.sujo = true;
    if (!this.sujo) return false;
    for (const c of this.compactos) {
      const t = c.fonte.itemSize;
      const src = c.fonte.array as Float32Array, dst = c.destino.array as Float32Array;
      for (let j = 0; j < k; j++) {
        const i = sel[j] * t, o = j * t;
        for (let q = 0; q < t; q++) dst[o + q] = src[i + q];
      }
      c.versao = c.fonte.version;
      c.destino.clearUpdateRanges();
      if (k > 0) {
        c.destino.addUpdateRange(0, k * t);
        c.destino.needsUpdate = true;
      }
    }
    this.sujo = false;
    return true;
  }

  /** Solta a geometria (só os atributos próprios: os outros são da geometria da tela). */
  soltar(): void {
    const g = this.geo;
    if (g === null) return;
    const proprios = new Set(this.compactos.map((c) => c.destino));
    for (const nome of Object.keys(g.attributes)) {
      if (!proprios.has(g.attributes[nome] as THREE.InstancedBufferAttribute)) g.deleteAttribute(nome);
    }
    g.setIndex(null);
    g.dispose();
    this.geo = null;
    this.base = null;
    this.compactos = [];
    this.sujo = true;
  }
}

/** Trocas deste quadro: malha, geometria de antes, geometria cortada, contagem original, a cortada e se a malha se escondeu. */
const _trocas: { m: THREE.InstancedMesh; antes: THREE.BufferGeometry; geo: THREE.BufferGeometry; n: number; k: number; some: boolean }[] = [];
let _nTrocas = 0;

/**
 * Até o fim do desenho, `m` desenha `geo` com `k` instâncias. Com nenhuma, `m` some da lista da tela (DS52): o three
 * trocaria de programa e subiria os valores dela para não pintar nada.
 */
export function trocarNoQuadro(m: THREE.InstancedMesh, geo: THREE.BufferGeometry, k: number): void {
  const t = _trocas[_nTrocas], some = k === 0 && m.visible;
  if (t === undefined) _trocas.push({ m, antes: m.geometry, geo, n: m.count, k, some });
  else { t.m = m; t.antes = m.geometry; t.geo = geo; t.n = m.count; t.k = k; t.some = some; }
  _nTrocas++;
  m.geometry = geo;
  m.count = k;
  if (some) m.visible = false;
}

/** Devolve a geometria, a contagem e a vista de todas as malhas cortadas (passe de sombra, fim do desenho). */
export function restaurarTrocas(): void {
  for (let i = 0; i < _nTrocas; i++) {
    const t = _trocas[i];
    if (t.m.geometry === t.geo) t.m.geometry = t.antes;
    t.m.count = t.n;
    if (t.some) t.m.visible = true;
    t.some = false;
  }
}
/** Só a contagem cortada de volta (depois do passe de sombra: a lista da tela já guardou a geometria). */
export function reaplicarContagens(): void {
  for (let i = 0; i < _nTrocas; i++) _trocas[i].m.count = _trocas[i].k;
}
export function esquecerTrocas(): void {
  restaurarTrocas();
  for (let i = 0; i < _nTrocas; i++) {
    const t = _trocas[i];
    t.m = null as unknown as THREE.InstancedMesh;
    t.antes = null as unknown as THREE.BufferGeometry;
    t.geo = null as unknown as THREE.BufferGeometry;
  }
  _nTrocas = 0;
}

/**
 * As malhas registradas de um recorte. O laço do quadro as acha pelo ramo delas (`percurso_cena`, por `tipo`): a
 * malha se registra antes de entrar na cena e sai sozinha no `dispose`, que deixa `vivo` falso.
 */
export class RegistroDeRecorte<R extends { vivo: boolean; soltar(): void }> {
  private readonly malhas = new Map<THREE.Object3D, R>();
  readonly tipo = novoTipo((o) => this.malhas.get(o) ?? null);

  get quantas(): number {
    return this.malhas.size;
  }

  registrar(malha: THREE.InstancedMesh, criar: () => R): void {
    if (this.malhas.has(malha)) return;
    this.malhas.set(malha, criar());
    malha.addEventListener('dispose', this.aoDescartar);
  }

  /** O recorte da malha, se ela é deste registro. */
  de(malha: THREE.Object3D): R | undefined {
    return this.malhas.get(malha);
  }

  private readonly aoDescartar = (ev: { target: unknown }): void => {
    const m = ev.target as THREE.InstancedMesh;
    m.removeEventListener('dispose', this.aoDescartar);
    const r = this.malhas.get(m);
    if (r === undefined) return;
    restaurarTrocas();
    r.vivo = false;
    r.soltar();
    this.malhas.delete(m);
  };
}
