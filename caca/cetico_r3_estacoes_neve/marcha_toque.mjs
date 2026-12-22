// Cetico 1 e 4: semente 7, traço e duplo toque REAIS (CDP). Mede o boneco DESENHADO (wolf.root.position), não só a regra.
import { inverno } from '../r3_estacoes_neve/base.mjs';
const j = await inverno({ semente: +(process.argv[2] ?? 7), largura: 360, altura: 640, pref: { 'galapago-sobrevivencia': '0' } });
await j.ev(() => { window.PX = 32; G.tempo.pularPara({ estacao: 3, diaDaEstacao: 14, hora: 7 }); G.corpo._autonomia = () => {}; const p = G.pipeline; p.render = (s, c) => { c.updateMatrixWorld(); };
  // tela de um ponto de mundo
  window.tela = (x, z) => { const v = G.rig.focus.clone(); v.set(x, G.world.wolf.root.position.y, z).project(G.rig.camera); return [(v.x + 1) / 2 * innerWidth, (1 - v.y) / 2 * innerHeight]; }; });
const nevar = (alvo) => j.ev(async (alvo) => {
  const g = G; const c = corredor(9); por(c.x, c.z);
  if (alvo > 0) { g.clima.forcar('chuva', -5); g.tempo.definirVelocidade(40); for (let k = 0; k < 90; k++) { await __caca.passar(400, 50); if (g.superficie.amostrar(c.x1, c.z1).neve > alvo) break; } }
  g.clima.forcar('nublado', -5); g.tempo.definirVelocidade(1);
}, alvo);
const preparar = (alvo, L) => j.ev(async ([alvo, L]) => {
  const c = corredor(L, (x, z) => { const a = G.superficie.amostrar(x, z); return a.pegada < .02 && a.neve >= alvo - .05; });
  if (!c) return null; por(c.x, c.z); await __caca.passar(1500, 1000 / 60); return c;
}, [alvo, L]);
const andar = async (alvo) => {
  const c = await preparar(alvo, 9); if (!c) return { alvo, falhou: 'corredor' };
  // arrasta de verdade até a ponta do traço chegar ao fim do corredor
  let p = [180, 320]; await j.toque('touchStart', [[...p, 1]]);
  const reg = []; const grava = () => j.ev(() => { window.R ??= []; const w = G.world.wolf.root.position, a = G.superficie.amostrar(w.x, w.z), f = G.corpo._fatorTerreno(); __caca.quadro(1000 / 60); R.push([w.x, w.z, f, G.corpo.emRota(), a.neve]); });
  for (let k = 0; k < 60; k++) {
    const d = await j.ev((c) => { const g = G, t = g.corpo.traco.length ? g.corpo.traco.at(-1) : g.corpo.pos; const A = tela(g.origem.x + t.x / PX, g.origem.y + t.y / PX), B = tela(c.x1, c.z1); return [B[0] - A[0], B[1] - A[1], Math.hypot(g.origem.x + t.x / PX - c.x1, g.origem.y + t.y / PX - c.z1)]; }, c);
    if (d[2] < .6) break; const l = Math.hypot(d[0], d[1]) || 1, m = Math.min(16, l); p = [p[0] + d[0] / l * m, p[1] + d[1] / l * m];
    await j.toque('touchMove', [[...p, 1]]); await grava();
  }
  await j.toque('touchEnd', []);
  return j.ev(async (alvo) => {
    for (let k = 0; k < 360 && G.corpo.emRota(); k++) { const w = G.world.wolf.root.position, a = G.superficie.amostrar(w.x, w.z), f = G.corpo._fatorTerreno(); __caca.quadro(1000 / 60); R.push([w.x, w.z, f, G.corpo.emRota(), a.neve]); if (k % 20 === 0) await new Promise((r) => setTimeout(r)); }
    const Q = R.filter((r) => r[3]).slice(70); window.R = []; let trocas = 0, saltos = 0; const v = [], corridas = []; let run = 1;
    for (let i = 1; i < Q.length; i++) { v.push(Math.hypot(Q[i][0] - Q[i - 1][0], Q[i][1] - Q[i - 1][1]) * 60); if (Q[i][2] !== Q[i - 1][2]) { trocas++; corridas.push(`${Q[i - 1][2].toFixed(2)}x${run}`); run = 1; } else run++; }
    for (let i = 1; i < v.length; i++) if (Math.abs(v[i] - v[i - 1]) > .6) saltos++;
    const s = [...v].sort((a, b) => a - b);
    return { alvo, quadros: Q.length, trocas, porSeg: +(trocas / Q.length * 60).toFixed(1), saltosDoBonecoDesenhado: saltos, v05: +s[Math.floor(s.length * .05)]?.toFixed(2), med: +(v.reduce((a, b) => a + b, 0) / v.length).toFixed(2), v95: +s[Math.floor(s.length * .95)]?.toFixed(2), corridas: corridas.slice(0, 16).join(' ') };
  }, alvo);
};
const bote = async (nome) => { // duplo toque real 3 u à frente
  const c = await preparar(.5, 7); if (!c) return { nome, falhou: 1 };
  await j.ev(() => { window.ANTES = G.superficie.pegada.slice(); window.pa = (x, z) => { const s = G.superficie, i = Math.floor((x - G.origem.x) * 2), k = Math.floor((z - G.origem.y) * 2) * s.larguraTex + i; return s.pegada[k] - ANTES[k]; }; });
  const t = await j.ev((c) => { G.corpo.olhar = { x: (c.x1 - c.x) / 7, y: (c.z1 - c.z) / 7 }; return tela(c.x + (c.x1 - c.x) * 4.5 / 7, c.z + (c.z1 - c.z) * 4.5 / 7); }, c);
  for (let k = 0; k < 2; k++) { await j.toque('touchStart', [[...t, 1]]); await j.passar(50); await j.toque('touchEnd', []); await j.passar(50); }
  return j.ev((nome) => { const ar = []; const P0 = []; for (let k = 0; k < 90; k++) { __caca.quadro(1000 / 60); const x = G.origem.x + G.corpo.pos.x / PX, z = G.origem.y + G.corpo.pos.y / PX; if (G.corpo.noAr()) ar.push([x, z, G.corpo.z / PX]); else if (ar.length) break; }
    const alto = ar.filter((a) => a[2] > .3); return { nome, quadrosNoAr: ar.length, alturaMax: +Math.max(...ar.map((a) => a[2])).toFixed(2), pontosAcimaDe30cm: alto.length, pegadaMin: +Math.min(...alto.map((a) => pa(a[0], a[1]))).toFixed(2), pegadaMax: +Math.max(...alto.map((a) => pa(a[0], a[1]))).toFixed(2), controleAoLado1u: +Math.max(...alto.map((a) => { const n = ar.at(-1), m = ar[0], l = Math.hypot(n[0] - m[0], n[1] - m[1]); return pa(a[0] - (n[1] - m[1]) / l * 1.2, a[1] + (n[0] - m[0]) / l * 1.2); })).toFixed(2) }; }, nome);
};
const L = []; for (const a of (process.argv[3] ?? "0,.55,.97").split(",").map(Number)) { await nevar(a); L.push(await andar(a)); console.log(JSON.stringify(L.at(-1))); }
console.log('bote', JSON.stringify(await bote('neve cheia'))); console.log(j.erros.slice(0, 2)); await j.fechar(); process.exit(0);
