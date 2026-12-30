/**
 * MA3: a cobertura do chão da montanha — o bloco é rocha, o patamar entre os
 * blocos é verde até o meio e pedra no alto, o caminho é gramado do pé ao
 * cume, e nada muda com a montanha desligada.
 */
import { afterEach, describe, expect, it } from 'vitest';
import { coberturaDaMontanha, coberturaDoChao, porteDaGrama, subidaDaVegetacao, tomDoAlto } from '../src/sim/mapa/cobertura_montanha';
import { MONTANHA, primeiraMontanha } from '../src/sim/mapa/montanha';
import { caminhoEm, caminhosDaMontanha, encostaDePedra, pedraEm, quedaDoMiolo } from '../src/sim/mapa/montanha_pedra';
import { LONGE_DO_RELEVO, aguaFixaEm, alturaProcedural } from '../src/sim/mapa/relevo';
import { gerarChunkRelevo, SOMA_NA_MONTANHA } from '../src/sim/mapa/relevo_chunk';
import { biomaDaCelula } from '../src/sim/mapa/habitat';
import { gramaDosChunks } from '../src/sim/mapa/grama_chunk';
import { crescerDaGramaNaArea } from '../src/sim/mapa/regra_grama';

/** As dos casos que leem a montanha inteira: segundos cada um. */
const PESADAS = [42, 20261130, 99, 7, 1234];
/** Alturas (u) que separam a metade de baixo, o meio e o alto. */
const BAIXO = 45, ALTO = 75;
const blocoEm = (x: number, z: number, s: number): boolean => pedraEm(x, z, s, LONGE_DO_RELEVO).bloco !== null;

afterEach(() => { MONTANHA.ligada = false; });

describe('MA3: a cobertura do chão da montanha', () => {
  describe.each(PESADAS)('semente %i', (s) => {
    const pedra = [0, 0, 0], n = [0, 0, 0], patamar = [0, 0, 0], np = [0, 0, 0], caminho = [0, 0, 0], nc = [0, 0, 0];
    // A rocha fria custa por área: a leitura vai em faixas, e o último caso junta.
    it.each([0, 1, 2, 3])('a cobertura se lê, faixa %i', (faixa) => {
    MONTANHA.ligada = true;
    const m = primeiraMontanha(s), chao = (x: number, z: number): number => alturaProcedural(x, z, s), z0 = m.z - 300 + 150 * faixa;
    for (let z = z0; z < z0 + 150; z += 7) for (let x = m.x - 300; x < m.x + 300; x += 7) {
      const h = chao(x, z);
      if (Math.hypot(x - m.x, z - m.z) > 300 || h < 6 || aguaFixaEm(x, z, s)) continue;
      const c = coberturaDaMontanha(x, z, s, chao), f = h < BAIXO ? 0 : h < ALTO ? 1 : 2;
      expect(c.grama + c.terra + c.pedra + c.rocha).toBeCloseTo(1, 9);
      pedra[f] += c.pedra + c.rocha; n[f]++;
      if (caminhoEm(x, z, s, LONGE_DO_RELEVO).beira < 0) { caminho[f] += c.grama + c.terra; nc[f]++; }
      else if (!blocoEm(x, z, s)) { patamar[f] += c.grama; np[f]++; }
    }
    });
    it('o patamar é verde até o meio e pedra no alto, e o caminho é gramado até o cume', () => {
    const p = patamar.map((v, i) => v / np[i]), r = pedra.map((v, i) => v / n[i]);
    expect(Math.min(p[0], p[1])).toBeGreaterThan(0.75);
    expect(p[2]).toBeLessThan(0.4);
    // O alto ainda tem o seu prado.
    expect(p[2]).toBeGreaterThan(0.05);
    // A montanha é toda de pedra, e cada vez mais.
    expect(r[1]).toBeGreaterThan(r[0] + 0.05);
    expect(r[2]).toBeGreaterThan(r[1] + 0.05);
    for (const f of [0, 1, 2]) expect(caminho[f] / nc[f]).toBeGreaterThan(0.6);
    });
  });

  it.each([42, 7, 1])('semente %i: no mesmo chão, um palmo ao lado muda pouco: não há fronteira', (s) => {
    MONTANHA.ligada = true;
    const m = primeiraMontanha(s);
    for (const [h, g] of [[12, 5], [30, 20], [50, 33], [80, 12], [100, 38]]) {
      for (let i = 0; i < 2500; i++) {
        const x = m.x - 120 + i * 0.1, z = m.z + 40 + h;
        // O bloco começa de uma vez: a divisa dele é a da própria pedra.
        if (blocoEm(x, z, s) || blocoEm(x + 0.1, z, s)) continue;
        // A grama acaba onde a parede começa: ali o chão não é o mesmo.
        if (Math.abs(quedaDoMiolo(x, z, s, LONGE_DO_RELEVO) - quedaDoMiolo(x + 0.1, z, s, LONGE_DO_RELEVO)) > 0.02) continue;
        const a = coberturaDoChao(x, z, s, h, g), b = coberturaDoChao(x + 0.1, z, s, h, g);
        // A trilha pisada, como a margem, tem a borda mais estreita (meia unidade).
        const estreita = a.margem || b.margem || caminhoEm(x, z, s, LONGE_DO_RELEVO).beira < 1.5;
        for (const k of ['grama', 'terra', 'pedra', 'rocha'] as const) expect(Math.abs(a[k] - b[k])).toBeLessThan(estreita ? 0.32 : 0.16);
      }
    }
  });

  it.each([42, 7, 1])('semente %i: do caminho para a encosta de pedra a cobertura passa aos poucos', (s) => {
    MONTANHA.ligada = true;
    let naPassagem = 0;
    for (const c of caminhosDaMontanha(s, LONGE_DO_RELEVO)) for (let i = 4; i < c.x.length - 1; i += 12) {
      const dx = c.x[i + 1] - c.x[i], dz = c.z[i + 1] - c.z[i], l = Math.hypot(dx, dz), em = (d: number): [number, number] => [c.x[i] - (dz / l) * d, c.z[i] + (dx / l) * d];
      for (let d = 1; d < 7; d += 0.1) {
        const [x, z] = em(d), [u, v] = em(d + 0.1), e = encostaDePedra(x, z, s, LONGE_DO_RELEVO);
        if (e <= 0.02 || e >= 0.35 || blocoEm(x, z, s) || blocoEm(u, v, s)) continue;
        if (Math.abs(quedaDoMiolo(x, z, s, LONGE_DO_RELEVO) - quedaDoMiolo(u, v, s, LONGE_DO_RELEVO)) > 0.02) continue;
        naPassagem++;
        const a = coberturaDoChao(x, z, s, c.h[i], 20), b = coberturaDoChao(u, v, s, c.h[i], 20);
        for (const k of ['grama', 'terra', 'pedra', 'rocha', 'queda'] as const) expect(Math.abs(a[k] - b[k]), `${k} em ${x}, ${z}`).toBeLessThan(0.36);
      }
    }
    expect(naPassagem).toBeGreaterThan(60);
  });

  it('o bloco é rocha em qualquer altura, na face e em cima', () => {
    MONTANHA.ligada = true;
    const m = primeiraMontanha(42);
    let blocos = 0;
    for (let i = 0; i < 300; i++) {
      const x = m.x + i * 0.7, z = m.z - i * 0.4;
      if (!blocoEm(x, z, 42)) continue;
      blocos++;
      for (const graus of [3, 60]) expect(coberturaDoChao(x, z, 42, 20 + (i % 90), graus).rocha).toBeGreaterThan(0.99);
    }
    expect(blocos).toBeGreaterThan(60);
  });

  it.each([42, 7, 1])('semente %i: a grama do chunk segue a cobertura e encurta no alto', (s) => {
    MONTANHA.ligada = true;
    const m = primeiraMontanha(s), chao = (x: number, z: number): number => alturaProcedural(x, z, s);
    let tufos = 0, naPedra = 0;
    for (let a = 0; a < 6; a++) {
      const cx = Math.floor((m.x + Math.cos(a) * (40 + a * 40)) / 16), cz = Math.floor((m.z + Math.sin(a) * (40 + a * 40)) / 16);
      for (const g of gramaDosChunks([[cx, cz]], s)) {
        for (let i = 0; i < g.lote.tufos; i += 7) {
          const x = g.lote.matrizesTufos[i * 16 + 12], z = g.lote.matrizesTufos[i * 16 + 14];
          tufos++;
          if (coberturaDaMontanha(x, z, s, chao).grama < 0.02) naPedra++;
        }
      }
    }
    expect(tufos).toBeGreaterThan(100);
    expect(naPedra / tufos).toBeLessThan(0.04);
    expect(porteDaGrama(m.x, m.z, s)).toBeLessThan(0.5);
    expect(tomDoAlto(m.x, m.z, s)).toBeGreaterThan(0.9);
    expect(subidaDaVegetacao(120)).toBe(1);
  });

  it.each([42, 7, 1])('semente %i: um chunk do caminho sai com os mesmos fios sozinho e com o vizinho', (s) => {
    MONTANHA.ligada = true;
    const c = caminhosDaMontanha(s, LONGE_DO_RELEVO).reduce((a, b) => (b.x.length > a.x.length ? b : a)), k = c.x.length >> 1, cx = Math.floor(c.x[k] / 16), cz = Math.floor(c.z[k] / 16);
    const fios = (lista: Array<[number, number]>): number[] => {
      const { lote } = gramaDosChunks(lista, s).find((g) => g.cx === cx && g.cz === cz)!, out: number[] = [];
      // A meio u da divisa o chunk sozinho lê o chão repetido da beira do campo dele; no jogo o campo é o da janela.
      for (let i = 0; i < lote.tufos; i++) if (lote.matrizesTufos[i * 16 + 12] > cx * 16 + 0.5) out.push(...[5, 12, 13, 14].map((q) => lote.matrizesTufos[i * 16 + q]));
      return out;
    };
    const sozinho = fios([[cx, cz]]);
    expect(sozinho.length).toBeGreaterThan(400);
    expect(fios([[cx - 1, cz], [cx, cz]])).toEqual(sozinho);
  });

  it.each([42, 7, 1])('semente %i: os fios do alto são bem mais curtos que os do pé', (s) => {
    MONTANHA.ligada = true;
    const m = primeiraMontanha(s), alto: number[] = [], pe: number[] = [];
    for (const [r, onde] of [[30, alto], [310, pe]] as const) for (let a = 0; a < 6; a++) {
      const { lote } = gramaDosChunks([[Math.floor((m.x + r * Math.cos(a)) / 16), Math.floor((m.z + r * Math.sin(a)) / 16)]], s)[0];
      for (let i = 0; i < lote.tufos; i += 5) onde.push(lote.matrizesTufos[i * 16 + 5]);
    }
    // Longe da orla, que já encurta os fios por si: a altura do gramado cheio.
    expect(crescerDaGramaNaArea(Math.floor(m.x) - 8, Math.floor(m.z) - 8, 16, 16, s).crescer(m.x, m.z)).toBeLessThan(0.6);
    const media = (v: number[]): number => v.reduce((x, y) => x + y, 0) / v.length;
    expect(media(alto)).toBeLessThan(0.8 * media(pe));
  });

  it.each([42, 7, 1])('semente %i: a cor do chão e o bioma da célula são os da cobertura', (s) => {
    MONTANHA.ligada = true;
    const m = primeiraMontanha(s), chao = (x: number, z: number): number => alturaProcedural(x, z, s);
    let verdes = 0, rochas = 0, serras = 0;
    for (let a = 0; a < 12; a++) {
      const cx = Math.floor((m.x + (60 + a * 18) * Math.cos(a * 2)) / 16), cz = Math.floor((m.z + (60 + a * 18) * Math.sin(a * 2)) / 16);
      const { pesos } = gerarChunkRelevo(cx, cz, s);
      for (let j = 1; j < 32; j += 2) for (let i = 1; i < 32; i += 2) {
        const x = cx * 16 + i / 2, z = cz * 16 + j / 2, k = (j * 33 + i) * 4, c = coberturaDaMontanha(x, z, s, chao);
        if (aguaFixaEm(x, z, s) || (c.grama <= 0.97 && c.rocha <= 0.97)) continue;
        const bioma = biomaDaCelula(Math.floor(x), Math.floor(z), s);
        if (c.grama > 0.97) { verdes++; expect(pesos[k + 2] + pesos[k + 3]).toBeGreaterThan(pesos[k + 1]); expect(bioma).not.toBe('montanha'); }
        if (c.rocha > 0.97) { rochas++; expect(pesos[k + 1]).toBeGreaterThan(pesos[k + 2] + pesos[k + 3]); if (bioma === 'montanha') serras++; }
      }
    }
    expect(Math.min(verdes, rochas)).toBeGreaterThan(50);
    // A parede junto d'água fica com o bioma da margem.
    expect(serras / rochas).toBeGreaterThan(0.9);
  });

  it('a cratera na montanha pinta de terra e não tira do chão a marca de montanha', () => {
    MONTANHA.ligada = true;
    const m = primeiraMontanha(7), cx = Math.floor(m.x / 16) + 5, cz = Math.floor(m.z / 16), x = cx * 16 + 8, z = cz * 16 + 8;
    const limpo = gerarChunkRelevo(cx, cz, 7).pesos, { pesos } = gerarChunkRelevo(cx, cz, 7, { edicoes: [{ x, z, raio: 4, altura: -1.2 }] });
    const meio = (16 * 33 + 16) * 4;
    expect(pesos[meio]).toBeGreaterThan(limpo[meio] + 40);
    for (let i = 0; i < pesos.length; i += 4) expect(Math.abs(pesos[i] + pesos[i + 1] + pesos[i + 2] + pesos[i + 3] - SOMA_NA_MONTANHA)).toBeLessThanOrEqual(3);
  });

  it('desligada, o ponto não é montanha e o chão soma 255; ligada, soma menos só dentro dela', () => {
    const m = primeiraMontanha(42), cx = Math.floor(m.x / 16) + 3, cz = Math.floor(m.z / 16);
    const somas = (c: { pesos: Uint8Array }): number[] => {
      const out: number[] = [];
      for (let i = 0; i < c.pesos.length; i += 4) out.push(c.pesos[i] + c.pesos[i + 1] + c.pesos[i + 2] + c.pesos[i + 3]);
      return out;
    };
    expect(coberturaDaMontanha(m.x, m.z, 42, () => 100)).toMatchObject({ peso: 0, grama: 1, terra: 0, pedra: 0, rocha: 0 });
    expect(porteDaGrama(m.x, m.z, 42)).toBe(1);
    expect(new Set(somas(gerarChunkRelevo(cx, cz, 42)))).toEqual(new Set([255]));
    MONTANHA.ligada = true;
    for (const v of somas(gerarChunkRelevo(cx, cz, 42))) expect(Math.abs(v - SOMA_NA_MONTANHA)).toBeLessThanOrEqual(2);
    expect(new Set(somas(gerarChunkRelevo(0, 0, 42)))).toEqual(new Set([255]));
  });
});
