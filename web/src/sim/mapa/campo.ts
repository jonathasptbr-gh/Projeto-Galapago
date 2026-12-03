/**
 * Campo de mundo procedural — funções puras de `(x, z, semente)`.
 *
 * Nada aqui lê chunk, janela ou estado global: a mesma célula de mundo dá
 * sempre o mesmo valor. Desde a G1 do habitat (2026-12-03) o mundo **não tem
 * mar nem borda**: a elevação nasce das bacias regionais (`bacia.ts`), com o
 * fundo de cada bacia baixo e o divisor de águas alto, e é sempre positiva.
 * As constantes estão calibradas (frações de bioma e cotas em
 * `tests/mapa.test.ts`); não troque os números sem recalibrar.
 */

import { clamp } from '../vec';
import { baciaEm } from './bacia';
import { clamp01, fbm, hash2, ridged, smoothstep } from './ruido';

export const SEMENTE_MUNDO = 20261130;
export const TAMANHO_CHUNK = 16;
export const CHUNKS_JANELA = 5;
export const LARGURA_JANELA = 80;
export const ALTURA_JANELA = 80;
/**
 * O mundo não tem borda. Este é só o limite de sanidade das coordenadas que
 * entram por save e URL (±2²⁰ células): inteiros exatos em Float32 até 2²⁴.
 */
export const LIMITE_COORDENADA = 1 << 20;

// Sais fixos do campo. A semente desloca todos por um inteiro, então com
// SEMENTE_MUNDO o campo é exatamente o calibrado.
const S_CONT = 1009;
const S_D1 = 2017;
const S_D2 = 3041;
const S_FAIXA = 4099;
const S_RIDGE = 5077;
const S_UMID = 6007;
const S_BORDA_H = 7001;
const S_BORDA_U = 7019;
const S_CRISTA = 8011;
const S_FUNDO = 8039;

const AMP_CONT = 1.6;
/** Leva o terreno acima do piso: sem ele o fundo das bacias vira um platô. */
const ELEVA = 0.04;
const AMP_D1 = 0.6;
const AMP_D2 = 0.25;
/** Altura do divisor de águas: de colina baixa (passo) a serra. */
const CRISTA_MIN = 0.16;
const CRISTA_AMP = 0.3;
/** Fundo da bacia (antes do detalhe), por bacia. */
const FUNDO_MIN = 0.05;
const FUNDO_AMP = 0.05;
/** Piso suave: a elevação nunca chega a 0 (não há mar). */
const PISO = 0.03;
const PISO_JOELHO = 0.06;

export const BIOMAS_TERRA = ['praia', 'montanha', 'floresta', 'planicie'] as const;
export type BiomaTerra = (typeof BIOMAS_TERRA)[number];
/**
 * `oceano` é o rótulo legado da ÁGUA FIXA (lago e rio): desde a G1 não há mar,
 * mas o índice 4 e o símbolo `~` continuam marcando a célula de água que
 * bloqueia. A troca dos biomas é a G2.
 */
export type Bioma = BiomaTerra | 'oceano';

/** Índice de `bioma` em `ChunkMapa.bioma` (água fixa = 4). */
export const BIOMA_OCEANO = 4;

/** Deslocamento de sal causado pela semente: 0 na semente calibrada. */
function sal(base: number, semente: number): number {
  return (base + (semente - SEMENTE_MUNDO)) | 0;
}

/** Saturação suave do topo em 0,90 → 1,00 (tanh), para não achatar a serra. */
function saturar(h: number): number {
  if (h <= 0.9) return h;
  return 0.9 + 0.1 * Math.tanh((h - 0.9) / 0.1);
}

/** Piso C¹: igual a `h` acima do joelho, aproxima-se de `PISO` abaixo dele. */
function piso(h: number): number {
  if (h >= PISO_JOELHO) return h;
  const largura = PISO_JOELHO - PISO;
  return PISO + largura * Math.exp((h - PISO_JOELHO) / largura);
}

/** Perfil da bacia: fundo plano (t < 0,1) subindo suave até o divisor. */
function perfilBacia(t: number): number {
  const s = clamp01((t - 0.1) / 0.9);
  return s * s * (3 - 2 * s);
}

/**
 * Elevação contínua em 0..1, sempre ≥ `PISO` (não há mar nem borda). A forma
 * vem da bacia (fundo → divisor); o relevo de detalhe e as serras de crista
 * vêm do ruído de antes. O detalhe é menor no fundo, para o lago e o pântano
 * terem chão plano.
 */
export function elevacao(x: number, z: number, semente: number = SEMENTE_MUNDO): number {
  const b = baciaEm(x, z, semente);
  const p = perfilBacia(b.t);
  const crista = CRISTA_MIN + CRISTA_AMP * smoothstep(0.45, 0.7, fbm(x / 160 + 37, z / 160 + 37, sal(S_CRISTA, semente), 3));
  const fundo = FUNDO_MIN + FUNDO_AMP * hash2(b.gx, b.gz, sal(S_FUNDO, semente));
  const forma = fundo + (crista - fundo) * p;
  const detalhe = 0.45 + 0.55 * p;
  const cont = (fbm(x / 256, z / 256, sal(S_CONT, semente), 5) - 0.5) * AMP_CONT * detalhe;
  const d1 = (fbm(x / 96, z / 96, sal(S_D1, semente), 3) - 0.5) * AMP_D1 * detalhe;
  const d2 = (fbm(x / 32, z / 32, sal(S_D2, semente), 2) - 0.5) * AMP_D2 * detalhe;
  const base = forma + cont + d1 + d2 + ELEVA;
  const faixa = smoothstep(0.45, 0.65, fbm(x / 192 + 190, z / 192 + 190, sal(S_FAIXA, semente), 3));
  const serra = faixa * smoothstep(0.25, 0.7, b.t) * smoothstep(0.6, 0.3, base) * 0.7 * ridged(x / 64, z / 64, sal(S_RIDGE, semente), 4);
  return piso(saturar(base + serra));
}

/** Umidade 0..1: ruído de baixa frequência + altitude (baixo é mais úmido). */
export function umidade(x: number, z: number, h: number, semente: number = SEMENTE_MUNDO): number {
  const u = 0.28 + 0.3 * fbm(x / 300 + 71, z / 300 + 71, sal(S_UMID, semente), 4) + 0.2 * (1 - clamp01(h));
  return clamp01(u);
}

/** Perturbação da fronteira de altura (2–4 células) para a borda não ficar reta. */
export function ruidoBordaH(x: number, z: number, semente: number = SEMENTE_MUNDO): number {
  return (
    0.0105 * fbm(x / 3, z / 3, sal(S_BORDA_H, semente), 2) +
    0.006 * fbm(x / 1.7, z / 1.7, sal(S_BORDA_H + 5, semente), 1)
  );
}

/** Perturbação da fronteira de umidade (2–4 células). */
export function ruidoBordaU(x: number, z: number, semente: number = SEMENTE_MUNDO): number {
  return (
    0.032 * fbm(x / 2.6, z / 2.6, sal(S_BORDA_U, semente), 2) +
    0.018 * fbm(x / 1.5, z / 1.5, sal(S_BORDA_U + 5, semente), 1)
  );
}

/** |∇h| em h por célula (diferença central). */
export function declive(x: number, z: number, semente: number = SEMENTE_MUNDO): number {
  const dx = elevacao(x + 1, z, semente) - elevacao(x - 1, z, semente);
  const dz = elevacao(x, z + 1, semente) - elevacao(x, z - 1, semente);
  return Math.hypot(dx, dz) / 2;
}

/**
 * Pesos contínuos dos quatro biomas de terra, somando 1 (mar = quatro zeros).
 * Qualquer termo pode ser passado pronto; o que faltar é calculado aqui.
 */
export function pesosBioma(
  x: number,
  z: number,
  h?: number,
  u?: number,
  grad?: number,
  hb?: number,
  ub?: number,
  semente: number = SEMENTE_MUNDO,
): Float32Array {
  const alt = h ?? elevacao(x, z, semente);
  const pesos = new Float32Array(4);
  if (alt <= 0) return pesos;

  const umi = u ?? umidade(x, z, alt, semente);
  const bordaH = hb ?? alt + ruidoBordaH(x, z, semente);
  const bordaU = ub ?? umi + ruidoBordaU(x, z, semente);

  // Sem mar não há costa: a praia some até a G2 trazer a margem de rio.
  void grad;
  const praia = 0;
  const montanha = smoothstep(0.48, 0.64, bordaH) * (1 - praia);
  const resto = Math.max(0, 1 - praia - montanha);
  const floresta = resto * smoothstep(0.54, 0.68, bordaU) * smoothstep(0.7, 0.52, bordaH);
  const planicie = resto - floresta;

  const soma = praia + montanha + floresta + planicie;
  if (soma <= 0) return pesos;
  pesos[0] = praia / soma;
  pesos[1] = montanha / soma;
  pesos[2] = floresta / soma;
  pesos[3] = planicie / soma;
  return pesos;
}

/** Rótulo dominante: mar se `h <= 0`, senão o maior dos quatro pesos. */
export function rotuloBioma(pesos: ArrayLike<number>, h: number): Bioma {
  if (h <= 0) return 'oceano';
  let melhor = 0;
  let valor = -Infinity;
  for (let i = 0; i < BIOMAS_TERRA.length; i++) {
    if (pesos[i] > valor) {
      valor = pesos[i];
      melhor = i;
    }
  }
  return BIOMAS_TERRA[melhor];
}

/** Nível de jogo: mar 0; terra 1,00..8,00 em passos de 0,25. */
export function nivelDeJogo(h: number): number {
  if (h <= 0) return 0;
  return clamp(1 + Math.round(h * 28) / 4, 1, 8);
}

/** Índice do rótulo em `ChunkMapa.bioma`; oceano = 4. */
export function indiceBioma(bioma: Bioma): number {
  if (bioma === 'oceano') return BIOMA_OCEANO;
  return BIOMAS_TERRA.indexOf(bioma);
}

/** Rótulo a partir do índice de `ChunkMapa.bioma`. */
export function rotuloDoIndice(indice: number): Bioma {
  if (indice >= 0 && indice < BIOMAS_TERRA.length) return BIOMAS_TERRA[indice];
  return 'oceano';
}

/** Símbolo de célula por bioma (nesta fase floresta e planície compartilham ','). */
export function materialDeBioma(bioma: Bioma): string {
  if (bioma === 'oceano') return '~';
  if (bioma === 'praia') return '.';
  if (bioma === 'montanha') return '^';
  return ',';
}
