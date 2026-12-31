import { afterAll, describe, expect, it, vi } from 'vitest';
import type * as THREE from 'three';
import { Group } from 'three';
import { prepararJanela } from '../src/sim/mapa/preparo';
import * as terrenoView from '../src/terreno_relevo_view';
import { estaticoDaJanela } from '../src/sim/mapa/estatico_janela';
import type { EdicaoRelevo } from '../src/sim/mapa/edicao_relevo';
import { chunksDeOrigem } from '../src/coordenador_fila';
import { superficieDaJanela, type CenaJanela } from '../src/mundo_chunks';
import { adiantarRecorteGrama } from '../src/recorte_grama';
import { SUBIDA_POR_QUADRO_BYTES, definirSubida, novoQuadroDaSubida } from '../src/subida_adiantada';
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

describe('cena — montagem por chunk', () => {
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
    const subidas: THREE.Mesh[] = [], foram = new Set<unknown>();
    let noQuadro: number[] = [], quadros = 0;
    const bytes = (m: THREE.Mesh): number => {
      let n = 0;
      for (const a of [m.geometry.index, ...Object.values(m.geometry.attributes), matriz(m), (m as THREE.InstancedMesh).instanceColor] as Array<THREE.BufferAttribute | null | undefined>) {
        // Os atributos intercalados da margem dividem um buffer, que sobe uma vez.
        const dono = (a as unknown as THREE.InterleavedBufferAttribute | null)?.data ?? a;
        if (!a || !dono || foram.has(dono)) continue;
        foram.add(dono);
        n += a.array.byteLength;
      }
      return n;
    };
    const matriz = (o: THREE.Object3D): unknown => (o as THREE.InstancedMesh).instanceMatrix;
    definirSubida((ms) => { subidas.push(...ms); noQuadro.push(...ms.map(bytes).filter((n) => n > 0)); });
    for (let i = 0; i < 400 && !cena.chunkMontado(5, 1); i++) {
      noQuadro = [];
      novoQuadroDaSubida();
      // Duas chamadas no quadro, como com um chunk urgente.
      cena.passoChunks(i % 2 ? 0 : 1000, [[5, 1]]);
      cena.passoChunks(i % 2 ? 0 : 1000, [[5, 2], [5, 1]]);
      if (noQuadro.length > 0) quadros++;
      if (noQuadro.length > 1) expect(noQuadro.reduce((a, b) => a + b)).toBeLessThanOrEqual(SUBIDA_POR_QUADRO_BYTES);
    }
    definirSubida(null);
    expect(quadros).toBeGreaterThan(1);
    expect(new Set(subidas).size).toBe(subidas.length);
    expect(naTela(cena, 5, 1)).toBe(false);
    let raiz: THREE.Object3D = subidas[0];
    while (raiz.parent) raiz = raiz.parent;
    expect(raiz.name).toBe('chunk:5,1');
    const visiveis: THREE.Object3D[] = [];
    raiz.traverseVisible((o) => void ((o as THREE.Mesh).isMesh && visiveis.push(o)));
    // Todas, menos a gêmea do pré-passe, que divide os buffers com a dona.
    const gemeas = visiveis.filter((o) => o.name.endsWith(':pre'));
    expect(gemeas.length).toBeGreaterThan(0);
    expect(new Set(visiveis.filter((o) => !subidas.includes(o as THREE.Mesh)))).toEqual(new Set(gemeas));
    for (const g of gemeas) {
      const dona = subidas.find((m) => matriz(m) === matriz(g))!;
      for (const a of Object.values((g as THREE.Mesh).geometry.attributes)) expect(Object.values(dona.geometry.attributes)).toContain(a);
    }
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

  it('chunk largado com a grama pela metade solta as malhas que já tinham nascido', async () => {
    const { cena } = await cenaDoBoot();
    const longe = janelaDeTeste(160, 0, SEMENTE), viz = leste(), d = prepararJanela(160, 0, SEMENTE, [[12, 1]]);
    cena.garantirChunk(12, 1, { mapa: longe.mapa, vegetacao: longe.vegetacao }, { lote: d.gramaChunks[0].lote, agua: d.margens?.[0], baseSelos: 0 });
    const feitas: THREE.Object3D[] = [], somou = Group.prototype.add;
    Group.prototype.add = function (this: THREE.Group, ...o: THREE.Object3D[]) { feitas.push(...o); return somou.apply(this, o); } as typeof somou;
    // Cada olhada no relógio gasta o prazo do passo: um pedaço por chamada.
    let ms = performance.now();
    const relogio = vi.spyOn(performance, 'now').mockImplementation(() => (ms += 5)), vivas = (): THREE.Object3D[] => feitas.filter((m) => adiantarRecorteGrama(m));
    try {
      for (let k = 0; k < 2000 && vivas().length < 2; k++) cena.passoChunks(0, [[12, 1]]);
      const meio = vivas();
      expect(meio.length).toBe(2);
      expect(cena.chunkMontado(12, 1)).toBe(false);
      cena.descartarConteudo(cena.preparar(viz.mapa, viz.mundo, { vegetacao: viz.vegetacao, gramaChunks: [] }));
      cena.processarDescarte(Infinity);
      expect(meio.filter((m) => adiantarRecorteGrama(m)).length).toBe(0);
    } finally {
      Group.prototype.add = somou;
      relogio.mockRestore();
    }
  });
});

describe('cena — dados do Worker e selos', () => {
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
      // Sem prazo: com ele, a conta de passos muda com a máquina, e o servidor lento não montava em 20.
      for (let i = 0; i < 20 && !cena.chunkMontado(6, 0); i++) cena.passoChunks(Infinity, [[6, 0]]);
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
