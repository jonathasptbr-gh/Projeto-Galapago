// GPU derrubada de verdade (Browser.crashGpuProcess), laço real do jogo, sem relógio virtual. args: semente esconderAgua(0/1) conserto(0/1)
import { abrir } from '../jogo.mjs'; import { servir } from '../desenho_estado/servidor.mjs';
const [sem, semAgua, conserto] = process.argv.slice(2).map(Number);
const j = await abrir({ semente: sem, desenho: true, largura: 160, altura: 280, relogio: false, base: await servir() });
const esp = ms => new Promise(r => setTimeout(r, ms));
await j.ev(([semAgua, conserto]) => { const g = window.__GALAPAGO__, p = g.pipeline, r = p.renderer, c = r.domElement;
  window.__ev = []; c.addEventListener('webglcontextlost', () => __ev.push('perdido')); c.addEventListener('webglcontextrestored', () => { __ev.push('devolvido');
    if (conserto) { p.recriarFundoProf(p.fundoAgua.alvoProf.width, p.fundoAgua.alvoProf.height); } });
  if (semAgua) { const o = p.renderer.copyTextureToTexture; p.renderer.__o = o; g.scene?.traverse?.(() => {}); }
  const velho = r.copyTextureToTexture; window.__cp = 0; r.copyTextureToTexture = function (...a) { __cp++; return velho.apply(this, a); };
  window.__q = 0; const f = () => { __q++; requestAnimationFrame(f); }; f(); }, [semAgua, conserto]);
const med = async (n, ms) => { const e0 = j.erros.length; const a = await j.ev(() => { const c = __GALAPAGO__.cacheSombra; return [c.remendos, c.redesenhos, c.inteiros, __cp, __q]; }); await esp(ms);
  const b = await j.ev(() => { const g = __GALAPAGO__, c = g.cacheSombra, r = g.pipeline.renderer; return { v: [c.remendos, c.redesenhos, c.inteiros, __cp, __q], ch: r.info.render.calls, tri: r.info.render.triangles, ev: __ev, perdido: r.getContext().isContextLost(), hora: g.tempo?.hora }; });
  const png = (await j.page.locator('canvas').first().screenshot({ timeout: 60000 })).toString('base64');
  const lum = await j.ev(async (u) => { const i = new Image(); i.src = 'data:image/png;base64,' + u; await i.decode(); const o = new OffscreenCanvas(i.width, i.height), x = o.getContext('2d'); x.drawImage(i, 0, 0); const d = x.getImageData(0, i.height * .35 | 0, i.width, i.height * .25 | 0).data; let s = 0; for (let k = 0; k < d.length; k += 4) s += d[k] + d[k + 1] + d[k + 2]; return +(s / d.length * 4 / 3).toFixed(1); }, png);
  const d = b.v.map((x, k) => x - a[k]);
  console.log(n, JSON.stringify({ quadros: d[4], sombraDoJogo: { remendos: d[0], redesenhos: d[1], inteiros: d[2] }, copiasProf: d[3], chamadas: b.ch, tri: b.tri, brilhoMeio: lum, errosNovos: j.erros.length - e0, ev: b.ev, perdido: b.perdido })); };
await esp(3000); await med('antes ', 6000);
const s = await j.ctx.browser().newBrowserCDPSession();
s.send('Browser.crashGpuProcess').catch(() => {});
await esp(6000); await med('depois', 8000);
console.log([...new Set(j.erros)].slice(0, 3).join('\n').slice(0, 500));
await Promise.race([j.fechar(), esp(2000)]); process.exit(0);
