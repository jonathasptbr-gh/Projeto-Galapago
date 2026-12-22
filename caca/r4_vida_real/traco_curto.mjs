// Traço curto de dedo até um ponto a D metros: quanto ela anda?
import { abrir, instalar, save } from './ap.mjs';
const [sem, x, z] = process.argv.slice(2).map(Number);
const j = await abrir({ semente: sem, largura: 300, altura: 600, pref: { 'galapago-sobrevivencia': '1', 'galapago-vida-v1': save(sem, { sede: .3 }, { idadeDias: 2.7 }, { semente: sem, origemX: Math.floor((x - 40) / 16) * 16, origemZ: Math.floor((z - 40) / 16) * 16, x, z, olharX: 1, olharZ: 0 }) } });
await instalar(j); await j.ev(() => { window.__GALAPAGO__.pipeline.render = () => {}; }); await j.passar(700, 50);
for (const [dx, dy] of [[15, 0], [0, -15], [30, 0], [0, -30], [0, 30], [60, 0], [0, -60], [0, -120]]) {
  await j.ev(() => { window.__GALAPAGO__.corpo.cancelarRota(); }); await j.passar(200, 50); const a = await j.ev(() => window.P());
  await j.toque('touchStart', [[150, 330, 1]]); for (let q = 1; q <= 6; q++) { await j.toque('touchMove', [[150 + dx * q / 6, 330 + dy * q / 6, 1]]); await j.passar(33, 33); } await j.toque('touchEnd', []);
  await j.passar(50, 50); const l = []; for (let k = 0; k < 9; k++) { await j.passar(500, 50); l.push(await j.ev((a) => { const g = window.__GALAPAGO__, P = window.P(), s = window.S(); return `${Math.hypot(P[0] - a[0], P[1] - a[1]).toFixed(1)}${g.corpo.emRota() ? 'R' : g.corpo.autonomia[0]}${window.aviso().includes('BEB') ? 'B' : ''}`; }, a)); }
  const px = await j.ev(() => { const P = window.P(), A = window.tela(P[0], P[1]), B = window.tela(P[0] + 1, P[1]); return Math.hypot(A[0] - B[0], A[1] - B[1]).toFixed(1); });
  console.log(`dedo ${dx},${dy} px (1 m = ${px} px): distância a cada 0,5 s: ${l.join(' ')} sede ${await j.ev(() => window.S().sede)}`);
}
await j.fechar(); process.exit(0);
