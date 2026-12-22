import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { chunksDaJanela, prepararJanela } from '../src/sim/mapa/preparo';
import { resumoDaFlora } from '../src/sim/flora_plano';
import { comRaizes, type FloraAsset } from '../src/flora_detalhada';
import { PREFIXO_COPA_CAIDA, TOPO_DO_CAPIM } from '../src/sim/caidos_malha';
import { COPA_DEITADA, deitarCopa, lerNomeDaCopaCaida, nomeDaCopaCaida, rarearCopa } from '../src/sim/copa_deitada';
import type { MalhaT3 } from '../src/copa_t3_view';

/**
 * B49b (teste guiado do B49, operador, 2026-12-17): "as folhas não são a mesma
 * folhagem da mata, devem ser o mesmo estilo". A copa deitada da caída
 * recente é a copa em pé da espécie (atlas, cor, billboard), só deitada e
 * assentada acima do capim.
 */
const T3 = (JSON.parse(readFileSync('public/data/flora_t3.json', 'utf8')) as { meshes: Record<string, MalhaT3> }).meshes;
const base = JSON.parse(readFileSync('public/data/flora.json', 'utf8')) as FloraAsset;
const f1 = JSON.parse(readFileSync('public/data/flora_f1.json', 'utf8')) as FloraAsset;
const ASSET = comRaizes({ meshes: { ...base.meshes, ...f1.meshes } });
const RESUMO = resumoDaFlora(ASSET as never);

describe('B49b — o nome da copa deitada', () => {
  it('leva a forma (a malha do R6) e a copa da espécie', () => {
    const n = nomeDaCopaCaida('folhosa', 'Folhas_Carvalho_0');
    expect(lerNomeDaCopaCaida(n)).toEqual({ base: `${PREFIXO_COPA_CAIDA}_folhosa`, copa: 'Folhas_Carvalho_0' });
    expect(lerNomeDaCopaCaida(nomeDaCopaCaida('salgueiro'))).toEqual({ base: `${PREFIXO_COPA_CAIDA}_salgueiro`, copa: null });
  });
});

describe('B49b — a copa em pé deitada (folhosa, salgueiro, conífera)', () => {
  it.each(['Folhas_Carvalho_0', 'Folhas_Mata_0', 'Folhas_Tilia_0', 'Folhas_Salgueiro_0', 'Folhas_Conifera_0'])('%s: a mesma folhagem, deitada acima do capim', (nome) => {
    const em = T3[nome];
    const d = deitarCopa(em);
    // A mesma folhagem: atlas, billboard, sorteio da queda e cor dos cartões que ficam; o pêndulo sai.
    const r = rarearCopa(em);
    expect(d.uv).toEqual(r.uv);
    expect(d.b).toEqual(r.b);
    expect(d.c).toEqual(r.c);
    expect('p' in d).toBe(false);
    expect(d.tri).toBe(r.c.length / 3);
    // B49c/RT2: a fração `folhas` da copa em pé (o sorteio por cartão varia ±0,08), cartões inteiros (o sorteio igual nos 3 vértices).
    expect(d.tri / (em.c.length / 3)).toBeGreaterThan(COPA_DEITADA.folhas - 0.08);
    expect(d.tri / (em.c.length / 3)).toBeLessThan(COPA_DEITADA.folhas + 0.06);
    for (let t = 0; t < d.tri; t++) {
      expect(d.b![t * 12 + 3]).toBeLessThan(COPA_DEITADA.folhas);
      expect(d.b![t * 12 + 7]).toBe(d.b![t * 12 + 3]);
    }
    // Deitada: baixa e comprida; o miolo acima do topo do capim.
    let maxY = -Infinity, minY = Infinity, maxX = 0, maxZ = 0, acima = 0;
    const nv = d.c.length;
    for (let i = 0; i < nv; i++) {
      const [x, y, z] = [d.v[i * 3], d.v[i * 3 + 1], d.v[i * 3 + 2]];
      maxY = Math.max(maxY, y);
      minY = Math.min(minY, y);
      maxX = Math.max(maxX, Math.abs(x));
      maxZ = Math.max(maxZ, Math.abs(z));
      if (y >= TOPO_DO_CAPIM) acima++;
      const nl = Math.hypot(d.n[i * 3], d.n[i * 3 + 1], d.n[i * 3 + 2]);
      expect(nl).toBeCloseTo(1, 3);
    }
    expect(maxY).toBeLessThanOrEqual(COPA_DEITADA.topo + 1e-6);
    expect(minY).toBeGreaterThanOrEqual(nome.includes('Salgueiro') ? COPA_DEITADA.chao - 1e-6 : COPA_DEITADA.base - 1e-6);
    expect(acima / nv).toBeGreaterThan(nome.includes('Salgueiro') ? 0.25 : 0.75);
    expect(maxX).toBeGreaterThan(1.2);
    expect(maxX).toBeLessThan(5);
    expect(maxZ).toBeLessThan(3.5);
  });

  it('salgueiro: as cortinas pendem até o chão e escorrem em leque', () => {
    const em = T3.Folhas_Salgueiro_0;
    const d = deitarCopa(em);
    let noChao = 0;
    for (let i = 0; i < em.c.length; i++) if (em.p![i * 3] > 0 && d.v[i * 3 + 1] <= COPA_DEITADA.chao + 1e-6) noChao++;
    expect(noChao).toBeGreaterThan(500);
  });

  it('o sentido dos triângulos não muda (rotação, não espelho)', () => {
    // B49c: compara com os cartões que ficam (a mesma ordem).
    const em = rarearCopa(T3.Folhas_Carvalho_0);
    const d = deitarCopa(T3.Folhas_Carvalho_0);
    const face = (v: number[], t: number): number[] => {
      const a = [0, 1, 2].map((k) => v.slice((t * 3 + k) * 3, (t * 3 + k) * 3 + 3));
      const e1 = [0, 1, 2].map((q) => a[1][q] - a[0][q]), e2 = [0, 1, 2].map((q) => a[2][q] - a[0][q]);
      return [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
    };
    let total = 0;
    for (let t = 0; t < em.c.length / 3; t++) {
      const f = face(em.v, t);
      if (Math.hypot(f[0], f[1], f[2]) < 1e-6) continue;
      total++;
      // Em pé → deitada é (y, −x, z) e escala positiva: a face girada aponta para o mesmo lado da nova.
      const g = face(d.v, t);
      expect(f[1] * g[0] - f[0] * g[1] + f[2] * g[2]).toBeGreaterThan(0);
    }
    expect(total).toBeGreaterThan(400);
  });
});

describe('B49b — o plano: a copa deitada é a da árvore que caiu', () => {
  it('cada copa deitada nas janelas leva uma copa Folhas_* da espécie, e a forma bate com ela', () => {
    let n = 0;
    for (const [s, x, z] of [[42, 96, 144], [7, 48, 48], [1234, -64, 32]] as const) {
      for (const f of prepararJanela(x, z, s, chunksDaJanela(x, z), [], RESUMO, { semGrama: true }).floras!) {
        for (const g of f.flora.grupos) {
          if (g.tipo !== 'copa_caida') continue;
          n++;
          const { base: forma, copa } = lerNomeDaCopaCaida(g.malha);
          expect(copa).toMatch(/^Folhas_/);
          expect(ASSET.meshes[copa!]).toBeDefined();
          if (forma.endsWith('_salgueiro')) expect(copa).toMatch(/^Folhas_Salgueiro_/);
          if (forma.endsWith('_conifera')) expect(copa).toMatch(/^Folhas_Conifera_/);
          if (forma.endsWith('_folhosa')) expect(copa).not.toMatch(/^Folhas_(Salgueiro|Conifera)_/);
        }
      }
    }
    expect(n).toBeGreaterThan(0);
  });
});

describe('RT2 — copa caída mais rala (TG2: "ainda densa a ~70 %")', () => {
  it('~50 % das folhas da árvore em pé, e a de 70 % fica para comparar (as que ficam nos 50 % estão nos 70 %)', () => {
    expect(COPA_DEITADA.folhas).toBe(0.5);
    expect(COPA_DEITADA.folhasAntes).toBe(0.7);
    for (const nome of ['Folhas_Carvalho_0', 'Folhas_Mata_0', 'Folhas_Salgueiro_0', 'Folhas_Conifera_0']) {
      const em = T3[nome];
      const rala = deitarCopa(em), antes = deitarCopa(em, COPA_DEITADA.folhasAntes);
      const total = em.c.length / 3;
      expect(rala.tri / total, nome).toBeGreaterThan(0.42);
      expect(rala.tri / total, nome).toBeLessThan(0.58);
      expect(antes.tri / total, nome).toBeGreaterThan(0.62);
      expect(rala.tri / antes.tri, nome).toBeLessThan(0.78);
      // Sorteio uniforme pelo mesmo `b.w`: a rala é um pedaço da de antes (a silhueta não muda).
      const ws = new Set<number>();
      for (let t = 0; t < antes.tri; t++) ws.add(antes.b![t * 12 + 3]);
      for (let t = 0; t < rala.tri; t++) expect(ws.has(rala.b![t * 12 + 3])).toBe(true);
    }
  });
});
