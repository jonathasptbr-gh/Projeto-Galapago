// @vitest-environment node
import { fileURLToPath } from 'node:url';
import { createContext, runInContext } from 'node:vm';
import { build } from 'vite';
import { describe, expect, it } from 'vitest';

/**
 * B87: um ciclo de importação no preparo das janelas só aparece no pacote do
 * Worker, na ordem em que os módulos dele rodam: o jogo não abre. Importar o
 * módulo no vitest não vê; por isso o teste empacota e roda.
 */
describe('o Worker do preparo', () => {
  it('o pacote carrega, sem ler constante de um módulo que ainda não rodou', async () => {
    const saida = await build({
      configFile: false, logLevel: 'error', root: fileURLToPath(new URL('..', import.meta.url)),
      build: {
        write: false, minify: false, target: 'es2022',
        // Como o Worker publicado: em `lib` a constante viraria `var`, e o ciclo só daria `undefined`, em silêncio.
        rolldownOptions: { input: 'src/prefetch_worker.ts', output: { format: 'iife', topLevelVar: false } },
      },
    });
    const pacote = (Array.isArray(saida) ? saida[0] : saida) as { output: { type: string; code?: string }[] };
    const codigo = pacote.output.find((o) => o.type === 'chunk')!.code!;
    const escopo: Record<string, unknown> = { console, performance, postMessage: () => {}, addEventListener: () => {} };
    escopo.self = escopo;
    expect(() => runInContext(codigo, createContext(escopo))).not.toThrow();
    expect(escopo.onmessage).toBeTypeOf('function');
  }, 30_000);
});
