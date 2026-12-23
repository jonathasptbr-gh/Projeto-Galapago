import * as THREE from 'three';
import { compactarGeometria } from './atributos_compactos';
import { comSombraDeNuvens, type NuvensUniforms } from './nuvens';
import { definirVolumeDeRecorte } from './recorte_chunks';
import { encadearRemendo, remendar } from './remendo';
import { SOMBRA_UMA_AMOSTRA } from './sombra_amostras';
import { invalidarSombra } from './sombra_cache';
import { CARTAO_PEDRA, CHAO_PEDRAS, LADO_TRECHO, TRECHOS_PEDRAS, VARIANTES_CARTAO_PEDRA, type LotePedras } from './sim/mapa/chao_pedras';
import { GLSL_PASSAGEM } from './sim/passagem';
import { ABRE_TRILHA, PASSO_FORA } from './sim/trilha_baixa';
import { MAX_SOLTAS, PedrasSoltas, type ChaoDasPedras, type PassoDaCriatura } from './sim/pedras_soltas';
import { TAMANHO_CHUNK } from './sim/mapa/campo';
import { CELULA_CARTAO, PE_CARTAO, TOM_MINIMO, atlasDasPedras, malhaDoChao } from './sim/pedra_cartao';

/**
 * CHÃO DE PEDRAS NA TELA (MA3b): os cartões de pedra miúda e as pedras de malha
 * do lote (`sim/mapa/chao_pedras`), no grupo `chao-pedras` dentro da grama do
 * chunk. Usa os uniforms da grama (o splat com neve, umidade e pegada) e nasce,
 * some e se refaz com ela.
 *
 * O CARTÃO vira de frente para a câmera e é iluminado pela NORMAL gravada no
 * atlas: o sol da hora clareia uma face e escurece a outra de cada pedra. Na
 * profundidade ele segue o chão embaixo dele (o plano da encosta, na matriz),
 * só um pouco à frente: não afunda na subida nem flutua na descida, e a pedra
 * da frente cobre a de trás.
 */

export interface SistemaPedras {
  /** As malhas de um lote; `origem` é o canto de mundo do chunk. */
  malhas(lote: LotePedras, origem: readonly [number, number]): { grupo: THREE.Group; soltar(): void };
  /** Uma instância de tamanho zero de cada camada, para compilar os programas no boot. */
  aquecer(): { grupo: THREE.Group; soltar(): void };
}

/** Os grupos vivos, para o botão de ⚙ esconder e mostrar sem recarregar. */
const vivos = new Set<THREE.Group>();

/** Liga e desliga o chão de pedras (⚙ › CHÃO DE PEDRAS). */
export function mostrarChaoPedras(ligado: boolean): void {
  if (CHAO_PEDRAS.ligado === ligado) return;
  CHAO_PEDRAS.ligado = ligado;
  for (const g of vivos) g.visible = ligado;
  invalidarSombra('chao-pedras');
}

/** Altura do cartão em larguras. */
const ALTO_CARTAO = CELULA_CARTAO[1] / CELULA_CARTAO[0];
/** Quanto (em larguras) o cartão fica à frente do chão, e quanto o alto dele se destaca mais. */
const FRENTE = 0.16;
const DESTACA = 0.5;
/** Abaixo disto (cosseno entre a vista e o chão) o plano da encosta não puxa mais o cartão: chão visto de raspão. */
const RASPAO = 0.3;
/** A cor da sombra de contato, em vezes a da terra. */
const ESCURO_PE = 0.45;
/** Quanto (rad) o cartão tomba para um lado ou outro: o mesmo desenho não repete a mesma linha. */
const TOMBA = 0.45;
/** Recorte do cartão. */
const ALFA = 0.45;
/** Quanto (u) a caixa do trecho passa das posições: a meia largura do maior cartão e da maior pedra. */
const FOLGA = 0.8;

const DECL = `uniform sampler2D tSplat;
uniform vec2 uChaoOrigem;
uniform vec2 uChaoTam;
varying vec3 vPedra;
varying vec4 vPedraSolo;
vec4 soloEm(vec2 q) { return texture2D(tSplat, (q - uChaoOrigem) / max(uChaoTam, vec2(0.001))); }
`;
const LER_SOLO = 'vPedraSolo = soloEm((modelMatrix * vec4(instanceMatrix[3].xyz, 1.0)).xz);';

/**
 * O RASTRO: a pegada do splat (a mesma que penteia a grama) abre o pedrisco
 * para fora do caminho (`ABRE` u) e o afunda (`AFUNDA` da largura), e a
 * passagem do corpo o sacode na hora (`SACODE` u).
 */
const ABRE = 0.16;
const AFUNDA = 0.42;
const SACODE = 0.07;

const CARTAO_VERTICE_DECL = `${DECL}${GLSL_PASSAGEM}varying vec2 vPedraUv;
varying vec3 vPedraLado;
`;
const CARTAO_VERTICE = `#include <begin_vertex>
      vPedra = vec3(0.0);
      #ifdef USE_INSTANCING_COLOR
        vPedra = instanceColor;
      #endif
      #ifdef USE_INSTANCING
      {
        float pdLado = fract(vPedra.x) < 0.25 ? 1.0 : -1.0;
        float pdQual = floor(vPedra.x);
        float pdLinha = floor(pdQual / ${VARIANTES_CARTAO_PEDRA.toFixed(1)});
        float pdTomba = (fract(vPedra.y * 23.7) - 0.5) * ${(2 * TOMBA).toFixed(2)};
        vec2 pdGiro = vec2(cos(pdTomba), sin(pdTomba));
        vec2 pdPlano = vec2(position.x * pdGiro.x - position.y * pdGiro.y, position.x * pdGiro.y + position.y * pdGiro.x);
        vPedraLado = vec3(pdLado, pdGiro);
        vPedraUv = vec2((pdQual - pdLinha * ${VARIANTES_CARTAO_PEDRA.toFixed(1)} + 0.5 + position.x * pdLado) / ${VARIANTES_CARTAO_PEDRA.toFixed(1)}, (pdLinha + uv.y) / ${Object.keys(CARTAO_PEDRA).length.toFixed(1)});
        vec3 pdDireita = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
        vec3 pdCima = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
        vec3 pdFrente = vec3(viewMatrix[0][2], viewMatrix[1][2], viewMatrix[2][2]);
        mat3 pdRot = mat3(instanceMatrix[0].xyz, instanceMatrix[1].xyz, instanceMatrix[2].xyz);
        float pdLargo = max(length(pdRot[1]), 1e-4);
        vec3 pdNormal = pdRot[1] / pdLargo;
        vec3 pdPonto = pdDireita * pdPlano.x + pdCima * pdPlano.y;
        // Sobre o plano do chão, na linha da vista; o alto do cartão fica mais à frente dele.
        float pdChao = -dot(pdPonto, pdNormal) / max(dot(pdFrente, pdNormal), ${RASPAO.toFixed(2)});
        pdPonto += pdFrente * (pdChao * mix(1.0, ${(1 - DESTACA).toFixed(2)}, step(0.0, pdPlano.y)) + ${FRENTE.toFixed(2)});
        ${LER_SOLO}
        vec2 pdBase = (modelMatrix * vec4(instanceMatrix[3].xyz, 1.0)).xz, pdPassa;
        vec2 pdLarga = passagemEm(pdBase, pdPassa);
        vec2 pdMexe = pdPassa * ${SACODE.toFixed(2)};
        // Enquanto o corpo está em cima a pegada espera, como na grama: o carimbo da pata não dá tranco.
        float pdPisada = smoothstep(${ABRE_TRILHA[0].toFixed(2)}, ${ABRE_TRILHA[1].toFixed(2)}, vPedraSolo.a) * (1.0 - min(1.0, length(pdLarga)));
        if (pdPisada > 0.0) {
          const vec2 pdD = vec2(${PASSO_FORA.toFixed(2)}, 0.0);
          vec2 pdFora = vec2(soloEm(pdBase - pdD.xy).a - soloEm(pdBase + pdD.xy).a, soloEm(pdBase - pdD.yx).a - soloEm(pdBase + pdD.yx).a);
          // No miolo, onde a pegada é plana, cada pedra vai para um lado.
          float pdLadoFora = 6.2832 * fract(vPedra.y * 51.3);
          pdMexe += normalize(pdFora + 0.04 * vec2(cos(pdLadoFora), sin(pdLadoFora)) + vec2(1e-4, 0.0)) * (${ABRE.toFixed(2)} * pdPisada);
        }
        // Sob o corpo e no caminho ela fica mais baixa: não cobre as patas.
        pdPonto *= 1.0 - ${AFUNDA.toFixed(2)} * min(1.0, pdPisada + length(pdLarga));
        // Rente à encosta: o que anda no plano sobe ou desce com ela.
        pdPonto += vec3(pdMexe.x, -dot(pdNormal.xz, pdMexe) / max(pdNormal.y, 0.2), pdMexe.y) / pdLargo;
        transformed = (pdPonto * pdRot) / pdLargo;
      }
      #endif`;

/** A cor da pedra: do escuro ao claro pelo tom, puxada para a terra, molhada e com neve por cima. */
const FRAGMENTO_DECL = `uniform vec3 uPedraClara;
uniform vec3 uPedraEscura;
uniform vec3 uPedraQuente;
uniform vec3 uPedraTerra;
varying vec3 vPedra;
varying vec4 vPedraSolo;
vec3 corDaPedra(float tom, float paraCima) {
  vec3 cor = mix(uPedraEscura, uPedraClara, clamp(tom * (0.75 + 0.5 * vPedra.y), 0.0, 1.0));
  cor = mix(cor, cor * uPedraQuente, fract(vPedra.y * 7.31));
  cor = mix(cor, uPedraTerra, clamp(max(vPedra.z, 0.0) * 0.75 + 0.4 * (1.0 - smoothstep(0.15, 0.5, tom)), 0.0, 0.9));
  // Molhada: pela chuva no chão ou pela água ao lado (z negativo).
  cor *= 1.0 - max(0.35 * vPedraSolo.g, 0.45 * clamp(-vPedra.z, 0.0, 1.0));
  return mix(cor, vec3(0.9, 0.94, 1.0), smoothstep(0.12, 0.4, vPedraSolo.r) * smoothstep(0.2, 0.6, paraCima));
}
`;
const CARTAO_FRAGMENTO_DECL = `uniform sampler2D tPedras;
varying vec2 vPedraUv;
varying vec3 vPedraLado;
${FRAGMENTO_DECL}`;
const CARTAO_FRAGMENTO = `vec4 pdTexel = texture2D(tPedras, vPedraUv, -0.4);
      if (pdTexel.a < ${ALFA.toFixed(2)}) discard;
      vec3 pdVista = vec3((pdTexel.r * 2.0 - 1.0) * vPedraLado.x, pdTexel.g * 2.0 - 1.0, 0.0);
      pdVista.xy = vec2(pdVista.x * vPedraLado.y - pdVista.y * vPedraLado.z, pdVista.x * vPedraLado.z + pdVista.y * vPedraLado.y);
      pdVista.z = sqrt(max(0.0, 1.0 - dot(pdVista.xy, pdVista.xy)));
      diffuseColor.rgb = corDaPedra(pdTexel.b, dot(pdVista, (viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz));
      // A sombra de contato: o chão escuro onde a pedra encosta (na neve, azulado).
      vec3 pdPe = mix(uPedraTerra * ${ESCURO_PE.toFixed(2)}, vec3(0.62, 0.68, 0.78), smoothstep(0.12, 0.4, vPedraSolo.r));
      diffuseColor.rgb = mix(pdPe, diffuseColor.rgb, smoothstep(0.02, ${TOM_MINIMO.toFixed(2)}, pdTexel.b));`;
const CARTAO_NORMAL = `vec3 normal = normalize(pdVista);
      vec3 nonPerturbedNormal = normal;`;

const MALHA_VERTICE_DECL = `${DECL}attribute float aTomPedra;
varying float vPedraTom;
`;
const MALHA_VERTICE = `#include <begin_vertex>
      vPedra = vec3(0.0);
      #ifdef USE_INSTANCING_COLOR
        vPedra = instanceColor;
      #endif
      vPedraTom = aTomPedra;
      #ifdef USE_INSTANCING
        // O pé escuro: a altura do vértice sobre o meio da pedra, já na posição em que ela caiu.
        vPedraTom *= mix(0.35, 1.0, smoothstep(-0.55, 0.3, (mat3(instanceMatrix) * position).y / max(length(vec3(instanceMatrix[0].y, instanceMatrix[1].y, instanceMatrix[2].y)), 1e-4)));
        ${LER_SOLO}
      #endif`;
const MALHA_FRAGMENTO_DECL = `varying float vPedraTom;
${FRAGMENTO_DECL}`;
const MALHA_FRAGMENTO = `diffuseColor.rgb = corDaPedra(vPedraTom, dot(normalize(vNormal), (viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz));`;

function texturaDasPedras(): THREE.DataTexture {
  const a = atlasDasPedras();
  const tex = new THREE.DataTexture(a.dados, a.largura, a.altura, THREE.RGBAFormat);
  tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  return tex;
}

/** O quadrado do cartão: `position` em larguras, com o pé das pedras na origem. */
function geometriaCartaoPedra(): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry(), y0 = -PE_CARTAO * ALTO_CARTAO, y1 = y0 + ALTO_CARTAO;
  g.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, y0, 0, 0.5, y0, 0, 0.5, y1, 0, -0.5, y1, 0], 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0], 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  return compactarGeometria(g);
}

/** Os uniforms comuns: os vivos da grama e as cores das pedras. */
function uniformsDasPedras(daGrama: Record<string, THREE.IUniform>): Record<string, THREE.IUniform> {
  const cor = (hex: string): THREE.IUniform => ({ value: new THREE.Color(hex) });
  return {
    tSplat: daGrama.tSplat, uChaoOrigem: daGrama.uChaoOrigem, uChaoTam: daGrama.uChaoTam,
    uPassagem: daGrama.uPassagem, uPassagemCaixa: daGrama.uPassagemCaixa, uPassagemGrupos: daGrama.uPassagemGrupos,
    // As cores das pedras de `sim/pedra_malha` e a da terra ao pé delas.
    uPedraClara: cor('#bdb8ab'), uPedraEscura: cor('#4f4b48'), uPedraTerra: cor('#5a4a37'),
    uPedraQuente: { value: new THREE.Vector3(1.08, 0.97, 0.84) },
  };
}

/** O material e a geometria da pedra de malha (a do chão e a que rola). */
function pedraDeMalha(uniforms: Record<string, THREE.IUniform>, nuvens?: NuvensUniforms): { mat: THREE.Material; geo: THREE.BufferGeometry } {
  const mat = new THREE.MeshLambertMaterial(), m = malhaDoChao(), geo = new THREE.BufferGeometry();
  mat.name = 'chao-pedra-malha';
  if (nuvens) comSombraDeNuvens(mat, nuvens);
  encadearRemendo(mat, 'chao-pedra-malha', (shader) => remendar(shader, {
    uniforms,
    verticeDecl: MALHA_VERTICE_DECL,
    vertice: [['#include <begin_vertex>', MALHA_VERTICE]],
    fragmentoDecl: MALHA_FRAGMENTO_DECL,
    fragmento: [['#include <color_fragment>', MALHA_FRAGMENTO]],
  }));
  geo.setAttribute('position', new THREE.Float32BufferAttribute(m.v, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(m.n, 3));
  geo.setAttribute('aTomPedra', new THREE.Float32BufferAttribute(m.tom, 1));
  return { mat, geo: compactarGeometria(geo) };
}

/** As pedras em movimento (`sim/pedras_soltas`): uma malha só, fora da cena quando não há nenhuma. */
export class PedrasSoltasView {
  readonly sim = new PedrasSoltas();
  private readonly malha: THREE.InstancedMesh;

  constructor(cena: THREE.Object3D, daGrama: Record<string, THREE.IUniform>, nuvens?: NuvensUniforms) {
    const { mat, geo } = pedraDeMalha(uniformsDasPedras(daGrama), nuvens);
    const m = (this.malha = new THREE.InstancedMesh(geo, mat, 0));
    m.name = 'pedra-chao-solta';
    m.count = MAX_SOLTAS;
    m.instanceMatrix = new THREE.InstancedBufferAttribute(this.sim.matrizes, 16).setUsage(THREE.DynamicDrawUsage);
    // Tons espalhados, um por vaga: a mesma conta dos lotes (`tonsPedras`).
    m.instanceColor = new THREE.InstancedBufferAttribute(Float32Array.from({ length: MAX_SOLTAS * 3 }, (_, i) => (i % 3 === 2 ? 0.1 : (i * 0.618034) % 1)), 3);
    m.receiveShadow = true;
    m.frustumCulled = false;
    m.visible = false;
    cena.add(m);
  }

  atualizar(dt: number, c: PassoDaCriatura, chao: ChaoDasPedras): void {
    this.sim.passo(dt, c, chao);
    if (this.sim.mudou) this.malha.instanceMatrix.needsUpdate = true;
    this.malha.visible = CHAO_PEDRAS.ligado && this.sim.vivas > 0;
  }
}

/** O sistema: um material e uma geometria por camada, para todos os chunks. */
export function criarSistemaPedras(daGrama: Record<string, THREE.IUniform>, nuvens?: NuvensUniforms): SistemaPedras {
  const uniforms = uniformsDasPedras(daGrama);
  let atlas: THREE.DataTexture | null = null;
  const matCartao = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide });
  matCartao.name = 'chao-pedra-cartao';
  if (nuvens) comSombraDeNuvens(matCartao, nuvens);
  encadearRemendo(matCartao, 'chao-pedra-cartao', (shader) => remendar(shader, {
    uniforms: { ...uniforms, tPedras: { value: (atlas ??= texturaDasPedras()) } },
    verticeDecl: CARTAO_VERTICE_DECL,
    vertice: [['#include <begin_vertex>', CARTAO_VERTICE]],
    fragmentoDecl: CARTAO_FRAGMENTO_DECL,
    fragmento: [
      ['#include <color_fragment>', CARTAO_FRAGMENTO],
      ['#include <normal_fragment_begin>', CARTAO_NORMAL],
      ['#include <shadowmap_pars_fragment>', SOMBRA_UMA_AMOSTRA],
    ],
  }));
  const geoCartao = geometriaCartaoPedra(), { mat: matPedra, geo: geoPedra } = pedraDeMalha(uniforms, nuvens);

  const malha = (nome: string, geo: THREE.BufferGeometry, mat: THREE.Material, matrizes: Float32Array, tons: Float32Array, de: number, ate: number, caixa: THREE.Box3): THREE.InstancedMesh => {
    // Nasce com 0 e recebe a vista do buffer do lote, sem cópia (como a grama).
    const m = new THREE.InstancedMesh(geo, mat, 0);
    m.name = nome;
    m.count = ate - de;
    m.instanceMatrix = new THREE.InstancedBufferAttribute(matrizes.subarray(de * 16, ate * 16), 16);
    m.instanceColor = new THREE.InstancedBufferAttribute(tons.subarray(de * 3, ate * 3), 3);
    m.receiveShadow = true;
    m.matrixAutoUpdate = false;
    m.updateMatrix();
    m.boundingBox = caixa;
    m.boundingSphere = caixa.getBoundingSphere(new THREE.Sphere());
    m.intersectsFrustum = function (this: THREE.InstancedMesh, f: THREE.Frustum): boolean {
      return f.intersectsBox(_caixa.copy(caixa).applyMatrix4(this.matrixWorld));
    };
    definirVolumeDeRecorte(m, { caixa: () => caixa, dono: m });
    return m;
  };

  const malhas: SistemaPedras['malhas'] = (lote, [x0, z0]) => {
    const grupo = new THREE.Group();
    grupo.name = 'chao-pedras';
    grupo.visible = CHAO_PEDRAS.ligado;
    grupo.matrixAutoUpdate = false;
    const todas: THREE.InstancedMesh[] = [], inteira = new THREE.Box3();
    for (let t = 0; t < TRECHOS_PEDRAS; t++) {
      const tx = x0 + t * LADO_TRECHO, baixo = lote.alturas[t * 2], alto = lote.alturas[t * 2 + 1];
      if (baixo > alto) continue;
      const caixa = new THREE.Box3(new THREE.Vector3(tx - FOLGA, baixo - FOLGA, z0 - FOLGA), new THREE.Vector3(tx + LADO_TRECHO + FOLGA, alto + FOLGA, z0 + TAMANHO_CHUNK + FOLGA));
      inteira.union(caixa);
      const [de, ate] = [lote.cortesCartoes[t], lote.cortesCartoes[t + 1]];
      if (ate > de) todas.push(malha(`pedrisco:${t}`, geoCartao, matCartao, lote.matrizesCartoes, lote.tonsCartoes, de, ate, caixa));
    }
    if (lote.tonsPedras.length) {
      const maiores = malha('pedra-chao', geoPedra, matPedra, lote.matrizesPedras, lote.tonsPedras, 0, lote.tonsPedras.length / 3, inteira);
      maiores.castShadow = true;
      todas.push(maiores);
    }
    if (todas.length) grupo.add(...todas);
    vivos.add(grupo);
    return { grupo, soltar: () => { vivos.delete(grupo); grupo.removeFromParent(); for (const m of todas) m.dispose(); } };
  };
  return {
    malhas,
    aquecer: () => {
      const a = malhas({
        matrizesCartoes: new Float32Array(16), tonsCartoes: new Float32Array(3), cortesCartoes: Uint32Array.of(0, 1, 1),
        matrizesPedras: new Float32Array(16), tonsPedras: new Float32Array(3), alturas: new Float32Array(TRECHOS_PEDRAS * 2),
      }, [0, 0]);
      // Desenha onde quer que a câmera esteja, e mesmo com o botão desligado.
      a.grupo.visible = true;
      a.grupo.traverse((o) => { o.frustumCulled = false; });
      return a;
    },
  };
}

const _caixa = new THREE.Box3();
