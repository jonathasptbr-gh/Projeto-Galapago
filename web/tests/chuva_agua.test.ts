import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { Agua } from '../src/sim/agua';
import { AMOSTRAS_CHUVA, LADO_CHUVA, VAZAO_CHUVA, chover } from '../src/sim/chuva_agua';
import { chaoDaCelula, criarCampoNiveis } from '../src/sim/niveis';
import type { MapaGerado } from '../src/sim/mapa/janela';
import { criarPocas, geometriaPocas } from '../src/agua_relevo_view';

describe('T5 — chuva, encosta e poça visível', () => {
  it('cobre a área uma vez por ciclo, sem sorteio, conservando a chuva sem evaporação', () => {
    const g = new Agua(48, 48, { campo: { evaporacao: 0 } });
    let deposito = 0;
    for (let n = 0; n < LADO_CHUVA * LADO_CHUVA / AMOSTRAS_CHUVA; n++) {
      deposito += chover(g, { x: 24, y: 24 }, 1, 1 / 30, n);
    }
    const esperado = LADO_CHUVA ** 2 * VAZAO_CHUVA * (LADO_CHUVA ** 2 / AMOSTRAS_CHUVA) / 30;
    expect(deposito).toBeCloseTo(esperado, 4);
    expect(g.total()).toBeCloseTo(esperado, 4);
    expect(g.ativos()).toHaveLength(LADO_CHUVA ** 2);
    expect(chover(g, { x: 24, y: 24 }, 0, 1 / 30, 10)).toBe(0);
    expect(chover(g, { x: 24, y: 24 }, 1, NaN, 10)).toBe(0);
    for (let n = 0; n < 180; n++) g.passo(1 / 30);
    expect(g.total()).toBeCloseTo(esperado, 3);
  });

  it('desce a encosta do mesmo relevo que o desenho e para na bacia', () => {
    const campo = criarCampoNiveis([0, 0], 12, 12, 2, (_x, z) =>
      2 - z * 0.08 - (z >= 7 && z <= 9 ? 0.4 : 0));
    const g = new Agua(12, 12, { campo: { evaporacao: 0 } });
    for (let z = 0; z < 12; z++) for (let x = 0; x < 12; x++) {
      // Contrato T5: a grade hidráulica lê a média dos triângulos do campo.
      g.definirChao({ x, y: z }, chaoDaCelula(campo, x, z, 'media'));
    }
    g.adicionarAgua({ x: 6, y: 2 }, 1.2, 0.9);
    const antes = g.total();
    for (let i = 0; i < 150; i++) g.passo(1 / 30);
    expect(g.total()).toBeCloseTo(antes, 3);
    expect(g.campo({ x: 6, y: 7 }).agua + g.campo({ x: 6, y: 8 }).agua)
      .toBeGreaterThan(g.campo({ x: 6, y: 2 }).agua);
  });

  it('lâmina no datum hidráulico, recortada pela encosta e sem desenhar mar fixo', () => {
    const campo = criarCampoNiveis([0, 0], 3, 3, 2, () => 1);
    const mapa = { origem: [0, 0], relevo: campo, semente: 1 } as MapaGerado;
    const g = new Agua(3, 3);
    for (let z = 0; z < 3; z++) for (let x = 0; x < 3; x++) g.definirChao({ x, y: z }, 1);
    g.definirAgua({ x: 1, y: 1 }, 0.2);
    let geo = geometriaPocas(g, mapa);
    expect(geo.getAttribute('position').count).toBe(5);
    expect(geo.getIndex()?.count).toBe(12);
    expect(geo.getAttribute('position').getY(0)).toBeCloseTo(1.212, 5);
    expect(geo.getAttribute('color').getW(0)).toBeGreaterThan(0.5);
    expect(geo.getAttribute('color').getW(1)).toBe(0);
    geo.dispose();
    g.rio({ x: 1, y: 1 }, 0.2);
    geo = geometriaPocas(g, mapa);
    expect(geo.getAttribute('position').count).toBe(0);
    geo.dispose();
    const grupo = new THREE.Group();
    const pocas = criarPocas(grupo);
    pocas.atualizar(g, mapa, 1 / 30);
    expect(grupo.children[0].name).toBe('pocas_relevo');
    pocas.dispose();
    expect(grupo.children).toHaveLength(0);
  });
});
