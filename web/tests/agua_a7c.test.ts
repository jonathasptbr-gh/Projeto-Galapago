import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import superficieJson from '../src/data/superficie.json';
import calendarioJson from '../src/data/calendario.json';
/** Segundos de jogo por segundo real (item 5: dia de ~6,4 min ⇒ ~224). */
const S_JOGO = 86400 / calendarioJson.escala.segundos_reais_por_dia;
import { Agua, ESCOA_MIN, PASSOS_GOTA } from '../src/sim/agua';
import { CICLO_CHUVA, VAZAO_CHUVA, pulsoChuva } from '../src/sim/chuva_agua';

/** A7d: a gota SEM o solo (a absorção, as poças rasas e o teto estão em agua_a7d.test.ts). */
function chover(g: Agua, intensidade: number, dt: number, passo: number): number {
  return g.chuvaEmFaixa(((passo % CICLO_CHUVA) + CICLO_CHUVA) % CICLO_CHUVA, CICLO_CHUVA, pulsoChuva(intensidade, dt));
}

import { Superficie, type SuperficieConfig } from '../src/sim/superficie';
import { X0, Z0 } from '../src/sim/natureza';
import type { EstadoClima } from '../src/sim/clima';
import { criarCampoNiveis } from '../src/sim/niveis';
import type { MapaGerado } from '../src/sim/mapa/janela';
import {
  FOLGA_LAMA_AGUA, MARGEM_REGIAO_POCAS, criarPocas, geometriaPocas, ligarSplatAgua, materialAguaRasa,
  regiaoDaCamera,
} from '../src/agua_relevo_view';
import { criarMaterialRelevo } from '../src/relevo_view';

const CHUVA = { nuvens: 1, precipitacao: 0.55, vento: 0, neblina: 0, temperatura: 15, chuva: 0.55, neve: 0 } as EstadoClima;

/** Encosta em x (chão cai 0,05 por célula até x = 6, sobe depois): bacia em x = 6. */
function bacia(largura = 12, altura = 5): Agua {
  const g = new Agua(largura, altura);
  for (let z = 0; z < altura; z++) for (let x = 0; x < largura; x++) {
    g.definirChao({ x, y: z }, Math.abs(x - 6) * 0.05 + Math.abs(z - 2) * 0.05);
  }
  return g;
}

describe('A7c — chuva na janela inteira', () => {
  it('molha a grade toda, não só em volta do animal: um pulso por célula a cada ciclo', () => {
    const g = new Agua(80, 80, { campo: { evaporacao: 0 } });
    let volume = 0;
    for (let n = 0; n < CICLO_CHUVA; n++) volume += chover(g, 0.55, 1 / 30, n);
    expect(volume).toBeCloseTo(80 * 80 * pulsoChuva(0.55, 1 / 30), 6);
    // Os quatro cantos da janela (longe de qualquer "criatura") receberam chuva.
    for (const i of [0, 79, 79 * 80, 80 * 80 - 1]) expect(g.agua[i]).toBeCloseTo(pulsoChuva(0.55, 1 / 30), 9);
    expect(pulsoChuva(0.55, 1 / 30)).toBeCloseTo(0.55 * VAZAO_CHUVA * CICLO_CHUVA / 30, 12);
  });

  it('a gota escorre pelo relevo e assenta na bacia: a encosta não vira lençol', () => {
    const g = bacia();
    for (let n = 0; n < CICLO_CHUVA * 10; n++) chover(g, 1, 1 / 30, n);
    const fundo = g.agua[2 * 12 + 6];
    expect(fundo).toBeGreaterThan(0);
    // Toda a chuva das células que descem até o fundo ficou na bacia; a
    // encosta acima do nível, seca. B1: a bacia enche PELO NÍVEL (antes os
    // 0,72 u³ empilhavam 72 cm na célula do fundo, com a vizinha seca).
    expect(g.agua[2 * 12 + 3]).toBe(0);
    expect(g.total()).toBeCloseTo(60 * 10 * pulsoChuva(1, 1 / 30), 5);
    const nivel = g.chao[2 * 12 + 6] + fundo;
    expect(g.agua[1 * 12 + 6]).toBeGreaterThan(0);
    for (let i = 0; i < g.agua.length; i++) {
      if (g.agua[i] > 0) expect(g.chao[i] + g.agua[i]).toBeCloseTo(nivel, 5);
    }
    expect(PASSOS_GOTA).toBeGreaterThanOrEqual(12);
  });

  it('gota que desce até o rio é sorvida; a que desce até a borda sai da janela', () => {
    const g = bacia();
    g.rio({ x: 6, y: 2 }, 0.2);
    let volume = 0;
    for (let n = 0; n < CICLO_CHUVA; n++) volume += chover(g, 1, 1 / 30, n);
    expect(volume).toBe(0);
    // Rampa que desce para a borda x = 0: a borda fica só com a própria chuva
    // (a das 7 colunas acima sai da janela), nada empilha nela.
    const r = new Agua(8, 3);
    for (let z = 0; z < 3; z++) for (let x = 0; x < 8; x++) r.definirChao({ x, y: z }, x * 0.05);
    for (let n = 0; n < CICLO_CHUVA; n++) chover(r, 1, 1 / 30, n);
    expect(r.total()).toBeCloseTo(3 * pulsoChuva(1, 1 / 30), 9);
  });

  it('o destino da gota acompanha o relevo editado (cratera nova junta a chuva)', () => {
    const g = new Agua(9, 9);
    for (let n = 0; n < CICLO_CHUVA; n++) chover(g, 1, 1 / 30, n);
    expect(g.agua[4 * 9 + 2]).toBeGreaterThan(0);
    g.alterarChao({ x: 4, y: 4 }, -0.3);
    const antes = g.agua[4 * 9 + 4];
    for (let n = 0; n < CICLO_CHUVA; n++) chover(g, 1, 1 / 30, n);
    // As quatro vizinhas da cratera mandam a gota para ela.
    expect(g.agua[4 * 9 + 4] - antes).toBeCloseTo(5 * pulsoChuva(1, 1 / 30), 9);
  });
});

describe('A7c — faixa nova da troca de janela não nasce seca', () => {
  it('com chuva na janela toda, a faixa nova herda a película e a umidade típicas', () => {
    const a = new Agua(20, 20);
    for (let n = 0; n < CICLO_CHUVA * 30; n++) { chover(a, 1, 1 / 30, n); a.passo(1 / 30); }
    const filme = a.filmeTipico();
    expect(filme.agua).toBeGreaterThan(0);
    expect(filme.agua).toBeLessThanOrEqual(ESCOA_MIN);
    const b = new Agua(20, 20);
    b.copiarSobreposicaoDe(a, 5, 0);
    expect(b.preencherFaixaNova(a, 5, 0)).toBe(5 * 20);
    expect(b.agua[3 * 20 + 17]).toBeCloseTo(filme.agua, 9);
    expect(b.umidade[3 * 20 + 17]).toBeCloseTo(filme.umidade, 6);
    expect(b.ativos()).toContain(3 * 20 + 17);
    // A área comum continua sendo a cópia exata.
    expect(b.agua[3 * 20 + 2]).toBe(a.agua[3 * 20 + 7]);
  });

  it('uma poça isolada (sem chuva) não molha a faixa nova: a película é a MEDIANA', () => {
    const a = new Agua(20, 20);
    a.adicionarAgua({ x: 10, y: 10 }, 0.5, 2.5);
    for (let i = 0; i < 30; i++) a.passo(1 / 30);
    const b = new Agua(20, 20);
    b.copiarSobreposicaoDe(a, 5, 0);
    expect(b.preencherFaixaNova(a, 5, 0)).toBe(0);
    expect(b.agua[3 * 20 + 17]).toBe(0);
  });

  it('o chão molhado do splat (G) também: a faixa nova recebe a umidade mediana', () => {
    const cfg = superficieJson as unknown as SuperficieConfig;
    const mapa = { largura: 10, altura: 10, celulas: Array.from({ length: 10 }, () => ','.repeat(10)) };
    const a = new Superficie(cfg, mapa);
    a.passo(20 * S_JOGO, CHUVA, 0);
    const g = a.amostrar(X0 + 1.5, Z0 + 1.5).umidade;
    expect(g).toBeGreaterThan(0.3);
    const b = new Superficie({ ...cfg, origem: { x0: X0 + 4, z0: Z0 } }, mapa);
    b.copiarSobreposicaoDe(a);
    expect(b.preencherUmidadeFora(a)).toBe(4 * 2 * 10 * 2);
    expect(b.amostrar(X0 + 12.5, Z0 + 3.5).umidade).toBeCloseTo(g, 2);
    // Pisada isolada no seco não espalha umidade pela faixa nova.
    const seca = new Superficie(cfg, mapa);
    seca.pisar(X0 + 2, Z0 + 2);
    const c = new Superficie({ ...cfg, origem: { x0: X0 + 4, z0: Z0 } }, mapa);
    expect(c.preencherUmidadeFora(seca)).toBe(0);
  });
});

describe('A7c — chão molhado antes da poça', () => {
  it('a umidade do chão sobe 0,5 por hora de jogo de chuva cheia: escurece em ~20 s reais de chuva comum', () => {
    expect(superficieJson.umidade.chuva_hora).toBe(0.5);
    const s = new Superficie(superficieJson as unknown as SuperficieConfig,
      { largura: 4, altura: 4, celulas: Array.from({ length: 4 }, () => ','.repeat(4)) });
    // 22 s reais ≈ 82 min de jogo; o chão escurece de 0,02 a 0,35 de G (chao_view).
    s.passo(22 * S_JOGO, CHUVA, 0);
    expect(s.amostrar(X0 + 1.5, Z0 + 1.5).umidade).toBeGreaterThan(0.35);
    // A poça de chuva comum, no plano, só passa da linha d'água (6 mm) bem depois.
    const g = new Agua(4, 4);
    for (let n = 0; n < 20 * 30; n++) { chover(g, 0.55, 1 / 30, n); g.passo(1 / 30); }
    expect(g.agua[5]).toBeLessThan(0.02);
  });
});

describe('A7c — lâmina só no recorte da câmera', () => {
  it('regiaoDaCamera cobre a tela projetada no chão, com margem e passo', () => {
    const cam = new THREE.OrthographicCamera(-5, 5, 10, -10, 1, 200);
    cam.position.set(40, 30, 60);
    cam.lookAt(40, 0, 40);
    const r = regiaoDaCamera(cam, 0, [0, 0], 80, 80);
    expect(r.x0).toBeLessThanOrEqual(35 - MARGEM_REGIAO_POCAS);
    expect(r.x1).toBeGreaterThanOrEqual(45 + MARGEM_REGIAO_POCAS);
    expect(r.x1 - r.x0).toBeLessThan(30);
    expect(r.z0).toBeGreaterThanOrEqual(0);
    expect(r.z1).toBeLessThanOrEqual(80);
    expect(r.x0 % 4).toBe(0);
  });

  it('geometriaPocas só desenha as células dentro da região; criarPocas refaz quando ela muda', () => {
    const campo = criarCampoNiveis([0, 0], 20, 4, 2, () => 1);
    const mapa = { origem: [0, 0], relevo: campo, semente: 1 } as MapaGerado;
    const g = new Agua(20, 4);
    for (let z = 0; z < 4; z++) for (let x = 0; x < 20; x++) { g.definirChao({ x, y: z }, 1); g.definirAgua({ x, y: z }, 0.1); }
    const toda = geometriaPocas(g, mapa).getIndex()!.count;
    const meia = geometriaPocas(g, mapa, g.agua, { x0: 0, z0: 0, x1: 8, z1: 4 }).getIndex()!.count;
    expect(meia).toBeGreaterThan(0);
    expect(meia).toBeLessThan(toda * 0.6);
    const grupo = new THREE.Group();
    // AC19: sem orçamento, cada refazer sai inteiro no quadro (o teste olha a malha logo depois).
    const pocas = criarPocas(grupo, { orcamentoMs: Infinity });
    const mesh = grupo.children[0] as THREE.Mesh;
    pocas.atualizar(g, mapa, 0, { x0: 0, z0: 0, x1: 8, z1: 4 });
    const n1 = mesh.geometry.getIndex()!.count;
    pocas.atualizar(g, mapa, 0, { x0: 0, z0: 0, x1: 16, z1: 4 });
    expect(mesh.geometry.getIndex()!.count).toBeGreaterThan(n1);
    pocas.dispose();
  });
});

describe('A7c — lama × poça sem bordas retas', () => {
  const compilarAgua = () => {
    const mat = materialAguaRasa(undefined, { contorno: true });
    const shader = {
      uniforms: {} as Record<string, THREE.IUniform>,
      vertexShader: THREE.ShaderLib.lambert.vertexShader,
      fragmentShader: THREE.ShaderLib.lambert.fragmentShader,
    };
    mat.onBeforeCompile(shader as never, undefined as never);
    return shader;
  };

  it('a lâmina com contorno sobe junto com a casca de lama do splat, mais uma folga', () => {
    const s = compilarAgua();
    expect(s.vertexShader).toContain('float aguaLama = (1.0 - smoothstep(uAguaSplatNeve.x, uAguaSplatNeve.y, aguaSplat.r)) * aguaSplat.g * uAguaLama;');
    expect(s.vertexShader).toContain(`aguaLama + ${FOLGA_LAMA_AGUA.toFixed(3)} * smoothstep(0.0, 0.01, aguaLama)`);
    expect(s.vertexShader).toContain('transformed.y += aguaSobe;');
    // Os uniforms do chão chegam por ligarSplatAgua, com a altura da lama do JSON.
    const tex = new THREE.DataTexture(new Uint8Array(4), 1, 1);
    const chao = {
      tSplat: { value: tex },
      uChaoOrigem: { value: new THREE.Vector2(3, 4) },
      uChaoTam: { value: new THREE.Vector2(80, 80) },
    };
    ligarSplatAgua(chao, superficieJson.visual.volume.lama_altura, [0.18, 0.55]);
    expect(s.uniforms.tAguaSplat.value).toBe(tex);
    expect(s.uniforms.uAguaLama.value).toBe(0.05);
    expect((s.uniforms.uAguaSplatOrigem.value as THREE.Vector2).x).toBe(3);
  });

  it('a vala da pisada só afunda a casca na NEVE (na lama ela desenhava triângulos)', () => {
    const mat = criarMaterialRelevo({}, superficieJson);
    const shader = {
      uniforms: {} as Record<string, THREE.IUniform>,
      vertexShader: THREE.ShaderLib.lambert.vertexShader,
      fragmentShader: THREE.ShaderLib.lambert.fragmentShader,
    };
    mat.onBeforeCompile(shader as never, undefined as never);
    expect(shader.vertexShader).toContain('* uRelevoVala * relevoCobreN;');
  });
});
