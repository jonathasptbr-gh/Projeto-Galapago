import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { criarNoAr } from '../src/sistemas/no_ar';
import type { Jogo } from '../src/sistemas/tipos';
import type { Baque, Salto } from '../src/sim/baque';
import type { VisitaCaido } from '../src/sim/golpeado';
import { chaoDoVento } from './apoio/chao_do_vento';

const FORTE = { bandas: Float32Array.from([0, 1.6, 1e-9, 0, ...new Array(12).fill(0)]), base: 0.2, dirX: 1, dirZ: 0, sopro: new Float32Array(8) };
const PARADO = { ...FORTE, bandas: new Float32Array(16), base: 0 };

function montar(o: { grama?: boolean; laje?: number; agua?: boolean; baques?: Baque[]; tombos?: number[]; vento?: typeof FORTE } = {}) {
  const palco = new THREE.Scene();
  const noAr = criarNoAr({
    palco, camera: { rig: { focus: new THREE.Vector3() } }, cena: { grama: { quenteEm: () => 0, coberto: () => o.grama ?? false } },
    chao: {
      materia: () => chaoDoVento({ campo: 1, agua: o.agua ?? false }), lajes: { topo: () => o.laje ?? -Infinity },
      dentro: () => true, comLaje: () => o.laje ?? 0,
    },
    corte: { baques: () => o.baques ?? [] },
    fauna: { caidos: (visita: VisitaCaido) => (o.tombos ?? []).forEach((v) => visita(1, 1, 0, v)) },
    flora: { copa: () => 0, queda: () => ({ intensidade: 0, copas: [] }) },
  } as unknown as Jogo);
  const passo = (s: number): ReturnType<typeof noAr.quantos> => {
    for (let i = 0; i < s * 60; i++) noAr.passo({ real: 1 / 60, dt: 1 / 60, tempo: 0, calendario: 0, agora: 0 }, { posicaoEstacao: 1 } as never, o.vento ?? FORTE, []);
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
  it('as gotas do sinal do elemento saem no quadro em que chegam, todas, caem e somem', () => {
    const { noAr } = montar(), passo = (gotas: Salto[]) => noAr.passo({ real: 1 / 60, dt: 1 / 60, tempo: 0, calendario: 0, agora: 0 }, { posicaoEstacao: 1 } as never, FORTE, gotas);
    passo(Array.from({ length: 34 }, () => ({ x: 0, y: 1, z: 0, chao: 0, vx: 1, vy: 2, vz: 0 })));
    expect(noAr.quantos().doCorpo).toBe(34);
    for (let k = 0; k < 120; k++) passo([]);
    expect(noAr.quantos().doCorpo).toBe(0);
  });
  it('o baque de uma árvore solta folhas, gravetos e poeira uma vez; no Artístico, metade; na água, gotas e nenhuma poeira', () => {
    const baque: Baque = { x: -4, z: 0, x1: 4, z1: 0, raio: 0.3, copa: { x: 2, z: 0, a: 2, b: 1, folhagem: 0, folhas: 1 } };
    const bate = (o: Parameters<typeof montar>[0], artistico = false) => {
      const baques: Baque[] = [], { noAr, passo } = montar({ ...o, baques });
      if (artistico) noAr.tela({ modo: 'artistico', largura: 1, altura: 1, toque: true });
      passo(1 / 60);
      baques.push(baque);
      passo(1 / 60);
      baques.length = 0;
      return passo(2 / 60);
    };
    const cheio = bate({ grama: true }), metade = bate({ grama: true }, true);
    for (const k of ['folhasDoBaque', 'gravetos', 'poeiraDoBaque'] as const) {
      expect(cheio[k], k).toBeGreaterThan(8);
      expect(metade[k] / cheio[k], k).toBeCloseTo(0.5, 1);
    }
    expect(bate({ agua: true })).toMatchObject({ poeiraDoBaque: 0 });
    expect(bate({ agua: true }).gotas).toBeGreaterThan(8);
  });
  it('o bicho jogado levanta capim e pó no quadro em que bate; na água, gotas; quem só está caído, nada', () => {
    const bate = (o: Parameters<typeof montar>[0], v: number) => {
      const tombos: number[] = [], { passo } = montar({ ...o, tombos, vento: PARADO });
      passo(1 / 60);
      tombos.push(v);
      passo(1 / 60);
      tombos[0] = 0;
      const { folhasDoBaque, poeiraDoBaque, gotas } = passo(2 / 60);
      return { folhasDoBaque, poeiraDoBaque, gotas };
    };
    const cheio = bate({ grama: true }, 3.4);
    expect([cheio.folhasDoBaque > 8, cheio.poeiraDoBaque > 2, cheio.gotas]).toEqual([true, true, 0]);
    expect(bate({ agua: true }, 3.4)).toEqual({ folhasDoBaque: 0, poeiraDoBaque: 0, gotas: 10 });
    expect(bate({ grama: true }, 0)).toEqual({ folhasDoBaque: 0, poeiraDoBaque: 0, gotas: 0 });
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
