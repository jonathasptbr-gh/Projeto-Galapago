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
}

export const PERFIS: Readonly<Record<NomeQualidade, PerfilQualidade>> = {
  alta: { dpr: 2, feixes: true, tiltShift: true, sombraMapa: 4096, fxaa: true, particulas: 'ligado', refracaoAgua: true, causticas: true },
  media: { dpr: 1.5, feixes: false, tiltShift: false, sombraMapa: 2048, fxaa: true, particulas: 'ligado', refracaoAgua: false, causticas: true },
  baixa: { dpr: 1, feixes: false, tiltShift: false, sombraMapa: 2048, fxaa: false, particulas: 'reduzido', refracaoAgua: false, causticas: false },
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
