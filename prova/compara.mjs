import { readFileSync } from 'node:fs';
const [A, B] = process.argv.slice(2).map((f) => JSON.parse(readFileSync(f))), a = A.q, b = B.q;
let gl = 0, es = 0, prim = null; const difs = {};
a.forEach((q, i) => { const r = b[i]; if (q.estado !== r.estado) es++; if (q.gl !== r.gl) { gl++; prim ??= i; const x = JSON.parse(q.porNome), y = JSON.parse(r.porNome); for (const k of new Set([...Object.keys(x), ...Object.keys(y)])) if (String(x[k]) !== String(y[k])) difs[k] = (difs[k] ?? 0) + 1; } });
console.log(`${a.length} quadros; GL diferente em ${gl} (1º: ${prim}); estado diferente em ${es}`, difs);

let dl = 0; const n = Math.max(A.log.length, B.log.length); for (let i = 0; i < n; i++) if (A.log[i] !== B.log[i]) { if (!dl++) console.log('  1º pedido diferente:\n   A', A.log[i], '\n   B', B.log[i]); }
console.log(`  pedidos ao corpo: ${A.log.length} e ${B.log.length}, ${dl} diferentes; trocou de janela: ${A.trocou}/${B.trocou}; perdidos ${A.perdidos}/${B.perdidos}`);
