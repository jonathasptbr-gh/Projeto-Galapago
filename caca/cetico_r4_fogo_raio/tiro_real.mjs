// r4-1 cético: caçador marcado e TIRO por TOQUE REAL (SOBREVIVÊNCIA + FOGO). Depois nenhum toque. Ela entra andando (vagar) numa célula que já ardia?
import { abrir } from '../relevo_fogo/servir.mjs';
const j = await abrir({ semente: +(process.argv[2] ?? 11), largura: 300, altura: 400, pref: { 'galapago-sobrevivencia': '1', 'galapago-hab-fogo': '1' } });
await j.ev(() => {
  const g = window.G = window.__GALAPAGO__; g.tempo.pularPara({ estacao: 1, diaDaEstacao: 10, hora: 10 }); g.clima.forcar('limpo');
  window.V = () => { const s = JSON.parse(g.registro()).sobrevivencia; return [+s.vida.toFixed(3), +(+s.queimaduraS || 0).toFixed(1)]; };
  window.L = { imp: [], ent: [] }; window.t = 0; const d = g.corpo.drenarImpactos.bind(g.corpo);
  g.corpo.drenarImpactos = () => { const r = d(); for (const p of r) L.imp.push({ t: +t.toFixed(1), dist: +(Math.hypot(p.x - g.corpo.pos.x, p.y - g.corpo.pos.y) / 32).toFixed(1) }); return r; };
  let ant = null; const q0 = __caca.quadro;
  __caca.quadro = (dt) => { const c = g.mundo.celulaDe(g.corpo.pos), k = c.x + ',' + c.y, ardia = g.fogo.estado(c) === 'queimando'; const p0 = { ...g.corpo.pos }; q0(dt); t += dt / 1000; const c2 = g.mundo.celulaDe(g.corpo.pos), k2 = c2.x + ',' + c2.y, f = g.fogo.estado(c2) === 'queimando';
    if (f && !ant) L.ent.push({ t: +t.toFixed(1), modo: k2 !== k ? 'andou para dentro' : 'o fogo chegou nela', autonomia: g.corpo.autonomia, emRota: g.corpo.emRota(), passo_cm: +(Math.hypot(g.corpo.pos.x - p0.x, g.corpo.pos.y - p0.y) / .32).toFixed(1), vida: V() });
    if (f) L.dentro = (L.dentro ?? 0) + dt / 1000; ant = f; };
});
const toque = async (x, y) => { await j.toque('touchStart', [[x, y, 1]]); await j.passar(60); await j.toque('touchEnd', []); };
const alvo = () => j.ev(() => { const a = G.alvos.find((x) => x.id === 'reativo:1'); if (!a || !a.travavel) return null; const v = G.rig.focus.clone(); v.set(G.origem.x + a.pos.x / 32, G.world.wolf.root.position.y, G.origem.y + a.pos.y / 32).project(G.rig.camera); return [(v.x + 1) / 2 * innerWidth, (1 - v.y) / 2 * innerHeight]; });
const T0 = Date.now(); let n = 0, ruins = 0;
for (let k = 0; k < 6 && Date.now() - T0 < 105e3; k++) {
  const ok = await j.ev((k) => { const m = G.mundo, f = G.fogo; for (const i of f.ativos()) if (f.calor[i] > 0) f.apagar(i); const l = []; for (let z = 26; z < 54; z += 2) for (let x = 26; x < 54; x += 2) { let n = 0; for (let b = -4; b <= 4; b++) for (let a = -4; a <= 4; a++) { const c = { x: x + a, y: z + b }; if (m.andavel(c, 'superficie') && f.umidadeBase[f.indice(c)] < .5 && f.queimado[f.indice(c)] <= 0) n++; } if (n > 74) l.push([x, z]); } if (!l.length) return 0; const p = l[Math.floor((k * .37 % 1) * l.length)]; G.corpo.pos = { x: p[0] * 32 + 16, y: p[1] * 32 + 16 }; L.imp = []; L.ent = []; L.dentro = 0; return l.length; }, k);
  if (!ok) { console.log('sem lugar'); break; }
  await j.passar(400); await j.ev(() => document.getElementById('chamarCarnivoro').click()); await j.passar(300);
  let marcou = false; for (let i = 0; i < 12 && !marcou; i++) { const a = await alvo(); if (a) await toque(...a); await j.passar(350); marcou = await j.ev(() => !!G.corpo.marcaId); }
  let fogo = 0; for (let i = 0; i < 3 && marcou && !fogo; i++) { await toque(20, 380); await j.passar(2000); fogo = await j.ev(() => G.fogo.queimando()); }
  const v0 = await j.ev(() => { L.ent = []; L.dentro = 0; return V(); }); const t0 = await j.ev(() => t);
  await j.jogar(24000, 50);
  const r = await j.ev(() => ({ L, v: V() })); if (fogo) n++; const e = r.L.ent.filter((x) => x.modo[0] === 'a' && !x.emRota); if (fogo && e.length) ruins++;
  console.log(JSON.stringify({ k, marcou, fogo, impactos: r.L.imp, entradas: r.L.ent.slice(0, 4), segundosNoFogo: +(+r.L.dentro).toFixed(1), vida: [v0[0], r.v[0]], t0: +t0.toFixed(1) }));
}
console.log(`entrou andando sozinha em ${ruins} de ${n} tiros de toque real (ESPERADO 0)`, j.erros.slice(0, 2)); await j.fechar(); process.exit(0);
