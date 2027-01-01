/**
 * CARTÃO DO CARPETE — a textura de lâminas da grama, gerada em CÓDIGO.
 *
 * O operador pediu um gramado CHEIO (leitura de Breath of the Wild), não uma
 * cerda solta: a camada de base do gramado é feita de **cartões** — quadrados
 * retos, baratos (4 triângulos por tufo) — cobertos por esta textura alfa. Ela
 * desenha um TUFO de pinceladas curvas de larguras, alturas e vergas
 * diferentes, então o que a tela mostra é silhueta orgânica, nunca um
 * retângulo.
 *
 * Regras daqui (as mesmas de `chao_view.ts` para a textura de detalhe):
 *
 * - **Sem asset e sem `Math.random`**: os bytes saem de um LCG com semente
 *   fixa, então o cartão é o mesmo em qualquer aparelho e em qualquer quadro.
 *   Nada de PNG no `public/` — não há cache de URL para invalidar no `sw.js`.
 * - **128×128 RGBA, fundo transparente**: a linha 0 do `Uint8Array` é a BASE do
 *   cartão (a textura é usada com `flipY = false` e `uv.y = 0` na base), e os
 *   quatro cantos ficam com alfa 0.
 * - **Arte pintada (E5)**: `CARTAO_PINTADO_LAMINAS` pinceladas finas
 *   (10–18 px), curvas e afiladas — a largura cai da base até quase nada na
 *   ponta e o centro anda com a verga (`verga · t²`); reta é o que o operador
 *   recusou.
 * - **Sombreamento gravado fraco**: cada pincelada vai de
 *   `CARTAO_PINTADO_TOM_BASE` na base a `CARTAO_TOM_PONTA` na ponta, e a
 *   **borda da silhueta** escurece até `CARTAO_PINTADO_TOM_BORDA` — o vão
 *   entre uma pincelada e a de trás. Quem pinta a base mais
 *   escura que a ponta é o shader (`COR_PINTADA` em `grama_view.ts`).
 * - **O fundo tem a cor da lâmina** (`preencherFundo`, alfa 0): preto, ele
 *   vazaria para a beira. No atlas da beira também.
 * - **Cor quase neutra**: a lâmina é um cinza-esverdeado claro. O MATIZ vem da
 *   estação (`uGramaA`/`uGramaB` multiplicam esta textura no fragmento); pintar
 *   verde aqui escureceria tudo (verde × verde).
 *
 * Quem desenha os cartões é `grama_view.ts` (`geometriaCartao`), e a prova da
 * arte está em `tests/chao_estilo.test.ts`.
 */
import { hexParaRgb as hex, misturarRgb } from './sim/cor';
import { preencherFundo } from './sim/fundo_textura';
import { clamp, clamp01, sorteio } from './sim/rng';
import { BEIRA_COLUNAS } from './sim/mapa/beira_plantas';

/** Lado da textura em pixels (quadrada, potência de dois: mipmap sem dor). */
export const CARTAO_LADO = 128;

/** O tom gravado na PONTA da lâmina (a base fica mais escura). */
export const CARTAO_TOM_PONTA = 1.0;

/**
 * O pé do tufo é redondo: a partir de `PE_MEIO` px do meio ele sobe em curva até `PE_SOBE` px em `PE_LADO`. Reto, o canto
 * de baixo do cartão aparecia onde a grama acaba; no meio do campo, um tufo tapa o pé do outro.
 */
const PE_MEIO = 28, PE_LADO = 20, PE_SOBE = 12;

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

/** O que `texturaCartaoPintada` devolve: bytes RGBA + as lâminas que os geraram. */
export interface TexturaCartao {
  /** RGBA, `lado · lado · 4` bytes, alfa 0 no fundo. */
  dados: Uint8Array;
  lado: number;
  laminas: LaminaCartao[];
}

/**
 * ARTE PINTADA (E5): lâminas finas, de 10 a 18 px, que cobrem o mesmo que as
 * pinceladas largas de antes, de perto e de longe (`COBERTURA_DO_CARTAO`). O gradiente gravado é fraco (`CARTAO_PINTADO_TOM_BASE`):
 * quem pinta a base mais escura que a ponta é o shader (`COR_PINTADA`
 * em `grama_view.ts`).
 */
export const CARTAO_PINTADO_LAMINAS = 16;
export const CARTAO_PINTADO_TOM_BASE = 0.88;
export const CARTAO_PINTADO_TOM_BORDA = 0.9;
export const SEMENTE_CARTAO_PINTADO = 20261210;

export function laminasDoCartaoPintado(semente = SEMENTE_CARTAO_PINTADO): LaminaCartao[] {
  const r = sorteio(semente);
  const out: LaminaCartao[] = [];
  for (let i = 0; i < CARTAO_PINTADO_LAMINAS; i++) {
    // Bases espalhadas por faixa (nada de duas pinceladas no mesmo ponto).
    const faixa = (CARTAO_LADO - 40) / CARTAO_PINTADO_LAMINAS;
    const x = 20 + faixa * (i + 0.15 + r() * 0.7);
    const largura = 10.4 + r() * 8.1;
    const altura = 50 + r() * (CARTAO_LADO - 6 - 50);
    const tom = 0.93 + r() * 0.07;
    const limite = Math.max(4, Math.min(x - 10, CARTAO_LADO - 10 - x));
    const verga = (r() - 0.5) * 2 * limite * 0.8;
    out.push({ x, largura, altura, verga, tom });
  }
  return out;
}

export function texturaCartaoPintada(semente = SEMENTE_CARTAO_PINTADO): TexturaCartao {
  const t = rasterizar(laminasDoCartaoPintado(semente), CARTAO_PINTADO_TOM_BASE, CARTAO_PINTADO_TOM_BORDA);
  alfaDaBeira(t.dados, t.lado);
  return t;
}

/** O alfa na silhueta (o `alphaTest` do carpete) e a quantos texels para dentro ele chega a 1. */
export const ALFA_NA_BEIRA = 0.3;
export const BEIRA_MACIA_PX = 4;

/** O alfa vira distância à silhueta: o corte segue no mesmo lugar, e o fragmento sabe quão perto da beira está. */
function alfaDaBeira(dados: Uint8Array, lado: number): void {
  const dentro = new Uint8Array(lado * lado), R = BEIRA_MACIA_PX + 1;
  for (let i = 0; i < dentro.length; i++) dentro[i] = dados[i * 4 + 3] > 127 ? 1 : 0;
  for (let y = 0; y < lado; y++) for (let x = 0; x < lado; x++) {
    const i = y * lado + x;
    let m = R;
    for (let dy = -R; dy <= R; dy++) for (let dx = -R; dx <= R; dx++) {
      const X = x + dx, Y = y + dy, v = X < 0 || Y < 0 || X >= lado || Y >= lado ? 0 : dentro[Y * lado + X];
      if (v !== dentro[i]) m = Math.min(m, Math.hypot(dx, dy) - 0.5);
    }
    dados[i * 4 + 3] = Math.round(255 * clamp01(ALFA_NA_BEIRA + ((dentro[i] ? m : -m) * (1 - ALFA_NA_BEIRA)) / BEIRA_MACIA_PX));
  }
}

/**
 * Rasteriza as lâminas num RGBA 128×128, com alfa 0 ou 255 (`alfaDaBeira`
 * faz dele, depois, a distância à silhueta).
 *
 * A cor não é plana: cada linha escurece em direção à base (gradiente vertical)
 * e cada coluna escurece em direção à silhueta da lâmina — arte gravada, não
 * luz, sem um único fragmento a mais.
 */
function rasterizar(laminas: LaminaCartao[], tomBase: number, tomBorda: number): TexturaCartao {
  const lado = CARTAO_LADO;
  const dados = new Uint8Array(lado * lado * 4);

  const pe = (x: number): number => PE_SOBE * Math.max(0, (Math.abs(x + 0.5 - lado / 2) - PE_MEIO) / PE_LADO) ** 2;
  for (const l of laminas) {
    const linhas = Math.max(1, Math.round(l.altura));
    for (let y = 0; y < linhas; y++) {
      const t = y / linhas;
      // Curva: o centro anda com t² e a largura afila (base larga, ponta fina).
      const cx = l.x + l.verga * t * t;
      const hw = (l.largura * 0.5) * Math.pow(1 - t, 0.7);
      // Gradiente vertical GRAVADO: `tomBase` na base → ponta clara (1,0).
      const vertical = tomBase + (CARTAO_TOM_PONTA - tomBase) * t;
      const x0 = Math.ceil(cx - hw - 0.5);
      const x1 = Math.floor(cx + hw + 0.5);
      for (let x = x0; x <= x1; x++) {
        if (x < 0 || x >= lado || y < pe(x)) continue;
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

  preencherFundo(dados, lado);
  return { dados, lado, laminas };
}

/**
 * N3b — ATLAS DA BEIRA: a arte dos cartões do junco e da ciperácea, gerada em
 * código como o cartão da grama (LCG de semente fixa, alfa binário menos na ciperácea, linha 0 =
 * base). `BEIRA_COLUNAS` colunas de 128 × 128: a coluna 0 (x 0..127) é o junco, a 1 a ciperácea, a 2 e
 * a 3 o nenúfar visto de cima (sem e com flor; o cartão dele é deitado) — o
 * `instanceColor.r` da instância escolhe a coluna (`grama_view`).
 *
 * Aqui a cor é PINTADA (não neutra como a da grama): as duas plantas têm de
 * se separar do capim pela cor, pedido do operador depois da N3.
 *
 * - **Junco** (macio, pelo `pincel`): 8 hastes (B23) quase retas, espaçadas na largura do
 *   cartão com vão entre elas (cada uma com a sua base; B4), verde-escuras com a ponta mais clara (umas cor
 *   de palha), algumas com o tufo marrom de flor de lado, perto do topo.
 * - **Ciperácea** (`pincel`, de alfa macio): folhas arqueadas verde-azuladas escuras
 *   embaixo e 3–4 hastes que passam delas com a umbela no topo — brácteas que
 *   vergam e as espiguetas cor de ferrugem, gotas em leque, o que se lê de
 *   cima, acima do capim.
 * - **Nenúfar** (macio também, como o agrião e as folhas caídas): 3–4 folhas
 *   redondas soltas (B7: vão entre elas) com o corte em V, verdes com nervuras
 *   largas mais claras; na coluna 3 uma flor branca de miolo amarelo.
 */
export const BEIRA_LADO = 128;
/** O recorte (`alphaTest`) dos cartões da beira, na tela e na sombra. */
export const ALFA_BEIRA = 0.4;
/** Em quantos texels o alfa da planta macia vai do corte a 1, para dentro da silhueta. */
const MACIA_PX = 2;
/**
 * O quanto o alfa da ciperácea sobe em cada nível de mip (do último em diante, igual): a haste dela tem 3 a 4 px de
 * beira macia, e só reduzida ela cai abaixo do corte e se parte, com a flor solta no ar. A flor e o nível 0 não mudam.
 * Vale até o nível ~2,2; dali em diante, a haste é repintada (`CIPERACEA_HASTE_LONGE`).
 */
export const CIPERACEA_LONGE: readonly number[] = [1, 1.1, 1.25];
/**
 * R73: a ciperácea de longe, repintada com a haste × `grossura` do `nivel` em diante: ali nem o ganho do alfa a segura.
 * No PC com a câmera no alto, metade dos cartões lê o nível 3 ou além, e um em quatro passa do 4; no celular, um em quatro passa do 3.
 */
export const CIPERACEA_HASTE_LONGE: readonly { readonly nivel: number; readonly grossura: number }[] = [
  { nivel: 3, grossura: 1.7 },
  { nivel: 4, grossura: 3 },
];
export const SEMENTE_BEIRA = 20261213;
/**
 * R6b: espessura das hastes do junco no atlas (px na base, de 128 por
 * cartão) e da ponta. Antes 3,6–5 e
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
  /** O pé e a ponta do tufo de flor (x, y), se a haste tem. */
  tufo: [number, number][];
}
/**
 * R62: o tufo da moita no atlas (px de 128): um círculo de folhas pontudas que
 * saem do miolo e raminhos que rasgam a borda. `raioCopaArbusto` dá 0 no centro e 1 no contorno.
 */
export function raioCopaArbusto(x: number, y: number): number {
  return Math.hypot(x - 64, y - 64) / 62;
}
/** R62: os raminhos que saem do miolo do tufo, de comprimentos diferentes: é a borda rasgada dele. */
const TUFO_RAMOS = 13;
/** R62: comprimento e largura da folha do tufo (px de 128). */
const TUFO_FOLHA: readonly [number, number] = [19, 10.5];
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
/** O corte em V da folha do nenúfar: metade da abertura (rad), onde o fundo dele fica (px do centro) e o quanto as quinas arredondam (px). */
const NENUFAR_CORTE = 0.3, NENUFAR_FUNDO = 1.5, NENUFAR_QUINA = 5;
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
  /** R73: a ciperácea de cada regra de `CIPERACEA_HASTE_LONGE`, `BEIRA_LADO`² RGBA (para `mipsDaBeira`). */
  ciperaceaLonge: Uint8Array[];
}

type Cor = readonly [number, number, number];

/** Uma pincelada macia: pé, controle e ponta da curva, largura e cor ao longo dela e o quanto o meio clareia. */
type Pincelada = [a: [number, number], c: [number, number], b: [number, number], larg: (t: number) => number, cor: (t: number) => Cor, nervo: number];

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
  /** Pinta um disco (alfa 255) na coluna `col` do atlas: a flor miúda da moita. */
  const disco = (col: number, cx: number, cy: number, raio: number, cor: Cor): void => {
    const y0 = Math.max(0, Math.floor(cy - raio)), y1 = Math.min(L - 1, Math.ceil(cy + raio));
    const x0 = Math.max(1, Math.floor(cx - raio)), x1 = Math.min(L - 2, Math.ceil(cx + raio));
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const dx = x + 0.5 - cx, dy = y + 0.5 - cy;
        if (dx * dx + dy * dy > raio * raio) continue;
        dados.set([cor[0], cor[1], cor[2], 255], (y * largura + col * L + x) * 4);
      }
    }
  };
  /**
   * A pincelada macia: curva (bezier quadrática) com a largura `larg(t)`, a cor do meio (`nervo` mais clara) à beira e o
   * alfa que desce em volta da silhueta (`MACIA_PX`), em vez de ligar e desligar. A distância à beira fica em `beira`,
   * que é de um desenho só: `assentar` a esvazia quando a pintura passa à seguinte.
   */
  const beira = new Float32Array(L * L).fill(-Infinity), dist = new Float32Array(L * L).fill(-Infinity), onde = new Float32Array(L * L);
  let daColuna = -1, daTela = tela;
  /** Um texel da pincelada, a `d` px para dentro da silhueta: a de cima se funde com a de baixo num texel, sem degrau. */
  const assentar = (col: number, x: number, y: number, d: number, tinta: Cor, luz: number): void => {
    if (d <= -MACIA_PX) return;
    if (daColuna !== col || daTela !== tela) { beira.fill(-Infinity); daColuna = col; daTela = tela; }
    const k = y * L + x, o = (y * telaLargura + col * L + x) * 4, cobre = beira[k] === -Infinity ? 1 : clamp01(d + 0.5);
    for (let e = 0; e < 3; e++) tela[o + e] = Math.round(tela[o + e] * (1 - cobre) + Math.min(255, tinta[e] * luz) * cobre);
    beira[k] = Math.max(beira[k], d);
    tela[o + 3] = Math.round(255 * clamp01(ALFA_BEIRA + (beira[k] * (1 - ALFA_BEIRA)) / MACIA_PX));
  };
  const pincel = (col: number, ...[a, c, b, larg, cor, nervo]: Pincelada): void => {
    let x0 = L, x1 = 0, y0 = L, y1 = 0;
    const passos = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) * 3) + 2;
    for (let i = 0; i <= passos; i++) {
      const q = i / passos, u = 1 - q, raio = larg(q) / 2, R = raio + MACIA_PX;
      const cx = u * u * a[0] + 2 * u * q * c[0] + q * q * b[0], cy = u * u * a[1] + 2 * u * q * c[1] + q * q * b[1];
      const xa = Math.max(1, Math.floor(cx - R)), xb = Math.min(L - 2, Math.ceil(cx + R)), ya = Math.max(0, Math.floor(cy - R)), yb = Math.min(L - 1, Math.ceil(cy + R));
      x0 = Math.min(x0, xa); x1 = Math.max(x1, xb); y0 = Math.min(y0, ya); y1 = Math.max(y1, yb);
      for (let y = ya; y <= yb; y++) {
        for (let x = xa; x <= xb; x++) {
          const dx = x + 0.5 - cx, dy = y + 0.5 - cy, d = raio - Math.sqrt(dx * dx + dy * dy), k = y * L + x;
          if (d > dist[k]) { dist[k] = d; onde[k] = q; }
        }
      }
    }
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const k = y * L + x, d = dist[k];
      dist[k] = -Infinity;
      if (d <= -MACIA_PX) continue;
      const q = onde[k], meio = clamp01(d / Math.max(larg(q) / 2, 0.5));
      // O pé da planta em pé é escuro; a que boia é vista de cima.
      const pe = col >= 2 ? 1 : 0.55 + 0.45 * Math.min(1, y / (L * 0.55));
      assentar(col, x, y, d, cor(q), pe * (1 - nervo + 2 * nervo * meio));
    }
  };
  /** A lâmina: cheia até o meio e fina no alto, com a ponta redonda. */
  const lamina = (w0: number, w1: number) => (q: number): number => w1 + (w0 - w1) * (1 - q * q) * (0.8 + 0.2 * Math.min(1, q * 5));

  // --- junco (coluna 0) -----------------------------------------------------
  const juncoBase = hex('#29492b'), juncoPonta = hex('#5c8a3e'), palha = hex('#8c9c4c');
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
      // Quatro sorteios, e só o primeiro e o último valem: a conta das plantas seguintes depende de quantos foram.
      const lado = Array.from({ length: 4 }, () => fx + (r() - 0.5) * 2);
      h.tufo.push([lado[0], fy], [lado[3], fy + 6.6]);
    }
    hastesJ.push(h);
  }
  /** Pinta as hastes `idx` com a espessura × `grossura` (R4: as de longe). */
  const pintarJunco = (idx: readonly number[], grossura: number): void => {
    for (const i of idx) {
      const h = hastesJ[i];
      // Afila devagar, do pé à ponta redonda.
      pincel(0, [h.bx, 0], [h.bx + h.abre * 0.2, h.alto * 0.5], [h.tx, h.alto], (q) => (JUNCO_PONTA + (h.w - JUNCO_PONTA) * (1 - Math.pow(q, 1.1))) * grossura,
        (q) => misturarRgb(juncoBase, h.ponta, q), 0.14);
      if (!h.tufo.length) continue;
      // O tufo de flor: uma gota que sai da haste.
      const [[x0, y0], [x1, y1]] = h.tufo, g = Math.sqrt(grossura);
      pincel(0, [x0, y0 - 1.5], [(x0 + x1) / 2, (y0 + y1) / 2], [x1, y1], (q) => (1.8 + 3.2 * Math.sin(Math.PI * 0.8 * q)) * g, () => tufo, 0.12);
    }
  };
  pintarJunco(hastesJ.map((_h, i) => i), 1);

  // --- ciperácea (coluna 1) -------------------------------------------------
  const folhaBase = hex('#173a35'), folhaPonta = hex('#3f7466');
  const haste = hex('#244a3e');
  const bractea = hex('#3d6e52'), bracteaPonta = hex('#6f8f4e');
  const ferrugem = hex('#a5592a'), ocre = hex('#c08436');
  // R73: cada pincelada é guardada, para a de longe a repintar com a haste `grossa`.
  let grossa = 1;
  const pinceladas: Pincelada[] = [];
  const pintar = (...p: Pincelada): void => { pinceladas.push(p); pincel(1, ...p); };
  const nF = 12 + Math.floor(r() * 4);
  for (let i = 0; i < nF; i++) {
    const bx = 64 + (r() - 0.5) * 26;
    const lado = r() < 0.5 ? -1 : 1;
    const alto = 38 + r() * 36;
    const vai = lado * (14 + r() * 36);
    const tx = Math.min(L - 6, Math.max(5, bx + vai));
    // Arqueada: sobe e cai para o lado (a ponta abaixo do pico).
    const fim = alto * (0.55 + 0.3 * r());
    pintar([bx, 0], [bx + vai * 0.35, alto * 1.25], [tx, fim], lamina(7.4 + r() * 2.3, 2.2), (q) => misturarRgb(folhaBase, folhaPonta, q), 0.16);
  }
  const nH = 3 + Math.floor(r() * 2);
  for (let h = 0; h < nH; h++) {
    const bx = 64 + (h - (nH - 1) / 2) * 10 + (r() - 0.5) * 6;
    const tx = Math.min(L - 26, Math.max(26, bx + (h - (nH - 1) / 2) * 16 + (r() - 0.5) * 10));
    const ty = 92 + r() * 24;
    pintar([bx, 0], [bx, ty * 0.6], [tx, ty], (q) => (4.4 - 1.4 * q) * grossa, () => haste, 0.12);
    // Umbela: brácteas em estrela, vergando para baixo, e o cacho no meio.
    const nb = 5 + Math.floor(r() * 3);
    for (let b = 0; b < nb; b++) {
      const a = Math.PI * (0.1 + 0.8 * (b / (nb - 1))) + (r() - 0.5) * 0.3;
      const comp = 13 + r() * 9;
      const fx = tx + Math.cos(a) * comp, fy = ty + Math.sin(a) * comp * 0.35 - comp * 0.35;
      pintar([tx, ty], [tx + Math.cos(a) * comp * 0.6, ty + comp * 0.25], [fx, fy], lamina(4, 2), (q) => misturarRgb(bractea, bracteaPonta, q), 0.12);
    }
    for (let j = 0; j < 7; j++) {
      // As espiguetas: gotas em leque, de pé fino e ponta redonda.
      const a = Math.PI * (0.5 + 0.13 * (j - 3)) + (r() - 0.5) * 0.3, comp = 7.4 + r() * 3.1, gorda = 3.9 + r() * 1.1, tom = r();
      const sx = tx + Math.cos(a) * comp, sy = ty + 1 + Math.sin(a) * comp * 0.8;
      pintar([tx, ty], [tx + Math.cos(a) * comp * 0.4, ty + comp * 0.5], [sx, sy],
        (q) => 1.6 + (gorda - 1.6) * Math.sin(Math.PI * Math.min(1, q * 0.72)), (q) => misturarRgb(ferrugem, ocre, tom * (0.4 + 0.6 * q)), 0.14);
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
      const cor = misturarRgb(folhaN, folhaClara, rN() * 0.6);
      // Folha redonda e macia, com o corte em V (~35°) até perto do centro e as quinas dele gastas.
      const ca = Math.cos(corte), sa = Math.sin(corte), R = raio + MACIA_PX;
      for (let y = Math.max(0, Math.floor(cy - R)); y <= Math.min(L - 1, Math.ceil(cy + R)); y++) {
        for (let x = Math.max(1, Math.floor(cx - R)); x <= Math.min(L - 2, Math.ceil(cx + R)); x++) {
          const dx = x + 0.5 - cx, dy = y + 0.5 - cy, d = Math.hypot(dx, dy), da = Math.atan2(dy, dx) - corte;
          // Ao longo do corte (a partir do fundo dele) e para o lado: a distância às duas margens.
          const p = dx * ca + dy * sa - NENUFAR_FUNDO, q = Math.abs(dy * ca - dx * sa), cs = Math.cos(NENUFAR_CORTE), sn = Math.sin(NENUFAR_CORTE);
          const naFolha = raio - d, noCorte = p * cs + q * sn > 0 ? q * cs - p * sn : Math.hypot(p, q);
          const quina = Math.max(0, NENUFAR_QUINA - Math.abs(naFolha - noCorte)) / NENUFAR_QUINA;
          // As nervuras: pinceladas largas e claras que saem do centro e somem antes da beira.
          const raia = Math.pow(0.5 + 0.5 * Math.cos(da * 9), 3) * clamp01(d / 4) * clamp01(1.15 - d / raio);
          assentar(col, x, y, Math.min(naFolha, noCorte) - (quina * quina * NENUFAR_QUINA) / 4, misturarRgb(cor, nervura, 0.02 + 0.55 * raia), 1);
        }
      }
    }
    if (col === 3) {
      // Flor: pétalas em dois anéis e o miolo amarelo, no meio da folha
      // maior (a primeira, ≥ 19 px: a flor de 12 px cabe dentro dela).
      const { cx: fx, cy: fy } = discos[0];
      const petalas = (n: number, gira: number, longe: number, gorda: number): void => {
        for (let p = 0; p < n; p++) {
          const a = (p / n) * Math.PI * 2 + gira, c = Math.cos(a), s = Math.sin(a);
          pincel(3, [fx, fy], [fx + c * longe * 0.5, fy + s * longe * 0.5], [fx + c * longe, fy + s * longe], (q) => 2 + (gorda - 2) * Math.sin(Math.PI * 0.85 * q), (q) => misturarRgb(petalaSombra, petala, q * 1.1), 0.1);
        }
      };
      petalas(9, 0, 10.6, 7);
      petalas(6, 0.5, 6, 5.4);
      pincel(3, [fx, fy], [fx, fy], [fx, fy], () => 6, () => miolo, 0.1);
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
      pincel(4, [ramo.cx, ramo.cy], [(ramo.cx + fx) / 2, (ramo.cy + fy) / 2], [fx, fy], () => 2.4, () => peciolo, 0);
      const t = rA();
      const cor = t < 0.3 ? misturarRgb(agriaoEscuro, agriaoVivo, rA()) : misturarRgb(agriaoVivo, agriaoClaro, rA() * 0.8);
      folhas.push({ col: 4, cx: fx, cy: fy, r: rf });
      // A folhinha: uma pincelada curta para fora, mais clara na ponta (a luz na folha lisa).
      const c = Math.cos(a) * rf * 0.24, s = Math.sin(a) * rf * 0.24;
      pincel(4, [fx - c, fy - s], [fx, fy], [fx + c, fy + s], () => rf * 1.8, (q) => misturarRgb(cor, agriaoClaro, q * 0.2), 0.08);
    }
    if (rA() < 0.4) {
      for (let p = 0; p < 4; p++) {
        const fx = ramo.cx + (rA() - 0.5) * 3, fy = ramo.cy + (rA() - 0.5) * 3;
        pincel(4, [fx, fy], [fx, fy], [fx, fy], () => 2.8, () => branco, 0.05);
      }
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
    const ner = misturarRgb(cor, hex('#e0c890'), 0.35);
    // A folha: uma pincelada em arco, do cabinho à ponta, com a nervura por cima.
    const em = (u: number, v: number): [number, number] => [cx + u * cs - v * sn, cy + u * sn + v * cs];
    const arco = larg * (Math.sin(rumo * 9) > 0 ? 0.5 : -0.5), limbo = (q: number): number => 2.2 + (larg * 2.08 - 2.2) * Math.sin(Math.PI * Math.pow(clamp01((q - 0.1) / 0.9), 0.85));
    pincel(5, em(1.2 - comp, -arco * 0.6), em(0, arco), em(comp - 1.2, -arco * 0.6), limbo, () => cor, 0.04);
    pincel(5, em(1.2 - comp, -arco * 0.6), em(0, arco), em(comp * 0.7, -arco * 0.3), (q) => 2.2 - 0.8 * q, () => ner, 0);
  }

  // --- R62: o tufo da moita (colunas 6 e 7) ----------------------------------
  // Folhas pontudas: cheio no miolo, que tapa, e daí para fora raminhos cada vez
  // mais vazados, de comprimentos diferentes (RT2: a borda não fecha). A coluna 7 é mais oliva e tem flores miúdas.
  const folhasArb: ReadonlyArray<readonly [Cor, Cor]> = [
    [hex('#24451f'), hex('#5a8a36')],
    [hex('#3a5a26'), hex('#86a04a')],
  ];
  const florArb = [hex('#efd24a'), hex('#f4efe0')];
  /** Uma folha de lente do ponto (px, py) para o rumo `a`, com uma metade mais clara. */
  const folha = (col: number, px: number, py: number, a: number, comp: number, larg: number, cor: Cor): void => {
    const ca = Math.cos(a), sa = Math.sin(a);
    for (let y = Math.max(1, Math.floor(py - comp)); y <= Math.min(L - 2, Math.ceil(py + comp)); y++) {
      for (let x = Math.max(1, Math.floor(px - comp)); x <= Math.min(L - 2, Math.ceil(px + comp)); x++) {
        const dx = x + 0.5 - px, dy = y + 0.5 - py, t = (dx * ca + dy * sa) / comp, s = dy * ca - dx * sa;
        if (t < 0 || t > 1 || Math.abs(s) > (larg / 2) * Math.sin(Math.PI * Math.pow(t, 0.75))) continue;
        const luz = s > 0 ? 1.1 : 0.9, k = (y * largura + col * L + x) * 4;
        for (let e = 0; e < 3; e++) dados[k + e] = Math.round(Math.min(255, cor[e] * luz));
        dados[k + 3] = 255;
      }
    }
  };
  for (const col of [6, 7]) {
    const [fBase, fTopo] = folhasArb[col - 6];
    const poe = (rho: number, a: number, rumo: number, porte: number, tom: number): void => {
      const px = 64 + Math.cos(a) * rho * 62, py = 64 + Math.sin(a) * rho * 62, comp = TUFO_FOLHA[0] * porte;
      if (raioCopaArbusto(px + Math.cos(rumo) * comp, py + Math.sin(rumo) * comp) > 1) return;
      folha(col, px, py, rumo, comp, TUFO_FOLHA[1] * porte, misturarRgb(fBase, fTopo, tom));
    };
    for (let i = 0; i < 110; i++) { const a = r() * Math.PI * 2; poe(Math.sqrt(r()) * 0.4, a, a + (r() - 0.5) * 3, 0.8 + 0.4 * r(), 0.1 + 0.5 * r()); }
    for (let g = 0; g < TUFO_RAMOS; g++) {
      // Cada raminho nasce fora do centro e vira para um lado: todos retos a partir dele formariam uma estrela.
      const a = ((g + 0.9 * (r() - 0.5)) / TUFO_RAMOS) * Math.PI * 2, longe = 0.6 + 0.38 * r(), claro = 0.25 + 0.45 * r(), curva = (r() - 0.5) * 2.4;
      const passo = 0.075;
      for (let rho = 0.24, lado = 1; rho < longe; rho += passo, lado = -lado) {
        // Mais vazado para a ponta.
        if (r() < 0.05 + 0.3 * rho) continue;
        const b = a + curva * (rho - longe);
        poe(rho, b, b + curva * 0.5 + lado * (0.5 + 0.7 * r()), 1.05 - 0.4 * rho, claro + 0.35 * rho + 0.25 * (r() - 0.5));
      }
      poe(longe - 0.14, a, a + curva * 0.5, 0.65, claro + 0.4);
    }
  }
  for (let f = 0; f < 9; f++) {
    const a = r() * Math.PI * 2, d = Math.sqrt(r()) * 46;
    const fx = 64 + Math.cos(a) * d, fy = 64 + Math.sin(a) * d, raioFlor = 2 + r();
    // Só sobre folha: no vão, a flor ficaria solta no ar.
    if (dados[(Math.floor(fy) * largura + 7 * L + Math.floor(fx)) * 4 + 3]) disco(7, fx, fy, raioFlor, florArb[f % 2]);
  }
  // R4 e R73: o junco e a ciperácea dos níveis de longe, cada um num quadrado L × L à parte.
  telaLargura = L;
  const juncoLonge = JUNCO_LONGE.map(({ hastes, grossura }) => {
    tela = new Uint8Array(L * L * 4);
    pintarJunco(hastesDeLonge(nJ, hastes), grossura);
    acalmarJunco(tela, L);
    preencherFundo(tela, L);
    return tela;
  });
  const ciperaceaLonge = CIPERACEA_HASTE_LONGE.map(({ grossura }) => {
    tela = new Uint8Array(L * L * 4);
    grossa = grossura;
    for (const p of pinceladas) pincel(0, ...p);
    preencherFundo(tela, L);
    return tela;
  });
  acalmarJunco(dados, largura);
  preencherFundo(dados, largura, L);
  return { dados, largura, altura: L, folhas, hastesJunco: nJ, juncoLonge, ciperaceaLonge };
}

/** Quanto a cor de cada ponto do junco puxa para a média da linha dele. */
const CALMA_DO_JUNCO = 0.6;
/**
 * Junco em massa: na primeira coluna de `d`, uma haste se destaca menos da vizinha. A média de cada linha fica, então
 * o degradê do pé à ponta e o tom do conjunto são os mesmos; o alfa não muda. A ciperácea fica como é: a flor dela apagaria.
 */
function acalmarJunco(d: Uint8Array, largura: number): void {
  const L = BEIRA_LADO;
  for (let y = 0; y < L; y++) {
    const soma = [0, 0, 0], de = y * largura * 4, ate = de + L * 4;
    let n = 0;
    for (let k = de; k < ate; k += 4) if (d[k + 3] > 127) { n++; for (let e = 0; e < 3; e++) soma[e] += d[k + e]; }
    if (n) for (let k = de; k < ate; k += 4) for (let e = 0; e < 3; e++) d[k + e] = Math.round(d[k + e] + (soma[e] / n - d[k + e]) * CALMA_DO_JUNCO);
  }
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
 * Na coluna da ciperácea o alfa sobe `CIPERACEA_LONGE`, e do nível de
 * `CIPERACEA_HASTE_LONGE` em diante entra a de haste grossa: ela não se parte.
 */
export function mipsDaBeira(t: TexturaBeira): NivelMip[] {
  const L = BEIRA_LADO;
  const niveis: NivelMip[] = [{ dados: t.dados, width: t.largura, height: t.altura }];
  // O desenho de longe de cada regra, já reduzido ao nível corrente; na mesma coluna, a última que chegou cobre a anterior.
  const longe = [
    ...t.juncoLonge.map((dados, i) => ({ dados, lado: L, col: 0, nivel: JUNCO_LONGE[i].nivel })),
    ...t.ciperaceaLonge.map((dados, i) => ({ dados, lado: L, col: 1, nivel: CIPERACEA_HASTE_LONGE[i].nivel })),
  ];
  for (let k = 1; ; k++) {
    const ant = niveis[k - 1];
    if (ant.width === 1 && ant.height === 1) break;
    const nivel = reduzirMetade(ant.dados, ant.width, ant.height);
    const lado = L >> k;
    for (const regra of longe) {
      if (regra.lado <= 1) continue;
      const r = reduzirMetade(regra.dados, regra.lado, regra.lado);
      regra.dados = r.dados;
      regra.lado = r.width;
      if (k < regra.nivel) continue;
      for (let y = 0; y < lado; y++) {
        nivel.dados.set(r.dados.subarray(y * lado * 4, (y + 1) * lado * 4), (y * nivel.width + regra.col * lado) * 4);
      }
    }
    niveis.push(nivel);
  }
  // Por último: cada nível sai da média do anterior sem o ganho.
  niveis.forEach((n, k) => {
    const lado = L >> k, ganho = CIPERACEA_LONGE[Math.min(k, CIPERACEA_LONGE.length - 1)];
    if (ganho === 1) return;
    for (let y = 0; y < lado; y++) for (let x = 0; x < lado; x++) {
      const o = (y * n.width + lado + x) * 4;
      // A flor (mais vermelha que verde) já é larga: com o ganho ela engordaria.
      if (n.dados[o] <= n.dados[o + 1]) n.dados[o + 3] = Math.min(255, Math.round(n.dados[o + 3] * ganho));
    }
  });
  return niveis;
}

/** A parte do cartão que passa do corte em cada nível (128, 64, 32, 16 e 8 px): a das pinceladas largas de antes, para o carpete não ralear de longe. */
export const COBERTURA_DO_CARTAO = [0.435, 0.454, 0.486, 0.514, 0.521] as const;

/** O alfa bilinear (0..1) de um nível em (u, v) ∈ [0, 1]² (centro do texel, `ClampToEdge`). */
export function alfaNoNivel(n: NivelMip, u: number, v: number): number {
  const x = u * n.width - 0.5, y = v * n.height - 0.5, x0 = Math.floor(x), y0 = Math.floor(y), fx = x - x0, fy = y - y0;
  const em = (i: number, j: number): number => n.dados[(clamp(j, 0, n.height - 1) * n.width + clamp(i, 0, n.width - 1)) * 4 + 3] / 255;
  return (em(x0, y0) * (1 - fx) + em(x0 + 1, y0) * fx) * (1 - fy) + (em(x0, y0 + 1) * (1 - fx) + em(x0 + 1, y0 + 1) * fx) * fy;
}

/**
 * A cadeia de mips do cartão, até 1 × 1: a média 2 × 2, com o alfa de cada
 * nível multiplicado para cobrir `COBERTURA_DO_CARTAO`. O alfa macio, só
 * reduzido, cobriria até 16% menos no zoom aberto.
 */
export function mipsDoCartao(t: { dados: Uint8Array; lado: number }): NivelMip[] {
  const niveis: NivelMip[] = [{ dados: t.dados, width: t.lado, height: t.lado }], G = 96;
  let nivel = niveis[0], ganho = 1;
  while (nivel.width > 1) {
    nivel = reduzirMetade(nivel.dados, nivel.width, nivel.height);
    const alvo = COBERTURA_DO_CARTAO[niveis.length];
    if (alvo) {
      const alfas = new Float32Array(G * G);
      for (let i = 0; i < alfas.length; i++) alfas[i] = alfaNoNivel(nivel, ((i % G) + 0.5) / G, (Math.floor(i / G) + 0.5) / G);
      ganho = ALFA_NA_BEIRA / alfas.sort()[Math.floor(alfas.length * (1 - alvo))];
    }
    const dados = nivel.dados.slice();
    for (let i = 3; i < dados.length; i += 4) dados[i] = Math.min(255, Math.round(dados[i] * ganho));
    niveis.push({ dados, width: nivel.width, height: nivel.height });
  }
  return niveis;
}

/**
 * AC7 — O CONTORNO DO CARTÃO PINTADO (o do jogo): um polígono convexo (no
 * espaço do `uv`, 0..1) que cobre tudo o que o `alphaTest` do cartão pode
 * deixar passar, para a geometria do cartão trocar o quadrado inteiro por ele
 * (`grama_view`, `OTIM.cartaoAjustado`). Menos pixel vazio rasterizado e
 * descartado pelo alfa (no pré-passe e no passe de cor), alguns vértices a
 * mais.
 *
 * Gerado offline por `contornoDoCartao(texturaCartaoPintada())` (a ferramenta
 * mora em `tests/ferramentas/contorno_cartao.ts`) e arredondado para fora: um
 * quadrilátero (base em v = 0, topo inclinado), os MESMOS 4 vértices e 2
 * triângulos por quadrado do cartão de antes, com 74 % da área (medido: 56 %
 * do quadrado é alfa 0 no nível 0; o casco dos níveis 0..4 é 69 %; o
 * octógono, 72 %, não paga os vértices a mais). O teste
 * (`tests/cartao_ajustado.test.ts`) refaz a conta e confere que ele
 * contém o da textura de agora.
 */
export const CARTAO_CONTORNO: readonly (readonly [number, number])[] = [
  [0.0762, 0],
  [0.9300, 0],
  [0.8788, 0.9426],
  [0.1120, 0.9179],
];
