/**
 * A FOLHA RECORTADA: a folha da planta baixa é um cartão (`Oficina.folhaMacia`, `folhaCurva`), e o pixel desenha nele o
 * contorno redondo, a nervura e o bojo. Com triângulos, a beira lê como polígono e a folha como papelão dobrado; aqui a
 * curva é lisa de perto e de longe, com menos vértice.
 */
import * as THREE from 'three';
import { encadearRemendo, remendar } from './remendo';
import { abrirLugar } from './sim/lugar_folha';

/** O número de `lugarNaFolha` aberto: o quanto do pé à ponta, o lado (0 a 255) e a forma, por vértice. Zero não é folha. */
export function atributoFolha(codigos: readonly number[] | undefined, vertices: number): THREE.BufferAttribute {
  const a = new Uint8Array(vertices * 4);
  for (let v = 0; codigos && v < vertices; v++) {
    const { forma, t, lado } = abrirLugar(codigos[v]);
    if (forma > 0) a.set([Math.round(t * 255), Math.round(lado * 255), forma, 0], v * 4);
  }
  return new THREE.BufferAttribute(a, 4);
}

const VERTICE_DECL = 'attribute vec4 aFolha;\nvarying vec3 vFolhaRecorte;\n';
const VERTICE: [string, string] = ['#include <begin_vertex>', '#include <begin_vertex>\n      vFolhaRecorte = vec3(aFolha.xy / 255.0, aFolha.z);'];

const DECL = `#define FOLHA_RECORTADA
varying vec3 vFolhaRecorte;
// A meia largura da folha (0 a 1) em t, do pé (0) à ponta (1). Nenhuma acaba em bico vivo.
float folhaContorno(float t, float forma, float fino) {
  float cheia = 2.0 * sqrt(max(t * (1.0 - t), 0.0)) * mix(1.12, 0.78, t);
  float ponta = 2.05 * pow(max(t, 0.0), 0.5) * pow(max(1.0 - t, 0.0), 0.72);
  if (forma < 1.5) return cheia;
  // Os dentes são ondas: de longe, menores que o pixel, somem.
  if (forma < 2.5) return ponta * (0.95 - 0.07 * cos(t * 56.0) * fino);
  if (forma < 4.5) return ponta;
  if (forma < 5.5) return cheia * (0.88 - 0.14 * cos(t * 25.0) * fino);
  if (forma < 6.5) return ponta * (0.97 - 0.03 * cos(t * 50.0) * fino);
  // A fita (taboa): quase a mesma largura até o alto, e a ponta fecha redonda.
  return (1.0 - 0.45 * t) * sqrt(max(min(t * 12.0, 1.0) * (1.0 - t * t * t * t * t), 0.0));
}
`;

/** O recorte e a pintura (a forma 4 é a fronde, e a 6, a folha larga, na ordem de `FORMAS_DA_FOLHA`): entra antes da cor da estação e da neve. */
const COR = `#include <color_fragment>
      if (vFolhaRecorte.z > 0.5) {
        float frT = vFolhaRecorte.x, frA = abs(vFolhaRecorte.y * 2.0 - 1.0), frForma = vFolhaRecorte.z;
        float frPasso = max(fwidth(frT), 1e-4), frLargo = max(fwidth(frA), 1e-4);
        if (frForma > 3.5 && frForma < 4.5) {
          // A FRONDE: folíolos redondos que sobem para a ponta, dos dois lados do talo.
          float frQ = frT * 15.0 - 1.5 * frA, frCentro = (floor(frQ) + 0.5) / 15.0;
          float frFino = 1.0 - smoothstep(0.022, 0.05, frPasso);
          float frW = frCentro < 0.1 ? 0.0 : folhaContorno(min(frCentro + 0.02, 0.985), 3.0, 1.0);
          float frS = frA / max(frW, 0.01), frLado = abs(fract(frQ) - 0.5);
          float frMeia = mix(0.5, 0.47 * sqrt(max(1.0 - frS * frS, 0.0)) * (1.05 - 0.25 * frS), frFino);
          float frTalo = 0.035 * (1.15 - frT) + 0.3 * frLargo;
          if (frA > frTalo && (frS > 1.0 || frLado > frMeia)) discard;
          diffuseColor.rgb *= mix(1.0, 0.82 + 0.3 * smoothstep(0.0, 0.9, frLado / max(frMeia, 0.05)), frFino) * (0.86 + 0.2 * min(frS, 1.0));
          diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 1.3 + vec3(0.02, 0.025, 0.004), 1.0 - smoothstep(frTalo * 0.6, frTalo, frA));
        } else {
          float frW = folhaContorno(frT, frForma, 1.0 - smoothstep(0.03, 0.07, frPasso));
          if (frA > max(frW, 0.09 * step(frT, 0.85))) discard;
          float frBeira = frA / max(frW, 0.05);
          // A nervura clara, mais larga no pé, e a beira que clareia antes do corte: o contorno não sai como risco.
          float frMeio = (1.0 - smoothstep(0.03, 0.05 + frLargo, frA)) * (1.0 - 0.7 * frT) * (1.0 - smoothstep(0.12, 0.3, frLargo));
          float frLateral = 0.0;
          if (frForma > 5.5 && frForma < 6.5) {
            // A folha larga: as nervuras laterais sobem do meio para a beira, e entre elas a folha estufa.
            float frFila = (frT - 0.3 * frA) * 8.0, frSalto = max(fwidth(frFila), 1e-4), frDist = abs(fract(frFila + 0.5) - 0.5);
            float frVe = 1.0 - smoothstep(0.25, 0.6, frSalto);
            frLateral = (1.0 - smoothstep(0.02, 0.05 + max(frSalto, 0.05), frDist)) * frVe * (1.0 - 0.6 * frBeira);
            diffuseColor.rgb *= 1.0 + frVe * (0.14 * smoothstep(0.03, 0.4, frDist) - 0.07);
          }
          diffuseColor.rgb *= 1.0 - 0.1 * (1.0 - frBeira) * (1.0 - frMeio) + 0.12 * smoothstep(0.55, 1.0, frBeira);
          diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 1.5 + vec3(0.02, 0.03, 0.006), max(0.6 * frMeio, 0.3 * frLateral));
        }
      }`;

/**
 * O bojo: a normal abre para os lados e da base à ponta, e a folha plana recebe a luz de uma folha curva. `luz_folha`
 * o põe depois de acertar o lado da folha. Pede `vFolhaRecorte`.
 */
export const BOJO_NA_LUZ = `
        if (vFolhaRecorte.z > 0.5) {
          vec3 frPx = dFdx(-vViewPosition), frPy = dFdy(-vViewPosition);
          vec2 frUx = dFdx(vFolhaRecorte.xy), frUy = dFdy(vFolhaRecorte.xy);
          float frDet = sign(frUx.x * frUy.y - frUy.x * frUx.y);
          vec3 frAoLongo = (frPx * frUy.y - frPy * frUx.y) * frDet, frDeLado = (frPy * frUx.x - frPx * frUy.x) * frDet;
          normal += 0.55 * (vFolhaRecorte.y * 2.0 - 1.0) * frDeLado / max(length(frDeLado), 1e-6) + 0.5 * (vFolhaRecorte.x - 0.4) * frAoLongo / max(length(frAoLongo), 1e-6);
        }`;

/**
 * A sombra da folha de cartão grande (samambaia e folha larga): o mesmo contorno, sem dente nem nervura. A moita fica de
 * fora: a folha dela é miúda, e a sombra da touceira já lê redonda.
 */
const CORTE_NA_SOMBRA = `#include <clipping_planes_fragment>
      if (vFolhaRecorte.z > 0.5) {
        float frT = vFolhaRecorte.x, frA = abs(vFolhaRecorte.y * 2.0 - 1.0);
        bool frFronde = vFolhaRecorte.z > 3.5 && vFolhaRecorte.z < 4.5;
        // Entre os folíolos a luz passa: no texel da sombra só cabe um em dois.
        if (frA > max(folhaContorno(frT, 3.0, 0.0), 0.05) || (frFronde && frA > 0.12 && fract(frT * 7.5 - 0.75 * frA) > 0.62)) discard;
      }`;

/** Recorta a folha no passe de sombra. Exige `aFolha`, como `aplicarFolhaRecortada`. */
export function aplicarFolhaNaSombra(mat: THREE.MeshDepthMaterial): void {
  encadearRemendo(mat, 'folha-na-sombra', (shader) => remendar(shader, {
    verticeDecl: VERTICE_DECL,
    vertice: [VERTICE],
    fragmentoDecl: DECL,
    fragmento: [['#include <clipping_planes_fragment>', CORTE_NA_SOMBRA]],
  }));
}

/** O material passa a exigir o atributo `aFolha` (`atributoFolha`). Encadeie depois da folhagem e antes de `aplicarLuzDaFolha`. */
export function aplicarFolhaRecortada(mat: THREE.Material): void {
  encadearRemendo(mat, 'folha-recortada', (shader) => remendar(shader, {
    verticeDecl: VERTICE_DECL,
    vertice: [VERTICE],
    fragmentoDecl: DECL,
    fragmento: [['#include <color_fragment>', COR]],
  }));
}
