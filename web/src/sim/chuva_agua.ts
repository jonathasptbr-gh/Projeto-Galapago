/** Chuva líquida no campo de água da janela. Pura, sem sorteio global.
 * A7c (operador, 2026-12-12): chove na JANELA INTEIRA, não só em volta do
 * animal (antes eram 24×24 células; ao andar para longe na chuva, o chão de lá
 * estava seco). A cada passo molha 1/`CICLO_CHUVA` das células — as de índice
 * `i ≡ passo (mod CICLO_CHUVA)` —, então em `CICLO_CHUVA` passos cobre a grade
 * toda, um pulso por célula a cada 0,3 s, como antes. A vazão compensada
 * conserva o volume por área sem percorrer a grade inteira a cada subpasso.
 * A chuva da neve NÃO entra aqui: o clima já separa os dois canais.
 *
 * A7d (operador, 2026-12-13): o solo absorve. O ENCHARQUE regional sobe com a
 * chuva e desce sem ela; com ele a chuva passa por três estágios — chão
 * molhado (o splat), POÇAS RASAS ISOLADAS nas microdepressões (`bolsao`) e,
 * com o solo saturado, a fração `escoa_max` que corre até as depressões e
 * alaga. A água de chuva guardada na janela tem TETO (por célula de terra, ×
 * intensidade): acima dele a chuva só repõe o que evapora.
 */
import { clamp, type Vec2i } from './vec';
import type { Agua } from './agua';
import { ruidoValor, smoothstep } from './mapa/ruido';
import aguaJson from '../data/agua.json';

/** Passos por ciclo: cada célula recebe um pulso a cada `CICLO_CHUVA` passos. */
export const CICLO_CHUVA = 9;
export const VAZAO_CHUVA = aguaJson.campo.chuva_vazao; // profundidade por segundo de chuva cheia

const CHUVA = aguaJson.chuva;
/** Segundos de chuva cheia para o solo encharcar (0 → 1). */
export const ENCHARCA_S = CHUVA.encharca_s;
/** Segundos sem chuva para o solo secar de todo (1 → 0). */
export const SECA_SOLO_S = CHUVA.seca_s;
/** Fração da chuva que corre com o solo saturado (o resto ele absorve). */
export const ESCOA_MAX = CHUVA.escoa_max;
/** Teto da água de chuva guardada, por célula de terra, na chuva cheia. */
export const TETO_CHUVA = CHUVA.teto;
/** Fundura máxima da poça rasa isolada (a microdepressão a segura sem escorrer). */
export const BOLSAO_MAX = CHUVA.bolsao_max;
/** Tamanho (células) das manchas de microdepressão. */
export const BOLSAO_ESCALA = CHUVA.bolsao_escala;
/** Ruído (0..1) a partir do qual o chão tem microdepressão: menos manchas com limiar maior. */
export const BOLSAO_LIMIAR = CHUVA.bolsao_limiar;
/** Células em volta do rio/mar fixo sem microdepressão (a margem). */
export const RAIO_SEM_BOLSAO = 2;
/** Sal do ruído das microdepressões. */
const SAL_BOLSAO = 7717;

/** Profundidade de um pulso (a chuva de `CICLO_CHUVA` passos de uma vez). */
export function pulsoChuva(intensidade: number, dt: number): number {
  if (!Number.isFinite(intensidade) || intensidade <= 0 || !Number.isFinite(dt) || dt <= 0) return 0;
  return Math.min(1, intensidade) * VAZAO_CHUVA * dt * CICLO_CHUVA;
}

/** Encharque depois de `dt` s: sobe com a intensidade, seca sem chuva. */
export function atualizarEncharque(encharque: number, intensidade: number, dt: number): number {
  const s = Number.isFinite(encharque) ? encharque : 0;
  if (!Number.isFinite(dt) || dt <= 0) return clamp(s, 0, 1);
  const i = Number.isFinite(intensidade) ? Math.min(1, intensidade) : 0;
  return clamp(i > 0 ? s + i * dt / ENCHARCA_S : s - dt / SECA_SOLO_S, 0, 1);
}

/** Fração da gota que corre até as depressões (0 até o solo encharcar). */
export function escoamento(encharque: number): number {
  return ESCOA_MAX * smoothstep(0.5, 1, encharque);
}

/** Quanto da capacidade das poças rasas vale (elas nascem antes do alagamento). */
export function fatorBolsao(encharque: number): number {
  return smoothstep(0.2, 0.6, encharque);
}

/** Teto (unidades³) da água de chuva guardada na janela. */
export function tetoChuva(intensidade: number, celulasTerra: number): number {
  return TETO_CHUVA * clamp(intensidade, 0, 1) * Math.max(0, celulasTerra);
}

/** Devolve o volume efetivamente entregue à terra (mar/rio o absorvem). */
export function chover(agua: Agua, intensidade: number, dt: number, passo: number): number {
  agua.encharque = atualizarEncharque(agua.encharque, intensidade, dt);
  const pulso = pulsoChuva(intensidade, dt);
  if (pulso <= 0 || !Number.isInteger(passo)) return 0;
  const fase = ((passo % CICLO_CHUVA) + CICLO_CHUVA) % CICLO_CHUVA;
  const s = agua.encharque;
  return agua.chuvaEmFaixa(fase, CICLO_CHUVA, pulso, escoamento(s), fatorBolsao(s),
    tetoChuva(intensidade, agua.celulasTerra()));
}

/**
 * Capacidade da microdepressão no ponto de mundo (unidades): manchas de
 * `BOLSAO_ESCALA` células pelo ruído do mundo (a mesma em qualquer janela),
 * só no chão quase plano (`declive` = maior desnível para uma vizinha).
 */
export function capacidadeBolsao(wx: number, wz: number, semente: number, declive: number): number {
  const n = 0.7 * ruidoValor(wx / BOLSAO_ESCALA, wz / BOLSAO_ESCALA, SAL_BOLSAO + semente)
    + 0.3 * ruidoValor(wx / (BOLSAO_ESCALA * 0.45), wz / (BOLSAO_ESCALA * 0.45), SAL_BOLSAO + 31 + semente);
  const mancha = smoothstep(BOLSAO_LIMIAR, BOLSAO_LIMIAR + 0.16, n);
  const plano = 1 - smoothstep(0.04, 0.12, declive);
  return BOLSAO_MAX * mancha * plano;
}

/** Há rio/mar fixo a até `RAIO_SEM_BOLSAO` células (a beira é barranco, não baixio)? */
function pertoDoRio(agua: Agua, x: number, z: number): boolean {
  for (let dz = -RAIO_SEM_BOLSAO; dz <= RAIO_SEM_BOLSAO; dz++) {
    for (let dx = -RAIO_SEM_BOLSAO; dx <= RAIO_SEM_BOLSAO; dx++) {
      const xx = x + dx, zz = z + dz;
      if (xx < 0 || zz < 0 || xx >= agua.largura || zz >= agua.altura) continue;
      if (agua.rios.has(zz * agua.largura + xx)) return true;
    }
  }
  return false;
}

/** Microdepressões da janela (origem em células de mundo). Rio/mar e a beira dele ficam sem. */
export function bolsoesDaJanela(agua: Agua, origem: Vec2i, semente: number): Float32Array {
  const { largura: w, altura: h } = agua;
  const cap = new Float32Array(w * h);
  for (let z = 0; z < h; z++) {
    for (let x = 0; x < w; x++) {
      const i = z * w + x;
      if (agua.rios.has(i) || pertoDoRio(agua, x, z)) continue;
      let declive = 0;
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const xx = x + dx, zz = z + dz;
        if (xx < 0 || zz < 0 || xx >= w || zz >= h) continue;
        declive = Math.max(declive, Math.abs(agua.chao[zz * w + xx] - agua.chao[i]));
      }
      cap[i] = capacidadeBolsao(origem.x + x + 0.5, origem.y + z + 0.5, semente, declive);
    }
  }
  agua.bolsao = cap;
  return cap;
}
