import { describe, expect, it } from 'vitest';
import { ESCALA_RES_PADRAO, PERFIS, dprComEscala, escalaResolucao } from '../src/qualidade';

describe('escala de resolução (slider)', () => {
  it('sem preferência ou com lixo volta ao padrão 100 %', () => {
    for (const v of [null, undefined, '', '  ', 'abc', NaN, {}]) {
      expect(escalaResolucao(v)).toBe(ESCALA_RES_PADRAO);
    }
    expect(ESCALA_RES_PADRAO).toBe(1);
  });

  it('prende entre 50 % e 100 %', () => {
    expect(escalaResolucao(0.1)).toBe(0.5);
    expect(escalaResolucao('2')).toBe(1);
    expect(escalaResolucao(-3)).toBe(0.5);
  });

  it('arredonda ao passo de 5 %', () => {
    expect(escalaResolucao('0.75')).toBe(0.75);
    expect(escalaResolucao(0.77)).toBe(0.75);
    expect(escalaResolucao(0.78)).toBe(0.8);
  });

  it('100 % não muda o dpr de nenhum perfil', () => {
    for (const p of Object.values(PERFIS)) {
      expect(dprComEscala(p.dpr, 1)).toBe(p.dpr);
    }
  });

  it('75 % na ALTA dá o 1,5× medido no aparelho', () => {
    expect(dprComEscala(2, 0.75)).toBe(1.5);
    expect(dprComEscala(2, 0.5)).toBe(1);
  });

  it('nunca desce de 0,5', () => {
    expect(dprComEscala(0.75, 0.5)).toBe(0.5);
  });
});
