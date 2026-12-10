import { describe, expect, it } from 'vitest';
import fonte from '../../dados/estilo.json';
import copia from '../src/data/estilo.json';
import { ESTILO_PADRAO, estiloInicial, lerEstilo } from '../src/estilo';

describe('estilo visual (E1–E2)', () => {
  it('dados/estilo.json é igual à cópia do web e lê sem cair no padrão', () => {
    expect(copia).toEqual(fonte);
    const cfg = lerEstilo(fonte);
    expect(cfg).toEqual(ESTILO_PADRAO);
    const raiz = fonte as unknown as Record<string, Record<string, unknown>>;
    expect(Object.keys(raiz.luz).length).toBe(Object.keys(ESTILO_PADRAO.luz).length);
    expect(Object.keys(raiz.pos).length).toBe(Object.keys(ESTILO_PADRAO.pos).length);
    expect(Object.keys(raiz.atmosfera).length).toBe(Object.keys(ESTILO_PADRAO.atmosfera).length);
  });

  it('valor ausente ou inválido cai no padrão; número fora da faixa é grampeado', () => {
    const cfg = lerEstilo({ padrao: 'x', luz: { cor_sol: 'amarelo', envolve: 9 }, pos: { fxaa: 'sim', saturacao: -1 } });
    expect(cfg.padrao).toBe('novo');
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

  it('URL vence a escolha salva, que vence o padrão', () => {
    expect(estiloInicial('?estilo=antigo', 'novo', 'novo')).toBe('antigo');
    expect(estiloInicial('?semente=42', 'antigo', 'novo')).toBe('antigo');
    expect(estiloInicial('', null, 'novo')).toBe('novo');
    expect(estiloInicial('?estilo=roxo', 'lixo', 'antigo')).toBe('antigo');
  });
});
