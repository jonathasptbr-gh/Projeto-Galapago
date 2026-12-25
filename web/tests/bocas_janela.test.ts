/**
 * B39: as bocas do rastro vêm do Worker (`bocas_janela`). A tabela dá as
 * MESMAS bocas, na mesma ordem, que a consulta da thread principal, e lê-la
 * não pede bacia nenhuma: o quadro que cruzava a divisa da bacia (semente do
 * registro do S24, janela [-16,144]) não refaz hidrografia.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { bocasDaChave, bocasDaJanela, bocasDaTabela, chaveBocas, PASSO_BOCAS, type BocasJanela } from '../src/sim/mapa/bocas_janela';
import { buffersDoEstatico } from '../src/sim/mapa/estatico_janela';
import { trocarMemoriaHidro, type MemoriaHidro } from '../src/sim/mapa/hidrografia';
import { PASSO_BACIA } from '../src/sim/mapa/bacia';
import { LARGURA_JANELA } from '../src/sim/mapa/campo';

const SEMENTE = 1547459111;
/** As janelas do percurso do registro: [0,128] → [0,144] → [-16,144]. */
const PERCURSO: Array<[number, number]> = [[0, 128], [0, 144], [-16, 144]];

/** A memória da hidrografia do "Worker" (separada da do teste). */
let worker: MemoriaHidro;
let principal: MemoriaHidro;
const tabelas = new Map<string, BocasJanela>();

beforeAll(() => {
  principal = trocarMemoriaHidro();
  for (const o of PERCURSO) tabelas.set(o.join(','), bocasDaJanela(o, LARGURA_JANELA, LARGURA_JANELA, SEMENTE));
  worker = trocarMemoriaHidro(principal);
});
afterAll(() => {
  trocarMemoriaHidro(principal);
});

describe('bocas da janela (B39)', () => {
  it('cobre toda célula que um ponto da janela pede', () => {
    for (const o of PERCURSO) {
      const t = tabelas.get(o.join(','))!;
      for (const x of [o[0], o[0] + 0.5, o[0] + LARGURA_JANELA / 2, o[0] + LARGURA_JANELA]) {
        for (const z of [o[1], o[1] + 17.3, o[1] + LARGURA_JANELA]) {
          expect(bocasDaTabela(t, chaveBocas(x), chaveBocas(z), SEMENTE)).not.toBeNull();
        }
      }
      // Fora da janela, ou com outra semente: a consulta de antes.
      expect(bocasDaTabela(t, chaveBocas(o[0]) - PASSO_BOCAS, chaveBocas(o[1]), SEMENTE)).toBeNull();
      expect(bocasDaTabela(t, chaveBocas(o[0]), chaveBocas(o[1]), SEMENTE + 1)).toBeNull();
    }
  });

  it('dá as mesmas bocas, na mesma ordem, que a consulta da thread principal', () => {
    const antes = trocarMemoriaHidro(worker);
    try {
      let comBocas = 0;
      for (const t of tabelas.values()) {
        for (let j = 0; j < t.nz; j++) {
          for (let i = 0; i < t.nx; i++) {
            const cx = t.cx0 + i * PASSO_BOCAS, cz = t.cz0 + j * PASSO_BOCAS;
            const esperado = bocasDaChave(cx, cz, SEMENTE);
            expect(bocasDaTabela(t, cx, cz, SEMENTE)).toEqual(esperado);
            if (esperado.length) comBocas++;
          }
        }
      }
      // O percurso tem rio chegando a lago: a comparação não é só de listas vazias.
      expect(comBocas).toBeGreaterThan(0);
    } finally {
      worker = trocarMemoriaHidro(antes);
    }
  });

  it('o quadro que cruza a divisa da bacia não calcula bacia na thread principal', () => {
    const t = tabelas.get('-16,144')!;
    // O animal anda para oeste: x passa de 32 para 31, a caixa das bocas
    // (cx - 32 … cx + 64) cruza x = 0, a divisa entre duas bacias.
    const cx = chaveBocas(31), cz = chaveBocas(184);
    expect(Math.floor((cx - PASSO_BOCAS) / PASSO_BACIA)).toBeLessThan(Math.floor(cx / PASSO_BACIA));
    const bacias = (m: MemoriaHidro): number => [...m.caches.values()].reduce((n, c) => n + c.size, 0);
    const antes = trocarMemoriaHidro();
    try {
      const bocas = bocasDaTabela(t, cx, cz, SEMENTE);
      expect(bocas).not.toBeNull();
      // Nenhuma bacia descrita: o trabalho do quadro é copiar a tabela.
      expect(bacias(trocarMemoriaHidro())).toBe(0);
      // A consulta de antes, com a memória fria, descreve as bacias que alcançam a caixa.
      expect(bocasDaChave(cx, cz, SEMENTE)).toEqual(bocas);
      expect(bacias(trocarMemoriaHidro())).toBeGreaterThan(0);
    } finally {
      trocarMemoriaHidro(antes);
    }
  });

  it('vai no estático da janela, com os buffers transferíveis', () => {
    const t = tabelas.get('0,128')!;
    const falso = { agua: { chao: new Float64Array(1), rioIdx: new Int32Array(1), rioPar: new Float64Array(1), bolsao: new Float32Array(1), selos: 0 }, bocas: t };
    const bufs = buffersDoEstatico(falso);
    expect(bufs).toContain(t.inicio.buffer);
    expect(bufs).toContain(t.dados.buffer);
  });
});
