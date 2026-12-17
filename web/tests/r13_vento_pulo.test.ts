import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  FOLHA_SOPRO, LINHAS, MAX_LINHAS, MAX_PARTICULAS, PONTOS_LINHA, TIPO_FOLHA_SOPRO,
  VENTO_PULO, VentoVisivel, trajetoDaFolhaDoSopro, type AmostraChao, type QuadroVentoVisivel,
} from '../src/sim/vento_visivel';
import { LARGURA_LINHA_CSS } from '../src/vento_visivel_view';
import { RAJADAS_MAX } from '../src/sim/vento_porte';
import { dadosDoSopro } from '../src/sim/sopro';
import { SOPRO_PULO_TESTE, rotuloSoproPulo } from '../src/testes_versao';
import dados from '../src/data/vento_visivel.json';
import dadosRaiz from '../../dados/vento_visivel.json';

const campo = (): AmostraChao => ({
  agua: false, y: 0.3, terra: 0, rocha: 0, mata: 0, campo: 1, umidade: 0, neve: 0, copa: 0,
});

/** O sopro de um pulo de (−1, 0) a (1, 0): rumo do pulo +x. */
function soproDoPulo(idade: number): Float32Array {
  const d = new Float32Array(8);
  dadosDoSopro(d, { x: -1, y: 0 }, { x: 1, y: 0 }, idade, 2.2);
  return d;
}

function quadro(sopro: Float32Array): QuadroVentoVisivel {
  return {
    dt: 1 / 60, focoX: 0, focoZ: 0, posicaoEstacao: 1, ligado: true,
    vento: { bandas: new Float32Array(RAJADAS_MAX * 4), base: 0.2, dirX: 0, dirZ: 1, sopro },
  };
}

interface Folha { x: number; y: number; z: number; giro: number; tam: number }

/** Lê as folhas do sopro vivas agora (índice → posição e giro do desenho). */
function folhas(s: VentoVisivel): Map<number, Folha> {
  const pos = new Float32Array(MAX_PARTICULAS * 3);
  const cor = new Float32Array(MAX_PARTICULAS * 4);
  const tam = new Float32Array(MAX_PARTICULAS);
  const forma = new Float32Array(MAX_PARTICULAS * 2);
  s.preencherParticulas(pos, cor, tam, forma);
  const m = new Map<number, Folha>();
  for (let i = 0; i < MAX_PARTICULAS; i++) {
    if (s.tipoDaParticula(i) !== TIPO_FOLHA_SOPRO) continue;
    expect(forma[i * 2 + 1]).toBe(1);
    m.set(i, { x: pos[i * 3], y: pos[i * 3 + 1], z: pos[i * 3 + 2], giro: forma[i * 2], tam: tam[i] });
  }
  return m;
}

/** Roda o sopro do pulo quadro a quadro e guarda cada folha ao nascer e depois. */
function rodar(quadros: number): { nasceu: Map<number, Folha>; depois: Map<number, Folha>; s: VentoVisivel } {
  const s = new VentoVisivel(13);
  const nasceu = new Map<number, Folha>();
  let idade = 0;
  for (let q = 0; q < quadros; q++) {
    idade += 1 / 60;
    s.atualizar(quadro(soproDoPulo(idade)), () => campo());
    if (idade < 0.5) for (const [i, f] of folhas(s)) if (!nasceu.has(i)) nasceu.set(i, f);
  }
  return { nasceu, depois: folhas(s), s };
}

describe('R13 — vento do pulo mais natural', () => {
  // R13b virou o padrão; aqui vale o R13 (o botão VENTO DO PULO: R13).
  beforeAll(() => { VENTO_PULO.r13b = false; });
  afterAll(() => { VENTO_PULO.r13b = true; });
  it('os números moram nos dados (as duas cópias iguais) e as linhas usam os novos', () => {
    expect(dados).toEqual(dadosRaiz);
    expect(MAX_LINHAS).toBe(dados.linhas.max);
    expect(LINHAS.opacidade).toBe(dados.linhas.opacidade);
    expect(LARGURA_LINHA_CSS).toBe(dados.linhas.largura_css);
    // Mais transparentes, mais finas e em maior número que no AC12 (0,9 · 1,6 px · 28).
    expect(LINHAS.opacidade).toBeLessThan(0.9);
    expect(LARGURA_LINHA_CSS).toBeLessThan(1.6);
    expect(MAX_LINHAS).toBeGreaterThan(28);
    expect(FOLHA_SOPRO.subida[0]).toBe(dados.folha_sopro.subida[0]);
    expect(FOLHA_SOPRO.giroPorM).toBe(dados.folha_sopro.giro_por_m);
    // As linhas no ar saem com a opacidade nova na cabeça (o rabo vai a zero).
    const s = new VentoVisivel(3);
    for (let q = 0; q < 30; q++) s.atualizar(quadro(soproDoPulo(0.1 + q / 60)), () => campo());
    const pos = new Float32Array(MAX_LINHAS * PONTOS_LINHA * 3);
    const outro = new Float32Array(MAX_LINHAS * PONTOS_LINHA * 3);
    const alfa = new Float32Array(MAX_LINHAS * PONTOS_LINHA);
    expect(s.preencherLinhas(pos, outro, alfa)).toBeGreaterThan(0);
    let maior = 0;
    for (let i = 0; i < alfa.length; i++) maior = Math.max(maior, alfa[i]);
    expect(maior).toBeGreaterThan(0.2);
    expect(maior).toBeLessThanOrEqual(LINHAS.opacidade + 1e-6);
  });

  it('o trajeto: parada no chão, sobe, avança, desacelera e pousa', () => {
    const vida = 1.8;
    expect(trajetoDaFolhaDoSopro(0, vida)).toEqual({ avanco: 0, altura: 0 });
    // Nasce parada: no primeiro quadro quase não andou.
    const q1 = trajetoDaFolhaDoSopro(1 / 60, vida);
    expect(q1.avanco).toBeLessThan(0.005);
    expect(q1.altura).toBeLessThan(0.05);
    // O avanço só cresce; a velocidade sobe e depois cai (desacelera).
    let antes = 0, vMax = 0, tMax = 0;
    const dt = 1 / 120;
    for (let t = dt; t < vida; t += dt) {
      const a = trajetoDaFolhaDoSopro(t, vida).avanco;
      expect(a).toBeGreaterThanOrEqual(antes - 1e-12);
      const v = (a - antes) / dt;
      if (v > vMax) { vMax = v; tMax = t; }
      antes = a;
    }
    expect(tMax).toBeGreaterThan(0.03);
    expect(tMax).toBeLessThan(0.4 * vida);
    const fim = trajetoDaFolhaDoSopro(FOLHA_SOPRO.pouso * vida * 0.97, vida);
    const vFim = (fim.avanco - trajetoDaFolhaDoSopro(FOLHA_SOPRO.pouso * vida * 0.97 - dt, vida).avanco) / dt;
    expect(vFim).toBeLessThan(0.1 * vMax);
    // Sobe até o pico e volta ao chão: pousada depois de `pouso`.
    let pico = 0;
    for (let t = 0; t < vida; t += dt) pico = Math.max(pico, trajetoDaFolhaDoSopro(t, vida).altura);
    expect(pico).toBeGreaterThan(0.99);
    expect(trajetoDaFolhaDoSopro(FOLHA_SOPRO.pouso * vida + 0.01, vida)).toEqual({ avanco: 1, altura: 0 });
  });

  it('a folha nasce rente ao chão, na área do sopro', () => {
    const { nasceu, s } = rodar(30);
    expect(nasceu.size).toBeGreaterThan(3);
    expect(s.nascidasPorTipo[TIPO_FOLHA_SOPRO]).toBeGreaterThan(3);
    for (const f of nasceu.values()) {
      // Chão a 0,3: nasce entre 1 e 4 cm acima (no primeiro quadro, mal se mexeu).
      expect(f.y - 0.3).toBeGreaterThanOrEqual(FOLHA_SOPRO.alturaNascer[0] - 1e-6);
      expect(f.y - 0.3).toBeLessThan(0.08);
      expect(Math.abs(f.z)).toBeLessThan(5.5);
    }
  });

  it('a folha sobe e avança no sentido do pulo, e gira', () => {
    const s = new VentoVisivel(21);
    const nasceu = new Map<number, Folha>();
    const meio = new Map<number, Folha>();
    let idade = 0;
    // Os primeiros 0,3 s nascem; 0,5 s depois cada uma está no ar, adiante.
    for (let q = 0; q < 18; q++) {
      idade += 1 / 60;
      s.atualizar(quadro(soproDoPulo(idade)), () => campo());
      for (const [i, f] of folhas(s)) if (!nasceu.has(i)) nasceu.set(i, f);
    }
    for (let q = 0; q < 30; q++) {
      idade += 1 / 60;
      // Sem novas: o sopro já passou da vida da onda para o vento visível.
      s.atualizar(quadro(soproDoPulo(5)), () => campo());
    }
    for (const [i, f] of folhas(s)) if (nasceu.has(i)) meio.set(i, f);
    expect(meio.size).toBeGreaterThan(3);
    let somaAvanco = 0, somaSubida = 0;
    for (const [i, f] of meio) {
      const n = nasceu.get(i)!;
      // No rumo do pulo (+x): avança; e sobe bem acima do ponto de nascer.
      expect(f.x - n.x).toBeGreaterThan(0.1);
      expect(f.y - n.y).toBeGreaterThan(0.1);
      // Rolando: o giro andou.
      expect(Math.abs(f.giro - n.giro)).toBeGreaterThan(1);
      somaAvanco += f.x - n.x;
      somaSubida += f.y - n.y;
    }
    expect(somaAvanco / meio.size).toBeGreaterThan(0.4);
    expect(somaSubida / meio.size).toBeGreaterThan(0.2);
    // Depois de pousar, o giro para (assenta) e ela está no chão.
    for (let q = 0; q < 90; q++) s.atualizar(quadro(soproDoPulo(5)), () => campo());
    const a = folhas(s);
    for (let q = 0; q < 6; q++) s.atualizar(quadro(soproDoPulo(5)), () => campo());
    const b = folhas(s);
    for (const [i, f] of b) {
      const g = a.get(i);
      if (!g) continue;
      expect(f.y).toBeLessThan(0.3 + 0.08);
      expect(Math.abs(f.giro - g.giro)).toBeLessThan(1e-3);
    }
  });

  it('as outras partículas seguem pixels quadrados (forma 0)', () => {
    const s = new VentoVisivel(4);
    const b = new Float32Array(RAJADAS_MAX * 4);
    b[1] = 1.5;
    b[2] = 1 / 8.5;
    for (let q = 0; q < 200; q++) {
      s.atualizar({ ...quadro(new Float32Array(8)), dt: 0.05, vento: { bandas: b, base: 2, dirX: 1, dirZ: 0, sopro: new Float32Array(8) } },
        () => campo());
    }
    expect(s.nascidasPorTipo[TIPO_FOLHA_SOPRO]).toBe(0);
    const forma = new Float32Array(MAX_PARTICULAS * 2).fill(9);
    s.preencherParticulas(new Float32Array(MAX_PARTICULAS * 3), new Float32Array(MAX_PARTICULAS * 4), new Float32Array(MAX_PARTICULAS), forma);
    for (let i = 0; i < MAX_PARTICULAS; i++) if (s.tipoDaParticula(i) >= 0) expect(forma[i * 2 + 1]).toBe(0);
  });

  it('botão SOPRO DO PULO AGORA', () => {
    expect(SOPRO_PULO_TESTE.avanco).toBeGreaterThan(1);
    expect(rotuloSoproPulo(0)).toBe('SOPRO DO PULO AGORA');
    expect(rotuloSoproPulo(3)).toBe('SOPRO DO PULO AGORA (3)');
  });
});
