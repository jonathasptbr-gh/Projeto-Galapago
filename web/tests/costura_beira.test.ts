import { describe, expect, it } from 'vitest';
import { RECUO_MAX } from '../src/sim/beira_viva';
import { LARGURA_JANELA, TAMANHO_CHUNK } from '../src/sim/mapa/campo';
import { aplicarEdicoes, SELO_RELEVO, type EdicaoRelevo } from '../src/sim/mapa/edicao_relevo';
import { gerarJanela } from '../src/sim/mapa/janela';
import {
  CANAIS_VIVA,
  FOLGA_RECUO,
  margemETetoDoCampo,
  relevoDoChunkNaJanela,
  tetoDoRecuo,
  vivaDoCampo,
} from '../src/sim/mapa/margem_chunk';
import { aguaPodeTocarArea } from '../src/sim/mapa/relevo';
import { gerarChunkRelevo, type ChunkRelevo } from '../src/sim/mapa/relevo_chunk';

/**
 * B6 e B14 (RV-B): o mesmo vértice da divisa de chunk recebe o mesmo valor
 * nos dois chunks — margem, teto do recuo da linha d'água (`beiraRecuo`) e os
 * 16 canais da margem viva —, sem selo e com uma cratera ou um aterro em cima
 * da divisa, no chunk avulso e no recortado da janela. Os pares são achados
 * pela regra (água encostando na divisa), em várias sementes.
 */
const SEMENTES = [42, 7, 1234];
const PARES_POR_SEMENTE = 3;
/** Faixa em que o teto é calculado (fora dela é o `RECUO_MAX` fixo). */
const NA_BEIRA = (m: number): boolean => m >= -RECUO_MAX && m <= RECUO_MAX + FOLGA_RECUO;

interface Lado {
  margem: Float32Array;
  teto: Float32Array;
  viva: Float32Array;
}

function lado(c: ChunkRelevo): Lado | null {
  const mt = margemETetoDoCampo(c);
  if (!mt) return null;
  const viva = vivaDoCampo(c, mt.margem);
  return viva ? { ...mt, viva } : null;
}

const N = TAMANHO_CHUNK * 2; // vértices por lado - 1 (resolução 2)

/** Índices dos vértices da divisa: em A (borda +x ou +z) e em B (borda 0). */
function divisa(eixo: 'x' | 'z'): Array<[number, number]> {
  const out: Array<[number, number]> = [];
  for (let t = 0; t <= N; t++) {
    out.push(eixo === 'x' ? [t * (N + 1) + N, t * (N + 1)] : [N * (N + 1) + t, t]);
  }
  return out;
}

interface Par {
  s: number;
  a: [number, number];
  b: [number, number];
  eixo: 'x' | 'z';
  /** Vértice da divisa na linha d'água (mundo), para o selo. */
  ponto: [number, number];
}

/** Pares de chunks vizinhos com a linha d'água cruzando a divisa. */
function acharPares(s: number): Par[] {
  const pares: Par[] = [];
  for (let cz = 0; cz < 24 && pares.length < PARES_POR_SEMENTE; cz++) {
    for (let cx = -6; cx < 12 && pares.length < PARES_POR_SEMENTE; cx++) {
      for (const eixo of ['x', 'z'] as const) {
        if (pares.length >= PARES_POR_SEMENTE) break;
        const bx = cx + (eixo === 'x' ? 1 : 0), bz = cz + (eixo === 'z' ? 1 : 0);
        const ox = cx * TAMANHO_CHUNK, oz = cz * TAMANHO_CHUNK;
        if (!aguaPodeTocarArea(ox, oz, TAMANHO_CHUNK * 2, TAMANHO_CHUNK * 2, s)) continue;
        const a = lado(gerarChunkRelevo(cx, cz, s, 'jogo'));
        if (!a) continue;
        const beira = divisa(eixo).filter(([ia]) => NA_BEIRA(a.margem[ia]));
        if (beira.length < 2) continue;
        const [ia] = beira[Math.floor(beira.length / 2)];
        const vx = ia % (N + 1), vz = Math.floor(ia / (N + 1));
        pares.push({ s, a: [cx, cz], b: [bx, bz], eixo, ponto: [ox + vx / 2, oz + vz / 2] });
      }
    }
  }
  return pares;
}

interface Difs {
  margem: number;
  teto: number;
  viva: number;
  vertices: number;
  naBeira: number;
}

function comparar(a: Lado, b: Lado, eixo: 'x' | 'z'): Difs {
  const d: Difs = { margem: 0, teto: 0, viva: 0, vertices: 0, naBeira: 0 };
  for (const [ia, ib] of divisa(eixo)) {
    d.vertices++;
    if (NA_BEIRA(a.margem[ia])) d.naBeira++;
    if (a.margem[ia] !== b.margem[ib]) d.margem++;
    if (a.teto[ia] !== b.teto[ib]) d.teto++;
    for (let k = 0; k < CANAIS_VIVA; k++) {
      if (a.viva[ia * CANAIS_VIVA + k] !== b.viva[ib * CANAIS_VIVA + k]) d.viva++;
    }
  }
  return d;
}

const PARES = SEMENTES.flatMap(acharPares);

describe('costura da beira na divisa de chunk (B6, B14)', () => {
  it('acha pares com a linha d\u2019água na divisa em todas as sementes', () => {
    for (const s of SEMENTES) expect(PARES.filter((p) => p.s === s).length).toBe(PARES_POR_SEMENTE);
  });

  it('sem selo: margem, teto e viva iguais nos dois lados (o teto sem halo não era)', () => {
    let naBeira = 0, tetoSemHalo = 0;
    for (const p of PARES) {
      const ca = gerarChunkRelevo(p.a[0], p.a[1], p.s, 'jogo');
      const cb = gerarChunkRelevo(p.b[0], p.b[1], p.s, 'jogo');
      const a = lado(ca)!, b = lado(cb)!;
      const d = comparar(a, b, p.eixo);
      expect(d, `semente ${p.s} ${p.a}|${p.b}`).toMatchObject({ margem: 0, teto: 0, viva: 0 });
      naBeira += d.naBeira;
      // A conta antiga (depois do recorte, coordenada presa à borda) para comparar.
      const ta = tetoDoRecuo(a.margem, N + 1, a.margem.length), tb = tetoDoRecuo(b.margem, N + 1, b.margem.length);
      for (const [ia, ib] of divisa(p.eixo)) if (ta[ia] !== tb[ib]) tetoSemHalo++;
    }
    expect(naBeira).toBeGreaterThan(PARES.length * 2);
    // O degrau do B6 existia nestes pares (a prova de que o teste o pega).
    expect(tetoSemHalo).toBeGreaterThan(0);
  });

  it('com cratera ou aterro em cima da divisa: iguais (avulso|avulso e janela|avulso)', () => {
    for (const p of PARES) {
      for (const tipo of ['cratera', 'aterro'] as const) {
        // O selo encosta na divisa pelo lado de B (o halo de A o enxerga só fora do campo).
        const desvio = 1.5;
        const selo: EdicaoRelevo = {
          x: p.ponto[0] + (p.eixo === 'x' ? desvio : 0.5),
          z: p.ponto[1] + (p.eixo === 'z' ? desvio : 0.5),
          ...SELO_RELEVO[tipo],
        };
        const selos = [selo];
        const ca = gerarChunkRelevo(p.a[0], p.a[1], p.s, 'jogo', { edicoes: selos });
        const cb = gerarChunkRelevo(p.b[0], p.b[1], p.s, 'jogo', { edicoes: selos });
        const a = lado(ca)!, b = lado(cb)!;
        expect(comparar(a, b, p.eixo), `${tipo} semente ${p.s} ${p.a}|${p.b}`).toMatchObject({ margem: 0, teto: 0, viva: 0 });
        // A recortado da janela editada (o caso da cena perto da borda da janela).
        // A janela termina em A, no eixo da divisa: B fica fora dela (avulso).
        const fim = (c: number): number => (c + 1) * TAMANHO_CHUNK - LARGURA_JANELA;
        const meio = (c: number): number => (c - 2) * TAMANHO_CHUNK;
        const mapa = gerarJanela(
          p.eixo === 'x' ? fim(p.a[0]) : meio(p.a[0]),
          p.eixo === 'z' ? fim(p.a[1]) : meio(p.a[1]),
          p.s,
        );
        aplicarEdicoes(mapa.relevo!, selos);
        const cj = relevoDoChunkNaJanela(p.a[0], p.a[1], mapa, new Map(), selos).relevo;
        const j = lado(cj)!;
        expect(comparar(j, b, p.eixo), `${tipo} janela semente ${p.s} ${p.a}|${p.b}`).toMatchObject({ margem: 0, teto: 0, viva: 0 });
      }
    }
  });

  it('longe da divisa o teto não muda (só a borda ganhou o halo)', () => {
    for (const p of PARES) {
      const a = lado(gerarChunkRelevo(p.a[0], p.a[1], p.s, 'jogo'))!;
      const antigo = tetoDoRecuo(a.margem, N + 1, a.margem.length);
      for (let z = 4; z <= N - 4; z++) for (let x = 4; x <= N - 4; x++) {
        const i = z * (N + 1) + x;
        expect(a.teto[i]).toBe(antigo[i]);
      }
    }
  });
});
