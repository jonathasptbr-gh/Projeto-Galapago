// Fogo JÁ APAGADO: CPU (tempo de thread, não de relógio: a máquina é dividida) do refresco da flora, que segue 3 vezes por segundo enquanto a marca existir.
// uso: node custo_cpu.mjs <tiros>
import { abrir } from '../relevo_fogo/servir.mjs';
const N = +(process.argv[2] ?? 5);
const j = await abrir({ semente: 42 });
await j.ev(() => {
  const g = window.__GALAPAGO__; g.tempo.pularPara({ estacao: 1, diaDaEstacao: 10, hora: 12 }); g.clima.forcar('limpo');
  window.sem = false; window.chamadas = 0; let armado = false;
  const tr = g.scene.traverse, P = Object.getPrototypeOf(g.fogo), at = P.ativos;
  g.scene.traverse = function (f) { const fogo = armado; armado = false; if (fogo) window.chamadas++; if (fogo && window.sem) return; return tr.call(this, f); };
  P.ativos = function () { armado = true; return at.call(this); };
  const q0 = window.__caca.quadro; window.__caca.quadro = (dt) => { q0(dt); armado = false; };
});
await j.por(170, -90); await j.jogar(1500, 50);
const cdp = await j.ctx.newCDPSession(j.page);
await cdp.send('Performance.setTimeDomain', { timeDomain: 'threadTicks' }).catch((e) => console.log('dominio', e.message));
await cdp.send('Performance.enable');
const cpu = async () => (await cdp.send('Performance.getMetrics')).metrics.find((m) => m.name === 'ThreadTime').value * 1000;
const medir = async (sem, ms = 1000) => { await j.ev((s) => { window.sem = s; window.chamadas = 0; }, sem); const a = await cpu(); await j.passar(ms, 1000 / 60); const b = await cpu(); return { ms: b - a, n: await j.ev(() => window.chamadas) }; };
const n = await j.ev((N) => { const g = window.__GALAPAGO__, f = g.fogo, l = g.corpo.pos; let n = 0; const cs = []; for (let z = 4; z < 76; z += 6) for (let x = 4; x < 76; x += 6) cs.push({ x, y: z }); cs.sort((a, b) => Math.hypot(a.x - l.x / 32, a.y - l.y / 32) - Math.hypot(b.x - l.x / 32, b.y - l.y / 32)); for (const c of cs) { if (n >= N) break; if (f.calor[f.indice(c)] === 0 && f.acender(c)) n++; } return n; }, N);
await j.passar(40000, 250);
const com = [], sem = [];
await medir(false, 500);
for (let k = 0; k < 6; k++) { const a = await medir(false), b = await medir(true); com.push(a.ms); sem.push(b.ms); if (!k) console.log('refrescos por segundo', a.n, b.n); }
const med = (l) => [...l].sort((a, b) => a - b)[l.length >> 1];
console.log(await j.ev((n) => { const f = window.__GALAPAGO__.fogo; return { tiros: n, queimando: f.queimando(), marcadas: f.nAtivos }; }, n));
console.log(`CPU por segundo de jogo: com ${med(com).toFixed(0)} ms, sem ${med(sem).toFixed(0)} ms; por refresco ${((med(com) - med(sem)) / 3).toFixed(1)} ms (cada um num quadro só); quadro comum ${(med(sem) / 60).toFixed(1)} ms`);
console.log(com.map((v) => v | 0), sem.map((v) => v | 0), j.erros); await j.fechar(); process.exit(0);
