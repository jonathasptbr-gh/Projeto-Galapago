// NATURAL -> ARTÍSTICO -> NATURAL com o jogo parado (dt 0): a imagem e os uniforms voltam iguais?
import { abrir } from '../jogo.mjs'; import { servir } from './servidor.mjs'; import fs from 'node:fs';
const j = await abrir({ semente: 42, desenho: false, largura: 180, altura: 300, base: await servir() });
await j.passar(1500, 50);
await j.ev(() => { window.__caca.desenho = true; const g = window.__GALAPAGO__; g.invalidarSombra('x');
  window.__f = () => { window.__caca.quadro(0); const c = document.querySelector('canvas'); const o = new OffscreenCanvas(c.width, c.height), x = o.getContext('2d'); x.drawImage(c, 0, 0); return { w: c.width, h: c.height, d: x.getImageData(0, 0, c.width, c.height).data, url: c.toDataURL() }; };
  window.__dif = (a, b) => { let n = 0, mx = 0; if (a.w !== b.w || a.h !== b.h) return 'tamanho'; for (let i = 0; i < a.d.length; i += 4) { const d = Math.max(Math.abs(a.d[i] - b.d[i]), Math.abs(a.d[i + 1] - b.d[i + 1]), Math.abs(a.d[i + 2] - b.d[i + 2])); if (d > 2) n++; if (d > mx) mx = d; } return { pxDiferentes: n, de: a.w * a.h, max: mx }; };
  window.__u = () => { const o = {}; for (const [k, v] of Object.entries(g.pipeline.uniforms)) { const x = v.value; o[k] = typeof x === 'number' ? x : x?.toArray ? x.toArray().join() : null; } return o; };
  window.__f(); window.__A = window.__f(); window.__uA = window.__u(); });
const f = async (n) => { const r = await j.ev(() => { const b = window.__f(); window.__B = b; const u = window.__u(); return { d: window.__dif(window.__A, b), url: b.url, u: Object.keys(u).filter(k => k in window.__uA && u[k] !== window.__uA[k]).map(k => k + ':' + window.__uA[k] + '->' + u[k]) }; }); fs.writeFileSync(new URL('iv_' + n + '.png', import.meta.url), Buffer.from(r.url.split(',')[1], 'base64')); console.log(n, JSON.stringify(r.d), r.u.join(' ; ').slice(0, 900)); };
await f('controle');
await j.ev(() => document.getElementById('modo').click()); await f('artistico');
await j.ev(() => document.getElementById('modo').click()); await f('natural');
await j.ev(() => { const b = document.getElementById('modo'); for (let i = 0; i < 6; i++) b.click(); }); await f('natural_6cliques');
console.log([...new Set(j.erros)].slice(0, 5));
// contexto perdido: tela preta?
await j.ev(() => { const g = window.__GALAPAGO__; window.__e = g.pipeline.renderer.getContext().getExtension('WEBGL_lose_context'); window.__e.loseContext(); }); await new Promise(r => setTimeout(r, 300)); await j.ev(() => window.__e.restoreContext()); await new Promise(r => setTimeout(r, 500));
console.log('contexto devolvido', JSON.stringify(await j.ev(() => { let err = 0; for (let k = 0; k < 5; k++) try { window.__caca.quadro(33); } catch (e) { err++; } const n0 = window.__caca.fila.size; try { window.__caca.quadro(33); } catch {} const c = document.querySelector('canvas'); const o = new OffscreenCanvas(c.width, c.height), x = o.getContext('2d'); x.drawImage(c, 0, 0); const d = x.getImageData(0, 0, c.width, c.height).data; let lum = 0; for (let i = 0; i < d.length; i += 4) lum += d[i] + d[i + 1] + d[i + 2]; let la = 0; for (let i = 0; i < window.__A.d.length; i += 4) la += window.__A.d[i] + window.__A.d[i + 1] + window.__A.d[i + 2]; return { quadrosComErro: err + '/5', lacoSegue: n0, brilhoMedioAntes: +(la / window.__A.d.length).toFixed(1), brilhoMedioDepois: +(lum / d.length).toFixed(1) }; })));
await j.fechar(); process.exit(0);
