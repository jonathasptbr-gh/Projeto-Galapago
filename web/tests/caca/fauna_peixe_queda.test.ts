import { expect, it } from 'vitest';
import { cachoeirasNaArea } from '../../src/sim/mapa/cachoeiras';
import { RAIO_MACICO, primeiraMontanha } from '../../src/sim/mapa/montanha';
import { DEFS_MICRO, Microfauna, novoBicho, type Bicho, type ContextoMicro } from '../../src/sim/microfauna';
import { hash2 } from '../../src/sim/mapa/ruido';
import { mundoReal } from './fauna_apoio';
const DT = 1 / 60;
const ctx: ContextoMicro = { estacao: 1, noite: false, dias: 0, come: () => true, comFome: true };
/** O peixe assustado perto de uma queda: passa por ela? (o degrau do nível entre dois quadros seguidos do nado) */
it('peixe que foge sobe ou desce a cachoeira nadando', { timeout: 1500000 }, () => {
  let peixes = 0, fugas = 0, cruza = 0, sobe = 0; const ex: string[] = []; const lugares = new Set<string>(); let quedas = 0;
  for (const s of [1, 2, 3, 5, 6, 7, 11, 42, 99, 1234]) {
    const M = primeiraMontanha(s), R = RAIO_MACICO;
    const qs = cachoeirasNaArea(M.x - R, M.z - R, M.x + R, M.z + R, s).filter((q) => q.alto > 1);
    for (const q of qs) {
      const [qx, qz] = q.linha[0], w = mundoReal(qx, qz, s), anel = new Microfauna(s), cel = DEFS_MICRO.populacao.celula_m;
      quedas++;
      const casas: Bicho[] = [];
      for (let i = Math.floor((qx - 13) / cel); i <= (qx + 13) / cel; i++) for (let k = Math.floor((qz - 13) / cel); k <= (qz + 13) / cel; k++)
        casas.push(...anel.daCelula(i, k, w.m, ctx).filter((b) => b.esp === 'peixe'));
      for (const c of casas) {
        peixes++;
        for (let n = 0; n < 4; n++) {
          fugas++;
          const mf = new Microfauna(n), b: Bicho = { ...novoBicho('teste:peixe', 'peixe', c.casaX, c.casaZ, c.casaX, c.casaZ, c.fase, true), corrente: c.corrente };
          const a = (hash2(n, 3, 77) + n / 4) * Math.PI * 2, j = { x: b.x + 6 * Math.cos(a), z: b.z + 6 * Math.sin(a) };
          let y = w.m.altura!(b.x, b.z), maior = 0;
          for (let t = 0; t < 12 && b.estado !== 'escondido'; t += DT) {
            const d = Math.hypot(b.x - j.x, b.z - j.z), p = Math.min(3 * DT, d);
            if (d > 1) { j.x += ((b.x - j.x) / d) * p; j.z += ((b.z - j.z) / d) * p; }
            for (const id of mf.bichos.keys()) if (id !== b.id) mf.bichos.delete(id);
            mf.bichos.set(b.id, b);
            if (mf.passo(DT, { ...j, movendo: true, correndo: false, noAr: false, nadando: false, escondida: false }, ctx, w.m, null).length) break;
            const y2 = w.m.altura!(b.x, b.z);
            if (Math.abs(y2 - y) > Math.abs(maior)) maior = y2 - y;
            y = y2;
          }
          if (Math.abs(maior) > 1) { cruza++; lugares.add(`${s}:${qx.toFixed(0)},${qz.toFixed(0)}`); if (maior > 0) sobe++; if (ex.length < 12) ex.push(`semente ${s}, queda de ${q.alto.toFixed(1)} u em (${qx.toFixed(0)}, ${qz.toFixed(0)}): o peixe salta ${maior.toFixed(1)} u num quadro`); }
        }
      }
    }
  }
  console.log(`peixes a até ~13 m de uma queda: ${peixes}; sustos: ${fugas}; atravessam a queda: ${cruza} (subindo ${sobe}); esperado 0; quedas olhadas ${quedas}, com travessia ${lugares.size}\n${ex.join('\n')}`);
  expect(cruza).toBe(0);
});
