import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { sombraPodeAparecer } from '../src/sombra_tela';
import { cascaPodeAparecer } from '../src/relevo_view';

describe('sombra só do que pode aparecer na tela', () => {
  // Câmera ortográfica olhando para baixo: a tela cobre x,z em [-10, 10].
  const cam = new THREE.OrthographicCamera(-10, 10, 10, -10, 1, 100);
  cam.position.set(0, 50, 0);
  cam.lookAt(0, 0, 0);
  cam.updateMatrixWorld();
  const frustum = new THREE.Frustum().setFromProjectionMatrix(
    new THREE.Matrix4().multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse)
  );
  // Sol a oeste e alto: a sombra cai para +x e para baixo.
  const dir = new THREE.Vector3(1, -1, 0).normalize();

  it('mantém o que está na tela', () => {
    expect(sombraPodeAparecer(frustum, new THREE.Vector3(0, 2, 0), 1, dir, 100)).toBe(true);
  });

  it('mantém o que está fora mas projeta sombra para dentro', () => {
    // A oeste da tela: a sombra anda para +x e entra nela.
    expect(sombraPodeAparecer(frustum, new THREE.Vector3(-14, 2, 0), 1, dir, 100)).toBe(true);
  });

  it('corta o que está fora e projeta sombra para longe', () => {
    // A leste da tela: a sombra vai mais para leste.
    expect(sombraPodeAparecer(frustum, new THREE.Vector3(14, 2, 0), 1, dir, 100)).toBe(false);
    // Ao norte, fora dos lados: o rastro não cruza a faixa de z da tela.
    expect(sombraPodeAparecer(frustum, new THREE.Vector3(0, 2, -14), 1, dir, 100)).toBe(false);
  });

  it('respeita o comprimento do rastro', () => {
    expect(sombraPodeAparecer(frustum, new THREE.Vector3(-14, 2, 0), 1, dir, 1)).toBe(false);
  });
});

describe('casca de relevo sem neve nem lama', () => {
  const texel = (r: number, g: number): Uint8Array => {
    const t = new Uint8Array(4 * 16);
    t[20] = r;
    t[21] = g;
    return t;
  };

  it('some com o chão seco e sem neve', () => {
    expect(cascaPodeAparecer(texel(0, 0), [0.18, 0.55], [0.35, 0.75], 0.2)).toBe(false);
  });

  it('volta com um texel de neve ou de lama', () => {
    expect(cascaPodeAparecer(texel(40, 0), [0.18, 0.55], [0.35, 0.75], 0.2)).toBe(true);
    expect(cascaPodeAparecer(texel(0, 60), [0.18, 0.55], [0.35, 0.75], 0.2)).toBe(true);
  });

  it('é conservadora: abaixo do limiar do descarte, nenhum pixel passaria', () => {
    // Varre R e G: quando diz "não aparece", o maior valor do fragmento (ruído
    // mais favorável) fica abaixo de 0,02.
    const passo = (a: number, b: number, x: number): number => {
      const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
      return t * t * (3 - 2 * t);
    };
    for (let r = 0; r < 256; r += 3) {
      for (let g = 0; g < 256; g += 3) {
        if (cascaPodeAparecer(texel(r, g), [0.18, 0.55], [0.35, 0.75], 0.2)) continue;
        const n = passo(0.18 - 0.2, 0.55 - 0.2, r / 255);
        const l = passo(0.35 - 0.2, 0.75 - 0.2, g / 255) * (1 - n);
        expect(n + l).toBeLessThan(0.02);
      }
    }
  });
});
