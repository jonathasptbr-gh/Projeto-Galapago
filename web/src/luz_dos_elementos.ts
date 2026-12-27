/**
 * A LUZ DA NOITE EM QUEM FICA FORA DA SOMBRA — bicho pequeno, inseto, buraco,
 * flor e caçador não recebem a sombra do luminar (`receiveShadow` falso), e
 * alguns nem luz recebem. De dia não se nota; de noite acendiam sobre o chão
 * escuro. Aqui cada vértice lê o mapa da sombra uma vez, ou duas na mistura (o `sampler2DShadow` já
 * compara 2×2 texels) e tira a luz do luminar. Nenhuma chamada nem passe a mais.
 *
 * De dia nada muda: o desvio sai antes da leitura, e a luz vale 1.
 */
import * as THREE from 'three';
import { encadearRemendo } from './remendo';
import { GLSL_UNIFORMS_MISTURA, MISTURA_DA_SOMBRA } from './sombra_mistura';

let sombra: THREE.DirectionalLightShadow | null = null;
const parSombra = new THREE.Vector2(), SEM_MATRIZ = new THREE.Matrix4();

/** Os mesmos objetos em todos os materiais. O mapa e a matriz são lidos no desenho: o passe da sombra do quadro já rodou. */
export const LUZ_DOS_ELEMENTOS = {
  /** 0 de dia, 1 com o crepúsculo acabado. */
  uElNoite: { value: 0 },
  /** Quanto da noite está sem lua (0–1). */
  uElSemLua: { value: 0 },
  /** A luz que o chão recebe do céu e a que recebe do luminar (`Ceu.luzNoChao` é a soma). */
  uElCeu: { value: new THREE.Color(1, 1, 1) },
  uElLuminar: { value: new THREE.Color(0, 0, 0) },
  tElSombra: { get value(): THREE.Texture | null { return sombra?.map?.depthTexture ?? null; } },
  uElMatriz: { get value(): THREE.Matrix4 { return sombra?.matrix ?? SEM_MATRIZ; } },
  /** (viés, força da sombra: a da troca de luminar e a da nuvem já vêm nela; 0 sem mapa). */
  uElSombra: { get value(): THREE.Vector2 { return parSombra.set(sombra?.bias ?? 0, sombra?.map?.depthTexture ? sombra.intensity : 0); } },
  ...MISTURA_DA_SOMBRA,
};

/** Por quadro, do `Ceu`. */
export function atualizarLuzDosElementos(noite: number, semLua: number, ceu: THREE.Color, luminar: THREE.Color, sombraDoLuminar: THREE.DirectionalLightShadow): void {
  LUZ_DOS_ELEMENTOS.uElNoite.value = noite;
  LUZ_DOS_ELEMENTOS.uElSemLua.value = semLua;
  LUZ_DOS_ELEMENTOS.uElCeu.value.copy(ceu);
  LUZ_DOS_ELEMENTOS.uElLuminar.value.copy(luminar);
  sombra = sombraDoLuminar;
}

/** A luz do lugar, de noite; de dia, 1. `aceso`: quanto do luminar chega ali. */
const GLSL_LUZ_DO_ELEMENTO = `uniform float uElNoite;
uniform float uElSemLua;
uniform vec3 uElCeu;
uniform vec3 uElLuminar;
vec3 luzDoElemento(float aceso) { return mix(vec3(1.0), uElCeu + uElLuminar * aceso, uElNoite); }
`;

/** Quanto da cor própria o elemento perde sem lua (0–1): a luz das estrelas é azul, e a flor azul acenderia nela. */
const COR_SEM_LUA = 0.7;

/** No fragmento: a cor do elemento sem lua, perto do cinza de mesma claridade. */
const GLSL_COR_SEM_LUA = `diffuseColor.rgb = mix(diffuseColor.rgb, vec3(dot(diffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722))), ${COR_SEM_LUA.toFixed(2)} * uElSemLua);`;

/** No vértice: `luminarEm(ponto do mundo)`, 0..1 (de dia 1, sem ler o mapa), e `luzDoElemento`. */
export const GLSL_LUZ_DOS_ELEMENTOS = `${GLSL_LUZ_DO_ELEMENTO}uniform highp sampler2DShadow tElSombra;
uniform mat4 uElMatriz;
uniform vec2 uElSombra;
${GLSL_UNIFORMS_MISTURA}float luminarEm(vec3 q) {
  float forca = uElNoite * uElSombra.y;
  if (forca <= 0.0) return 1.0;
  vec3 s = (uElMatriz * vec4(q, 1.0)).xyz;
  if (s != clamp(s, vec3(0.0), vec3(1.0))) return 1.0; // Fora do mapa.
  float luz = textureLod(tElSombra, vec3(s.xy, s.z + uElSombra.x), 0.0);
  if (uPesoAntes[0] > 0.0) {
    vec3 a = (uSombraAntes[0] * vec4(s, 1.0)).xyz;
    luz = mix(luz, textureLod(tSombraAntes[0], vec3(a.xy, a.z + uElSombra.x), 0.0), uPesoAntes[0]);
  }
  return mix(1.0, luz, forca);
}
`;

/** `elAceso`: quanto do luminar chega ao vértice. De dia nem a posição no mundo se calcula. */
const ACESO_NO_VERTICE = `#include <project_vertex>
  #ifdef USE_INSTANCING
    float elAceso = uElNoite > 0.0 ? luminarEm((modelMatrix * (instanceMatrix * vec4(transformed, 1.0))).xyz) : 1.0;
  #else
    float elAceso = uElNoite > 0.0 ? luminarEm((modelMatrix * vec4(transformed, 1.0)).xyz) : 1.0;
  #endif`;

/** `Lambert` sem `receiveShadow`: a sombra tira a luz do luminar, e o brilho próprio (`totalEmissiveRadiance`) segue a luz do lugar. */
export function comSombraDaNoite<M extends THREE.MeshLambertMaterial>(mat: M): M {
  encadearRemendo(mat, 'sombra-noite', (sh) => {
    Object.assign(sh.uniforms, LUZ_DOS_ELEMENTOS);
    sh.vertexShader = `varying float vElAceso;\n${GLSL_LUZ_DOS_ELEMENTOS}` +
      sh.vertexShader.replace('#include <project_vertex>', `${ACESO_NO_VERTICE}\n  vElAceso = elAceso;`);
    sh.fragmentShader = `varying float vElAceso;\n${GLSL_LUZ_DO_ELEMENTO}` + sh.fragmentShader
      // Antes do brilho próprio, que sai da mesma cor.
      .replace('#include <emissivemap_fragment>', `${GLSL_COR_SEM_LUA}\n\t#include <emissivemap_fragment>`)
      .replace('#include <lights_lambert_fragment>', `totalEmissiveRadiance *= luzDoElemento(vElAceso);\n\t#include <lights_lambert_fragment>`)
      .replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\n\treflectedLight.directDiffuse *= vElAceso;');
  });
  return mat;
}

/** Ponto ou malha sem luz nenhuma: a cor vezes a luz do lugar. */
export function comLuzDaNoite<M extends THREE.PointsMaterial | THREE.MeshBasicMaterial>(mat: M): M {
  encadearRemendo(mat, 'luz-noite', (sh) => {
    Object.assign(sh.uniforms, LUZ_DOS_ELEMENTOS);
    sh.vertexShader = `varying vec3 vElLuz;\n${GLSL_LUZ_DOS_ELEMENTOS}` +
      sh.vertexShader.replace('#include <project_vertex>', `${ACESO_NO_VERTICE}\n  vElLuz = luzDoElemento(elAceso);`);
    sh.fragmentShader = 'varying vec3 vElLuz;\nuniform float uElSemLua;\n' + sh.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>\n\t${GLSL_COR_SEM_LUA}\n\tdiffuseColor.rgb *= vElLuz;`);
  });
  return mat;
}
