import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import type { ChunkCena } from '../src/montagem_chunk';
import { gerarVegetacaoDaJanela, origemDoSelo } from '../src/mundo_chunks';
import { NOMES_JOBS } from '../src/registro_desempenho';
import { TAMANHO_CHUNK } from '../src/sim/mapa/campo';
import type { DadosDoChunk } from '../src/sim/mapa/dados_chunk';
import type { EdicaoRelevo } from '../src/sim/mapa/edicao_relevo';
import { gerarJanela } from '../src/sim/mapa/janela';
import { prepararJanela } from '../src/sim/mapa/preparo';
import { resumoDaFlora } from '../src/sim/flora_plano';
import { floraDoJogo } from './apoio/flora';
import { montagemDeTeste } from './apoio/montagem_node';

/** Um chunk montado sozinho: o que entra na cena, em que ordem, e o que sai com ele. */
describe('a montagem de um chunk', () => {
  const S = 42, o = origemDoSelo(S), mapa = gerarJanela(o[0], o[1], S), fonte = { mapa, vegetacao: gerarVegetacaoDaJanela(mapa) };
  /** O chunk do meio da janela do início: tem lago ou rio, flora, moitas e grama. */
  const cx = o[0] / TAMANHO_CHUNK + 2, cz = o[1] / TAMANHO_CHUNK + 2;
  const selos: EdicaoRelevo[] = [], criar = montagemDeTeste(selos);
  const dados = (): DadosDoChunk => {
    const d = prepararJanela(o[0], o[1], S, [[cx, cz]], [], resumoDaFlora(floraDoJogo()));
    return { lote: d.gramaChunks[0].lote, agua: d.margens![0], flora: d.floras![0], baseSelos: 0 };
  };
  const montar = (c: ChunkCena): ChunkCena => {
    while (!c.passoJob());
    return c;
  };
  const malhas = (c: ChunkCena): THREE.Mesh[] => {
    const l: THREE.Mesh[] = [];
    c.grupo.traverse((m) => { if ((m as THREE.Mesh).isMesh) l.push(m as THREE.Mesh); });
    return l;
  };
  /** Cada malha com os números dela. */
  const retrato = (c: ChunkCena) => malhas(c).map((m) => [m.name, m.geometry.getAttribute('position').array, (m as THREE.InstancedMesh).instanceMatrix?.array]);

  it('os jobs andam na ordem de `NOMES_JOBS`, e cada parte entra na cena na sua vez (a ordem do desenho)', () => {
    expect(NOMES_JOBS).toEqual(['regiao', 'relevo', 'margem', 'malha', 'casca', 'lamina', 'flora', 'plantio', 'grama', 'medidas', 'cortes', 'subida']);
    const c = criar(cx, cz, fonte, new Map()), entrou: string[] = [];
    while (!c.pronto) {
      const job = NOMES_JOBS[c.proximoJob], n = c.grupo.children.length;
      c.passoJob();
      for (const f of c.grupo.children.slice(n)) entrou.push(`${job}: ${f.name}`);
    }
    expect(entrou).toEqual(['malha: terreno_gerado', 'casca: relevo', 'lamina: lago_rio', 'flora: flora_detalhada', 'flora: sombra-moita-beira', 'grama: grama']);
  }, 60_000);

  it('com os dados do Worker ou sem eles, o chunk é o mesmo', () => {
    const daqui = montar(criar(cx, cz, fonte, new Map())), dele = montar(criar(cx, cz, fonte, new Map(), { ...dados(), temDados: true }));
    expect(retrato(dele)).toEqual(retrato(daqui));
    expect([dele.caidas, dele.colisoresCorpo, dele.obstaculosAgua, dele.abrigos]).toEqual([daqui.caidas, daqui.colisoresCorpo, daqui.obstaculosAgua, daqui.abrigos]);
  }, 60_000);

  it('o descarte solta tudo o que o chunk criou, uma vez, e pode repetir', () => {
    const outro = montar(criar(cx, cz, fonte, new Map())), c = montar(criar(cx, cz, fonte, new Map()));
    // O que os dois chunks dividem é do sistema: não morre com um deles.
    const doSistema = new Set(malhas(outro).map((m) => m.geometry));
    // O buffer das instâncias sai com a `InstancedMesh`; a gêmea divide o da dona, e basta uma soltar.
    const soltas = new Map<object, number>(), meus = new Map<object, string>();
    const conferir = (dono: THREE.EventDispatcher<{ dispose: object }>, buffer: object, nome: string): void => {
      meus.set(buffer, nome);
      dono.addEventListener('dispose', () => soltas.set(buffer, (soltas.get(buffer) ?? 0) + 1));
    };
    for (const m of malhas(c)) {
      const inst = m as THREE.InstancedMesh;
      if (!doSistema.has(m.geometry) && !meus.has(m.geometry)) conferir(m.geometry, m.geometry, `geometria de ${m.name}`);
      if (inst.isInstancedMesh) conferir(inst as never, inst.instanceMatrix, m.name);
    }
    expect(meus.size).toBeGreaterThan(5);
    for (const passo of c.passosDescarte()) passo();
    expect([...meus].filter(([x]) => !soltas.has(x)).map(([, nome]) => nome)).toEqual([]);
    const primeira = [...soltas.values()];
    for (const passo of c.passosDescarte()) passo();
    expect([...soltas.values()]).toEqual(primeira);
    expect([c.flora, c.grama, c.relevo, c.caidas, c.abrigos]).toEqual([null, null, null, [], []]);
  }, 60_000);

  it('os dados só trocam antes do primeiro job; o selo que alcança o chunk os solta', () => {
    const c = criar(cx, cz, fonte, new Map(), { ...dados(), temDados: true });
    expect([c.temDados, c.plantado, c.soltarDadosVelhos()]).toEqual([true, true, false]);
    selos.push({ x: cx * TAMANHO_CHUNK + 8, z: cz * TAMANHO_CHUNK + 8, raio: 3, altura: 0.8 });
    try {
      expect([c.soltarDadosVelhos(), c.temDados, c.plantado]).toEqual([true, false, false]);
      expect(c.receberDados({ ...dados(), baseSelos: 1 })).toBe(true);
      c.passoJob();
      expect([c.receberDados(dados()), c.soltarDadosVelhos(), c.temDados]).toEqual([false, false, true]);
    } finally {
      selos.length = 0;
    }
  }, 60_000);
});
