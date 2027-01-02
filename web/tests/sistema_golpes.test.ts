/** O que a boca dela alcança no jogo (`sistemas/golpes`): o mesmo chão, sem parede nem tronco de árvore no meio. */
import { describe, expect, it } from 'vitest';
import type { AlvoDeGolpe } from '../src/sim/alvos';
import { colisoresDe } from '../src/sim/contato';
import type { Perigo } from '../src/sim/desvio';
import { type ObjetoMapa, SUPERFICIE } from '../src/sim/mundo';
import { Rng } from '../src/sim/rng';
import { type Vec2, v2 } from '../src/sim/vec';
import { criarGolpes } from '../src/sistemas/golpes';
import type { FatosDoCorpo, Jogo, Quadro } from '../src/sistemas/tipos';
import { DT, Mesa } from './apoio/mesa';

const PX = 32;
function montar(alvo: { x: number; z: number }, chao: (x: number, z: number) => number, tipo: 'bicho' | 'tronco' = 'bicho', { y = undefined as number | undefined, ponte = null as number | null, objetos = [] as ObjetoMapa[], alto = 0, miudo = false, fundura = 0, desvia = false } = {}) {
  const m = new Mesa({ objetos }), { corpo, mundo } = m, buscas = { bicho: 0, tronco: 0 };
  const a: AlvoDeGolpe = { id: 'a', tipo, pos: v2(alvo.x, alvo.z), raio: 0.16, kg: 0.3, alto, y, segura: true, miudo, caido: false, empurrar: () => {}, prender: () => {}, levar: () => true, soltar: () => {} };
  const lista = (t: typeof tipo) => (...q: unknown[]): void => { buscas[t]++; if (t === tipo) (q.at(-1) as (a: AlvoDeGolpe) => void)(a); };
  const golpes = criarGolpes({
    janela: { mundo },
    chao: { px: (x: number, z: number) => v2(x * PX, z * PX), fundura: () => fundura, comLaje: chao, apoioAlto: () => ponte, cena: (p: Vec2, s = { x: 0, z: 0 }) => Object.assign(s, { x: p.x / PX, z: p.y / PX }) },
    criatura: { corpo, sobra: () => 0, medidas: () => ({ meio_m: 0.5, ...(desvia && { desvia }) }), ator: () => ({ adiante: () => 0.6 }) },
    fauna: { alvos: lista('bicho') }, troncos: { alvos: lista('tronco'), cortados: () => {} }, pedras: { alvos: () => {} },
  } as unknown as Jogo);
  let tempo = 0;
  const quadro = (n = 1): void => { for (let k = 0; k < n; k++) golpes.passo({ dt: DT, tempo: (tempo += DT) } as Quadro, { corpo, eventos: [], impactos: [], crateras: [] } as unknown as FatosDoCorpo); };
  return { corpo, mundo, quadro, buscas, alvo: a, morde: (): boolean => { corpo.golpear(null); quadro(12); return !!corpo.golpes.preso; } };
}
/** Ela, em metros, no começo da mesa. */
const ELA = { x: 200 / PX, z: 20 };

describe('o que a boca alcança', () => {
  it.each([1, 7, 23, 42, 99])('no mesmo chão, sim; embaixo ou em cima do paredão, não; semente %i', (s) => {
    const r = new Rng(s), a = { x: ELA.x + 0.8 + r.next() * 0.5, z: ELA.z + (r.next() - 0.5) * 0.4 };
    for (const tipo of ['bicho', 'tronco'] as const) for (const [d, pega] of [[0, true], [0.5, true], [-6, false], [6, false]] as const) {
      expect(montar(a, (x) => (x > ELA.x + 0.5 ? d : 0), tipo).morde(), `${tipo} a ${d} m`).toBe(pega);
    }
  });

  it.each([1, 7, 23, 42, 99])('por trás de uma árvore ou pedra alta, não; por cima da pedra baixa, sim; semente %i', (s) => {
    const r = new Rng(s), a = { x: ELA.x + 1.1 + r.next() * 0.3, z: ELA.z };
    for (const [altura, pega] of [[3, false], [0.3, true]] as const) {
      const j = montar(a, () => 0), c = v2((ELA.x + 0.6) * PX, ELA.z * PX);
      colisoresDe(j.mundo).definir('flora', [{ tipo: 'pedra', a: c, b: c, raio: 6, altura }]);
      expect(j.morde(), `${altura} m`).toBe(pega);
    }
  });

  it.each([1, 7, 23, 42, 99])('o bicho encostado no tronco da árvore se morde, e o de trás dela não; semente %i', (s) => {
    // A árvore fecha a célula inteira a quem anda; à boca, só o tronco fecha.
    const r = new Rng(s), cel = { x: 7, y: 19 + r.int(0, 1) }, arv = { x: cel.x + 0.5, z: cel.y + 0.5 }, d = Math.hypot(arv.x - ELA.x, arv.z - ELA.z), u = { x: (arv.x - ELA.x) / d, z: (arv.z - ELA.z) / d };
    for (const [alem, pega] of [[-0.28, true], [0.4, false]] as const) {
      const j = montar({ x: arv.x + u.x * alem, z: arv.z + u.z * alem }, () => 0, 'bicho', { objetos: [{ tipo: 'arvore', celula: [cel.x, cel.y] } as ObjetoMapa] }), c = v2(arv.x * PX, arv.z * PX);
      j.corpo.olhar = v2(u.x, u.z);
      colisoresDe(j.mundo).definir('flora', [{ tipo: 'arvore', a: c, b: c, raio: 0.35 * PX, altura: 5 }]);
      expect(j.mundo.caminhoLivre(v2(ELA.x * PX, ELA.z * PX), c, SUPERFICIE)).toBe(false);
      expect(j.morde(), `${alem} m`).toBe(pega);
    }
  });

  it('na ladeira que se anda a boca chega acima e abaixo; num barranco baixo também; no muro entre os dois, não', () => {
    const a = { x: ELA.x + 1.3, z: ELA.z };
    for (const [graus, longe, pega] of [[40, 1.3, true], [48, 1.3, true], [60, 0.85, true], [60, 1.3, false]] as const) for (const s of [1, -1]) {
      // (longe demais ladeira acima, a boca não chega)
      expect(montar({ x: ELA.x + longe, z: ELA.z }, (x) => s * (x - ELA.x) * Math.tan((graus * Math.PI) / 180)).morde(), `${s * graus}° a ${longe} m`).toBe(pega);
    }
    // O paredão pego de viés sobe pouco na reta, e é paredão do mesmo jeito.
    for (const falesia of [true, false]) {
      const j = montar(a, (x) => (x - ELA.x) * 1.1);
      j.mundo.falesiaEm = (p) => falesia && p.x / PX > ELA.x + 0.5 && p.x / PX < ELA.x + 0.9;
      expect(j.morde(), `falésia ${falesia}`).toBe(!falesia);
    }
    // O canto fino, também.
    for (let em = 0.3; em < 0.9; em += 0.07) {
      const j = montar(a, (x) => (x - ELA.x) * 1.1);
      j.mundo.falesiaEm = (p) => p.x / PX > ELA.x + em && p.x / PX < ELA.x + em + 0.12;
      expect(j.morde(), `canto a ${em} m`).toBe(false);
    }
    for (const [alto, pega] of [[1, true], [2, false]] as const) expect(montar(a, (x) => (x > ELA.x + 0.5 && x < ELA.x + 0.9 ? alto : 0)).morde(), `muro de ${alto} m`).toBe(pega);
  });

  it('em cima do tronco-ponte ela está na altura dele: morde quem está na margem, e não quem está no fundo', () => {
    const a = { x: ELA.x + 1.2, z: ELA.z }, vala = (fundo: number, ate: number) => (x: number): number => (x < ELA.x + ate ? fundo : 0);
    expect(montar(a, vala(-3, 0.5), 'bicho', { ponte: 0.1 }).morde()).toBe(true);
    expect(montar(a, () => -3, 'bicho', { ponte: 0.1 }).morde()).toBe(false);
    // O tronco que passa por cima da vala: da margem, sim; de dentro dela, não.
    expect(montar(a, (x) => (x > ELA.x + 0.5 ? -3 : 0), 'tronco', { y: 0.1 }).morde()).toBe(true);
    expect(montar(a, () => -3, 'tronco', { y: 0.1 }).morde()).toBe(false);
  });

  it('correndo, quem se desvia recebe os bichos do chão, com o lugar e para onde vão; parado, ninguém; nem os miúdos, os de cima e os do fundo', () => {
    const ver = (j: ReturnType<typeof montar>, corre = true): readonly Perigo[] => {
      j.corpo.correndo = () => corre;
      j.corpo.emDeslocamento = () => corre;
      j.quadro();
      j.alvo.pos.y += 2 * DT;
      j.quadro();
      return [...j.corpo.desvio.perigos.values()].flat();
    };
    const a = { x: ELA.x + 3, z: ELA.z }, [v, ...resto] = ver(montar(a, () => 0, 'bicho', { desvia: true }));
    expect(resto).toEqual([]);
    expect([v.p.x / PX, v.p.y / PX, v.raio / PX, v.vai.x / PX, v.vai.y / PX].map((n) => +n.toFixed(3))).toEqual([a.x, +(a.z + 2 * DT).toFixed(3), 0.16, 0, 2]);
    expect(ver(montar(a, () => 0, 'bicho', { desvia: true }), false)).toEqual([]);
    for (const fora of [{ miudo: true }, { alto: 1.5 }, { fundura: 1 }, { desvia: false }]) expect([fora, ver(montar(a, () => 0, 'bicho', { desvia: true, ...fora }))]).toEqual([fora, []]);
  });

  it('correndo, a boca não procura ninguém; no bote, só os bichos: os troncos ficam para a mordida', () => {
    const j = montar({ x: 50, z: 50 }, () => 0);
    j.corpo.correndo = () => true;
    j.corpo.emDeslocamento = () => true;
    j.quadro(30);
    expect(j.buscas).toEqual({ bicho: 0, tronco: 0 });
    j.corpo.noBote = () => true;
    j.quadro(30);
    expect(j.buscas).toEqual({ bicho: 30, tronco: 0 });
    j.corpo.golpear(null);
    j.quadro(12);
    expect(j.buscas.tronco).toBeGreaterThan(0);
  });
});
