/**
 * QUANTO CADA PESO CEDE AO VENTO — LÓGICA PURA. Abaixo do `limiar` o corpo não se mexe; acima, cada unidade de vento que
 * sobra o leva a `leva_ms` m/s. O fundo do clima passa do limiar do leve num pulso ou na tempestade: quem não deve ir com a
 * brisa pergunta por `Vento.noQueVoa`, que a deixa de fora. Números em `dados/vento.json` (`peso`).
 */
import ventoJson from '../../../dados/vento.json';

export interface Peso { readonly limiar: number; readonly leva_ms: number }

/** O que voa: inseto, borboleta, pássaro. */
export const LEVE: Peso = ventoJson.peso.leve;

/** Quanto do vento de força `forca` sobra depois do que o corpo aguenta (0: ele não cede). */
export const sobraDoVento = (forca: number, peso: Peso): number => Math.max(0, forca - peso.limiar);
