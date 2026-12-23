// O precache de cada dist aponta para arquivos que existem, com o hash certo, e nada do dist ficou fora.
import { createHash } from 'node:crypto'; import { readFileSync, readdirSync, existsSync, statSync } from 'node:fs'; import { join } from 'node:path';
import { DIST } from './bancada.mjs';
for (const [v, d] of Object.entries(DIST)) {
  if (!existsSync(d + '/sw.js')) { console.log(v, 'sem dist'); continue; }
  const sw = readFileSync(d + '/sw.js', 'utf8');
  const A = JSON.parse(sw.match(/const ARQUIVOS = (\{.*?\});/s)[1]), SD = JSON.parse(sw.match(/const SOB_DEMANDA = (\[.*?\]);/s)[1]);
  const h = (f) => createHash('sha256').update(readFileSync(f)).digest('hex').slice(0, 16);
  const errado = Object.entries(A).filter(([n, x]) => !existsSync(join(d, n)) || h(join(d, n)) !== x).map(([n]) => n);
  const todos = readdirSync(d, { recursive: true }).map(String).filter((n) => statSync(join(d, n)).isFile());
  const js = readdirSync(d + '/assets').filter((n) => n.endsWith('.js')).map((n) => readFileSync(join(d, 'assets', n), 'utf8')).join('');
  const nocodigo = [...new Set([...js.matchAll(/["'`]((?:data|models|icons)\/[\w./-]+)["'`]/g)].map((m) => m[1]))];
  console.log(v, `${Object.keys(A).length} arquivos, ${SD.length} sob demanda; faltam/errados: [${errado}]; fora da lista: [${todos.filter((n) => !(n in A))}]; pedidos pelo código sem arquivo: [${nocodigo.filter((n) => !existsSync(join(d, n)))}]; obrigatórios ${(Object.keys(A).filter((n) => !SD.includes(n)).reduce((s, n) => s + statSync(join(d, n)).size, 0) / 1e6).toFixed(1)} MB; marcador sobrando: ${/__GALAPAGO_\w+__/.test(sw)}`);
}
