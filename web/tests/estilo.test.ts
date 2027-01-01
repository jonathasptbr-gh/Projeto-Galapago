import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import fonte from '../../dados/estilo.json';
import { Pipeline, TintasDaSombra, type QuadroEstilo } from '../src/render';
import { FORCA_PERTO } from '../src/nevoa_perto';
import { ESTILO_PADRAO, NeveDaVista, corDaTela, feixesDoHorario, lerEstilo, neveNaVista, type CorDaTela, type EstadoDaCor } from '../src/estilo';

describe('estilo visual', () => {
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
    expect(Object.keys(raiz.artistico).length).toBe(Object.keys(ESTILO_PADRAO.artistico).length);
  });

  it('céu e água: cor inválida cai no padrão e número é grampeado', () => {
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

  it('chão: número fora da faixa é grampeado e cor inválida cai no padrão', () => {
    const c = lerEstilo({ chao: { grama_altura: 9, quente: 'x', terra_limiar: -1 } }).chao;
    expect(c.gramaAltura).toBe(1.5);
    expect(c.quente).toBe(ESTILO_PADRAO.chao.quente);
    expect(c.terraLimiar).toBe(0);
  });

  it('estados: matiz por estação tem 4 números 0–1; lista inválida cai no padrão', () => {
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
        [{ neve: 1 }, v(P.exposicao, P.contrasteNeve, P.saturacaoNeve, P.forcaSombraNeve, P.forcaLuzNeve)],
        [{ fechado: 1 }, v(P.exposicaoNublado, P.contrasteNublado, P.saturacaoNublado, P.forcaSombraNublado, P.forcaLuz)],
        [{ noite: 1 }, v(P.exposicao, P.contrasteNoite, P.saturacaoLuaCheia, P.forcaSombraNoite, P.forcaLuz)],
        [{ noite: 1, semLua: 1 }, v(P.exposicao, P.contrasteNoite, P.saturacaoLuaNova, P.forcaSombraNoite, P.forcaLuz)],
      ];
      for (const [q, esperado] of casos) for (const k of Object.keys(esperado) as (keyof CorDaTela)[]) expect(cor(q)[k], `${JSON.stringify(q)} ${k}`).toBeCloseTo(esperado[k], 9);
    });

    it('dois estados juntos: a noite vence o céu fechado, que vence a neve, que vence a hora dourada', () => {
      const semLuz = ({ forcaLuz: _, ...o }: CorDaTela): Omit<CorDaTela, 'forcaLuz'> => o;
      const perto = (a: Partial<EstadoDaCor>, b: Partial<EstadoDaCor>, fora: Partial<CorDaTela> = {}): void => {
        const x = semLuz(cor(a)), y = { ...semLuz(cor(b)), ...fora };
        for (const k of Object.keys(x) as (keyof typeof x)[]) expect(x[k], `${JSON.stringify(a)} ${k}`).toBeCloseTo(y[k], 9);
      };
      // Menos a exposição, que não vê a neve: andar na beira do nevado não clareia nem escurece a tela.
      perto({ dourado: 1, neve: 1 }, { neve: 1 }, { exposicao: P.exposicaoDourado });
      for (const q of [{}, { dourado: 1 }, { fechado: 1 }, { noite: 1 }]) expect(cor({ ...q, neve: 1 }).exposicao).toBe(cor(q).exposicao);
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

    it('a tinta das sombras: cada estado chega à sua, na mesma ordem, e volta à do sol', () => {
      const t = new TintasDaSombra(), saida = new THREE.Color();
      const hex = (q: Partial<EstadoDaCor>): string => `#${t.em({ dourado: 0, neve: 0, fechado: 0, noite: 0, semLua: 0, ...q }, saida).getHexString()}`;
      expect(`#${t.definir(P).getHexString()}`).toBe(P.tintaSombra);
      expect(hex({ dourado: 1 })).toBe(P.tintaSombraDourado);
      expect(hex({ dourado: 1, neve: 1 })).toBe(P.tintaSombraNeve);
      expect(hex({ dourado: 1, fechado: 1 }), 'chuva ao pôr do sol').toBe(P.tintaSombra);
      expect(hex({ dourado: 1, neve: 1, noite: 1 })).toBe(P.tintaSombraNoite);
      expect(hex({})).toBe(P.tintaSombra);
      const meia = t.em({ dourado: 0, neve: 0.5, fechado: 0, noite: 0, semLua: 0 }, saida).b;
      expect(meia).toBeCloseTo((new THREE.Color(P.tintaSombra).b + new THREE.Color(P.tintaSombraNeve).b) / 2, 9);
      // Fria ao sol e na neve, quente na hora dourada.
      for (const [c, fria] of [[P.tintaSombra, true], [P.tintaSombraNeve, true], [P.tintaSombraDourado, false]] as const) {
        const { r, b } = new THREE.Color(c);
        expect(b > r).toBe(fria);
      }
    });

    it('o quadro leva cada valor ao seu uniforme do passe final', () => {
      const nomes = ['uBrumaForca', 'uBrumaIni', 'uBrumaFim', 'uAspecto', 'uExposicao', 'uContraste', 'uSaturacao', 'uForcaSombra', 'uForcaLuz'];
      const u: Record<string, { value: unknown }> = Object.fromEntries(nomes.map((n) => [n, { value: NaN }]));
      for (const n of ['uBrumaCor', 'uLadoCor', 'uTintaSombra']) u[n] = { value: new THREE.Color() };
      u.uLadoDir = { value: new THREE.Vector2() };
      const tintas = new TintasDaSombra();
      tintas.definir(P);
      const falso = { estiloPos: P, uniforms: u, corBruma: new THREE.Color(), corLuzLado: new THREE.Color(), cssW: 1, cssH: 1, tintas, atmosfera: null, corTela: cor({}) };
      const base = { aproximacao: 0, distanciaFoco: 30, luz: new THREE.Color(1, 1, 1), forcaSol: 1, ladoX: 0, ladoY: 0 };
      for (const q of [{}, { dourado: 1 }, { neve: 1 }, { fechado: 0.5, neve: 1 }, { noite: 1, semLua: 0.5 }]) {
        const estado: EstadoDaCor = { dourado: 0, neve: 0, fechado: 0, noite: 0, semLua: 0, ...q };
        Pipeline.prototype.atualizarEstilo.call(falso as never, { ...base, ...estado } as unknown as QuadroEstilo);
        expect({ exposicao: u.uExposicao.value, contraste: u.uContraste.value, saturacao: u.uSaturacao.value, forcaSombra: u.uForcaSombra.value, forcaLuz: u.uForcaLuz.value }).toEqual(cor(q));
        expect((u.uTintaSombra.value as THREE.Color).toArray()).toEqual(tintas.em(estado, new THREE.Color()).toArray());
      }
    });

    it('sem névoa no ar não há bruma nem névoa baixa, e com ela as duas crescem juntas; o desfoque leve fica em qualquer tempo', () => {
      const a = ESTILO_PADRAO.atmosfera;
      const u = new Proxy<Record<string, { value: unknown }>>({}, { get: (o, n: string) => (o[n] ??= { value: new Proxy({}, { get: (_, m) => (m === Symbol.toPrimitive ? () => 0 : () => new THREE.Vector3()) }) }) });
      const tintas = new TintasDaSombra();
      tintas.definir(P);
      const falso = { estiloPos: P, uniforms: u, corBruma: new THREE.Color(), corLuzLado: new THREE.Color(), corNevoa: new THREE.Color(), cssW: 1, cssH: 2, tintas, atmosfera: a, corTela: cor({}), tiltLigado: true, feixesLigados: true, celularDeitado: false };
      const nuvens = { tNuvem: { value: null }, uNuvemOff: { value: new THREE.Vector2() }, uNuvemEscala: { value: 1 } };
      const quadro = (ar: number, nevoa: number, aproximacao = 0): number[] => {
        Pipeline.prototype.atualizarEstilo.call(falso as never, {
          dourado: 1, neve: 0, fechado: 0, noite: 0, semLua: 0, aproximacao, distanciaFoco: 60, focoY: 0, luz: new THREE.Color(1, 1, 1), forcaSol: 1, ladoX: 0, ladoY: 0,
          camera: new THREE.OrthographicCamera(), solDir: new THREE.Vector3(0, 1, 0), feixes: new THREE.Color(), tempo: 0, sombra: { bias: 0, matrix: new THREE.Matrix4() }, nuvens, nublado: 0, fimDoVeu: Infinity, veu: new THREE.Color(), serras: 0, ar, nevoa,
        } as unknown as QuadroEstilo);
        return ['uBrumaForca', 'uNevoaForca', 'uTilt'].map((n) => u[n].value as number);
      };
      const desfoque = a.tiltForca * a.tiltRetrato;
      expect(desfoque).toBeGreaterThan(0);
      expect(quadro(0, 0)).toEqual([0, 0, desfoque]);
      expect(quadro(1, 1)).toEqual([P.brumaForca, a.nevoaForca, desfoque]);
      expect(quadro(0.5, 0.5)).toEqual([P.brumaForca / 2, a.nevoaForca / 2, desfoque]);
      // De perto a bruma alivia.
      expect(quadro(1, 1, 1)[0]).toBeCloseTo(P.brumaForca * FORCA_PERTO);
    });

    it('escreve no objeto do quadro, sem criar outro', () => {
      const saida = { exposicao: 0, contraste: 0, saturacao: 0, forcaSombra: 0, forcaLuz: 0 };
      expect(corDaTela(P, { dourado: 0, neve: 0, fechado: 0, noite: 0, semLua: 0 }, saida)).toBe(saida);
    });
  });

  it('a neve na vista: nada sem neve, cheia com ela em volta ou com meia vista de água, e sem salto na borda', () => {
    expect(neveNaVista(() => 0, 10, -7)).toBe(0);
    expect(neveNaVista(() => 1, 10, -7)).toBe(1);
    // Margem reta, em quatro direções e fora da grade das amostras: meia vista de água ainda é neve cheia.
    for (const a of [0, 0.4, 1.1, 2.9]) {
      const margem = (x: number, z: number): number => (x * Math.cos(a) + z * Math.sin(a) > 0.7 ? 0 : 1);
      const em = (d: number): number => neveNaVista(margem, d * Math.cos(a), d * Math.sin(a));
      expect(em(0)).toBeGreaterThan(0.95);
      expect(em(20)).toBe(0);
      // Com a margem a 8 u, na tela, a cor ainda não foi toda embora; e andando, 25 cm mudam pouco.
      expect(em(8)).toBeGreaterThan(0.02);
      for (let d = -20; d < 20; d += 0.25) expect(Math.abs(em(d + 0.25) - em(d)), `a ${d} u`).toBeLessThan(0.12);
    }
    // Uma mancha só, do tamanho dela, não muda a luz do mundo.
    expect(neveNaVista((x, z) => (Math.hypot(x, z) < 2 ? 1 : 0), 0, 0)).toBe(0);
    let antes = 0;
    for (let k = 0; k <= 1; k += 0.02) { const v = neveNaVista(() => k, 0, 0); expect(v).toBeGreaterThanOrEqual(antes); expect(v - antes).toBeLessThan(0.12); antes = v; }
  });

  it('a cor da neve anda macia com o tempo, e no começo ou depois de um salto já chega certa', () => {
    const so = (v: number) => (): number => v;
    const v = new NeveDaVista();
    expect(v.passo(so(1), 5, 5, 0.016)).toBe(1); // o jogo carregou na neve
    let antes = 1;
    for (let i = 0; i < 60; i++) { const agora = v.passo(so(0), 5 + i * 0.1, 5, 1 / 60); expect(agora).toBeLessThan(antes); expect(antes - agora).toBeLessThan(0.02); antes = agora; }
    expect(antes).toBeGreaterThan(0.4);
    expect(antes).toBeLessThan(0.6);
    expect(v.passo(so(1), 900, 5, 0.016)).toBe(1); // teleporte para a neve
    expect(v.passo(so(0), 5, 5, 0.016)).toBe(0); // e de volta
    for (let i = 0; i < 600; i++) antes = v.passo(so(1), 5, 5, 1 / 60);
    expect(antes).toBeGreaterThan(0.99);
  });

  it('a grama lê como massa: a ponta clareia pouco e um tufo quase não difere do outro', () => {
    const c = ESTILO_PADRAO.chao;
    expect(c.gramaPonta).toBeGreaterThan(c.gramaBase);
    expect(c.gramaBase / c.gramaPonta).toBeGreaterThan(0.6);
    expect(c.gramaVariacao).toBeLessThan(0.1);
    expect(c.grao).toBeLessThan(0.2);
  });

  it('o quadro do jogo mede a neve antes de atualizar o céu, e leva o mesmo valor ao pelo e à tela', () => {
    const main = readFileSync(new URL('../src/main.ts', import.meta.url), 'utf8');
    expect(main).toMatch(/if \(superficie && l\) \{[^}]*ceu\.neve = neveDaVista\.passo\([^}]*real\);\s*\}\s*ceu\.atualizar\(/);
    expect(readFileSync(new URL('../src/mundo_chunks.ts', import.meta.url), 'utf8')).toContain('wolf.pelo = criarEstiloCriatura(');
    expect(main).toContain('jogo.criatura.ator().pelo(ceu.neve, ceu.noiteAgora);');
    expect(main).toMatch(/q\.dourado = hora\.dourado;\s*q\.neve = ceu\.neve;/);
  });

  it('a copa do ARTÍSTICO clareia da base ao topo, e a sombra dele é mais macia e menos preta que a do NATURAL', () => {
    const { artistico: a, luz } = ESTILO_PADRAO;
    expect(a.copaBase).toBeLessThan(a.copaMeio);
    expect(a.copaMeio).toBeLessThan(a.copaTopo);
    expect(a.sombraIntensidade).toBeLessThan(luz.sombraIntensidade);
    // O filtro é em texels: em unidades de mundo ele cresce com o texel do mapa menor.
    expect(a.sombraRaio / a.sombraMapa).toBeGreaterThan(luz.sombraRaio / 4096);
  });

  it('o visual não tem mais chave: só os números dos dados', () => {
    const cfg = lerEstilo({ padrao: 'antigo' });
    expect(cfg).toEqual(ESTILO_PADRAO);
    expect('padrao' in cfg).toBe(false);
  });
});
