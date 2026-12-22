import { abrir } from '../jogo.mjs'; import { servir } from '../quadro/servir.mjs';
const j = await abrir({ base: await servir(), semente: 42, relogio: false, pref: { 'galapago-camera-auto': '0', 'galapago-hab-cratera': '1' } });
await j.ev(() => { __GALAPAGO__.pipeline.render = () => {}; window.__q = 0; const f = () => { __q++; requestAnimationFrame(f); }; f(); });
await j.page.waitForTimeout(3000);
for (let k = 0; k < 3; k++) {
await j.ev(() => { __q = 0; __GALAPAGO__.corpo.cancelarRota(); });
await j.toque('touchStart', [[120, 440, 1]]); 
for (let q = 0; q < 12; q++) { await j.page.waitForTimeout(100); console.log(JSON.stringify(await j.ev(() => { const g = __GALAPAGO__, c = g.corpo; return [__q, g.edicoesRelevo.length, c.pos.x | 0, c.pos.y | 0, c.estado, c.rota?.length, document.elementFromPoint(120, 440)?.id, g.cenaJanela.refeitosPendentes]; }))); }
await j.toque('touchEnd', []); await j.page.waitForTimeout(1500);}
console.log(j.erros); await j.fechar(); process.exit(0);
