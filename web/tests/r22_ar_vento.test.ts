import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import {
  FOLHA, GRAMA, MAX_GRAMA, MAX_SOLTAS, MAX_VEUS, PONTOS_VEU, SoltasNoVento, VeusDoVento, MODO_PECA, corDaEstacao, folhasNoAr, pesoDaCopa,
  type LeChao, type QuadroSoltas,
} from '../src/sim/ar_vento';
import { ArVentoView, paletaLinear } from '../src/ar_vento_view';
import { ventoVisivelEm, type AmostraChao, type VentoDoQuadro } from '../src/sim/vento_visivel';
import { Vento } from '../src/sim/vento';
import { RAJADAS_MAX } from '../src/sim/vento_porte';
import ventoJson from '../../dados/vento.json';
import type { CopaDaFolha } from '../src/sim/folhas_queda';
import { folhagemDaMalha } from '../src/sim/folhas_especie';
import particulas from '../../dados/particulas.json';

const CONIFERA = folhagemDaMalha('Folhas_Conifera_0').indice;

const FOLHAS = paletaLinear(particulas.folhas.cores);
const CALMO: VentoDoQuadro = { bandas: new Float32Array(16), base: 0.3, dirX: 1, dirZ: 0, sopro: new Float32Array(8) };
/** Uma rajada larga e forte parada sobre tudo (peso ~1,2 no ponto). */
const RAJADA: VentoDoQuadro = { ...CALMO, base: 2, bandas: Float32Array.from([0, 1.2, 1e-9, 0, ...new Array(12).fill(0)]) };
const SOPRO: VentoDoQuadro = { ...CALMO, sopro: Float32Array.from([-1, 0, 1, 0, 0.4, 1.2, 5, 0]) };
const CAMPO: AmostraChao = { agua: false, y: 0, terra: 0, rocha: 0, mata: 0, campo: 1, umidade: 0, neve: 0, copa: 0 };
const campo = (): AmostraChao => CAMPO;
const plano = (): number => 0;
/** Uma mata de `n` árvores iguais em volta de (x, z). */
const mata = (n: number, x = 0, z = 0, o: Partial<CopaDaFolha> = {}): CopaDaFolha[] =>
  Array.from({ length: n }, (_v, i) => ({ x: x + Math.cos(i * 2.4) * Math.sqrt(i + 1), z: z + Math.sin(i * 2.4) * Math.sqrt(i + 1), raio: 2, topo: 5, chao: 0, ...o }));
const quadro = (o: Partial<QuadroSoltas>): QuadroSoltas => ({ dt: 1 / 30, foco: { x: 0, y: 0, z: 0 }, vento: CALMO, intensidade: 0.5, posicaoEstacao: 2, copas: [], lugar: () => ({ quente: 0, umidade: 0, caiu: 0 }), ...o });
function rodar(s: SoltasNoVento, segundos: number, o: Partial<QuadroSoltas>, ver?: () => void, chao: LeChao = campo): SoltasNoVento {
  const q = quadro(o);
  for (let i = 0; i < segundos * 30; i++) {
    s.atualizar(q, chao, (x, z) => chao(x, z)?.y ?? null);
    ver?.();
  }
  return s;
}
const novas = (semente = 1): SoltasNoVento => new SoltasNoVento(FOLHAS, semente);

describe('R22, R56 — o vento é névoa', () => {
  it('na brisa calma, nada; na rajada, poucos véus, todos largos e ralos: nenhum em linha', () => {
    const pos = new Float32Array(MAX_VEUS * PONTOS_VEU * 3), outro = pos.slice(), fita = new Float32Array(MAX_VEUS * PONTOS_VEU * 4);
    let fino = Infinity, forte = 0;
    for (let semente = 1; semente <= 8; semente++) {
      const v = new VeusDoVento(semente);
      for (let i = 0; i < 300; i++) v.atualizar(1 / 30, { x: 0, z: 0 }, CALMO, plano);
      expect(v.nascidos).toBe(0);
      for (let i = 0; i < 900; i++) {
        v.atualizar(1 / 30, { x: 0, z: 0 }, RAJADA, plano);
        expect(v.vivos).toBeLessThanOrEqual(MAX_VEUS);
        const n = v.preencher({ x: 0, y: 0, z: 0 }, pos, outro, fita);
        for (let k = 0; k < n * PONTOS_VEU; k++) {
          if (k % PONTOS_VEU === PONTOS_VEU / 2) fino = Math.min(fino, fita[k * 4]);
          forte = Math.max(forte, fita[k * 4 + 1]);
        }
      }
      expect(v.vivos).toBeGreaterThan(4);
    }
    // Meia largura (m) no meio da fita mais estreita; a linha tinha 0,03.
    expect(fino).toBeGreaterThan(0.2);
    // Mais transparente que os 0,22 de antes, e ainda à vista.
    expect(forte).toBeLessThan(0.17);
    expect(forte).toBeGreaterThan(0.12);
  });

  it('todos correm no rumo do vento (nenhum de través), e entram e saem sem piscar', () => {
    const v = new VeusDoVento(3);
    const pos = new Float32Array(MAX_VEUS * PONTOS_VEU * 3), outro = pos.slice(), fita = new Float32Array(MAX_VEUS * PONTOS_VEU * 4);
    let antes = 0;
    for (let i = 0; i < 600; i++) {
      v.atualizar(1 / 60, { x: 0, z: 0 }, RAJADA, plano);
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

  it('a névoa é da rajada: o sopro do pulo não faz nenhum nascer ao acaso', () => {
    const v = new VeusDoVento(1);
    for (let i = 0; i < 300; i++) v.atualizar(1 / 60, { x: 0, z: 0 }, SOPRO, plano);
    expect(v.nascidos).toBe(0);
  });

  it('na ladeira o véu acompanha o chão, e o teleporte não deixa véu para trás', () => {
    for (const k of [-0.5, 0.5]) {
      const v = new VeusDoVento(4), morro = (x: number): number => k * x;
      const pos = new Float32Array(MAX_VEUS * PONTOS_VEU * 3), outro = pos.slice(), fita = new Float32Array(MAX_VEUS * PONTOS_VEU * 4);
      let vistos = 0;
      for (let i = 0; i < 600; i++) {
        v.atualizar(1 / 60, { x: 0, z: 0 }, RAJADA, morro);
        const n = v.preencher({ x: 0, y: 0, z: 0 }, pos, outro, fita);
        for (let p = 0; p < n * PONTOS_VEU; p++, vistos++) {
          const alto = pos[p * 3 + 1] - morro(pos[p * 3]);
          expect(alto).toBeGreaterThan(-0.3);
          expect(alto).toBeLessThan(3);
        }
      }
      expect(vistos).toBeGreaterThan(1000);
      v.atualizar(1 / 60, { x: 500, z: 0 }, CALMO, morro);
      expect(v.vivos).toBe(0);
    }
  });
});

describe('R22 — o anel do pulo leva a mesma folha e a mesma grama', () => {
  it('sob a copa que solta folha, folha; no campo ou sob conífera, lâmina', () => {
    const grama = (copas: CopaDaFolha[]): boolean => rodar(novas(), 0.1, { copas }).pecaDoRolo(0, 0, 0.3, { quente: 0, umidade: 0, caiu: 0 }).modo === MODO_PECA.capim;
    const larga = { raio: 12 };
    expect(grama([])).toBe(true);
    expect(grama(mata(1, 0, 0, { ...larga, folhagem: CONIFERA }))).toBe(true);
    expect(grama(mata(1, 0, 0, larga))).toBe(false);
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
    expect(media(mata(20, 0, 0, { folhagem: CONIFERA }))).toBe(0);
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
    // Vento ladeira abaixo e ladeira acima: nem alta demais, nem dentro do chão, nem em degraus.
    for (const k of [-0.5, -0.3, 0.3, 0.5]) for (let semente = 1; semente <= 4; semente++) {
      const encosta = (x: number): AmostraChao => ({ ...CAMPO, y: k * x });
      const s = novas(semente), copas = mata(12).map((c) => ({ ...c, chao: k * c.x, topo: 5 + k * c.x }));
      const antes = new Map<object, number>();
      let alto = 0, fundo = 0, degrau = 0;
      rodar(s, 15, { copas, vento: RAJADA, intensidade: 1 }, () => {
        for (const p of s.todas) {
          const d = p.y - k * p.x;
          if (p.tipo === FOLHA) alto = Math.max(alto, d);
          fundo = Math.min(fundo, d);
          degrau = Math.max(degrau, Math.abs(p.y - (antes.get(p) ?? p.y)));
          antes.set(p, p.y);
        }
      }, encosta);
      expect(alto).toBeLessThan(5 + 1);
      expect(fundo).toBeGreaterThan(-0.3);
      // 6 m/s num quadro de 1/30 s.
      expect(degrau).toBeLessThan(6 / 30);
    }
  });

  it('a copa maior solta mais, com limite, e o total respeita o teto', () => {
    const c = mata(1)[0];
    expect(pesoDaCopa({ ...c, raio: 3 })).toBeGreaterThan(pesoDaCopa(c));
    expect(pesoDaCopa({ ...c, raio: 30 })).toBe(pesoDaCopa({ ...c, raio: 60 }));
    expect(folhasNoAr(1e6, 1)).toBe(MAX_SOLTAS - MAX_GRAMA);
    const s = rodar(novas(), 10, { copas: mata(80), intensidade: 1 });
    expect(s.quantas()).toBeLessThanOrEqual(MAX_SOLTAS);
  });
});

describe('R22 — a grama e a folha na mesma mecânica', () => {
  it('a grama só voa na rajada, sobre o campo sem neve; é menor e fica rente ao chão', () => {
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
    }
  });

  it('com rajada e pulo juntos, nenhuma lâmina da rajada nasce dentro do sopro, que tem as dele', () => {
    let nasceram = 0;
    const dentro: number[][] = [];
    for (let semente = 1; semente <= 8; semente++) {
      const s = novas(semente), vistas = new Set<object>();
      for (let i = 0; i < 300; i++) {
        // A faixa anda sobre o foco, e há um pulo a cada 2 s.
        const bandas = Float32Array.from([(i / 30 - 5) * 3.2 / 8.5, 1.2, 1 / 8.5, 0, ...new Array(12).fill(0)]);
        const vento = { ...CALMO, bandas, sopro: Float32Array.from([-1, 0, 1, 0, (i % 60) / 30, 2.2, 5.5, 0]) };
        s.atualizar(quadro({ vento }), campo, plano);
        for (const p of s.todas) {
          if (vistas.has(p)) continue;
          vistas.add(p);
          nasceram++;
          // Cada um lido sem o outro: o sopro onde ela nasceu, a rajada que ela sente.
          const sopro = ventoVisivelEm({ ...vento, bandas: CALMO.bandas }, p.x, p.z).i, rajada = ventoVisivelEm({ ...vento, sopro: CALMO.sopro }, p.x, p.z, p.desloca).i;
          if (sopro > rajada) dentro.push([semente, p.x, p.z]);
        }
      }
    }
    expect(nasceram).toBeGreaterThan(300);
    expect(dentro).toEqual([]);
  });

  it('B104: a lâmina leva a mancha e a umidade do lugar de onde saiu, e vai ao desenho como capim', () => {
    for (let semente = 1; semente <= 4; semente++) {
      const s = novas(semente), nasceu = new Map<object, [number, number]>();
      const mancha = (x: number, z: number): number => Math.sin(x) + 0.3 * z, umida = (x: number, z: number): number => 0.5 + 0.4 * Math.sin(x + 2 * z);
      // Uma amostra só, reescrita a cada leitura, como a do jogo.
      const amostra = { ...CAMPO }, chao: LeChao = (x, z) => Object.assign(amostra, { umidade: umida(x, z) });
      const pos = new Float32Array(MAX_SOLTAS * 3), cor = new Float32Array(MAX_SOLTAS * 4), forma = pos.slice();
      let conferidas = 0;
      rodar(s, 8, { vento: RAJADA, copas: mata(10), lugar: (x, z, umidade) => ({ quente: mancha(x, z), umidade, caiu: 0 }) }, () => {
        const n = s.preencher({ x: 0, y: 0, z: 0 }, pos, cor, forma);
        expect(n).toBe(s.todas.length);
        s.todas.forEach((p, i) => {
          if (p.tipo === FOLHA) return expect(forma[i * 3 + 2]).toBe(MODO_PECA.folhaNoAr);
          if (p.idade === 0) nasceu.set(p, [mancha(p.x, p.z), umida(p.x, p.z)]);
          // Voando, a cor e a umidade seguem as do lugar de onde saiu.
          expect(cor[i * 4]).toBeCloseTo(nasceu.get(p)![0], 5);
          expect(forma[i * 3 + 2]).toBeCloseTo(MODO_PECA.capim + 0.4 * nasceu.get(p)![1], 5);
          conferidas++;
        });
      }, chao);
      expect(conferidas).toBeGreaterThan(100);
      const manchas = [...nasceu.values()].map((v) => v[0]);
      expect(Math.max(...manchas) - Math.min(...manchas)).toBeGreaterThan(1);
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
      }
    });
    const noAr = s.todas.filter((p) => p.pousada < 0 && p.idade > 1);
    expect(passo).toBeLessThan(8 / 30);
    // O rodopio fica lento: folha não é hélice.
    expect(giro).toBeLessThan(5.5 / 30);
    for (const tipo of [FOLHA, GRAMA]) {
      const l = noAr.filter((p) => p.tipo === tipo);
      expect(l.reduce((n, p) => n + p.vx, 0) / l.length).toBeGreaterThan(1);
    }
    // Passada a rajada elas descem, pousam e somem.
    rodar(s, 14, { intensidade: 0 }, () => { for (const p of s.todas) if (p.pousada > 0) pousou++; });
    expect(pousou).toBeGreaterThan(0);
    expect(s.quantas()).toBe(0);
  });

  it('anda igual a 100 mil metros da origem, e o teleporte não arrasta as de antes', () => {
    const X = 1e5;
    const a = rodar(novas(2), 6, { copas: mata(10) }), b = rodar(novas(2), 6, { copas: mata(10, X), foco: { x: X, y: 0, z: 0 } });
    expect(b.quantas()).toBe(a.quantas());
    a.todas.forEach((p, i) => expect(b.todas[i].x - X).toBeCloseTo(p.x, 5));
    a.atualizar(quadro({ foco: { x: 500, y: 0, z: 0 }, copas: [] }), campo, plano);
    expect(a.quantas()).toBe(0);
    // Ao chegar numa mata, as folhas já estão a meio caminho, em alturas várias.
    // As copas da janela nova só chegam uns quadros depois do foco.
    for (let i = 0; i < 10; i++) a.atualizar(quadro({ foco: { x: 900, y: 0, z: 0 }, copas: [] }), campo, plano);
    a.atualizar(quadro({ foco: { x: 900, y: 0, z: 0 }, copas: mata(20, 900) }), campo, plano);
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
    // Do inverno para a primavera, a pétala já nasce rosa: nada de laranja do outono.
    for (const e of [3.1, 3.3, 3.7]) expect(corDaEstacao(FOLHAS, e, 0.4)).toEqual(corDaEstacao(FOLHAS, 0, 0.4));
  });
});

describe('R57 — no vento, folha e grama vão sem ordem, só na mesma direção', () => {
  /** Uma mata igual por todo lado: o que se junta em linha é do vento. */
  const pomar: CopaDaFolha[] = [];
  for (let x = -30; x <= 30; x += 4) for (let z = -30; z <= 30; z += 4) pomar.push({ x, z, raio: 2, topo: 5, chao: 0 });
  const FAIXA = 4;

  /** A faixa de rajada do jogo passa pelo foco; as médias, no tempo, do que se vê até 14 m dele. */
  function passar(semente: number, ambiente: number, tipo: number): { dentro: number; pelaFaixa: number; aFavor: number; lado: number } {
    const s = novas(semente), v = new Vento(ventoJson as never), bandas = new Float32Array(RAJADAS_MAX * 4), O = { x: 0, y: 0 };
    v.ambiente = ambiente;
    const d0 = v.uniformizar(O).direcao;
    v.criarFrente({ x: -d0.x * 14, y: -d0.y * 14 }, 1.05, 3);
    const soma = { dentro: 0, pelaFaixa: 0, aFavor: 0, lado: 0 };
    let vezes = 0;
    for (let i = 0; i < 300; i++) {
      v.avancar(1 / 30);
      const u = v.uniformizar(O), d = u.direcao;
      v.bandasDeRajada(bandas, RAJADAS_MAX, O, 1.2 * (0.7 + 0.5 * ambiente));
      s.atualizar(quadro({ copas: pomar, intensidade: 0.35, vento: { bandas, base: u.forca, dirX: d.x, dirZ: d.y, sopro: new Float32Array(8) } }), campo, plano);
      if (i < 60 || i % 6) continue;
      const l = s.todas.filter((p) => p.tipo === tipo && p.pousada < 0 && p.idade > 0.5 && Math.hypot(p.x, p.z) < 14)
        .map((p) => ({ q: p.x * d.x + p.z * d.y, v: p.vx * d.x + p.vz * d.y, w: p.vz * d.x - p.vx * d.y }));
      if (l.length < 12) continue;
      const media = (n: number[]): number => n.reduce((a, b) => a + b, 0) / n.length;
      const m = media(l.map((p) => p.v)), faixas = new Map<number, number[]>();
      for (const p of l) faixas.set(Math.floor(p.q / FAIXA), [...(faixas.get(Math.floor(p.q / FAIXA)) ?? []), p.v]);
      let entre = 0, dentro = 0;
      for (const f of faixas.values()) {
        entre += f.length * (media(f) - m) ** 2;
        dentro += f.reduce((a, b) => a + (b - media(f)) ** 2, 0);
      }
      soma.dentro += Math.sqrt(dentro / Math.max(1, l.length - faixas.size));
      soma.pelaFaixa += entre / (entre + dentro);
      soma.aFavor += l.filter((p) => p.v > 0).length / l.length;
      soma.lado += media(l.map((p) => p.w)) / m;
      vezes++;
    }
    expect(vezes).toBeGreaterThan(20);
    for (const k of Object.keys(soma) as (keyof typeof soma)[]) soma[k] /= vezes;
    return soma;
  }

  it.each([['rajada do dia limpo', 1], ['ventania', 2], ['tempestade', 2.2]])('%s: velocidades diferentes no mesmo lugar, e não uma faixa que anda junta', (_nome, ambiente) => {
    for (const tipo of [FOLHA, GRAMA]) for (let semente = 1; semente <= 8; semente++) {
      const r = passar(semente, ambiente, tipo), qual = `${tipo === FOLHA ? 'folha' : 'grama'}, semente ${semente}: ${JSON.stringify(r)}`;
      // Todas iguais, eram 0,3 a 0,46 m/s de diferença lado a lado, e a faixa dizia 80 % da velocidade da folha.
      expect(r.dentro, qual).toBeGreaterThan(0.9);
      expect(r.pelaFaixa, qual).toBeLessThan(0.45);
      // A direção é a mesma: a do vento.
      expect(r.aFavor, qual).toBeGreaterThan(0.95);
      expect(Math.abs(r.lado), qual).toBeLessThan(0.1);
    }
  });
});

describe('R22 — o desenho', () => {
  it('duas chamadas, escondidas sem nada no ar, com o que vive colado no começo e relativo ao foco', () => {
    const cena = new THREE.Scene(), v = new ArVentoView(cena, FOLHAS), luz = new THREE.Color(1, 1, 1);
    const foco = new THREE.Vector3(1e5, 3, -1e5);
    expect(cena.children).toHaveLength(2);
    v.atualizar(foco, 720, 1280, 2, luz);
    expect(v.malhaVeus.visible || v.pontos.visible).toBe(false);
    for (let i = 0; i < 120; i++) {
      v.veus.atualizar(1 / 30, foco, RAJADA, plano);
      v.soltas.atualizar(quadro({ foco, vento: RAJADA, copas: mata(10, foco.x, foco.z) }), campo, plano);
    }
    v.atualizar(foco, 720, 1280, 2, luz);
    expect(v.malhaVeus.visible && v.pontos.visible).toBe(true);
    expect(v.pontos.geometry.drawRange.count).toBe(v.soltas.quantas());
    expect(v.malhaVeus.geometry.drawRange.count).toBe(v.veus.vivos * (PONTOS_VEU - 1) * 6);
    expect(v.pontos.position.x).toBe(foco.x);
    const p = v.pontos.geometry.getAttribute('position');
    for (let i = 0; i < v.soltas.quantas(); i++) expect(Math.abs(p.getX(i))).toBeLessThan(22);
  });
});
