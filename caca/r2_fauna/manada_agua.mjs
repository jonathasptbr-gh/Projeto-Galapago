// O herbívoro NATURAL (sem botão): a manada em volta do lugar dele (água a 3 m por regra) está no seco? Deslizando por dentro de tronco?
import { jogo } from './apoio.mjs';
const j = await jogo({ semente: Number(process.argv[2] ?? 42), pref: { 'galapago-sobrevivencia': '1', 'galapago-relogio-teste': '10' } }); await j.passar(500);
const r = await j.ev(async () => {
  const g = __GALAPAGO__, c = __caca, out = []; const M = [], CR = []; for (const o of []) ;
  const vistos = new Set(); let tot = 0, naAgua = 0, nado = 0, tronco = 0; const lugares = [];
  const p0 = F.pos();
  for (let s = 0; s < 40 && lugares.length < 12; s++) {
    const a = s * 2.4, rr = 6 + s * 1.2; const x = p0.x + Math.cos(a) * rr, z = p0.z + Math.sin(a) * rr; F.ir(x, z);
    for (let k = 0; k < 10; k++) c.quadro(100); await new Promise((r) => setTimeout(r, 0));
    const h = JSON.parse(g.registro()).perigo?.cacadores?.herbivoro; if (!h || vistos.has(h.lugar.join())) { if (h) F.ir(x + 75, z); c.quadro(33); continue; }
    vistos.add(h.lugar.join());
    if (!M.length) for (const o of g.scene.children) if (o.isMesh && o.material?.color?.getHex?.() === 0x806a4e) M.push(o);
    const arv = g.vegetacao.arvores; const ps = [];
    for (const o of M) { const q = o.position, pr = g.profundidadeAgua(q.x, q.z); tot++; if (pr > 0.05) naAgua++; if (pr >= 0.45) nado++; if (arv.some((t) => Math.hypot(t.x - q.x, t.z - q.z) < 0.45)) tronco++; ps.push(pr.toFixed(2)); }
    lugares.push(`lugar ${h.lugar}: água sob cada um da manada (m) ${ps.join(' / ')}`);
  }
  return { lugares, tot, naAgua, nado, tronco };
});
console.log(r); console.log(j.erros); await j.fechar(); process.exit(0);
