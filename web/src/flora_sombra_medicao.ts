import * as THREE from 'three';
import { OTIM } from './otim';
import { SOMBRA_UMA_AMOSTRA } from './sombra_amostras';

/**
 * AC14 — CHAVES DE MEDIÇÃO DA COPA T3 (estudo `docs/estudos/flora-sombra`).
 *
 * Duas chaves do `OTIM` que nascem LIGADAS (o jogo de hoje, o mesmo programa
 * e a mesma chave de programa) e que só o TESTE DE GPU desliga, para medir o
 * teto de duas propostas do estudo no aparelho:
 *
 * - `copaVentoNoVertice`: desligada, a copa T3 (cor e a gêmea do pré-passe,
 *   o mesmo texto de vértice) não soma o balanço do vento por árvore
 *   (`windSway` e o sopro do bote, `makeLeafMaterial`). Esse deslocamento é UM
 *   por árvore (só depende da base da instância e do tempo), mas é calculado em
 *   cada vértice da copa, duas vezes (pré-passe e cor). A diferença medida é o
 *   teto do que o "vento por árvore" (a conta uma vez por instância, fora do
 *   vértice) pouparia; a imagem do bloco fica sem balanço.
 * - `copaSombraCincoAmostras`: desligada, a copa T3 lê a sombra do sol com uma
 *   amostra (`sombra_amostras`, o D-L5 da grama) em vez das 5 do PCF: a borda
 *   da sombra dentro da copa fica 1 texel mais dura.
 *
 * Trocar recompila no próximo desenho (o `needsUpdate` no `onBeforeRender`,
 * como o `mediumpFragmento`); a gêmea do pré-passe é vigiada à parte
 * (`vigiarChavesDaCopa`), para o vértice dela trocar junto com o da cor.
 */

/**
 * O balanço por árvore da copa rígida (`world.makeLeafMaterial`): as duas
 * somas, que outros trechos (o pêndulo do salgueiro) separam no texto.
 */
const VENTO_POR_ARVORE = ['transformed.xz += dirCopa * windSway;', 'transformed.xz += soproCopaL;'];

/** O estado das duas chaves na chave do programa ('' com as duas ligadas: a chave de hoje). */
export function estadoChavesDaCopa(): string {
  if (OTIM.copaVentoNoVertice && OTIM.copaSombraCincoAmostras) return '';
  return `|ac14:${OTIM.copaVentoNoVertice ? 'v' : '-'}${OTIM.copaSombraCincoAmostras ? 's5' : 's1'}`;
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
  if (!OTIM.copaSombraCincoAmostras) {
    shader.fragmentShader = shader.fragmentShader.replace('#include <shadowmap_pars_fragment>', SOMBRA_UMA_AMOSTRA);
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
