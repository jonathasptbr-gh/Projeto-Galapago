import * as THREE from 'three';
import { envolverPasseDeSombra } from './contexto_gl';

/**
 * RECORTE HIERÁRQUICO POR CHUNK, SÓ PARA A CÂMERA PRINCIPAL (L3.2, 2026-12-15).
 *
 * A cada desenho o three percorre a cena e testa malha por malha contra a
 * vista (`projectObject`: ~1 350 objetos nos 25 chunks da janela, a maioria
 * fora da tela). Aqui, antes desse percurso, cada chunk é testado UMA vez por
 * uma caixa que contém tudo o que o three testaria dentro dele: se a caixa
 * fica fora da vista, o chunk sai do percurso deste desenho (`visible =
 * false`) e o three não visita nenhum filho.
 *
 * É o MESMO conjunto de desenhos: a caixa do chunk é a união dos volumes que o
 * próprio three testa por objeto — a esfera de `Frustum.intersectsObject`
 * (com a matriz de mundo do objeto) ou, na grama, a caixa do
 * `intersectsFrustum` próprio (`definirVolumeDeRecorte`) —, com folga. O
 * teste da vista é plano a plano nos dois casos, e um volume dentro de outro
 * que falha um plano também falha. Então todo objeto que passaria faz o chunk
 * passar.
 *
 * A SOMBRA NÃO VÊ ESTE RECORTE (C1): no `render` do three o percurso da
 * câmera (`projectObject`) vem antes do passe de sombra, e os chunks
 * escondidos voltam a `visible = true` na ENTRADA do passe de sombra
 * (`shadowMap.render`, envolvido aqui por fora do corte de `sombra_tela`). O
 * passe de sombra, o corte dele e qualquer cache de sombra veem a cena
 * inteira, como antes. Na ordem inversa (outra versão do three), o chunk
 * voltaria antes do percurso: perde-se o ganho, não a imagem.
 *
 * A caixa do chunk é guardada e conferida a cada quadro em que corta (a
 * esfera ou caixa de cada objeto, a matriz de mundo se ele não está congelado, o `frustumCulled`, o
 * `intersectsFrustum`, a visibilidade dos ramos escondidos), e refeita quando
 * algo muda ou quando um filho entra ou sai (eventos do three em todo o
 * ramo). Fica fora (o chunk inteiro não é cortado): luz, LOD, sprite, linha,
 * pontos, malha com esqueleto ou `frustumCulled = false`, `intersectsFrustum`
 * próprio sem volume declarado, e malha visível ainda sem esfera (o three a
 * calcularia no teste dela).
 */

/** O volume que um `intersectsFrustum` próprio testa: `caixa()` (local) levada ao mundo pela matriz de `dono`. */
export interface VolumeDeRecorte {
  caixa(): THREE.Box3;
  readonly dono: THREE.Object3D;
}

const volumes = new WeakMap<THREE.Object3D, VolumeDeRecorte>();

/**
 * Declara o volume que o `intersectsFrustum` próprio de `objeto` testa (a
 * caixa local, no espaço de `volume.dono`). Sem isso, o chunk com o objeto
 * não é cortado.
 */
export function definirVolumeDeRecorte(objeto: THREE.Object3D, volume: VolumeDeRecorte): void {
  volumes.set(objeto, volume);
}

const _vista = new THREE.Box3();

/** A malha some fora da tela pela `caixa` (local), e não pela esfera, que num pedaço de chão passa metros da beira dele. */
export function recortarPelaCaixa(malha: THREE.Mesh, caixa: THREE.Box3): void {
  malha.intersectsFrustum = function (this: THREE.Mesh, f: THREE.Frustum): boolean {
    return f.intersectsBox(_vista.copy(caixa).applyMatrix4(this.matrixWorld));
  };
  definirVolumeDeRecorte(malha, { caixa: () => caixa, dono: malha });
}

/** O volume declarado de `objeto` (a gêmea de pré-passe da grama usa o da malha). */
export function volumeDeRecorte(objeto: THREE.Object3D): VolumeDeRecorte | undefined {
  return volumes.get(objeto);
}

/** Folga da caixa do chunk (u): cobre o arredondamento entre a esfera e a caixa (coordenadas até ~10⁵). */
const FOLGA = 0.01;

const ESFERA = 0;
const CAIXA = 1;
/** Malha visível sem esfera ainda (o three a calcula no primeiro teste). */
const PENDENTE = 2;
/** Ramo invisível: o three não entra nele; vira obsoleto se ficar visível. */
const PORTA = 3;
/** Números guardados por entrada: matriz de mundo (16) + esfera (4) ou caixa (6). */
const PASSO = 22;

interface CacheChunk {
  sujo: boolean;
  /** Sem luz, LOD etc. (ver acima): o chunk pode sair inteiro. */
  cortavel: boolean;
  readonly caixa: THREE.Box3;
  readonly objetos: THREE.Object3D[];
  readonly tipos: number[];
  /** Esfera (`ESFERA`) ou volume (`CAIXA`) usados na conta. */
  readonly refs: unknown[];
  /** O `intersectsFrustum` de cada objeto quando a caixa foi feita. */
  readonly testes: unknown[];
  /** A matriz de mundo da entrada não muda mais (`parado`): não se confere. */
  readonly parados: boolean[];
  numeros: Float64Array;
  /** Objetos visitados (o que o three deixa de percorrer quando o chunk sai). */
  total: number;
  readonly ouvidos: THREE.Object3D[];
  readonly marcar: () => void;
}

const caches = new WeakMap<THREE.Object3D, CacheChunk>();

/** O que o recorte fez (captura e `__GALAPAGO__.recorteChunks`). */
export const estadoRecorte = {
  /** Desenhos da câmera principal com o recorte ligado. */
  quadros: 0,
  /** Chunks fora do percurso no último desenho. */
  cortados: 0,
  /** Objetos que o three não percorreu no último desenho. */
  pulados: 0,
  /** Caixas de chunk refeitas (filho que entrou/saiu, esfera ou matriz que mudou). */
  refeitas: 0,
  /**
   * Conferência (cara: só para a captura): em cada chunk cortado, o teste do
   * three objeto a objeto. `divergencias` conta objetos que o three teria
   * desenhado (ou luz/LOD que teria visitado) num chunk cortado: tem de ser 0.
   * @soTeste prova que o corte não esconde nada; no jogo só se liga pelo console (`__GALAPAGO__.recorteChunks`).
   */
  conferir: false,
  conferidos: 0,
  divergencias: 0,
  /** Nome do chunk e do objeto da primeira divergência (depuração). */
  primeiraDivergencia: '',
};

const _frustum = new THREE.Frustum();
const _pv = new THREE.Matrix4();
const _esfera = new THREE.Sphere();
const _caixa = new THREE.Box3();
const _ponto = new THREE.Vector3();
const TESTE_ESFERA = THREE.Mesh.prototype.intersectsFrustum;

type Objeto = THREE.Object3D & {
  isMesh?: boolean;
  isLight?: boolean;
  isLOD?: boolean;
  isSprite?: boolean;
  isLine?: boolean;
  isPoints?: boolean;
  isSkinnedMesh?: boolean;
  isBatchedMesh?: boolean;
  boundingSphere?: THREE.Sphere | null;
  geometry?: THREE.BufferGeometry;
};

/** A esfera que `Frustum.intersectsObject` usaria (a da instância ou a da geometria). */
function esferaDe(o: Objeto): THREE.Sphere | null {
  if (o.boundingSphere !== undefined) return o.boundingSphere;
  return o.geometry?.boundingSphere ?? null;
}

function cacheDe(chunk: THREE.Object3D): CacheChunk {
  let c = caches.get(chunk);
  if (!c) {
    const novo: CacheChunk = {
      sujo: true,
      cortavel: false,
      caixa: new THREE.Box3(),
      objetos: [],
      tipos: [],
      refs: [],
      testes: [],
      parados: [],
      numeros: new Float64Array(PASSO * 64),
      total: 0,
      ouvidos: [],
      marcar: () => {
        novo.sujo = true;
      },
    };
    c = novo;
    caches.set(chunk, c);
  }
  return c;
}

/** Congelado com todos os pais: nada no jogo mexe na matriz dele depois de montado. */
function parado(o: THREE.Object3D): boolean {
  for (let p: THREE.Object3D | null = o; p !== null; p = p.parent) if (p.matrixAutoUpdate) return false;
  return true;
}

function guardarMatriz(c: CacheChunk, i: number, o: THREE.Object3D): void {
  c.parados[i] = parado(o);
  const e = o.matrixWorld.elements;
  const base = i * PASSO;
  for (let k = 0; k < 16; k++) c.numeros[base + k] = e[k];
}

function entrada(c: CacheChunk, o: THREE.Object3D, tipo: number, ref: unknown): number {
  const i = c.objetos.length;
  c.objetos.push(o);
  c.tipos.push(tipo);
  c.refs.push(ref);
  c.testes.push(o.intersectsFrustum);
  if ((i + 1) * PASSO > c.numeros.length) {
    const maior = new Float64Array(c.numeros.length * 2);
    maior.set(c.numeros);
    c.numeros = maior;
  }
  return i;
}

function visitar(c: CacheChunk, o: Objeto, raiz: boolean): void {
  o.addEventListener('childadded', c.marcar);
  o.addEventListener('childremoved', c.marcar);
  c.ouvidos.push(o);
  c.total++;
  if (!raiz && !o.visible) {
    // O three não entra aqui (nem nos filhos) enquanto for invisível.
    entrada(c, o, PORTA, null);
    return;
  }
  if (o.isLight || o.isLOD || o.isSprite || o.isLine || o.isPoints || o.isSkinnedMesh || o.isBatchedMesh) {
    c.cortavel = false;
  } else if (o.isMesh) {
    const volume = volumes.get(o);
    if (!o.frustumCulled) {
      c.cortavel = false;
    } else if (volume) {
      const i = entrada(c, o, CAIXA, volume);
      const local = volume.caixa();
      const n = c.numeros;
      const b = i * PASSO + 16;
      n[b] = local.min.x;
      n[b + 1] = local.min.y;
      n[b + 2] = local.min.z;
      n[b + 3] = local.max.x;
      n[b + 4] = local.max.y;
      n[b + 5] = local.max.z;
      guardarMatriz(c, i, volume.dono);
      // Caixa vazia (ou invertida): o three a testaria sem levar ao mundo.
      if (local.isEmpty()) c.cortavel = false;
      else c.caixa.union(_caixa.copy(local).applyMatrix4(volume.dono.matrixWorld));
    } else if (o.intersectsFrustum === TESTE_ESFERA) {
      const s = esferaDe(o);
      if (s === null) {
        entrada(c, o, PENDENTE, null);
      } else {
        const i = entrada(c, o, ESFERA, s);
        const n = c.numeros;
        const b = i * PASSO + 16;
        n[b] = s.center.x;
        n[b + 1] = s.center.y;
        n[b + 2] = s.center.z;
        n[b + 3] = s.radius;
        guardarMatriz(c, i, o);
        // A mesma conta do three; raio negativo (esfera vazia) passa só com o
        // centro dentro da vista.
        _esfera.copy(s).applyMatrix4(o.matrixWorld);
        const r = Math.max(0, _esfera.radius);
        c.caixa.expandByPoint(_ponto.copy(_esfera.center).subScalar(r));
        c.caixa.expandByPoint(_ponto.copy(_esfera.center).addScalar(r));
      }
    } else {
      c.cortavel = false;
    }
  }
  const filhos = o.children;
  for (let k = 0; k < filhos.length; k++) visitar(c, filhos[k] as Objeto, false);
}

/** Refaz a caixa do chunk e a lista conferida (e os ouvintes de filho entrando/saindo). */
function refazer(c: CacheChunk, chunk: THREE.Object3D): void {
  for (const o of c.ouvidos) {
    o.removeEventListener('childadded', c.marcar);
    o.removeEventListener('childremoved', c.marcar);
  }
  c.ouvidos.length = 0;
  c.objetos.length = 0;
  c.tipos.length = 0;
  c.refs.length = 0;
  c.testes.length = 0;
  c.parados.length = 0;
  c.total = 0;
  c.caixa.makeEmpty();
  c.cortavel = true;
  c.sujo = false;
  visitar(c, chunk as Objeto, true);
  if (!c.caixa.isEmpty()) c.caixa.expandByScalar(FOLGA);
  estadoRecorte.refeitas++;
}

/** DS23: a caixa de um chunk montado e ainda escondido (matrizes em dia); entrar na cena não a refaz. */
export function adiantarCaixa(chunk: THREE.Object3D): void {
  const c = cacheDe(chunk);
  if (c.sujo) refazer(c, chunk);
}

function mesmaMatriz(c: CacheChunk, i: number, m: THREE.Matrix4): boolean {
  const e = m.elements;
  const base = i * PASSO;
  for (let k = 0; k < 16; k++) if (c.numeros[base + k] !== e[k]) return false;
  return true;
}

const VALIDA = 0;
const OBSOLETA = 1;
const BLOQUEADA = 2;

/** A caixa guardada ainda contém o que o three testaria agora? */
function conferirCache(c: CacheChunk): number {
  const n = c.numeros;
  for (let i = 0; i < c.objetos.length; i++) {
    const o = c.objetos[i] as Objeto;
    const tipo = c.tipos[i];
    if (tipo === PORTA) {
      if (o.visible) return OBSOLETA;
      continue;
    }
    if (o.frustumCulled !== true || o.intersectsFrustum !== c.testes[i]) return OBSOLETA;
    const b = i * PASSO + 16;
    if (tipo === ESFERA) {
      const s = esferaDe(o);
      if (s !== c.refs[i] || s === null) return OBSOLETA;
      if (s.center.x !== n[b] || s.center.y !== n[b + 1] || s.center.z !== n[b + 2] || s.radius !== n[b + 3]) return OBSOLETA;
      if (!c.parados[i] && !mesmaMatriz(c, i, o.matrixWorld)) return OBSOLETA;
    } else if (tipo === CAIXA) {
      const volume = c.refs[i] as VolumeDeRecorte;
      if (volumes.get(o) !== volume) return OBSOLETA;
      const local = volume.caixa();
      if (
        local.min.x !== n[b] || local.min.y !== n[b + 1] || local.min.z !== n[b + 2] ||
        local.max.x !== n[b + 3] || local.max.y !== n[b + 4] || local.max.z !== n[b + 5]
      ) return OBSOLETA;
      if (!c.parados[i] && !mesmaMatriz(c, i, volume.dono.matrixWorld)) return OBSOLETA;
    } else if (tipo === PENDENTE) {
      if (esferaDe(o) !== null) return OBSOLETA;
      if (o.visible) return BLOQUEADA;
    }
  }
  return VALIDA;
}

/**
 * O teste do three (`projectObject`) num ramo: quantos objetos ele teria posto
 * na lista (ou luz/LOD que teria visitado). Só para a conferência: não muda a
 * cena (as malhas visíveis dos chunks cortados já têm esfera).
 */
function desenhosDoThree(o: Objeto, camera: THREE.Camera, frustum: THREE.Frustum, raiz: boolean, nomes: string[]): number {
  if (!raiz && o.visible === false) return 0;
  let n = 0;
  if (o.layers.test(camera.layers)) {
    if (o.isLight || o.isLOD) {
      n++;
      nomes.push(o.name);
    } else if (o.isSprite || o.isMesh || o.isLine || o.isPoints) {
      if (!o.frustumCulled || o.intersectsFrustum(frustum)) {
        n++;
        nomes.push(o.name);
      }
    }
  }
  const filhos = o.children;
  for (let k = 0; k < filhos.length; k++) n += desenhosDoThree(filhos[k] as Objeto, camera, frustum, false, nomes);
  return n;
}

const escondidos: THREE.Object3D[] = [];

/** Devolve os chunks escondidos neste desenho (`visible = true`). */
export function restaurarChunks(): void {
  for (let i = 0; i < escondidos.length; i++) escondidos[i].visible = true;
  escondidos.length = 0;
}

/**
 * Tira do percurso da câmera os chunks (filhos de `grupo`) cuja caixa fica
 * fora da vista de `camera`, com as matrizes do próprio desenho (chamado de
 * dentro do `render`, depois do `updateMatrixWorld`). A vista é montada como
 * o three a monta. Devolve quantos saíram; `restaurarChunks` os devolve.
 */
export function cortarChunks(grupo: THREE.Object3D, camera: THREE.Camera): number {
  restaurarChunks();
  _pv.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
  _frustum.setFromProjectionMatrix(
    _pv,
    THREE.WebGLCoordinateSystem,
    (camera as { reversedDepth?: boolean }).reversedDepth === true,
  );
  let pulados = 0;
  const chunks = grupo.children;
  for (let k = 0; k < chunks.length; k++) {
    const chunk = chunks[k];
    if (!chunk.visible) continue;
    const c = cacheDe(chunk);
    if (c.sujo) refazer(c, chunk);
    if (!c.cortavel || c.caixa.isEmpty() || _frustum.intersectsBox(c.caixa)) continue;
    const estado = conferirCache(c);
    if (estado === BLOQUEADA) continue;
    if (estado === OBSOLETA) {
      refazer(c, chunk);
      if (!c.cortavel || c.caixa.isEmpty() || _frustum.intersectsBox(c.caixa)) continue;
      if (conferirCache(c) !== VALIDA) continue;
    }
    if (estadoRecorte.conferir) {
      const nomes: string[] = [];
      const d = desenhosDoThree(chunk as Objeto, camera, _frustum, true, nomes);
      estadoRecorte.conferidos++;
      if (d > 0) {
        if (estadoRecorte.divergencias === 0) estadoRecorte.primeiraDivergencia = `${chunk.name}: ${nomes.slice(0, 4).join(', ')}`;
        estadoRecorte.divergencias += d;
      }
    }
    chunk.visible = false;
    escondidos.push(chunk);
    pulados += c.total;
  }
  estadoRecorte.cortados = escondidos.length;
  estadoRecorte.pulados = pulados;
  return escondidos.length;
}

/** Desligado só no desenho de aquecimento do boot (`aquecer_boot`): os chunks todos vão ao percurso. */
let recorteLigado = true;

/** Liga ou desliga o recorte por chunk (o aquecimento do boot desliga e religa). */
export function definirRecorteDeChunks(ligado: boolean): void {
  recorteLigado = ligado;
}

/** O que o recorte precisa de fora (`main.ts`). */
export interface OpcoesRecorteChunks {
  /** A câmera principal (o recorte só vale para ela). */
  camera: () => THREE.Camera | null;
  /** O grupo cujos filhos são os chunks (`null`: sem janela montada). */
  chunks: () => THREE.Object3D | null;
}

/**
 * Liga o recorte nos desenhos de `cena` com a câmera principal: corta no
 * `onBeforeRender` da cena (depois das matrizes, antes do percurso) e devolve
 * os chunks na entrada do passe de sombra e no `onAfterRender`. Ligar DEPOIS
 * do `Pipeline` (que envolve o `shadowMap.render` com o corte da sombra):
 * este envoltório fica por fora e devolve os chunks antes de tudo.
 */
export function ligarRecorteDeChunks(renderer: THREE.WebGLRenderer, cena: THREE.Scene, opcoes: OpcoesRecorteChunks): void {
  envolverPasseDeSombra(renderer, (passe) => (...args) => {
    restaurarChunks();
    passe(...args);
  });
  const antes = cena.onBeforeRender;
  cena.onBeforeRender = function (this: THREE.Scene, ...args: Parameters<THREE.Object3D['onBeforeRender']>): void {
    antes.apply(this, args);
    restaurarChunks();
    const camera = args[2];
    if (!recorteLigado || (camera as { isArrayCamera?: boolean }).isArrayCamera) return;
    if (camera !== opcoes.camera()) return;
    const grupo = opcoes.chunks();
    if (!grupo) return;
    estadoRecorte.quadros++;
    cortarChunks(grupo, camera);
  };
  const depois = cena.onAfterRender;
  cena.onAfterRender = function (this: THREE.Scene, ...args: Parameters<THREE.Object3D['onAfterRender']>): void {
    restaurarChunks();
    depois.apply(this, args);
  };
}
