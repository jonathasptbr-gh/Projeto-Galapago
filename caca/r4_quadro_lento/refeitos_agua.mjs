// CPU por quadro da montagem depois de UMA cratera à beira do rio/lago (assenta entre elas; Worker respondeu a tempo).
import { abrir } from './apoio.mjs';
import { achar, cpu, quadros } from './cpu.mjs';
const [sem = 42, N = 8, INT = 0] = process.argv.slice(2).map(Number);
const j = await abrir({ semente: sem }); const pid = achar();
await j.ev(() => { const g = window.__GALAPAGO__; g.clima.forcar('ensolarado'); g.tempo.pularPara({ estacao: 1, hora: 11 }); window.__log = []; console.log = (...a) => { if (a[0] === 'GALAPAGO_REFEITOS') window.__log.push(a[1]); }; g.pipeline.render = () => {}; });
const assentar = async () => { const r = []; for (let k = 0; k < 400; k++) { r.push(...await quadros(j, pid, 1, 33)); await new Promise((r) => setTimeout(r, 15)); if (k > 3 && !(await j.ev(() => window.__GALAPAGO__.cenaJanela.refeitosPendentes))) break; } return r; };
await quadros(j, pid, 150); await assentar();
const alvo = (k) => j.ev((k) => {
  const g = window.__GALAPAGO__, m = g.janela, l = [];
  for (let z = 26; z < m.altura - 26; z++) for (let x = 26; x < m.largura - 26; x++) if (m.celulas[z][x] !== '~' && m.celulas[z][x + 1] === '~') l.push([x, z]);
  if (!l.length) return null;
  const [x, z] = l[Math.floor(((k * 0.618) % 1) * l.length)];
  g.corpo.cancelarRota(); g.corpo.pos = { x: (x - 2) * 32 + 16, y: z * 32 + 16 }; g.corpo.olhar = { x: 1, y: 0 };
  const n = g.edicoesRelevo.length; g.editarRelevo('cratera'); const s = g.edicoesRelevo.at(-1);
  return g.edicoesRelevo.length > n ? { n: n + 1, x: s.x, z: s.z, pend: g.cenaJanela.refeitosPendentes } : { recusa: 1 };
}, k);
for (let k = 0; k < N; k++) {
  const s = await alvo(k); const q = [];
  if (INT) { q.push(...await quadros(j, pid, Math.round(INT / 33), 33)); await alvo(k + 0.03); }
  q.push(...await assentar());
  const p = q.map((x) => [x.cpu, x.fa.refeitos ?? 0]).sort((a, b) => b[0] - a[0]).slice(0, 4).map((x) => `${x[0].toFixed(0)}ms(ref ${x[1].toFixed(0)})`);
  console.log(k, JSON.stringify(s), 'quadros', q.length, 'piores CPU:', p.join(' '), JSON.stringify(await j.ev(() => window.__log.splice(0))).slice(0, 300));
}
console.log(j.erros.slice(0, 3)); await j.fechar(); process.exit(0);
