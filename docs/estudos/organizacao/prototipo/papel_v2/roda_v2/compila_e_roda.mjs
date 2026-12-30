// Compila o roteiro para esta pasta (os tipos já foram conferidos pelo tsc geral) e roda:
//   node --expose-gc /tmp/claude-0/s/526548379658/scratchpad/roda_v2/compila_e_roda.mjs
import { createRequire } from 'node:module';
import { readFileSync, writeFileSync } from 'node:fs';
const ts = createRequire('/home/user/Projeto-Galapago/web/')('typescript'), R = new URL('../papel_v2/', import.meta.url);
for (const f of ['nucleo', 'roda']) {
  const { outputText } = ts.transpileModule(readFileSync(new URL(f + '.ts', R), 'utf8'), { compilerOptions: { module: 'ESNext', target: 'ES2022', isolatedModules: true, rewriteRelativeImportExtensions: true } });
  writeFileSync(new URL(f + '_js.mjs', import.meta.url), outputText.replace("'./nucleo.js'", "'./nucleo_js.mjs'").replace('"./nucleo.js"', "'./nucleo_js.mjs'"));
}
await import('./roda_js.mjs');
