// Toque no MEIO do corpo desenhado do carnívoro, com ele e ela em alturas diferentes.
import { abrir } from './base.mjs';
const j = await abrir({ semente: 42, pref: { 'galapago-camera-auto': '0', 'galapago-sobrevivencia': '1' } });
const T = (t, ...p) => j.toque('touch' + t, p);
await j.ev(() => {
  const g = window.__GALAPAGO__; g.corpo.levarGolpe = () => false;
  window.tela = (x, y, z) => { g.rig.camera.updateMatrixWorld(); const v = g.rig.focus.clone().set(x, y, z).project(g.rig.camera); return [(v.x + 1) / 2 * innerWidth, (1 - v.y) / 2 * innerHeight]; };
  window.bicho = () => { const b = JSON.parse(g.registro()).perigo?.cacadores?.carnivoro; if (!b) return null; let m = null; g.scene.traverse((o) => { if (o.isGroup && o !== g.world.wolf.root && Math.abs(o.position.x - b.x) < .06 && Math.abs(o.position.z - b.z) < .06 && o.children.length >= 2) m = o; }); return m && { x: m.position.x, y: m.position.y, z: m.position.z, chao: m.position.y - 0.34 }; };
});
const t0 = Date.now(); const res = {};
let s = 7; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
while (Date.now() - t0 < 85000) {
  const ok = await j.ev(([a, b]) => { const g = window.__GALAPAGO__, m = g.mundo; const c = { x: Math.floor(24 + a * 30), y: Math.floor(24 + b * 30) }; if (!m.andavel(c, 'superficie')) return false; g.corpo.cancelarRota(); g.corpo.pos = m.centro(c); g.corpo.marcar(''); const o = g.origem; if (g.profundidadeAgua(o.x + c.x + .5, o.y + c.y + .5) > .02) return false; g.rig.setHeight(18.75); document.getElementById('chamarCarnivoro').click(); return true; }, [rnd(), rnd()]);
  if (!ok) continue;
  await j.passar(1200, 33);
  for (const h of [18.75, 10, 6]) {
    const d = await j.ev((h) => { const g = window.__GALAPAGO__; g.corpo.marcar(''); g.rig.setHeight(h); const b = bicho(); if (!b) return null; const r = g.world.wolf.root.position; return { t: tela(b.x, b.y, b.z), dh: b.chao - (r.y), d: Math.hypot(b.x - r.x, b.z - r.z) }; }, h);
    if (!d || d.t[0] < 5 || d.t[0] > 235 || d.t[1] < 90 || d.t[1] > 475) continue;
    await T('Start', [...d.t, 1]); await j.passar(17, 17); await T('End', [...d.t, 1]); await j.passar(330, 33);
    const m = await j.ev(() => window.__GALAPAGO__.corpo.marcaId);
    (res[h] ??= []).push({ dh: +d.dh.toFixed(2), d: +d.d.toFixed(1), ok: /carniv/i.test(m), m });
  }
}
for (const h in res) { const r = res[h]; console.log(`zoom ${h}: ${r.filter((x) => x.ok).length} de ${r.length} toques marcaram; falhas:`, JSON.stringify(r.filter((x) => !x.ok))); console.log('   acertos dh:', r.filter((x) => x.ok).map((x) => x.dh).join(' ')); }
console.log(j.erros); await j.fechar(); process.exit(0);
