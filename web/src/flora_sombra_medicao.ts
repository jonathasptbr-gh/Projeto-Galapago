import * as THREE from 'three';
import { OTIM } from './otim';

/**
 * AC14 — CHAVE DE MEDIÇÃO DA COPA T3 (guia em `docs/guias/medicao.md#etapas-da-gpu`).
 *
 * Uma chave do `OTIM` que nasce LIGADA (o jogo de hoje, o mesmo programa e a
 * mesma chave de programa) e que só uma etapa da GPU desliga:
 *
 * - `copaVentoNoVertice`: desligada, a copa T3 (cor e a gêmea do pré-passe,
 *   o mesmo texto de vértice) não soma a dobra do vento (B50, `dobraCopa`,
 *   `makeLeafMaterial`). O termo dela é UM por árvore (`dobraDaArvore`: só
 *   depende da base da instância e do tempo) e desde o B50c vem pronto de uma
 *   textura; o vértice só lê e soma os pesos. A diferença medida é o que
 *   sobrou do vento no vértice; a imagem do bloco fica sem balanço.
 *
 * Trocar recompila no próximo desenho (o `needsUpdate` no `onBeforeRender`,
 * como o `mediumpFragmento`); a gêmea do pré-passe é vigiada à parte
 * (`vigiarChavesDaCopa`), para o vértice dela trocar junto com o da cor.
 */

/**
 * A dobra da copa (`world.makeLeafMaterial`, B50: o termo por árvore e os
 * pesos do vértice), numa soma só; o pêndulo do salgueiro vem depois e fica.
 */
const VENTO_POR_ARVORE = ['transformed += dobraCopa;'];

/** O estado da chave na chave do programa ('' com ela ligada: a de hoje). */
export function estadoChavesDaCopa(): string {
  return OTIM.copaVentoNoVertice ? '' : '|ac14:sem-vento';
}

/** Os trechos da medição sobre o texto da copa (puro: testado). */
export function aplicarChavesDaCopa(shader: { vertexShader: string; fragmentShader: string }): void {
  if (!OTIM.copaVentoNoVertice) {
    for (const linha of VENTO_POR_ARVORE) {
      const v = shader.vertexShader.replace(linha, '');
      if (v === shader.vertexShader) console.warn(`[AC14] copa sem o balanço por árvore: âncora não achada (${linha})`);
      shader.vertexShader = v;
    }
  }
}

/** Recompila `mat` no próximo desenho quando as chaves mudam. */
export function vigiarChavesDaCopa(mat: THREE.Material): void {
  let aplicado = estadoChavesDaCopa();
  const anterior = mat.onBeforeRender;
  mat.onBeforeRender = function (this: THREE.Material, ...args: Parameters<THREE.Material['onBeforeRender']>): void {
    const agora = estadoChavesDaCopa();
    if (agora !== aplicado) {
      aplicado = agora;
      mat.needsUpdate = true;
    }
    anterior.apply(this, args);
  };
}

/**
 * Liga as chaves no material de cor da copa T3 (antes do `mediump` e do
 * pré-passe: os dois leem o texto já trocado e a chave de programa dele).
 */
export function comChavesDaCopa(mat: THREE.Material): void {
  const compilar = mat.onBeforeCompile;
  mat.onBeforeCompile = (shader, renderer) => {
    compilar.call(mat, shader, renderer);
    aplicarChavesDaCopa(shader);
  };
  const chave = mat.customProgramCacheKey;
  mat.customProgramCacheKey = () => `${chave.call(mat)}${estadoChavesDaCopa()}`;
  vigiarChavesDaCopa(mat);
}
