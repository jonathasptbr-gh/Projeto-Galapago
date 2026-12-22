import { abrir } from '../jogo.mjs';
const j = await abrir({ base: process.env.BASE,  semente: 42 });
await j.page.addInitScript(() => {
  const A = window.AudioContext; window.__ctxs = [];
  window.AudioContext = class extends A { constructor(o) { super(o); window.__ctxs.push(this); } resume() { window.__resumes = (window.__resumes ?? 0) + 1; return window.__recusa ? Promise.reject(new DOMException('NotAllowedError')) : super.resume(); } };
});
const falha = process.argv[2] === 'rede';
if (falha) await j.ctx.route('**/audio/*.ogg*', (r) => r.abort());
await j.recarregar();
const s = () => j.ev(() => { const r = __GALAPAGO__.som(); return { ctx: r.contexto, dec: r.decodificados, cam: r.camadas, resumes: window.__resumes ?? 0 }; });
const espera = (ms) => new Promise((r) => setTimeout(r, ms));
await j.passar(300);
const toque = async (x=200,y=300) => { await j.toque('touchStart', [[x,y,1]]); await j.toque('touchEnd', []); await espera(300); await j.passar(200); };
await toque(); await espera(falha ? 4000 : 6000); await j.passar(500); await espera(300);
console.log('apos 1o toque', await s());
if (falha) {
  await j.ctx.unroute('**/audio/*.ogg*'); console.log('rede voltou');
  for (let i=0;i<3;i++) await toque();
  await j.ev(() => { document.getElementById('somLigado').click(); document.getElementById('somLigado').click(); document.getElementById('testeSons').click(); });
  await espera(6000); await j.passar(1000);
  console.log('ESPERADO dec=15; OBTIDO', await s());
} else {
  // a aba some e volta; o sistema recusa o resume() fora de um gesto (iOS) — simulado
  const vis = (h) => j.ev((h) => { Object.defineProperty(document, 'hidden', { value: h, configurable: true }); Object.defineProperty(document, 'visibilityState', { value: h ? 'hidden' : 'visible', configurable: true }); document.dispatchEvent(new Event('visibilitychange')); }, h);
  await vis(true); await espera(300); console.log('escondida', await s());
  await j.ev(() => { window.__recusa = true; }); await vis(false); await espera(300); console.log('voltou, resume recusado', await s());
  await j.ev(() => { window.__recusa = false; });
  for (let i=0;i<5;i++) await toque();
  console.log('5 toques depois: ESPERADO running; OBTIDO', await s());
  await j.ev(() => { document.getElementById('somLigado').click(); document.getElementById('somLigado').click(); }); await espera(300);
  console.log('SOM OFF/ON', await s());
  await j.ev(() => window.__ctxs[0].suspend()); await espera(300);
  for (let i=0;i<5;i++) await toque();
  console.log('contexto suspenso pelo sistema com a aba visivel + 5 toques: ESPERADO running; OBTIDO', await s());
}
console.log(j.erros); await j.fechar(); process.exit(0);
