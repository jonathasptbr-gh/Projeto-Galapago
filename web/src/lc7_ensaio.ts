import * as THREE from 'three';

/** LC7, SÓ NO RAMO DE FOTOS: o ensaio troca aqui a correção dos elementos e a opção de claridade. */
export interface OpcaoNoite { luaMin: number; luaMax: number; expoente: number; piso: number; ceuNoLuar: number; azul: number }
export const LC7: { corrigir: boolean; opcao: OpcaoNoite | null; srgb: boolean } = { corrigir: false, opcao: null, srgb: typeof location !== 'undefined' && location.search.includes('srgb=1') };

/** A luz de quem não passa pelo Lambert, de noite: o céu e o luminar, separados para a sombra tirar só o segundo. */
export const LUZ_OBJ = { noite: 0, ceu: new THREE.Color(), direta: new THREE.Color(), sol: null as THREE.DirectionalLight | null };

export const UNIFORMS_OBJ = {
  uObjNoite: { get value(): number { return LC7.corrigir ? LUZ_OBJ.noite : 0; } },
  uObjCeu: { value: LUZ_OBJ.ceu },
  uObjDireta: { value: LUZ_OBJ.direta },
  tObjSombra: { get value(): THREE.Texture | null { return LUZ_OBJ.sol?.shadow.map?.depthTexture ?? null; } },
  uObjMatriz: { get value(): THREE.Matrix4 { return LUZ_OBJ.sol?.shadow.matrix ?? IDENTIDADE; } },
  /** (viés, força da sombra; 0 sem mapa). */
  uObjSombra: { get value(): THREE.Vector2 {
    const s = LUZ_OBJ.sol?.shadow;
    return par.set(s?.bias ?? 0, s?.map?.depthTexture ? s.intensity : 0);
  } },
};
const par = new THREE.Vector2(), IDENTIDADE = new THREE.Matrix4();

/** No vértice: quanto da luz do luminar chega ao ponto `q` do mundo, e a luz inteira de quem não é iluminado. */
export const GLSL_OBJ = `
uniform float uObjNoite;
uniform vec3 uObjCeu;
uniform vec3 uObjDireta;
uniform highp sampler2DShadow tObjSombra;
uniform mat4 uObjMatriz;
uniform vec2 uObjSombra;
float objAceso(vec3 q) {
  if (uObjNoite <= 0.0 || uObjSombra.y <= 0.0) return 1.0;
  vec4 sc = uObjMatriz * vec4(q, 1.0);
  if (any(lessThan(sc.xyz, vec3(0.0))) || any(greaterThan(sc.xyz, vec3(1.0)))) return 1.0;
  float z = sc.z + uObjSombra.x, d = 2.0 / 4096.0;
  float s = 0.25 * (textureLod(tObjSombra, vec3(sc.xy + vec2(d, d), z), 0.0) + textureLod(tObjSombra, vec3(sc.xy + vec2(-d, d), z), 0.0)
    + textureLod(tObjSombra, vec3(sc.xy + vec2(d, -d), z), 0.0) + textureLod(tObjSombra, vec3(sc.xy - vec2(d, d), z), 0.0));
  return mix(1.0, s, uObjSombra.y * uObjNoite);
}
vec3 objLuz(vec3 q) {
  return mix(vec3(1.0), uObjCeu + uObjDireta * objAceso(q), uObjNoite);
}
`;

/** Lambert instanciado: a sombra do pé da instância tira a luz direta do corpo inteiro. */
export function comSombraDoObjeto(mat: THREE.MeshLambertMaterial): void {
  const antes = mat.onBeforeCompile, chave = mat.customProgramCacheKey();
  mat.onBeforeCompile = (sh, r) => {
    antes.call(mat, sh, r);
    Object.assign(sh.uniforms, UNIFORMS_OBJ);
    sh.vertexShader = `varying float vObjAceso;\n${GLSL_OBJ}` + sh.vertexShader.replace('#include <project_vertex>',
      '#include <project_vertex>\n  vObjAceso = objAceso((modelMatrix * vec4(instanceMatrix[3].xyz, 1.0)).xyz);');
    sh.fragmentShader = 'varying float vObjAceso;\n' + sh.fragmentShader.replace('#include <lights_fragment_end>',
      '#include <lights_fragment_end>\n  reflectedLight.directDiffuse *= vObjAceso;');
  };
  mat.customProgramCacheKey = () => `${chave}-obj`;
}

/** Ponto ou malha sem luz: a cor vezes a luz do lugar. */
export function comLuzDoObjeto(mat: THREE.PointsMaterial | THREE.MeshBasicMaterial): void {
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, UNIFORMS_OBJ);
    sh.vertexShader = `varying vec3 vObjLuz;\n${GLSL_OBJ}` + sh.vertexShader.replace('#include <project_vertex>', `#include <project_vertex>
  #ifdef USE_INSTANCING
    vObjLuz = objLuz((modelMatrix * vec4(instanceMatrix[3].xyz, 1.0)).xyz);
  #else
    vObjLuz = objLuz((modelMatrix * vec4(position, 1.0)).xyz);
  #endif`);
    sh.fragmentShader = 'varying vec3 vObjLuz;\n' + sh.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\n  diffuseColor.rgb *= vObjLuz;');
  };
  mat.customProgramCacheKey = () => `${mat.type}-obj`;
}
