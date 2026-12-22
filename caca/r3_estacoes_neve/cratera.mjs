// Cratera e fogo em chão nevado: a neve do lugar some? Compara o centro antes, logo depois e com a foto.
import { inverno } from './base.mjs';
import { writeFileSync } from 'node:fs';
const j = await inverno({ largura: 240, altura: 320 });
const r = await j.ev(async () => {
  window.PX = 32; const g = G; g.corpo._autonomia = () => {}; g.tempo.pularPara({ estacao: 3, diaDaEstacao: 14, hora: 7 }); g.clima.forcar('chuva', -8); g.tempo.definirVelocidade(40);
  const c = corredor(8); por(c.x, c.z); for (let k = 0; k < 90; k++) { await __caca.passar(400, 50); if (g.superficie.amostrar(c.x1, c.z1).neve > .95) break; }
  g.tempo.pularPara({ estacao: 3, diaDaEstacao: 14, hora: 11 }); g.tempo.definirVelocidade(1); g.clima.forcar('limpo', -8); await __caca.passar(6000, 50);
  const cv = g.pipeline.renderer.domElement, c2 = document.createElement('canvas'); c2.width = cv.width; c2.height = cv.height; const x = c2.getContext('2d');
  const foto = () => { __caca.desenho = true; __caca.quadro(16); __caca.quadro(16); __caca.quadro(16); x.drawImage(cv, 0, 0); __caca.desenho = false; return c2.toDataURL(); };
  const F = [foto()]; const msg = g.editarRelevo('cratera'); await __caca.passar(4000, 50); const e = g.edicoesRelevo.at(-1);
  const ex = e.x ?? e.cx, ez = e.z ?? e.cz; F.push(foto()); const L = []; for (const d of [0, .5, 1, 1.5, 2, 2.5]) L.push({ d, neve: +g.superficie.amostrar(ex + d, ez).neve.toFixed(2), lama: +g.superficie.lamaEm(ex + d, ez).toFixed(2) });
  return { msg, e, L, F };
});
r.F.forEach((f, i) => writeFileSync(new URL(`./cratera_${i}.png`, import.meta.url), Buffer.from(f.split(',')[1], 'base64'))); delete r.F; console.log(JSON.stringify(r)); console.log(j.erros.slice(0, 3)); await j.fechar(); process.exit(0);
