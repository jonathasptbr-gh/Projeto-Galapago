// Segurar parado (gesto de verdade) no mesmo lugar: a cratera recusada ainda gasta fome?
import { abrir } from './servir.mjs';
const j = await abrir({ semente: 42, pref: { 'galapago-hab-cratera': '1', 'galapago-sobrevivencia': '1' } });
const est = () => j.ev(() => { let r = window.__GALAPAGO__.registro(); if (typeof r === 'string') r = JSON.parse(r); return { selos: window.__GALAPAGO__.edicoesRelevo.length, fome: r.sobrevivencia?.fome ?? r.sobrevivencia?.necessidades?.fome ?? JSON.stringify(r.sobrevivencia).slice(0, 300), aviso: document.getElementById('relevoInfo').textContent }; });
const p0 = await j.ev(() => { const g = window.__GALAPAGO__; return [g.origem.x + g.corpo.pos.x / 32, g.origem.y + g.corpo.pos.y / 32]; });
console.log('início', await est());
for (let k = 0; k < 5; k++) {
  await j.por(p0[0], p0[1], 1, 0);
  const a = await est();
  await j.toque('touchStart', [[120, 300, 1]]); await j.jogar(600); await j.toque('touchEnd', []); await j.jogar(100);
  const b = await est();
  console.log(`segurar ${k + 1}: selos ${a.selos} -> ${b.selos}; fome ${a.fome} -> ${b.fome} (${(b.fome - a.fome).toFixed(4)}); ${b.aviso}`);
  await j.assentar(); await j.jogar(600);
}
// controle: o mesmo tempo sem segurar
const a = await est(); await j.jogar(700); const b = await est(); console.log('controle 0,7 s parado:', (b.fome - a.fome).toFixed(4));
console.log(j.erros); await j.fechar(); process.exit(0);
