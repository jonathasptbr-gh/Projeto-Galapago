/**
 * ORIGEM FLUTUANTE DO DESENHO (GL1, 2026-12-14) — a vista sem tremor longe da
 * origem.
 *
 * O polo fica a ~100 000 células (GL0). A simulação não sofre com isso: o
 * corpo, a `Mundo` e o traço andam em px LOCAIS da janela (80×80 células) e o
 * campo procedural roda em `number` (float64). O problema é a GPU: a cena é
 * montada em unidades de MUNDO (vértices do chão, da água, da grama e da
 * flora já em coordenada absoluta) e o shader multiplica em float32. A
 * 100 000 células o passo do float32 é 1/128 de célula; a translação da
 * câmera (~10⁵) arredondada a cada quadro faz o mundo inteiro tremer até ~1/100
 * de célula — 1–3 px de tela na pinça mais próxima.
 *
 * A saída, num ponto só e sem tocar em nenhuma malha: a cada quadro, a
 * translação da vista é partida em duas. A parte GROSSA vai na matriz de vista
 * já arredondada para float32 (`Math.fround`), então a GPU a recebe sem erro e
 * a soma com o vértice (que tem o mesmo módulo e sinal oposto) é exata; o
 * RESTO (< 1/256 de célula) vai na projeção, onde os números são pequenos.
 * Matematicamente `P·V = P'·V'`: o enquadramento, o recorte e a ordem de
 * desenho não mudam, e perto da origem a diferença é zero. É a origem
 * flutuante "rebaseada" a cada quadro na própria câmera.
 *
 * Limite (documentado no guia): o erro de cada vértice passa a ser ESTÁTICO
 * (o arredondamento do próprio vértice a 10⁵, ≤ 1/256 de célula, igual em
 * todos os quadros), desde que a GPU some a translação por último em
 * `M·v` — a ordem do GLSL `mat4 * vec4` (colunas x, y, z e então w).
 */

import * as THREE from 'three';

/** Translação `[x, y, z]` da matriz (colunas 12–14 de `elements`). */
function translacao(m: THREE.Matrix4): [number, number, number] {
  const e = m.elements;
  return [e[12], e[13], e[14]];
}

/**
 * Parte a translação da vista: devolve o resto `r` (pequeno) e grava em `vista`
 * a translação grossa, exata em float32. `vista_antes = T(r) · vista_depois`.
 */
export function separarTranslacaoDaVista(vista: THREE.Matrix4): [number, number, number] {
  const [tx, ty, tz] = translacao(vista);
  const qx = Math.fround(tx), qy = Math.fround(ty), qz = Math.fround(tz);
  const e = vista.elements;
  e[12] = qx;
  e[13] = qy;
  e[14] = qz;
  return [tx - qx, ty - qy, tz - qz];
}

/** `projecao ← projecao · T(r)`: o resto da vista entra na projeção. */
export function somarRestoNaProjecao(projecao: THREE.Matrix4, r: readonly [number, number, number]): void {
  const e = projecao.elements;
  // P·T(r): a 4ª coluna ganha P(3×4)·[r, 0].
  for (let i = 0; i < 4; i++) e[12 + i] += e[i] * r[0] + e[4 + i] * r[1] + e[8 + i] * r[2];
}

const PROJ_SALVA = new THREE.Matrix4();
const PROJ_INV_SALVA = new THREE.Matrix4();

/**
 * Desenha `cena` com `camera` usando a vista partida. A câmera volta como
 * estava (matrizes e auto-atualização) depois do desenho.
 */
export function desenharComOrigemFlutuante(
  renderer: THREE.WebGLRenderer,
  cena: THREE.Object3D,
  camera: THREE.Camera,
): void {
  camera.updateMatrixWorld();
  PROJ_SALVA.copy(camera.projectionMatrix);
  PROJ_INV_SALVA.copy(camera.projectionMatrixInverse);
  const auto = camera.matrixWorldAutoUpdate;
  const r = separarTranslacaoDaVista(camera.matrixWorldInverse);
  somarRestoNaProjecao(camera.projectionMatrix, r);
  camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
  // Sem isto o `render` recalcularia a vista inteira e desfaria a partição.
  camera.matrixWorldAutoUpdate = false;
  try {
    renderer.render(cena, camera);
  } finally {
    camera.matrixWorldAutoUpdate = auto;
    camera.projectionMatrix.copy(PROJ_SALVA);
    camera.projectionMatrixInverse.copy(PROJ_INV_SALVA);
    camera.matrixWorldInverse.copy(camera.matrixWorld).invert();
  }
}
