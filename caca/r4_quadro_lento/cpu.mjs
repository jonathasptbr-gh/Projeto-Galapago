// Tempo de CPU (não de parede) da thread principal da página por quadro: /proc/<pid>/schedstat.
// A máquina é dividida; a CPU gasta não depende de quem mais está rodando.
import { readdirSync, readFileSync } from 'node:fs';
export function achar() {
  const pai = new Map(), rend = [];
  for (const d of readdirSync('/proc')) if (/^\d+$/.test(d)) try {
    pai.set(+d, +readFileSync(`/proc/${d}/stat`, 'utf8').split(') ')[1].split(' ')[1]);
    const c = readFileSync(`/proc/${d}/cmdline`, 'utf8'); if (c.includes('--type=renderer')) rend.push(+d);
  } catch { /* saiu */ }
  const meu = rend.filter((p) => { for (let q = p; q > 1; q = pai.get(q) ?? 0) if (q === process.pid) return true; return false; });
  const uso = meu.map((p) => [p, +readFileSync(`/proc/${p}/schedstat`, 'utf8').split(' ')[0]]).sort((a, b) => b[1] - a[1]);
  return uso[0][0];
}
export const cpu = (pid) => +readFileSync(`/proc/${pid}/task/${pid}/schedstat`, 'utf8').split(' ')[0] / 1e6;
/** Roda n quadros, um evaluate por quadro; devolve [{cpu, fa, up, ...}]. */
export async function quadros(j, pid, n, dt = 1000 / 60, antes) {
  const r = [];
  for (let k = 0; k < n; k++) {
    if (antes) await antes(k);
    const a = cpu(pid);
    const q = await j.ev((dt) => { const m = window.__med; window.__caca.quadro(dt); return m.quadros.pop(); }, dt);
    r.push({ ...q, i: k, cpu: cpu(pid) - a });
  }
  return r;
}
export function resumo(rot, q, n = 5) {
  const o = q.map((x) => x.cpu).sort((a, b) => a - b), p = (f) => o[Math.min(o.length - 1, Math.floor(f * o.length))].toFixed(1);
  console.log(`${rot.padEnd(30)} CPU ms: med=${p(0.5)} p95=${p(0.95)} max=${p(1)}  KB/q=${(q.reduce((s, x) => s + x.up, 0) / q.length / 1024).toFixed(0)}`);
  for (const x of [...q].sort((a, b) => b.cpu - a.cpu).slice(0, n)) console.log(`   q${x.i} cpu=${x.cpu.toFixed(1)} parede=${x.ms.toFixed(1)} ${(x.up / 1024).toFixed(0)}KB prog=${x.prog} ${JSON.stringify(x.fa).replace(/"/g, '')}`);
}
/** ms de CPU somados das threads de Worker da página. */
export function cpuWorker(pid) {
  let s = 0; for (const t of readdirSync(`/proc/${pid}/task`)) try { if (/Worker/.test(readFileSync(`/proc/${pid}/task/${t}/comm`, 'utf8')) && !/Pool|Fore|Back/.test(readFileSync(`/proc/${pid}/task/${t}/comm`, 'utf8'))) s += +readFileSync(`/proc/${pid}/task/${t}/schedstat`, 'utf8').split(' ')[0] / 1e6; } catch { /* saiu */ } return s;
}
