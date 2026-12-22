/**
 * NERVURAS DA FOLHA LARGA (R40): a planta do sub-bosque tem folhas grandes de
 * quatro triângulos, lisas. O desenho sai por pixel de um `uv` da folha: `u`
 * do pecíolo à ponta, `v` de uma borda à outra (0,5 é a nervura do meio). A
 * haste leva `u = 0`, onde o desenho não entra.
 *
 * A malha vem da oficina sempre na mesma ordem (`subBosqueMalha`): por haste,
 * o cilindro da haste e duas folhas; o `uv` se lê dessa ordem, sem mudar o
 * arquivo.
 */
import * as THREE from 'three';
import { encadearRemendo, remendar } from './remendo';

/** Triângulos por haste da malha: os da haste e os das duas folhas. */
export const TRI_HASTE = 9;
export const TRI_FOLHA = 4;
export const TRI_GRUPO = TRI_HASTE + 2 * TRI_FOLHA;

/** Os quatro triângulos da folha (`Oficina.folha`), na ordem em que `makeGeometry` os deixa. */
const BASE = [0, 0.5], MEIO = [0.46, 0.5], PONTA = [1, 0.5], ESQ = [0.42, 1], DIR = [0.42, 0];
const FOLHA = [BASE, ESQ, MEIO, ESQ, PONTA, MEIO, PONTA, DIR, MEIO, DIR, BASE, MEIO].flat();

/** O `uv` das folhas de uma malha de `n` vértices; `null` se ela não tem a ordem da oficina. */
export function uvDasFolhas(n: number): THREE.Float32BufferAttribute | null {
  if (n === 0 || n % (TRI_GRUPO * 3)) return null;
  const uv = new Float32Array(n * 2).fill(0.5);
  for (let i = 0; i < n; i++) {
    const noGrupo = i % (TRI_GRUPO * 3) - TRI_HASTE * 3;
    if (noGrupo < 0) { uv[i * 2] = 0; continue; }
    const k = noGrupo % (TRI_FOLHA * 3);
    uv[i * 2] = FOLHA[k * 2];
    uv[i * 2 + 1] = FOLHA[k * 2 + 1];
  }
  return new THREE.Float32BufferAttribute(uv, 2);
}

/** O desenho no material da folha larga: a nervura do meio, as laterais em V e a borda mais escura. Antes da cor da estação e da neve. */
export function aplicarNervura(mat: THREE.Material): void {
  encadearRemendo(mat, 'nervura', (shader) => remendar(shader, {
    verticeDecl: 'varying vec2 vFolhaDesenho;\n',
    vertice: [['#include <begin_vertex>', '#include <begin_vertex>\n      vFolhaDesenho = uv;']],
    fragmentoDecl: 'varying vec2 vFolhaDesenho;\n',
    fragmento: [['#include <color_fragment>', `#include <color_fragment>
      {
        float nLado = abs(vFolhaDesenho.y * 2.0 - 1.0);
        // As laterais sobem da nervura do meio para a borda.
        float nFila = (vFolhaDesenho.x - 0.38 * nLado) * 8.0;
        float nPasso = max(fwidth(nFila), 1e-4);
        float nDist = abs(fract(nFila + 0.5) - 0.5);
        // De longe a fila fica menor que o pixel: some, sem cintilar.
        float nLateral = (1.0 - smoothstep(0.05, 0.05 + max(nPasso, 0.06), nDist)) * (1.0 - smoothstep(0.25, 0.6, nPasso));
        float nMeio = 1.0 - smoothstep(0.05, 0.05 + max(fwidth(nLado), 0.05), nLado);
        float nNaFolha = smoothstep(0.0, 0.04, vFolhaDesenho.x);
        // Entre duas nervuras a folha estufa: clareia no meio do gomo e escurece rente à nervura e à borda.
        float nGomo = 0.84 + 0.24 * smoothstep(0.05, 0.4, nDist) - 0.16 * nLado * nLado;
        vec3 nCor = diffuseColor.rgb * nGomo;
        nCor = mix(nCor, diffuseColor.rgb * 1.45 + vec3(0.03, 0.045, 0.01), max(0.85 * nMeio, 0.55 * nLateral * (1.0 - 0.4 * nLado)));
        diffuseColor.rgb = mix(diffuseColor.rgb, nCor, nNaFolha);
      }`]],
  }));
}
