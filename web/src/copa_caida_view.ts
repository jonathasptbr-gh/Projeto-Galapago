/**
 * O VENTO E A PASSAGEM NA ÁRVORE DEITADA: a copa e a casca dos galhos trocam a
 * dobra da árvore em pé pela do galho solto (`sim/vento_caida`, atributo `aSolto`).
 *
 * B49b — o material da copa deitada da caída recente: o MESMO das copas em pé
 * (`world.makeLeafMaterial` rígido, a folhagem da estação, a normal esférica
 * e o atlas da T3 com o recorte, o tom e o billboard),
 * com essa troca no vértice e a passagem do animal (`sim/passagem`):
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
import { encadearRemendo, remendar } from './remendo';
import { GLSL_DOBRA_DA_CASCA, GLSL_DOBRA_DA_COPA } from './sim/dobra_arvore';
import { GLSL_VENTO_CAIDA } from './sim/vento_caida';
/** Quanto a ponta da copa caída abre (u) quando o animal passa. */
export const ABRE_COPA_CAIDA = 0.2;

const f3 = (n: number): string => n.toFixed(3);

/** A dobra da árvore deitada no lugar de `dobra`: `rot` e `soma` são os nomes que o material dá à matriz e ao que se soma. */
function trocarDobra(shader: { vertexShader: string }, dobra: string, rot: string, soma: string): void {
  if (!shader.vertexShader.includes(dobra)) throw new Error('árvore deitada: o material não tem a dobra da árvore em pé');
  remendar(shader as Parameters<typeof remendar>[0], {
    verticeDecl: 'attribute vec4 aSolto;\n',
    vertice: [
      [dobra, `${soma} ventoNaCaida(aSolto, ${rot}, (modelMatrix * instanceMatrix * vec4(aSolto.w, 0.0, 0.0, 1.0)).xyz);`],
      ['void main() {', `${GLSL_VENTO_CAIDA}\nvoid main() {`],
    ],
  });
}

/** A casca dos galhos deitados, no mesmo vento da copa deles. */
export function aplicarVentoNaCasca(mat: THREE.MeshLambertMaterial): void {
  encadearRemendo(mat, 'vento-caida', (shader) => trocarDobra(shader, GLSL_DOBRA_DA_CASCA, 'rotBase', 'transformed +='));
}

/** A passagem, depois do vento (local da instância: giro em Y e escala). */
export const GLSL_COPA_DEITADA = `${ANCORA_COPA}
      #ifdef USE_INSTANCING
      {
        // B49b: a passagem abre a beira e o pé.
        float cdFrac = clamp(max(1.0 - (position.y - ${f3(COPA_DEITADA.base)}) / ${f3(COPA_DEITADA.topo - COPA_DEITADA.base)},
          length(position.xz) / ${f3(COPA_DEITADA.meioComprimento)}), 0.0, 1.0);
        vec2 cdEmpurra = passagemEm(windWorld.xz) * ${f3(ABRE_COPA_CAIDA)} * pow(max(cdFrac, 0.0), 1.5);
        vec3 cdM = vec3(cdEmpurra.x, 0.0, cdEmpurra.y);
        transformed.x += dot(rotCopa[0], cdM) / max(dot(rotCopa[0], rotCopa[0]), 1e-6);
        transformed.z += dot(rotCopa[2], cdM) / max(dot(rotCopa[2], rotCopa[2]), 1e-6);
      }
      #endif`;

/** Troca a dobra da copa pela da deitada e soma a passagem (logo depois do `makeLeafMaterial`, antes do resto da cadeia). */
export function aplicarCopaDeitada(mat: THREE.MeshLambertMaterial, passagem: UniformesPassagem): void {
  encadearRemendo(mat, 'copa-deitada', (shader) => {
    if (!shader.vertexShader.includes(ANCORA_COPA)) throw new Error('copa deitada: o material não é a copa rígida');
    trocarDobra(shader, GLSL_DOBRA_DA_COPA, 'rotCopa', 'vec3 dobraCopa =');
    const { uPassagem, uPassagemCaixa, uPassagemGrupos } = passagem;
    remendar(shader, {
      uniforms: { uPassagem, uPassagemCaixa, uPassagemGrupos },
      vertice: [[ANCORA_COPA, GLSL_COPA_DEITADA], ['void main() {', `${GLSL_PASSAGEM}\nvoid main() {`]],
    });
  });
}
