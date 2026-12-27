import { abrir } from '../jogo.mjs';
const j = await abrir({ semente: 42, largura: 390, altura: 844, pref: { 'galapago-camera-auto': '0' } });
const est = () => j.ev(() => { const g = window.__GALAPAGO__, c = g.corpo, o = g.origem, w = (p) => [Math.round(o.x + p.x / 32), Math.round(o.y + p.y / 32)]; return { ela: w(c.pos), totalM: Math.round(c.totalRota / 32), rota: c.emRota(), botao: document.getElementById('ir_campo').textContent, tela: !document.getElementById('loading').classList.contains('off') }; });
const meio = (s) => j.ev((s) => { const e = document.querySelector(s); e.scrollIntoView({ block: 'center' }); const r = e.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; }, s);
const tap = async (x, y) => { await j.toque('touchStart', [[x, y, 5]]); await j.toque('touchEnd', []); await new Promise((r) => setTimeout(r, 60)); await j.passar(100, 17); };
await j.passar(1000, 17);
await tap(...await meio('#config')); await tap(...await meio('#grupoTeleporte summary'));
let b = await meio('#ir_campo'); await j.passar(300, 17); b = await meio('#ir_campo');
console.log('botão em', b, 'por cima:', await j.ev(([x, y]) => document.elementFromPoint(x, y)?.id, b), 'canvas livre em:', JSON.stringify(await j.ev(() => { const l = []; for (let y = 20; y < 844; y += 40) for (let x = 20; x < 390; x += 50) if (document.elementFromPoint(x, y)?.tagName === 'CANVAS') l.push([x, y]); return [l.length, l[0], l.at(-1)]; })));
const livre = await j.ev(() => { for (let y = 800; y > 20; y -= 20) for (let x = 20; x < 390; x += 50) if (document.elementFromPoint(x, y)?.tagName === 'CANVAS') return [x, y]; return null; });
if (livre) { // A: dedo 1 desenha no canvas, dedo 2 toca o botão com o painel aberto
  const [x, y] = livre; await j.toque('touchStart', [[x, y, 1]]); for (let k = 1; k <= 6; k++) { await j.toque('touchMove', [[x + 6 * k, y, 1]]); await j.passar(17, 17); }
  await j.toque('touchStart', [[x + 36, y, 1], [b[0], b[1], 2]]); await j.passar(60, 17); await j.toque('touchEnd', [[x + 36, y, 1]]); await new Promise((r) => setTimeout(r, 400)); await j.passar(60, 17);
  console.log('A: 2º dedo de verdade no botão →', JSON.stringify(await est())); await j.toque('touchEnd', []); await j.passar(500, 17);
}
for (let k = 0; k < 300 && (await est()).botao.includes('PROCURANDO'); k++) { await j.passar(34, 17); await new Promise((r) => setTimeout(r, 30)); }
// B: só um dedo: toca CAMPO, fecha o painel, e começa a desenhar enquanto procura
b = await meio('#ir_campo'); const f = await meio('#configFechar'); b = await meio('#ir_campo'); const t0 = Date.now();
await tap(...b); console.log('B: depois do toque', JSON.stringify(await est()));
await tap(...f); let e = await est(); console.log(`  painel fechado, ${Date.now() - t0} ms`, JSON.stringify(e), 'sob o dedo:', await j.ev(() => document.elementFromPoint(120, 600)?.id || document.elementFromPoint(120, 600)?.tagName));
await j.toque('touchStart', [[120, 600, 1]]); for (let k = 1; k <= 6; k++) { await j.toque('touchMove', [[120 + 8 * k, 600 - 8 * k, 1]]); await j.passar(17, 17); }
console.log('  desenhando', JSON.stringify(await est()));
for (let k = 0; k < 400; k++) { await j.passar(34, 17); await new Promise((r) => setTimeout(r, 30)); e = await est(); if (!e.botao.includes('PROCURANDO') && !e.tela) break; }
console.log(`  chegou, ${Date.now() - t0} ms`, JSON.stringify(e));
for (let k = 1; k <= 8; k++) { await j.toque('touchMove', [[168 - 6 * k, 552 - 6 * k, 1]]); await j.passar(17, 17); }
await j.passar(300, 17); console.log('  mexeu o dedo', JSON.stringify(await est())); await j.toque('touchEnd', []); await j.passar(2000, 17); console.log('  2 s depois', JSON.stringify(await est()));
// C: como a B, mas solta o dedo com a tela de espera em cima
b = await meio('#config'); await tap(...b); await meio('#ir_mata'); await j.passar(300, 17); await new Promise((r) => setTimeout(r, 400)); b = await meio('#ir_mata'); await tap(...b); console.log('C: tocou', await j.ev(() => document.getElementById('ir_mata').textContent)); await tap(...await meio('#configFechar'));
const bot = () => j.ev(() => document.getElementById('ir_mata').textContent);
await j.toque('touchStart', [[120, 600, 1]]); for (let k = 1; k <= 6; k++) { await j.toque('touchMove', [[120 + 8 * k, 600 - 8 * k, 1]]); await j.passar(17, 17); }
let cobriu = false; for (let k = 0; k < 400; k++) { await j.passar(34, 17); await new Promise((r) => setTimeout(r, 30)); e = await est(); if (e.tela && !cobriu) { cobriu = true; await j.passar(300, 17); await j.toque('touchEnd', []); console.log('C: soltou com a tela em cima', JSON.stringify(e)); } if (cobriu && !e.tela && !(await bot()).includes('PROCURANDO')) break; }
console.log('  chegou', await bot(), JSON.stringify(e)); await j.passar(2500, 17); console.log('  2,5 s depois', JSON.stringify(await est()));
// D: o 1º dedo no canvas e o 2º tocando o ⚙ de verdade
await j.ev(() => { window.__cl = 0; document.getElementById('config').addEventListener('click', () => window.__cl++); });
const cf = await meio('#config'); await j.toque('touchStart', [[120, 600, 1]]); await j.passar(60, 17); await j.toque('touchStart', [[120, 600, 1], [cf[0], cf[1], 2]]); await j.passar(60, 17); await j.toque('touchEnd', [[120, 600, 1]]); await new Promise((r) => setTimeout(r, 500));
console.log('D: cliques no ⚙ com outro dedo na tela:', await j.ev(() => window.__cl)); await j.toque('touchEnd', []); await tap(...cf); console.log('   controle, só ele:', await j.ev(() => window.__cl));
console.log(j.erros.slice(0, 3)); await j.fechar(); process.exit(0);
