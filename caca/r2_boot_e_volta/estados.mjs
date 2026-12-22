import { abrir, est, por } from './apoio.mjs';
const j = await abrir({ semente: 0 });
const clic = (id, n = 1) => j.ev(([i, n]) => { for (let k = 0; k < n; k++) document.getElementById(i).click(); }, [id, n]);
const dif = (a, b) => { const o = {}; const f = (p, x, y) => { if (typeof x === 'number' && typeof y === 'number') { if (Math.abs(x - y) > 0.05 * Math.max(1, Math.abs(x)) ) o[p] = [x, y]; } else if (x && y && typeof x === 'object') for (const k of new Set([...Object.keys(x), ...Object.keys(y)])) f(p + '.' + k, x[k], y[k]); else if (x !== y) o[p] = [x, y]; }; f('', a, b); return JSON.stringify(o); };
const ui = () => j.ev(() => ({ rel: !document.getElementById('relatorio').hidden, titulo: document.getElementById('relatorioTitulo').textContent, ops: document.getElementById('relatorioOpcoes').textContent, regra: document.getElementById('relatorioRegra').textContent, evo: document.getElementById('relatorioEvolucao').textContent, faseNec: document.getElementById('faseNec').textContent }));
const rodada = async (nome) => { await j.passar(100); const a = await est(j), ua = await ui(); await j.recarregar(); await j.passar(100); const b = await est(j), ub = await ui(); console.log('==', nome, dif(a, b), dif(ua, ub)); };
for (const c of (process.argv[2] ?? 'fase,rel,sono').split(',')) {
  if (c === 'fase') { await clic('faseTeste', 2); await clic('molharTeste'); await clic('estadoTeste', 3); await rodada('fase+molhada+estado'); }
  if (c === 'rel') { await clic('relatorioAgora'); await rodada('relatório aberto'); }
  if (c === 'fecha') { await j.ev(() => document.querySelector('#relatorioOpcoes button').click()); await rodada('escolheu uma opção'); }
  if (c === 'sono') { await clic('zerarTrecho', 3); await j.passar(3000); await rodada('trecho zerado / apagada'); }
  if (c === 'nado') { const p = await j.ev(() => { const g = window.__GALAPAGO__, o = g.origem; for (let i = 20; i < 60; i++) for (let k = 20; k < 60; k++) if (g.profundidadeAgua(o.x + i, o.y + k) > 0.55) return [o.x + i, o.y + k]; }); if (p) await por(j, ...p); else console.log("sem água funda"); await j.passar(500); await rodada('nadando ' + p); }
  if (c === 'fogo') { await j.ev(() => { const g = window.__GALAPAGO__, f = g.fogo, x = Math.floor(g.corpo.pos.x / 32), y = Math.floor(g.corpo.pos.y / 32); for (let a = -2; a <= 2; a++) for (let b = -2; b <= 2; b++) f.acender({ x: x + a, y: y + b }, { vento: { x: 0, y: 0 }, chuva: 0, neve: 0, secura: 1, crescimento: 1, dias: 0 }); }); await j.passar(1000); await rodada('no fogo'); }
}
console.log(j.erros); await j.fechar(); process.exit(0);
