import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { bancadasNaArea, pinheirosNaArea } from '../src/sim/mapa/bancadas_serra';
import { alturaJogoEm } from '../src/sim/mapa/altura_jogo';
import { sobreALaje } from '../src/sim/mapa/lajes_montanha';
import { primeiraMontanha, somaDaMontanha } from '../src/sim/mapa/montanha';
import { PARADAS_DA_SERRA, lugarDaSerra } from '../src/sim/mapa/lugares_serra';
import { fogoDaJanela } from '../src/sim/fogo_janela';
import { gerarJanela } from '../src/sim/mapa/janela';
import { habitatEm } from '../src/sim/microfauna';
import { SERRA_VIVA, coberturaDaSerra, serraEm, urzeNaSerra } from '../src/sim/mapa/serra_viva';
import { moitaDoAbrigo, zonasDaSerra } from '../src/sim/mapa/serra_nova';
import { urzeDaCelula } from '../src/sim/urze';

const SEMENTES = [42, 7, 3, 11];
/** Um quadrado de 32 u todo de serra, perto da origem. */
function lugarDeSerra(s: number): [number, number] {
  for (let r = 0; r < 24; r++) for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) {
    if (Math.max(Math.abs(i), Math.abs(j)) !== r) continue;
    const x = i * 32, z = j * 32;
    if ([[0, 0], [32, 0], [0, 32], [32, 32], [16, 16]].every(([a, b]) => serraEm(x + a, z + b, s) > 0.8)) return [x, z];
  }
  throw new Error(`sem serra na semente ${s}`);
}

describe('serra nova', () => {
  const antes = { ...SERRA_VIVA };
  beforeEach(() => { SERRA_VIVA.ligada = SERRA_VIVA.nova = true; });
  afterEach(() => { Object.assign(SERRA_VIVA, antes); });

  it('desligada, não há bancada', () => {
    SERRA_VIVA.nova = false;
    expect(bancadasNaArea(-200, -200, 200, 200, 42)).toEqual([]);
  });

  it.each(SEMENTES)('semente %i: chão vestido, urzal, abrigo e degraus que se sobem', (s) => {
    const [x0, z0] = lugarDeSerra(s);
    let nu = 0, urzal = 0, n = 0;
    for (let z = z0 + 0.5; z < z0 + 32; z++) for (let x = x0 + 0.5; x < x0 + 32; x++) {
      n++;
      if (coberturaDaSerra(x, z, s, 0).grama < 0.5) nu++;
      if (zonasDaSerra(x, z, s).urze > 0.5) urzal++;
    }
    expect(nu / n).toBeLessThan(0.02);
    expect(urzal / n).toBeGreaterThan(0.15);
    expect(urzal / n).toBeLessThan(0.7);
    const pedras = bancadasNaArea(x0, z0, x0 + 32, z0 + 32, s);
    expect(pedras.length).toBeGreaterThan(8);
    for (const l of pedras) {
      const face = l.a * l.x + l.b * l.z + l.c - alturaJogoEm(l.x, l.z, s);
      if (!l.barra) expect(face).toBeLessThan(2);
      expect(Math.min(...l.fundo)).toBeGreaterThan(0);
    }
    let urzes = 0, moitas = 0;
    for (let z = z0; z < z0 + 32; z++) for (let x = x0; x < x0 + 32; x++) {
      if (urzeDaCelula(x, z, 'montanha', s)) urzes++;
      if (moitaDoAbrigo(x, z, s)) moitas++;
    }
    console.log(s, x0, z0, { nu: nu / n, urzal: urzal / n, pedras: pedras.length, urzes, moitas });
    expect(urzes).toBeGreaterThan(100);
    expect(moitas).toBeGreaterThan(10);
  });

  it('o pinheiro é raro, longe da pedra e o mesmo em qualquer janela', () => {
    let total = 0;
    for (const s of SEMENTES) {
      const [x0, z0] = lugarDeSerra(s), todos = pinheirosNaArea(x0, z0, x0 + 32, z0 + 32, s);
      for (const c of todos) {
        const [x, z] = c.split(',').map(Number);
        if (x < x0 || z < z0 || x >= x0 + 32 || z >= z0 + 32) continue;
        total++;
        expect(pinheirosNaArea(x, z, x + 1, z + 1, s).has(c)).toBe(true);
        expect(bancadasNaArea(x, z, x + 1, z + 1, s).some((l) => sobreALaje(l, x + 0.5, z + 0.5, 0.6))).toBe(false);
      }
    }
    expect(total).toBeGreaterThan(3);
    expect(total).toBeLessThan(40);
  });

  it('os degraus seguem pelo pé da montanha, mais raros que na serra, e param onde a rocha dela começa', () => {
    for (const s of SEMENTES) {
      const m = primeiraMontanha(s), [x0, z0] = lugarDeSerra(s);
      let no = 0;
      for (let g = 0; g < 24; g++) {
        const x = m.x + 330 * Math.cos(g / 3.82), z = m.z + 330 * Math.sin(g / 3.82);
        for (const l of bancadasNaArea(x - 12, z - 12, x + 12, z + 12, s)) { no++; expect(somaDaMontanha(l.x, l.z, s)).toBeLessThanOrEqual(12); }
      }
      expect(no / 24).toBeGreaterThan(3);
      expect(no / 24).toBeLessThan(0.6 * bancadasNaArea(x0 + 4, z0 + 4, x0 + 28, z0 + 28, s).length);
    }
  });

  it('as paradas do TELEPORTE são as mesmas com ela ligada ou não, e a da montanha fica na passagem', () => {
    for (const s of SEMENTES) for (const p of PARADAS_DA_SERRA) {
      SERRA_VIVA.nova = true;
      const l = lugarDaSerra(p, s, { x: 0, z: 0 });
      expect(SERRA_VIVA.nova).toBe(true);
      SERRA_VIVA.nova = false;
      expect(lugarDaSerra(p, s, { x: 0, z: 0 })).toEqual(l);
      expect(l).not.toBeNull();
      if (p === 'montanha') { const m = primeiraMontanha(s); expect(Math.abs(Math.hypot(l!.x - m.x, l!.z - m.z) - 500)).toBeLessThan(45); }
    }
  });

  it('coberta, tem os bichos do campo; nua, os da pedra', () => {
    const m = { prof: () => 0, bioma: () => 'montanha', junco: () => null };
    expect(habitatEm(m, 0, 0)).toBe('pedra');
    expect(habitatEm({ ...m, coberta: () => true }, 0, 0)).toBe('campo');
    expect(habitatEm({ ...m, bioma: () => 'floresta', coberta: () => true }, 0, 0)).toBe('mata');
  });

  it('o fogo acha mais lenha na urze que no capim em volta', () => {
    const [x0, z0] = lugarDeSerra(42), mapa = gerarJanela(x0, z0, 42), fogo = fogoDaJanela(mapa, null);
    const lenha: [number[], number[]] = [[], []];
    for (let z = 2; z < 30; z++) for (let x = 2; x < 30; x++) {
      const u = urzeNaSerra(x0 + x + 0.5, z0 + z + 0.5, 42);
      if (u > 0.6 || u < 0.3) lenha[u > 0.6 ? 0 : 1].push(fogo.carga.arbusto[z * mapa.largura + x]);
    }
    const media = (v: number[]): number => v.reduce((a, b) => a + b, 0) / v.length;
    expect(media(lenha[0])).toBeGreaterThan(media(lenha[1]) + 0.2);
  });

  it('a mesma pedra sai igual, seja qual for o retângulo que a pede', () => {
    for (const s of SEMENTES) {
      const [x0, z0] = lugarDeSerra(s), todas = bancadasNaArea(x0, z0, x0 + 32, z0 + 32, s);
      for (const l of todas.slice(0, 20)) expect(bancadasNaArea(l.x - 0.01, l.z - 0.01, l.x + 0.01, l.z + 0.01, s).some((q) => q.x === l.x && q.z === l.z && q.c === l.c)).toBe(true);
      expect(todas.every((l) => sobreALaje(l, l.x, l.z) || l.borda.length > 0)).toBe(true);
    }
  });
});
