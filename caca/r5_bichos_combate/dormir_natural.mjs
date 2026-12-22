// Dormindo (toque nela), sem marcar nada: node dormir.mjs carnivoro|herbivoro|fogo [semente]. Esperado: o golpe ou a queimadura a acorda.
import { jogo } from '../r2_fauna/apoio.mjs';
const modo = process.argv[2] ?? 'carnivoro';
const j = await jogo({ semente: Number(process.argv[3] ?? 7) }); await j.passar(500);
const r = await j.ev(async (modo) => {
  const process_forcar = false; const g = __GALAPAGO__, c = __caca, out = [];
  const reg = () => JSON.parse(g.registro()); const ev = []; const d = g.corpo.drenarEventos.bind(g.corpo); g.corpo.drenarEventos = () => { const e = d(); ev.push(...e); return e; };
  if (modo === 'carnivoro' && process_forcar) F.clic('motivoTeste'); // FOME
  F.clic('baixarFomeSono'); for (let k = 0; k < 20; k++) c.quadro(33);
  window.__tela = () => { const v = g.rig.focus.clone(); v.set(F.pos().x, g.world.wolf.root.position.y + 0.2, F.pos().z).project(g.rig.camera); return [(v.x + 1) / 2 * innerWidth, (1 - v.y) / 2 * innerHeight]; };
  window.__L = { ev, reg }; return { hora: g.tempo.estado().hora, tela: __tela(), s: Object.keys(reg().sobrevivencia ?? {}).join() };
}, modo); console.log(r);
await j.toque('touchStart', [[...r.tela, 1]]); await j.passar(60); await j.toque('touchEnd', []); await j.passar(1000);
console.log(await j.ev((modo) => { const g = __GALAPAGO__, s = __L.reg().sobrevivencia; if (modo !== 'fogo') F.clic(modo === 'herbivoro' ? 'chamarHerbivoro' : 'chamarCarnivoro'); else { const p = F.pos(); let n = 0; for (let x = -2; x <= 2; x++) for (let y = -2; y <= 2; y++) n += g.fogo.acender({ x: Math.floor(p.x - g.fogo.origem[0]) + x, y: Math.floor(p.z - g.fogo.origem[1]) + y }, undefined, g.agua) ? 1 : 0; return { dormindo: s.dormindo, acesas: n }; } return { dormindo: s.dormindo }; }, modo));
let ant = '', p0 = await j.ev(() => F.pos());
for (let k = 0; k < 200; k++) {
  await j.passar(200, 33);
  const q = await j.ev(() => { const s = __L.reg(), c = F.c; const v = s.sobrevivencia, h = s.perigo?.cacadores; const g = __GALAPAGO__, p = F.pos(); return { d: v.dormindo, vida: v.vida, qm: v.queimaduraS, golpes: __L.ev.filter((e) => e === 'levou:golpe').length, q: g.fogo.estado({ x: Math.floor(p.x - g.fogo.origem[0]), y: Math.floor(p.z - g.fogo.origem[1]) }), est: [h?.carnivoro?.estado, h?.herbivoro?.estado].join('/'), p, morta: v.morta }; });
  const s = `dormindo ${q.d} golpes ${q.golpes} vida ${(+q.vida).toFixed(2)} ${modo === 'fogo' ? q.q + ' queimaduraS ' + q.qm : q.est}`; const ch = `${q.d}${q.golpes}${(+q.vida).toFixed(1)}${q.q}`; if (ch !== ant) console.log((k * 0.2).toFixed(1) + ' s', s, 'andou', Math.hypot(q.p.x - p0.x, q.p.z - p0.z).toFixed(2)); ant = ch; if (q.vida <= 0) break;
}
console.log(j.erros); await j.fechar(); process.exit(0);
