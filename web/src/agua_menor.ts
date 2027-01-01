/**
 * O miolo da água em 1/3 do lado da tela, nos dois modos. A cor da água é
 * `A + K × fundo`, e só essa conta, no fim, precisa do fundo. Então:
 *   1. `agua_prof`: a profundidade da cena vai a um alvo menor, a mais longe de cada bloco;
 *   2. a gêmea da lâmina (`AGUA_MENOR`) roda o programa inteiro ali e grava A, K, (desvio da refração, distância à margem) e,
 *      na quarta cor, a distância ao que sai da água, que o traço branco lê (`agua_traco`), e o rastro (`agua_dobra`);
 *   3. a lâmina (`AGUA_COMPOR`) lê tudo com filtro e o fundo no alvo da cena, recorta a margem pela distância e risca os dois.
 * Pedra, planta e animal cortam a água no pixel cheio, pela profundidade da cena. O texto dos programas é de `agua_relevo_view`.
 * A água plana grava outra coisa nas três primeiras, os campos dos desenhos dela, e não tem a quarta nem lê o fundo (`agua_plana`).
 */
import * as THREE from 'three';
import { aguaPlanaLigada, chavear, emOrdem, GRAVA_AGUA_PLANA } from './agua_plana';
import { ACIMA_MINIMO, GLSL_ACIMA_DO_LEITO, GLSL_CORES_DA_AGUA } from './agua_fundura';
import { GLSL_AGUA_HASH } from './beira_viva_view';
import { DOBRA_FAIXA, GLSL_DOBRA } from './agua_dobra';
import { CHAVE_DO_TRACO, FORCA_DO_TRACO, GLSL_TRACO, MARGEM_MAX_NO_ALVO, OBJETO_MAX_NO_ALVO } from './agua_traco';

/** Pixels da tela por pixel da água, em cada lado. */
export const FATOR_DA_AGUA = 3;

/** `fator` é o do quadro; 0: a água cheia, desenhada direto na cena. `escolha` só muda na comparação dos testes. */
export const aguaMenor = {
  escolha: FATOR_DA_AGUA,
  /** O perfil e o modo do quadro a aceitam. */
  cabe: false,
  fator: 0,
};

/** O maior desvio (inclinação da onda) que cabe no alvo: a corredeira passa de 0,5. */
const DESVIO_MAX = 0.8;
/** K passa de 1 na cáustica. */
const K_MAX = 1.7;
/** A distância à crista no alvo: de -`DOBRA_FAIXA` a `DOBRA_FAIXA`. */
const DOBRA_NO_ALVO = (2 * DOBRA_FAIXA).toFixed(2);
/** A distância à margem no alvo: de -0,1 u a `MARGEM_MAX_NO_ALVO`. */
const MARGEM_NO_ALVO = MARGEM_MAX_NO_ALVO + 0.1;

export const uniformsAguaMenor = {
  tAguaA: { value: null as THREE.Texture | null }, tAguaK: { value: null as THREE.Texture | null }, tAguaD: { value: null as THREE.Texture | null },
  /** r: até 0,5, a distância ao que sai da água; daí para cima, longe de tudo, a trilha de espuma. g: a distância à crista da dobra. b: a força dela. */
  tAguaT: { value: null as THREE.Texture | null },
};

export const DECLARA_AGUA_MENOR = `#ifdef AGUA_MENOR
layout(location = 1) out highp vec4 saiK;
layout(location = 2) out highp vec4 saiD;
#ifdef ${CHAVE_DO_TRACO}
layout(location = 3) out highp vec4 saiT;
#endif
vec3 kFundo = vec3(0.0);
vec2 desvioMenor = vec2(0.0);
float margemMenor = 1.0;
#endif
`;
/** O fim do fragmento da gêmea. O alfa é a cobertura: o pixel vazio não pesa no filtro. */
export const GRAVA_AGUA_MENOR = `#ifdef AGUA_MENOR
#ifdef AGUA_PLANA
  ${GRAVA_AGUA_PLANA}
#else
#ifdef USE_FOG
  kFundo *= 1.0 - fogFactor;
#endif
  saiK = vec4(kFundo / ${K_MAX}, gl_FragColor.a);
  saiD = vec4(desvioMenor / ${2 * DESVIO_MAX} + 0.5, (margemMenor + 0.1) / ${MARGEM_NO_ALVO.toFixed(2)}, gl_FragColor.a);
#ifdef ${CHAVE_DO_TRACO}
  saiT = vec4(tracoObjeto < ${OBJETO_MAX_NO_ALVO} ? tracoObjeto / ${2 * OBJETO_MAX_NO_ALVO} : 0.5 + 0.5 * trilhaForca * smoothstep(${OBJETO_MAX_NO_ALVO}, ${OBJETO_MAX_NO_ALVO + 0.1}, tracoObjeto), (dobraN + ${DOBRA_FAIXA}) / ${DOBRA_NO_ALVO}, dobraForca, gl_FragColor.a);
#endif
#endif
#endif`;

/** O fragmento da lâmina que compõe. Sem `discard`: a placa rejeita pela profundidade antes de rodar. */
export const FRAGMENTO_COMPOR = `#include <common>
#include <color_pars_fragment>
uniform float opacity;
uniform sampler2D tAguaFundo;
uniform vec2 uAguaTela;
uniform float uAguaRefracaoForca;
uniform sampler2D tAguaA;
uniform sampler2D tAguaK;
uniform sampler2D tAguaD;
uniform vec3 uAguaLuz;
uniform vec3 uAguaTurva;
uniform vec3 uAguaAbsorcaoTurva;
uniform vec3 uAguaCamPos;
uniform vec3 uAguaCamDir;
uniform float uAguaOlho;
varying vec3 vAguaMundo;
varying vec2 vAguaXZ;
varying float vProfAgua;
varying float vTurvoAgua;
varying vec3 vTintaAgua;
#ifdef BEIRA_POCA
uniform mat3 uAguaPoca;
#endif
${GLSL_CORES_DA_AGUA}${GLSL_ACIMA_DO_LEITO}#ifdef ${CHAVE_DO_TRACO}
#include <fog_pars_fragment>
uniform sampler2D tAguaT;
uniform float uAguaTempo;
varying vec4 vFluxoAgua;
#ifdef BEIRA_VIVA
varying vec3 vCorredeira;
#endif
${GLSL_AGUA_HASH}${GLSL_TRACO}${GLSL_DOBRA}#endif
void main() {
  vec2 uv = gl_FragCoord.xy / uAguaTela;
  vec4 d = texture2D(tAguaD, uv);
  float inv = 1.0 / max(d.a, 0.004);
  vec2 desvio = (d.rg * inv - 0.5) * ${2 * DESVIO_MAX} * uAguaRefracaoForca;
#ifdef ${CHAVE_DO_TRACO}
  vec3 riscos = texture2D(tAguaT, uv).rgb * inv;
  float dobra = riscos.g * ${DOBRA_NO_ALVO} - ${DOBRA_FAIXA};
  vec2 andaN = vec2(dFdx(dobra), dFdy(dobra)), andaP = fwidth(vAguaXZ);
  vec4 rastro = vec4(0.0);
  if (riscos.b > 0.004 || riscos.r > 0.502) {
    rastro = aguaRastro(dobra, riscos.b, riscos.r * 2.0 - 1.0, andaN, max(andaP.x, andaP.y), vAguaXZ, vFluxoAgua.xyz, uAguaTempo);
    desvio += rastro.xy / uAguaTela * step(0.001, uAguaRefracaoForca);
  }
#endif
  // Só o leito desvia (o alfa da cena o marca), como na água cheia.
  vec4 atras = aguaAtras(tAguaFundo, uAguaTela, uv, desvio);
  vec3 fundo = atras.rgb;
  float acima = aguaAcima(atras.a), turvo = clamp(vTurvoAgua, 0.0, 1.0), soTurva = turvo;
#ifdef BEIRA_POCA
  soTurva = max(soTurva, vTintaAgua.z);
#endif
  // No leito, que é quase tudo, a conta não roda.
  if (acima > ${ACIMA_MINIMO} && soTurva < 1.0) {
    mat3 cores = aguaCores(vTintaAgua.xy);
#ifdef BEIRA_POCA
    cores = cores * (1.0 - vTintaAgua.z) + uAguaPoca * vTintaAgua.z;
#endif
    float prof = max(vProfAgua, 0.0), aMais = (1.0 - soTurva) * aguaAMais(prof, vAguaXZ), vista = uAguaOlho > 0.0 ? normalize(uAguaCamPos - vAguaMundo).y : -uAguaCamDir.y;
    fundo = aguaAcimaDoLeito(fundo, acima, mix(cores[2], uAguaAbsorcaoTurva, turvo) * (aMais / max(0.35, vista)), aguaCorpoAceso(cores, prof + aMais, uAguaTurva, turvo, uAguaLuz));
  }
  float margem = d.b * inv * ${MARGEM_NO_ALVO.toFixed(2)} - 0.1, recorte = smoothstep(-0.02, 0.05, margem) * step(0.004, d.a);
  vec3 cor = (texture2D(tAguaA, uv).rgb + texture2D(tAguaK, uv).rgb * ${K_MAX} * fundo) * inv;
#ifdef ${CHAVE_DO_TRACO}
  float objeto = min(riscos.r, 0.5) * ${2 * OBJETO_MAX_NO_ALVO};
  float traco = aguaTraco(margem, objeto, fwidth(vec2(margem, objeto)), vAguaXZ, uAguaTempo);
#ifdef BEIRA_VIVA
  float onde = aguaTracoOnde(vFluxoAgua.w, vCorredeira.z, vTurvoAgua, 0.0);
#else
  float onde = aguaTracoOnde(vFluxoAgua.w, 0.0, vTurvoAgua, vTintaAgua.z);
#endif
  traco = max(traco, aguaFios(margem, onde, vAguaXZ, vFluxoAgua.xyz, uAguaTempo, max(andaP.x, andaP.y))) * onde;
  if (traco > 0.0 || rastro.z + rastro.w > 0.0) {
    vec3 corTraco = aguaCorDoTraco(uAguaLuz);
#ifdef USE_FOG
    corTraco = mix(corTraco, fogColor, smoothstep(fogNear, fogFar, vFogDepth));
#endif
    cor = mix(cor * (1.0 - rastro.z), corTraco, ${FORCA_DO_TRACO} * max(traco, rastro.w));
  }
#endif
  gl_FragColor = vec4(cor, vColor.a * opacity * recorte);
}`;

/** Lâmina → gêmea. */
const gemeas = new Map<THREE.Material, THREE.MeshLambertMaterial>();
/** Por número de cores: quatro no Natural, três no Artístico, que não tem o traço. */
const alvos = new Map<number, THREE.WebGLRenderTarget>();
let comTraco = true;
const temTraco = (): boolean => comTraco && !aguaPlanaLigada();
const cores = (): number => (temTraco() ? 4 : 3);

/** Tira o traço e o rastro novo, o alvo e a conta deles (volta a espuma de sempre), do próximo quadro em diante; devolve quem o põe de volta. Só para a medição. */
export function tirarTraco(): () => void {
  comTraco = false;
  return () => { comTraco = true; };
}

/** Dá à lâmina a gêmea do alvo menor, que devolve. A malha que chega depois já nasce certa: o material é o mesmo. */
export function comAguaMenor(material: THREE.MeshLambertMaterial): THREE.Material {
  chavear(material, CHAVE_DO_TRACO, temTraco());
  const gemea = new THREE.MeshLambertMaterial().copy(material);
  gemea.name = 'agua_menor';
  gemea.defines = emOrdem({ ...material.defines, AGUA_MENOR: '' }); // O `copy` do three não os leva.
  gemea.onBeforeCompile = material.onBeforeCompile;
  gemeas.set(material, gemea);
  chavear(material, 'AGUA_COMPOR', aguaMenor.fator > 0);
  material.addEventListener('dispose', () => {
    gemea.dispose();
    gemeas.delete(material);
  });
  return gemea;
}

/** O alvo do último quadro; nenhum com a água cheia. */
export const alvoDaAgua = (): THREE.WebGLRenderTarget | undefined => (aguaMenor.fator ? alvos.get(cores()) : undefined);

const lado = (tela: number, fator: number): number => Math.max(1, Math.round(tela / fator));

function alvoDe(w: number, h: number, fator: number): THREE.WebGLRenderTarget {
  const count = cores();
  let alvo = alvos.get(count);
  if (!alvo) {
    alvo = new THREE.WebGLRenderTarget(lado(w, fator), lado(h, fator), { count, colorSpace: THREE.SRGBColorSpace, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: false });
    for (const t of alvo.textures.slice(2)) t.colorSpace = THREE.NoColorSpace;
    alvos.set(count, alvo);
  }
  return alvo;
}

/** Antes de cada quadro, com o tamanho do alvo da cena: a lâmina certa, e nenhum alvo de outro tamanho. */
export function prepararAguaMenor(w: number, h: number, cabe: boolean): void {
  aguaMenor.cabe = cabe;
  const fator = aguaMenor.fator = cabe ? aguaMenor.escolha : 0;
  for (const [m, gemea] of gemeas) {
    chavear(m, 'AGUA_COMPOR', fator > 0);
    chavear(m, CHAVE_DO_TRACO, temTraco());
    chavear(gemea, CHAVE_DO_TRACO, temTraco());
  }
  for (const [n, alvo] of alvos) {
    if (fator && alvo.width === lado(w, fator) && alvo.height === lado(h, fator)) continue;
    alvo.dispose();
    alvos.delete(n);
  }
}

const camera2d = new THREE.Camera();
let quadProf: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial> | null = null;
/** Um triângulo que cobre o alvo, sem atributo: `renderBufferDirect` não sobe geometria, e um quadrado comum não desenharia nada. */
const triangulo = (): THREE.BufferGeometry => {
  const g = new THREE.BufferGeometry();
  g.setDrawRange(0, 3);
  return g;
};
/**
 * A mais longe do bloco: a pedra na frente só apaga o pixel da água onde o bloco inteiro é pedra. A folga (0,0005, uns 10 cm na câmera de cima) é da
 * água rente ao chão, que o meio do bloco põe atrás dele: sem ela somem pedaços do rio do alto, e um décimo dela poupa menos de 10%.
 */
const passeDaProfundidade = (): NonNullable<typeof quadProf> => quadProf ??= new THREE.Mesh(triangulo(), new THREE.ShaderMaterial({
  name: 'agua_prof', depthFunc: THREE.AlwaysDepth, colorWrite: false,
  uniforms: { tProf: { value: null }, uFator: { value: new THREE.Vector2() } },
  vertexShader: 'void main() { gl_Position = vec4(vec2((gl_VertexID << 1) & 2, gl_VertexID & 2) * 2.0 - 1.0, 0.0, 1.0); }',
  fragmentShader: `uniform highp sampler2D tProf;
uniform highp vec2 uFator;
void main() {
  ivec2 fim = textureSize(tProf, 0) - 1;
  ivec2 de = ivec2(floor((gl_FragCoord.xy - 0.5) * uFator + 0.001));
  ivec2 ate = ivec2(ceil((gl_FragCoord.xy + 0.5) * uFator - 0.001)) - 1;
  float d = 0.0;
  for (int y = de.y; y <= ate.y; y++) { for (int x = de.x; x <= ate.x; x++) { d = max(d, texelFetch(tProf, min(ivec2(x, y), fim), 0).x); } }
  gl_FragDepth = min(1.0, d + 0.0005);
}`,
}));

let feitoNoQuadro = -1;
const corDeAntes = new THREE.Color();
/**
 * Na primeira lâmina do quadro, depois da cópia do fundo: as lâminas da lista vão ao alvo menor. `true`: soltou o alvo da cena.
 * O quadro se conhece pelo contador do three, e não por `copiado`: a etapa `agua-copia` do teste não pode pular isto.
 */
export function desenharAguaMenor(r: THREE.WebGLRenderer, cena: THREE.Scene, camera: THREE.Camera, alvoCena: THREE.WebGLRenderTarget): boolean {
  const fator = aguaMenor.fator;
  if (!fator || !alvoCena.depthTexture || feitoNoQuadro === r.info.render.frame) return false;
  feitoNoQuadro = r.info.render.frame;
  const alvo = alvoDe(alvoCena.width, alvoCena.height, fator), quad = passeDaProfundidade(), alfa = r.getClearAlpha();
  quad.material.uniforms.tProf.value = alvoCena.depthTexture;
  (quad.material.uniforms.uFator.value as THREE.Vector2).set(alvoCena.width / alvo.width, alvoCena.height / alvo.height);
  [uniformsAguaMenor.tAguaA.value, uniformsAguaMenor.tAguaK.value, uniformsAguaMenor.tAguaD.value, uniformsAguaMenor.tAguaT.value = null] = alvo.textures;
  r.setRenderTarget(alvo);
  r.getClearColor(corDeAntes);
  r.setClearColor(0, 0);
  r.clear(true, true, false);
  r.setClearColor(corDeAntes, alfa);
  // Com a cena, e não null: a névoa dela entra na chave do programa, e o do boot é o mesmo.
  r.renderBufferDirect(camera2d, cena, quad.geometry, quad.material, quad, null as never);
  for (const { object: o, geometry, material, group } of r.renderLists.get(cena, 0).transparent) {
    const gemea = geometry && gemeas.get(material);
    if (!gemea) continue;
    gemea.opacity = material.opacity;
    o.modelViewMatrix.multiplyMatrices(camera.matrixWorldInverse, o.matrixWorld);
    o.normalMatrix.getNormalMatrix(o.modelViewMatrix);
    r.renderBufferDirect(camera, cena, geometry, gemea, o as THREE.Mesh, group as never);
  }
  return true;
}

/** Compila a gêmea das lâminas de `raiz` (a cena no boot, um chunk novo, a troca de MODO) que ainda não tem o programa de agora, e o passe da profundidade. */
export function aquecerAguaMenor(r: THREE.WebGLRenderer, raiz: THREE.Object3D, cena: THREE.Scene, camera: THREE.Camera, w: number, h: number): void {
  const fator = aguaMenor.fator;
  if (!fator) return;
  const grupo = new THREE.Group(), falta = (m: THREE.Material): boolean => (r.properties.get(m) as { __version?: number }).__version !== m.version;
  raiz.traverse((o) => {
    const { material, geometry } = o as THREE.Mesh, gemea = gemeas.get(material as THREE.Material);
    if (gemea && falta(gemea)) grupo.add(new THREE.Mesh(geometry, gemea));
  });
  const quad = passeDaProfundidade();
  if (falta(quad.material)) grupo.add(new THREE.Mesh(quad.geometry, quad.material));
  if (!grupo.children.length) return;
  const antes = r.getRenderTarget();
  r.setRenderTarget(alvoDe(w, h, fator));
  r.compile(grupo, camera, cena);
  r.setRenderTarget(antes);
}
