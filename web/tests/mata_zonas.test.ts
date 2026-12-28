import { afterEach, describe, expect, it } from 'vitest';
import { resumoDaFlora } from '../src/flora_detalhada';
import { climaEm } from '../src/sim/mapa/beira_plantas';
import { florestaLonga } from '../src/sim/mapa/campo';
import { gerarJanela } from '../src/sim/mapa/janela';
import { MATA_ZONAS, gramaNaTrilha, motivosNaArea, terraDaTrilha, tomboNaTrilha, zonaEm } from '../src/sim/mapa/mata_zonas';
import { pesoDaMontanha } from '../src/sim/mapa/montanha';
import { prepararJanela } from '../src/sim/mapa/preparo';
import { gerarVegetacao } from '../src/sim/mapa/vegetacao';
import { floraDoJogo } from './apoio/flora';

const SEMENTES = [42, 7, 3, 20261130];
/** Uma janela de 80 u quase toda de mata, perto da origem e longe da montanha: fora da floresta longa, ou toda nela. */
function janelaDeMata(s: number, longa = 0): [number, number] {
  for (let r = 1; r < 24; r++) for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) {
    if (Math.max(Math.abs(i), Math.abs(j)) !== r) continue;
    const x = i * 80, z = j * 80;
    if ([5, 25, 55, 75].every((a) => [5, 25, 55, 75].every((b) => climaEm(x + a, z + b, s).mata > 0.75 && florestaLonga(x + a, z + b, s) === longa && pesoDaMontanha(x + a, z + b, s) === 0))) return [x, z];
  }
  throw new Error(`sem mata na semente ${s}`);
}

/** O que há na janela de mata sem as zonas e com elas. */
function semZonasECom(s: number, longa: number): { arvores: number; frutos: number; grupos: number; abrigos: number }[] {
  const [x, z] = janelaDeMata(s, longa), res = resumoDaFlora(floraDoJogo());
  return [false, true].map((on) => {
    MATA_ZONAS.ligada = on;
    const d = prepararJanela(x, z, s, undefined, [], res, { semGrama: true }), floras = d.floras!;
    const soma = (f: (q: (typeof floras)[number]) => number): number => floras.reduce((t, q) => t + f(q), 0);
    return { arvores: d.vegetacao.arvores.length, frutos: soma((q) => q.flora.frutos.length), grupos: soma((q) => q.flora.grupos.length), abrigos: soma((q) => q.abrigos!.length) };
  });
}

describe('LC5: a mata em zonas', () => {
  afterEach(() => { MATA_ZONAS.ligada = true; });

  it.each(SEMENTES)('a trilha é terra estreita, sem fio no miolo, some no capim e reaparece (semente %i)', (s) => {
    const [x0, z0] = janelaDeMata(s);
    let trilha = 0, terra = 0, larga = 0;
    for (let z = 0; z < 80; z += 0.5) for (let x = 0; x < 80; x += 0.5) {
      const a = x0 + x, b = z0 + z, t = terraDaTrilha(a, b, s), q = zonaEm(a, b, s);
      if (q.trilha > 0.7) trilha++;
      if (q.clareira > 0.95) expect(t).toBeLessThan(0.3);
      if (t <= 0.62) continue;
      terra++;
      expect(gramaNaTrilha(a, b, s)).toBe(0);
      // Só o capim baixo tomba; o alto fica em pé.
      expect(tomboNaTrilha(a, b, s, () => 0.9)).toBeGreaterThan(0.1);
      expect(tomboNaTrilha(a, b, s, () => 1.4)).toBe(0);
      // Terra em toda a volta, a 2 u: larga demais para trilha de bicho.
      if (Array.from({ length: 8 }, (_, k) => (k * Math.PI) / 4).every((r) => terraDaTrilha(a + 2 * Math.cos(r), b + 2 * Math.sin(r), s) > 0.5)) larga++;
    }
    expect(terra / trilha).toBeGreaterThan(0.25);
    expect(terra / trilha).toBeLessThan(0.95);
    expect(larga / terra).toBeLessThan(0.01);
  });

  it.each(SEMENTES)('a mata tem bosque, borda, clareira e trilha, e a beira da clareira é torta (semente %i)', (s) => {
    const [x0, z0] = janelaDeMata(s);
    let bosque = 0, borda = 0, clareira = 0, trilha = 0;
    for (let z = 0; z < 80; z++) for (let x = 0; x < 80; x++) {
      const q = zonaEm(x0 + x, z0 + z, s);
      if (q.clareira > 0.5) clareira++; else if (q.trilha > 0.5) trilha++; else if (q.luz > 0.14) borda++; else bosque++;
    }
    for (const [n, a, b] of [[bosque, 0.3, 0.8], [borda, 0.08, 0.45], [clareira, 0.05, 0.3], [trilha, 0.02, 0.2]]) {
      expect(n / 6400).toBeGreaterThan(a);
      expect(n / 6400).toBeLessThan(b);
    }
    // A distância da beira ao meio da clareira, em 24 rumos: nem círculo, nem reta.
    const tortas = motivosNaArea(x0, z0, x0 + 80, z0 + 80, s).map((n) => {
      const r = Array.from({ length: 24 }, (_, k) => {
        const a = (k * Math.PI) / 12;
        let d = 0;
        while (d < 14 && zonaEm(n.x + d * Math.cos(a), n.z + d * Math.sin(a), s).clareira > 0.5) d += 0.1;
        return d;
      }), media = r.reduce((t, v) => t + v, 0) / r.length;
      return Math.sqrt(r.reduce((t, v) => t + (v - media) ** 2, 0) / r.length) / Math.max(media, 0.1);
    });
    expect(tortas.length).toBeGreaterThan(2);
    expect(tortas.reduce((t, v) => t + v, 0) / tortas.length).toBeGreaterThan(0.12);
  });

  it.each(SEMENTES)('a mesma quantidade de árvore, sem perder fruto nem abrigo, em menos desenhos (semente %i)', (s) => {
    const [hoje, zonas] = semZonasECom(s, 0);
    expect(zonas.arvores / hoje.arvores).toBeGreaterThan(0.88);
    expect(zonas.arvores / hoje.arvores).toBeLessThan(1.15);
    expect(zonas.frutos).toBeGreaterThan(0.95 * hoje.frutos);
    expect(zonas.abrigos).toBeGreaterThan(0.95 * hoje.abrigos);
    expect(zonas.grupos).toBeLessThan(1.03 * hoje.grupos);
  });

  it.each(SEMENTES)('na floresta longa não falta árvore, com fruto e abrigo ao alcance e sem mais desenhos (semente %i)', (s) => {
    const [hoje, zonas] = semZonasECom(s, 1);
    expect(zonas.arvores / hoje.arvores).toBeGreaterThan(0.95);
    // Sem as zonas, o chão molhado da beira também fica sem mata.
    expect(zonas.arvores / hoje.arvores).toBeLessThan(1.5);
    expect(zonas.frutos).toBeGreaterThan(0.95 * hoje.frutos);
    expect(zonas.abrigos).toBeGreaterThan(0.95 * hoje.abrigos);
    expect(zonas.grupos).toBeLessThan(1.03 * hoje.grupos);
  });

  it('nenhuma árvore no meio da clareira, só a velha dela, e as janelas vizinhas concordam', () => {
    const s = 42, [x, z] = janelaDeMata(s), a = gerarVegetacao(gerarJanela(x, z, s), s, { densidade: 0.18 }).arvores, b = gerarVegetacao(gerarJanela(x + 16, z, s), s, { densidade: 0.18 }).arvores;
    for (const t of a) {
      const q = zonaEm(Math.floor(t.x) + 0.5, Math.floor(t.z) + 0.5, s);
      if (q.clareira > 0.5 && q.peso === 1 && t.especie !== 'salgueiro' && t.especie !== 'arvoreta') expect(t.faixaPorte).toBe(4);
    }
    const dentro = (l: typeof a): string[] => l.filter((t) => t.x > x + 18 && t.x < x + 78 && t.z > z + 2 && t.z < z + 78).map((t) => JSON.stringify(t));
    expect(dentro(a)).toEqual(dentro(b));
  });
});
