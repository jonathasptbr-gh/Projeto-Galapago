import { describe, expect, it } from 'vitest';
import {
  DIAS_POR_ANO, E3C, ESPECIES_FRUTO, FRUTOS_TESTE, contagemVazia, diasBons, estadoAgora, estadoDoFruto, estadoNoChao,
  fenologiaDe, novosBuffersFruto, PASSO_FRUTO, pontosDoFruto, preencherFrutos, sorteiosDoFruto, type ArvoreComFruto,
} from '../src/sim/frutos';
import { Quedas, arvoresNaRajada, escolherQueda, quantosCaem } from '../src/sim/derrubar';

/**
 * E3c — frutos em destaque e derrubar (guia em
 * `docs/guias/criatura.md#frutos-em-destaque-e-derrubar-e3c`): metade dos frutos na árvore,
 * destaque só no maduro, 1 a 3 por balanço e o podre depois de 2–3 dias.
 */

/** Uma árvore sintética com `n` âncoras (a mesma conta do jogo). */
function arvore(especie: string, x: number, z: number, n = 12): ArvoreComFruto {
  const ancoras = Array.from({ length: n }, (_, i) => [Math.cos(i) * 2, 3 + (i % 3) * 0.3, Math.sin(i) * 2]);
  return { especie, ancoras, x, z, y: 0, giro: 0.3, escala: [1, 1, 1] };
}

describe('E3c: menos frutos na árvore', () => {
  it('a árvore fica com cerca de metade dos frutos por âncora; a moita, com todos', () => {
    for (const especie of ['macieira', 'cerejeira', 'carvalho', 'castanheiro', 'pereira']) {
      const fen = fenologiaDe(especie)!;
      expect(fen.arvore).toBe(true);
      let feitos = 0, possiveis = 0;
      for (let k = 0; k < 60; k++) {
        const s: number[] = [];
        feitos += pontosDoFruto(arvore(especie, k * 7.3, -k * 3.1), () => 0, null, s);
        possiveis += 12 * fen.porAncora;
      }
      const r = feitos / possiveis;
      expect(r).toBeGreaterThan(E3C.fracao_arvore - 0.08);
      expect(r).toBeLessThan(E3C.fracao_arvore + 0.08);
    }
    // a pinha (não se come) e a flor da tília ficam como estão
    for (const e of ['conifera', 'tilia']) expect(fenologiaDe(e)!.arvore).toBe(false);
    const amora = fenologiaDe('amora')!;
    expect(amora.arvore).toBe(false);
    expect(pontosDoFruto(arvore('amora', 1, 1), () => 0, null, [])).toBe(12 * amora.porAncora);
  });

  it('os frutos que ficam são os mesmos de antes (o sorteio por fruto não muda o lugar)', () => {
    const a: number[] = [], b: number[] = [];
    pontosDoFruto(arvore('macieira', 4, 5), () => 0, null, a);
    pontosDoFruto(arvore('macieira', 4, 5), () => 0, null, b);
    expect(a).toEqual(b);
  });
});

describe('E3c: destaque só no maduro', () => {
  it('ao longo do ano, só o maduro comível (e menos o bom no chão) tem destaque', () => {
    for (const especie of ESPECIES_FRUTO) {
      const fen = fenologiaDe(especie)!;
      for (let i = 0; i < 300; i++) {
        const t = i / 300;
        const e = estadoDoFruto(fen, t, (i * 0.37) % 1, (i * 0.11) % 1 * 0.6, (i * 0.73) % 1);
        if (e.fase === 'flor' || e.fase === 'verde' || e.fase === 'podre' || e.fase === 'nada') expect(e.destaque).toBe(0);
        if (!fen.comivel) expect(e.destaque).toBe(0);
        if (e.fase === 'chao' && fen.comivel) expect(e.destaque).toBe(E3C.destaque.chao);
      }
    }
    // a maçã madura (cor já virada) acende; a pinha madura, não (não se come)
    const maca = fenologiaDe('macieira')!;
    expect(estadoDoFruto(maca, maca.maduro + 0.05, 0.5, 0.1, 0.5).destaque).toBeGreaterThan(0.9);
    const pinha = fenologiaDe('conifera')!;
    const ep = estadoDoFruto(pinha, pinha.maduro + 0.05, 0.5, 0.1, 0.5);
    expect(ep.fase).toBe('maduro');
    expect(ep.destaque).toBe(0);
  });

  it('o buffer do desenho leva o destaque de cada instância', () => {
    const pts: number[] = [];
    pontosDoFruto(arvore('macieira', 2, 3, 40), () => 0, null, pts);
    const n = pts.length / PASSO_FRUTO;
    const buf = novosBuffersFruto(n);
    const maca = fenologiaDe('macieira')!;
    const cont = contagemVazia();
    const vis = preencherFrutos(pts, maca.maduro + 0.06, buf, cont);
    expect(cont.maduro).toBeGreaterThan(0);
    let acesos = 0;
    for (let i = 0; i < vis; i++) if (buf.destaques[i] > 0.5) acesos++;
    expect(acesos).toBeGreaterThan(0);
    // no verde ninguém acende
    const verde = preencherFrutos(pts, (maca.verde + maca.maduro) / 2, buf, contagemVazia());
    for (let i = 0; i < verde; i++) expect(buf.destaques[i]).toBe(0);
  });
});

describe('E3c: derrubar', () => {
  it('cada balanço derruba de 1 a 3 frutos maduros, e todos os valores acontecem', () => {
    const vistos = new Set<number>();
    for (let a = 0; a < 50; a++) {
      for (let b = 1; b < 20; b++) {
        const k = quantosCaem(a * 977, b);
        expect(k).toBeGreaterThanOrEqual(E3C.derruba[0]);
        expect(k).toBeLessThanOrEqual(E3C.derruba[1]);
        vistos.add(k);
      }
    }
    expect([...vistos].sort()).toEqual([1, 2, 3]);
    // escolhe k diferentes entre os maduros (nunca mais que os que há)
    const cand = [11, 22, 33, 44, 55];
    const e = escolherQueda(cand, 3, 7);
    expect(new Set(e).size).toBe(3);
    expect(escolherQueda([5], 3, 7)).toEqual([0]);
    expect(escolherQueda([], 2, 7)).toEqual([]);
  });

  it('esvaziar uma árvore pede vários balanços', () => {
    // 12 âncoras × 3 maçãs, metade: ~18 frutos; a 1–3 por balanço, pelo menos 6 balanços
    const pts: number[] = [];
    const n = pontosDoFruto(arvore('macieira', 9, 9), () => 0, null, pts);
    expect(n).toBeGreaterThan(E3C.derruba[1] * 2);
  });

  it('a rajada balança cada árvore uma vez, quando a crista chega a ela', () => {
    const arv = [{ chave: 'perto', x: 1, z: 1 }, { chave: 'longe', x: 0, z: E3C.raio_sopro_m + 1 }, { chave: 'meio', x: 2, z: 2.5 }];
    const ja = new Set<string>();
    const a = { x: 0, z: 0 }, b = { x: 3, z: 0 };
    expect(arvoresNaRajada(a, b, 0.5, arv, ja)).toEqual([]);
    expect(arvoresNaRajada(a, b, 1.2, arv, ja).map((x) => x.chave)).toEqual(['perto']);
    expect(arvoresNaRajada(a, b, 3, arv, ja).map((x) => x.chave)).toEqual(['meio']);
    expect(arvoresNaRajada(a, b, 9, arv, ja)).toEqual([]);
  });
});

describe('E3c: no chão, bom e podre', () => {
  it('os dias bons de cada fruto ficam entre 2 e 3', () => {
    for (let i = 0; i < 200; i++) {
      const d = diasBons((i * 0.618) % 1, (i * 0.414) % 1);
      expect(d).toBeGreaterThanOrEqual(E3C.bom_dias[0]);
      expect(d).toBeLessThanOrEqual(E3C.bom_dias[1]);
    }
  });

  it('o derrubado fica bom 2–3 dias de jogo, depois apodrece e some', () => {
    const fen = fenologiaDe('macieira')!;
    // um fruto que vinga e está maduro
    let s = 1;
    while (true) {
      const [h1, h2, h3] = sorteiosDoFruto(s);
      if (estadoDoFruto(fen, fen.maduro + 0.04, h1, h2, h3).fase === 'maduro') break;
      s++;
    }
    const [h1, , h3] = sorteiosDoFruto(s);
    const bom = diasBons(h1, h3);
    const q = new Quedas();
    const t0 = fen.maduro + 0.04;
    q.marcar(s, 1, 2, t0);
    const em = (dias: number) => estadoAgora(fen, t0 + dias / DIAS_POR_ANO, s, 1, 2, q);
    expect(em(0.1).fase).toBe('chao');
    expect(em(1.99).fase).toBe('chao');
    expect(em(bom + 0.05).fase).toBe('podre');
    expect(em(bom + E3C.podre_dias - 0.05).fase).toBe('podre');
    expect(em(bom + E3C.podre_dias + 0.05).fase).toBe('nada');
    expect(em(0.1).destaque).toBeGreaterThan(0);
    expect(em(bom + 0.05).destaque).toBe(0);
    // ainda no ciclo (maduro na árvore pelo calendário): a queda fica guardada e ele não volta ao galho
    expect(q.tamanho).toBe(1);
    // R26: voltando o tempo para antes da queda, ele está no galho; andando de novo, cai no mesmo dia
    for (const dias of [-0.001, -0.5, -1]) expect(em(dias)).toEqual(estadoAgora(fen, t0 + dias / DIAS_POR_ANO, s, 1, 2));
    expect(em(-0.001).fase).toBe('maduro');
    expect(em(0.1).fase).toBe('chao');
  });

  it('o caído sozinho (comível) também apodrece em 2–3 dias; a pinha segue o calendário antigo', () => {
    const fen = fenologiaDe('macieira')!;
    for (let i = 0; i < 400; i++) {
      const h1 = (i * 0.61) % 1, h2 = (i * 0.13) % 1 * 0.5, h3 = (i * 0.29) % 1;
      let primeiroChao = -1, fim = -1;
      for (let k = 0; k < DIAS_POR_ANO * 8; k++) {
        const t = k / (DIAS_POR_ANO * 8);
        const e = estadoDoFruto(fen, t, h1, h2, h3);
        if ((e.fase === 'chao' || e.fase === 'podre') && primeiroChao < 0) primeiroChao = t;
        if (primeiroChao >= 0 && fim < 0 && e.fase !== 'chao' && e.fase !== 'podre') fim = t;
      }
      if (primeiroChao < 0) continue;
      const dias = (fim - primeiroChao) * DIAS_POR_ANO;
      expect(dias).toBeLessThanOrEqual(E3C.bom_dias[1] + E3C.podre_dias + 0.2);
    }
    expect(estadoNoChao(fenologiaDe('conifera')!, 0.5, 2)?.fase).toBe('chao');
  });
});

describe('E3c: o teste TODOS MADUROS', () => {
  it('fora da época, todo fruto que vinga fica maduro (e com destaque, se comível)', () => {
    const fen = fenologiaDe('macieira')!;
    FRUTOS_TESTE.maduros = true;
    try {
      let maduros = 0;
      for (let s = 1; s < 200; s++) {
        const e = estadoAgora(fen, 0.9, s, s, s, null);
        if (e.fase === 'maduro') {
          maduros++;
          expect(e.destaque).toBe(1);
        } else expect(e.fase).toBe('nada');
      }
      expect(maduros).toBeGreaterThan(100);
    } finally {
      FRUTOS_TESTE.maduros = false;
    }
  });
});
