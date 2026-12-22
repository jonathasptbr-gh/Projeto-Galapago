// node sono.mjs <semente> <dorme|acordada> [traco] : o caçador nasce sozinho (sem botão nem MOTIVO); ela é posta a 7 m do lugar dele, deita por toque (ou fica em pé).
// ESPERADO: o golpe a acorda. Controle: em pé e parada, quanto a vida cai. 'traco': riscar um caminho depois do 1º golpe a tira dali?
import { jogo } from '../r2_fauna/apoio.mjs';
const [, , sem = '3', modo = 'dorme', traco] = process.argv;
const j = await jogo({ semente: +sem }); await j.passar(500);
await j.ev(() => { const g = __GALAPAGO__; window.EV = []; const d = g.corpo.drenarEventos.bind(g.corpo); g.corpo.drenarEventos = () => { const e = d(); EV.push(...e); return e; };
  window.S = () => { const r = JSON.parse(g.registro()), v = r.sobrevivencia, k = r.perigo.cacadores.carnivoro, h = r.perigo.cacadores.herbivoro; return { dorm: v.dormindo, vida: +v.vida.toFixed(2), golpes: EV.filter((e) => e === 'levou:golpe').length, c: k && [k.estado, k.motivo, +(+k.fome).toFixed(2)].join(), h: h && h.estado, p: F.pos() }; };
  window.TELA = () => { const v = g.rig.focus.clone(); v.set(F.pos().x, g.world.wolf.root.position.y + 0.2, F.pos().z).project(g.rig.camera); return [(v.x + 1) / 2 * innerWidth, (1 - v.y) / 2 * innerHeight]; }; });
let esp = null; for (let k = 0; k < 90 && !esp; k++) { await j.passar(1000, 50); esp = await j.ev(() => JSON.parse(__GALAPAGO__.registro()).perigo.cacadores.carnivoro ? "carnivoro" : null); }
console.log('nasceu sozinho', esp, await j.ev(() => S()));
await j.ev((e) => { const g = __GALAPAGO__, q = JSON.parse(g.registro()).perigo.cacadores[e].lugar, L = { x: q[0], z: q[1] }; F.clic('baixarFomeSono'); let m = null; const p = F.pos();
  for (let a = 0; a < 32; a++) { const x = L.x + Math.cos(a / 32 * 6.283) * 7, z = L.z + Math.sin(a / 32 * 6.283) * 7; const c = { x: Math.floor(x - g.origem.x), y: Math.floor(z - g.origem.y) }; if (!g.mundo.andavel(c, 'superficie') || g.profundidadeAgua(x, z) > 0.02) continue; const d = Math.hypot(x - p.x, z - p.z); if (!m || d < m.d) m = { x, z, d }; } F.ir(m.x, m.z); }, esp);
await j.passar(700, 33);
if (modo === 'dorme') for (let n = 0; n < 6 && !(await j.ev(() => S().dorm)); n++) { await j.passar(700, 33); const t = await j.ev(() => TELA()); await j.toque('touchStart', [[...t, 1]]); await j.passar(60); await j.toque('touchEnd', []); await j.passar(600, 33); console.log('toque nela', n, t.map(Math.round), (await j.ev(() => S())).dorm); }
await j.passar(1000, 33);
let ant = '', p0 = null, feito = false;
for (let k = 0; k < 200; k++) { const q = await j.ev(() => S()); p0 ??= q.p; const c = [q.dorm, q.golpes, q.vida.toFixed(1)].join();
  if (c !== ant) console.log((k * .3).toFixed(1) + ' s', JSON.stringify({ ...q, p: undefined }), 'andou', Math.hypot(q.p.x - p0.x, q.p.z - p0.z).toFixed(1)); ant = c; if (q.vida <= 0) break;
  if (traco && q.golpes >= 1 && !feito) { feito = true; const t = await j.ev(() => TELA()); await j.toque('touchStart', [[...t, 1]]); for (let i = 1; i <= 8; i++) { await j.toque('touchMove', [[t[0] + i * 10, t[1] + i * 6, 1]]); await j.passar(33); } await j.toque('touchEnd', []); console.log('  traço riscado'); }
  await j.passar(300, 33); }
console.log(await j.ev(() => S()), j.erros); await j.fechar(); process.exit(0);
