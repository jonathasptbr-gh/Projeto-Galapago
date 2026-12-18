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
  return rasterizar(laminasDoCartao(semente), CARTAO_TOM_BASE, CARTAO_TOM_BORDA);
}

/**
 * ARTE PINTADA (E5): poucas lâminas e LARGAS — pinceladas de 16–30 px —, com
 * cobertura suficiente (o cartão não pode sumir no mipmap: alfa médio acima
 * do `alphaTest`). O gradiente gravado é fraco (`CARTAO_PINTADO_TOM_BASE`):
 * quem pinta a base escura e fria e a ponta clara é o shader (`COR_PINTADA`
 * em `grama_view.ts`).
 */
export const CARTAO_PINTADO_LAMINAS = 7;
export const CARTAO_PINTADO_TOM_BASE = 0.78;
export const CARTAO_PINTADO_TOM_BORDA = 0.82;
export const SEMENTE_CARTAO_PINTADO = 20261210;

export function laminasDoCartaoPintado(semente = SEMENTE_CARTAO_PINTADO): LaminaCartao[] {
  const r = sorteio(semente);
  const out: LaminaCartao[] = [];
  for (let i = 0; i < CARTAO_PINTADO_LAMINAS; i++) {
    // Bases espalhadas por faixa (nada de duas pinceladas no mesmo ponto).
    const faixa = (CARTAO_LADO - 40) / CARTAO_PINTADO_LAMINAS;
    const x = 20 + faixa * (i + 0.15 + r() * 0.7);
    const largura = 16 + r() * 14;
    const altura = 58 + r() * (CARTAO_LADO - 6 - 58);
    const tom = 0.86 + r() * 0.14;
    const limite = Math.max(4, Math.min(x - 10, CARTAO_LADO - 10 - x));
    const verga = (r() - 0.5) * 2 * limite * 0.8;
    out.push({ x, largura, altura, verga, tom });
  }
  return out;
}

export function texturaCartaoPintada(semente = SEMENTE_CARTAO_PINTADO): TexturaCartao {
  return rasterizar(laminasDoCartaoPintado(semente), CARTAO_PINTADO_TOM_BASE, CARTAO_PINTADO_TOM_BORDA);
}

function rasterizar(laminas: LaminaCartao[], tomBase: number, tomBorda: number): TexturaCartao {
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
      const vertical = tomBase + (CARTAO_TOM_PONTA - tomBase) * t;
      const x0 = Math.ceil(cx - hw - 0.5);
      const x1 = Math.floor(cx + hw + 0.5);
      for (let x = x0; x <= x1; x++) {
        if (x < 0 || x >= lado) continue;
        // Beira da lâmina: 0 no miolo, 1 na silhueta. A curva 2,5 concentra o
        // escurecimento no último pixel, sem comer a largura visível.
        const beira = Math.min(1, Math.abs(x + 0.5 - cx) / Math.max(hw, 0.0001));
        const borda = 1 - (1 - tomBorda) * Math.pow(beira, 2.5);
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

/**
 * N3b — ATLAS DA BEIRA: a arte dos cartões do junco e da ciperácea, gerada em
 * código como o cartão da grama (LCG de semente fixa, alfa binário, linha 0 =
 * base). 512 × 128: a coluna 0 (x 0..127) é o junco, a 1 a ciperácea, a 2 e
 * a 3 o nenúfar visto de cima (sem e com flor; o cartão dele é deitado) — o
 * `instanceColor.r` da instância escolhe a coluna (`grama_view`).
 *
 * Aqui a cor é PINTADA (não neutra como a da grama): as duas plantas têm de
 * se separar do capim pela cor, pedido do operador depois da N3.
 *
 * - **Junco**: 8 hastes (B23) quase retas, espaçadas na largura do
 *   cartão com vão entre elas (cada uma com a sua base; B4), verde-escuras com a ponta mais clara (umas cor
 *   de palha), algumas com o tufo marrom de flor de lado, perto do topo.
 * - **Ciperácea**: folhas arqueadas verde-azuladas escuras embaixo e 3–4
 *   hastes que passam delas com a umbela no topo — brácteas em estrela e o
 *   cacho cor de ferrugem, o que se lê de cima, acima do capim.
 * - **Nenúfar**: 3–4 folhas redondas soltas (B7: vão entre elas) com o corte
 *   em V, verdes com a nervura mais clara; na coluna 3 uma flor branca de
 *   miolo amarelo.
 */
export const BEIRA_LADO = 128;
/**
 * Colunas do atlas da beira: junco, ciperácea, nenúfar, nenúfar com flor e,
 * desde a R6, agrião, folhas caídas (planos, vistos de cima), arbusto e
 * arbusto com flores (em pé).
 */
export const BEIRA_COLUNAS = 8;
export const SEMENTE_BEIRA = 20261213;
/**
 * R6b: espessura das hastes do junco no atlas (px na base, de 128 por
 * cartão) e da ponta (também a ponta das folhas da ciperácea). Antes 3,6–5 e
 * 1,1: o traço médio tinha ~3 px e sumia no celular.
 */
export const JUNCO_HASTE: readonly [number, number] = [6.5, 8];
export const JUNCO_PONTA = 2.6;
/**
 * Hastes por plano de junco. B23 (lote L12): 8, com vão (`JUNCO_VAO`) entre
 * elas; o L7 tinha 14 coladas. A densidade de hastes por área do juncal fica
 * perto da do L7 pelos molhos da touceira (`beira_plantas.JUNCO_MOLHOS`).
 */
export const JUNCO_HASTES: readonly [number, number] = [8, 8];
/**
 * B23 (lote L12): vão mínimo (px de 128), borda a borda, entre duas hastes
 * vizinhas do cartão do junco — com 14 hastes de 6,5–8 px elas encostavam e
 * o cartão lia cheio ("facho"). A espessura (`JUNCO_HASTE`) não muda.
 */
export const JUNCO_VAO = 5;
/** B23: as hastes ocupam a largura do cartão menos esta margem (px) de cada lado. */
export const JUNCO_MARGEM = 4;
/**
 * R4 (operador, 0.1.73): o junco DE LONGE. Na câmera distante padrão (altura
 * 18,75, 720p) a GPU lê o mip ~1,6 do atlas no retrato e ~2,7 na paisagem:
 * as 8 hastes de 7 px (afinando até 2,6 na ponta) viram listras de ~1 texel
 * que o `alphaTest` liga e desliga (o serrilhado e a cintilação). A partir de
 * `nivel` o mip da coluna do junco é REPINTADO com `hastes` das 8 (as mesmas
 * posições: `hastesDeLonge`) e a espessura × `grossura` (a cobertura do
 * cartão fica ~a mesma). O nível 0 (perto) não muda.
 */
export const JUNCO_LONGE: readonly { readonly nivel: number; readonly hastes: number; readonly grossura: number }[] = [
  { nivel: 1, hastes: 6, grossura: 1.3 },
  { nivel: 2, hastes: 4, grossura: 1.9 },
  { nivel: 3, hastes: 3, grossura: 2.5 },
];

/** Uma haste do junco como foi sorteada (px da coluna; R4 a repinta de longe). */
interface HasteJunco {
  bx: number;
  abre: number;
  tx: number;
  alto: number;
  /** Espessura na base (px). */
  w: number;
  ponta: Cor;
  /** Os discos do tufo de flor (x, y, raio), se a haste tem. */
  tufo: [number, number, number][];
}
/** R6b: cachos de folhas por arbusto no atlas (a copa vazada). */
export const ARBUSTO_CACHOS: readonly [number, number] = [11, 14];
/**
 * RT2: a copa do arbusto no atlas (px de 128, y para cima): a elipse de
 * centro (64, 62) e semieixos 52 × 48. `raioCopaArbusto` dá 0 no centro e 1
 * no contorno.
 */
export function raioCopaArbusto(x: number, y: number): number {
  return Math.hypot((x - 64) / 52, (y - 62) / 48);
}
/** RT2: até este raio a folha sempre fica; daí até o segundo ela rareia até `ARBUSTO_BORDA_FICA`. */
export const ARBUSTO_BORDA: readonly [number, number] = [0.5, 1.0];
/** RT2: a chance de a folha ficar na ponta de fora (e além dela). */
export const ARBUSTO_BORDA_FICA = 0.14;
/** RT2: chance de a folha do arbusto ficar, pelo raio da copa (cheio no miolo, esparso na margem). */
export function arbustoFica(rho: number): number {
  const [a, b] = ARBUSTO_BORDA;
  if (rho <= a) return 1;
  const t = Math.min(1, (rho - a) / (b - a));
  // Suave nas duas pontas: o miolo emenda na borda e as pontas soltas não cortam seco.
  return 1 - (1 - ARBUSTO_BORDA_FICA) * t * t * (3 - 2 * t);
}
/** RT2: o miolo cheio — semieixos x, y e o centro y (px) da elipse e as folhas soltas nela. */
export const ARBUSTO_MIOLO: readonly [number, number, number] = [34, 28, 64];
export const ARBUSTO_MIOLO_FOLHAS = 220;
/**
 * B7 (lote L3): vão mínimo (px de 128) entre duas folhas do cartão que boia
 * (nenúfar, agrião, folhas caídas) — nenhuma encosta na outra.
 */
export const BOIA_VAO = 8;
/**
 * B7: o desenho do que boia fica no círculo deste raio (px) em volta do
 * centro: 64 − 4 de margem, abaixo do `ALCANCE_DESENHO` do mapa (≥ 0,5 do
 * lado), então os cartões vizinhos também guardam um vão.
 */
export const BOIA_RAIO_PX = 60;
/** B7: folhas por cartão de nenúfar (a primeira, maior, leva a flor). */
export const NENUFAR_FOLHAS: readonly [number, number] = [3, 4];
/** B7: raminhos soltos por cartão de agrião. */
export const AGRIAO_RAMOS: readonly [number, number] = [5, 7];

/** B7: uma folha (ou raminho) do cartão que boia: o círculo que a contém, em px da coluna. */
export interface FolhaQueBoia {
  col: number;
  cx: number;
  cy: number;
  r: number;
}

export interface TexturaBeira {
  dados: Uint8Array;
  largura: number;
  altura: number;
  /** B7: o círculo de cada folha desenhada nas colunas que boiam (2 a 5). */
  folhas: FolhaQueBoia[];
  /** B13 (lote L7): quantas hastes o plano de junco (coluna 0) tem. */
  hastesJunco: number;
  /** R4: o junco de cada regra de `JUNCO_LONGE`, `BEIRA_LADO`² RGBA (para `mipsDaBeira`). */
  juncoLonge: Uint8Array[];
}

type Cor = readonly [number, number, number];

function misturaCor(a: Cor, b: Cor, t: number): Cor {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}

function hex(h: string): Cor {
  const n = parseInt(h.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export function texturaBeira(semente = SEMENTE_BEIRA): TexturaBeira {
  const L = BEIRA_LADO;
  const largura = BEIRA_COLUNAS * L;
  const dados = new Uint8Array(largura * L * 4);
  const r = sorteio(semente);
  const folhas: FolhaQueBoia[] = [];
  /**
   * B7: sorteia até `n` círculos dentro de `BOIA_RAIO_PX` do centro, cada par
   * separado por `vao` px (borda a borda); o que não cabe em 160 tentativas
   * fica de fora (a folha encolhe até 65% antes). A primeira sai perto do meio.
   */
  const espalhar = (rr: () => number, n: number, raioDe: (i: number) => number, vao: number): { cx: number; cy: number; r: number }[] => {
    const out: { cx: number; cy: number; r: number }[] = [];
    for (let i = 0; i < n; i++) {
      const raio0 = raioDe(i);
      for (let t = 0; t < 160; t++) {
        // A folha que não acha lugar encolhe aos poucos (até 65%).
        const raio = raio0 * (1 - 0.35 * (t / 160));
        const lim = Math.max(0, BOIA_RAIO_PX - raio) * (i === 0 ? 0.35 : 1);
        const a = rr() * Math.PI * 2, d = Math.sqrt(rr()) * lim;
        const cx = 64 + Math.cos(a) * d, cy = 64 + Math.sin(a) * d;
        if (out.every((o) => Math.hypot(o.cx - cx, o.cy - cy) >= o.r + raio + vao)) {
          out.push({ cx, cy, r: raio });
          break;
        }
      }
    }
    return out;
  };
  /**
   * Onde o pincel pinta: o atlas; R4 troca por um quadrado de `L` × `L` para
   * repintar o junco dos níveis de longe (`JUNCO_LONGE`).
   */
  let tela = dados, telaLargura = largura;
  /** Pinta um disco (alfa 255) na coluna `col`, com o sombreado da altura (não no nenúfar, visto de cima). */
  const disco = (col: number, cx: number, cy: number, raio: number, cor: Cor): void => {
    const y0 = Math.max(0, Math.floor(cy - raio)), y1 = Math.min(L - 1, Math.ceil(cy + raio));
    const x0 = Math.max(1, Math.floor(cx - raio)), x1 = Math.min(L - 2, Math.ceil(cx + raio));
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const dx = x + 0.5 - cx, dy = y + 0.5 - cy;
        if (dx * dx + dy * dy > raio * raio) continue;
        // A base escurece (o molho fechado faz sombra em si mesmo).
        const sombra = col >= 2 && col <= 5 ? 1 : 0.55 + 0.45 * Math.min(1, y / (L * 0.55));
        const k = (y * telaLargura + col * L + x) * 4;
        tela[k] = Math.round(Math.min(255, cor[0] * sombra));
        tela[k + 1] = Math.round(Math.min(255, cor[1] * sombra));
        tela[k + 2] = Math.round(Math.min(255, cor[2] * sombra));
        tela[k + 3] = 255;
      }
    }
  };
  /** Traço curvo (bezier quadrática) que afila de `w0` a `w1`. */
  const traco = (col: number, a: [number, number], c: [number, number], b: [number, number],
    w0: number, w1: number, cor0: Cor, cor1: Cor): void => {
    const passos = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) * 1.5) + 2;
    for (let i = 0; i <= passos; i++) {
      const t = i / passos, u = 1 - t;
      const x = u * u * a[0] + 2 * u * t * c[0] + t * t * b[0];
      const y = u * u * a[1] + 2 * u * t * c[1] + t * t * b[1];
      disco(col, x, y, Math.max(0.55, (w0 + (w1 - w0) * t) / 2), misturaCor(cor0, cor1, t));
    }
  };

  // --- junco (coluna 0) -----------------------------------------------------
  const juncoBase = hex('#22381f'), juncoPonta = hex('#557a38'), palha = hex('#9a9456');
  const tufo = hex('#6e4f2c');
  // B4 (lote L2): hastes INDIVIDUAIS espaçadas na largura do cartão, cada uma
  // na sua faixa e quase ereta — antes saíam de um molho estreito e abriam em
  // leque (o "facho"). A densidade vem da sobreposição dos cartões e molhos.
  // R6b (operador, 2026-12-13): hastes mais grossas, caricatas como a grama,
  // para ler no celular — menos hastes (10–12) e cada uma ~2× mais larga.
  // B23 (lote L12): 8 hastes com VÃO entre elas — cada uma na sua faixa de
  // `passo` px, com jitter só até onde o vão de `JUNCO_VAO` px (borda a
  // borda, na base, onde a haste é mais grossa) continua de pé; a ponta abre
  // em leque leve (nunca cruza a vizinha) e as alturas variam. A densidade
  // do juncal vem dos molhos (`beira_plantas.JUNCO_MOLHOS`), não do cartão.
  const nJ = JUNCO_HASTES[0] + Math.floor(r() * (JUNCO_HASTES[1] - JUNCO_HASTES[0] + 1));
  const x0J = JUNCO_MARGEM, passo = (L - 2 * JUNCO_MARGEM) / nJ;
  const folga = Math.max(0, (passo - JUNCO_HASTE[1] - JUNCO_VAO) / 2);
  // R4: cada haste é guardada antes de pintar (os níveis de longe a repintam).
  const hastesJ: HasteJunco[] = [];
  for (let i = 0; i < nJ; i++) {
    const bx = x0J + (i + 0.5) * passo + (r() - 0.5) * 2 * folga;
    const alto = 64 + r() * (L - 6 - 64);
    // Leque: a ponta sai até 0,1 × a distância ao meio, ± o resto da folga.
    const abre = (bx - 64) * 0.1 + (r() - 0.5) * folga;
    const tx = Math.min(L - 4, Math.max(4, bx + abre));
    const ponta = r() < 0.22 ? palha : juncoPonta;
    const h: HasteJunco = { bx, abre, tx, alto, w: JUNCO_HASTE[0] + r() * (JUNCO_HASTE[1] - JUNCO_HASTE[0]), ponta, tufo: [] };
    if (r() < 0.3) {
      const t = 0.72 + 0.12 * r();
      const fx = bx + (tx - bx) * t * t + (r() < 0.5 ? -2.5 : 2.5);
      const fy = alto * t;
      for (let j = 0; j < 4; j++) h.tufo.push([fx + (r() - 0.5) * 2, fy + j * 2.2, 2.4 - j * 0.3]);
    }
    hastesJ.push(h);
  }
  /** Pinta as hastes `idx` com a espessura × `grossura` (R4: as de longe). */
  const pintarJunco = (idx: readonly number[], grossura: number): void => {
    for (const i of idx) {
      const h = hastesJ[i];
      traco(0, [h.bx, 0], [h.bx + h.abre * 0.2, h.alto * 0.5], [h.tx, h.alto], h.w * grossura, JUNCO_PONTA * grossura, juncoBase, h.ponta);
      for (const [x, y, raio] of h.tufo) disco(0, x, y, raio * Math.sqrt(grossura), tufo);
    }
  };
  pintarJunco(hastesJ.map((_h, i) => i), 1);

  // --- ciperácea (coluna 1) -------------------------------------------------
  const folhaBase = hex('#173a35'), folhaPonta = hex('#3f7466');
  const haste = hex('#244a3e');
  const bractea = hex('#3d6e52'), bracteaPonta = hex('#6f8f4e');
  const ferrugem = hex('#a5592a'), ocre = hex('#c08436');
  const nF = 12 + Math.floor(r() * 4);
  for (let i = 0; i < nF; i++) {
    const bx = 64 + (r() - 0.5) * 26;
    const lado = r() < 0.5 ? -1 : 1;
    const alto = 38 + r() * 36;
    const vai = lado * (14 + r() * 36);
    const tx = Math.min(L - 6, Math.max(5, bx + vai));
    // Arqueada: sobe e cai para o lado (a ponta abaixo do pico).
    traco(1, [bx, 0], [bx + vai * 0.35, alto * 1.25], [tx, alto * (0.55 + 0.3 * r())], 8 + r() * 2.5, JUNCO_PONTA,
      folhaBase, folhaPonta);
  }
  const nH = 3 + Math.floor(r() * 2);
  for (let h = 0; h < nH; h++) {
    const bx = 64 + (h - (nH - 1) / 2) * 10 + (r() - 0.5) * 6;
    const tx = Math.min(L - 26, Math.max(26, bx + (h - (nH - 1) / 2) * 16 + (r() - 0.5) * 10));
    const ty = 92 + r() * 24;
    traco(1, [bx, 0], [bx, ty * 0.5], [tx, ty], 4.4, 3, haste, haste);
    // Umbela: brácteas em estrela, vergando para baixo, e o cacho no meio.
    const nb = 5 + Math.floor(r() * 3);
    for (let b = 0; b < nb; b++) {
      const a = Math.PI * (0.1 + 0.8 * (b / (nb - 1))) + (r() - 0.5) * 0.3;
      const comp = 13 + r() * 9;
      const fx = tx + Math.cos(a) * comp, fy = ty + Math.sin(a) * comp * 0.35 - comp * 0.35;
      traco(1, [tx, ty], [tx + Math.cos(a) * comp * 0.6, ty + comp * 0.25], [fx, fy], 3.6, 1.8, bractea, bracteaPonta);
    }
    for (let j = 0; j < 7; j++) {
      disco(1, tx + (r() - 0.5) * 9, ty + 1 + r() * 5, 2.6 + r() * 1.6, misturaCor(ferrugem, ocre, r()));
    }
  }

  // --- nenúfar (colunas 2 e 3), visto de cima --------------------------------
  // B7 (lote L3): folhas SOLTAS, cada uma redonda e inteira, com o vão de
  // `BOIA_VAO` px entre elas (antes 3–6 folhas coladas e sobrepostas num
  // cacho). Dentro do círculo de `BOIA_RAIO_PX` (a borda do alcance do
  // cartão menos a margem): dois cartões vizinhos no mapa também não se tocam.
  const folhaN = hex('#2f5e27'), folhaClara = hex('#5c8a38'), nervura = hex('#7fa45a');
  const petala = hex('#f2efe4'), petalaSombra = hex('#d9d2c4'), miolo = hex('#e8c33a');
  const rN = sorteio(semente + 2);
  for (const col of [2, 3]) {
    const n = NENUFAR_FOLHAS[0] + Math.floor(rN() * (NENUFAR_FOLHAS[1] - NENUFAR_FOLHAS[0] + 1));
    const discos = espalhar(rN, n, (i) => (i === 0 ? 19 + rN() * 5 : 11 + rN() * 7), BOIA_VAO);
    for (const { cx, cy, r: raio } of discos) {
      folhas.push({ col, cx, cy, r: raio });
      const corte = rN() * Math.PI * 2;
      const cor = misturaCor(folhaN, folhaClara, rN() * 0.6);
      // Folha redonda com o corte em V (~35°) do centro até a borda.
      for (let y = Math.max(0, Math.floor(cy - raio)); y <= Math.min(L - 1, Math.ceil(cy + raio)); y++) {
        for (let x = Math.max(1, Math.floor(cx - raio)); x <= Math.min(L - 2, Math.ceil(cx + raio)); x++) {
          const dx = x + 0.5 - cx, dy = y + 0.5 - cy;
          const d = Math.hypot(dx, dy);
          if (d > raio) continue;
          let da = Math.atan2(dy, dx) - corte;
          da = Math.atan2(Math.sin(da), Math.cos(da));
          if (Math.abs(da) < 0.3 && d > 1.5) continue;
          // Borda um pouco mais escura e as nervuras do centro para fora.
          const borda = d > raio - 1.6 ? 0.78 : 1;
          const ner = Math.abs(Math.sin((Math.atan2(dy, dx) - corte) * 4.5)) < 0.09 && d > 3 && d < raio - 3;
          const c = ner ? nervura : cor;
          const k = (y * largura + col * L + x) * 4;
          dados[k] = Math.round(c[0] * borda);
          dados[k + 1] = Math.round(c[1] * borda);
          dados[k + 2] = Math.round(c[2] * borda);
          dados[k + 3] = 255;
        }
      }
    }
    if (col === 3) {
      // Flor: pétalas em dois anéis e o miolo amarelo, no meio da folha
      // maior (a primeira, ≥ 19 px: a flor de 12 px cabe dentro dela).
      const { cx: fx, cy: fy } = discos[0];
      for (let p = 0; p < 9; p++) {
        const a = (p / 9) * Math.PI * 2;
        disco(3, fx + Math.cos(a) * 7, fy + Math.sin(a) * 7, 5, p % 2 ? petalaSombra : petala);
      }
      for (let p = 0; p < 6; p++) {
        const a = (p / 6) * Math.PI * 2 + 0.5;
        disco(3, fx + Math.cos(a) * 3.5, fy + Math.sin(a) * 3.5, 3.6, petala);
      }
      disco(3, fx, fy, 3, miolo);
    }
  }

  // --- R6: agrião (coluna 4), visto de cima ----------------------------------
  // B7 (lote L3): raminhos SOLTOS, com o vão de `BOIA_VAO` px entre eles —
  // cada um uma roseta de 3–5 folhinhas redondas no seu pecíolo, sem uma
  // folhinha encostar na outra (antes ~160 discos empilhados num tapete).
  // Alguns raminhos têm o cachinho de flor branca no meio.
  const agriaoEscuro = hex('#2f6a2a'), agriaoVivo = hex('#6fb24a'), agriaoClaro = hex('#93c862');
  const peciolo = hex('#3f7a2e'), branco = hex('#f4f2ea');
  const rA = sorteio(semente + 4);
  const nRamos = AGRIAO_RAMOS[0] + Math.floor(rA() * (AGRIAO_RAMOS[1] - AGRIAO_RAMOS[0] + 1));
  // O raio de cada raminho: o pecíolo (ρ) mais a folhinha (até 6 px).
  const ramos = espalhar(rA, nRamos, () => 13 + rA() * 2.5, BOIA_VAO);
  for (const ramo of ramos) {
    // Raio das folhinhas; no raminho encolhido, pequeno o bastante para duas caberem.
    const rf = Math.min(4.6 + rA() * 0.8, (ramo.r - 2) / 2);
    const rho = ramo.r - rf;
    // Folhinhas espaçadas no círculo do pecíolo: só cabem n com a corda
    // entre vizinhas (2ρ·sen(π/n)) acima de 2·rf + 3 px — não se tocam.
    const cabe = Math.floor(Math.PI / Math.asin(Math.min(1, (2 * rf + 3) / (2 * rho))));
    const nf = Math.max(2, Math.min(cabe, 3 + Math.floor(rA() * 3)));
    const a0 = rA() * Math.PI * 2;
    for (let j = 0; j < nf; j++) {
      const a = a0 + (j / nf) * Math.PI * 2;
      const fx = ramo.cx + Math.cos(a) * rho, fy = ramo.cy + Math.sin(a) * rho;
      traco(4, [ramo.cx, ramo.cy], [(ramo.cx + fx) / 2, (ramo.cy + fy) / 2], [fx, fy], 1.6, 1.2, peciolo, peciolo);
      const t = rA();
      const cor = t < 0.3 ? misturaCor(agriaoEscuro, agriaoVivo, rA()) : misturaCor(agriaoVivo, agriaoClaro, rA() * 0.8);
      disco(4, fx, fy, rf, cor);
      folhas.push({ col: 4, cx: fx, cy: fy, r: rf });
      // Um brilho na folhinha (a luz na folha lisa).
      disco(4, fx - 1, fy - 1, 1.4, agriaoClaro);
    }
    disco(4, ramo.cx, ramo.cy, 1.8, peciolo);
    if (rA() < 0.4) {
      for (let p = 0; p < 4; p++) disco(4, ramo.cx + (rA() - 0.5) * 3, ramo.cy + (rA() - 0.5) * 3, 1.3, branco);
    }
  }

  // --- R6: folhas caídas boiando (coluna 5), vistas de cima ------------------
  // Folhas soltas de tons de outono e algumas verdes, elípticas com a ponta
  // fina e a nervura; B7: o círculo de cada uma separado das outras pelo
  // `BOIA_VAO` (antes caíam umas sobre as outras).
  const tonsFolha = [hex('#7a4a22'), hex('#a8622a'), hex('#c4923a'), hex('#8a7a34'), hex('#5e6e2e'), hex('#6b3a1e')];
  const rF = sorteio(semente + 5);
  const nFo = 6 + Math.floor(rF() * 3);
  for (const { cx, cy, r: comp } of espalhar(rF, nFo, () => 12 + rF() * 4, BOIA_VAO)) {
    folhas.push({ col: 5, cx, cy, r: comp });
    const larg = comp * (0.38 + 0.15 * rF());
    const rumo = rF() * Math.PI;
    const cs = Math.cos(rumo), sn = Math.sin(rumo);
    const cor = tonsFolha[Math.floor(rF() * tonsFolha.length)];
    const ner = misturaCor(cor, hex('#e0c890'), 0.35);
    for (let y = Math.max(0, Math.floor(cy - comp)); y <= Math.min(L - 1, Math.ceil(cy + comp)); y++) {
      for (let x = Math.max(1, Math.floor(cx - comp)); x <= Math.min(L - 2, Math.ceil(cx + comp)); x++) {
        const dx = x + 0.5 - cx, dy = y + 0.5 - cy;
        const u = (dx * cs + dy * sn) / comp, v = (-dx * sn + dy * cs) / larg;
        // Elipse com a ponta fina num lado (a folha afila para a ponta).
        const afila = u > 0 ? 1 - 0.55 * u : 1;
        if (u * u + (v / Math.max(0.05, afila)) * (v / Math.max(0.05, afila)) > 1) continue;
        const c = Math.abs(v) < 0.09 ? ner : cor;
        const borda = u * u + v * v > 0.7 ? 0.82 : 1;
        const k = (y * largura + 5 * L + x) * 4;
        dados[k] = Math.round(c[0] * borda);
        dados[k + 1] = Math.round(c[1] * borda);
        dados[k + 2] = Math.round(c[2] * borda);
        dados[k + 3] = 255;
      }
    }
  }

  // --- R6: arbusto (colunas 6 e 7), de lado ----------------------------------
  // Moita arredondada: galhos que abrem da base e muitas folhas em disco
  // dentro de uma copa larga, mais escura embaixo (a sombra do `disco`) e
  // mais clara no topo; a coluna 7 é mais oliva e tem flores miúdas.
  const galho = hex('#4a3522');
  const folhasArb: ReadonlyArray<readonly [Cor, Cor]> = [
    [hex('#24451f'), hex('#5a8a36')],
    [hex('#3a5a26'), hex('#86a04a')],
  ];
  const florArb = [hex('#efd24a'), hex('#f4efe0')];
  for (const col of [6, 7]) {
    const [fBase, fTopo] = folhasArb[col - 6];
    const nG = 5 + Math.floor(r() * 3);
    for (let g = 0; g < nG; g++) {
      const bx = 64 + (r() - 0.5) * 14;
      const tx = 64 + (g - (nG - 1) / 2) * 16 + (r() - 0.5) * 10;
      traco(col, [bx, 0], [bx, 30], [tx, 70 + r() * 30], 4.5, 1.5, galho, galho);
    }
    // R6b: a copa VAZADA — cachos de folhas miúdas na ponta dos galhos, com
    // vãos entre eles (a luz passa e o cartão de trás aparece). Antes era uma
    // elipse cheia de discos (95–99% de cobertura): de qualquer ângulo o
    // cartão lia como uma placa.
    // RT2 (TG2): o contorno denunciava o cartão — a borda era a parte MAIS
    // cheia (anel 0,6–0,8 da copa a ~87 %) e o miolo a mais rala. Agora o
    // miolo fica cheio (é onde o bicho se esconde) e as margens de fora
    // rareiam: a folha some com a chance de `arbustoFica` pelo raio da copa
    // e fica menor, em pontas soltas.
    const nC = ARBUSTO_CACHOS[0] + Math.floor(r() * (ARBUSTO_CACHOS[1] - ARBUSTO_CACHOS[0] + 1));
    const folha = (fx: number, fy: number, ccy: number, raio: number): void => {
      const rho = raioCopaArbusto(fx, fy);
      if (r() > arbustoFica(rho)) return;
      const alto = Math.min(1, fy / (L - 8));
      // O lado de cima do cacho mais claro (a luz vem de cima).
      const luz = Math.min(1, alto * 0.7 + 0.35 * (fy > ccy ? 1 : 0) * r() + r() * 0.2);
      const menor = rho > ARBUSTO_BORDA[0] ? 1 - 0.35 * Math.min(1, (rho - ARBUSTO_BORDA[0]) / (ARBUSTO_BORDA[1] - ARBUSTO_BORDA[0])) : 1;
      disco(col, fx, Math.min(L - 4, fy), raio * menor, misturaCor(fBase, fTopo, luz));
    };
    for (let c = 0; c < nC; c++) {
      const a = (c / nC) * Math.PI * 2 + r() * 0.5, d = 0.25 + 0.75 * Math.sqrt(r());
      const ccx = 64 + Math.cos(a) * d * 44;
      const ccy = 64 + Math.sin(a) * d * 44;
      if (ccy < 22) continue;
      const rc = 9 + r() * 7;
      const nf = 16 + Math.floor(r() * 10);
      for (let i = 0; i < nf; i++) {
        const fa = r() * Math.PI * 2, fd = Math.sqrt(r()) * rc;
        folha(ccx + Math.cos(fa) * fd, ccy + Math.sin(fa) * fd * 0.85, ccy, 2.4 + r() * 2);
      }
    }
    // O miolo cheio: folhas soltas na elipse de dentro, por cima dos galhos.
    for (let i = 0; i < ARBUSTO_MIOLO_FOLHAS; i++) {
      const fa = r() * Math.PI * 2, fd = Math.sqrt(r());
      const fx = 64 + Math.cos(fa) * fd * ARBUSTO_MIOLO[0];
      const fy = ARBUSTO_MIOLO[2] + Math.sin(fa) * fd * ARBUSTO_MIOLO[1];
      folha(fx, fy, ARBUSTO_MIOLO[2], 2.6 + r() * 1.8);
    }
    if (col === 7) {
      for (let f = 0; f < 34; f++) {
        const a = r() * Math.PI * 2, d = Math.sqrt(r());
        const fx = 64 + Math.cos(a) * d * 50, fy = 70 + Math.sin(a) * d * 46;
        const raioFlor = 1.8 + r() * 0.8;
        // Só sobre folha: com a copa vazada, a flor no vão ficaria solta no ar.
        const yf = Math.min(L - 4, Math.floor(fy)), xf = Math.floor(fx);
        if (fy < 30 || xf < 0 || xf >= L || dados[(yf * largura + 7 * L + xf) * 4 + 3] === 0) continue;
        disco(7, fx, Math.min(L - 4, fy), raioFlor, florArb[f % 2]);
      }
    }
  }
  // R4: o junco dos níveis de longe, cada um num quadrado L × L à parte.
  const juncoLonge = JUNCO_LONGE.map(({ hastes, grossura }) => {
    tela = new Uint8Array(L * L * 4);
    telaLargura = L;
    pintarJunco(hastesDeLonge(nJ, hastes), grossura);
    return tela;
  });
  tela = dados;
  telaLargura = largura;
  return { dados, largura, altura: L, folhas, hastesJunco: nJ, juncoLonge };
}

/**
 * R4: quais das `n` hastes do cartão ficam no desenho de longe com `k`
 * hastes — espalhadas na largura (as mesmas posições de perto, então a troca
 * de nível só apaga hastes e engrossa as que ficam).
 */
export function hastesDeLonge(n: number, k: number): number[] {
  const out: number[] = [];
  for (let j = 0; j < Math.min(n, k); j++) {
    const i = Math.min(n - 1, Math.max(0, Math.round(((j + 0.5) * n) / k - 0.5)));
    if (!out.includes(i)) out.push(i);
  }
  return out;
}

/** Uma imagem RGBA da cadeia de mips. */
export interface NivelMip {
  dados: Uint8Array;
  width: number;
  height: number;
}

const paraLinear = (c: number): number => {
  const v = c / 255;
  return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
};
const LINEAR_DE_BYTE = Float32Array.from({ length: 256 }, (_v, i) => paraLinear(i));
const paraByte = (l: number): number => {
  const v = l <= 0.0031308 ? l * 12.92 : 1.055 * Math.pow(l, 1 / 2.4) - 0.055;
  return Math.max(0, Math.min(255, Math.round(v * 255)));
};

/**
 * Reduz uma imagem RGBA (sRGB) à metade em cada eixo (no mínimo 1): média
 * 2 × 2 da cor em luz linear e do alfa, como o `generateMipmap` faz numa
 * textura sRGB.
 */
export function reduzirMetade(src: Uint8Array, w: number, h: number): NivelMip {
  const w2 = Math.max(1, w >> 1), h2 = Math.max(1, h >> 1);
  const sx = w > 1 ? 2 : 1, sy = h > 1 ? 2 : 1;
  const out = new Uint8Array(w2 * h2 * 4);
  for (let y = 0; y < h2; y++) {
    for (let x = 0; x < w2; x++) {
      let r = 0, g = 0, b = 0, a = 0;
      for (let dy = 0; dy < sy; dy++) {
        for (let dx = 0; dx < sx; dx++) {
          const k = ((y * sy + dy) * w + x * sx + dx) * 4;
          r += LINEAR_DE_BYTE[src[k]];
          g += LINEAR_DE_BYTE[src[k + 1]];
          b += LINEAR_DE_BYTE[src[k + 2]];
          a += src[k + 3];
        }
      }
      const n = sx * sy, o = (y * w2 + x) * 4;
      out[o] = paraByte(r / n);
      out[o + 1] = paraByte(g / n);
      out[o + 2] = paraByte(b / n);
      out[o + 3] = Math.round(a / n);
    }
  }
  return { dados: out, width: w2, height: h2 };
}

/**
 * R4 — O MIP PINTADO DO JUNCO: a cadeia de mips inteira do atlas da beira
 * (até 1 × 1), igual à do `generateMipmap` nas outras colunas; na coluna do
 * junco, do nível `JUNCO_LONGE[i].nivel` em diante, entra o desenho de longe
 * (`juncoLonge[i]`: menos hastes, mais grossas, nos mesmos lugares) reduzido
 * até o tamanho do nível. De perto (nível 0) o cartão é o de sempre;
 * de longe cada haste que fica cobre ≥ ~1,5 texel do nível, então não some
 * nem vira listra de 1 px, e a cobertura do cartão fica perto da de perto.
 */
export function mipsDaBeira(t: TexturaBeira): NivelMip[] {
  const L = BEIRA_LADO;
  const niveis: NivelMip[] = [{ dados: t.dados, width: t.largura, height: t.altura }];
  // O desenho de longe de cada regra, já reduzido ao nível corrente.
  const longe = t.juncoLonge.map((d) => ({ dados: d, lado: L }));
  for (let k = 1; ; k++) {
    const ant = niveis[k - 1];
    if (ant.width === 1 && ant.height === 1) break;
    const nivel = reduzirMetade(ant.dados, ant.width, ant.height);
    for (let i = 0; i < longe.length; i++) {
      if (longe[i].lado > 1) {
        const r = reduzirMetade(longe[i].dados, longe[i].lado, longe[i].lado);
        longe[i] = { dados: r.dados, lado: r.width };
      }
    }
    // A regra do nível: a última cujo `nivel` já chegou.
    let regra = -1;
    for (let i = 0; i < JUNCO_LONGE.length; i++) if (k >= JUNCO_LONGE[i].nivel) regra = i;
    const lado = L >> k;
    if (regra >= 0 && lado >= 1 && nivel.height >= lado) {
      const src = longe[regra];
      for (let y = 0; y < lado; y++) {
        nivel.dados.set(src.dados.subarray(y * lado * 4, (y + 1) * lado * 4), y * nivel.width * 4);
      }
    }
    niveis.push(nivel);
  }
  return niveis;
}

/**
 * AC7 — O CONTORNO DO CARTÃO: um polígono convexo (no espaço do `uv`, 0..1)
 * que cobre tudo o que o `alphaTest` do cartão pode deixar passar, para a
 * geometria do cartão trocar o quadrado inteiro por ele (`grama_view`,
 * `OTIM.cartaoAjustado`). Menos pixel vazio rasterizado e descartado pelo
 * alfa (no pré-passe e no passe de cor), alguns vértices a mais.
 *
 * Conservador, para nada da lâmina ser cortado:
 *
 * - **todos os mips que o cartão usa na tela** (`CONTORNO_NIVEIS`: 0..4; do 5
 *   em diante a textura inteira cabe em ≤ 4 texels e o cartão inteiro em
 *   poucos pixels): a cadeia em caixa 2×2 (a do `generateMipmap`) e, em cada
 *   nível, o filtro bilinear de verdade (centro do texel, `ClampToEdge`),
 *   numa grade de `CONTORNO_GRADE` pontos por lado. O trilinear mistura dois
 *   níveis: passa do corte só se um deles passa, então a união basta;
 * - **margem** (`CONTORNO_MARGEM`, em texels do nível 0) em volta do casco,
 *   que cobre o vão da grade, o arredondamento do filtro na GPU e uma cadeia
 *   de mips um pouco diferente da caixa;
 * - **simplificado por fora**: cada passo tira a aresta cujo prolongamento
 *   das vizinhas soma menos área, sem sair do quadrado (fora dele o
 *   `ClampToEdge` repetiria a base da lâmina), até `CONTORNO_VERTICES`.
 *
 * O teste (`tests/ac7_cartao_ajustado.test.ts`) confere numa grade 4× mais
 * fina, nas duas texturas, que nenhum ponto acima do corte fica fora.
 */
export const CONTORNO_CORTE = 0.3;
export const CONTORNO_NIVEIS = 4;
export const CONTORNO_GRADE = 256;
export const CONTORNO_MARGEM = 1.5;
export const CONTORNO_VERTICES = 4;

/**
 * O contorno do cartão PINTADO (o do jogo), gerado offline por
 * `contornoDoCartao(texturaCartaoPintada())` e arredondado para fora: um
 * quadrilátero (base em v = 0, topo inclinado), os MESMOS 4 vértices e 2
 * triângulos por quadrado do cartão de antes, com 74 % da área (medido: 56 %
 * do quadrado é alfa 0 no nível 0; o casco dos níveis 0..4 é 69 %; o
 * octógono, 72 %, não paga os vértices a mais). O teste refaz a conta e
 * confere que ele contém o da textura de agora.
 */
export const CARTAO_CONTORNO: readonly (readonly [number, number])[] = [
  [0.0774, 0],
  [0.9491, 0],
  [0.8723, 0.8871],
  [0.1142, 0.9325],
];

/** Um nível da cadeia de mips do ALFA (0..1), lado × lado. */
export interface NivelAlfa {
  lado: number;
  alfa: Float32Array;
}

/** A cadeia do alfa em caixa 2×2, do nível 0 até `ate` (inclusive). */
export function mipsDoAlfa(t: { dados: Uint8Array; lado: number }, ate = CONTORNO_NIVEIS): NivelAlfa[] {
  const alfa = new Float32Array(t.lado * t.lado);
  for (let i = 0; i < alfa.length; i++) alfa[i] = t.dados[i * 4 + 3] / 255;
  const niveis: NivelAlfa[] = [{ lado: t.lado, alfa }];
  while (niveis.length <= ate && niveis[niveis.length - 1].lado > 1) {
    const { lado, alfa: a } = niveis[niveis.length - 1];
    const m = lado >> 1;
    const b = new Float32Array(m * m);
    for (let y = 0; y < m; y++) {
      for (let x = 0; x < m; x++) {
        const k = 2 * y * lado + 2 * x;
        b[y * m + x] = (a[k] + a[k + 1] + a[k + lado] + a[k + lado + 1]) / 4;
      }
    }
    niveis.push({ lado: m, alfa: b });
  }
  return niveis;
}

/** O alfa bilinear do nível em (u, v) ∈ [0, 1]² (centro do texel, `ClampToEdge`). */
export function alfaBilinear(n: NivelAlfa, u: number, v: number): number {
  const L = n.lado;
  const x = u * L - 0.5;
  const y = v * L - 0.5;
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const fx = x - x0;
  const fy = y - y0;
  const at = (i: number, j: number): number =>
    n.alfa[Math.min(L - 1, Math.max(0, j)) * L + Math.min(L - 1, Math.max(0, i))];
  return (at(x0, y0) * (1 - fx) + at(x0 + 1, y0) * fx) * (1 - fy) + (at(x0, y0 + 1) * (1 - fx) + at(x0 + 1, y0 + 1) * fx) * fy;
}

type Ponto = [number, number];

/** Casco convexo (cadeia monótona), anti-horário, sem pontos colineares. */
export function cascoConvexo(pontos: Ponto[]): Ponto[] {
  const p = [...pontos].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  if (p.length < 3) return p;
  const cruz = (o: Ponto, a: Ponto, b: Ponto): number => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const baixo: Ponto[] = [];
  for (const q of p) {
    while (baixo.length >= 2 && cruz(baixo[baixo.length - 2], baixo[baixo.length - 1], q) <= 0) baixo.pop();
    baixo.push(q);
  }
  const cima: Ponto[] = [];
  for (let i = p.length - 1; i >= 0; i--) {
    const q = p[i];
    while (cima.length >= 2 && cruz(cima[cima.length - 2], cima[cima.length - 1], q) <= 0) cima.pop();
    cima.push(q);
  }
  return baixo.slice(0, -1).concat(cima.slice(0, -1));
}

/** Área de um polígono simples (positiva se anti-horário). */
export function areaPoligono(p: readonly (readonly [number, number])[]): number {
  let s = 0;
  for (let i = 0; i < p.length; i++) {
    const a = p[i];
    const b = p[(i + 1) % p.length];
    s += a[0] * b[1] - b[0] * a[1];
  }
  return s / 2;
}

/**
 * Tira, por fora, a aresta (i, i+1) do polígono convexo: i e i+1 viram o
 * encontro das retas (i−1 → i) e (i+2 → i+1). Devolve o ponto e a área que
 * entra, ou null se as retas não se encontram à frente ou o ponto sai do
 * quadrado [0, 1]².
 */
function tirarAresta(p: readonly Ponto[], i: number): { ponto: Ponto; area: number } | null {
  const n = p.length;
  const a = p[(i - 1 + n) % n];
  const b = p[i];
  const c = p[(i + 1) % n];
  const d = p[(i + 2) % n];
  const r: Ponto = [b[0] - a[0], b[1] - a[1]];
  const s: Ponto = [c[0] - d[0], c[1] - d[1]];
  const den = r[0] * s[1] - r[1] * s[0];
  if (Math.abs(den) < 1e-12) return null;
  // b + t·r = c + w·s
  const t = ((c[0] - b[0]) * s[1] - (c[1] - b[1]) * s[0]) / den;
  const w = ((c[0] - b[0]) * r[1] - (c[1] - b[1]) * r[0]) / den;
  if (t < 0 || w < 0) return null;
  const ponto: Ponto = [b[0] + t * r[0], b[1] + t * r[1]];
  const eps = 1e-9;
  if (ponto[0] < -eps || ponto[0] > 1 + eps || ponto[1] < -eps || ponto[1] > 1 + eps) return null;
  ponto[0] = Math.min(1, Math.max(0, ponto[0]));
  ponto[1] = Math.min(1, Math.max(0, ponto[1]));
  return { ponto, area: Math.abs(areaPoligono([b, ponto, c])) };
}

/** Simplifica por fora (o resultado contém o polígono de entrada) até `n` vértices. */
export function simplificarPorFora(poligono: readonly Ponto[], n: number): Ponto[] {
  let p = poligono.map((q) => [q[0], q[1]] as Ponto);
  while (p.length > n) {
    let melhor = -1;
    let menor = Infinity;
    let ponto: Ponto = [0, 0];
    for (let i = 0; i < p.length; i++) {
      const r = tirarAresta(p, i);
      if (r && r.area < menor) {
        menor = r.area;
        melhor = i;
        ponto = r.ponto;
      }
    }
    if (melhor < 0) break;
    const j = (melhor + 1) % p.length;
    const novo: Ponto[] = [];
    for (let i = 0; i < p.length; i++) {
      if (i === melhor) novo.push(ponto);
      else if (i !== j) novo.push(p[i]);
    }
    p = cascoConvexo(novo);
  }
  return p;
}

/**
 * O contorno do cartão (uv, anti-horário, ≤ `vertices` pontos). Determinístico:
 * a textura é de semente fixa, então o polígono é o mesmo em todo aparelho.
 */
export function contornoDoCartao(
  t: { dados: Uint8Array; lado: number },
  opcoes: { niveis?: number; grade?: number; margem?: number; vertices?: number; corte?: number } = {}
): Ponto[] {
  const niveis = mipsDoAlfa(t, opcoes.niveis ?? CONTORNO_NIVEIS);
  const G = opcoes.grade ?? CONTORNO_GRADE;
  const corte = (opcoes.corte ?? CONTORNO_CORTE) - 0.5 / 255;
  const pontos: Ponto[] = [];
  for (const n of niveis) {
    for (let j = 0; j <= G; j++) {
      for (let i = 0; i <= G; i++) {
        if (alfaBilinear(n, i / G, j / G) >= corte) pontos.push([i / G, j / G]);
      }
    }
  }
  if (pontos.length === 0) return [[0, 0], [1, 0], [1, 1], [0, 1]];
  const m = (opcoes.margem ?? CONTORNO_MARGEM) / t.lado;
  const comMargem: Ponto[] = [];
  for (const [u, v] of cascoConvexo(pontos)) {
    for (const [du, dv] of [[-m, -m], [m, -m], [m, m], [-m, m]]) {
      comMargem.push([Math.min(1, Math.max(0, u + du)), Math.min(1, Math.max(0, v + dv))]);
    }
  }
  return simplificarPorFora(cascoConvexo(comMargem), opcoes.vertices ?? CONTORNO_VERTICES);
}
