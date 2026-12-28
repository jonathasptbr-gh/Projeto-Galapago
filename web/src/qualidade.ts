/**
 * MODO E PERFIS DE QUALIDADE (E8 do estilo) — leitura pura, sem DOM nem `three`.
 *
 * O menu só tem o MODO (operador, 2026-12-16): `MODO: NATURAL` ↔
 * `MODO: ARTÍSTICO (EM CONSTRUÇÃO)`, salvo em `galapago-modo` (`?modo=` vence).
 * NATURAL é o perfil ALTA (padrão). ARTÍSTICO é o mesmo perfil com a copa em
 * massa, a sombra simples e a água plana (`estilo.json` › `artistico`); faltam os cortes (AC11b).
 *
 * Os perfis ALTA, MÉDIA e BAIXA continuam no código para os testes e o TESTE
 * DE GPU, fora do menu: `?qualidade=alta|media|baixa` na URL. MÉDIA e BAIXA
 * cortam o que mais pesa na GPU do celular; trocar de perfil só mexe em
 * uniforms, resolução e tamanho do mapa de sombra (nenhum programa novo). Sem
 * `?qualidade=`, o perfil é ALTA.
 */

export type NomeQualidade = 'alta' | 'media' | 'baixa';

/**
 * Reflexo da água: `cena` tem o espelho de plantas nos rios e lagos (`agua_espelho`)
 * e o animal também na poça e na cheia, com o céu pintado no resto; `ceu` só pinta o céu.
 */
export type ModoReflexo = 'cena' | 'ceu';

export interface PerfilQualidade {
  /** Pixels do desenho por pixel CSS. */
  dpr: number;
  /** Feixes de luz (no ar e na superfície) e tilt-shift: o passe em meia resolução. */
  feixes: boolean;
  tiltShift: boolean;
  /** Lado do mapa de sombra do sol, em texels. */
  sombraMapa: number;
  fxaa: boolean;
  /** Partículas de chuva, neve e folhas: contagem cheia ou `escala_baixa`. */
  particulas: 'ligado' | 'reduzido';
  /** Água A2: refração do leito (cópia da cena por quadro) e cáusticas no raso. */
  refracaoAgua: boolean;
  causticas: boolean;
  /** O que a água reflete (ver `ModoReflexo`). */
  reflexoAgua: ModoReflexo;
  /**
   * Água A5 (fluidez): correnteza, corredeiras e rastro da criatura valem em
   * todos; o perfil corta as camadas de anéis de chuva, quantos obstáculos
   * (rocha/tronco) ganham anéis e as marolas do lago.
   */
  fluidezAgua: FluidezAgua;
  /** A5d: teto de gotas vivas / gotas por contato, sem recompilar material. */
  respingosAgua: { max: number; gotas: number };
  /**
   * T3: copas de ramos texturizados e billboards de volume (`flora_t3.bin`).
   * Custa ~2× de pintura na copa (recorte por alfa); a BAIXA fica com as
   * copas opacas do estilo (decisão do operador, 2026-12-14).
   */
  folhagemT3: boolean;
}

export interface FluidezAgua {
  /** Camadas de anéis de chuva (0–2). */
  aneisChuva: number;
  /** Rochas/troncos com anéis, os mais perto da criatura (0–12). */
  obstaculos: number;
  /** Epicentros fixos, os mais recentes do histórico (6/12/24). */
  epicentros: number;
  marolas: boolean;
}

export const PERFIS: Readonly<Record<NomeQualidade, PerfilQualidade>> = {
  alta: { dpr: 2, feixes: true, tiltShift: true, sombraMapa: 4096, fxaa: true, particulas: 'ligado', refracaoAgua: true, causticas: true, reflexoAgua: 'cena', fluidezAgua: { aneisChuva: 2, obstaculos: 12, epicentros: 24, marolas: true }, respingosAgua: { max: 96, gotas: 6 }, folhagemT3: true },
  media: { dpr: 1.5, feixes: false, tiltShift: false, sombraMapa: 2048, fxaa: true, particulas: 'ligado', refracaoAgua: false, causticas: true, reflexoAgua: 'ceu', fluidezAgua: { aneisChuva: 1, obstaculos: 6, epicentros: 12, marolas: true }, respingosAgua: { max: 48, gotas: 4 }, folhagemT3: true },
  baixa: { dpr: 1, feixes: false, tiltShift: false, sombraMapa: 2048, fxaa: false, particulas: 'reduzido', refracaoAgua: false, causticas: false, reflexoAgua: 'ceu', fluidezAgua: { aneisChuva: 1, obstaculos: 0, epicentros: 6, marolas: false }, respingosAgua: { max: 24, gotas: 2 }, folhagemT3: false },
};

/** O lado que dá a densidade do mapa de sombra: o do perfil ou, no ARTÍSTICO, o dele (`estilo.json`), se for menor. */
export function ladoDoMapaDeSombra(p: Pick<PerfilQualidade, 'sombraMapa'>, modo: NomeModo, artistico: { sombraMapa: number }): number {
  return modo === 'artistico' ? Math.min(p.sombraMapa, artistico.sombraMapa) : p.sombraMapa;
}

/** O perfil no modo: a água plana do ARTÍSTICO não lê o fundo, não tem cáustica nem reflete nada. */
export function perfilDoModo(p: PerfilQualidade, modo: NomeModo): PerfilQualidade {
  return modo === 'artistico' ? { ...p, refracaoAgua: false, causticas: false, reflexoAgua: 'ceu' } : p;
}

function valida(v: string | null): v is NomeQualidade {
  return v === 'alta' || v === 'media' || v === 'baixa';
}

/** `?qualidade=` escolhe o perfil; sem ela, ALTA. */
export function qualidadeInicial(busca: string): NomeQualidade {
  const daUrl = new URLSearchParams(busca).get('qualidade');
  return valida(daUrl) ? daUrl : 'alta';
}

/** O modo do menu: Natural (o perfil ALTA) ou Artístico (copa em massa, sombra simples e água plana). */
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
 * (no S24 em pé, 720 × 1470 no lugar de 822 × 1678). O perfil que já desenha
 * menos (MÉDIA, BAIXA) segue com o dele. A meia unidade garante que o
 * `Math.floor` do three dê 720, não 719.
 */
export const LADO_MENOR_MAX = 720;

/** O `dpr` do perfil, com o lado menor do desenho travado em `LADO_MENOR_MAX`. */
export function dprTravado(dprPerfil: number, cssW: number, cssH: number): number {
  const menor = Math.max(1, Math.min(cssW, cssH));
  const teto = Math.round(((LADO_MENOR_MAX + 0.5) / menor) * 10000) / 10000;
  return Math.min(dprPerfil, teto);
}
