import * as THREE from 'three';
import { OTIM } from './otim';

/**
 * AC16 — CHAVES DE MEDIÇÃO DA ÁGUA (guia em `docs/guias/agua.md#opções-de-medição`).
 *
 * O shader da lâmina de lago e rio (`materialAguaRasa`, com contorno) tem
 * trechos que o TESTE DE GPU troca para medir no aparelho, cada um atrás de um
 * `#define` posto aqui, no começo do fragmento:
 *
 * - `AGUA_SEM_RAIO` (só na lâmina das poças e da cheia, quando
 *   `OTIM.aguaPocasComRaio` desliga): a poça reflete só o céu pintado, sem o
 *   raio na cena; lagos e rios seguem com ele.
 *
 * Com as chaves no padrão, nenhum define entra e a chave de programa não muda.
 * Trocar recompila no próximo desenho (o `needsUpdate` no `onBeforeRender`,
 * como no AC14).
 */

/** O estado das chaves na chave do programa ('' no padrão: a chave de hoje). `poca`: a lâmina das poças. */
export function estadoChavesDaAgua(poca = false): string {
  const raio = !poca || OTIM.aguaPocasComRaio;
  // AG1b: o contorno na linha d'água (desligado = a chave de hoje).
  const linha = OTIM.aguaContornoLinha ? '|ag1b' : '';
  // As opções da correnteza (sem nenhuma, a chave de hoje).
  const corre = `${OTIM.aguaEspumaPedra ? '|espuma' : ''}${OTIM.aguaRastroV ? '|v' : ''}`;
  return `${raio ? '' : '|ac16:p'}${linha}${corre}`;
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
