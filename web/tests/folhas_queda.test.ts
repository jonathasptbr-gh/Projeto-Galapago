import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { Particulas } from '../src/particulas_view';
import { copasParaParticulas, gerarVegetacaoDaJanela, origemDoSelo } from '../src/mundo_chunks';
import { gerarJanela } from '../src/sim/mapa/janela';
import { alturaVisivel, copasDaJanela, copasDeBuffer } from '../src/sim/mapa/estatico_janela';
import { distribuirFolhas, soltaFolha, type CopaDaFolha } from '../src/sim/folhas_queda';
import { AMBIENTE_NEUTRO, type Fogo } from '../src/sim/fogo';
import { CopasDoFogo, fogoDaJanela } from '../src/sim/fogo_janela';
import particulasJson from '../../dados/particulas.json';
import fogoJson from '../../dados/fogo.json';

/**
 * As folhas do outono caem das árvores da janela, do alto da copa ao chão da
 * árvore, e a troca de janela não faz saltar a folha cuja árvore ficou.
 */

const MAX = particulasJson.folhas.max;

function copasDa(semente: number, dx: number): CopaDaFolha[] {
  const [ox, oz] = origemDoSelo(semente);
  const mapa = gerarJanela(ox + dx, oz, semente);
  return copasParaParticulas(gerarVegetacaoDaJanela(mapa), (x, z) => alturaVisivel(mapa, x, z));
}

function contar(donas: readonly string[]): Map<string, number> {
  const m = new Map<string, number>();
  for (const d of donas) m.set(d, (m.get(d) ?? 0) + 1);
  return m;
}

beforeAll(() => {
  // Só a textura da folha usa canvas; sem contexto 2D ela fica em branco.
  vi.stubGlobal('document', { createElement: () => ({ width: 0, height: 0, getContext: () => null }) });
});
afterAll(() => vi.unstubAllGlobals());

describe('folhas de outono nas árvores da janela', () => {
  it.each([42, 7, 1234])('semente %i: cada folha sai de uma copa da janela e some no chão dela', (semente) => {
    const p = new Particulas(new THREE.Scene(), particulasJson as never);
    const geo = (p.grupo.getObjectByName('particulas_folhas') as THREE.Points).geometry;
    let antes: number[][] = [];
    let donasAntes: string[] = [];
    for (const dx of [0, 16]) {
      const copas = copasDa(semente, dx);
      expect(copas.length).toBeGreaterThan(10);
      p.definirCopas(copas);
      const pe = geo.getAttribute('position');
      const alto = geo.getAttribute('aAlto');
      const folhas = Array.from({ length: MAX }, (_, i) => [pe.getX(i), pe.getY(i), pe.getZ(i), alto.getX(i)]);
      const donas = folhas.map(([x, y, z, h]) => {
        const dona = copas.filter((c) =>
          Math.hypot(c.x - x, c.z - z) <= c.raio + 0.02 && Math.abs(c.chao - y) < 0.01 && Math.abs(c.topo - c.chao - h) < 0.01);
        expect(dona).toHaveLength(1);
        expect(h).toBeGreaterThan(0);
        return `${dona[0].x},${dona[0].z}`;
      });
      // Todas as árvores que perdem a folha soltam, por igual (a conífera, não: B73).
      const agora = contar(donas);
      expect(agora.size).toBe(copas.filter((c) => soltaFolha(c) > 0).length);
      expect(Math.max(...agora.values()) - Math.min(...agora.values())).toBeLessThanOrEqual(1);
      if (antes.length) {
        // A janela andou: ficam no lugar todas as folhas que cabem na conta da árvore delas.
        const velhas = contar(donasAntes);
        let podemFicar = 0;
        for (const [k, n] of agora) podemFicar += Math.min(n, velhas.get(k) ?? 0);
        const paradas = folhas.filter((f, i) => f.every((v, k) => v === antes[i][k])).length;
        expect(podemFicar).toBeLessThan(MAX);
        expect(podemFicar).toBeGreaterThan(MAX / 2);
        expect(paradas).toBe(podemFicar);
      }
      antes = folhas;
      donasAntes = donas;
    }
  });

  it('com mais árvores do que folhas, as que soltam folha se espalham e são as mesmas em qualquer janela', () => {
    const mata = (x0: number): CopaDaFolha[] =>
      Array.from({ length: 1600 }, (_, i) => ({ x: x0 + (i % 40) * 2, z: Math.floor(i / 40) * 2, raio: 1, topo: 3, chao: 0 }));
    const a = distribuirFolhas(400, mata(0));
    const b = distribuirFolhas(400, mata(16), a);
    // Um quarto das árvores em cada lado da janela, também nas primeiras folhas.
    for (const [lista, meio] of [[a, 40], [a.slice(0, 160), 40], [b, 56]] as const) {
      const lado = lista.filter((c) => c.x < meio).length / lista.length;
      expect(lado).toBeGreaterThan(0.4);
      expect(lado).toBeLessThan(0.6);
    }
    expect(b.filter((c, i) => c.x === a[i].x && c.z === a[i].z).length).toBeGreaterThan(250);
  });

  it.each([42, 7, 1234])('B73, semente %i: a conífera da serra não solta folha, e segue abrigando', (semente) => {
    let vistas = 0;
    for (const [dx, dz] of [[0, 0], [160, 0], [0, 160], [-160, 0], [0, -160], [320, 320], [-320, 320]]) {
      const [ox, oz] = origemDoSelo(semente);
      const mapa = gerarJanela(ox + dx, oz + dz, semente);
      const veg = gerarVegetacaoDaJanela(mapa);
      const copas = copasParaParticulas(veg, (x, z) => alturaVisivel(mapa, x, z));
      const coniferas = new Set(veg.arvores.filter((a) => a.especieF1 === 'conifera').map((a) => `${a.x},${a.z}`));
      vistas += coniferas.size;
      // As copas do Worker chegam iguais, com a marca.
      expect(copasDeBuffer(structuredClone(copasDaJanela(mapa, veg)))).toEqual(copas);
      if (!coniferas.size) continue;
      expect(distribuirFolhas(MAX, copas).filter((c) => coniferas.has(`${c.x},${c.z}`))).toEqual([]);
      const p = new Particulas(new THREE.Scene(), particulasJson as never);
      p.definirCopas(copas);
      const c = copas.find((q) => coniferas.has(`${q.x},${q.z}`))!;
      expect(p.coberturaEm(c.x, c.z)).toBeGreaterThan(0.5);
      // No desenho: com uma árvore de folha ao lado, todas caem dela.
      const outra = { ...c, x: c.x + 100, folhagem: undefined };
      p.definirCopas([c, outra]);
      const pe = (p.grupo.getObjectByName('particulas_folhas') as THREE.Points).geometry.getAttribute('position');
      for (let i = 0; i < pe.count; i++) expect(Math.abs(pe.getX(i) - outra.x)).toBeLessThanOrEqual(outra.raio + 1e-3);
    }
    expect(vistas).toBeGreaterThan(0);
  });

  it('sem árvore na janela não há folha', () => {
    expect(distribuirFolhas(MAX, [])).toEqual([]);
  });
});

describe('B64: a árvore queimada fica sem copa nas partículas', () => {
  /** A janela em `dx`: as copas e o fogo dela, como o jogo monta. */
  function janela(semente: number, dx: number): { copas: CopaDaFolha[]; fogo: Fogo } {
    const [ox, oz] = origemDoSelo(semente);
    const mapa = gerarJanela(ox + dx, oz, semente);
    const veg = gerarVegetacaoDaJanela(mapa);
    return { copas: copasParaParticulas(veg, (x, z) => alturaVisivel(mapa, x, z)), fogo: fogoDaJanela(mapa, veg, [], fogoJson) };
  }

  it.each([42, 7, 1234])('semente %i: para de soltar folha e de abafar a chuva, inclusive depois da troca, e volta com a rebrota', (semente) => {
    const a = janela(semente, 0), b = janela(semente, 16);
    const p = new Particulas(new THREE.Scene(), particulasJson as never);
    const geo = (p.grupo.getObjectByName('particulas_folhas') as THREE.Points).geometry;
    const soltaFolha = (c: CopaDaFolha): boolean => {
      const pe = geo.getAttribute('position');
      for (let i = 0; i < MAX; i++) if (Math.hypot(pe.getX(i) - c.x, pe.getZ(i) - c.z) <= c.raio + 0.02 && Math.abs(pe.getY(i) - c.chao) < 0.01) return true;
      return false;
    };
    const copas = new CopasDoFogo<CopaDaFolha>();
    p.definirCopas(copas.definir(a.copas, a.fogo));

    // Uma árvore sozinha que está nas duas janelas: em volta dela, só a copa dela cobre.
    const celula = (f: Fogo, c: CopaDaFolha): { x: number; y: number } => ({ x: Math.floor(c.x) - f.origem[0], y: Math.floor(c.z) - f.origem[1] });
    const alvo = a.copas.find((c) =>
      b.copas.some((d) => d.x === c.x && d.z === c.z) && a.fogo.dentro(celula(a.fogo, c)) && b.fogo.dentro(celula(b.fogo, c))
      && a.copas.every((d) => d === c || Math.hypot(d.x - c.x, d.z - c.z) > (d.raio + c.raio) * 1.5 + 1))!;
    expect(alvo).toBeDefined();
    expect(soltaFolha(alvo)).toBe(true);
    const coberta = p.coberturaEm(alvo.x, alvo.z);
    expect(coberta).toBeGreaterThan(0.5);

    // O fogo de verdade, até a copa ir embora.
    const c = celula(a.fogo, alvo);
    expect(a.fogo.acender(c)).toBe(true);
    const passar = (f: Fogo, segundos: number, dias = 0): number => {
      let avisos = 0;
      for (let t = 0; t < segundos; t += 0.25) {
        f.passo(0.25, { ...AMBIENTE_NEUTRO, dias });
        const lista = copas.conferir(0.25, f);
        if (!lista) continue;
        avisos++;
        p.definirCopas(lista);
      }
      return avisos;
    };
    expect(passar(a.fogo, 120)).toBeGreaterThan(0);
    expect(a.fogo.copaQueimada(a.fogo.indice(c))).toBe(true);
    expect(soltaFolha(alvo)).toBe(false);
    expect(p.coberturaEm(alvo.x, alvo.z)).toBe(0);

    // A janela troca: o fogo herda a parte comum e a lista nova já chega sem ela.
    b.fogo.copiarSobreposicaoDe(a.fogo, b.fogo.origem[0] - a.fogo.origem[0], b.fogo.origem[1] - a.fogo.origem[1]);
    p.definirCopas(copas.definir(b.copas, b.fogo));
    expect(soltaFolha(alvo)).toBe(false);
    expect(p.coberturaEm(alvo.x, alvo.z)).toBe(0);

    // A rebrota devolve a copa, a sombra dela e a lista inteira.
    passar(b.fogo, 120, 5);
    expect(copas.definir(b.copas, b.fogo)).toBe(b.copas);
    expect(soltaFolha(alvo)).toBe(true);
    expect(p.coberturaEm(alvo.x, alvo.z)).toBeCloseTo(coberta, 6);
    // Sem mudança no fogo, nada é refeito.
    expect(passar(b.fogo, 5)).toBe(0);
  });

  it.each([42, 7, 1234])('semente %i: a árvore que queima sozinha também para na hora, não só quando o fogo acaba', (semente) => {
    const { copas: lista, fogo } = janela(semente, 0);
    for (const alvo of lista.filter((_, k) => k % Math.ceil(lista.length / 12) === 0)) {
      const f = new CopasDoFogo<CopaDaFolha>();
      const c = { x: Math.floor(alvo.x) - fogo.origem[0], y: Math.floor(alvo.z) - fogo.origem[1] };
      if (!fogo.dentro(c) || !fogo.acender(c)) continue;
      let atual = f.definir(lista, fogo), atraso = 0, pior = 0;
      for (let t = 0; t < 30; t += 0.25) {
        fogo.passo(0.25, AMBIENTE_NEUTRO);
        atual = f.conferir(0.25, fogo) ?? atual;
        atraso = atual.includes(alvo) && fogo.copaQueimada(fogo.indice(c)) ? atraso + 0.25 : 0;
        pior = Math.max(pior, atraso);
      }
      expect(pior).toBeLessThanOrEqual(0.5);
    }
  });
});
