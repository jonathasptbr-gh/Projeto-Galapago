// Cetico 2 e 3: caçador marcado e tiro por TOQUE REAL, com SOBREVIVÊNCIA e FOGO; ela na neve x debaixo de neve rala/água.
import { inverno } from '../r3_estacoes_neve/base.mjs';
import { writeFileSync } from 'node:fs';
const comNeve = process.argv[2] !== 'sem', lugar = process.argv[3] ?? 'neve';
const j = await inverno({ semente: +(process.argv[4] ?? 42), largura: 300, altura: 400, pref: { 'galapago-sobrevivencia': '1', 'galapago-hab-fogo': '1' } });
await j.ev(async ([comNeve, lugar]) => {
  window.PX = 32; const g = G; const p = g.pipeline; window.rend = p.render; g.tempo.pularPara({ estacao: 3, diaDaEstacao: 14, hora: 7 });
  let c = corredor(8); por(c.x1, c.z1); const nv = (x, z) => g.superficie.amostrar(x, z).neve;
  if (comNeve) { g.clima.forcar('chuva', -8); g.tempo.definirVelocidade(40); for (let k = 0; k < 90; k++) { await __caca.passar(400, 50); if (nv(c.x, c.z) > .95) break; } }
  g.tempo.pularPara({ estacao: 3, diaDaEstacao: 14, hora: 11 }); g.clima.forcar('limpo', -8); g.tempo.definirVelocidade(1); await __caca.passar(3000, 50);
  if (lugar === 'agua') { const o = g.origem; let b = null, bd = 1e9; for (let x = o.x + 22; x < o.x + 58; x += .5) for (let z = o.y + 22; z < o.y + 58; z += .5) { const q = g.profundidadeAgua(x, z), d = Math.hypot(x - o.x - 40, z - o.y - 40); if (q > .04 && q < .3 && nv(x, z) < .05 && d < bd) { bd = d; b = { x, z }; } } por(b.x, b.z); }
  else if (lugar === 'copa') { const o = g.origem; let b = null, bd = 1e9; for (let x = o.x + 15; x < o.x + 65; x += .5) for (let z = o.y + 15; z < o.y + 65; z += .5) { const d = Math.hypot(x - o.x - 40, z - o.y - 40); if (g.profundidadeAgua(x, z) <= 0 && nv(x, z) > .05 && nv(x, z) < .5 && d < bd && g.mundo.caminhoLivre({ x: (x - o.x) * 32, y: (z - o.y) * 32 }, { x: (x + 1 - o.x) * 32, y: (z - o.y) * 32 }, 'superficie')) { bd = d; b = { x, z }; } } por(b.x, b.z); }
  else { c = corredor(8, (x, z) => !comNeve || nv(x, z) > .9); por(c.x, c.z); }
  await __caca.passar(500, 1000 / 60); document.getElementById('chamarCarnivoro').click(); await __caca.passar(300, 1000 / 60);
}, [comNeve, lugar]);
const toque = async (x, y) => { await j.toque('touchStart', [[x, y, 1]]); await j.passar(60); await j.toque('touchEnd', []); };
const alvo = () => j.ev(() => { const a = G.alvos.find((x) => x.id === 'reativo:1'); if (!a || !a.travavel) return null; const v = G.rig.focus.clone(); v.set(G.origem.x + a.pos.x / 32, G.world.wolf.root.position.y, G.origem.y + a.pos.y / 32).project(G.rig.camera); return [(v.x + 1) / 2 * innerWidth, (1 - v.y) / 2 * innerHeight]; });
let marcou = false; for (let i = 0; i < 12 && !marcou; i++) { const t = await alvo(); if (t) await toque(...t); await j.passar(350); marcou = !!(await j.ev(() => G.corpo.marcaId)); }
await j.ev(() => { window.IMP = []; const d = G.corpo.drenarImpactos.bind(G.corpo); G.corpo.drenarImpactos = () => { const r = d(); for (const p of r) { const x = G.origem.x + p.x / 32, z = G.origem.y + p.y / 32; const i = G.fogo.indice(G.mundo.celulaDe(p)); const e = { neveNoImpacto: +G.superficie.amostrar(x, z).neve.toFixed(2), combustivel: +G.fogo.combustivel(i).toFixed(2), umidadeBase: +G.fogo.umidadeBase[i].toFixed(2), neveSobEla: +G.superficie.amostrar(G.origem.x + G.corpo.pos.x / 32, G.origem.y + G.corpo.pos.y / 32).neve.toFixed(2), antes: G.fogo.queimando() }; IMP.push(e); } return r; }; });
let foto = null; const out = []; let carregou = false;
for (let t = 0; t < 1; t++) {
  const a = await alvo(); if (a && Math.hypot(a[0] - 20, a[1] - 380) < 60) await j.passar(200);
  await toque(20, 380); 
  for (let k = 0; k < 90; k++) { await j.passar(1000 / 60);
    if (await j.ev(() => G.corpo.carregando())) { carregou = true; if (!foto && (await j.ev(() => G.corpo.carga())) > .15) {
      foto = await j.ev(async () => { const g = G, cv = g.pipeline.renderer.domElement, c2 = document.createElement('canvas'); c2.width = cv.width; c2.height = cv.height; const x = c2.getContext('2d', { willReadFrequently: true });
        const ch = g.scene.children.find((q) => q.geometry?.type === 'RingGeometry' && q.geometry.parameters.innerRadius === .56); const passo = g.corpo.passo; g.corpo.passo = () => {}; __caca.desenho = true;
        const f = () => { __caca.quadro(.01); x.drawImage(cv, 0, 0); return x.getImageData(0, 0, cv.width, cv.height).data; }; const q0 = g.rig.focus.clone(); q0.copy(ch.position).project(g.rig.camera); const X = (q0.x + 1) / 2 * cv.width, Y = (1 - q0.y) / 2 * cv.height; const dif = (a, b) => { let n = 0; for (let i = 0; i < a.length; i += 4) if (Math.abs((i / 4) % cv.width - X) < 50 && Math.abs(Math.floor(i / 4 / cv.width) - Y) < 40 && Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]) > 30) n++; return n; };
        f(); ch.material.colorWrite = true; const a = f(); const png = c2.toDataURL(); ch.material.colorWrite = false; f(); const b = f(), b2 = f(); ch.material.colorWrite = true; ch.material.depthTest = false; f(); const c = f(); ch.material.depthTest = true;
        const y0 = ch.position.y, w = g.superficie.amostrar(ch.position.x + .8, ch.position.z).neve; ch.geometry.translate(0, 0, .22); f(); const e = f(); ch.geometry.translate(0, 0, -.22);
        __caca.desenho = false; g.corpo.passo = passo; return { neve: +w.toFixed(2), carga: +g.corpo.carga().toFixed(2), ruido: dif(b, b2), visto: dif(a, b), semProfundidade: dif(c, b), erguido22cm: dif(e, b), png }; });
    } } }
  out.push({ tiro: t, chamas: await j.ev(() => G.fogo.queimando()) });
}
if (foto) { writeFileSync(new URL(`./anel_${comNeve ? 'neve' : 'sem'}_${lugar}.png`, import.meta.url), Buffer.from(foto.png.split(',')[1], 'base64')); delete foto.png; }
console.log(JSON.stringify({ comNeve, lugar, marcou, carregou, anel: foto, impactos: await j.ev(() => IMP), out }), j.erros.slice(0, 2)); await j.fechar(); process.exit(0);
