/**
 * MA3: as plantas da montanha rareiam com a altura, a árvore do alto é baixa e
 * torta, e a urze cobre a faixa do meio sem esconder nem barrar.
 */
import { afterEach, describe, expect, it } from 'vitest';
import { MONTANHA, LINHA_ARVORE_MONTANHA, primeiraMontanha, somaDaMontanha } from '../src/sim/mapa/montanha';
import { alturaJogoEm } from '../src/sim/mapa/altura_jogo';
import { gerarJanela } from '../src/sim/mapa/janela';
import { gerarVegetacao } from '../src/sim/mapa/vegetacao';
import { biomaDaArvore, biomaDaMoita, chanceDeArvore, folhaLargaNoAlto, moitaNoAlto, porteNoAlto, tortaPeloVento } from '../src/sim/mapa/flora_montanha';
import { planejarFlora, resumoDaFlora } from '../src/sim/flora_plano';
import { URZE, malhaUrze, malhasDeUrze, urzeDaCelula } from '../src/sim/urze';
import { DENSIDADE_ARVORES_JOGO } from '../src/sim/mapa/preparo';
import { plantasDeAbrigo } from '../src/sim/mapa/mancha_contato';
import { colisoresDaFlora } from '../src/sim/contato';
import { floraDoJogo } from './apoio/flora';

const SEMENTES = [42, 20261130, 12, 1, 2, 99, 3, 7, 11, 1234];

afterEach(() => { MONTANHA.ligada = false; URZE.fora = false; });

/** Pontos da montanha, de 3 em 3 u, com a altura do maciço. */
function pontos(s: number, ver: (x: number, z: number, h: number) => void): void {
  const m = primeiraMontanha(s);
  for (let z = Math.floor(m.z) - 300; z < m.z + 300; z += 3) for (let x = Math.floor(m.x) - 300; x < m.x + 300; x += 3) {
    if (Math.hypot(x - m.x, z - m.z) < 300) ver(x, z, somaDaMontanha(x, z, s));
  }
}

describe('MA3: os andares da montanha', () => {
  it.each(SEMENTES)('semente %i: a chance de árvore cai com a altura e acaba na linha; a urze fica no meio', (s) => {
    MONTANHA.ligada = true;
    // Faixas: pé, encosta, meio e alto.
    const F = [10, 24, 45, 66, 200], arvore = [0, 0, 0, 0], urze = [0, 0, 0, 0], n = [0, 0, 0, 0];
    pontos(s, (x, z, h) => {
      if (h < 3) return;
      const f = F.findIndex((q) => h < q);
      if (f < 1) return;
      n[f - 1]++;
      arvore[f - 1] += chanceDeArvore(0.035, x, z, s);
      if (urzeDaCelula(x, z, 'planicie', s)) urze[f - 1]++;
    });
    const a = arvore.map((v, i) => v / n[i]), u = urze.map((v, i) => v / n[i]);
    expect(a[1]).toBeGreaterThan(a[2] * 1.5);
    expect(a[2]).toBeGreaterThan(0);
    expect(a[3]).toBe(0);
    expect(u[1] + u[2]).toBeGreaterThan(0.1);
    expect(u[2]).toBeGreaterThan(u[0]);
    expect(u[2]).toBeGreaterThan(u[3]);
    expect(u[2]).toBeLessThan(0.5);
  });

  it('a árvore e a moita encolhem, a folha larga some e a árvore pende toda para o mesmo lado', () => {
    MONTANHA.ligada = true;
    const m = primeiraMontanha(42);
    expect(porteNoAlto(m.x, m.z, 42)).toBeLessThan(0.45);
    expect(moitaNoAlto(m.x, m.z, 42)).toBeLessThan(0.6);
    expect(folhaLargaNoAlto(m.x, m.z, 42)).toBe(0);
    expect(biomaDaMoita('planicie', m.x, m.z, 42)).toBe('montanha');
    let sx = 0, sz = 0, tortas = 0, retas = 0;
    pontos(42, (x, z, h) => {
      const t = tortaPeloVento(x, z, 42);
      if (h < 18) { if (t) retas++; } else if (h > 50 && t) {
        sx += t.dx; sz += t.dz; tortas++;
        expect(t.angulo).toBeGreaterThan(0.1);
        expect(t.angulo).toBeLessThanOrEqual(0.5);
      }
    });
    expect(retas).toBe(0);
    expect(tortas).toBeGreaterThan(100);
    expect(Math.hypot(sx, sz) / tortas).toBeGreaterThan(0.8);
  });

  it('desligada, nada muda: a mesma chance, o mesmo tamanho, árvore reta e nenhuma urze', () => {
    const m = primeiraMontanha(42);
    expect(chanceDeArvore(0.035, m.x, m.z, 42)).toBe(0.035);
    expect([porteNoAlto(m.x, m.z, 42), moitaNoAlto(m.x, m.z, 42), folhaLargaNoAlto(m.x, m.z, 42)]).toEqual([1, 1, 1]);
    expect(tortaPeloVento(m.x, m.z, 42)).toBeNull();
    expect(biomaDaMoita('planicie', m.x, m.z, 42)).toBe('planicie');
    for (let i = 0; i < 2000; i++) expect(urzeDaCelula(i % 50, Math.floor(i / 50), 'montanha', 42)).toBeNull();
  });

  it('o bioma das plantas vira o da serra só do meio da encosta para cima', () => {
    MONTANHA.ligada = true;
    const m = primeiraMontanha(42);
    let baixo = 0, alto = 0;
    for (let q = 0; q < 330; q += 3) for (const e of [1, -1]) {
      const x = m.x + e * q, h = somaDaMontanha(x, m.z, 42);
      if (h < 15) { baixo++; expect([biomaDaArvore('floresta', x, m.z, 42), biomaDaMoita('floresta', x, m.z, 42)]).toEqual(['floresta', 'floresta']); }
      if (h > 40) { alto++; expect([biomaDaArvore('floresta', x, m.z, 42), biomaDaMoita('floresta', x, m.z, 42)]).toEqual(['montanha', 'montanha']); }
    }
    expect(Math.min(baixo, alto)).toBeGreaterThan(5);
  });

  it('a touceira de urze é redonda e coberta de flor roxa', () => {
    const { v, c } = malhaUrze(0), raio = Math.max(...v.filter((_, i) => i % 3 !== 1).map(Math.abs));
    expect(raio).toBeLessThan(1);
    const roxas = c.filter((h) => { const [r, g, b] = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)); return b > r && r > g + 30; });
    expect(roxas.length / c.length).toBeGreaterThan(0.3);
  });

  it('com a opção da urze, ela nasce na serra de fora da montanha', () => {
    URZE.fora = true;
    let n = 0;
    for (let i = 0; i < 10_000; i++) if (urzeDaCelula(i % 100, Math.floor(i / 100), 'montanha', 42)) n++;
    expect(n).toBeGreaterThan(500);
    expect(n).toBeLessThan(5000);
    expect(urzeDaCelula(3, 3, 'floresta', 42)).toBeNull();
  });

  it('a touceira é baixa, leve e com a face para fora', () => {
    for (const { v, c, tri } of Object.values(malhasDeUrze())) {
      expect(c).toHaveLength(v.length / 3);
      expect(tri).toBeLessThanOrEqual(300);
      // Horária vista de cima: a normal do produto vetorial aponta para baixo.
      let paraDentro = 0;
      for (let i = 0; i < v.length; i += 9) {
        const [ax, , az, bx, , bz, cx, , cz] = v.slice(i, i + 9);
        if ((bz - az) * (cx - ax) - (bx - ax) * (cz - az) >= 0) paraDentro++;
      }
      // Só o lado de baixo de um raminho deitado olha para o chão.
      expect(paraDentro / tri).toBeLessThan(0.1);
      const ys = v.filter((_, i) => i % 3 === 1), xs = v.filter((_, i) => i % 3 === 0);
      expect(Math.min(...ys)).toBeGreaterThanOrEqual(0);
      expect(Math.max(...ys)).toBeLessThan(0.6);
      expect(Math.max(...xs)).toBeLessThan(1);
    }
    expect(malhaUrze(0)).toEqual(malhaUrze(0));
  });

  it.each([42, 7, 1])('semente %i: no plano da flora há urze e árvore baixa; a urze não esconde nem barra', (s) => {
    MONTANHA.ligada = true;
    const m = primeiraMontanha(s), chao = (a: number, b: number): number => alturaJogoEm(a, b, s);
    // Uma janela por rumo, onde o maciço passa de 38 u.
    let urze = 0, arvores = 0;
    const flora = resumoDaFlora(floraDoJogo());
    for (const a of [0, 2.1, 4.2]) {
      let r = 40;
      while (somaDaMontanha(m.x + Math.cos(a) * r, m.z + Math.sin(a) * r, s) > 38) r += 4;
      const canto = (v: number): number => Math.round((v - 40) / 16) * 16;
      const mapa = gerarJanela(canto(m.x + Math.cos(a) * r), canto(m.z + Math.sin(a) * r), s), veg = gerarVegetacao(mapa, s, { densidade: DENSIDADE_ARVORES_JOGO });
      for (const t of veg.arvores) {
        arvores++;
        expect(chao(t.x, t.z)).toBeLessThan(LINHA_ARVORE_MONTANHA + 1.5);
      }
      const itens = planejarFlora(mapa, veg, flora, { alturaChao: chao }).itens.filter((i) => i.tipo === 'urze');
      urze += itens.length;
      expect(plantasDeAbrigo(itens)).toEqual([]);
      expect(colisoresDaFlora(itens)).toEqual([]);
    }
    expect(urze).toBeGreaterThan(30);
    expect(arvores).toBeGreaterThan(5);
  });
});
