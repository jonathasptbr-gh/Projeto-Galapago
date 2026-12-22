// Cratera na beira d'água: costura efetiva (só onde há beira), grama dentro da água de grade e da fixa, e no fundo da cratera; antes, depois e após trocar de janela.
import { readFile } from 'node:fs/promises';
import { abrir } from '../relevo_fogo/servir.mjs';
const sem = +(process.argv[2] ?? 42), q = process.argv[3] ?? '';
const j = await abrir({ semente: sem, query: 'debug=1' + (q ? '&' + q : ''), largura: 360, altura: 640, pref: { 'galapago-hab-cratera': '1' } });
const src = await readFile(new URL('costuras.mjs', import.meta.url), 'utf8');
await j.page.evaluate(src.slice(src.indexOf('await j.ev(() => {') + 'await j.ev('.length, src.indexOf('\n});\nconst L') + 2).replace(/^/, '(') + ')()');
await j.ev(() => {
  const g = __GALAPAGO__;
  window.beira = () => {
    const vis = (o) => { for (let a = o; a; a = a.parent) if (!a.visible) return false; return true; };
    const r = { origem: g.janela.origem.join(), costura: {}, grama: 0, molhada: 0, pior: 0, fundo: 0 };
    const vert = new Map(); medir();
    for (const c of g.cenaJanela.conteudoAtual.chunks) { const geo = c.relevo.mesh.geometry, p = geo.attributes.position, b = geo.attributes.beiraAgua;
      for (let i = 0; i < p.count; i++) { const k = p.getX(i) + '|' + p.getZ(i), v = vert.get(k); if (!v) { vert.set(k, [geo, i]); continue; }
        if (Math.max(b.getX(i), v[0].attributes.beiraAgua.getX(v[1])) < 0.03) continue;
        for (const n in geo.attributes) { const a = geo.attributes[n], o = v[0].attributes[n]; if (!o) continue; for (let e = 0; e < a.itemSize; e++) { const d = Math.abs(a.getComponent(i, e) - o.getComponent(v[1], e)); if (d > 1e-3) { const t = (r.costura[n + e] ??= { n: 0, max: 0 }); t.n++; if (d > t.max) { t.max = +d.toFixed(3); t.em = k; t.beira = +b.getX(i).toFixed(3); } } } } } }
    g.scene.traverse((o) => { if (!o.isInstancedMesh || !/^(tufos|cartoes|flores)/.test(o.name) || !vis(o)) return; const e = o.instanceMatrix.array, m = o.matrixWorld.elements;
      for (let i = 0; i < o.count; i++) { const x = e[i * 16 + 12] + m[12], z = e[i * 16 + 14] + m[14]; r.grama++; const d = g.profundidadeAgua(x, z); if (d > 0.05) { r.molhada++; if (d > r.pior) { r.pior = +d.toFixed(3); r.em = [x, z].map(v => +v.toFixed(1)).join(); } }
        for (const s of g.edicoesRelevo) if (Math.hypot(x - s.x, z - s.z) < 1) { r.fundo++; break; } } });
    return r; };
  // pontos de beira: célula de terra com ~ do lado, o chunk com borda a menos de 1 u
  window.beiras = () => { const m = g.janela, out = []; for (let z = 12; z < 68; z++) for (let x = 12; x < 68; x++) if (m.celulas[z][x] !== '~' && [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([a, b]) => m.celulas[z + b][x + a] === '~') && Math.min(x % 16, 16 - x % 16) < 2) out.push([m.origem[0] + x, m.origem[1] + z]); return out; };
});
const L = async (t) => console.log(t, JSON.stringify(await j.ev(() => beira())));
const esp = async (n = 8) => { for (let i = 0; i < n; i++) { await j.passar(400, 33); await new Promise(r => setTimeout(r, 120)); } };
await L('inicial');
const bs = await j.ev(() => beiras()); console.log('beiras', bs.length);
for (const f of [0.2, 0.5, 0.8]) if (bs.length) { const b = bs[Math.floor(bs.length * f)]; console.log('cratera', JSON.stringify(await j.ev(([x, z]) => cratera(x, z), b))); await esp(5); }
await L('apos');
await j.ev(() => { const g = __GALAPAGO__, c = g.mundo.celulaDe(g.corpo.pos); for (let k = 0; k < 20; k++) for (const s of [1, -1]) for (const dx of [20, 24, -20, -24]) { const p = { x: c.x + dx, y: c.y + s * k }; if (g.mundo.andavel(p, 'superficie')) { g.corpo.pos = g.mundo.centro(p); return; } } });
await esp(12); await L('nova janela');
console.log(j.erros); await j.fechar(); process.exit(0);
