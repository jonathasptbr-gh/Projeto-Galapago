import { abrir } from './base.mjs';
const j = await abrir({ semente: 7, largura: 360, altura: 740 });
const m = async (n) => { const t = Date.now(); const c = await j.ev(async () => { const t = Date.now(); let r = 0; for (let k = 0; k < 40; k++) { __caca.quadro(16.7); if (k % 8 == 0) await new Promise((r) => setTimeout(r)); } return Date.now() - t; }); console.log(n, '40 quadros', c, Date.now() - t); };
await m('com'); await m('com'); await j.ev(() => { __GALAPAGO__.pipeline.render = () => {}; }); await m('sem render'); await m('sem render');
const f = await j.ev(() => JSON.parse(__GALAPAGO__.registro()).fases); console.log(JSON.stringify(f).slice(0, 1500));
await j.fechar(); process.exit(0);
