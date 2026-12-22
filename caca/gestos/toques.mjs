import { abrir } from './base.mjs';
const j = await abrir({ semente: 42, largura: 400, altura: 860, pref: { 'galapago-camera-auto': '0', 'galapago-sobrevivencia': '1' } });
const T = (t, ...p) => j.toque('touch' + t, p);
await j.ev(() => { // acha o y do desenho de um bicho e projeta
  const g = window.__GALAPAGO__;
  window.tela = (x, y, z) => { g.rig.camera.updateMatrixWorld(); const v = g.rig.focus.clone().set(x, y, z).project(g.rig.camera); return [(v.x + 1) / 2 * innerWidth, (1 - v.y) / 2 * innerHeight]; };
  window.car = () => JSON.parse(g.registro()).perigo?.cacadores?.carnivoro;
  window.grupo = (b) => { let m = null; g.scene.traverse((o) => { if (o.isGroup && Math.abs(o.position.x - b.x) < .05 && Math.abs(o.position.z - b.z) < .05 && o.children.length > 3 && o !== g.world.wolf.root) m = o; }); return m; };
});
const aviso = () => j.ev(() => document.getElementById('avisoNec').textContent);
console.log('1) toque nela (lobo bola de pelo e adulto), por zoom');
for (const h of [18.75, 12, 6]) {
  await j.ev((h) => window.__GALAPAGO__.rig.setHeight(h), h); await j.passar(4000);
  for (const alt of [0.05, 0.25, 0.45, 0.7]) {
    const [x, y] = await j.ev((a) => { const p = window.__GALAPAGO__.world.wolf.root.position, w = window.__GALAPAGO__.world.wolf; return tela(p.x, p.y + w.foot * 0 + a, p.z); }, alt);
    await T('Start', [x, y, 1]); await j.passar(50); await T('End', [x, y, 1]); await j.passar(400);
    const a = await aviso(); console.log(`  zoom ${h} ponto a ${alt} m do pé, tela ${x.toFixed(0)},${y.toFixed(0)}: aviso "${a}" (esperado SEM SONO)`);
    await j.passar(2000);
  }
}
console.log('foot', await j.ev(() => { const w = window.__GALAPAGO__.world.wolf; return [w.foot, w.root.position.y, w.comprimento, w.root.scale.x, w.escalaNascenca]; }));
console.log(j.erros); await j.fechar(); process.exit(0);
