// FOGO-1 e FOGO-4: impacto do tiro no pé (fila do corpo, com umidade e clima valendo); cratera por segurar de verdade. Controles: árvore de fruto e árvore do mesmo chunk não queimadas.
import { abrir, T, instalar } from './comum.mjs';
const j = await abrir({ semente: +(process.argv[2] ?? 7), largura: 300, altura: 500, pref: { 'galapago-camera-auto': '0', 'galapago-hab-cratera': '1', 'galapago-hab-fogo': '1' } });
await instalar(j); await j.ev(() => window.__GALAPAGO__.tempo.pularPara({ estacao: 2, diaDaEstacao: 5, hora: 12 })); await j.passar(300);
const arvs = await j.ev(() => window.__GALAPAGO__.arvoresFruto(70)); let a, antes; const t0 = Date.now();
for (const b of arvs) { if (Date.now() - t0 > 50e3) break; await j.ev((b) => K.por(b, 3), b); await j.passar(800, 33); antes = await j.ev((b) => [K.copa(b), K.frutos(b)], b); if (antes[1][0] < 3) continue;
  await j.ev((b) => { K.por(b, 3); K.tiro(b); }, b); await j.passar(6000, 50); if (await j.ev((b) => K.copa(b), b) < antes[0] * 0.95) { a = b; break; } }
if (!a) { console.log('nada queimou', arvs.length, antes); await j.fechar(); process.exit(0); }
await j.ev((b) => K.por(b, 4), a); const c = await j.ev((a) => window.__GALAPAGO__.arvoresFruto(12).filter((b) => Math.hypot(b.x-a.x, b.z-a.z) > 3).map((b) => ({ x: b.x, z: b.z, f: K.frutos(b) })).find((b) => b.f[0] > 2) ?? null, a);
for (let s = 0; s < 30; s += 5) { await j.passar(5000, 50); if (s % 10 === 0) await j.ev((b) => K.por(b, 4), a); }
await j.passar(200);
const est = () => j.ev((a) => { const g = window.__GALAPAGO__; return { copa: K.copa(a), frutos: K.frutos(a), estado: g.fogo.estado({ x: Math.floor(a.x)-g.origem.x, y: Math.floor(a.z)-g.origem.y }) }; }, a);
console.log('FOGO-1 antes', antes, 'depois', await est(), 'controle', c, c && await j.ev((c) => [K.copa(c), K.frutos(c)], c));
await j.ev((b) => K.por(b, 3), a); await j.passar(1500, 33);
await j.ev(async () => { const c = window.__caca; c.desenho = true; for (let i = 0; i < 3; i++) { c.quadro(16.7); await new Promise((r) => setTimeout(r, 50)); } });
await j.page.screenshot({ path: new URL('./fruto.png', import.meta.url).pathname, timeout: 90000 }); await j.fechar(); process.exit(0);
