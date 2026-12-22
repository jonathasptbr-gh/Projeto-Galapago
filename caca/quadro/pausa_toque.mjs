// QUADRO-2: com o RELATÓRIO aberto (jogo em pausa), o toque fora do painel continua mandando no jogo.
import { abrir } from '../jogo.mjs';
import { servir } from './servir.mjs';
const j = await abrir({ base: await servir(), semente: 42, largura: 412, altura: 915, pref: { 'galapago-sobrevivencia': '1', 'galapago-hab-cratera': '1' } });
await j.passar(1000);
const est = () => j.ev(() => { const g = window.__GALAPAGO__; return { pos: { ...g.corpo.pos }, selos: g.edicoesRelevo.length, rota: g.corpo.emRota(), traco: g.corpo.traco.length, noAr: g.corpo.noAr(), relatorio: !document.querySelector('#relatorio').hidden,
  t: g.tempo.segundos, sono: g.registro ? JSON.parse(g.registro()).sobrevivencia ?? null : null }; });
await j.ev(() => document.querySelector('#relatorioAgora').click());
await j.passar(300);
const a = await est();
const caixa = await j.ev(() => { const r = document.querySelector('#relatorio').getBoundingClientRect(); return [r.top, r.bottom]; });
const [x, y] = [206, Math.min(900, caixa[1] + 60)];
console.log('painel y', caixa, 'dedo em', x, y, 'alvo do toque:', await j.ev(([x, y]) => document.elementFromPoint(x, y)?.id || document.elementFromPoint(x, y)?.tagName, [x, y]));
// 1) segurar 600 ms
await j.toque('touchStart', [[x, y, 1]]); await j.passar(600); await j.toque('touchEnd', []); await j.passar(500);
const b = await est();
// 2) duplo toque
for (let k = 0; k < 2; k++) { await j.toque('touchStart', [[x, y, 1]]); await j.passar(50); await j.toque('touchEnd', []); await j.passar(80); }
await j.passar(300);
const c = await est();
// 3) riscar
await j.toque('touchStart', [[x, y, 1]]);
for (let k = 1; k < 8; k++) { await j.toque('touchMove', [[x + k * 10, y - k * 6, 1]]); await j.passar(33); }
await j.toque('touchEnd', []); await j.passar(300);
const d = await est();
const ver = (n, s) => console.log(n, JSON.stringify({ ...s, sono: s.sono && { sono: s.sono.sono, sede: s.sono.sede, fome: s.sono.fome } }));
ver('pausado   ', a); ver('segurar   ', b); ver('duplo     ', c); ver('traço     ', d);
// fecha o painel e deixa andar
await j.ev(() => document.querySelector('#relatorioOpcoes button').click());
await j.passar(1500); ver('fechado+1,5s', await est());
console.log('ESPERADO em pausa: selos 0, noAr false, rota false, necessidades iguais. OBTIDO: acima.');
console.log(j.erros); await j.fechar(); process.exit(0);
