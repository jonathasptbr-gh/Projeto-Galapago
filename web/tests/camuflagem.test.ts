/**
 * QUANTO CADA ANIMAL É PERCEBIDO: a notoriedade no susto e na volta dos bichos (`sim/percepcao`), a cor do chão
 * (`sim/cor_do_chao`) e a camuflagem (`sim/camuflagem`). Tudo sorteado por semente.
 */
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import MICROFAUNA from '../../dados/microfauna.json';
import SUPERFICIE from '../../dados/superficie.json';
import { criarChao } from '../src/chao_view';
import { BOLA } from '../src/corpos/bola';
import { TINTA_FRAGMENTO, porATinta, uniformsDaTinta } from '../src/corpos/pelo_tingido';
import { GLSL_COR_MEDIA_GRAMA } from '../src/cor_grama';
import { GLSL_ESTILO_CHAO } from '../src/estilo_chao';
import type { AlvoDeGolpe } from '../src/sim/alvos';
import { ANIMAIS, medidasDe, type Animal } from '../src/sim/animal';
import { Camuflagem, CORES_DA_PALETA, diferenca, paletaDe, type DadosDaCamuflagem, type Paleta } from '../src/sim/camuflagem';
import { CenarioVivo, DEFS_CENA, paradaNoTronco, type MundoCena } from '../src/sim/cenario_vivo';
import type { Rgb } from '../src/sim/cor';
import { capimAVista, corDoCapim, coresDoChao, doMolhado, type CapimDeAgora, type LugarDoChao } from '../src/sim/cor_do_chao';
import { Golpes, type QuemGolpeia } from '../src/sim/golpes';
import { Microfauna, novoBicho, type Bicho, type ContextoMicro, type EspecieMicro, type JogadorMicro, type MundoMicro } from '../src/sim/microfauna';
import { Rng } from '../src/sim/rng';
import { Glsl, conferir, grade, trecho } from './apoio/glsl';
import { compilar } from './apoio/shader';

const SEMENTES = [1, 7, 23, 42, 99, 314], DT = 1 / 60;
const D = medidasDe('bola').camuflagem!;
/** O capim de verão, como o desenho o usa. */
const CAPIM: CapimDeAgora = { a: [0.55, 0.64, 0.2], b: [0.64, 0.71, 0.24], variacao: 0.05, matiz: 1, baseTom: 0.56, baseCor: [0.43, 1.22, 0.45], pontaTom: 0.83, molhado: 0.25, fria: [0.48, 1.17, 0.91], morna: [1.45, 0.94, 0.28], mancha: 0.7, tinta: [1, 1, 1] };
const NADA: LugarDoChao = { capim: false, quente: 0.5, campina: 0.5, terra: 0, rocha: 0, mata: 0, campo: 1, nua: 0, laje: false, umidade: 0, lama: 0, areia: 0, folhas: 0, podre: 0, queimado: 0, neve: 0, agua: false };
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

  /** Um bicho a `d` m dela, num estado, depois de um passo. */
  function umPasso(esp: EspecieMicro, b0: Partial<Bicho>, d: number, rumo: number, j0: Partial<JogadorMicro>): Bicho {
    const f = new Microfauna(42), b = Object.assign(novoBicho('t:0', esp, 0, 0, 20, 0, 0.5, true), { alfa: 1, ...b0 });
    f.bichos.set(b.id, b);
    f.passo(DT, { x: b.x + Math.cos(rumo) * d, z: b.z + Math.sin(rumo) * d, movendo: true, correndo: false, noAr: false, escondida: false, ...j0 }, CTX, MUNDO);
    return b;
  }
  const MICRO = MICROFAUNA as unknown as { volta: { longe_m: number; lenta: { perto_x: number } }; especies: Record<string, { susto_m: number }> };
  /** Cada regra vira nesta distância (m) no lobo; no outro, nela vezes a notoriedade. */
  const VIRAM: readonly [string, number, (d: number, rumo: number, notoriedade: number) => boolean][] = [
    ['quase encostado, parado', 1.2, (d, rumo, notoriedade) => umPasso('rato', {}, d, rumo, { movendo: false, notoriedade }).estado === 'livre'],
    ['o escondido, para sair', MICRO.volta.longe_m, (d, rumo, notoriedade) => umPasso('rato', { estado: 'escondido', fora: true }, d, rumo, { notoriedade }).seguroS > 0],
    ['o pássaro longe de casa, para confiar', MICRO.especies.passaro.susto_m * MICRO.volta.lenta.perto_x, (d, rumo, notoriedade) => umPasso('passaro', { fora: true }, d, rumo, { notoriedade }).confiaS > 0],
    ['o rato longe de casa, para confiar', MICRO.especies.rato.susto_m * MICRO.volta.lenta.perto_x, (d, rumo, notoriedade) => umPasso('rato', { fora: true }, d, rumo, { notoriedade }).confiaS > 0],
  ];
  it.each(VIRAM)('%s: a distância também é na proporção dela', (_nome, m, calmo) => {
    for (const s of SEMENTES) {
      const rumo = new Rng(s).next() * 7;
      for (const k of [1.5, 1, 0.6, 0.35, 0.2]) expect([calmo(m * k * 0.97, rumo, k), calmo(m * k * 1.03, rumo, k)], `${k}`).toEqual([false, true]);
    }
  });

  it.each(SEMENTES)('o esquilo também: o susto, o encostado e a distância em que desce; semente %i', (s) => {
    const c = new CenarioVivo(s), E = DEFS_CENA.esquilo, dia = { posicao: 1, noite: false };
    const mundo: MundoCena = { prof: () => 0, bioma: () => 'floresta', junco: () => null, altura: () => 0, tronco: (x, z) => ({ x: Math.round(x / 8) * 8, z: Math.round(z / 8) * 8 }) };
    c.refazer(0, 160, mundo, dia);
    const es = [...c.seres.values()].find((e) => e.esp === 'esquilo')!, inicio = structuredClone(es), rumo = new Rng(s).next() * 7;
    const passo = (d: number, movendo: boolean, notoriedade: number, estado: 'livre' | 'no_tronco'): typeof es => {
      Object.assign(es, structuredClone(inicio), { estado, x: 0, z: 160 });
      // No buraco ele já chegou ao alto.
      if (estado === 'no_tronco') Object.assign(es, { toca: 1, sobe: paradaNoTronco(es), seguroS: 0 });
      c.passo(DT, { x: Math.cos(rumo) * d, z: 160 + Math.sin(rumo) * d, movendo, correndo: false, noAr: false, escondida: false, notoriedade }, dia, mundo, []);
      return es;
    };
    for (const k of [1.5, 1, 0.6, 0.35, 0.2]) {
      for (const [m, movendo] of [[E.susto_m, true], [1.5, false]] as const) {
        expect([0.97, 1.03].map((u) => passo(m * k * u, movendo, k, 'livre').estado), `${k} a ${m}`).toEqual(['fugindo', 'livre']);
      }
      expect([0.97, 1.03].map((u) => passo(E.longe_m * k * u, true, k, 'no_tronco').seguroS > 0), `${k}, no buraco`).toEqual([false, true]);
      // O susto de outro bicho é entre os dois: ela não entra na conta.
      for (const u of [0.97, 1.03]) {
        Object.assign(es, structuredClone(inicio), { estado: 'livre', x: 0, z: 160 });
        c.passo(DT, { x: 15, z: 160, movendo: false, correndo: false, noAr: false, escondida: false, notoriedade: k }, dia, mundo, [{ x: E.susto_micro_m * u, z: 160 }]);
        expect(es.estado, `${k}, outro bicho a ${u}`).toBe(u < 1 ? 'fugindo' : 'livre');
      }
    }
  });
});

describe('a cor do chão é a dos shaders', () => {
  const r = new Rng(3), lugares = Array.from({ length: 40 }, (): [number, number, number, number] => [r.range(-1, 1), r.next(), r.next(), r.next()]);
  it('o capim, em qualquer mancha, campo, altura da lâmina e estação', () => {
    const g = new Glsl(`uniform vec3 uGramaA, uGramaB, uGramaBaseCor; uniform float uGramaVariacao, uGramaMatiz, uGramaBaseTom, uGramaPontaTom;\n${GLSL_ESTILO_CHAO}${GLSL_COR_MEDIA_GRAMA}
      vec3 alvo(float quente, float campo, float altura) { return corMediaDaGrama(quente, 0.5, altura) * corDoCampo(campo); }`);
    conferir(lugares, (quente, campina, altura, t) => g.por({
      uGramaA: CAPIM.a, uGramaB: CAPIM.b, uGramaBaseCor: CAPIM.baseCor, uGramaVariacao: t, uGramaMatiz: CAPIM.matiz, uGramaBaseTom: CAPIM.baseTom, uGramaPontaTom: CAPIM.pontaTom, uChaoFrio: CAPIM.fria, uChaoQuente: CAPIM.morna, uChaoMancha: CAPIM.mancha,
    }).funcao<number[]>('alvo')(quente, campina, altura), (quente, campina, altura, t) => corDoCapim({ ...NADA, quente, campina }, { ...CAPIM, variacao: t }, altura), 1e-6);
  });

  it('o molhado, no chão do bioma e na terra nua', () => {
    const mat = new THREE.MeshLambertMaterial();
    criarChao(mat, SUPERFICIE);
    const conta = trecho(compilar(mat).fragmentShader, 'float umidChao = ', '// 3) Serapilheira');
    const g = new Glsl(`uniform vec4 sp; uniform float terraRota, uUmidadeForca; uniform vec3 uUmidadeCor; vec3 alvo() { vec3 cor = vec3(1.0); ${conta} return cor; }`);
    const { cor, forca } = SUPERFICIE.visual.umidade;
    conferir(grade([0, 0.05, 0.2, 0.35, 1], [0, 0.5, 1]), (umidade, nua) => g.por({ sp: [0, umidade, 0, 0], terraRota: nua, uUmidadeForca: forca, uUmidadeCor: cor }).funcao<number[]>('alvo')(), doMolhado, 1e-6);
  });

  it('a folha e a laje escurecem na chuva, como as desenhadas', () => {
    const claro = (l: Partial<LugarDoChao>): number => coresDoChao({ ...NADA, ...l }, CAPIM).flat().reduce((a, b) => a + b);
    for (const l of [{ mata: 1, campo: 0, folhas: 1 }, { laje: true }]) expect(claro({ ...l, umidade: 1 })).toBeLessThan(claro(l) * 0.85);
  });

  it('o pelo sabe que a cor é de capim pelo chão, e não pelo tom: no inverno também, e na folha, na areia e sob a neve, não', () => {
    const inverno: CapimDeAgora = { ...CAPIM, a: [0.54, 0.43, 0.25], b: [0.64, 0.51, 0.3], matiz: 0.15 }, u = uniformsDaTinta(0.3);
    const g = new Glsl(`${TINTA_FRAGMENTO}\nfloat alvo() { vec4 t = tintaDoPelo(vec3(0.9), 1.0); return tintaCapim; }`);
    const capimNoPelo = (l: Partial<LugarDoChao>, estacao: CapimDeAgora): number => {
      const lugar = { ...NADA, ...l }, c = new Camuflagem();
      c.copiar(paletaDe(coresDoChao(lugar, estacao), [0, 1].map(() => capimAVista(lugar))));
      andar(c, 3);
      porATinta(u, c.pelo);
      return g.por({ uTintaCores: u.uTintaCores.value.flatMap((v) => v.toArray()), uTinta: u.uTinta.value.toArray(), vTinge: [0.05, 0.1, 0.02, 0.94] }).funcao('alvo')() as number;
    };
    for (const estacao of [CAPIM, inverno]) expect(capimNoPelo({ capim: true }, estacao)).toBeCloseTo(1, 5);
    for (const l of [{}, { mata: 1, campo: 0, folhas: 1 }, { areia: 1 }, { capim: true, neve: 1 }, { laje: true, capim: true }]) expect(capimNoPelo(l, CAPIM), JSON.stringify(l)).toBe(0);
  });

  it('a chuva sobre a terra já copiada a desmascara', () => {
    const terra = (umidade: number): Paleta => paletaDe(coresDoChao({ ...NADA, nua: 1, umidade }, CAPIM));
    expect(diferenca(terra(0), terra(0.5))).toBeGreaterThan(D.igual[0]);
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

  it('correndo, o toque não faz nada; e quem sai rolando no meio do gesto não desvira', () => {
    const eventos: string[] = [], g = new Golpes((e) => void eventos.push(e));
    const ela: QuemGolpeia = { x: 0, z: 0, rx: 1, rz: 0, adiante: 0.1, alto: 0, parado: false, corre: true, bote: false, pousou: false, boca: { x: 0.1, z: 0, alto: 0.1 }, alcanca: () => true };
    g.passo(DT, 'bola', ela, () => {});
    expect(g.pedir('bola', null, true)).toBe('recusado: correndo');
    expect([g.pose, eventos]).toEqual([null, []]);
    for (let f = 0; f < 1; f += 0.05) {
      const rola = BOLA.pose('correr', f, { marcha: { passada: 1, apoio: 0.5, alto: 0.1 } } as never);
      for (const quanto of [0.2, 0.6, 1]) expect(BOLA.golpe(rola, 'copia', quanto).corpo.g).toEqual(rola.corpo.g);
    }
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
