// Elementos cortados, cobertos ou fora da tela em 320×568 e 667×375, com tudo aceso.
import { abrir } from '../jogo.mjs'; import { servir } from '../clima_tempo/servidor.mjs';
import { save } from '../cetico_vida/ap.mjs';
const [W, H] = (process.argv[2] ?? '320x568').split('x').map(Number);
const PASTA = process.argv[3];
const j = await abrir({ semente: 42, largura: W, altura: H, base: await servir(), pref: { 'galapago-sobrevivencia': '1', 'galapago-vida-v1': save(42, { sono: .4 }, { idadeDias: 6 }, null, 20 * 86400 + 11 * 3600) } });
const clicar = (id) => j.ev((id) => document.getElementById(id).click(), id);
const ver = (nome, sels) => j.ev(([nome, sels]) => [nome, ...sels.map((s) => { const e = document.querySelector(s); if (!e) return s + ': —'; const r = e.getBoundingClientRect(); const x = r.x + r.width / 2, y = r.y + r.height / 2, t = document.elementFromPoint(x, y); return `${s}: [${r.left.toFixed(0)},${r.top.toFixed(0)} → ${r.right.toFixed(0)},${r.bottom.toFixed(0)}] rola ${e.scrollWidth}/${e.clientWidth} × ${e.scrollHeight}/${e.clientHeight} por cima: ${t?.id || t?.tagName} "${(e.textContent ?? '').slice(0, 60).replace(/\n/g, '/')}"`; })].join('\n   '), [nome, sels]);
const foto = async (n) => { if (PASTA) await j.page.screenshot({ path: `${PASTA}/${W}_${n}.png` }); };
await j.passar(300, 90);
await clicar('contadorComida'); for (let k = 0; k < 5; k++) await clicar('estadoTeste');
await j.passar(1500, 90);
console.log(await ver('barra', ['#necessidades', '#iconesNec', '#faseNec', '#avisoNec', '#config']));
await foto('barra');
await clicar('relatorioAgora'); await j.passar(200, 90);
console.log(await ver('relatorio', ['#relatorio', '#relatorioTitulo', '#relatorioOpcoes button:last-child', '#config'])); await foto('relatorio');
await j.ev(() => document.querySelector('#relatorioOpcoes button').click());
await j.passar(200, 90); await clicar('pularLua'); await j.passar(200, 90);
console.log(await ver('lua', ['#relatorio', '#relatorioRegra', '#relatorioOpcoes button', '#config'])); await foto('lua');
await j.ev(() => document.querySelector('#relatorioOpcoes button').click());
for (let k = 0; k < 6; k++) { await clicar('pularLua'); await j.passar(100, 90); if (k < 5) await j.ev(() => document.querySelector('#relatorioOpcoes button').click()); }
console.log(await ver('7ª lua', ['#relatorio', '#relatorioTitulo', '#relatorioOpcoes button', '#relatorioEvolucao', '#config'])); await foto('lua7');
await j.ev(() => document.querySelector('#relatorioOpcoes button').click());
await clicar('config'); await j.ev(() => document.querySelectorAll('details.grupo').forEach((d) => (d.open = true))); await j.passar(100, 90);
console.log(await ver('painel', ['#configPanel', '#configFechar', '#configLista', '#detalhes']));
console.log('botões cortados na largura:', await j.ev(() => [...document.querySelectorAll('#configPanel button, #configPanel summary, #detalhes > div')].filter((b) => b.scrollWidth > b.clientWidth + 1).map((b) => b.id + ':' + b.textContent)));
await foto('painel');
console.log(j.erros); await j.fechar(); process.exit(0);
