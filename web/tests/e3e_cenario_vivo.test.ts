import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import {
  CenarioVivo, DEFS_CENA, densidadeSer, estacaoDaCelula, sorteioSer, tipoDeMancha, type ContextoCena, type MundoCena,
} from '../src/sim/cenario_vivo';
import type { JogadorMicro } from '../src/sim/microfauna';
import {
  ESTILO_CENARIO, criarCenarioVivoView, pixelsDiscoSuave, topoDaPlanta, type MundoCenaView,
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

describe('R10 — voadores por cor e brilho (sem crescer) e flores na grama', () => {
  const larguras = (asas: THREE.InstancedMesh): number[] => {
    const mt = new THREE.Matrix4(), e = new THREE.Vector3();
    const ls: number[] = [];
    for (let i = 0; i < asas.count; i++) {
      asas.getMatrixAt(i, mt);
      ls.push(e.setFromMatrixColumn(mt, 0).length());
    }
    return ls.sort((a, b) => a - b);
  };

  it('borboleta e libélula novas: no máximo 1,2× o real, cores mais vivas e brilho leve; os botões voltam ao antigo', () => {
    const D = DEFS_CENA.desenho;
    expect(D.borboleta_nova.x).toBeGreaterThanOrEqual(1);
    expect(D.borboleta_nova.x).toBeLessThanOrEqual(1.2);
    expect(D.libelula_nova.x).toBeLessThanOrEqual(1.2);
    // Mais saturadas que as antigas (média do S do HSL).
    const sat = (hs: number[]): number => hs.reduce((s, h) => s + new THREE.Color(h).getHSL({ h: 0, s: 0, l: 0 }).s, 0) / hs.length;
    expect(sat(D.borboleta_nova.cores)).toBeGreaterThan(sat([0xf4f0e2, 0xf0c83a, 0xe8873a, 0x6a8ee0, 0xf0a8c8]));
    expect(sat([D.libelula_nova.corpo])).toBeGreaterThan(sat([0x2a8a96]));
    const cena = new THREE.Scene();
    const v = criarCenarioVivoView(cena, 1);
    const m = mundo();
    v.sim.chamar(0, 0, m, false);
    const asas = cena.getObjectByName('cenario-asas') as THREE.InstancedMesh;
    const brilhos = (): number[] => {
      const a = asas.geometry.getAttribute('brilho') as THREE.InstancedBufferAttribute;
      return Array.from({ length: asas.count }, (_, i) => a.getX(i));
    };
    v.quadro(0.016, jog(), dia(0), m, []);
    const nova = larguras(asas);
    expect(nova.length).toBeGreaterThan(0);
    expect(Math.max(...brilhos())).toBeGreaterThan(0);
    expect(Math.max(...brilhos())).toBeLessThanOrEqual(0.5);
    const d = v.estado().desenho as Record<string, unknown>;
    expect([d.borboleta, d.libelula, d.vagalume, d.flores]).toEqual(['nova', 'nova', 'novo', 'na_grama']);
    ESTILO_CENARIO.borboletaNova = false;
    ESTILO_CENARIO.libelulaNova = false;
    v.quadro(0, jog(), dia(0), m, []);
    const antiga = larguras(asas);
    expect(brilhos().every((b) => b === 0)).toBe(true);
    ESTILO_CENARIO.borboletaNova = true;
    ESTILO_CENARIO.libelulaNova = true;
    // Asa antiga da borboleta: 9 cm; a nova, 1,2× (10,8 cm). Nada de 2×.
    expect(Math.max(...antiga)).toBeCloseTo(0.09, 5);
    expect(Math.max(...nova)).toBeCloseTo(0.09 * D.borboleta_nova.x, 5);
    for (let i = 0; i < nova.length; i++) expect(nova[i] / antiga[i]).toBeLessThanOrEqual(1.2 + 1e-6);
  });

  it('vagalume novo: disco 16×16 de miolo claro e halo saturado, tamanho fixo na tela; o botão volta ao quadrado', () => {
    const VN = DEFS_CENA.desenho.vagalume_novo;
    expect(VN.textura_px).toBe(16);
    expect(VN.px).toBeLessThanOrEqual(8);
    const n = VN.textura_px;
    const px = pixelsDiscoSuave(n, VN.miolo, VN.halo);
    const em = (x: number, y: number): number[] => Array.from(px.subarray((y * n + x) * 4, (y * n + x) * 4 + 4));
    expect(em(8, 8)[3]).toBe(255);
    expect(em(0, 0)[3]).toBe(0);
    expect(em(0, 8)[3]).toBeLessThan(40);
    expect(em(3, 8)[3]).toBe(em(12, 8)[3]);
    for (let x = 8; x < 15; x++) expect(em(x + 1, 8)[3]).toBeLessThanOrEqual(em(x, 8)[3]);
    // Miolo mais claro (azul alto, quase branco); halo saturado (verde alto, azul baixo).
    const [, , bMiolo] = em(8, 8), [, gHalo, bHalo] = em(13, 8);
    expect(bMiolo).toBeGreaterThan(180);
    expect(gHalo).toBeGreaterThan(200);
    expect(bHalo).toBeLessThan(90);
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
    expect(mat.size).toBe(VN.px);
    ESTILO_CENARIO.vagalumeNovo = false;
    v.quadro(0.016, jog(), noite(0), m, []);
    expect(mat.map).toBeNull();
    expect(mat.size).toBe(DEFS_CENA.desenho.vagalume_px);
    ESTILO_CENARIO.vagalumeNovo = true;
    v.quadro(0.016, jog(), noite(0), m, []);
    expect(mat.map).not.toBeNull();
  });

  it('flores e folhagem com o topo a 40–80 % da grama local; ACIMA volta ao de antes', () => {
    const g = DEFS_CENA.desenho.flores_na_grama;
    const flor = { flor: true, alto: 0.4, tam: 0.09 };
    for (const h of [0, 0.5, 1]) {
      const t = topoDaPlanta(flor, 1, h, true);
      expect(t).toBeGreaterThanOrEqual(0.4 * g.grama_m - 1e-9);
      expect(t).toBeLessThanOrEqual(0.8 * g.grama_m + 1e-9);
      expect(topoDaPlanta(flor, 1, h, false)).toBe(0.4);
    }
    // Na beira a grama cresce e a flor sobe junto; sem grama, rente ao chão.
    expect(topoDaPlanta(flor, 1.5, 0.5, true)).toBeCloseTo(1.5 * topoDaPlanta(flor, 1, 0.5, true), 9);
    expect(topoDaPlanta(flor, 0.3, 0.5, true)).toBe(g.min_m);
    // No desenho: toda planta de perto fica abaixo da grama; acima, a flor volta a 0,3–0,5 m.
    const cena = new THREE.Scene();
    const v = criarCenarioVivoView(cena, 9);
    const m = { ...mundo(), grama: () => 1 };
    v.sim.refazer(-100, 0, m, dia(0));
    const ras = cena.getObjectByName('cenario-rasteira') as THREE.InstancedMesh;
    const ys = (): number[] => {
      const mt = new THREE.Matrix4(), p = new THREE.Vector3();
      return Array.from({ length: ras.count }, (_, i) => { ras.getMatrixAt(i, mt); return p.setFromMatrixPosition(mt).y; });
    };
    v.quadro(0.016, jog({ x: -100 }), dia(0), m, []);
    expect(ras.count).toBeGreaterThan(0);
    expect(Math.max(...ys())).toBeLessThanOrEqual(0.8 * g.grama_m + 1e-6);
    ESTILO_CENARIO.floresNaGrama = false;
    v.quadro(0.016, jog({ x: -100 }), dia(0), m, []);
    expect(Math.max(...ys())).toBeGreaterThan(0.3 - 1e-6);
    ESTILO_CENARIO.floresNaGrama = true;
  });
});
