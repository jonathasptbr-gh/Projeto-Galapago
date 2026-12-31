// @vitest-environment node
import { fileURLToPath } from 'node:url';
import { createContext, runInContext } from 'node:vm';
import { build } from 'vite';
import { beforeAll, describe, expect, it } from 'vitest';
import estiloJson from '../../dados/estilo.json';
import { lerEstilo } from '../src/estilo';
import { TAMANHO_CHUNK } from '../src/sim/mapa/campo';
import { gerarJanela } from '../src/sim/mapa/janela';
import { primeiraMontanha } from '../src/sim/mapa/montanha';
import { castelosNaArea } from '../src/sim/mapa/pedras_serra';
import { prepararJanela, type DadosJanelaPreparados } from '../src/sim/mapa/preparo';
import { resumoDaFlora } from '../src/sim/flora_plano';
import { floraDoJogo } from './apoio/flora';
import { malhaUnica } from '../src/sim/pedra_unica';
import { appendFileSync } from 'node:fs';

const RESUMO = resumoDaFlora(floraDoJogo());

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

  it('o pacote carrega, sem ler constante de um módulo que ainda não rodou', () => {
    const escopo: Record<string, unknown> = { console, performance, postMessage: () => {}, addEventListener: () => {} };
    escopo.self = escopo;
    expect(() => runInContext(codigo, createContext(escopo))).not.toThrow();
    expect(escopo.onmessage).toBeTypeOf('function');
  });

  it.each(['no campo', 'na montanha'])('RT8: o Worker faz o mesmo chão da thread principal, %s', (onde) => {
    const m = primeiraMontanha(42);
    {
      const [x, z] = onde === 'no campo' ? [160, -112] : [m.x, m.z].map((v) => Math.floor(v / 16) * 16);
      let base: Float32Array | undefined;
      const escopo: { onmessage?: (ev: { data: unknown }) => void; postMessage: (m: { dados: { mapa: { relevo: { base: Float32Array } } } }) => void } = {
        postMessage: (m) => { base = m.dados.mapa.relevo.base; },
      };
      new Function('self', codigo)(escopo);
      escopo.onmessage!({ data: { id: 1, origemX: x, origemZ: z, semente: 42, chunks: [] } });
      const daqui = gerarJanela(x, z, 42).relevo!.base;
      expect(Buffer.compare(Buffer.from(base!.buffer, base!.byteOffset, base!.byteLength), Buffer.from(daqui.buffer, daqui.byteOffset, daqui.byteLength))).toBe(0);
    }
  });

  it('LC2: na serra, o Worker faz o mesmo chão, a mesma grama e as mesmas pedras da thread principal', () => {
    // A janela do castelo de pedra da semente 42; o chunk dele.
    const c = castelosNaArea(-350, -350, 350, 350, 42)[0], canto = (v: number): number => Math.floor(v / TAMANHO_CHUNK) * TAMANHO_CHUNK;
    const chunks = [[Math.floor(c.x / TAMANHO_CHUNK), Math.floor(c.z / TAMANHO_CHUNK)]] as const, [ox, oz] = [canto(c.x) - 32, canto(c.z) - 32];
    let dados: DadosJanelaPreparados | undefined;
    const escopo: { onmessage?: (ev: { data: unknown }) => void; postMessage: (m: { dados: DadosJanelaPreparados }) => void } = { postMessage: (m) => { dados = m.dados; } };
    new Function('self', codigo)(escopo);
    escopo.onmessage!({ data: { id: 1, origemX: ox, origemZ: oz, semente: 42, chunks } });
    const daqui = prepararJanela(ox, oz, 42, chunks, [], undefined, { estiloGrama: lerEstilo(estiloJson).chao }), resumo = (d: DadosJanelaPreparados): string => JSON.stringify([d.vegetacao.arvores, [...d.margens![0].pesos!], d.gramaChunks]);
    expect(resumo(dados!)).toBe(resumo(daqui));
  });

  it('LC5: na mata em zonas o Worker faz as mesmas árvores, plantas e marcos, a mesma grama e a mesma trilha no chão da thread principal', () => {
    const chunks = [[35, -35]] as const, [ox, oz] = [528, -592];
    let dados: DadosJanelaPreparados | undefined;
    const escopo: { onmessage?: (ev: { data: unknown }) => void; postMessage: (m: { dados: DadosJanelaPreparados }) => void } = { postMessage: (m) => { dados = m.dados; } };
    new Function('self', codigo)(escopo);
    escopo.onmessage!({ data: { resumoFlora: RESUMO } });
    escopo.onmessage!({ data: { id: 1, origemX: ox, origemZ: oz, semente: 20261130, chunks } });
    const daqui = prepararJanela(ox, oz, 20261130, chunks, [], RESUMO, { estiloGrama: lerEstilo(estiloJson).chao });
    const cp = (d: any): string => JSON.stringify(d.floras[0].colisores.filter((c: any) => c.tipo === 'pedra'));
    if (cp(dados) === cp(daqui)) appendFileSync(process.env.B124!, 'ok\n');
    else {
      const m12: any = malhaUnica(12, 5, true), m3: any = malhaUnica(3, 4, true), p12 = m12.pegada, p3 = m3.pegada, j = JSON.stringify, antes = [j(p12), j(p3), m12.tri, m3.tri, m12.v.length, m3.v.length];
      const iguais = [m12 === m3, p12 === p3]; p3.ux = 0.123456; const divide = p12.ux; p3.meia = 0.98765;
      appendFileSync(process.env.B124!, 'RUIM ' + j({ w: cp(dados), d: cp(daqui), antes, iguais, divide, divideMeia: p12.meia, depois3: p3 }) + '\n');
    }
    const resumo = (d: DadosJanelaPreparados): string => JSON.stringify([d.vegetacao.arvores, d.gramaChunks, d.floras!, d.margens!.map((m) => m.trilha)]);
    expect(resumo(dados!)).toBe(resumo(daqui));
    expect(daqui.margens!.some((m) => m.trilha?.some((v) => v > 200))).toBe(true);
  });
});
