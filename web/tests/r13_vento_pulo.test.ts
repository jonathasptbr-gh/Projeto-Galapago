import { describe, expect, it } from 'vitest';
import {
  FOLHA_SOPRO, LINHAS, MAX_LINHAS, MAX_PARTICULAS, TIPO_FOLHA_SOPRO,
  VentoVisivel, type AmostraChao, type QuadroVentoVisivel,
} from '../src/sim/vento_visivel';
import { RAJADAS_MAX } from '../src/sim/vento_porte';
import { dadosDoSopro } from '../src/sim/sopro';
import { SOPRO_PULO_TESTE, rotuloSoproPulo } from '../src/testes_versao';
import dados from '../src/data/vento_visivel.json';
import dadosRaiz from '../../dados/vento_visivel.json';

const campo = (): AmostraChao => ({
  agua: false, y: 0.3, terra: 0, rocha: 0, mata: 0, campo: 1, umidade: 0, neve: 0, copa: 0,
});

/** O sopro de um pulo de (−1, 0) a (1, 0): rumo do pulo +x. */
function soproDoPulo(idade: number): Float32Array {
  const d = new Float32Array(8);
  dadosDoSopro(d, { x: -1, y: 0 }, { x: 1, y: 0 }, idade, 2.2);
  return d;
}

function quadro(sopro: Float32Array): QuadroVentoVisivel {
  return {
    dt: 1 / 60, focoX: 0, focoZ: 0, posicaoEstacao: 1, ligado: true,
    vento: { bandas: new Float32Array(RAJADAS_MAX * 4), base: 0.2, dirX: 0, dirZ: 1, sopro },
  };
}

interface Folha { x: number; y: number; z: number; giro: number; tam: number }

/** Lê as folhas do sopro vivas agora (índice → posição e giro do desenho). */
function folhas(s: VentoVisivel): Map<number, Folha> {
  const pos = new Float32Array(MAX_PARTICULAS * 3);
  const cor = new Float32Array(MAX_PARTICULAS * 4);
  const tam = new Float32Array(MAX_PARTICULAS);
  const forma = new Float32Array(MAX_PARTICULAS * 2);
  s.preencherParticulas(pos, cor, tam, forma);
  const m = new Map<number, Folha>();
  for (let i = 0; i < MAX_PARTICULAS; i++) {
    if (s.tipoDaParticula(i) !== TIPO_FOLHA_SOPRO) continue;
    expect(forma[i * 2 + 1]).toBe(1);
    m.set(i, { x: pos[i * 3], y: pos[i * 3 + 1], z: pos[i * 3 + 2], giro: forma[i * 2], tam: tam[i] });
  }
  return m;
}

/** Roda o sopro do pulo quadro a quadro e guarda cada folha ao nascer e depois. */
function rodar(quadros: number): { nasceu: Map<number, Folha>; depois: Map<number, Folha>; s: VentoVisivel } {
  const s = new VentoVisivel(13);
  const nasceu = new Map<number, Folha>();
  let idade = 0;
  for (let q = 0; q < quadros; q++) {
    idade += 1 / 60;
    s.atualizar(quadro(soproDoPulo(idade)), () => campo());
    if (idade < 0.5) for (const [i, f] of folhas(s)) if (!nasceu.has(i)) nasceu.set(i, f);
  }
  return { nasceu, depois: folhas(s), s };
}

describe('R13 — vento do pulo mais natural', () => {
  it('os números moram nos dados (as duas cópias iguais)', () => {
    expect(dados).toEqual(dadosRaiz);
    expect(MAX_LINHAS).toBe(dados.linhas.max);
    expect(LINHAS.pisoPx).toBe(dados.linhas.piso_px);
    // Em maior número que no AC12 (28).
    expect(MAX_LINHAS).toBeGreaterThan(28);
    expect(FOLHA_SOPRO.alturaNascer[0]).toBe(dados.folha_sopro.altura_nascer[0]);
    expect(FOLHA_SOPRO.tamanho[1]).toBe(dados.folha_sopro.tamanho[1]);
  });

  it('a folha nasce rente ao chão, na área do sopro', () => {
    const { nasceu, s } = rodar(30);
    expect(nasceu.size).toBeGreaterThan(3);
    expect(s.nascidasPorTipo[TIPO_FOLHA_SOPRO]).toBeGreaterThan(3);
    for (const f of nasceu.values()) {
      // Chão a 0,3: nasce entre 1 e 4 cm acima (no primeiro quadro, mal se mexeu).
      expect(f.y - 0.3).toBeGreaterThanOrEqual(FOLHA_SOPRO.alturaNascer[0] - 1e-6);
      expect(f.y - 0.3).toBeLessThan(0.08);
      expect(Math.abs(f.z)).toBeLessThan(5.5);
    }
  });

  it('as outras partículas seguem pixels quadrados (forma 0)', () => {
    const s = new VentoVisivel(4);
    const b = new Float32Array(RAJADAS_MAX * 4);
    b[1] = 1.5;
    b[2] = 1 / 8.5;
    for (let q = 0; q < 200; q++) {
      s.atualizar({ ...quadro(new Float32Array(8)), dt: 0.05, vento: { bandas: b, base: 2, dirX: 1, dirZ: 0, sopro: new Float32Array(8) } },
        () => campo());
    }
    expect(s.nascidasPorTipo[TIPO_FOLHA_SOPRO]).toBe(0);
    const forma = new Float32Array(MAX_PARTICULAS * 2).fill(9);
    s.preencherParticulas(new Float32Array(MAX_PARTICULAS * 3), new Float32Array(MAX_PARTICULAS * 4), new Float32Array(MAX_PARTICULAS), forma);
    for (let i = 0; i < MAX_PARTICULAS; i++) if (s.tipoDaParticula(i) >= 0) expect(forma[i * 2 + 1]).toBe(0);
  });

  it('botão SOPRO DO PULO AGORA', () => {
    expect(SOPRO_PULO_TESTE.avanco).toBeGreaterThan(1);
    expect(rotuloSoproPulo(0)).toBe('SOPRO DO PULO AGORA');
    expect(rotuloSoproPulo(3)).toBe('SOPRO DO PULO AGORA (3)');
  });
});
