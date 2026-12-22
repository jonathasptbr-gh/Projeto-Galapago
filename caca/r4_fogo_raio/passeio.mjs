// SOBREVIVÊNCIA ligada: ela atira fogo numa planta a ~4 m e fica parada, sem toque nenhum. Anda sozinha para dentro das chamas?
import { abrir } from '../relevo_fogo/servir.mjs';
const j = await abrir({ semente: +(process.argv[2] ?? 42), pref: { 'galapago-sobrevivencia': '1' } });
await j.ev(() => {
  const g = window.__GALAPAGO__; g.tempo.pularPara({ estacao: 1, diaDaEstacao: 10, hora: 10 }); g.clima.forcar('limpo');
  const q0 = window.__caca.quadro; window.pisou = false; window.__caca.quadro = (dt) => { q0(dt); if (g.fogo.estado(g.mundo.celulaDe(g.corpo.pos)) === 'queimando') window.pisou = true; };
  window.S = () => { const s = JSON.parse(g.registro()).sobrevivencia; return { vida: s.vida, q: s.queimaduraS }; };
  window.plano = (R) => { const m = g.mundo, f = g.fogo, out = []; for (let z = 24; z < 56; z += 3) for (let x = 24; x < 56; x += 3) { let n = 0; for (let b = -R; b <= R; b++) for (let a = -R; a <= R; a++) { const c = { x: x + a, y: z + b }; if (m.andavel(c, 'superficie') && f.umidadeBase[f.indice(c)] < .5) n++; } if (n > .9 * (2 * R + 1) ** 2) out.push({ x: g.origem.x + x + .5, z: g.origem.y + z + .5 }); } return out; };
});
const l = await j.ev(() => window.plano(5)); console.log('lugares', l.length);
let caiu = 0, n = 0;
for (let k = 0; k < 8 && k < l.length; k++) {
  const p = l[Math.floor(k * l.length / 8)]; await j.ev(() => { const f = window.__GALAPAGO__.fogo; for (const i of f.ativos()) if (f.calor[i] > 0) f.apagar(i); });
  await j.por(p.x, p.z, 1, 0); await j.jogar(500, 100); // espera a queimadura anterior acabar
  const r = await j.ev((k) => { const g = window.__GALAPAGO__, c = g.corpo; const a = k * Math.PI / 4; const alvo = { x: c.pos.x + Math.cos(a) * 128, y: c.pos.y + Math.sin(a) * 128 }; c.olhar = { x: Math.cos(a), y: Math.sin(a) }; const v = window.S(); window.pisou = false; c.tiroComElemento = true; c.impactos.push(alvo); return { cmd: "impacto a 4 m", vida: v.vida, x: c.pos.x / 32, z: c.pos.y / 32 }; }, k);
  let max = 0, quando = null, andou = 0;
  for (let t = 0; t < 24; t += 3) { await j.jogar(3000, 100); const s = await j.ev((r) => { const g = window.__GALAPAGO__, c = g.corpo; const s = window.S(); return { fogo: window.pisou, vida: s.vida, d: Math.hypot(c.pos.x / 32 - r.x, c.pos.y / 32 - r.z), n: g.fogo.queimando() }; }, r); max = Math.max(max, s.n); andou = Math.max(andou, s.d); if (s.fogo && quando === null) quando = t + 3; r.fim = s.vida; }
  if (max > 0) n++; if (quando !== null) caiu++;
  console.log(JSON.stringify({ k, cmd: r.cmd, celulas: max, entrouNoFogoAos: quando, andouAte: +andou.toFixed(1), vida: [r.vida, r.fim] }));
}
console.log(`entrou sozinha no fogo em ${caiu} de ${n} (ESPERADO 0)`);
console.log(j.erros); await j.fechar(); process.exit(0);
