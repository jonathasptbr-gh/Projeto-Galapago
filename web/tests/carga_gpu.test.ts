import { createHash } from 'node:crypto';
import type * as THREE from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CargaFixa, definicaoDaCarga } from '../src/carga_gpu';
import { RAJADA, cargaDe, cargaPlena, relogioDe } from '../src/sim/potencial';

/**
 * Uma GPU de mentira com relógio: cada desenho custa trabalho / relógio, o tempo só anda na leitura do pixel, e o
 * envio leva um tanto fixo na CPU.
 */
function gpuFalsa(relogio: number, cargaMs = 2) {
  let agora = 0, fila = 0, alvo: unknown = 'tela', montados = 0;
  vi.spyOn(performance, 'now').mockImplementation(() => agora);
  const ler = (): void => { agora += fila / relogio + 0.4; fila = 0; };
  const renderer = {
    getRenderTarget: () => alvo, setRenderTarget: (a: unknown) => { alvo = a; }, render: () => { montados++; fila += cargaMs; },
    getContext: () => ({ readPixels: ler }),
  } as unknown as THREE.WebGLRenderer;
  return { renderer, alvo: () => alvo, desenhos: () => montados };
}

afterEach(() => { vi.restoreAllMocks(); });

describe('a carga fixa', () => {
  it('é a mesma em toda versão do jogo: mudar um número dela pede outra assinatura aqui, e perde a régua dos resultados antigos', () => {
    const d = definicaoDaCarga(), h = createHash('sha256');
    h.update(JSON.stringify([d.textos, d.numeros])).update(d.ruido);
    expect(h.digest('hex').slice(0, 16)).toBe('7a9b94afe7990c05');
  });

  it('devolve o alvo do jogo, e a amostra não monta nada: só desenha', () => {
    const g = gpuFalsa(1), c = new CargaFixa(() => g.renderer);
    c.preparar();
    const pecas = (c as unknown as { pecas: object }).pecas, antes = g.desenhos();
    expect(c.amostra()).toBeCloseTo(2, 6);
    expect(c.amostra()).toBeCloseTo(2, 6);
    expect(g.desenhos() - antes).toBe(2 * (1 + 1 + RAJADA));
    expect((c as unknown as { pecas: object }).pecas).toBe(pecas);
    expect(g.alvo()).toBe('tela');
  });

  it('cada desenho lê o anterior, no outro alvo: nenhum pode ser pulado', () => {
    const g = gpuFalsa(1), c = new CargaFixa(() => g.renderer);
    c.preparar();
    const { material, alvos } = (c as unknown as { pecas: { material: THREE.RawShaderMaterial; alvos: THREE.WebGLRenderTarget[] } }).pecas, vistos: unknown[] = [];
    g.renderer.render = () => { vistos.push(g.alvo()); expect(material.uniforms.tAnterior.value).toBe(alvos.find((a) => a !== g.alvo())!.texture); };
    c.amostra();
    for (let i = 1; i < vistos.length; i++) expect(vistos[i]).not.toBe(vistos[i - 1]);
  });

  it('sem amostra que preste não há relógio', () => {
    expect(cargaDe([])).toBeNull();
    expect(cargaDe([0, 0, 0, 0])).toBeNull();
    expect(cargaDe([0, 0, 2, 4])).toBe(3);
    // A que não mediu leva o par inteiro: metade de 4 seria um relógio que não existe.
    expect(cargaDe([4, 4, 4, 4, 0, 4, 0, 4])).toBe(4);
    expect(cargaDe([0, 4])).toBeNull();
    expect(cargaDe([4, 4, 6, 6])).toBe(5);
    expect(cargaPlena([null, undefined, 3, 2])).toBe(2);
    // Uma medida ruim sozinha não vira a régua da rodada.
    expect(cargaPlena([4.1, 1, 8, 4])).toBe(4);
    expect(cargaPlena([null])).toBeNull();
    expect(relogioDe(null, 2)).toBeNull();
  });
});

describe('o relógio simulado', () => {
  /** A carga medida como nas etapas da GPU, num relógio parado. */
  const medir = (relogio: number): number => {
    const g = gpuFalsa(relogio), c = new CargaFixa(() => g.renderer), carga = cargaDe(c.serie(4))!;
    vi.restoreAllMocks();
    return carga;
  };
  it('a carga leva o dobro no relógio metade, e o relógio de cada medida sai na régua da rodada', () => {
    const cargas = [medir(1), medir(0.5), medir(1)], plena = cargaPlena(cargas);
    expect(cargas.map((c) => Number(c.toFixed(6)))).toEqual([2, 4, 2]);
    expect(cargas.map((c) => Number(relogioDe(c, plena)!.toFixed(6)))).toEqual([1, 0.5, 1]);
  });
  it('uma só medida no relógio alto não vira a régua: ela é que passa de 1', () => {
    const cargas = [2, 3.4, 3.4, 3.4];
    expect(relogioDe(2, cargaPlena(cargas))).toBeCloseTo(1.7, 6);
  });
});
