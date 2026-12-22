// Recursos de GPU vivos (create - delete) e programas ligados, por fase: trocas de MODO, giros, crateras, dias, janelas.
import { comecar } from '../janela/base.mjs';
const so = process.argv[2] ?? 'modo,giro,cratera,dia,janela';
const j = await comecar({ semente: 42, pref: { 'galapago-hab-cratera': '1' } });
await j.ev(() => {
  const P = WebGL2RenderingContext.prototype, c = window.__viv = { Buffer: 0, Texture: 0, Framebuffer: 0, Renderbuffer: 0, VertexArray: 0, Program: 0, ligados: [], tirar: null };
  for (const k of ['Buffer', 'Texture', 'Framebuffer', 'Renderbuffer', 'VertexArray', 'Program']) {
    const cr = P['create' + k], de = P['delete' + k];
    P['create' + k] = function () { c[k]++; return cr.call(this); }; P['delete' + k] = function (o) { if (o) c[k]--; return de.call(this, o); };
  }
  const L = P.linkProgram; P.linkProgram = function (p) { const s = this.getAttachedShaders(p).map(x => this.getShaderSource(x)).join('\n'); c.ligados.push((s.match(/#define SHADER_NAME (.*)/)?.[1] ?? '') + '|' + s.length + '|' + (s.match(/#define (USE_\w+)/g) ?? []).length); return L.call(this, p); };
  window.__m = () => { const m = window.__GALAPAGO__.pipeline.renderer.info.memory; const r = { geo: m.geometries, tex: m.textures }; for (const k of ['Buffer', 'Texture', 'Framebuffer', 'Renderbuffer', 'VertexArray', 'Program']) r[k] = c[k]; r.nos = 0; window.__GALAPAGO__.scene.traverse(() => r.nos++); r.ligados = c.ligados.splice(0); return r; };
});
const m = async (r) => console.log(r.padEnd(14), JSON.stringify(await j.ev(() => window.__m())));
await j.passar(3000, 50); await m('base');
if (so.includes('modo')) for (let i = 0; i < 4; i++) { for (let k = 0; k < 2; k++) { await j.ev(() => document.getElementById('modo').click()); await j.passar(200, 50); if (!k && i === 3) await m('artistico'); } await m('modo ' + (i + 1)); }
if (so.includes('giro')) for (let i = 0; i < 3; i++) { for (const [w, h] of [[480, 240], [240, 480]]) { await j.page.setViewportSize({ width: w, height: h }); await new Promise(r => setTimeout(r, 700)); await j.passar(150, 50); } await m('giro ' + (i + 1)); }
if (so.includes('cratera')) for (let i = 0; i < 5; i++) { console.log(await j.ev(() => window.__GALAPAGO__.editarRelevo('cratera'))); for (let k = 0; k < 12; k++) { await j.passar(200, 50); await new Promise(r => setTimeout(r, 60)); } await m('cratera ' + (i + 1)); }
if (so.includes('dia')) for (let i = 0; i < 4; i++) { await j.ev(() => { const t = window.__GALAPAGO__.tempo; t.segundos += t.segundosPorDia ? t.segundosPorDia / 2 : 0; }); await j.passar(3000, 50); await m('dia ' + await j.ev(() => { const t = window.__GALAPAGO__.tempo; return t.estado().hora.toFixed(1) + '/' + t.segundosPorDia; })); }
if (so.includes('janela')) for (let i = 0; i < 6; i++) { const s = i % 2 ? -1 : 1; const r = await j.ev(async (s) => { const w = window.__jan, g = window.__GALAPAGO__; const n0 = w.trocas.length; let k = 0; const p0 = w.ler().c; while (w.trocas.length - n0 < 1 && k++ < 8) { w.ir(s, s * 0.3 * (k % 3 - 1), 20); g.corpo.energia = 1; await w.andar(120, 1000 / 25, 5, (q) => !q.rota); } return [w.trocas.length - n0, w.ler().o]; }, s); await m('janela ' + JSON.stringify(r)); }
console.log([...new Set(j.erros)].slice(0, 5)); await j.fechar(); process.exit(0);
