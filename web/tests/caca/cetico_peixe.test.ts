// CÉTICO FAUNA-1: as quedas da semente S; pedras reais no caminho; contrafactual de nível.
import { expect, it } from 'vitest';
import { cachoeirasNaArea } from '../../src/sim/mapa/cachoeiras';
import { RAIO_MACICO, primeiraMontanha } from '../../src/sim/mapa/montanha';
import { DEFS_MICRO, Microfauna, novoBicho, type Bicho, type ContextoMicro } from '../../src/sim/microfauna';
import { mundoReal } from './fauna_apoio';
const seguro = (w: any): any => { const f = w.m.altura; w.m.altura = (x: number, z: number) => { try { return f(x, z); } catch { return NaN; } }; return w; };
const DT = 1 / 30, ctx: ContextoMicro = { estacao: 1, noite: false, dias: 0, come: () => true, comFome: true };
it('peixe', { timeout: 3e6 }, () => {
  let quedas = 0, peixes = 0, comPeixe = 0; const R: any = {}, ex: string[] = [];
  for (const s of (process.env.SEM ?? '99').split(',').map(Number)) {
    const M = primeiraMontanha(s), Q = RAIO_MACICO;
    for (const q of cachoeirasNaArea(M.x - Q, M.z - Q, M.x + Q, M.z + Q, s).filter((k) => k.alto > 1)) {
      const [qx, qz] = q.linha[0], w = seguro(mundoReal(qx, qz, s)), anel = new Microfauna(s), cel = DEFS_MICRO.populacao.celula_m, casas: Bicho[] = []; quedas++;
      for (let i = Math.floor((qx - 13) / cel); i <= (qx + 13) / cel; i++) for (let k = Math.floor((qz - 13) / cel); k <= (qz + 13) / cel; k++) casas.push(...anel.daCelula(i, k, w.m, ctx).filter((b) => b.esp === 'peixe'));
      if (casas.length) comPeixe++; peixes += casas.length;
      for (const modo of ['real', 'nivel']) for (const c of casas) for (let n = 0; n < 6; n++) {
        const y0 = w.m.altura!(c.casaX, c.casaZ);
        const m = modo === 'real' ? w.m : { ...w.m, prof: (x: number, z: number) => (Math.abs(w.m.altura!(x, z) - y0) > 0.6 ? 0 : w.m.prof(x, z)) };
        const mf = new Microfauna(n + 50), b: Bicho = { ...novoBicho('teste:peixe', 'peixe', c.casaX, c.casaZ, c.casaX, c.casaZ, c.fase, true), corrente: c.corrente };
        const a = (n / 6) * 6.283 + 0.3, j = { x: b.x + 5 * Math.cos(a), z: b.z + 5 * Math.sin(a) }; let y = y0, maior = 0, onde = '', prev = { x: b.x, z: b.z };
        const o = (R[modo] ??= { sustos: 0, salta1: 0, sobe: 0, fugiu: 0 }); o.sustos++;
        for (let t = 0; t < 10 && b.estado !== 'escondido'; t += DT) {
          const d = Math.hypot(b.x - j.x, b.z - j.z), p = Math.min(3 * DT, d); if (d > 1) { j.x += ((b.x - j.x) / d) * p; j.z += ((b.z - j.z) / d) * p; }
          for (const id of mf.bichos.keys()) if (id !== b.id) mf.bichos.delete(id); mf.bichos.set(b.id, b);
          prev = { x: b.x, z: b.z }; if (mf.passo(DT, { ...j, movendo: true, correndo: false, noAr: false, nadando: false, escondida: false }, ctx, m, null).length) break;
          const y2 = w.m.altura!(b.x, b.z); if (Math.abs(y2 - y) > Math.abs(maior)) { maior = y2 - y; onde = `(${prev.x.toFixed(2)}, ${prev.z.toFixed(2)})->(${b.x.toFixed(2)}, ${b.z.toFixed(2)}) prof ${w.m.prof(prev.x, prev.z).toFixed(2)}->${w.m.prof(b.x, b.z).toFixed(2)} alfa ${b.alfa}`; } y = y2;
        }
        if (Math.hypot(b.x - c.casaX, b.z - c.casaZ) > 1) o.fugiu++;
        if (Math.abs(maior) > 0.8) { o.salta1++; if (maior > 0) o.sobe++; if (modo === 'real' && ex.length < 8) ex.push(`s${s} queda ${q.alto.toFixed(1)} u em (${qx.toFixed(0)}, ${qz.toFixed(0)}) salta ${maior.toFixed(2)} ${onde}`); }
      }
    } }
  console.log(`quedas ${quedas}, com peixe ${comPeixe}, peixes ${peixes}`, JSON.stringify(R), '\n' + ex.join('\n')); expect(1).toBe(1);
});
