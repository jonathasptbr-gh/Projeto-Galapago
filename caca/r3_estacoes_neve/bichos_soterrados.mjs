// Prova: com neve no chão o rato, o pássaro pousado e o sapo ficam debaixo da casca de neve (até 0,22 u).
// Pixels do bicho com teste de profundidade x sem ele (tudo dele), quadro parado. ESPERADO: fração vista igual à de sem neve.
import { inverno } from './base.mjs';
import { writeFileSync } from 'node:fs';
const j = await inverno({ largura: 240, altura: 320 });
await j.ev(async () => {
  window.PX = 32; const g = G; g.corpo._autonomia = () => {};
  g.tempo.pularPara({ estacao: 3, diaDaEstacao: 14, hora: 11 }); g.clima.forcar('limpo', -8); await __caca.passar(3000, 50);
});
const medir = (nome) => j.ev(async (nome) => {
  const g = G; let mi = null; g.scene.traverse((o) => { if (o.name === 'microfauna-formas') mi = o; });
  const cv = g.pipeline.renderer.domElement, c2 = document.createElement('canvas'); c2.width = cv.width; c2.height = cv.height; const x = c2.getContext('2d', { willReadFrequently: true });
  const foto = () => { __caca.quadro(0.01); x.drawImage(cv, 0, 0); return x.getImageData(0, 0, cv.width, cv.height).data; };
  const dif = (a, b) => { let n = 0; for (let i = 0; i < a.length; i += 4) if (Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]) > 24) n++; return n; };
  const pose = mi.geometry.attributes.instPose ?? Object.values(mi.geometry.attributes).find((a) => a.isInstancedBufferAttribute && a.itemSize === 4);
  const lista = () => { const L = []; for (let i = 0; i < mi.count; i++) { const m = mi.instanceMatrix.array, k = i * 16; L.push({ x: m[k + 12], y: m[k + 13], z: m[k + 14], s: Math.hypot(m[k], m[k + 1], m[k + 2]) }); } return L; };
  const L = lista(); const neve = (x, z) => g.superficie.amostrar(x, z).neve;
  // o mais perto dela, no chão, longe da água
  const p = { x: g.origem.x + g.corpo.pos.x / PX, z: g.origem.y + g.corpo.pos.y / PX };
  const cand = L.filter((b) => g.profundidadeAgua(b.x, b.z) <= 0 && Math.hypot(b.x - p.x, b.z - p.z) > 4).sort((a, b) => Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(b.x - p.x, b.z - p.z));
  const R = [];
  __caca.desenho = true; const passo = g.corpo.passo; g.corpo.passo = () => {};
  foto(); foto(); const a = foto(); mi.visible = false; foto(); const b = foto(); const b2 = foto(); mi.visible = true; mi.material.depthTest = false; foto(); const c = foto(); mi.material.depthTest = true; foto();
  const png = (() => { foto(); return c2.toDataURL(); })(); g.corpo.passo = passo; __caca.desenho = false;
  return { nome, neve: +neve(p.x + 1, p.z + 1).toFixed(2), instancias: mi.count, perto: cand.filter((q) => Math.hypot(q.x - p.x, q.z - p.z) < 9).map((q) => ({ d: +Math.hypot(q.x - p.x, q.z - p.z).toFixed(1), s: +q.s.toFixed(2), neve: +neve(q.x, q.z).toFixed(2) })), ruido: dif(b, b2), visto: dif(a, b), total: dif(c, b), png };
}, nome);
// um lugar com vários bichos na tela
await j.ev(async () => {
  const g = G; let mi; g.scene.traverse((o) => { if (o.name === 'microfauna-formas') mi = o; });
  let melhor = null;
  for (const [x, z] of [[-10, -10], [0, -10], [10, -10], [-10, 0], [0, 0], [10, 0], [-10, 10], [0, 10], [10, 10]]) {
    por(g.origem.x + 40 + x, g.origem.y + 40 + z); await __caca.passar(1500, 50);
    const px = g.origem.x + g.corpo.pos.x / PX, pz = g.origem.y + g.corpo.pos.y / PX; let n = 0;
    for (let i = 0; i < mi.count; i++) { const m = mi.instanceMatrix.array, k = i * 16; const d = Math.hypot(m[k + 12] - px, m[k + 14] - pz); if (d < 6 && g.profundidadeAgua(m[k + 12], m[k + 14]) <= 0) n++; }
    if (!melhor || n > melhor.n) melhor = { n, x: px, z: pz };
  }
  window.LUG = melhor; por(melhor.x, melhor.z); await __caca.passar(8000, 50);
});
const L = []; const g1 = async (n) => { const r = await medir(n); writeFileSync(new URL(`./bichos_${n}.png`, import.meta.url), Buffer.from(r.png.split(',')[1], 'base64')); delete r.png; console.log(JSON.stringify(r)); };
await g1('sem_neve');
await j.ev(async () => { const g = G; g.clima.forcar('chuva', -8); g.tempo.definirVelocidade(40); for (let k = 0; k < 90; k++) { await __caca.passar(500, 50); if (g.superficie.amostrar(LUG.x + 1, LUG.z + 1).neve > .95) break; } g.tempo.pularPara({ estacao: 3, diaDaEstacao: 14, hora: 11 }); g.clima.forcar('limpo', -8); g.tempo.definirVelocidade(1); await __caca.passar(15000, 50); });
await g1('neve');
console.log(j.erros.slice(0, 3)); await j.fechar(); process.exit(0);
