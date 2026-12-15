/**
 * VAGAS JUNTAS NO COMEÇO (L1.12b, 2026-12-15) — LÓGICA PURA.
 *
 * Os uniformes do vento (`uRajadas`, `uBrisas`) têm vagas fixas de 4
 * números; a vaga sem força não soma nada no shader. Juntando as vivas no
 * começo, na MESMA ordem, e zerando o resto, o laço do shader para na
 * primeira vazia (`break`) em vez de testar todas: pula só o que somava
 * nada, e as somas restantes acontecem na mesma ordem (bit a bit igual).
 */

/**
 * Junta no começo de `vagas` (4 números por vaga) as vagas em que
 * `viva(vagas[i * 4 + campo])`, na ordem em que estavam, e zera as outras.
 * `viva` é o teste do shader sobre o número já em float32. Devolve quantas.
 */
export function juntarVagas(vagas: Float32Array, campo: number, viva: (v: number) => boolean): number {
  const n = Math.floor(vagas.length / 4);
  let k = 0;
  for (let i = 0; i < n; i++) {
    if (!viva(vagas[i * 4 + campo])) continue;
    if (k !== i) {
      vagas[k * 4] = vagas[i * 4];
      vagas[k * 4 + 1] = vagas[i * 4 + 1];
      vagas[k * 4 + 2] = vagas[i * 4 + 2];
      vagas[k * 4 + 3] = vagas[i * 4 + 3];
    }
    k++;
  }
  vagas.fill(0, k * 4, n * 4);
  return k;
}

/** A banda de rajada viva: o shader pula `b.y <= 0.0` (`rajadaEm`). */
export const rajadaViva = (forca: number): boolean => !(forca <= 0);
/** O sopro vivo: o shader só soma com `b.z > 0.0` (`brisaResposta`). */
export const brisaViva = (peso: number): boolean => peso > 0;
