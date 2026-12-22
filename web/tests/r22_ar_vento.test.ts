import { afterEach, describe, expect, it } from 'vitest';
import * as THREE from 'three';
import {
  AR_VENTO, FOLHA, GRAMA, MAX_GRAMA, MAX_SOLTAS, MAX_VEUS, PONTOS_VEU, SoltasNoVento, VeusDoVento, corDaEstacao, folhasNoAr, pesoDaCopa,
  type QuadroSoltas,
} from '../src/sim/ar_vento';
import { ArVentoView, paletaLinear } from '../src/ar_vento_view';
import { TIPO_FOLHA_SOPRO, VentoVisivel, type AmostraChao, type VentoDoQuadro } from '../src/sim/vento_visivel';
import type { CopaDaFolha } from '../src/sim/folhas_queda';
import particulas from '../../dados/particulas.json';
import superficie from '../../dados/superficie.json';

const FOLHAS = paletaLinear(particulas.folhas.cores);
const GRAMAS = superficie.visual.grama.cores;
const CALMO: VentoDoQuadro = { bandas: new Float32Array(16), base: 0.3, dirX: 1, dirZ: 0, sopro: new Float32Array(8) };
/** Uma rajada larga e forte parada sobre tudo (peso ~1,2 no ponto). */
const RAJADA: VentoDoQuadro = { ...CALMO, base: 2, bandas: Float32Array.from([0, 1.2, 1e-9, 0, ...new Array(12).fill(0)]) };
const SOPRO: VentoDoQuadro = { ...CALMO, sopro: Float32Array.from([-1, 0, 1, 0, 0.4, 1.2, 5, 0]) };
const CAMPO: AmostraChao = { agua: false, y: 0, terra: 0, rocha: 0, mata: 0, campo: 1, umidade: 0, neve: 0, copa: 0 };
const campo = (): AmostraChao => CAMPO;
/** Uma mata de `n` árvores iguais em volta de (x, z). */
const mata = (n: number, x = 0, z = 0, o: Partial<CopaDaFolha> = {}): CopaDaFolha[] =>
  Array.from({ length: n }, (_v, i) => ({ x: x + Math.cos(i * 2.4) * Math.sqrt(i + 1), z: z + Math.sin(i * 2.4) * Math.sqrt(i + 1), raio: 2, topo: 5, chao: 0, perene: false, ...o }));
const quadro = (o: Partial<QuadroSoltas>): QuadroSoltas => ({ dt: 1 / 30, foco: { x: 0, y: 0, z: 0 }, vento: CALMO, intensidade: 0.5, posicaoEstacao: 2, copas: [], ...o });
function rodar(s: SoltasNoVento, segundos: number, o: Partial<QuadroSoltas>, ver?: () => void, chao = campo): SoltasNoVento {
  const q = quadro(o);
  for (let i = 0; i < segundos * 30; i++) {
    s.atualizar(q, chao);
    ver?.();
  }
  return s;
}
const novas = (semente = 1): SoltasNoVento => new SoltasNoVento(FOLHAS, GRAMAS, semente);

describe('R22 — o vento é vapor', () => {
  it('na brisa calma, nada; na rajada, poucos véus largos e compridos, e poucas linhas marcadas', () => {
    let nasc = 0, finos = 0;
    for (let semente = 1; semente <= 8; semente++) {
      const v = new VeusDoVento(semente);
      for (let i = 0; i < 300; i++) v.atualizar(1 / 30, { x: 0, z: 0 }, CALMO, campo);
      expect(v.nascidos).toBe(0);
      for (let i = 0; i < 900; i++) {
        v.atualizar(1 / 30, { x: 0, z: 0 }, RAJADA, campo);
        expect(v.vivos).toBeLessThanOrEqual(MAX_VEUS);
      }
      expect(v.vivos).toBeGreaterThan(4);
      nasc += v.nascidos;
      finos += v.nascidosFinos;
    }
    expect(finos).toBeGreaterThan(0);
    expect(finos / nasc).toBeLessThan(0.25);
  });

  it('todos correm no rumo do vento (nenhum de través, nem na água), e entram e saem sem piscar', () => {
    const v = new VeusDoVento(3);
    const pos = new Float32Array(MAX_VEUS * PONTOS_VEU * 3), outro = pos.slice(), fita = new Float32Array(MAX_VEUS * PONTOS_VEU * 4);
    let antes = 0;
    for (let i = 0; i < 600; i++) {
      v.atualizar(1 / 60, { x: 0, z: 0 }, RAJADA, () => ({ ...CAMPO, agua: true }));
      const n = v.preencher({ x: 0, y: 0, z: 0 }, pos, outro, fita);
      let soma = 0;
      for (let k = 0; k < n; k++) {
        const a = k * PONTOS_VEU * 3, b = a + (PONTOS_VEU - 1) * 3;
        const dx = pos[a] - pos[b], dz = pos[a + 2] - pos[b + 2];
        expect(dx).toBeGreaterThan(3);
        expect(Math.abs(dz / dx)).toBeLessThan(0.3);
        soma += fita[(k * PONTOS_VEU + PONTOS_VEU / 2) * 4 + 1];
      }
      if (i) expect(Math.abs(soma - antes)).toBeLessThan(0.08);
      antes = soma;
    }
  });

  it('com o novo, as linhas e as folhas soltas de antes somem; o rolo de folhas do pulo fica', () => {
    const conta = (vento: VentoDoQuadro, arNovo: boolean): VentoVisivel => {
      const v = new VentoVisivel(5);
      for (let i = 0; i < 40; i++) v.atualizar({ dt: 1 / 30, focoX: 0, focoZ: 0, vento, posicaoEstacao: 2, ligado: true, arNovo }, campo);
      return v;
    };
    expect(conta(RAJADA, false).nascidasLinhas).toBeGreaterThan(0);
    expect(conta(RAJADA, true).nascidasLinhas).toBe(0);
    expect(conta(RAJADA, true).nascidasParticulas).toBe(0);
    expect(conta(SOPRO, true).nascidasPorTipo[TIPO_FOLHA_SOPRO]).toBeGreaterThan(0);
  });
});

describe('R22 — o rolo do pulo leva a mesma folha e a mesma grama', () => {
  it('sob a copa, folha; no campo, lâmina na cor da grama; sem o novo, o retângulo de antes', () => {
    const s = novas(), forma = (copa: number, novo: boolean): { formas: number[]; verde: boolean } => {
      const v = new VentoVisivel(5);
      for (let i = 0; i < 20; i++) {
        v.atualizar({ dt: 1 / 30, focoX: 0, focoZ: 0, vento: SOPRO, posicaoEstacao: 1, ligado: true, arNovo: novo, pecaDoRolo: novo ? (c, q) => s.pecaDoRolo(1, c, q) : undefined }, () => ({ ...CAMPO, copa }));
      }
      const f = new Float32Array(320), cor = new Float32Array(640), n = v.preencherParticulas(new Float32Array(480), cor, new Float32Array(160), f);
      expect(n).toBeGreaterThan(3);
      return { formas: [...new Set(Array.from({ length: n }, (_x, i) => f[i * 2 + 1]))], verde: GRAMAS[1].some((g) => Math.abs(g[0] / g[1] - cor[0] / cor[1]) < 1e-5) };
    };
    expect(forma(0, true)).toEqual({ formas: [3], verde: true });
    expect(forma(1, true)).toEqual({ formas: [2], verde: false });
    expect(forma(0, false).formas).toEqual([1]);
  });
});

describe('R22 — folhas pelas árvores em volta', () => {
  it('o dobro de árvores põe o dobro de folhas no ar; sem árvore, ou só conífera, nenhuma', () => {
    const media = (copas: CopaDaFolha[], o: Partial<QuadroSoltas> = {}): number => {
      let soma = 0, n = 0;
      for (let semente = 1; semente <= 6; semente++) {
        const s = rodar(novas(semente), 8, { copas, ...o });
        rodar(s, 12, { copas, ...o }, () => { soma += s.quantas(FOLHA); n++; });
      }
      return soma / n;
    };
    const dez = media(mata(10)), vinte = media(mata(20));
    expect(dez).toBeGreaterThan(20);
    expect(vinte / dez).toBeGreaterThan(1.7);
    expect(vinte / dez).toBeLessThan(2.3);
    expect(media([])).toBe(0);
    expect(media(mata(20, 0, 0, { perene: true }))).toBe(0);
    expect(media(mata(20), { intensidade: 0 })).toBe(0);
    // Longe do foco não conta.
    expect(media(mata(20, 60, 0))).toBe(0);
    // No verão calmo ainda há um mínimo, menor que no outono.
    const pouco = media(mata(20), { intensidade: 0.05 });
    expect(pouco).toBeGreaterThan(2);
    expect(pouco).toBeLessThan(vinte / 5);
  });

  it('nenhuma passa da altura da copa de onde saiu, nem do teto do pool, na ventania mais forte', () => {
    for (let semente = 1; semente <= 8; semente++) {
      const s = novas(semente), copas = mata(60);
      let cheio = 0, alto = 0;
      rodar(s, 20, { copas, vento: RAJADA, intensidade: 1 }, () => {
        cheio = Math.max(cheio, s.quantas());
        for (const p of s.todas) if (p.tipo === FOLHA) alto = Math.max(alto, p.y);
      });
      expect(cheio).toBeLessThanOrEqual(MAX_SOLTAS);
      expect(alto).toBeLessThanOrEqual(5 + 1e-9);
      expect(s.quantas(FOLHA)).toBeGreaterThan(60);
    }
  });

  it('no morro abaixo da árvore a folha também não passa da altura da copa acima do chão', () => {
    const encosta = (x: number): AmostraChao => ({ ...CAMPO, y: -0.8 * x });
    const s = novas(4), copas = mata(12).map((c) => ({ ...c, chao: -0.8 * c.x, topo: 5 - 0.8 * c.x }));
    let alto = 0;
    rodar(s, 20, { copas, vento: RAJADA, intensidade: 1 }, () => {
      for (const p of s.todas) if (p.tipo === FOLHA) alto = Math.max(alto, p.y - encosta(p.x).y);
    }, encosta as never);
    // A folga é o chão relido a cada 0,4 s, com ela a até ~6 m/s.
    expect(alto).toBeLessThan(5 + 2.2);
  });

  it('a copa maior solta mais, com limite, e o total respeita o teto', () => {
    const c = mata(1)[0];
    expect(pesoDaCopa({ ...c, raio: 3 })).toBeGreaterThan(pesoDaCopa(c));
    expect(pesoDaCopa({ ...c, raio: 30 })).toBe(pesoDaCopa({ ...c, raio: 60 }));
    expect(folhasNoAr(1e6, 1)).toBe(MAX_SOLTAS - MAX_GRAMA);
    const s = rodar(novas(), 10, { copas: mata(80), intensidade: 1, orcamento: 0.5 });
    expect(s.quantas()).toBeLessThanOrEqual(MAX_SOLTAS / 2);
  });
});

describe('R22 — a grama e a folha na mesma mecânica', () => {
  it('a grama só voa na rajada, sobre o campo sem neve; é menor, tem a cor da grama e fica rente ao chão', () => {
    expect(rodar(novas(), 10, {}).quantas()).toBe(0);
    for (const c of [{ ...CAMPO, neve: 1 }, { ...CAMPO, campo: 0, terra: 1 }, { ...CAMPO, agua: true }]) {
      expect(rodar(novas(), 10, { vento: RAJADA }, undefined, () => c).quantas()).toBe(0);
    }
    for (let e = 0; e < 4; e++) {
      const s = novas(e + 1);
      let alto = 0;
      rodar(s, 10, { vento: RAJADA, posicaoEstacao: e, copas: mata(10) }, () => {
        for (const p of s.todas) if (p.tipo === GRAMA) alto = Math.max(alto, p.y);
      });
      expect(alto).toBeLessThanOrEqual(1.5 + 1e-9);
      const grama = s.todas.filter((p) => p.tipo === GRAMA), folhas = s.todas.filter((p) => p.tipo === FOLHA);
      expect(grama.length).toBeGreaterThan(10);
      expect(grama.length).toBeLessThanOrEqual(MAX_GRAMA);
      const meio = (l: readonly { tam: number }[]): number => l.reduce((n, p) => n + p.tam, 0) / l.length;
      expect(meio(grama)).toBeLessThan(meio(folhas) * 0.85);
      // A cor é a da grama da estação (dois tons), só mais escura ou clara: a mesma proporção de vermelho e verde.
      const razoes = GRAMAS[e].map(([r, g]) => r / g);
      for (const p of grama) expect(Math.min(...razoes.map((q) => Math.abs(p.r / p.g - q)))).toBeLessThan(1e-6);
    }
  });

  it('as duas andam com o vento, pousam e somem; e nenhuma salta de um quadro para o outro', () => {
    const s = novas(9), antes = new Map<object, { x: number; y: number; z: number; giro: number }>();
    let pousou = 0, passo = 0, giro = 0;
    rodar(s, 20, { vento: RAJADA, copas: mata(10) }, () => {
      for (const p of s.todas) {
        const a = antes.get(p);
        if (a) {
          passo = Math.max(passo, Math.hypot(p.x - a.x, p.y - a.y, p.z - a.z));
          giro = Math.max(giro, Math.abs(p.giro - a.giro));
        }
        antes.set(p, { x: p.x, y: p.y, z: p.z, giro: p.giro });
        if (p.pousada > 0) pousou++;
      }
    });
    expect(passo).toBeLessThan(8 / 30);
    // O rodopio fica lento: folha não é hélice.
    expect(giro).toBeLessThan(5.5 / 30);
    expect(pousou).toBeGreaterThan(0);
    for (const tipo of [FOLHA, GRAMA]) {
      const l = s.todas.filter((p) => p.tipo === tipo && p.pousada < 0 && p.idade > 1);
      expect(l.reduce((n, p) => n + p.vx, 0) / l.length).toBeGreaterThan(1);
    }
  });

  it('anda igual a 100 mil metros da origem, e o teleporte não arrasta as de antes', () => {
    const X = 1e5;
    const a = rodar(novas(2), 6, { copas: mata(10) }), b = rodar(novas(2), 6, { copas: mata(10, X), foco: { x: X, y: 0, z: 0 } });
    expect(b.quantas()).toBe(a.quantas());
    a.todas.forEach((p, i) => expect(b.todas[i].x - X).toBeCloseTo(p.x, 5));
    a.atualizar(quadro({ foco: { x: 500, y: 0, z: 0 }, copas: [] }), campo);
    expect(a.quantas()).toBe(0);
    // Ao chegar numa mata, as folhas já estão a meio caminho, em alturas várias.
    a.atualizar(quadro({ foco: { x: 900, y: 0, z: 0 }, copas: mata(20, 900) }), campo);
    const alturas = a.todas.map((p) => p.y);
    expect(alturas.length).toBeGreaterThan(30);
    expect(Math.min(...alturas)).toBeLessThan(1.5);
    expect(Math.max(...alturas)).toBeGreaterThan(3.5);
  });

  it('a cor da folha vira aos poucos com a estação; a estação sem folha usa a da outra', () => {
    let antes = corDaEstacao(FOLHAS, 1, 0.4);
    for (let e = 1; e <= 3; e += 0.01) {
      const c = corDaEstacao(FOLHAS, e, 0.4);
      expect(Math.hypot(...c.map((v, i) => v - antes[i]))).toBeLessThan(0.03);
      antes = c;
    }
    expect(corDaEstacao(FOLHAS, 3, 0.4)).toEqual(corDaEstacao(FOLHAS, 2, 0.4));
  });
});

describe('R22 — o desenho', () => {
  afterEach(() => { AR_VENTO.novo = true; });
  it('duas chamadas, escondidas sem nada no ar, com o que vive colado no começo e relativo ao foco', () => {
    const cena = new THREE.Scene(), v = new ArVentoView(cena, FOLHAS, GRAMAS), luz = new THREE.Color(1, 1, 1);
    const foco = new THREE.Vector3(1e5, 3, -1e5);
    expect(cena.children).toHaveLength(2);
    v.atualizar(foco, 720, 1280, 2, luz);
    expect(v.malhaVeus.visible || v.pontos.visible).toBe(false);
    for (let i = 0; i < 120; i++) {
      v.veus.atualizar(1 / 30, foco, RAJADA, campo);
      v.soltas.atualizar(quadro({ foco, vento: RAJADA, copas: mata(10, foco.x, foco.z) }), campo);
    }
    v.atualizar(foco, 720, 1280, 2, luz);
    expect(v.malhaVeus.visible && v.pontos.visible).toBe(true);
    expect(v.pontos.geometry.drawRange.count).toBe(v.soltas.quantas());
    expect(v.malhaVeus.geometry.drawRange.count).toBe(v.veus.vivos * (PONTOS_VEU - 1) * 6);
    expect(v.pontos.position.x).toBe(foco.x);
    const p = v.pontos.geometry.getAttribute('position');
    for (let i = 0; i < v.soltas.quantas(); i++) expect(Math.abs(p.getX(i))).toBeLessThan(20);
  });
});
