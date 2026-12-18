import { describe, expect, it } from 'vitest';
import { lerComCopas } from './copas_classicas';
import { gerarJanela } from '../src/sim/mapa/janela';
import { gerarVegetacao } from '../src/sim/mapa/vegetacao';
import { planejarFlora, faixaYDaMalha, type AssetPlanoFlora } from '../src/sim/flora_plano';
import { comRaizes } from '../src/flora_detalhada';
import { engrossarTroncosF1 } from '../src/sim/tronco_grosso';
import { CURVA_FATOR, curvarPonto, eixoDaCurva, type CurvaArvore } from '../src/sim/curva_arvore';
import { balancoDaCortina, PORTE_CORTINA } from '../src/sim/pendulo';
import { atributoPendulo } from '../src/pendulo_view';

/**
 * T2b (operador, 2026-12-14): a árvore em duas metades — o tronco curva e
 * volta à vertical no encaixe, a copa fica de pé (alinhada à gravidade) — e o
 * salgueiro cheio, com as cortinas presas no galho balançando como pêndulo.
 * Provado em várias sementes e janelas, sem coordenada fixa.
 */
const JANELAS: ReadonlyArray<[number, number, number]> = [
  [42, 96, 144],
  [42, 0, 0],
  [7, 48, 48],
  [1234, -64, 32],
];
type Malha = { v: number[]; c: string[]; tri: number; p?: number[] };
// Fim das copas de reserva: a forma da copa clássica se mede na oficina.
const ler = lerComCopas;
const F0 = ler('flora.json'), F1 = ler('flora_f1.json'), ESTILO = ler('flora_estilo.json');
const ASSET: AssetPlanoFlora = {
  meshes: { ...comRaizes(F0).meshes, ...engrossarTroncosF1(F1.meshes) },
  ancoras: F1.meta.ancoras,
};

const tupla = (c: readonly number[]): CurvaArvore => ({ dx: c[0], dz: c[1], angulo: c[2], comprimento: c[3] });

describe('T2b — a árvore em duas metades', () => {
  it('o tronco sai inclinado, pende e volta à vertical no encaixe, sem quebra; a copa só translada', () => {
    for (const [angulo, L] of [[0.05, 2], [0.14, 3.5], [0.3, 6]]) {
      const c = { dx: 0.6, dz: 0.8, angulo, comprimento: L };
      // Ângulo do eixo: sai com 30% e chega ao máximo, zera no encaixe e acima.
      expect(eixoDaCurva(0, angulo, L)[2]).toBeCloseTo(0.3 * angulo, 9);
      expect(eixoDaCurva(L, angulo, L)[2]).toBeCloseTo(0, 9);
      let antes = curvarPonto([0, 0, 0], c), angAntes = 0.3 * angulo, comprimento = 0;
      for (let y = 0.05; y <= L + 3 + 1e-9; y += 0.05) {
        const p = curvarPonto([0, y, 0], c);
        const passo = Math.hypot(p[0] - antes[0], p[1] - antes[1], p[2] - antes[2]);
        expect(passo).toBeCloseTo(0.05, 4); // não estica
        comprimento += passo;
        const ang = Math.asin(Math.min(1, Math.hypot(p[0] - antes[0], p[2] - antes[2]) / passo));
        // Tangente contínua: o ângulo muda pouco de um passo para o outro (sem quebra).
        expect(Math.abs(ang - angAntes)).toBeLessThan(0.05 * 2.5 * angulo / L + 1e-6);
        if (y > L + 0.05) expect(ang).toBeLessThan(1e-6); // de pé acima do encaixe
        expect(p[0] * 0.8 - p[2] * 0.6).toBeCloseTo(0, 6); // sempre para (dx, dz)
        angAntes = ang;
        antes = p;
      }
      // A copa: o mesmo vetor para qualquer ponto (eixo vertical) e encaixada no topo do tronco.
      const copa = { ...c, comprimento: -L };
      const d0 = curvarPonto([0, L, 0], c);
      for (const p of [[0, L, 0], [1.2, L + 2, -0.7], [-0.4, 0.5, 2], [0, L + 5, 0]] as const) {
        const q = curvarPonto(p, copa);
        expect(q[0] - p[0]).toBeCloseTo(d0[0], 9);
        expect(q[1] - p[1]).toBeCloseTo(d0[1] - L, 9);
        expect(q[2] - p[2]).toBeCloseTo(d0[2], 9);
      }
      expect(d0[0] * 0.6 + d0[2] * 0.8).toBeGreaterThan(0);
    }
  });

  it.each(JANELAS)('árvores da beira: tronco curvado e copa de pé, encaixe sem quebra: semente %i, janela %i,%i', (s, x, z) => {
    const mapa = gerarJanela(x, z, s);
    const plano = planejarFlora(mapa, gerarVegetacao(mapa, s, { perfilFlora: 'f1' }), ASSET);
    const troncos = new Map(plano.itens.filter((i) => i.tipo === 'tronco').map((i) => [i.arvore, i]));
    let curvadas = 0;
    for (const copa of plano.itens.filter((i) => i.tipo === 'copa')) {
      const tronco = troncos.get(copa.arvore)!;
      if (!tronco.curva) { expect(copa.curva).toBeUndefined(); continue; }
      curvadas++;
      const t = tupla(tronco.curva), c = tupla(copa.curva!);
      const L = t.comprimento;
      expect(c.comprimento).toBe(-L);
      expect([c.dx, c.dz, c.angulo]).toEqual([t.dx, t.dz, t.angulo]);
      expect(t.angulo).toBeGreaterThan(0);
      expect(t.angulo).toBeLessThanOrEqual(24 * (Math.PI / 180) * CURVA_FATOR + 1e-9);
      // O encaixe fica na base da copa ou acima: nenhuma folha abaixo dele gira.
      const fy = faixaYDaMalha(ASSET.meshes[copa.malha])!;
      expect(L).toBeGreaterThanOrEqual(fy[0] - 1e-9);
      expect(L).toBeLessThan(faixaYDaMalha(ASSET.meshes[tronco.malha])![1]);
      // Eixo da copa alinhado à gravidade: base e topo andam o mesmo vetor.
      const baixo = curvarPonto([0, fy[0], 0], c), alto = curvarPonto([0, fy[1], 0], c);
      expect(alto[0]).toBeCloseTo(baixo[0], 9);
      expect(alto[2]).toBeCloseTo(baixo[2], 9);
      // Encaixe: o topo do tronco e a copa no mesmo ponto; o tronco ali já está vertical.
      const ponto = curvarPonto([0, L, 0], t), daCopa = curvarPonto([0, L, 0], c);
      for (let k = 0; k < 3; k++) expect(ponto[k]).toBeCloseTo(daCopa[k], 6);
      const acima = curvarPonto([0, L + 0.5, 0], t);
      expect(Math.hypot(acima[0] - ponto[0], acima[2] - ponto[2])).toBeLessThan(1e-6);
      // E o tronco pendeu de fato para a água.
      expect(ponto[0] * t.dx + ponto[2] * t.dz).toBeGreaterThan(0);
    }
    expect(curvadas).toBeGreaterThan(0);
  });
});

describe('T2b — salgueiro cheio e cortinas em pêndulo', () => {
  it('o salgueiro tem mais folhas e o pêndulo por vértice nos dois assets', () => {
    for (const [nome, malha, minimo] of [['flora.json', F0.meshes.Folhas_Salgueiro_0, 3240 * 1.5], ['flora_estilo.json', ESTILO.meshes.Folhas_Salgueiro_0, 810 * 1.5]] as const) {
      const m = malha as Malha;
      expect(m.tri, nome).toBeGreaterThan(minimo);
      expect(m.p!.length, nome).toBe(m.v.length);
      let pendentes = 0;
      for (let i = 0; i < m.p!.length; i += 3) {
        const [d, l] = [m.p![i], m.p![i + 1]];
        if (d > 0) {
          pendentes++;
          expect(l).toBeGreaterThan(1);
          expect(d).toBeLessThanOrEqual(l + 0.6); // a folha da ponta passa um pouco do raminho
        }
      }
      expect(pendentes / (m.p!.length / 3), nome).toBeGreaterThan(0.6);
    }
    // Só o salgueiro pende.
    for (const [n, m] of Object.entries({ ...F0.meshes, ...F1.meshes, ...ESTILO.meshes })) {
      if (!n.startsWith('Folhas_Salgueiro_')) expect((m as Malha).p, n).toBeUndefined();
    }
  });

  it('a cortina balança mais que a copa comum, desde a brisa, e fica presa onde pende', () => {
    // O balanço rígido da copa (`world.makeLeafMaterial`): 0,1 × força (até 1,6)
    // de tremor mais, com vento forte (> 0,35), até 0,85 do tronco.
    const copaMax = (f: number) => 0.1 * Math.min(f, 1.6) + 0.85 * Math.min(1, Math.max(0, (f - 0.35) / 1.2));
    for (const forca of [0.15, 0.3, 0.5, 1.2]) {
      for (const l of [1.5, 3, 4.5]) {
        let max = 0, min = Infinity;
        for (let t = 0; t < 20; t += 0.1) {
          // Dentro de um sopro de brisa (V2b: fora dele tudo fica quase parado).
          const b = balancoDaCortina(l, l, forca, t, 7, 1.3, 0, 1);
          max = Math.max(max, Math.abs(b.x));
          min = Math.min(min, b.x);
          expect(Math.abs(b.x)).toBeLessThanOrEqual(PORTE_CORTINA.teto + 1e-9);
          expect(b.y).toBeGreaterThanOrEqual(0);
        }
        // Na brisa a copa só treme; a cortina anda várias vezes isso. No vento
        // forte a cortina soma o pêndulo ao balanço da copa (o vértice leva os dois).
        if (forca <= 0.35) expect(max, `força ${forca}, ℓ ${l}`).toBeGreaterThan(3 * copaMax(forca));
        else expect(max).toBeGreaterThan(0.1);
        // A rajada que passa pela árvore (as bandas do V2, as da grama) a empurra mais.
        let comRajada = 0, semRajada = 0;
        for (let t = 0; t < 20; t += 0.1) {
          comRajada = Math.max(comRajada, Math.abs(balancoDaCortina(l, l, forca, t, 7, 1.3, 1).x));
          semRajada = Math.max(semRajada, Math.abs(balancoDaCortina(l, l, forca, t, 7, 1.3, 0).x));
        }
        expect(comRajada).toBeGreaterThan(semRajada);
        expect(max - Math.min(min, max), 'vaivém').toBeGreaterThan(0);
        expect(balancoDaCortina(0, l, forca, 3, 7, 1.3)).toEqual({ x: 0, y: 0 }); // preso no galho
        // B50: o meio anda menos que a ponta, com a fase atrasada até ela; B50c: t^1,4
        // (era a parábola, ~¼): o balanço chega mais longe pela mecha, ~0,38 da ponta.
        let meio = 0, ponta = 0;
        for (let t = 0; t < 20; t += 0.05) {
          meio = Math.max(meio, Math.abs(balancoDaCortina(l / 2, l, forca, t, 7, 1.3).x));
          ponta = Math.max(ponta, Math.abs(balancoDaCortina(l, l, forca, t, 7, 1.3).x));
        }
        expect(meio / ponta).toBeGreaterThan(0.3);
        expect(meio / ponta).toBeLessThan(0.45);
      }
    }
  });

  it('o atributo do pêndulo segue a troca de vértices do makeGeometry', () => {
    const a = atributoPendulo([1, 2, 3, 4, 5, 6, 7, 8, 9]);
    expect(Array.from(a.array)).toEqual([1, 2, 3, 7, 8, 9, 4, 5, 6]);
  });
});
