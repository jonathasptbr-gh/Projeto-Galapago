import { describe, expect, it } from 'vitest';
import fonte from '../../dados/estilo.json';
import { ESTILO_PADRAO, corDaTela, feixesDoHorario, lerEstilo, neveNaVista, type CorDaTela, type EstadoDaCor } from '../src/estilo';

describe('estilo visual (E1–E2)', () => {
  it('dados/estilo.json lê sem cair no padrão', () => {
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

  describe('a cor da tela em cada estado do mundo', () => {
    const P = ESTILO_PADRAO.pos;
    const cor = (q: Partial<EstadoDaCor>, p = P): CorDaTela => corDaTela(p, { dourado: 0, neve: 0, fechado: 0, noite: 0, semLua: 0, ...q }, { exposicao: 0, contraste: 0, saturacao: 0, forcaSombra: 0, forcaLuz: 0 });

    it('cada estado puro chega ao seu valor nos dados', () => {
      const v = (exposicao: number, contraste: number, saturacao: number, forcaSombra: number, forcaLuz: number): CorDaTela => ({ exposicao, contraste, saturacao, forcaSombra, forcaLuz });
      const casos: [Partial<EstadoDaCor>, CorDaTela][] = [
        [{}, v(P.exposicao, P.contraste, P.saturacao, P.forcaSombra, P.forcaLuz)],
        [{ dourado: 1 }, v(P.exposicaoDourado, P.contraste, P.saturacao, P.forcaSombraDourado, P.forcaLuz)],
        [{ neve: 1 }, v(P.exposicaoNeve, P.contrasteNeve, P.saturacaoNeve, P.forcaSombraNeve, P.forcaLuzNeve)],
        [{ fechado: 1 }, v(P.exposicaoNublado, P.contrasteNublado, P.saturacaoNublado, P.forcaSombraNublado, P.forcaLuz)],
        [{ noite: 1 }, v(P.exposicao, P.contrasteNoite, P.saturacaoLuaCheia, P.forcaSombraNoite, P.forcaLuz)],
        [{ noite: 1, semLua: 1 }, v(P.exposicao, P.contrasteNoite, P.saturacaoLuaNova, P.forcaSombraNoite, P.forcaLuz)],
      ];
      for (const [q, esperado] of casos) for (const k of Object.keys(esperado) as (keyof CorDaTela)[]) expect(cor(q)[k], `${JSON.stringify(q)} ${k}`).toBeCloseTo(esperado[k], 9);
    });

    it('dois estados juntos: a noite vence o céu fechado, que vence a neve, que vence a hora dourada', () => {
      const semLuz = ({ forcaLuz: _, ...o }: CorDaTela): Omit<CorDaTela, 'forcaLuz'> => o;
      const perto = (a: Partial<EstadoDaCor>, b: Partial<EstadoDaCor>): void => {
        const x = semLuz(cor(a)), y = semLuz(cor(b));
        for (const k of Object.keys(x) as (keyof typeof x)[]) expect(x[k], `${JSON.stringify(a)} ${k}`).toBeCloseTo(y[k], 9);
      };
      perto({ dourado: 1, neve: 1 }, { neve: 1 });
      perto({ dourado: 1, neve: 1, fechado: 1 }, { fechado: 1 });
      perto({ dourado: 1, neve: 1, fechado: 1, noite: 1 }, { noite: 1 });
      // A tinta quente da luz some com a neve em qualquer hora e céu: ela é que deixaria o branco creme.
      for (const q of [{}, { dourado: 1 }, { fechado: 1 }, { noite: 1 }]) expect(cor({ ...q, neve: 1 }).forcaLuz).toBe(P.forcaLuzNeve);
    });

    it('a passagem entre dois estados quaisquer não salta', () => {
      const eixos = ['dourado', 'neve', 'fechado', 'noite', 'semLua'] as const;
      const n = 50;
      for (const eixo of eixos) for (let base = 0; base < 32; base++) {
        const fixo = Object.fromEntries(eixos.map((e, i) => [e, (base >> i) & 1]));
        let antes = cor({ ...fixo, [eixo]: 0 });
        for (let i = 1; i <= n; i++) {
          const agora = cor({ ...fixo, [eixo]: i / n });
          for (const k of Object.keys(agora) as (keyof CorDaTela)[]) expect(Math.abs(agora[k] - antes[k])).toBeLessThanOrEqual(1 / n + 1e-9);
          antes = agora;
        }
      }
    });

    it('escreve no objeto do quadro, sem criar outro', () => {
      const saida = { exposicao: 0, contraste: 0, saturacao: 0, forcaSombra: 0, forcaLuz: 0 };
      expect(corDaTela(P, { dourado: 0, neve: 0, fechado: 0, noite: 0, semLua: 0 }, saida)).toBe(saida);
    });
  });

  it('a neve na vista: nada sem neve, cheia com ela em volta ou com meia vista de água, e sem salto na borda', () => {
    expect(neveNaVista(() => 0, 10, -7)).toBe(0);
    expect(neveNaVista(() => 1, 10, -7)).toBe(1);
    const margem = (x: number): number => (x > 0 ? 0 : 1);
    expect(neveNaVista(margem, 0, 0)).toBe(1);
    expect(neveNaVista(margem, 40, 0)).toBe(0);
    // Uma mancha só, do tamanho dela, não muda a luz do mundo.
    expect(neveNaVista((x, z) => (Math.hypot(x, z) < 2 ? 1 : 0), 0, 0)).toBe(0);
    let antes = 0;
    for (let k = 0; k <= 1; k += 0.02) { const v = neveNaVista(() => k, 0, 0); expect(v).toBeGreaterThanOrEqual(antes); expect(v - antes).toBeLessThan(0.12); antes = v; }
  });

  it('o visual não tem mais chave: só os números dos dados', () => {
    const cfg = lerEstilo({ padrao: 'antigo' });
    expect(cfg).toEqual(ESTILO_PADRAO);
    expect('padrao' in cfg).toBe(false);
  });
});
