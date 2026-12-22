// CONTROLE x DEFEITO. modo: fechada (A fecha antes de B) | aberta | congelada (A congelada pelo navegador e só depois fechada) ; B morre se MORRE=1
import { abrir } from '../r2_boot_e_volta/apoio.mjs';
const modo = process.argv[2];
const j = await abrir({ semente: 7, pref: { 'galapago-sobrevivencia': '1' } });
const ver = (p) => p.evaluate(() => { const v = JSON.parse(localStorage.getItem('galapago-vida-v1') ?? 'null'); return v ? { relogioS: Math.round(v.relogioS), x: +v.posicao.x.toFixed(1), z: +v.posicao.z.toFixed(1), fome: +v.sobrevivencia.necessidades.fome.toFixed(4) } : 'SEM VIDA (morta)'; });
await j.passar(2000);
const b = await j.ctx.newPage();
await b.addInitScript(() => { const P = WebGL2RenderingContext.prototype; for (const f of ['drawArrays', 'drawElements', 'drawArraysInstanced', 'drawElementsInstanced', 'drawRangeElements']) P[f] = () => {}; });
if (modo === 'fechada') { await j.page.close({ runBeforeUnload: true }); }
const ca = modo === 'congelada' ? await j.ctx.newCDPSession(j.page) : null;
if (ca) await ca.send('Page.setWebLifecycleState', { state: 'frozen' });
await b.goto(j.url + '?semente=7'); await b.waitForFunction(() => window.__GALAPAGO__ && document.querySelector('#loading').classList.contains('off'), null, { timeout: 90000 });
console.log(modo, 'B abriu com', JSON.stringify(await ver(b)));
const c = await j.ctx.newCDPSession(b);
const t = (type, p) => c.send('Input.dispatchTouchEvent', { type, touchPoints: p });
for (let n = 0; n < 2; n++) { await t('touchStart', [{ x: 120, y: 240, id: 1 }]); for (let k = 1; k <= 12; k++) { await t('touchMove', [{ x: 120, y: 240 - 14 * k, id: 1 }]); await b.waitForTimeout(40); } await t('touchEnd', []); await b.waitForTimeout(5000); }
if (process.env.MORRE) { await b.evaluate(() => { for (let i = 0; i < 10; i++) document.getElementById('ferirVida').click(); for (let i = 0; i < 4; i++) document.getElementById('estadoTeste').click(); }); await b.waitForFunction(() => !document.getElementById('morte').hidden, null, { timeout: 40000 }); }
console.log('jogo em B, na tela, ao fechar', JSON.stringify(await b.evaluate(() => { const g = window.__GALAPAGO__; return { relogioS: Math.round(g.tempo.segundos), z: +(g.origem.y + g.corpo.pos.y / 32).toFixed(1), morte: !document.getElementById('morte').hidden, save: localStorage.getItem('galapago-vida-v1') ? 'tem' : 'apagado' }; })));
const o = await j.ctx.newPage(); await o.goto(j.url + 'version.json').catch(() => {}); // observador, mesma origem
await b.close({ runBeforeUnload: true }); await o.waitForTimeout(500);
console.log('ESPERADO (B fechou)       ', JSON.stringify(await ver(o)));
await o.waitForTimeout(6000);
console.log('6 s depois                ', JSON.stringify(await ver(o)));
if (modo !== 'fechada') { await j.page.close({ runBeforeUnload: true }); await o.waitForTimeout(1500); console.log('depois de fechar a aba A  ', JSON.stringify(await ver(o))); }
process.exit(0);
