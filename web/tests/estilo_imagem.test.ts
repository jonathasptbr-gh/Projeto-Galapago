import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { gravarPreferencia, lerPreferencia, type FonteArmazenamento } from '../src/armazenamento';
import { LEITURA_PADRAO, fragmentoPixel } from '../src/estilo_imagem';
import {
  AUTO,
  CHAVE_IMAGEM,
  DEGRAUS_PIXEL,
  ESCALAS_AUTO,
  afimDeTresPontos,
  alturaEmDegrau,
  anguloEmDegrau,
  dprAuto,
  escalaAuto,
  estadoAutoInicial,
  imagemInicial,
  passoAuto,
  proximaImagem,
  travarNaGrade,
  type EstadoAuto,
} from '../src/sim/imagem';

/** Roda a Automática com o FPS de `fps(t)` em janelas de 0,5 s; devolve a escala a cada janela. */
function rodar(fps: (t: number) => number, segundos: number, e0: EstadoAuto = estadoAutoInicial()): { e: EstadoAuto; escalas: number[] } {
  let e = e0;
  const escalas: number[] = [];
  for (let t = 0; t < segundos; t += 0.5) {
    e = passoAuto(e, fps(t), 0.5);
    escalas.push(escalaAuto(e));
  }
  return { e, escalas };
}

function memoria(): FonteArmazenamento {
  const m = new Map<string, string>();
  const s = { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) };
  return () => s;
}

describe('opção de imagem: escolha e preferência', () => {
  it('sem escolha (ou com lixo) é Normal; o botão anda em ciclo', () => {
    expect(imagemInicial(null)).toBe('normal');
    expect(imagemInicial('pixel4')).toBe('normal');
    expect(imagemInicial('pixel3')).toBe('pixel3');
    expect(imagemInicial('auto')).toBe('auto');
    expect(proximaImagem('normal')).toBe('pixel3');
    expect(proximaImagem('pixel3')).toBe('auto');
    expect(proximaImagem('auto')).toBe('normal');
  });

  it('a escolha gravada volta ao reabrir; sem armazenamento, Normal', () => {
    const fonte = memoria();
    expect(gravarPreferencia(CHAVE_IMAGEM, 'auto', fonte)).toBe(true);
    expect(imagemInicial(lerPreferencia(CHAVE_IMAGEM, fonte))).toBe('auto');
    gravarPreferencia(CHAVE_IMAGEM, 'pixel3', fonte);
    expect(imagemInicial(lerPreferencia(CHAVE_IMAGEM, fonte))).toBe('pixel3');
    const quebrado: FonteArmazenamento = () => {
      throw new Error('SecurityError');
    };
    expect(gravarPreferencia(CHAVE_IMAGEM, 'auto', quebrado)).toBe(false);
    expect(imagemInicial(lerPreferencia(CHAVE_IMAGEM, quebrado))).toBe('normal');
  });
});

describe('Automática (D-L2): DPR e escala de render', () => {
  it('teto do DPR no da tela, nunca abaixo de 1', () => {
    expect(dprAuto(2, 3)).toBe(2);
    expect(dprAuto(2, 1)).toBe(1);
    expect(dprAuto(1.5, 1.25)).toBe(1.25);
    expect(dprAuto(2, 0.8)).toBe(1);
    expect(dprAuto(2, NaN)).toBe(1);
  });

  it('com FPS bom fica no cheio; com FPS baixo desce degrau a degrau até a meia e para', () => {
    expect(rodar(() => 60, 60).escalas.every((s) => s === 100)).toBe(true);
    const { escalas } = rodar(() => 30, 60);
    expect(escalas[escalas.length - 1]).toBe(50);
    expect(Math.min(...escalas)).toBe(ESCALAS_AUTO[ESCALAS_AUTO.length - 1]);
    // Desce só depois de assentar (2 s) e 3 s seguidos abaixo de 45.
    const primeiraDescida = escalas.findIndex((s) => s < 100);
    expect((primeiraDescida + 1) * 0.5).toBe(AUTO.assentar + AUTO.segundosBaixo);
    // Um degrau por vez, nunca pula.
    for (let i = 1; i < escalas.length; i++) expect(ESCALAS_AUTO.indexOf(escalas[i]) - ESCALAS_AUTO.indexOf(escalas[i - 1])).toBeLessThanOrEqual(1);
  });

  it('histerese: entre 45 e 56 fica onde está; um tranco curto não derruba', () => {
    const meio = rodar(() => 50, 120);
    expect(meio.escalas.every((s) => s === 100)).toBe(true);
    // 2 s abaixo de 45 a cada 10 s: nunca soma 3 s seguidos.
    const trancos = rodar((t) => (t % 10 < 2 ? 30 : 60), 120);
    expect(trancos.escalas.every((s) => s === 100)).toBe(true);
  });

  it('volta a subir quando sobra, um degrau por vez', () => {
    const baixo = rodar(() => 30, 40).e;
    expect(escalaAuto(baixo)).toBe(50);
    const { escalas } = rodar(() => 60, 120, baixo);
    expect(escalas[escalas.length - 1]).toBe(100);
    const primeiraSubida = escalas.findIndex((s) => s > 50);
    // Já assentado no degrau de baixo: sobe depois de `segundosSobra` seguidos de sobra.
    expect((primeiraSubida + 1) * 0.5).toBe(AUTO.segundosSobra);
  });

  it('aparelho que não aguenta o degrau de cima não fica pulando: a espera dobra', () => {
    // FPS depende da escala: 100% → 38 fps, 85% ou menos → 60 fps.
    let e = estadoAutoInicial();
    let trocas = 0;
    let antes = escalaAuto(e);
    for (let t = 0; t < 300; t += 0.5) {
      e = passoAuto(e, escalaAuto(e) > 85 ? 38 : 60, 0.5);
      if (escalaAuto(e) !== antes) trocas++;
      antes = escalaAuto(e);
    }
    // Sem a recaída: desceria e subiria a cada ~15 s (~40 trocas em 300 s).
    expect(trocas).toBeLessThanOrEqual(14);
    expect(e.esperaSubir).toBe(AUTO.sobraMax);
    expect(escalaAuto(e)).toBeGreaterThanOrEqual(85);
  });

  it('determinística e sem mutar a entrada; janela inválida não conta', () => {
    const e = estadoAutoInicial();
    const a = passoAuto(e, 30, 0.5);
    expect(e).toEqual(estadoAutoInicial());
    expect(passoAuto(e, 30, 0.5)).toEqual(a);
    expect(passoAuto(e, NaN, 0.5)).toEqual(e);
    expect(passoAuto(e, 30, 0)).toEqual(e);
  });
});

describe('Pixel 1/3: câmera em degraus', () => {
  it('posição travada cai no texel de baixo e o resto fica entre 0 e 1', () => {
    const g = travarNaGrade(10.3, 0.25);
    expect(g.indice).toBe(41);
    expect(g.travada).toBeCloseTo(10.25, 9);
    expect(g.resto).toBeCloseTo(0.2, 9);
    const n = travarNaGrade(-0.1, 0.25);
    expect(n.indice).toBe(-1);
    expect(n.resto).toBeCloseTo(0.6, 9);
  });

  it('giro em degraus com histerese: não troca de degrau num tremor em volta da fronteira', () => {
    const passo = DEGRAUS_PIXEL.giro;
    expect(anguloEmDegrau(0.3 * passo, null, passo)).toBe(0);
    expect(anguloEmDegrau(0.6 * passo, null, passo)).toBeCloseTo(passo, 12);
    // Já no degrau 0: 0,6 e 0,74 do degrau ainda ficam nele; 0,8 troca.
    expect(anguloEmDegrau(0.6 * passo, 0, passo)).toBe(0);
    expect(anguloEmDegrau(0.74 * passo, 0, passo)).toBe(0);
    expect(anguloEmDegrau(0.8 * passo, 0, passo)).toBeCloseTo(passo, 12);
    // Atravessando ±π: a diferença é a curta.
    const q = Math.round(Math.PI / passo) * passo;
    expect(anguloEmDegrau(-Math.PI + 0.001, q, passo)).toBe(q);
    // Num giro contínuo, cada degrau dura vários quadros.
    let atual: number | null = null;
    let trocas = 0;
    for (let i = 0; i <= 300; i++) {
      const v = anguloEmDegrau(i * 0.01 * passo * 10, atual, passo);
      if (atual !== null && v !== atual) trocas++;
      atual = v;
    }
    // 0 → 30 degraus em 300 quadros: 30 trocas, uma a cada 10 quadros.
    expect(trocas).toBe(30);
  });

  it('altura da vista em degraus: sempre cobre a tela e não troca à toa', () => {
    const r = DEGRAUS_PIXEL.zoom;
    for (const h of [8, 9.3, 12, 18.75, 25]) {
      const q = alturaEmDegrau(h, null);
      expect(q).toBeGreaterThanOrEqual(h);
      expect(q).toBeLessThan(h * r + 1e-9);
    }
    const q = alturaEmDegrau(18.75, null);
    expect(alturaEmDegrau(q / 1.1, q)).toBe(q);
    expect(alturaEmDegrau(q * 1.0001, q)).toBeGreaterThan(q);
  });

  it('afim de três pontos: recupera rotação, escala e deslocamento', () => {
    const M = { a: 2 * Math.cos(0.1), b: -2 * Math.sin(0.1), c: 3 * Math.sin(0.1), d: 3 * Math.cos(0.1), tx: 5, ty: -7 };
    const ap = (p: [number, number]): [number, number] => [M.a * p[0] + M.b * p[1] + M.tx, M.c * p[0] + M.d * p[1] + M.ty];
    const de: [number, number][] = [[0.5, 0.5], [0.7, 0.45], [0.48, 0.9]];
    const af = afimDeTresPontos(de, de.map(ap))!;
    for (const k of ['a', 'b', 'c', 'd', 'tx', 'ty'] as const) expect(af[k]).toBeCloseTo(M[k], 9);
    expect(afimDeTresPontos([[0, 0], [1, 1], [2, 2]], de)).toBeNull();
  });

  it('o trecho do passe final que o pixel troca continua no render.ts', () => {
    const fonte = readFileSync(new URL('../src/render.ts', import.meta.url), 'utf8');
    expect(fonte.split(LEITURA_PADRAO).length - 1).toBe(1);
    expect(fonte.split('varying vec2 vUv;').length - 1).toBeGreaterThanOrEqual(1);
    const base = `varying vec2 vUv;\nvoid main(){ ${LEITURA_PADRAO} }`;
    const f = fragmentoPixel(base);
    expect(f).toContain('uniform vec4 uPixM;');
    expect(f).not.toContain('fxaa(');
  });
});
