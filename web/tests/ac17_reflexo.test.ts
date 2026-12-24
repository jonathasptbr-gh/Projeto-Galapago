/**
 * AC17 — o REFLEXO da cena: o ALTA marcha 16 passos (escolha do operador), o
 * modo reduzido 12; só do céu zera o raio e não copia a profundidade. Só
 * uniforms e a cópia da profundidade: o programa da água é o mesmo.
 */
import { afterEach, describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { configurarQualidadeAgua, copiarFundoAgua, ligarFundoAgua, materialAguaRasa } from '../src/agua_relevo_view';
import { OTIM } from '../src/otim';
import { compilar } from './apoio/shader';

afterEach(() => {
  configurarQualidadeAgua(true, true, 'cheio');
  ligarFundoAgua(null);
  OTIM.reflexoEnxuto = false;
});

/** O renderer de mentira: alvo do tamanho do fundo, cópias contadas. */
function montar() {
  const prof = new THREE.DepthTexture(8, 8);
  const alvo = Object.assign(new THREE.WebGLRenderTarget(8, 8, { depthTexture: new THREE.DepthTexture(8, 8) }), { samples: 0 });
  const alvoProf = new THREE.WebGLRenderTarget(8, 8, { depthTexture: prof });
  const textura = new THREE.FramebufferTexture(8, 8);
  const fundo = { textura, profundidade: prof, alvoProf, copiado: false };
  ligarFundoAgua(fundo);
  const copias = { cor: 0, prof: 0 };
  const renderer = {
    getRenderTarget: () => alvo,
    setRenderTarget: () => {},
    copyFramebufferToTexture: () => { copias.cor++; },
    copyTextureToTexture: () => { copias.prof++; },
  } as unknown as THREE.WebGLRenderer;
  const camera = new THREE.OrthographicCamera(-10, 10, 10, -10, 0.1, 100);
  camera.updateMatrixWorld();
  const mat = materialAguaRasa();
  const sh = compilar(mat);
  const desenhar = (): number => {
    fundo.copiado = false;
    copiarFundoAgua(renderer, undefined, camera);
    return sh.uniforms.uAguaRefPassos.value as number;
  };
  return { desenhar, copias, mat, sh };
}

describe('AC17 — REFLEXO da cena', () => {
  it('16 passos no ALTA, 12 no reduzido; só do céu zera o raio e não copia a profundidade', () => {
    const { desenhar, copias, mat, sh } = montar();
    const chave = mat.customProgramCacheKey();
    configurarQualidadeAgua(true, true, 'cheio');
    expect(desenhar()).toBe(16);
    expect(copias.prof).toBe(1);
    configurarQualidadeAgua(true, true, 'reduzido');
    expect(desenhar()).toBe(12);
    configurarQualidadeAgua(true, true, 'ceu');
    const antes = copias.prof;
    expect(desenhar()).toBe(0);
    // Sem o raio, a profundidade não é copiada; a cor segue (a refração a lê).
    expect(copias.prof).toBe(antes);
    expect(copias.cor).toBeGreaterThan(0);
    configurarQualidadeAgua(true, true, 'cheio');
    expect(desenhar()).toBe(16);
    // O programa é o mesmo, e o laço do raio para em 16.
    expect(mat.customProgramCacheKey()).toBe(chave);
    expect(sh.fragmentShader).toContain('for (int k = 0; k < 16; k++) {\n    if (float(k) >= passos) break;');
  });

  it('DO1, REFLEXO ENXUTO: a opção chega ao raio no desenho seguinte, ligada e desligada', () => {
    const { desenhar, sh } = montar();
    configurarQualidadeAgua(true, true, 'cheio');
    const cedo = (ligado: boolean): number => {
      OTIM.reflexoEnxuto = ligado;
      desenhar();
      return sh.uniforms.uAguaRefCedo.value as number;
    };
    expect(cedo(false)).toBe(0);
    expect(cedo(true)).toBeGreaterThan(0);
    expect(cedo(false)).toBe(0);
  });
});
