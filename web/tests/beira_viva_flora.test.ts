import { describe, expect, it } from 'vitest';
import { AVANCO_MAX } from '../src/sim/beira_viva';
import { descreverBacia, ondaAltaEm } from '../src/sim/mapa/hidrografia';
import { JUNCO_TERRA } from '../src/sim/mapa/beira_plantas';
import {
  aguaComBordaEm, baseJogo, decorDaMargemDoRelevo,
} from '../src/sim/mapa/relevo';
import { plantasDaBeiraDoRelevo } from '../src/sim/mapa/plantas_beira';
import { gramaDosChunks } from '../src/sim/mapa/grama_chunk';
import { TAMANHO_CHUNK } from '../src/sim/mapa/campo';

/**
 * R7 (etapa 3): a flora da beira lê a CRISTA da ondulação da margem
 * (micro-relevo + envoltória da ondulação, `ondaAltaEm`), não a linha média: nenhum fio de grama, planta
 * de terra nem ciperácea sob ela; o junco da terra vive na faixa que ela
 * molha. Três sementes, um trecho de rio em cada.
 */
const SEMENTES = [42, 7, 1234];
/** Folga (u): a grama lê a receita numa grade de 1 u (o micro-relevo é exato). Medido nas três: até 0,030; outras passam (B110). */
const TOL = 0.035;

function trecho(semente: number): [number, number] {
  const r = descreverBacia(0, 0, semente, baseJogo).rios[0];
  const i = Math.round((r.pontos.length / 2 - 1) * 0.4);
  return [r.pontos[i * 2], r.pontos[i * 2 + 1]];
}

/** 2×2 chunks em volta do ponto. */
function chunksEm(x: number, z: number): Array<[number, number]> {
  const cx = Math.round(x / TAMANHO_CHUNK), cz = Math.round(z / TAMANHO_CHUNK);
  return [[cx - 1, cz - 1], [cx, cz - 1], [cx - 1, cz], [cx, cz]];
}

/** Distância (u, + na terra) da crista da ondulação; `Infinity` longe da água. */
function alemDaCrista(x: number, z: number, s: number): number {
  const longe = -aguaComBordaEm(x, z, s).borda;
  if (!(longe < AVANCO_MAX + 0.1)) return Infinity;
  return longe - Math.max(0, ondaAltaEm(x, z, s, baseJogo));
}

describe('R7 etapa 3 — flora pela crista da ondulação da margem', () => {
  for (const s of SEMENTES) {
    const [px, pz] = trecho(s);
    it(`semente ${s}: nenhum fio nem cartão de grama sob a crista`, () => {
      let perto = 0, sob = 0, pior = Infinity;
      for (const { lote } of gramaDosChunks(chunksEm(px, pz), s)) {
        for (const [m, n] of [[lote.matrizesTufos, lote.tufos], [lote.matrizesCartoes, lote.cartoes]] as const) {
          for (let i = 0; i < n; i++) {
            const a = alemDaCrista(m[i * 16 + 12], m[i * 16 + 14], s);
            if (!Number.isFinite(a)) continue;
            perto++;
            pior = Math.min(pior, a);
            if (a < -TOL) sob++;
          }
        }
      }
      expect(perto, 'há grama rente à água no trecho').toBeGreaterThan(20);
      expect(sob, `pior ${pior.toFixed(3)} u`).toBe(0);
    });

    it(`semente ${s}: plantas de terra além da crista; junco da terra na faixa que ela molha`, () => {
      const x0 = px - TAMANHO_CHUNK, z0 = pz - TAMANHO_CHUNK, x1 = px + TAMANHO_CHUNK, z1 = pz + TAMANHO_CHUNK;
      for (const p of plantasDaBeiraDoRelevo(x0, z0, x1, z1, s)) {
        if (p.naAgua) continue;
        const a = alemDaCrista(p.x, p.z, s);
        if (p.tipo === 'junco' || p.tipo === 'taboa') {
          const longe = -aguaComBordaEm(p.x, p.z, s).borda;
          const faixa = Math.max(JUNCO_TERRA, ondaAltaEm(p.x, p.z, s, baseJogo));
          expect(longe, `${p.tipo} em ${p.x.toFixed(2)},${p.z.toFixed(2)}`).toBeLessThanOrEqual(faixa + 1e-6);
        } else {
          expect(a, `${p.tipo} em ${p.x.toFixed(2)},${p.z.toFixed(2)}`).toBeGreaterThanOrEqual(0);
        }
      }
      for (const d of decorDaMargemDoRelevo(x0, z0, x1, z1, s)) {
        if (d.tipo !== 'planta' && d.tipo !== 'samambaia') continue;
        expect(alemDaCrista(d.x, d.z, s), `${d.tipo} em ${d.x.toFixed(2)},${d.z.toFixed(2)}`).toBeGreaterThanOrEqual(0);
      }
    });
  }
});
