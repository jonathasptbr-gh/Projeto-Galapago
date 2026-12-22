import { abrir } from '../jogo.mjs'; import { espera, menu } from './apoio.mjs';
const corta = process.argv[2] === 'corta';
const j = await abrir({ semente: 5, relogio: false, largura: 320, altura: 560 });
j.erros.length = 0;
const s = () => j.ev(() => { const r = __GALAPAGO__.som(); return { ctx: r.contexto, dec: r.decodificados, bytes: r.bytes }; });
if (corta) { await j.ctx.setOffline(true); }
await j.toque('touchStart', [[200, 300, 1]]); await j.toque('touchEnd', []); await espera(5000); console.log(corta ? '5 s SEM rede logo apos a abertura' : 'controle com rede', await s());
await j.ctx.setOffline(false); await espera(500); for (let i = 0; i < 4; i++) { await j.toque('touchStart', [[200, 300, 1]]); await j.toque('touchEnd', []); await espera(1500); }
await j.ev(() => document.dispatchEvent(new Event('visibilitychange'))); 
await j.ev(() => { document.getElementById('somLigado').click(); document.getElementById('somLigado').click(); }); await espera(15000);
console.log('20 s com a rede de volta: ESPERADO dec=15; OBTIDO', await s());
// INT-4 sem recusa simulada: esconder/voltar real (outra aba na frente) e varias alternancias rapidas
if (!corta) {
  const vis = (h) => j.ev((h) => { Object.defineProperty(document, 'hidden', { value: h, configurable: true }); Object.defineProperty(document, 'visibilityState', { value: h ? 'hidden' : 'visible', configurable: true }); document.dispatchEvent(new Event('visibilitychange')); }, h);
  for (const ms of [0, 5, 50, 500]) { await vis(true); await espera(ms); await vis(false); await espera(500); console.log('sumiu', ms, 'ms e voltou, sem recusa simulada:', (await s()).ctx); }
}
await j.fechar(); process.exit(0);
