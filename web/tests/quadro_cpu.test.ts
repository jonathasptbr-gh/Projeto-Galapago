/**
 * Checagens repetidas por quadro (fatia de CPU do estudo de 2026-12-15): cada
 * atalho dá o MESMO resultado da conta antiga (`Object.is` / igualdade de
 * estado), só sem refazê-la.
 */
import { describe, expect, it } from 'vitest';
import { obstaculosMaisPerto, obstaculosPerto, type ObstaculoAgua } from '../src/sim/agua_fluidez';
import { GradeCopas, coberturaDeCopa, type CopaCobertura } from '../src/sim/cobertura_copa';
import { AMBIENTE_NEUTRO, type AmbienteFogo, Fogo, fichaDaCelula } from '../src/sim/fogo';
import { Rng } from '../src/sim/rng';
import { cascaPodeAparecer } from '../src/relevo_view';

/** A varredura inteira, sem a saída antecipada: a régua do L1.13a. */
function cascaVarrendoTudo(
  textura: Uint8Array,
  bordaN: readonly [number, number],
  bordaL: readonly [number, number],
  ruido: number,
): boolean {
  const passo = (a: number, b: number, x: number): number => {
    const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
    return t * t * (3 - 2 * t);
  };
  let rMax = 0, gMax = 0;
  for (let p = 0; p < textura.length; p += 4) {
    rMax = Math.max(rMax, textura[p]);
    gMax = Math.max(gMax, textura[p + 1]);
  }
  const soma = passo(bordaN[0] - ruido, bordaN[1] - ruido, (rMax + 1) / 255)
    + passo(bordaL[0] - ruido, bordaL[1] - ruido, (gMax + 1) / 255);
  return soma >= 0.02 - 1e-3;
}

describe('N1 — os obstáculos mais perto sem ordenar a lista inteira', () => {
  it('mesma lista, na mesma ordem, com empates e qualquer máximo', () => {
    const rng = new Rng(17);
    let erradas = 0, primeira = '';
    for (let caso = 0; caso < 400; caso++) {
      const n = Math.floor(rng.next() * 60);
      const lista: ObstaculoAgua[] = [];
      for (let i = 0; i < n; i++) {
        // Coordenadas em passo de 0,5: muitos empates exatos de distância.
        lista.push({ x: Math.round(rng.next() * 40) / 2, z: Math.round(rng.next() * 40) / 2, forca: rng.next() });
        if (rng.next() < 0.1 && i > 0) lista.push(lista[Math.floor(rng.next() * i)]);
      }
      const x = Math.round(rng.next() * 40) / 2, z = Math.round(rng.next() * 40) / 2;
      for (const max of [0, 1, 3, 12, 12.5, 100, Infinity, -1, Number.NaN]) {
        const a = obstaculosPerto(lista, x, z, max), b = obstaculosMaisPerto(lista, x, z, max);
        // O mesmo objeto em cada lugar, não só um igual.
        if (b.length === a.length && a.every((o, k) => Object.is(b[k], o))) continue;
        erradas++;
        primeira ||= `caso ${caso}, máximo ${max}`;
      }
    }
    expect(erradas, primeira).toBe(0);
  });

  it('coordenada inválida cai na conta antiga', () => {
    const lista = [{ x: 1, z: 1, raio: 1 }, { x: Number.NaN, z: 0, raio: 1 }, { x: 0, z: 0, raio: 1 }];
    expect(obstaculosMaisPerto(lista, 0, 0, 2)).toEqual(obstaculosPerto(lista, 0, 0, 2));
  });
});

describe('L1.13f — cobertura de copa por grade', () => {
  it('mesmo número da varredura de todas as copas', () => {
    const rng = new Rng(5);
    const copas: CopaCobertura[] = [];
    for (let i = 0; i < 300; i++) copas.push({ x: rng.next() * 120 - 60, z: rng.next() * 120 - 60, raio: rng.next() * 7 });
    copas.push({ x: 3, z: 3, raio: 0 }, { x: 1e12, z: 0, raio: 2 }, { x: 0, z: 0, raio: Infinity }, { x: Number.NaN, z: 0, raio: 3 });
    const sem = copas.filter((c) => c.raio !== Infinity);
    for (const lista of [copas, sem]) {
      const grade = new GradeCopas(lista);
      let erradas = 0, refeitas = 0, primeira = '';
      for (let k = 0; k < 5000; k++) {
        let x = rng.next() * 140 - 70, z = rng.next() * 140 - 70;
        // Metade na borda exata de uma copa (o caso de `d < raio` no limite) e em múltiplos de 4.
        if (k % 4 === 1) { const c = sem[k % 290]; x = c.x + c.raio; z = c.z; }
        if (k % 4 === 2) { x = Math.round(x / 4) * 4; z = Math.round(z / 4) * 4; }
        const certa = coberturaDeCopa(lista, x, z);
        const primeiraVez = grade.cobertura(x, z);
        // A mesma consulta de novo não refaz a conta.
        const contas = grade.contas;
        const deNovo = grade.cobertura(x, z);
        if (grade.contas !== contas) refeitas++;
        if (Object.is(primeiraVez, certa) && Object.is(deNovo, certa)) continue;
        erradas++;
        primeira ||= `${x}, ${z}: ${primeiraVez} e ${deNovo} × ${certa}`;
      }
      expect(erradas, primeira).toBe(0);
      expect(refeitas).toBe(0);
      for (const [x, z] of [[Number.NaN, 0], [Infinity, 2], [1e9, 1e9]]) {
        expect(Object.is(grade.cobertura(x, z), coberturaDeCopa(lista, x, z))).toBe(true);
      }
    }
  });
});

describe('L1.13a — a casca sai cedo da varredura do splat', () => {
  it('mesma resposta da varredura inteira', () => {
    const rng = new Rng(23);
    const bordas: Array<[[number, number], [number, number], number]> = [
      [[0.18, 0.55], [0.35, 0.75], 0.2], [[0.3, 0.6], [0.5, 0.9], 0.05], [[0.02, 0.1], [0.9, 0.95], 0],
    ];
    let sim = 0, nao = 0;
    for (let caso = 0; caso < 600; caso++) {
      const t = new Uint8Array(4 * 200);
      const teto = Math.floor(rng.next() * 256);
      for (let i = 0; i < t.length; i++) t[i] = Math.floor(rng.next() * (rng.next() < 0.9 ? teto / 4 : teto));
      for (const [n, l, r] of bordas) {
        const antes = cascaVarrendoTudo(t, n, l, r);
        expect(cascaPodeAparecer(t, n, l, r)).toBe(antes);
        if (antes) sim++; else nao++;
      }
    }
    expect(sim).toBeGreaterThan(50);
    expect(nao).toBeGreaterThan(50);
  });
});

describe('L1.6 — fogo apagado', () => {
  const grade = (): Fogo => {
    const f = new Fogo(12, 10, [0, 0], 7, { foco: { raio_verde: 500 } });
    for (let z = 0; z < 10; z++) for (let x = 0; x < 12; x++) f.definirCelula({ x, y: z }, fichaDaCelula('campo', 'mata'));
    return f;
  };
  const SECO: AmbienteFogo = { ...AMBIENTE_NEUTRO, secura: 0.9, chuva: 0.3, dias: 0.02, vento: { x: 1, y: 0.2 } };

  it('sem célula ativa o passo não lê o ambiente: o fogo depois é o mesmo', () => {
    const a = grade(), b = grade();
    expect(a.nAtivos).toBe(0);
    for (let q = 0; q < 37; q++) {
      a.passo(0.033, SECO);
      b.passo(0.033, AMBIENTE_NEUTRO);
    }
    expect(a.versao).toBe(b.versao);
    // O resto acumulado é o mesmo: acesos no mesmo quadro, queimam igual.
    a.acender({ x: 5, y: 5 }, SECO);
    b.acender({ x: 5, y: 5 }, SECO);
    expect(a.nAtivos).toBe(1);
    for (let q = 0; q < 90; q++) {
      a.passo(0.033, SECO);
      b.passo(0.033, SECO);
    }
    expect(b.nAtivos).toBe(a.nAtivos);
    expect(b.ativos()).toEqual(a.ativos());
    expect(Array.from(b.calor)).toEqual(Array.from(a.calor));
    expect(Array.from(b.queimado)).toEqual(Array.from(a.queimado));
    expect(b.versao).toBe(a.versao);
  });
});
