/**
 * DESENHO DOS FRUTOS (item 2, F1) — a regra mora em `sim/frutos.ts`.
 *
 * Cada chunk de flora com árvore de fruto ganha UMA `InstancedMesh` (uma
 * chamada de desenho; nenhuma quando nada está visível, no inverno), com um
 * icosaedro de 20 triângulos por fruto. A cada passo do calendário
 * (`atualizarFrutos`, chamado pelo laço do jogo) as camadas vivas reescrevem
 * matrizes e cores só dos frutos visíveis (`preencherFrutos`), e a contagem
 * da instância encolhe para eles. O passo é de 1/8 de dia de jogo (~48 s
 * reais no relógio 1×, com o dia de 386 s); no acelerador do HUD, mais vezes.
 *
 * Vento: o fruto no galho anda com a copa da árvore dele (a mesma conta
 * rígida da copa em `world.makeLeafMaterial`, pela base da árvore em
 * `aBase`); o da moita, com a moita (`aBase.w` negativo, `sim/tomba_planta`) e, na de vara, com a vara dele (`aHaste`);
 * o fruto no chão (`aBase.w = 0`) fica parado.
 *
 * Só o alvo do ícone (`acenderFruto`) tem DESTAQUE (`aDestaque`): mais
 * saturado e com um contorno claro leve (`GLSL_DESTAQUE_FRAGMENTO`), no mesmo material e
 * no mesmo passe. O balanço
 * (`balancarArvores`) derruba frutos maduros das árvores perto: a queda vai ao
 * registro `QUEDAS` e a camada da árvore refaz na hora.
 */

import * as THREE from 'three';
import { geometriaPonto, materialPonto, ORDEM_MANCHA } from './mancha_contato_view';
import { LUZ_DOS_ELEMENTOS } from './luz_dos_elementos';
import { ligarVentoCopa, topoVentoCopa, type WindUniforms } from './world';
import type { UniformesPassagem } from './flora_vento';
import { GLSL_FRUTO_DA_PLANTA, GLSL_TOMBA_PLANTA } from './sim/tomba_planta';
import { GLSL_FRONDE } from './sim/fronde';
import { GLSL_PASSAGEM } from './sim/passagem';
import { subirAte } from './subir_atributo';
import { novoTipo, percorrerTipo } from './percurso_cena';
import { PlanosDaVista, classificar } from './recorte_instancias';
import { DIAS_POR_ANO, E3C, FORMAS_COGUMELO, diasBons, estadoAgora, fenologiaDe, foiComOGalho, frutoQueimado, ESPECIES_FRUTO, novosBuffersFruto, PASSO_FRUTO, preencherFrutos, sorteiosDoFruto, type BuffersFruto, type FaseFruto, type GalhoQueimado } from './sim/frutos';
import { COMIDOS, aoAlcance, mesmoFruto, type Achado, type Alcance } from './sim/interagir';
import { QUEDAS, escolherQueda, quantosCaem, type ArvoreFruto } from './sim/derrubar';

const f3 = (n: number): string => n.toFixed(3);
/**
 * E3c: o destaque no material dos frutos. No vértice, a cor da instância
 * ganha saturação (`vDestaque`); no fragmento, um brilho leve e um contorno
 * claro na borda (rim), que se lê de longe. De noite os dois seguem a luz do céu.
 */
const GLSL_DESTAQUE_VERTICE = `
  #ifdef USE_INSTANCING_COLOR
    vColor.rgb = clamp(mix(vec3(dot(vColor.rgb, vec3(0.299, 0.587, 0.114))), vColor.rgb, 1.0 + ${f3(E3C.destaque.saturacao)} * vDestaque), 0.0, 1.0);
  #endif`;
const GLSL_DESTAQUE_FRAGMENTO = `
  {
    float rimD = 1.0 - abs(dot(normalize(normal), normalize(vViewPosition)));
    vec3 claroD = mix(diffuseColor.rgb, vec3(1.0, 0.96, 0.84), 0.5);
    totalEmissiveRadiance += mix(vec3(1.0), uElCeu, uElNoite) * vDestaque * (diffuseColor.rgb * ${f3(E3C.destaque.brilho)} + claroD * ${f3(E3C.destaque.contorno)} * rimD * rimD);
  }`;

/** Passo do calendário em que os frutos são reescritos (fração do ano). */
const PASSO_ATUALIZACAO = 1 / (DIAS_POR_ANO * 8);

let geometriaBase: THREE.BufferGeometry | null = null;
function geometriaFruto(): THREE.BufferGeometry {
  if (!geometriaBase) {
    geometriaBase = new THREE.IcosahedronGeometry(1, 0);
    geometriaBase.name = 'fruto';
  }
  return geometriaBase;
}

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

export function criarMaterialFruto(wind: WindUniforms, vento: UniformesPassagem): THREE.MeshLambertMaterial {
  const mat = new THREE.MeshLambertMaterial({ color: 0xffffff });
  mat.name = 'fruto';
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uWindTime = wind.time;
    shader.uniforms.uWindDir = wind.dir;
    shader.uniforms.uWindForce = wind.force;
    ligarVentoCopa(shader.uniforms, wind, vento);
    // R53: o fruto da moita de vara gira com a vara na passagem do animal.
    const { uPassagem, uPassagemCaixa, uPassagemGrupos } = vento;
    const { uElNoite, uElCeu } = LUZ_DOS_ELEMENTOS;
    Object.assign(shader.uniforms, { uPassagem, uPassagemCaixa, uPassagemGrupos, uElNoite, uElCeu });
    shader.vertexShader =
      'uniform float uWindTime;\nuniform vec2 uWindDir;\nuniform float uWindForce;\nattribute vec4 aBase;\nattribute vec3 aHaste;\n' +
      'attribute float aDestaque;\nvarying float vDestaque;\n' +
      topoVentoCopa(shader.vertexShader) + GLSL_PASSAGEM + GLSL_FRONDE + GLSL_TOMBA_PLANTA + GLSL_FRUTO_DA_PLANTA +
      shader.vertexShader.replace(
        '#include <color_vertex>',
        `#include <color_vertex>
        vDestaque = aDestaque;${GLSL_DESTAQUE_VERTICE}`,
      ).replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        #ifdef USE_INSTANCING
        if (aBase.w < 0.0) {
          // R2: o fruto da moita anda com o galho: o mesmo tombo da planta (sim/tomba_planta).
          vec3 frutoMundo = (modelMatrix * vec4(instanceMatrix[3].xyz, 1.0)).xyz;
          vec3 frutoTomba = frutoDaPlanta(frutoMundo, (modelMatrix * vec4(aBase.xyz, 1.0)).xyz, aBase.w, aHaste);
          transformed += frutoTomba / vec3(instanceMatrix[0][0], instanceMatrix[1][1], instanceMatrix[2][2]);
        } else if (aBase.w > 0.0) {
          // B50: a mesma dobra da copa (sim/dobra_arvore) no ponto do fruto, no
          // mundo: a altura acima da base da árvore e a distância ao eixo dela;
          // aBase.w é a rigidez da árvore (sim/frutos).
          vec3 frutoMundo = (modelMatrix * vec4(instanceMatrix[3].xyz, 1.0)).xyz;
          vec3 frutoDobra = dobraNoMundo(frutoMundo.y - aBase.y, length(frutoMundo.xz - aBase.xz), dobraDaArvoreK(aBase.xyz, aBase.w));
          transformed += frutoDobra / vec3(instanceMatrix[0][0], instanceMatrix[1][1], instanceMatrix[2][2]);
        }
        #endif`,
      );
    shader.fragmentShader = 'uniform float uElNoite;\nuniform vec3 uElCeu;\nvarying float vDestaque;\n' + shader.fragmentShader.replace(
      '#include <emissivemap_fragment>',
      `#include <emissivemap_fragment>${GLSL_DESTAQUE_FRAGMENTO}`,
    );
  };
  mat.customProgramCacheKey = () => 'fruto-dobra-r53';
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
const camadaDaMalha = new WeakMap<THREE.Object3D, Camada>();
const _camadas = novoTipo((o) => camadaDaMalha.get(o) ?? null);
/** A fração do ano do último passo do calendário (quando todas as camadas foram refeitas). */
let ultimaFracao: number | null = null;
/** A do último quadro: a de quem refaz uma camada só, fora do passo (queda, chunk novo). */
let fracaoAgora: number | null = null;

/**
 * Lote 6: folga (u) em volta de cada fruto no recorte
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
  private readonly atribHaste: THREE.InstancedBufferAttribute;
  private readonly atribDestaque: THREE.InstancedBufferAttribute;
  /** CAM1: 1 = segue a transparência da copa da árvore (`oclusao_view`, tipo `fruto`). */
  private readonly atribOclusao: THREE.InstancedBufferAttribute;
  /** O que a malha desenha: os visíveis do calendário (sem recorte) ou só os da vista, na mesma ordem. */
  private readonly desenho: { matrizes: Float32Array; cores: Float32Array; bases: Float32Array; hastes: Float32Array; destaques: Float32Array; oclusoes: Float32Array };
  /** E3c: as árvores de fruto do chunk (base e frutos), feitas na primeira consulta. */
  private arvores: ArvoreCamada[] | null = null;
  private aceso: Comivel | null = null;
  /** As células das plantas com fruto, feitas na primeira consulta do fogo. */
  private celulas: Set<string> | null = null;
  /** Índices (no buffer do calendário) do último recorte; `null`: a malha está com todos. */
  private selecao: Int32Array | null = null;
  private nSelecao = 0;
  private sujo = true;
  /** x, y, z, r (mundo, com a folga) de cada fruto visível, feitas com a matriz `mundo`. */
  private esferas = new Float64Array(0);
  private readonly mundo = new Float64Array(16).fill(Number.NaN);
  /** A geração da vista do último recorte. */
  private geracao = -1;

  constructor(
    private readonly pontos: Float32Array,
    material: THREE.Material,
    /** F2: só os cogumelos (com a malha deles) ou só o resto. */
    private readonly cogumelos = false,
  ) {
    this.total = contarDoGrupo(pontos, cogumelos);
    this.buf = novosBuffersFruto(this.total);
    this.desenho = { matrizes: new Float32Array(this.total * 16), cores: new Float32Array(this.total * 3), bases: new Float32Array(this.total * 4), hastes: new Float32Array(this.total * 3), destaques: new Float32Array(this.total), oclusoes: new Float32Array(this.total) };
    const base = cogumelos ? geometriaCogumelo() : geometriaFruto();
    const geo = new THREE.BufferGeometry();
    for (const nome of Object.keys(base.attributes)) geo.setAttribute(nome, base.attributes[nome]);
    this.atribBase = new THREE.InstancedBufferAttribute(this.desenho.bases, 4);
    geo.setAttribute('aBase', this.atribBase);
    this.atribHaste = new THREE.InstancedBufferAttribute(this.desenho.hastes, 3);
    geo.setAttribute('aHaste', this.atribHaste);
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
    camadaDaMalha.set(malha, this);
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
    if (fracaoAgora !== null) this.atualizar(fracaoAgora);
    else this.aplicarContagem(0);
  }

  atualizar(fracao: number): void {
    this.aplicarContagem(preencherFrutos(this.pontos, fracao, this.buf, undefined, this.cogumelos, QUEDAS, CAINDO.size > 0 ? caindoAgora : null, QUEIMA.size > 0 ? galhoQueimado : null, COMIDOS.tamanho > 0 ? foiComido : null, this.aceso && this.estaAceso));
  }

  /** O alvo do ícone, se é daqui; `null`, nenhum. */
  acender(f: Comivel | null): void {
    const meu = f?.chunk === this.malha.parent ? f : null, antes = this.aceso;
    this.aceso = meu;
    if (fracaoAgora !== null && antes !== meu && !(antes && meu && mesmoFruto(antes, meu))) this.atualizar(fracaoAgora);
  }
  private readonly estaAceso = (s: number, x: number, z: number): boolean => !!this.aceso && mesmoFruto(this.aceso, { semente: s, x, z });

  /** O que se come ao alcance do ponto (m, cena), em `saida`. */
  aoAlcance(x: number, y: number, z: number, ate: Alcance, saida: Comivel[]): void {
    if (this.malha.parent === null || fracaoAgora === null) return;
    this.malha.updateWorldMatrix(true, false);
    const m = this.malha.matrixWorld, p = _q.set(x, y, z).applyMatrix4(_inv.copy(m).invert()), r = this.malha.geometry.boundingSphere;
    if (r && Math.hypot(r.center.x - p.x, r.center.z - p.z) > r.radius + ate.alcance_m) return;
    for (const a of aoAlcance(this.pontos, fracaoAgora, p.x, p.y, p.z, ate, ESPECIES_FRUTO, COMIDOS, [], QUEDAS, QUEIMA.size > 0 ? galhoQueimado : null, this.cogumelos)) {
      const { x: ox, y: oy, z: oz } = _q.set(a.onde.x, a.onde.y, a.onde.z).applyMatrix4(m);
      saida.push({ ...a, onde: { x: ox, y: oy, z: oz }, chunk: this.malha.parent });
    }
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

  /** Alguma planta com fruto desta camada está numa das células (`chaveCelula`)? */
  temEm(celulas: ReadonlySet<string>): boolean {
    if (!this.celulas) {
      this.celulas = new Set();
      for (let o = 0; o + PASSO_FRUTO <= this.pontos.length; o += PASSO_FRUTO) this.celulas.add(chaveCelula(this.pontos[o + 6], this.pontos[o + 8]));
    }
    for (const c of celulas) if (this.celulas.has(c)) return true;
    return false;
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
   * galho (os que ainda não caíram). Devolve quantos caíram.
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
      if (QUEIMA.size > 0 && galhoQueimado(p[o + 6], p[o + 8], s, fen.naCopa)) continue;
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

  /** A planta em `(x, z)` (do chunk) saiu: o que o calendário já tinha posto no chão fica, com a idade que tem. */
  largar(x: number, z: number, fracao: number): void {
    const p = this.pontos;
    for (let o = 0; o + PASSO_FRUTO <= p.length; o += PASSO_FRUTO) {
      if (Math.hypot(p[o + 6] - x, p[o + 8] - z) > MESMA_BASE_M) continue;
      const fen = fenologiaDe(p[o + 10]), s = p[o + 11] | 0;
      if (!fen) continue;
      const { fase } = estadoAgora(fen, fracao, s, p[o], p[o + 2], QUEDAS);
      // O que o fogo já tinha levado não volta.
      if ((fase === 'chao' || fase === 'podre') && !foiComOGalho(p, o, fen, fase, fracao, galhoQueimado, QUEDAS)) QUEDAS.largar(s, p[o], p[o + 2], fracao);
    }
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

  private aplicarContagem(n: number): void {
    this.visiveis = n;
    this.sujo = true;
    // Antes do primeiro recorte (a malha nova sobe à placa inteira, `subida_adiantada`), todos os visíveis.
    // Depois dele quem copia é o recorte, que vem antes de todo desenho; sem fruto ele nem roda, e a malha se apaga aqui.
    if (this.geracao < 0) this.copiarTodos();
    else if (n === 0) this.subir((this.naVista = 0));
  }

  /** A malha com todos os visíveis do calendário, na ordem dele (o caminho de antes). */
  private copiarTodos(): void {
    const n = this.visiveis, d = this.desenho, b = this.buf;
    d.matrizes.set(b.matrizes.subarray(0, n * 16));
    d.cores.set(b.cores.subarray(0, n * 3));
    d.bases.set(b.bases.subarray(0, n * 4)); d.hastes.set(b.hastes.subarray(0, n * 3));
    d.destaques.set(b.destaques.subarray(0, n));
    d.oclusoes.set(b.oclusoes.subarray(0, n));
    this.selecao = null;
    this.naVista = n;
    this.subir(n);
  }

  private subir(n: number): void {
    this.malha.count = n;
    this.malha.visible = n > 0;
    subirAte(this.malha.instanceMatrix, n);
    subirAte(this.malha.instanceColor, n);
    subirAte(this.atribBase, n);
    subirAte(this.atribHaste, n);
    subirAte(this.atribDestaque, n);
    subirAte(this.atribOclusao, n);
  }

  /**
   * Lote 6: a malha fica só com os frutos cuja esfera (+ `FOLGA_RECORTE_FRUTO`)
   * toca a vista, na MESMA ordem do calendário; fruto fora da vista não pinta
   * pixel, então a imagem é a mesma. Só sobe os buffers quando a seleção muda;
   * com a vista e os frutos parados, nada se testa.
   */
  recortar(vista: PlanosDaVista): void {
    const n = this.visiveis;
    if (n === 0) return;
    const m = this.malha.matrixWorld.elements;
    let andou = false;
    for (let i = 0; i < 16; i++) if (m[i] !== this.mundo[i]) { andou = true; break; }
    if (!this.sujo && !andou && vista.geracao === this.geracao) return;
    if (this.sujo || andou) this.refazerEsferas(n);
    this.geracao = vista.geracao;
    const e = this.esferas, p = vista.planos;
    let sel = this.selecao;
    if (sel === null || sel.length < n) sel = new Int32Array(this.total);
    let k = 0, mudou = this.sujo || this.selecao === null;
    for (let i = 0; i < n; i++) {
      const o = i * 4;
      if (classificar(p, e[o], e[o + 1], e[o + 2], e[o + 3]) < 0) continue;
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
      d.hastes.set(src.hastes.subarray(i * 3, i * 3 + 3), j * 3);
      d.destaques[j] = src.destaques[i];
      d.oclusoes[j] = src.oclusoes[i];
    }
    this.naVista = k;
    estadoRecorteFrutos.subidas++;
    this.subir(k);
  }

  private refazerEsferas(n: number): void {
    if (this.esferas.length === 0) this.esferas = new Float64Array(this.total * 4);
    const m = this.malha.matrixWorld.elements, b = this.buf.matrizes, e = this.esferas;
    this.mundo.set(m);
    const escalaMundo = this.malha.matrixWorld.getMaxScaleOnAxis();
    for (let i = 0; i < n; i++) {
      const o = i * 16, x = b[o + 12], y = b[o + 13], z = b[o + 14];
      e[i * 4] = m[0] * x + m[4] * y + m[8] * z + m[12];
      e[i * 4 + 1] = m[1] * x + m[5] * y + m[9] * z + m[13];
      e[i * 4 + 2] = m[2] * x + m[6] * y + m[10] * z + m[14];
      const r2 = Math.max(
        b[o] * b[o] + b[o + 1] * b[o + 1] + b[o + 2] * b[o + 2],
        b[o + 4] * b[o + 4] + b[o + 5] * b[o + 5] + b[o + 6] * b[o + 6],
        b[o + 8] * b[o + 8] + b[o + 9] * b[o + 9] + b[o + 10] * b[o + 10],
      );
      e[i * 4 + 3] = Math.sqrt(r2) * 1.2 * escalaMundo + FOLGA_RECORTE_FRUTO;
    }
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
      if (nome !== 'aBase' && nome !== 'aHaste' && nome !== 'aDestaque' && nome !== 'aOclusaoFruto') geo.deleteAttribute(nome);
    }
    geo.dispose();
  }
}

/**
 * O que o fogo deixou de cada célula: a copa e o arbusto, em degraus de 1/20 e
 * parados abaixo de meia copa (ali já não há fruto), para refazer poucas vezes.
 */
const QUEIMA = new Map<string, { copa: number; arbusto: number }>();
const chaveCelula = (x: number, z: number): string => `${Math.floor(x)},${Math.floor(z)}`;
const degrau = (v: number): number => Math.round(Math.max(0.5, v) * 20) / 20;
const galhoQueimado: GalhoQueimado = (x, z, s, naCopa) => {
  const q = QUEIMA.get(chaveCelula(x, z));
  return !!q && frutoQueimado(naCopa ? q.copa : q.arbusto, s);
};

/** O estado do fogo por célula de mundo (`x,z`), do `fogo_view`: refaz só as camadas com planta que mudou. */
export function queimarFrutos(celulas: ReadonlyMap<string, { copa: number; arbusto: number }>): void {
  if (!celulas.size && !QUEIMA.size) return;
  const mudaram = new Set<string>();
  for (const [chave, e] of celulas) {
    const copa = degrau(e.copa), arbusto = degrau(e.arbusto), antes = QUEIMA.get(chave);
    if (copa === (antes?.copa ?? 1) && arbusto === (antes?.arbusto ?? 1)) continue;
    mudaram.add(chave);
    if (copa === 1 && arbusto === 1) QUEIMA.delete(chave);
    else QUEIMA.set(chave, { copa, arbusto });
  }
  for (const chave of [...QUEIMA.keys()]) if (!celulas.has(chave)) { QUEIMA.delete(chave); mudaram.add(chave); }
  if (!mudaram.size || fracaoAgora === null) return;
  for (const c of vivas) if (c.temEm(mudaram)) c.atualizar(fracaoAgora);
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

// ------------------------------------------------------------ comer e acender
/** Um comível ao alcance, com o lugar na cena (m) e o chunk em que mora. */
export interface Comivel extends Achado { chunk: THREE.Object3D }
const foiComido = (s: number, x: number, z: number, fase: FaseFruto): boolean => COMIDOS.esconde(s, x, z, fase);
/** Tudo o que ela alcança com a boca. */
export function comidaAoAlcance(x: number, y: number, z: number, ate: Alcance): Comivel[] {
  const saida: Comivel[] = [];
  for (const c of vivas) c.aoAlcance(x, y, z, ate, saida);
  return saida;
}
/** Some da planta, e volta com o calendário. */
export function comerFruto(f: Comivel): void {
  if (fracaoAgora === null) return;
  COMIDOS.marcar(f.semente, f.x, f.z, fracaoAgora);
  // os frutos e os cogumelos de um chunk são camadas dele
  for (const c of vivas) if (c.malha.parent === f.chunk) c.atualizar(fracaoAgora);
}
/** Só um aceso por vez; `null`, nenhum. */
export function acenderFruto(f: Comivel | null): void {
  for (const c of vivas) c.acender(f);
}
/** (teste) Todo comido volta agora. */
export function devolverComidos(): number {
  const n = COMIDOS.tamanho;
  COMIDOS.limpar();
  refazerFrutos();
  return n;
}

const _inv = new THREE.Matrix4();

/** E3c: uma árvore de fruto de um chunk (coordenadas do chunk) e os offsets dos frutos dela no buffer. */
interface ArvoreCamada { chave: string; x: number; z: number; frutos: number[] }

const _vista = new PlanosDaVista();

/** Medição do recorte dos frutos (último quadro). */
export const estadoRecorteFrutos = { visiveis: 0, naVista: 0, subidas: 0 };

/**
 * Lote 6: recorta os frutos das camadas de `cena` pela vista da `camera`
 * (antes do percurso do three: o `onBeforeRender` da cena). O chunk que o
 * recorte de chunks (L3.2) já tirou da vista fica como está.
 */
export function recortarFrutos(cena: THREE.Object3D, camera: THREE.Camera): void {
  estadoRecorteFrutos.visiveis = estadoRecorteFrutos.naVista = 0;
  _vista.atualizar(camera);
  percorrerTipo(cena, _camadas, recortarCamada);
}

function recortarCamada(c: Camada): void {
  c.recortar(_vista);
  estadoRecorteFrutos.visiveis += c.visiveis;
  estadoRecorteFrutos.naVista += c.naVista;
}

/** Liga o recorte dos frutos aos desenhos de `cena` com a câmera principal. */
export function ligarRecorteDeFrutos(cena: THREE.Scene, cameraPrincipal: () => THREE.Camera | null): void {
  const antes = cena.onBeforeRender;
  cena.onBeforeRender = function (this: THREE.Scene, ...args: Parameters<THREE.Object3D['onBeforeRender']>): void {
    antes.apply(this, args);
    const camera = args[2];
    if (camera === cameraPrincipal()) recortarFrutos(cena, camera);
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
  fracaoAgora = fracao;
  if (CAINDO.size > 0) animarQuedas(fracao);
  if (ultimaFracao !== null) {
    let d = Math.abs(fracao - ultimaFracao);
    d = Math.min(d, 1 - d);
    if (d < PASSO_ATUALIZACAO) return;
  }
  ultimaFracao = fracao;
  COMIDOS.passar(fracao);
  for (const c of vivas) c.atualizar(fracao);
}

/** Refaz todas as camadas (o botão de teste FRUTOS mudou a fase por fora). */
export function refazerFrutos(): void {
  if (fracaoAgora === null) return;
  for (const c of vivas) c.atualizar(fracaoAgora);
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

/** Até onde (m) a base guardada no fruto é a da árvore. */
const MESMA_BASE_M = 0.3;
/** A árvore em `(x, z)` (m, cena) foi cortada: os frutos do chão ficam; os do galho vão com ela (`queimarFrutos`). */
export function largarFrutos(x: number, z: number): void {
  if (fracaoAgora === null) return;
  for (const c of vivas) {
    const loc = c.paraLocal(x, z, _q);
    if (loc) c.largar(loc.x, loc.z, fracaoAgora);
  }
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
  // A queda foi marcada em `fracao`: refeita na do último passo, ela estaria no futuro e o fruto sumiria.
  fracaoAgora = fracao;
  for (const c of refazer) c.atualizar(fracao);
  return caidos;
}

/** E3c (teste): todo comível bom no chão fica podre agora. Devolve quantos. */
export function apodrecerFrutosDoChao(fracao: number): number {
  let n = 0;
  for (const c of vivas) n += c.apodrecer(fracao);
  for (const c of vivas) c.atualizar(fracao);
  return n;
}
