import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { Agua } from '../src/sim/agua';
import { CORRENTEZA_MAX } from '../src/sim/agua_fluidez';
import {
  CORREDEIRA_GRADE_MAX, FATOR_VEL_GRADE, LIMIAR_MARGEM_POCA, TAU_PROF_VISUAL, VEL_GRADE_PARADA, fluxoVisualGrade,
  misturarFluxos, obraMargemDaGrade, pesoEmpocada, profundidadePlana, relaxarProfundidade, suavizarProfundidade,
} from '../src/sim/agua_poca';
import { chaoDaCelula, criarCampoNiveis } from '../src/sim/niveis';
import type { MapaGerado } from '../src/sim/mapa/janela';
import { criarPocas, geometriaPocas, materialAguaRasa } from '../src/agua_relevo_view';

/** A margem da grade inteira de uma vez (a obra em pedaços, drenada). */
function margemDaGrade(prof: ArrayLike<number>, lado: number, linhas: number, passo: number): Float32Array {
  const obra = obraMargemDaGrade(prof, lado, linhas, passo);
  for (;;) {
    const r = obra.next();
    if (r.done) return r.value;
  }
}

describe('água — regras puras da lâmina da grade', () => {
  it('fluxo visual: vazão ÷ profundidade, parada abaixo da zona morta, teto do rio', () => {
    expect(fluxoVisualGrade(0, 0, 0.1)).toEqual([0, 0, 0, 0]);
    expect(fluxoVisualGrade(0.001, 0, 0.2)).toEqual([0, 0, 0, 0]);
    const [dx, dz, v, c] = fluxoVisualGrade(0.03, 0.04, 0.1);
    expect(dx).toBeCloseTo(0.6, 6);
    expect(dz).toBeCloseTo(0.8, 6);
    // A7b: a velocidade desenhada é metade de vazão ÷ profundidade (água mais calma).
    expect(v).toBeCloseTo(0.5 * FATOR_VEL_GRADE, 6);
    expect(c).toBe(0);
    // Película: o piso de profundidade impede o jato; o teto é o da correnteza.
    expect(fluxoVisualGrade(0.01, 0, 0.001)[2]).toBeCloseTo(0.5 * FATOR_VEL_GRADE, 6);
    const rapido = fluxoVisualGrade(1, 0, 0.1);
    expect(rapido[2]).toBe(CORRENTEZA_MAX);
    expect(rapido[3]).toBeCloseTo(CORREDEIRA_GRADE_MAX, 6);
    expect(fluxoVisualGrade(VEL_GRADE_PARADA * 0.1 * 0.99 / FATOR_VEL_GRADE, 0, 0.1)[2]).toBe(0);
    expect(fluxoVisualGrade(VEL_GRADE_PARADA * 0.1 * 1.01 / FATOR_VEL_GRADE, 0, 0.1)[2]).toBeGreaterThan(0);
    expect(fluxoVisualGrade(1, 1, NaN)).toEqual([0, 0, 0, 0]);
  });

  it('mistura de fluxos soma velocidades: costura sem giro nem salto', () => {
    const grade: [number, number, number, number] = [1, 0, 0.4, 0];
    const rio: [number, number, number, number] = [0, 1, 0.8, 0.5];
    expect(misturarFluxos(grade, rio, 1)).toEqual([1, 0, 0.4, 0]);
    const m = misturarFluxos(grade, rio, 0);
    expect(m[1]).toBeCloseTo(1, 6);
    expect(m[2]).toBeCloseTo(0.8, 6);
    const meio = misturarFluxos(grade, rio, 0.5);
    expect(meio[2]).toBeCloseTo(Math.hypot(0.2, 0.4), 6);
    expect(meio[3]).toBeCloseTo(0.25, 6);
    expect(misturarFluxos([1, 0, 1, 0], [-1, 0, 1, 0], 0.5)).toEqual([0, 0, 0, 0]);
  });

  it('margem pela profundidade: travessia no limiar, entre os vértices', () => {
    // Uma linha de 5 vértices (passo 0,5): 0,2 · 0,1 · 0 · seco · fora.
    const prof = new Float32Array([0.2, 0.1, 0, 0, Number.NaN]);
    const d = margemDaGrade(prof, 5, 1, 0.5);
    expect(d[0]).toBeGreaterThan(d[1]);
    expect(d[1]).toBeGreaterThan(0);
    expect(d[2]).toBeLessThan(0);
    // A travessia fica onde a profundidade cruza o limiar (0,97 do caminho 1→2).
    const t = (0.1 - LIMIAR_MARGEM_POCA) / 0.1;
    expect(d[1]).toBeCloseTo(t * 0.5, 4);
    expect(d[2]).toBeCloseTo(-(1 - t) * 0.5, 4);
    expect(d[4]).toBeLessThan(d[2]);
  });

  it('empoçada: a beira é o plano do nível × chão; a película segue a interpolação', () => {
    expect(pesoEmpocada(0.01)).toBe(0);
    expect(pesoEmpocada(0.2)).toBe(1);
    // Película rasa: igual à interpolação, mesmo com o chão acima do nível.
    expect(profundidadePlana(1, 1.5, 0.004, 0.01)).toBe(0.004);
    // Poça funda: o chão do vértice acima do nível fica seco (ilha/beira curva)...
    expect(profundidadePlana(1.3, 1.35, 0.12, 0.3)).toBeLessThan(0);
    // ...e abaixo do nível a profundidade é a do plano, limitada a 2× a interpolação.
    expect(profundidadePlana(1.3, 1.1, 0.15, 0.3)).toBeCloseTo(0.2, 6);
    expect(profundidadePlana(1.3, 0.5, 0.1, 0.3)).toBeCloseTo(0.2, 6);
  });

  it('suavização só onde a água é empoçada; fora da malha continua fora', () => {
    const lado = 5;
    const prof = new Float32Array(lado * lado).fill(0.5);
    prof[12] = 1.5;
    prof[0] = Number.NaN;
    const nada = suavizarProfundidade(prof, new Float32Array(lado * lado), lado, lado);
    expect([...nada.slice(1)]).toEqual([...prof.slice(1)]);
    expect(Number.isNaN(nada[0])).toBe(true);
    const tudo = suavizarProfundidade(prof, new Float32Array(lado * lado).fill(1), lado, lado);
    // O canto fora da malha (seco) pesa (1/16)² no centro.
    // A7b: a água funda não espalha profundidade (só o desvio da faixa ±0,1
    // volta): o centro segue fundo; o canto fora da malha pesa (1/16)² × 0,2.
    expect(tudo[12]).toBeCloseTo(1.5 - 0.2 / 256, 6);
    expect(tudo[11]).toBeLessThan(0.5);
    expect(tudo[11]).toBeGreaterThan(0.49);
    expect(Number.isNaN(tudo[0])).toBe(true);
  });

  it('o desfoque não leva a água funda para a terra seca (sem transbordar)', () => {
    // Linha de 12 vértices: rio fundo (0,6) até o 5, margem seca (plano −0,05) depois.
    const lado = 12;
    const prof = new Float32Array(lado * 5);
    for (let z = 0; z < 5; z++) for (let x = 0; x < lado; x++) prof[z * lado + x] = x <= 5 ? 0.6 : -0.05 * (x - 5);
    const d0 = margemDaGrade(prof, lado, 5, 0.5);
    const d1 = margemDaGrade(suavizarProfundidade(prof, new Float32Array(lado * 5).fill(1), lado, 5), lado, 5, 0.5);
    const beira = (d: Float32Array): number => {
      for (let x = 0; x < lado - 1; x++) if (d[2 * lado + x] > 0 && d[2 * lado + x + 1] <= 0) return x + d[2 * lado + x] / 0.5;
      return Number.NaN;
    };
    // A linha d'água fica onde estava, com folga de um quarto de vértice (antes: ~2 vértices para fora).
    expect(Math.abs(beira(d1) - beira(d0))).toBeLessThan(0.25);
  });

  it('profundidade visual relaxa para a da simulação e encosta; a fixa copia', () => {
    const visual = new Float32Array([0, 0.2, 0.05, 0.3]);
    const alvo = new Float32Array([0.1, 0, 0.05, 0.1]);
    const n = relaxarProfundidade(visual, alvo, TAU_PROF_VISUAL, new Set([3]));
    expect(n).toBe(3);
    expect(visual[0]).toBeCloseTo(0.1 * (1 - Math.exp(-1)), 6);
    expect(visual[1]).toBeCloseTo(0.2 * Math.exp(-1), 6);
    expect(visual[2]).toBe(alvo[2]);
    expect(visual[3]).toBe(alvo[3]);
    for (let k = 0; k < 40; k++) relaxarProfundidade(visual, alvo, 0.15);
    expect([...visual]).toEqual([...alvo]);
    expect(relaxarProfundidade(visual, alvo, 0.15)).toBe(0);
  });
});

describe('água — a lâmina da grade no estilo dos lagos', () => {
  function bacia() {
    const N = 14;
    const campo = criarCampoNiveis([0, 0], N, N, 2, (x, z) => 1 + 0.48 * Math.hypot(x - 7, z - 7));
    const mapa = { origem: [0, 0], relevo: campo, semente: 1 } as MapaGerado;
    const g = new Agua(N, N, { campo: { evaporacao: 0 } });
    for (let z = 0; z < N; z++) for (let x = 0; x < N; x++) g.definirChao({ x, y: z }, chaoDaCelula(campo, x, z, 'media'));
    // Equilíbrio: nível plano 2,2 (a beira verdadeira é o círculo de raio 2,5).
    for (let z = 0; z < N; z++) for (let x = 0; x < N; x++) {
      const p = 2.2 - g.chao[z * N + x];
      if (p > 0) g.definirAgua({ x, y: z }, p);
    }
    return { g, mapa };
  }

  it('leva os atributos dos lagos: margem, profundidade, fluxo e turbidez', () => {
    const { g, mapa } = bacia();
    const geo = geometriaPocas(g, mapa);
    for (const nome of ['margemAgua', 'profAgua', 'fluxoAgua', 'turvoAgua']) expect(geo.getAttribute(nome)).toBeDefined();
    const pos = geo.getAttribute('position'), m = geo.getAttribute('margemAgua');
    const prof = geo.getAttribute('profAgua'), cor = geo.getAttribute('color');
    expect(geo.getAttribute('fluxoAgua').itemSize).toBe(4);
    let dentro = 0, fora = 0;
    for (let i = 0; i < pos.count; i++) {
      // Cobertura cheia (só a faixa solta esmaece); a linha d'água sai da margem.
      expect(cor.getW(i)).toBe(1);
      expect(geo.getAttribute('turvoAgua').getX(i)).toBe(0);
      const r = Math.hypot(pos.getX(i) - 7, pos.getZ(i) - 7);
      if (r < 1) { expect(m.getX(i)).toBeGreaterThan(0.5); expect(prof.getX(i)).toBeGreaterThan(0.2); dentro++; }
      if (r > 3.6) { expect(m.getX(i)).toBeLessThan(0); fora++; }
    }
    expect(dentro).toBeGreaterThan(4);
    expect(fora).toBeGreaterThan(4);
    geo.dispose();
  });

  it('refeita sem água nenhuma, leva os mesmos atributos: é a malha que aquece o programa da primeira poça', () => {
    const { g, mapa } = bacia(), cheia = geometriaPocas(g, mapa);
    for (let i = 0; i < g.agua.length; i++) g.definirAgua({ x: i % g.largura, y: Math.floor(i / g.largura) }, 0);
    const vazia = geometriaPocas(g, mapa), ler = (geo: typeof cheia) => Object.entries(geo.attributes).map(([n, a]) => [n, a.itemSize]).sort();
    expect(vazia.index!.count).toBe(0);
    expect(ler(vazia)).toEqual(ler(cheia));
  });

  it('a beira da bacia é redonda: a margem cai com o raio igual em eixo e diagonal', () => {
    const { g, mapa } = bacia();
    const geo = geometriaPocas(g, mapa);
    const pos = geo.getAttribute('position'), m = geo.getAttribute('margemAgua');
    // Raio onde a margem cruza zero, por direção (eixos e diagonais).
    const raios: number[] = [];
    for (const [ux, uz] of [[1, 0], [0, 1], [-1, 0], [0, -1], [1, 1], [-1, 1], [1, -1], [-1, -1]]) {
      const l = Math.hypot(ux, uz);
      const lin: [number, number][] = [];
      for (let i = 0; i < pos.count; i++) {
        const dx = pos.getX(i) - 7, dz = pos.getZ(i) - 7;
        const s = (dx * ux + dz * uz) / l, lat = Math.abs(-dx * uz + dz * ux) / l;
        if (s >= 0 && lat < 0.01) lin.push([s, m.getX(i)]);
      }
      lin.sort((a, b) => a[0] - b[0]);
      const k = lin.findIndex(([, v]) => v < 0);
      expect(k).toBeGreaterThan(0);
      const [s0, v0] = lin[k - 1], [s1, v1] = lin[k];
      raios.push(s0 + (s1 - s0) * v0 / (v0 - v1));
    }
    const max = Math.max(...raios), min = Math.min(...raios);
    // Perto do círculo verdadeiro (r = 2,5) em todas as direções, sem escada.
    expect(min).toBeGreaterThan(2.0);
    expect(max).toBeLessThan(3.0);
    expect(max / min).toBeLessThan(1.25);
    geo.dispose();
  });

  it('água que escorre leva a direção da grade; poça parada fica sem correnteza', () => {
    const campo = criarCampoNiveis([0, 0], 6, 12, 2, (_x, z) => 4 - z * 0.3);
    const mapa = { origem: [0, 0], relevo: campo, semente: 1 } as MapaGerado;
    const g = new Agua(6, 12, { campo: { evaporacao: 0 } });
    for (let z = 0; z < 12; z++) for (let x = 0; x < 6; x++) g.definirChao({ x, y: z }, chaoDaCelula(campo, x, z, 'media'));
    // Uma bica no alto da encosta: 0,4/s despejados quadro a quadro.
    for (let i = 0; i < 60; i++) {
      g.adicionarAgua({ x: 3, y: 1 }, 0.4 / 30, 0.5);
      g.passo(1 / 30);
    }
    const geo = geometriaPocas(g, mapa);
    const f = geo.getAttribute('fluxoAgua'), m = geo.getAttribute('margemAgua');
    let correndo = 0;
    for (let i = 0; i < f.count; i++) {
      if (m.getX(i) <= 0 || f.getZ(i) <= 0) continue;
      // Encosta desce em +z: a correnteza aponta para +z.
      expect(f.getY(i)).toBeGreaterThan(0.5);
      correndo++;
    }
    expect(correndo).toBeGreaterThan(3);
    geo.dispose();
    const plana = new Agua(3, 3);
    const campoPlano = criarCampoNiveis([0, 0], 3, 3, 2, () => 1);
    for (let z = 0; z < 3; z++) for (let x = 0; x < 3; x++) plana.definirChao({ x, y: z }, 1);
    plana.definirAgua({ x: 1, y: 1 }, 0.2);
    const geoP = geometriaPocas(plana, { origem: [0, 0], relevo: campoPlano, semente: 1 } as MapaGerado);
    const fp = geoP.getAttribute('fluxoAgua');
    for (let i = 0; i < fp.count; i++) expect(fp.getZ(i)).toBe(0);
    geoP.dispose();
  });

  it('material: o mesmo programa com contorno dos lagos e a cópia do fundo na poça', () => {
    const grupo = new THREE.Group();
    const pocas = criarPocas(grupo);
    const mesh = grupo.children[0] as THREE.Mesh;
    const mat = mesh.material as THREE.MeshLambertMaterial;
    expect(mat.name).toBe('agua_contorno');
    // R7: a poça e a cheia ficam sem maré (só o micro-contorno, BEIRA_POCA).
    // O traço é da cheia: na poça, `aguaTracoOnde` o apaga pela tinta.
    expect(mat.defines).toEqual({ BEIRA_POCA: '', AGUA_TRACO: '' });
    expect(mesh.renderOrder).toBe(3);
    expect(mesh.onBeforeRender.name).toBe('copiarFundoAgua');
    const lago = materialAguaRasa();
    // Mesmo código de compilação: o three reaproveita o programa dos lagos.
    expect(mat.customProgramCacheKey()).toBe(lago.customProgramCacheKey());
    lago.dispose();
    pocas.dispose();
  });
});
