import { baciasDescritasNaArea } from '../../src/sim/mapa/hidrografia';
import { RAIO_MACICO, primeiraMontanha } from '../../src/sim/mapa/montanha';
import { aguaFixaEm, alturaProcedural, baseJogo } from '../../src/sim/mapa/relevo';

/** Até onde (u) do cume vale a regra da montanha (`ma2_rios`) e a coroa em volta dela, onde o B84 só fecha com a MONTANHA DE PEDRA. */
const COROA = RAIO_MACICO + 60;

/**
 * B84: os rios das bacias da área, seguidos a cada `passo` u da nascente à
 * foz: quantos trechos sobem, quantos têm um lado (`umLado`) ou os dois
 * (`crista`) mais de 0,3 u abaixo da água até 12 u da beira, e o pior.
 */
export function riosNoVale(x0: number, z0: number, x1: number, z1: number, semente: number, passo = 4, de = COROA, ate = Infinity) {
  const m = primeiraMontanha(semente), r = { pontos: 0, sobe: 0, umLado: 0, crista: 0, pior: 0, onde: [0, 0] };
  for (const b of baciasDescritasNaArea(x0, z0, x1, z1, semente, baseJogo)) for (const rio of b.rios) {
    const nf = rio.fino.length / 2 - 1, n = rio.niveis.length - 1;
    let antes = Infinity;
    for (let i = 8; i < nf - 8; i += passo * 2) {
      const x = rio.fino[i * 2], z = rio.fino[i * 2 + 1], agua = aguaFixaEm(x, z, semente);
      const doCume = Math.hypot(x - m.x, z - m.z);
      if (!agua || doCume < de || doCume > ate) { antes = Infinity; continue; }
      r.pontos++;
      if (agua.nivel > antes + 0.05) r.sobe++;
      antes = agua.nivel;
      const tx = rio.fino[i * 2 + 4] - rio.fino[i * 2 - 4], tz = rio.fino[i * 2 + 5] - rio.fino[i * 2 - 3], l = Math.hypot(tx, tz) || 1;
      const beira = rio.raios[Math.round((i / nf) * n)] * 0.84 + 0.4;
      const lado = (q: number): number => Math.min(...[3, 5, 8, 12].map((d) => {
        const px = x - (tz / l) * q * (beira + d), pz = z + (tx / l) * q * (beira + d);
        // O outro braço da água, mais baixo, não é chão ao lado.
        return aguaFixaEm(px, pz, semente) ? Infinity : alturaProcedural(px, pz, semente);
      }));
      const a = agua.nivel - lado(1), c = agua.nivel - lado(-1), dois = Math.min(a, c);
      if (Math.max(a, c) > 0.3) r.umLado++;
      if (dois > 0.3) r.crista++;
      if (dois > r.pior) { r.pior = dois; r.onde = [x, z]; }
    }
  }
  return r;
}
