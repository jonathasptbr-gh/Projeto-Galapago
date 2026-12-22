// CRAT-2: segura parada 4x sem reposicionar; controles: habilidade desligada; mudar de lugar depois da recusa.
import { abrir, T } from './comum.mjs';
for (const hab of ['1', '0']) {
  const j = await abrir({ semente: 7, pref: { 'galapago-hab-cratera': hab, 'galapago-sobrevivencia': '1' } });
  const est = () => j.ev(() => { let r = window.__GALAPAGO__.registro(); if (typeof r === 'string') r = JSON.parse(r); const s = r.sobrevivencia, e = document.getElementById('relevoInfo'); return { selos: window.__GALAPAGO__.edicoesRelevo.length, fome: s?.fome ?? s?.necessidades?.fome, aviso: e.textContent, visivel: e.getClientRects().length > 0, viv: JSON.stringify(s).match(/"cratera":[^,}]*/g) }; });
  for (let k = 0; k < 4; k++) { const a = await est(); await T(j, 'Start', [120, 440, 1]); await j.jogar(700); await T(j, 'End'); await j.jogar(100); const b = await est(); console.log('hab', hab, `segurar ${k + 1}: selos ${a.selos}->${b.selos} fome ${(b.fome - a.fome).toFixed(4)}`, b.aviso, '| texto visível na tela:', b.visivel, b.viv); await j.assentar(); }
  console.log(j.erros); await j.fechar();
}
process.exit(0);
