// Junta um script .ts do ensaio com o código do jogo e o roda: `node bench/rios_montanha/junta.mjs hoje.ts [args]`.
// O plugin abre, só no pacote do ensaio, funções que a montanha guarda para si: o jogo não muda.
import { realpathSync } from 'node:fs';
import { createRequire } from 'node:module';
import { readFile, mkdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

// O esbuild vem com o vite: o projeto não o declara.
const { build } = createRequire(realpathSync(fileURLToPath(new URL('../../node_modules/vite/package.json', import.meta.url))))('esbuild');
const aqui = dirname(fileURLToPath(import.meta.url)), [script, ...args] = process.argv.slice(2);
const pasta = join(tmpdir(), 'rios_montanha'), saida = join(pasta, `${script.replace('.ts', '')}_${process.pid}.mjs`);
await mkdir(pasta, { recursive: true });
await build({
  entryPoints: [resolve(aqui, script)], outfile: saida, bundle: true, format: 'esm', platform: 'node', logLevel: 'warning',
  plugins: [{
    name: 'abre', setup(b) {
      b.onLoad({ filter: /sim\/mapa\/montanha\.ts$/ }, async (a) => {
        const jogo = await readFile(a.path, 'utf8'), conta = '(0.35 + 0.65 * smoothstep(0.2, 0.9, t))';
        if (!jogo.includes(conta)) throw new Error('montanha.ts mudou: a tigela da bacia não está mais em calcularSoma');
        // TIGELA: quanto o sítio de cada bacia afunda a montanha em volta dele (1: como no jogo; 0: encosta inteira).
        return { loader: 'ts', contents: `${jogo.replace(conta, '(1 - TIGELA.quanto + TIGELA.quanto * (0.35 + 0.65 * smoothstep(0.2, 0.9, t)))')}
export const TIGELA = { quanto: 1 };
export { cume, calcularSoma, encontroDeDivisores, longeDoInicio, vagas };` };
      });
    },
  }],
});
process.argv = [process.argv[0], saida, ...args];
await import(pathToFileURL(saida));
