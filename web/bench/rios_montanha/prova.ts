/** Prova larga: `prova.ts <primeira> <quantas>` sementes, 16 regiões em volta da origem; só diz o que falhou e os extremos. */
import { NA_MONTANHA, cruzamentos, monteEm, regiao, regiaoEm, dobras, somaEm, type Regiao } from './regra';

const [de, quantas] = process.argv.slice(2).map(Number), pior = { vao: Infinity, inicio: Infinity, lagoPerto: Infinity, divisa: Infinity, foraKm: 0, km: 0, n: 0, m: 0, semCanto: 0, regioes: 0, poucas: 0, lagoFim: 0, calma: 1, dobras: 0, encontros: 0, contra: 0, curtos: 0, coladas: 0, noCume: 0, lagos: 0, ladoErrado: 0, degrauNoLago: 0, alto: [0, 0], n_: [0, 0], alto2: [0, 0], fundo3: [0, 0], fundo10: [0, 0], fundoMax: [0, 0], altoMax: [0, 0], foraAlto: 0, foraN: 0, ms: 0 };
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
      // Os defeitos que a revisão achou: água acima do chão de verdade, corte fundo, dobra, encontro contra a corrente, nascente colada.
      pior.dobras += dobras(r, 90).filter((k) => ![g.fim, ...g.lagos].some((l) => l.molhado && Math.hypot(r.x[k] - l.x, r.z[k] - l.z) < l.raio)).length;
      let comp = 0;
      for (let k = 1; k < r.x.length; k++) comp += Math.hypot(r.x[k] - r.x[k - 1], r.z[k] - r.z[k - 1]);
      if (r.deMontanha && comp < 60) pior.curtos++;
      if (r.deMontanha && g.rios.some((v, vi) => vi !== ri && v.x.some((x, k) => Math.hypot(x - r.x[0], v.z[k] - r.z[0]) < 25))) pior.coladas++;
      if (r.deMontanha) for (const [i, j] of [[g.i, g.j], [g.i + 1, g.j], [g.i + 1, g.j + 1], [g.i, g.j + 1]]) if (monteEm(i, j, semente).cumes.some((c) => Math.hypot(c.x - r.x[0], c.z - r.z[0]) < 40)) pior.noCume++;
      if (r.em >= 0) {
        const o = g.rios[r.em], a = Math.max(0, r.x.length - 9), b = Math.min(o.x.length - 1, r.no + 8), ex = o.x[r.no], ez = o.z[r.no];
        if (![g.fim, ...g.lagos].some((l) => Math.hypot(ex - l.x, ez - l.z) < l.raio)) { pior.encontros++; if ((ex - r.x[a]) * (o.x[b] - ex) + (ez - r.z[a]) * (o.z[b] - ez) < 0) pior.contra++; }
      }
      for (const k of r.lagos) { pior.lagos++; const a = k - 4, b = k + 4; if (a >= 0 && (r.x[a] - r.x[k]) * (r.x[b] - r.x[k]) + (r.z[a] - r.z[k]) * (r.z[b] - r.z[k]) > 0) pior.ladoErrado++;
        const l = g.lagos.find((v) => Math.hypot(v.x - r.x[k], v.z - r.z[k]) < 0.1)!; let e = k; while (e > 0 && Math.hypot(r.x[e] - l.x, r.z[e] - l.z) < l.raio) e--; if (r.nivel[e] - l.nivel > 1) pior.degrauNoLago++; }
      r.x.forEach((x, k) => {
        if ([g.fim, ...g.lagos].some((l) => l.molhado && Math.hypot(x - l.x, r.z[k] - l.z) < l.raio)) return;
        const m = somaEm(x, r.z[k], semente).soma >= NA_MONTANHA ? 0 : 1, c = r.chao[k] - r.nivel[k];
        if (!r.deMontanha) { pior.foraN++; if (c < -1) pior.foraAlto++; }
        pior.n_[m]++; if (c < -0.5) pior.alto[m]++; if (c < -2) pior.alto2[m]++; if (c > 3) pior.fundo3[m]++; if (c > 10) pior.fundo10[m]++;
        pior.fundoMax[m] = Math.max(pior.fundoMax[m], c); pior.altoMax[m] = Math.max(pior.altoMax[m], -c);
      });
      const o = r.em < 0 ? null : g.rios[r.em], ux = r.x.at(-1)!, uz = r.z.at(-1)!;
      if (Math.hypot(ux - (o ? o.x[r.no] : g.fim.x), uz - (o ? o.z[r.no] : g.fim.z)) > 0.01) falhas.push(`${semente} ${g.i},${g.j} rio ${ri} morre no seco`);
      if (o && Math.abs(r.nivel.at(-1)! - o.nivel[r.no]) > 1e-6) falhas.push(`${semente} ${g.i},${g.j} rio ${ri}: degrau de nível no encontro`);
      if (!r.deMontanha && (!o || !o.deMontanha || r.raio.at(-1)! >= o.raio[Math.max(0, r.no - 4)])) falhas.push(`${semente} ${g.i},${g.j} riacho ${ri} não deságua num maior de montanha`);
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
const pct = (v: number[]): number[] => v.map((a, k) => +((100 * a) / pior.n_[k]).toFixed(1));
Object.assign(pior, { alto: pct(pior.alto), alto2: pct(pior.alto2), fundo3: pct(pior.fundo3), fundo10: pct(pior.fundo10) });
console.log(JSON.stringify({ de, quantas, falhas: falhas.length, mostra: [...new Set(falhas)].slice(0, 12), pctMontanha: (100 * pior.m / pior.n).toFixed(1), ...pior }, (_, v) => (typeof v === 'number' ? +v.toFixed(1) : v)));
