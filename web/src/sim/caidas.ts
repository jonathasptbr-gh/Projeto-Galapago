/**
 * R6 (conceito fechado em 2026-12-17) — ÁRVORES CAÍDAS EM DOIS TIPOS: a regra
 * do mapa e as consultas do jogo. Puro e determinístico (sem `three`, sem
 * `Math.random`).
 *
 * - **Tipo** (`caidaRecente`): cada caída do chão da mata nasce recente (1
 *   para cada 3 antigas, `PROPORCAO_RECENTE`) ou antiga pelo hash da célula,
 *   e fica assim — não envelhece. As do rio (R6 de antes, `troncosNaCurva`)
 *   são sempre antigas: o tronco velho que a cheia deitou.
 * - **Forma** (`formasDeCaidas`): o eixo do tronco no mundo (ponta da raiz →
 *   ponta), o raio, a altura do topo e, na recente, a elipse da copa deitada.
 *   É o que o R7 (obstáculo: contorna ou pula) lê; aqui não há colisão — o
 *   colisor (`sim/contato.ts`) sai do mesmo `eixoDaCaida` (B44a).
 * - **Abrigo** (`abrigoDeCaidas`): debaixo da copa da recente, ou encostada
 *   no tronco, conta como lugar bom para dormir e se esconder.
 * - **Ponte** (`ponteDeCaidas`): o tronco sobre a água ou sobre uma vala (o
 *   chão some embaixo dele) é chão: ela anda por cima.
 * - **Habitat** (`troncoAntigoEm`): larvas e insetos no tronco antigo (E3d).
 */
import { COMPRIMENTO_CAIDO, COPA_CAIDA, PREFIXO_RECENTE, RECENTE } from './caidos_malha';
import { PRATO, eixoDeitadoEm, formaDaCaida, troncoDaRecente, type CopaNoChao } from './arvore_deitada';
import { PORTE_NOVA, coberturaDaFolha, folhagemDaMalha, type FolhagemDaEspecie } from './folhas_especie';
import { clamp01, hash2 } from './mapa/ruido';
import caidasJson from '../../../dados/caidas.json';

/**
 * B49: a densidade das caídas e a raridade da ponte (`dados/caidas.json`):
 * a chance por célula no chão da mata e a fração das caídas do chão que
 * ficam quando deitariam sobre água ou vala (a dos troncos do rio,
 * `rio.prob`, é lida por `mapa/beira_mata`).
 */
export const CAIDAS_DADOS = {
  probChao: caidasJson.chao.prob_celula,
  proporcaoRecente: caidasJson.chao.proporcao_recente,
  chancePonte: caidasJson.ponte.chance,
} as const;

/** 1 recente para cada 3 antigas. */
export const PROPORCAO_RECENTE = CAIDAS_DADOS.proporcaoRecente;
const SAL_PONTE = 47023;

/**
 * B49: a caída da célula (wx, wz) que deitaria sobre água ou vala (seria
 * ponte) fica? Só `CAIDAS_DADOS.chancePonte` delas, pelo hash da célula.
 */
export function ponteFica(wx: number, wz: number): boolean {
  return hash2(wx, wz, SAL_PONTE) < CAIDAS_DADOS.chancePonte;
}
const SAL_CAIDA = 47017;

export type TipoCaida = 'recente' | 'antiga';

/** A regra do mapa: a caída da célula (wx, wz) nasce recente? */
export function caidaRecente(wx: number, wz: number): boolean {
  return hash2(wx, wz, SAL_CAIDA) < PROPORCAO_RECENTE;
}

/**
 * Raio médio do tronco de cada malha (u, escala 1; o frozen `Troncos_caidos`
 * já vem com a `ESCALA_CAIDO` na escala da instância).
 */
export const RAIO_CAIDO: Readonly<Record<string, number>> = {
  Troncos_caidos: 0.27,
  Troncos_caidos_1: 0.11,
  Troncos_caidos_2: 0.14,
  Troncos_caidos_3: 0.16,
  [`${PREFIXO_RECENTE}_0`]: (RECENTE.raio + RECENTE.ponta) / 2,
};

/**
 * As raízes de pé na ponta da caída (u, escala 1), vistas de cima: uma cápsula
 * atravessada no eixo, com o centro em `x`, o meio comprimento e o raio, e a
 * altura. É a parte cheia da malha; a ponta fina das raízes passa dela.
 */
export const RAIZES_CAIDO: Readonly<Record<string, { x: number; meio: number; raio: number; altura: number }>> = {
  Troncos_caidos_2: { x: -0.02, meio: 0.3, raio: 0.2, altura: 0.6 },
  [`${PREFIXO_RECENTE}_0`]: { x: -0.22, meio: 0.5, raio: 0.32, altura: PRATO.y + PRATO.raio * PRATO.achata },
};

/** O topo do tronco da recente (u, escala 1) em pontos iguais do pé à ponta: a touceira o ergue no pé. */
export const TOPOS_RECENTE: readonly number[] = Array.from({ length: 10 }, (_, k) => {
  const t = k / 9;
  return eixoDeitadoEm(t * RECENTE.comprimento) + RECENTE.raio + (RECENTE.ponta - RECENTE.raio) * t;
});

/** O que o plano diz de um tronco caído (o `ItemFlora` serve). */
export interface ItemCaida {
  tipo: string;
  malha: string;
  x: number;
  y: number;
  z: number;
  giro: number;
  escala: readonly number[];
  inclina?: readonly [number, number, number] | number[];
  caida?: TipoCaida;
  /** RT5b: a copa deitada da espécie vista de cima (escala 1); sem ela, a medida única de `COPA_CAIDA`. */
  copaVista?: CopaNoChao;
}

/** A forma de uma caída no mundo (u). */
export interface FormaCaida {
  tipo: TipoCaida;
  /** O eixo do tronco: da ponta da raiz (0) à ponta (1), no centro da seção. */
  x0: number; y0: number; z0: number;
  x1: number; y1: number; z1: number;
  /** Raio do tronco (u, médio). */
  raio: number;
  /** Altura do topo do tronco acima do chão onde ele deita (u): 2 × raio. */
  altura: number;
  /** Recente: a elipse da copa deitada (centro, rumo do tronco, meios eixos) e a folhagem da espécie. */
  copa?: { x: number; z: number; dx: number; dz: number; a: number; b: number; folhagem: FolhagemDaEspecie };
}

/**
 * B44(a): o tronco de uma caída visto de cima — a ponta da raiz (`x`, `z`), o
 * rumo no chão, o comprimento horizontal e o raio médio (u), da malha
 * (`COMPRIMENTO_CAIDO`, `RAIO_CAIDO`) e da escala. A fonte única da forma
 * (`formasDeCaidas`) e do colisor do R7 (`sim/contato.ts`).
 */
export function eixoDaCaida(it: Pick<ItemCaida, 'malha' | 'x' | 'z' | 'giro' | 'escala' | 'inclina'>): {
  /** Comprimento do tronco (u) e o horizontal (o rio inclina a ponta para baixo). */
  L: number; horiz: number; raio: number; ang: number;
  dx: number; dz: number; x1: number; z1: number;
} {
  const s = Math.abs(it.escala[0]) || 1;
  const forma = formaDaCaida(it.malha);
  const L = (COMPRIMENTO_CAIDO[forma] ?? 3.7) * s;
  const raio = (RAIO_CAIDO[forma] ?? 0.14) * s;
  // +X da malha → (cos giro, −sen giro) no chão (o giro do `Quaternion` em Y).
  const dx = Math.cos(it.giro), dz = -Math.sin(it.giro);
  const ang = it.inclina ? it.inclina[0] : 0;
  const horiz = L * Math.cos(ang);
  return { L, horiz, raio, ang, dx, dz, x1: it.x + dx * horiz, z1: it.z + dz * horiz };
}

/** As formas das caídas de uma lista de itens da flora (os outros tipos ficam de fora). */
export function formasDeCaidas(itens: readonly ItemCaida[]): FormaCaida[] {
  const out: FormaCaida[] = [];
  for (const it of itens) {
    if (it.tipo !== 'tronco_caido') continue;
    const s = Math.abs(it.escala[0]) || 1;
    const { L, raio, ang, dx, dz, x1, z1 } = eixoDaCaida(it);
    // RT2: o desenho da recente fica erguido (`ergueRecente`), mas a forma não: o vão sob o
    // tronco faria dela ponte (`ponteDeCaidas`) no chão plano. O pulo lê o topo desenhado (`TOPOS_RECENTE`).
    const y0 = it.y + raio * 0.92;
    const forma: FormaCaida = {
      tipo: it.caida ?? 'antiga',
      x0: it.x, y0, z0: it.z,
      x1, y1: y0 - L * Math.sin(ang), z1,
      raio, altura: 2 * raio,
    };
    if (forma.tipo === 'recente') {
      const [centro, a, b] = it.copaVista ?? [RECENTE.centroCopa, COPA_CAIDA.meioComprimento, COPA_CAIDA.meiaLargura];
      const c = centro * s;
      forma.copa = { x: it.x + dx * c, z: it.z + dz * c, dx, dz, a: a * s, b: b * s, folhagem: folhagemDaMalha(troncoDaRecente(it.malha) ?? '') };
    }
    out.push(forma);
  }
  return out;
}

/** Distância (u) de (x, z) ao eixo da caída e o parâmetro t (0..1) do ponto mais perto. */
export function pertoDoEixo(f: FormaCaida, x: number, z: number): { d: number; t: number } {
  const ex = f.x1 - f.x0, ez = f.z1 - f.z0;
  const l2 = ex * ex + ez * ez || 1;
  const t = clamp01(((x - f.x0) * ex + (z - f.z0) * ez) / l2);
  return { d: Math.hypot(x - (f.x0 + ex * t), z - (f.z0 + ez * t)), t };
}

/** Folga (u) além do raio em que ela está "encostada" no tronco. */
export const ENCOSTA = { cheio: 0.35, some: 0.75, valor: 0.6 } as const;

/**
 * 0–1: o quanto (x, z) é abrigo de caída — 1 no meio da copa deitada da
 * recente (≥ 0,5 em ~70% da elipse), `ENCOSTA.valor` encostada no tronco
 * (até `cheio` u além do raio, sumindo em `some`). Na data `ano` (fração do
 * ano), a copa tapa pela folha que tem, como a adulta em pé; o tronco não muda.
 */
export function abrigoDeCaidas(formas: readonly FormaCaida[], x: number, z: number, ano: number): number {
  let melhor = 0;
  for (const f of formas) {
    if (f.copa) {
      const c = f.copa;
      const px = x - c.x, pz = z - c.z;
      const u = (px * c.dx + pz * c.dz) / c.a, v = (-px * c.dz + pz * c.dx) / c.b;
      const e = u * u + v * v;
      if (e < 1) melhor = Math.max(melhor, Math.min(1, 1.6 * (1 - e)) * coberturaDaFolha(c.folhagem, PORTE_NOVA[1], ano));
    }
    const { d } = pertoDoEixo(f, x, z);
    const fora = d - f.raio;
    if (fora < ENCOSTA.some) {
      const k = fora <= ENCOSTA.cheio ? 1 : 1 - (fora - ENCOSTA.cheio) / (ENCOSTA.some - ENCOSTA.cheio);
      melhor = Math.max(melhor, ENCOSTA.valor * k);
    }
    if (melhor >= 1) return 1;
  }
  return melhor;
}

/** Folga (u) do vão sob o tronco para ele contar como ponte sobre uma vala. */
export const VAO_PONTE = 0.15;

/**
 * O topo do tronco (y de mundo) onde (x, z) cai sobre uma caída que é ponte:
 * em cima do eixo (até o raio), e a água embaixo (`agua` > 0,05 u) ou o chão
 * fundo (`chao` mais de 2 × raio + `VAO_PONTE` abaixo do topo). `null` fora
 * de ponte. Com várias, a mais alta.
 */
export function ponteDeCaidas(
  formas: readonly FormaCaida[], x: number, z: number,
  chao: (x: number, z: number) => number, agua: (x: number, z: number) => number,
): number | null {
  let topo: number | null = null;
  for (const f of formas) {
    const { d, t } = pertoDoEixo(f, x, z);
    if (d > f.raio || t <= 0 || t >= 1) continue;
    const y = f.y0 + (f.y1 - f.y0) * t + f.raio;
    const ehPonte = agua(x, z) > 0.05 || y - chao(x, z) > 2 * f.raio + VAO_PONTE;
    if (ehPonte && (topo === null || y > topo)) topo = y;
  }
  return topo;
}

/** (x, z) está na casca de um tronco antigo (até `margem` u além do raio)? O habitat das larvas. */
export function troncoAntigoEm(formas: readonly FormaCaida[], x: number, z: number, margem = 0.5): boolean {
  for (const f of formas) {
    if (f.tipo !== 'antiga') continue;
    if (pertoDoEixo(f, x, z).d <= f.raio + margem) return true;
  }
  return false;
}

/** A caída do tipo pedido mais perto de (x, z), ou `null` (os botões LEVAR À CAÍDA RECENTE e LEVAR À CAÍDA ANTIGA). */
export function caidaMaisPerto(formas: readonly FormaCaida[], x: number, z: number, tipo: TipoCaida): FormaCaida | null {
  let melhor: FormaCaida | null = null, dm = Infinity;
  for (const f of formas) {
    if (f.tipo !== tipo) continue;
    const d = pertoDoEixo(f, x, z).d;
    if (d < dm) { dm = d; melhor = f; }
  }
  return melhor;
}

/** Onde pôr o animal para ver a caída: ao lado do meio do tronco (recente: na beira da copa). */
export function pontoDeVista(f: FormaCaida): { x: number; z: number } {
  const ex = f.x1 - f.x0, ez = f.z1 - f.z0;
  const l = Math.hypot(ex, ez) || 1;
  const nx = -ez / l, nz = ex / l;
  const lado = f.raio + 1.4;
  return { x: (f.x0 + f.x1) / 2 + nx * lado, z: (f.z0 + f.z1) / 2 + nz * lado };
}
