import { describe, expect, it } from 'vitest';
import {
  CARTAO_JUNCO,
  JUNCO_ENTERRA,
  JUNCO_MOLHOS,
  JUNCO_PENDE,
  PASSO_BEIRA,
  cartoesDaBeira,
  codificaPar,
  planoDoPar,
  quadrosDoJunco,
  type CartaoBeira,
  type PlantaBeira,
} from '../src/sim/mapa/beira_plantas';
import { plantasDaBeiraDoRelevo } from '../src/sim/mapa/plantas_beira';
import { juncoNoChao } from '../src/sim/grama_lote';
import { texturaBeira } from '../src/grama_textura';

/**
 * Lote L7 — revisão do junco depois do L3: B12 (pende parelho), B13
 * (densidade de hastes do L2), B14 (pé enterrado seguindo o chão) e B15
 * (molho orgânico de 3–4 planos, sobreposição permitida). A regra é
 * conferida em várias sementes e janelas, sem coordenada fixa.
 */
const SEMENTES = [42, 7, 1234];
const JANELAS: [number, number][] = [[131, 190], [184, 122], [160, 146]];
const RAIO = 30;
/**
 * B13: hastes por u² no juncal no lote L2 (commit 5548067), medido com esta
 * mesma conta nas mesmas sementes e janelas: 14 hastes por quadrado × ~10
 * quadrados por ponto de 0,7 × 0,7 u = 285 na água e 286 na terra. O L3
 * deixou 143 (7 hastes por quadrado).
 */
const HASTES_POR_U2_L2 = 285;
/**
 * B23 (lote L12): a do L7 (14 hastes coladas × ~10,4 planos por ponto), a
 * mesma conta: 297 na água. Com 8 hastes espaçadas e 5 molhos por touceira
 * ela fica perto disso (±10%) e não abaixo da do L2 menos 5%.
 */
const HASTES_POR_U2_L7 = 297;

const juncos: PlantaBeira[] = [];
for (const s of SEMENTES) {
  for (const [cx, cz] of JANELAS) {
    for (const p of plantasDaBeiraDoRelevo(cx - RAIO, cz - RAIO, cx + RAIO, cz + RAIO, s)) if (p.tipo === 'junco') juncos.push(p);
  }
}
/** Os molhos de um ponto: as instâncias vêm duas a duas (um molho de 3–4 planos). */
function molhosDe(p: PlantaBeira): CartaoBeira[][] {
  const cs = cartoesDaBeira([p]).filter((c) => c.tipo === CARTAO_JUNCO);
  const out: CartaoBeira[][] = [];
  for (let i = 0; i < cs.length; i += 2) out.push(cs.slice(i, i + 2));
  return out;
}
/** Eixo (mod π) de um segmento de base. */
const eixo = ([a, b]: [number, number][]): number => {
  const t = Math.atan2(b[1] - a[1], b[0] - a[0]);
  return ((t % Math.PI) + Math.PI) % Math.PI;
};
const difEixo = (a: number, b: number): number => {
  const d = Math.abs(a - b) % Math.PI;
  return Math.min(d, Math.PI - d);
};
function cruza(p: [number, number][], q: [number, number][]): boolean {
  const [a, b] = p, [c, d] = q;
  const rx = b[0] - a[0], rz = b[1] - a[1], sx = d[0] - c[0], sz = d[1] - c[1];
  const den = rx * sz - rz * sx;
  if (Math.abs(den) < 1e-12) return false;
  const t = ((c[0] - a[0]) * sz - (c[1] - a[1]) * sx) / den;
  const u = ((c[0] - a[0]) * rz - (c[1] - a[1]) * rx) / den;
  return t >= 0 && t <= 1 && u >= 0 && u <= 1;
}

describe('L7 — o junco depois do L3', () => {
  it('B13/B23: a densidade de hastes por área fica perto da do L7 (e da do L2), na água e na borda', () => {
    const hastes = texturaBeira().hastesJunco;
    const area = PASSO_BEIRA * PASSO_BEIRA;
    for (const naAgua of [true, false]) {
      const lista = juncos.filter((p) => p.naAgua === naAgua);
      expect(lista.length).toBeGreaterThan(100);
      let planos = 0;
      for (const p of lista) for (const c of cartoesDaBeira([p])) planos += quadrosDoJunco(c).length;
      const densidade = (planos * hastes) / (lista.length * area);
      process.stdout.write(`L7 B13 (${naAgua ? 'água' : 'borda'}): ${hastes} hastes/plano, ${(planos / lista.length).toFixed(2)} planos/ponto, ${densidade.toFixed(0)} hastes/u² (L2: ${HASTES_POR_U2_L2}, L7: ${HASTES_POR_U2_L7})\n`);
      expect(densidade).toBeGreaterThanOrEqual(HASTES_POR_U2_L2 * 0.95);
      expect(densidade).toBeGreaterThan(HASTES_POR_U2_L7 * 0.9);
      expect(densidade).toBeLessThan(HASTES_POR_U2_L7 * 1.1);
    }
  });

  it('B15: cada molho tem 3 ou 4 planos de eixos variados, alturas diferentes e pode se sobrepor', () => {
    let molhos = 0, abertos = 0, alturas = 0, sobrepostos = 0;
    const tamanhos = new Set<number>();
    for (const p of juncos) {
      const ms = molhosDe(p);
      expect(ms.length).toBe(JUNCO_MOLHOS);
      for (const m of ms) {
        molhos++;
        const segs = m.flatMap((c) => quadrosDoJunco(c));
        expect(segs.length).toBeGreaterThanOrEqual(3);
        expect(segs.length).toBeLessThanOrEqual(4);
        tamanhos.add(segs.length);
        // Eixos: o par mais afastado do molho abre ≥ 40° (nunca dois planos no mesmo eixo só).
        const ex = segs.map(eixo);
        let maior = 0;
        for (let a = 0; a < ex.length; a++) for (let b = a + 1; b < ex.length; b++) maior = Math.max(maior, difEixo(ex[a], ex[b]));
        if (maior > (40 * Math.PI) / 180) abertos++;
        // Alturas: o primeiro plano de cada instância à vista, o segundo pela altura relativa.
        const hs = m.flatMap((c) => {
          const q = planoDoPar(c.par!);
          return q.alt > 0 ? [c.altura, q.alt * (c.altura + JUNCO_ENTERRA) - JUNCO_ENTERRA] : [c.altura];
        });
        if (Math.max(...hs) / Math.min(...hs) > 1.08) alturas++;
        let x = false;
        for (let a = 0; a < segs.length && !x; a++) for (let b = a + 1; b < segs.length && !x; b++) x = cruza(segs[a], segs[b]);
        if (x) sobrepostos++;
      }
    }
    process.stdout.write(`L7 B15: ${molhos} molhos; eixos abertos ${(100 * abertos / molhos).toFixed(0)}%, alturas variadas ${(100 * alturas / molhos).toFixed(0)}%, com planos cruzados ${(100 * sobrepostos / molhos).toFixed(0)}%\n`);
    expect([...tamanhos].sort()).toEqual([3, 4]);
    expect(abertos / molhos).toBeGreaterThan(0.95);
    expect(alturas / molhos).toBeGreaterThan(0.8);
    // Sobreposição permitida (o L3 proibia): os planos de um molho se cruzam, como os painéis da moita da R6b.
    expect(sobrepostos / molhos).toBeGreaterThan(0.15);
  });

  it('B12: o molho inteiro pende para o mesmo lado, e os vizinhos quase igual', () => {
    const centros: { x: number; z: number; rumo: number; ang: number }[] = [];
    for (const p of juncos) {
      for (const m of molhosDe(p)) {
        const [px, pz] = m[0].pende!;
        for (const c of m) expect(c.pende).toEqual(m[0].pende);
        const s = Math.hypot(px, pz);
        expect(s).toBeGreaterThanOrEqual(Math.sin(JUNCO_PENDE[0]) - 1e-9);
        expect(s).toBeLessThanOrEqual(Math.sin(JUNCO_PENDE[1]) + 1e-9);
        centros.push({ x: m[0].x, z: m[0].z, rumo: Math.atan2(pz, px), ang: Math.asin(s) });
      }
    }
    // Vizinhos a menos de 1,5 u: a diferença de rumo fica pequena (P90 < 25°).
    const ordem = [...centros].sort((a, b) => a.x - b.x);
    const difs: number[] = [];
    for (let i = 0; i < ordem.length; i++) {
      for (let j = i + 1; j < ordem.length && ordem[j].x - ordem[i].x < 1.5; j++) {
        if (Math.hypot(ordem[j].x - ordem[i].x, ordem[j].z - ordem[i].z) >= 1.5) continue;
        const d = Math.abs(ordem[i].rumo - ordem[j].rumo) % (2 * Math.PI);
        difs.push(Math.min(d, 2 * Math.PI - d));
      }
    }
    difs.sort((a, b) => a - b);
    const p90 = (difs[Math.floor(difs.length * 0.9)] * 180) / Math.PI;
    // Regiões diferentes têm rumos diferentes: o rumo de todos cobre ≥ 3 de 6 setores.
    const setores = new Set(centros.map((c) => Math.floor(((c.rumo + 2 * Math.PI) % (2 * Math.PI)) / (Math.PI / 3))));
    process.stdout.write(`L7 B12: ${difs.length} pares vizinhos, rumo P90 ${p90.toFixed(1)}°, ${setores.size} setores de rumo\n`);
    expect(difs.length).toBeGreaterThan(1000);
    expect(p90).toBeLessThan(25);
    expect(setores.size).toBeGreaterThanOrEqual(3);
  });

  it('B14: o pé dos planos fica enterrado em todo o comprimento, seguindo um chão curvo', () => {
    // Chão de teste com encosta e curvatura (não um lugar do mapa: a regra vale em qualquer chão).
    const chao = (x: number, z: number): number => 0.25 * Math.sin(1.7 * x) + 0.2 * Math.cos(2.3 * z) + 0.1 * x;
    const cartoes = juncos.flatMap((p) => cartoesDaBeira([p])).filter((c) => c.tipo === CARTAO_JUNCO).slice(0, 3000);
    const m = new Float32Array(16 * cartoes.length);
    let pior = Infinity, fundo = 0;
    cartoes.forEach((c, i) => {
      juncoNoChao(m, i, c, chao);
      const o = i * 16;
      const mundo = (lx: number, lz: number): [number, number, number] => [
        m[o] * lx + m[o + 8] * lz + m[o + 12],
        m[o + 1] * lx + m[o + 9] * lz + m[o + 13],
        m[o + 2] * lx + m[o + 10] * lz + m[o + 14],
      ];
      const q = planoDoPar(c.par!);
      const bases: ((s: number) => [number, number, number])[] = [(s) => mundo(s, 0)];
      if (q.alt > 0) bases.push((s) => mundo(q.lx + s * Math.cos(q.ang), q.lz + s * Math.sin(q.ang)));
      for (const base of bases) {
        for (let k = 0; k <= 10; k++) {
          const [x, y, z] = base(k / 10 - 0.5);
          const abaixo = chao(x, z) - y;
          pior = Math.min(pior, abaixo);
          fundo = Math.max(fundo, abaixo);
        }
      }
      // O eixo y pende (não tomba de lado): o topo sai pelo `pende`.
      const sY = c.altura + JUNCO_ENTERRA;
      expect(m[o + 4] / sY).toBeCloseTo(c.pende![0], 5);
      expect(m[o + 6] / sY).toBeCloseTo(c.pende![1], 5);
    });
    process.stdout.write(`L7 B14: ${cartoes.length} instâncias; pé enterrado de ${pior.toFixed(3)} a ${fundo.toFixed(3)} u\n`);
    // Enterrado em todo ponto da base (a curvatura entre as amostras come pouco),
    // e não afundado demais (a parte à vista não encolhe).
    expect(pior).toBeGreaterThan(JUNCO_ENTERRA * 0.5);
    expect(fundo).toBeLessThan(JUNCO_ENTERRA + 0.2);
  });

  it('o segundo plano da instância: o código cabe exato em float32 e volta igual', () => {
    for (let i = 0; i < 500; i++) {
      const p = { lx: Math.sin(i) * 1.1, lz: Math.cos(i * 1.3) * 1.1, ang: (i * 0.37) % (2 * Math.PI), alt: 0.6 + 0.8 * ((i * 0.13) % 1) };
      const k = codificaPar(p);
      expect(Math.fround(k)).toBe(k);
      expect(k).toBeLessThan(2 ** 24);
      const q = planoDoPar(k);
      expect(Math.abs(q.lx - p.lx)).toBeLessThan(0.05);
      expect(Math.abs(q.lz - p.lz)).toBeLessThan(0.05);
      const d = Math.abs(q.ang - p.ang) % (2 * Math.PI);
      expect(Math.min(d, 2 * Math.PI - d)).toBeLessThan(0.06);
      expect(Math.abs(q.alt - p.alt)).toBeLessThan(0.02);
    }
    expect(planoDoPar(codificaPar(null)).alt).toBe(0);
  });
});
