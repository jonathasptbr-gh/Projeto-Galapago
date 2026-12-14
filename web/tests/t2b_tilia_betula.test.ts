import { describe, expect, it } from 'vitest';
import { lerComCopas } from './copas_classicas';
import { gerarJanela } from '../src/sim/mapa/janela';
import { gerarVegetacao } from '../src/sim/mapa/vegetacao';
import { ESCALA_ARVORE, faixaYDaMalha, planejarFlora, resumoDaFlora, type PlanoFlora } from '../src/sim/flora_plano';
import { comRaizes } from '../src/flora_detalhada';
import { ENTERRA_PE, PE_SEM_RAIZ, encaixeDaMalha, engrossarTroncosF1, peDaMalha } from '../src/sim/tronco_grosso';
import { CURVA_FATOR, curvarPonto, type CurvaArvore } from '../src/sim/curva_arvore';
import { INCLINA_MAX, INCLINA_MIN } from '../src/sim/mapa/beira_mata';
import { ancorasDoAsset, contagemVazia, fenologiaDe, indiceDaEspecie, novosBuffersFruto, PASSO_FRUTO, preencherFrutos } from '../src/sim/frutos';
import { ESPECIES as ESPECIES_NATUREZA } from '../src/sim/natureza';

/**
 * T2b (operador, 2026-12-14): a figueira vira **tília** (copa larga em domo,
 * flor de verão) e a emergente vira **bétula** (tronco alto e fino de casca
 * branca), mesmo papel, nicho e densidade, já no modelo de duas metades.
 * Provado em várias sementes e janelas, sem coordenada fixa.
 */
const JANELAS: ReadonlyArray<[number, number, number]> = [
  [42, 96, 144],
  [42, 0, 0],
  [7, 48, 48],
  [1234, -64, 32],
];
type Malha = { v: number[]; c: string[]; tri: number };
// Fim das copas de reserva: a forma da copa clássica se mede na oficina.
const ler = lerComCopas;
const F0 = ler('flora.json'), F1 = ler('flora_f1.json');
const MESHES: Record<string, Malha> = { ...comRaizes(F0).meshes, ...engrossarTroncosF1(F1.meshes) } as never;
const ANCORAS = { ...ancorasDoAsset(F0.meta.ancoras, F0.meshes), ...ancorasDoAsset(F1.meta.ancoras, F1.meshes) };
const RESUMO = resumoDaFlora({ meshes: MESHES, ancoras: ANCORAS } as never);

const planos = new Map<string, PlanoFlora>();
function plano(s: number, x: number, z: number) {
  const k = `${s},${x},${z}`;
  if (!planos.has(k)) {
    const mapa = gerarJanela(x, z, s);
    const veg = gerarVegetacao(mapa, s, { perfilFlora: 'f1' });
    planos.set(k, planejarFlora(mapa, veg, RESUMO));
  }
  return planos.get(k)!;
}

/** Altura (y) e raio horizontal de cada vértice. */
function pontos(m: Malha): Array<[number, number]> {
  const out: Array<[number, number]> = [];
  for (let i = 0; i < m.v.length; i += 3) out.push([m.v[i + 1], Math.hypot(m.v[i], m.v[i + 2])]);
  return out;
}
const lum = (hex: string) => {
  const n = parseInt(hex.slice(1), 16);
  return (0.299 * ((n >> 16) & 255) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255;
};
const quantil = (l: number[], q: number) => [...l].sort((a, b) => a - b)[Math.floor(l.length * q)];

describe('T2b — tília e bétula no lugar da figueira e da emergente', () => {
  it('as espécies antigas saíram do asset, dos tipos e do mapa antigo; as novas têm as variantes de antes', () => {
    const nomes = Object.keys(F0.meshes);
    expect(nomes.filter((n) => /Figueira|Emergente/.test(n))).toEqual([]);
    for (const n of ['Tilia_0', 'Tilia_1', 'Betula_0']) {
      expect(nomes).toContain(`Troncos_${n}`);
      expect(nomes).toContain(`Folhas_${n}`);
    }
    expect([...ESPECIES_NATUREZA]).toEqual(['mata', 'tilia', 'betula', 'arvoreta', 'salgueiro']);
  });

  it.each(JANELAS)('mesmo papel e densidade: a tília e a bétula nascem na mata e no campo como as de antes: semente %i, janela %i,%i', (s, x, z) => {
    const veg = gerarVegetacao(gerarJanela(x, z, s), s, { perfilFlora: 'f1' });
    const especies = new Set(veg.arvores.map((a) => a.especie));
    expect(especies.has('figueira' as never)).toBe(false);
    expect(especies.has('emergente' as never)).toBe(false);
    // Todas as árvores do plano ganham tronco e copa (nenhuma fica sem malha).
    expect(plano(s, x, z).arvores).toBe(veg.arvores.length);
  });

  it('nas janelas há tília e bétula em pé, com a altura das que substituem', () => {
    let tilias = 0, betulas = 0;
    for (const [s, x, z] of JANELAS) {
      for (const i of plano(s, x, z).itens) {
        if (i.tipo !== 'tronco') continue;
        if (i.malha.startsWith('Troncos_Tilia_')) tilias++;
        if (i.malha.startsWith('Troncos_Betula_')) betulas++;
      }
    }
    expect(tilias).toBeGreaterThan(20);
    expect(betulas).toBeGreaterThan(10);
    // Altura no mundo (porte 1): a da figueira (~4,95 u) e a da emergente (~8,3 u) da F6.
    const altura = (n: string) => Math.max(faixaYDaMalha(MESHES[`Troncos_${n}`])![1], faixaYDaMalha(MESHES[`Folhas_${n}`])![1]);
    for (const n of ['Tilia_0', 'Tilia_1']) expect(altura(n) * ESCALA_ARVORE.tilia).toBeGreaterThan(4.4);
    for (const n of ['Tilia_0', 'Tilia_1']) expect(altura(n) * ESCALA_ARVORE.tilia).toBeLessThan(5.5);
    expect(altura('Betula_0') * ESCALA_ARVORE.betula).toBeGreaterThan(8);
    expect(altura('Betula_0') * ESCALA_ARVORE.betula).toBeLessThan(9.5);
  });

  it('a tília: copa larga em domo que desce baixo nas bordas, cheia no miolo', () => {
    for (const n of ['Tilia_0', 'Tilia_1']) {
      const folhas = pontos(MESHES[`Folhas_${n}`]);
      const ys = folhas.map((p) => p[0]), rs = folhas.map((p) => p[1]);
      const y0 = Math.min(...ys), y1 = Math.max(...ys), largura = quantil(rs, 0.95);
      // Larga: o raio da copa passa da metade da altura da árvore.
      expect(largura / y1, n).toBeGreaterThan(0.45);
      // Domo: o raio cai do meio para o topo (o alto da copa é estreito).
      const alto = folhas.filter((p) => p[0] > y1 - 0.15 * (y1 - y0)).map((p) => p[1]);
      expect(quantil(alto, 0.9), n).toBeLessThan(0.75 * largura);
      // A borda desce: há folha longe do eixo no terço de baixo da copa.
      expect(folhas.some((p) => p[0] < y0 + (y1 - y0) / 3 && p[1] > 0.7 * largura), n).toBe(true);
      // Sem funil: o miolo (40% do raio) tem parte das folhas.
      expect(folhas.filter((p) => p[1] < 0.4 * largura).length / folhas.length, n).toBeGreaterThan(0.15);
    }
  });

  it('a bétula: tronco alto, fino e branco com faixas escuras; copa estreita no alto', () => {
    const tronco = MESHES.Troncos_Betula_0, folhas = pontos(MESHES.Folhas_Betula_0);
    const fy = faixaYDaMalha(tronco)!;
    expect(fy[1]).toBeGreaterThan(13);
    // Fino: no meio do fuste (2–4 u), raio bem menor que o da tília.
    const raioEm = (m: Malha, a: number, b: number) => quantil(pontos(m).filter((p) => p[0] > a && p[0] < b).map((p) => p[1]), 0.5);
    expect(raioEm(tronco, 2, 4)).toBeLessThan(0.22);
    expect(raioEm(tronco, 2, 4)).toBeLessThan(0.7 * raioEm(MESHES.Troncos_Tilia_0, 1.2, 2.2));
    // Branco: a casca do fuste é clara, com faixas escuras e o pé escuro.
    const cores: number[] = [];
    for (let i = 0; i < tronco.c.length; i++) if (tronco.v[i * 3 + 1] > 1.5 && tronco.v[i * 3 + 1] < 4.5 && Math.hypot(tronco.v[i * 3], tronco.v[i * 3 + 2]) < 0.4) cores.push(lum(tronco.c[i]));
    expect(quantil(cores, 0.5)).toBeGreaterThan(0.75);
    expect(Math.min(...cores)).toBeLessThan(0.45);
    // Copa estreita e alta: começa acima de 30% da altura e é bem mais alta que larga.
    const ys = folhas.map((p) => p[0]), y0 = Math.min(...ys), y1 = Math.max(...ys);
    expect(y0).toBeGreaterThan(0.3 * fy[1]);
    expect((y1 - y0) / quantil(folhas.map((p) => p[1]), 0.95)).toBeGreaterThan(2.5);
  });

  it('as duas no modelo de duas metades: o encaixe medido fica no fim do fuste, abaixo do topo', () => {
    for (const n of ['Tilia_0', 'Tilia_1', 'Betula_0']) {
      const t = MESHES[`Troncos_${n}`], copa = faixaYDaMalha(MESHES[`Folhas_${n}`])!, topo = faixaYDaMalha(t)![1];
      const fuste = encaixeDaMalha(t.v), encaixe = Math.max(copa[0], fuste);
      expect(fuste, n).toBeGreaterThan(1.5);
      expect(encaixe, n).toBeLessThan(0.6 * topo);
      // A copa da tília encaixa no alto do fuste curto; a da bétula, no primeiro galho.
      if (n.startsWith('Tilia')) expect(encaixe, n).toBeLessThan(4.5);
      else expect(encaixe, n).toBeGreaterThan(4);
    }
  });

  it('a tília floresce no verão pela camada de fruto (sem comida nova); no inverno não', () => {
    const ie = indiceDaEspecie('tilia');
    expect(ie).toBeGreaterThanOrEqual(0);
    expect(fenologiaDe('tilia')!.flor![0]).toBeGreaterThanOrEqual(0.25); // verão
    expect(fenologiaDe('tilia')!.flor![1]).toBeLessThanOrEqual(0.5);
    let floresVerao = 0;
    for (const [s, x, z] of JANELAS) {
      const p = plano(s, x, z);
      const troncos = p.itens.filter((i) => i.tipo === 'tronco' && i.malha.startsWith('Troncos_Tilia_'));
      const tilias = troncos.length;
      const esperados = troncos.reduce((n, t) => n + ANCORAS[t.malha.replace(/^Troncos_/, '')].length, 0) * fenologiaDe('tilia')!.porAncora;
      // Os pontos de flor são só das tílias (a bétula não floresce à vista).
      const so: number[] = [];
      for (let o = 0; o < p.frutos.length; o += PASSO_FRUTO) if (p.frutos[o + 10] === ie) so.push(...p.frutos.slice(o, o + PASSO_FRUTO));
      const daTilia = so.length / PASSO_FRUTO;
      expect(daTilia, `${s} ${x},${z}`).toBe(esperados);
      const buf = novosBuffersFruto(Math.max(1, daTilia));
      const verao = contagemVazia(), inverno = contagemVazia();
      preencherFrutos(so, 0.31, buf, verao);
      preencherFrutos(so, 0.85, buf, inverno);
      floresVerao += verao.flor;
      if (tilias) expect(verao.flor / daTilia, `${s} ${x},${z}`).toBeGreaterThan(0.5);
      expect(inverno.flor + inverno.verde + inverno.maduro).toBe(0);
    }
    expect(floresVerao).toBeGreaterThan(1000);
  });
});

describe('T2b — mais pendor no tronco (operador: "pode aumentar um pouco a inclinação")', () => {
  const grau = 180 / Math.PI;
  /** Ângulo do eixo do tronco curvado, medido nos pontos (não na fórmula), no pior trecho. */
  function anguloMedido(c: CurvaArvore): number {
    let max = 0, antes = curvarPonto([0, 0, 0], c);
    for (let y = 0.05; y <= c.comprimento + 1e-9; y += 0.05) {
      const p = curvarPonto([0, y, 0], c);
      max = Math.max(max, Math.atan2(Math.hypot(p[0] - antes[0], p[2] - antes[2]), p[1] - antes[1]));
      antes = p;
    }
    return max * grau;
  }

  it('o ângulo medido vai de ~4° a ~12° (era ~3–8°), e volta à vertical no encaixe sem quebra', () => {
    expect(CURVA_FATOR).toBe(0.5);
    for (const L of [3.6, 5.8]) {
      const leve = anguloMedido({ dx: 1, dz: 0, angulo: INCLINA_MIN * CURVA_FATOR, comprimento: L });
      const forte = anguloMedido({ dx: 1, dz: 0, angulo: INCLINA_MAX * CURVA_FATOR, comprimento: L });
      expect(leve).toBeGreaterThan(3.8);
      expect(leve).toBeLessThan(4.3);
      expect(forte).toBeGreaterThan(11.5);
      expect(forte).toBeLessThan(12.3);
      // Sem quebra: de um passo de 5 cm para o outro o ângulo muda menos de 0,6°.
      const c = { dx: 1, dz: 0, angulo: INCLINA_MAX * CURVA_FATOR, comprimento: L };
      let a0 = curvarPonto([0, 0, 0], c), a1 = curvarPonto([0, 0.05, 0], c), ang = Math.atan2(a1[0] - a0[0], a1[1] - a0[1]);
      for (let y = 0.1; y <= L + 1; y += 0.05) {
        const p = curvarPonto([0, y, 0], c), novo = Math.atan2(p[0] - a1[0], p[1] - a1[1]);
        expect(Math.abs(novo - ang) * grau).toBeLessThan(0.6);
        ang = novo; a1 = p;
      }
      expect(Math.abs(ang)).toBeLessThan(1e-6); // de pé acima do encaixe
    }
  });

  it('no pendor máximo, a raiz do lado da terra não sai do chão (sobe menos que o pé enterrado, L10)', () => {
    const nomes = Object.keys(MESHES).filter((n) => /^Troncos_(?!caidos)[A-Za-z]+_\d+$/.test(n));
    expect(nomes.length).toBeGreaterThan(10);
    for (const nome of nomes) {
      const v = MESHES[nome].v, pe = peDaMalha(v), enterra = Math.max(PE_SEM_RAIZ, pe.altura) * ENTERRA_PE;
      for (const [dx, dz] of [[1, 0], [0, 1], [-0.6, 0.8]]) {
        const c = { dx, dz, angulo: INCLINA_MAX * CURVA_FATOR, comprimento: 3 };
        let sobe = 0;
        for (let i = 0; i < v.length; i += 3) {
          if (v[i + 1] > 0.05) continue; // a ponta da raiz, no chão da malha
          sobe = Math.max(sobe, curvarPonto([v[i], v[i + 1], v[i + 2]], c)[1] - v[i + 1]);
        }
        expect(sobe, nome).toBeLessThan(enterra);
      }
    }
  });

  it.each(JANELAS)('no plano a curva usa o fator novo e cabe na faixa: semente %i, janela %i,%i', (s, x, z) => {
    let curvas = 0;
    for (const i of plano(s, x, z).itens) {
      if (i.tipo !== 'tronco' || !i.curva) continue;
      curvas++;
      expect(i.curva[2]).toBeGreaterThanOrEqual(INCLINA_MIN * CURVA_FATOR - 1e-9);
      expect(i.curva[2]).toBeLessThanOrEqual(INCLINA_MAX * CURVA_FATOR + 1e-9);
    }
    expect(curvas).toBeGreaterThan(0);
  });
});
