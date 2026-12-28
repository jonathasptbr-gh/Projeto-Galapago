import { describe, expect, it } from 'vitest';
import { planejarFlora, resumoDaFlora } from '../src/sim/flora_plano';
import { florestaLonga } from '../src/sim/mapa/campo';
import { gerarJanela } from '../src/sim/mapa/janela';
import { arvoreDaZona, biomaDaMata, molhadoDeMata, zonaEm } from '../src/sim/mapa/mata_zonas';
import { pesoDaMontanha } from '../src/sim/mapa/montanha';
import { DENSIDADE_ARVORES_JOGO } from '../src/sim/mapa/preparo';
import { aguaComBordaEm, aguaFixaEm, turbidezDoRelevo } from '../src/sim/mapa/relevo';
import { floraDoJogo } from './apoio/flora';
import { CILIAR_ATE, CILIAR_DE, gerarVegetacao, type ArvoreMapa } from '../src/sim/mapa/vegetacao';

const SEMENTES = [42, 7, 2026, 20261130];
const naLonga = (x: number, z: number, s: number): boolean => florestaLonga(x, z, s) === 1 && pesoDaMontanha(x, z, s) === 0;

/** As janelas (o canto) em volta de `n` águas da floresta longa, espalhadas. */
function janelasComAgua(s: number, n: number, tipo: (a: NonNullable<ReturnType<typeof aguaFixaEm>>) => boolean): [number, number][] {
  const todas: [number, number][] = [];
  for (let z = -900; z < 900; z += 12) for (let x = -900; x < 900; x += 12) {
    const a = naLonga(x, z, s) ? aguaFixaEm(x, z, s) : null;
    if (a && tipo(a)) todas.push([16 * Math.floor((x - 40) / 16), 16 * Math.floor((z - 40) / 16)]);
  }
  return todas.filter((_, i) => i % Math.max(1, Math.floor(todas.length / n)) === 0).slice(0, n);
}
const arvoresDe = (x: number, z: number, s: number): ArvoreMapa[] => gerarVegetacao(gerarJanela(x, z, s), s, { densidade: DENSIDADE_ARVORES_JOGO }).arvores;

describe('FV1: a água dentro da floresta longa', () => {
  it.each(SEMENTES)('rio e lago limpos ficam cercados de árvore, como o miolo da mata (semente %i)', (s) => {
    for (const tipo of ['rio', 'lago']) {
      const janelas = janelasComAgua(s, 4, (a) => a.tipo === tipo && !(a.turvo ?? 0));
      expect(janelas.length, tipo).toBeGreaterThan(1);
      let beira = 0, com = 0, naBeira = 0, miolo = 0, noMiolo = 0;
      for (const [x0, z0] of janelas) {
        const arvores = arvoresDe(x0, z0, s), porCelula = new Map<string, number>();
        for (const t of arvores) { const k = `${Math.floor(t.x)},${Math.floor(t.z)}`; porCelula.set(k, (porCelula.get(k) ?? 0) + 1); }
        for (let b = 14; b < 66; b++) for (let a = 14; a < 66; a++) {
          const x = x0 + a + 0.5, z = z0 + b + 0.5;
          if (!naLonga(x, z, s) || aguaFixaEm(x, z, s) || turbidezDoRelevo(x, z, s) > 0) continue;
          const d = -aguaComBordaEm(x, z, s).borda, n = porCelula.get(`${x0 + a},${z0 + b}`) ?? 0;
          if (d > 8) { miolo++; noMiolo += n; }
          if (d < 1 || d > 5) continue;
          beira++;
          naBeira += n;
          if (arvores.some((t) => Math.hypot(t.x - x, t.z - z) < 4)) com++;
        }
      }
      expect(com / beira, `${tipo}: beira com árvore a 4 u`).toBeGreaterThan(0.72);
      expect(naBeira / beira, tipo).toBeGreaterThan(0.75 * (noMiolo / miolo));
    }
  }, 60_000);

  it('o pântano de verdade continua aberto, e fora da floresta longa o chão molhado é o de sempre', () => {
    let celulas = 0, n = 0;
    for (const s of SEMENTES) for (const [x0, z0] of janelasComAgua(s, 3, (a) => (a.turvo ?? 0) > 0.9)) {
      const mapa = gerarJanela(x0, z0, s), arvores = gerarVegetacao(mapa, s, { densidade: DENSIDADE_ARVORES_JOGO }).arvores;
      const doPantano = (x: number, z: number): boolean => mapa.biomas[z - z0]?.[x - x0] === 'pantano' && turbidezDoRelevo(x + 0.5, z + 0.5, s) > 0.06 && !aguaFixaEm(x + 0.5, z + 0.5, s);
      for (let b = 0; b < 80; b++) for (let a = 0; a < 80; a++) if (doPantano(x0 + a, z0 + b)) celulas++;
      n += arvores.filter((t) => doPantano(Math.floor(t.x), Math.floor(t.z)) && -aguaComBordaEm(t.x, t.z, s).borda > 4).length;
    }
    expect(celulas).toBeGreaterThan(300);
    expect((160 * n) / celulas).toBeLessThan(1.5);
    let fora = 0;
    for (const s of SEMENTES) for (let z = -600; z < 600; z += 20) for (let x = -600; x < 600; x += 20) {
      if (florestaLonga(x, z, s) > 0.45) continue;
      fora++;
      expect(molhadoDeMata(x, z, s)).toBe(false);
    }
    expect(fora).toBeGreaterThan(1000);
  }, 60_000);

  it('no chão molhado as árvores são as da mata do lugar, com recuo da água; a margem segue com as dela', () => {
    let n = 0, donas = 0, daMargem = 0;
    for (const s of SEMENTES) for (const [x0, z0] of janelasComAgua(s, 4, (a) => !(a.turvo ?? 0))) {
      const mapa = gerarJanela(x0, z0, s);
      for (const t of arvoresDe(x0, z0, s)) {
        const x = Math.floor(t.x), z = Math.floor(t.z), bioma = mapa.biomas[z - z0]?.[x - x0], longe = -aguaComBordaEm(t.x, t.z, s).borda;
        if (!bioma || !naLonga(x + 0.5, z + 0.5, s)) continue;
        if (bioma === 'margem') daMargem++;
        if (bioma === 'margem') expect(biomaDaMata(bioma, x + 0.5, z + 0.5, s)).toBe('margem');
        if (bioma !== 'pantano' || biomaDaMata(bioma, x + 0.5, z + 0.5, s) !== 'floresta') continue;
        expect(longe, `semente ${s}: ${t.x}, ${t.z}`).toBeGreaterThanOrEqual(CILIAR_DE);
        // Até `CILIAR_ATE` também há a mata ciliar.
        if (longe <= CILIAR_ATE) continue;
        const q = zonaEm(x + 0.5, z + 0.5, s), certa = arvoreDaZona(q, x, z, s);
        n++;
        if (certa) expect(t.especieF1 ?? t.especie).toBe(certa.especie);
        if ((t.especieF1 ?? t.especie) === q.no?.mata.dona) donas++;
      }
    }
    expect(n).toBeGreaterThan(80);
    expect(donas / n).toBeGreaterThan(0.4);
    expect(daMargem).toBeGreaterThan(20);
  }, 60_000);

  it('o galho caído da mata também cai no chão molhado dela, e não no pântano', () => {
    const resumo = resumoDaFlora(floraDoJogo());
    let naMata = 0, noPantano = 0;
    for (const s of SEMENTES.slice(0, 2)) for (const turvo of [false, true]) for (const [x0, z0] of janelasComAgua(s, 3, (a) => (a.turvo ?? 0) > 0.9 === turvo)) {
      const mapa = gerarJanela(x0, z0, s), plano = planejarFlora(mapa, gerarVegetacao(mapa, s, { densidade: DENSIDADE_ARVORES_JOGO }), resumo);
      for (const g of plano.itens) {
        if (g.tipo !== 'galho') continue;
        const x = Math.floor(g.x), z = Math.floor(g.z), bioma = mapa.biomas[z - z0]?.[x - x0];
        if (bioma !== 'pantano') continue;
        if (biomaDaMata(bioma, x + 0.5, z + 0.5, s) === 'floresta') naMata++; else noPantano++;
      }
    }
    expect(naMata).toBeGreaterThan(10);
    expect(noPantano).toBeLessThan(0.1 * naMata);
  }, 60_000);

  it('a trilha de bicho e a clareira que chegam à água seguem abertas', () => {
    let abertas = 0, n = 0;
    for (const s of SEMENTES) for (const [x0, z0] of janelasComAgua(s, 4, (a) => !(a.turvo ?? 0))) {
      const aberta = (x: number, z: number): boolean => { const q = zonaEm(x, z, s); return q.peso === 1 && q.longa === 1 && (q.trilha > 0.4 || q.clareira > 0.1); };
      const mapa = gerarJanela(x0, z0, s);
      const daBeira = (x: number, z: number): boolean => mapa.biomas[z - z0]?.[x - x0] === 'pantano' && molhadoDeMata(x + 0.5, z + 0.5, s) && aberta(x + 0.5, z + 0.5);
      for (let b = 0; b < 80; b++) for (let a = 0; a < 80; a++) if (daBeira(x0 + a, z0 + b)) abertas++;
      // A mata ciliar (até 3,8 u) é outra regra, e não olha a trilha.
      n += gerarVegetacao(mapa, s, { densidade: DENSIDADE_ARVORES_JOGO }).arvores.filter((t) => daBeira(Math.floor(t.x), Math.floor(t.z)) && -aguaComBordaEm(t.x, t.z, s).borda > 4).length;
    }
    expect(abertas).toBeGreaterThan(100);
    expect(n / abertas).toBeLessThan(0.004);
  }, 60_000);
});
