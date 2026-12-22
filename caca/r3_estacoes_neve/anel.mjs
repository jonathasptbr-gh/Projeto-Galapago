// Prova: os anéis da carga do tiro (dourado) e do golpe levado (vermelho) têm teste de profundidade a 0,06 u do chão:
// a casca de neve (0,22 u) e a grama os cobrem. Referência: o mesmo anel sem teste de profundidade (como o da marca).
// ESPERADO: visível ~ 100 % da referência.
import { inverno } from './base.mjs';
import { writeFileSync } from 'node:fs';
const j = await inverno({ largura: 240, altura: 320 });
await j.ev(async () => {
  window.PX = 32; const g = G; g.tempo.pularPara({ estacao: 3, diaDaEstacao: 14, hora: 11 }); g.clima.forcar('limpo', -8); await __caca.passar(500, 50);
  const c = corredor(8, (x, z) => g.gramaEm(x, z) > .9); por(c.x1, c.z1); g.corpo._autonomia = () => {}; await __caca.passar(4000, 50);
});
const medir = (nome) => j.ev(async (nome) => {
  const g = G, c = g.corpo; const cv = g.pipeline.renderer.domElement; const c2 = document.createElement('canvas'); c2.width = cv.width; c2.height = cv.height; const x = c2.getContext('2d', { willReadFrequently: true });
  const foto = () => { __caca.quadro(0.01); x.drawImage(cv, 0, 0); return x.getImageData(0, 0, cv.width, cv.height).data; };
  const dif = (a, b) => { let n = 0; for (let i = 0; i < a.length; i += 4) if (Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]) > 30) n++; return n; };
  __caca.desenho = true; const passo = c.passo, ec = g.scene.children; c.passo = () => {};
  foto(); foto();
  const r = { nome }; const o = g.superficie.amostrar(g.origem.x + c.pos.x / PX + 0.9, g.origem.y + c.pos.y / PX + .9); r.neve = +o.neve.toFixed(2);
  for (const [k, raio, campo, val] of [['carga', 0.56, 'carregando', true], ['golpe', 0.34, 'invencivel', true]]) {
    const m = ec.find((q) => q.geometry?.type === 'RingGeometry' && q.geometry.parameters.innerRadius === raio && !q.parent.isGroup !== false);
    const v = c[campo], vc = c.carga; const a = foto(), b = foto(); r[k + '_ruido'] = dif(a, b);
    c[campo] = () => true; c.carga = () => 0.6; foto(); const f1 = foto(); if (k === 'carga') r.png = c2.toDataURL();
    m.material.depthTest = false; foto(); const f2 = foto(); m.material.depthTest = true; c[campo] = v; c.carga = vc;
    r[k + '_visto'] = dif(b, f1); r[k + '_cheio'] = dif(b, f2);
  }
  __caca.desenho = false; c.passo = passo; return r;
}, nome);
const L = [];
const guarda = (r) => { writeFileSync(new URL(`./anel_${r.nome}.png`, import.meta.url), Buffer.from(r.png.split(',')[1], 'base64')); delete r.png; L.push(r); };
guarda(await medir('sem_neve'));
await j.ev(async () => { const g = G; g.clima.forcar('chuva', -8); g.tempo.definirVelocidade(40); for (let k = 0; k < 90; k++) { await __caca.passar(500, 50); if (g.superficie.amostrar(g.origem.x + g.corpo.pos.x / PX + 1, g.origem.y + g.corpo.pos.y / PX + 1).neve > .95) break; } g.tempo.pularPara({ estacao: 3, diaDaEstacao: 14, hora: 11 }); g.clima.forcar('limpo', -8); g.tempo.definirVelocidade(1); await __caca.passar(8000, 50); });
guarda(await medir('neve'));
console.table(L); console.log(j.erros.slice(0, 3)); await j.fechar(); process.exit(0);
