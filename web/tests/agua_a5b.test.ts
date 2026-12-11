import { describe, expect, it } from 'vitest';
import {
  CORRENTEZA_MIN,
  MAX_EPICENTROS_AGUA,
  PASSO_EPICENTRO,
  RASTRO_FRENTE_CORPO,
  RASTRO_FRENTE_RESTO,
  VIDA_EPICENTRO,
  pesoFrenteRastro,
  vidaRastro,
  avancarRastroAgua,
  criarRastroAgua,
  fluxoVisual,
  selecionarEpicentros,
  velocidadeCorrenteza,
  type AmostraRastro,
  type HistoricoRastro,
} from '../src/sim/agua_fluidez';
import { aguaFixaEm, bocasDoRelevo } from '../src/sim/mapa/relevo';
import { gerarChunkRelevo } from '../src/sim/mapa/relevo_chunk';
import { geometriaAguaInterior } from '../src/terreno_relevo_view';

function andar(amostras: AmostraRastro[]): HistoricoRastro {
  return amostras.reduce(avancarRastroAgua, criarRastroAgua());
}
const molhada = (x: number, tempo: number, extra: Partial<AmostraRastro> = {}): AmostraRastro =>
  ({ x, z: 0, tempo, profundidade: 0.4, velocidade: 1, ...extra });

describe('água A5b — epicentros presos ao mapa', () => {
  it('andando: um epicentro a cada passo, na posição e hora do caminho', () => {
    const h = andar([0, 1, 2, 3].map((i) => molhada(i * 0.5, i * 0.5)));
    const passos = h.epicentros.filter((e) => e.tipo === 'passo');
    expect(passos.length).toBe(Math.floor(1.5 / PASSO_EPICENTRO));
    passos.forEach((e, i) => {
      // Nasce na frente do corpo (o eixo andou até ali naquela hora).
      expect(e.x).toBeCloseTo((i + 1) * PASSO_EPICENTRO + RASTRO_FRENTE_CORPO, 6);
      expect(e.t0).toBeCloseTo(e.x - RASTRO_FRENTE_CORPO, 6); // 1 u/s
    });
  });

  it('passo leva a direção do movimento; ação fica igual em volta', () => {
    const h = andar([molhada(0, 0), molhada(0.3, 0.5), molhada(0.6, 1.0)].map((a) => ({ ...a, z: a.x })));
    const passo = h.epicentros.find((e) => e.tipo === 'passo')!;
    expect(passo.dx).toBeCloseTo(Math.SQRT1_2, 6);
    expect(passo.dz).toBeCloseTo(Math.SQRT1_2, 6);
    const pulo = andar([molhada(0, 0, { velocidade: 0 }), molhada(0, 0.1, { velocidade: 0, acao: true })]);
    expect(pulo.epicentros[0]).toMatchObject({ dx: 0, dz: 0 });
  });

  it('frente forte só ao nascer; correnteza apaga mais rápido', () => {
    expect(pesoFrenteRastro(0)).toBe(1);
    expect(pesoFrenteRastro(PASSO_EPICENTRO)).toBeLessThan(0.5);
    expect(pesoFrenteRastro(2)).toBeCloseTo(RASTRO_FRENTE_RESTO, 2);
    expect(vidaRastro(0)).toBe(VIDA_EPICENTRO);
    expect(vidaRastro(1)).toBeLessThan(vidaRastro(0.3));
    expect(vidaRastro(1.6)).toBeGreaterThan(1);
  });

  it('o epicentro não acompanha o animal e expira pela idade', () => {
    let h = andar([molhada(0, 0), molhada(0.7, 0.7)]);
    const antes = h.epicentros.map((e) => ({ ...e }));
    h = avancarRastroAgua(h, molhada(5, 1.5));
    expect(h.epicentros.slice(0, antes.length)).toEqual(antes);
    h = avancarRastroAgua(h, molhada(5, 0.7 + VIDA_EPICENTRO + 0.1, { velocidade: 0 }));
    expect(h.epicentros.some((e) => e.t0 <= 0.7)).toBe(false);
  });

  it('parado não espalha onda forte; ação e entrada na água fazem uma', () => {
    const parado = andar([0, 1, 2, 3].map((t) => molhada(0, t, { velocidade: 0 })));
    expect(parado.epicentros).toEqual([]);
    const entrou = andar([molhada(0, 0, { profundidade: 0 }), molhada(0.1, 0.1)]);
    expect(entrou.epicentros.map((e) => e.tipo)).toEqual(['acao']);
    const pulo = andar([molhada(0, 0, { velocidade: 0 }), molhada(0, 0.1, { velocidade: 0, acao: true })]);
    expect(pulo.epicentros).toMatchObject([{ tipo: 'acao', x: 0, t0: 0.1, forca: 1 }]);
  });

  it('seco, teleporte e relógio reiniciado não desenham rastro', () => {
    expect(andar([molhada(0, 0, { profundidade: 0 }), molhada(1, 1, { profundidade: 0, acao: true })]).epicentros).toEqual([]);
    expect(andar([molhada(0, 0), molhada(30, 0.1)]).epicentros).toEqual([]);
    expect(andar([molhada(0, 0), molhada(1, 1), molhada(1.5, 0.2)]).epicentros).toEqual([]);
  });

  it('teto fixo e perfil menor amostra o caminho inteiro', () => {
    // 4 u/s: 40 amostras em 4 s cabem na vida dos epicentros e passam do teto.
    const h = andar(Array.from({ length: 40 }, (_, i) => molhada(i * 0.4, i * 0.1, { velocidade: 4 })));
    expect(h.epicentros.length).toBe(MAX_EPICENTROS_AGUA);
    const seis = selecionarEpicentros(h.epicentros, 6);
    expect(seis.length).toBe(6);
    expect(seis[0]).toBe(h.epicentros[0]);
    expect(seis[5]).toBe(h.epicentros[MAX_EPICENTROS_AGUA - 1]);
    expect(selecionarEpicentros(h.epicentros, 0)).toEqual([]);
  });
});

describe('água A5b — pluma da foz (só desenho)', () => {
  const bocas = bocasDoRelevo(100, -140, 220, -20, 42);
  const boca = bocas.find((b) => Math.abs(b.x - 160.5) < 1 && Math.abs(b.z + 76.7) < 1)!;
  const em = (s: number, l: number): [number, number] =>
    [boca.x + boca.dx * s - boca.dz * l, boca.z + boca.dz * s + boca.dx * l];

  it('acha a boca do rio no lago da semente 42', () => {
    expect(boca).toBeDefined();
    expect(Math.hypot(boca.dx, boca.dz)).toBeCloseTo(1, 6);
    // Interpolada no segmento (corda), a ~1 cm do círculo da margem.
    expect(Math.abs(Math.hypot(boca.x - boca.lagoX, boca.z - boca.lagoZ) - boca.margem)).toBeLessThan(0.02);
  });

  it('atravessa a margem sem degrau, com o mesmo fluxo nos dois lados', () => {
    for (const l of [-2, -1, 0, 1, 2]) {
      let cruzou = 0;
      for (let s = -5; s <= 4; s += 0.02) {
        const [x, z] = em(s, l), [x2, z2] = em(s + 0.02, l);
        const a = aguaFixaEm(x, z, 42), b = aguaFixaEm(x2, z2, 42);
        if (!a || !b) continue;
        const fa = fluxoVisual(a, x, z, bocas), fb = fluxoVisual(b, x2, z2, bocas);
        expect(Math.abs(fa[2] - fb[2])).toBeLessThan(0.02);
        if (a.tipo !== b.tipo) {
          cruzou++;
          expect(fa[2]).toBeGreaterThan(0.3);
          expect(fa[0] * fb[0] + fa[1] * fb[1]).toBeGreaterThan(0.999);
        }
      }
      expect(cruzou).toBeGreaterThan(0);
    }
  });

  it('abre em leque e enfraquece até parar dentro do lago', () => {
    const fluxo = (s: number, l: number) => { const [x, z] = em(s, l); return fluxoVisual(aguaFixaEm(x, z, 42)!, x, z, bocas); };
    let antes = Infinity;
    for (const s of [1, 2, 4, 6]) {
      const v = fluxo(s, 0)[2];
      expect(v).toBeLessThan(antes);
      antes = v;
    }
    expect(fluxo(1, 0)[2]).toBeGreaterThan(CORRENTEZA_MIN);
    expect(fluxo(0.85 * boca.margem + 0.2, 0)[2]).toBe(0);
    // Para os lados a direção diverge do eixo (leque), simétrica.
    const lat = (l: number) => { const f = fluxo(3, l); return -f[0] * boca.dz + f[1] * boca.dx; };
    expect(lat(2)).toBeGreaterThan(0.15);
    expect(lat(-2)).toBeLessThan(-0.15);
    expect(fluxo(3, 0)[3]).toBe(0); // corredeira não entra no lago
  });

  it('a física fica igual: lago parado na regra, hidrografia intocada', () => {
    const [x, z] = em(3, 0);
    const a = aguaFixaEm(x, z, 42)!;
    expect(a.tipo).toBe('lago');
    expect(a.declive).toBe(0);
    expect(velocidadeCorrenteza(a.declive, a.tipo)).toBe(0);
    expect(fluxoVisual(a, x, z, [])).toEqual([0, 0, 0, 0]);
    expect(aguaFixaEm(x, z, 42)).toEqual(a);
  });

  it('a malha do chunk da foz leva a pluma (mais lenta que qualquer rio)', () => {
    const geo = geometriaAguaInterior(gerarChunkRelevo(9, -5, 42, 'jogo'))!;
    const f = geo.getAttribute('fluxoAgua');
    let pluma = 0;
    for (let i = 0; i < f.count; i++) if (f.getZ(i) > 0 && f.getZ(i) < CORRENTEZA_MIN) pluma++;
    expect(pluma).toBeGreaterThan(10);
  });
});
