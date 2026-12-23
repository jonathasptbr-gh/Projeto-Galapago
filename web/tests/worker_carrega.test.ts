// @vitest-environment node
import { fileURLToPath } from 'node:url';
import { createContext, runInContext } from 'node:vm';
import { build } from 'vite';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import estiloJson from '../../dados/estilo.json';
import { lerEstilo } from '../src/estilo';
import { TAMANHO_CHUNK } from '../src/sim/mapa/campo';
import { gerarJanela } from '../src/sim/mapa/janela';
import { castelosNaArea } from '../src/sim/mapa/pedras_serra';
import { prepararJanela, type DadosJanelaPreparados } from '../src/sim/mapa/preparo';
import { SERRA_VIVA } from '../src/sim/mapa/serra_viva';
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
  afterEach(() => { RELEVO_NOVO.ligada = MARGEM_NO_CHAO.ligada = MARGEM_FIRME.ligada = SERRA_VIVA.ligada = false; });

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

  it('LC2: a SERRA VIVA chega ao Worker, que faz o mesmo chão, a mesma grama e as mesmas pedras da thread principal', () => {
    // A janela do castelo de pedra da semente 42; o chunk dele.
    const c = castelosNaArea(-350, -350, 350, 350, 42)[0], canto = (v: number): number => Math.floor(v / TAMANHO_CHUNK) * TAMANHO_CHUNK;
    const chunks = [[Math.floor(c.x / TAMANHO_CHUNK), Math.floor(c.z / TAMANHO_CHUNK)]] as const, [ox, oz] = [canto(c.x) - 32, canto(c.z) - 32];
    const doLigado = [false, true].map((ligada) => {
      let dados: DadosJanelaPreparados | undefined;
      const escopo: { onmessage?: (ev: { data: unknown }) => void; postMessage: (m: { dados: DadosJanelaPreparados }) => void } = { postMessage: (m) => { dados = m.dados; } };
      new Function('self', codigo)(escopo);
      escopo.onmessage!({ data: { montanhaLigada: false, urzeFora: false, serraViva: ligada, relevoNovo: false, margemNoChao: false, margemFirme: false } });
      escopo.onmessage!({ data: { id: 1, origemX: ox, origemZ: oz, semente: 42, chunks } });
      SERRA_VIVA.ligada = ligada;
      const daqui = prepararJanela(ox, oz, 42, chunks, [], undefined, { estiloGrama: lerEstilo(estiloJson).chao }), resumo = (d: DadosJanelaPreparados): string => JSON.stringify([d.vegetacao.arvores, [...d.margens![0].pesos!], d.gramaChunks]);
      expect(resumo(dados!)).toBe(resumo(daqui));
      return resumo(daqui);
    });
    expect(doLigado[0]).not.toBe(doLigado[1]);
  });
});
