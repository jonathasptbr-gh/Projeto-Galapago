import { afterAll, describe, expect, it, vi } from 'vitest';
import type * as THREE from 'three';
import { definirSubidaDeMalhas } from '../src/aquecer_programas';
import { adiantarRecorteFlora } from '../src/recorte_flora';
import { adiantarRecorteGrama } from '../src/recorte_grama';
import { prepararJanela } from '../src/sim/mapa/preparo';
import * as terrenoView from '../src/terreno_relevo_view';
import { estaticoDaJanela } from '../src/sim/mapa/estatico_janela';
import type { EdicaoRelevo } from '../src/sim/mapa/edicao_relevo';
import { chunksDeOrigem } from '../src/coordenador_fila';
import { superficieDaJanela, type CenaJanela } from '../src/mundo_chunks';
import { janelaDeTeste, montarCenaNode, type CenaNode, type JanelaDeTeste } from './apoio/cena_node';

/**
 * L4 (2026-12-15) — A MONTAGEM POR CHUNK DA CENA (a API da fila por chunk):
 * chunk sem dados do Worker espera, com dados monta pela lista, o último
 * recurso monta inteiro, `aplicar` põe na tela só os chunks prontos (o que
 * termina depois entra inteiro) e o despejo respeita os protegidos.
 * Uma cena de verdade (three em Node), montada uma vez (~8 s).
 */

const SEMENTE = 42;

/** Os selos que a cena vê (vazio fora do teste dos selos). */
const selosTeste: EdicaoRelevo[] = [];

let boot: Promise<CenaNode> | null = null;
const cenaDoBoot = () => (boot ??= montarCenaNode(janelaDeTeste(0, 0, SEMENTE), { edicoes: () => selosTeste }));
afterAll(async () => {
  vi.restoreAllMocks();
  (await boot)?.soltar();
});

const leste = (() => {
  let j: JanelaDeTeste | null = null;
  return () => (j ??= janelaDeTeste(16, 0, SEMENTE));
})();

const naTela = (cena: CenaJanela, cx: number, cz: number): boolean =>
  cena.grupoChunks.children.some((g) => g.name === `chunk:${cx},${cz}`);

describe('cena — montagem por chunk (L4)', () => {
  it('chunk sem dados do Worker espera; com dados monta pela lista; o último recurso monta inteiro', async () => {
    const { cena } = await cenaDoBoot();
    const viz = leste();
    const fonte = { mapa: viz.mapa, vegetacao: viz.vegetacao };
    expect(cena.chunkTemDados(5, 2)).toBe(false);
    expect(cena.garantirChunk(5, 2, fonte)).toBe(false);
    expect(cena.chunkTemDados(5, 2)).toBe(false);
    expect(cena.passoChunks(1000, [[5, 2]])).toBe(0);
    // Os dados do Worker de um chunk (o mesmo preparo puro).
    const d = prepararJanela(16, 0, SEMENTE, [[5, 1]]);
    expect(cena.garantirChunk(5, 1, fonte, { lote: d.gramaChunks[0].lote, agua: d.margens?.[0], baseSelos: 0 })).toBe(true);
    expect(cena.chunkTemDados(5, 1)).toBe(true);
    // DS23: as malhas dele sobem à GPU aos poucos, antes de ele entrar na cena, e cada uma uma vez.
    const subidas: THREE.Mesh[] = [];
    let lotes = 0, maisLotes = 0;
    definirSubidaDeMalhas((ms) => { lotes++; subidas.push(...ms); });
    for (let i = 0; i < 200 && !cena.chunkMontado(5, 1); i++) {
      lotes = 0;
      cena.passoChunks(i % 2 ? 0 : 1000, [[5, 2], [5, 1]]);
      maisLotes = Math.max(maisLotes, lotes);
    }
    definirSubidaDeMalhas(null);
    expect(maisLotes).toBeGreaterThan(0);
    expect(maisLotes).toBeLessThanOrEqual(2);
    expect(new Set(subidas).size).toBe(subidas.length);
    expect(naTela(cena, 5, 1)).toBe(false);
    let raiz: THREE.Object3D = subidas[0];
    while (raiz.parent) raiz = raiz.parent;
    expect(raiz.name).toBe('chunk:5,1');
    const visiveis: THREE.Object3D[] = [];
    raiz.traverseVisible((o) => void ((o as THREE.Mesh).isMesh && visiveis.push(o)));
    // Menos as que o recorte na tela desenha por uma cópia compacta: os buffers delas quase nunca se usam.
    // Nem a gêmea do pré-passe, que divide a matriz das plantas com uma delas.
    const matriz = (o: THREE.Object3D): unknown => (o as THREE.InstancedMesh).instanceMatrix;
    const cortadas = new Set(visiveis.filter((o) => adiantarRecorteFlora(o) || adiantarRecorteGrama(o)).map(matriz));
    const semCorte = visiveis.filter((o) => !cortadas.has(matriz(o)));
    expect(visiveis.some((o) => o.name.endsWith(':pre'))).toBe(true);
    expect(semCorte.some((o) => o.name.endsWith(':pre'))).toBe(false);
    expect(semCorte.length).toBeLessThan(visiveis.length);
    expect(new Set(subidas)).toEqual(new Set(semCorte));
    expect(cena.chunkMontado(5, 1)).toBe(true);
    expect(cena.chunkMontado(5, 2)).toBe(false);
    // Depois do primeiro job os dados não mudam mais.
    expect(cena.garantirChunk(5, 1, fonte, { lote: null, baseSelos: 0 })).toBe(false);
    cena.montarChunkJa(5, 2, fonte);
    expect(cena.chunkMontado(5, 2)).toBe(true);
  });

  it('aplicar põe na tela só os chunks prontos; o que termina depois entra inteiro', async () => {
    const { cena } = await cenaDoBoot();
    const viz = leste();
    const fonte = { mapa: viz.mapa, vegetacao: viz.vegetacao };
    // Os dois prontos antes da troca: já vêm do caso anterior, ou são montados aqui (o caso roda sozinho).
    for (const [cx, cz] of [[5, 1], [5, 2]] as const) if (!cena.chunkMontado(cx, cz)) cena.montarChunkJa(cx, cz, fonte);
    for (const [cx, cz] of chunksDeOrigem(16, 0)) cena.garantirChunk(cx, cz, fonte);
    const prep = cena.preparar(viz.mapa, viz.mundo, { vegetacao: viz.vegetacao, gramaChunks: [] });
    expect(prep.janelaPronta).toBe(false);
    while (!prep.passoJanela()) {
      // máscara da grama (e a mata simples sem o asset)
    }
    expect(prep.janelaPronta).toBe(true);
    expect(cena.chunkMontado(5, 3)).toBe(false);
    cena.aplicar(prep);
    expect(naTela(cena, 5, 1)).toBe(true);
    expect(naTela(cena, 5, 3)).toBe(false);
    expect(cena.grupoChunks.children).toHaveLength(25 - 3); // (5,0), (5,3), (5,4) montando
    cena.montarChunkJa(5, 3, fonte);
    expect(naTela(cena, 5, 3)).toBe(true);
  });

  it('o despejo não solta os chunks protegidos', async () => {
    const { cena } = await cenaDoBoot();
    const longe = janelaDeTeste(160, 0, SEMENTE);
    cena.garantirChunk(12, 0, { mapa: longe.mapa, vegetacao: longe.vegetacao });
    cena.garantirChunk(12, 1, { mapa: longe.mapa, vegetacao: longe.vegetacao });
    cena.protegerChunks(new Set(['12,0']));
    // `descartarConteudo` despeja: um conteúdo vazio basta para chamar.
    const viz = leste();
    const prep = cena.preparar(viz.mapa, viz.mundo, { vegetacao: viz.vegetacao, gramaChunks: [] });
    cena.descartarConteudo(prep);
    expect(cena.garantirChunk(12, 0, { mapa: longe.mapa, vegetacao: longe.vegetacao })).toBe(false);
    expect(cena.chunkTemDados(12, 0)).toBe(false);
    const antes = cena.chunksGuardados;
    cena.protegerChunks(new Set());
    cena.descartarConteudo(cena.preparar(viz.mapa, viz.mundo, { vegetacao: viz.vegetacao, gramaChunks: [] }));
    expect(cena.chunksGuardados).toBe(antes - 1);
    cena.processarDescarte(Infinity);
  });
});

describe('cena — dados do Worker e selos (revisão do L4)', () => {
  it('selo que não alcança o chunk: a água e a flora do Worker continuam valendo; o que alcança solta os dados', async () => {
    const { cena } = await cenaDoBoot();
    const viz = janelaDeTeste(32, 0, SEMENTE);
    const fonte = { mapa: viz.mapa, vegetacao: viz.vegetacao };
    const d = prepararJanela(32, 0, SEMENTE, [[6, 0], [6, 1], [6, 2]]);
    const dados = (i: number) => ({ lote: d.gramaChunks[i].lote, agua: d.margens?.[i], baseSelos: 0 });
    expect(cena.garantirChunk(6, 0, fonte, dados(0))).toBe(true);
    expect(cena.garantirChunk(6, 1, fonte, dados(1))).toBe(true);
    expect(cena.garantirChunk(6, 2, fonte, dados(2))).toBe(true);
    // Um selo no meio do chunk (6, 1): não alcança (6, 0) nem (6, 2).
    selosTeste.push({ x: 6 * 16 + 8, z: 16 + 8, raio: 3, altura: -0.8 });
    const semear = vi.spyOn(terrenoView, 'semearMargemDoChunk');
    try {
      expect(cena.soltarDadosVelhos(6, 0)).toBe(false);
      expect(cena.soltarDadosVelhos(6, 1)).toBe(true);
      expect(cena.chunkTemDados(6, 1)).toBe(false);
      expect(cena.chunkTemDados(6, 0)).toBe(true);
      // (6, 0) monta com a margem do Worker (antes: qualquer selo refazia aqui).
      for (let i = 0; i < 20 && !cena.chunkMontado(6, 0); i++) cena.passoChunks(0, [[6, 0]]);
      expect(cena.chunkMontado(6, 0)).toBe(true);
      expect(semear).toHaveBeenCalledTimes(1);
      // (6, 2), que o selo também não alcança, monta pelo último recurso com a margem do Worker.
      semear.mockClear();
      expect(cena.soltarDadosVelhos(6, 2)).toBe(false);
      cena.montarChunkJa(6, 2, fonte);
      expect(semear).toHaveBeenCalledTimes(1);
    } finally {
      semear.mockRestore();
      selosTeste.length = 0;
    }
  });
});

describe('superficieDaJanela — estático recusado', () => {
  it('sem o estático aceito, a conta inteira com copas e banhado (a mesma de sem estático)', () => {
    const { mapa, vegetacao } = janelaDeTeste(16, 16, SEMENTE);
    const est = estaticoDaJanela(mapa, {}, vegetacao);
    expect(est.superficie).toBeDefined();
    // Chave que o construtor recusa (como outro tamanho ou outra config).
    est.superficie!.chave = 'outra';
    // Os arrays estáticos são privados da `Superficie`.
    type Estaticos = { exposicao: Float32Array; lama: Float32Array; piso: Float32Array; textura: Uint8Array };
    const campos = (s: unknown): Estaticos => s as Estaticos;
    const recusada = campos(superficieDaJanela(mapa, vegetacao, est));
    const conta = campos(superficieDaJanela(mapa, vegetacao));
    expect(vegetacao.arvores.length).toBeGreaterThan(0);
    expect(recusada.exposicao).toEqual(conta.exposicao);
    expect(recusada.lama).toEqual(conta.lama);
    expect(recusada.piso).toEqual(conta.piso);
    expect(recusada.textura).toEqual(conta.textura);
    // E o aceito dá o mesmo resultado.
    const aceito = campos(superficieDaJanela(mapa, vegetacao, estaticoDaJanela(mapa, {}, vegetacao)));
    expect(aceito.exposicao).toEqual(conta.exposicao);
  });
});
