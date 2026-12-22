// Sem água à vista (controle) -> perde/devolve contexto -> anda com dedo real até achar água -> gira a tela. args: semente
import { abrir } from '../jogo.mjs'; import { servir } from '../desenho_estado/servidor.mjs';
const sem = +process.argv[2];
const j = await abrir({ semente: sem, desenho: false, base: await servir() });
const esp = ms => new Promise(r => setTimeout(r, ms));
await j.ev(() => { const r = __GALAPAGO__.pipeline.renderer, v = r.copyTextureToTexture; window.__cp = 0; r.copyTextureToTexture = function (...a) { __cp++; return v.apply(this, a); };
  window.__m = async (n, dt) => { const c = __GALAPAGO__.cacheSombra, a = [c.remendos + c.redesenhos + c.inteiros, __cp]; let e = 0, ch = 0; for (let k = 0; k < n; k++) { try { __caca.quadro(dt); } catch { e++; } ch += r.info.render.calls; if (k % 8 == 0) await new Promise(r => setTimeout(r, 0)); }
    const p = __GALAPAGO__.corpo.pos; return { quadros: n, erros: e, quadrosComAgua: __cp - a[1], passesSombraDoJogo: c.remendos + c.redesenhos + c.inteiros - a[0], chamadas: Math.round(ch / n), pos: [p.x, p.y, p.z].map(x => +x?.toFixed?.(1)) }; }; });
const m = async (r, n = 20, dt = 33) => { const x = await j.ev(([n, dt]) => __m(n, dt), [n, dt]); console.log(r, JSON.stringify(x)); return x; };
await j.passar(1000, 50); await m('antes');
await j.ev(() => { const e = __GALAPAGO__.pipeline.renderer.getContext().getExtension('WEBGL_lose_context'); window.__e = e; e.loseContext(); }); await esp(400); await j.ev(() => __e.restoreContext()); await esp(500);
let x = await m('depois da devolucao');
console.log('---'); await j.ev(() => { const p = __GALAPAGO__.pipeline, a = p.fundoAgua.alvoProf; p.recriarFundoProf(a.width, a.height); }); await m('so o alvo refeito'); await j.fechar(); process.exit(0);
await j.page.setViewportSize({ width: 480, height: 240 }); await esp(1200); await m('girou'); 
await j.fechar(); process.exit(0);
