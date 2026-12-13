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
 * - **Junco**: 13–16 hastes finas e quase retas, espaçadas na largura do
 *   cartão (cada uma com a sua base; B4), verde-escuras com a ponta mais clara (umas cor
 *   de palha), algumas com o tufo marrom de flor de lado, perto do topo.
 * - **Ciperácea**: folhas arqueadas verde-azuladas escuras embaixo e 3–4
 *   hastes que passam delas com a umbela no topo — brácteas em estrela e o
 *   cacho cor de ferrugem, o que se lê de cima, acima do capim.
 * - **Nenúfar**: 3–6 folhas redondas com o corte em V, verdes com a nervura
 *   mais clara; na coluna 3 uma flor branca de miolo amarelo.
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
/** R6b: cachos de folhas por arbusto no atlas (a copa vazada). */
export const ARBUSTO_CACHOS: readonly [number, number] = [11, 14];

export interface TexturaBeira {
  dados: Uint8Array;
  largura: number;
  altura: number;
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
        const k = (y * largura + col * L + x) * 4;
        dados[k] = Math.round(Math.min(255, cor[0] * sombra));
        dados[k + 1] = Math.round(Math.min(255, cor[1] * sombra));
        dados[k + 2] = Math.round(Math.min(255, cor[2] * sombra));
        dados[k + 3] = 255;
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
  const nJ = 10 + Math.floor(r() * 3);
  for (let i = 0; i < nJ; i++) {
    const bx = 8 + ((i + 0.2 + 0.6 * r()) / nJ) * (L - 16);
    const alto = 72 + r() * (L - 6 - 72);
    const abre = (bx - 64) * 0.12 + (r() - 0.5) * 12;
    const tx = Math.min(L - 6, Math.max(5, bx + abre));
    const ponta = r() < 0.22 ? palha : juncoPonta;
    traco(0, [bx, 0], [bx + abre * 0.2, alto * 0.5], [tx, alto], JUNCO_HASTE[0] + r() * (JUNCO_HASTE[1] - JUNCO_HASTE[0]), JUNCO_PONTA, juncoBase, ponta);
    if (r() < 0.3) {
      const t = 0.72 + 0.12 * r();
      const fx = bx + (tx - bx) * t * t + (r() < 0.5 ? -2.5 : 2.5);
      const fy = alto * t;
      for (let j = 0; j < 4; j++) disco(0, fx + (r() - 0.5) * 2, fy + j * 2.2, 2.4 - j * 0.3, tufo);
    }
  }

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
  const folhaN = hex('#2f5e27'), folhaClara = hex('#5c8a38'), nervura = hex('#7fa45a');
  const petala = hex('#f2efe4'), petalaSombra = hex('#d9d2c4'), miolo = hex('#e8c33a');
  for (const col of [2, 3]) {
    const nf = 3 + Math.floor(r() * 4);
    for (let f = 0; f < nf; f++) {
      const a = (f / nf) * Math.PI * 2 + r() * 0.6;
      const dist = f === 0 ? 0 : 22 + r() * 18;
      const cx = 64 + Math.cos(a) * dist, cy = 64 + Math.sin(a) * dist;
      const raio = 17 + r() * 9;
      const corte = r() * Math.PI * 2;
      const cor = misturaCor(folhaN, folhaClara, r() * 0.6);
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
      // Flor: pétalas em dois anéis, miolo amarelo, perto do centro.
      const fx = 64 + (r() - 0.5) * 20, fy = 64 + (r() - 0.5) * 20;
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
  // Tapete de folhinhas redondas verde-vivas, umas sobre as outras, de
  // contorno irregular, e alguns cachinhos de flor branca.
  const agriaoEscuro = hex('#2f6a2a'), agriaoVivo = hex('#6fb24a'), agriaoClaro = hex('#93c862');
  const nA = 150 + Math.floor(r() * 30);
  for (let i = 0; i < nA; i++) {
    const a = r() * Math.PI * 2;
    // Contorno lobado: o raio do tapete varia com o ângulo.
    const lim = 38 + 14 * Math.sin(a * 3 + 1.3) + 8 * Math.sin(a * 5 + 0.4);
    const d = Math.sqrt(r()) * lim;
    const cx = 64 + Math.cos(a) * d, cy = 64 + Math.sin(a) * d;
    const t = r();
    const cor = t < 0.3 ? misturaCor(agriaoEscuro, agriaoVivo, r()) : misturaCor(agriaoVivo, agriaoClaro, r() * 0.8);
    disco(4, cx, cy, 4 + r() * 3.5, cor);
    // Um brilho no meio da folhinha (a luz na folha lisa).
    if (r() < 0.4) disco(4, cx - 1, cy - 1, 1.4, agriaoClaro);
  }
  const branco = hex('#f4f2ea');
  for (let f = 0; f < 5; f++) {
    const a = r() * Math.PI * 2, d = r() * 30;
    const fx = 64 + Math.cos(a) * d, fy = 64 + Math.sin(a) * d;
    for (let p = 0; p < 6; p++) disco(4, fx + (r() - 0.5) * 7, fy + (r() - 0.5) * 7, 1.6, branco);
  }

  // --- R6: folhas caídas boiando (coluna 5), vistas de cima ------------------
  // Folhas soltas de tons de outono e algumas verdes, elípticas com a ponta
  // fina e a nervura, espalhadas (a água aparece entre elas).
  const tonsFolha = [hex('#7a4a22'), hex('#a8622a'), hex('#c4923a'), hex('#8a7a34'), hex('#5e6e2e'), hex('#6b3a1e')];
  const nFo = 9 + Math.floor(r() * 4);
  for (let f = 0; f < nFo; f++) {
    const a = r() * Math.PI * 2, d = 8 + Math.sqrt(r()) * 44;
    const cx = 64 + Math.cos(a) * d, cy = 64 + Math.sin(a) * d;
    const comp = 11 + r() * 8, larg = comp * (0.38 + 0.15 * r());
    const rumo = r() * Math.PI;
    const cs = Math.cos(rumo), sn = Math.sin(rumo);
    const cor = tonsFolha[Math.floor(r() * tonsFolha.length)];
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
    const nC = ARBUSTO_CACHOS[0] + Math.floor(r() * (ARBUSTO_CACHOS[1] - ARBUSTO_CACHOS[0] + 1));
    for (let c = 0; c < nC; c++) {
      const a = (c / nC) * Math.PI * 2 + r() * 0.5, d = 0.25 + 0.75 * Math.sqrt(r());
      const ccx = 64 + Math.cos(a) * d * 44;
      const ccy = 64 + Math.sin(a) * d * 44;
      if (ccy < 22) continue;
      const rc = 9 + r() * 7;
      const nf = 16 + Math.floor(r() * 10);
      for (let i = 0; i < nf; i++) {
        const fa = r() * Math.PI * 2, fd = Math.sqrt(r()) * rc;
        const fx = ccx + Math.cos(fa) * fd, fy = ccy + Math.sin(fa) * fd * 0.85;
        const alto = Math.min(1, fy / (L - 8));
        // O lado de cima do cacho mais claro (a luz vem de cima).
        const luz = Math.min(1, alto * 0.7 + 0.35 * (fy > ccy ? 1 : 0) * r() + r() * 0.2);
        disco(col, fx, Math.min(L - 4, fy), 2.4 + r() * 2, misturaCor(fBase, fTopo, luz));
      }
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
  return { dados, largura, altura: L };
}
