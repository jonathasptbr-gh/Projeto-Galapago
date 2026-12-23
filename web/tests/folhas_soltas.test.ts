/** R32: a folha do chão que o corpo, o pulo e a rajada levantam: cada uma por si, leve, e fica onde pousou. */
import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { FolhasSoltas, MAX_VOANDO, type MundoDasFolhas, type PassoDasFolhas } from '../src/sim/folhas_soltas';
import { matrizDeitada } from '../src/sim/mapa/cartao_deitado';
import type { LoteFolhas } from '../src/sim/mapa/folhas_chao';
import type { VentoDoQuadro } from '../src/sim/vento_visivel';

const DT = 1 / 60;
const SOBRE = 0.1;
/** Folhas de 5 em 5 cm no chunk (0, 0), entre x 4..12 e z 7..9, todas já caídas. */
function lote(): LoteFolhas {
  const matrizes: number[] = [], dados: number[] = [];
  for (let z = 7; z < 9; z += 0.05) for (let x = 4; x < 12; x += 0.1) {
    matrizDeitada(matrizes, x, SOBRE, z, x * 7 + z, 0.2, 1, 0.2, 0, 0);
    dados.push(1, 0.6, SOBRE);
  }
  return { matrizes: Float32Array.from(matrizes), dados: Float32Array.from(dados), cortes: Uint32Array.of(0, dados.length / 3, dados.length / 3), alturas: new Float32Array(4) };
}
const PLANO: MundoDasFolhas = { altura: () => 0, agua: () => false };
const base: PassoDasFolhas = { x: 0, z: 8, noChao: true, ate: 0.8, solta: 1, vento: null };
/** O corpo atravessa em x a `v` u/s; depois `espera` s parado. Devolve o que mudou de lugar. */
function atravessa(v: number, extra: Partial<PassoDasFolhas> = {}, espera = 5, mundo = PLANO) {
  const l = lote(), antes = l.matrizes.slice(), s = new FolhasSoltas(), n = l.dados.length / 3;
  let pico = 0, alto = 0, escritas = 0;
  s.entrar(l, 0, 0, () => { escritas++; });
  for (let x = 3; x < 13; x += v * DT) {
    s.passo(DT, { ...base, ...extra, x }, mundo);
    pico = Math.max(pico, s.voando);
    for (let k = 0; k < s.voando; k++) alto = Math.max(alto, s.matrizes[k * 16 + 13] - SOBRE);
  }
  for (let t = 0; t < espera; t += DT) s.passo(DT, { ...base, ...extra, x: 13 }, mundo);
  const andou = Array.from({ length: n }, (_, i) => ({ dx: l.matrizes[i * 16 + 12] - antes[i * 16 + 12], dz: l.matrizes[i * 16 + 14] - antes[i * 16 + 14], z: antes[i * 16 + 14] - 8 })).filter((d) => Math.hypot(d.dx, d.dz) > 0.01);
  return { l, s, antes, andou, pico, alto, escritas };
}
const media = (v: number[]): number => v.reduce((a, b) => a + b, 0) / v.length;

describe('R32: a folha que o corpo levanta', () => {
  it('vai para fora do corpo e um pouco para trás, sem voar alto, e fica onde pousou', () => {
    const { l, s, andou, alto } = atravessa(5.5);
    expect(andou.length).toBeGreaterThan(150);
    // Só a que estava no caminho.
    expect(Math.max(...andou.map((d) => Math.abs(d.z)))).toBeLessThan(0.75);
    const fora = andou.filter((d) => Math.abs(d.z) > 0.06);
    expect(fora.filter((d) => d.dz * d.z > 0).length / fora.length).toBeGreaterThan(0.85);
    expect(media(andou.map((d) => d.dx))).toBeLessThan(-0.05);
    expect(alto).toBeGreaterThan(0.12);
    expect(alto).toBeLessThan(0.6);
    expect(s.voando).toBe(0);
    const parada = l.matrizes.slice();
    for (let i = 0; i < 120; i++) s.passo(DT, { ...base, x: 13 }, PLANO);
    expect(l.matrizes).toEqual(parada);
  });

  it('pousa deitada, do mesmo tamanho e rente ao chão, também na encosta', () => {
    const mundo: MundoDasFolhas = { altura: (x) => 0.4 * x, agua: () => false };
    const { l, antes } = atravessa(5.5, {}, 6, mundo);
    let provou = 0;
    for (let i = 0; i < l.dados.length / 3; i++) {
      const m = l.matrizes.subarray(i * 16, i * 16 + 16);
      if (Math.hypot(m[12] - antes[i * 16 + 12], m[14] - antes[i * 16 + 14]) < 0.01) continue;
      provou++;
      const [a, b, c] = [0, 4, 8].map((k) => new THREE.Vector3(m[k], m[k + 1], m[k + 2]));
      expect(a.length()).toBeCloseTo(0.2, 4);
      expect(c.length()).toBeCloseTo(0.2, 4);
      expect(Math.abs(b.dot(new THREE.Vector3(-0.4, 1, 0).normalize()))).toBeGreaterThan(0.97);
      expect(m[13]).toBeCloseTo(0.4 * m[12] + SOBRE, 3);
    }
    expect(provou).toBeGreaterThan(100);
  });

  it('andando quase nada: menos folhas, mais perto e mais baixas que correndo', () => {
    const anda = atravessa(0.9), corre = atravessa(5.5);
    const longe = (a: typeof anda): number => media(a.andou.map((d) => Math.hypot(d.dx, d.dz)));
    expect(anda.andou.length).toBeGreaterThan(20);
    expect(anda.andou.length).toBeLessThan(corre.andou.length * 0.75);
    expect(longe(anda)).toBeLessThan(longe(corre) * 0.7);
    expect(anda.alto).toBeLessThan(corre.alto * 0.5);
  });

  it('plana e pousa devagar: a do salto leva de meio a três segundos no ar', () => {
    const l = lote(), s = new FolhasSoltas();
    s.entrar(l, 0, 0, () => {});
    for (let x = 7; x < 8; x += 5.5 * DT) s.passo(DT, { ...base, x }, PLANO);
    const levantadas = s.voando;
    let meia = 0, t = 0;
    for (; s.voando > 0 && t < 6; t += DT) { s.passo(DT, { ...base, x: 8 }, PLANO); if (s.voando > levantadas / 2) meia = t; }
    expect(meia).toBeGreaterThan(0.5);
    expect(t).toBeLessThan(3.5);
  });

  it('molhada, no ar, parada ou antes de cair, não se mexe', () => {
    const seca = atravessa(5.5).andou.length;
    expect(atravessa(5.5, { solta: 0.1 }).andou.length).toBeLessThan(seca * 0.3);
    expect(atravessa(5.5, { solta: 0 }).andou).toEqual([]);
    expect(atravessa(5.5, { noChao: false }).andou).toEqual([]);
    expect(atravessa(5.5, { ate: 0.55 }).andou).toEqual([]);
  });

  it('não entra na água', () => {
    const { l, antes } = atravessa(5.5, {}, 5, { altura: () => 0, agua: (_, z) => z > 8.3 });
    let naBeira = 0;
    for (let i = 0; i < l.dados.length / 3; i++) if (antes[i * 16 + 14] <= 8.25) {
      expect(l.matrizes[i * 16 + 14]).toBeLessThanOrEqual(Math.fround(8.3));
      if (antes[i * 16 + 14] < 8.2 && l.matrizes[i * 16 + 14] > 8.25) naBeira++;
    }
    expect(naBeira).toBeGreaterThan(5);
  });

  it('o lote só é escrito duas vezes por voo, e há um teto no ar', () => {
    const { escritas, andou, pico } = atravessa(5.5);
    // Uma ou outra é levantada mais de uma vez na mesma passagem.
    expect(escritas).toBeGreaterThanOrEqual(andou.length * 2);
    expect(escritas).toBeLessThan(andou.length * 4);
    expect(pico).toBeLessThanOrEqual(MAX_VOANDO);
  });

  it('o mesmo passeio dá o mesmo chão', () => {
    expect(atravessa(4).l.matrizes).toEqual(atravessa(4).l.matrizes);
  });

  it('o chunk que sai com folha no ar a deixa pousada, do tamanho dela', () => {
    const l = lote(), s = new FolhasSoltas();
    s.entrar(l, 0, 0, () => {});
    for (let x = 7; x < 8; x += 5.5 * DT) s.passo(DT, { ...base, x }, PLANO);
    expect(s.voando).toBeGreaterThan(0);
    s.sair(l, 0, 0);
    expect(s.voando).toBe(0);
    for (let i = 0; i < l.dados.length / 3; i++) expect(Math.hypot(...l.matrizes.subarray(i * 16, i * 16 + 3))).toBeCloseTo(0.2, 4);
  });

  it('com o chunk refeito à espera, reage o que está na tela; quando ele sai, o novo; e o novo descartado não o cala', () => {
    const s = new FolhasSoltas(), velho = lote(), novo = lote(), mexidas = [0, 0];
    s.entrar(velho, 0, 0, () => { mexidas[0]++; });
    s.entrar(novo, 0, 0, () => { mexidas[1]++; });
    const passa = (de: number): void => {
      for (let x = de; x < de + 1; x += 5.5 * DT) s.passo(DT, { ...base, x }, PLANO);
      for (let k = 0; k < 300; k++) s.passo(DT, { ...base, x: de + 1 }, PLANO);
    };
    passa(5);
    expect([mexidas[0] > 0, mexidas[1]]).toEqual([true, 0]);
    s.sair(velho, 0, 0);
    passa(7);
    expect(mexidas[1]).toBeGreaterThan(0);
    const outro = lote(), antes = mexidas[1];
    s.entrar(outro, 0, 0, () => {});
    s.sair(outro, 0, 0);
    passa(9);
    expect(mexidas[1]).toBeGreaterThan(antes);
  });

  it('a força é a do corpo, não a da tela: a 60, 90 ou 120 quadros por segundo, o corpo em passos de 1/60', () => {
    for (const v of [0.9, 3.4]) {
      const longe = [60, 90, 120].map((hz) => {
        const l = lote(), antes = l.matrizes.slice(), s = new FolhasSoltas(), dt = 1 / hz;
        s.entrar(l, 0, 0, () => {});
        for (let t = 0; t < 10 / v + 4; t += dt) s.passo(dt, { ...base, x: Math.min(13, 3 + (v * Math.floor(t * 60 + 1e-6)) / 60) }, PLANO);
        const andou = Array.from({ length: l.dados.length / 3 }, (_, i) => Math.hypot(l.matrizes[i * 16 + 12] - antes[i * 16 + 12], l.matrizes[i * 16 + 14] - antes[i * 16 + 14])).filter((d) => d > 0.01);
        return media(andou);
      });
      for (const d of longe) expect(Math.abs(d / longe[0] - 1), `v ${v}: ${longe}`).toBeLessThan(0.3);
    }
  });

  it('a que pousou do outro lado, levantada de novo, parte dali: não espelha de estalo', () => {
    const m: number[] = [], s = new FolhasSoltas();
    matrizDeitada(m, 8, SOBRE, 8.1, 0.7, 0.2, 1, 0.2, 0.1, 0);
    for (let k = 4; k < 12; k++) m[k] = -m[k];
    const pousada = [...m];
    s.entrar({ matrizes: Float32Array.from(m), dados: Float32Array.of(1, 0.6, SOBRE), cortes: Uint32Array.of(0, 1, 1), alturas: new Float32Array(4) }, 0, 0, () => {});
    let x = 7;
    for (; s.voando === 0 && x < 9; x += 5.5 * DT) s.passo(DT, { ...base, x }, PLANO);
    expect(s.voando).toBe(1);
    const cos = [8, 9, 10].reduce((v, k) => v + s.matrizes[k] * pousada[k], 0) / 0.04;
    expect(cos).toBeGreaterThan(0.8);
  });

  it('a que pousou além da divisa do chunk ainda reage', () => {
    const matrizes: number[] = [], s = new FolhasSoltas();
    for (let k = 0; k < 20; k++) matrizDeitada(matrizes, 16.2, SOBRE, 7.9 + k * 0.01, k, 0.2, 1, 0.2, 0, 0);
    const l: LoteFolhas = { matrizes: Float32Array.from(matrizes), dados: Float32Array.from(Array.from({ length: 20 }, () => [1, 0.6, SOBRE]).flat()), cortes: Uint32Array.of(0, 20, 20), alturas: new Float32Array(4) };
    s.entrar(l, 0, 0, () => {});
    let pico = 0;
    for (let x = 14; x < 18; x += 5.5 * DT) { s.passo(DT, { ...base, x }, PLANO); pico = Math.max(pico, s.voando); }
    expect(pico).toBeGreaterThan(5);
  });
});

describe('R32: o vento levanta a folha', () => {
  const vento = (extra: Partial<VentoDoQuadro>): VentoDoQuadro => ({ bandas: new Float32Array(64), base: 0.3, dirX: 1, dirZ: 0, sopro: new Float32Array(8), ...extra });
  const parada = (v: (t: number) => VentoDoQuadro, solta = 1) => {
    const l = lote(), antes = l.matrizes.slice(), s = new FolhasSoltas();
    s.entrar(l, 0, 0, () => {});
    for (let t = 0; t < 8; t += DT) s.passo(DT, { ...base, x: 8, solta, vento: v(t) }, PLANO);
    return Array.from({ length: l.dados.length / 3 }, (_, i) => [l.matrizes[i * 16 + 12] - antes[i * 16 + 12], l.matrizes[i * 16 + 14] - antes[i * 16 + 14], antes[i * 16 + 12] - 8, antes[i * 16 + 14] - 8]).filter((d) => Math.hypot(d[0], d[1]) > 0.01);
  };

  it('o sopro do pulo leva algumas para fora dele, uma vez só; a brisa calma, nenhuma', () => {
    const sopro = (t: number): VentoDoQuadro => vento({ sopro: Float32Array.of(8, 8, 8, 8, t, t < 5 ? 1 : 0, 5.5, 0) });
    const foram = parada(sopro);
    expect(foram.length).toBeGreaterThan(60);
    expect(foram.length).toBeLessThan(700);
    const longe = foram.filter((d) => Math.hypot(d[2], d[3]) > 0.5);
    expect(longe.filter((d) => d[0] * d[2] + d[1] * d[3] > 0).length / longe.length).toBeGreaterThan(0.8);
    expect(parada(() => vento({}))).toEqual([]);
    expect(parada(sopro, 0)).toEqual([]);
  });

  it('a rajada leva uma ou outra no rumo dela, e nenhuma das encharcadas', () => {
    const bandas = new Float32Array(64);
    bandas.set([0, 1, 1e-6, 0]);
    const foram = parada(() => vento({ bandas }));
    expect(foram.length).toBeGreaterThan(8);
    expect(foram.length).toBeLessThan(130);
    expect(media(foram.map((d) => d[0]))).toBeGreaterThan(0.1);
    expect(parada(() => vento({ bandas }), 0)).toEqual([]);
  });
});
