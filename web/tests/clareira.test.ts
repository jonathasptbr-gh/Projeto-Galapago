import { describe, expect, it } from 'vitest';
import {
  atualizarZona,
  contarAtivos,
  criarAtivos,
  distanciaSegmento2D,
} from '../src/sim/clareira';

describe('clareira — seleção de polígonos pelo caminho', () => {
  const linha = (xs: number[]) => xs.map((x) => ({ centro: [x, 0] as [number, number] }));

  it('distância ao segmento 2D: linha, ponta e degenerado', () => {
    // Segmento vertical em x=0, de z=0 a z=10.
    expect(distanciaSegmento2D(0, 5, 0, 0, 0, 10)).toBe(0);
    expect(distanciaSegmento2D(3, 5, 0, 0, 0, 10)).toBeCloseTo(3, 6);
    // Fora da ponta: a distância é ao ponto da ponta, não à reta infinita.
    expect(distanciaSegmento2D(3, 12, 0, 0, 0, 10)).toBeCloseTo(Math.hypot(3, 2), 6);
    // Segmento degenerado vira distância ao ponto.
    expect(distanciaSegmento2D(3, 4, 0, 0, 0, 0)).toBe(5);
  });

  it('abre os polígonos dentro do raio do segmento câmera→animal', () => {
    const poligonos = linha([-3, -2, -1, 0, 1, 2, 3]);
    const ativos = criarAtivos(poligonos.length);
    const mudou = atualizarZona(poligonos, ativos, 0, 10, 0, 0, 1.2, 0.25);
    expect(mudou).toBe(true);
    expect(Array.from(ativos)).toEqual([0, 0, 1, 1, 1, 0, 0]);
    expect(contarAtivos(ativos)).toBe(3);
    // Sem mudança, devolve false e não mexe.
    expect(atualizarZona(poligonos, ativos, 0, 10, 0, 0, 1.2, 0.25)).toBe(false);
  });

  it('histerese: entra em raio, só sai acima de raio·(1+h)', () => {
    const poligonos = linha([1]);
    const ativos = criarAtivos(1);
    // Segmento em x=0 → distância 1 < 1,2: abre.
    atualizarZona(poligonos, ativos, 0, 10, 0, 0, 1.2, 0.25);
    expect(ativos[0]).toBe(1);
    // Segmento desloca −0,4 → distância 1,4 (abaixo de 1,5): continua aberto.
    atualizarZona(poligonos, ativos, -0.4, 10, -0.4, 0, 1.2, 0.25);
    expect(ativos[0]).toBe(1);
    // Desloca −0,6 → distância 1,6 (acima de 1,5): fecha.
    atualizarZona(poligonos, ativos, -0.6, 10, -0.6, 0, 1.2, 0.25);
    expect(ativos[0]).toBe(0);
    // Voltando a 1,4, NÃO reabre: a entrada exige ≤ 1,2.
    atualizarZona(poligonos, ativos, -0.4, 10, -0.4, 0, 1.2, 0.25);
    expect(ativos[0]).toBe(0);
    // Em 1,0, reabre.
    atualizarZona(poligonos, ativos, 0, 10, 0, 0, 1.2, 0.25);
    expect(ativos[0]).toBe(1);
  });

  it('o caminho acompanha a câmera: girar o segmento troca os polígonos', () => {
    // Polígonos numa cruz: um no eixo z e um no eixo x.
    const poligonos = [
      { centro: [0, 5] as [number, number] },
      { centro: [5, 0] as [number, number] },
    ];
    const ativos = criarAtivos(2);
    // Câmera ao norte: abre o de cima.
    atualizarZona(poligonos, ativos, 0, 10, 0, 0, 1.2, 0.2);
    expect(Array.from(ativos)).toEqual([1, 0]);
    // Câmera a leste: abre o da direita e fecha o de cima.
    atualizarZona(poligonos, ativos, 10, 0, 0, 0, 1.2, 0.2);
    expect(Array.from(ativos)).toEqual([0, 1]);
  });

  it('config inválida não estoura nem abre tudo', () => {
    const poligonos = linha([0, 1, 2]);
    const ativos = criarAtivos(3);
    expect(atualizarZona(poligonos, ativos, 0, 0, 0, 0, Number.NaN, 0.2)).toBe(false);
    expect(atualizarZona(poligonos, ativos, 0, 0, 0, 0, -5, 0.2)).toBe(false);
    expect(contarAtivos(ativos)).toBe(0);
  });
});
