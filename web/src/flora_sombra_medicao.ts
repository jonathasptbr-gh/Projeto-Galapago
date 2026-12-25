import * as THREE from 'three';
import { OTIM } from './otim';
import { SOMBRA_SO_NA_BORDA, SOMBRA_UMA_AMOSTRA } from './sombra_amostras';

/**
 * AC14 — CHAVES DE MEDIÇÃO DA COPA T3 (guia em `docs/guias/medicao.md#teste-de-gpu`).
 *
 * Três chaves do `OTIM` que nascem LIGADAS (o jogo de hoje, o mesmo programa
 * e a mesma chave de programa) e que só o TESTE DE GPU desliga, para medir o
 * teto de três propostas no aparelho:
 *
 * - `copaVentoNoVertice`: desligada, a copa T3 (cor e a gêmea do pré-passe,
 *   o mesmo texto de vértice) não soma a dobra do vento (B50, `dobraCopa`,
 *   `makeLeafMaterial`). O termo dela é UM por árvore (`dobraDaArvore`: só
 *   depende da base da instância e do tempo) e desde o B50c vem pronto de uma
 *   textura; o vértice só lê e soma os pesos. A diferença medida é o que
 *   sobrou do vento no vértice; a imagem do bloco fica sem balanço.
 * - `copaSombraCincoAmostras`: desligada, a copa T3 lê a sombra do sol com uma
 *   amostra (`sombra_amostras`, o D-L5 da grama) em vez das 5 do PCF: a borda
 *   da sombra dentro da copa fica 1 texel mais dura.
 * - `copaSombraCincoEmTudo`: desligada, a copa T3 lê 2 das 5 e só onde elas
 *   não bastam (a borda) lê as outras 3. Com as duas desligadas vale a de 1.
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

/** O estado das chaves na chave do programa ('' com todas ligadas: a chave de hoje). */
export function estadoChavesDaCopa(): string {
  const amostras = !OTIM.copaSombraCincoAmostras ? 's1' : OTIM.copaSombraCincoEmTudo ? 's5' : 's2';
  if (OTIM.copaVentoNoVertice && amostras === 's5') return '';
  return `|ac14:${OTIM.copaVentoNoVertice ? 'v' : '-'}${amostras}`;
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
  if (!OTIM.copaSombraCincoAmostras || !OTIM.copaSombraCincoEmTudo) {
    const leitura = OTIM.copaSombraCincoAmostras ? SOMBRA_SO_NA_BORDA : SOMBRA_UMA_AMOSTRA;
    shader.fragmentShader = shader.fragmentShader.replace('#include <shadowmap_pars_fragment>', leitura);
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
