/**
 * FOGO DE GRADE — LÓGICA PURA (P27, decisões do operador 2026-12-04).
 *
 * Mesmo padrão da água de grade (`agua.ts`): uma grade do tamanho da janela,
 * só as células ATIVAS são iteradas, determinística (sem sorteio: o limiar de
 * cada célula leva um desvio por hash da célula de MUNDO, para a frente não
 * andar em linha reta).
 *
 * FICHA DE COMBUSTÍVEL — cada célula tem três camadas: `capim`, `arbusto` e
 * `arvore`, cada uma com CARGA (o máximo, 0..1) e o que resta dela agora.
 * Inflamabilidade, calor, tempo de queima e rebrota são da camada
 * (`dados/fogo.json`); a carga vem do bioma da G2 e da vegetação da célula
 * (`fichaDaCelula`). A umidade de base vem do bioma (margem e pântano quase
 * não queimam).
 *
 * REGRA (decisões do operador):
 * - acende por `acender` (o tiro de fogo, o raio);
 * - a célula nasce FAGULHA, e o calor dela cresce aos poucos (operador);
 * - a célula que queima AQUECE as 8 vizinhas; a vizinha acende quando o
 *   aquecimento passa o limiar dela, que sobe com a umidade e cai com a
 *   inflamabilidade (capim seco rápido, mata lenta, úmido quase nunca);
 * - o VENTO multiplica o aquecimento a favor e corta contra; vento forte
 *   apaga um foco pequeno (≤ 1 vizinha queimando, sem árvore) no mato verde;
 * - CHUVA e NEVE molham tudo: a tempestade apaga já, a chuva comum abafa e apaga
 *   devagar, a neve caindo só enfraquece e a do chão apaga a célula dela; a ÁGUA de grade apaga e molha a célula; sem
 *   combustível (rio, lago, rocha, chão de cratera ou aterro) não há fogo —
 *   é o aceiro;
 * - a SECURA (estação e chuva recente) desconta a umidade de base;
 * - VEGETAÇÃO VERDE (decisão do operador 2026-12-04): cada ignição é um
 *   FOCO, e o fogo só alcança células até `foco.raio_verde` (com desvio por
 *   célula e esticado a favor do vento) dele — queima uma pequena região de
 *   capim ou de mata e para, em vez de se espalhar sem fim. A árvore queima
 *   quando o foco ou o capim em volta a toca, dentro da mesma área;
 * - MATO SECO (`seca`, decisão do operador): a célula seca acende a qualquer distância do foco. O fogo segue
 *   até água, chão úmido, terra nua, mato verde ou chuva, e a brasa (`brasas.ts`) o leva por cima do que o para;
 * - o fogo que DURA seca o que está em volta (`ressecado`, operador): muito calor perto, por um tempo, tira o verdor e a
 *   umidade da célula, e ela passa a valer como mato seco. O verde que só arde porque o fogo o secou já gastou nisso o
 *   calor, e seca pouco os outros: é o que dá fim ao avanço. O que o jogador acende no verde seca menos que o mato seco:
 *   um tiro só para na beira, e o fogo alimentado entra nela. Some com o tempo e com a chuva;
 * - depois do fogo a célula REBROTA em sucessão — capim, depois arbusto (com
 *   o capim pela metade), depois árvore (com o arbusto pela metade) — no ritmo
 *   da estação (`crescimento`: primavera rápida, inverno parado).
 *
 * A grade vive na janela; a continuidade na troca de janela é
 * `copiarSobreposicaoDe`, como na água; o que sai dela fica em `queimada.ts`.
 *
 * Números de design em `dados/fogo.json`; o `PADRAO` repete os mesmos
 * valores (cfg ausente, parcial ou inválido não quebra).
 */

import type { Agua } from './agua';
import { Brasas } from './brasas';
import { type Registro, fracao, mesclar, numero, numerosDe, registro, secao } from './cfg';
import { clamp, clamp01, sementeDaCelula } from './rng';
import type { Vec2, Vec2i } from './vec';

export const CAMADAS = ['capim', 'arbusto', 'arvore'] as const;
export type Camada = (typeof CAMADAS)[number];

/** Estado visível de uma célula (o desenho e, depois, a fauna leem). */
export type EstadoQueima = 'viva' | 'queimando' | 'carbonizada' | 'cinza' | 'rebrota';

/** Bioma de habitat que a ficha conhece (nomes de design). */
export type BiomaFogo = 'campo' | 'floresta' | 'margem' | 'pantano' | 'serra' | 'charneca' | 'urzal' | 'agua';

export interface FichaCombustivel {
  /** Carga de cada camada (0..1). */
  capim: number;
  arbusto: number;
  arvore: number;
  /** Umidade de base da célula (0..1), antes de clima e água. */
  umidade: number;
}

export interface AmbienteFogo {
  /** Vento: direção × força (força 0..1 = |vento|), x/z de mundo. */
  vento: Vec2;
  /** Chuva caindo agora (0..1). */
  chuva: number;
  /** Neve caindo agora (0..1): molha e enfraquece, não apaga. */
  neve: number;
  /** Neve no chão da célula local `(x, z)` (0..1): funda, apaga o que queima nela. Sem ele, chão limpo. */
  neveEm?: (x: number, z: number) => number;
  /** Secura da estação e do tempo (0..1): 1 = verão seco (`securaDoTempo`). */
  secura: number;
  /** Ritmo de rebrota (0 = parado): `crescimentoDaEstacao`. */
  crescimento: number;
  /** Dias de JOGO decorridos neste passo (a rebrota anda em dias). */
  dias: number;
  /**
   * Vento NA CÉLULA local `(x, z)` (direção × força), se o campo varia — a
   * rajada do pulo é local. Sem ele vale `vento` em toda a grade.
   */
  ventoEm?: (x: number, z: number) => Vec2;
}

export const AMBIENTE_NEUTRO: Readonly<AmbienteFogo> = {
  vento: { x: 0, y: 0 },
  chuva: 0,
  neve: 0,
  secura: 0.5,
  crescimento: 1,
  dias: 0,
};

/** Reserva do JSON (mesmos valores). */
export const PADRAO = {
  campo: {
    subpasso: 0.1,
    limiar_ignicao: 1.0,
    taxa_aquecimento: 0.13,
    esfria_aquecimento: 0.1,
    calor_da_fagulha: 0.1,
    recupera_calor: 0.2,
    cresce: 0.3,
    apaga_sem_combustivel: 0.25,
    umidade_nao_queima: 0.85,
    peso_umidade: 4.0,
    jitter_limiar: 0.35,
    diagonal: 0.7,
  },
  vento: { a_favor: 1.6, contra: 0.15, forte: 0.7, apaga_foco_pequeno: 0.2 },
  clima: { chuva_umidade: 0.8, chuva_apaga: 0.55, chuva_abafa: 1.6, neve_umidade: 0.9, neve_enfraquece: 0.5, agua_apaga: 0.02, secura_desconta: 0.5 },
  camadas: {
    capim: { inflamavel: 1.0, calor: 0.6, queima_s: 15.0, rebrota_dias: 3.0 },
    arbusto: { inflamavel: 0.7, calor: 0.8, queima_s: 45.0, rebrota_dias: 7.0 },
    arvore: { inflamavel: 0.35, calor: 1.0, queima_s: 150.0, rebrota_dias: 28.0 },
  },
  biomas: {
    campo: { capim: 1.0, arbusto: 0.15, umidade: 0.15 },
    floresta: { capim: 0.5, arbusto: 0.5, umidade: 0.35 },
    margem: { capim: 0.8, arbusto: 0.3, umidade: 0.9 },
    pantano: { capim: 0.9, arbusto: 0.1, umidade: 1.0 },
    serra: { capim: 0.3, arbusto: 0.1, umidade: 0.2 },
    // LC2: o capim, a urze e o zimbro da serra; onde ela é pedra vale a serra.
    charneca: { capim: 0.7, arbusto: 0.35, umidade: 0.15 },
    urzal: { capim: 0.8, arbusto: 0.7, umidade: 0.1 },
    agua: { capim: 0.0, arbusto: 0.0, umidade: 1.0 },
  },
  especies: {
    mata: { carga: 1.0 },
    tilia: { carga: 1.0 },
    betula: { carga: 1.0 },
    arvoreta: { carga: 0.6 },
    salgueiro: { carga: 0.5 },
  },
  foco: { raio_verde: 2.5, jitter_raio: 0.7, alcance_vento: 0.8 },
  seco: { limiar: 0.5, carga_minima: 0.5, chamusca: 0.45, copa: 0.55, mata: 0.34, baixada: 0.5, agua: 0.5, capim_frio: 0.34 },
  resseca: { calor_minimo: 2.8, ritmo: 0.025, folga: 0.3, umido_gasta: 0.4, verde_gasta: 0.6, some_s: 240, chuva_s: 10 },
  brasa: { chance_capim: 0.02, chance_arbusto: 0.05, chance_arvore: 0.35, vida_min_s: 1.2, vida_max_s: 3.2, limiar_vento: 0.1, leva_ms: 8, teto: 24 },
  sub_bosque_arbusto: 0.4,
  secura_por_estacao: [0.3, 0.9, 0.6, 0.1],
  secura_fim_do_outono: 0.85,
  crescimento_por_estacao: [1.5, 1.0, 0.5, 0.0],
};

/** O número da estação `e` (0..3) na tabela `nome`. */
function daEstacao(cfg: Registro, nome: 'secura_por_estacao' | 'crescimento_por_estacao', e: number): number {
  const v = cfg[nome];
  return numero(Array.isArray(v) ? v[e] : undefined, PADRAO[nome][e]);
}

/** Sorteio 0..1 fixo da célula de MUNDO. */
function hashCelula(x: number, z: number, semente: number): number {
  return sementeDaCelula(x, z, semente) / 4294967296;
}

/** As seções que o passo da grade lê, só de números. */
const GRADE = { campo: PADRAO.campo, vento: PADRAO.vento, clima: PADRAO.clima, foco: PADRAO.foco, seco: PADRAO.seco, resseca: PADRAO.resseca, brasa: PADRAO.brasa };
/**
 * A rebrota anda em rodízio: cada subpasso cuida de um lote das células, com os dias que ele esperou. Com o tempo correndo
 * (mais que isto, em dias de crescimento, por subpasso), todos os lotes vão juntos.
 */
const LOTES_DA_REBROTA = 10, DIAS_DO_RODIZIO = 0.002;
/** A chuva (0..1) que apaga a brasa do chão: a garoa do nublado, não. */
const CHUVA_NA_BRASA = 0.1;
/** Com menos que esta parte do que a célula tinha, o que sobrou ou rebrotou na cinza não pega fogo da vizinha: a árvore que arde ao lado o acenderia de novo a cada fio. */
const PEGA_DE_NOVO = 0.2;
/** O calor em que a chama já é crescida e pode soltar brasa. */
const CALOR_DA_BRASA = 0.5;

/** Até quantas células o fogo seca o que está em volta: o calor de cada uma chega dividido pela distância. */
const ALCANCE = 4, LADO = 2 * ALCANCE + 1;
/** A secagem anda em rodízio: cada subpasso seca uma de cada tantas linhas do mundo, e o que arde alcança uma só delas por vez (por isso, mais que `LADO`). */
const LINHAS_DA_SECAGEM = 10;
/** O que o calor alcança em cada linha, de −`ALCANCE` a `ALCANCE`. */
const AO_REDOR = Array.from({ length: LADO }, (_, l) => Array.from({ length: LADO }, (_, k) => {
  const dx = k - ALCANCE, d = Math.hypot(dx, l - ALCANCE);
  return { dx, peso: d > 0 && d <= ALCANCE ? 1 / d : 0 };
}).filter(({ peso }) => peso > 0));

interface ParCamada {
  inflamavel: number;
  calor: number;
  queima: number;
  rebrota: number;
}

/**
 * Ficha de combustível da célula pelo bioma de habitat e pela vegetação dela
 * (espécie da árvore, se houver, e sub-bosque). Pura.
 * @soTeste monta célula de fogo a célula nos testes; o jogo grava as fichas por `fichaDaCelulaMesclada`.
 */
export function fichaDaCelula(
  bioma: BiomaFogo,
  arvore: string | null = null,
  subBosque = false,
  cfg: unknown = {},
): FichaCombustivel {
  return fichaDaCelulaMesclada(bioma, arvore, subBosque, mesclar(PADRAO, cfg));
}

/** A configuração do fogo mesclada ao padrão (para `fichaDaCelulaMesclada`). */
export function cfgFogoMesclada(cfg: unknown = {}): Registro {
  return mesclar(PADRAO, cfg);
}

const mescladas = new WeakMap<Registro, Registro>();

/**
 * A mesma mescla, uma vez por objeto `cfg` (o JSON do jogo é um só e não
 * muda): para quem consulta a cada quadro. Só leitura.
 */
function cfgFogoMemo(cfg: unknown): Registro {
  const chave = registro(cfg);
  if (!chave) return PADRAO;
  let c = mescladas.get(chave);
  if (!c) mescladas.set(chave, (c = mesclar(PADRAO, chave)));
  return c;
}

/** `fichaDaCelula` com a configuração já mesclada (`cfgFogoMesclada`): a mesma ficha. */
export function fichaDaCelulaMesclada(bioma: BiomaFogo, arvore: string | null, subBosque: boolean, c: Registro): FichaCombustivel {
  const b = secao(c.biomas, bioma), B = PADRAO.biomas[bioma];
  const especies = registro(c.especies) ?? PADRAO.especies;
  const extra = subBosque ? numero(c.sub_bosque_arbusto, PADRAO.sub_bosque_arbusto) : 0;
  return {
    capim: fracao(b.capim, B.capim),
    arbusto: clamp01(numero(b.arbusto, B.arbusto) + extra),
    // Espécie fora da tabela: carga cheia.
    arvore: arvore ? fracao(secao(especies, arvore).carga, 1) : 0,
    umidade: fracao(b.umidade, B.umidade),
  };
}

/** Nome de design do rótulo de bioma do mapa (`montanha` → serra, `planicie` → campo, água fixa → agua). */
export function biomaFogoDoRotulo(rotulo: string): BiomaFogo {
  if (rotulo === 'montanha') return 'serra';
  if (rotulo === 'planicie') return 'campo';
  if (rotulo === 'oceano') return 'agua';
  if (rotulo === 'floresta' || rotulo === 'margem' || rotulo === 'pantano') return rotulo;
  return 'campo';
}

/**
 * Secura (0..1) pela estação (0 primavera … 3 inverno) e pela fração já
 * passada dela; o fim do outono sobe para `secura_fim_do_outono`. Chuva
 * recente (0..1) desconta. Pura.
 */
export function securaDoTempo(estacao: number, fracaoDaEstacao: number, chuvaRecente = 0, cfg: unknown = {}): number {
  const c = cfgFogoMemo(cfg);
  const e = ((Math.trunc(estacao) % 4) + 4) % 4;
  let s = daEstacao(c, 'secura_por_estacao', e);
  if (e === 2) {
    const fim = numero(c.secura_fim_do_outono, PADRAO.secura_fim_do_outono);
    s += (fim - s) * clamp01(fracaoDaEstacao);
  }
  return clamp01(s * (1 - clamp01(chuvaRecente)));
}

/** Ritmo de rebrota pela estação (primavera rápida, inverno parado). Pura. */
export function crescimentoDaEstacao(estacao: number, cfg: unknown = {}): number {
  const c = cfgFogoMemo(cfg);
  const e = ((Math.trunc(estacao) % 4) + 4) % 4;
  return Math.max(0, daEstacao(c, 'crescimento_por_estacao', e));
}

/**
 * As frações das três camadas depois de `dias` de crescimento, de uma vez: a mesma sucessão do passo (o arbusto espera meio
 * capim; a árvore, meio arbusto), em conta fechada.
 */
export function rebrotaPorAlto([capim, arbusto, arvore]: readonly [number, number, number], dias: number, [rc, ra, rv]: readonly [number, number, number]): [number, number, number] {
  const meioCapim = Math.max(0, (0.5 - capim) * rc), meioArbusto = meioCapim + Math.max(0, (0.5 - arbusto) * ra);
  const mais = (f: number, d: number, r: number): number => Math.min(1, f + Math.max(0, d) / r);
  return [mais(capim, dias, rc), mais(arbusto, dias - meioCapim, ra), mais(arvore, dias - meioArbusto, rv)];
}

/** As 8 vizinhas: as 4 de lado e depois as 4 em diagonal. */
const VX = [1, -1, 0, 0, 1, -1, 1, -1], VZ = [0, 0, 1, -1, 1, 1, -1, -1];
const DE_LADO = 4;

export class Fogo {
  readonly largura: number;
  readonly altura: number;
  /** Origem da grade em células de MUNDO (o desvio do limiar é por célula de mundo). */
  readonly origem: [number, number];
  readonly semente: number;
  /** Carga (máximo) por camada. */
  readonly carga: Record<Camada, Float32Array>;
  /** Combustível que resta por camada. */
  readonly resta: Record<Camada, Float32Array>;
  /** Umidade de base (bioma). */
  readonly umidadeBase: Float32Array;
  /** 0..1: quanto o lugar fica verde na seca (mata, sombra, baixada, água perto), e segura o incêndio. */
  readonly verdor: Float32Array;
  /** 0..1: quanto o fogo ao lado já secou a célula; passada a `folga`, tira o verdor e a umidade dela (`guarda`). */
  readonly ressecado: Float32Array;
  /** Intensidade do fogo (0 = apagado). */
  readonly calor: Float32Array;
  /** Calor recebido das vizinhas, rumo ao limiar. */
  readonly aquecimento: Float32Array;
  /** Terra exposta (1): nada nela pega fogo, nem o que ficou de pé. */
  readonly exposta: Uint8Array;
  /** Marca da queimada (1 logo depois, some com a rebrota do capim). */
  readonly queimado: Float32Array;
  /** Camadas que ESTÃO queimando (bit 0 capim, 1 arbusto, 2 árvore). */
  readonly acesas: Uint8Array;
  /**
   * Foco de cada célula: o da ignição dela (queimando) ou o que a está
   * aquecendo (pendente); −1 = nenhum.
   */
  readonly foco: Int32Array;
  /** O relógio (`relogio`) em que a célula pegou fogo sendo mato seco (−1: não foi), e aquele em que ela apagou. */
  readonly acesaEm: Float64Array;
  readonly apagouEm: Float64Array;
  /** 1: a água ou a chuva chegou à célula apagada, e a brasa dela morreu. */
  readonly semBrasa: Uint8Array;
  /** Quanto do capim (em cargas) a rebrota já devolveu à célula desde que ela apagou: só cresce, e o desenho da queimada o acompanha. */
  readonly rebrotou: Float32Array;
  /** Segundos de fogo desde o começo do mundo: segue na troca de janela e no save. */
  relogio = 0;
  /** Incrementa quando algo visível muda. */
  versao = 0;

  private readonly cfg: Readonly<typeof GRADE>;
  private readonly _par: Record<Camada, ParCamada>;
  private readonly _ativos = new Set<number>();
  /** Das ativas, as que queimam ou aquecem: o incêndio anda por elas, e as queimadas que rebrotam não pesam nele. */
  private readonly _quentes = new Set<number>();
  /** Os dias de crescimento que cada lote da rebrota ainda não recebeu, e o lote da vez. */
  private readonly _porCrescer = new Float64Array(LOTES_DA_REBROTA);
  private _lote = 0;
  /** As linhas da vez na secagem. */
  private _linhaDaSecagem = 0;
  /** Rascunho do subpasso, limpo no fim dele: a dose de cada vizinha, a maior de uma só (−1: nenhuma) e se é mato seco (0: por ver, 1: não, 2: sim). */
  private readonly _dose: Float64Array;
  private readonly _maiorDose: Float64Array;
  private readonly _seca: Uint8Array;
  private _tocadas: number[] = [];
  private _vistas: number[] = [];
  /** As brasas no ar, em metros de mundo. */
  readonly brasas: Brasas;
  private _resto = 0;
  /** Focos vivos: centro em células de MUNDO, raio e células queimando dele. */
  private readonly _focos = new Map<number, { x: number; z: number; raio: number; refs: number }>();
  private _proxFoco = 1;

  constructor(w: number, h: number, origem: [number, number] = [0, 0], semente = 0, cfg: unknown = {}) {
    this.largura = Math.max(1, Math.trunc(w));
    this.altura = Math.max(1, Math.trunc(h));
    this.origem = [Math.trunc(origem[0]), Math.trunc(origem[1])];
    this.semente = Math.trunc(semente);
    this.cfg = numerosDe(cfg, GRADE);
    const n = this.largura * this.altura;
    const nova = (): Record<Camada, Float32Array> => ({
      capim: new Float32Array(n), arbusto: new Float32Array(n), arvore: new Float32Array(n),
    });
    this.carga = nova();
    this.resta = nova();
    this.umidadeBase = new Float32Array(n);
    this.verdor = new Float32Array(n);
    this.ressecado = new Float32Array(n);
    this.calor = new Float32Array(n);
    this.aquecimento = new Float32Array(n);
    this.queimado = new Float32Array(n);
    this.exposta = new Uint8Array(n);
    this.acesas = new Uint8Array(n);
    this.foco = new Int32Array(n).fill(-1);
    this.acesaEm = new Float64Array(n).fill(-1);
    this.apagouEm = new Float64Array(n);
    this.semBrasa = new Uint8Array(n);
    this.rebrotou = new Float32Array(n);
    this._dose = new Float64Array(n);
    this._maiorDose = new Float64Array(n).fill(-1);
    this._seca = new Uint8Array(n);
    const camadas = numerosDe(secao(cfg, 'camadas'), PADRAO.camadas);
    const par = (nome: Camada): ParCamada => {
      const d = camadas[nome];
      return {
        inflamavel: Math.max(0.01, d.inflamavel),
        calor: Math.max(0, d.calor),
        queima: Math.max(0.1, d.queima_s),
        rebrota: Math.max(0.01, d.rebrota_dias),
      };
    };
    this._par = { capim: par('capim'), arbusto: par('arbusto'), arvore: par('arvore') };
    this.brasas = new Brasas(this.cfg.brasa);
  }

  /** @copia indice: uma linha sobre a grade da própria classe, lida por célula no passo do fogo: dividi-la com a água só somaria uma chamada. */
  indice(c: Vec2i): number {
    return c.y * this.largura + c.x;
  }

  /** @copia dentro: uma linha sobre a grade da própria classe, lida por célula no passo do fogo: dividi-la com a água só somaria uma chamada. */
  dentro(c: Vec2i): boolean {
    return c.x >= 0 && c.y >= 0 && c.x < this.largura && c.y < this.altura;
  }

  /** Ficha da célula: carga cheia, combustível cheio, sem marca de queimada. */
  definirCelula(c: Vec2i, ficha: FichaCombustivel): void {
    if (!this.dentro(c)) return;
    const i = this.indice(c);
    for (const k of CAMADAS) {
      const v = fracao(ficha[k], 0);
      this.carga[k][i] = v;
      this.resta[k][i] = v;
    }
    this.umidadeBase[i] = fracao(ficha.umidade, 0);
  }

  /**
   * L7: a ficha como `definirCelula` a grava (cada valor saneado e preso a
   * 0..1), feita uma vez para gravar muitas células (`definirIndice`).
   */
  static fichaGravada(ficha: FichaCombustivel): FichaCombustivel {
    return {
      capim: fracao(ficha.capim, 0), arbusto: fracao(ficha.arbusto, 0),
      arvore: fracao(ficha.arvore, 0), umidade: fracao(ficha.umidade, 0),
    };
  }

  /** L7: `definirCelula` pelo índice, com a ficha já gravada (`fichaGravada`): os mesmos valores. */
  definirIndice(i: number, f: FichaCombustivel): void {
    this.carga.capim[i] = f.capim;
    this.resta.capim[i] = f.capim;
    this.carga.arbusto[i] = f.arbusto;
    this.resta.arbusto[i] = f.arbusto;
    this.carga.arvore[i] = f.arvore;
    this.resta.arvore[i] = f.arvore;
    this.umidadeBase[i] = f.umidade;
  }

  /**
   * A célula perdeu o combustível (cratera, aterro: terra exposta). Vira
   * aceiro e apaga o que queimava nela. `permanente`: a carga também zera (a
   * terra exposta não rebrota enquanto o selo existir); senão rebrota.
   * `dePe`: o que cresce no lugar fica de pé, como o fogo o deixou, e volta
   * com a rebrota; só não pega mais fogo.
   */
  removerCombustivel(c: Vec2i, permanente = false, dePe = false): void {
    if (!this.dentro(c)) return;
    const i = this.indice(c);
    if (permanente) this.exposta[i] = 1;
    if (!(permanente && dePe)) {
      for (const k of CAMADAS) {
        this.resta[k][i] = 0;
        if (permanente) this.carga[k][i] = 0;
      }
      // Sem carga não há rebrota, e sem rebrota a marca da queimada não sairia.
      if (permanente) this.queimado[i] = 0;
    }
    this.aquecimento[i] = 0;
    this.ressecado[i] = 0;
    if (this.calor[i] > 0) {
      this.soltarFoco(i);
      this.apagouEm[i] = this.relogio;
      this.rebrotou[i] = 0;
    }
    this.calor[i] = 0;
    this.acesas[i] = 0;
    this.foco[i] = -1;
    this._quentes.delete(i);
    this._ativos.add(i);
    this.versao++;
  }

  /** Raio de alcance de um foco novo na vegetação verde. */
  private raioDoFoco(): number {
    return Math.max(0.5, this.cfg.foco.raio_verde);
  }

  /** Focos vivos (diagnóstico e testes). */
  focosVivos(): number {
    return this._focos.size;
  }

  private soltarFoco(i: number): void {
    const f = this._focos.get(this.foco[i]);
    if (f && --f.refs <= 0) this._focos.delete(this.foco[i]);
  }

  /** Combustível total que resta na célula (a terra exposta não tem). */
  combustivel(i: number): number {
    if (this.exposta[i]) return 0;
    return this.resta.capim[i] + this.resta.arbusto[i] + this.resta.arvore[i];
  }

  /**
   * Umidade efetiva (0..1) da célula com o ambiente e a água. `caindo`: a
   * neve que cai conta (impede acender), além da do chão da célula.
   */
  umidade(i: number, amb: Readonly<AmbienteFogo>, agua?: Agua, caindo = true): number {
    const cl = this.cfg.clima;
    // A secura tira umidade do que é seco; o que é encharcado (margem,
    // pântano) continua encharcado — é a barreira natural.
    const ub = this.umidadeBase[i], fica = this.guarda(i);
    const base = ub * (1 - cl.secura_desconta * clamp01(amb.secura) * (1 - ub));
    const noChao = amb.neveEm ? amb.neveEm(i % this.largura, Math.floor(i / this.largura)) : 0;
    const neve = clamp01(Math.max(noChao, caindo ? amb.neve : 0));
    let u = base * fica + cl.chuva_umidade * clamp01(amb.chuva) + cl.neve_umidade * neve;
    if (agua && agua.largura === this.largura && agua.altura === this.altura) {
      u = Math.max(u, agua.umidade[i] * fica);
      if (agua.agua[i] > cl.agua_apaga) u = 1;
    }
    return clamp01(u);
  }

  /** Que parte do verdor e da umidade da célula o fogo ao lado ainda não levou. O pouco que ele seca não conta. */
  private guarda(i: number): number {
    const r = this.ressecado[i], { folga } = this.cfg.resseca;
    return r > folga ? (1 - r) / (1 - folga) : 1;
  }

  /** O verdor que o fogo ao lado ainda não secou. A clareira de terra (1) não é verde: segura sempre. */
  private verde(i: number): number {
    const v = this.verdor[i];
    return v < 1 ? v * this.guarda(i) : 1;
  }

  /** Este lugar pode queimar? A pergunta única: quem o fogo nunca alcança (o recanto, na E6h) responde aqui. */
  podeQueimar(i: number): boolean {
    return this.combustivel(i) > 1e-4;
  }

  /** A célula que já queimou quase não tem o que queimar de novo? */
  private eCinza(i: number): boolean {
    const { capim, arbusto, arvore } = this.carga;
    return this.queimado[i] > 0 && this.combustivel(i) < PEGA_DE_NOVO * (capim[i] + arbusto[i] + arvore[i]);
  }

  /** Mato SECO: a estação secou, a célula não é úmida nem verde e tem o que queimar (a terra nua não leva o fogo adiante). */
  seca(i: number, amb: Readonly<AmbienteFogo>, agua?: Agua): boolean {
    const { limiar, carga_minima } = this.cfg.seco, secura = clamp01(amb.secura);
    if (secura < limiar || this.combustivel(i) < carga_minima) return false;
    const mato = secura * (1 - this.verde(i));
    return mato >= limiar && mato * (1 - this.umidade(i, amb, agua)) >= limiar;
  }

  /** No verde junto do mato seco que arde, esta célula é das que ainda queimam? (A clareira de terra e o que já queimou, não.) */
  chamusca(i: number): boolean {
    const v = this.verdor[i], { chamusca, carga_minima } = this.cfg.seco;
    return v > 0 && v < 1 && this.combustivel(i) >= carga_minima && hashCelula(this.origem[0] + (i % this.largura), this.origem[1] + Math.floor(i / this.largura), this.semente ^ 0x2f35) < chamusca;
  }

  /** O tempo de agora deixa o mato mais seco que há levar o fogo adiante? */
  arSeco({ secura, chuva, neve }: Readonly<Pick<AmbienteFogo, 'secura' | 'chuva' | 'neve'>>): boolean {
    const { chuva_umidade, neve_umidade } = this.cfg.clima;
    return clamp01(secura) * (1 - clamp01(chuva_umidade * clamp01(chuva) + neve_umidade * clamp01(neve))) >= this.cfg.seco.limiar;
  }

  /** Quanto dura (s) o fogo na célula cheia. */
  duracao(i: number): number {
    return CAMADAS.reduce((s, k) => (this.carga[k][i] > 0 ? Math.max(s, this._par[k].queima) : s), 0);
  }

  /** Que parte do mato da célula falta agora (0: inteira). */
  faltaNa(i: number): number {
    let falta = 0, total = 0;
    for (const k of CAMADAS) {
      falta += this.carga[k][i] - this.resta[k][i];
      total += this.carga[k][i];
    }
    return total > 0 && falta > 1e-4 ? Math.max(1e-3, falta / total) : 0;
  }

  /** A célula que já queimou, com a fração que resta de cada camada (1: inteira). */
  restaurar(i: number, capim: number, arbusto: number, arvore: number): void {
    const fr = [capim, arbusto, arvore];
    CAMADAS.forEach((k, c) => {
      const carga = this.carga[k][i];
      this.resta[k][i] = Math.min(carga, carga * fr[c]);
    });
    this.queimado[i] = this.faltaNa(i);
    this.rebrotou[i] = 0;
    if (this.queimado[i] > 0) this._ativos.add(i);
    this.versao++;
  }

  /** A célula ardeu no mato seco, de um relógio a outro, fora de vista, e cresceu por `dias` desde então. */
  ardeu(i: number, de: number, ate: number, dias: number): void {
    this.acesaEm[i] = de;
    this.apagouEm[i] = ate;
    this.rebrotou[i] = dias / this._par.capim.rebrota;
  }

  /** Quanto resta de cada camada da célula (1: inteira) depois de `s` segundos de fogo, se ela não tinha menos. */
  sobraDepois(i: number, s: number): [number, number, number] {
    return CAMADAS.map((k) => (this.carga[k][i] > 0 ? Math.min(this.resta[k][i] / this.carga[k][i], Math.max(0, 1 - s / this._par[k].queima)) : 1)) as [number, number, number];
  }

  /** A célula que pegou fogo no relógio `em`, fora de vista, e ainda arde. `seca`: era mato seco. */
  reacender(i: number, em: number, seca: boolean): void {
    this.sobraDepois(i, Math.max(0, this.relogio - em)).forEach((f, c) => { this.resta[CAMADAS[c]][i] = f * this.carga[CAMADAS[c]][i]; });
    // A umidade já foi conferida por quem fez a conta; a beira úmida que ardia já tinha secado.
    if (seca) this.ressecado[i] = 1;
    const pegou = this.acender({ x: i % this.largura, y: Math.floor(i / this.largura) }, { ...AMBIENTE_NEUTRO, secura: 1 });
    // A que só tinha restos não pega: já apagou, e é cinza.
    if (!pegou) this.restaurar(i, ...this.sobraDepois(i, 0));
    else this.calor[i] = Math.min(this.calorCheio(i), this.calor[i] + this.cfg.campo.recupera_calor * this.cfg.campo.cresce * Math.max(0, this.relogio - em));
    this.ardeu(i, seca ? em : -1, this.relogio, 0);
    this._ativos.add(i);
  }

  /** O maior calor entre as camadas que ainda ardem na célula. */
  calorCheio(i: number): number {
    return CAMADAS.reduce((c, k, b) => (this.acesas[i] & (1 << b) ? Math.max(c, this._par[k].calor) : c), 0);
  }

  /** `seca` para a célula que já queima: conta o mato que havia nela, com a umidade `u` já lida. */
  private eraSeca(i: number, secura: number, u: number): boolean {
    const { limiar, carga_minima } = this.cfg.seco, { capim, arbusto, arvore } = this.carga;
    return clamp01(secura) * (1 - this.verde(i)) * (1 - u) >= limiar && capim[i] + arbusto[i] + arvore[i] >= carga_minima;
  }

  /** Inflamabilidade da célula: média das camadas pesada pelo combustível. */
  private inflamavel(i: number): number {
    let s = 0, p = 0;
    for (const k of CAMADAS) {
      const r = this.resta[k][i];
      s += r * this._par[k].inflamavel;
      p += r;
    }
    return p > 0 ? s / p : 0;
  }

  /** Limiar de ignição da célula (sobe com a umidade, cai com a inflamabilidade). */
  limiar(i: number, umidade: number): number {
    const cp = this.cfg.campo;
    const x = this.origem[0] + (i % this.largura), z = this.origem[1] + Math.floor(i / this.largura);
    const jitter = 1 + cp.jitter_limiar * (hashCelula(x, z, this.semente) * 2 - 1);
    const infl = Math.max(0.01, this.inflamavel(i));
    return (cp.limiar_ignicao * (1 + cp.peso_umidade * umidade) * jitter) / infl;
  }

  /**
   * Acende a célula (tiro de fogo, raio). Não acende sem
   * combustível nem acima da umidade que não queima. Devolve se acendeu.
   */
  acender(c: Vec2i, amb: Readonly<AmbienteFogo> = AMBIENTE_NEUTRO, agua?: Agua): boolean {
    if (!this.dentro(c)) return false;
    const i = this.indice(c);
    if (this.calor[i] > 0) return true;
    if (!this.podeQueimar(i)) return false;
    if (this.umidade(i, amb, agua) >= this.cfg.campo.umidade_nao_queima) return false;
    const id = this._proxFoco++;
    this._focos.set(id, {
      x: this.origem[0] + (i % this.largura) + 0.5,
      z: this.origem[1] + Math.floor(i / this.largura) + 0.5,
      raio: this.raioDoFoco(),
      refs: 0,
    });
    this.foco[i] = id;
    this.inflamar(i, amb, agua);
    if (this.calor[i] > 0) return true;
    // Só restos, nenhuma camada pega.
    this._focos.delete(id);
    this.foco[i] = -1;
    return false;
  }

  private inflamar(i: number, amb: Readonly<AmbienteFogo>, agua?: Agua): void {
    const foco = this._focos.get(this.foco[i]);
    if (!foco) return;
    let bits = 0;
    let calor = 0;
    CAMADAS.forEach((k, b) => {
      if (this.resta[k][i] > 1e-4) {
        bits |= 1 << b;
        calor = Math.max(calor, this._par[k].calor);
      }
    });
    if (!bits) return;
    const seca = this.seca(i, amb, agua);
    this.acesaEm[i] = seca ? this.relogio : -1;
    this.acesas[i] = bits;
    // Nasce fagulha, e a chama cresce aos poucos.
    this.calor[i] = Math.min(calor, this.cfg.campo.calor_da_fagulha);
    this.semBrasa[i] = 0;
    foco.refs++;
    this.aquecimento[i] = 0;
    this.queimado[i] = Math.max(this.queimado[i], 0.01);
    this._ativos.add(i);
    this._quentes.add(i);
    this.versao++;
  }

  /** O mato seco em que a chama cresceu às vezes solta uma brasa: a sorte é da célula de mundo, e a árvore solta mais. */
  private soltarBrasa(i: number, bits: number): void {
    const { chance_capim, chance_arbusto, chance_arvore } = this.cfg.brasa;
    const chance = bits & 4 ? chance_arvore : bits & 2 ? chance_arbusto : chance_capim;
    const x = this.origem[0] + (i % this.largura), z = this.origem[1] + Math.floor(i / this.largura);
    if (hashCelula(x, z, this.semente ^ 0xb7a5) < chance) this.brasas.soltar(x + 0.5, z + 0.5, hashCelula(x, z, this.semente ^ 0x71d3));
  }

  /** As brasas andam com o vento do lugar delas; a que cai em mato seco começa outro foco. */
  private passoDasBrasas(dt: number, amb: Readonly<AmbienteFogo>, agua?: Agua): void {
    const [ox, oz] = this.origem, naCelula = (x: number, z: number): Vec2i => ({ x: Math.floor(x) - ox, y: Math.floor(z) - oz });
    const cairam = this.brasas.passo(dt, (x, z) => {
      const c = naCelula(x, z);
      return amb.ventoEm && this.dentro(c) ? amb.ventoEm(c.x, c.y) : amb.vento;
    });
    for (const b of cairam) {
      const c = naCelula(b.x, b.z);
      if (this.dentro(c) && this.seca(this.indice(c), amb, agua)) this.acender(c, amb, agua);
    }
  }

  /** Células queimando agora. */
  queimando(): number {
    let n = 0;
    for (const i of this._quentes) if (this.calor[i] > 0) n++;
    return n;
  }

  /** Quantas células ativas, sem copiar a lista (L1.6: fogo apagado pula o ambiente). */
  get nAtivos(): number {
    return this._ativos.size;
  }

  /** Células ativas (queimando, aquecendo ou rebrotando), em ordem de entrada. */
  ativos(): number[] {
    return [...this._ativos];
  }

  /** Alguma célula queima ou aquece? */
  get temQuentes(): boolean {
    return this._quentes.size > 0;
  }

  /** As células que queimam ou aquecem agora, em ordem de entrada. */
  quentes(): Iterable<number> {
    return this._quentes;
  }

  /** Quanto do capim da célula o fogo levou (0..1; volta com a rebrota). */
  capimQueimado(i: number): number {
    const carga = this.carga.capim[i];
    return carga > 0 && (this.calor[i] > 0 || this.queimado[i] > 0) ? clamp01(1 - this.resta.capim[i] / carga) : 0;
  }

  /**
   * `capimQueimado` no ponto de mundo `(x, z)`, entre os centros das quatro
   * células em volta: a mesma leitura do desenho da moita de cartões e, no
   * Artístico, da grama (`queima_grama`, a textura com filtro linear).
   */
  capimQueimadoEm(x: number, z: number): number {
    const px = x - this.origem[0] - 0.5, pz = z - this.origem[1] - 0.5;
    if (px < -0.5 || pz < -0.5 || px > this.largura - 0.5 || pz > this.altura - 0.5) return 0;
    const x0 = Math.floor(px), z0 = Math.floor(pz), tx = px - x0, tz = pz - z0;
    const em = (i: number, j: number): number =>
      this.capimQueimado(clamp(j, 0, this.altura - 1) * this.largura + clamp(i, 0, this.largura - 1));
    return (em(x0, z0) * (1 - tx) + em(x0 + 1, z0) * tx) * (1 - tz) + (em(x0, z0 + 1) * (1 - tx) + em(x0 + 1, z0 + 1) * tx) * tz;
  }

  /** Quanto do arbusto da célula o fogo levou (0..1; volta com a rebrota). */
  arbustoQueimado(i: number): number {
    const carga = this.carga.arbusto[i];
    return carga > 0 && (this.calor[i] > 0 || this.queimado[i] > 0) ? clamp01(1 - this.resta.arbusto[i] / carga) : 0;
  }

  /** A árvore da célula perdeu a copa no fogo (volta com a rebrota)? */
  copaQueimada(i: number): boolean {
    const carga = this.carga.arvore[i];
    return carga > 0 && this.queimado[i] > 0 && this.resta.arvore[i] < 0.5 * carga;
  }

  /** Estado visível da célula. */
  estado(c: Vec2i): EstadoQueima {
    if (!this.dentro(c)) return 'viva';
    const i = this.indice(c);
    if (this.calor[i] > 0) return 'queimando';
    if (this.queimado[i] <= 0 || this.exposta[i]) return 'viva';
    if (this.carga.arvore[i] > 0 && this.resta.arvore[i] < 0.05 * this.carga.arvore[i]) return 'carbonizada';
    if (this.carga.capim[i] > 0 && this.resta.capim[i] < 0.3 * this.carga.capim[i]) return 'cinza';
    return 'rebrota';
  }

  /** Um passo de `dt` segundos reais (subpassos fixos; o resto acumula). */
  passo(dt: number, amb: Readonly<AmbienteFogo> = AMBIENTE_NEUTRO, agua?: Agua): void {
    if (!(dt > 0) || !Number.isFinite(dt)) return;
    const sub = clamp(this.cfg.campo.subpasso, 0.02, 0.5);
    this._resto += dt;
    let n = 0;
    while (this._resto >= sub && n < 50) {
      this._resto -= sub;
      this.relogio += sub;
      // A rebrota anda em dias de jogo; reparte pelo número de subpassos.
      this.subpasso(sub, amb, (amb.dias * sub) / dt, agua);
      n++;
    }
  }

  private subpasso(dt: number, amb: Readonly<AmbienteFogo>, dias: number, agua?: Agua): void {
    // L1.6: sem célula ativa o subpasso não muda nada (nem lê o ambiente).
    if (this._ativos.size === 0 && !this.brasas.voando.length) return;
    this.passoDasBrasas(dt, amb, agua);
    const { campo: cp, vento: vt, clima: cl, foco: fc } = this.cfg;
    const naoQueima = cp.umidade_nao_queima;
    // Debaixo de chuva o calor chega menos à vizinha: o que arde se apaga sem passar adiante.
    const taxa = cp.taxa_aquecimento * (1 - clamp01(cl.chuva_abafa * clamp01(amb.chuva)));
    const diagonal = cp.diagonal;
    const forcaGlobal = Math.hypot(amb.vento.x, amb.vento.y);
    const aFavor = vt.a_favor, contra = vt.contra;
    const forte = vt.forte;
    const w = this.largura, h = this.altura;
    const lista = [...this._quentes];
    let mudou = false;

    // 1) Quem queima consome, aquece as vizinhas e pode apagar. As doses somam
    //    num rascunho à parte e só aquecem depois do laço; o calor muda na hora:
    //    a célula apagada antes, na ordem da lista, já não conta como vizinha
    //    acesa e pode receber dose das que vêm depois.
    const tocadas = this._tocadas, vistas = this._vistas, doses = this._dose, maiorDose = this._maiorDose;
    const jitterRaio = fc.jitter_raio, alcanceVento = fc.alcance_vento;
    const [ox, oz] = this.origem;
    for (const i of lista) {
      if (this.calor[i] <= 0) continue;
      const u = this.umidade(i, amb, agua, false);
      // Água de grade em cima, neve funda no chão ou molhado demais: apaga.
      if (u >= 0.999) {
        this.apagar(i);
        this.semBrasa[i] = 1;
        mudou = true;
        continue;
      }
      // Consome as camadas acesas; calor = maior calor entre as que restam.
      let calor = 0;
      CAMADAS.forEach((k, b) => {
        if (!(this.acesas[i] & (1 << b))) return;
        const p = this._par[k];
        const r = Math.max(0, this.resta[k][i] - (this.carga[k][i] / p.queima) * dt);
        this.resta[k][i] = r > 1e-4 ? r : 0;
        if (r > 1e-4) calor = Math.max(calor, p.calor);
        else this.acesas[i] &= ~(1 << b);
      });
      // O calor é estado: sobe devagar até o das camadas que restam e cai com
      // a chuva e o vento — assim a supressão acumula entre subpassos.
      const c = this.calor[i], molha = cl.chuva_apaga * clamp01(amb.chuva) * dt, anda = cp.recupera_calor * dt;
      // A neve caindo baixa o teto do calor: a chama fraca aquece menos as vizinhas.
      const teto = calor * (1 - cl.neve_enfraquece * clamp01(amb.neve));
      if (calor <= 0) this.calor[i] = Math.max(0, c - cp.apaga_sem_combustivel * dt - molha);
      else if (c > teto) this.calor[i] = Math.max(0, Math.max(teto, Math.min(calor, c) - anda) - molha);
      // A chama perde para a chuva na hora, e cresce bem mais devagar do que perde.
      else this.calor[i] = clamp(c + (anda - molha) * (anda > molha ? cp.cresce : 1), 0, teto);
      if (c < CALOR_DA_BRASA && this.calor[i] >= CALOR_DA_BRASA && this.acesaEm[i] >= 0) this.soltarBrasa(i, this.acesas[i]);
      // O vento forte apaga o foco pequeno sem árvore.
      const x = i % w, z = Math.floor(i / w);
      const v = amb.ventoEm ? amb.ventoEm(x, z) : amb.vento;
      const forca = amb.ventoEm ? Math.hypot(v.x, v.y) : forcaGlobal;
      const dirX = forca > 1e-6 ? v.x / forca : 0, dirZ = forca > 1e-6 ? v.y / forca : 0;
      // O vento forte apaga o foco pequeno no verde e na terra quase nua; no mato seco ele só o espalha.
      if (forca >= forte && this.resta.arvore[i] <= 1e-4 && !this.eraSeca(i, amb.secura, u)) {
        let vizinhas = 0;
        for (let k = 0; k < 8; k++) {
          const nx = x + VX[k], nz = z + VZ[k];
          if (nx >= 0 && nz >= 0 && nx < w && nz < h && this.calor[nz * w + nx] > 0) vizinhas++;
        }
        if (vizinhas <= 1) this.calor[i] = Math.max(0, this.calor[i] - vt.apaga_foco_pequeno * dt);
      }
      if (this.calor[i] <= 0) {
        this.apagar(i);
        mudou = true;
        continue;
      }
      // Alcance do foco (vegetação verde): a vizinha fora dele só aquece se for mato seco.
      const foco = this._focos.get(this.foco[i]);
      if (!foco) continue;
      const f = Math.min(1, forca), aquece = this.calor[i] * taxa * dt;
      for (let k = 0; k < 8; k++) {
        const dx = VX[k], dz = VZ[k], nx = x + dx, nz = z + dz;
        if (nx < 0 || nz < 0 || nx >= w || nz >= h) continue;
        const j = nz * w + nx;
        if (this.calor[j] > 0 || !this.podeQueimar(j) || this.eCinza(j)) continue;
        const vx = ox + nx + 0.5 - foco.x, vz = oz + nz + 0.5 - foco.z;
        const dist = Math.sqrt(vx * vx + vz * vz);
        // Longe do foco o sorteio do alcance não muda nada: só o mato seco conta.
        let longe = dist > foco.raio * (1 + alcanceVento) + jitterRaio;
        if (!longe && dist > foco.raio - jitterRaio) {
          const cosV = Math.max(0, (vx * dirX + vz * dirZ) / dist);
          longe = dist > foco.raio * (1 + alcanceVento * f * cosV) + jitterRaio * (hashCelula(ox + nx, oz + nz, this.semente ^ 0x51ed) * 2 - 1);
        }
        if (longe) {
          if (!this._seca[j]) {
            this._seca[j] = this.seca(j, amb, agua) ? 2 : 1;
            vistas.push(j);
          }
          // Só o mato seco que arde leva o fogo longe: a borda do verde chamusca aqui e ali, e dela não passa.
          if ((this._seca[j] === 1 && !this.chamusca(j)) || !this.eraSeca(i, amb.secura, u)) continue;
        }
        const alinhado = (dx * dirX + dz * dirZ) * (k < DE_LADO ? 1 : Math.SQRT1_2);
        const fatorVento = alinhado >= 0 ? 1 + (aFavor - 1) * alinhado * f : 1 - (1 - contra) * -alinhado * f;
        const dose = aquece * fatorVento * (k < DE_LADO ? 1 : diagonal);
        if (maiorDose[j] < 0) tocadas.push(j);
        doses[j] += dose;
        // A maior dose diz de que foco é a célula que ela acender.
        if (dose > maiorDose[j]) {
          maiorDose[j] = dose;
          this.foco[j] = this.foco[i];
        }
      }
    }
    for (const j of tocadas) {
      this.aquecimento[j] += doses[j];
      this._ativos.add(j);
      this._quentes.add(j);
    }

    // 2) Ignição e esfriamento do aquecimento.
    const esfria = cp.esfria_aquecimento;
    for (const i of [...this._quentes]) {
      if (this.calor[i] > 0) continue;
      if (this.aquecimento[i] > 0) {
        const u = this.umidade(i, amb, agua);
        if (u < naoQueima && this.podeQueimar(i) && this.aquecimento[i] >= this.limiar(i, u) &&
            this._focos.has(this.foco[i])) {
          this.inflamar(i, amb, agua);
          mudou = true;
          continue;
        }
        if (maiorDose[i] < 0) this.aquecimento[i] = Math.max(0, this.aquecimento[i] - esfria * dt);
      }
      if (this.aquecimento[i] > 0) continue;
      this._quentes.delete(i);
      if (!this.emMudanca(i)) this._ativos.delete(i);
    }
    for (const j of tocadas) {
      doses[j] = 0;
      maiorDose[j] = -1;
    }
    for (const j of vistas) this._seca[j] = 0;
    tocadas.length = vistas.length = 0;
    this.secarEmVolta(LINHAS_DA_SECAGEM * dt, amb, agua);
    if (this.crescer(dias * amb.crescimento, amb.chuva, dt, agua)) mudou = true;
    if (mudou) this.versao++;
  }

  /** O calor de tudo o que arde por perto, somado, seca a célula que ainda não é mato seco. Abaixo de `calor_minimo`, o fogo pequeno, nada. */
  private secarEmVolta(dt: number, amb: Readonly<AmbienteFogo>, agua?: Agua): void {
    const vez = this._linhaDaSecagem;
    this._linhaDaSecagem = (vez + 1) % LINHAS_DA_SECAGEM;
    // O ar da estação ajuda ou segura: seco, tira mais água do mato no mesmo tempo.
    const { calor_minimo, ritmo, umido_gasta, verde_gasta, folga } = this.cfg.resseca, anda = ritmo * clamp01(amb.secura) ** 2 * dt, w = this.largura, h = this.altura, oz = this.origem[1], soma = this._dose, tocadas = this._tocadas;
    for (const i of this._quentes) {
      // A linha da vez ao alcance desta célula: nenhuma ou uma.
      const z = Math.floor(i / w), l = (((vez - (oz + z) + ALCANCE) % LINHAS_DA_SECAGEM) + LINHAS_DA_SECAGEM) % LINHAS_DA_SECAGEM, nz = z + l - ALCANCE;
      if (l >= LADO || nz < 0 || nz >= h) continue;
      // O verde que o fogo secou (passou da `folga`) não o leva adiante; o que pegou do tiro ou na beira do foco, em parte: um tiro só não chega a secar a beira, e vários, sim.
      const forca = this.calor[i] * (1 - this.verdor[i] * (this.ressecado[i] > folga ? 1 : verde_gasta)) * (1 - umido_gasta * this.umidadeBase[i]);
      if (forca <= 0) continue;
      const x = i % w;
      for (const { dx, peso } of AO_REDOR[l]) {
        const nx = x + dx, j = nz * w + nx;
        if (nx < 0 || nx >= w || this.calor[j] > 0) continue;
        if (soma[j] === 0) tocadas.push(j);
        soma[j] += forca * peso;
      }
    }
    for (const j of tocadas) {
      const sobra = soma[j] - calor_minimo;
      soma[j] = 0;
      if (sobra <= 0 || this.verdor[j] >= 1 || !this.podeQueimar(j) || this.eCinza(j) || this.seca(j, amb, agua)) continue;
      this.ressecado[j] = Math.min(1, this.ressecado[j] + anda * sobra);
      this._ativos.add(j);
    }
    tocadas.length = 0;
  }

  /** A rebrota do lote da vez, com os dias que ele esperou; a célula que voltou inteira sai das ativas. A brasa do chão morre onde há água, ou em todo lugar na chuva. */
  private crescer(dias: number, chuva: number, dt: number, agua?: Agua): boolean {
    const chove = chuva > CHUVA_NA_BRASA, { agua_apaga } = this.cfg.clima, { some_s, chuva_s } = this.cfg.resseca, poca = agua?.largura === this.largura && agua.altura === this.altura ? agua.agua : null;
    if (dias > 0) for (let k = 0; k < LOTES_DA_REBROTA; k++) this._porCrescer[k] += dias;
    const todos = dias > DIAS_DO_RODIZIO, lote = this._lote;
    this._lote = (lote + 1) % LOTES_DA_REBROTA;
    // O que o fogo secou em volta volta a ser verde: devagar no tempo, logo na chuva.
    const umedece = LOTES_DA_REBROTA * dt * (1 / some_s + clamp01(chuva) / chuva_s);
    let mudou = false;
    for (const i of this._ativos) {
      const l = i % LOTES_DA_REBROTA;
      if ((l !== lote && !todos) || this.calor[i] > 0) continue;
      const alagada = poca !== null && poca[i] > agua_apaga;
      if (chove || alagada) this.semBrasa[i] = 1;
      if (this.ressecado[i] > 0 && (l === lote || alagada)) this.ressecado[i] = alagada ? 0 : Math.max(0, this.ressecado[i] - umedece);
      const espera = this._porCrescer[l];
      if (espera > 0) mudou = this.rebrotar(i, espera) || mudou;
      if (!this._quentes.has(i) && !this.emMudanca(i)) this._ativos.delete(i);
    }
    if (todos) this._porCrescer.fill(0);
    else this._porCrescer[lote] = 0;
    return mudou;
  }

  private apagar(i: number): void {
    this.soltarFoco(i);
    this.foco[i] = -1;
    this.calor[i] = 0;
    this.acesas[i] = 0;
    this.aquecimento[i] = 0;
    this.apagouEm[i] = this.relogio;
    this.rebrotou[i] = 0;
    // Apagada cedo, só o que falta.
    this.queimado[i] = Math.max(1e-3, this.faltaNa(i));
  }

  /** Rebrota, ou ainda está seca do fogo que houve ao lado? */
  private emMudanca(i: number): boolean {
    if (this.queimado[i] > 0 || this.ressecado[i] > 0) return true;
    for (const k of CAMADAS) if (this.resta[k][i] < this.carga[k][i] - 1e-4) return true;
    return false;
  }

  /** Sucessão: capim → arbusto (capim pela metade) → árvore (arbusto pela metade). */
  private rebrotar(i: number, dias: number): boolean {
    const antes = this.queimado[i];
    const cresce = (k: Camada): void => {
      const c = this.carga[k][i];
      if (c <= 0) return;
      this.resta[k][i] = Math.min(c, this.resta[k][i] + (c / this._par[k].rebrota) * dias);
    };
    const metade = (k: Camada): boolean => this.carga[k][i] <= 0 || this.resta[k][i] >= 0.5 * this.carga[k][i];
    this.rebrotou[i] += dias / this._par.capim.rebrota;
    cresce('capim');
    if (metade('capim')) cresce('arbusto');
    if (metade('capim') && metade('arbusto')) cresce('arvore');
    // A marca some quando tudo voltou.
    this.queimado[i] = this.faltaNa(i);
    return this.queimado[i] !== antes;
  }

  /**
   * Continuidade na troca de janela, como `Agua.copiarSobreposicaoDe`: a
   * célula `(x, y)` daqui é a `(x + dx, y + dz)` da anterior (`dx`/`dz` =
   * origem nova − origem antiga). Combustível, fogo, aquecimento, marca e o
   * que o fogo secou passam; a CARGA e a umidade de base são desta janela (as fichas já
   * definidas). O que sai da janela é de `queimada.ts`.
   *
   * L4: por linha da sobreposição (cópia de trecho nos arrays e o mínimo com
   * a carga camada a camada); focos e conjunto ativo na ordem da anterior.
   */
  copiarSobreposicaoDe(anterior: Fogo, dx: number, dz: number): number {
    if (anterior === this || !Number.isInteger(dx) || !Number.isInteger(dz)) return 0;
    const L = this.largura, La = anterior.largura;
    const x0 = Math.max(0, -dx), x1 = Math.min(L, La - dx);
    const y0 = Math.max(0, -dz), y1 = Math.min(this.altura, anterior.altura - dz);
    let n = 0;
    if (x1 > x0 && y1 > y0) {
      const w = x1 - x0;
      for (let y = y0; y < y1; y++) {
        const i0 = y * L + x0;
        const a0 = (y + dz) * La + x0 + dx;
        for (const k of CAMADAS) {
          const resta = this.resta[k], carga = this.carga[k], de = anterior.resta[k];
          for (let t = 0; t < w; t++) resta[i0 + t] = Math.min(carga[i0 + t], de[a0 + t]);
        }
        this.calor.set(anterior.calor.subarray(a0, a0 + w), i0);
        this.acesas.set(anterior.acesas.subarray(a0, a0 + w), i0);
        this.aquecimento.set(anterior.aquecimento.subarray(a0, a0 + w), i0);
        this.queimado.set(anterior.queimado.subarray(a0, a0 + w), i0);
        this.ressecado.set(anterior.ressecado.subarray(a0, a0 + w), i0);
        this.foco.set(anterior.foco.subarray(a0, a0 + w), i0);
        this.acesaEm.set(anterior.acesaEm.subarray(a0, a0 + w), i0);
        this.apagouEm.set(anterior.apagouEm.subarray(a0, a0 + w), i0);
        this.semBrasa.set(anterior.semBrasa.subarray(a0, a0 + w), i0);
        this.rebrotou.set(anterior.rebrotou.subarray(a0, a0 + w), i0);
      }
      n = w * (y1 - y0);
    }
    // Focos em coordenadas de mundo: passam como estão; as referências são
    // recontadas pelas células que continuam queimando nesta grade.
    for (const [id, f] of anterior._focos) this._focos.set(id, { ...f, refs: 0 });
    this._proxFoco = Math.max(this._proxFoco, anterior._proxFoco);
    this.relogio = anterior.relogio;
    this._linhaDaSecagem = anterior._linhaDaSecagem;
    this._lote = anterior._lote;
    for (let i = 0; i < this.calor.length; i++) {
      if (this.calor[i] <= 0) continue;
      const f = this._focos.get(this.foco[i]);
      if (f) f.refs++;
    }
    for (const [id, f] of this._focos) if (f.refs <= 0) this._focos.delete(id);
    for (const iAnt of anterior._ativos) {
      const xa = iAnt % La;
      const x = xa - dx;
      const y = (iAnt - xa) / La - dz;
      if (x < 0 || y < 0 || x >= L || y >= this.altura) continue;
      this._ativos.add(y * L + x);
      if (anterior._quentes.has(iAnt)) this._quentes.add(y * L + x);
    }
    this.brasas.receber(anterior.brasas);
    if (n > 0) this.versao++;
    return n;
  }
}
