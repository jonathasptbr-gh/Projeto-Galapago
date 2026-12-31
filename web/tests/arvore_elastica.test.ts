import { describe, expect, it } from 'vitest';
import { SOPRO_VIDA, SOPRO_VIDA_ARVORE, dadosDoSopro, soproEm } from '../src/sim/sopro';

// B41: o uniforme do sopro fica vivo até a árvore voltar (SOPRO_VIDA_ARVORE);
// a árvore em si responde pelo campo de vento das árvores (B50c,
// `sim/vento_arvores`, testado em `arvore_vento_acumula` e `arvore_sopro_sem_parada`).

const FORCA = 2.2;
const A = { x: 10, y: 10 };
const B = { x: 13, y: 10 };

function sopro(idade: number): Float32Array {
  const d = new Float32Array(8);
  dadosDoSopro(d, A, B, idade, FORCA);
  return d;
}

describe('o sopro vive até a árvore voltar', () => {
  it('a grama não muda: a onda some em SOPRO_VIDA mesmo com o uniforme vivo até a árvore voltar', () => {
    expect(SOPRO_VIDA_ARVORE).toBeGreaterThan(SOPRO_VIDA);
    expect(sopro(SOPRO_VIDA + 0.5)[5]).toBeCloseTo(FORCA, 5);
    expect(soproEm(sopro(SOPRO_VIDA + 0.1), 11.5, 11)).toEqual({ x: 0, z: 0 });
    expect(sopro(SOPRO_VIDA_ARVORE)[5]).toBe(0);
  });
});
