import * as THREE from 'three';
import { OTIM } from './otim';

/*
 * RECORTE DA FLORA POR INSTÂNCIA NA TELA (lote 9b, chave `recorteFloraTela`).
 *
 * Cada malha de flora (`flora:*`) é um `InstancedMesh` por chunk e desenhava
 * todas as instâncias do chunk; na mata, 41 % dos triângulos de flora enviados
 * na tela eram de instâncias inteiras fora da vista (lote 9). Aqui, só no passe
 * principal da tela, a malha desenha as instâncias cuja esfera (com a folga de
 * tudo o que o vértice desloca: vento, brisa, pêndulo, passagem, frondes) toca
 * a vista, NA MESMA ORDEM. A sombra continua vendo todas (a sombra de árvore
 * fora da vista cai na tela).
 *
 * Como: o three liga um atributo da GEOMETRIA de nome `instanceMatrix` /
 * `instanceColor` antes do do objeto (`WebGLBindingStates`), e a geometria de
 * cada desenho é a que o percurso guardou na lista. Então, no `onBeforeRender`
 * da cena (depois da gêmea indexada), a malha cortada recebe uma geometria
 * própria (`geo`) que divide os atributos por vértice da geometria da tela
 * (a indexada ou a original) e leva cópias compactas dos atributos de
 * instância (matriz, cor, `aCurva`), e o objeto recebe `count` = escolhidas. O
 * objeto continua com a matriz, a cor e a esfera originais (o programa, a
 * ordem dos opacos e o corte do three não mudam). O passe de sombra devolve a
 * geometria e o `count` na entrada e reaplica só o `count` na saída (a lista
 * da tela já guardou a geometria); o `onAfterRender` da cena devolve tudo.
 *
 * CPU: as instâncias de cada malha ficam em baldes de 4 u (sem reordenar o
 * buffer); por quadro, só os baldes são testados, e as instâncias só nos
 * baldes cortados pela borda da vista. Câmera parada: nada é testado. A cópia
 * e a subida dos buffers só quando a seleção (ou a fonte: fogo, estilo) muda.
 */

/** Lado do balde (u). */
const BALDE = 4;
/** Malha com menos instâncias que isto: sem baldes (cada instância é testada). */
const MIN_BALDES = 12;

/**
 * Raio de recorte de uma instância: `r` é o raio da esfera da geometria já
 * na escala do mundo, `s` a escala da instância no mundo (o deslocamento do
 * vértice feito ANTES da matriz da instância anda `s` vezes).
 * - árvore (tronco, copa): a dobra (B50, `sim/dobra_arvore`: vento forte,
 *   brisa, sopro e as pontas) tem teto `DOBRA_TETO` = 1,2 u no mundo, dentro
 *   de 1,05 × s + 0,6 nas árvores de escala ≥ 0,57 (as menores passam até
 *   ~0,1 u da folga só no topo, na rajada mais forte); o pêndulo das cortinas do salgueiro, teto 0,8 u local
 *   (`PORTE_CORTINA`). A curva da beira já está na esfera da envolta (1,8×) e
 *   a queda da copa T3 recolhe o cartão inteiro num ponto (sem área).
 * - samambaia e sub-bosque: a fronde gira inteira pela base até 0,6 rad (a
 *   corda ≤ 0,6 × a distância ao pivô ≤ 2r), vento (teto 0,16) e passagem (≤ 0,3).
 * - plantas (arbusto, taboa…): vento (teto ≤ 0,36) e passagem (≤ 0,3) no
 *   mundo; rocha, caído, galho, raiz e beira não andam (a mesma folga).
 */
export function raioDeRecorte(tipo: string, r: number, s: number, salgueiro = false): number {
  if (tipo === 'copa' || tipo === 'tronco') return r + (salgueiro ? 1.85 : 1.05) * s + 0.6;
  if (tipo === 'samambaia' || tipo === 'sub_bosque') return r * 2.2 + 0.6;
  return r + 0.8;
}

/** Medição do recorte (último quadro com a câmera principal). */
export const estadoRecorteFlora = {
  /** Malhas de flora visíveis examinadas. */
  malhas: 0,
  /** Malhas que desenharam só uma parte das instâncias. */
  cortadas: 0,
  /** Instâncias das malhas examinadas e as que foram ao desenho. */
  instancias: 0,
  desenhadas: 0,
  /** Malhas que recalcularam a seleção e as que subiram buffers neste quadro. */
  testadas: 0,
  subidas: 0,
  /** Malhas registradas (montadas, na cena ou não) e o tempo do recorte no quadro (ms). */
  registradas: 0,
  ms: 0,
};

/** Fonte de um atributo de instância da geometria e a cópia compacta. */
interface Compacto {
  nome: string;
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
   * Testa contra os planos (`p`: 6 × (nx, ny, nz, d), normais para dentro,
   * como o `THREE.Frustum`). Devolve se a seleção mudou (e a refaz).
   */
  testar(p: Float32Array): boolean {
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

/** −1 fora de algum plano, 1 dentro de todos com o raio inteiro, 0 cortada pela borda. */
function classificar(p: Float32Array, x: number, y: number, z: number, r: number): number {
  let st = 1;
  for (let i = 0; i < 24; i += 4) {
    const d = p[i] * x + p[i + 1] * y + p[i + 2] * z + p[i + 3];
    if (d < -r) return -1;
    if (d < r) st = 0;
  }
  return st;
}

/** O recorte de uma malha: a fonte vista da última vez, a seleção e a geometria cortada. */
class RecorteMalha {
  readonly sel = new SelecaoInstancias();
  /** Impressão da fonte das esferas: versão da matriz, contagem, esfera da geometria e matriz do mundo. */
  private vMatriz = -1;
  private nFonte = -1;
  private raioGeo = Number.NaN;
  private centroGeo = new THREE.Vector3(Number.NaN, 0, 0);
  private readonly mundo = new Float32Array(16).fill(Number.NaN);
  /** A geometria da tela sobre a qual `geo` foi feita e os atributos dela vistos. */
  private base: THREE.BufferGeometry | null = null;
  private attrsBase: unknown[] = [];
  private indiceBase: THREE.BufferAttribute | null = null;
  geo: THREE.BufferGeometry | null = null;
  private compactos: Compacto[] = [];
  /** A seleção copiada nos compactos ainda não reflete a atual. */
  private sujo = true;
  /** A geração dos planos da vista em que a seleção foi testada. */
  private geracao = -1;

  constructor(readonly malha: THREE.InstancedMesh) {}

  /** A fonte das esferas mudou (fogo, estilo, rebase, contagem)? Refaz esferas e baldes. Falso: sem esfera. */
  private conferirFonte(geo: THREE.BufferGeometry): boolean {
    const m = this.malha;
    const bs = geo.boundingSphere;
    if (bs === null) return false;
    const w = m.matrixWorld.elements;
    let igual = m.instanceMatrix.version === this.vMatriz && m.count === this.nFonte
      && bs.radius === this.raioGeo && bs.center.equals(this.centroGeo);
    for (let i = 0; igual && i < 16; i++) igual = w[i] === this.mundo[i];
    if (igual) return true;
    this.vMatriz = m.instanceMatrix.version;
    this.nFonte = m.count;
    this.raioGeo = bs.radius;
    this.centroGeo.copy(bs.center);
    this.mundo.set(w);
    const n = m.count;
    const s = this.sel;
    if (s.esferas.length < n * 4) s.esferas = new Float32Array(n * 4);
    const a = m.instanceMatrix.array as Float32Array;
    const tipo = (m.userData.tipo as string | undefined) ?? '';
    const salgueiro = ((m.userData.malha as string | undefined) ?? m.name.slice(6)).startsWith('Folhas_Salgueiro_');
    const escalaMundo = Math.sqrt(Math.max(
      w[0] * w[0] + w[1] * w[1] + w[2] * w[2],
      w[4] * w[4] + w[5] * w[5] + w[6] * w[6],
      w[8] * w[8] + w[9] * w[9] + w[10] * w[10],
    ));
    const cx = bs.center.x, cy = bs.center.y, cz = bs.center.z;
    for (let i = 0; i < n; i++) {
      const o = i * 16;
      // Centro da esfera da geometria pela matriz da instância e depois pela do mundo.
      const lx = a[o] * cx + a[o + 4] * cy + a[o + 8] * cz + a[o + 12];
      const ly = a[o + 1] * cx + a[o + 5] * cy + a[o + 9] * cz + a[o + 13];
      const lz = a[o + 2] * cx + a[o + 6] * cy + a[o + 10] * cz + a[o + 14];
      const x = w[0] * lx + w[4] * ly + w[8] * lz + w[12];
      const y = w[1] * lx + w[5] * ly + w[9] * lz + w[13];
      const z = w[2] * lx + w[6] * ly + w[10] * lz + w[14];
      const si = escalaMundo * Math.sqrt(Math.max(
        a[o] * a[o] + a[o + 1] * a[o + 1] + a[o + 2] * a[o + 2],
        a[o + 4] * a[o + 4] + a[o + 5] * a[o + 5] + a[o + 6] * a[o + 6],
        a[o + 8] * a[o + 8] + a[o + 9] * a[o + 9] + a[o + 10] * a[o + 10],
      ));
      s.esferas[i * 4] = x;
      s.esferas[i * 4 + 1] = y;
      s.esferas[i * 4 + 2] = z;
      s.esferas[i * 4 + 3] = raioDeRecorte(tipo, bs.radius * si, si, salgueiro);
    }
    s.agrupar(n);
    this.sujo = true;
    return true;
  }

  /** A geometria cortada sobre `base` (a da tela neste quadro): refeita se a base ou os atributos dela mudaram. */
  private conferirGeometria(base: THREE.BufferGeometry): THREE.BufferGeometry {
    let igual = this.geo !== null && base === this.base && base.index === this.indiceBase;
    let k = 0;
    if (igual) {
      for (const nome in base.attributes) {
        if (k >= this.attrsBase.length || this.attrsBase[k] !== base.attributes[nome]) { igual = false; break; }
        k++;
      }
      igual = igual && k === this.attrsBase.length;
    }
    if (igual) {
      const g = this.geo!;
      g.boundingSphere = base.boundingSphere;
      g.boundingBox = base.boundingBox;
      g.drawRange.start = base.drawRange.start;
      g.drawRange.count = base.drawRange.count;
      if (g.groups !== base.groups) g.groups = base.groups;
      return g;
    }
    this.soltarGeometria();
    const m = this.malha;
    const g = new THREE.BufferGeometry();
    g.name = `${base.name}|recorte-tela`;
    if (base.index !== null) g.setIndex(base.index);
    this.attrsBase = [];
    const n = m.instanceMatrix.count;
    const compacto = (nome: string, fonte: THREE.BufferAttribute): void => {
      const destino = new THREE.InstancedBufferAttribute(new Float32Array(fonte.array.length), fonte.itemSize);
      destino.setUsage(THREE.DynamicDrawUsage);
      this.compactos.push({ nome, fonte, versao: -1, destino });
      g.setAttribute(nome, destino);
    };
    for (const nome in base.attributes) {
      const a = base.attributes[nome] as THREE.BufferAttribute;
      this.attrsBase.push(a);
      if ((a as THREE.InstancedBufferAttribute).isInstancedBufferAttribute && a.count === n && a.array instanceof Float32Array) compacto(nome, a);
      else g.setAttribute(nome, a);
    }
    compacto('instanceMatrix', m.instanceMatrix);
    if (m.instanceColor !== null) compacto('instanceColor', m.instanceColor);
    g.boundingSphere = base.boundingSphere;
    g.boundingBox = base.boundingBox;
    g.drawRange.start = base.drawRange.start;
    g.drawRange.count = base.drawRange.count;
    g.groups = base.groups;
    this.base = base;
    this.indiceBase = base.index;
    this.geo = g;
    this.sujo = true;
    return g;
  }

  /**
   * Prepara o desenho cortado com os planos `p` da vista. Devolve a geometria
   * a desenhar e quantas instâncias, ou `null` (desenhar todas, sem troca).
   */
  preparar(p: Float32Array, geracao: number, geoTela: THREE.BufferGeometry): number {
    // A gêmea indexada divide a esfera da original (`copiarDaOriginal`).
    if (!this.conferirFonte(geoTela)) return -1;
    const s = this.sel;
    if (geracao !== this.geracao || !s.valida) {
      this.geracao = geracao;
      estadoRecorteFlora.testadas++;
      if (s.testar(p)) this.sujo = true;
    }
    if (s.k === s.n) return -1;
    this.conferirGeometria(geoTela);
    // A fonte dos atributos (fogo, estação) mudou: recopiar.
    for (const c of this.compactos) if (c.fonte.version !== c.versao) this.sujo = true;
    if (this.sujo) {
      const sel = s.sel, k = s.k;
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
      estadoRecorteFlora.subidas++;
    }
    return s.k;
  }

  /** Solta a geometria cortada (só os atributos próprios: os outros são da geometria da tela). */
  soltarGeometria(): void {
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

/** As malhas registradas (lista, para o laço do quadro não alocar) e o lugar de cada uma nela. */
const _recortes: RecorteMalha[] = [];
const _lugar = new Map<THREE.InstancedMesh, number>();
/** Trocas deste quadro: malha, geometria de antes, geometria cortada, contagem original e a cortada. */
const _trocas: { m: THREE.InstancedMesh; antes: THREE.BufferGeometry; geo: THREE.BufferGeometry; n: number; k: number }[] = [];
let _nTrocas = 0;

/** Registra uma malha de flora (no `montarTipada`); ela sai sozinha no `dispose`. */
export function registrarRecorteFlora(malha: THREE.InstancedMesh): void {
  if (_lugar.has(malha)) return;
  _lugar.set(malha, _recortes.length);
  _recortes.push(new RecorteMalha(malha));
  malha.addEventListener('dispose', aoDescartar);
}
function aoDescartar(ev: { target: unknown }): void {
  const m = ev.target as THREE.InstancedMesh;
  m.removeEventListener('dispose', aoDescartar);
  const i = _lugar.get(m);
  if (i === undefined) return;
  restaurarRecorteFlora();
  _recortes[i].soltarGeometria();
  // Tira da lista trocando pela última.
  const ultima = _recortes.pop()!;
  if (ultima.malha !== m) {
    _recortes[i] = ultima;
    _lugar.set(ultima.malha, i);
  }
  _lugar.delete(m);
}

/** Devolve a geometria e a contagem de todas as malhas cortadas (passe de sombra, fim do desenho). */
export function restaurarRecorteFlora(): void {
  for (let i = 0; i < _nTrocas; i++) {
    const t = _trocas[i];
    if (t.m.geometry === t.geo) t.m.geometry = t.antes;
    t.m.count = t.n;
  }
}
/** Só a contagem cortada de volta (depois do passe de sombra: a lista da tela já guardou a geometria). */
function reaplicarContagens(): void {
  for (let i = 0; i < _nTrocas; i++) _trocas[i].m.count = _trocas[i].k;
}
function esquecerTrocas(): void {
  restaurarRecorteFlora();
  for (let i = 0; i < _nTrocas; i++) {
    const t = _trocas[i];
    t.m = null as unknown as THREE.InstancedMesh;
    t.antes = null as unknown as THREE.BufferGeometry;
    t.geo = null as unknown as THREE.BufferGeometry;
  }
  _nTrocas = 0;
}

/** Algum ancestral escondido, ou a malha fora de `cena`? */
function foraDoPercurso(o: THREE.Object3D, cena: THREE.Object3D): boolean {
  if (!o.visible) return true;
  let p = o.parent;
  for (; p !== null; p = p.parent) {
    if (!p.visible) return true;
    if (p === cena) return false;
  }
  return true;
}

const _pv = new THREE.Matrix4();
const _pvAntes = new Float64Array(16).fill(Number.NaN);
/** Sobe a cada mudança da vista: a seleção de uma malha vale só na geração em que foi testada. */
let _geracao = 0;
const _vista = new THREE.Frustum();
const _planos = new Float32Array(24);
const _esferaMalha = new THREE.Sphere();

/** Corta as malhas de flora de `cena` pela vista de `camera`. */
export function cortarFloraNaTela(cena: THREE.Object3D, camera: THREE.Camera): void {
  esquecerTrocas();
  _pv.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
  const pe = _pv.elements;
  let parada = true;
  for (let i = 0; i < 16; i++) if (pe[i] !== _pvAntes[i]) { parada = false; break; }
  if (!parada) {
    _geracao++;
    for (let i = 0; i < 16; i++) _pvAntes[i] = pe[i];
    _vista.setFromProjectionMatrix(_pv, camera.coordinateSystem, (camera as { reversedDepth?: boolean }).reversedDepth);
    for (let i = 0; i < 6; i++) {
      const pl = _vista.planes[i];
      _planos[i * 4] = pl.normal.x;
      _planos[i * 4 + 1] = pl.normal.y;
      _planos[i * 4 + 2] = pl.normal.z;
      _planos[i * 4 + 3] = pl.constant;
    }
  }
  const t0 = performance.now();
  let malhas = 0, cortadas = 0, inst = 0, desenhadas = 0;
  estadoRecorteFlora.testadas = 0;
  estadoRecorteFlora.subidas = 0;
  for (let j = 0; j < _recortes.length; j++) {
    const r = _recortes[j], m = r.malha;
    // O aquecimento do boot (`frustumCulled` falso) e o que não vai ao percurso: como está.
    if (!m.frustumCulled || m.count === 0 || foraDoPercurso(m, cena)) continue;
    if (Array.isArray(m.material)) continue;
    // A malha inteira fora da vista (o three corta) ou inteira dentro: nada a fazer.
    if (m.boundingSphere === null) continue;
    _esferaMalha.copy(m.boundingSphere).applyMatrix4(m.matrixWorld);
    const c = _esferaMalha.center;
    const st = classificar(_planos, c.x, c.y, c.z, _esferaMalha.radius);
    if (st < 0) continue;
    malhas++;
    inst += m.count;
    // Inteira dentro: todas as instâncias vão (como sem o recorte).
    if (st > 0) { desenhadas += m.count; continue; }
    const antes = m.geometry;
    const k = r.preparar(_planos, _geracao, antes);
    if (k < 0 || r.geo === null) {
      desenhadas += m.count;
      continue;
    }
    let t = _trocas[_nTrocas];
    if (t === undefined) _trocas.push((t = { m, antes, geo: r.geo, n: m.count, k }));
    else { t.m = m; t.antes = antes; t.geo = r.geo; t.n = m.count; t.k = k; }
    _nTrocas++;
    m.geometry = r.geo;
    m.count = k;
    cortadas++;
    desenhadas += k;
  }
  estadoRecorteFlora.malhas = malhas;
  estadoRecorteFlora.cortadas = cortadas;
  estadoRecorteFlora.instancias = inst;
  estadoRecorteFlora.desenhadas = desenhadas;
  estadoRecorteFlora.registradas = _recortes.length;
  estadoRecorteFlora.ms = performance.now() - t0;
}

/**
 * Liga o recorte aos desenhos de `cena` com a câmera principal. Ligar DEPOIS
 * da gêmea indexada da tela (`ligarIndexadaNaTela`) e do recorte de chunks:
 * o `onBeforeRender` daqui roda depois deles e o `onAfterRender` e o passe de
 * sombra, antes (devolvem a geometria cortada antes de a gêmea voltar).
 */
export function ligarRecorteFloraNaTela(
  renderer: THREE.WebGLRenderer,
  cena: THREE.Scene,
  cameraPrincipal: () => THREE.Camera | null,
): void {
  const mapa = renderer.shadowMap;
  const passeSombra = mapa.render;
  mapa.render = (...args: Parameters<THREE.WebGLShadowMap['render']>): void => {
    restaurarRecorteFlora();
    try {
      passeSombra.apply(mapa, args);
    } finally {
      reaplicarContagens();
    }
  };
  const antes = cena.onBeforeRender;
  cena.onBeforeRender = function (this: THREE.Scene, ...args: Parameters<THREE.Object3D['onBeforeRender']>): void {
    esquecerTrocas();
    antes.apply(this, args);
    const camera = args[2];
    if (!OTIM.recorteFloraTela || camera !== cameraPrincipal() || (camera as { isArrayCamera?: boolean }).isArrayCamera) return;
    cortarFloraNaTela(cena, camera);
  };
  const depois = cena.onAfterRender;
  cena.onAfterRender = function (this: THREE.Scene, ...args: Parameters<THREE.Object3D['onAfterRender']>): void {
    esquecerTrocas();
    depois.apply(this, args);
  };
}
