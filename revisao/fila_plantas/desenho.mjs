// Desenho por quadro, atual × lote, nas mesmas posições (mata, água, monte de grama alta) + foto. uso: node desenho.mjs <S> <semente> <pastaFotos> [foto=1] [lote=fila-plantas]
import { abrir } from '../custo/lib.mjs'; import { writeFileSync } from 'node:fs';
const [S, sem, fotos, foto = '1', lote = 'fila-plantas'] = process.argv.slice(2); let lug = null; const R = {}, VS = [lote, 'atual'];
for (const v of VS) {
  const j = await abrir(`${S}/${v}`, { semente: +sem });
  if (v === lote) await j.ev(() => document.getElementById('testeGramaAlta').click());
  lug ??= await j.ev(async () => {
    const g = G, o = g.origem, monte = { ...mundoPos(), t: document.getElementById('testeGramaAlta').textContent };
    const arv = g.vegetacao.arvores.map((a) => ({ x: a.x, z: a.z })); const loc = arv.some((a) => a.x < o.x - 6 || a.x > o.x + 86 || a.z < o.y - 6 || a.z > o.y + 86);
    let mata = null, agua = null, mm = -1, ma = -1;
    for (let x = o.x + 22; x < o.x + 58; x += 2) for (let z = o.y + 22; z < o.y + 58; z += 2) { if (!livre(x, z)) continue; let n = 0, w = 0;
      for (const a of arv) if (Math.hypot(a.x - (loc ? x - o.x : x), a.z - (loc ? z - o.y : z)) < 9) n++;
      for (let a = 0; a < 16; a++) for (const r of [2, 4, 7]) if (g.profundidadeAgua(x + r * Math.cos(a * Math.PI / 8), z + r * Math.sin(a * Math.PI / 8)) > 0.1) w++;
      if (n > mm) { mm = n; mata = { x, z }; } if (w > ma) { ma = w; agua = { x, z }; } }
    return { monte, mata, agua };
  });
  R[v] = {};
  for (const cena of ['mata', 'monte', 'agua']) {
    R[v][cena] = await j.ev(async (p) => {
      const c = __c, r = G.pipeline.renderer; G.tempo.definirVelocidade(1); G.tempo.pularPara({ estacao: 1, diaDaEstacao: 14, hora: 15 }); G.clima.forcar('limpo', 0);
      por(p.x, p.z); await c.passar(5000, 50); por(p.x, p.z); await c.passar(2000, 1000 / 60);
      const med = async (inval) => { c.conta = {}; for (let k = 0; k < 10; k++) { if (inval) G.invalidarSombra('teste'); c.quadro(1000 / 60); } const t = c.conta; c.conta = null; for (const e of Object.values(t)) for (let i = 0; i < 3; i++) e[i] /= 10; return t; };
      return { parado: await med(false), sombraToda: await med(true), progs: r.info.programs.length, geo: r.info.memory.geometries };
    }, lug[cena]);
    if (foto === '1') { await j.ev(async () => { __c.nulo = false; for (let k = 0; k < 2; k++) { G.invalidarSombra('foto'); __c.quadro(1000 / 60); } }); await j.page.screenshot({ path: `${fotos}/${sem}_${cena}_${v}.png` }); await j.ev(() => { __c.nulo = true; }); }
  }
  R[v].erros = j.erros.slice(0, 4); await j.fechar();
}
const soma = (c) => Object.values(c).reduce((s, e) => s.map((x, i) => x + e[i]), [0, 0, 0]).map(Math.round);
console.log('semente', sem, JSON.stringify(lug), R.atual.erros, R[lote].erros);
for (const cena of ['mata', 'monte', 'agua']) for (const q of ['parado', 'sombraToda']) { const a = R.atual[cena], b = R[lote][cena];
  console.log(`${cena} ${q}: chamadas/tri/inst ${soma(a[q])} -> ${soma(b[q])} progs ${a.progs}->${b.progs}`);
  if (q === 'sombraToda') { const L = []; for (const k of new Set([...Object.keys(a[q]), ...Object.keys(b[q])])) { const x = a[q][k] ?? [0, 0, 0], y = b[q][k] ?? [0, 0, 0]; if (x[0] !== y[0] || Math.abs(x[1] - y[1]) > 300) L.push([Math.abs(x[1] - y[1]), `   ${k}: ${x} -> ${y}`]); } console.log(L.sort((m, n) => n[0] - m[0]).slice(0, 10).map((l) => l[1]).join('\n')); } }
process.exit(0);
