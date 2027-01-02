/**
 * O SINAL DO ELEMENTO (docs/guias/elemento.md) — LÓGICA PURA: o que se vê no corpo ao ligar e ao desligar. Ligado, gotas
 * saltam dele para todos os lados; desligado, ele se sacode e a água sai dos flancos.
 */
import type { Salto } from './baque';
import type { Rng } from './rng';
import { TAU } from './vec';

/** A sacudida: quanto dura (s), até onde o corpo tomba para cada lado (rad) e quantas vezes vai e volta. */
export const SACODE_S = 0.55;
const SACODE_RAD = 0.26, SACODE_VEZES = 4;
/** Quantas gotas, de que parte do corpo (da meia-altura), e com que velocidade para fora e para cima (m/s). */
const LIGA = { gotas: 30, lado_ms: [1.2, 2.4], sobe_ms: [1.6, 3.4] } as const;
const DESLIGA = { gotas: 18, lado_ms: [1.6, 3], sobe_ms: [0.3, 1.2] } as const;

/** Quanto o corpo tomba de lado (rad) a `t` segundos de desligar: cresce depressa e morre no fim. */
export function sacodida(t: number): number {
  if (!(t >= 0 && t < SACODE_S)) return 0;
  const u = t / SACODE_S;
  return SACODE_RAD * Math.sin(u * SACODE_VEZES * TAU) * (1 - u) * Math.min(1, u * 8);
}

/** O corpo de onde as gotas saem: o meio dele (m), o chão ali, para onde olha (x, z, unitário), a metade do comprimento e a grossura (m). */
export interface CorpoQueEspirra { x: number; y: number; z: number; chao: number; rx: number; rz: number; meio: number; grosso: number }

/** As gotas do sinal. */
export function gotasDoSinal(liga: boolean, c: CorpoQueEspirra, r: Rng): Salto[] {
  const d = liga ? LIGA : DESLIGA;
  return Array.from({ length: d.gotas }, (_, k) => {
    const s = r.range(-1, 1) * c.meio, fora = r.range(d.lado_ms[0], d.lado_ms[1]), vy = r.range(d.sobe_ms[0], d.sobe_ms[1]);
    // Sacudindo, a água sai de lado; ao ligar, em roda.
    const a = liga ? ((k + r.next()) / d.gotas) * TAU : (k % 2 ? 1 : -1) * (TAU / 4 + r.range(-0.5, 0.5)), cos = Math.cos(a), sen = Math.sin(a);
    const ux = c.rx * cos - c.rz * sen, uz = c.rz * cos + c.rx * sen;
    return { x: c.x + c.rx * s + ux * c.grosso, y: c.y + r.range(-0.3, 0.6) * c.grosso, z: c.z + c.rz * s + uz * c.grosso, chao: c.chao, vx: ux * fora, vy, vz: uz * fora };
  });
}
