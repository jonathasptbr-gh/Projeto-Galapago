/**
 * ESTILO VISUAL (E1 da adaptação, `docs/guias/arte.md#o-visual-do-jogo`) — leitura pura
 * de `dados/estilo.json`, sem DOM nem `three`, para ser testada em Node.
 *
 * O visual do jogo: luz quente, sombra colorida e macia, luz envolvente,
 * gradação, bruma por profundidade e FXAA; na E2, feixes de luz, névoa baixa
 * e tilt-shift. Só a aparência: nada daqui entra na simulação.
 */

import { numero, secao } from './sim/cfg';
import { clamp, smoothstep } from './sim/rng';

/** Luz do cenário (substitui os números do calendário de dia). */
export interface EstiloLuz {
  hemiCeuDia: string;
  hemiChaoDia: string;
  hemiDia: number;
  corSol: string;
  intensidadeSol: number;
  /** Fração da luz do luminar que vira luz ENVOLVENTE (0–0,6). */
  envolve: number;
  /** Cor do lado de costas para o luminar (o "fundo" da luz envolvente). */
  envolveCostas: string;
  /** Raio do filtro PCF da sombra, em texels. */
  sombraRaio: number;
  /** Força máxima da sombra (1 = como era; menos = sombra mais clara). */
  sombraIntensidade: number;
  /**
   * E8: céu e chão da hemisférica com céu FECHADO (chuva, neve, nublado). A
   * hemisférica de dia vai até elas com a nuvem; sem isto o verde da
   * hemisférica domina o nublado e pinta neve e pelo de verde.
   */
  hemiCeuNublado: string;
  hemiChaoNublado: string;
  /** Com neve no chão: o sol e a hemisférica de dia, menos quentes, para o branco não sair creme. */
  corSolNeve: string;
  hemiCeuNeve: string;
  hemiChaoNeve: string;
}

/** Passe de tela cheia (`render.ts`). */
export interface EstiloPos {
  exposicao: number;
  /** Ponto de branco do tone mapping (Reinhard estendido na luminância). */
  branco: number;
  contraste: number;
  saturacao: number;
  levantarPreto: number;
  tintaSombra: string;
  forcaSombra: number;
  tintaLuz: string;
  forcaLuz: number;
  brumaCor: string;
  brumaForca: number;
  /** Início e fim da bruma, em unidades de profundidade a partir do foco. */
  brumaInicio: number;
  brumaFim: number;
  luzLadoCor: string;
  luzLadoForca: number;
  fxaa: boolean;
  /** E8: saturação com céu fechado (a de `saturacao` vai até ela com a nuvem). */
  saturacaoNublado: number;
  /** E8: força da tinta das sombras com céu fechado (sem sol não há sombra colorida). */
  forcaSombraNublado: number;
  /** De noite: a saturação com a lua cheia e sem lua, e a tinta das sombras. */
  saturacaoLuaCheia: number;
  saturacaoLuaNova: number;
  tintaSombraNoite: string;
  forcaSombraNoite: number;
  /** O contraste e a exposição de cada estado; os de sol limpo são `contraste` e `exposicao`. */
  contrasteNublado: number;
  contrasteNeve: number;
  contrasteNoite: number;
  exposicaoNublado: number;
  exposicaoDourado: number;
  /** Na hora dourada: a sombra puxa para o quente, senão o chão raso ao sol fica pardo. */
  tintaSombraDourado: string;
  forcaSombraDourado: number;
  /** Com neve no chão: a saturação e as tintas de sombra e de luz. */
  saturacaoNeve: number;
  tintaSombraNeve: string;
  forcaSombraNeve: number;
  forcaLuzNeve: number;
}

/**
 * Atmosfera (E2, `render.ts`): feixes de luz, névoa baixa e
 * tilt-shift. Unidades de mundo salvo dito o contrário.
 */
export interface EstiloAtmosfera {
  /** Densidade do ar dos feixes com sol cheio e nuvem parcial (0 = sem feixes). */
  feixesForca: number;
  feixesCor: string;
  /** Espessura do ar acima do chão em que os feixes aparecem (copas inclusas). */
  feixesAltura: number;
  /** Brilho da luz que o ar aceso devolve (linear, antes do tone mapping). */
  feixesBrilho: number;
  /** Quanto a sombra das nuvens corta o ar aceso (feixes entre nuvens). */
  feixesNuvem: number;
  /** Fração da força em céu limpo (o feixe pede contraste: nuvens ou copas). */
  feixesCeuLimpo: number;
  /** Feixes de luar, em fração da força do sol (0 = desligado). */
  feixesLuar: number;
  /** Fração da força com o sol alto: fora da hora dourada o feixe é discreto. */
  feixesMeioDia: number;
  /** Multiplicador da força na hora dourada (sol baixo, logo após nascer ou antes de pôr). */
  feixesDourado: number;
  /** Elevação do sol (graus) em que a hora dourada termina e vale `feixesMeioDia`. */
  feixesDouradoAte: number;
  /** Cor dos feixes no nascer do sol (amarelada). */
  feixesCorManha: string;
  /** Cor dos feixes no pôr do sol (avermelhada). */
  feixesCorTarde: string;
  nevoaCor: string;
  /** Opacidade máxima da névoa baixa (na hora dourada). */
  nevoaForca: number;
  /** Fração da névoa baixa fora da hora dourada (sol alto e noite). */
  nevoaMeioDia: number;
  /** Topo da névoa acima do foco (a criatura); o vale abaixo fica mais branco. */
  nevoaAltura: number;
  nevoaDensidade: number;
  /** Quanto as manchas de ruído abrem a névoa (0 = véu uniforme). */
  nevoaVariacao: number;
  nevoaEscala: number;
  /** Mistura máxima com a imagem desfocada (0 = sem tilt-shift). */
  tiltForca: number;
  /** Faixa de profundidade, a partir do foco, em que o desfoque cresce. */
  tiltInicio: number;
  tiltFim: number;
  /** Fator do tilt-shift na tela em retrato (0–1). */
  tiltRetrato: number;
  /** Raio do desfoque, em pixels da imagem cheia. */
  tiltRaio: number;
  /**
   * Feixes na superfície (E5): quanto a luz do feixe aquece e clareia o que
   * está aceso embaixo dele (folhas, arbustos, grama), na força do quadro.
   */
  feixesSuperficie: number;
  /**
   * Neblina do clima (E6): a névoa baixa sobe até esta fração da força
   * cheia com a neblina do clima (0 = só a hora do sol decide). Sem névoa no ar (`nevoaNoAr`), nenhuma das duas.
   */
  nevoaClima: number;
}

/**
 * Céu (E6, `ceu_view.ts`): cores de DIA do céu, que dão a cor
 * da névoa do cenário e do fundo e o reflexo do céu na água (a câmera
 * ortográfica não mostra a abóbada). Noite e crepúsculo seguem o calendário.
 */
export interface EstiloCeu {
  zeniteDia: string;
  horizonteDia: string;
  bruma: string;
  /** Cinza do céu nublado, no zênite e no horizonte. */
  nublado: string;
  nubladoHorizonte: string;
  /** Cor para onde a sombra da nuvem puxa o chão (preto = como era). */
  nuvemSombra: string;
}

/** O corpo de uma água. */
export interface CoresDaAgua {
  /** Cor da água rasa e da funda (a profundidade escolhe entre elas). */
  rasa: string;
  funda: string;
  /**
   * Transparência (A2): absorção por unidade de caminho na água, por canal
   * (r, g, b). Maior = água mais turva; o vermelho alto deixa o raso verde-água.
   */
  absorcao: [number, number, number];
}
/** Água (E6, `agua_relevo_view.ts`); as cores de cima são as da água clara. */
export interface EstiloAgua extends CoresDaAgua {
  /** A água sobre o fundo de lodo e a cor de chá sobre o de folhas; nos outros fundos e no rio, a clara. */
  lodo: CoresDaAgua;
  folhas: CoresDaAgua;
  /** A poça de chuva, com o reflexo e o brilho dela: rasa demais, a água clara não se veria. */
  poca: CoresDaAgua & { reflexo: number; brilho: number };
  /** Faixa clara na margem (contato com terra e pedra), cor e força 0–1. */
  espuma: string;
  espumaForca: number;
  /** Multiplica o reflexo da água (céu e cena; 1 = o padrão do Fresnel de `agua_relevo_view`). */
  reflexo: number;
  /** Refração do leito pela onda (0 = sem desvio, 1 = padrão). */
  refracao: number;
  /** Força das cáusticas no leito raso (0 = sem). */
  causticas: number;
  /**
   * Nitidez do reflexo (A3): 1 = espelho nítido, com a onda quase não
   * entortando a imagem; 0 = reflexo ondulado. O padrão é o cristalino.
   */
  reflexoNitidez: number;
  /** A4: intensidade do reflexo do sol/lua B2 nas ondulações (0 = sem; 1 = referência). */
  brilho: number;
  /**
   * A6: água parada e turva do pântano — cor do corpo d'água e absorção por
   * unidade de caminho (r, g, b), misturadas pela turbidez do vértice.
   */
  turva: string;
  absorcaoTurva: [number, number, number];
}

/**
 * Chão e grama pintados (E5, `estilo_chao.ts`): manchas largas quente/fria,
 * lâmina com a base um pouco mais escura que a ponta, clareiras de terra e menos grão.
 */
export interface EstiloChao {
  /** Tinta das manchas quentes e frias (só o matiz: a cor é normalizada). */
  quente: string;
  frio: string;
  /** Força das manchas (0 = sem) e frequência no mundo (por unidade). */
  mancha: number;
  manchaEscala: number;
  /** Fração do grão fino do chão que fica (1 = como era). */
  grao: number;
  /** Cor das clareiras de terra, força e frequência; `terraLimiar` (0–1) diz quão raras. */
  terra: string;
  terraForca: number;
  terraEscala: number;
  terraLimiar: number;
  /** Tom da base e da ponta da lâmina (multiplica a cor da estação). */
  gramaBase: number;
  gramaPonta: number;
  /** Tinta fria da base da lâmina (só o matiz). */
  gramaBaseCor: string;
  /** Quanto da variação por tufo fica (1 = como era). */
  gramaVariacao: number;
  /** Altura da grama e largura da cerda, em fração da antiga. */
  gramaAltura: number;
  gramaLargura: number;
  /**
   * E8: quanto do matiz pintado (base fria e manchas) a lâmina recebe em cada
   * estação (primavera, verão, outono, inverno). 1 = o da E5; menos deixa a
   * cor da estação aparecer (o outono não esverdeia).
   */
  gramaMatizEstacao: [number, number, number, number];
}

/** Pelo pintado (E7): paleta contínua, manchas largas e acabamento fosco. */
export interface EstiloCriatura {
  escuro: string;
  claro: string;
  /** O dorso com neve em volta: mais escuro que ela. */
  claroNeve: string;
  /** Quanto a mais da luz do céu do quadro ela recebe de dia, sem neve em volta (0 = como tudo; 1 = o dobro). De noite, nada. */
  realce: number;
  mancha: number;
  rugosidade: number;
}

/**
 * O modo ARTÍSTICO: só o que ele tem de diferente do NATURAL. O resto do estilo (luz, cor da tela, céu) é o
 * mesmo dos dois. Os números da copa multiplicam a cor linear da folhagem (`copa_t3_view`, COPA EM MASSA).
 */
export interface EstiloArtistico {
  copaBase: number;
  copaMeio: number;
  copaTopo: number;
  /** Quanto a folha é lisa: 0 = o desenho do atlas; 1 = uma cor só. */
  copaLisa: number;
  /** Lado do mapa de sombra que dá a densidade (o do perfil vence se for menor), filtro em texels e força máxima. */
  sombraMapa: number;
  sombraRaio: number;
  sombraIntensidade: number;
  /** A água plana (`agua_plana`): as três faixas, do raso ao fundo, a espuma e a água barrenta. */
  aguaRasa: string;
  aguaMeio: string;
  aguaFunda: string;
  aguaEspuma: string;
  aguaTurva: string;
}

export interface ConfigEstilo {
  luz: EstiloLuz;
  pos: EstiloPos;
  atmosfera: EstiloAtmosfera;
  chao: EstiloChao;
  ceu: EstiloCeu;
  agua: EstiloAgua;
  criatura: EstiloCriatura;
  artistico: EstiloArtistico;
}

export const ESTILO_PADRAO: ConfigEstilo = {
  luz: {
    hemiCeuDia: '#9ccfae',
    hemiChaoDia: '#4f6332',
    hemiDia: 0.95,
    corSol: '#ffe0a8',
    intensidadeSol: 3.1,
    envolve: 0.15,
    envolveCostas: '#24433f',
    sombraRaio: 4,
    sombraIntensidade: 1,
    hemiCeuNublado: '#c4ced4',
    hemiChaoNublado: '#5d6660',
    corSolNeve: '#fff0dc',
    hemiCeuNeve: '#b4cbe6',
    hemiChaoNeve: '#8a97a8',
  },
  pos: {
    exposicao: 1.2,
    branco: 3,
    contraste: 1.12,
    saturacao: 1.18,
    levantarPreto: 0.04,
    tintaSombra: '#1f4f62',
    forcaSombra: 0.5,
    tintaLuz: '#ffe0a0',
    forcaLuz: 0.12,
    brumaCor: '#e6ebc4',
    brumaForca: 0.08,
    brumaInicio: 1,
    brumaFim: 18,
    luzLadoCor: '#ffcf8a',
    luzLadoForca: 0.12,
    fxaa: true,
    saturacaoNublado: 1.15,
    forcaSombraNublado: 0.25,
    saturacaoLuaCheia: 0.98,
    saturacaoLuaNova: 0.7,
    tintaSombraNoite: '#2d5b77',
    forcaSombraNoite: 0.62,
    contrasteNublado: 1.12,
    contrasteNeve: 1.1,
    contrasteNoite: 1.15,
    exposicaoNublado: 1.5,
    exposicaoDourado: 1.75,
    tintaSombraDourado: '#6e5a3c',
    forcaSombraDourado: 0.3,
    saturacaoNeve: 1.15,
    tintaSombraNeve: '#4a6f8f',
    forcaSombraNeve: 0.36,
    forcaLuzNeve: 0,
  },
  atmosfera: {
    feixesForca: 0.15,
    feixesCor: '#ffe2a6',
    feixesAltura: 8,
    feixesBrilho: 0.8,
    feixesNuvem: 0.9,
    feixesCeuLimpo: 0.6,
    feixesLuar: 0.35,
    feixesMeioDia: 0.12,
    feixesDourado: 1.6,
    feixesDouradoAte: 20,
    feixesCorManha: '#ffd877',
    feixesCorTarde: '#ff8a5c',
    nevoaCor: '#dfe9e4',
    nevoaForca: 0.5,
    nevoaMeioDia: 0.1,
    nevoaAltura: -0.2,
    nevoaDensidade: 0.6,
    nevoaVariacao: 0.85,
    nevoaEscala: 0.07,
    tiltForca: 0.7,
    tiltInicio: 3,
    tiltFim: 9,
    tiltRetrato: 0.5,
    tiltRaio: 3,
    feixesSuperficie: 0.6,
    nevoaClima: 1,
  },
  chao: {
    quente: '#ffd27a',
    frio: '#86c9b4',
    mancha: 0.7,
    manchaEscala: 0.08,
    grao: 0.1,
    terra: '#6b4e33',
    terraForca: 0.85,
    terraEscala: 0.3,
    terraLimiar: 0.7,
    gramaBase: 0.56,
    gramaPonta: 0.83,
    gramaBaseCor: '#4a7a4c',
    gramaVariacao: 0.05,
    gramaAltura: 0.8,
    gramaLargura: 0.93,
    gramaMatizEstacao: [1, 1, 0.25, 0.15],
  },
  ceu: {
    zeniteDia: '#78b4cf',
    horizonteDia: '#d9e6c8',
    bruma: '#edf0d6',
    nublado: '#8a9890',
    nubladoHorizonte: '#bfc8bd',
    nuvemSombra: '#7f99a6',
  },
  agua: {
    rasa: '#2eaa9c',
    funda: '#0c3d56',
    lodo: { rasa: '#4f8a4e', funda: '#16352c', absorcao: [1.7, 0.95, 1.7] },
    folhas: { rasa: '#3d8f70', funda: '#123a3a', absorcao: [1.9, 0.9, 1.1] },
    poca: { rasa: '#5cc0d0', funda: '#2a6a96', absorcao: [5.5, 1.5, 0.7], reflexo: 0.6, brilho: 0.45 },
    espuma: '#eaf4dc',
    espumaForca: 0.45,
    reflexo: 0.08,
    absorcao: [2.2, 0.75, 0.55],
    refracao: 1,
    causticas: 1,
    reflexoNitidez: 0.8,
    brilho: 0.3,
    turva: '#3a4024',
    absorcaoTurva: [7, 8, 11],
  },
  criatura: {
    escuro: '#22100a',
    claro: '#fffaf2',
    claroNeve: '#b3a38f',
    realce: 1,
    mancha: 0.16,
    rugosidade: 1,
  },
  artistico: {
    copaBase: 0.15,
    copaMeio: 0.5,
    copaTopo: 1.05,
    copaLisa: 0.88,
    sombraMapa: 2048,
    sombraRaio: 3,
    sombraIntensidade: 0.72,
    aguaRasa: '#5fb2cb',
    aguaMeio: '#4ea5c4',
    aguaFunda: '#4297ba',
    aguaEspuma: '#f4fbf2',
    aguaTurva: '#6f7a4e',
  },
};

const HEX = /^#[0-9a-fA-F]{6}$/;

function num(v: unknown, padrao: number, min: number, max: number): number {
  return clamp(numero(v, padrao), min, max);
}

/** Quatro números 0–1 (um por estação); lista inválida cai na reserva inteira. */
function quatro(v: unknown, padrao: [number, number, number, number]): [number, number, number, number] {
  if (!Array.isArray(v) || v.length !== 4) return [...padrao];
  return padrao.map((p, i) => num(v[i], p, 0, 1)) as [number, number, number, number];
}

function hex(v: unknown, padrao: string): string {
  return typeof v === 'string' && HEX.test(v) ? v.toLowerCase() : padrao;
}

/** Três absorções; número que falta cai no da reserva. */
const absorve = (v: unknown, padrao: CoresDaAgua['absorcao']): CoresDaAgua['absorcao'] =>
  padrao.map((p, i) => num(Array.isArray(v) ? v[i] : undefined, p, 0, 40)) as CoresDaAgua['absorcao'];
const coresDaAgua = (s: Record<string, unknown>, padrao: CoresDaAgua): CoresDaAgua =>
  ({ rasa: hex(s.rasa, padrao.rasa), funda: hex(s.funda, padrao.funda), absorcao: absorve(s.absorcao, padrao.absorcao) });

/** Lê `dados/estilo.json`; chave ausente ou inválida cai no padrão. */
export function lerEstilo(json: unknown): ConfigEstilo {
  const l = secao(json, 'luz');
  const p = secao(json, 'pos');
  const L = ESTILO_PADRAO.luz;
  const P = ESTILO_PADRAO.pos;
  const a = secao(json, 'atmosfera');
  const A = ESTILO_PADRAO.atmosfera;
  const c = secao(json, 'chao');
  const C = ESTILO_PADRAO.chao;
  const ce = secao(json, 'ceu');
  const CE = ESTILO_PADRAO.ceu;
  const ag = secao(json, 'agua');
  const AG = ESTILO_PADRAO.agua, poca = secao(ag, 'poca');
  const cr = secao(json, 'criatura');
  const CR = ESTILO_PADRAO.criatura;
  const ar = secao(json, 'artistico');
  const AR = ESTILO_PADRAO.artistico;
  return {
    luz: {
      hemiCeuDia: hex(l.hemi_ceu_dia, L.hemiCeuDia),
      hemiChaoDia: hex(l.hemi_chao_dia, L.hemiChaoDia),
      hemiDia: num(l.intensidade_hemi_dia, L.hemiDia, 0, 4),
      corSol: hex(l.cor_sol, L.corSol),
      intensidadeSol: num(l.intensidade_sol, L.intensidadeSol, 0, 6),
      envolve: num(l.envolve, L.envolve, 0, 0.6),
      envolveCostas: hex(l.envolve_cor_costas, L.envolveCostas),
      sombraRaio: num(l.sombra_raio, L.sombraRaio, 0, 12),
      sombraIntensidade: num(l.sombra_intensidade, L.sombraIntensidade, 0, 1),
      hemiCeuNublado: hex(l.hemi_ceu_nublado, L.hemiCeuNublado),
      hemiChaoNublado: hex(l.hemi_chao_nublado, L.hemiChaoNublado),
      corSolNeve: hex(l.cor_sol_neve, L.corSolNeve),
      hemiCeuNeve: hex(l.hemi_ceu_neve, L.hemiCeuNeve),
      hemiChaoNeve: hex(l.hemi_chao_neve, L.hemiChaoNeve),
    },
    pos: {
      exposicao: num(p.exposicao, P.exposicao, 0.2, 4),
      branco: num(p.branco, P.branco, 1, 20),
      contraste: num(p.contraste, P.contraste, 0.5, 2),
      saturacao: num(p.saturacao, P.saturacao, 0, 2),
      levantarPreto: num(p.levantar_preto, P.levantarPreto, 0, 0.3),
      tintaSombra: hex(p.tinta_sombra, P.tintaSombra),
      forcaSombra: num(p.forca_sombra, P.forcaSombra, 0, 1),
      tintaLuz: hex(p.tinta_luz, P.tintaLuz),
      forcaLuz: num(p.forca_luz, P.forcaLuz, 0, 1),
      brumaCor: hex(p.bruma_cor, P.brumaCor),
      brumaForca: num(p.bruma_forca, P.brumaForca, 0, 1),
      brumaInicio: num(p.bruma_inicio, P.brumaInicio, -100, 100),
      brumaFim: num(p.bruma_fim, P.brumaFim, -100, 200),
      luzLadoCor: hex(p.luz_lado_cor, P.luzLadoCor),
      luzLadoForca: num(p.luz_lado_forca, P.luzLadoForca, 0, 1),
      fxaa: typeof p.fxaa === 'boolean' ? p.fxaa : P.fxaa,
      saturacaoNublado: num(p.saturacao_nublado, P.saturacaoNublado, 0, 2),
      forcaSombraNublado: num(p.forca_sombra_nublado, P.forcaSombraNublado, 0, 1),
      saturacaoLuaCheia: num(p.saturacao_lua_cheia, P.saturacaoLuaCheia, 0, 2),
      saturacaoLuaNova: num(p.saturacao_lua_nova, P.saturacaoLuaNova, 0, 2),
      tintaSombraNoite: hex(p.tinta_sombra_noite, P.tintaSombraNoite),
      forcaSombraNoite: num(p.forca_sombra_noite, P.forcaSombraNoite, 0, 1),
      contrasteNublado: num(p.contraste_nublado, P.contrasteNublado, 0.5, 2),
      contrasteNeve: num(p.contraste_neve, P.contrasteNeve, 0.5, 2),
      contrasteNoite: num(p.contraste_noite, P.contrasteNoite, 0.5, 2),
      exposicaoNublado: num(p.exposicao_nublado, P.exposicaoNublado, 0.2, 4),
      exposicaoDourado: num(p.exposicao_dourado, P.exposicaoDourado, 0.2, 4),
      tintaSombraDourado: hex(p.tinta_sombra_dourado, P.tintaSombraDourado),
      forcaSombraDourado: num(p.forca_sombra_dourado, P.forcaSombraDourado, 0, 1),
      saturacaoNeve: num(p.saturacao_neve, P.saturacaoNeve, 0, 2),
      tintaSombraNeve: hex(p.tinta_sombra_neve, P.tintaSombraNeve),
      forcaSombraNeve: num(p.forca_sombra_neve, P.forcaSombraNeve, 0, 1),
      forcaLuzNeve: num(p.forca_luz_neve, P.forcaLuzNeve, 0, 1),
    },
    atmosfera: {
      feixesForca: num(a.feixes_forca, A.feixesForca, 0, 2),
      feixesCor: hex(a.feixes_cor, A.feixesCor),
      feixesAltura: num(a.feixes_altura, A.feixesAltura, 1, 40),
      feixesBrilho: num(a.feixes_brilho, A.feixesBrilho, 0, 4),
      feixesNuvem: num(a.feixes_nuvem, A.feixesNuvem, 0, 1),
      feixesCeuLimpo: num(a.feixes_ceu_limpo, A.feixesCeuLimpo, 0, 1),
      feixesLuar: num(a.feixes_luar, A.feixesLuar, 0, 1),
      feixesMeioDia: num(a.feixes_meio_dia, A.feixesMeioDia, 0, 1),
      feixesDourado: num(a.feixes_dourado, A.feixesDourado, 0, 4),
      feixesDouradoAte: num(a.feixes_dourado_ate, A.feixesDouradoAte, 2, 60),
      feixesCorManha: hex(a.feixes_cor_manha, A.feixesCorManha),
      feixesCorTarde: hex(a.feixes_cor_tarde, A.feixesCorTarde),
      nevoaCor: hex(a.nevoa_cor, A.nevoaCor),
      nevoaForca: num(a.nevoa_forca, A.nevoaForca, 0, 1),
      nevoaMeioDia: num(a.nevoa_meio_dia, A.nevoaMeioDia, 0, 1),
      nevoaAltura: num(a.nevoa_altura, A.nevoaAltura, -10, 20),
      nevoaDensidade: num(a.nevoa_densidade, A.nevoaDensidade, 0, 5),
      nevoaVariacao: num(a.nevoa_variacao, A.nevoaVariacao, 0, 1),
      nevoaEscala: num(a.nevoa_escala, A.nevoaEscala, 0.005, 1),
      tiltForca: num(a.tilt_forca, A.tiltForca, 0, 1),
      tiltInicio: num(a.tilt_inicio, A.tiltInicio, 0, 100),
      tiltFim: num(a.tilt_fim, A.tiltFim, 0, 200),
      tiltRetrato: num(a.tilt_retrato, A.tiltRetrato, 0, 1),
      tiltRaio: num(a.tilt_raio, A.tiltRaio, 0, 8),
      feixesSuperficie: num(a.feixes_superficie, A.feixesSuperficie, 0, 2),
      nevoaClima: num(a.nevoa_clima, A.nevoaClima, 0, 1),
    },
    chao: {
      quente: hex(c.quente, C.quente),
      frio: hex(c.frio, C.frio),
      mancha: num(c.mancha, C.mancha, 0, 1),
      manchaEscala: num(c.mancha_escala, C.manchaEscala, 0.002, 1),
      grao: num(c.grao, C.grao, 0, 1),
      terra: hex(c.terra, C.terra),
      terraForca: num(c.terra_forca, C.terraForca, 0, 1),
      terraEscala: num(c.terra_escala, C.terraEscala, 0.005, 2),
      terraLimiar: num(c.terra_limiar, C.terraLimiar, 0, 1),
      gramaBase: num(c.grama_base, C.gramaBase, 0, 2),
      gramaPonta: num(c.grama_ponta, C.gramaPonta, 0, 2),
      gramaBaseCor: hex(c.grama_base_cor, C.gramaBaseCor),
      gramaVariacao: num(c.grama_variacao, C.gramaVariacao, 0, 1),
      gramaAltura: num(c.grama_altura, C.gramaAltura, 0.3, 1.5),
      gramaLargura: num(c.grama_largura, C.gramaLargura, 0.5, 3),
      gramaMatizEstacao: quatro(c.grama_matiz_estacao, C.gramaMatizEstacao),
    },
    ceu: {
      zeniteDia: hex(ce.zenite_dia, CE.zeniteDia),
      horizonteDia: hex(ce.horizonte_dia, CE.horizonteDia),
      bruma: hex(ce.bruma, CE.bruma),
      nublado: hex(ce.nublado, CE.nublado),
      nubladoHorizonte: hex(ce.nublado_horizonte, CE.nubladoHorizonte),
      nuvemSombra: hex(ce.nuvem_sombra, CE.nuvemSombra),
    },
    agua: {
      ...coresDaAgua(ag, AG),
      lodo: coresDaAgua(secao(ag, 'lodo'), AG.lodo),
      folhas: coresDaAgua(secao(ag, 'folhas'), AG.folhas),
      poca: {
        ...coresDaAgua(poca, AG.poca),
        reflexo: num(poca.reflexo, AG.poca.reflexo, 0, 2),
        brilho: num(poca.brilho, AG.poca.brilho, 0, 3),
      },
      espuma: hex(ag.espuma, AG.espuma),
      espumaForca: num(ag.espuma_forca, AG.espumaForca, 0, 1),
      reflexo: num(ag.reflexo, AG.reflexo, 0, 2),
      refracao: num(ag.refracao, AG.refracao, 0, 3),
      causticas: num(ag.causticas, AG.causticas, 0, 3),
      reflexoNitidez: num(ag.reflexo_nitidez, AG.reflexoNitidez, 0, 1),
      brilho: num(ag.brilho, AG.brilho, 0, 3),
      turva: hex(ag.turva, AG.turva),
      absorcaoTurva: absorve(ag.absorcao_turva, AG.absorcaoTurva),
    },
    criatura: {
      escuro: hex(cr.escuro, CR.escuro),
      claro: hex(cr.claro, CR.claro),
      claroNeve: hex(cr.claro_neve, CR.claroNeve),
      realce: num(cr.realce, CR.realce, 0, 2),
      mancha: num(cr.mancha, CR.mancha, 0, 0.5),
      rugosidade: num(cr.rugosidade, CR.rugosidade, 0.6, 1),
    },
    artistico: {
      copaBase: num(ar.copa_base, AR.copaBase, 0, 2),
      copaMeio: num(ar.copa_meio, AR.copaMeio, 0, 2),
      copaTopo: num(ar.copa_topo, AR.copaTopo, 0, 2),
      copaLisa: num(ar.copa_lisa, AR.copaLisa, 0, 1),
      sombraMapa: num(ar.sombra_mapa, AR.sombraMapa, 512, 4096),
      sombraRaio: num(ar.sombra_raio, AR.sombraRaio, 0, 12),
      sombraIntensidade: num(ar.sombra_intensidade, AR.sombraIntensidade, 0, 1),
      aguaRasa: hex(ar.agua_rasa, AR.aguaRasa),
      aguaMeio: hex(ar.agua_meio, AR.aguaMeio),
      aguaFunda: hex(ar.agua_funda, AR.aguaFunda),
      aguaEspuma: hex(ar.agua_espuma, AR.aguaEspuma),
      aguaTurva: hex(ar.agua_turva, AR.aguaTurva),
    },
  };
}

/**
 * Feixes pela hora do sol (E2, revisão de 2026-12-10): o feixe é tempero, não
 * base. Com o sol alto vale só `feixesMeioDia` da força; na hora dourada
 * (sol entre o horizonte e `feixesDouradoAte` graus) sobe a `feixesDourado`.
 * `dourado` (0–1) diz quanto da cor vem da manhã/tarde em vez de `feixesCor`.
 * Abaixo do horizonte o feixe some (o resto da força já cai com a luz).
 * A névoa baixa segue a mesma hora: `nevoa` (0–1) multiplica `nevoaForca`,
 * cheia na hora dourada e `nevoaMeioDia` com sol alto ou à noite; só se vê com névoa no ar (`nevoaBaixa`).
 */
export function feixesDoHorario(
  elevacaoSol: number,
  a: EstiloAtmosfera
): { fator: number; dourado: number; nevoa: number } {
  const dourado = (1 - smoothstep(a.feixesDouradoAte * 0.35, a.feixesDouradoAte, elevacaoSol)) * smoothstep(-2, 1, elevacaoSol);
  const fator = a.feixesMeioDia + (a.feixesDourado - a.feixesMeioDia) * dourado;
  const nevoa = a.nevoaMeioDia + (1 - a.nevoaMeioDia) * dourado;
  return { fator: fator * smoothstep(-3, 0, elevacaoSol), dourado, nevoa };
}

/** O estado do mundo que muda a cor da tela, cada peso de 0 a 1 e contínuo. */
export interface EstadoDaCor {
  /** Hora dourada (`feixesDoHorario`). */
  dourado: number;
  /** Neve no chão em volta dela (`neveNaVista`). */
  neve: number;
  /** Céu fechado: chuva, neve caindo, nublado. */
  fechado: number;
  /** Quanto é noite e quanto dela está sem lua. */
  noite: number;
  semLua: number;
}

/** A cor da tela de um quadro, já misturada. */
export interface CorDaTela {
  exposicao: number;
  contraste: number;
  saturacao: number;
  forcaSombra: number;
  forcaLuz: number;
}

/**
 * A cor da tela no estado `q`, em `saida` (sem alocar por quadro): parte do sol limpo
 * e vai, em ordem, à hora dourada, à neve no chão, ao céu fechado e à noite. O de
 * baixo da lista vence, e entre dois estados tudo anda em reta. A neve não mexe na
 * exposição: a tela clarearia e escureceria conforme ela anda na beira do nevado. A
 * tinta da luz só muda com a neve. De noite o olho perde a cor, e mais sem lua,
 * quando o azul das flores e da água acenderia.
 */
export function corDaTela(p: EstiloPos, q: EstadoDaCor, saida: CorDaTela): CorDaTela {
  const mix = (a: number, b: number, k: number): number => a + (b - a) * k;
  const { dourado, neve, fechado, noite, semLua } = q;
  saida.exposicao = mix(mix(mix(p.exposicao, p.exposicaoDourado, dourado), p.exposicaoNublado, fechado), p.exposicao, noite);
  saida.contraste = mix(mix(mix(p.contraste, p.contrasteNeve, neve), p.contrasteNublado, fechado), p.contrasteNoite, noite);
  saida.saturacao = mix(mix(mix(p.saturacao, p.saturacaoNeve, neve), p.saturacaoNublado, fechado), p.saturacaoLuaCheia, noite)
    + (p.saturacaoLuaNova - p.saturacaoLuaCheia) * semLua;
  saida.forcaSombra = mix(mix(mix(mix(p.forcaSombra, p.forcaSombraDourado, dourado), p.forcaSombraNeve, neve), p.forcaSombraNublado, fechado), p.forcaSombraNoite, noite);
  saida.forcaLuz = mix(p.forcaLuz, p.forcaLuzNeve, neve);
  return saida;
}

/** A média da neve em volta em que a cor da neve começa e em que é cheia: metade da vista pode ser água. */
const NEVE_NA_VISTA = [0.06, 0.45] as const;
/** Até onde se olha a neve (u), um pouco além do chão que a tela mostra, e a distância entre as amostras. */
const NEVE_RAIO = 18, NEVE_PASSO = 4;
/**
 * Quanto a vista está nevada (0–1): a média da neve do chão em volta de `(x, z)`, que
 * pesa menos quanto mais longe. As amostras são presas ao mundo: andando, só o peso
 * delas muda, e a borda do nevado passa sem degrau.
 */
export function neveNaVista(neveEm: (x: number, z: number) => number, x: number, z: number): number {
  let soma = 0, pesos = 0;
  for (let i = Math.ceil((x - NEVE_RAIO) / NEVE_PASSO); i * NEVE_PASSO < x + NEVE_RAIO; i++) {
    for (let j = Math.ceil((z - NEVE_RAIO) / NEVE_PASSO); j * NEVE_PASSO < z + NEVE_RAIO; j++) {
      const px = i * NEVE_PASSO, pz = j * NEVE_PASSO, peso = NEVE_RAIO - Math.hypot(px - x, pz - z);
      if (peso <= 0) continue;
      soma += peso * neveEm(px, pz);
      pesos += peso;
    }
  }
  return smoothstep(NEVE_NA_VISTA[0], NEVE_NA_VISTA[1], soma / pesos);
}

/** Em quanto tempo (s) a cor acompanha a neve em volta, e o passo (u) num quadro só que já é um salto. */
const NEVE_NA_COR_S = 1.5, NEVE_SALTO = 6;
/** A neve na vista de quadro em quadro: anda macia, e no primeiro quadro ou depois de um salto já chega certa. */
export class NeveDaVista {
  private valor = 0;
  private x = Infinity;
  private z = Infinity;

  passo(neveEm: (x: number, z: number) => number, x: number, z: number, dt: number): number {
    const alvo = neveNaVista(neveEm, x, z), salto = !(Math.hypot(x - this.x, z - this.z) < NEVE_SALTO);
    this.x = x;
    this.z = z;
    this.valor = salto ? alvo : this.valor + (alvo - this.valor) * (1 - Math.exp(-dt / NEVE_NA_COR_S));
    return this.valor;
  }
}
