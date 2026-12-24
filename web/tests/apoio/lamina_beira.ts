/**
 * B60: onde a água do rio fica mais alta que a terra encostada nela. É a
 * medida da opção MARGEM FIRME e o lugar a que o TELEPORTE leva para compará-la.
 * Puro em `(semente, área)`.
 */
import { alturaJogoEm, inclinacaoJogoEm } from '../../src/sim/mapa/altura_jogo';
import { baciasDescritasNaArea } from '../../src/sim/mapa/hidrografia';
import { MANSO } from '../../src/sim/mapa/lugares_montanha';
import { OUTRO } from '../../src/sim/mapa/lugares_relevo';
import { aguaFixaEm, baseJogo } from '../../src/sim/mapa/relevo';
import { MARGEM_FIRME } from '../../src/sim/mapa/relevo_opcao';

export interface PontoDaBeira {
  /** A linha d'água, e o rumo dela para a terra (unitário). */
  x: number;
  z: number;
  fora: readonly [number, number];
  /** Quanto (u) a água fica acima da terra encostada nela (`ENCOSTADA`). */
  alto: number;
}

/** A que distâncias (u) da linha d'água a terra conta (mais perto, a malha ainda desce ao fundo em toda margem), e o passo (u) da procura da linha. */
const ENCOSTADA = [0.3, 0.5, 0.7] as const;
const PASSO = 0.1;
/** Além disto (u) do eixo é lagoa ou junção, não a beira do rio. */
const LARGA = 12;

/** As duas beiras de cada rio da área, a cada `pula` pontos da linha fina (~0,5 u de caminho cada). */
export function* beirasDosRios(x0: number, z0: number, x1: number, z1: number, semente: number, pula = 2): Generator<PontoDaBeira> {
  for (const b of baciasDescritasNaArea(x0, z0, x1, z1, semente, baseJogo)) for (const r of b.rios) {
    const f = r.fino;
    for (let i = 4; i < f.length / 2 - 3; i += pula) {
      const x = f[i * 2], z = f[i * 2 + 1];
      if (x < x0 || x > x1 || z < z0 || z > z1) continue;
      const tx = f[i * 2 + 2] - f[i * 2 - 2], tz = f[i * 2 + 3] - f[i * 2 - 1], l = Math.hypot(tx, tz) || 1, meio = aguaFixaEm(x, z, semente);
      if (!meio) continue;
      for (const q of [1, -1]) {
        const nx = (-tz / l) * q, nz = (tx / l) * q;
        let nivel = meio.nivel, d = PASSO;
        for (; d < LARGA; d += PASSO) {
          const a = aguaFixaEm(x + nx * d, z + nz * d, semente);
          if (!a) break;
          nivel = a.nivel;
        }
        if (d >= LARGA) continue;
        let alto = -Infinity;
        for (const e of ENCOSTADA) {
          const px = x + nx * (d + e), pz = z + nz * (d + e);
          if (aguaFixaEm(px, pz, semente)) break;
          alto = Math.max(alto, nivel - alturaJogoEm(px, pz, semente));
        }
        yield { x: x + nx * d, z: z + nz * d, fora: [nx, nz], alto };
      }
    }
  }
}

/** A menor lâmina (u) que vale mostrar, e até onde (u) se procura. */
export const LAMINA_MIN = 0.15;
const RAIOS: readonly number[] = [420, 800];
/** A que distância (u) da água ela para. */
const RECUO = 2.5;

/**
 * O lugar em volta de `de` em que a água fica mais alta no ar com a MARGEM
 * FIRME desligada: é ali que se vê o que ela segura. Ela fica em
 * terra, de frente para a água; `null` se não há nenhum.
 */
export function lugarDaLamina(
  semente: number, de: { x: number; z: number }, vistos: readonly { x: number; z: number }[] = [],
): { x: number; z: number; olhar: readonly [number, number]; alto: number } | null {
  const ligada = MARGEM_FIRME.ligada;
  MARGEM_FIRME.ligada = false;
  try {
    for (const raio of RAIOS) {
      let melhor: ReturnType<typeof lugarDaLamina> = null;
      for (const p of beirasDosRios(de.x - raio, de.z - raio, de.x + raio, de.z + raio, semente, 5)) {
        if (p.alto <= (melhor?.alto ?? LAMINA_MIN)) continue;
        const x = p.x + p.fora[0] * RECUO, z = p.z + p.fora[1] * RECUO;
        if (vistos.some((v) => Math.hypot(v.x - x, v.z - z) < OUTRO)) continue;
        if (aguaFixaEm(x, z, semente) || inclinacaoJogoEm(x, z, semente) > MANSO) continue;
        melhor = { x, z, olhar: [-p.fora[0], -p.fora[1]], alto: p.alto };
      }
      if (melhor) return melhor;
    }
    return null;
  } finally {
    MARGEM_FIRME.ligada = ligada;
  }
}
