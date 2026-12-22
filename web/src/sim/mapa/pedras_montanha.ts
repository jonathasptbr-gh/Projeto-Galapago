/**
 * MA1: onde ficam as pedras da montanha, por zona do chão — pé do paredão,
 * parede, borda, patamar e sopé. Puro: hash da célula de mundo e o chão em
 * volta dela; a mesma célula dá a mesma pedra em qualquer janela.
 */
import { MONTANHA, RAIO_MACICO, primeiraMontanha, somaDaMontanha } from './montanha';
import { rampaDoRelevo } from './relevo';
import type { FormaPedra } from '../pedra_malha';
import { hash2, ruidoValor, smoothstep } from './ruido';

export type ZonaPedra = 'parede' | 'pe' | 'borda' | 'patamar' | 'sope';

export interface PedraDaMontanha {
  forma: FormaPedra;
  zona: ZonaPedra;
  x: number;
  z: number;
  /** Meia escala no chão e na altura (1 = a malha). */
  escala: number;
  alto: number;
  giro: number;
  /** Quanto (u) ela entra no chão. */
  afunda: number;
  /** Inclinação da pedra: [ângulo, dx, dz] (`ItemFlora.inclina`). */
  inclina?: [number, number, number];
  /** Barra a criatura (matacão e bloco); o cascalho e a pedra da parede, não. */
  barra: boolean;
}

/** Tangente da inclinação que já é parede (48°) e a do chão de patamar (~37°). */
const PAREDE = 1.1;
const PLANO = 0.75;
/** Até onde (u) vai o pé do paredão e a borda dele. */
const PE = 3.4;
const BORDA = 1.8;
/** Soma (u) do maciço em que o sopé começa a ter pedras e em que acaba. */
const SOPE: readonly [number, number] = [1.5, 12];
/** Altura (u) do maciço a partir da qual o patamar vira campo de blocos. */
const ALTO: readonly [number, number] = [60, 95];

/** Chance por célula de 1 u de cada pedra em cada zona. */
const CHANCE = {
  parede: 0.24,
  blocoDoPe: 0.12,
  borda: 0.16,
  matacao: 0.012,
  matacaoNoAlto: 0.045,
  matacaoNoSope: 0.01,
  /** O punhado de cascalho tem seis pedras: 0,12 cobre o chão como 35% de pedras soltas. */
  cascalho: 0.12,
  cascalhoNoSope: 0.05,
} as const;

const S_PEDRA = 57041;

/** As pedras com a célula em `[x0, x1) × [z0, z1)`; `chao` é a altura do chão desenhado. */
export function pedrasDaMontanha(
  x0: number, z0: number, x1: number, z1: number, semente: number, chao: (x: number, z: number) => number,
): PedraDaMontanha[] {
  const out: PedraDaMontanha[] = [];
  if (!MONTANHA.ligada) return out;
  const m = primeiraMontanha(semente);
  if (Math.hypot(Math.max(x0 - m.x, 0, m.x - x1), Math.max(z0 - m.z, 0, m.z - z1)) >= RAIO_MACICO) return out;
  for (let cz = z0; cz < z1; cz++) for (let cx = x0; cx < x1; cx++) {
    const h = (q: number): number => hash2(cx, cz, S_PEDRA + q);
    const x = cx + 0.1 + 0.8 * h(0), z = cz + 0.1 + 0.8 * h(1);
    const lisa = somaDaMontanha(x, z, semente);
    if (lisa < SOPE[0]) continue;
    const y = chao(x, z);
    const gx = (chao(x + 0.6, z) - chao(x - 0.6, z)) / 1.2, gz = (chao(x, z + 0.6) - chao(x, z - 0.6)) / 1.2;
    const g = Math.hypot(gx, gz);
    const giro = h(2) * Math.PI * 2, sorte = h(3), tam = h(4), alto = 0.85 + 0.4 * h(5);
    // Rumo da descida.
    const dx = g > 0.02 ? -gx / g : Math.cos(giro), dz = g > 0.02 ? -gz / g : Math.sin(giro);
    if (g > PAREDE) {
      // Encravada: metade dentro da rocha, deitada para fora — é ela que se sobrepõe à parede.
      if (sorte >= CHANCE.parede) continue;
      const escala = 0.7 + 1.2 * tam * tam;
      out.push({ forma: h(6) < 0.75 ? 'bloco' : 'matacao', zona: 'parede', x, z, escala, alto, giro, afunda: escala * (0.55 + 0.25 * h(7)), inclina: [0.25 + 0.5 * h(8), dx, dz], barra: false });
      continue;
    }
    if (g > PLANO) {
      if (sorte < CHANCE.cascalho) out.push(punhado('parede', x, z, 0.8 + 0.5 * tam, giro, g, dx, dz));
      continue;
    }
    const rampa = rampaDoRelevo(x, z, semente);
    // O pé e a borda: há parede a até `PE` u morro acima, ou a até `BORDA` u morro abaixo?
    let pe = Infinity, borda = false;
    for (let i = 0; i < 8; i++) {
      const c = Math.cos((i * Math.PI) / 4), s = Math.sin((i * Math.PI) / 4);
      let antes = y;
      for (let d = 0.8; d <= PE && d < pe; d += 0.8) {
        const agora = chao(x + c * d, z + s * d), sobe = (agora - antes) / 0.8;
        if (sobe > PAREDE) { pe = d; break; }
        if (sobe < -PAREDE && d <= BORDA) { borda = true; break; }
        antes = agora;
      }
    }
    if (pe < Infinity) {
      if (sorte < CHANCE.blocoDoPe && rampa <= 0) {
        const escala = 0.45 + 1.35 * tam ** 1.6;
        out.push({ forma: h(6) < 0.7 ? 'bloco' : 'matacao', zona: 'pe', x, z, escala, alto, giro, afunda: 0.22 * escala, inclina: [0.35 * h(8), dx, dz], barra: true });
      } else if (h(9) < (1.15 - 0.22 * pe) * (1 - 0.7 * rampa)) {
        out.push(punhado('pe', x, z, 0.95 + 0.75 * h(10), giro, g, dx, dz));
      }
      continue;
    }
    if (borda) {
      if (sorte < CHANCE.borda && rampa <= 0) out.push({ forma: h(6) < 0.6 ? 'bloco' : 'matacao', zona: 'borda', x, z, escala: 0.4 + 0.75 * tam, alto, giro, afunda: 0.2, barra: true });
      continue;
    }
    const noSope = lisa < SOPE[1];
    const chance = noSope ? CHANCE.matacaoNoSope : CHANCE.matacao + (CHANCE.matacaoNoAlto - CHANCE.matacao) * smoothstep(ALTO[0], ALTO[1], lisa);
    if (sorte < chance && rampa <= 0) {
      const escala = 0.6 + 1.6 * tam ** 1.8;
      out.push({ forma: h(6) < 0.6 ? 'matacao' : 'bloco', zona: noSope ? 'sope' : 'patamar', x, z, escala, alto, giro, afunda: 0.2 * escala, barra: true });
      continue;
    }
    // Cascalho em manchas.
    const mancha = smoothstep(0.35, 0.65, ruidoValor(x / 7, z / 7, S_PEDRA + 20)) * 2;
    if (h(9) < (noSope ? CHANCE.cascalhoNoSope : CHANCE.cascalho) * mancha) {
      out.push(punhado(noSope ? 'sope' : 'patamar', x, z, 0.7 + 0.6 * h(10), giro, g, dx, dz));
    }
  }
  return out;
}

/** Um punhado de cascalho deitado na encosta. */
function punhado(zona: ZonaPedra, x: number, z: number, escala: number, giro: number, g: number, dx: number, dz: number): PedraDaMontanha {
  return { forma: 'cascalho', zona, x, z, escala, alto: 1, giro, afunda: 0.02, inclina: [Math.atan(g), dx, dz], barra: false };
}
