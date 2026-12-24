import { afterEach, describe, expect, it } from 'vitest';
import { planejarFlora, resumoDaFlora, type ItemFlora } from '../src/sim/flora_plano';
import { alturaJogoEm } from '../src/sim/mapa/altura_jogo';
import { climaEm } from '../src/sim/mapa/beira_plantas';
import { TAMANHO_CHUNK } from '../src/sim/mapa/campo';
import { gerarJanela } from '../src/sim/mapa/janela';
import { lugarEm } from '../src/sim/mapa/lugar_planta';
import { MATA_ZONAS, marcosNaArea, motivosNaArea, zonaEm } from '../src/sim/mapa/mata_zonas';
import { moitasDaMataDoRelevo } from '../src/sim/mapa/moitas_mata';
import { pesoDaMontanha } from '../src/sim/mapa/montanha';
import { DENSIDADE_ARVORES_JOGO, DENSIDADE_SUB_BOSQUE_JOGO, prepararJanela } from '../src/sim/mapa/preparo';
import { gerarVegetacao } from '../src/sim/mapa/vegetacao';
import { floraDoJogo } from './apoio/flora';

/** LC5: a regra das zonas no plano pronto da flora e da grama: o que o jogo desenha, e não só a conta. */
const SEMENTES = [42, 7, 3, 20261130];
const RES = resumoDaFlora(floraDoJogo());

/** As `n` janelas de 80 u mais perto da origem que são quase só mata. */
function janelasDeMata(s: number, n: number): [number, number][] {
  const out: [number, number][] = [];
  for (let r = 1; r < 24 && out.length < n; r++) for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) {
    if (Math.max(Math.abs(i), Math.abs(j)) !== r || out.length >= n) continue;
    const x = i * 80, z = j * 80;
    if ([5, 25, 55, 75].every((a) => [5, 25, 55, 75].every((b) => climaEm(x + a, z + b, s).mata > 0.75 && pesoDaMontanha(x + a, z + b, s) === 0))) out.push([x, z]);
  }
  return out;
}
function planoDe(x: number, z: number, s: number, ligada: boolean) {
  MATA_ZONAS.ligada = ligada;
  const mapa = gerarJanela(x, z, s), veg = gerarVegetacao(mapa, s, { densidade: DENSIDADE_ARVORES_JOGO });
  return { mapa, veg, plano: planejarFlora(mapa, veg, RES, { densidadeSubBosque: DENSIDADE_SUB_BOSQUE_JOGO, alturaChao: (a, b) => alturaJogoEm(a, b, s) }) };
}

describe('LC5: as zonas no que o jogo desenha', () => {
  afterEach(() => { MATA_ZONAS.ligada = false; });

  it.each(SEMENTES)('cada planta está na sua zona, o marco nasce e a moita não fecha a trilha (semente %i)', (s) => {
    const area = { bosque: 0, relva: 0 }, n = { samambaia: [0, 0], sub_bosque: [0, 0], galho: [0, 0] };
    let marcos = 0, nascidos = 0, naTrilha = 0, moitas = 0;
    for (const [x, z] of janelasDeMata(s, 2)) {
      const { mapa, plano } = planoDe(x, z, s, true);
      for (let b = 0; b < mapa.altura; b++) for (let a = 0; a < mapa.largura; a++) { const q = zonaEm(x + a + 0.5, z + b + 0.5, s); if (q.luz < 0.1) area.bosque++; else if (q.clareira > 0.5) area.relva++; }
      const conta = (i: ItemFlora): void => {
        const c = n[i.tipo as keyof typeof n], q = zonaEm(Math.floor(i.x) + 0.5, Math.floor(i.z) + 0.5, s);
        if (c && q.luz < 0.1) c[0]++; else if (c && q.clareira > 0.5) c[1]++;
      };
      plano.itens.forEach(conta);
      for (const m of marcosNaArea(x + 4, z + 4, x + 76, z + 76, s)) { marcos++; if (plano.itens.some((i) => (i.tipo === 'tronco_caido' || i.tipo === 'rocha') && i.x === m.x && i.z === m.z)) nascidos++; }
      for (const m of moitasDaMataDoRelevo(x, z, x + 80, z + 80, s)) { moitas++; const q = zonaEm(m.x, m.z, s); if (q.peso > 0.9 && (q.trilha > 0.6 || q.clareira > 0.95)) naTrilha++; }
    }
    expect(marcos).toBeGreaterThan(3);
    expect(nascidos / marcos).toBeGreaterThan(0.8);
    for (const [bosque, relva] of Object.values(n)) expect(bosque / area.bosque).toBeGreaterThan(3 * (relva / area.relva));
    expect(moitas).toBeGreaterThan(50);
    expect(naTrilha / moitas).toBeLessThan(0.01);
  }, 30_000);

  it.each(SEMENTES)('fruto e abrigo não diminuem no total da mata, nem somem de um trecho (semente %i)', (s) => {
    const total = { hoje: [0, 0], zonas: [0, 0] };
    for (const [x, z] of janelasDeMata(s, 3)) {
      const [hoje, zonas] = [false, true].map((on) => {
        MATA_ZONAS.ligada = on;
        const f = prepararJanela(x, z, s, undefined, [], RES, { semGrama: true }).floras!;
        return [f.reduce((t, q) => t + q.flora.frutos.length, 0), f.reduce((t, q) => t + q.abrigos!.length, 0)];
      });
      expect(zonas[0]).toBeGreaterThan(0.75 * hoje[0]);
      expect(zonas[1]).toBeGreaterThan(0.95 * hoje[1]);
      [0, 1].forEach((k) => { total.hoje[k] += hoje[k]; total.zonas[k] += zonas[k]; });
    }
    expect(total.zonas[0]).toBeGreaterThan(0.95 * total.hoje[0]);
    expect(total.zonas[1]).toBeGreaterThan(total.hoje[1]);
  }, 60_000);

  it('margem e pântano ficam com as árvores deles', () => {
    let vistas = 0;
    for (const s of [42, 20261130]) for (const [x, z] of [[96, 144], [144, 176], [32, 144], [160, -96]]) {
      const [a, b] = [false, true].map((on) => {
        const { mapa, veg } = planoDe(x, z, s, on);
        return veg.arvores.filter((t) => ['margem', 'pantano'].includes(mapa.biomas![Math.floor(t.z) - z]?.[Math.floor(t.x) - x] ?? '')).map((t) => JSON.stringify(t));
      });
      vistas += a.length;
      // A mais, só a árvore velha de uma clareira que chega à margem.
      expect(b).toEqual(expect.arrayContaining(a));
      expect(b.filter((t) => !a.includes(t)).every((t) => (JSON.parse(t) as { faixaPorte: number }).faixaPorte === 4)).toBe(true);
    }
    expect(vistas).toBeGreaterThan(20);
  }, 60_000);

  it('a grama da clareira tem mais flor, a da trilha é mais baixa e a luz da clareira chega à planta', () => {
    const s = 42, [x, z] = janelasDeMata(s, 1)[0], n = motivosNaArea(x + 16, z + 16, x + 64, z + 64, s)[0] ?? (MATA_ZONAS.ligada = true, motivosNaArea(x + 16, z + 16, x + 64, z + 64, s)[0]);
    const cx = Math.floor(n.x / TAMANHO_CHUNK), cz = Math.floor(n.z / TAMANHO_CHUNK);
    const [hoje, zonas] = [false, true].map((on) => {
      MATA_ZONAS.ligada = on;
      const d = prepararJanela(x, z, s, [[cx, cz]], [], undefined, {}).gramaChunks![0] as unknown as { lote: { flores: number; matrizesTufos: Float32Array; tufos: number } };
      const l = d.lote ?? (d as unknown as typeof d.lote);
      MATA_ZONAS.ligada = true;
      let trilha = 0, qt = 0;
      for (let i = 0; i < l.tufos; i++) {
        const m = l.matrizesTufos, q = zonaEm(m[16 * i + 12], m[16 * i + 14], s);
        if (q.trilha > 0.7 || q.luz < 0.05) { trilha += Math.hypot(m[16 * i + 4], m[16 * i + 5], m[16 * i + 6]); qt++; }
      }
      return { flores: l.flores, tufos: l.tufos, alto: trilha / qt };
    });
    expect(zonas.tufos).toBe(hoje.tufos);
    expect(zonas.flores).toBeGreaterThan(1.3 * hoje.flores);
    expect(zonas.alto).toBeLessThan(0.9 * hoje.alto);
    MATA_ZONAS.ligada = true;
    expect(lugarEm(n.x, n.z, 'floresta', s).sombra).toBeLessThan(0.2);
  }, 30_000);

  it('a árvore velha da clareira passa das outras anciãs', () => {
    const s = 42, [x, z] = janelasDeMata(s, 1)[0], alturas = { velha: [] as number[], outra: [] as number[] };
    for (const [a, b] of janelasDeMata(s, 4)) {
      const { veg } = planoDe(a, b, s, true), velhas = motivosNaArea(a, b, a + 80, b + 80, s).filter((n) => n.motivo === 'velha');
      for (const t of veg.arvores) if (t.faixaPorte === 4 && t.especieF1 === 'carvalho') alturas[velhas.some((n) => Math.floor(n.x) === Math.floor(t.x) && Math.floor(n.z) === Math.floor(t.z)) ? 'velha' : 'outra'].push(t.porte!);
    }
    expect([x, z]).toBeTruthy();
    const media = (v: number[]): number => v.reduce((p, q) => p + q, 0) / v.length;
    expect(alturas.velha.length).toBeGreaterThan(1);
    expect(media(alturas.velha)).toBeGreaterThan(1.1 * media(alturas.outra));
  }, 30_000);
});
