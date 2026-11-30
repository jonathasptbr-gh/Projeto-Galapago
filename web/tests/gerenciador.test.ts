import { describe, expect, it } from 'vitest';
import {
  LARGURA_JANELA,
  MUNDO_CELULAS,
  SEMENTE_MUNDO,
  TAMANHO_CHUNK,
} from '../src/sim/mapa/campo';
import { GerenciadorJanela } from '../src/sim/mapa/gerenciador';
import { indicePesoJanela, type MapaGerado } from '../src/sim/mapa/janela';

const ORIGEM_MINIMA = -MUNDO_CELULAS / 2;
const ORIGEM_MAXIMA = MUNDO_CELULAS / 2 - LARGURA_JANELA;

function alturasDe(mapa: MapaGerado): number[][] {
  const alturas = mapa.alturas;
  if (!alturas) throw new Error('janela sem alturas');
  return alturas;
}

describe('GerenciadorJanela', () => {
  it('nasce na origem pedida, com a janela gerada e deslocamento zero', () => {
    const gerente = new GerenciadorJanela(-64, 32);
    expect(gerente.origem).toEqual([-64, 32]);
    expect(gerente.semente).toBe(SEMENTE_MUNDO);
    expect(gerente.mapa.origem).toEqual([-64, 32]);
    expect(gerente.mapa.semente).toBe(SEMENTE_MUNDO);
    expect(gerente.mapa.largura).toBe(LARGURA_JANELA);
    expect(gerente.deslocamento).toEqual([0, 0]);
  });

  it('atualizar(5, 40) desloca um chunk para -x: o jogador local passa a 21', () => {
    const gerente = new GerenciadorJanela(0, 0);
    const antes = gerente.mapa;

    expect(gerente.atualizar(5, 40)).toBe(true);

    expect(gerente.origem).toEqual([-TAMANHO_CHUNK, 0]);
    expect(gerente.deslocamento).toEqual([-TAMANHO_CHUNK, 0]);
    expect(gerente.mapa).not.toBe(antes);
    expect(gerente.mapa.origem).toEqual([-TAMANHO_CHUNK, 0]);
    // A janela andou -16; a mesma célula local 5 agora é a 21.
    expect(5 - gerente.deslocamento[0]).toBe(21);
  });

  it('atualizar(75, 40) desloca um chunk para +x e rebasear subtrai 512 px', () => {
    const gerente = new GerenciadorJanela(0, 0);

    expect(gerente.atualizar(75, 40)).toBe(true);

    expect(gerente.origem).toEqual([TAMANHO_CHUNK, 0]);
    expect(gerente.deslocamento).toEqual([TAMANHO_CHUNK, 0]);
    expect(gerente.rebasear({ x: 600, y: 400 })).toEqual({ x: 600 - 512, y: 400 });
  });

  it('rebasear usa o deslocamento negativo com o sinal invertido', () => {
    const gerente = new GerenciadorJanela(0, 0);
    gerente.atualizar(5, 40);

    expect(gerente.rebasear({ x: 500, y: 300 })).toEqual({ x: 500 + 512, y: 300 });
  });

  it('atualizar também desloca em z e rebasear usa y', () => {
    const gerente = new GerenciadorJanela(0, 0);

    expect(gerente.atualizar(40, 75)).toBe(true);
    expect(gerente.origem).toEqual([0, TAMANHO_CHUNK]);
    expect(gerente.deslocamento).toEqual([0, TAMANHO_CHUNK]);
    expect(gerente.rebasear({ x: 200, y: 300 })).toEqual({ x: 200, y: 300 - 512 });

    expect(gerente.atualizar(40, 5)).toBe(true);
    expect(gerente.origem).toEqual([0, 0]);
    expect(gerente.deslocamento).toEqual([0, -TAMANHO_CHUNK]);
    expect(gerente.rebasear({ x: 200, y: 300 })).toEqual({ x: 200, y: 300 + 512 });
  });

  it('a margem é exclusiva: 16 ainda está na borda, 15 desloca', () => {
    const naBorda = new GerenciadorJanela(0, 0);
    expect(naBorda.atualizar(16, 40)).toBe(false);
    expect(naBorda.origem).toEqual([0, 0]);
    expect(naBorda.deslocamento).toEqual([0, 0]);

    const dentro = new GerenciadorJanela(0, 0);
    expect(dentro.atualizar(15, 40)).toBe(true);
    expect(dentro.origem).toEqual([-TAMANHO_CHUNK, 0]);
  });

  it('deslocamento volta a zero quando atualizar não muda a janela', () => {
    const gerente = new GerenciadorJanela(0, 0);
    gerente.atualizar(5, 40);
    expect(gerente.deslocamento).toEqual([-16, 0]);

    expect(gerente.atualizar(40, 40)).toBe(false);
    expect(gerente.deslocamento).toEqual([0, 0]);
  });

  it('mover anda em chunks e limita a origem ao mundo', () => {
    const gerente = new GerenciadorJanela(0, 0);

    gerente.mover(1, 0);
    expect(gerente.origem).toEqual([16, 0]);
    expect(gerente.deslocamento).toEqual([16, 0]);

    gerente.mover(0, -1);
    expect(gerente.origem).toEqual([16, -16]);
    expect(gerente.deslocamento).toEqual([0, -16]);

    // 20 chunks em diagonal, sem sair do mundo.
    for (let i = 0; i < 20; i++) {
      gerente.mover(1, 1);
      const [x, z] = gerente.origem;
      expect(x).toBeGreaterThanOrEqual(ORIGEM_MINIMA);
      expect(x).toBeLessThanOrEqual(ORIGEM_MAXIMA);
      expect(z).toBeGreaterThanOrEqual(ORIGEM_MINIMA);
      expect(z).toBeLessThanOrEqual(ORIGEM_MAXIMA);
      expect(gerente.mapa.origem).toEqual([x, z]);
    }
    expect(gerente.origem).toEqual([16 + 20 * 16, -16 + 20 * 16]);
  });

  it('mover perto da borda limita e reporta o deslocamento real', () => {
    const noTopo = new GerenciadorJanela(ORIGEM_MAXIMA, ORIGEM_MAXIMA);
    noTopo.mover(1, 1);
    expect(noTopo.origem).toEqual([ORIGEM_MAXIMA, ORIGEM_MAXIMA]);
    expect(noTopo.deslocamento).toEqual([0, 0]);

    const noFundo = new GerenciadorJanela(0, 0);
    noFundo.mover(-1000, 0);
    expect(noFundo.origem).toEqual([ORIGEM_MINIMA, 0]);
    expect(noFundo.deslocamento).toEqual([ORIGEM_MINIMA, 0]);

    const parado = new GerenciadorJanela(ORIGEM_MINIMA, ORIGEM_MINIMA);
    parado.mover(-1, -1);
    expect(parado.origem).toEqual([ORIGEM_MINIMA, ORIGEM_MINIMA]);
    expect(parado.deslocamento).toEqual([0, 0]);
  });

  it('mover 20 chunks para -x também fica dentro do mundo', () => {
    const gerente = new GerenciadorJanela(0, 0);
    for (let i = 0; i < 20; i++) {
      gerente.mover(-1, 0);
      const [x] = gerente.origem;
      expect(x).toBeGreaterThanOrEqual(ORIGEM_MINIMA);
      expect(x).toBeLessThanOrEqual(ORIGEM_MAXIMA);
    }
    expect(gerente.origem).toEqual([-20 * TAMANHO_CHUNK, 0]);
  });

  it('a mesma célula de mundo tem a mesma altura em janelas sobrepostas', () => {
    const a = new GerenciadorJanela(0, 0);
    const b = new GerenciadorJanela(16, 16);
    const alturasA = alturasDe(a.mapa);
    const alturasB = alturasDe(b.mapa);

    // (40,40) de mundo: local (40,40) em A e (24,24) em B.
    expect(alturasA[40][40]).toBe(alturasB[24][24]);
    expect(a.mapa.biomas[40][40]).toBe(b.mapa.biomas[24][24]);
    expect(a.mapa.celulas[40][40]).toBe(b.mapa.celulas[24][24]);
    for (let k = 0; k < 4; k++) {
      expect(a.mapa.pesos[indicePesoJanela(40, 40, k)]).toBe(
        b.mapa.pesos[indicePesoJanela(24, 24, k)],
      );
    }

    // Outro par, com origem negativa: (-24,-24) de mundo.
    const c = new GerenciadorJanela(-32, -32);
    const d = new GerenciadorJanela(-64, -64);
    expect(alturasDe(c.mapa)[8][8]).toBe(alturasDe(d.mapa)[40][40]);
  });

  it('é determinístico: mesma origem e semente dão a mesma janela', () => {
    const a = new GerenciadorJanela(-64, 32);
    const b = new GerenciadorJanela(-64, 32);

    expect(a.mapa.inicio).toEqual(b.mapa.inicio);
    expect(a.mapa.celulas.slice(0, 8)).toEqual(b.mapa.celulas.slice(0, 8));
    expect(alturasDe(a.mapa).slice(0, 8)).toEqual(alturasDe(b.mapa).slice(0, 8));
    expect(a.mapa.pesos).toEqual(b.mapa.pesos);

    a.mover(2, -3);
    b.mover(2, -3);
    expect(a.origem).toEqual(b.origem);
    expect(a.mapa.inicio).toEqual(b.mapa.inicio);
    expect(a.mapa.celulas).toEqual(b.mapa.celulas);
  });

  it('não entra em laço infinito nas bordas do mundo', () => {
    const noCanto = new GerenciadorJanela(ORIGEM_MINIMA, ORIGEM_MINIMA);
    expect(noCanto.atualizar(0, 0)).toBe(false);
    expect(noCanto.origem).toEqual([ORIGEM_MINIMA, ORIGEM_MINIMA]);
    expect(noCanto.deslocamento).toEqual([0, 0]);

    const noOutroCanto = new GerenciadorJanela(ORIGEM_MAXIMA, ORIGEM_MAXIMA);
    expect(noOutroCanto.atualizar(LARGURA_JANELA - 1, LARGURA_JANELA - 1)).toBe(false);
    expect(noOutroCanto.origem).toEqual([ORIGEM_MAXIMA, ORIGEM_MAXIMA]);
    expect(noOutroCanto.deslocamento).toEqual([0, 0]);
  });

  it('atualizar para no limite de 8 passos por eixo', () => {
    const gerente = new GerenciadorJanela(0, 0);

    expect(gerente.atualizar(-1000, -1000)).toBe(true);

    expect(gerente.deslocamento).toEqual([-8 * TAMANHO_CHUNK, -8 * TAMANHO_CHUNK]);
    expect(gerente.origem).toEqual([-8 * TAMANHO_CHUNK, -8 * TAMANHO_CHUNK]);
  });

  it('recusa origem fora da grade de chunks', () => {
    expect(() => new GerenciadorJanela(3, 0)).toThrow(/múltiplo de 16/);
    expect(() => new GerenciadorJanela(0, -7)).toThrow(/múltiplo de 16/);
  });
});
