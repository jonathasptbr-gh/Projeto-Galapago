// Prova: o rato (comida) some debaixo da casca de neve. O sim cria ratos; aqui um rato do jogo é achado e fotografado.
// ESPERADO: com neve, fração vista parecida com a do inverno sem neve.
import { inverno } from './base.mjs';
import { writeFileSync } from 'node:fs';
const com = process.argv[2] === 'neve';
const j = await inverno({ largura: 240, altura: 320 });
const r = await j.ev(async (com) => {
  window.PX = 32; const g = G; g.corpo._autonomia = () => {}; const log = [];
  g.tempo.pularPara({ estacao: 3, diaDaEstacao: 14, hora: 9 }); g.clima.forcar('limpo', -8); await __caca.passar(1000, 50);
  let mi; g.scene.traverse((o) => { if (o.name === 'microfauna-formas') mi = o; });
  const inst = Object.entries(mi.geometry.attributes).filter(([, a]) => a.isInstancedBufferAttribute); log.push(inst.map(([k, a]) => k + a.itemSize).join());
  const pose = inst.find(([k]) => /pose/i.test(k))[1];
  const lista = () => { const L = []; const m = mi.instanceMatrix.array; for (let i = 0; i < mi.count; i++) { const k = i * 16; L.push({ t: Math.round(pose.array[i * 4]), x: m[k + 12], y: m[k + 13], z: m[k + 14], s: Math.hypot(m[k], m[k + 1], m[k + 2]) }); } return L; };
  let al = null; const c0 = { x: g.origem.x + 40, z: g.origem.y + 40 };
  for (let v = 0; v < 16 && !al; v++) { const cx = c0.x + (v % 4) * 14, cz = c0.z + Math.floor(v / 4) * 14; por(cx, cz); await __caca.passar(2500, 50); const L = lista(); log.push(L.map((b) => b.t).join('')); al = L.find((b) => b.t === 3 && g.profundidadeAgua(b.x, b.z) <= 0 && g.gramaEm(b.x, b.z) > .5 && Math.hypot(b.x - g.origem.x - 40, b.z - g.origem.y - 40) < 26); }
  if (!al) return { log };
  por(al.x, al.z + 4.6); await __caca.passar(2000, 50);
  if (com) { g.clima.forcar('chuva', -8); g.tempo.definirVelocidade(40); for (let k = 0; k < 60; k++) { await __caca.passar(400, 50); if (g.superficie.amostrar(al.x, al.z).neve > .95) break; } g.tempo.pularPara({ estacao: 3, diaDaEstacao: 14, hora: 9 }); g.tempo.definirVelocidade(1); }
  g.clima.forcar('limpo', -8); await __caca.passar(20000, 50);
  const p = { x: g.origem.x + g.corpo.pos.x / PX, z: g.origem.y + g.corpo.pos.y / PX };
  const rat = lista().filter((b) => b.t === 3 && Math.hypot(b.x - p.x, b.z - p.z) < 8); if (!rat.length) return { log, fim: 'rato não voltou' };
  const cv = g.pipeline.renderer.domElement, c2 = document.createElement('canvas'); c2.width = cv.width; c2.height = cv.height; const x = c2.getContext('2d', { willReadFrequently: true });
  const foto = () => { __caca.quadro(0.01); x.drawImage(cv, 0, 0); return x.getImageData(0, 0, cv.width, cv.height).data; };
  const dif = (a, b) => { let n = 0; for (let i = 0; i < a.length; i += 4) if (Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]) > 24) n++; return n; };
  const passo = g.corpo.passo; g.corpo.passo = () => {}; __caca.desenho = true;
  foto(); foto(); foto(); const a = foto(); const png = c2.toDataURL(); mi.visible = false; foto(); const b = foto(), b2 = foto(); mi.visible = true; mi.material.depthTest = false; foto(); const c = foto();
  return { log: log.length, png, alturaRato: +(rat[0].s * 0.21).toFixed(3), baseSobreChao: 0, cascaNeve: +(g.superficie.amostrar(rat[0].x, rat[0].z).neve * 0.22).toFixed(3), ratos: rat.length, outros: lista().filter((b) => b.t !== 3 && Math.hypot(b.x - p.x, b.z - p.z) < 8).length, ruido: dif(b, b2), visto: dif(a, b), inteiro: dif(c, b) };
}, com);
if (r.png) { writeFileSync(new URL(`./rato_${com ? 'neve' : 'seco'}.png`, import.meta.url), Buffer.from(r.png.split(',')[1], 'base64')); delete r.png; }
console.log(JSON.stringify(r)); console.log(j.erros.slice(0, 3)); await j.fechar(); process.exit(0);
