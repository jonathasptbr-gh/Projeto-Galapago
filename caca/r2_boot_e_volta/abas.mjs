// Duas abas do mesmo save: A fica para trás (escondida), o jogador joga em B.
import { abrir, est, curto } from './apoio.mjs';
const j = await abrir({ semente: 42, pref: { 'galapago-sobrevivencia': '1', 'galapago-camera-auto': '0' } });
const guardado = (p) => p.evaluate(() => { const v = JSON.parse(localStorage.getItem('galapago-vida-v1') ?? 'null'), s = JSON.parse(localStorage.getItem('galapago-save-42') ?? 'null'); return { vida: v && { fome: +v.sobrevivencia.necessidades.fome.toFixed(3), relogioS: Math.round(v.relogioS), x: +v.posicao.x.toFixed(1), z: +v.posicao.z.toFixed(1), idade: +v.sobrevivencia.ciclo.idadeDias.toFixed(3) }, crateras: s?.relevo?.length ?? 0 }; });
await j.ev(() => window.__GALAPAGO__.editarRelevo('cratera')); await j.passar(500);
console.log('A tem', curto(await est(j)));
// A vai para o fundo: escondida, sem quadro nenhum (relógio virtual parado)
await j.ev(() => { Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' }); document.dispatchEvent(new Event('visibilitychange')); });
const b = await j.ctx.newPage(); await b.addInitScript(() => { sessionStorage.setItem('caca', '1'); window.__caca = { desenho: false, fila: new Map() }; const P = WebGL2RenderingContext.prototype; for (const f of ['drawArrays', 'drawElements', 'drawArraysInstanced', 'drawElementsInstanced', 'drawRangeElements']) P[f] = () => {}; });
await b.goto(j.url + '?semente=42'); await b.waitForFunction(() => window.__GALAPAGO__, null, { timeout: 90000 });
// joga em B: 10 min de jogo e outra cratera longe
await b.evaluate(async () => { const g = window.__GALAPAGO__; g.tempo.segundos += 3 * 86400; const c = g.corpo; c.pos = { x: c.pos.x + 8 * 32, y: c.pos.y }; g.editarRelevo('cratera'); });
await b.waitForTimeout(500);
await b.close({ runBeforeUnload: true }); await j.page.waitForTimeout(600);
const g0 = await guardado(j.page); console.log('ESPERADO (o que B gravou ao fechar)', JSON.stringify(g0));
await j.page.waitForTimeout(6000);
console.log('OBTIDO 6 s depois, só com A escondida  ', JSON.stringify(await guardado(j.page)));
// volta a A e faz outra cratera
await j.ev(() => { Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' }); document.dispatchEvent(new Event('visibilitychange')); const g = window.__GALAPAGO__; g.corpo.pos = { x: g.corpo.pos.x, y: g.corpo.pos.y + 8 * 32 }; g.editarRelevo('cratera'); });
await j.passar(300);
console.log('crateras: esperado 3 (A1, B1, A2); obtido', JSON.stringify(await guardado(j.page)), JSON.stringify(await j.ev(() => window.__GALAPAGO__.edicoesRelevo.map((e) => [e.x, e.z]))));
console.log(j.erros); await j.fechar(); process.exit(0);
