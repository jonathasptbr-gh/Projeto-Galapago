import * as THREE from 'three';
import { OTIM } from './otim';

/**
 * AC16 — CHAVES DE MEDIÇÃO DA ÁGUA (guia em `docs/guias/agua.md#opções-de-medição`).
 *
 * O shader da água (`materialAguaRasa`) tem trechos atrás de um `#define` posto
 * aqui, no começo do fragmento, que uma chave de `OTIM` liga e desliga:
 *
 * - `AGUA_SEM_RAIO` (só na lâmina das poças e da cheia, quando
 *   `OTIM.aguaPocasComRaio` está desligada, o padrão): a poça reflete só o céu
 *   pintado e o animal do jogador, sem o raio na cena; lagos e rios seguem com ele, menos na cheia,
 *   quando esta lâmina os cobre.
 *
 * Trocar recompila no próximo desenho (o `needsUpdate` no `onBeforeRender`,
 * como no AC14).
 */

/** O estado das chaves na chave do programa ('' = com o raio). `poca`: a lâmina das poças. */
export function estadoChavesDaAgua(poca = false): string {
  const raio = !poca || OTIM.aguaPocasComRaio;
  return raio ? '' : '|ac16:p';
}

/** Os `#define` do estado atual, para o começo do fragmento (`poca`: a lâmina das poças e da cheia). */
export function definesDaAgua(poca = false): string {
  return poca && !OTIM.aguaPocasComRaio ? '#define AGUA_SEM_RAIO\n' : '\n';
}

/** Recompila `mat` no próximo desenho quando as chaves mudam; a chave de programa leva o estado. */
export function comChavesDaAgua(mat: THREE.Material, poca = false): void {
  const chave = mat.customProgramCacheKey;
  mat.customProgramCacheKey = () => `${chave.call(mat)}${estadoChavesDaAgua(poca)}`;
  let aplicado = estadoChavesDaAgua(poca);
  const anterior = mat.onBeforeRender;
  mat.onBeforeRender = function (this: THREE.Material, ...args: Parameters<THREE.Material['onBeforeRender']>): void {
    const agora = estadoChavesDaAgua(poca);
    if (agora !== aplicado) {
      aplicado = agora;
      mat.needsUpdate = true;
    }
    anterior.apply(this, args);
  };
}
