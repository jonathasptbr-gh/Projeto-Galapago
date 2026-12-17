import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import {
  CenarioVivo, DEFS_CENA, densidadeSer, estacaoDaCelula, sorteioSer, tipoDeMancha, type ContextoCena, type MundoCena,
} from '../src/sim/cenario_vivo';
import type { JogadorMicro } from '../src/sim/microfauna';
import {
  ESTILO_CENARIO, criarCenarioVivoView, escalaVoador, pixelsDiscoSuave, type MundoCenaView,
} from '../src/cenario_vivo_view';

/** Planície seca para x < 20, água rasa de 20 a 30, funda além; árvore a cada 8 m na mata (z > 100). */
const mundo = (bioma = 'planicie'): MundoCenaView => ({
  prof: (x) => (x < 20 ? 0 : x < 30 ? 0.2 : 2),
  bioma: (_x, z) => (z > 100 ? 'floresta' : bioma),
  junco: () => null,
  tronco: (x, z) => (z > 100 ? { x: Math.round(x / 8) * 8, z: Math.round(z / 8) * 8 } : null),
  altura: () => 0,
});
const jog = (o: Partial<JogadorMicro> = {}): JogadorMicro => ({
  x: 0, z: 0, movendo: false, correndo: false, noAr: false, nadando: false, escondida: false, ...o,
});
const dia = (posicao = 0): ContextoCena => ({ posicao, noite: false });
const noite = (posicao = 1): ContextoCena => ({ posicao, noite: true });

/** Os seres que a regra quer em volta de `(x, z)`. */
function seres(c: CenarioVivo, x: number, z: number, m: MundoCena, ctx: ContextoCena): string[] {
  c.refazer(x, z, m, ctx);
  return [...c.seres.values()].map((s) => s.esp);
}

describe('E3e — vagalumes', () => {
  it('só à noite e só perto da água (beira e raso)', () => {
    expect(densidadeSer('vagalume', 1, false)).toBe(0);
    expect(densidadeSer('vagalume', 1, true)).toBeGreaterThan(0);
    for (let h = 0; h < 1; h += 0.02) {
      expect(sorteioSer(h, 'campo', 1, true, true)).not.toBe('vagalume');
      expect(sorteioSer(h, 'mata', 1, true, true)).not.toBe('vagalume');
    }
    const c = new CenarioVivo(7);
    const m = mundo();
    expect(seres(c, 20, 0, m, dia(1))).not.toContain('vagalume');
    const aNoite = seres(new CenarioVivo(7), 20, 0, m, noite(1));
    expect(aNoite).toContain('vagalume');
    for (const s of new CenarioVivo(7).seres.values()) expect(s.esp).toBe('vagalume');
    // Longe da água (no meio da planície seca), nenhum.
    const seco = new CenarioVivo(7);
    seco.refazer(-200, 0, m, noite(1));
    expect([...seco.seres.values()].filter((s) => s.esp === 'vagalume')).toHaveLength(0);
  });
});

describe('E3e — borboletas e libélulas', () => {
  it('borboleta de dia, só no campo florido', () => {
    expect(densidadeSer('borboleta', 0, true)).toBe(0);
    for (let h = 0; h < 1; h += 0.02) expect(sorteioSer(h, 'campo', 0, false, false)).not.toBe('borboleta');
    expect([0, 0.1, 0.2, 0.3, 0.4].some((h) => sorteioSer(h, 'campo', 0, false, true) === 'borboleta')).toBe(true);
    // No mundo: a primavera no campo tem borboleta e cada uma está perto de mancha com flor.
    const c = new CenarioVivo(3);
    const m = mundo();
    c.refazer(-100, 0, m, dia(0));
    const bs = [...c.seres.values()].filter((s) => s.esp === 'borboleta');
    expect(bs.length).toBeGreaterThan(0);
    for (const b of bs) expect(c.florido(b.casaX, b.casaZ, 8)).toBe(true);
    const n = new CenarioVivo(3);
    n.refazer(-100, 0, m, noite(0));
    expect([...n.seres.values()].some((s) => s.esp === 'borboleta')).toBe(false);
  });

  it('libélula de dia sobre a água (raso e beira), nunca no campo seco', () => {
    for (let h = 0; h < 1; h += 0.02) {
      expect(sorteioSer(h, 'campo', 1, false, true)).not.toBe('libelula');
      expect(sorteioSer(h, 'raso', 1, true, true)).not.toBe('libelula');
    }
    expect([0.05, 0.1, 0.2, 0.3].some((h) => sorteioSer(h, 'raso', 1, false, false) === 'libelula')).toBe(true);
    const c = new CenarioVivo(11);
    c.refazer(25, 0, mundo(), dia(1));
    const ls = [...c.seres.values()].filter((s) => s.esp === 'libelula');
    expect(ls.length).toBeGreaterThan(0);
    for (const l of ls) expect(l.casaX).toBeGreaterThan(15);
  });
});

describe('E3e — esquilo', () => {
  it('na mata, ao pé do tronco; foge ao tronco e sobe quando ela chega ou um bicho foge perto, desce quando é seguro', () => {
    const c = new CenarioVivo(5);
    const m = mundo();
    c.refazer(0, 160, m, dia(1));
    const es = [...c.seres.values()].filter((s) => s.esp === 'esquilo');
    expect(es.length).toBeGreaterThan(0);
    const s = es[0];
    // Ela parada a 15 m (dentro do anel, fora do susto).
    const longe = (): JogadorMicro => jog({ x: s.casaX + 15, z: s.casaZ });
    expect(Math.hypot(s.casaX - s.trX, s.casaZ - s.trZ)).toBeLessThan(3);
    // Um bicho da microfauna foge a 2 m: o esquilo foge junto.
    c.passo(0.016, longe(), dia(1), m, [{ x: s.x + 2, z: s.z }]);
    expect(s.estado).toBe('fugindo');
    for (let k = 0; k < 60; k++) c.passo(0.05, longe(), dia(1), m, []);
    expect(s.estado).toBe('no_tronco');
    expect(s.sobe).toBeCloseTo(DEFS_CENA.esquilo.sobe_m, 5);
    // Ela longe por `seguro_s`: desce e volta para casa.
    for (let k = 0; k < 400; k++) c.passo(0.05, longe(), dia(1), m, []);
    expect(s.estado).toBe('livre');
    expect(s.sobe).toBe(0);
    // Ela chegando andando também assusta.
    c.passo(0.016, jog({ x: s.x + 2, z: s.z, movendo: true }), dia(1), m, []);
    expect(s.estado).toBe('fugindo');
  });
});

describe('E3e — manchas de flor e folhagem rasteira', () => {
  it('uma ou duas espécies por bioma e estação; mais na primavera, quase nada no inverno', () => {
    for (const bioma of Object.keys(DEFS_CENA.manchas.bioma)) {
      for (let e = 0; e < 4; e++) {
        const t = tipoDeMancha(bioma, e)!;
        expect(t.flores.length).toBeGreaterThanOrEqual(1);
        expect(t.flores.length).toBeLessThanOrEqual(2);
        for (const f of t.flores) expect(DEFS_CENA.flores[f]).toBeTypeOf('number');
      }
      expect(tipoDeMancha(bioma, 0)!.densidade).toBeGreaterThan(tipoDeMancha(bioma, 3)!.densidade);
    }
    expect(tipoDeMancha('oceano', 0)).toBeNull();
    const conta = (bioma: string, posicao: number): { plantas: number; flores: number; especies: Set<number> } => {
      const c = new CenarioVivo(9);
      c.refazer(-100, 0, mundo(bioma), dia(posicao));
      return { plantas: c.plantas.length, flores: c.plantas.filter((p) => p.flor).length, especies: new Set(c.plantas.filter((p) => p.flor).map((p) => p.cor)) };
    };
    for (const bioma of ['planicie', 'floresta', 'montanha']) {
      const prim = conta(bioma, 0), ver = conta(bioma, 1), inv = conta(bioma, 3);
      expect(prim.flores).toBeGreaterThan(ver.flores);
      expect(ver.flores).toBeGreaterThan(inv.flores);
      expect(prim.plantas).toBeGreaterThan(inv.plantas);
      expect(prim.especies.size).toBeLessThanOrEqual(2);
    }
    // Bioma diferente, cores diferentes.
    expect([...conta('planicie', 0).especies]).not.toEqual([...conta('montanha', 0).especies]);
  });

  it('nenhuma planta na água; cada mancha fica com uma ou duas espécies', () => {
    const c = new CenarioVivo(4);
    const m = mundo();
    c.refazer(20, 0, m, dia(0));
    for (const p of c.plantas) expect(m.prof(p.x, p.z)).toBeLessThanOrEqual(0.03);
  });

  it('na virada (AC10) a célula passa de uma estação à outra no seu ponto da rampa', () => {
    expect(estacaoDaCelula(2, 0.5)).toBe(2);
    expect(estacaoDaCelula(2.3, 0.1)).toBe(3);
    expect(estacaoDaCelula(2.3, 0.6)).toBe(2);
    expect(estacaoDaCelula(3.99, 0.5)).toBe(0);
  });
});

describe('E3e — teto do pool e desenho', () => {
  it('seres e plantas nunca passam do teto', () => {
    const apertado = { ...DEFS_CENA, populacao: { ...DEFS_CENA.populacao, max: 5 }, manchas: { ...DEFS_CENA.manchas, max_plantas: 30 } };
    const c = new CenarioVivo(2, apertado);
    c.refazer(22, 0, mundo(), noite(1));
    expect(c.seres.size).toBeLessThanOrEqual(5);
    expect(c.plantas.length).toBeLessThanOrEqual(30);
    const cheio = new CenarioVivo(2);
    for (let x = -60; x <= 60; x += 15) {
      cheio.refazer(x, 0, mundo(), noite(1));
      expect(cheio.seres.size).toBeLessThanOrEqual(DEFS_CENA.populacao.max);
      expect(cheio.plantas.length).toBeLessThanOrEqual(DEFS_CENA.manchas.max_plantas);
    }
  });

  it('de longe é ponto, de perto é forma; o vagalume é sempre ponto; desligado não desenha', () => {
    const cena = new THREE.Scene();
    const v = criarCenarioVivoView(cena, 1);
    const m = mundo();
    v.sim.chamar(0, 0, m, true);
    v.quadro(0.016, jog(), noite(0), m, []);
    expect((v.estado().desenho as Record<string, number>).vagalumes).toBeGreaterThan(0);
    // De dia o vagalume de teste sai; borboletas, esquilo e libélula entram.
    v.sim.chamar(0, 0, m, false);
    v.quadro(1.1, jog(), dia(0), m, []);
    const perto = v.estado().desenho as Record<string, number>;
    expect(perto.vagalumes).toBe(0);
    expect(perto.formas).toBeGreaterThan(0);
    expect(perto.asas).toBeGreaterThan(0);
    expect(perto.chamadas).toBeLessThanOrEqual(5);
    // Ela a 40 m: os mesmos seres viram pontos (vagalumes seguem pontos).
    v.quadro(0.016, jog({ x: 40 }), dia(0), m, []);
    const longe = v.estado().desenho as Record<string, number>;
    expect(longe.formas).toBe(0);
    expect(longe.asas).toBe(0);
    expect(longe.pontos).toBeGreaterThan(0);
    // A rasteira de perto e as flores de longe são instâncias e pontos, nunca objetos a mais.
    expect(cena.children.filter((o) => o.name.startsWith('cenario-'))).toHaveLength(5);
    ESTILO_CENARIO.vivo = false;
    v.quadro(0.016, jog(), dia(0), m, []);
    expect(cena.children.filter((o) => o.name.startsWith('cenario-') && o.visible)).toHaveLength(0);
    ESTILO_CENARIO.vivo = true;
  });
});

describe('R10 — voadores 2× e vagalume redondo', () => {
  it('borboleta e libélula de perto saem voador_x (2×) maiores; o botão volta ao real', () => {
    expect(DEFS_CENA.desenho.voador_x).toBe(2);
    expect(escalaVoador({ voadores2x: true })).toBe(2);
    expect(escalaVoador({ voadores2x: false })).toBe(1);
    const cena = new THREE.Scene();
    const v = criarCenarioVivoView(cena, 1);
    const m = mundo();
    v.sim.chamar(0, 0, m, false);
    const asas = cena.getObjectByName('cenario-asas') as THREE.InstancedMesh;
    const larguras = (): number[] => {
      const mt = new THREE.Matrix4(), e = new THREE.Vector3();
      const ls: number[] = [];
      for (let i = 0; i < asas.count; i++) {
        asas.getMatrixAt(i, mt);
        ls.push(e.setFromMatrixColumn(mt, 0).length());
      }
      return ls.sort((a, b) => a - b);
    };
    v.quadro(0.016, jog(), dia(0), m, []);
    const dobro = larguras();
    expect(dobro.length).toBeGreaterThan(0);
    expect((v.estado().desenho as Record<string, unknown>).voador_x).toBe(2);
    ESTILO_CENARIO.voadores2x = false;
    v.quadro(0, jog(), dia(0), m, []);
    const real = larguras();
    ESTILO_CENARIO.voadores2x = true;
    expect(real).toHaveLength(dobro.length);
    for (let i = 0; i < real.length; i++) expect(dobro[i] / real[i]).toBeCloseTo(2, 5);
    // A borboleta real tem asa de 9 cm de largura; no 2×, 18 cm.
    expect(Math.max(...real)).toBeCloseTo(0.09, 5);
  });

  it('o vagalume é um disco de borda suave (textura 16×16), de tamanho fixo na tela; o botão volta ao quadrado', () => {
    const n = DEFS_CENA.desenho.vagalume_textura_px;
    expect(n).toBe(16);
    const px = pixelsDiscoSuave(n);
    const alfa = (x: number, y: number): number => px[(y * n + x) * 4 + 3];
    expect(alfa(8, 8)).toBe(255);
    expect(alfa(0, 0)).toBe(0);
    expect(alfa(0, 8)).toBeLessThan(40);
    // Simétrico e caindo do meio à borda.
    expect(alfa(3, 8)).toBe(alfa(12, 8));
    for (let x = 8; x < 15; x++) expect(alfa(x + 1, 8)).toBeLessThanOrEqual(alfa(x, 8));
    const cena = new THREE.Scene();
    const v = criarCenarioVivoView(cena, 1);
    const m = mundo();
    v.sim.chamar(0, 0, m, true);
    v.quadro(0.016, jog(), noite(0), m, []);
    const mat = (cena.getObjectByName('cenario-vagalumes') as THREE.Points).material as THREE.PointsMaterial;
    expect(mat.map).toBeInstanceOf(THREE.DataTexture);
    expect((mat.map!.image as { width: number }).width).toBe(16);
    expect(mat.sizeAttenuation).toBe(false);
    expect(mat.blending).toBe(THREE.AdditiveBlending);
    expect(mat.size).toBe(DEFS_CENA.desenho.vagalume_redondo_px);
    expect((v.estado().desenho as Record<string, unknown>).vagalume).toBe('redondo');
    ESTILO_CENARIO.vagalumeRedondo = false;
    v.quadro(0.016, jog(), noite(0), m, []);
    expect(mat.map).toBeNull();
    expect(mat.size).toBe(DEFS_CENA.desenho.vagalume_px);
    ESTILO_CENARIO.vagalumeRedondo = true;
    v.quadro(0.016, jog(), noite(0), m, []);
    expect(mat.map).not.toBeNull();
  });
});
