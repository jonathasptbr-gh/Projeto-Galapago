import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  LARGURA_JANELA,
  LIMITE_COORDENADA,
  SEMENTE_MUNDO,
  TAMANHO_CHUNK,
} from '../src/sim/mapa/campo';
import { GerenciadorJanela } from '../src/sim/mapa/gerenciador';
import { indicePesoJanela, novaMemoriaJanela, type MapaGerado, type MemoriaJanela } from '../src/sim/mapa/janela';

/**
 * As janelas deste arquivo saem com a memória dos chunks já gerados
 * (`memoria_worker` prova que são iguais às do zero): só os chunks novos
 * custam. Quem compara o conteúdo de duas janelas chama `semMemoria()`, senão
 * compararia um chunk com ele mesmo.
 */
const geracao = vi.hoisted(() => ({ memoria: undefined as MemoriaJanela | undefined }));
vi.mock('../src/sim/mapa/janela', async (original) => {
  const real = await original<typeof import('../src/sim/mapa/janela')>();
  return { ...real, gerarJanela: (x: number, z: number, s?: number) => real.gerarJanela(x, z, s, geracao.memoria) };
});
const memoria = novaMemoriaJanela(SEMENTE_MUNDO);
beforeEach(() => { geracao.memoria = memoria; });
const semMemoria = (): void => { geracao.memoria = undefined; };

// Sem borda do mundo (G1): só o limite de sanidade das coordenadas.
const ORIGEM_MINIMA = -LIMITE_COORDENADA;
const ORIGEM_MAXIMA = LIMITE_COORDENADA - LARGURA_JANELA;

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

  it('mover anda em chunks e passa da antiga borda de 1024 (mundo sem borda)', () => {
    const gerente = new GerenciadorJanela(0, 0);

    gerente.mover(1, 0);
    expect(gerente.origem).toEqual([16, 0]);
    expect(gerente.deslocamento).toEqual([16, 0]);

    gerente.mover(0, -1);
    expect(gerente.origem).toEqual([16, -16]);
    expect(gerente.deslocamento).toEqual([0, -16]);
  });

  it('mover 20 chunks em diagonal: a janela acompanha a origem', () => {
    const gerente = new GerenciadorJanela(16, -16);
    for (let i = 0; i < 20; i++) {
      gerente.mover(1, 1);
      const [x, z] = gerente.origem;
      expect(gerente.mapa.origem).toEqual([x, z]);
    }
    expect(gerente.origem).toEqual([16 + 20 * 16, -16 + 20 * 16]);
    // A antiga borda (1024) não para mais a janela.
    gerente.mover(60, 0);
    expect(gerente.origem[0]).toBe(16 + 80 * 16);
    expect(gerente.deslocamento).toEqual([60 * 16, 0]);
  });

  it('mover só para no limite de sanidade e reporta o deslocamento real', () => {
    const noTopo = new GerenciadorJanela(ORIGEM_MAXIMA, ORIGEM_MAXIMA);
    noTopo.mover(1, 1);
    expect(noTopo.origem).toEqual([ORIGEM_MAXIMA, ORIGEM_MAXIMA]);
    expect(noTopo.deslocamento).toEqual([0, 0]);

    const noFundo = new GerenciadorJanela(0, 0);
    noFundo.mover(-1000, 0);
    expect(noFundo.origem).toEqual([-16000, 0]);
    expect(noFundo.deslocamento).toEqual([-16000, 0]);

    const parado = new GerenciadorJanela(ORIGEM_MINIMA, ORIGEM_MINIMA);
    parado.mover(-1, -1);
    expect(parado.origem).toEqual([ORIGEM_MINIMA, ORIGEM_MINIMA]);
    expect(parado.deslocamento).toEqual([0, 0]);
  });

  it('mover 20 chunks para -x anda chunk a chunk', () => {
    const gerente = new GerenciadorJanela(0, 0);
    for (let i = 0; i < 20; i++) {
      gerente.mover(-1, 0);
      expect(gerente.origem[0]).toBe(-(i + 1) * TAMANHO_CHUNK);
    }
    expect(gerente.origem).toEqual([-20 * TAMANHO_CHUNK, 0]);
  });

  it('a mesma célula de mundo tem a mesma altura em janelas sobrepostas', () => {
    semMemoria();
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
    semMemoria();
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

  it('não entra em laço infinito no limite de sanidade', () => {
    const noCanto = new GerenciadorJanela(ORIGEM_MINIMA, ORIGEM_MINIMA);
    expect(noCanto.atualizar(0, 0)).toBe(false);
    expect(noCanto.origem).toEqual([ORIGEM_MINIMA, ORIGEM_MINIMA]);
    expect(noCanto.deslocamento).toEqual([0, 0]);

    const noOutroCanto = new GerenciadorJanela(ORIGEM_MAXIMA, ORIGEM_MAXIMA);
    expect(noOutroCanto.atualizar(LARGURA_JANELA - 1, LARGURA_JANELA - 1)).toBe(false);
    expect(noOutroCanto.origem).toEqual([ORIGEM_MAXIMA, ORIGEM_MAXIMA]);
    expect(noOutroCanto.deslocamento).toEqual([0, 0]);
  });

  it('DO1: atualizar com o corpo longe vai direto à janela dele, por qualquer distância', () => {
    const gerente = new GerenciadorJanela(0, 0);

    expect(gerente.atualizar(-1000, -1000)).toBe(true);

    // O salto longe cai com o corpo no meio da janela, não só até caber.
    expect(gerente.deslocamento).toEqual([-65 * TAMANHO_CHUNK, -65 * TAMANHO_CHUNK]);
    expect(gerente.origem).toEqual([-65 * TAMANHO_CHUNK, -65 * TAMANHO_CHUNK]);
    const [ox] = gerente.origem;
    expect(-1000 - ox).toBeGreaterThanOrEqual(16); // com a margem
    expect(gerente.atualizar(-1000 - ox, -1000 - ox)).toBe(false);
  });

  it('recusa origem fora da grade de chunks', () => {
    expect(() => new GerenciadorJanela(3, 0)).toThrow(/múltiplo de 16/);
    expect(() => new GerenciadorJanela(0, -7)).toThrow(/múltiplo de 16/);
  });
});
