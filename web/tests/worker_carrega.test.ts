// @vitest-environment node
import { fileURLToPath } from 'node:url';
import { createContext, runInContext } from 'node:vm';
import { build } from 'vite';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { gerarJanela } from '../src/sim/mapa/janela';
import { MARGEM_FIRME, MARGEM_NO_CHAO, RELEVO_NOVO } from '../src/sim/mapa/relevo_opcao';

/**
 * B87: um ciclo de importação no preparo das janelas só aparece no pacote do
 * Worker, na ordem em que os módulos dele rodam: o jogo não abre. Importar o
 * módulo no vitest não vê; por isso o teste empacota e roda.
 */
describe('o Worker do preparo', () => {
  let codigo = '';
  beforeAll(async () => {
    const saida = await build({
      configFile: false, logLevel: 'error', root: fileURLToPath(new URL('..', import.meta.url)),
      build: {
        write: false, minify: false, target: 'es2022',
        // Como o Worker publicado: em `lib` a constante viraria `var`, e o ciclo só daria `undefined`, em silêncio.
        rolldownOptions: { input: 'src/prefetch_worker.ts', output: { format: 'iife', topLevelVar: false } },
      },
    });
    const pacote = (Array.isArray(saida) ? saida[0] : saida) as { output: { type: string; code?: string }[] };
    codigo = pacote.output.find((o) => o.type === 'chunk')!.code!;
  }, 30_000);
  afterEach(() => { RELEVO_NOVO.ligada = MARGEM_NO_CHAO.ligada = MARGEM_FIRME.ligada = false; });

  it('o pacote carrega, sem ler constante de um módulo que ainda não rodou', () => {
    const escopo: Record<string, unknown> = { console, performance, postMessage: () => {}, addEventListener: () => {} };
    escopo.self = escopo;
    expect(() => runInContext(codigo, createContext(escopo))).not.toThrow();
    expect(escopo.onmessage).toBeTypeOf('function');
  });

  it('RT8: cada opção que muda o chão chega ao Worker, que faz o mesmo chão da thread principal', () => {
    const vistos = new Set<string>();
    for (const [relevoNovo, margemNoChao, margemFirme] of [[false, false, false], [true, false, false], [false, true, false], [false, false, true]]) {
      // Um Worker por opção, como no jogo: ela chega uma vez, antes do primeiro pedido.
      let base: Float32Array | undefined;
      const escopo: { onmessage?: (ev: { data: unknown }) => void; postMessage: (m: { dados: { mapa: { relevo: { base: Float32Array } } } }) => void } = {
        postMessage: (m) => { base = m.dados.mapa.relevo.base; },
      };
      new Function('self', codigo)(escopo);
      escopo.onmessage!({ data: { montanhaLigada: false, urzeFora: false, relevoNovo, margemNoChao, margemFirme } });
      escopo.onmessage!({ data: { id: 1, origemX: 160, origemZ: -112, semente: 42, chunks: [] } });
      RELEVO_NOVO.ligada = relevoNovo;
      MARGEM_NO_CHAO.ligada = margemNoChao;
      MARGEM_FIRME.ligada = margemFirme;
      const daqui = gerarJanela(160, -112, 42).relevo!.base;
      expect(Buffer.compare(Buffer.from(base!.buffer, base!.byteOffset, base!.byteLength), Buffer.from(daqui.buffer, daqui.byteOffset, daqui.byteLength))).toBe(0);
      vistos.add(base!.join());
    }
    expect(vistos.size).toBe(4);
  });
});
