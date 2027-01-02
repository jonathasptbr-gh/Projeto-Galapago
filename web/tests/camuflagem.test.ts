/**
 * QUANTO CADA ANIMAL É PERCEBIDO: a notoriedade no susto e na volta dos bichos (`sim/percepcao`), a cor do chão
 * (`sim/cor_do_chao`) e a camuflagem (`sim/camuflagem`). Tudo sorteado por semente.
 */
import { describe, expect, it } from 'vitest';
import type { AlvoDeGolpe } from '../src/sim/alvos';
import { ANIMAIS, medidasDe, type Animal } from '../src/sim/animal';
import { Camuflagem, CORES_DA_PALETA, diferenca, paletaDe, type DadosDaCamuflagem, type Paleta } from '../src/sim/camuflagem';
import type { Rgb } from '../src/sim/cor';
import { coresDoChao, type CapimDeAgora, type LugarDoChao } from '../src/sim/cor_do_chao';
import { Golpes, type QuemGolpeia } from '../src/sim/golpes';
import { Microfauna, novoBicho, type ContextoMicro, type EspecieMicro, type JogadorMicro, type MundoMicro } from '../src/sim/microfauna';
import { Rng } from '../src/sim/rng';

const SEMENTES = [1, 7, 23, 42, 99, 314], DT = 1 / 60;
const D = medidasDe('bola').camuflagem!;
/** O capim de verão, como o desenho o usa. */
const CAPIM: CapimDeAgora = { a: [0.55, 0.64, 0.2], b: [0.64, 0.71, 0.24], variacao: 0.05, matiz: 1, baseTom: 0.56, baseCor: [0.43, 1.22, 0.45], pontaTom: 0.83, molhado: 0.25, fria: [0.48, 1.17, 0.91], morna: [1.45, 0.94, 0.28], mancha: 0.7, tinta: [1, 1, 1] };
const NADA: LugarDoChao = { capim: false, quente: 0.5, campina: 0.5, terra: 0, rocha: 0, mata: 0, campo: 1, laje: false, umidade: 0, lama: 0, areia: 0, folhas: 0, podre: 0, queimado: 0, neve: 0, agua: false };
const CHAOS: Readonly<Record<string, Partial<LugarDoChao>>> = { capim: { capim: true }, terra: {}, areia: { areia: 1 }, neve: { neve: 1 }, pedra: { laje: true }, folhas: { mata: 1, campo: 0, folhas: 1 }, lama: { lama: 1 }, queimada: { queimado: 1 } };
/** O chão em volta, com as manchas de um lugar de verdade. */
function chao(tipo: string, r: Rng): Paleta {
  return paletaDe(Array.from({ length: 11 }, () => coresDoChao({ ...NADA, quente: r.next(), campina: r.next(), umidade: r.next() * 0.2, ...CHAOS[tipo] }, CAPIM)).flat());
}
const andar = (c: Camuflagem, s: number, d: DadosDaCamuflagem = D): void => { for (let t = 0; t < s; t += DT) c.passo(DT, d); };

describe('a notoriedade', () => {
  const de = (a: Animal): number => medidasDe(a).notoriedade;
  it('do mais notado ao menos: bisão, lobo, garça, bola e cobra; o lobo é a régua', () => {
    expect([...ANIMAIS].sort((a, b) => de(b) - de(a))).toEqual(['bisao', 'lobo', 'garca', 'bola', 'cobra']);
    expect(de('lobo')).toBe(1);
  });

  const CTX: ContextoMicro = { estacao: 0, noite: false, dias: 0 };
  const MUNDO = { prof: () => 0, junco: () => null, lama: () => 1, altura: () => 0, leito: () => 0, lamina: () => null, cheia: () => 0, entorno: () => false, bioma: () => 'planicie', copa: () => null, pedras: () => [], corrente: () => null, lago: () => false } as unknown as MundoMicro;
  /** A que distância o bicho foge de quem vem andando até ele. */
  function assusta(esp: EspecieMicro, notoriedade: number | undefined, rumo: number): number {
    const f = new Microfauna(42), b = Object.assign(novoBicho('t:0', esp, 0, 0, 20, 0, 0.5, true), { alfa: 1 });
    f.bichos.set(b.id, b);
    for (let d = 8; d > 0; d -= 0.02) {
      const j: JogadorMicro = { x: b.x + Math.cos(rumo) * d, z: b.z + Math.sin(rumo) * d, movendo: true, correndo: false, noAr: false, escondida: false, notoriedade };
      f.passo(DT, j, CTX, MUNDO);
      if (b.estado === 'fugindo' || b.trajeto) return Math.hypot(b.x - j.x, b.z - j.z);
    }
    return 0;
  }
  it.each(SEMENTES)('encurta ou alonga o susto na proporção dela; sem ela, é o do lobo; semente %i', (s) => {
    const r = new Rng(s), rumo = r.next() * 7;
    for (const esp of ['rato', 'sapo'] as const) {
      const lobo = assusta(esp, undefined, rumo);
      expect(lobo).toBeGreaterThan(1);
      expect(assusta(esp, 1, rumo)).toBe(lobo);
      for (const k of [1.5, 0.8, 0.6, 0.35, 0.2]) expect(assusta(esp, k, rumo) / lobo, `${esp} ${k}`).toBeCloseTo(k, 1);
    }
  });
});

describe('a camuflagem', () => {
  it.each(SEMENTES)('copiado o chão, ele fica no mesmo chão com a notoriedade de camuflado; semente %i', (s) => {
    const r = new Rng(s);
    for (const tipo of Object.keys(CHAOS)) {
      const c = new Camuflagem();
      c.copiar(chao(tipo, r));
      andar(c, 3);
      c.comparar(chao(tipo, r), D);
      andar(c, 2);
      expect(c.notoriedade(0.6, D), tipo).toBeCloseTo(D.notoriedade, 1);
      expect(c.pelo.quanto, tipo).toBe(1);
    }
  });

  it.each(SEMENTES)('em chão de outra cor ela não engana, e desbota devagar até o branco; semente %i', (s) => {
    const r = new Rng(s);
    for (const [de, ate] of [['capim', 'terra'], ['capim', 'areia'], ['capim', 'neve'], ['capim', 'pedra'], ['terra', 'capim'], ['areia', 'capim'], ['neve', 'terra'], ['pedra', 'capim'], ['folhas', 'neve'], ['areia', 'lama']] as const) {
      const c = new Camuflagem();
      c.copiar(chao(de, r));
      andar(c, 3);
      c.comparar(chao(ate, r), D);
      andar(c, 1.2);
      expect(c.notoriedade(0.6, D), `${de} → ${ate}`).toBeGreaterThan(0.5);
      expect(c.pelo.quanto, `${de} → ${ate}`).toBeGreaterThan(0.6);
      andar(c, D.desbota_s * 1.6);
      expect(c.tingido, `${de} → ${ate}`).toBe(false);
      expect(c.notoriedade(0.6, D)).toBe(0.6);
    }
  });

  it('a percepção muda sem salto: ao copiar, ao sair do chão, ao copiar de novo e ao desfazer', () => {
    const r = new Rng(5), c = new Camuflagem(), capim = chao('capim', r), terra = chao('terra', r);
    let antes = c.notoriedade(0.6, D), maior = 0;
    for (let k = 0; k < 900; k++) {
      if (k === 10) c.copiar(capim);
      if (k === 200) c.comparar(terra, D);
      if (k === 300) c.copiar(terra);
      if (k === 420) c.copiar(terra);
      if (k === 600) c.desfazer();
      c.passo(DT, D);
      const n = c.notoriedade(0.6, D);
      if (k > 400 && k < 600) expect(n, `quadro ${k}`).toBeLessThan(0.25);
      maior = Math.max(maior, Math.abs(n - antes));
      antes = n;
    }
    expect(maior).toBeLessThan(0.03);
    expect(c.tingido).toBe(false);
    expect(antes).toBe(0.6);
  });

  it('a paleta guarda mais de uma cor, no máximo as do pelo, e as partes somam 1', () => {
    for (const s of SEMENTES) for (const tipo of Object.keys(CHAOS)) {
      const p = chao(tipo, new Rng(s));
      if (tipo !== 'neve' && tipo !== 'queimada') expect(p.cores.length, tipo).toBeGreaterThan(1);
      expect(p.cores.length).toBeLessThanOrEqual(CORES_DA_PALETA);
      expect(p.partes.reduce((a, b) => a + b)).toBeCloseTo(1);
      expect(diferenca(p, p)).toBe(0);
    }
    // Metade capim e metade terra: as duas ficam nela.
    const meio = paletaDe(['capim', 'terra'].flatMap((t) => coresDoChao({ ...NADA, ...CHAOS[t] }, CAPIM)));
    const verde = (c: Rgb): boolean => c[1] > c[0];
    expect(meio.cores.some(verde) && !meio.cores.every(verde)).toBe(true);
  });
});

describe('o toque que copia', () => {
  it('não procura ninguém, avisa uma vez no fim do preparo e volta sozinho', () => {
    const eventos: string[] = [], g = new Golpes((e) => void eventos.push(e));
    const ela: QuemGolpeia = { x: 0, z: 0, rx: 1, rz: 0, adiante: 0.1, alto: 0, parado: true, corre: false, bote: false, pousou: false, boca: { x: 0.1, z: 0, alto: 0.1 }, alcanca: () => true };
    let buscas = 0;
    const cada = (..._: unknown[]): void => void buscas++;
    expect(g.pedir('bola', null, true)).toBe('ok: golpe');
    expect(g.pose?.qual).toBe('copia');
    for (let k = 0; k < 60; k++) g.passo(DT, 'bola', ela, cada);
    expect(eventos).toEqual(['golpe:copia', 'golpe:camufla']);
    expect([buscas, g.pose, g.ocupa]).toEqual([0, null, false]);
  });

  it('correndo, ele rola e derruba quem está na frente, com menos força que o lobo', () => {
    const eventos: string[] = [], g = new Golpes((e) => void eventos.push(e)), levou: number[] = [];
    const rato: AlvoDeGolpe = { id: 'r', tipo: 'bicho', pos: { x: 1, y: 0.05 }, raio: 0.16, kg: 0.3, alto: 0, segura: true, miudo: false, caido: false, empurrar: (_d, v) => { levou.push(v); (rato as { caido: boolean }).caido = true; }, prender: () => {}, levar: () => true, soltar: () => {} };
    const ela: QuemGolpeia = { x: 0, z: 0, rx: 1, rz: 0, adiante: 0.1, alto: 0, parado: false, corre: true, bote: false, pousou: false, boca: { x: 0.1, z: 0, alto: 0.1 }, alcanca: () => true };
    for (let k = 0; k < 40; k++) {
      ela.x += 0.05;
      g.passo(DT, 'bola', ela, (_x, _z, _r, _a, visita) => visita(rato));
    }
    expect(levou).toHaveLength(1);
    expect(levou[0]).toBeLessThan(2.4);
    expect(eventos).toEqual(['golpe:acerto:r']);
  });
});
