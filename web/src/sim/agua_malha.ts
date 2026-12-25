import { beiraHash } from './beira_viva';

/**
 * A MALHA DO RUÍDO DA ÁGUA — os sorteios (`beiraHash`) em volta da câmera, prontos numa textura, para o pixel ler o
 * ruído de valor numa leitura filtrada em vez de sortear quatro cantos. É o mesmo ruído, célula a célula: fora das
 * janelas o sombreador faz a conta de sempre, e o desenho não muda na divisa.
 *
 * Cada janela é um quadrado de `LADO_MALHA` células em volta de um centro, guardado em anel: a célula (i, j) mora no
 * texel (i mod lado, j mod lado). Andar só sorteia as células que entram.
 */
export const LADO_MALHA = 512;
/** O centro anda aos saltos deste tanto de células. */
const SALTO = 32;
/** Até onde (u) da câmera o pixel lê a malha. Limitam a segunda oitava dos riscos, o maior avanço deles e o `SALTO`. */
export const ALCANCE_MALHA = 64;

/** Onde cada janela lê: célula = giro · ponto · escala + soma + tempo · deriva. Os números são os do sombreador. */
interface Janela { escala: number; giro: readonly [number, number]; soma: number; deriva: readonly [number, number] }
export const JANELAS_MALHA: readonly Janela[] = [
  // As duas oitavas dos riscos da correnteza (`aguaRuidoF2`): a segunda é a primeira girada, 2,3 vezes mais fina.
  { escala: 1.3, giro: [1, 0], soma: 0, deriva: [0, 0] },
  { escala: 1.3 * 2.3, giro: [0.8, 0.6], soma: 3.1, deriva: [0, 0] },
  // As manchas e a fase das marolas do lago.
  { escala: 0.45, giro: [1, 0], soma: 0, deriva: [0.04, -0.03] },
  { escala: 0.35, giro: [1, 0], soma: 0, deriva: [0, 0] },
];

/** `n`/65536 em meia precisão (f16), truncado: o erro fica abaixo de 1/2048. */
function meiaPrecisao(n: number): number {
  if (n < 4) return n * 256; // abaixo do menor normal
  const e = 31 - Math.clz32(n);
  return ((e - 1) << 10) | (((n << 10) >>> e) & 1023);
}

const MEIO = LADO_MALHA / 2;

export class MalhaDoRuido {
  /** Uma camada por janela, em f16. */
  readonly dados = new Uint16Array(LADO_MALHA * LADO_MALHA * JANELAS_MALHA.length);
  private readonly centros: ([number, number] | null)[] = JANELAS_MALHA.map(() => null);

  /** Leva as janelas ao ponto `(x, z)` do mundo no tempo `t` e devolve as camadas que mudaram. */
  andar(x: number, z: number, t: number): number[] {
    const mudou: number[] = [];
    JANELAS_MALHA.forEach(({ escala, giro: [c, s], soma, deriva }, camada) => {
      const i = (c * x - s * z) * escala + soma + t * deriva[0], j = (s * x + c * z) * escala + soma + t * deriva[1];
      const antes = this.centros[camada]!;
      if (antes && Math.abs(i - antes[0]) <= SALTO && Math.abs(j - antes[1]) <= SALTO) return;
      const agora: [number, number] = [Math.round(i / SALTO) * SALTO, Math.round(j / SALTO) * SALTO];
      this.sortear(camada, agora, antes);
      this.centros[camada] = agora;
      mudou.push(camada);
    });
    return mudou;
  }

  /** Sorteia as células da janela em volta de `[ci, cj]` que a de `antes` não tinha. */
  private sortear(camada: number, [ci, cj]: [number, number], antes: [number, number] | null): void {
    const base = camada * LADO_MALHA * LADO_MALHA, resto = LADO_MALHA - 1;
    for (let j = cj - MEIO; j < cj + MEIO; j++) {
      const linhaJa = antes !== null && j >= antes[1] - MEIO && j < antes[1] + MEIO;
      for (let i = ci - MEIO; i < ci + MEIO; i++) {
        if (linhaJa && i >= antes[0] - MEIO && i < antes[0] + MEIO) { i = antes[0] + MEIO - 1; continue; }
        this.dados[base + (j & resto) * LADO_MALHA + (i & resto)] = meiaPrecisao(Math.floor(beiraHash(i, j) * 65536));
      }
    }
  }
}
