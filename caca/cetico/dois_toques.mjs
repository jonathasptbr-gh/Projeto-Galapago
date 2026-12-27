import { abrir } from '../jogo.mjs';
const j = await abrir({ semente: 42, largura: 360, altura: 740, pref: { 'galapago-camera-auto': '0', 'galapago-sobrevivencia': '1' } });
const tela = (q) => j.ev((q) => { const g = window.__GALAPAGO__; g.rig.camera.updateMatrixWorld(); let p; if (q === 'ela') { const r = g.world.wolf.root.position; p = [r.x, r.y + g.world.wolf.foot + 0.4, r.z]; } else { const a = g.alvos?.find?.((a) => a.id === q); if (!a) return null; p = [a.pos.x / 32, g.world.wolf.root.position.y + 0.3, a.pos.y / 32]; } const v = g.rig.focus.clone().set(...p).project(g.rig.camera); return [(v.x + 1) / 2 * innerWidth, (1 - v.y) / 2 * innerHeight]; }, q);
let viu = ''; const passo = async (ms) => { for (let s = 0; s < ms; s += 17) { await j.passar(17, 17); viu ||= await j.ev(() => { const e = document.getElementById('avisoNec'); return e.hidden ? '' : e.textContent; }); } };
const tocar = async (x, y, id) => { await j.toque('touchStart', [[x, y, id]]); await passo(68); await j.toque('touchEnd', []); };
console.log('chaves', await j.ev(() => Object.keys(window.__GALAPAGO__).filter((k) => /alvo|perig|sobre|gest/i.test(k))));
await j.passar(1500, 17);
for (const vao of [400, 120]) {
  await j.passar(5000, 17); viu = '';
  const [x, y] = await tela('ela'); await tocar(x, y, 1);
  if (vao !== null) { await passo(vao); await tocar(40, 600, 2); }
  await passo(700); console.log(`vão ${vao}: aviso "${viu}"`);
}
// marca a presa e toca longe para atirar
await j.ev(() => document.getElementById('chamarBichos').click()); await j.passar(1200, 17);

for (const vao of [400, 120, 400, 120]) {
  await j.ev(() => { document.getElementById('chamarBichos').click(); const c = window.__GALAPAGO__.corpo; c.marcar(''); c._recargas.tiro = 0; }); await j.passar(900, 17);
  let xy, id; for (const q of ['reativo:0', 'reativo:1', 'reativo:2']) { const p = await tela(q); if (p && p[0] > 10 && p[0] < 350 && p[1] > 70 && p[1] < 690) { xy = p; id = q; break; } }
  if (!xy) { console.log('nenhum bicho na tela', await tela('reativo:0'), await tela('reativo:1'), await tela('reativo:2'), JSON.stringify(await j.ev(() => [window.__GALAPAGO__.corpo.pos, window.__GALAPAGO__.world.wolf.root.position, window.__GALAPAGO__.alvos.filter((a) => a.id.startsWith('reativo')).map((a) => a.pos), document.getElementById('avisoNec').textContent]))); continue; }
  await tocar(xy[0], xy[1], 1); await passo(vao); await tocar(xy[0] > 180 ? 30 : 330, xy[1] > 380 ? 150 : 650, 2); await passo(450);
  console.log(`bicho ${id}, vão ${vao}:`, JSON.stringify(await j.ev(() => { const c = window.__GALAPAGO__.corpo; return { marca: c.marcaId, carregando: c._cargaAtiva, atirou: (c._recargas.tiro ?? 0) > 0 }; })));
}
console.log(j.erros.slice(0, 3)); await j.fechar(); process.exit(0);
