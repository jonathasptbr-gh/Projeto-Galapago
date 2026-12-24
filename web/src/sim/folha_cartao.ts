/**
 * O DESENHO DAS FOLHAS NO CHÃO (R32), pintado em código: um atlas com uma linha
 * por forma de folha e, nela, a folha sozinha em três poses e grupinhos de duas a quatro. A cor é da espécie, e aqui
 * só há o que não muda com ela. Puro: a mesma semente dá os mesmos bytes.
 */
import { hash2 } from './mapa/ruido';
import { clamp01 } from './rng';

/** As formas de folha, na ordem das linhas do atlas (`forma` em `flora_especies.json › folhagens`). */
export const FORMAS_DE_FOLHA = ['oval', 'lobada', 'fina'] as const;
export type FormaDeFolha = (typeof FORMAS_DE_FOLHA)[number];
/** Folhas em cada desenho da linha: a maioria é uma folha só. */
export const GRUPINHOS = [1, 1, 1, 2, 2, 3, 3, 4] as const;
/** Desenhos por forma. */
export const PUNHADOS = GRUPINHOS.length;
/** Meio comprimento da folha, em lados da célula, por quantas há nela: o tamanho da folha no mundo é o mesmo. */
export const MEIA_NA_CELULA = [0, 0.37, 0.27, 0.225, 0.2] as const;
/** Lado (px) da célula. */
const CELULA = 64;
/** Largura (em meios comprimentos) e força da sombra que a folha de cima faz na de baixo. */
const SOMBRA = { largura: 0.3, forca: 0.6 } as const;
/** Bordo livre da célula: nenhuma folha toca o vizinho do atlas. */
const BORDO = 0.02;
const S_PUNHADO = 74017;

/** Meia largura da folha, em meios comprimentos, na posição `u` (−1 no pé, 1 na ponta). */
function meiaLargura(forma: FormaDeFolha, u: number): number {
  const curva = Math.max(0, 1 - u * u);
  if (forma === 'fina') return 0.3 * curva ** 0.8;
  if (forma === 'lobada') return 0.56 * curva ** 0.55 * (0.74 + 0.26 * Math.cos((u + 0.1) * 10));
  return 0.58 * curva ** 0.75 * (1 - 0.18 * u);
}

export const MEDIA_DO_ATLAS = { claro: 0.599, veio: 0.448 } as const;

/** RGBA: o tom (R), qual das duas cores da espécie (G) e a cobertura (A). */
export function atlasDasFolhas(): { dados: Uint8Array; largura: number; altura: number } {
  const largura = CELULA * PUNHADOS, altura = CELULA * FORMAS_DE_FOLHA.length;
  const dados = new Uint8Array(largura * altura * 4);
  // Fora da folha a cor é a de uma folha média: a redução da textura não escurece o contorno.
  for (let i = 0; i < dados.length; i += 4) { dados[i] = 150; dados[i + 1] = 128; }
  FORMAS_DE_FOLHA.forEach((forma, linha) => {
    for (let p = 0; p < PUNHADOS; p++) for (let n = 0; n < GRUPINHOS[p]; n++) {
      const h = (s: number): number => hash2(linha * 97 + p, n, S_PUNHADO + s);
      const quantas = GRUPINHOS[p], meia = MEIA_NA_CELULA[quantas] * (0.85 + 0.15 * h(0));
      // As do grupinho em volta do meio, tocando-se de leve.
      const longe = quantas === 1 ? 0 : (0.5 - BORDO - meia * 1.25) * (0.75 + 0.25 * h(1)), lado = ((n + 0.5 * h(2)) / quantas) * Math.PI * 2 + p;
      const mx = 0.5 + Math.cos(lado) * longe, my = 0.5 + Math.sin(lado) * longe;
      const giro = h(3) * Math.PI * 2, c = Math.cos(giro), s = Math.sin(giro);
      const tom = 0.38 + 0.52 * h(4), mistura = h(5), dobra = (h(6) - 0.5) * 0.5;
      const alcance = Math.ceil(meia * (1.25 + SOMBRA.largura) * CELULA);
      for (let j = -alcance; j <= alcance; j++) for (let i = -alcance; i <= alcance; i++) {
        const px = Math.floor(mx * CELULA) + i, py = Math.floor(my * CELULA) + j;
        if (px < 0 || py < 0 || px >= CELULA || py >= CELULA) continue;
        const dx = ((px + 0.5) / CELULA - mx) / meia, dy = ((py + 0.5) / CELULA - my) / meia;
        const u = dx * c + dy * s, v = -dx * s + dy * c;
        const cabo = u < -0.9 && u > -1.25 ? 0.07 : 0;
        const w = Math.max(cabo, Math.abs(u) < 1 ? meiaLargura(forma, u) : 0);
        const dentro = w > 0 ? clamp01((w - Math.abs(v)) * meia * CELULA + 0.5) : 0;
        const k = ((linha * CELULA + py) * largura + p * CELULA + px) * 4;
        if (dentro <= 0) {
          const fora = Math.max(Math.abs(v) - meiaLargura(forma, Math.max(-1, Math.min(1, u))), Math.abs(u) - 1) / SOMBRA.largura;
          if (fora < 1 && dados[k + 3]) dados[k] = Math.round(dados[k] * (1 - SOMBRA.forca * (1 - fora)));
          continue;
        }
        // As duas metades pegam luz diferente; a nervura é clara e a borda, escura.
        const luz = tom * (1 + (v > 0 ? dobra : -dobra)) * (Math.abs(v) < 0.055 ? 1.18 : 1) * (w - Math.abs(v) < 0.12 ? 0.72 : 1);
        dados[k] = Math.round(dados[k] * (1 - dentro) + Math.min(255, luz * 255) * dentro);
        dados[k + 1] = Math.round(dados[k + 1] * (1 - dentro) + mistura * 255 * dentro);
        dados[k + 3] = Math.max(dados[k + 3], Math.round(dentro * 255));
      }
    }
  });
  return { dados, largura, altura };
}
