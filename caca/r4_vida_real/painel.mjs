// Relatório e painel da lua em telas reais: todos os botões alcançáveis pelo dedo? Rola?
import { abrir, instalar, save } from './ap.mjs';
const [W, H] = [Number(process.argv[2] ?? 740), Number(process.argv[3] ?? 330)];
const j = await abrir({ semente: 42, largura: W, altura: H, pref: { 'galapago-sobrevivencia': '1' } });
await instalar(j); await j.passar(300);
const ver = (nome) => j.ev((nome) => { const R = document.getElementById('relatorio'), r = R.getBoundingClientRect(); return [nome, 'painel', Math.round(r.top), Math.round(r.bottom), 'rola', R.scrollHeight - R.clientHeight, ...[...document.querySelectorAll('#relatorioOpcoes button')].map((b) => { const q = b.getBoundingClientRect(); const ys = [.2, .5, .8].map((k) => { const y = q.top + q.height * k, t = document.elementFromPoint(q.left + q.width / 2, y); return y < 0 || y > innerHeight ? 'FORA' : b.contains(t) ? 'ok' : (t?.id || t?.tagName); }); return `${Math.round(q.top)}-${Math.round(q.bottom)} ${ys}`; })].join(' | '); }, nome);
for (let k = 0; k < 6; k++) { await j.ev(() => document.getElementById('relatorioAgora').click()); await j.passar(60); if (k < 3 || k === 5) console.log(await ver('RELATÓRIO ' + k)); await j.ev(() => document.querySelector('#relatorioOpcoes button').click());
  await j.ev(() => document.getElementById('pularLua').click()); await j.passar(60); if (k < 3 || k === 5) console.log(await ver('LUA ' + k));
  if (k === 5) { const c = await j.ev(() => { const r = document.getElementById('relatorio').getBoundingClientRect(); return [r.left + r.width / 2, r.bottom - 40]; }); await j.toque('touchStart', [[...c, 3]]); for (let q = 1; q < 10; q++) { await j.toque('touchMove', [[c[0], c[1] - q * 15, 3]]); await new Promise((r) => setTimeout(r, 30)); } await j.toque('touchEnd', []); await new Promise((r) => setTimeout(r, 500)); console.log('rolou', await j.ev(() => document.getElementById('relatorio').scrollTop)); }
  await j.ev(() => document.querySelector('#relatorioOpcoes button').click()); }
await j.fechar(); process.exit(0);
