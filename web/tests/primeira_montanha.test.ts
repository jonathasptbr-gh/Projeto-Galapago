import { afterEach, describe, expect, it } from 'vitest';
import { baciaEm } from '../src/sim/mapa/bacia';
import { esquecerBacias } from '../src/sim/mapa/hidrografia';
import { inicioDoMundo } from '../src/sim/mapa/inicio';
import { MONTANHA, RAIO_MACICO, montanhaDoNo, montanhasPorPerto, primeiraMontanha } from '../src/sim/mapa/montanha';
import { aguaComBordaEm, alturaProcedural } from '../src/sim/mapa/relevo';
import { MARGEM_FIRME, MARGEM_NO_CHAO, RELEVO_NOVO } from '../src/sim/mapa/relevo_opcao';
import { alturaJogoEm, inclinacaoJogoEm } from '../src/sim/mapa/altura_jogo';
import { subidaDaMontanha } from './apoio/subida_montanha';

/**
 * M0: a primeira montanha. Desligada, o mundo é o de sempre; ligada, ela se
 * sobe andando e nada muda fora do maciço. A regra em dez sementes, não um
 * lugar. A água, as emendas e as árvores dela: `primeira_montanha_agua`.
 */
const SEMENTES = [42, 20261130, 12, 1, 2, 99, 3, 7, 11, 1234];
/** As dos casos que leem a montanha inteira: segundos cada um. */
const PESADAS = [42, 20261130, 99, 7, 1234];

/** Chão e água (nível e distância) numa grade de `n` × `n` pontos em volta de `(cx, cz)`. */
function amostra(cx: number, cz: number, meia: number, passo: number, s: number, vale: (x: number, z: number) => boolean = () => true): number[] {
  const out: number[] = [];
  for (let z = cz - meia; z <= cz + meia; z += passo) for (let x = cx - meia; x <= cx + meia; x += passo) {
    if (!vale(x, z)) continue;
    const { agua, borda } = aguaComBordaEm(x, z, s);
    // Longe da água a borda é só um limite, que muda com qualquer rio da vizinhança.
    out.push(alturaProcedural(x, z, s), agua?.nivel ?? -1, Math.max(borda, -20));
  }
  return out;
}

afterEach(() => {
  MONTANHA.ligada = false;
  RELEVO_NOVO.ligada = MARGEM_NO_CHAO.ligada = MARGEM_FIRME.ligada = true;
  esquecerBacias();
});

describe('a primeira montanha', () => {
  // É o que deixa os testes comparar os dois mundos. Em quadrantes: a rocha fria custa por área.
  it.each(SEMENTES.flatMap((s) => [0, 1, 2, 3].map((q) => [s, q])))('semente %i, quadrante %i: desligada depois de ligada, o lugar dela volta a ser o de sempre', (s, q) => {
    MONTANHA.ligada = false;
    const m = primeiraMontanha(s), ler = (): number[] => amostra(m.x, m.z, 300, 40, s, (x, z) => (x < m.x ? 0 : 1) + (z < m.z ? 0 : 2) === q);
    const antes = ler();
    MONTANHA.ligada = true;
    expect(ler()).not.toEqual(antes);
    MONTANHA.ligada = false;
    expect(ler()).toEqual(antes);
  });

  // A 617871687 já entrou 6 u nelas, por uma quina entre dois pontos da borda.
  it.each([617871687, ...SEMENTES, ...Array.from({ length: 12 }, (_, i) => 1000 + i * 7919)])('semente %i: o disco fica fora das 3×3 bacias do início', (s) => {
    const m = primeiraMontanha(s), [ix, iz] = inicioDoMundo(s), casa = baciaEm(ix, iz, s);
    let dentro = 0;
    for (const r of [RAIO_MACICO, RAIO_MACICO * 0.7]) {
      for (let i = 0; i < 1440; i++) {
        const b = baciaEm(m.x + r * Math.cos((i / 720) * Math.PI), m.z + r * Math.sin((i / 720) * Math.PI), s);
        if (Math.abs(b.gx - casa.gx) <= 1 && Math.abs(b.gz - casa.gz) <= 1) dentro++;
      }
    }
    expect(dentro).toBe(0);
  });

  it.each(SEMENTES)('semente %i: a região do início e o que está longe da montanha não mudam', (s) => {
    // Só a montanha: o relevo novo, em volta dela, se ajusta ao chão que ela mexe.
    RELEVO_NOVO.ligada = MARGEM_NO_CHAO.ligada = MARGEM_FIRME.ligada = false;
    const m = primeiraMontanha(s);
    const [ix, iz] = inicioDoMundo(s);
    const { gx, gz } = baciaEm(0, 0, s);
    // As 3 × 3 bacias do início, em volta da origem, e dois lugares longe de qualquer montanha. Na
    // crista de fora delas o vale de um rio da bacia vizinha, que nasce mais alto, pode entrar.
    const doInicio = (x: number, z: number): boolean => {
      const b = baciaEm(x, z, s);
      return b.t < 0.85 && Math.max(Math.abs(b.gx - gx), Math.abs(b.gz - gz)) <= 1;
    };
    const medir = (): unknown => [amostra(ix, iz, 60, 10, s), amostra(0, 0, 420, 42, s, doInicio), ...deFora.map(([x, z]) => amostra(x, z, 100, 50, s))];
    MONTANHA.ligada = true;
    // R47: no meio de outra casa da malha, longe das quatro montanhas dela.
    const em = (i: number, j: number): [number, number] => { const a = montanhaDoNo(i, j, s), b = montanhaDoNo(i + 1, j + 1, s); return [(a.x + b.x) / 2, (a.z + b.z) / 2]; };
    const deFora = [em(-2, 0), em(1, -2)];
    for (const [x, z] of deFora) expect(montanhasPorPerto(x, z, 200, s)).toEqual([]);
    MONTANHA.ligada = false;
    const antes = medir();
    MONTANHA.ligada = true;
    expect(medir()).toEqual(antes);
    for (let a = 0; a < 6.28; a += 0.1) {
      const b = baciaEm(m.x + RAIO_MACICO * Math.cos(a), m.z + RAIO_MACICO * Math.sin(a), s);
      expect(Math.max(Math.abs(b.gx - gx), Math.abs(b.gz - gz))).toBeGreaterThan(1);
    }
  });

  it.each(PESADAS)('semente %i: o pico tem ~120 u, e o terreiro do cume fica logo abaixo dele', (s) => {
    MONTANHA.ligada = true;
    const m = primeiraMontanha(s);
    let pico = 0;
    for (let z = -110; z <= 110; z += 2) for (let x = -110; x <= 110; x += 2) pico = Math.max(pico, alturaJogoEm(m.x + x, m.z + z, s));
    expect(pico).toBeGreaterThan(115);
    expect(pico).toBeLessThan(128);
    // O pico é o alto de um bloco em volta do terreiro.
    expect(alturaJogoEm(m.x, m.z, s)).toBeGreaterThan(pico - 7);
  });

  it.each(PESADAS)('semente %i: chega-se ao pico por um caminho sem falésia', (s) => {
    MONTANHA.ligada = true;
    const u = subidaDaMontanha(s)!;
    // O caminho inteiro, no passo da treliça: em algum ponto do meio dele, de lado a lado, nada que a faça parar ou pular.
    let graus = 0;
    for (let k = 1; k < u.caminho.length; k++) for (let f = 0; f < 1; f += 0.2) {
      const [ax, az] = u.caminho[k - 1], [bx, bz] = u.caminho[k], l = Math.hypot(bx - ax, bz - az) || 1;
      graus = Math.max(graus, Math.min(...[-0.8, -0.4, 0, 0.4, 0.8].map((d) => inclinacaoJogoEm(ax + (bx - ax) * f - ((bz - az) / l) * d, az + (bz - az) * f + ((bx - ax) / l) * d, s))));
    }
    expect(graus).toBeLessThan(45);
  });
});
