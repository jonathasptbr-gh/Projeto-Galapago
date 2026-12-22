import { comecar } from './base.mjs';
const sem = +(process.argv[2] ?? 42);
const j = await comecar({ semente: sem, pref: {} });
for (const [dx, dz] of [[1, 0], [0, 1], [-1, 0], [0.7, -0.7]]) {
  const r = await j.ev(async ([dx, dz]) => {
    const w = window.__jan, g = window.__GALAPAGO__; let k = 0;
    const n0 = w.trocas.length, t0 = performance.now(); const p0 = w.ler().c;
    let travado = 0, a = dx, b = dz;
    while (w.trocas.length - n0 < 2 && k++ < 14) {
      const c0 = w.ler().c; w.ir(a, b, 22); g.corpo._sprint = true; g.corpo.energia = 1;
      await w.andar(150, 1000 / 60, 4, (s) => !s.rota);
      const c1 = w.ler().c; if (Math.hypot(c1.x - c0.x, c1.z - c0.z) < 1.5) { const an = Math.atan2(b, a) + 0.7; a = Math.cos(an); b = Math.sin(an); travado++; }
    }
    return { trocas: w.trocas.slice(n0).map((t) => [t.de, t.para]), k, travado, de: p0, para: w.ler().c, ini: w.saltos.splice(0) };
  }, [dx, dz]);
  console.log(sem, [dx, dz], JSON.stringify(r));
}
console.log(j.erros); await j.fechar(); process.exit(0);
