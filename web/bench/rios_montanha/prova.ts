/** Prova larga: `prova.ts <primeira> <quantas>` sementes, 16 regiões em volta da origem; só diz o que falhou e os extremos. */
import { NA_MONTANHA, cruzamentos, monteEm, regiao, regiaoEm, type Regiao } from './regra';

const [de, quantas] = process.argv.slice(2).map(Number), pior = { vao: Infinity, inicio: Infinity, lagoPerto: Infinity, divisa: Infinity, foraKm: 0, km: 0, n: 0, m: 0, semCanto: 0, regioes: 0, poucas: 0, lagoFim: 0, calma: 1, ladoMenor: Infinity, ms: 0 };
const falhas: string[] = [];
for (let s = de; s < de + quantas; s++) {
  const R: Regiao[] = [], semente = s < 20 ? s : (s * 7919 + 13) % 99999999;
  for (let j = -2; j <= 1; j++) for (let i = -2; i <= 1; i++) { try { R.push(regiao(i, j, semente)); } catch (e) { falhas.push(`${semente} ${i},${j}: ${(e as Error).message}`); } }
  for (const c of cruzamentos(R.flatMap((g) => g.rios))) falhas.push(`${semente} cruza em ${Math.round(c.x)},${Math.round(c.z)}`);
  for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) {
    const a = monteEm(i, j, semente);
    pior.inicio = Math.min(pior.inicio, Math.hypot(a.x, a.z));
    for (const [x, z] of [[1, 0], [0, 1], [1, 1], [1, -1]]) { const b = monteEm(i + x, j + z, semente); pior.vao = Math.min(pior.vao, Math.hypot(a.x - b.x, a.z - b.z)); }
  }
  const r0 = regiaoEm(0, 0, semente);
  if (!(r0.i === 0 && r0.j === 0)) falhas.push(`${semente} o começo caiu na região ${r0.i},${r0.j}`);
  for (const g of R) {
    pior.regioes++; pior.ms = Math.max(pior.ms, g.ms); pior.calma = Math.min(pior.calma, g.calma);
    const f = regiaoEm(g.fim.x, g.fim.z, semente);
    if (f.i !== g.i || f.j !== g.j || f.divisa < g.fim.raio + 30) falhas.push(`${semente} ${g.i},${g.j}: o lago do fim encosta na divisa (${Math.round(f.divisa)})`);
    const m = g.rios.filter((r) => r.soma >= NA_MONTANHA).length;
    pior.n += g.rios.length; pior.m += m;
    if (m / g.rios.length < 0.75) pior.poucas++;
    for (const [i, j] of [[g.i, g.j], [g.i + 1, g.j], [g.i + 1, g.j + 1], [g.i, g.j + 1]]) { const c = monteEm(i, j, semente); if (!g.rios.some((r) => Math.hypot(r.x[0] - c.x, r.z[0] - c.z) < 260)) pior.semCanto++; }
    g.rios.forEach((r, ri) => {
      const o = r.em < 0 ? null : g.rios[r.em], ux = r.x.at(-1)!, uz = r.z.at(-1)!;
      if (Math.hypot(ux - (o ? o.x[r.no] : g.fim.x), uz - (o ? o.z[r.no] : g.fim.z)) > 0.01) falhas.push(`${semente} ${g.i},${g.j} rio ${ri} morre no seco`);
      if (o && Math.abs(r.nivel.at(-1)! - o.nivel[r.no]) > 1e-6) falhas.push(`${semente} ${g.i},${g.j} rio ${ri}: degrau de nível no encontro`);
      if (!r.deMontanha && (!o || !o.deMontanha || r.raio.at(-1)! >= o.raio[Math.max(0, r.no - 1)])) falhas.push(`${semente} ${g.i},${g.j} riacho ${ri} não deságua num maior de montanha`);
      for (let k = 0; k < r.x.length; k++) {
        if (k) { const l = Math.hypot(r.x[k] - r.x[k - 1], r.z[k] - r.z[k - 1]); pior.km += l / 1000; if (!r.deMontanha) pior.foraKm += l / 1000; if (r.nivel[k] > r.nivel[k - 1] + 1e-9) falhas.push(`${semente} ${g.i},${g.j} rio ${ri} sobe`); if (r.raio[k] < r.raio[k - 1] - 1e-9) falhas.push(`${semente} ${g.i},${g.j} rio ${ri} afina`); }
        if (k % 4) continue;
        const q = regiaoEm(r.x[k], r.z[k], semente);
        if (q.i !== g.i || q.j !== g.j) falhas.push(`${semente} ${g.i},${g.j} rio ${ri} sai da região em ${Math.round(r.x[k])},${Math.round(r.z[k])}`); else pior.divisa = Math.min(pior.divisa, q.divisa);
        for (const v of R) for (const l of v.lagos) if (!l.molhado) { const d = Math.hypot(r.x[k] - l.x, r.z[k] - l.z) - l.raio * 1.3 - 0.7 * r.raio[k]; if (d < pior.lagoPerto) pior.lagoPerto = d; if (d < 0) falhas.push(`${semente} rio passa por cima do lago parado ${Math.round(l.x)},${Math.round(l.z)}`); }
      }
    });
  }
}
console.log(JSON.stringify({ de, quantas, falhas: falhas.length, mostra: [...new Set(falhas)].slice(0, 12), pctMontanha: (100 * pior.m / pior.n).toFixed(1), ...pior }));
