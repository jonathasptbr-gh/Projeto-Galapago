import { describe, expect, it } from 'vitest';
import fonte from '../../dados/estilo.json';
import copia from '../src/data/estilo.json';
import { ESTILO_PADRAO, feixesDoHorario, lerEstilo } from '../src/estilo';

describe('estilo visual (E1–E2)', () => {
  it('dados/estilo.json é igual à cópia do web e lê sem cair no padrão', () => {
    expect(copia).toEqual(fonte);
    const cfg = lerEstilo(fonte);
    expect(cfg).toEqual(ESTILO_PADRAO);
    const raiz = fonte as unknown as Record<string, Record<string, unknown>>;
    expect(Object.keys(raiz.luz).length).toBe(Object.keys(ESTILO_PADRAO.luz).length);
    expect(Object.keys(raiz.pos).length).toBe(Object.keys(ESTILO_PADRAO.pos).length);
    expect(Object.keys(raiz.atmosfera).length).toBe(Object.keys(ESTILO_PADRAO.atmosfera).length);
    expect(Object.keys(raiz.chao).length).toBe(Object.keys(ESTILO_PADRAO.chao).length);
    expect(Object.keys(raiz.ceu).length).toBe(Object.keys(ESTILO_PADRAO.ceu).length);
    expect(Object.keys(raiz.agua).length).toBe(Object.keys(ESTILO_PADRAO.agua).length);
  });

  it('céu e água (E6): cor inválida cai no padrão e número é grampeado', () => {
    const cfg = lerEstilo({ ceu: { horizonte_dia: 'azul', nuvem_sombra: '#ABCDEF' }, agua: { espuma_forca: 3, reflexo: -1 } });
    expect(cfg.ceu.horizonteDia).toBe(ESTILO_PADRAO.ceu.horizonteDia);
    expect(cfg.ceu.nuvemSombra).toBe('#abcdef');
    expect(cfg.agua.espumaForca).toBe(1);
    expect(cfg.agua.reflexo).toBe(0);
    // A3: a nitidez do reflexo é 0–1; fora da faixa é grampeada, ausente cai no padrão.
    expect(lerEstilo({ agua: { reflexo_nitidez: 4 } }).agua.reflexoNitidez).toBe(1);
    expect(lerEstilo({ agua: { reflexo_nitidez: -1 } }).agua.reflexoNitidez).toBe(0);
    expect(lerEstilo({ agua: {} }).agua.reflexoNitidez).toBe(ESTILO_PADRAO.agua.reflexoNitidez);
    expect(lerEstilo({ atmosfera: { nevoa_clima: 7 } }).atmosfera.nevoaClima).toBe(1);
  });

  it('chão (E5): número fora da faixa é grampeado e cor inválida cai no padrão', () => {
    const c = lerEstilo({ chao: { grama_altura: 9, quente: 'x', terra_limiar: -1 } }).chao;
    expect(c.gramaAltura).toBe(1.5);
    expect(c.quente).toBe(ESTILO_PADRAO.chao.quente);
    expect(c.terraLimiar).toBe(0);
  });

  it('estados (E8): matiz por estação tem 4 números 0–1; lista inválida cai no padrão', () => {
    const c = lerEstilo({ chao: { grama_matiz_estacao: [1, 2, -1, 0.5] } }).chao;
    expect(c.gramaMatizEstacao).toEqual([1, 1, 0, 0.5]);
    expect(lerEstilo({ chao: { grama_matiz_estacao: [1, 1] } }).chao.gramaMatizEstacao).toEqual(ESTILO_PADRAO.chao.gramaMatizEstacao);
    const e = lerEstilo({ luz: { hemi_ceu_nublado: 'x' }, pos: { saturacao_nublado: 9, forca_sombra_nublado: -1 } });
    expect(e.luz.hemiCeuNublado).toBe(ESTILO_PADRAO.luz.hemiCeuNublado);
    expect(e.pos.saturacaoNublado).toBe(2);
    expect(e.pos.forcaSombraNublado).toBe(0);
  });

  it('valor ausente ou inválido cai no padrão; número fora da faixa é grampeado', () => {
    const cfg = lerEstilo({ luz: { cor_sol: 'amarelo', envolve: 9 }, pos: { fxaa: 'sim', saturacao: -1 } });
    expect(cfg.luz.corSol).toBe(ESTILO_PADRAO.luz.corSol);
    expect(cfg.luz.envolve).toBe(0.6);
    expect(cfg.pos.fxaa).toBe(true);
    expect(cfg.pos.saturacao).toBe(0);
    const atm = lerEstilo({ atmosfera: { feixes_forca: 5, tilt_retrato: 'x', nevoa_cor: '#ABCDEF' } }).atmosfera;
    expect(atm.feixesForca).toBe(2);
    expect(atm.tiltRetrato).toBe(ESTILO_PADRAO.atmosfera.tiltRetrato);
    expect(atm.nevoaCor).toBe('#abcdef');
    expect(lerEstilo(null)).toEqual(ESTILO_PADRAO);
  });

  it('feixes são discretos com o sol alto e fortes na hora dourada', () => {
    const a = ESTILO_PADRAO.atmosfera;
    const alto = feixesDoHorario(60, a);
    const baixo = feixesDoHorario(5, a);
    expect(alto.fator).toBeCloseTo(a.feixesMeioDia);
    expect(alto.dourado).toBe(0);
    expect(baixo.fator).toBeCloseTo(a.feixesDourado);
    expect(baixo.dourado).toBe(1);
    expect(feixesDoHorario(-5, a).fator).toBe(0);
    const meio = feixesDoHorario(a.feixesDouradoAte * 0.7, a);
    expect(meio.fator).toBeGreaterThan(alto.fator);
    expect(meio.fator).toBeLessThan(baixo.fator);
    expect(alto.nevoa).toBeCloseTo(a.nevoaMeioDia);
    expect(baixo.nevoa).toBe(1);
    expect(feixesDoHorario(-20, a).nevoa).toBeCloseTo(a.nevoaMeioDia);
  });

  it('o visual não tem mais chave: só os números dos dados', () => {
    const cfg = lerEstilo({ padrao: 'antigo' });
    expect(cfg).toEqual(ESTILO_PADRAO);
    expect('padrao' in cfg).toBe(false);
  });
});
