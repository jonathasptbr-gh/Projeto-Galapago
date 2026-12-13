import { describe, expect, it } from 'vitest';
import {
  CORRENTEZA_MIN,
  MAX_EPICENTROS_AGUA,
  PASSO_EPICENTRO,
  RASTRO_FRENTE_CORPO,
  RASTRO_ARRASTO,
  VIDA_EPICENTRO,
  pesoTangenciaRastro,
  velocidadeOndaRastro,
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
  ({ x, z: 0, tempo, profundidade: 0.4, ...extra });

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
    expect(passo.dx).toBeCloseTo(0.6, 6);
    expect(passo.dz).toBeCloseTo(0.6, 6);
    const pulo = andar([molhada(0, 0, {}), molhada(0, 0.1, { acao: true })]);
    expect(pulo.epicentros[0]).toMatchObject({ dx: 0, dz: 0 });
  });

  it('concentra na tangência positiva sem recorte lateral; corrente apaga mais rápido', () => {
    for (const v of [0.3, 1, 4]) {
      const c = velocidadeOndaRastro(v), cos = c / v;
      expect(c).toBeLessThan(v); // até rio mínimo tem envelope estilizado
      expect(pesoTangenciaRastro(cos, v, 1)).toBe(1);
      expect(pesoTangenciaRastro(-cos, v, 1)).toBeLessThan(0.2);
      expect(pesoTangenciaRastro(1, v, 1)).toBeLessThan(0.01);
      expect(pesoTangenciaRastro(cos + 0.2, v, 1)).toBeGreaterThan(0.4);
    }
    expect(vidaRastro(0)).toBe(VIDA_EPICENTRO);
    expect(vidaRastro(1)).toBeLessThan(vidaRastro(0.3));
    expect(vidaRastro(1.6)).toBeGreaterThan(1);
  });

  it('o epicentro não acompanha o animal e expira pela idade', () => {
    let h = andar([molhada(0, 0), molhada(0.7, 0.7)]);
    const antes = h.epicentros.map((e) => ({ ...e }));
    h = avancarRastroAgua(h, molhada(5, 1.5));
    expect(h.epicentros.slice(0, antes.length)).toEqual(antes);
    h = avancarRastroAgua(h, molhada(5, 0.7 + VIDA_EPICENTRO + 0.1, {}));
    expect(h.epicentros.some((e) => e.t0 <= 0.7)).toBe(false);
  });

  it('parado não espalha onda forte; ação e entrada na água fazem uma', () => {
    const parado = andar([0, 1, 2, 3].map((t) => molhada(0, t, {})));
    expect(parado.epicentros).toEqual([]);
    const entrou = andar([molhada(0, 0, { profundidade: 0 }), molhada(0.1, 0.1)]);
    expect(entrou.epicentros.map((e) => e.tipo)).toEqual(['acao']);
    const pulo = andar([molhada(0, 0, {}), molhada(0, 0.1, { acao: true })]);
    expect(pulo.epicentros).toMatchObject([{ tipo: 'acao', x: 0, t0: 0.1, forca: 1 }]);
  });

  it('seco, teleporte e relógio reiniciado não desenham rastro', () => {
    expect(andar([molhada(0, 0, { profundidade: 0 }), molhada(1, 1, { profundidade: 0, acao: true })]).epicentros).toEqual([]);
    expect(andar([molhada(0, 0), molhada(30, 0.1)]).epicentros).toEqual([]);
    expect(andar([molhada(0, 0), molhada(1, 1), molhada(1.5, 0.2)]).epicentros).toEqual([]);
  });

  it('teto fixo; perfis mantêm vizinhos recentes sem buracos de amostragem', () => {
    const h = andar(Array.from({ length: 40 }, (_, i) => molhada(i * 0.4, i * 0.1)));
    expect(h.epicentros.length).toBe(MAX_EPICENTROS_AGUA);
    for (const teto of [6, 12, 24]) {
      const sel = selecionarEpicentros(h.epicentros, teto);
      expect(sel).toEqual(h.epicentros.slice(-teto));
      for (let i = 1; i < sel.length; i++) {
        expect(sel[i].x - sel[i - 1].x).toBeCloseTo(PASSO_EPICENTRO, 6);
        // Tangências consecutivas: separação normal = expansão no intervalo.
        const c = velocidadeOndaRastro(4), dt = sel[i].t0 - sel[i - 1].t0;
        expect((sel[i].x - sel[i - 1].x) * c / 4).toBeCloseTo(c * dt, 6);
      }
    }
    expect(selecionarEpicentros(h.epicentros, 0)).toEqual([]);
  });

  it('parado no rio emite contra fluxo e deixa ondas a jusante; lago não', () => {
    for (const correnteZ of [0.3, 1.2]) {
      const h = andar(Array.from({ length: 121 }, (_, i) => molhada(0, i / 30, { correnteZ, dirX: 1, dirZ: 0 })));
      expect(h.epicentros.length).toBeGreaterThan(0);
      for (const e of h.epicentros) {
        expect(e.dx).toBe(0);
        expect(e.dz).toBeCloseTo(-correnteZ, 6);
        expect(e.z).toBeCloseTo(-RASTRO_FRENTE_CORPO, 6); // frente hidrodinâmica
      }
      const antigo = h.epicentros[0];
      const centroZ = antigo.z + correnteZ * (4 - antigo.t0) * RASTRO_ARRASTO;
      expect(centroZ).toBeGreaterThan(0); // centro antigo desceu além do corpo
    }
    expect(andar([0, 1, 2, 3].map((t) => molhada(0, t))).epicentros).toEqual([]);
  });

  it('acompanhar a corrente quase não emite; contra ela fica mais forte', () => {
    const trajeto = (v: number) => andar(Array.from({ length: 61 }, (_, i) =>
      molhada(v * i / 30, i / 30, { correnteX: 1 })));
    expect(trajeto(1.05).epicentros).toEqual([]);
    const parado = trajeto(0), contra = trajeto(-1);
    expect(contra.epicentros.length).toBeGreaterThan(parado.epicentros.length);
    expect(contra.epicentros.at(-1)!.forca).toBeGreaterThan(parado.epicentros.at(-1)!.forca);
  });

  it('orientação só desloca a origem; curva preserva direções locais e é estável entre FPS', () => {
    const lateral = andar([molhada(0, 0, { dirZ: 1 }), molhada(1, 1, { dirZ: 1 })]);
    expect(lateral.epicentros[0]).toMatchObject({ dx: 1, dz: 0, z: RASTRO_FRENTE_CORPO });
    const curva = (fps: number) => andar(Array.from({ length: 2 * fps + 1 }, (_, i) => {
      const t = i / fps;
      return molhada(t < 1 ? t : 1, t, { z: t < 1 ? 0 : t - 1, correnteX: 0.1 });
    }));
    const a = curva(30), b = curva(120);
    expect(a.epicentros.some((e) => e.dx > 0.8 && e.dz === 0)).toBe(true);
    expect(a.epicentros.some((e) => e.dx < 0 && e.dz > 0.9)).toBe(true);
    expect(a.epicentros.length).toBe(b.epicentros.length);
    a.epicentros.forEach((e, i) => {
      expect(e.x).toBeCloseTo(b.epicentros[i].x, 6);
      expect(e.z).toBeCloseTo(b.epicentros[i].z, 6);
      expect(e.t0).toBeCloseTo(b.epicentros[i].t0, 6);
    });
  });
});

describe('água A5b — pluma da foz (só desenho)', () => {
  const bocas = bocasDoRelevo(100, -140, 220, -20, 42);
  // N4: a boca é a ponta do delta, ~3–5 u lago adentro da beira (era 160,5, −76,7).
  const boca = bocas.find((b) => Math.hypot(b.x - 160.5, b.z + 76.7) < 8)!;
  const em = (s: number, l: number): [number, number] =>
    [boca.x + boca.dx * s - boca.dz * l, boca.z + boca.dz * s + boca.dx * l];

  it('acha a boca do rio no lago da semente 42', () => {
    expect(boca).toBeDefined();
    expect(Math.hypot(boca.dx, boca.dz)).toBeCloseTo(1, 6);
    // N4: na ponta do delta, dentro do círculo da margem e na água do lago
    // logo à frente (este delta não tem barra: o lago é pequeno para ela).
    expect(Math.hypot(boca.x - boca.lagoX, boca.z - boca.lagoZ)).toBeLessThan(boca.margem);
    expect(aguaFixaEm(boca.x + boca.dx * 0.3, boca.z + boca.dz * 0.3, 42)).not.toBeNull();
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
    // N4: os dois deltas avançam no lago e a pluma do outro rio chega ao eixo
    // deste: mede só esta boca.
    const fluxo = (s: number, l: number) => { const [x, z] = em(s, l); return fluxoVisual(aguaFixaEm(x, z, 42)!, x, z, [boca]); };
    let antes = Infinity;
    for (const s of [1, 2, 4, 6]) {
      const v = fluxo(s, 0)[2];
      expect(v).toBeLessThan(antes);
      antes = v;
    }
    expect(fluxo(1, 0)[2]).toBeGreaterThan(CORRENTEZA_MIN);
    // N4: a boca agora fica na ponta do delta, lago adentro, e ali o eixo já
    // entra na pluma do outro rio (o delta do outro lado): mede só esta.
    const alem = em(0.85 * boca.margem + 0.2, 0);
    expect(fluxoVisual(aguaFixaEm(alem[0], alem[1], 42)!, alem[0], alem[1], [boca])[2]).toBe(0);
    // Para os lados a direção diverge do eixo (leque), simétrica.
    const lat = (l: number) => { const f = fluxo(3, l); return -f[0] * boca.dz + f[1] * boca.dx; };
    expect(lat(2)).toBeGreaterThan(0.15);
    expect(lat(-2)).toBeLessThan(-0.15);
    expect(fluxo(3, 0)[3]).toBe(0); // corredeira não entra no lago
  });

  it('a física fica igual: lago parado na regra, hidrografia intocada', () => {
    const [x, z] = em(5, 0);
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
