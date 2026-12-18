/**
 * DESENHO DOS FRUTOS (item 2, F1) — a regra mora em `sim/frutos.ts`.
 *
 * Cada chunk de flora com árvore de fruto ganha UMA `InstancedMesh` (uma
 * chamada de desenho; nenhuma quando nada está visível, no inverno), com um
 * icosaedro de 20 triângulos por fruto. A cada passo do calendário
 * (`atualizarFrutos`, chamado pelo laço do jogo) as camadas vivas reescrevem
 * matrizes e cores só dos frutos visíveis (`preencherFrutos`), e a contagem
 * da instância encolhe para eles. O passo é de 1/8 de dia de jogo: com o
 * relógio em 1× isso é a cada 3 min; no acelerador do HUD, mais vezes.
 *
 * Vento: o fruto no galho anda com a copa da árvore dele (a mesma conta
 * rígida da copa em `world.makeLeafMaterial`, pela base da árvore em
 * `aBase`); o fruto no chão (`aBase.w = 0`) fica parado.
 *
 * E3c: o maduro comível tem DESTAQUE (`aDestaque`, do `sim/frutos`): mais
 * saturado e com um contorno claro leve (`GLSL_DESTAQUE`), no mesmo material e
 * no mesmo passe; `UNIFORME_DESTAQUE` liga e desliga para comparar. O balanço
 * (`balancarArvores`) derruba frutos maduros das árvores perto: a queda vai ao
 * registro `QUEDAS` e a camada da árvore refaz na hora.
 */

import * as THREE from 'three';
import { OTIM } from './otim';
import { geometriaPonto, materialPonto, ORDEM_MANCHA } from './mancha_contato_view';
import { ligarVentoCopa, topoVentoCopa, type WindUniforms } from './world';
import type { UniformesVentoPorte } from './pendulo_view';
import { DIAS_POR_ANO, E3C, FORMAS_COGUMELO, diasBons, estadoAgora, fenologiaDe, novosBuffersFruto, PASSO_FRUTO, preencherFrutos, ESPECIES_FRUTO, sorteiosDoFruto, type BuffersFruto, type FaseFruto } from './sim/frutos';
import { COMIDOS, escondidoPorComido, procurarNoBuffer, type Achado } from './sim/comer';
import { QUEDAS, escolherQueda, quantosCaem, type ArvoreFruto } from './sim/derrubar';

/** E3c: liga (1) e desliga (0) o destaque do maduro (botão DESTAQUE DO MADURO). */
export const UNIFORME_DESTAQUE = { value: 1 };

const f3 = (n: number): string => n.toFixed(3);
/**
 * E3c: o destaque no material dos frutos. No vértice, a cor da instância
 * ganha saturação (`vDestaque`); no fragmento, um brilho leve e um contorno
 * claro na borda (rim), que se lê de longe.
 */
const GLSL_DESTAQUE_VERTICE = `
  #ifdef USE_INSTANCING_COLOR
    vColor.rgb = clamp(mix(vec3(dot(vColor.rgb, vec3(0.299, 0.587, 0.114))), vColor.rgb, 1.0 + ${f3(E3C.destaque.saturacao)} * vDestaque), 0.0, 1.0);
  #endif`;
const GLSL_DESTAQUE_FRAGMENTO = `
  {
    float rimD = 1.0 - abs(dot(normalize(normal), normalize(vViewPosition)));
    vec3 claroD = mix(diffuseColor.rgb, vec3(1.0, 0.96, 0.84), 0.5);
    totalEmissiveRadiance += vDestaque * (diffuseColor.rgb * ${f3(E3C.destaque.brilho)} + claroD * ${f3(E3C.destaque.contorno)} * rimD * rimD);
  }`;

/** Passo do calendário em que os frutos são reescritos (fração do ano). */
const PASSO_ATUALIZACAO = 1 / (112 * 8);

let geometriaBase: THREE.BufferGeometry | null = null;
function geometriaFruto(): THREE.BufferGeometry {
  if (!geometriaBase) {
    geometriaBase = new THREE.IcosahedronGeometry(1, 0);
    geometriaBase.name = 'fruto';
  }
  return geometriaBase;
}

/** Triângulos de um fruto (para a medição do orçamento). */
export const TRIANGULOS_POR_FRUTO = 20;

/**
 * F2 (item 3): o cogumelo — chapéu em cúpula achatada (8 gomos, 2 anéis) e pé
 * de 6 lados, base na origem, chapéu de raio 1 a ~1,1 de altura. O atributo
 * `aChapeu` (1 no chapéu, 0 no pé) deixa o pé claro e o chapéu com a cor da
 * instância (`criarMaterialCogumelo`). 40 triângulos.
 */
let geometriaCogumeloBase: THREE.BufferGeometry | null = null;
export function geometriaCogumelo(): THREE.BufferGeometry {
  if (geometriaCogumeloBase) return geometriaCogumeloBase;
  const pos: number[] = [], chapeu: number[] = [];
  const tri = (a: number[], b: number[], c: number[], k: number) => { pos.push(...a, ...c, ...b); chapeu.push(k, k, k); };
  const gomos = 8, ladosPe = 6;
  const anel = (r: number, y: number, i: number, n: number) => [Math.cos((i / n) * Math.PI * 2) * r, y, Math.sin((i / n) * Math.PI * 2) * r];
  // Pé: de 0 a 0,8, raio 0,28 → 0,22.
  for (let i = 0; i < ladosPe; i++) {
    const a0 = anel(0.28, 0, i, ladosPe), a1 = anel(0.28, 0, i + 1, ladosPe);
    const b0 = anel(0.22, 0.8, i, ladosPe), b1 = anel(0.22, 0.8, i + 1, ladosPe);
    tri(a0, b0, b1, 0); tri(a0, b1, a1, 0);
  }
  // Chapéu: borda em y 0,7 (raio 1), anel em y 1,0 (raio 0,7), topo em 1,12; e o avesso.
  const topo = [0, 1.12, 0];
  for (let i = 0; i < gomos; i++) {
    const e0 = anel(1, 0.7, i, gomos), e1 = anel(1, 0.7, i + 1, gomos);
    const m0 = anel(0.7, 1.0, i, gomos), m1 = anel(0.7, 1.0, i + 1, gomos);
    tri(e0, m0, m1, 1); tri(e0, m1, e1, 1); tri(m0, topo, m1, 1);
    tri(e1, [0, 0.78, 0], e0, 0);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('aChapeu', new THREE.Float32BufferAttribute(chapeu, 1));
  geo.computeVertexNormals();
  geo.name = 'cogumelo';
  geometriaCogumeloBase = geo;
  return geo;
}
export const TRIANGULOS_POR_COGUMELO = 40;

/** O material dos cogumelos: o pé e o avesso do chapéu claros, o chapéu na cor da instância. */
export function criarMaterialCogumelo(): THREE.MeshLambertMaterial {
  const mat = new THREE.MeshLambertMaterial({ color: 0xffffff, side: THREE.DoubleSide });
  mat.name = 'cogumelo';
  mat.onBeforeCompile = (shader) => {
    shader.vertexShader = 'attribute float aChapeu;\n' + shader.vertexShader.replace(
      '#include <color_vertex>',
      `#include <color_vertex>
      #ifdef USE_INSTANCING_COLOR
        vColor.rgb = mix(vec3(0.9, 0.86, 0.76), instanceColor.rgb, aChapeu);
      #endif`,
    );
  };
  mat.customProgramCacheKey = () => 'cogumelo';
  return mat;
}

export function criarMaterialFruto(wind: WindUniforms, vento: UniformesVentoPorte): THREE.MeshLambertMaterial {
  const mat = new THREE.MeshLambertMaterial({ color: 0xffffff });
  mat.name = 'fruto';
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uWindTime = wind.time;
    shader.uniforms.uWindDir = wind.dir;
    shader.uniforms.uWindForce = wind.force;
    shader.uniforms.uDestaque = UNIFORME_DESTAQUE;
    ligarVentoCopa(shader.uniforms, wind, vento);
    shader.vertexShader =
      'uniform float uWindTime;\nuniform vec2 uWindDir;\nuniform float uWindForce;\nattribute vec4 aBase;\n' +
      'attribute float aDestaque;\nuniform float uDestaque;\nvarying float vDestaque;\n' +
      topoVentoCopa(shader.vertexShader, true) +
      shader.vertexShader.replace(
        '#include <color_vertex>',
        `#include <color_vertex>
        vDestaque = aDestaque * uDestaque;${GLSL_DESTAQUE_VERTICE}`,
      ).replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        #ifdef USE_INSTANCING
        if (aBase.w > 0.0) {
          // B50: a mesma dobra da copa (sim/dobra_arvore) no ponto do fruto, no
          // mundo: a altura acima da base da árvore e a distância ao eixo dela;
          // aBase.w é a rigidez da árvore × o balanço do fruto (sim/frutos).
          vec3 frutoMundo = (modelMatrix * vec4(instanceMatrix[3].xyz, 1.0)).xyz;
          vec3 frutoDobra = dobraNoMundo(frutoMundo.y - aBase.y, length(frutoMundo.xz - aBase.xz), dobraDaArvoreK(aBase.xyz, aBase.w));
          transformed += frutoDobra / vec3(instanceMatrix[0][0], instanceMatrix[1][1], instanceMatrix[2][2]);
        }
        #endif`,
      );
    shader.fragmentShader = 'varying float vDestaque;\n' + shader.fragmentShader.replace(
      '#include <emissivemap_fragment>',
      `#include <emissivemap_fragment>${GLSL_DESTAQUE_FRAGMENTO}`,
    );
  };
  mat.customProgramCacheKey = () => 'fruto-dobra-b50';
  return mat;
}

/** Os frutos de um chunk. */
export interface CamadaFruto {
  readonly malha: THREE.InstancedMesh;
  /** Frutos possíveis (todas as fases) e visíveis agora. */
  readonly total: number;
  readonly visiveis: number;
  descartar(): void;
}

const vivas = new Set<Camada>();
let ultimaFracao: number | null = null;

/**
 * Lote 6 (`OTIM.recorteFrutos`): folga (u) em volta de cada fruto no recorte
 * pela vista: o raio do fruto mais o vento da copa (vaivém ≤ ~1 u e a brisa).
 */
export const FOLGA_RECORTE_FRUTO = 3;

/** R14b: o disco da mancha do cogumelo vai a 1,6 × o chapéu (o tufo junta as manchas). */
const ESCALA_MANCHA_COGUMELO = 1.6;
let materialCogumeloMancha: THREE.ShaderMaterial | null = null;
function materialManchaCogumelo(): THREE.ShaderMaterial {
  materialCogumeloMancha ??= materialPonto('mancha-cogumelo', ESCALA_MANCHA_COGUMELO);
  return materialCogumeloMancha;
}

class Camada implements CamadaFruto {
  readonly malha: THREE.InstancedMesh;
  readonly total: number;
  visiveis = 0;
  /** Frutos na vista no último recorte (os que a malha desenha). */
  naVista = 0;
  private readonly buf: BuffersFruto;
  private readonly atribBase: THREE.InstancedBufferAttribute;
  private readonly atribDestaque: THREE.InstancedBufferAttribute;
  /** CAM1: 1 = segue a transparência da copa da árvore (`oclusao_view`, tipo `fruto`). */
  private readonly atribOclusao: THREE.InstancedBufferAttribute;
  /** O que a malha desenha: os visíveis do calendário (sem recorte) ou só os da vista, na mesma ordem. */
  private readonly desenho: { matrizes: Float32Array; cores: Float32Array; bases: Float32Array; destaques: Float32Array; oclusoes: Float32Array };
  /** E3c: as árvores de fruto do chunk (base e frutos), feitas na primeira consulta. */
  private arvores: ArvoreCamada[] | null = null;
  /** Índices (no buffer do calendário) do último recorte; `null`: a malha está com todos. */
  private selecao: Int32Array | null = null;
  private nSelecao = 0;
  private sujo = true;

  constructor(
    private readonly pontos: Float32Array,
    material: THREE.Material,
    /** F2: só os cogumelos (com a malha deles) ou só o resto. */
    private readonly cogumelos = false,
  ) {
    this.total = contarDoGrupo(pontos, cogumelos);
    this.buf = novosBuffersFruto(this.total);
    this.desenho = { matrizes: new Float32Array(this.total * 16), cores: new Float32Array(this.total * 3), bases: new Float32Array(this.total * 4), destaques: new Float32Array(this.total), oclusoes: new Float32Array(this.total) };
    const base = cogumelos ? geometriaCogumelo() : geometriaFruto();
    const geo = new THREE.BufferGeometry();
    for (const nome of Object.keys(base.attributes)) geo.setAttribute(nome, base.attributes[nome]);
    this.atribBase = new THREE.InstancedBufferAttribute(this.desenho.bases, 4);
    geo.setAttribute('aBase', this.atribBase);
    this.atribDestaque = new THREE.InstancedBufferAttribute(this.desenho.destaques, 1);
    geo.setAttribute('aDestaque', this.atribDestaque);
    this.atribOclusao = new THREE.InstancedBufferAttribute(this.desenho.oclusoes, 1);
    geo.setAttribute('aOclusaoFruto', this.atribOclusao);
    const malha = new THREE.InstancedMesh(geo, material, this.total);
    malha.name = cogumelos ? 'cogumelos' : 'frutos';
    malha.userData = { tipo: cogumelos ? 'cogumelo' : 'fruto', total: this.total };
    malha.instanceMatrix = new THREE.InstancedBufferAttribute(this.desenho.matrizes, 16);
    malha.instanceColor = new THREE.InstancedBufferAttribute(this.desenho.cores, 3);
    malha.castShadow = false;
    malha.receiveShadow = true;
    // A esfera de todos os lugares possíveis (galho e chão): fica fixa.
    geo.boundingSphere = esferaDosPontos(pontos);
    malha.boundingSphere = geo.boundingSphere.clone();
    malha.frustumCulled = true;
    this.malha = malha;
    // R14b: a mancha de contato dos cogumelos — um disco por cogumelo, as
    // mesmas matrizes e a mesma contagem (o tufo escurece entre os pés).
    if (cogumelos) {
      const mancha = new THREE.InstancedMesh(geometriaPonto(), materialManchaCogumelo(), this.total);
      mancha.name = 'mancha-cogumelo';
      mancha.instanceMatrix = malha.instanceMatrix;
      mancha.renderOrder = ORDEM_MANCHA;
      mancha.castShadow = false;
      mancha.receiveShadow = false;
      mancha.boundingSphere = malha.boundingSphere.clone();
      mancha.onBeforeRender = () => {
        mancha.count = malha.count;
      };
      malha.add(mancha);
    }
    if (ultimaFracao !== null) this.atualizar(ultimaFracao);
    else this.aplicarContagem(0);
  }

  atualizar(fracao: number): void {
    // E2: o comido some (só com algo comido: o caminho de antes fica igual).
    const comido = COMIDOS.tamanho > 0 ? esconderComido : null;
    this.aplicarContagem(preencherFrutos(this.pontos, fracao, this.buf, undefined, this.cogumelos, comido, QUEDAS, CAINDO.size > 0 ? caindoAgora : null));
  }

  /** E3c: as árvores de fruto do chunk (coordenadas do chunk), pela base guardada em cada fruto. */
  arvoresDoChunk(): ArvoreCamada[] {
    if (this.arvores) return this.arvores;
    const porBase = new Map<string, ArvoreCamada>();
    const p = this.pontos;
    for (let o = 0, i = 0; o + PASSO_FRUTO <= p.length; o += PASSO_FRUTO, i++) {
      const fen = fenologiaDe(p[o + 10]);
      if (!fen || !fen.arvore || FORMAS_COGUMELO.has(fen.forma)) continue;
      const chave = `${p[o + 6].toFixed(2)},${p[o + 8].toFixed(2)}`;
      let a = porBase.get(chave);
      if (!a) porBase.set(chave, (a = { chave, x: p[o + 6], z: p[o + 8], frutos: [] }));
      a.frutos.push(o);
    }
    this.arvores = [...porBase.values()];
    return this.arvores;
  }

  /** E3c: ponto da cena → coordenadas do chunk (`null`: chunk fora da cena). */
  paraLocal(x: number, z: number, saida: THREE.Vector3): THREE.Vector3 | null {
    if (this.malha.parent === null) return null;
    this.malha.updateWorldMatrix(true, false);
    _inv.copy(this.malha.matrixWorld).invert();
    return saida.set(x, 0, z).applyMatrix4(_inv);
  }

  /** E3c: coordenadas do chunk → cena. */
  paraCena(x: number, z: number, saida: THREE.Vector3): THREE.Vector3 {
    return saida.set(x, 0, z).applyMatrix4(this.malha.matrixWorld);
  }

  /**
   * E3c: um balanço da árvore: derruba `quantosCaem` dos frutos maduros no
   * galho (não comidos nem já caídos). Devolve quantos caíram.
   */
  balancar(a: ArvoreCamada, fracao: number, balanco: number): number {
    const p = this.pontos;
    const cand: number[] = [], offs: number[] = [];
    for (const o of a.frutos) {
      const fen = fenologiaDe(p[o + 10]);
      if (!fen) continue;
      const s = p[o + 11] | 0;
      const e = estadoAgora(fen, fracao, s, p[o], p[o + 2], QUEDAS);
      if (e.fase !== 'maduro' || e.tamanho <= 0.02 || COMIDOS.tem(s, p[o], p[o + 2])) continue;
      cand.push(s);
      offs.push(o);
    }
    if (!cand.length) return 0;
    const semArvore = Math.floor(a.x * 16) * 73856093 ^ Math.floor(a.z * 16) * 19349663;
    const caem = escolherQueda(cand, quantosCaem(semArvore, balanco), balanco);
    const t0 = performance.now();
    for (const i of caem) {
      QUEDAS.marcar(cand[i], p[offs[i]], p[offs[i] + 2], fracao);
      // E3d: cai do galho com um quique (`sim/frutos.posicaoNaQueda`).
      CAINDO.set(chaveQueda(cand[i], p[offs[i]], p[offs[i] + 2]), { t0, camada: this });
    }
    agoraQuedaMs = t0;
    return caem.length;
  }

  /** E3c (teste): todo comível bom no chão fica podre agora. Devolve quantos. */
  apodrecer(fracao: number): number {
    const p = this.pontos;
    let n = 0;
    for (let o = 0; o + PASSO_FRUTO <= p.length; o += PASSO_FRUTO) {
      const fen = fenologiaDe(p[o + 10]);
      if (!fen) continue;
      const s = p[o + 11] | 0;
      const e = estadoAgora(fen, fracao, s, p[o], p[o + 2], QUEDAS);
      if (e.fase !== 'chao' || !fen.comivel) continue;
      const [h1, , h3] = sorteiosDoFruto(s);
      // A queda recua até o fim dos dias bons dele: fica podre os `podre_dias` inteiros.
      QUEDAS.marcar(s, p[o], p[o + 2], fracao - (diasBons(h1, h3) + 1e-3) / DIAS_POR_ANO);
      n++;
    }
    return n;
  }

  /** E2: o comível mais perto do ponto (cena), ou `melhor`. */
  procurar(p: THREE.Vector3, chaoY: number, fracao: number, alcance: number, alto: number, melhor: AchadoCena | null, aceita?: (especie: string) => boolean): AchadoCena | null {
    if (this.malha.parent === null) return melhor;
    _inv.copy(this.malha.matrixWorld).invert();
    _loc.copy(p).applyMatrix4(_inv);
    const yLoc = chaoY + (_loc.y - p.y);
    const r = this.malha.geometry.boundingSphere;
    if (r && Math.hypot(r.center.x - _loc.x, r.center.z - _loc.z) > r.radius + alcance) return melhor;
    const achado = procurarNoBuffer(this.pontos, fracao, _loc.x, yLoc, _loc.z, alcance, alto, ESPECIES_FRUTO, COMIDOS, melhor ? melhor.achado : null, aceita, QUEDAS);
    return achado && achado !== melhor?.achado ? { achado, camada: this } : melhor;
  }

  private aplicarContagem(n: number): void {
    this.visiveis = n;
    this.sujo = true;
    // Sem recorte (ou antes do primeiro): a malha desenha todos os visíveis.
    this.copiarTodos();
  }

  /** A malha com todos os visíveis do calendário, na ordem dele (o caminho de antes). */
  private copiarTodos(): void {
    const n = this.visiveis, d = this.desenho, b = this.buf;
    d.matrizes.set(b.matrizes.subarray(0, n * 16));
    d.cores.set(b.cores.subarray(0, n * 3));
    d.bases.set(b.bases.subarray(0, n * 4));
    d.destaques.set(b.destaques.subarray(0, n));
    d.oclusoes.set(b.oclusoes.subarray(0, n));
    this.selecao = null;
    this.naVista = n;
    this.subir(n);
  }

  private subir(n: number): void {
    this.malha.count = n;
    this.malha.visible = n > 0;
    this.malha.instanceMatrix.needsUpdate = true;
    if (this.malha.instanceColor) this.malha.instanceColor.needsUpdate = true;
    this.atribBase.needsUpdate = true;
    this.atribDestaque.needsUpdate = true;
    this.atribOclusao.needsUpdate = true;
  }

  /**
   * Lote 6: a malha fica só com os frutos cuja esfera (+ `FOLGA_RECORTE_FRUTO`)
   * toca a vista, na MESMA ordem do calendário; fruto fora da vista não pinta
   * pixel, então a imagem é a mesma. Só sobe os buffers quando a seleção muda.
   */
  recortar(vista: THREE.Frustum): void {
    const n = this.visiveis;
    if (n === 0) return;
    const m = this.malha.matrixWorld.elements;
    const escalaMundo = this.malha.matrixWorld.getMaxScaleOnAxis();
    const b = this.buf.matrizes;
    let sel = this.selecao;
    if (sel === null || sel.length < n) sel = new Int32Array(this.total);
    let k = 0, mudou = this.sujo || this.selecao === null;
    for (let i = 0; i < n; i++) {
      const o = i * 16;
      const x = b[o + 12], y = b[o + 13], z = b[o + 14];
      _esferaFruto.center.set(
        m[0] * x + m[4] * y + m[8] * z + m[12],
        m[1] * x + m[5] * y + m[9] * z + m[13],
        m[2] * x + m[6] * y + m[10] * z + m[14],
      );
      const r2 = Math.max(
        b[o] * b[o] + b[o + 1] * b[o + 1] + b[o + 2] * b[o + 2],
        b[o + 4] * b[o + 4] + b[o + 5] * b[o + 5] + b[o + 6] * b[o + 6],
        b[o + 8] * b[o + 8] + b[o + 9] * b[o + 9] + b[o + 10] * b[o + 10],
      );
      _esferaFruto.radius = Math.sqrt(r2) * 1.2 * escalaMundo + FOLGA_RECORTE_FRUTO;
      if (!vista.intersectsSphere(_esferaFruto)) continue;
      if (!mudou && (k >= this.nSelecao || sel[k] !== i)) mudou = true;
      sel[k++] = i;
    }
    if (!mudou && k === this.nSelecao) return;
    this.selecao = sel;
    this.nSelecao = k;
    this.sujo = false;
    const d = this.desenho, src = this.buf;
    for (let j = 0; j < k; j++) {
      const i = sel[j];
      d.matrizes.set(src.matrizes.subarray(i * 16, i * 16 + 16), j * 16);
      d.cores.set(src.cores.subarray(i * 3, i * 3 + 3), j * 3);
      d.bases.set(src.bases.subarray(i * 4, i * 4 + 4), j * 4);
      d.destaques[j] = src.destaques[i];
      d.oclusoes[j] = src.oclusoes[i];
    }
    this.naVista = k;
    estadoRecorteFrutos.subidas++;
    this.subir(k);
  }

  /** Volta ao caminho de antes (chave desligada). */
  semRecorte(): void {
    if (this.selecao !== null) this.copiarTodos();
  }

  descartar(): void {
    vivas.delete(this);
    this.malha.removeFromParent();
    this.malha.dispose();
    // Só o atributo próprio; posição, normal e uv são da geometria
    // compartilhada. B19: o `dispose` apaga os buffers de TODOS os atributos
    // presos à geometria, então os compartilhados saem antes (como no
    // `soltarEnvolta` da flora).
    const geo = this.malha.geometry;
    for (const nome of Object.keys(geo.attributes)) {
      if (nome !== 'aBase' && nome !== 'aDestaque' && nome !== 'aOclusaoFruto') geo.deleteAttribute(nome);
    }
    geo.dispose();
  }
}

/** E3d: os derrubados caindo agora (semente e lugar do galho → início em ms e a camada). */
const CAINDO = new Map<string, { t0: number; camada: Camada }>();
let agoraQuedaMs = 0;
const chaveQueda = (s: number, x: number, z: number): string => `${s}|${x.toFixed(2)}|${z.toFixed(2)}`;
const caindoAgora = (s: number, x: number, z: number): number | null => {
  const c = CAINDO.get(chaveQueda(s, x, z));
  if (!c) return null;
  const t = (agoraQuedaMs - c.t0) / (E3C.queda_s * 1000);
  return t >= 1 ? null : Math.max(0, t);
};
/** E3d: um quadro da queda animada: refaz as camadas com fruto caindo (e uma vez mais ao assentar). */
function animarQuedas(fracao: number): void {
  agoraQuedaMs = performance.now();
  const refazer = new Set<Camada>();
  for (const [k, c] of CAINDO) {
    refazer.add(c.camada);
    if (agoraQuedaMs - c.t0 >= E3C.queda_s * 1000) CAINDO.delete(k);
  }
  for (const c of refazer) if (vivas.has(c)) c.atualizar(fracao);
  estadoQuedaFrutos.caindo = CAINDO.size;
}

const esconderComido = (semente: number, x: number, z: number, fase: FaseFruto): boolean =>
  escondidoPorComido(COMIDOS, semente, x, z, fase);
const _inv = new THREE.Matrix4();
const _loc = new THREE.Vector3();
const _p = new THREE.Vector3();

interface AchadoCena { achado: Achado; camada: Camada }

/** E3c: uma árvore de fruto de um chunk (coordenadas do chunk) e os offsets dos frutos dela no buffer. */
interface ArvoreCamada { chave: string; x: number; z: number; frutos: number[] }

/**
 * E2: o comível mais perto da criatura (ponto da cena, chão dela em `chaoY`)
 * nas camadas vivas, ou `null`. Devolve uma função que o come (marca e refaz
 * a camada dele, que o esconde).
 */
export function procurarComida(
  x: number, chaoY: number, z: number, fracao: number, alcance: number, alto: number,
  aceita?: (especie: string) => boolean,
): { especie: string; x: number; z: number; podre: boolean; comer: () => void } | null {
  _p.set(x, chaoY, z);
  let melhor: AchadoCena | null = null;
  for (const c of vivas) melhor = c.procurar(_p, chaoY, fracao, alcance, alto, melhor, aceita);
  if (!melhor) return null;
  const { achado, camada } = melhor;
  // E3c: o lugar de fato (o do chão, se caiu), no chunk → cena.
  camada.malha.updateWorldMatrix(true, false);
  _p.set(achado.px, 0, achado.pz).applyMatrix4(camada.malha.matrixWorld);
  return {
    especie: achado.especie,
    x: _p.x,
    z: _p.z,
    podre: achado.podre,
    comer: () => {
      COMIDOS.marcar(achado.semente, achado.x, achado.z);
      // A mesma semente e lugar podem estar na camada dos cogumelos e na outra: refaz as do chunk.
      for (const c of vivas) if (c.malha.parent === camada.malha.parent) c.atualizar(ultimaFracao ?? fracao);
    },
  };
}

const _esferaFruto = new THREE.Sphere();
const _vista = new THREE.Frustum();
const _pv = new THREE.Matrix4();

/** Medição do recorte dos frutos (último quadro). */
export const estadoRecorteFrutos = { visiveis: 0, naVista: 0, subidas: 0 };

/**
 * Lote 6 (`OTIM.recorteFrutos`): recorta os frutos de todas as camadas pela
 * vista da `camera` (antes do percurso do three: o `onBeforeRender` da cena).
 */
export function recortarFrutos(camera: THREE.Camera): void {
  let visiveis = 0, naVista = 0;
  if (!OTIM.recorteFrutos) {
    for (const c of vivas) {
      c.semRecorte();
      visiveis += c.visiveis;
      naVista += c.naVista;
    }
  } else {
    _pv.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    _vista.setFromProjectionMatrix(_pv, camera.coordinateSystem, (camera as { reversedDepth?: boolean }).reversedDepth);
    for (const c of vivas) {
      // O chunk que o recorte de chunks (L3.2) já tirou da vista: nada a fazer.
      if (paiEscondido(c.malha)) continue;
      c.recortar(_vista);
      visiveis += c.visiveis;
      naVista += c.naVista;
    }
  }
  estadoRecorteFrutos.visiveis = visiveis;
  estadoRecorteFrutos.naVista = naVista;
}

/** Algum ancestral da malha está escondido (ela não vai ao percurso)? */
function paiEscondido(o: THREE.Object3D): boolean {
  for (let p = o.parent; p !== null; p = p.parent) if (!p.visible) return true;
  return o.parent === null;
}

/** Liga o recorte dos frutos aos desenhos de `cena` com a câmera principal. */
export function ligarRecorteDeFrutos(cena: THREE.Scene, cameraPrincipal: () => THREE.Camera | null): void {
  const antes = cena.onBeforeRender;
  cena.onBeforeRender = function (this: THREE.Scene, ...args: Parameters<THREE.Object3D['onBeforeRender']>): void {
    antes.apply(this, args);
    const camera = args[2];
    if (camera === cameraPrincipal()) recortarFrutos(camera);
  };
}

function esferaDosPontos(p: Float32Array): THREE.Sphere {
  const caixa = new THREE.Box3();
  const v = new THREE.Vector3();
  for (let o = 0; o + PASSO_FRUTO <= p.length; o += PASSO_FRUTO) {
    caixa.expandByPoint(v.set(p[o], p[o + 1], p[o + 2]));
    if (Number.isFinite(p[o + 4])) caixa.expandByPoint(v.set(p[o + 3], p[o + 4], p[o + 5]));
  }
  const esfera = caixa.getBoundingSphere(new THREE.Sphere());
  esfera.radius += 0.6; // o fruto, o vento e a folga
  return esfera;
}

/** Quantos pontos do buffer são (ou não são) cogumelo. */
function contarDoGrupo(pontos: Float32Array, cogumelos: boolean): number {
  let n = 0;
  for (let o = 0; o + PASSO_FRUTO <= pontos.length; o += PASSO_FRUTO) {
    const fen = fenologiaDe(pontos[o + 10]);
    if (fen && FORMAS_COGUMELO.has(fen.forma) === cogumelos) n++;
  }
  return n;
}

/** A camada de um chunk, ou `null` se o chunk não tem fruto possível. */
export function criarCamadaFruto(pontos: Float32Array, material: THREE.Material): CamadaFruto | null {
  if (pontos.length < PASSO_FRUTO) return null;
  return criarCamadasFruto(pontos, material, null)[0] ?? null;
}

/**
 * F2: as camadas de um chunk — a dos frutos (icosaedro) e, com
 * `materialCogumelo`, a dos cogumelos (chapéu e pé), cada uma uma instância
 * que só aparece quando tem algo visível.
 */
export function criarCamadasFruto(pontos: Float32Array, material: THREE.Material, materialCogumelo: THREE.Material | null): CamadaFruto[] {
  const out: CamadaFruto[] = [];
  if (pontos.length < PASSO_FRUTO) return out;
  for (const cogumelos of materialCogumelo ? [false, true] : [false]) {
    if (!contarDoGrupo(pontos, cogumelos)) continue;
    const c = new Camada(pontos, cogumelos ? materialCogumelo! : material, cogumelos);
    vivas.add(c);
    out.push(c);
  }
  return out;
}

/**
 * Chamado a cada quadro com a fração do ano (`sim/frutos.fracaoDoAno`):
 * reescreve as camadas só quando o calendário anda um passo (ou volta, no
 * pulo de estação do menu).
 */
export function atualizarFrutos(fracao: number): void {
  if (CAINDO.size > 0) animarQuedas(ultimaFracao ?? fracao);
  if (ultimaFracao !== null) {
    let d = Math.abs(fracao - ultimaFracao);
    d = Math.min(d, 1 - d);
    if (d < PASSO_ATUALIZACAO) return;
  }
  ultimaFracao = fracao;
  for (const c of vivas) c.atualizar(fracao);
}

/** E2: refaz todas as camadas (o registro de comidos mudou por fora: a opção desligou). */
export function refazerFrutos(): void {
  if (ultimaFracao === null) return;
  for (const c of vivas) c.atualizar(ultimaFracao);
}

/** Medição: camadas vivas, frutos visíveis e triângulos deles. */
export function medirFrutos(): { camadas: number; desenhos: number; visiveis: number; triangulos: number } {
  let desenhos = 0, visiveis = 0, triangulos = 0;
  for (const c of vivas) {
    if (c.visiveis > 0) desenhos++;
    visiveis += c.visiveis;
    triangulos += c.visiveis * (c.malha.userData.tipo === 'cogumelo' ? TRIANGULOS_POR_COGUMELO : TRIANGULOS_POR_FRUTO);
  }
  return { camadas: vivas.size, desenhos, visiveis, triangulos };
}

// --- E3c: balançar e derrubar ---------------------------------------------------

const _q = new THREE.Vector3();
/** Contador de balanços da sessão (o sorteio de quantos e quais caem). */
let balancos = 0;

/** E3c: medição (registro e testes no navegador). */
export const estadoQuedaFrutos = { balancos: 0, caidos: 0, ultimo: '', caindo: 0 };

/** Uma árvore de fruto perto, na cena, com a camada e a árvore do chunk. */
interface ArvorePerto extends ArvoreFruto { camada: Camada; arv: ArvoreCamada }

/**
 * E3c: as árvores de fruto (a base, m, cena) a até `raio` m de `(x, z)`, com a
 * chave estável (a base no chunk). Barato: a esfera do chunk peneira antes.
 */
export function arvoresDeFrutoPerto(x: number, z: number, raio: number): ArvorePerto[] {
  const out: ArvorePerto[] = [];
  for (const c of vivas) {
    if (c.malha.userData.tipo !== 'fruto') continue;
    const loc = c.paraLocal(x, z, _q);
    if (!loc) continue;
    const r = c.malha.geometry.boundingSphere;
    if (r && Math.hypot(r.center.x - loc.x, r.center.z - loc.z) > r.radius + raio) continue;
    const lx = loc.x, lz = loc.z;
    for (const a of c.arvoresDoChunk()) {
      if (Math.hypot(a.x - lx, a.z - lz) > raio) continue;
      const w = c.paraCena(a.x, a.z, _q);
      out.push({ chave: a.chave, x: w.x, z: w.z, camada: c, arv: a });
    }
  }
  return out;
}

/**
 * E3c: um balanço de cada árvore dada (as de `arvoresDeFrutoPerto`): derruba
 * de 1 a 3 maduros de cada uma e refaz as camadas delas. Devolve quantos caíram.
 */
export function balancarArvores(arvores: readonly ArvoreFruto[], fracao: number, origem: string): number {
  let caidos = 0;
  const refazer = new Set<Camada>();
  for (const a of arvores) {
    const p = a as ArvorePerto;
    if (!p.camada || !p.arv) continue;
    const n = p.camada.balancar(p.arv, fracao, ++balancos);
    estadoQuedaFrutos.balancos++;
    if (n > 0) {
      caidos += n;
      refazer.add(p.camada);
    }
  }
  estadoQuedaFrutos.caidos += caidos;
  if (arvores.length) estadoQuedaFrutos.ultimo = `${origem}: ${arvores.length} árvore(s), ${caidos} fruto(s)`;
  for (const c of refazer) c.atualizar(ultimaFracao ?? fracao);
  return caidos;
}

/** E3c (teste): todo comível bom no chão fica podre agora. Devolve quantos. */
export function apodrecerFrutosDoChao(fracao: number): number {
  let n = 0;
  for (const c of vivas) n += c.apodrecer(fracao);
  for (const c of vivas) c.atualizar(ultimaFracao ?? fracao);
  return n;
}
