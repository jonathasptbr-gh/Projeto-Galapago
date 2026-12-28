import { describe, expect, it } from 'vitest';
import { climaEm } from '../src/sim/mapa/beira_plantas';
import { altitudeDeBorda, elevacao, florestaLonga, sal, serraDoClima, umidade } from '../src/sim/mapa/campo';
import { alturaJogoEm } from '../src/sim/mapa/altura_jogo';
import { biomaDaCelula } from '../src/sim/mapa/habitat';
import { gerarJanela } from '../src/sim/mapa/janela';
import { mataDaFloresta, motivosNaArea, zonaEm } from '../src/sim/mapa/mata_zonas';
import { pesoDaMontanha, primeiraMontanha } from '../src/sim/mapa/montanha';
import { raizesDosBarrancos } from '../src/sim/mapa/raizes_barranco';
import { fbm } from '../src/sim/mapa/ruido';
import { gerarVegetacao, type ArvoreMapa } from '../src/sim/mapa/vegetacao';

const SEMENTES = [42, 7, 1, 99, 2026, 20261130];
/** O trote da criatura (u/s). */
const TROTE = 3.4;
/** Quanto (u) a tela mostra para cada lado do caminho. */
const LADO = 6;

/** Retas em x e em z sobre a grade `lado × lado` de passo `p` (u): os segundos de cada travessia com o corredor da tela todo em `dentro`. */
function travessias(dentro: Uint8Array, lado: number, p: number): number[] {
  const meia = Math.round(LADO / p), out: number[] = [];
  for (const emX of [true, false]) for (let a = meia; a < lado - meia; a += 5) {
    let r = 0;
    for (let b = 0; b <= lado; b++) {
      let ok = b < lado;
      for (let d = -meia; ok && d <= meia; d++) ok = dentro[emX ? (a + d) * lado + b : b * lado + a + d] === 1;
      if (ok) r++;
      else { if (r) out.push((r * p) / TROTE); r = 0; }
    }
  }
  return out;
}

/** O tamanho (s) da travessia em que cai o passo do meio: metade dos passos na mata é de travessias maiores. */
function doPassoDoMeio(t: number[]): number {
  const l = [...t].sort((a, b) => a - b), total = l.reduce((s, v) => s + v, 0);
  let soma = 0;
  return l.find((v) => (soma += v) >= total / 2) ?? 0;
}

/** Uma janela de 80 u toda dentro da floresta longa, longe da montanha. */
function janelaLonga(s: number): [number, number] {
  for (let r = 1; r < 24; r++) for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) {
    if (Math.max(Math.abs(i), Math.abs(j)) !== r) continue;
    const x = i * 80, z = j * 80;
    if ([0, 20, 40, 60, 80].every((a) => [0, 20, 40, 60, 80].every((b) => florestaLonga(x + a, z + b, s) === 1 && climaEm(x + a, z + b, s).mata > 0.9 && pesoDaMontanha(x + a, z + b, s) === 0))) return [x, z];
  }
  throw new Error(`sem floresta longa na semente ${s}`);
}

const arvoresDe = (x: number, z: number, s: number, densidade = 0.18): ArvoreMapa[] => gerarVegetacao(gerarJanela(x, z, s), s, { densidade }).arvores;

describe('FV1: a floresta longa', () => {
  const meios: number[] = [], matas: number[] = [];
  it.each(SEMENTES)('há mata, campo e serra, e se anda muito tempo na mata sem ver campo (semente %i)', (s) => {
    const P = 6, N = 350, dentro = new Uint8Array(N * N);
    let mata = 0, campo = 0, serra = 0;
    for (let k = 0; k < N; k++) for (let i = 0; i < N; i++) {
      const x = (i - N / 2) * P, z = (k - N / 2) * P;
      if (pesoDaMontanha(x, z, s) >= 0.3) continue;
      const c = climaEm(x, z, s);
      if (c.serra > 0.5) serra++; else if (c.mata > 0.5) { mata++; dentro[k * N + i] = 1; } else campo++;
    }
    const verde = mata + campo + serra, t = travessias(dentro, N, P);
    expect(campo / verde).toBeGreaterThan(0.15);
    expect(serra / verde).toBeGreaterThan(0.08);
    expect(doPassoDoMeio(t)).toBeGreaterThan(55);
    expect(Math.max(...t)).toBeGreaterThan(200);
    meios.push(doPassoDoMeio(t));
    matas.push(mata / verde);
  });

  it('na média das sementes, metade do verde é mata', () => {
    expect(meios.length, 'depende das travessias acima').toBe(SEMENTES.length);
    const media = (l: number[]): number => l.reduce((a, b) => a + b, 0) / l.length;
    expect(media(meios)).toBeGreaterThan(85);
    expect(media(matas)).toBeGreaterThan(0.42);
    expect(media(matas)).toBeLessThan(0.6);
  });

  it.each(SEMENTES)('dentro dela a clareira é rara e pequena, e a copa fecha o resto (semente %i)', (s) => {
    const [x0, z0] = janelaLonga(s);
    let aberto = 0, clareira = 0;
    for (let z = 0; z < 80; z++) for (let x = 0; x < 80; x++) {
      const q = zonaEm(x0 + x, z0 + z, s);
      if (q.clareira > 0.35) clareira++;
      if (q.luz > 0.14 && q.trilha < 0.4) aberto++;
    }
    expect(clareira / 6400).toBeLessThan(0.08);
    expect(aberto / 6400).toBeLessThan(0.25);
    for (const n of motivosNaArea(x0, z0, x0 + 80, z0 + 80, s)) expect(n.raio).toBeLessThan(4.5);
  });

  it('a floresta sobe o morro: onde fora dela já é serra, dentro ainda é mata', () => {
    let alto = 0, mata = 0;
    for (const s of SEMENTES) for (let z = -900; z < 900; z += 20) for (let x = -900; x < 900; x += 20) {
      const h = elevacao(x, z, s);
      if (h < 0.59 || h > 0.64 || florestaLonga(x, z, s) < 1 || pesoDaMontanha(x, z, s) > 0) continue;
      const b = biomaDaCelula(x, z, s);
      alto++;
      if (b === 'floresta' || b === 'margem') mata++;
    }
    expect(alto).toBeGreaterThan(50);
    expect(mata / alto).toBeGreaterThan(0.85);
  });

  it('no alto do morro a mata rareia aos poucos até a serra, sem linha de corte', () => {
    const celulas = [0, 0, 0], arvores = [0, 0, 0];
    // Na mata, no meio da passagem para a serra e já quase na serra.
    const faixa = (x: number, z: number, s: number): number => {
      const q = serraDoClima(altitudeDeBorda(x, z, elevacao(x, z, s), s));
      return florestaLonga(x, z, s) < 1 ? -1 : q < 0.3 ? 0 : q > 0.45 && q < 0.7 ? 1 : q > 0.75 && q < 0.95 ? 2 : -1;
    };
    for (const s of [42, 7, 99]) {
      let feitas = 0;
      for (let j = -9; j <= 9 && feitas < 3; j++) for (let i = -9; i <= 9 && feitas < 3; i++) {
        const x = i * 96, z = j * 96, h = elevacao(x + 40, z + 40, s);
        if (h < 0.64 || h > 0.74 || florestaLonga(x + 40, z + 40, s) < 1) continue;
        feitas++;
        for (let b = 4; b < 76; b++) for (let a = 4; a < 76; a++) { const f = faixa(x + a, z + b, s); if (f >= 0) celulas[f]++; }
        for (const t of arvoresDe(x, z, s)) if (t.x > x + 4 && t.x < x + 76 && t.z > z + 4 && t.z < z + 76) { const f = faixa(t.x, t.z, s); if (f >= 0) arvores[f]++; }
      }
    }
    const [mata, meio, alto] = arvores.map((n, k) => (100 * n) / celulas[k]);
    expect(Math.min(...celulas)).toBeGreaterThan(1500);
    expect(meio).toBeGreaterThan(0.4 * mata);
    expect(alto).toBeGreaterThan(0.12 * mata);
    expect(alto).toBeLessThan(meio);
  });

  it.each([2, 21, 24, 27, 59, 60])('a semente pobre também tem floresta longa em volta da origem (semente %i)', (s) => {
    let n = 0, longa = 0;
    for (let z = -1000; z <= 1000; z += 50) for (let x = -1000; x <= 1000; x += 50) if (pesoDaMontanha(x, z, s) === 0) { n++; longa += florestaLonga(x, z, s); }
    expect(longa / n).toBeGreaterThan(0.29);
    // E só ali: longe da origem a floresta dela é a de qualquer mundo.
    let longe = 0, q = 0;
    for (let z = -6000; z <= 6000; z += 150) for (let x = -6000; x <= 6000; x += 150) if (Math.hypot(x, z) > 2700) { q++; longe += florestaLonga(x, z, s); }
    expect(longe / q).toBeLessThan(0.46);
  });

  /** A umidade só do ruído e da altitude. */
  const umidadeCrua = (x: number, z: number, h: number, s: number): number => 0.28 + 0.3 * fbm(x / 300 + 71, z / 300 + 71, sal(6007, s), 4) + 0.2 * (1 - h);
  it.each(SEMENTES)('a floresta longa some aos poucos na montanha, onde o clima é o cru; e em volta do começo ninguém fica mais seco (semente %i)', (s) => {
    const m = primeiraMontanha(s);
    for (let z = -460; z <= 460; z += 20) for (let x = -460; x <= 460; x += 20) {
      const a = m.x + x, b = m.z + z, h = elevacao(a, b, s), peso = pesoDaMontanha(a, b, s);
      expect(florestaLonga(a, b, s)).toBeLessThanOrEqual(1 - peso);
      if (peso === 1) expect(umidade(a, b, h, s)).toBeCloseTo(umidadeCrua(a, b, h, s), 10);
    }
    for (let z = -140; z <= 140; z += 20) for (let x = -140; x <= 140; x += 20) {
      const h = elevacao(x, z, s);
      expect(umidade(x, z, h, s)).toBeGreaterThan(umidadeCrua(x, z, h, s) - 1e-9);
    }
  });

  it('dentro dela a maioria dos nós da mata não tem clareira', () => {
    let clareiras = 0, area = 0;
    for (const s of [42, 7, 99]) {
      const [x0, z0] = janelaLonga(s), l = (x: number, z: number): boolean => florestaLonga(x, z, s) === 1 && climaEm(x, z, s).mata > 0.95;
      clareiras += motivosNaArea(x0 - 160, z0 - 160, x0 + 240, z0 + 240, s).filter((n) => l(n.x, n.z)).length;
      for (let z = -150; z < 240; z += 20) for (let x = -150; x < 240; x += 20) if (l(x0 + x, z0 + z)) area += 400;
    }
    expect(area).toBeGreaterThan(100_000);
    // Por 1000 u²: medido 0,3; com a chance de fora da longa, 1,3.
    expect((1000 * clareiras) / area).toBeLessThan(0.55);
  });

  it('no barranco do alto da mata a parede é de terra, com raiz à mostra', () => {
    let raizes = 0;
    for (const s of SEMENTES) {
      const chao = (x: number, z: number): number => alturaJogoEm(x, z, s);
      let areas = 0;
      for (let z = -720; z < 720 && areas < 12; z += 24) for (let x = -720; x < 720 && areas < 12; x += 24) {
        const h = elevacao(x + 12, z + 12, s);
        if (h < 0.52 || h > 0.58 || florestaLonga(x + 12, z + 12, s) < 1) continue;
        areas++;
        raizes += raizesDosBarrancos(x, z, x + 24, z + 24, s, chao, () => true).filter((r) => elevacao(r.x, r.z, s) > 0.49 && florestaLonga(r.x, r.z, s) === 1).length;
      }
    }
    expect(raizes).toBeGreaterThan(10);
  });

  it.each(SEMENTES)('as árvores se repartem: nenhuma tela de mata fica quase vazia nem vira um monte (semente %i)', (s) => {
    const [x0, z0] = janelaLonga(s), arvores = arvoresDe(x0, z0, s), telas: number[] = [];
    for (let z = z0 + 10; z <= z0 + 70; z += 5) for (let x = x0 + 6; x <= x0 + 74; x += 4) {
      let mata = 0, n = 0;
      for (let b = -9; b <= 9; b += 3) for (let a = -5; a <= 5; a += 2) {
        n++;
        const q = zonaEm(x + a, z + b, s);
        if (biomaDaCelula(Math.floor(x + a), Math.floor(z + b), s) === 'floresta' && q.luz < 0.2) mata++;
      }
      if (mata / n >= 0.95) telas.push(arvores.filter((t) => Math.abs(t.x - x) < 6 && Math.abs(t.z - z) < 10).length);
    }
    expect(telas.length).toBeGreaterThan(3);
    // Quatro só no salgueiral, de poucas copas e largas.
    expect(Math.min(...telas)).toBeGreaterThanOrEqual(mataDaFloresta(x0 + 40, z0 + 40, s).nome === 'salgueiral' ? 4 : 5);
    expect(Math.max(...telas)).toBeLessThanOrEqual(20);
  });

  it('a mata reduzida é parte da cheia, e as janelas vizinhas concordam na divisa', () => {
    for (const s of [42, 7]) {
      const [x, z] = janelaLonga(s), a = arvoresDe(x, z, s), cheia = new Set(arvoresDe(x, z, s, 1).map((t) => `${t.x},${t.z}`));
      expect(a.length).toBeGreaterThan(150);
      expect(a.filter((t) => !cheia.has(`${t.x},${t.z}`) && t.especie !== 'salgueiro' && t.especie !== 'arvoreta')).toEqual([]);
      const dentro = (l: ArvoreMapa[]): string[] => l.filter((t) => t.x > x + 18 && t.x < x + 78 && t.z > z + 2 && t.z < z + 78).map((t) => JSON.stringify(t));
      expect(dentro(a)).toEqual(dentro(arvoresDe(x + 16, z, s)));
    }
  });
});
