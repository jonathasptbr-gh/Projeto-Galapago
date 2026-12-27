// Toque NELA (com SOBREVIVÊNCIA: deita ou "SEM SONO") seguido depressa de um toque longe, no chão vazio: o primeiro vale?
import { abrir } from '../jogo.mjs';
const j = await abrir({ semente: 42, largura: 300, altura: 640, pref: { 'galapago-camera-auto': '0', 'galapago-sobrevivencia': '1' } });
const ela = () => j.ev(() => { const g = window.__GALAPAGO__, r = g.world.wolf.root.position; g.rig.camera.updateMatrixWorld(); const v = g.rig.focus.clone().set(r.x, r.y + g.world.wolf.foot + 0.4, r.z).project(g.rig.camera); return [(v.x + 1) / 2 * innerWidth, (1 - v.y) / 2 * innerHeight]; });
const aviso = () => j.ev(() => { const e = document.getElementById('avisoNec'); return e.hidden ? '' : e.textContent; });
const tocar = async (x, y, id) => { await j.toque('touchStart', [[x, y, id]]); await j.passar(68, 17); await j.toque('touchEnd', []); };
await j.passar(1500, 17);
for (const vao of [null, 60, 120, 170, 400]) {
  await j.passar(3000, 17);
  const antes = await aviso(), [x, y] = await ela();
  await tocar(x, y, 1);
  if (vao !== null) { await j.passar(vao, 17); await tocar(60, 560, 2); }
  let viu = ''; for (let k = 0; k < 40; k++) { await j.passar(17, 17); viu ||= await aviso(); }
  console.log(`${vao === null ? 'só nela (controle)      ' : `nela e, ${vao} ms depois, longe`}: antes="${antes}" aviso="${viu}" (esperado: o mesmo do controle)`);
}
console.log(j.erros); await j.fechar(); process.exit(0);
