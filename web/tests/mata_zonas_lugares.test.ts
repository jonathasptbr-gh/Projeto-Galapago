import { describe, expect, it } from 'vitest';
import { PARADAS_DA_MATA, lugarDaMata } from '../src/sim/mapa/lugares_mata_zonas';
import { marcosNaArea, motivosNaArea, naClareira, pisoDaMata, terraDaTrilha, tomNaMata, zonaEm } from '../src/sim/mapa/mata_zonas';
import { habitatEm, type MundoMicro } from '../src/sim/microfauna';
import { escolherPasso, matoAlto, type ChaoSom } from '../src/sim/som';

const SEMENTES = [42, 7, 3, 20261130];
const DE = { x: 0, z: 0 };

describe('LC5: as paradas, os marcos, o passo e os bichos da mata em zonas', () => {
  it.each(SEMENTES)('as cinco paradas existem, e mostram o que dizem (semente %i)', (s) => {
    const l = Object.fromEntries(PARADAS_DA_MATA.map((p) => [p, lugarDaMata(p, s, DE)!]));
    for (const p of PARADAS_DA_MATA) expect(Math.hypot(...l[p].olhar)).toBeCloseTo(1, 6);
    const a = (p: keyof typeof l, d: number) => zonaEm(l[p].x + d * l[p].olhar[0], l[p].z + d * l[p].olhar[1], s);
    expect(a('bosque', 0).luz).toBeLessThan(0.27);
    expect(a('trilha', 0).trilha).toBeGreaterThan(0.89);
    // A trilha some no capim e reaparece: a parada é onde a terra se vê.
    expect(terraDaTrilha(l.trilha.x, l.trilha.z, s)).toBeGreaterThan(0.69);
    expect(a('borda', 0).clareira).toBeGreaterThan(0.75);
    expect(a('borda', 11).luz).toBeLessThan(0.25);
    expect(a('clareira', 3.4).clareira).toBeGreaterThan(0.89);
    const v = l.velha, perto = motivosNaArea(v.x - 9, v.z - 9, v.x + 9, v.z + 9, s).filter((n) => n.motivo === 'velha');
    expect(perto.some((n) => Math.abs(Math.hypot(n.x - v.x, n.z - v.z) - 6) < 1e-6)).toBe(true);
  }, 30_000);

  it.each(SEMENTES)('cada clareira tem o marco do meio e um segundo, menor, dentro dela, e as janelas concordam (semente %i)', (s) => {
    const p = lugarDaMata('clareira', s, DE)!, x = Math.floor(p.x), z = Math.floor(p.z);
    const todos = marcosNaArea(x - 60, z - 60, x + 60, z + 60, s);
    expect(todos.filter((m) => m.escala === 1).length).toBeGreaterThan(0);
    expect(todos.filter((m) => m.escala < 1).length).toBeGreaterThan(1);
    expect(new Set(todos.map((m) => m.motivo)).size).toBe(2);
    for (const m of todos) expect(zonaEm(m.x, m.z, s).clareira).toBeGreaterThan(0.3);
    const partes = [[-60, -60], [0, -60], [-60, 0], [0, 0]].flatMap(([a, b]) => marcosNaArea(x + a, z + b, x + a + 60, z + b + 60, s));
    const ordem = (v: typeof todos) => v.map((m) => `${m.x},${m.z},${m.motivo}`).sort();
    expect(ordem(partes)).toEqual(ordem(todos));
  });

  it('o chão muda de zona para zona: folha ou musgo no bosque, relva na clareira, terra na trilha', () => {
    const s = 42, p = lugarDaMata('bosque', s, DE)!, conta = { terra: 0, folhas: 0, outro: 0 };
    let escuro = 0, seca = 0, trilha = 0;
    for (let z = -40; z < 40; z++) for (let x = -40; x < 40; x++) {
      const q = zonaEm(p.x + x, p.z + z, s), piso = pisoDaMata(p.x + x, p.z + z, s), tom = tomNaMata(p.x + x, p.z + z, s);
      conta[piso ?? 'outro']++;
      if (q.clareira > 0.5) expect(piso).toBeNull();
      if (piso === 'terra') expect(q.trilha).toBeGreaterThan(0.1);
      if (q.peso > 0.95 && q.trilha > 0.6) trilha++;
      if (piso === 'folhas') { escuro += tom; seca++; }
    }
    for (const n of Object.values(conta)) expect(n).toBeGreaterThan(100);
    expect(escuro / seca).toBeLessThan(-0.9);
    // Onde a trilha se perde no capim, o passo soa em capim.
    expect(conta.terra).toBeLessThan(trilha);
  });

  it('o passo segue o chão da mata, e a água, a neve, a lama e a pedra vêm antes', () => {
    const L = { agua_prof: 0.05, neve: 0.3, lama: 0.5, rocha: 0.5, folhas_serapilheira: 0.5, folhas_copa: 0.5 };
    const c = (o: Partial<ChaoSom>): ChaoSom => ({ profAgua: 0, terra: 0, rocha: 0, mata: 0.9, campo: 0, umidade: 0, neve: 0, lama: 0, serapilheira: 0, copa: 0.9, ...o });
    const R = { mata: 0.45, capim: 1.5, beira_m: 1 } as Parameters<typeof matoAlto>[2];
    expect(matoAlto(c({}), Infinity, R, L.agua_prof)).toBe(true);
    expect(matoAlto(c({ piso: 'terra' }), Infinity, R, L.agua_prof)).toBe(false);
    expect(matoAlto(c({ piso: 'terra', capim: 2 }), Infinity, R, L.agua_prof)).toBe(true);
    expect(matoAlto(c({ piso: 'terra' }), 0.5, R, L.agua_prof)).toBe(true);
    // No fundo de cratera a mata é 0 e a terra é 1.
    expect(escolherPasso(c({ piso: 'folhas', mata: 0, terra: 1, copa: 0 }), L)).toBe('terra');
    expect(escolherPasso(c({ piso: 'terra' }), L)).toBe('terra');
    expect(escolherPasso(c({ piso: 'folhas', copa: 0 }), L)).toBe('folhas');
    expect(escolherPasso(c({ piso: null }), L)).toBe('folhas');
    expect(escolherPasso(c({ piso: 'terra', neve: 0.6 }), L)).toBe('neve');
    expect(escolherPasso(c({ piso: 'terra', profAgua: 0.2 }), L)).toBe('agua');
  });

  it('na clareira vivem os bichos do campo; no bosque, os da mata', () => {
    const s = 42, c = lugarDaMata('clareira', s, DE)!, b = lugarDaMata('bosque', s, DE)!;
    const m = { prof: () => 0, bioma: () => 'floresta', relva: (x: number, z: number) => naClareira(x, z, s) } as unknown as MundoMicro;
    expect(habitatEm(m, c.x, c.z)).toBe('campo');
    expect(habitatEm(m, b.x, b.z)).toBe('mata');
    expect(habitatEm({ ...m, bioma: () => 'montanha' }, c.x, c.z)).toBe('pedra');
  });
});
