// Depois de o fogo APAGAR: quanto custa, na cena real, o refresco da flora (3 por segundo) enquanto a marca existir.
import { abrir } from '../relevo_fogo/servir.mjs';
const j = await abrir({ semente: 42 });
await j.ev(() => {
  const g = window.__GALAPAGO__; g.tempo.pularPara({ estacao: 1, diaDaEstacao: 10, hora: 12 }); g.clima.forcar('limpo');
  const real = () => new Event('x').timeStamp;
  window.ts = []; let t0 = 0; window.ref = () => { const m = []; for (let k = 0; k < 15; k++) { const a = real(); let s = 0; for (let i = 0; i < 2e6; i++) s += Math.sqrt(i); m.push(real() - a + s * 0); } m.sort((a, b) => a - b); return m.map((v) => +v.toFixed(1)).filter((_, i) => i % 7 === 0); };
  const tr = g.scene.traverse; let armado = false;
  g.scene.traverse = function (f) { if (armado) t0 = real(); armado = false; return tr.call(this, f); };
  const P = Object.getPrototypeOf(g.fogo);
  const at = P.ativos; P.ativos = function () { armado = true; return at.call(this); };
  const d = Object.getOwnPropertyDescriptor(P, 'nAtivos');
  Object.defineProperty(P, 'nAtivos', { configurable: true, get() { if (t0) { window.ts.push(real() - t0); t0 = 0; } armado = false; return d.get.call(this); } });
});
await j.por(170, -90); await j.jogar(2500);
let feitos = 0;
for (const N of [+(process.argv[2] ?? 5)]) {
  const n = await j.ev((N) => { const g = window.__GALAPAGO__, f = g.fogo; let n = 0; const l = g.corpo.pos; const cs = []; for (let z = 4; z < 76; z += 6) for (let x = 4; x < 76; x += 6) cs.push({ x, y: z }); cs.sort((a, b) => Math.hypot(a.x - l.x / 32, a.y - l.y / 32) - Math.hypot(b.x - l.x / 32, b.y - l.y / 32)); for (const c of cs) { if (n >= N) break; const i = f.indice(c); if (f.queimado[i] === 0 && f.calor[i] === 0 && f.acender(c)) n++; } return n; }, N - feitos); feitos += n;
  await j.jogar(32000, 250);
  await j.ev(() => { window.ts.length = 0; });
  await j.jogar(7000, 50);
  console.log(await j.ev((k) => { const s = [...window.ts].sort((a, b) => a - b); const f = window.__GALAPAGO__.fogo; return { tirosDados: k, queimando: f.queimando(), celulasMarcadas: f.nAtivos, refrescosEm10s: s.length, minMs: +s[0].toFixed(2), p10: +s[Math.floor(s.length * .1)].toFixed(2), refMs: window.ref(), medianaMs: +s[s.length >> 1].toFixed(2), p90: +s[Math.floor(s.length * .9)].toFixed(2) }; }, feitos));
}
console.log(j.erros); await j.fechar(); process.exit(0);
