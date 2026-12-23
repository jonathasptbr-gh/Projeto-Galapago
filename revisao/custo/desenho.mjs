// Contagem exata do desenho por passe e categoria, base × atual, nas mesmas posições. uso: node desenho.mjs <S> <semente>
import { abrir } from './lib.mjs'; import { writeFileSync } from 'node:fs';
const [S, sem = '42'] = process.argv.slice(2); let lug = null; const R = {};
for (const v of ['base', 'atual']) {
  const j = await abrir(`${S}/${v}`, { semente: +sem });
  const boot = await j.ev(async () => ({ progs: G.pipeline.renderer.info.programs.length, links: __c.progs, mem: { ...G.pipeline.renderer.info.memory }, ouvintes: __c.ouvintes, heapMB: +((await gc2()) / 1048576).toFixed(1), objetos: (() => { let n = 0; G.scene.traverse(() => n++); return n; })(), o: G.origem, eu: mundoPos() }));
  boot.ms = j.bootMs;
  lug ??= await j.ev(() => {
    const g = G, o = g.origem, arv = g.vegetacao.arvores.map((a) => { const c = a.celula ?? [a.x, a.z]; return { x: a.x ?? c[0], z: a.z ?? c[1] }; });
    let mata = null, agua = null, mm = -1, ma = -1; const loc = false;
    for (let x = o.x + 20; x < o.x + 60; x += 2) for (let z = o.y + 20; z < o.y + 60; z += 2) { if (!livre(x, z)) continue;
      const X = loc ? x - o.x : x, Z = loc ? z - o.y : z; let n = 0, w = 0; for (const a of arv) if (Math.hypot(a.x - X, a.z - Z) < 9) n++;
      for (let a = 0; a < 16; a++) for (const r of [2, 4, 7, 10]) if (g.profundidadeAgua(x + r * Math.cos(a * Math.PI / 8), z + r * Math.sin(a * Math.PI / 8)) > 0.1) w++;
      if (n > mm) { mm = n; mata = { x, z, n }; } if (w > ma) { ma = w; agua = { x, z, w }; } }
    return { mata, agua, loc, cor: corredor(14) ?? corredor(9), eu: mundoPos(), ex: JSON.stringify(g.vegetacao.arvores[0]).slice(0, 150) };
  });
  if (v === 'base') console.log(sem, JSON.stringify(lug));
  R[v] = { boot, cenas: {} };
  for (const cena of ['parado', 'correndo', 'mata', 'agua', 'noite', 'chuva', 'neve']) {
    const r = await j.ev(async ({ cena, lug }) => {
      const g = G, c = __c, r = g.pipeline.renderer; const p = cena === 'mata' ? lug.mata : cena === 'agua' ? lug.agua : lug.cor;
      const inv = cena === 'neve'; g.tempo.definirVelocidade(1);
      g.tempo.pularPara({ estacao: inv ? 3 : 1, diaDaEstacao: 14, hora: cena === 'noite' ? 23 : 11 });
      g.clima.forcar(cena === 'chuva' ? 'chuva' : inv ? 'chuva' : 'limpo', inv ? -8 : 0); por(p.x, p.z);
      if (inv) { g.tempo.definirVelocidade(40); await c.passar(20000, 100); g.tempo.definirVelocidade(1); g.tempo.pularPara({ estacao: 3, diaDaEstacao: 14, hora: 11 }); }
      await c.passar(5000, 50); por(p.x, p.z); await c.passar(2500, 1000 / 60);
      const n = cena === 'correndo' ? 90 : 40; let cmd;
      if (cena === 'correndo') { cmd = ir(p.x1, p.z1); seg(); await c.passar(300, 1000 / 60); }
      c.conta = {}; const p0 = mundoPos(), pf = [];
      for (let k = 0; k < n; k++) { const a = Object.values(c.conta).reduce((s, e) => [s[0] + e[0], s[1] + e[1]], [0, 0]); c.quadro(1000 / 60); const b = Object.values(c.conta).reduce((s, e) => [s[0] + e[0], s[1] + e[1]], [0, 0]); pf.push([b[0] - a[0], b[1] - a[1]]); if (k % 8 === 7) await new Promise((q) => setTimeout(q, 0)); }
      const conta = c.conta; c.conta = null; for (const e of Object.values(conta)) for (let i = 0; i < 3; i++) e[i] = +(e[i] / n).toFixed(2);
      const w = mundoPos();
      return { n, cmd, andou: +Math.hypot(w.x - p0.x, w.z - p0.z).toFixed(1), corr: g.corpo.correndo(), max: [Math.max(...pf.map((q) => q[0])), Math.max(...pf.map((q) => q[1]))], conta, mem: { ...r.info.memory }, progs: r.info.programs.length, neve: +g.superficie.amostrar(w.x, w.z).neve.toFixed(2), alt: g.rig.height, foco: [g.rig.focus.x, g.rig.focus.z].map((q) => +q.toFixed(2)) };
    }, { cena, lug });
    R[v].cenas[cena] = r;
  }
  R[v].erros = j.erros.slice(0, 5); await j.fechar();
}
writeFileSync(new URL(`./saida_desenho_${sem}.json`, import.meta.url), JSON.stringify({ lug, R }));
const soma = (c) => Object.values(c).reduce((s, e) => s.map((x, i) => x + e[i]), [0, 0, 0]).map((x) => Math.round(x));
console.log('boot', JSON.stringify(R.base.boot), '\n    ', JSON.stringify(R.atual.boot), R.base.erros, R.atual.erros);
for (const cena of Object.keys(R.base.cenas)) { const a = R.base.cenas[cena], b = R.atual.cenas[cena];
  console.log(`\n${cena}: chamadas/tri/inst ${soma(a.conta)} -> ${soma(b.conta)} | max ${a.max} -> ${b.max} | progs ${a.progs}->${b.progs} geo ${a.mem.geometries}->${b.mem.geometries} tex ${a.mem.textures}->${b.mem.textures} neve ${a.neve}/${b.neve} andou ${a.andou}/${b.andou} ${a.corr}/${b.corr} foco ${a.foco}/${b.foco}`);
  const ks = new Set([...Object.keys(a.conta), ...Object.keys(b.conta)]), L = [];
  for (const k of ks) { const x = a.conta[k] ?? [0, 0, 0], y = b.conta[k] ?? [0, 0, 0]; if (Math.abs(x[0] - y[0]) >= 0.3 || Math.abs(x[1] - y[1]) > 300) L.push([Math.abs(y[1] - x[1]) + 500 * Math.abs(y[0] - x[0]), `   ${k}: ${x} -> ${y}`]); }
  console.log(L.sort((p, q) => q[0] - p[0]).slice(0, 12).map((l) => l[1]).join('\n')); }
process.exit(0);
