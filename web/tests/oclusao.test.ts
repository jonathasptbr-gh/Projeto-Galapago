import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import {
  OCLUSAO_PADRAO,
  aplicarOclusao,
  atualizarOclusao,
  configOclusao,
  criarOclusao,
  forcasOclusao,
  lerOclusao,
} from '../src/oclusao_view';
import cameraJson from '../src/data/camera3d.json';

/**
 * Oclusão da vegetação (2026-12-01): como no resto das fatias de desenho, a
 * prova é a INJEÇÃO no fonte real do three (`ShaderLib.lambert`), sem executar
 * GLSL. A compilação de verdade roda na página temporária do Chromium/
 * SwiftShader; aqui se verifica que o código certo entra na âncora certa, que
 * o patch anterior (vento) é encadeado e que a casca não ganha clareira.
 */

interface ShaderFalso {
  uniforms: Record<string, THREE.IUniform>;
  vertexShader: string;
  fragmentShader: string;
}

/** Roda o `onBeforeCompile` do material sobre o fonte real do Lambert. */
function compilar(mat: THREE.Material): ShaderFalso {
  const shader: ShaderFalso = {
    uniforms: {},
    vertexShader: THREE.ShaderLib.lambert.vertexShader,
    fragmentShader: THREE.ShaderLib.lambert.fragmentShader,
  };
  mat.onBeforeCompile(
    shader as unknown as THREE.WebGLProgramParametersWithUniforms,
    null as unknown as THREE.WebGLRenderer
  );
  return shader;
}

/** Material com um patch de vento falso, como o `makeLeafMaterial` do world. */
function comVentoFalso(): THREE.MeshLambertMaterial {
  const mat = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uVentoTime = { value: 0 };
    shader.vertexShader =
      'uniform float uVentoTime;\n' + shader.vertexShader;
    shader.vertexShader = shader.vertexShader.replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
      transformed.x += sin(uVentoTime) * 0.01;`
    );
  };
  mat.customProgramCacheKey = () => 'vento-falso';
  return mat;
}

describe('oclusão da vegetação (2026-12-01)', () => {
  it('lê a seção `oclusao` do camera3d.json', () => {
    const c = lerOclusao(cameraJson);
    expect(c.cone_raio_animal).toBe(0.5);
    expect(c.cone_raio_camera).toBe(5.0);
    expect(c.clareira_raio).toBe(3.2);
    expect(c.clareira_altura).toBe(1.2);
    expect(c.cone_ate).toBe(13);
    expect(c.cone_de).toBe(9);
    expect(c.clareira_de).toBe(20);
    expect(c.clareira_ate).toBe(24);
  });

  it('cfg ausente/lixo cai na reserva e rampa invertida volta ao padrão', () => {
    expect(lerOclusao(undefined)).toEqual(OCLUSAO_PADRAO);
    expect(lerOclusao({})).toEqual(OCLUSAO_PADRAO);
    expect(lerOclusao({ cone_raio_animal: Number.NaN, clareira_raio: -2 })).toEqual(OCLUSAO_PADRAO);
    // `cone_de` acima de `cone_ate` não descreve rampa: o par inteiro volta.
    const c = lerOclusao({ cone_de: 18, cone_ate: 12, clareira_raio: 4 });
    expect(c.cone_de).toBe(OCLUSAO_PADRAO.cone_de);
    expect(c.cone_ate).toBe(OCLUSAO_PADRAO.cone_ate);
    expect(c.clareira_raio).toBe(4);
  });

  it('forças: cone cheio no zoom máximo, clareira cheia no afastado', () => {
    const perto = forcasOclusao(8);
    expect(perto.cone).toBe(1);
    expect(perto.clareira).toBe(0);
    const longe = forcasOclusao(25);
    expect(longe.cone).toBe(0);
    expect(longe.clareira).toBe(1);
    // Meio da rampa do cone (9→13) e da clareira (20→24).
    expect(forcasOclusao(11).cone).toBeCloseTo(0.5, 6);
    expect(forcasOclusao(22).clareira).toBeCloseTo(0.5, 6);
    // Fora da faixa, grampeia; altura inválida cai no afastado (seguro).
    expect(forcasOclusao(0).cone).toBe(1);
    expect(forcasOclusao(40).clareira).toBe(1);
    expect(forcasOclusao(Number.NaN)).toEqual(forcasOclusao(25));
  });

  it('injeta o centro de mundo da instância no vértice e o cone no fragmento', () => {
    const u = criarOclusao(cameraJson);
    const mat = comVentoFalso();
    aplicarOclusao(mat, u, 'folha');
    const sh = compilar(mat);

    // Vértice: centro por instância e a reserva não-instanced.
    expect(sh.vertexShader).toContain('varying vec3 vOclusaoCentro;');
    expect(sh.vertexShader).toContain('#ifdef USE_INSTANCING');
    expect(sh.vertexShader).toContain('vOclusaoCentro = (modelMatrix * instanceMatrix[3]).xyz;');
    expect(sh.vertexShader).toContain('vOclusaoCentro = modelMatrix[3].xyz;');
    // O código cai depois do `begin_vertex` (antes do vento, que vem em seguida).
    expect(sh.vertexShader.indexOf('vOclusaoCentro = (modelMatrix')).toBeGreaterThan(
      sh.vertexShader.indexOf('#include <begin_vertex>')
    );
    expect(sh.vertexShader).toContain('transformed.x += sin(uVentoTime) * 0.01;');

    // Fragmento: cone + dither + descarte.
    expect(sh.fragmentShader).toContain('uniform vec3 uOclusaoCam;');
    expect(sh.fragmentShader).toContain('uniform vec3 uOclusaoAlvo;');
    expect(sh.fragmentShader).toContain('uniform float uOclusaoConeR0;');
    expect(sh.fragmentShader).toContain('uniform float uOclusaoConeR1;');
    expect(sh.fragmentShader).toContain('uniform float uOclusaoForcaCone;');
    expect(sh.fragmentShader).toContain('mix(uOclusaoConeR0, uOclusaoConeR1, oclusaoT)');
    expect(sh.fragmentShader).toContain('smoothstep(oclusaoRaioCone * 0.7, oclusaoRaioCone, oclusaoPerp)');
    expect(sh.fragmentShader).toContain('discard;');
    expect(sh.fragmentShader).toContain('hashOclusao(gl_FragCoord.xy)');
    // Os uniforms do shader são os MESMOS objetos vivos do conjunto.
    expect(sh.uniforms.uOclusaoCam).toBe(u.uOclusaoCam);
    expect(sh.uniforms.uOclusaoForcaCone).toBe(u.uOclusaoForcaCone);
  });

  it('a folha ganha a clareira por instância', () => {
    const u = criarOclusao(cameraJson);
    const mat = new THREE.MeshLambertMaterial();
    aplicarOclusao(mat, u, 'folha');
    const sh = compilar(mat);
    expect(sh.fragmentShader).toContain('uniform vec3 uOclusaoClareiraCentro;');
    expect(sh.fragmentShader).toContain('uniform float uOclusaoRaio;');
    expect(sh.fragmentShader).toContain('uniform float uOclusaoForcaClareira;');
    expect(sh.fragmentShader).toContain('distance(vOclusaoCentro, uOclusaoClareiraCentro)');
    expect(sh.fragmentShader).toContain('oclusaoMascara = max(oclusaoMascara, oclusaoClareira);');
    expect(sh.uniforms.uOclusaoClareiraCentro).toBe(u.uOclusaoClareiraCentro);
  });

  it('a casca usa só o cone (sem clareira)', () => {
    const u = criarOclusao(cameraJson);
    const mat = new THREE.MeshLambertMaterial();
    aplicarOclusao(mat, u, 'casca');
    const sh = compilar(mat);
    expect(sh.fragmentShader).toContain('discard;');
    expect(sh.fragmentShader).toContain('mix(uOclusaoConeR0, uOclusaoConeR1, oclusaoT)');
    expect(sh.fragmentShader).not.toContain('uOclusaoClareiraCentro');
    expect(sh.fragmentShader).not.toContain('uOclusaoRaio');
    expect(sh.fragmentShader).not.toContain('uOclusaoForcaClareira');
  });

  it('a assinatura de programa sufixa a do patch anterior', () => {
    const u = criarOclusao(cameraJson);
    const mat = comVentoFalso();
    aplicarOclusao(mat, u, 'folha');
    expect(mat.customProgramCacheKey?.()).toBe('vento-falso|oclusao-folha');

    // Sem patch anterior, a chave nasce vazia e ganha só o sufixo.
    const cru = new THREE.MeshLambertMaterial();
    cru.customProgramCacheKey = () => '';
    aplicarOclusao(cru, u, 'casca');
    expect(cru.customProgramCacheKey?.()).toBe('|oclusao-casca');
  });

  it('atualizar escreve câmera, alvo, clareira e forças do quadro', () => {
    const u = criarOclusao(cameraJson);
    const cam = new THREE.Vector3(1, 30, 2);
    const alvo = new THREE.Vector3(3, 0.5, 4);
    const centro = new THREE.Vector3(3, 1.2, 4);
    atualizarOclusao(u, 8, cam, alvo, centro);
    expect(u.uOclusaoCam.value.equals(cam)).toBe(true);
    expect(u.uOclusaoAlvo.value.equals(alvo)).toBe(true);
    expect(u.uOclusaoClareiraCentro.value.equals(centro)).toBe(true);
    expect(u.uOclusaoForcaCone.value).toBe(1);
    expect(u.uOclusaoForcaClareira.value).toBe(0);
    expect(u.uOclusaoConeR0.value).toBe(0.5);
    expect(u.uOclusaoConeR1.value).toBe(5);
    expect(u.uOclusaoRaio.value).toBe(3.2);

    atualizarOclusao(u, 25, cam, alvo);
    expect(u.uOclusaoForcaCone.value).toBe(0);
    expect(u.uOclusaoForcaClareira.value).toBe(1);
    // Sem centro explícito: alvo (0,5) + (clareira_altura − 0,5) = y 1,2.
    expect(u.uOclusaoClareiraCentro.value.y).toBeCloseTo(1.2, 9);
    expect(configOclusao(u).clareira_altura).toBe(1.2);
  });
});
