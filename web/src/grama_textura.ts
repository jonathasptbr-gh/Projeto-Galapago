/**
 * CARTÃO DO CARPETE — a textura de lâminas da grama, gerada em CÓDIGO.
 *
 * O operador pediu um gramado CHEIO (leitura de Breath of the Wild), não uma
 * cerda solta: a camada de base do gramado é feita de **cartões** — quadrados
 * retos, baratos (4 triângulos por tufo) — cobertos por esta textura alfa. Ela
 * desenha um TUFO de lâminas curvas de larguras, alturas e vergas diferentes,
 * então o que a tela mostra é silhueta orgânica, nunca um retângulo.
 *
 * Regras daqui (as mesmas de `chao_view.ts` para a textura de detalhe):
 *
 * - **Sem asset e sem `Math.random`**: os bytes saem de um LCG com semente
 *   fixa, então o cartão é o mesmo em qualquer aparelho e em qualquer quadro.
 *   Nada de PNG no `public/` — não há cache de URL para invalidar no `sw.js`.
 * - **128×128 RGBA, fundo transparente**: a linha 0 do `Uint8Array` é a BASE do
 *   cartão (a textura é usada com `flipY = false` e `uv.y = 0` na base), e os
 *   quatro cantos ficam com alfa 0.
 * - **Lâmina curva e afilada**: a largura cai de `largura` (7–14 px) na base
 *   até quase nada na ponta, e o centro anda com a verga (`verga · t²`) — é o
 *   que dá a curva; reta é o que o operador recusou.
 * - **Sombreamento gravado na arte** (2026-11-30): o operador reclamou que a
 *   grama era chapada. Cada lâmina carrega um gradiente vertical de
 *   `CARTAO_TOM_BASE` (0,45) na base a `CARTAO_TOM_PONTA` (1,0) na ponta e a
 *   **borda da silhueta** escurece até `CARTAO_TOM_BORDA` (0,62) — é ela que lê
 *   como o vão/sombra entre uma lâmina e a que está atrás. O `shader` ainda
 *   multiplica um AO por cima (vertical, por instância e de contato); a arte
 *   entrega a sombra onde o alfa é opaco, sem custo de fragmento.
 * - **Cor quase neutra**: a lâmina é um cinza-esverdeado claro. O MATIZ vem da
 *   estação (`uGramaA`/`uGramaB` multiplicam esta textura no fragmento); pintar
 *   verde aqui escureceria tudo (verde × verde).
 *
 * Quem desenha os cartões é `grama_view.ts` (`geometriaCartao`), e a prova de
 * silhueta está em `tests/vegetacao.test.ts`.
 */

/** Lado da textura em pixels (quadrada, potência de dois: mipmap sem dor). */
export const CARTAO_LADO = 128;

/** Quantas lâminas o tufo do cartão desenha (o pedido: ~8–12). */
export const CARTAO_LAMINAS = 12;

/** Faixa aceita pela prova: nem um borrão de uma lâmina, nem uma moita. */
export const CARTAO_LAMINAS_MIN = 8;
export const CARTAO_LAMINAS_MAX = 12;

/** Semente fixa: o cartão é sempre o mesmo (e o mesmo em todo aparelho). */
export const SEMENTE_CARTAO = 20261130;

/**
 * O gradiente vertical GRAVADO na textura: a base da lâmina recebe 0,45 da cor
 * e a ponta 1,0. É o grosso do sombreamento entre lâminas (o shader soma um AO
 * por cima); sem ele a lâmina saía chapada e o gramado lia como um tapete.
 */
export const CARTAO_TOM_BASE = 0.45;
export const CARTAO_TOM_PONTA = 1.0;

/**
 * Quanto a SILHUETA da lâmina escurece (1 = sem sombra, 0,62 = beira escura).
 * A beira de cada lâmina fica mais escura que o miolo; onde outra lâmina
 * encosta/sobrepõe, esse fio vira o vão sombreado entre as duas.
 */
export const CARTAO_TOM_BORDA = 0.62;

/** Uma lâmina da textura, em pixels (a base é a linha 0). */
export interface LaminaCartao {
  /** Centro da base no eixo x (0..lado). */
  x: number;
  /** Largura da base em pixels (a ponta afila até ~0). */
  largura: number;
  /** Altura em pixels (a lâmina não chega à borda de cima). */
  altura: number;
  /** Deslocamento da ponta no eixo x (positivo = verga para a direita). */
  verga: number;
  /** Luminância 0..1 (o matiz é da estação, não daqui). */
  tom: number;
}

/** O que `texturaCartao` devolve: bytes RGBA + as lâminas que os geraram. */
export interface TexturaCartao {
  /** RGBA, `lado · lado · 4` bytes, alfa 0 no fundo. */
  dados: Uint8Array;
  lado: number;
  laminas: LaminaCartao[];
}

/** LCG determinístico (o mesmo de `sim/vegetacao.ts` e `chao_view.ts`). */
function sorteio(semente: number): () => number {
  let s = semente >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/**
 * As lâminas do cartão. Tudo é sorteado DENTRO de faixas que garantem três
 * coisas: nenhuma base encosta na borda (o canto tem de ficar vazio), nenhuma
 * ponta sai da textura (nada de lâmina cortada em reta) e as larguras/alturas
 * variam de verdade (é a variedade que lê como grama, não como pente).
 */
export function laminasDoCartao(semente = SEMENTE_CARTAO): LaminaCartao[] {
  const r = sorteio(semente);
  // 12 lâminas: ~43% da área do cartão vira folha (o resto é vão entre elas).
  // Com menos que isso o cartão some no mipmap distante (alfa médio < 0,3 e o
  // `alphaTest` descarta tudo); com mais, vira um retângulo pintado.
  const total = CARTAO_LAMINAS;
  const out: LaminaCartao[] = [];
  for (let i = 0; i < total; i++) {
    // A base anda pela largura toda, com margem: x ∈ [16, 112].
    const x = 16 + r() * (CARTAO_LADO - 32);
    // Larguras bem diferentes (7..14 px) — 2:1 entre a mais fina e a mais larga.
    const largura = 7 + r() * 7;
    // Alturas 62..124 px: o topo do cartão fica irregular, nunca uma linha reta.
    const altura = 62 + r() * (CARTAO_LADO - 4 - 62);
    // Algumas lâminas do tufo nascem mais escuras (0,76…1,0): é a variação que
    // evita a cara de pente, mesmo antes do gradiente vertical.
    const tom = 0.76 + r() * 0.24;
    // A verga é limitada pelo espaço até a borda, para a ponta não ser cortada.
    const limite = Math.max(4, Math.min(x - 8, CARTAO_LADO - 8 - x));
    const verga = (r() - 0.5) * 2 * limite;
    out.push({ x, largura, altura, verga, tom });
  }
  return out;
}

/**
 * Rasteriza as lâminas num RGBA 128×128. Alfa é BINÁRIO (0 ou 255) de
 * propósito: com `alphaTest` no material, alfa parcial viraria serrilhado
 * piscando com a câmera; o mipmap já suaviza a distância.
 *
 * A cor não é plana: cada linha escurece em direção à base (gradiente vertical)
 * e cada coluna escurece em direção à silhueta da lâmina. Os dois juntos dão o
 * sombreamento entre lâminas sobrepostas que o operador pediu, sem um único
 * fragmento a mais — é arte gravada, não luz.
 */
export function texturaCartao(semente = SEMENTE_CARTAO): TexturaCartao {
  const laminas = laminasDoCartao(semente);
  const lado = CARTAO_LADO;
  const dados = new Uint8Array(lado * lado * 4);

  for (const l of laminas) {
    const linhas = Math.max(1, Math.round(l.altura));
    for (let y = 0; y < linhas; y++) {
      const t = y / linhas;
      // Curva: o centro anda com t² e a largura afila (base larga, ponta fina).
      const cx = l.x + l.verga * t * t;
      const hw = (l.largura * 0.5) * Math.pow(1 - t, 0.7);
      // Gradiente vertical GRAVADO: base funda (0,45) → ponta clara (1,0).
      const vertical = CARTAO_TOM_BASE + (CARTAO_TOM_PONTA - CARTAO_TOM_BASE) * t;
      const x0 = Math.ceil(cx - hw - 0.5);
      const x1 = Math.floor(cx + hw + 0.5);
      for (let x = x0; x <= x1; x++) {
        if (x < 0 || x >= lado) continue;
        // Beira da lâmina: 0 no miolo, 1 na silhueta. A curva 2,5 concentra o
        // escurecimento no último pixel, sem comer a largura visível.
        const beira = Math.min(1, Math.abs(x + 0.5 - cx) / Math.max(hw, 0.0001));
        const borda = 1 - (1 - CARTAO_TOM_BORDA) * Math.pow(beira, 2.5);
        const tom = Math.min(1, l.tom * vertical * borda);
        const k = (y * lado + x) * 4;
        dados[k] = Math.round(255 * tom);
        dados[k + 1] = Math.round(255 * Math.min(1, tom * 1.02));
        dados[k + 2] = Math.round(255 * tom * 0.94);
        dados[k + 3] = 255;
      }
    }
  }

  return { dados, lado, laminas };
}
