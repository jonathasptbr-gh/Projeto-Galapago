import { afterEach, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { Ceu, sombraNaTrocaDeLuminar } from '../src/ceu_view';
import { ESTILO_PADRAO } from '../src/estilo';
import { criarNuvens } from '../src/nuvens';
import { Tempo } from '../src/sim/tempo';
import type { EstadoClima } from '../src/sim/clima';
import type { World } from '../src/world';
import calendario from '../../dados/calendario.json';

/**
 * Troca lua↔sol (operador, 2026-12-16): no crepúsculo com a lua do lado
 * oposto ao sol (dia 10 da estação 0, 18,8 h), a luz misturada girava 177°
 * num minuto de jogo com a sombra a 0,31 de força. Agora a sombra só aparece
 * com a luz perto do astro dominante.
 */
function preparar() {
  vi.stubGlobal('document', { createElement: () => ({ getContext: () => null }) });
  const world = {
    sun: new THREE.DirectionalLight(), hemi: new THREE.HemisphereLight(),
    sunDir: new THREE.Vector3(), waterUniforms: { uLuz: { value: new THREE.Color() } },
  } as unknown as World;
  const ceu = new Ceu(new THREE.Scene(), world, calendario, criarNuvens(), ESTILO_PADRAO.luz, ESTILO_PADRAO.ceu);
  const tempo = new Tempo(calendario);
  const clima: EstadoClima = {
    nuvens: 0, precipitacao: 0, vento: 0.5, neblina: 0, temperatura: 18,
    tipo: 'limpo', rotulo: 'limpo', chuva: 0, neve: 0,
  };
  const em = (dia: number, hora: number): void => {
    tempo.pularPara({ estacao: 0, diaDaEstacao: dia, hora });
    ceu.atualizar(tempo.estado(), clima, new THREE.Vector3());
  };
  return { ceu, world, tempo, em };
}

afterEach(() => vi.unstubAllGlobals());

describe('sombra na troca lua↔sol', () => {
  it('a curva: inteira sem desvio, nada a partir de 8°', () => {
    expect(sombraNaTrocaDeLuminar(0)).toBe(1);
    expect(sombraNaTrocaDeLuminar(1.5)).toBe(1);
    expect(sombraNaTrocaDeLuminar(8)).toBe(0);
    expect(sombraNaTrocaDeLuminar(90)).toBe(0);
    expect(sombraNaTrocaDeLuminar(4)).toBeGreaterThan(0);
    expect(sombraNaTrocaDeLuminar(4)).toBeLessThan(1);
  });

  it('o dia e a noite fechada seguem com a sombra inteira', () => {
    const { world, em } = preparar();
    for (const dia of [0, 5, 10, 15, 20]) {
      em(dia, 12);
      expect(world.sun.shadow.intensity).toBe(1);
    }
    // Lua cheia alta à meia-noite (dia 15 ≈ meio da lunação).
    em(15, 0);
    expect(world.sun.shadow.intensity).toBe(1);
  });

  it('a força e o filtro da sombra seguem o MODO, e voltam', () => {
    const { ceu, world, em } = preparar(), sombra = () => [world.sun.shadow.intensity, world.sun.shadow.radius];
    const { luz, artistico } = ESTILO_PADRAO;
    em(5, 12);
    // Na hora, para o desenho do toque, e também depois do quadro.
    for (const m of [artistico, luz]) {
      ceu.definirSombra(m);
      expect(sombra()).toEqual([expect.closeTo(m.sombraIntensidade, 9), m.sombraRaio]);
      em(5, 12);
      expect(sombra()).toEqual([m.sombraIntensidade, m.sombraRaio]);
    }
  });

  it('em nenhum crepúsculo do mês a sombra visível gira mais de 6° por minuto de jogo', () => {
    const { world, tempo, em } = preparar();
    const ant = new THREE.Vector2();
    const atual = new THREE.Vector2();
    let pior = 0;
    for (let dia = 0; dia < tempo.diasPorMes; dia++) {
      for (const [h0, h1] of [[3.5, 8], [16, 21]]) {
        for (let m = h0 * 60; m <= h1 * 60; m++) {
          em(dia, m / 60);
          atual.set(world.sunDir.x, world.sunDir.z);
          if (m > h0 * 60 && atual.length() > 1e-3 && ant.length() > 1e-3) {
            const giro = Math.abs(Math.atan2(ant.x * atual.y - ant.y * atual.x, ant.dot(atual))) * (180 / Math.PI);
            // A sombra que se vê: força da sombra × luz (a luz da noite é fraca, ~0,4).
            const visivel = world.sun.shadow.intensity * Math.min(1, world.sun.intensity);
            pior = Math.max(pior, giro * visivel);
          }
          ant.copy(atual);
        }
      }
    }
    expect(pior).toBeLessThan(6);
  });
});
