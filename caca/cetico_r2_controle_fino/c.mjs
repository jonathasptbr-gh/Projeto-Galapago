// Toque real BEM NO DESENHO do carnívoro (o centro do corpo dele na tela). ESPERADO: marca. OBTIDO por zoom e desnível.
import { abrir } from '../jogo.mjs'; import { servir } from '../clima_tempo/servidor.mjs';
const sem = Number(process.argv[2] ?? 42);
const j = await abrir({ base: await servir(), semente: sem, largura: 360, altura: 640, pref: { 'galapago-sobrevivencia': '1' } });
await j.passar(300);
const t0 = Date.now(), linhas = []; let r = 4242;
const rnd = () => (r = (r * 16807) % 2147483647) / 2147483647;
try { while (Date.now() - t0 < 100000 && linhas.length < 90) {
  await j.ev(([a, b]) => { const g = window.__GALAPAGO__; const c = g.corpo; document.querySelectorAll('button').forEach((e) => { if (/^REPOR/.test(e.textContent.trim())) e.click(); });
    for (let k = 0; k < 60; k++) { const x = 32 * (14 + ((a * 997 + k * 0.137) % 1) * (g.janela.largura - 28)), y = 32 * (14 + ((b * 991 + k * 0.271) % 1) * (g.janela.altura - 28));
      if (g.mundo.andavel(g.mundo.celulaDe({ x, y }), true) && g.profundidadeAgua(g.origem.x + x / 32, g.origem.y + y / 32) < 0.02) { c.cancelarRota(); c.pos = { x, y }; break; } }
    document.getElementById('chamarCarnivoro').click(); }, [rnd(), rnd()]);
  await j.passar(1200, 50);
  for (const alt of [18.75, 6]) for (let y = 0; y < 2; y++) {
    await j.ev(([a, y]) => { const g = window.__GALAPAGO__; g.corpo.marcar(''); g.rig.setHeight(a); g.rig.yaw = y; }, [alt, rnd() * 6.28]); await j.passar(250, 50);
    const b = await j.ev(() => { const g = window.__GALAPAGO__; const a = g.alvos.find((a) => a.id === 'reativo:1' && a.dados?.alvoVisivel?.() !== false); if (!a) return null; const x = g.origem.x + a.pos.x / 32, z = g.origem.y + a.pos.y / 32;
      let m = null; for (const o of g.scene.children) if (o.isGroup && o.visible && Math.hypot(o.position.x - x, o.position.z - z) < 0.15 && o !== g.world.wolf.root) m = o; if (!m) return null;
      g.rig.camera.updateMatrixWorld(); const v = m.position.clone().project(g.rig.camera); const w = g.world.wolf.root.position.y + g.world.wolf.foot;
      const pr = g.rig.screenToGround((v.x + 1) * innerWidth / 2, (1 - v.y) * innerHeight / 2, new DOMRect(0, 0, innerWidth, innerHeight), w); const px = (pr.x - g.origem.x) * 32, py = (pr.z - g.origem.y) * 32; const eb = Math.hypot(px - a.pos.x, py - a.pos.y) - 14, ew = Math.hypot(px - g.corpo.pos.x, py - g.corpo.pos.y) - 12; const p2 = g.rig.screenToGround((v.x + 1) * innerWidth / 2, (1 - v.y) * innerHeight / 2, new DOMRect(0, 0, innerWidth, innerHeight), m.position.y); const ec = Math.hypot((p2.x - g.origem.x) * 32 - a.pos.x, (p2.z - g.origem.y) * 32 - a.pos.y) - 14; return { ec, eb, ew, id: a.id, x: (v.x + 1) * innerWidth / 2, y: (1 - v.y) * innerHeight / 2, dh: m.position.y - w, d: Math.hypot(a.pos.x - g.corpo.pos.x, a.pos.y - g.corpo.pos.y) / 32 }; });
    if (!b || b.x < 8 || b.x > 352 || b.y < 92 || b.y > 632 || b.d < 1.6) continue;
    const topo = await j.ev(([x, y]) => document.elementFromPoint(x, y)?.tagName, [b.x, b.y]); if (topo !== 'CANVAS') continue;
    await j.toque('touchStart', [[b.x, b.y, 1]]); await j.passar(33); await j.toque('touchEnd', []); await j.passar(350, 50);
    linhas.push({ alt, dh: b.dh, eb: b.eb, ec: b.ec, ew: b.ew, d: b.d, ok: await j.ev((id) => window.__GALAPAGO__.corpo.marcaId === id, b.id) });
  }
}
} catch (e) { console.log('ela morreu:', linhas.length, 'toques'); }
for (const alt of [18.75, 6]) { const l = linhas.filter((l) => l.alt === alt); console.log(`semente ${sem} zoom ${alt}: ${l.filter((x) => x.ok).length}/${l.length} toques certeiros marcaram; falhas:`, l.filter((x) => !x.ok).map((x) => `dh ${x.dh.toFixed(2)} d ${x.d.toFixed(1)} erro_bicho ${x.eb.toFixed(0)}px erro_ela ${x.ew.toFixed(0)}px`).join('; '), '| se o plano fosse o do bicho, dentro da folga:', l.filter((x) => x.ec <= 26).length, "; |dh|<0.5:", l.filter((x) => Math.abs(x.dh) < 0.5 && x.ok).length + "/" + l.filter((x) => Math.abs(x.dh) < 0.5).length); }
console.log(j.erros.slice(0, 3)); await j.fechar(); process.exit(0);
