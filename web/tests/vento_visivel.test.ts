import { describe, expect, it } from 'vitest';
import dados from '../../dados/vento_visivel.json';
import { dadosDoSopro } from '../src/sim/sopro';
import { RAJADAS_MAX } from '../src/sim/vento_porte';
import { FORCA_QUE_LEVANTA, quantoLevanta, tipoDoChao, ventoNoPonto, type Materia, type VentoDoQuadro } from '../src/sim/vento_visivel';
import { RAJADA_TESTE, SOPRO_PULO_TESTE, rotuloRajadaTeste, rotuloSoproPulo } from '../src/testes_versao';
import { chaoDoVento as chao } from './apoio/chao_do_vento';

/** Uma banda de rajada passando pela origem (`[s, forca, 1 / largura, 0]`). */
function vento(forca: number, base = 0.2, sopro = new Float32Array(8)): VentoDoQuadro {
  const bandas = new Float32Array(RAJADAS_MAX * 4);
  bandas.set([0, forca, 1 / 8.5, 0]);
  return { bandas, base, dirX: 1, dirZ: 0, sopro };
}
/** A escala que o sistema do vento dá à banda, com o clima `c`. */
const escala = (c: number): number => 1.2 * (0.7 + 0.5 * c);
/** Rajada automática do dia limpo e da ventania, e o sopro do pulo: três forças na mesma régua. */
const LIMPO = 0.55 * escala(0.5), VENTANIA = ventoNoPonto(vento(1.1, 1.6), 0, 0).forca, PULO = 2.2;
const MATERIAS = Object.keys(dados.levanta) as Materia[];

describe('quanto o vento levanta', () => {
  it('o dia limpo não levanta nada; a ventania, um pouco; o pulo, que é mais focado, mais que ela', () => {
    expect(LIMPO).toBeLessThan(FORCA_QUE_LEVANTA);
    expect(VENTANIA).toBeGreaterThan(1.2);
    expect(VENTANIA).toBeLessThan(PULO);
    for (const o of MATERIAS) {
      expect(quantoLevanta(o, LIMPO, 0), o).toBe(0);
      expect(quantoLevanta(o, VENTANIA, 0), o).toBeGreaterThan(0.25);
      expect(quantoLevanta(o, PULO, 0), o).toBe(1);
    }
    for (const o of ['poeira', 'pedrinha', 'respingo'] as const) expect(quantoLevanta(o, VENTANIA, 0), o).toBeLessThan(0.9);
  });

  it('cresce com a força e cai com a umidade: o chão encharcado não dá poeira nem ao pulo', () => {
    for (const o of MATERIAS) {
      for (let f = 0, antes = 0; f <= 3; f += 0.1) {
        const q = quantoLevanta(o, f, 0.3);
        expect(q).toBeGreaterThanOrEqual(antes);
        antes = q;
      }
      for (let u = 0, antes = 1; u <= 1; u += 0.05) {
        const q = quantoLevanta(o, PULO, u);
        expect(q).toBeLessThanOrEqual(antes);
        antes = q;
      }
      expect(quantoLevanta(o, Number.NaN, 0)).toBe(0);
    }
    expect(quantoLevanta('poeira', PULO, 0.6)).toBe(0);
    // A água é sempre molhada, e respinga; a folha molhada ainda voa um pouco.
    expect(quantoLevanta('respingo', PULO, 1)).toBe(1);
    expect(quantoLevanta('folha', PULO, 1)).toBeGreaterThan(0);
    expect(quantoLevanta('folha', PULO, 1)).toBeLessThan(0.5);
  });

  it('o chão é o que está à mostra: a terra coberta de grama é planta; a nua, seca ou rocha; neve, nada', () => {
    expect(tipoDoChao(chao({ terra: 1 }))).toBe('seco');
    expect(tipoDoChao(chao({ campo: 1 }))).toBe('seco');
    expect(tipoDoChao(chao({ campo: 1, grama: true }))).toBe('planta');
    expect(tipoDoChao(chao({ mata: 1, grama: true }))).toBe('planta');
    expect(tipoDoChao(chao({ rocha: 1 }))).toBe('rocha');
    expect(tipoDoChao(chao({ rocha: 1, grama: true }))).toBe('planta');
    expect(tipoDoChao(chao({ terra: 1, agua: true }))).toBe('agua');
    expect(tipoDoChao(chao({ terra: 1, neve: 0.9 }))).toBe('nada');
    expect(tipoDoChao(chao({ campo: 1, grama: true, neve: 0.9 }))).toBe('nada');
  });

  it('o sopro do pulo empurra para fora da linha dele, e ganha da rajada mais fraca', () => {
    const d = new Float32Array(8);
    dadosDoSopro(d, { x: -1, y: 0 }, { x: 1, y: 0 }, 0.3, 2.2);
    // Aos 0,3 s a crista está a ~1,8 m da linha.
    const v = vento(0.4, 0.2, d), p = ventoNoPonto(v, 0, 1.8);
    expect(p.sopro).toBe(true);
    expect(p.forca).toBeGreaterThan(1);
    expect(p.dz).toBeGreaterThan(0.9);
    expect(ventoNoPonto(v, 0, -1.8).dz).toBeLessThan(-0.9);
    expect(ventoNoPonto(v, 0, 9)).toMatchObject({ sopro: false, dx: 1, dz: 0 });
    expect(ventoNoPonto({ ...v, dirX: 0 }, 0, 9).forca).toBe(0);
  });

  it('os botões de teste: a RAJADA FORTE levanta no dia limpo e o SOPRO DO PULO tem corrida', () => {
    for (const o of MATERIAS) expect(quantoLevanta(o, RAJADA_TESTE.forca * escala(0.5), 0), o).toBeGreaterThan(0.2);
    expect(rotuloRajadaTeste(0)).toBe('RAJADA FORTE AGORA');
    expect(rotuloRajadaTeste(2)).toBe('RAJADA FORTE AGORA (2)');
    expect(SOPRO_PULO_TESTE.avanco).toBeGreaterThan(1);
    expect(rotuloSoproPulo(0)).toBe('SOPRO DO PULO AGORA');
    expect(rotuloSoproPulo(3)).toBe('SOPRO DO PULO AGORA (3)');
  });
});
