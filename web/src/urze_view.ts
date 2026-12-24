/** O desenho da URZE (`sim/urze`): material próprio, que abre na passagem como a grama alta, com a flor e o bronze da estação. */
import * as THREE from 'three';
import { makePlantaMaterial } from './flora_vento';
import { aplicarFolhagem, type UniformesFolhagem } from './folhagem_view';
import { glslHash } from './glsl_comum';
import { encadearRemendo, remendar } from './remendo';
import { SORTE_DA_GIESTA, giestaNoAno, urzeNoAno } from './sim/urze';
import { PORTES } from './sim/vento_porte';

/** Flor, flor parda e bronze da folha (0..1), os mesmos para toda urze. */
const uUrzeAno = { value: new THREE.Vector3(1, 0, 0) };
/** Quanto a giesta, que vai no mesmo material, está em flor. */
const uGiestaAno = { value: 0 };

/** Fileiras de agulhas na haste, onde a espiga começa e fileiras de sininhos nela. */
const AGULHAS = 17, ESPIGA = 0.5, SINOS = 8;

const DECL = `uniform vec3 uUrzeAno;
uniform float uGiestaAno;
varying vec3 vUrze;
varying float vUrzeTom;
${glslHash('hashUrze')}`;

/**
 * O recorte e a cor da haste. Longe, quando a fileira cabe em menos de dois
 * pixels, a forma cheia (mais estreita) toma o lugar das agulhas: sem cintilar.
 */
export const RECORTE_URZE = `#include <color_fragment>
      float uzPasso = fwidth(vUrze.y);
      if (vUrze.z > 0.01) {
        float uzG = step(1.5, vUrze.z), uzS = vUrze.z - ${SORTE_DA_GIESTA.toFixed(1)} * uzG;
        float uzU = vUrze.x * 2.0 - 1.0, uzA = abs(uzU), uzV = vUrze.y, uzLado = uzU > 0.0 ? 0.5 : 0.0;
        float uzLonge = smoothstep(0.35, 0.8, uzPasso * ${AGULHAS.toFixed(1)});
        float uzTalo = step(uzA, 0.13 - 0.07 * uzV);
        // Agulhas alternadas, apontando para cima; fora da flor elas vão até a ponta.
        float uzFila = uzV * ${AGULHAS.toFixed(1)} - uzA * 1.5 + uzLado;
        float uzLargo = 0.96 * smoothstep(0.02, 0.16, uzV) * (1.0 - 0.75 * smoothstep(0.6, 1.0, uzV));
        float uzFolha = max(step(abs(fract(uzFila) - 0.5), 0.36 * (1.0 - uzA / max(uzLargo, 0.01))), step(uzA, uzLargo * 0.85) * step(0.5, uzLonge));
        // Sininhos em espiral, menores na ponta; o botão abre com a floração.
        float uzT = (uzV - ${ESPIGA.toFixed(2)}) / ${(1 - ESPIGA).toFixed(2)};
        float uzCheia = mix(max(uUrzeAno.x, 0.8 * uUrzeAno.y), uGiestaAno, uzG) * step(0.0, uzT);
        float uzB = uzT * ${SINOS.toFixed(1)} + uzLado, uzEnv = 0.72 - 0.44 * uzT;
        float uzSorte = hashUrze(vec2(floor(uzB) + uzLado * 40.0, floor(uzS * 997.0)));
        vec2 uzQ = vec2((uzA - 0.45 * uzEnv) / (0.5 * uzEnv), (fract(uzB) - 0.5 - 0.25 * uzA) / 0.56) / max(uzCheia * (0.8 + 0.3 * uzSorte), 0.01);
        float uzSino = max(step(dot(uzQ, uzQ), 1.0), step(uzA, 0.95 * uzEnv * uzCheia) * step(0.5, uzLonge)) * step(0.05, uzCheia);
        if (max(uzTalo, max(uzFolha, uzSino)) < 0.5) discard;
        vec3 uzVerde = mix(vec3(0.018, 0.034, 0.012), vec3(0.17, 0.25, 0.07), clamp(0.15 + uzA * 0.6 + uzV * 0.55, 0.0, 1.0) * (0.75 + 0.5 * uzS));
        uzVerde = mix(uzVerde, vec3(1.9, 0.85, 0.5) * dot(uzVerde, vec3(0.4)), 0.65 * uUrzeAno.z * (1.0 - 0.8 * uzG));
        vec3 uzLenho = mix(vec3(0.13, 0.065, 0.035), vec3(0.12, 0.10, 0.04), uzV);
        // A flor: clara na boca, botão pálido na ponta e uma ou outra já seca.
        // Longe, o sorteio de cada sininho vira a média: um por pixel chuviscaria.
        float uzTom = mix(uzSorte, 0.5, uzLonge);
        vec3 uzFlor = diffuseColor.rgb * mix(0.75, 1.25, uzTom) * mix(0.8, 1.2, uzA);
        uzFlor = mix(uzFlor, vec3(0.56, 0.38, 0.66) * vUrzeTom, smoothstep(0.65, 1.0, uzT) * 0.6 * (1.0 - uzG));
        vec3 uzParda = vec3(0.20, 0.135, 0.085) * mix(0.7, 1.25, uzTom) * vUrzeTom;
        uzFlor = mix(uzFlor, uzParda, max(mix(step(0.9, uzSorte), 0.1, uzLonge), uUrzeAno.y * (1.0 - uzG)));
        // O tom da touceira (e o escuro do fogo) já está na cor da flor; aqui entra no resto.
        diffuseColor.rgb = uzSino > 0.5 ? uzFlor : (uzFolha > 0.5 ? uzVerde : uzLenho) * vUrzeTom;
      }`;

export function atualizarUrze(fracaoDoAno: number): void {
  const { flor, parda, bronze } = urzeNoAno(fracaoDoAno);
  uUrzeAno.value.set(flor, parda, bronze);
  uGiestaAno.value = giestaNoAno(fracaoDoAno);
}

export function materialDaUrze(wind: Parameters<typeof makePlantaMaterial>[0], passagem: Parameters<typeof makePlantaMaterial>[1], folhagem: UniformesFolhagem): THREE.MeshLambertMaterial {
  const mat = makePlantaMaterial(wind, passagem, 'urze', { porte: PORTES.sub_bosque, abre: 0.2, altura: 0.54, raio: 0.84, tomba: true });
  aplicarFolhagem(mat, folhagem, false);
  // Depois da folhagem: o recorte e a cor entram antes da chuva e da neve.
  encadearRemendo(mat, 'urze', (shader) => remendar(shader, {
    uniforms: { uUrzeAno, uGiestaAno },
    verticeDecl: 'attribute vec3 aUrze;\nvarying vec3 vUrze;\nvarying float vUrzeTom;\n',
    vertice: [['#include <begin_vertex>', `vUrze = aUrze;
      vUrzeTom = 1.0;
      #ifdef USE_INSTANCING_COLOR
        vUrzeTom = instanceColor.g;
      #endif
      #include <begin_vertex>`]],
    fragmentoDecl: DECL,
    fragmento: [
      ['#include <color_fragment>', RECORTE_URZE],
      // A fita não tem costas: a luz é a da moita inteira.
      ['#include <normal_fragment_begin>', '#include <normal_fragment_begin>\n      normal = normalize(vNormal);'],
    ],
  }));
  return mat;
}
