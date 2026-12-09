/**
 * ESTILO VISUAL (E1 da adaptação, `docs/conceito/estilo.md`) — leitura pura
 * de `dados/estilo.json`, sem DOM nem `three`, para ser testada em Node.
 *
 * O jogo tem dois visuais enquanto a adaptação durar: o ANTIGO (como era até
 * 2026-12-09) e o NOVO (luz quente, sombra colorida e macia, luz envolvente,
 * gradação, bruma por profundidade e FXAA). A escolha vem, em ordem, de
 * `?estilo=novo|antigo` na URL, da chave salva nas opções e do `padrao` dos
 * dados. Só a aparência muda: nada daqui entra na simulação.
 */

export type NomeEstilo = 'novo' | 'antigo';

/** Luz do cenário no estilo novo (substitui os números do calendário de dia). */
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
}

/** Passe de tela cheia no estilo novo (`render.ts`). */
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
}

export interface ConfigEstilo {
  padrao: NomeEstilo;
  luz: EstiloLuz;
  pos: EstiloPos;
}

export const ESTILO_PADRAO: ConfigEstilo = {
  padrao: 'novo',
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
  },
  pos: {
    exposicao: 1.2,
    branco: 3,
    contraste: 1.15,
    saturacao: 1.25,
    levantarPreto: 0.04,
    tintaSombra: '#2a6650',
    forcaSombra: 0.45,
    tintaLuz: '#ffe0a0',
    forcaLuz: 0.12,
    brumaCor: '#e6ebc4',
    brumaForca: 0.18,
    brumaInicio: 1,
    brumaFim: 18,
    luzLadoCor: '#ffcf8a',
    luzLadoForca: 0.12,
    fxaa: true,
  },
};

const HEX = /^#[0-9a-fA-F]{6}$/;

function num(v: unknown, padrao: number, min: number, max: number): number {
  return typeof v === 'number' && Number.isFinite(v) ? Math.max(min, Math.min(max, v)) : padrao;
}

function hex(v: unknown, padrao: string): string {
  return typeof v === 'string' && HEX.test(v) ? v.toLowerCase() : padrao;
}

function obj(v: unknown): Record<string, unknown> {
  return v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
}

/** Lê `dados/estilo.json`; chave ausente ou inválida cai no padrão. */
export function lerEstilo(json: unknown): ConfigEstilo {
  const raiz = obj(json);
  const l = obj(raiz.luz);
  const p = obj(raiz.pos);
  const L = ESTILO_PADRAO.luz;
  const P = ESTILO_PADRAO.pos;
  return {
    padrao: raiz.padrao === 'antigo' ? 'antigo' : 'novo',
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
    },
  };
}

/**
 * Estilo de partida: `?estilo=` na URL vence (capturas e comparação), depois
 * a escolha salva nas opções, depois o padrão dos dados.
 */
export function estiloInicial(busca: string, salvo: string | null, padrao: NomeEstilo): NomeEstilo {
  const daUrl = new URLSearchParams(busca).get('estilo');
  if (daUrl === 'novo' || daUrl === 'antigo') return daUrl;
  if (salvo === 'novo' || salvo === 'antigo') return salvo;
  return padrao;
}
