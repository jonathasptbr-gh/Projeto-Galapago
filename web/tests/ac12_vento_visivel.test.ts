import { describe, expect, it } from 'vitest';
import {
  LIMIAR_RAJADA, MAX_PARTICULAS, RAJADA_CHEIA, TIPO_GOTA, TIPO_POEIRA,
  VentoVisivel, corDaFolha, intensidadeDaRajada, intensidadeDoSopro, tipoDoChao, ventoVisivelEm,
  type AmostraChao, type QuadroVentoVisivel, type VentoDoQuadro,
} from '../src/sim/vento_visivel';
import { RAJADAS_MAX } from '../src/sim/vento_porte';
import { dadosDoSopro } from '../src/sim/sopro';
import { RAJADA_TESTE, SOPRO_PULO_TESTE, rotuloRajadaTeste, rotuloSoproPulo } from '../src/testes_versao';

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
  return { dt: 1 / 60, focoX: 0, focoZ: 0, vento: v, ...extra };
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
    expect(s.particulasVivas).toBe(0);
  });

  it('o pool tem teto: o vento forte sem parar nunca passa do orçamento', () => {
    const s = new VentoVisivel(2);
    let maxP = 0;
    for (let i = 0; i < 1200; i++) {
      s.atualizar(quadro(vento(1.5, 2), { dt: 0.05 }), () => chao({ terra: 1 }));
      maxP = Math.max(maxP, s.particulasVivas);
    }
    expect(maxP).toBeGreaterThan(0);
    expect(maxP).toBeLessThanOrEqual(MAX_PARTICULAS);
    // A metade do orçamento (BAIXA) segura a metade.
    const b = new VentoVisivel(3);
    for (let i = 0; i < 1200; i++) {
      b.atualizar(quadro(vento(1.5, 2), { dt: 0.05, orcamento: 0.5 }), () => chao({ terra: 1 }));
      expect(b.particulasVivas).toBeLessThanOrEqual(MAX_PARTICULAS / 2);
    }
    // Passado o vento, o ar limpa.
    for (let i = 0; i < 120; i++) s.atualizar(quadro(vento(0)), () => chao({ terra: 1 }));
    expect(s.particulasVivas).toBe(0);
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
    expect(grama).toEqual([0, 0]);
    const agua = rodar(chao({ agua: true, terra: 1 }));
    expect(agua[TIPO_POEIRA]).toBe(0);
    expect(agua[TIPO_GOTA]).toBeGreaterThan(0);
    const seco = rodar(chao({ terra: 1 }));
    expect(seco[TIPO_POEIRA]).toBeGreaterThan(0);
    expect(seco[TIPO_GOTA]).toBe(0);
  });

  it('a poeira do sopro sai para fora na velocidade da frente e perde o embalo; a da rajada não', () => {
    const seco = chao({ terra: 1 }), pos = new Float32Array(MAX_PARTICULAS * 3), cor = new Float32Array(MAX_PARTICULAS * 4), tam = new Float32Array(MAX_PARTICULAS);
    /** Por poeira: a velocidade horizontal ao nascer e ~0,6 s depois, e quanto ela andou para fora da origem. */
    const rodar = (v: (t: number) => VentoDoQuadro): { v0: number; v1: number; fora: number; quando: number }[] => {
      const s = new VentoVisivel(5), rastro: { x: number; z: number }[][] = [], quando: number[] = [];
      for (let i = 0; i < 150; i++) {
        s.atualizar(quadro(i < 100 ? v(i / 60) : vento(0)), () => seco);
        s.preencherParticulas(pos, cor, tam);
        for (let k = 0; k < MAX_PARTICULAS; k++) if (tam[k] > 0) {
          if (!rastro[k]) quando[k] = i / 60;
          (rastro[k] ??= []).push({ x: pos[k * 3], z: pos[k * 3 + 2] });
        }
      }
      const vel = (l: { x: number; z: number }[], i: number): number => Math.hypot(l[i + 1].x - l[i].x, l[i + 1].z - l[i].z) * 60;
      return Object.entries(rastro).filter(([, l]) => l.length > 42).map(([k, l]) => ({
        v0: vel(l, 0), v1: vel(l, 36), fora: Math.hypot(l[36].x, l[36].z) - Math.hypot(l[0].x, l[0].z), quando: quando[+k],
      }));
    };
    const media = (l: number[]): number => l.reduce((a, b) => a + b, 0) / l.length;
    const sopro = rodar((t) => {
      const d = new Float32Array(8);
      dadosDoSopro(d, { x: 0, y: 0 }, { x: 0, y: 0 }, t, 2.2);
      return vento(0, 0, d);
    });
    expect(sopro.length).toBeGreaterThan(10);
    for (const p of sopro) expect(p.v1).toBeLessThan(0.3 * p.v0);
    // Quase todas: a volta fraca atrás da crista (`SOPRO_VOLTA`) puxa uma ou outra para dentro.
    expect(sopro.filter((p) => p.fora > 0).length / sopro.length).toBeGreaterThan(0.95);
    const cedo = sopro.filter((p) => p.quando < 0.3).map((p) => p.v0), tarde = sopro.filter((p) => p.quando > 0.7).map((p) => p.v0);
    expect(media(cedo)).toBeGreaterThan(1.5 * media(tarde));
    const rajada = rodar(() => vento(1.5, 2));
    expect(rajada.length).toBeGreaterThan(10);
    for (const p of rajada) expect(p.v1).toBeCloseTo(p.v0, 1);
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

  it('os botões de teste: a RAJADA FORTE passa do limiar no dia limpo e o SOPRO DO PULO tem corrida', () => {
    // No limpo (clima 0,5) a banda sai × 1,2 × (0,7 + 0,25) do `main`.
    expect(RAJADA_TESTE.forca * 1.2 * (0.7 + 0.5 * 0.5)).toBeGreaterThan(RAJADA_CHEIA);
    expect(rotuloRajadaTeste(0)).toBe('RAJADA FORTE AGORA');
    expect(rotuloRajadaTeste(2)).toBe('RAJADA FORTE AGORA (2)');
    expect(SOPRO_PULO_TESTE.avanco).toBeGreaterThan(1);
    expect(rotuloSoproPulo(0)).toBe('SOPRO DO PULO AGORA');
    expect(rotuloSoproPulo(3)).toBe('SOPRO DO PULO AGORA (3)');
  });
});
