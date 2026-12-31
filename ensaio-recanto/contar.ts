import { inicioDoMundo } from '../web/src/sim/mapa/inicio';
import { clareiras, lagoas, umPorLugar, vales } from './regra';
const [sem, ate] = process.argv.slice(2).map(Number), R = Number(process.argv[4] ?? 400);
for (let s = sem; s < ate; s++) {
  const semente = [42, 20261130, 7][s] ?? 1000 + s * 7919, t = Date.now(), [ix, iz] = inicioDoMundo(semente);
  const a = [ix - R, iz - R, ix + R, iz + R] as const;
  const v = umPorLugar(vales(...a, semente), 40), c = umPorLugar(clareiras(...a, semente), 40);
  console.log(JSON.stringify({ semente, inicio: [ix, iz], ms: Date.now() - t, lagoas: lagoas(...a, semente).length, vales: v, clareiras: c }));
}
