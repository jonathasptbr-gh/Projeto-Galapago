import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { ESCALA_ESTILO, LEITURA_PADRAO, estiloImagemPedido, travarNaGrade } from '../src/estilo_imagem';

describe('estudo PX: estilo de imagem atrás de ?estilo=', () => {
  it('sem parâmetro (ou com nome desconhecido) não liga nada', () => {
    expect(estiloImagemPedido('')).toBeNull();
    expect(estiloImagemPedido('?perf=1&semente=42')).toBeNull();
    expect(estiloImagemPedido('?estilo=aquarela')).toBeNull();
  });

  it('lê o estilo e as opções combináveis', () => {
    expect(estiloImagemPedido('?estilo=pixel3&perf=1')).toEqual({ nome: 'pixel3', paleta: false, alfa: null, trava: true });
    expect(estiloImagemPedido('?estilo=pixel4&paleta=1&alfa=a2c&trava=0')).toEqual({ nome: 'pixel4', paleta: true, alfa: 'a2c', trava: false });
    expect(estiloImagemPedido('?estilo=pintura&alfa=0.5')!.alfa).toBe(0.5);
    expect(estiloImagemPedido('?estilo=pintura&alfa=7')!.alfa).toBeNull();
    expect(ESCALA_ESTILO.pixel4).toBe(25);
  });

  it('a câmera travada cai no texel de baixo e o resto fica entre 0 e 1', () => {
    const g = travarNaGrade(10.3, 0.25);
    expect(g.indice).toBe(41);
    expect(g.travada).toBeCloseTo(10.25, 9);
    expect(g.resto).toBeCloseTo(0.2, 9);
    const n = travarNaGrade(-0.1, 0.25);
    expect(n.indice).toBe(-1);
    expect(n.resto).toBeCloseTo(0.6, 9);
  });

  it('o trecho do passe final que o estilo troca continua no render.ts', () => {
    const fonte = readFileSync(new URL('../src/render.ts', import.meta.url), 'utf8');
    expect(fonte.split(LEITURA_PADRAO).length - 1).toBe(1);
    expect(fonte).toContain('gl_FragColor = vec4(srgb, 1.0);');
  });
});
