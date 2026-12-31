// Empacota um .ts do ensaio para o Node: node ensaio-recanto/empacota.mjs contar.ts saida.mjs
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { realpathSync } from 'node:fs';
const web = fileURLToPath(new URL('../web/', import.meta.url));
const doVite = createRequire(realpathSync(`${web}node_modules/vite/package.json`));
const { rolldown } = await import(doVite.resolve('rolldown'));
const [entra, sai] = process.argv.slice(2);
const b = await rolldown({ input: fileURLToPath(new URL(entra, import.meta.url)), platform: 'node' });
await b.write({ file: sai, format: 'esm' });
