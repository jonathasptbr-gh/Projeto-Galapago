import { readFileSync } from 'node:fs';
const [a, b] = process.argv.slice(2).map((f) => JSON.parse(readFileSync(f)).q);
let gl = 0, es = 0, prim = null; const difs = {};
a.forEach((q, i) => { const r = b[i]; if (q.estado !== r.estado) es++; if (q.gl !== r.gl) { gl++; prim ??= i; const x = JSON.parse(q.porNome), y = JSON.parse(r.porNome); for (const k of new Set([...Object.keys(x), ...Object.keys(y)])) if (String(x[k]) !== String(y[k])) difs[k] = (difs[k] ?? 0) + 1; } });
console.log(`${a.length} quadros; GL diferente em ${gl} (1º: ${prim}); estado diferente em ${es}`, difs);
