// Semente 99, lago natural, câmera do jogo sem mexer no zoom; marca na imagem o ponto da tela onde ela está. Bola de pelo × adulto.
import { abrir } from '../r4_agua_funda/base.mjs';
for (const sob of ['1', '0']) { const j = await abrir({ semente: 99, desenho: true, largura: 360, altura: 360, pref: { 'galapago-sobrevivencia': sob } });
  const t = await j.ev(async () => { const G = __GALAPAGO__; __caca.desenho = false; T.por(174.5, 138.5); G.corpo.olhar = { x: 1, y: 0 }; for (let k = 0; k < 90; k++) { __caca.quadro(33); if (k % 5 === 0) await new Promise((r) => setTimeout(r, 0)); } __caca.desenho = true; __caca.quadro(33); __caca.quadro(33);
    const v = G.world.wolf.root.position.clone().project(G.camera ?? G.rig.camera); return [(v.x + 1) * 180, (1 - v.y) * 180, T.topo().alto - T.lam(174.5, 138.5), G.world.wolf.root.visible]; });
  console.log(sob, t); const [x, y] = t; await j.page.screenshot({ path: new URL(`./foto_${sob}.png`, import.meta.url).pathname, clip: { x: x - 70, y: y - 70, width: 140, height: 140 }, timeout: 100000 }); await j.fechar(); }
process.exit(0);
