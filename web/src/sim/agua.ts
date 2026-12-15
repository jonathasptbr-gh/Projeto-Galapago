/**
 * ÁGUA DE GRADE — LÓGICA PURA (porte fiel de `sim/agua.gd`).
 *
 * Cada célula guarda a ALTURA do chão (`chao`, unidades) e a PROFUNDIDADE de
 * água (`agua`, unidades). A cada `passo(dt)` a água escorre para as vizinhas
 * (4-vizinhança) cuja superfície (chão + água) é mais baixa, evapora devagar e
 * deixa o chão úmido (`umidade` 0..1, que seca mais devagar ainda). Não é
 * simulação de fluido: é "física mínima" barata e determinística (sem
 * sorteio), para o riacho do mapa NATUREZA e para as habilidades.
 *
 * - `fonte(c, vazao)`: célula que recebe água (unidades/s) — o jato.
 * - `rio(c, prof, dir, velocidade)`: célula FIXA de riacho: nível constante,
 *   fluxo prescrito, umidade 1. Recebe água e a leva embora (sorvedouro); não
 *   entra no conjunto ativo.
 * - `soltar(c)`: a célula fixa volta a ser água comum (rio interativo: o trecho
 *   que o jogador mexe), com a profundidade que tinha.
 * - `alimentar(c)`: célula fixa de FRONTEIRA do trecho solto: além de sorver,
 *   empurra água para as vizinhas mais baixas, como um reservatório de nível
 *   constante (o rio de fora do trecho continua correndo para dentro dele).
 * - `aplicarCheia(sobe)` (A7e): os rios/lagos de `rioDeCheia` ficam `sobe`
 *   acima do normal e transbordam para a margem mais baixa, como a fronteira.
 * - `margem(c, valor)`: terra mantida úmida (margem do rio) — piso permanente
 *   de `umidade`, que não seca.
 * - `adicionarAgua(c, volume, raio)`: despejo instantâneo (toque parado sem
 *   destino, água sai do corpo), distribuído nas células de terra no raio.
 * - `fluxo[i]`: para onde a água da célula está indo (Vec2 x/z, suavizado);
 *   o desenho usa para correr os filetes.
 * - Conservação: sem fontes, rios e evaporação a soma de `agua` não muda.
 *
 * MODELO DE CANOS VIRTUAIS: cada célula guarda o fluxo de saída para cada
 * vizinha; o fluxo ganha embalo com a diferença de superfície (GRAVIDADE) e
 * perde com o ATRITO, e nunca tira mais água do que a célula tem — por isso
 * conserva e não fica negativo. A água nunca sobe: o termo de gravidade só
 * empurra para superfície mais baixa (e o embalo antigo é vencido por ele).
 *
 * DESEMPENHO (o mapa NATUREZA é 46×62): só as células ATIVAS (com água, umidade
 * ou fonte) são iteradas; o rio e a terra seca ficam de fora. Os volumes são
 * aplicados DIRETO em `agua` (cada célula desconta a própria saída e cada
 * vizinha soma a entrada uma única vez), sem cópia do array inteiro por
 * subpasso — os fluxos já foram calculados antes de aplicar.
 *
 * Todo número de design mora em `web/src/data/agua.json`; o `PADRAO` abaixo
 * repete os MESMOS valores (cfg ausente, parcial ou inválido não quebra), no
 * padrão de `sim/vento.ts`. `versao` incrementa quando o campo muda (o desenho
 * só reenvia a textura então).
 */

import { type Vec2, type Vec2i, clamp, distance, lerp, length, mul, normalized } from './vec';

/** Configuração em forma de dicionário (as seções do JSON). */
export type Cfg = Record<string, unknown>;

/** Gravidade dos canos virtuais (unidades/s²). */
export const GRAVIDADE = 9.0;
/** Fração do fluxo que sobrevive a cada segundo (o resto é atrito). */
export const ATRITO = 0.25;
/** Maior subpasso (s): acima disso o passo é dividido. */
export const SUBPASSO_MAX = 0.05;
/** Piso do subpasso: cfg absurdo não faz o passo virar milhões de subpassos. */
export const SUBPASSO_MIN = 0.001;
/** Evaporação (unidades/s) e profundidade abaixo da qual a célula seca. */
export const EVAPORA = 0.0015;
/**
 * A7b: 0,002 → 0,0001. A chuva molha cada célula com um pulso a cada 0,3 s
 * (1/9 da área por passo); com o corte antigo a película sumia entre dois
 * pulsos e a chuva comum (precipitação 0,55) nunca empoçava — só a tempestade,
 * e de uma vez. Agora vale a taxa líquida (chuva − evaporação). A película
 * abaixo disto ainda some de vez (evaporação).
 */
export const SECO = 0.0001;
/** A7d: fração da evaporação com o solo encharcado (1 = seco, sem desconto). */
export const EVAPORA_ENCHARCADO = 0.3;
/**
 * Fluxo (unidades³/s) a partir do qual a água conta como correnteza (evapora
 * só 15% do normal).
 */
export const CORRENTE = 0.25;
/**
 * Profundidade mínima para uma célula ESCOAR (unidades): a lâmina fina fica
 * parada (tensão superficial da "física mínima"). Sem isto a poça da bola
 * espalha até virar um filme de sub-milímetro e some em menos de 1 s.
 */
export const ESCOA_MIN = 0.03;
/**
 * A7b (operador, 2026-12-12): a lâmina rasa escorre DEVAGAR sobre terra e
 * gramado. De `ESCOA_MIN` até `ESCOA_LIVRE` de profundidade o termo de
 * gravidade da célula cresce de `FATOR_ESCOA_RASO` até 1 (atrito do chão na
 * água rasa); a água funda (rio, cratera cheia) nivela como antes. O nível de
 * equilíbrio não muda: só o tempo para chegar nele.
 */
export const ESCOA_LIVRE = 0.15;
export const FATOR_ESCOA_RASO = 0.2;

/** Fração da gravidade com que a célula de profundidade `a` escorre (0 abaixo de `ESCOA_MIN`). */
export function fatorEscoa(a: number): number {
  if (!(a >= ESCOA_MIN)) return 0;
  if (a >= ESCOA_LIVRE) return 1;
  return FATOR_ESCOA_RASO + (1 - FATOR_ESCOA_RASO) * (a - ESCOA_MIN) / (ESCOA_LIVRE - ESCOA_MIN);
}
/**
 * A7c: a gota de chuva escorre na hora até esta quantidade de células (para a
 * vizinha cuja superfície é mais baixa por mais de `DESNIVEL_GOTA`) antes de
 * assentar; ver `Agua.chuvaEmFaixa`.
 */
export const PASSOS_GOTA = 64;
export const DESNIVEL_GOTA = 0.0005;
/**
 * B1: a água que chega a uma depressão (gota escorrida, chuva guardada da
 * faixa nova) enche a bacia PELO NÍVEL, até esta quantidade de células; ver
 * `Agua.encherBacia`. Antes ela empilhava na célula de destino: a bacia de
 * ~2 mil células subia 13 cm numa só célula em 1/30 s, e a faixa nova da troca
 * de janela punha até 7,7 u num ponto — a "nascente" que depois se espalhava.
 */
export const BACIA_MAX = 256;
/** B1: quantas bacias abaixo a água que passa do vertedouro ainda enche. */
export const DESCIDAS_BACIA = PASSOS_GOTA;
/**
 * B1: desnível (unidades) que ainda conta como o mesmo lago: a superfície da
 * água parada da simulação tem marola de décimos de milímetro (e a água é
 * Float32). Só uma queda maior é vertedouro.
 */
export const DESNIVEL_LAGO = 0.005;
/** Quanto de água deixa o chão totalmente úmido, e quanto a umidade seca por s. */
export const ENCHARCA = 0.04;
export const SECA_UMIDADE = 0.08;
/** Suavização do vetor de fluxo (por segundo); A7b: 6 → 2, água menos agitada. */
export const SUAVE_FLUXO = 2.0;
/** Margem padrão (piso de umidade das células marcadas com `margem`). */
export const MARGEM_UMIDADE = 0.55;
/** Abaixo disto a direção prescrita do rio é "sem fluxo". */
export const MIN_DIR = 0.0001;

/** Reserva do JSON (mesmos valores), usada com cfg ausente, parcial ou inválido. */
export const PADRAO: Cfg = {
  campo: {
    evaporacao: 0.0015,
    margem_umidade: 0.55,
    margem_raio: 1.0,
    subpasso_max: 0.05,
  },
  rio: { superficie: -0.12, corrente: 0.9, fundo: -0.48 },
  bola: { volume: 0.35, raio: 0.9, carga_volume_x: 2.5, carga_raio_x: 1.4 },
};

/**
 * VAU (2026-12-04): rio e lago são andáveis. Até `VAU_RASO` de água a marcha é
 * normal; daí até `PROF_NADO` cai linearmente até `FATOR_NADO`; mais fundo que
 * `PROF_NADO` a criatura não dá pé e nada na superfície (o desenho a sobe até
 * `nível − PROF_NADO`).
 */
export const VAU_RASO = 0.04;
export const PROF_NADO = 0.45;
export const FATOR_NADO = 0.45;

/** Fator de marcha (0..1) pela profundidade da água no ponto. */
export function fatorVau(profundidade: number): number {
  if (!(profundidade > VAU_RASO)) return 1;
  if (profundidade >= PROF_NADO) return FATOR_NADO;
  return 1 - ((profundidade - VAU_RASO) / (PROF_NADO - VAU_RASO)) * (1 - FATOR_NADO);
}

/** Vizinhos na ordem dos canos: +x, −x, +z, −z. */
export const VIZINHOS: readonly Vec2i[] = [
  { x: 1, y: 0 },
  { x: -1, y: 0 },
  { x: 0, y: 1 },
  { x: 0, y: -1 },
];

/** Leitura do campo numa célula (o desenho usa). */
export interface CampoAgua {
  agua: number;
  umidade: number;
  fluxo: Vec2;
}

/** Valor que é dicionário (e não array) — equivalente a `TYPE_DICTIONARY`. */
function registro(v: unknown): Cfg | null {
  return typeof v === 'object' && v !== null && !Array.isArray(v) ? (v as Cfg) : null;
}

/** Cópia profunda de um valor de configuração. */
function clonar(v: unknown): unknown {
  const r = registro(v);
  if (!r) return Array.isArray(v) ? v.map(clonar) : v;
  const out: Cfg = {};
  for (const chave of Object.keys(r)) out[chave] = clonar(r[chave]);
  return out;
}

/**
 * Mescla `sobre` no `base`, seção a seção (cfg parcial é aceito). Valor de tipo
 * errado que não seja dicionário sobrescreve; `secao` cai na reserva.
 */
function mesclar(base: Cfg, sobre: unknown): Cfg {
  const out = clonar(base) as Cfg;
  const s = registro(sobre);
  if (!s) return out;
  for (const chave of Object.keys(s)) {
    const v = s[chave];
    const atual = registro(out[chave]);
    const novo = registro(v);
    out[chave] = atual && novo ? mesclar(atual, novo) : v;
  }
  return out;
}

/**
 * L4: a mediana dos `m` primeiros valores (finitos) de `v`, que fica
 * reordenado: o valor do meio da ordenação crescente (com `m` par, a média dos
 * dois do meio), por seleção em vez de ordenar tudo. Os mesmos valores de
 * `sort` + índice do meio.
 */
export function medianaPorSelecao(v: Float64Array, m: number): number {
  const k = m >> 1;
  let lo = 0, hi = m - 1;
  // Seleção de Hoare: no fim, v[k] é o k-ésimo menor, nada à esquerda é maior.
  while (hi > lo) {
    const meio = (lo + hi) >> 1;
    if (v[meio] < v[lo]) { const t = v[meio]; v[meio] = v[lo]; v[lo] = t; }
    if (v[hi] < v[lo]) { const t = v[hi]; v[hi] = v[lo]; v[lo] = t; }
    if (v[hi] < v[meio]) { const t = v[hi]; v[hi] = v[meio]; v[meio] = t; }
    const pivo = v[meio];
    let i = lo, j = hi;
    while (i <= j) {
      while (v[i] < pivo) i++;
      while (v[j] > pivo) j--;
      if (i <= j) {
        const t = v[i]; v[i] = v[j]; v[j] = t;
        i++;
        j--;
      }
    }
    // [lo, j] ≤ pivô ≤ [i, hi]; entre os dois, só o pivô.
    if (k <= j) hi = j;
    else if (k >= i) lo = i;
    else break;
  }
  if (m % 2) return v[k];
  let antes = v[0];
  for (let i = 1; i < k; i++) if (v[i] > antes) antes = v[i];
  return (antes + v[k]) / 2;
}

/** Número avulso (argumento de API) com a mesma reserva. */
function numValor(v: unknown, reserva: number): number {
  return typeof v === 'number' && Number.isFinite(v) ? v : reserva;
}

/** Número da configuração com reserva: valor de tipo errado, NaN ou infinito não contamina. */
function num(d: Cfg, chave: string, reserva: number): number {
  return numValor(d[chave], reserva);
}

export class Agua {
  largura: number;
  altura: number;
  /** Altura do chão por célula (unidades). */
  chao: Float32Array;
  /** Profundidade de água por célula (unidades). */
  agua: Float32Array;
  /** Umidade do chão por célula (0..1). */
  umidade: Float32Array;
  /** Para onde a água da célula está indo (x/z, suavizado), unidades/s. */
  fluxo: Vec2[];
  /** Fluxo de saída por vizinha: índice × 4 (+x, −x, +z, −z), unidades³/s. */
  canos: Float32Array;
  /** Células fixas de rio: índice -> profundidade. */
  rios = new Map<number, number>();
  /** Fontes contínuas: índice -> vazão (unidades/s). */
  fontes = new Map<number, number>();
  /** Células fixas que também alimentam as vizinhas (fronteira do trecho solto). */
  alimentadores = new Set<number>();
  /** Incrementa quando o campo muda (o desenho só reenvia a textura então). */
  versao = 0;

  private readonly _cfg: Cfg;
  private readonly _viz: Int32Array;
  /** Conjunto ativo: índice -> true (só estas células são iteradas). */
  private readonly _ativos = new Map<number, true>();
  private readonly _lista: number[] = [];
  /** Células marcadas neste subpasso, entram na lista no começo do próximo. */
  private _novos: number[] = [];
  /** Piso permanente de umidade: índice -> valor (margens). */
  private readonly _margens = new Map<number, number>();
  /**
   * A7d: encharque REGIONAL do solo (0..1). Sobe com a chuva e desce sem ela
   * (`chuva_agua.atualizarEncharque`); decide quando nascem as poças rasas e
   * quando a chuva começa a escorrer. Passa inteiro para a janela nova.
   */
  encharque = 0;
  /**
   * A7e: CHEIA regional dos rios e lagos (0..1). Sobe só com o solo encharcado
   * em chuva forte e longa e baixa sem ela (`chuva_agua.atualizarCheia`).
   * Passa inteira para a janela nova.
   */
  cheia = 0;
  /**
   * A7e: células fixas de rio/lago que sobem com a cheia (o mar não sobe).
   * Com a cheia, elas também empurram água para as vizinhas mais baixas
   * (transbordam), como a fronteira do trecho solto.
   */
  readonly rioDeCheia = new Set<number>();
  /** A7e: profundidade fixa de cada célula de rio/lago sem cheia. */
  private readonly _rioBase = new Map<number, number>();
  /** A7e: quanto (unidades) o nível dos rios/lagos está acima do normal agora. */
  private _sobeCheia = 0;
  /**
   * A7d: volume de água de CHUVA guardado na janela (unidades³): soma o que a
   * chuva entrega à terra e cai na proporção do que a terra perde (evaporação,
   * rio). O teto da chuva e a faixa nova da troca de janela leem daqui.
   */
  retido = 0;
  /**
   * A7d: capacidade da POÇA RASA ISOLADA de cada célula (unidades, abaixo de
   * `ESCOA_MIN`): as microdepressões do chão. A gota que cai numa delas fica
   * ali até enchê-la. `null`: sem poças rasas (testes, mapa de teste).
   */
  bolsao: Float32Array | null = null;
  /** A7d: células de terra (não rio/mar), para as médias por célula. */
  private _terra = -1;
  /** A7d: microdepressão que recolhe a chuva de cada célula (cache). */
  private _vizBolsao: Int32Array | null = null;
  private _vizBolsaoDe: Float32Array | null = null;
  /** A7c: destino da gota de chuva por célula (cache; ver `destinosDaGota`). */
  private _destinoGota: Int32Array | null = null;
  private _evaporacao: number;
  private _margemUmidade: number;
  private _subpassoMax: number;

  constructor(w: number, h: number, cfg: unknown = {}) {
    this.largura = Math.max(1, Math.trunc(w));
    this.altura = Math.max(1, Math.trunc(h));
    this._cfg = mesclar(PADRAO, cfg);
    const campo = this.secao('campo');
    this._evaporacao = Math.max(0.0, Agua.num(campo, 'evaporacao', EVAPORA));
    this._margemUmidade = clamp(Agua.num(campo, 'margem_umidade', MARGEM_UMIDADE), 0.0, 1.0);
    this._subpassoMax = clamp(Agua.num(campo, 'subpasso_max', SUBPASSO_MAX), SUBPASSO_MIN, SUBPASSO_MAX);
    const n = this.largura * this.altura;
    this.chao = new Float32Array(n);
    this.agua = new Float32Array(n);
    this.umidade = new Float32Array(n);
    this.fluxo = Array.from({ length: n }, () => ({ x: 0, y: 0 }));
    this.canos = new Float32Array(n * 4);
    this._viz = new Int32Array(n * 4);
    for (let y = 0; y < this.altura; y++) {
      for (let x = 0; x < this.largura; x++) {
        const i = y * this.largura + x;
        const base = i * 4;
        this._viz[base] = -1;
        this._viz[base + 1] = -1;
        this._viz[base + 2] = -1;
        this._viz[base + 3] = -1;
        if (x + 1 < this.largura) this._viz[base] = i + 1;
        if (x > 0) this._viz[base + 1] = i - 1;
        if (y + 1 < this.altura) this._viz[base + 2] = i + this.largura;
        if (y > 0) this._viz[base + 3] = i - this.largura;
      }
    }
  }

  /** Índice plano da célula: `y * largura + x`. */
  indice(c: Vec2i): number {
    return c.y * this.largura + c.x;
  }

  /** A célula está dentro da grade? */
  dentro(c: Vec2i): boolean {
    return c.x >= 0 && c.y >= 0 && c.x < this.largura && c.y < this.altura;
  }

  /** Altura do chão da célula (unidades). Instantâneo: não mexe na água. */
  definirChao(c: Vec2i, altura: number): void {
    if (!this.dentro(c)) return;
    this.chao[this.indice(c)] = altura;
    this._destinoGota = null;
    this.versao += 1;
  }

  /**
   * T6: o chão da célula MUDOU com o jogo rodando (cratera/aterro). A água que
   * já está ali e nas vizinhas volta a escorrer: a célula e as quatro vizinhas
   * entram no conjunto ativo. Célula fixa (rio/mar) não muda de chão.
   */
  alterarChao(c: Vec2i, altura: number): void {
    if (!this.dentro(c) || !Number.isFinite(altura)) return;
    const i = this.indice(c);
    if (this.rios.has(i)) return;
    if (this.chao[i] === Math.fround(altura)) return;
    this.chao[i] = altura;
    this._destinoGota = null;
    this.marcar(i);
    for (let k = 0; k < 4; k++) this.marcar(this._viz[i * 4 + k]);
    this.versao += 1;
  }

  /**
   * Profundidade instantânea (testes/ferramentas). Não vale em célula de rio,
   * que mantém o nível fixo; devolve se aplicou.
   */
  definirAgua(c: Vec2i, profundidade: number): boolean {
    if (!this.dentro(c)) return false;
    const i = this.indice(c);
    if (this.rios.has(i)) return false;
    this.agua[i] = Math.max(0.0, profundidade);
    this.marcar(i);
    this.versao += 1;
    return true;
  }

  /**
   * Despejo instantâneo: `volume` distribuído nas células de TERRA dentro de
   * `raioCelulas`, com peso linear (1 no centro, 0 na borda). Células fixas de
   * rio são ignoradas (a água da bola não é depositada no rio). Marca as células
   * como ativas e devolve o volume aplicado (0 se não havia terra no raio).
   */
  adicionarAgua(c: Vec2i, volume: number, raioCelulas: number): number {
    if (!this.dentro(c) || volume <= 0.0 || raioCelulas <= 0.0) return 0.0;
    const raio = raioCelulas;
    const x0 = Math.max(0, c.x - Math.ceil(raio));
    const x1 = Math.min(this.largura - 1, c.x + Math.ceil(raio));
    const y0 = Math.max(0, c.y - Math.ceil(raio));
    const y1 = Math.min(this.altura - 1, c.y + Math.ceil(raio));
    let soma = 0.0;
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const d = distance({ x, y }, c);
        if (d >= raio) continue;
        const i = y * this.largura + x;
        if (this.rios.has(i)) continue;
        soma += 1.0 - d / raio;
      }
    }
    if (soma <= 0.0) return 0.0;
    const fator = volume / soma;
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const d = distance({ x, y }, c);
        if (d >= raio) continue;
        const i = y * this.largura + x;
        if (this.rios.has(i)) continue;
        this.agua[i] = this.agua[i] + (1.0 - d / raio) * fator;
        this.marcar(i);
      }
    }
    this.versao += 1;
    return volume;
  }

  /**
   * Fonte contínua (unidades/s); `0` (ou menos) remove. Fonte em célula de rio é
   * ignorada: o rio levaria a água embora de qualquer jeito.
   */
  fonte(c: Vec2i, vazao: number): void {
    if (!this.dentro(c)) return;
    const i = this.indice(c);
    if (this.rios.has(i)) return;
    if (vazao <= 0.0) {
      if (this.fontes.delete(i)) this.versao += 1;
      return;
    }
    this.fontes.set(i, vazao);
    this.marcar(i);
    this.versao += 1;
  }

  /**
   * Célula fixa de rio: profundidade constante, umidade 1 e fluxo prescrito
   * (`dir` unitária × `velocidade`). Recebe água e a leva embora (sorvedouro);
   * não entra no conjunto ativo. `profundidade` é limitada a >= 0.
   */
  rio(c: Vec2i, profundidade: number, dir: Vec2 = { x: 0, y: 0 }, velocidade = 0.0, enche = false): void {
    if (!this.dentro(c)) return;
    const i = this.indice(c);
    // A7e: `enche` = rio/lago que sobe na cheia (o mar fica no nível dele).
    const base = Math.max(0.0, profundidade);
    this._rioBase.set(i, base);
    if (enche) this.rioDeCheia.add(i);
    else this.rioDeCheia.delete(i);
    this.rios.set(i, enche ? base + this._sobeCheia : base);
    this._destinoGota = null;
    this._terra = -1;
    this.agua[i] = this.rios.get(i) as number;
    this.umidade[i] = 1.0;
    if (length(dir) > MIN_DIR) {
      this.fluxo[i] = mul(normalized(dir), Math.max(0.0, velocidade));
    } else {
      this.fluxo[i] = { x: 0, y: 0 };
    }
    this._ativos.delete(i);
    this.versao += 1;
  }

  /**
   * RIO INTERATIVO: a célula fixa volta a ser água comum, com a profundidade
   * que tinha, e entra no conjunto ativo (ela e as vizinhas). Devolve se soltou.
   */
  soltar(c: Vec2i): boolean {
    if (!this.dentro(c)) return false;
    const i = this.indice(c);
    if (!this.rios.has(i)) return false;
    this.rios.delete(i);
    this.rioDeCheia.delete(i);
    this._rioBase.delete(i);
    this._destinoGota = null;
    this._terra = -1;
    this.alimentadores.delete(i);
    for (let k = 0; k < 4; k++) this.canos[i * 4 + k] = 0.0;
    this.marcar(i);
    for (let k = 0; k < 4; k++) this.marcar(this._viz[i * 4 + k]);
    this.versao += 1;
    return true;
  }

  /** Torna a célula FIXA uma fronteira que também alimenta (ver `soltar`). */
  alimentar(c: Vec2i): void {
    if (!this.dentro(c)) return;
    const i = this.indice(c);
    if (this.rios.has(i)) this.alimentadores.add(i);
  }

  /**
   * Fronteiras do trecho solto: nível constante, empurram água para as
   * vizinhas comuns mais baixas (canos com embalo, como as células ativas,
   * limitados à profundidade da célula por subpasso). Não perdem água.
   */
  private alimentarVizinhas(dt: number): boolean {
    const cheia = this._sobeCheia > 0 && this.rioDeCheia.size > 0;
    if (this.alimentadores.size === 0 && !cheia) return false;
    const guarda = Math.pow(ATRITO, dt);
    let mexeu = false;
    for (const i of this.alimentadores) if (this.empurrar(i, dt, guarda)) mexeu = true;
    // A7e: na cheia o rio/lago acima do normal transborda para a margem mais baixa.
    if (cheia) {
      for (const i of this.rioDeCheia) {
        if (!this.alimentadores.has(i) && this.empurrar(i, dt, guarda)) mexeu = true;
      }
    }
    return mexeu;
  }

  /**
   * A7e: sobe (ou baixa) o nível dos rios/lagos da cheia para `sobe` unidades
   * acima do normal. Ao baixar, a água que passou da margem volta para o rio
   * pelo passo normal (ele sorve o que fica acima do nível dele).
   */
  aplicarCheia(sobe: number): void {
    const s = Number.isFinite(sobe) ? Math.max(0, sobe) : 0;
    if (s === this._sobeCheia) return;
    this._sobeCheia = s;
    for (const i of this.rioDeCheia) {
      const p = (this._rioBase.get(i) ?? 0) + s;
      this.rios.set(i, p);
      this.agua[i] = p;
      if (s === 0 && !this.alimentadores.has(i)) for (let k = 0; k < 4; k++) this.canos[i * 4 + k] = 0.0;
    }
    this.versao += 1;
  }

  /** A7e: quanto o nível dos rios/lagos está acima do normal (unidades). */
  get sobeCheia(): number {
    return this._sobeCheia;
  }

  /** Uma célula fixa empurra água para as vizinhas comuns mais baixas. */
  private empurrar(i: number, dt: number, guarda: number): boolean {
    let mexeu = false;
    const base = i * 4;
    const s = this.chao[i] + this.agua[i];
    let soma = 0.0;
    for (let k = 0; k < 4; k++) {
      const viz = this._viz[base + k];
      let f = 0.0;
      if (viz >= 0 && !this.rios.has(viz)) {
        f = this.canos[base + k] * guarda + dt * GRAVIDADE * (s - this.fundo(viz) - this.agua[viz]);
        if (f < 0.0) f = 0.0;
      }
      this.canos[base + k] = f;
      soma += f;
    }
    if (soma <= 0.0) return false;
    const escala = this.agua[i] / (soma * dt);
    for (let k = 0; k < 4; k++) {
      if (escala < 1.0) this.canos[base + k] *= escala;
      const f = this.canos[base + k];
      if (f <= 0.0) continue;
      const viz = this._viz[base + k];
      this.agua[viz] = this.agua[viz] + f * dt;
      this.marcar(viz);
      mexeu = true;
    }
    return mexeu;
  }

  /**
   * Terra mantida úmida (margem): piso permanente de `umidade`, que o `passo`
   * não seca. Sem `valor` (ou negativo) usa `campo.margem_umidade` do cfg —
   * 0,55 na reserva; é limitado a 0..1 e chamadas repetidas guardam o MAIOR piso.
   * `campo.margem_raio` é a meia-faixa que o MAPA usa para escolher as células:
   * a Fase A não espalha margem sozinha.
   */
  margem(c: Vec2i, valor = -1.0): void {
    if (!this.dentro(c)) return;
    const i = this.indice(c);
    if (this.rios.has(i)) return;
    let v = valor < 0.0 || !Number.isFinite(valor) ? this._margemUmidade : valor;
    v = clamp(v, 0.0, 1.0);
    if (v > (this._margens.get(i) ?? 0.0)) this._margens.set(i, v);
    if (v > this.umidade[i]) {
      this.umidade[i] = v;
      this.versao += 1;
    }
  }

  /**
   * CONTINUIDADE NA TROCA DE JANELA (B1, decisão do operador 2026-12-02): a
   * água, a umidade, o fluxo, os canos e as fontes da janela ANTERIOR passam
   * para esta onde as duas se sobrepõem; a célula `(x, y)` daqui é a
   * `(x + dx, y + dz)` da anterior (`dx`/`dz` = origem nova − origem antiga,
   * em células). O chão, os vizinhos, as margens e as células fixas de rio/mar
   * são desta janela e não mudam. O conjunto ativo é remapeado NA MESMA ORDEM
   * (a soma em ponto flutuante do próximo passo depende dela). O que ficou
   * fora da janela nova se perde. Devolve as células copiadas.
   */
  copiarSobreposicaoDe(anterior: Agua, dx: number, dz: number, rapida = false): number {
    if (rapida) return this.copiarSobreposicaoRapidaDe(anterior, dx, dz);
    if (anterior === this || !Number.isInteger(dx) || !Number.isInteger(dz)) return 0;
    const destino = (iAnt: number): number => {
      const x = (iAnt % anterior.largura) - dx;
      const y = Math.floor(iAnt / anterior.largura) - dz;
      if (x < 0 || y < 0 || x >= this.largura || y >= this.altura) return -1;
      const i = y * this.largura + x;
      // Rio/mar fixo de qualquer lado: fica a regra estática desta janela.
      return this.rios.has(i) || anterior.rios.has(iAnt) ? -1 : i;
    };
    let n = 0;
    for (let iAnt = 0; iAnt < anterior.agua.length; iAnt++) {
      const i = destino(iAnt);
      if (i < 0) continue;
      this.agua[i] = anterior.agua[iAnt];
      this.umidade[i] = anterior.umidade[iAnt];
      const f = anterior.fluxo[iAnt];
      this.fluxo[i] = { x: f.x, y: f.y };
      for (let k = 0; k < 4; k++) this.canos[i * 4 + k] = anterior.canos[iAnt * 4 + k];
      n++;
    }
    for (const [iAnt, vazao] of anterior.fontes) {
      const i = destino(iAnt);
      if (i >= 0) this.fontes.set(i, vazao);
    }
    const ativar = (lista: number[], alvo: number[]): void => {
      for (const iAnt of lista) {
        const i = destino(iAnt);
        if (i < 0 || this._ativos.has(i)) continue;
        this._ativos.set(i, true);
        alvo.push(i);
      }
    };
    ativar(anterior._lista, this._lista);
    ativar(anterior._novos, this._novos);
    // A7d: o encharque é regional (vale para a janela nova inteira); a chuva
    // guardada atravessa na proporção da água de terra que atravessou.
    this.encharque = anterior.encharque;
    // A7e: a cheia também (os rios/lagos daqui chegam no mesmo nível).
    this.cheia = anterior.cheia;
    this.aplicarCheia(anterior.sobeCheia);
    const aguaAntes = anterior.retido > 0 ? anterior.aguaNaTerra() : 0;
    this.retido = aguaAntes > 0 ? anterior.retido * Math.min(1, this.aguaNaTerra() / aguaAntes) : 0;
    if (n > 0) this.versao += 1;
    return n;
  }

  /**
   * L4 (`OTIM.herancaRapida`): o mesmo `copiarSobreposicaoDe`, por linha da
   * sobreposição, sem fecho nem `Map.has` por célula (a máscara do rio/mar
   * fixo dos dois lados, `bloqueioDaTroca`) e sem `{x,y}` novo: cada célula
   * tem o SEU objeto de fluxo (construtor, `rio` e o passo sempre põem um
   * novo; nenhum é compartilhado), então os valores são escritos nele. O
   * conjunto ativo é remapeado na mesma ordem (a lista da anterior).
   */
  private copiarSobreposicaoRapidaDe(anterior: Agua, dx: number, dz: number): number {
    if (anterior === this || !Number.isInteger(dx) || !Number.isInteger(dz)) return 0;
    const bloq = this.bloqueioDaTroca(anterior, dx, dz);
    const L = this.largura, La = anterior.largura;
    const x0 = Math.max(0, -dx), x1 = Math.min(L, La - dx);
    const y0 = Math.max(0, -dz), y1 = Math.min(this.altura, anterior.altura - dz);
    const { agua, umidade, canos, fluxo } = this;
    let n = 0;
    for (let y = y0; y < y1; y++) {
      const base = y * L;
      const baseAnt = (y + dz) * La + dx;
      for (let x = x0; x < x1; x++) {
        const i = base + x;
        if (bloq[i]) continue;
        const iAnt = baseAnt + x;
        agua[i] = anterior.agua[iAnt];
        umidade[i] = anterior.umidade[iAnt];
        const f = anterior.fluxo[iAnt];
        const d = fluxo[i];
        d.x = f.x;
        d.y = f.y;
        const c = i * 4, cAnt = iAnt * 4;
        canos[c] = anterior.canos[cAnt];
        canos[c + 1] = anterior.canos[cAnt + 1];
        canos[c + 2] = anterior.canos[cAnt + 2];
        canos[c + 3] = anterior.canos[cAnt + 3];
        n++;
      }
    }
    for (const [iAnt, vazao] of anterior.fontes) {
      const i = this.destinoNaTroca(iAnt, anterior, dx, dz, bloq);
      if (i >= 0) this.fontes.set(i, vazao);
    }
    for (const lista of [anterior._lista, anterior._novos]) {
      const alvo = lista === anterior._lista ? this._lista : this._novos;
      for (const iAnt of lista) {
        const i = this.destinoNaTroca(iAnt, anterior, dx, dz, bloq);
        if (i < 0 || this._ativos.has(i)) continue;
        this._ativos.set(i, true);
        alvo.push(i);
      }
    }
    this.encharque = anterior.encharque;
    this.cheia = anterior.cheia;
    this.aplicarCheia(anterior.sobeCheia);
    const aguaAntes = anterior.retido > 0 ? anterior.aguaNaTerra() : 0;
    this.retido = aguaAntes > 0 ? anterior.retido * Math.min(1, this.aguaNaTerra() / aguaAntes) : 0;
    if (n > 0) this.versao += 1;
    return n;
  }

  /**
   * L4: 1 nas células daqui que ficam com a regra desta janela na troca — rio
   * ou mar fixo daqui, ou o de lá (o `destino` de `copiarSobreposicaoDe`).
   */
  private bloqueioDaTroca(anterior: Agua, dx: number, dz: number): Uint8Array {
    const m = new Uint8Array(this.agua.length);
    for (const i of this.rios.keys()) m[i] = 1;
    const La = anterior.largura;
    for (const iAnt of anterior.rios.keys()) {
      const xa = iAnt % La;
      const x = xa - dx;
      const y = (iAnt - xa) / La - dz;
      if (x < 0 || y < 0 || x >= this.largura || y >= this.altura) continue;
      m[y * this.largura + x] = 1;
    }
    return m;
  }

  /** L4: a célula daqui da `iAnt` da anterior (−1 fora ou bloqueada). */
  private destinoNaTroca(iAnt: number, anterior: Agua, dx: number, dz: number, bloq: Uint8Array): number {
    const xa = iAnt % anterior.largura;
    const x = xa - dx;
    const y = (iAnt - xa) / anterior.largura - dz;
    if (x < 0 || y < 0 || x >= this.largura || y >= this.altura) return -1;
    const i = y * this.largura + x;
    return bloq[i] ? -1 : i;
  }

  /**
   * A7c: chuva em toda a grade. A gota que cai nas células de índice
   * `i ≡ fase (mod ciclo)` ESCORRE na hora pela superfície (chão + água) para
   * a vizinha mais baixa, até `PASSOS_GOTA` células, e assenta na primeira
   * depressão (nenhuma vizinha mais baixa). Assim a chuva enche as bacias e as
   * encostas não viram lençol: o chão delas escurece pelo splat (umidade), não
   * pela lâmina. A película abaixo de `ESCOA_MIN` não escorre no passo, então
   * sem isto a chuva da janela inteira deixava 3 cm de água em todo plano e
   * em toda encosta (e a malha das poças com dezenas de milhares de
   * triângulos). Gota que chega ao rio/mar é sorvida. No plano exato a gota
   * fica onde caiu. Devolve o volume entregue à terra. Determinístico: a ordem
   * das células e o desempate (+x, −x, +z, −z) são fixos.
   */
  chuvaEmFaixa(
    fase: number, ciclo: number, profundidade: number,
    escoa = 1, fatorBolsao = 0, teto = Infinity,
  ): number {
    if (!(profundidade > 0) || !Number.isInteger(fase) || !Number.isInteger(ciclo) || ciclo < 1) return 0;
    const destino = this.destinosDaGota();
    // A7d: abaixo do `teto` de água de chuva guardada na janela, a gota enche
    // a microdepressão; o que não cabe corre a fração `escoa` (o resto o solo
    // absorve). Acima do teto a chuva só molha (o splat), sem juntar mais.
    if (!(this.retido < teto)) return 0;
    const fracao = clamp(escoa, 0, 1);
    const bolsao = fatorBolsao > 0 ? this.bolsao : null;
    const vizBolsao = bolsao ? this.bolsaoMaisPerto(bolsao) : null;
    let volume = 0;
    const chegada = this.chegadaVazia();
    for (let i = fase; i < this.agua.length; i += ciclo) {
      // A7d: a microdepressão segura a chuva que cai nela e nas vizinhas até a
      // borda (poça rasa isolada: não transborda nem se junta às outras).
      let resto = profundidade;
      const b = vizBolsao ? vizBolsao[i] : -1;
      if (b >= 0 && bolsao) {
        const cabe = Math.min(resto, bolsao[b] * fatorBolsao - this.agua[b]);
        if (cabe > 0) {
          this.agua[b] = this.agua[b] + cabe;
          this.marcar(b);
          volume += cabe;
          resto -= cabe;
        }
      }
      const corre = resto * fracao;
      if (!(corre > 0)) continue;
      const j = destino[i];
      if (j < 0) continue;
      this.somarChegada(chegada, j, corre);
    }
    // B1: a gota de toda a bacia chega junta à depressão; ela enche pelo nível.
    volume += this.despejarChegada(chegada);
    if (volume > 0) {
      this.retido += volume;
      this.versao += 1;
    }
    return volume;
  }

  /**
   * A7d: para cada célula, a microdepressão que recolhe a chuva dela — ela
   * mesma ou a vizinha (4) de maior capacidade; `-1`: nenhuma. Guardado
   * enquanto o campo de `bolsao` for o mesmo.
   */
  private bolsaoMaisPerto(bolsao: Float32Array): Int32Array {
    if (this._vizBolsao && this._vizBolsaoDe === bolsao) return this._vizBolsao;
    const n = this.agua.length;
    const v = new Int32Array(n).fill(-1);
    for (let i = 0; i < n; i++) {
      if (this.rios.has(i)) continue;
      let melhor = bolsao[i] > 0 ? i : -1;
      let cap = bolsao[i];
      for (let k = 0; k < 4; k++) {
        const j = this._viz[i * 4 + k];
        if (j >= 0 && !this.rios.has(j) && bolsao[j] > cap) {
          cap = bolsao[j];
          melhor = j;
        }
      }
      v[i] = melhor;
    }
    this._vizBolsao = v;
    this._vizBolsaoDe = bolsao;
    return v;
  }

  /** A7d: células de terra da janela (não rio/mar). */
  celulasTerra(): number {
    if (this._terra < 0) this._terra = this.agua.length - this.rios.size;
    return this._terra;
  }

  /** A7d: água sobre a terra (fora do rio/mar fixo), nas células ativas. */
  aguaNaTerra(): number {
    let s = 0;
    for (const i of this._lista) if (!this.rios.has(i)) s += this.agua[i];
    for (const i of this._novos) if (!this.rios.has(i)) s += this.agua[i];
    return s;
  }

  /**
   * Onde assenta a gota que cai em cada célula (`-1`: sorvida pelo rio/mar ou
   * saiu pela borda da janela). Segue o maior declive do CHÃO (vizinha mais
   * baixa por mais de `DESNIVEL_GOTA`; desempate +x, −x, +z, −z) por até
   * `PASSOS_GOTA` células. Só o relevo: a bacia que encheu transborda pelo
   * passo normal (água ≥ `ESCOA_MIN` escorre). Guardado até o chão ou os rios
   * mudarem — a chuva custa uma soma por célula.
   */
  private destinosDaGota(rio?: Uint8Array): Int32Array {
    if (this._destinoGota) return this._destinoGota;
    if (rio) return (this._destinoGota = this.destinosDaGotaRapido(rio));
    const n = this.agua.length;
    const d = new Int32Array(n);
    const borda = (i: number): boolean => {
      const x = i % this.largura, y = (i - x) / this.largura;
      return x === 0 || y === 0 || x === this.largura - 1 || y === this.altura - 1;
    };
    for (let i = 0; i < n; i++) {
      let j = i;
      for (let passo = 0; passo < PASSOS_GOTA && !this.rios.has(j); passo++) {
        let menor = this.chao[j] - DESNIVEL_GOTA;
        let prox = -1;
        const base = j * 4;
        for (let k = 0; k < 4; k++) {
          const v = this._viz[base + k];
          if (v >= 0 && this.chao[v] < menor) {
            menor = this.chao[v];
            prox = v;
          }
        }
        if (prox < 0) break;
        j = prox;
      }
      // Assentou na borda tendo descido: a água seguiria para fora da janela.
      d[i] = this.rios.has(j) || (j !== i && borda(j)) ? -1 : j;
    }
    this._destinoGota = d;
    return d;
  }

  /** L4: o mesmo `destinosDaGota`, com a máscara `rio` dos rios no lugar do `Map.has`. */
  private destinosDaGotaRapido(rio: Uint8Array): Int32Array {
    const n = this.agua.length;
    const d = new Int32Array(n);
    const L = this.largura, A = this.altura;
    const chao = this.chao, viz = this._viz;
    for (let i = 0; i < n; i++) {
      let j = i;
      for (let passo = 0; passo < PASSOS_GOTA && !rio[j]; passo++) {
        let menor = chao[j] - DESNIVEL_GOTA;
        let prox = -1;
        const base = j * 4;
        for (let k = 0; k < 4; k++) {
          const v = viz[base + k];
          if (v >= 0 && chao[v] < menor) {
            menor = chao[v];
            prox = v;
          }
        }
        if (prox < 0) break;
        j = prox;
      }
      let fora = rio[j] === 1;
      if (!fora && j !== i) {
        const x = j % L, y = (j - x) / L;
        fora = x === 0 || y === 0 || x === L - 1 || y === A - 1;
      }
      d[i] = fora ? -1 : j;
    }
    return d;
  }

  /**
   * A7c: a película típica da chuva nesta janela — MEDIANA, nas células de
   * terra sem margem, da água limitada a `ESCOA_MIN` (a lâmina que fica parada
   * no plano) e da umidade. Mediana, não média: uma poça isolada (tiro, bola,
   * cratera) não molha a faixa nova; a chuva, que molha a janela toda, sim.
   */
  filmeTipico(): { agua: number; umidade: number } {
    const a: number[] = [];
    const u: number[] = [];
    for (let i = 0; i < this.agua.length; i++) {
      if (this.rios.has(i) || this._margens.has(i)) continue;
      a.push(Math.min(this.agua[i], ESCOA_MIN));
      u.push(this.umidade[i]);
    }
    if (!a.length) return { agua: 0, umidade: 0 };
    const mediana = (v: number[]): number => {
      v.sort((p, q) => p - q);
      const m = v.length >> 1;
      return v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2;
    };
    return { agua: mediana(a), umidade: mediana(u) };
  }

  /**
   * A7c (operador: "deve chover na região toda"): na troca de janela, as
   * células daqui que NÃO existiam na anterior (a faixa nova; mesma conta de
   * `copiarSobreposicaoDe`) recebem a película típica da anterior, em vez de
   * nascer secas no meio da chuva. Rio/mar fixo fica como está. A água entra
   * no conjunto ativo depois das copiadas (ordem determinística) e escorre
   * para as bacias pelo passo normal. Devolve as células preenchidas.
   */
  preencherFaixaNova(anterior: Agua, dx: number, dz: number, rapida = false): number {
    if (rapida) return this.preencherFaixaNovaRapida(anterior, dx, dz);
    if (anterior === this || !Number.isInteger(dx) || !Number.isInteger(dz)) return 0;
    const filme = anterior.filmeTipico();
    const agua = filme.agua >= SECO ? filme.agua : 0;
    const umidade = clamp(filme.umidade, 0, 1);
    // A7d (operador: "não alaga por causa do personagem estar ali"): a faixa
    // nova chega com as poças rasas tão cheias quanto as da anterior e com a
    // chuva guardada por célula de lá, escorrida até as depressões daqui.
    // Só com chuva (encharque): a poça da bola ou da cratera não enche nada.
    const bolsoes = anterior.encharque > 0 ? anterior.bolsoesCheios() : { fracao: 0, agua: 0 };
    // A película já é parte da chuva guardada: entra só o que passa dela.
    const porCelula = Math.max(0, (anterior.retido - bolsoes.agua) / Math.max(1, anterior.celulasTerra()) - agua);
    if (agua <= 0 && umidade <= 0 && bolsoes.fracao <= 0 && porCelula <= 0) return 0;
    const destino = porCelula > 0 ? this.destinosDaGota() : null;
    const chegada = this.chegadaVazia();
    let n = 0;
    let somado = 0;
    for (let y = 0; y < this.altura; y++) {
      const yAnt = y + dz;
      const linhaFora = yAnt < 0 || yAnt >= anterior.altura;
      for (let x = 0; x < this.largura; x++) {
        const xAnt = x + dx;
        if (!linhaFora && xAnt >= 0 && xAnt < anterior.largura) continue;
        const i = y * this.largura + x;
        if (this.rios.has(i)) continue;
        if (agua > this.agua[i]) {
          somado += agua - this.agua[i];
          this.agua[i] = agua;
        }
        const cheio = this.bolsao ? this.bolsao[i] * bolsoes.fracao : 0;
        if (cheio > this.agua[i]) {
          somado += cheio - this.agua[i];
          this.agua[i] = cheio;
        }
        if (umidade > this.umidade[i]) this.umidade[i] = umidade;
        if (this.agua[i] > 0 || this.umidade[i] > 0) this.marcar(i);
        n++;
        const j = destino ? destino[i] : -1;
        if (j >= 0) {
          this.somarChegada(chegada, j, porCelula);
        }
      }
    }
    // B1: a chuva guardada da faixa inteira enche as bacias pelo nível.
    somado += this.despejarChegada(chegada);
    this.retido += somado;
    if (n > 0) this.versao += 1;
    return n;
  }

  /**
   * L4 (`OTIM.herancaRapida`): o mesmo `preencherFaixaNova`. Visita só a
   * faixa nova, linha a linha na MESMA ordem (j crescente, i crescente: a
   * ordem em que as células entram no conjunto ativo e chegam às bacias), com
   * a máscara do rio/mar no lugar do `Map.has`, a película típica por
   * ordenação numérica e a chegada por depressão em arrays (mesma soma, mesma
   * ordem de despejo: a da primeira chegada).
   */
  private preencherFaixaNovaRapida(anterior: Agua, dx: number, dz: number): number {
    if (anterior === this || !Number.isInteger(dx) || !Number.isInteger(dz)) return 0;
    const filme = anterior.filmeTipicoRapido();
    const agua = filme.agua >= SECO ? filme.agua : 0;
    const umidade = clamp(filme.umidade, 0, 1);
    const bolsoes = anterior.encharque > 0 ? anterior.bolsoesCheios() : { fracao: 0, agua: 0 };
    const porCelula = Math.max(0, (anterior.retido - bolsoes.agua) / Math.max(1, anterior.celulasTerra()) - agua);
    if (agua <= 0 && umidade <= 0 && bolsoes.fracao <= 0 && porCelula <= 0) return 0;
    const N = this.agua.length;
    const rio = this.mascaraRios();
    const destino = porCelula > 0 ? this.destinosDaGota(rio) : null;
    const volume = destino ? new Float64Array(N) : null;
    const chegou = destino ? new Uint8Array(N) : null;
    const ordem: number[] = [];
    const L = this.largura;
    const c0 = Math.min(L, Math.max(0, -dx));
    const c1 = Math.max(c0, Math.min(L, anterior.largura - dx));
    const bolsao = this.bolsao;
    const fracao = bolsoes.fracao;
    let n = 0;
    let somado = 0;
    for (let y = 0; y < this.altura; y++) {
      const yAnt = y + dz;
      const base = y * L;
      const inteira = yAnt < 0 || yAnt >= anterior.altura;
      // Dois trechos por linha: [0, c0) e [c1, L), ou a linha inteira.
      for (let trecho = 0; trecho < 2; trecho++) {
        const xa = trecho === 0 ? 0 : inteira ? L : c1;
        const xb = trecho === 0 ? (inteira ? L : c0) : L;
        for (let i = base + xa; i < base + xb; i++) {
          if (rio[i]) continue;
          if (agua > this.agua[i]) {
            somado += agua - this.agua[i];
            this.agua[i] = agua;
          }
          const cheio = bolsao ? bolsao[i] * fracao : 0;
          if (cheio > this.agua[i]) {
            somado += cheio - this.agua[i];
            this.agua[i] = cheio;
          }
          if (umidade > this.umidade[i]) this.umidade[i] = umidade;
          if ((this.agua[i] > 0 || this.umidade[i] > 0) && !this._ativos.has(i)) {
            this._ativos.set(i, true);
            this._novos.push(i);
          }
          n++;
          const j = destino ? destino[i] : -1;
          if (j >= 0) {
            if (!chegou![j]) {
              chegou![j] = 1;
              ordem.push(j);
            }
            volume![j] = volume![j] + porCelula;
          }
        }
      }
    }
    // B1: a chuva guardada da faixa inteira enche as bacias pelo nível.
    // (Somado à parte, como em `despejarChegada`: a mesma soma em ponto flutuante.)
    let ficou = 0;
    for (const j of ordem) ficou += this.encherBacia(j, volume![j]);
    somado += ficou;
    this.retido += somado;
    if (n > 0) this.versao += 1;
    return n;
  }

  /** L4: 1 nas células de rio/mar fixo. */
  private mascaraRios(): Uint8Array {
    const m = new Uint8Array(this.agua.length);
    for (const i of this.rios.keys()) m[i] = 1;
    return m;
  }

  /**
   * L4: o mesmo `filmeTipico`, sem `Map.has` por célula e com a mediana por
   * seleção (`medianaPorSelecao`: os mesmos valores do meio da ordenação;
   * só −0 e +0, iguais para a conta, podem trocar de lugar).
   */
  private filmeTipicoRapido(): { agua: number; umidade: number } {
    const N = this.agua.length;
    const fora = this.mascaraRios();
    for (const i of this._margens.keys()) fora[i] = 1;
    const a = new Float64Array(N);
    const u = new Float64Array(N);
    let m = 0;
    for (let i = 0; i < N; i++) {
      if (fora[i]) continue;
      a[m] = Math.min(this.agua[i], ESCOA_MIN);
      u[m] = this.umidade[i];
      m++;
    }
    if (!m) return { agua: 0, umidade: 0 };
    return { agua: medianaPorSelecao(a, m), umidade: medianaPorSelecao(u, m) };
  }

  /**
   * A7d: quanto as poças rasas estão cheias — `fracao` = água ÷ capacidade
   * somadas nas microdepressões; `agua` = a água que elas guardam.
   */
  bolsoesCheios(): { fracao: number; agua: number } {
    if (!this.bolsao) return { fracao: 0, agua: 0 };
    let cap = 0, agua = 0;
    for (let i = 0; i < this.bolsao.length; i++) {
      const b = this.bolsao[i];
      if (!(b > 0) || this.rios.has(i)) continue;
      cap += b;
      agua += Math.min(this.agua[i], b);
    }
    return { fracao: cap > 0 ? agua / cap : 0, agua };
  }

  /** Células no conjunto ativo (iteradas pelo passo), na ordem de iteração. */
  ativos(): number[] {
    return [...this._lista, ...this._novos];
  }

  /** Soma de toda a água do campo (profundidades × células, rio incluído). */
  total(): number {
    let s = 0.0;
    for (let i = 0; i < this.agua.length; i++) s += this.agua[i];
    return s;
  }

  /** Leitura do campo numa célula (o desenho usa). Fora da grade devolve zeros. */
  campo(c: Vec2i): CampoAgua {
    if (!this.dentro(c)) return { agua: 0.0, umidade: 0.0, fluxo: { x: 0, y: 0 } };
    const i = this.indice(c);
    // cópia do fluxo: no GDScript o Vector2 volta por valor
    return { agua: this.agua[i], umidade: this.umidade[i], fluxo: { x: this.fluxo[i].x, y: this.fluxo[i].y } };
  }

  /**
   * Um passo de `dt` segundos (dividido em subpassos de até `subpasso_max`).
   * `dt` não finito ou <= 0 é ignorado.
   */
  passo(dt: number): void {
    if (dt <= 0.0 || !Number.isFinite(dt)) return;
    const n = Math.max(1, Math.ceil(dt / this._subpassoMax));
    const sub = dt / n;
    const antes = this.retido > 0 ? this.aguaNaTerra() : 0;
    let mudou = false;
    for (let i = 0; i < n; i++) {
      if (this.subpasso(sub)) mudou = true;
    }
    if (mudou) this.versao += 1;
    // A7d: a chuva guardada perde na proporção do que a terra perdeu
    // (evaporação, rio); água que entrou por fonte/trecho solto não conta.
    if (this.retido > 0) {
      const depois = this.aguaNaTerra();
      const fator = antes > 0 ? Math.min(1, depois / antes) : 0;
      this.retido = Math.min(this.retido * fator, depois);
      if (this.retido < 1e-6) this.retido = 0;
    }
  }

  /**
   * Número da configuração com reserva (porte de `Agua._num`): valor de tipo
   * errado, NaN ou infinito não contamina o campo.
   */
  static num(d: Cfg, chave: string, reserva: number): number {
    return num(d, chave, reserva);
  }

  /** Número avulso com a mesma reserva (porte de `Agua._num_valor`). */
  static numValor(v: unknown, reserva: number): number {
    return numValor(v, reserva);
  }

  // --- simulação ------------------------------------------------------------

  /** Um subpasso. Devolve se mexeu no campo (para `versao`). */
  private subpasso(dt: number): boolean {
    // 1) fontes: entram antes dos fluxos (a água nova já pode escorrer).
    for (const [i, vazao] of this.fontes) {
      this.agua[i] = this.agua[i] + vazao * dt;
      this.marcar(i);
    }
    const alimentou = this.alimentarVizinhas(dt);
    this.juntar();
    if (this._lista.length === 0) return this.fontes.size > 0 || alimentou;
    // 2) fluxos de saída das células ativas (embalo + gravidade, limitados à
    //    água disponível). O rio e a terra seca não são iterados.
    const guarda = Math.pow(ATRITO, dt);
    for (const i of this._lista) {
      if (this.rios.has(i)) continue;
      const base = i * 4;
      // A7d: a microdepressão segura a água até a própria borda (`bolsao`):
      // só o que passa dela escorre (a poça cheia não esvazia de uma vez).
      const livre = this.bolsao !== null ? this.agua[i] - this.bolsao[i] : this.agua[i];
      if (this.agua[i] < ESCOA_MIN || livre <= 1e-5) {
        // lâmina fina: não escorre (o cano é zerado e a célula segura a água)
        for (let k = 0; k < 4; k++) this.canos[base + k] = 0.0;
        continue;
      }
      // B1: a superfície conta do fundo da microdepressão (`fundo`): a poça
      // rasa cheia fica no nível do chão e só o que passa da borda empurra.
      const s = this.fundo(i) + this.agua[i];
      const g = GRAVIDADE * fatorEscoa(this.agua[i]);
      let soma = 0.0;
      for (let k = 0; k < 4; k++) {
        const viz = this._viz[base + k];
        let f = 0.0;
        if (viz >= 0) {
          f =
            this.canos[base + k] * guarda +
            dt * g * (s - this.fundo(viz) - this.agua[viz]);
          if (f < 0.0) f = 0.0;
        }
        this.canos[base + k] = f;
        soma += f;
      }
      if (soma > 0.0) {
        const escala = livre / (soma * dt);
        if (escala < 1.0) {
          for (let k = 0; k < 4; k++) this.canos[base + k] *= escala;
        }
      }
    }
    // 3) volumes: aplica direto (saída descontada uma vez, entrada somada uma
    //    vez) — sem cópia do array inteiro. Água que entra no rio é sorvida.
    for (const i of this._lista) {
      if (this.rios.has(i)) continue;
      const base = i * 4;
      let sai = 0.0;
      const vetor: Vec2 = { x: 0, y: 0 };
      for (let k = 0; k < 4; k++) {
        const f = this.canos[base + k];
        if (f <= 0.0) continue;
        sai += f;
        vetor.x += VIZINHOS[k].x * f;
        vetor.y += VIZINHOS[k].y * f;
        const viz = this._viz[base + k];
        if (viz < 0) continue;
        if (this.rios.has(viz)) continue;
        this.agua[viz] = this.agua[viz] + f * dt;
        this.marcar(viz);
      }
      this.agua[i] = this.agua[i] - sai * dt;
      if (this.agua[i] < 0.0) this.agua[i] = 0.0;
      this.fluxo[i] = lerp(this.fluxo[i], vetor, clamp(SUAVE_FLUXO * dt, 0.0, 1.0));
    }
    // 4) as vizinhas que acabaram de receber água já secam/umedecem neste
    //    subpasso (o mesmo resultado do passo completo, sem esperar o próximo).
    this.juntar();
    // A7d: com o solo encharcado o ar está úmido e a água parada seca devagar
    // (a poça dura depois da chuva; a da tempestade não some em meio minuto).
    const umido = 1 - (1 - EVAPORA_ENCHARCADO) * clamp(this.encharque, 0, 1);
    for (const i of this._lista) {
      if (this.rios.has(i)) continue;
      let a = this.agua[i];
      if (a > 0.0 && this._evaporacao > 0.0) {
        // a água PARADA é a que seca à vista; correnteza quase não perde
        const parada = 1.0 - clamp(length(this.fluxo[i]) / CORRENTE, 0.0, 0.85);
        a = Math.max(0.0, a - this._evaporacao * parada * umido * dt);
        // a película fina some de vez (é evaporação: sem ela, conserva)
        if (a < SECO && !this.fontes.has(i)) a = 0.0;
      }
      this.agua[i] = a;
      const molhado = clamp(a / ENCHARCA, 0.0, 1.0);
      const seco = this.umidade[i] - SECA_UMIDADE * dt;
      const piso = this._margens.get(i) ?? 0.0;
      this.umidade[i] = Math.max(molhado, Math.max(seco, piso));
    }
    // 5) tira do conjunto ativo quem secou de vez (sem água, sem umidade acima
    //    do piso e sem fonte). O rio também sai, se alguém o tornou rio depois.
    for (let k = this._lista.length - 1; k >= 0; k--) {
      const i = this._lista[k];
      const piso = this._margens.get(i) ?? 0.0;
      const secou = this.agua[i] <= 0.0 && this.umidade[i] <= piso + 0.000001 && !this.fontes.has(i);
      if (this.rios.has(i) || secou) {
        this._lista.splice(k, 1);
        this._ativos.delete(i);
        this.fluxo[i] = { x: 0, y: 0 };
        const base = i * 4;
        for (let m = 0; m < 4; m++) this.canos[base + m] = 0.0;
      }
    }
    return true;
  }

  /**
   * B1: enche a bacia em volta de `j` com `volume` (unidades³) PELO NÍVEL: a
   * superfície sobe plana, tomando as células mais baixas ligadas a `j` em
   * ordem de altura (fundo + água), até `BACIA_MAX` células. No vertedouro
   * (vizinha mais baixa que o nível) o que passa desce e enche a bacia de lá,
   * até `DESCIDAS_BACIA` vezes, sem voltar a células já vistas; no limite o
   * resto sobe a região. Quando o nível chega a um rio/mar, o que passa é
   * sorvido (como a gota). Se o volume cabe em `j` sem passar mais de
   * `DESNIVEL_LAGO` da vizinha mais baixa, vai direto para ela (a película da
   * chuva no plano continua célula a célula). Determinístico (empate pelo índice). Devolve o
   * volume que ficou na terra.
   */
  encherBacia(j: number, volume: number): number {
    if (!(volume > 0) || !Number.isFinite(volume) || !(j >= 0 && j < this.agua.length) || this.rios.has(j)) return 0;
    const sup = (i: number): number => this.fundo(i) + this.agua[i];
    let menorViz = Infinity;
    for (let k = 0; k < 4; k++) {
      const v = this._viz[j * 4 + k];
      if (v >= 0) menorViz = Math.min(menorViz, sup(v));
    }
    if (sup(j) + volume <= menorViz + DESNIVEL_LAGO) {
      this.agua[j] = this.agua[j] + volume;
      this.marcar(j);
      return volume;
    }
    // Inundação por prioridade: fronteira num heap binário (superfície, índice).
    const hs: number[] = [];
    const hi: number[] = [];
    const menor = (a: number, b: number): boolean => hs[a] < hs[b] || (hs[a] === hs[b] && hi[a] < hi[b]);
    const trocar = (a: number, b: number): void => {
      const s = hs[a]; hs[a] = hs[b]; hs[b] = s;
      const t = hi[a]; hi[a] = hi[b]; hi[b] = t;
    };
    const empurrar = (s: number, i: number): void => {
      hs.push(s); hi.push(i);
      let c = hs.length - 1;
      while (c > 0) {
        const p = (c - 1) >> 1;
        if (!menor(c, p)) break;
        trocar(c, p);
        c = p;
      }
    };
    const tirar = (): void => {
      const ult = hs.length - 1;
      trocar(0, ult);
      hs.pop(); hi.pop();
      let c = 0;
      for (;;) {
        const l = 2 * c + 1, r = l + 1;
        let m = c;
        if (l < hs.length && menor(l, m)) m = l;
        if (r < hs.length && menor(r, m)) m = r;
        if (m === c) break;
        trocar(c, m);
        c = m;
      }
    };
    // Vistas em todas as descidas: a água que desceu não volta (sem ciclo).
    const visto = new Set<number>([j]);
    const vizinhosDe = (i: number): void => {
      for (let k = 0; k < 4; k++) {
        const v = this._viz[i * 4 + k];
        if (v < 0 || visto.has(v)) continue;
        visto.add(v);
        empurrar(sup(v), v);
      }
    };
    let resto = volume;
    let sorvido = 0;
    let inicio = j;
    for (let descidas = 0; ; descidas++) {
      // A fronteira da bacia de cima continua no heap: se a de baixo encher
      // até lá, ela segue subindo por ela (sem beco sem saída).
      const regiao = [inicio];
      vizinhosDe(inicio);
      let nivel = sup(inicio);
      let descer = -1;
      for (;;) {
        // Sem fronteira ou no tamanho máximo: o resto sobe a região toda.
        if (!hs.length || regiao.length >= BACIA_MAX) {
          nivel += resto / regiao.length;
          resto = 0;
          break;
        }
        const alvo = hs[0];
        const prox = hi[0];
        if (this.rios.has(prox)) {
          // O nível chegou ao rio/mar: o que passa dele é sorvido.
          const ate = regiao.length * Math.max(0, alvo - nivel);
          if (resto <= ate) nivel += resto / regiao.length;
          else {
            nivel = Math.max(nivel, alvo);
            sorvido = resto - ate;
          }
          resto = 0;
          break;
        }
        if (alvo < nivel - DESNIVEL_LAGO) {
          // Vizinha bem abaixo do nível: o vertedouro.
          if (descidas < DESCIDAS_BACIA) {
            descer = prox;
            tirar();
          } else {
            nivel += resto / regiao.length;
            resto = 0;
          }
          break;
        }
        if (alvo < nivel) {
          // Quase no nível (o mesmo lago, com a marola da simulação): entra na
          // região e sobe até o nível dela.
          const falta = nivel - alvo;
          if (resto <= falta) {
            // Não basta para trazê-la ao nível: fica nela (no máximo `DESNIVEL_LAGO`).
            this.agua[prox] = this.agua[prox] + resto;
            this.marcar(prox);
            resto = 0;
            break;
          }
          resto -= falta;
          tirar();
          regiao.push(prox);
          vizinhosDe(prox);
          continue;
        }
        const precisa = regiao.length * Math.max(0, alvo - nivel);
        if (resto <= precisa) {
          nivel += resto / regiao.length;
          resto = 0;
          break;
        }
        resto -= precisa;
        nivel = Math.max(nivel, alvo);
        tirar();
        regiao.push(prox);
        vizinhosDe(prox);
      }
      for (const i of regiao) {
        const a = nivel - this.fundo(i);
        if (a > this.agua[i]) this.agua[i] = a;
        this.marcar(i);
      }
      if (descer < 0) break;
      inicio = descer;
    }
    return volume - sorvido;
  }

  /**
   * B1: fundo da célula para a superfície da água: o chão menos a
   * microdepressão (`bolsao`, A7d). A poça rasa enche ABAIXO do chão e,
   * cheia, fica no nível dele — antes ela ficava até 6 cm acima das vizinhas,
   * um platô redondo de água que subia do nada e depois se espalhava.
   */
  fundo(i: number): number {
    return this.bolsao !== null ? this.chao[i] - this.bolsao[i] : this.chao[i];
  }

  /** B1: soma por depressão da água que chega neste passo (ordem de chegada). */
  private chegadaVazia(): Map<number, number> {
    return new Map<number, number>();
  }

  private somarChegada(chegada: Map<number, number>, j: number, volume: number): void {
    chegada.set(j, (chegada.get(j) ?? 0) + volume);
  }

  /** Devolve o volume que ficou na terra (o resto o rio/mar sorveu). */
  private despejarChegada(chegada: Map<number, number>): number {
    let ficou = 0;
    for (const [j, v] of chegada) ficou += this.encherBacia(j, v);
    return ficou;
  }

  /** Marca a célula como ativa (entra na lista no próximo ponto de junção). */
  private marcar(i: number): void {
    if (i < 0 || this.rios.has(i)) return;
    if (this._ativos.has(i)) return;
    this._ativos.set(i, true);
    this._novos.push(i);
  }

  /** Junta as células marcadas à lista de iteração, na ordem em que nasceram. */
  private juntar(): void {
    if (this._novos.length === 0) return;
    const pend = this._novos;
    this._novos = [];
    for (const i of pend) {
      if (this._ativos.has(i) && !this.rios.has(i)) this._lista.push(i);
    }
  }

  // --- configuração ---------------------------------------------------------

  /** Seção da configuração (sempre completa: veio do PADRAO mesclado). */
  private secao(nome: string): Cfg {
    const s = this._cfg[nome];
    const r = registro(s);
    if (r) return r;
    return registro(PADRAO[nome]) ?? {};
  }
}
