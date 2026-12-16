/**
 * PERFIS DE QUALIDADE (E8 do estilo) — leitura pura, sem DOM nem `three`.
 *
 * Um botão nas opções alterna ALTA → MÉDIA → BAIXA. ALTA é o visual cheio
 * (padrão); MÉDIA e BAIXA cortam o que mais pesa na GPU do celular. Toda troca
 * vale na hora e só mexe em uniforms, resolução e tamanho do mapa de sombra:
 * nenhum programa WebGL novo. A escolha fica salva no aparelho e
 * `?qualidade=alta|media|baixa` na URL vence (capturas e comparação).
 */

export type NomeQualidade = 'alta' | 'media' | 'baixa';

/**
 * Reflexo da água (A3): `cheio` marcha o raio refletido na cena da tela
 * (árvores, troncos, criatura) e usa o céu pintado onde ele sai dela;
 * `reduzido` marcha um raio curto, com menos refino e sem desfoque; `ceu` só pinta o
 * céu (sem cópia da cena nem profundidade).
 */
export type ModoReflexo = 'cheio' | 'reduzido' | 'ceu';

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
  /** Água A3: o reflexo por tela (ver `ModoReflexo`). */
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
   * T3: copas de ramos texturizados e billboards de volume (`flora_t3.json`).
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
  alta: { dpr: 2, feixes: true, tiltShift: true, sombraMapa: 4096, fxaa: true, particulas: 'ligado', refracaoAgua: true, causticas: true, reflexoAgua: 'cheio', fluidezAgua: { aneisChuva: 2, obstaculos: 12, epicentros: 24, marolas: true }, respingosAgua: { max: 96, gotas: 6 }, folhagemT3: true },
  media: { dpr: 1.5, feixes: false, tiltShift: false, sombraMapa: 2048, fxaa: true, particulas: 'ligado', refracaoAgua: false, causticas: true, reflexoAgua: 'ceu', fluidezAgua: { aneisChuva: 1, obstaculos: 6, epicentros: 12, marolas: true }, respingosAgua: { max: 48, gotas: 4 }, folhagemT3: true },
  baixa: { dpr: 1, feixes: false, tiltShift: false, sombraMapa: 2048, fxaa: false, particulas: 'reduzido', refracaoAgua: false, causticas: false, reflexoAgua: 'ceu', fluidezAgua: { aneisChuva: 1, obstaculos: 0, epicentros: 6, marolas: false }, respingosAgua: { max: 24, gotas: 2 }, folhagemT3: false },
};

export const ROTULO_QUALIDADE: Readonly<Record<NomeQualidade, string>> = {
  alta: 'ALTA',
  media: 'MÉDIA',
  baixa: 'BAIXA',
};

const ORDEM: readonly NomeQualidade[] = ['alta', 'media', 'baixa'];

function valida(v: string | null): v is NomeQualidade {
  return v === 'alta' || v === 'media' || v === 'baixa';
}

/** `?qualidade=` vence, depois a escolha salva, depois ALTA. */
export function qualidadeInicial(busca: string, salvo: string | null): NomeQualidade {
  const daUrl = new URLSearchParams(busca).get('qualidade');
  if (valida(daUrl)) return daUrl;
  if (valida(salvo)) return salvo;
  return 'alta';
}

/** O botão das opções: ALTA → MÉDIA → BAIXA → ALTA. */
export function proximaQualidade(q: NomeQualidade): NomeQualidade {
  return ORDEM[(ORDEM.indexOf(q) + 1) % ORDEM.length];
}

/**
 * ESCALA DE RESOLUÇÃO (slider em IMAGEM E DESEMPENHO, operador, 2026-12-16):
 * multiplica o `dpr` do perfil, de 50 % a 100 % em passos de 5 % (ALTA: 1× a
 * 2×). 100 % é o de sempre; o TESTE DE GPU mediu 1,5× poupando ~21 %.
 */
export const ESCALA_RES_MIN = 0.5;
export const ESCALA_RES_MAX = 1;
export const ESCALA_RES_PADRAO = 1;

/** Valor salvo ou do slider → escala válida (passo 0,05; inválido → 100 %). */
export function escalaResolucao(valor: unknown): number {
  const n = typeof valor === 'string' ? Number(valor.trim() || NaN) : typeof valor === 'number' ? valor : NaN;
  if (!Number.isFinite(n)) return ESCALA_RES_PADRAO;
  const c = Math.min(ESCALA_RES_MAX, Math.max(ESCALA_RES_MIN, n));
  return Math.round(c * 20) / 20;
}

/** O `dpr` do perfil com a escala, arredondado a 0,01 (nunca abaixo de 0,5). */
export function dprComEscala(dprPerfil: number, escala: number): number {
  return Math.max(0.5, Math.round(dprPerfil * escalaResolucao(escala) * 100) / 100);
}
