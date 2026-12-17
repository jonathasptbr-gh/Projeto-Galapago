/**
 * B49b — o material da copa deitada da caída recente: o MESMO das copas em pé
 * (`world.makeLeafMaterial` rígido, a folhagem da estação, a normal esférica
 * e, na alta e na média, o atlas da T3 com o recorte, o tom e o billboard),
 * com uma troca só no vértice: a dobra do vento do B50 (`dobraCopa`) sai — a
 * árvore caída não balança — e entra a passagem do animal (`sim/passagem`):
 * as folhas da beira e rentes ao chão abrem quando ele passa e voltam (a
 * mesma conta do sub-bosque, `flora_vento`, com a medida da copa deitada).
 * A malha é a copa em pé deitada (`sim/copa_deitada`). Sem curva da beira
 * (o `aCurva` é das árvores em pé), sem pêndulo e sem pré-passe.
 */
import type * as THREE from 'three';
import { ANCORA_COPA } from './pendulo_view';
import { GLSL_PASSAGEM } from './sim/passagem';
import { COPA_DEITADA } from './sim/copa_deitada';
import type { UniformesPassagem } from './flora_vento';

/** Quanto a ponta abre (u) quando o animal passa (a do R6, `FORMA_COPA_CAIDA`). */
export const ABRE_COPA_CAIDA = 0.2;

const f3 = (n: number): string => n.toFixed(3);

/** O trecho que troca a dobra do vento pela passagem (local da instância: giro em Y e escala). */
export const GLSL_COPA_DEITADA = `#ifdef USE_INSTANCING
      {
        // B49b: a caída não balança (sem a dobra do B50); a passagem abre a beira e o pé.
        float cdFrac = clamp(max(1.0 - (position.y - ${f3(COPA_DEITADA.base)}) / ${f3(COPA_DEITADA.topo - COPA_DEITADA.base)},
          length(position.xz) / ${f3(COPA_DEITADA.meioComprimento)}), 0.0, 1.0);
        vec2 cdEmpurra = passagemEm(windWorld.xz) * ${f3(ABRE_COPA_CAIDA)} * pow(max(cdFrac, 0.0), 1.5);
        vec3 cdM = vec3(cdEmpurra.x, 0.0, cdEmpurra.y);
        transformed.x += dot(rotCopa[0], cdM) / max(dot(rotCopa[0], rotCopa[0]), 1e-6);
        transformed.z += dot(rotCopa[2], cdM) / max(dot(rotCopa[2], rotCopa[2]), 1e-6);
      }
      #endif`;

/** Troca a dobra da copa pela passagem (logo depois do `makeLeafMaterial`, antes do resto da cadeia). */
export function aplicarCopaDeitada(mat: THREE.MeshLambertMaterial, passagem: UniformesPassagem): void {
  const anterior = mat.onBeforeCompile;
  mat.onBeforeCompile = (shader, renderer) => {
    anterior?.call(mat, shader, renderer);
    if (!shader.vertexShader.includes(ANCORA_COPA)) throw new Error('copa deitada: o material não é a copa rígida');
    shader.uniforms.uPassagem = passagem.uPassagem;
    shader.uniforms.uPassagemCaixa = passagem.uPassagemCaixa;
    shader.uniforms.uPassagemGrupos = passagem.uPassagemGrupos;
    shader.vertexShader = shader.vertexShader
      .replace(ANCORA_COPA, GLSL_COPA_DEITADA)
      .replace('void main() {', `${GLSL_PASSAGEM}\nvoid main() {`);
  };
  const chaveAnterior = mat.customProgramCacheKey?.call(mat) ?? '';
  mat.customProgramCacheKey = () => `${chaveAnterior}|copa-deitada`;
}
