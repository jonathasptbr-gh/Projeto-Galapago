/**
 * AC17 — o REFLEXO da cena (operador, 2026-12-18): DE HOJE / SÓ DO CÉU /
 * 16 PASSOS em ⚙ › TESTES DA VERSÃO, padrão DE HOJE. Só uniforms e a cópia da
 * profundidade: o programa da água é o mesmo.
 */
import { afterEach, describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { configurarQualidadeAgua, copiarFundoAgua, definirEscolhaReflexo, escolhaDoReflexo, ligarFundoAgua, materialAguaRasa } from '../src/agua_relevo_view';
import { CHAVE_REFLEXO, aplicarTestesIniciais, proximoReflexo, reflexoInicial, rotuloReflexo } from '../src/testes_versao';

afterEach(() => {
  definirEscolhaReflexo('hoje');
  ligarFundoAgua(null);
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
  const mat = materialAguaRasa(undefined, { contorno: true });
  const sh = { uniforms: {} as Record<string, THREE.IUniform>, vertexShader: THREE.ShaderLib.lambert.vertexShader, fragmentShader: THREE.ShaderLib.lambert.fragmentShader };
  mat.onBeforeCompile(sh as never, null as never);
  const desenhar = (): number => {
    fundo.copiado = false;
    copiarFundoAgua(renderer, undefined, camera);
    return sh.uniforms.uAguaRefPassos.value as number;
  };
  return { desenhar, copias, mat, sh };
}

describe('AC17 — REFLEXO da cena', () => {
  it('DE HOJE: 32 passos no ALTA, 12 no MÉDIA; 16 PASSOS só muda o ALTA; SÓ DO CÉU zera o raio e não copia a profundidade', () => {
    const { desenhar, copias, mat } = montar();
    const chave = mat.customProgramCacheKey();
    configurarQualidadeAgua(true, true, 'cheio');
    expect(desenhar()).toBe(32);
    expect(copias.prof).toBe(1);
    definirEscolhaReflexo('16');
    expect(desenhar()).toBe(16);
    configurarQualidadeAgua(true, true, 'reduzido');
    expect(desenhar()).toBe(12);
    configurarQualidadeAgua(true, true, 'cheio');
    definirEscolhaReflexo('ceu');
    const antes = copias.prof;
    expect(desenhar()).toBe(0);
    // Sem o raio, a profundidade não é copiada; a cor segue (a refração a lê).
    expect(copias.prof).toBe(antes);
    expect(copias.cor).toBeGreaterThan(0);
    definirEscolhaReflexo('hoje');
    expect(desenhar()).toBe(32);
    // O programa é o mesmo nas três.
    expect(mat.customProgramCacheKey()).toBe(chave);
  });

  it('o botão: DE HOJE → SÓ DO CÉU → 16 PASSOS → DE HOJE; URL vence o guardado; padrão DE HOJE', () => {
    expect(proximoReflexo('hoje')).toBe('ceu');
    expect(proximoReflexo('ceu')).toBe('16');
    expect(proximoReflexo('16')).toBe('hoje');
    expect(rotuloReflexo('hoje')).toBe('REFLEXO: DE HOJE');
    expect(rotuloReflexo('ceu')).toBe('REFLEXO: SÓ DO CÉU');
    expect(rotuloReflexo('16')).toBe('REFLEXO: 16 PASSOS');
    expect(reflexoInicial('', null)).toBe('hoje');
    expect(reflexoInicial('', 'ceu')).toBe('ceu');
    expect(reflexoInicial('?reflexo=16', 'ceu')).toBe('16');
    expect(reflexoInicial('?reflexo=xx', 'lixo')).toBe('hoje');
    const alvo = { nitidez: 1, fxaaForcado: false };
    aplicarTestesIniciais(alvo, '', (k) => (k === CHAVE_REFLEXO ? 'ceu' : null));
    expect(escolhaDoReflexo()).toBe('ceu');
    aplicarTestesIniciais(alvo, '', () => null);
    expect(escolhaDoReflexo()).toBe('hoje');
  });
});
