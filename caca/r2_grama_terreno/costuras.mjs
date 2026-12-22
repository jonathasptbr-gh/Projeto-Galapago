// Costuras, grama × chão e culling: janela inicial, crateras na borda/canto/empilhadas, troca de janela.
import { abrir } from '../relevo_fogo/servir.mjs';
const sem = +(process.argv[2] ?? 42), q = process.argv[3] ?? '';
const j = await abrir({ semente: sem, query: 'debug=1' + (q ? '&' + q : ''), largura: 360, altura: 640, pref: { 'galapago-hab-cratera': '1' } });
await j.ev(() => {
  const g = window.__GALAPAGO__; g.corpo._autoEspera = 1e9; g.corpo.autonomia = 'parado';
  window.medir = () => {
    const chunks = g.cenaJanela.conteudoAtual.chunks, r = { origem: g.janela.origem.join(), n: chunks.length, vert: 0, dif: {}, grama: {} };
    const mapa = new Map(), alt = new Map();
    for (const c of chunks) {
      const geo = c.relevo?.mesh?.geometry; if (!geo) continue;
      const p = geo.attributes.position;
      for (let i = 0; i < p.count; i++) {
        const k = p.getX(i).toFixed(3) + '|' + p.getZ(i).toFixed(3);
        alt.set(k, p.getY(i));
        const o = mapa.get(k); if (!o) { mapa.set(k, [geo, i]); continue; }
        r.vert++;
        for (const nome in geo.attributes) {
          const a = geo.attributes[nome], b = o[0].attributes[nome]; if (!b) { (r.dif[nome] ??= { n: 0, max: 0 }).n++; continue; }
          for (let e = 0; e < a.itemSize; e++) {
            const d = Math.abs(a.getComponent(i, e) - b.getComponent(o[1], e));
            if (d > 1e-4) { const t = (r.dif[nome] ??= { n: 0, max: 0, em: k }); t.n++; if (d > t.max) { t.max = d; t.em = k; t.v = [a.getComponent(i, e), b.getComponent(o[1], e)]; } }
          }
        }
      }
    }
    // altura da malha (diagonal NW–SE)
    const h = (x, z) => { const x0 = Math.floor(x * 2) / 2, z0 = Math.floor(z * 2) / 2, u = (x - x0) * 2, w = (z - z0) * 2, q = (a, b) => alt.get((x0 + a / 2).toFixed(3) + '|' + (z0 + b / 2).toFixed(3));
      return u >= w ? q(0, 0) * (1 - u) + q(1, 0) * (u - w) + q(1, 1) * w : q(0, 0) * (1 - w) + q(0, 1) * (w - u) + q(1, 1) * u; };
    window.hh = h;
    g.scene.traverse((o) => {
      if (!o.isInstancedMesh || !o.count) return;
      let vis = true; for (let a = o; a; a = a.parent) vis &&= a.visible;
      if (!/grama|flora:|flor|tufo|beira|cartao/i.test(o.name)) return;
      const nome = o.name.startsWith('flora:') ? 'flora:' + o.userData.tipo : o.name.replace(/[-\d:,|]+/g, '#');
      const t = (r.grama[nome] ??= { n: 0, min: 9, max: -9, flut: 0, ent: 0, nan: 0 }), m = o.matrixWorld.elements, e = o.instanceMatrix.array;
      for (let i = 0; i < o.count; i++) {
        const x = e[i * 16 + 12] + m[12], y = e[i * 16 + 13] + m[13], z = e[i * 16 + 14] + m[14], d = y - h(x, z); t.n++;
        if (Number.isNaN(d)) { t.nan++; continue; }
        if (d < t.min) { t.min = d; t.emMin = [x, z]; } if (d > t.max) { t.max = d; t.emMax = [x, z]; } if (d > 0.06) t.flut++; if (d < -0.15) t.ent++;
      }
    });
    for (const k in r.dif) if (r.dif[k].max) r.dif[k].max = +r.dif[k].max.toFixed(4);
    for (const k in r.grama) { const t = r.grama[k]; t.min = +t.min.toFixed(3); t.max = +t.max.toFixed(3); t.emMin = t.emMin?.map(v => +v.toFixed(1)).join(); t.emMax = t.emMax?.map(v => +v.toFixed(1)).join(); }
    return r;
  };
  // cratera com o centro perto de (wx,wz): põe o lobo em volta e olha para lá
  window.cratera = (wx, wz) => { const c = g.corpo, o = g.origem; const px = g.mundo.centro({ x: 1, y: 0 }).x - g.mundo.centro({ x: 0, y: 0 }).x;
    c.pos = { x: (wx - o.x - 3) * px, y: (wz - o.y) * px }; c.olhar.x = 1; c.olhar.y = 0; const n = g.edicoesRelevo.length; g.editarRelevo('cratera'); const e = g.edicoesRelevo; return e.length > n ? e.at(-1) : 'recusada'; };
});
const L = async (t) => { const r = await j.ev(() => medir()); console.log('\n==', t, r.origem, 'chunks', r.n, 'vertices de costura', r.vert, 'pendentes', await j.ev(() => __GALAPAGO__.cenaJanela.refazendo?.length)); console.log('dif', JSON.stringify(r.dif)); for (const k in r.grama) console.log('  ', k, JSON.stringify(r.grama[k])); };
const esp = async (n = 8) => { for (let i = 0; i < n; i++) { await j.passar(400, 33); await new Promise(r => setTimeout(r, 120)); } };
await L('inicial');
const [ox, oz] = await j.ev(() => __GALAPAGO__.janela.origem);
for (const [t, x, z] of [['borda', 48, 40], ['canto', 32, 32], ['canto de novo', 32.5, 31.7], ['terceira', 33, 33]]) {
  const c = await j.ev(([x, z]) => cratera(x, z), [ox + x, oz + z]); await esp(); console.log('\ncratera', t, JSON.stringify(c));
}
await L('apos crateras');
await j.ev(() => { const g = __GALAPAGO__, c = g.mundo.celulaDe(g.corpo.pos); for (let k = 0; k < 20; k++) for (const s of [1, -1]) for (const dx of [26, 24, 28]) { const p = { x: c.x + dx, y: c.y + s * k }; if (g.mundo.andavel(p, 'superficie')) { g.corpo.pos = g.mundo.centro(p); return; } } });
await esp(14); await L('apos troca de janela');
console.log(j.erros); await j.fechar(); process.exit(0);
