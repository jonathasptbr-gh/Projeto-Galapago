import * as THREE from 'three';
import { envolverPasseDeSombra } from './contexto_gl';
import { OTIM } from './otim';
import { cortarGramaNaTela, estadoRecorteGrama } from './recorte_grama';
import {
  GeometriaCortada, RegistroDeRecorte, SelecaoInstancias, classificar, esquecerTrocas, foraDoPercurso,
  reaplicarContagens, restaurarTrocas, trocarNoQuadro,
} from './recorte_instancias';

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
  /** A conta da grama (`recorte_grama`), no mesmo quadro. */
  grama: estadoRecorteGrama,
};

/** O recorte de uma malha: a fonte vista da última vez, a seleção e a geometria cortada. */
class RecorteMalha {
  private readonly cortada: GeometriaCortada;
  readonly sel = new SelecaoInstancias();
  /** Impressão da fonte das esferas: versão da matriz, contagem, esfera da geometria e matriz do mundo. */
  private vMatriz = -1;
  private nFonte = -1;
  private raioGeo = Number.NaN;
  private centroGeo = new THREE.Vector3(Number.NaN, 0, 0);
  private readonly mundo = new Float32Array(16).fill(Number.NaN);
  /** A geração dos planos da vista em que a seleção foi testada. */
  private geracao = -1;

  constructor(readonly malha: THREE.InstancedMesh) {
    this.cortada = new GeometriaCortada(malha);
  }

  get geo(): THREE.BufferGeometry | null {
    return this.cortada.geo;
  }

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
    this.cortada.marcar();
    return true;
  }

  /**
   * Prepara o desenho cortado com os planos `p` da vista. Devolve quantas
   * instâncias vão ao desenho, ou −1 (desenhar todas, sem troca).
   */
  preparar(p: ArrayLike<number>, geracao: number, geoTela: THREE.BufferGeometry): number {
    // A gêmea indexada divide a esfera da original (`copiarDaOriginal`).
    if (!this.conferirFonte(geoTela)) return -1;
    const s = this.sel;
    if (geracao !== this.geracao || !s.valida) {
      this.geracao = geracao;
      estadoRecorteFlora.testadas++;
      if (s.testar(p)) this.cortada.marcar();
    }
    if (s.k === s.n) return -1;
    if (this.cortada.encher(geoTela, s.sel, s.k)) estadoRecorteFlora.subidas++;
    return s.k;
  }

  soltar(): void {
    this.cortada.soltar();
  }
}

const _registro = new RegistroDeRecorte<RecorteMalha>();

/** Registra uma malha de flora (no `montarTipada`); ela sai sozinha no `dispose`. */
export function registrarRecorteFlora(malha: THREE.InstancedMesh): void {
  _registro.registrar(malha, () => new RecorteMalha(malha));
}

const _pv = new THREE.Matrix4();
const _pvAntes = new Float64Array(16).fill(Number.NaN);
/** Sobe a cada mudança da vista: a seleção de uma malha vale só na geração em que foi testada. */
let _geracao = 0;
const _vista = new THREE.Frustum();
/** Em dupla: a cena está em unidades de mundo, até ~10⁵ da origem. */
const _planos = new Float64Array(24);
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
  const lista = _registro.lista;
  for (let j = 0; j < lista.length; j++) {
    const r = lista[j], m = r.malha;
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
    const k = r.preparar(_planos, _geracao, m.geometry);
    if (k < 0 || r.geo === null) {
      desenhadas += m.count;
      continue;
    }
    trocarNoQuadro(m, r.geo, k);
    cortadas++;
    desenhadas += k;
  }
  estadoRecorteFlora.malhas = malhas;
  estadoRecorteFlora.cortadas = cortadas;
  estadoRecorteFlora.instancias = inst;
  estadoRecorteFlora.desenhadas = desenhadas;
  estadoRecorteFlora.registradas = lista.length;
  estadoRecorteFlora.ms = performance.now() - t0;
  cortarGramaNaTela(cena, _planos);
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
  envolverPasseDeSombra(renderer, (passe) => (...args) => {
    restaurarTrocas();
    try {
      passe(...args);
    } finally {
      reaplicarContagens();
    }
  });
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
