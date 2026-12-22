// uso: node a.mjs <passeio|volta|carga|hesita> semente [ms do quadro]
import { abrir } from '../r3_combate/base.mjs';
const [modo, sem = '101', dt = '16.667'] = process.argv.slice(2); const DT = +dt;
const j = await abrir({ semente: +sem, largura: 412, altura: 700, pref: { 'galapago-sobrevivencia': modo === 'volta' || modo === 'passeio0' ? '0' : '1' } });
await j.passar(600);
await j.ev(() => { window.am = async (n, dt) => { const g = __GALAPAGO__, c = g.corpo, w = g.world.wolf, o = []; const X = () => [g.origem.x + c.pos.x / 32, g.origem.y + c.pos.y / 32];
  for (let k = 0; k < n; k++) { const [x, y] = X(), ry = w.root.rotation.y; __caca.quadro(dt); const [a, b] = X(); const vx = a - x, vy = b - y, v = Math.hypot(vx, vy), r1 = w.root.rotation.y; let d = r1 - ry; d = Math.atan2(Math.sin(d), Math.cos(d)) * 57.3;
    const r = r1 - Math.PI, cs = v > 1e-4 ? (-vx * Math.sin(r) - vy * Math.cos(r)) / v : 1;
    o.push({ v: v / dt * 1000, d: Math.abs(d), ang: Math.round(Math.acos(Math.max(-1, Math.min(1, cs))) * 57.3), est: c._cargaAtiva ? 'carga' : c._pausaT > 0 ? 'pausa' : c.hesitarS > 0 && c.emRota() ? 'hesita' : c.emRota() ? 'rota' : c.emInercia() ? 'inercia' : c.emAutonomia() ? c.autonomia : '?', clipe: w.faseMarcha().clipe, ar: c.noAr(), chao: c._fatorTerreno(), fase: c.fatorVelocidade });
    if (k % 8 === 0) await new Promise((r) => setTimeout(r)); } return o; }; });
const am = (n, d = DT) => j.ev(([n, d]) => am(n, d), [n, d]);
const risco = async (dx, dy, n = 14, solta = true, x0 = 206, y0 = 380) => { const L = []; await j.toque('touchStart', [[x0, y0, 1]]); for (let k = 1; k <= n; k++) { await j.toque('touchMove', [[x0 + dx * k, y0 + dy * k, 1]]); L.push(...await am(1)); } if (solta) await j.toque('touchEnd', []); return L; };
const mx = (a, f) => +a.reduce((m, x) => Math.max(m, f(x)), 0).toFixed(2);
const por = (a) => { const o = {}; for (const x of a) { const e = (o[x.est] ??= { quadros: 0, clipes: {}, vmax: 0, giroMax: 0, viradas: 0 }); e.quadros++; if (x.v < 1e-3) e.clipes[x.clipe] = (e.clipes[x.clipe] ?? 0) + 1; e.vmax = +Math.max(e.vmax, x.v).toFixed(2); e.giroMax = +Math.max(e.giroMax, x.d).toFixed(1); if (x.d > 720 * DT / 1000 + 0.6) e.viradas++; } return JSON.stringify(o); };
if (modo.startsWith('passeio')) {
  let a = await risco(8, -10); a.push(...await am(Math.round(9000 / DT))); console.log('traço por toque e fim:', por(a.filter((x) => x.est !== 'vagar' && x.est !== 'parado')));
  a = await am(Math.round(40000 / DT)); console.log('40 s sem tocar:', por(a)); const vg = a.filter((x) => x.est === 'vagar'); console.log('fase', vg[0]?.fase);
  if (modo === 'passeio0') { await j.fechar(); process.exit(0); }
  const b = await risco(2, -2, 6); b.push(...await am(90)); const r = b.filter((x) => x.est === 'rota' && !x.ar); console.log('traço curto por toque: vmax', mx(r, (x) => x.v), 'clipes', [...new Set(r.map((x) => x.clipe))]);
  for (const id of ['testeSapoLama', 'testeNadaRio', 'testeNadaLago']) { await j.ev((id) => T.clicar(id), id); for (let k = 0; k < 6; k++) { await am(20); await new Promise((r) => setTimeout(r, 200)); } const a = (await am(1500)).filter((x) => x.est === 'vagar' && x.v > 0.01); const f = a.filter((x) => x.chao < 0.8); console.log(id, 'vagando', a.length, 'quadros; com chão que freia', f.length, 'fator min', f.length ? Math.min(...f.map((x) => x.chao)).toFixed(2) : '-', 'velocidade mediana nele', f.length ? f.map((x) => x.v).sort((a, b) => a - b)[f.length >> 1].toFixed(2) : '-'); }
}
if (modo === 'volta') for (const [n, dx, dy] of [['para trás', 0, 16], ['90 graus', 16, 0], ['45 graus', 11, -11]]) {
  await am(300); await risco(0, -16); await am(50); let a = await risco(dx, dy); a.push(...await am(50));
  console.log(n, 'maior ângulo', mx(a, (x) => x.ang), '; >90:', a.filter((x) => x.ang > 90).length, 'quadros,', a.filter((x) => x.ang > 90).reduce((s, x) => s + x.v * DT / 1000, 0).toFixed(2), 'm; ', a.slice(0, 16).map((x) => `${x.ang}@${x.v.toFixed(1)}`).join(' '));
  if (n === 'para trás') { // controle: teclado W -> S
    await am(300); const kb = j.page.keyboard; await kb.down('KeyW'); await am(60); await kb.up('KeyW'); await kb.down('KeyS'); a = await am(50); await kb.up('KeyS'); console.log('CONTROLE teclado W->S: maior ângulo', mx(a, (x) => x.ang), '>90:', a.filter((x) => x.ang > 90).length); }
}
if (modo === 'carga') {
  await j.ev(() => T.clicar('reporNecessidades')); await j.ev(() => T.clicar('chamarHerbivoro')); await am(20);
  for (let i = 0; i < 6 && !(await j.ev(() => __GALAPAGO__.corpo.marcaId)); i++) { console.log('toque no bicho', await j.tocarBicho(2) ?? await j.tocarBicho(1)); await am(30); }
  console.log('marca', await j.ev(() => __GALAPAGO__.corpo.marcaId)); await j.eventos();
  let a = await risco(-10, 12, 14); await am(25); console.log('marca após traço', await j.ev(() => __GALAPAGO__.corpo.marcaId)); await j.toque('touchStart', [[25, 640, 2]]); a = await am(4); await j.toque('touchEnd', []); a.push(...await am(110));
  console.log('por estado:', por(a)); console.log((await j.eventos()).map((x) => x[1]).join(' '));
}
if (modo === 'hesita') { for (const alvo of ['BAIXA', 'ALTA']) { await j.ev((alvo) => { const b = document.getElementById('afinidadeTeste'); for (let i = 0; i < 5 && !b.textContent.includes(alvo); i++) b.click(); }, alvo); await am(240); const a = await risco(4, -14, 16); a.push(...await am(90)); console.log(alvo, por(a)); await am(400); } }
if (j.erros.length) console.log(j.erros.slice(0, 2)); await j.fechar(); process.exit(0);
