/**
 * O capim da MONTANHA DE PEDRA: nasce na junta, onde o alto de um bloco
 * encontra o vizinho que sobe dele ou a terra que o cobre; nunca na quina nem
 * no meio da face. No canto apertado, onde a água para, há mais e maior. Puro.
 */
import type { V3 } from '../v3';
import { dentroDoBloco, facesDoBloco } from './blocos_pedra';
import { type Bloco, chaoDoMiolo } from './montanha_pedra';
import type { LongeDaAgua } from './paredoes';
import { hash2 } from './ruido';

/** Em quantos rumos se procura a junta em volta do alto do bloco, e o passo (u) da busca. */
const RAIOS = 12;
const PASSO = 0.14;
/** A chance de um tufo na junta reta, e quanto ela cresce no canto apertado e no bloco verde. */
const NA_JUNTA = 0.8;
const NO_CANTO = 1.5;
const NO_VERDE = 0.25;
/** A altura (u) do tufo: a menor, o sorteio e quanto o canto apertado acrescenta. */
const ALTO = [0.28, 0.42, 0.8] as const;
/** Quanto (u) o pé fica para fora da junta: dentro dela metade das folhas sumiria na rocha. */
const FORA = 0.09;
/** Até que altura (u) do mundo há capim, e a menor distância (u) entre dois tufos. */
const ATE = 78;
const ENTRE = 0.45;
/** Em volta (u) de quê se mede o aperto da junta. */
const APERTO = 0.35;
const DEITADA = 0.72;
const S = 92501;

export interface Tufo { x: number; y: number; z: number; alto: number }

/** Os tufos das juntas do alto do bloco `c`, entre os `outros` que o tocam. */
export function matoDoBloco(c: Bloco, outros: readonly Bloco[], semente: number, longe: LongeDaAgua): Tufo[] {
  const p = c.pose, out: Tufo[] = [];
  if (!c.porte || p.y >= ATE || c.lugar === 'queda') return out;
  const h = (q: number): number => hash2(c.i, c.j, S + 1000 * c.porte + q + semente);
  // Quanto (u) o ponto do alto já está dentro do vizinho ou da terra: a junta é onde passa de zero.
  const coberto = (q: V3): number => outros.reduce((m, v) => ((v.x - q[0]) ** 2 + (v.z - q[2]) ** 2 > (v.alcance + 0.4) ** 2 ? m : Math.max(m, dentroDoBloco(v.planos, q, m))), chaoDoMiolo(q[0], q[2], semente, longe) - q[1]);
  facesDoBloco(c.planos, [p.x, p.y - p.desce / 2, p.z], 24).forEach((f, i) => {
    const { n, d } = c.planos[i];
    if (!f.length || n[1] <= DEITADA) return;
    const mx = f.reduce((s, q) => s + q.p[0], 0) / f.length, mz = f.reduce((s, q) => s + q.p[2], 0) / f.length, noAlto = (x: number, z: number): V3 => [x, (d - n[0] * x - n[2] * z) / n[1], z];
    if (coberto(noAlto(mx, mz)) >= 0) return;
    for (let k = 0; k < RAIOS; k++) {
      const q = 40 * i + 4 * k, a = ((k + h(q)) / RAIOS) * Math.PI * 2, vx = Math.cos(a), vz = Math.sin(a);
      let r = 0, achou = false;
      while (!achou && dentroDoBloco(c.planos, noAlto(mx + (r + PASSO) * vx, mz + (r + PASSO) * vz), -0.01) > -0.01) { r += PASSO; achou = coberto(noAlto(mx + r * vx, mz + r * vz)) >= 0; }
      if (!achou) continue;
      for (let t = 0, meio = PASSO / 2; t < 4; t++, meio /= 2) r += coberto(noAlto(mx + r * vx, mz + r * vz)) >= 0 ? -meio : meio;
      r = Math.max(0, r - FORA);
      const x = mx + r * vx, z = mz + r * vz;
      if ((longe.nivel(x, z, semente) ?? -Infinity) > noAlto(x, z)[1] - 0.05) continue;
      let aperto = 0;
      for (let t = 0; t < 8; t++) if (coberto(noAlto(x + APERTO * Math.cos((t * Math.PI) / 4), z + APERTO * Math.sin((t * Math.PI) / 4))) > 0) aperto += 1 / 8;
      const canto = Math.max(0, aperto - 0.5);
      if (h(q + 1) > NA_JUNTA + NO_CANTO * canto + (c.verde > 0.4 ? NO_VERDE : 0) || out.some((o) => Math.hypot(o.x - x, o.z - z) < ENTRE)) continue;
      out.push({ x, y: noAlto(x, z)[1], z, alto: ALTO[0] + ALTO[1] * h(q + 2) ** 1.5 + ALTO[2] * canto });
    }
  });
  return out;
}
