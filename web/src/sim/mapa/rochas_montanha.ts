/**
 * MA4: as duas rochas da montanha. Uma linha que ondula passa entre os dois
 * paredões gigantes: de um lado é granito (claro, liso, de fendas a prumo e
 * blocos arredondados), do outro é rocha em camadas (estratos deitados,
 * ressaltos e lajes). A mesma conta roda aqui e no shader do chão
 * (`terreno_relevo_view`), então forma, pedra e cor concordam. Puro.
 */
import { smoothstep } from './ruido';

/** A divisa: um ponto dela, o rumo (unitário) do granito e a fase das ondas. */
export interface DivisaDasRochas { x: number; z: number; nx: number; nz: number; fase: number }

/** Ondas da divisa: altura (u) e comprimento (u por rad) de cada uma, e a meia largura (u) da passagem de uma rocha à outra. */
const ONDAS_DA_DIVISA = [[16, 31], [6, 11]] as const;
const MEIA_DIVISA = 9;


/** 0..1: quanto a rocha no ponto é granito; o resto é em camadas. */
export function granitoEm(d: DivisaDasRochas, x: number, z: number): number {
  const dx = x - d.x, dz = z - d.z, a = dx * d.nx + dz * d.nz, l = dz * d.nx - dx * d.nz;
  const onda = ONDAS_DA_DIVISA[0][0] * Math.sin(l / ONDAS_DA_DIVISA[0][1] + d.fase) + ONDAS_DA_DIVISA[1][0] * Math.sin(l / ONDAS_DA_DIVISA[1][1] + 2 * d.fase);
  return smoothstep(-MEIA_DIVISA, MEIA_DIVISA, a + onda);
}

/** `granitoEm` em GLSL: `divisa` é (x, z, nx, nz). */
export const GRANITO_GLSL = `float granitoEm(highp vec2 p, highp vec4 divisa, highp float fase) {
  highp vec2 d = p - divisa.xy;
  highp float a = dot(d, divisa.zw), l = d.y * divisa.z - d.x * divisa.w;
  highp float onda = ${ONDAS_DA_DIVISA.map(([alto, longo], i) => `${alto.toFixed(1)} * sin(l / ${longo.toFixed(1)} + ${(i + 1).toFixed(1)} * fase)`).join(' + ')};
  return smoothstep(${(-MEIA_DIVISA).toFixed(1)}, ${MEIA_DIVISA.toFixed(1)}, a + onda);
}`;
