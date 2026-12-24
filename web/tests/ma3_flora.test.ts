/**
 * MA3: as plantas da montanha rareiam com a altura, a árvore do alto é baixa e
 * torta, e a urze cobre a faixa do meio sem esconder nem barrar.
 */
import { afterEach, describe, expect, it } from 'vitest';
import { MONTANHA, LINHA_ARVORE_MONTANHA, primeiraMontanha, somaDaMontanha } from '../src/sim/mapa/montanha';
import { alturaJogoEm } from '../src/sim/mapa/altura_jogo';
import { gerarJanela } from '../src/sim/mapa/janela';
import { arvoreNaSerra, serraEm } from '../src/sim/mapa/serra';
import { gerarVegetacao } from '../src/sim/mapa/vegetacao';
import { biomaDaArvore, biomaDaMoita, chanceDeArvore, folhaLargaNoAlto, moitaNoAlto, porteNoAlto, tortaPeloVento } from '../src/sim/mapa/flora_montanha';
import { planejarFlora, resumoDaFlora } from '../src/sim/flora_plano';
import { cruz, ponto, sub, type V3 } from '../src/sim/v3';
import { malhaUrze, malhasDeUrze, urzeDaCelula, urzeNoAno } from '../src/sim/urze';
import { DENSIDADE_ARVORES_JOGO } from '../src/sim/mapa/preparo';
import { plantasDeAbrigo } from '../src/sim/mapa/mancha_contato';
import { colisoresDaFlora } from '../src/sim/contato';
import { floraDoJogo } from './apoio/flora';

/** As dos casos que leem a montanha inteira: segundos cada um. */
const PESADAS = [42, 20261130, 99, 7, 1234];

afterEach(() => { MONTANHA.ligada = false; });

/** Pontos da montanha, de 3 em 3 u, com a altura do maciço; `z0` e `z1`: só a faixa entre eles, a contar do cume. */
function pontos(s: number, ver: (x: number, z: number, h: number) => void, z0 = -300, z1 = 300): void {
  const m = primeiraMontanha(s);
  for (let z = Math.floor(m.z) + z0; z < Math.floor(m.z) + z1; z += 3) for (let x = Math.floor(m.x) - 300; x < m.x + 300; x += 3) {
    if (Math.hypot(x - m.x, z - m.z) < 300) ver(x, z, somaDaMontanha(x, z, s));
  }
}

describe('MA3: os andares da montanha', () => {
  describe.each(PESADAS)('semente %i', (s) => {
    // Faixas de altura: pé, encosta, meio e alto.
    const F = [10, 24, 45, 66, 200], arvore = [0, 0, 0, 0], urze = [0, 0, 0, 0], n = [0, 0, 0, 0];
    // A rocha fria custa por área: a montanha se lê em quatro partes, e o último caso junta.
    it.each([-300, -150, 0, 150])('a flora se lê, de %i u em diante', (z0) => {
    MONTANHA.ligada = true;
    pontos(s, (x, z, h) => {
      if (h < 3) return;
      const f = F.findIndex((q) => h < q);
      if (f < 1) return;
      n[f - 1]++;
      arvore[f - 1] += chanceDeArvore(0.035, x, z, s);
      if (urzeDaCelula(x, z, 'planicie', s)) urze[f - 1]++;
    }, z0, z0 + 150);
    expect(arvore[3]).toBe(0);
    });
    it('a chance de árvore cai com a altura e acaba na linha; a urze cobre a encosta e rareia no alto', () => {
    const a = arvore.map((v, i) => v / n[i]), u = urze.map((v, i) => v / n[i]);
    expect(a[1]).toBeGreaterThan(a[2] * 1.5);
    expect(a[2]).toBeGreaterThan(0);
    expect(a[3]).toBe(0);
    expect(u[1] + u[2]).toBeGreaterThan(0.1);
    expect(u[1]).toBeGreaterThan(u[0]);
    expect(Math.min(u[1], u[2])).toBeGreaterThan(1.2 * u[3]);
    expect(u[2]).toBeLessThan(0.5);
    });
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

  it('desligada, o lugar dela é serra comum, e no campo nada muda: a mesma chance, o mesmo tamanho, árvore reta', () => {
    const monte = primeiraMontanha(42);
    expect(chanceDeArvore(0.035, monte.x, monte.z, 42)).toBe(arvoreNaSerra(0.035, monte.x, monte.z, 42));
    const m = { x: monte.x, z: monte.z };
    while (serraEm(m.x, m.z, 42) > 0) m.x += 4;
    expect(chanceDeArvore(0.035, m.x, m.z, 42)).toBe(0.035);
    expect([porteNoAlto(m.x, m.z, 42), moitaNoAlto(m.x, m.z, 42), folhaLargaNoAlto(m.x, m.z, 42)]).toEqual([1, 1, 1]);
    expect(tortaPeloVento(m.x, m.z, 42)).toBeNull();
    expect(biomaDaMoita('planicie', m.x, m.z, 42)).toBe('planicie');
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

  it('a touceira nasce de um pé só e tem três idades: a jovem é menor, a velha é aberta no meio', () => {
    const [jovem, cheia, velha] = [0, 1, 2].map((i) => {
      const { v, h } = malhaUrze(i), pontas: number[] = [], pes: number[] = [];
      for (let q = 0; q < h.length / 3; q++) {
        const longe = Math.hypot(v[q * 3], v[q * 3 + 2]);
        // A ponta da haste (altura 1) e o pé dos troncos (sorteio 0, rente ao chão).
        if (h[q * 3 + 1] === 1) pontas.push(longe);
        if (h[q * 3 + 2] === 0 && v[q * 3 + 1] < 0.02) pes.push(longe);
      }
      return { longe: Math.max(...pontas), perto: Math.min(...pontas), pe: Math.min(...pes) };
    });
    for (const u of [jovem, cheia, velha]) { expect(u.longe).toBeLessThan(1); expect(u.pe).toBeLessThan(0.04); }
    expect(jovem.longe).toBeLessThan(0.8 * cheia.longe);
    expect(velha.perto).toBeGreaterThan(cheia.perto + 0.15);
  });

  it('a velha fica no miolo da mancha e a jovem, na beira', () => {
    const perto: number[][] = [[], [], []];
    const tem = (x: number, z: number): boolean => !!urzeDaCelula(x, z, 'montanha', 42);
    for (let z = 0; z < 120; z++) for (let x = 0; x < 120; x++) {
      const u = urzeDaCelula(x, z, 'montanha', 42);
      if (!u) continue;
      let n = 0;
      for (let b = -2; b <= 2; b++) for (let a = -2; a <= 2; a++) if (tem(x + a, z + b)) n++;
      perto[u.variante].push(n);
    }
    const media = perto.map((l) => l.reduce((a, b) => a + b, 0) / l.length);
    expect(Math.min(...perto.map((l) => l.length))).toBeGreaterThan(50);
    expect(media[0]).toBeLessThan(media[1]);
    expect(media[1]).toBeLessThan(media[2]);
  });

  it('floresce do verão ao começo do outono, fica parda no inverno e verde na primavera, sem salto', () => {
    expect(urzeNoAno(0.5)).toEqual({ flor: 1, parda: 0, bronze: 0 });
    expect(urzeNoAno(0.88)).toEqual({ flor: 0, parda: 1, bronze: 1 });
    expect(urzeNoAno(0.2)).toEqual({ flor: 0, parda: 0, bronze: 0 });
    for (let i = 0; i < 400; i++) {
      const a = urzeNoAno(i / 400), b = urzeNoAno((i + 1) / 400);
      for (const k of ['flor', 'parda', 'bronze'] as const) expect(Math.abs(a[k] - b[k])).toBeLessThan(0.05);
    }
  });

  it('nasce também na serra de fora da montanha, e só no bioma dela', () => {
    let n = 0;
    for (let i = 0; i < 10_000; i++) if (urzeDaCelula(i % 100, Math.floor(i / 100), 'montanha', 42)) n++;
    expect(n).toBeGreaterThan(500);
    expect(n).toBeLessThan(5000);
    expect(urzeDaCelula(3, 3, 'floresta', 42)).toBeNull();
  });

  it('a touceira é baixa, leve e com a face para fora', () => {
    for (const { v, c, n, h, tri } of Object.values(malhasDeUrze())) {
      expect(c).toHaveLength(v.length / 3);
      expect(tri).toBeLessThanOrEqual(300);
      expect([n.length, h.length]).toEqual([v.length, v.length]);
      for (let i = 0; i < v.length; i += 9) {
        const [a, b, d] = [0, 3, 6].map((k) => v.slice(i + k, i + k + 3)) as V3[];
        // Horária vista de fora: o produto vetorial aponta contra a normal da moita.
        expect(ponto(cruz(sub(b, a), sub(d, a)), n.slice(i, i + 3) as V3)).toBeLessThanOrEqual(1e-9);
        if (h[i + 2] === 0) continue;
        // O recorte acompanha a fita: dois cantos na mesma altura são os dois lados dela, à largura da fita.
        const cantos = [a, b, d].map((q, k) => ({ q, lado: h[i + k * 3], alto: h[i + k * 3 + 1] }));
        const par = cantos.flatMap((u, k) => cantos.slice(k + 1).filter((w) => w.alto === u.alto).map((w) => [u, w]));
        expect(par).toHaveLength(1);
        expect(par[0][0].lado + par[0][1].lado).toBe(1);
        const largura = Math.hypot(...sub(par[0][0].q, par[0][1].q));
        expect(largura).toBeGreaterThan(0.1);
        expect(largura).toBeLessThan(0.16);
      }
      const ys = v.filter((_, i) => i % 3 === 1), xs = v.filter((_, i) => i % 3 === 0);
      // A largura do tronco pode descer um pouco no chão.
      expect(Math.min(...ys)).toBeGreaterThan(-0.02);
      expect(Math.max(...ys)).toBeLessThan(0.6);
      expect(Math.max(...xs)).toBeLessThan(1);
    }
    expect(malhaUrze(0)).toEqual(malhaUrze(0));
  });

  describe.each([42, 7, 1])('semente %i', (s) => {
    let urze = 0, arvores = 0;
    // Uma janela por rumo, onde o maciço passa de 38 u.
    it.each([0, 2.1, 4.2])('no rumo %f a árvore é baixa e a urze não esconde nem barra', (a) => {
      MONTANHA.ligada = true;
      const m = primeiraMontanha(s), chao = (x: number, z: number): number => alturaJogoEm(x, z, s), flora = resumoDaFlora(floraDoJogo());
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
    });
    it('no plano da flora há urze e árvore', () => {
      expect(urze).toBeGreaterThan(30);
      expect(arvores).toBeGreaterThan(5);
    });
  });
});
