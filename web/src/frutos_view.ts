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
 */

import * as THREE from 'three';
import { ligarVentoCopa, topoVentoCopa, type WindUniforms } from './world';
import type { UniformesVentoPorte } from './pendulo_view';
import { novosBuffersFruto, PASSO_FRUTO, preencherFrutos, type BuffersFruto } from './sim/frutos';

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

export function criarMaterialFruto(wind: WindUniforms, vento?: UniformesVentoPorte): THREE.MeshLambertMaterial {
  const mat = new THREE.MeshLambertMaterial({ color: 0xffffff });
  mat.name = 'fruto';
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uWindTime = wind.time;
    shader.uniforms.uWindDir = wind.dir;
    shader.uniforms.uWindForce = wind.force;
    if (vento) ligarVentoCopa(shader.uniforms, wind, vento);
    shader.vertexShader =
      'uniform float uWindTime;\nuniform vec2 uWindDir;\nuniform float uWindForce;\nattribute vec4 aBase;\n' +
      (vento ? topoVentoCopa(shader.vertexShader, true) : '') +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        #ifdef USE_INSTANCING
        if (aBase.w > 0.0) {
          // A mesma conta da copa rígida (world.makeLeafMaterial), em metros do mundo.
          vec3 baseCopa = aBase.xyz;
          float hCopa = clamp(baseCopa.y / 6.0, 0.0, 1.0);
          float forcaLimitada = min(uWindForce, 1.6);
          float forcaTronco = clamp((uWindForce - 0.35) / 1.2, 0.0, 1.0) * 0.85;
          // V3b: o vaivém e a brisa da copa (sim/vento_copa), a mesma conta.
          float ondaCopa = ${vento ? 'copaOnda(baseCopa)' : '0.75 + 0.25 * sin(uWindTime * 1.0 + baseCopa.x * 0.45 + baseCopa.z * 0.33)'};
          float windSway = forcaTronco * hCopa * hCopa * ondaCopa
            + sin(uWindTime * 1.6 + baseCopa.x * 0.5 + baseCopa.z * 0.4) * 0.1 * forcaLimitada;
          vec2 dirV = length(uWindDir) > 0.0001 ? normalize(uWindDir) : vec2(0.0);
          vec2 desl = dirV * (windSway * aBase.w${vento ? ' + copaBrisa(baseCopa.xz)' : ''});
          transformed.xz += desl / vec2(instanceMatrix[0][0], instanceMatrix[2][2]);
        }
        #endif`,
      );
  };
  mat.customProgramCacheKey = () => (vento ? 'fruto-vento-copa' : 'fruto-vento');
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

class Camada implements CamadaFruto {
  readonly malha: THREE.InstancedMesh;
  readonly total: number;
  visiveis = 0;
  private readonly buf: BuffersFruto;
  private readonly atribBase: THREE.InstancedBufferAttribute;

  constructor(private readonly pontos: Float32Array, material: THREE.Material) {
    this.total = Math.floor(pontos.length / PASSO_FRUTO);
    this.buf = novosBuffersFruto(this.total);
    const base = geometriaFruto();
    const geo = new THREE.BufferGeometry();
    for (const nome of Object.keys(base.attributes)) geo.setAttribute(nome, base.attributes[nome]);
    this.atribBase = new THREE.InstancedBufferAttribute(this.buf.bases, 4);
    geo.setAttribute('aBase', this.atribBase);
    const malha = new THREE.InstancedMesh(geo, material, this.total);
    malha.name = 'frutos';
    malha.userData = { tipo: 'fruto', total: this.total };
    malha.instanceMatrix = new THREE.InstancedBufferAttribute(this.buf.matrizes, 16);
    malha.instanceColor = new THREE.InstancedBufferAttribute(this.buf.cores, 3);
    malha.castShadow = false;
    malha.receiveShadow = true;
    // A esfera de todos os lugares possíveis (galho e chão): fica fixa.
    geo.boundingSphere = esferaDosPontos(pontos);
    malha.boundingSphere = geo.boundingSphere.clone();
    malha.frustumCulled = true;
    this.malha = malha;
    if (ultimaFracao !== null) this.atualizar(ultimaFracao);
    else this.aplicarContagem(0);
  }

  atualizar(fracao: number): void {
    this.aplicarContagem(preencherFrutos(this.pontos, fracao, this.buf));
    this.malha.instanceMatrix.needsUpdate = true;
    if (this.malha.instanceColor) this.malha.instanceColor.needsUpdate = true;
    this.atribBase.needsUpdate = true;
  }

  private aplicarContagem(n: number): void {
    this.visiveis = n;
    this.malha.count = n;
    this.malha.visible = n > 0;
  }

  descartar(): void {
    vivas.delete(this);
    this.malha.removeFromParent();
    this.malha.dispose();
    // Só o atributo próprio; posição e normal são da geometria compartilhada.
    this.malha.geometry.dispose();
  }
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

/** A camada de um chunk, ou `null` se o chunk não tem fruto possível. */
export function criarCamadaFruto(pontos: Float32Array, material: THREE.Material): CamadaFruto | null {
  if (pontos.length < PASSO_FRUTO) return null;
  const c = new Camada(pontos, material);
  vivas.add(c);
  return c;
}

/**
 * Chamado a cada quadro com a fração do ano (`sim/frutos.fracaoDoAno`):
 * reescreve as camadas só quando o calendário anda um passo (ou volta, no
 * pulo de estação do menu).
 */
export function atualizarFrutos(fracao: number): void {
  if (ultimaFracao !== null) {
    let d = Math.abs(fracao - ultimaFracao);
    d = Math.min(d, 1 - d);
    if (d < PASSO_ATUALIZACAO) return;
  }
  ultimaFracao = fracao;
  for (const c of vivas) c.atualizar(fracao);
}

/** Medição: camadas vivas, frutos visíveis e triângulos deles. */
export function medirFrutos(): { camadas: number; desenhos: number; visiveis: number; triangulos: number } {
  let desenhos = 0, visiveis = 0;
  for (const c of vivas) {
    if (c.visiveis > 0) desenhos++;
    visiveis += c.visiveis;
  }
  return { camadas: vivas.size, desenhos, visiveis, triangulos: visiveis * TRIANGULOS_POR_FRUTO };
}
