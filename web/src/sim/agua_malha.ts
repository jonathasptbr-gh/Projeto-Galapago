import { beiraHash } from './beira_viva';

/**
 * A MALHA DO RUÍDO DA ÁGUA (só na etapa `agua-riscos-textura` do TESTE DE GPU) — os sorteios (`beiraHash`) em volta de
 * um ponto, prontos para uma textura: o pixel lê o ruído de valor numa leitura filtrada em vez de sortear quatro cantos.
 *
 * Cada janela é um quadrado de `LADO_MALHA` células em volta do centro, guardado em anel: a célula (i, j) mora no texel
 * (i mod lado, j mod lado). É o mesmo ruído, célula a célula: fora do alcance o sombreador faz a conta de sempre.
 */
export const LADO_MALHA = 512;
/** Até onde (u) do ponto o pixel lê a malha: a segunda oitava dos riscos, com o maior avanço deles, ainda cabe na janela. */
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
export function meiaPrecisao(n: number): number {
  if (n < 4) return n * 256; // abaixo do menor normal
  const e = 31 - Math.clz32(n);
  return ((e - 1) << 10) | (((n << 10) >>> e) & 1023);
}

/** As janelas em volta de `(x, z)` do mundo no tempo `t`: uma camada por janela, em f16. */
export function sortearMalha(x: number, z: number, t: number): Uint16Array<ArrayBuffer> {
  const area = LADO_MALHA * LADO_MALHA, meio = LADO_MALHA / 2, resto = LADO_MALHA - 1;
  const dados = new Uint16Array(area * JANELAS_MALHA.length);
  JANELAS_MALHA.forEach(({ escala, giro: [c, s], soma, deriva }, camada) => {
    const ci = Math.round((c * x - s * z) * escala + soma + t * deriva[0]), cj = Math.round((s * x + c * z) * escala + soma + t * deriva[1]);
    for (let j = cj - meio; j < cj + meio; j++) for (let i = ci - meio; i < ci + meio; i++)
      dados[camada * area + (j & resto) * LADO_MALHA + (i & resto)] = meiaPrecisao(Math.floor(beiraHash(i, j) * 65536));
  });
  return dados;
}
