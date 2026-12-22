// Quadros da montagem depois da cratera: CPU por quadro com UMA cratera por vez (assenta entre elas) e com DUAS seguidas.
// uso: refeitos.mjs semente n intervalo_ms(0 = uma por vez) passo_celulas
import { abrir } from './apoio.mjs';
import { achar, cpu, quadros } from './cpu.mjs';
const [sem = 42, N = 6, INT = 0, PASSO = 6] = process.argv.slice(2).map(Number);
const j = await abrir({ semente: sem }); const pid = achar();
await j.ev(() => { const g = window.__GALAPAGO__; g.clima.forcar('ensolarado'); g.tempo.pularPara({ estacao: 1, hora: 11 }); window.__log = []; console.log = (...a) => { if (a[0] === 'GALAPAGO_REFEITOS') window.__log.push(a[1]); }; g.pipeline.render = () => {}; });
const assentar = async () => { const r = []; for (let k = 0; k < 400; k++) { r.push(...await quadros(j, pid, 1, 33)); await new Promise((r) => setTimeout(r, 15)); if (k > 3 && !(await j.ev(() => window.__GALAPAGO__.cenaJanela.refeitosPendentes))) break; } return r; };
const sel = (k, d) => j.ev(([k, d]) => { const g = window.__GALAPAGO__; const a = k * 2.4; g.corpo.cancelarRota(); g.corpo.olhar = { x: Math.cos(a), y: Math.sin(a) }; if (d) { const p = g.corpo.pos; g.corpo.pos = { x: p.x + 32 * d * Math.cos(a), y: p.y + 32 * d * Math.sin(a) }; } const n = g.edicoesRelevo.length; g.editarRelevo('cratera'); const s = g.edicoesRelevo.at(-1); return g.edicoesRelevo.length > n ? { n: n + 1, x: s.x, z: s.z, pend: g.cenaJanela.refeitosPendentes } : null; }, [k, d]);
await quadros(j, pid, 150); await assentar();
for (let k = 0; k < N; k++) {
  const q = []; const s1 = await sel(k, PASSO);
  let s2 = null;
  if (INT) { q.push(...await quadros(j, pid, Math.round(INT / 33), 33)); s2 = await sel(k + 0.4, 1); }
  q.push(...await assentar());
  const p = q.map((x) => [x.cpu, x.fa.refeitos ?? 0, x.i]).sort((a, b) => b[0] - a[0]).slice(0, 4).map((x) => `${x[0].toFixed(0)}ms(ref ${x[1].toFixed(0)})`);
  console.log(k, JSON.stringify(s1), s2 ? JSON.stringify(s2) : '', 'quadros', q.length, 'piores CPU:', p.join(' '), JSON.stringify(await j.ev(() => window.__log.splice(0))).slice(0, 300));
}
console.log(j.erros.slice(0, 3)); await j.fechar(); process.exit(0);
