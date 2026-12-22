import { abrir } from '../jogo.mjs';
const est = process.argv[2] ?? 'sobrev';
const j = await abrir({ base: process.env.BASE, semente: Number(process.argv[3] ?? 42), pref: { 'galapago-sobrevivencia': est === 'off' ? '0' : '1', 'galapago-hab-fogo': '1' } });
const T0 = Date.now(); await j.passar(500);
const ids = await j.ev(() => [...document.querySelectorAll('#lugaresBox button,#momentosBox button,#tempoBox button')].map((b) => b.id));
const cl = (id) => j.ev((id) => document.getElementById(id).click(), id);
const med = () => j.ev(() => { const g = __GALAPAGO__, r = g.world.wolf.root.position, c = g.rig.camera; const v = r.clone().project(c); const o = g.janela.origem, l = [g.corpo.pos.x/16, g.corpo.pos.y/16]; return { ndc: [+v.x.toFixed(2), +v.y.toFixed(2)], fin: [r.x, r.y, r.z, v.x].every(Number.isFinite), local: l.map((x) => Math.round(x)), larg: g.janela.largura, foco: +Math.hypot(g.rig.focus.x - r.x, g.rig.focus.z - r.z).toFixed(1), y: +r.y.toFixed(1), prof: +g.profundidadeAgua(o[0]+l[0], o[1]+l[1]).toFixed(2) }; });
const estados = {
  off: async () => {}, sobrev: async () => { await cl('reporNecessidades'); },
  relatorio: async () => { await cl('reporNecessidades'); if (await j.ev(() => document.getElementById('relatorio').hidden)) await cl('relatorioAgora'); },
  caca: async () => { await cl('reporNecessidades'); await cl('predadorPerto'); },
};
for (const id of ids) {
  if (Date.now() - T0 > 130000) { console.log('parou em', id); break; }
  await estados[est](); await cl(id); const n0 = j.erros.length;
  await j.passar(1500, 33); const m = await med();
  const t = await j.ev((id) => document.getElementById(id).textContent, id);
  const ruim = !m.fin || Math.abs(m.ndc[0]) > .9 || Math.abs(m.ndc[1]) > .9 || m.local.some((x) => x < 4 || x > m.larg - 4) || j.erros.length > n0;
  console.log(ruim ? 'RUIM' : 'ok  ', id, JSON.stringify(m), t.slice(0, 60));
}
console.log(j.erros.slice(0, 3)); await j.fechar(); process.exit(0);
