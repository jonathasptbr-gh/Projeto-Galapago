import { abrir } from '../jogo.mjs'; import { servir } from '../desenho_estado/servidor.mjs';
const j = await abrir({ semente: 99, desenho: false, largura: 160, altura: 280, base: await servir() }); const esp = ms => new Promise(r => setTimeout(r, ms));
await j.passar(1000, 50);
const b = () => j.ev(() => { __caca.desenho = true; let e = 0; for (let k = 0; k < 2; k++) try { __caca.quadro(33); } catch { e++; } const c = document.querySelector('canvas'), o = new OffscreenCanvas(c.width, c.height), x = o.getContext('2d'); x.drawImage(c, 0, 0); __caca.desenho = false; const d = x.getImageData(0, 0, c.width, c.height).data; let s = 0, m = 0; for (let i = 0; i < d.length; i += 4) { s += d[i] + d[i + 1] + d[i + 2]; m = Math.max(m, d[i], d[i + 1], d[i + 2]); } return { erros: e, media: +(s / d.length * 4 / 3).toFixed(1), max: m }; });
console.log('antes', JSON.stringify(await b()));
await j.ev(() => { window.__e = __GALAPAGO__.pipeline.renderer.getContext().getExtension('WEBGL_lose_context'); __e.loseContext(); }); await esp(400); await j.ev(() => __e.restoreContext()); await esp(500);
console.log('depois', JSON.stringify(await b()));
await j.ev(() => { const p = __GALAPAGO__.pipeline, a = p.fundoAgua.alvoProf; p.recriarFundoProf(a.width, a.height); }); console.log('controle: alvo refeito', JSON.stringify(await b()));
await j.fechar(); process.exit(0);
