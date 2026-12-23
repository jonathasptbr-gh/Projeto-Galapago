// Pedidos e bytes da primeira visita, e CPU do boot na thread principal, alternado. uso: node abertura.mjs <S> <repetições>
import { abrir, mediana } from './lib.mjs'; import { gzipSync } from 'node:zlib'; import { readFileSync } from 'node:fs';
const [S, N = '4'] = process.argv.slice(2), T = { base: [], atual: [] }, info = {};
for (let k = 0; k < +N; k++) for (const v of k % 2 ? ['atual', 'base'] : ['base', 'atual']) {
  const j = await abrir(`${S}/${v}`, { semente: 42 }); const m = Object.fromEntries((await j.cdp.send('Performance.getMetrics')).metrics.map((x) => [x.name, x.value]));
  T[v].push([m.TaskDuration * 1000, m.ScriptDuration * 1000, m.ThreadTime * 1000]);
  info[v] ??= await j.ev(async () => ({ pedidos: performance.getEntriesByType('resource').map((e) => decodeURIComponent(new URL(e.name).pathname.slice(1))), links: __c.progs, progs: G.pipeline.renderer.info.programs.length, mem: { ...G.pipeline.renderer.info.memory }, heapMB: +((await gc2()) / 1048576).toFixed(1), ouvintes: __c.ouvintes, etapas: G.registro().abertura ?? null }));
  await j.fechar();
}
for (const v in T) { const tam = info[v].pedidos.map((p) => { const b = readFileSync(`${S}/${v}/web/dist/${p}`); return [p, b.length, /\.(js|css|json|html|glb|webmanifest)$/.test(p) ? gzipSync(b, { level: 9 }).length : b.length]; });
  console.log(v, 'pedidos', tam.length, 'bytes', tam.reduce((s, x) => s + x[1], 0), 'gzip', tam.reduce((s, x) => s + x[2], 0)); console.log(tam.map((x) => x.join(' ')).join('\n')); const { pedidos, ...i } = info[v]; console.log(JSON.stringify(i).slice(0, 1800));
  for (const [n, i2] of [['Task', 0], ['Script', 1], ['Thread', 2]]) console.log(v, n, 'mediana ms', mediana(T[v].map((t) => t[i2])).toFixed(0), T[v].map((t) => t[i2] | 0).join(' ')); }
process.exit(0);
