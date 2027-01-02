/** LC5b: a ligação do que está solto na terra: quem pisa, a água, o pulo e a neve decidem se as peças respondem, e a vista guarda onde elas pararam. */
import type * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { matrizDeitada } from '../src/sim/mapa/cartao_deitado';
import { DADOS_DA_PECA, GALHO_NO_CAPIM, GRAVETO, PEDRA_SOLTA, type LoteTerra } from '../src/sim/mapa/terra_solta';
import type { EdicaoRelevo } from '../src/sim/mapa/edicao_relevo';
import { terraNua } from '../src/sim/mapa/terra_nua';
import { PE_DA_PECA } from '../src/sim/terra_solta_malha';
import { AGUA_RASA } from '../src/sim/lotes_vivos';
import { v2 } from '../src/sim/vec';
import type { Jogo, VistaDela } from '../src/sistemas/tipos';
import { criarTerraSolta } from '../src/sistemas/terra_solta';
import { criarSistemaTerra } from '../src/terra_solta_view';
import { compilar } from './apoio/shader';

const DT = 1 / 60, SEM_VENTO = { bandas: new Float32Array(64), base: 0, dirX: 1, dirZ: 0, sopro: new Float32Array(8) };

/** Cascalho no rumo dela e um graveto grosso atravessado, com ela andando em x. */
function montar() {
  const m: number[] = [], d: number[] = [], N = 40;
  for (let i = 0; i < N; i++) { matrizDeitada(m, 4 + i * 0.2, 0, 8 + ((i % 5) - 2) * 0.05, i, 0.03, 0.02, 0.025, 0, 0); d.push(PEDRA_SOLTA, 0.5, 0.5); }
  matrizDeitada(m, 8, 0, 8, Math.PI / 2, 0.25, 0.02, 0.02, 0, 0);
  d.push(GRAVETO, 0.5, 0.5, GRAVETO, 0.5, 0.5);
  m.push(...new Array<number>(16).fill(0));
  const lote: LoteTerra = { matrizes: Float32Array.from(m), dados: Float32Array.from(d), gravetos: [N, 1], baixo: 0, alto: 0 };
  expect(lote.dados.length / DADOS_DA_PECA).toBe(lote.matrizes.length / 16);
  const camera = { height: 6 }, vista = criarSistemaTerra({}), corpo = { porte: 1, pos: v2(0, 0), foraDoChao: () => lugar.noAr }, lugar = { fundura: 0, noAr: false, neve: 0, umidade: 0, laje: -Infinity, edicoes: [] as EdicaoRelevo[] };
  const sistema = criarTerraSolta({
    camera: { rig: camera }, cena: { grama: { terraSolta: vista } }, janela: { superficie: { amostrar: () => lugar }, mapa: { semente: 42 } }, mudancas: { get edicoes() { return lugar.edicoes; } },
    chao: { dentro: () => true, cena: (p: { x: number; y: number }) => ({ x: p.x, z: p.y }), leito: () => 0, lajes: { topo: () => lugar.laje }, apoioAlto: () => null, fundura: () => lugar.fundura },
  } as unknown as Jogo);
  const passo = (x: number, ar = SEM_VENTO): void => {
    corpo.pos = v2(x, 8);
    sistema.passo({ real: DT, dt: DT, tempo: 0, calendario: 0, agora: 0 }, { corpo, pousos: [{ x, z: 8 }] } as unknown as VistaDela, ar as never);
  };
  /** Atravessa a 5 u/s e espera tudo parar. */
  const atravessa = () => {
    let pico = 0, estalos = 0;
    for (let x = 3; x < 13; x += 5 * DT) { passo(x); pico = Math.max(pico, vista.movendo.visible ? vista.movendo.count : 0); estalos += sistema.estalos().length; }
    for (let t = 0; t < 4; t += DT) passo(13);
    return { pico, estalos };
  };
  return { lote, vista, lugar, camera, corpo, passo, atravessa };
}

describe('o que está solto na terra', () => {
  it('salta sob ela, também no rastro raso que a corrida deixa, e o graveto estala uma vez', () => {
    for (const fundura of [0, AGUA_RASA]) {
      const { lote, vista, lugar, atravessa } = montar();
      vista.malhas(lote, [0, 0]);
      lugar.fundura = fundura;
      const { pico, estalos } = atravessa();
      expect(pico, `${fundura}`).toBeGreaterThan(3);
      expect(estalos, `${fundura}`).toBe(1);
      // Tudo parou: a malha das que se movem some.
      expect(vista.movendo.visible).toBe(false);
    }
  });

  it('vale para todo corpo, pelo porte dele: o leve mexe o cascalho, mas não parte o graveto', () => {
    const { lote, vista, corpo, atravessa } = montar();
    vista.malhas(lote, [0, 0]);
    corpo.porte = 0.4;
    const { pico, estalos } = atravessa();
    expect(pico).toBeGreaterThan(0);
    expect(estalos).toBe(0);
  });

  it.each([['nadando', { fundura: AGUA_RASA + 0.1 }], ['no ar', { noAr: true }], ['sob a neve', { neve: 0.5 }]])('%s, nada se mexe', (_, como) => {
    const { lote, vista, lugar, atravessa } = montar(), antes = lote.matrizes.slice();
    vista.malhas(lote, [0, 0]);
    Object.assign(lugar, como);
    expect(atravessa()).toEqual({ pico: 0, estalos: 0 });
    expect(lote.matrizes).toEqual(antes);
  });

  it('o galho do capim desce com ele quando o fogo, o corte, a chuva ou a neve o baixam; as outras peças, não', () => {
    const { lote, vista } = montar(), v = compilar(vista.malhas(lote, [0, 0]).malha.material as THREE.Material);
    const trecho = v.vertexShader.slice(v.vertexShader.indexOf(`if (instanceColor.x >= ${GALHO_NO_CAPIM.toFixed(1)})`));
    for (const t of ['sobraDaQueima((modelMatrix', 'vPedraSolo.r', 'vPedraSolo.g', `transformed.y -= (instanceColor.x - ${GALHO_NO_CAPIM.toFixed(1)}) * tsDeita / max(length(instanceMatrix[1].xyz), 1e-4)`]) expect(trecho).toContain(t);
    for (const u of ['tQueima', 'uQueimaCaixa', 'uQueimaSorteia']) expect(v.uniforms[u], u).toBeDefined();
  });

  it('o galho do capim que o sopro leva pousa baixo onde não há capim, e o número dele sobe à tela com a matriz', () => {
    // A grama cheia, e a mesma com água funda, laje ou cratera; e o miolo de uma clareira ou trilha.
    const nua = Array.from({ length: 160 ** 2 }, (_, k) => [(k % 160) - 120, Math.floor(k / 160) - 120]).find(([x, z]) => [[0, 0], [0.8, 0], [-0.8, 0], [0, 0.8], [0, -0.8]].every(([a, b]) => terraNua(x + a, z + b, 42) === 1))!;
    expect(terraNua(8, 8, 42)).toBe(0);
    const cratera: EdicaoRelevo = { x: 8, z: 8, raio: 8, altura: -2 };
    for (const [nome, [cx, cz], sobre, como] of [
      ['grama', [8, 8], 0.1, {}], ['água funda', [8, 8], 0, { fundura: AGUA_RASA + 0.1 }], ['laje', [8, 8], 0, { laje: 0.001 }], ['cratera', [8, 8], 0, { edicoes: [cratera] }], ['terra nua', nua, 0, {}],
    ] as const) {
      const { lote, vista, lugar, passo } = montar(), i = 40;
      for (let k = 0; k < 41; k++) { lote.matrizes[k * 16 + 12] += cx - 8; lote.matrizes[k * 16 + 14] += cz - 8; }
      lote.dados[i * DADOS_DA_PECA] = GALHO_NO_CAPIM + 0.1;
      const { malha } = vista.malhas(lote, [Math.floor(cx / 16) * 16, Math.floor(cz / 16) * 16]), x = lote.matrizes[i * 16 + 12], versao = malha.instanceColor!.version;
      Object.assign(lugar, como);
      // Um sopro atrás do outro, até ele sair do lugar.
      for (let n = 0; n < 20 && lote.matrizes[i * 16 + 12] === x; n++) for (let k = 0; k < 200; k++) passo(30, { ...SEM_VENTO, sopro: Float32Array.of(cx - 0.4, cz, cx - 0.4, cz, k * DT, k < 60 ? 1 : 0, 5.5, 0) });
      expect(lote.matrizes[i * 16 + 12], nome).not.toBe(x);
      expect(lote.matrizes[i * 16 + 13], nome).toBeCloseTo(sobre - PE_DA_PECA * 0.02, 2);
      expect(lote.dados[i * DADOS_DA_PECA], nome).toBeCloseTo(GALHO_NO_CAPIM + sobre, 3);
      expect(malha.instanceColor!.version).toBeGreaterThan(versao);
      expect(malha.instanceColor!.updateRanges.some((r) => r.start === i * DADOS_DA_PECA && r.count === DADOS_DA_PECA)).toBe(true);
    }
  });

  it('de longe a peça é mais simples, no mesmo lugar e numa chamada; quem entra depois também', () => {
    const { lote, vista, camera, passo } = montar(), { malha } = vista.malhas(lote, [0, 0]), perto = malha.geometry, tri = (m: typeof malha): number => m.geometry.getAttribute('position').count / 3;
    const cheia = tri(malha);
    camera.height = 18.75;
    passo(3);
    expect(tri(malha)).toBeLessThan(0.6 * cheia);
    expect(vista.malhas(structuredClone(lote), [16, 0]).malha.geometry).toBe(malha.geometry);
    camera.height = 6;
    passo(3);
    expect(malha.geometry).toBe(perto);
  });

  it('a peça que foi parar fora da caixa do chunk a estica: senão sumiria na borda da tela', () => {
    const { lote, vista, corpo, passo } = montar();
    // Até a divisa do chunk, e o maior corpo correndo para fora dele.
    for (let i = 0; i < 41; i++) lote.matrizes[i * 16 + 12] += 4.1;
    corpo.porte = 1.7;
    const { malha } = vista.malhas(lote, [0, 0]), de = malha.boundingBox!.max.x;
    for (let x = 9; x < 20; x += 6 * DT) passo(x);
    for (let t = 0; t < 4; t += DT) passo(20);
    const xs = Array.from({ length: 41 }, (_, i) => lote.matrizes[i * 16 + 12]);
    expect(Math.max(...xs)).toBeGreaterThan(de);
    expect(malha.boundingBox!.max.x).toBeGreaterThanOrEqual(Math.max(...xs));
  });

  it('fica onde parou: sobem só as matrizes que mudaram, e o chunk que volta vem como ficou', () => {
    const { lote, vista, atravessa } = montar(), nascido = structuredClone(lote), { malha, soltar } = vista.malhas(lote, [0, 0]), versao = malha.instanceMatrix.version;
    atravessa();
    expect(malha.instanceMatrix.version).toBeGreaterThan(versao);
    const mexidas = Array.from({ length: lote.matrizes.length / 16 }, (_, i) => i).filter((i) => lote.matrizes[i * 16 + 12] !== nascido.matrizes[i * 16 + 12]);
    expect(mexidas.length).toBeGreaterThan(3);
    for (const i of mexidas) expect(malha.instanceMatrix.updateRanges.some((r) => r.start === i * 16 && r.count === 16)).toBe(true);
    const ficou = lote.matrizes.slice();
    soltar();
    vista.malhas(nascido, [0, 0]);
    expect(nascido.matrizes).toEqual(ficou);
  });
});
