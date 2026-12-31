import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { criarNoAr } from '../src/sistemas/no_ar';
import type { Jogo } from '../src/sistemas/tipos';
import { chaoDoVento } from './apoio/chao_do_vento';

const FORTE = { bandas: Float32Array.from([0, 1.6, 1e-9, 0, ...new Array(12).fill(0)]), base: 0.2, dirX: 1, dirZ: 0, sopro: new Float32Array(8) };

function montar(o: { grama?: boolean; laje?: number; agua?: boolean } = {}) {
  const palco = new THREE.Scene();
  const noAr = criarNoAr({
    palco, camera: { rig: { focus: new THREE.Vector3() } }, cena: { grama: { quenteEm: () => 0, coberto: () => o.grama ?? false } },
    chao: {
      materia: () => chaoDoVento({ campo: 1, agua: o.agua ?? false }), lajes: { topo: () => o.laje ?? -Infinity },
      dentro: () => true, comLaje: () => o.laje ?? 0,
    },
    flora: { copa: () => 0, queda: () => ({ intensidade: 0, copas: [] }) },
  } as unknown as Jogo);
  const passo = (s: number): ReturnType<typeof noAr.quantos> => {
    for (let i = 0; i < s * 60; i++) noAr.passo({ real: 1 / 60, dt: 1 / 60, tempo: 0, calendario: 0, agora: 0 }, { posicaoEstacao: 1 } as never, FORTE);
    return noAr.quantos();
  };
  return { noAr, passo };
}

describe('o que o vento leva do chão do jogo', () => {
  it('o campo pelado dá poeira, e o com grama, folhas', () => {
    expect(montar().passo(4)).toMatchObject({ capim: 0, gotas: 0, pedrinhas: 0 });
    expect(montar().passo(4).fios).toBeGreaterThan(3);
    expect(montar({ grama: true }).passo(4).fios).toBe(0);
    expect(montar({ grama: true }).passo(4).capim).toBeGreaterThan(10);
  });
  it('em cima da laje é rocha, mesmo com água por baixo', () => {
    const q = montar({ grama: true, laje: 2, agua: true }).passo(4);
    expect(q).toMatchObject({ capim: 0, gotas: 0 });
    expect(q.pedrinhas).toBeGreaterThan(0);
  });
  it('no Artístico não há pedrinhas, e sai metade do capim', () => {
    const simples = (o: Parameters<typeof montar>[0]) => {
      const { noAr, passo } = montar(o);
      noAr.tela({ modo: 'artistico', largura: 1, altura: 1, toque: true });
      return passo(4);
    };
    expect(simples({ laje: 2 }).pedrinhas).toBe(0);
    expect(simples({ grama: true }).capim).toBeLessThan(0.65 * montar({ grama: true }).passo(4).capim);
  });
});
