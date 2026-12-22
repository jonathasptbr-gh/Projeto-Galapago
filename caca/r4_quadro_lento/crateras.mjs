// CPU de abrir a cratera e do quadro comum conforme o número de selos cresce.
import { abrir } from './apoio.mjs';
import { achar, cpu, quadros, resumo } from './cpu.mjs';
const j = await abrir({ semente: Number(process.argv[2] ?? 42) }); const pid = achar();
const N = Number(process.argv[3] ?? 200), LOTE = Number(process.argv[4] ?? 40);
await j.ev(() => { const g = window.__GALAPAGO__; g.clima.forcar('ensolarado'); g.tempo.pularPara({ estacao: 1, hora: 11 }); console.log = () => {}; g.pipeline.render = () => {}; });
await quadros(j, pid, 150);
resumo('normal', await quadros(j, pid, 150), 3);
let tot = 0;
while (tot < N) {
  const t = [], dep = [];
  for (let k = 0; k < LOTE; k++) {
    await j.ev((k) => { const g = window.__GALAPAGO__; const a = k * 2.4; g.corpo.olhar = { x: Math.cos(a), y: Math.sin(a) }; const p = g.corpo.pos; g.corpo.pos = { x: p.x + 32 * 5 * Math.cos(a + 1), y: p.y + 32 * 5 * Math.sin(a + 1) }; }, k + tot);
    const n0 = await j.ev(() => window.__GALAPAGO__.edicoesRelevo.length);
    const a = cpu(pid); await j.ev((k) => window.__GALAPAGO__.editarRelevo(k % 3 === 2 ? 'aterro' : 'cratera'), k); const b = cpu(pid);
    const n1 = await j.ev(() => window.__GALAPAGO__.edicoesRelevo.length); if (n1 > n0) t.push(b - a);
    dep.push(...await quadros(j, pid, 12, 33)); await new Promise((r) => setTimeout(r, 30));
  }
  tot += LOTE; t.sort((a, b) => a - b);
  console.log(`selos=${await j.ev(() => window.__GALAPAGO__.edicoesRelevo.length)} editarRelevo CPU med=${t[t.length >> 1].toFixed(1)} max=${t.at(-1).toFixed(1)}`);
  resumo('  12 quadros após cada selo', dep, 5);
  resumo('  parada', await quadros(j, pid, 100), 2);
}
console.log(j.erros.slice(0, 3)); await j.fechar(); process.exit(0);
