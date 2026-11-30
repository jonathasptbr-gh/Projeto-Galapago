/**
 * Campo de mundo procedural — funções puras de `(x, z, semente)`.
 *
 * Nada aqui lê chunk, janela ou estado global: a mesma célula de mundo dá
 * sempre o mesmo valor. As constantes de sal e amplitude estão calibradas
 * (fração de biomas e nível do mar); não troque os números sem recalibrar.
 */

import { clamp } from '../vec';
import { clamp01, fbm, ridged, smoothstep } from './ruido';

export const SEMENTE_MUNDO = 20261130;
export const TAMANHO_CHUNK = 16;
export const CHUNKS_JANELA = 5;
export const LARGURA_JANELA = 80;
export const ALTURA_JANELA = 80;
export const MUNDO_CELULAS = 2048;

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

const AMP_CONT = 2.2;
const AMP_D1 = 0.6;
const AMP_D2 = 0.25;
const OFF = 0.08;

const MEIA_LARGURA_MUNDO = MUNDO_CELULAS / 2;

export const BIOMAS_TERRA = ['praia', 'montanha', 'floresta', 'planicie'] as const;
export type BiomaTerra = (typeof BIOMAS_TERRA)[number];
export type Bioma = BiomaTerra | 'oceano';

/** Índice de `bioma` em `ChunkMapa.bioma` (oceano = 4). */
export const BIOMA_OCEANO = 4;

/** Deslocamento de sal causado pela semente: 0 na semente calibrada. */
function sal(base: number, semente: number): number {
  return (base + (semente - SEMENTE_MUNDO)) | 0;
}

/** Célula dentro do mundo finito? Fora, o campo é mar (o mundo tem borda). */
export function dentroDoMundo(x: number, z: number): boolean {
  return (
    x >= -MEIA_LARGURA_MUNDO &&
    x <= MEIA_LARGURA_MUNDO - 1 &&
    z >= -MEIA_LARGURA_MUNDO &&
    z <= MEIA_LARGURA_MUNDO - 1
  );
}

/** Saturação suave do topo em 0,90 → 1,00 (tanh), para não achatar a serra. */
function saturar(h: number): number {
  if (h <= 0.9) return h;
  return 0.9 + 0.1 * Math.tanh((h - 0.9) / 0.1);
}

/**
 * Elevação contínua: 0 é o nível do mar, negativa é oceano, 1 é o teto.
 * Fora do mundo finito retorna 0 (mar); o chunk de fora fica todo oceano.
 */
export function elevacao(x: number, z: number, semente: number = SEMENTE_MUNDO): number {
  if (!dentroDoMundo(x, z)) return 0;
  const cont = (fbm(x / 256, z / 256, sal(S_CONT, semente), 5) - 0.5) * AMP_CONT;
  const d1 = (fbm(x / 96, z / 96, sal(S_D1, semente), 3) - 0.5) * AMP_D1;
  const d2 = (fbm(x / 32, z / 32, sal(S_D2, semente), 2) - 0.5) * AMP_D2;
  const base = cont + d1 + d2 - OFF;
  const faixa = smoothstep(0.45, 0.65, fbm(x / 192 + 190, z / 192 + 190, sal(S_FAIXA, semente), 3));
  const serra = faixa * smoothstep(0.6, 0.3, base);
  const h = base + serra * 0.7 * ridged(x / 64, z / 64, sal(S_RIDGE, semente), 4);
  return saturar(h);
}

/** Umidade 0..1: ruído de baixa frequência + altitude (baixo é mais úmido). */
export function umidade(x: number, z: number, h: number, semente: number = SEMENTE_MUNDO): number {
  const u = 0.3 + 0.3 * fbm(x / 300 + 71, z / 300 + 71, sal(S_UMID, semente), 4) + 0.2 * (1 - clamp01(h));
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
 * A célula baixa desagua no mar em até `passos` passos de descida?
 *
 * É o teste barato de "praia é beira-mar, não baixada interior": segue o
 * vizinho 4-conexo mais baixo e para no mar. Puro: só lê `(x, z, semente)`.
 */
function desagua(x: number, z: number, semente: number, passos = 8): boolean {
  let px = x;
  let pz = z;
  for (let i = 0; i < passos; i++) {
    let melhorH = elevacao(px, pz, semente);
    if (melhorH <= 0) return true;
    let mx = px;
    let mz = pz;
    const vizinhos: [number, number][] = [[1, 0], [-1, 0], [0, 1], [0, -1]];
    for (const [dx, dz] of vizinhos) {
      const hn = elevacao(px + dx, pz + dz, semente);
      if (hn < melhorH) {
        melhorH = hn;
        mx = px + dx;
        mz = pz + dz;
      }
    }
    if (mx === px && mz === pz) return false;
    px = mx;
    pz = mz;
  }
  return elevacao(px, pz, semente) <= 0;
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
  const gradiente = grad ?? declive(x, z, semente);
  const bordaH = hb ?? alt + ruidoBordaH(x, z, semente);
  const bordaU = ub ?? umi + ruidoBordaU(x, z, semente);

  const costeira = alt < 0.15 && desagua(x, z, semente) ? 1 : 0;
  const praia =
    costeira * smoothstep(0.14, 0.02, bordaH) * (1 - smoothstep(0.025, 0.06, gradiente));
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

/** Célula candidata a início: praia/planície baixa, plana e com 3×3 estável. */
function candidatoInicioMundo(x: number, z: number, semente: number): boolean {
  const h = elevacao(x, z, semente);
  if (h <= 0 || h > 0.16) return false;
  const grad = declive(x, z, semente);
  if (grad > 0.3) return false;
  const u = umidade(x, z, h, semente);
  const pesos = pesosBioma(x, z, h, u, grad, undefined, undefined, semente);
  const bioma = rotuloBioma(pesos, h);
  if (bioma !== 'praia' && bioma !== 'planicie') return false;
  let menor = Infinity;
  let maior = -Infinity;
  for (let dz = -1; dz <= 1; dz++) {
    for (let dx = -1; dx <= 1; dx++) {
      const nivel = nivelDeJogo(elevacao(x + dx, z + dz, semente));
      menor = Math.min(menor, nivel);
      maior = Math.max(maior, nivel);
    }
  }
  return maior - menor <= 0.5;
}

/**
 * Início do mundo: primeira célula de praia/planície baixa e plana num anel de
 * 8 em 8 células a partir de `(0,0)`, até 512. Puro e determinístico; é o selo
 * que o `ChunkManager` usa para abrir a primeira janela.
 */
export function inicioDoMundo(semente: number = SEMENTE_MUNDO): [number, number] {
  const passo = 8;
  const raioMax = 512;
  for (let raio = 0; raio <= raioMax; raio += passo) {
    for (let z = -raio; z <= raio; z += passo) {
      for (let x = -raio; x <= raio; x += passo) {
        if (Math.max(Math.abs(x), Math.abs(z)) !== raio) continue;
        if (candidatoInicioMundo(x, z, semente)) return [x, z];
      }
    }
  }
  return [0, 0];
}

/** Símbolo de célula por bioma (nesta fase floresta e planície compartilham ','). */
export function materialDeBioma(bioma: Bioma): string {
  if (bioma === 'oceano') return '~';
  if (bioma === 'praia') return '.';
  if (bioma === 'montanha') return '^';
  return ',';
}
