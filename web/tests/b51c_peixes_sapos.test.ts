import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { DEFS_MICRO, LEITURAS, Microfauna, type ContextoMicro, type JogadorMicro, type MundoMicro } from '../src/sim/microfauna';
import { origemDoSelo } from '../src/mundo_chunks';
import { juncoMaisPerto } from '../src/sim/mapa/abrigo_junco';
import { aguaComBordaEm } from '../src/sim/mapa/relevo';
import {
  AGUA_MICRO, ARRANQUE_AVANCO, COMPRIMENTO_MALHA, NADO, avancoDoArranque, criarMicrofaunaView,
  geometriaDaAgua, geometriaDasFormas, passoDoPeixe, type MundoMicroView, type PeixeDesenhado,
} from '../src/microfauna_view';
import { TRIANGULOS_AGUA, TRIANGULOS_DESENHO } from './triangulos_bichos';

/** B51c: o lago de mentira do B51b — água visível para x ≥ 21, margem aberta em 17 ≤ x < 20 (z ≥ 0). */
const mundo: MundoMicro = {
  prof: (x) => (x < 20 ? 0 : x < 40 ? 0.25 : 2),
  borda: (x) => (x < 15 ? -Infinity : x - 21),
  bioma: () => 'planicie',
  junco: () => null,
  lama: (x, z) => (x >= 17 && x < 20 && z >= 0 ? 0.9 : 0),
};
const ctx: ContextoMicro = { estacao: 0, noite: false, dias: 0, come: () => true, comFome: true };
const parada = { x: 26, z: 0, movendo: false, correndo: false, noAr: false, nadando: false, escondida: false };

const novoPeixe = (): PeixeDesenhado => ({
  x: 0, z: 0, vx: 0, vz: 0, rumo: 0, giro: 0, fase: 0, amp: NADO.ampBase, curva: 0, alfa: 0, flanco: 0, faseB: 0.3, real: 0.3, sup: 0, desce: 0,
});

describe('B51c — o nado sem cortes', () => {
  it('o avanço do arranque só cresce e não salta (no B51b voltava 2,2 rad para trás)', () => {
    for (const fase of [0.05, 0.4, 0.93]) {
      let antes = avancoDoArranque(0, fase);
      for (let t = 0.01; t < 60; t += 0.01) {
        const a = avancoDoArranque(t, fase);
        expect(a).toBeGreaterThanOrEqual(antes - 1e-9);
        // No arranque (0,5 s) avança no máximo ~2,2·π/2 por segundo.
        expect(a - antes).toBeLessThan(ARRANQUE_AVANCO * Math.PI * 0.5 * 0.01 / AGUA_MICRO.arranqueS + 1e-6);
        antes = a;
      }
    }
  });

  it('o peixe desenhado segue o alvo sem saltar, mesmo quando o alvo pula (livre → fuga)', () => {
    const p = novoPeixe();
    let alvo = { x: 0.3, z: 0 };
    for (let k = 0; k < 600; k++) {
      if (k === 200) alvo = { x: 2.3, z: 1.5 }; // a fuga: o alvo vai a 2 m de uma vez
      const fuga = k >= 200;
      const x0 = p.x, z0 = p.z, f0 = p.fase;
      passoDoPeixe(p, 1 / 60, alvo.x, alvo.z, fuga, 1, 0);
      expect(Math.hypot(p.x - x0, p.z - z0)).toBeLessThanOrEqual((fuga ? NADO.vMaxFuga : NADO.vMax) / 60 + 1e-9);
      // A cauda só avança (a fase soma; nunca volta), e a curva fica no teto.
      expect(((p.fase - f0) + Math.PI * 2000) % (Math.PI * 2000)).toBeLessThan(NADO.hzMax * Math.PI * 2 / 60 + 1e-9);
      expect(Math.abs(p.curva)).toBeLessThanOrEqual(NADO.curvaMax + 1e-12);
    }
    expect(Math.hypot(p.x - 2.3, p.z - 1.5)).toBeLessThan(0.05);
    // Nadou mais rápido na fuga: a amplitude subiu e depois voltou perto da de parado.
    expect(p.amp).toBeLessThan(NADO.ampBase + 0.2);
  });

  it('entra aos poucos (~1,4 s) e sai aos poucos (~0,9 s)', () => {
    const p = novoPeixe();
    passoDoPeixe(p, 1 / 60, 0, 0, false, 1, 0);
    expect(p.alfa).toBeLessThan(0.05);
    for (let k = 0; k < Math.round(NADO.entraS * 30); k++) passoDoPeixe(p, 1 / 60, 0, 0, false, 1, 0);
    expect(p.alfa).toBeGreaterThan(0.4);
    expect(p.alfa).toBeLessThan(0.6);
    for (let k = 0; k < 120; k++) passoDoPeixe(p, 1 / 60, 0, 0, false, 1, 0);
    expect(p.alfa).toBe(1);
    passoDoPeixe(p, 1 / 60, 0, 0, false, 0, 0);
    expect(p.alfa).toBeGreaterThan(0.95);
    for (let k = 0; k < Math.round(NADO.saiS * 60); k++) passoDoPeixe(p, 1 / 60, 0, 0, false, 0, 0);
    expect(p.alfa).toBeLessThanOrEqual(1e-9);
  });

  it('na vista: o peixe nasce transparente e aparece; assustado, foge e some aos poucos', () => {
    const m: MundoMicroView = { ...mundo, lama: undefined, altura: () => 0, lago: () => true, prof: (x) => (x < 20 ? 0 : x < 30 ? 0.25 : 2) };
    const cena = new THREE.Scene();
    const v = criarMicrofaunaView(cena, 42);
    const malha = cena.getObjectByName('microfauna-agua') as THREE.InstancedMesh;
    const dados = malha.geometry.getAttribute('aDado') as THREE.InstancedBufferAttribute;
    const alfaDoPeixe = (): number => {
      let a = 0;
      for (let i = 0; i < malha.count; i++) if (dados.getX(i) === 0) a = Math.max(a, dados.getY(i));
      return a;
    };
    v.sim.refazer(26, 0, m, ctx);
    v.quadro(1 / 60, parada, ctx, m, null);
    expect(alfaDoPeixe()).toBeLessThan(0.05);
    for (let k = 0; k < 150; k++) v.quadro(1 / 60, parada, ctx, m, null);
    expect(alfaDoPeixe()).toBeCloseTo(AGUA_MICRO.alfaPeixe, 2);
    // Um abalo em cada peixe: fogem, chegam ao fundo e somem — aos poucos, não de uma vez.
    const peixes = [...v.sim.bichos.values()].filter((b) => b.esp === 'peixe');
    expect(peixes.length).toBeGreaterThan(0);
    v.quadro(1 / 60, parada, ctx, m, null, { abalos: peixes.map((p) => ({ tipo: 'bote' as const, x: p.x, z: p.z })) });
    // (ela no ar: ninguém se sente seguro para voltar)
    const alfas: number[] = [];
    for (let k = 0; k < 600; k++) {
      v.quadro(1 / 60, { ...parada, noAr: true }, ctx, m, null);
      alfas.push(alfaDoPeixe());
    }
    expect(peixes.every((b) => b.estado === 'escondido')).toBe(true);
    let maiorQueda = 0;
    for (let k = 1; k < alfas.length; k++) maiorQueda = Math.max(maiorQueda, alfas[k - 1] - alfas[k]);
    expect(maiorQueda).toBeLessThan(0.1);
    expect(alfas[alfas.length - 1]).toBeLessThan(0.01);
  });
});

describe('B51c — as malhas', () => {
  it('a da água: o quad e o peixe 3D (comprimento 1, focinho em +x), em poucos triângulos', () => {
    const g = geometriaDaAgua();
    const pos = g.getAttribute('position'), parte = g.getAttribute('aParte');
    expect(pos.count / 3).toBe(TRIANGULOS_AGUA.quad + TRIANGULOS_AGUA.peixe);
    let xmin = Infinity, xmax = -Infinity, ymin = Infinity, ymax = -Infinity, zmax = 0;
    for (let i = 0; i < pos.count; i++) {
      if (parte.getX(i) < 0.5) continue;
      xmin = Math.min(xmin, pos.getX(i));
      xmax = Math.max(xmax, pos.getX(i));
      ymin = Math.min(ymin, pos.getY(i));
      ymax = Math.max(ymax, pos.getY(i));
      zmax = Math.max(zmax, Math.abs(pos.getZ(i)));
    }
    expect(xmax - xmin).toBeCloseTo(1, 5);
    expect(xmax).toBeCloseTo(0.5, 5);
    // Volume: alto e largo, não um cartão.
    expect(ymax - ymin).toBeGreaterThan(0.15);
    expect(zmax).toBeGreaterThan(0.08);
  });

  it('a das formas: o sapo novo (corpo, olhos, pernas e braços) no comprimento da escala real', () => {
    const g = geometriaDasFormas();
    const pos = g.getAttribute('position'), parte = g.getAttribute('aParte');
    expect(pos.count / 3).toBe(TRIANGULOS_DESENHO.ico + TRIANGULOS_DESENHO.passaro + TRIANGULOS_DESENHO.sapo + TRIANGULOS_DESENHO.rato);
    let xmin = Infinity, xmax = -Infinity, nCorpo = 0, nPernas = 0, larg = 0;
    for (let i = 0; i < pos.count; i++) {
      const p = parte.getX(i);
      if (p === 5) {
        nCorpo++;
        xmin = Math.min(xmin, pos.getX(i));
        xmax = Math.max(xmax, pos.getX(i));
      }
      if (p === 6) {
        nPernas++;
        larg = Math.max(larg, Math.abs(pos.getZ(i)));
      }
    }
    expect(xmax - xmin).toBeCloseTo(COMPRIMENTO_MALHA.sapo, 5);
    expect(nCorpo / 3).toBe(68);
    expect(nPernas / 3).toBe(30);
    // As pernas dobradas abrem para os lados (de cima, o sapo é largo).
    expect(larg).toBeGreaterThan(0.5);
  });
});

describe('B51c — a abertura e os sapos', () => {
  it('o anel lido aos poucos chega ao mesmo anel do de uma vez', () => {
    const inteiro = new Microfauna(42);
    expect(inteiro.refazer(18, 30, mundo, ctx)).toBe(true);
    const aos = new Microfauna(42);
    let chamadas = 0;
    while (!aos.refazer(18, 30, mundo, ctx, 8)) {
      chamadas++;
      expect(chamadas).toBeLessThan(40);
    }
    aos.refazer(18, 30, mundo, ctx, 8);
    expect(chamadas).toBeGreaterThan(3);
    expect([...aos.bichos.keys()].sort()).toEqual([...inteiro.bichos.keys()].sort());
  });

  it('o passo reparte o anel (no máximo `celulas_por_quadro` células novas por quadro)', () => {
    const mf = new Microfauna(42);
    let leituras = 0;
    const m: MundoMicro = { ...mundo, bioma: (x, z) => (leituras++, mundo.bioma(x, z)) };
    mf.passo(1 / 60, { ...parada, x: 0, z: 0 }, ctx, m, null);
    // `bioma` é lido uma vez por célula nova no seco (no habitat).
    expect(leituras).toBeLessThanOrEqual(DEFS_MICRO.populacao.celulas_por_quadro!);
    expect(leituras).toBeGreaterThan(0);
  });

  it('o junco (a consulta cara) só na célula de sapo, uma vez', () => {
    let juncos = 0;
    const m: MundoMicro = { ...mundo, lama: undefined, junco: (x, z) => (juncos++, { x: x + 1, z }) };
    const mf = new Microfauna(7);
    for (let k = 0; k < 5; k++) mf.refazer(18, 30, m, ctx);
    const sapos = [...mf.bichos.values()].filter((b) => b.esp === 'sapo').length;
    expect(sapos).toBeGreaterThan(0);
    // Uma por célula de sapo (e as do lugar na linha d'água, `beiraDoSapo`, uma vez por célula também).
    const antes = juncos;
    for (let k = 0; k < 5; k++) mf.refazer(18, 30, m, ctx);
    expect(juncos).toBe(antes);
  });

  /** Um rio sinuoso de mentira por semente: juncos numa margem, lama aberta em trechos, corrente; conta as leituras. */
  const rioSinuoso = (s: number): { m: MundoMicro; lidas: () => number } => {
    let n = 0;
    const lidos = new Set<string>();
    const meio = (x: number): number => 9 * Math.sin(x / 11 + s) + 4 * Math.sin(x / 4.7 + 2 * s);
    const dentro = (x: number, z: number): number => 1.6 - Math.abs(z - meio(x));
    const m: MundoMicro = {
      prof: (x, z) => Math.max(0, Math.min(0.4, dentro(x, z) * 0.3)),
      borda: (x, z) => (n++, dentro(x, z)),
      bioma: () => (n++, 'planicie'),
      lama: (x, z) => (n++, Math.sin(x / 6 + s) > 0.2 && Math.abs(dentro(x, z)) < 2.2 ? 0.8 : 0),
      corrente: (x, z) => (n++, dentro(x, z) > 0 ? { x: 1, z: 0, v: 0.7 * dentro(x, z) } : null),
      junco: (x, z, raio) => {
        // (o peixe varre a água em volta, com raio 0,71: o ladrilho de 2 m é lido uma vez, como na memória do mundo)
        const chave = `${Math.floor(x / 2)},${Math.floor(z / 2)}`;
        if (raio !== 0.71) n += raio > 0.45 ? LEITURAS.junco : LEITURAS.juncoRente;
        else if (!lidos.has(chave)) n += LEITURAS.juncoRente;
        lidos.add(chave);
        let melhor: { x: number; z: number } | null = null, d = raio;
        for (let i = Math.floor((x - raio) / 1.7); i <= Math.ceil((x + raio) / 1.7); i++) {
          const jx = i * 1.7, jz = meio(jx) + 1.4, q = Math.hypot(jx - x, jz - z);
          if (q <= d) { d = q; melhor = { x: jx, z: jz }; }
        }
        return melhor;
      },
    };
    return { m, lidas: () => n };
  };
  const SEMENTES = [42, 7, 3, 11, 5, 19];

  it('B56: correndo pela beira, nenhum quadro passa do teto de leituras do mundo (mais o último passo da busca)', () => {
    const teto = DEFS_MICRO.populacao.leituras_por_quadro!;
    for (const s of SEMENTES) {
      const { m, lidas } = rioSinuoso(s);
      const mf = new Microfauna(s);
      let sapos = 0;
      for (let q = 0; q < 900; q++) {
        const antes = lidas();
        mf.passo(1 / 60, { ...parada, x: q * 0.1, z: 0, movendo: true, correndo: true }, ctx, m, null);
        expect(lidas() - antes).toBeLessThanOrEqual(teto + LEITURAS.junco);
        for (const b of mf.bichos.values()) if (b.esp === 'sapo') sapos++;
      }
      expect(sapos).toBeGreaterThan(0);
    }
  });

  it('B56: com as buscas paradas no meio, os bichos no fim são os da leitura de uma vez', () => {
    const quem = (mf: Microfauna): string[] => [...mf.bichos.values()]
      .map((b) => [b.id, b.casaX, b.casaZ, b.refX, b.refZ, b.corrente?.v].join(' ')).sort();
    let sapos = 0, peixes = 0;
    for (const s of SEMENTES) {
      const { m } = rioSinuoso(s);
      const aos = new Microfauna(s);
      for (let k = 0; k < 6; k++) {
        const x = k * 13, z = (k % 3) * 6 - 6, noite = k % 2 === 1;
        // Lê um pouco noutro lugar e hora (buscas que ficam pelo meio) e depois o anel inteiro.
        for (let q = 0; q < 3; q++) aos.refazer(x - 9, z, m, { ...ctx, noite: !noite }, 8, 30);
        let quadros = 0;
        while (!aos.refazer(x, z, m, { ...ctx, noite }, 8, 30)) expect(++quadros).toBeLessThan(2000);
        // A rodada seguinte já é toda deste lugar e desta hora.
        while (!aos.refazer(x, z, m, { ...ctx, noite }, 8, 30)) expect(++quadros).toBeLessThan(2000);
        // (a virada do dia chega a cada célula no tempo dela, e quem sai à vista vai embora antes de sumir)
        const parada: JogadorMicro = { x, z, movendo: false, correndo: false, noAr: false, nadando: false, escondida: true };
        for (let t = 0; t < 60; t += 0.2) aos.passo(0.2, parada, { ...ctx, noite }, m, null);
        const inteiro = new Microfauna(s);
        expect(inteiro.refazer(x, z, m, { ...ctx, noite })).toBe(true);
        expect(quem(aos)).toEqual(quem(inteiro));
        for (const b of inteiro.bichos.values()) {
          if (b.esp === 'sapo') sapos++;
          if (b.esp === 'peixe') peixes++;
        }
      }
    }
    expect(sapos).toBeGreaterThan(5);
    expect(peixes).toBeGreaterThan(5);
  });

  it('B56: no mundo real, o junco procurado de dentro para fora é o mesmo da busca até 4 m', () => {
    let achados = 0;
    for (const s of [42, 7, 3]) {
      const [ox, oz] = origemDoSelo(s);
      let pontos = 0;
      for (let a = 0; a < 200 && pontos < 40; a += 4) for (let b = 0; b < 200 && pontos < 40; b += 4) {
        const x = ox + a + 0.3, z = oz + b + 0.7;
        if (!(Math.abs(aguaComBordaEm(x, z, s).borda) < 3)) continue;
        pontos++;
        let aos: { x: number; z: number } | null = null;
        for (let r = 0.5; r <= 4 && !aos; r += 0.5) aos = juncoMaisPerto(x, z, r, s);
        expect(aos).toEqual(juncoMaisPerto(x, z, 4, s));
        if (aos) achados++;
      }
    }
    expect(achados).toBeGreaterThan(10);
  });

  it('sapos um pouco mais frequentes (0,18 → 0,27), ainda só na beira', () => {
    expect(DEFS_MICRO.especies.sapo.densidade).toBeCloseTo(0.27, 9);
    expect(DEFS_MICRO.especies.sapo.habitat).toEqual(['beira']);
  });
});
