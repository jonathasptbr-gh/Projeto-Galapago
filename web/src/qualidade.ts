/**
 * MODO E RESOLUÇÃO — leitura pura, sem DOM nem `three`.
 *
 * O menu só tem o MODO (operador, 2026-12-16): `MODO: NATURAL` ↔
 * `MODO: ARTÍSTICO (EM CONSTRUÇÃO)`, salvo em `galapago-modo` (`?modo=` vence).
 * NATURAL é o `PERFIL` inteiro (padrão). ARTÍSTICO parte dele com a copa em
 * massa, a sombra simples e a água plana (`estilo.json` › `artistico`); faltam os cortes (AC11b).
 */

/**
 * Reflexo da água: `cena` tem o espelho de plantas nos rios e lagos (`agua_espelho`)
 * e o animal também na poça e na cheia, com o céu pintado no resto; `ceu` só pinta o céu.
 */
export type ModoReflexo = 'cena' | 'ceu';

export interface Perfil {
  /** Pixels do desenho por pixel CSS, antes da trava em 720p (`dprTravado`). */
  dpr: number;
  /** Lado do mapa de sombra do sol, em texels. */
  sombraMapa: number;
  /** Água A2: refração do leito (cópia da cena por quadro) e cáusticas no raso. */
  refracaoAgua: boolean;
  causticas: boolean;
  /** O que a água reflete (ver `ModoReflexo`). */
  reflexoAgua: ModoReflexo;
}

/** O perfil do jogo, um só; o que muda por modo está em `perfilDoModo` e `ladoDoMapaDeSombra`. */
export const PERFIL: Readonly<Perfil> = { dpr: 2, sombraMapa: 4096, refracaoAgua: true, causticas: true, reflexoAgua: 'cena' };

/** O lado que dá a densidade do mapa de sombra: o do perfil ou, no ARTÍSTICO, o dele (`estilo.json`), se for menor. */
export function ladoDoMapaDeSombra(modo: NomeModo, artistico: { sombraMapa: number }): number {
  return modo === 'artistico' ? Math.min(PERFIL.sombraMapa, artistico.sombraMapa) : PERFIL.sombraMapa;
}

/** O perfil no modo: a água plana do ARTÍSTICO não lê o fundo, não tem cáustica nem reflete nada. */
export function perfilDoModo(modo: NomeModo): Readonly<Perfil> {
  return modo === 'artistico' ? { ...PERFIL, refracaoAgua: false, causticas: false, reflexoAgua: 'ceu' } : PERFIL;
}

/** O modo do menu: Natural (o `PERFIL` inteiro) ou Artístico (copa em massa, sombra simples e água plana). */
export type NomeModo = 'natural' | 'artistico';

export const CHAVE_MODO = 'galapago-modo';

export const ROTULO_MODO: Readonly<Record<NomeModo, string>> = {
  natural: 'MODO: NATURAL',
  artistico: 'MODO: ARTÍSTICO (EM CONSTRUÇÃO)',
};

function modoValido(v: string | null): v is NomeModo {
  return v === 'natural' || v === 'artistico';
}

/** `?modo=` vence, depois o guardado, depois NATURAL. */
export function modoInicial(busca: string, salvo: string | null): NomeModo {
  const daUrl = new URLSearchParams(busca).get('modo');
  if (modoValido(daUrl)) return daUrl;
  if (modoValido(salvo)) return salvo;
  return 'natural';
}

export function proximoModo(m: NomeModo): NomeModo {
  return m === 'natural' ? 'artistico' : 'natural';
}

/**
 * RESOLUÇÃO TRAVADA EM 720p (operador, 2026-12-16; substitui o slider da
 * 0.1.41): o lado MENOR do desenho tem no máximo 720 px, na proporção da tela
 * (no S24 em pé, 720 × 1470 no lugar de 822 × 1678). A meia unidade garante
 * que o `Math.floor` do three dê 720, não 719.
 */
export const LADO_MENOR_MAX = 720;

/**
 * D-L9: o FXAA (9 amostras por pixel) sai quando a cena já tem 2 pixels ou
 * mais por pixel CSS: o serrilhado nessa densidade some no celular. O jogo em
 * 720p (1,75 no S24) tem FXAA.
 */
export function pedeFxaa(densidade: number): boolean {
  return densidade < 2;
}

/** O `dpr` do perfil, com o lado menor do desenho travado em `LADO_MENOR_MAX`. */
export function dprTravado(dprPerfil: number, cssW: number, cssH: number): number {
  const menor = Math.max(1, Math.min(cssW, cssH));
  const teto = Math.round(((LADO_MENOR_MAX + 0.5) / menor) * 10000) / 10000;
  return Math.min(dprPerfil, teto);
}
