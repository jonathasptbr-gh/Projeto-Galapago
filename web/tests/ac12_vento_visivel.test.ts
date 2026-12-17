import { describe, expect, it } from 'vitest';
import {
  LIMIAR_RAJADA, MAX_LINHAS, MAX_PARTICULAS, PONTOS_LINHA, RAJADA_CHEIA, TIPO_FOLHA, TIPO_GOTA, TIPO_POEIRA,
  VentoVisivel, corDaFolha, intensidadeDaRajada, intensidadeDoSopro, tipoDoChao, ventoVisivelEm,
  type AmostraChao, type QuadroVentoVisivel, type VentoDoQuadro,
} from '../src/sim/vento_visivel';
import { RAJADAS_MAX } from '../src/sim/vento_porte';
import { dadosDoSopro } from '../src/sim/sopro';
import {
  PENDULO_CALMA, PORTE_CORTINA, amplitudeDaCortina, atrasoDaMecha, balancoDaCortina, soproNaCortina, vaivemDaCortina,
} from '../src/sim/pendulo';
import { OTIM } from '../src/otim';
import { RAJADA_TESTE, TESTES_LIGA_DESLIGA, rotuloRajadaTeste } from '../src/testes_versao';

/** Uma banda de rajada no shader da grama passando pela origem (`[s, forca, dx, dz]`, largura 8,5). */
function bandas(forca: number): Float32Array {
  const b = new Float32Array(RAJADAS_MAX * 4);
  b[0] = 0;
  b[1] = forca;
  b[2] = 1 / 8.5;
  b[3] = 0;
  return b;
}

function vento(forca: number, base = 0.2, sopro = new Float32Array(8)): VentoDoQuadro {
  return { bandas: bandas(forca), base, dirX: 1, dirZ: 0, sopro };
}

const chao = (o: Partial<AmostraChao>): AmostraChao => ({
  agua: false, y: 0, terra: 0, rocha: 0, mata: 0, campo: 0, umidade: 0, neve: 0, copa: 0, ...o,
});

function quadro(v: VentoDoQuadro, extra: Partial<QuadroVentoVisivel> = {}): QuadroVentoVisivel {
  return { dt: 1 / 60, focoX: 0, focoZ: 0, vento: v, posicaoEstacao: 1, ligado: true, ...extra };
}

describe('AC12 — vento visível', () => {
  it('limiar da rajada: a brisa e a rajada do dia limpo ficam limpas; a forte aparece', () => {
    // Rajada automática do dia limpo: 0,55 × (0,7..1) × 1,2 × (0,7 + 0,5 × 0,5) ≤ 0,63.
    const limpoMax = 0.55 * 1.2 * (0.7 + 0.5 * 0.5);
    expect(limpoMax).toBeLessThan(LIMIAR_RAJADA);
    expect(intensidadeDaRajada(limpoMax, 0)).toBe(0);
    expect(intensidadeDaRajada(0, 0)).toBe(0);
    expect(intensidadeDaRajada(LIMIAR_RAJADA, 0)).toBe(0);
    expect(intensidadeDaRajada(RAJADA_CHEIA, 0)).toBe(1);
    expect(intensidadeDaRajada(0.9, 0)).toBeGreaterThan(0);
    // Crescente; o vento forte de fundo soma (tempestade com rajada passa inteira).
    let antes = -1;
    for (let r = 0; r <= 1.3; r += 0.05) {
      const i = intensidadeDaRajada(r, 0);
      expect(i).toBeGreaterThanOrEqual(antes);
      antes = i;
    }
    expect(intensidadeDaRajada(0.7, 0.75)).toBe(1);
    // A tempestade (parte forte ~0,75) entre as rajadas fica limpa.
    expect(intensidadeDaRajada(0.2, 0.75)).toBe(0);
    // Sopro: nada fraco, inteiro no forte; NaN não acende.
    expect(intensidadeDoSopro(0.05)).toBe(0);
    expect(intensidadeDoSopro(2.2)).toBe(1);
    expect(intensidadeDaRajada(Number.NaN, Number.NaN)).toBe(0);
  });

  it('na calmaria nada nasce e o chão nem é consultado', () => {
    const s = new VentoVisivel(1);
    let consultas = 0;
    for (let i = 0; i < 600; i++) s.atualizar(quadro(vento(0.5)), () => (consultas++, chao({ terra: 1 })));
    expect(consultas).toBe(0);
    expect(s.linhasVivas + s.particulasVivas).toBe(0);
  });

  it('o pool tem teto: o vento forte sem parar nunca passa do orçamento', () => {
    const s = new VentoVisivel(2);
    let maxL = 0, maxP = 0;
    for (let i = 0; i < 1200; i++) {
      s.atualizar(quadro(vento(1.5, 2), { dt: 0.05 }), () => chao({ terra: 1 }));
      maxL = Math.max(maxL, s.linhasVivas);
      maxP = Math.max(maxP, s.particulasVivas);
    }
    expect(maxL).toBeGreaterThan(0);
    expect(maxL).toBeLessThanOrEqual(MAX_LINHAS);
    expect(maxP).toBeGreaterThan(0);
    expect(maxP).toBeLessThanOrEqual(MAX_PARTICULAS);
    // A metade do orçamento (BAIXA) segura a metade.
    const b = new VentoVisivel(3);
    for (let i = 0; i < 1200; i++) {
      b.atualizar(quadro(vento(1.5, 2), { dt: 0.05, orcamento: 0.5 }), () => chao({ terra: 1 }));
      expect(b.linhasVivas).toBeLessThanOrEqual(MAX_LINHAS / 2);
      expect(b.particulasVivas).toBeLessThanOrEqual(MAX_PARTICULAS / 2);
    }
    // Os buffers do desenho têm o tamanho do pool; as linhas somem em < 1 s.
    const pos = new Float32Array(MAX_LINHAS * PONTOS_LINHA * 3);
    const outro = new Float32Array(MAX_LINHAS * PONTOS_LINHA * 3);
    const alfa = new Float32Array(MAX_LINHAS * PONTOS_LINHA);
    expect(s.preencherLinhas(pos, outro, alfa)).toBe(s.linhasVivas);
    for (let i = 0; i < 60; i++) s.atualizar(quadro(vento(0)), () => chao({ terra: 1 }));
    expect(s.linhasVivas).toBe(0);
    // Desligado: tudo some na hora.
    s.atualizar(quadro(vento(1.5, 2)), () => chao({ terra: 1 }));
    s.atualizar(quadro(vento(1.5, 2), { ligado: false }), () => chao({ terra: 1 }));
    expect(s.linhasVivas + s.particulasVivas).toBe(0);
  });

  it('poeira só do chão seco: nunca da grama alta, da água, do chão úmido ou da neve', () => {
    expect(tipoDoChao(chao({ terra: 1 }))).toBe('seco');
    expect(tipoDoChao(chao({ terra: 0.6, rocha: 0.4 }))).toBe('seco');
    expect(tipoDoChao(chao({ terra: 0.4, campo: 0.6 }))).toBe('planta');
    expect(tipoDoChao(chao({ campo: 1 }))).toBe('planta');
    expect(tipoDoChao(chao({ terra: 1, agua: true }))).toBe('agua');
    expect(tipoDoChao(chao({ terra: 1, umidade: 0.8 }))).not.toBe('seco');
    expect(tipoDoChao(chao({ terra: 1, neve: 0.9 }))).toBe('nada');
    expect(tipoDoChao(chao({ rocha: 1 }))).toBe('nada');
    const rodar = (c: AmostraChao): number[] => {
      const s = new VentoVisivel(5);
      for (let i = 0; i < 600; i++) s.atualizar(quadro(vento(1.5, 2), { dt: 0.05 }), () => c);
      return [...s.nascidasPorTipo];
    };
    const grama = rodar(chao({ campo: 1 }));
    expect(grama[TIPO_POEIRA]).toBe(0);
    expect(grama[TIPO_FOLHA]).toBeGreaterThan(0);
    const agua = rodar(chao({ agua: true, terra: 1 }));
    expect(agua[TIPO_POEIRA]).toBe(0);
    expect(agua[TIPO_GOTA]).toBeGreaterThan(0);
    const seco = rodar(chao({ terra: 1 }));
    expect(seco[TIPO_POEIRA]).toBeGreaterThan(0);
    expect(seco[TIPO_FOLHA] + seco[TIPO_GOTA]).toBe(0);
  });

  it('a cor da folha segue a estação: verde no verão, alaranjada no outono', () => {
    for (const k of [0.1, 0.5, 0.9]) {
      const verao = corDaFolha(1, k);
      expect(verao[1]).toBeGreaterThan(verao[0]);
      expect(verao[1]).toBeGreaterThan(verao[2]);
      const outono = corDaFolha(2, k);
      expect(outono[0]).toBeGreaterThan(outono[1]);
      expect(outono[1]).toBeGreaterThan(outono[2]);
    }
    // Na virada (verão → outono a 50 %) a cor fica no meio: contínua.
    const meio = corDaFolha(1.5, 0.1);
    const a = corDaFolha(1, 0.1), b = corDaFolha(2, 0.1);
    for (let c = 0; c < 3; c++) expect(meio[c]).toBeCloseTo((a[c] + b[c]) / 2, 6);
    // As folhas que nascem levam a cor da estação do quadro.
    const s = new VentoVisivel(9);
    for (let i = 0; i < 300; i++) s.atualizar(quadro(vento(1.5, 2), { posicaoEstacao: 2, dt: 0.05 }), () => chao({ campo: 1 }));
    let vistas = 0;
    for (let i = 0; i < MAX_PARTICULAS; i++) {
      if (s.tipoDaParticula(i) !== TIPO_FOLHA) continue;
      const [r, g] = s.corDaParticula(i);
      expect(r).toBeGreaterThan(g);
      vistas++;
    }
    expect(vistas).toBeGreaterThan(0);
  });

  it('o sopro do bote acende o vento visível, para fora da linha do bote', () => {
    const d = new Float32Array(8);
    dadosDoSopro(d, { x: -1, y: 0 }, { x: 1, y: 0 }, 0.3, 2.2);
    const v = vento(0, 0.2, d);
    // A crista anda a 3,2 m/s: aos 0,3 s ela está a ~1 m da linha.
    const p = ventoVisivelEm(v, 0, 1);
    expect(p.i).toBeGreaterThan(0.5);
    expect(p.dz).toBeGreaterThan(0.9);
    expect(ventoVisivelEm(v, 0, -1).dz).toBeLessThan(-0.9);
    expect(ventoVisivelEm(v, 0, 9).i).toBe(0);
  });

  it('o salgueiro pendula sempre e a amplitude cresce com o vento', () => {
    // Amplitude: nunca zero, cresce com a rajada, o vento forte e o sopro.
    expect(amplitudeDaCortina(0.2, 0, 0)).toBeCloseTo(PENDULO_CALMA, 9);
    expect(amplitudeDaCortina(0.2, 0.5, 0)).toBeGreaterThan(amplitudeDaCortina(0.2, 0, 0));
    expect(amplitudeDaCortina(0.2, 1.2, 0)).toBeGreaterThan(amplitudeDaCortina(0.2, 0.5, 0));
    expect(amplitudeDaCortina(1.8, 0, 0)).toBeGreaterThan(amplitudeDaCortina(0.2, 0, 0));
    expect(amplitudeDaCortina(0.2, 0, 2)).toBeGreaterThan(amplitudeDaCortina(0.2, 0, 0));
    const l = 3;
    const varredura = (forca: number, rajada: number): { min: number; max: number } => {
      let min = Infinity, max = -Infinity;
      for (let t = 0; t < 30; t += 0.05) {
        const x = balancoDaCortina(l, l, forca, t, 0, 1.1, rajada).x;
        min = Math.min(min, x);
        max = Math.max(max, x);
        expect(Math.abs(x)).toBeLessThanOrEqual(PORTE_CORTINA.teto + 1e-9);
      }
      return { min, max };
    };
    // Na brisa (fora de sopro de brisa) ela vai e VOLTA, devagar e curto.
    const calma = varredura(0.2, 0);
    expect(calma.max - calma.min).toBeGreaterThan(0.15);
    expect(calma.min).toBeLessThan(0);
    // Na rajada o vaivém é bem maior.
    const forte = varredura(0.2, 1.2);
    expect(forte.max - forte.min).toBeGreaterThan(2 * (calma.max - calma.min));
    // Mechas com fases diferentes não andam juntas (o atraso entre elas).
    expect(vaivemDaCortina(l, 0.2, 5, 0.2)).not.toBeCloseTo(vaivemDaCortina(l, 0.2, 5, 2.6), 3);
    // O sopro: para fora da linha do bote, com atraso por mecha.
    const d = new Float32Array(8);
    dadosDoSopro(d, { x: -1, y: 0 }, { x: 1, y: 0 }, 0.45, 2.2);
    const s1 = soproNaCortina(d, 0, 1.2, l, 0.3);
    expect(s1.z).toBeGreaterThan(0);
    expect(atrasoDaMecha(0.3)).not.toBeCloseTo(atrasoDaMecha(3.5), 3);
    expect(soproNaCortina(d, 0, 1.2, l, 3.5).z).not.toBeCloseTo(s1.z, 4);
    // Antes do atraso a mecha ainda não sentiu o sopro.
    const cedo = new Float32Array(8);
    dadosDoSopro(cedo, { x: -1, y: 0 }, { x: 1, y: 0 }, 0.01, 2.2);
    expect(soproNaCortina(cedo, 0, 1.2, l, 0.3)).toEqual({ x: 0, z: 0 });
  });

  it('botões: VENTO VISÍVEL liga e desliga e a RAJADA FORTE passa do limiar no dia limpo', () => {
    const t = TESTES_LIGA_DESLIGA.find((x) => x.botao === 'testeVentoVisivel');
    expect(t).toBeDefined();
    const alvo = { nitidez: 1, fxaaForcado: false };
    expect(OTIM.ventoVisivel).toBe(true);
    t!.escrever(alvo, false);
    expect(OTIM.ventoVisivel).toBe(false);
    t!.escrever(alvo, true);
    expect(t!.ler(alvo)).toBe(true);
    // No limpo (clima 0,5) a banda sai × 1,2 × (0,7 + 0,25) do `main`.
    expect(RAJADA_TESTE.forca * 1.2 * (0.7 + 0.5 * 0.5)).toBeGreaterThan(RAJADA_CHEIA);
    expect(rotuloRajadaTeste(0)).toBe('RAJADA FORTE AGORA');
    expect(rotuloRajadaTeste(2)).toBe('RAJADA FORTE AGORA (2)');
  });
});
