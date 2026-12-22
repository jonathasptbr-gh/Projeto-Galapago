// Nublado (precipitação 0,05: sem pingo na tela) molha e segura poça?
import { abrir } from '../jogo.mjs'; import { servir } from './servidor.mjs';
const j = await abrir({ base: await servir(), semente: 42 });
const r = await j.ev(() => {
  const g = window.__GALAPAGO__, a = g.agua; const L = [];
  const m = (nome) => { let vol = 0, n = 0; for (let i = 0; i < a.agua.length; i++) if (!a.rios.has(i)) { vol += a.agua[i]; if (a.agua[i] > 0.01) n++; } L.push({ nome, encharque: +a.encharque.toFixed(2), cheia: +a.cheia.toFixed(2), volume: +vol.toFixed(2), 'células com >1 cm': n }); };
  const zera = () => { a.encharque = 0; a.cheia = 0; for (let k = 0; k < 6; k++) g.simularChuva(0, 200); };
  m('início seco'); g.simularChuva(0.05, 386); m('1 dia nublado (0,05), partindo do seco');
  zera(); m('seco'); g.simularChuva(0.95, 150); m('150 s de tempestade'); g.simularChuva(0, 386); m('+ 1 dia limpo (0)');
  zera(); g.simularChuva(0.95, 150); m('150 s de tempestade'); g.simularChuva(0.05, 386); m('+ 1 dia nublado (0,05)');
  return L;
});
console.table(r); await j.fechar(); process.exit(0);
