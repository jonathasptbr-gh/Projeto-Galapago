// CRAT-1 só por toque: segurar parada 2x (sem sair do lugar), depois traço reto para cima passando pela árvore.
import { abrir, T, instalar } from './comum.mjs';
const j = await abrir({ semente: +(process.argv[2] ?? 11), pref: { 'galapago-camera-auto': '0', 'galapago-hab-cratera': '1' } });
const D = +(process.argv[3] ?? 2.45), N = +(process.argv[4] ?? 2);
await instalar(j); await j.passar(300);
const cs = await j.ev(() => K.livres(-3, 7, 1.6)); console.log('candidatas', cs.length);
const a = cs[+(process.argv[5] ?? 0)]; if (!a) process.exit(0);
await j.ev(([a, d]) => K.por(a, d), [a, 3 + D]); await j.jogar(1500, 33);
const andar = async (rot) => { // toque de verdade: traço de baixo para cima
  await j.ev((a) => K.por(a, 2.5), a); await j.jogar(1200, 33); await j.ev((a) => K.por(a, 2.5), a); await j.passar(50);
  await T(j, 'Start', [120, 400, 1]); for (let k = 1; k <= 12; k++) { await T(j, 'Move', [120, 400 - 15 * k, 1]); await j.passar(17, 17); } await T(j, 'End');
  let m = 9, lat = 0; for (let k = 0; k < 70; k++) { await j.passar(50, 25); const p = await j.ev((a) => { const e = K.eu(), y = window.__GALAPAGO__.rig.yaw, dx = e.x - a.x, dz = e.z - a.z; return [Math.hypot(dx, dz), dx * Math.cos(y) - dz * Math.sin(y), dx * Math.sin(y) + dz * Math.cos(y)]; }, a); if (p[0] < m) m = p[0]; lat = Math.max(lat, Math.abs(p[1])); var fim = p[2]; }
  console.log(`  ${rot}: menor distância ao centro do tronco ${m.toFixed(2)} m, desvio lateral ${lat.toFixed(2)}, terminou ${fim < 0 ? 'depois' : 'ANTES'} dele (${fim.toFixed(2)})`);
};
console.log('árvore', a, await j.ev((a) => K.arv(a), a)); await andar('árvore em pé');
for (let k = 0; k < N; k++) {
  await j.ev(([a, d]) => K.por(a, d), [a, 3 + D]); if (k === 0) await j.passar(100);
  await T(j, 'Start', [120, 440, 2]); await j.jogar(700); await T(j, 'End'); await j.assentar(); await j.jogar(800, 33);
  console.log(`cratera ${k + 1}`, await j.ev((a) => { const e = window.__GALAPAGO__.edicoesRelevo.at(-1); return { ...K.arv(a), dist: e && +Math.hypot(e.x-a.x, e.z-a.z).toFixed(2) }; }, a));
}
await andar('na sessão'); console.log('  bloqueio', (await j.ev((a) => K.arv(a), a)).bloqueio);
await j.recarregar(); await instalar(j); await j.passar(300);
console.log('recarregado', await j.ev((a) => K.arv(a), a)); await andar('recarregado');
console.log(j.erros); await j.fechar(); process.exit(0);
