import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { Particulas } from '../src/particulas_view';
import { copasParaParticulas, gerarVegetacaoDaJanela, origemDoSelo } from '../src/mundo_chunks';
import { gerarJanela } from '../src/sim/mapa/janela';
import { alturaVisivel, copasDaJanela, copasDeBuffer } from '../src/sim/mapa/estatico_janela';
import { soltaFolha, type CopaDaFolha } from '../src/sim/folhas_queda';
import { AMBIENTE_NEUTRO, Fogo } from '../src/sim/fogo';
import { CopasDoFogo, fogoDaJanela } from '../src/sim/fogo_janela';
import particulasJson from '../../dados/particulas.json';
import fogoJson from '../../dados/fogo.json';

/**
 * A copa de cada árvore da janela nas partículas: quem solta folha, quem abriga,
 * e a queimada que deixa de fazer os dois.
 */

describe('a folha que cai é da árvore da janela', () => {
  it.each([42, 7, 1234])('semente %i: a conífera da serra não solta folha, e segue abrigando', (semente) => {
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
      for (const c of copas) if (coniferas.has(`${c.x},${c.z}`)) expect(soltaFolha(c)).toBe(0);
      const p = new Particulas(new THREE.Scene(), particulasJson as never);
      p.definirCopas(copas);
      const c = copas.find((q) => coniferas.has(`${q.x},${q.z}`))!;
      expect(p.coberturaEm(c.x, c.z)).toBeGreaterThan(0.5);
    }
    expect(vistas).toBeGreaterThan(0);
  });

});

describe('a árvore queimada fica sem copa nas partículas', () => {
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
    const copas = new CopasDoFogo<CopaDaFolha>();
    let lista: readonly CopaDaFolha[] = [];
    const definir = (l: readonly CopaDaFolha[]): void => { lista = l; p.definirCopas(l); };
    const temCopa = (c: CopaDaFolha): boolean => lista.some((q) => q.x === c.x && q.z === c.z);
    definir(copas.definir(a.copas, a.fogo));

    // Uma árvore sozinha que está nas duas janelas: em volta dela, só a copa dela cobre.
    const celula = (f: Fogo, c: CopaDaFolha): { x: number; y: number } => ({ x: Math.floor(c.x) - f.origem[0], y: Math.floor(c.z) - f.origem[1] });
    const alvo = a.copas.find((c) =>
      b.copas.some((d) => d.x === c.x && d.z === c.z) && a.fogo.dentro(celula(a.fogo, c)) && b.fogo.dentro(celula(b.fogo, c))
      && a.copas.every((d) => d === c || Math.hypot(d.x - c.x, d.z - c.z) > (d.raio + c.raio) * 1.5 + 1))!;
    expect(alvo).toBeDefined();
    expect(temCopa(alvo)).toBe(true);
    const coberta = p.coberturaEm(alvo.x, alvo.z);
    expect(coberta).toBeGreaterThan(0.5);

    // O fogo de verdade, até a copa ir embora.
    const c = celula(a.fogo, alvo);
    expect(a.fogo.acender(c)).toBe(true);
    const passar = (f: Fogo, segundos: number, dias = 0): number => {
      let avisos = 0;
      for (let t = 0; t < segundos; t += 0.25) {
        f.passo(0.25, { ...AMBIENTE_NEUTRO, dias });
        const nova = copas.conferir(0.25, f);
        if (!nova) continue;
        avisos++;
        definir(nova);
      }
      return avisos;
    };
    expect(passar(a.fogo, 300)).toBeGreaterThan(0);
    expect(a.fogo.copaQueimada(a.fogo.indice(c))).toBe(true);
    expect(temCopa(alvo)).toBe(false);
    expect(p.coberturaEm(alvo.x, alvo.z)).toBe(0);

    // A janela troca: o fogo herda a parte comum e a lista nova já chega sem ela.
    b.fogo.copiarSobreposicaoDe(a.fogo, b.fogo.origem[0] - a.fogo.origem[0], b.fogo.origem[1] - a.fogo.origem[1]);
    definir(copas.definir(b.copas, b.fogo));
    expect(temCopa(alvo)).toBe(false);
    expect(p.coberturaEm(alvo.x, alvo.z)).toBe(0);

    // A rebrota devolve a copa, a sombra dela e a lista inteira.
    passar(b.fogo, 120, 5);
    expect(copas.definir(b.copas, b.fogo)).toBe(b.copas);
    expect(temCopa(alvo)).toBe(true);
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
      // A primeira lista sai na hora; as seguintes, espaçadas.
      let atual = f.definir(lista, fogo), atraso = 0, pior = 0;
      for (let t = 0; t < 100; t += 0.25) {
        fogo.passo(0.25, AMBIENTE_NEUTRO);
        atual = f.conferir(0.25, fogo) ?? atual;
        atraso = atual.includes(alvo) && fogo.copaQueimada(fogo.indice(c)) ? atraso + 0.25 : 0;
        pior = Math.max(pior, atraso);
      }
      expect(fogo.copaQueimada(fogo.indice(c)), 'a copa queimou').toBe(true);
      expect(pior).toBeLessThanOrEqual(0.5);
    }
  });

  it('no incêndio, em que toda hora cai uma copa, a lista nova sai no máximo a cada 2 s e a última não falta', () => {
    const f = new Fogo(40, 1, [0, 0], 1), copas = new CopasDoFogo<{ x: number; z: number }>(), lista = Array.from({ length: 40 }, (_, k) => ({ x: k + 0.5, z: 0.5 }));
    for (let x = 0; x < 40; x++) f.definirCelula({ x, y: 0 }, { capim: 0, arbusto: 0, arvore: 1, umidade: 0 });
    copas.definir(lista, f);
    const quando: number[] = [];
    let atual: readonly unknown[] = lista;
    for (let t = 0; t < 200; t += 0.25) {
      if (t < 40 && t % 1 === 0) f.acender({ x: t, y: 0 });
      f.passo(0.25);
      const nova = copas.conferir(0.25, f);
      if (nova) { quando.push(t); atual = nova; }
    }
    expect(quando.length).toBeGreaterThan(10);
    for (let k = 1; k < quando.length; k++) expect(quando[k] - quando[k - 1]).toBeGreaterThanOrEqual(2);
    expect(atual).toEqual([]);
  });
});
