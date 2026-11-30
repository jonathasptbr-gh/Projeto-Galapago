import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import {
  ALTURA_ZOOM_FAR,
  ALTURA_ZOOM_PERTO,
  OCLUSAO_PADRAO,
  aplicarOclusao,
  atualizarOclusao,
  configOclusao,
  criarOclusao,
  forcasOclusao,
  lerOclusao,
  raioClareira,
  tZoom,
} from '../src/oclusao_view';
import { MATERIAIS_OCLUSAO } from '../src/world';
import cameraJson from '../src/data/camera3d.json';

/**
 * DOIS SISTEMAS (sexto pedido): cone no zoom próximo (inalterado) e CILINDRO
 * no eixo da câmera no afastado — transparência total dentro do raio, sem
 * máscara, sem textura e sem dither. A prova cobre configuração, forças, raio,
 * uniformes, a atualização por quadro e a injeção no Lambert real — sem GPU.
 */

interface ShaderFalso {
  uniforms: Record<string, THREE.IUniform>;
  vertexShader: string;
  fragmentShader: string;
}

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

function comVentoFalso(): THREE.MeshLambertMaterial {
  const mat = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uVentoTime = { value: 0 };
    shader.vertexShader = 'uniform float uVentoTime;\n' + shader.vertexShader;
    shader.vertexShader = shader.vertexShader.replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
      transformed.x += sin(uVentoTime) * 0.01;`
    );
  };
  mat.customProgramCacheKey = () => 'vento-falso';
  return mat;
}

describe('oclusão — configuração', () => {
  it('lê a seção `clareira` do camera3d.json (sem máscara)', () => {
    const c = lerOclusao(cameraJson);
    expect(c.cone_angulo_graus).toBe(50);
    expect(c.cone_raio_min).toBe(0.35);
    expect(c.cone_folga).toBe(0.8);
    expect(c.raio_far).toBe(2.4);
    expect(c.raio_perto).toBe(4.0);
    expect(c.tronco_min_y).toBe(1.0);
    // O modelo de máscara saiu: os campos dele não existem mais na reserva.
    expect(Object.keys(c).sort()).toEqual([
      'cone_angulo_graus',
      'cone_folga',
      'cone_raio_min',
      'raio_far',
      'raio_perto',
      'tronco_min_y',
    ]);
  });

  it('lixo/fora da faixa cai na reserva; raios invertidos voltam ao padrão', () => {
    expect(lerOclusao(undefined)).toEqual(OCLUSAO_PADRAO);
    expect(lerOclusao({})).toEqual(OCLUSAO_PADRAO);
    expect(lerOclusao({ clareira: {} })).toEqual(OCLUSAO_PADRAO);
    expect(lerOclusao({ cone_angulo_graus: 0 }).cone_angulo_graus).toBe(50);
    expect(lerOclusao({ cone_angulo_graus: 120 }).cone_angulo_graus).toBe(50);
    expect(lerOclusao({ cone_folga: 0 }).cone_folga).toBe(0.8);
    expect(lerOclusao({ raio_far: -2 }).raio_far).toBe(2.4);
    expect(lerOclusao({ raio_far: 5, raio_perto: 3 }).raio_far).toBe(2.4);
    expect(lerOclusao({ raio_far: 5, raio_perto: 3 }).raio_perto).toBe(4.0);
    // Os campos do modelo antigo são ignorados (nem chegam a existir).
    expect(lerOclusao({ espacamento: 9, lado_mascara: 1024, atualizacao_ms: 0 })).toEqual(
      OCLUSAO_PADRAO
    );
  });

  it('tZoom vai de 0 no afastado a 1 no íntimo', () => {
    expect(tZoom(ALTURA_ZOOM_FAR)).toBe(0);
    expect(tZoom(ALTURA_ZOOM_PERTO)).toBe(1);
    expect(tZoom(16.5)).toBeCloseTo(0.5, 6);
    expect(tZoom(30)).toBe(0);
    expect(tZoom(2)).toBe(1);
    expect(tZoom(Number.NaN)).toBe(0);
  });

  it('afastado: cone 0/clareira 1; íntimo: cone 1/clareira 0; sobrepõem no meio', () => {
    expect(forcasOclusao(25)).toEqual({ cone: 0, clareira: 1 });
    expect(forcasOclusao(8)).toEqual({ cone: 1, clareira: 0 });
    // No meio, o cone nasce em t=0,55 e a clareira morre em t=0,70.
    expect(forcasOclusao(15.7).cone).toBe(0);
    expect(forcasOclusao(15.6).cone).toBeGreaterThan(0);
    expect(forcasOclusao(15.7).clareira).toBeGreaterThan(0.3);
    expect(forcasOclusao(16.5).clareira).toBeCloseTo(0.6064, 3);
    expect(forcasOclusao(8.85).cone).toBe(1);
    // As duas se sobrepõem no meio (nada de altura sem transparência), mas o
    // cone está fraco quando a clareira ainda vale.
    const sobre = forcasOclusao(13.9);
    expect(sobre.cone).toBeGreaterThan(0.1);
    expect(sobre.clareira).toBeGreaterThan(0.03);
  });

  it('raioClareira interpola 2,4 (25) → 4,0 (8)', () => {
    expect(raioClareira(25, cameraJson)).toBeCloseTo(2.4, 6);
    expect(raioClareira(8, cameraJson)).toBeCloseTo(4.0, 6);
    expect(raioClareira(16.5, cameraJson)).toBeCloseTo(3.2, 6);
    expect(raioClareira(25, { clareira: { raio_far: 2, raio_perto: 3 } })).toBeCloseTo(2, 6);
    expect(raioClareira(8, { clareira: { raio_far: 2, raio_perto: 3 } })).toBeCloseTo(3, 6);
  });
});

describe('oclusão — uniformes', () => {
  it('criarOclusao devolve só os uniformes do cone e o raio do cilindro', () => {
    const u = criarOclusao(cameraJson);
    expect(Object.keys(u).sort()).toEqual([
      'uClareiraRaio',
      'uOclusaoAlvo',
      'uOclusaoCam',
      'uOclusaoConeFolga',
      'uOclusaoConeRaioMin',
      'uOclusaoConeTan',
      'uOclusaoForcaCone',
      'uOclusaoTroncoMinY',
    ]);
    expect(u.uOclusaoConeRaioMin.value).toBe(0.35);
    expect(u.uOclusaoConeFolga.value).toBe(0.8);
    expect(u.uOclusaoTroncoMinY.value).toBe(1.0);
    expect(u.uClareiraRaio.value).toBe(0);
    // Nada de textura/DataTexture/UV: o cilindro não usa máscara.
    expect((u as unknown as Record<string, unknown>).uClareiraMascara).toBeUndefined();
    expect((u as unknown as Record<string, unknown>).uClareiraForca).toBeUndefined();
    expect((u as unknown as Record<string, unknown>).uClareiraOrigem).toBeUndefined();
    expect((u as unknown as Record<string, unknown>).uClareiraTam).toBeUndefined();
    for (const valor of Object.values(u)) {
      expect((valor.value as { isTexture?: boolean }).isTexture).toBeUndefined();
    }
  });

  it('atualizarOclusao: raio efetivo = raio do zoom × peso da clareira', () => {
    const u = criarOclusao(cameraJson);
    const cam = new THREE.Vector3(0, 25, 0);
    const alvo = new THREE.Vector3(4, 0.5, 4);
    // Afastado: raio cheio, cone nulo.
    atualizarOclusao(u, 25, cam, alvo);
    expect(u.uClareiraRaio.value).toBeCloseTo(2.4, 6);
    expect(u.uOclusaoForcaCone.value).toBe(0);
    // Íntimo: o peso zera o raio; o cone assume com força 1.
    atualizarOclusao(u, 8, cam, alvo);
    expect(u.uClareiraRaio.value).toBe(0);
    expect(u.uOclusaoForcaCone.value).toBe(1);
    // Meio: raio 3,2 × peso da clareira (~0,606), então entre 0 e 3,2.
    atualizarOclusao(u, 16.5, cam, alvo);
    expect(u.uClareiraRaio.value).toBeCloseTo(1.9405, 3);
    expect(u.uClareiraRaio.value).toBeGreaterThan(0);
    expect(u.uClareiraRaio.value).toBeLessThan(3.2);
    // Câmera e alvo são copiados (o eixo do cilindro é o do cone).
    expect(u.uOclusaoCam.value.toArray()).toEqual([0, 25, 0]);
    expect(u.uOclusaoAlvo.value.toArray()).toEqual([4, 0.5, 4]);
  });

  it('configOclusao devolve a configuração resolvida', () => {
    const u = criarOclusao({ clareira: { raio_far: 2, raio_perto: 3 } });
    expect(configOclusao(u).raio_far).toBe(2);
    expect(configOclusao(u).raio_perto).toBe(3);
    expect(configOclusao(criarOclusao(undefined))).toEqual(OCLUSAO_PADRAO);
  });
});

describe('oclusão — shader', () => {
  it('injeta posição de mundo no vértice (antes do vento)', () => {
    const u = criarOclusao(cameraJson);
    const mat = comVentoFalso();
    aplicarOclusao(mat, u, 'folha');
    const sh = compilar(mat);
    expect(sh.vertexShader).toContain('varying vec3 vOclusaoMundo;');
    expect(sh.vertexShader).toContain(
      'vOclusaoMundo = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz;'
    );
    const pos = sh.vertexShader.indexOf('vOclusaoMundo = (modelMatrix * instanceMatrix');
    expect(pos).toBeGreaterThan(sh.vertexShader.indexOf('#include <begin_vertex>'));
    expect(sh.vertexShader.indexOf('transformed.x += sin(uVentoTime) * 0.01;')).toBeGreaterThan(pos);
  });

  it('o cone do próximo continua igual e a clareira é o cilindro no eixo da câmera', () => {
    const u = criarOclusao(cameraJson);
    const mat = new THREE.MeshLambertMaterial();
    aplicarOclusao(mat, u, 'folha');
    const sh = compilar(mat);
    // Cone: mesma conta de sempre, com o dither dele.
    expect(sh.fragmentShader).toContain('uniform vec3 uOclusaoCam;');
    expect(sh.fragmentShader).toContain('uniform vec3 uOclusaoAlvo;');
    expect(sh.fragmentShader).toContain('uniform float uOclusaoForcaCone;');
    expect(sh.fragmentShader).toContain(
      'max(uOclusaoConeRaioMin,\n        uOclusaoConeTan * max(0.0, oclusaoDist - uOclusaoConeFolga))'
    );
    expect(sh.fragmentShader).toContain('step(uOclusaoConeRaioMin, oclusaoDist)');
    expect(sh.fragmentShader).toContain('* uOclusaoForcaCone');
    // Clareira: distância perpendicular ao MESMO eixo, corte limpo.
    expect(sh.fragmentShader).toContain('uniform float uClareiraRaio;');
    expect(sh.fragmentShader).toContain('float oclusaoPerp = length(oclusaoRel - oclusaoDir * oclusaoDist);');
    expect(sh.fragmentShader).toContain('float clareira = 1.0 - step(uClareiraRaio, oclusaoPerp);');
    expect(sh.fragmentShader).toContain(
      'float oclusaoForca = max(oclusaoCone, clareira);'
    );
    expect(sh.fragmentShader).toContain(
      'if (hashOclusao(gl_FragCoord.xy) < oclusaoForca) discard;'
    );
    // Sem textura, sem máscara e sem UV do disco antigo.
    expect(sh.fragmentShader).not.toContain('texture2D');
    expect(sh.fragmentShader).not.toContain('uClareiraMascara');
    expect(sh.fragmentShader).not.toContain('uClareiraForca');
    expect(sh.fragmentShader).not.toContain('clareiraUv');
    expect(sh.uniforms.uClareiraRaio).toBe(u.uClareiraRaio);
    expect(sh.uniforms.uOclusaoForcaCone).toBe(u.uOclusaoForcaCone);
  });

  it('a casca só participa acima de tronco_min_y; a copa não', () => {
    const u = criarOclusao(cameraJson);
    const folha = new THREE.MeshLambertMaterial();
    aplicarOclusao(folha, u, 'folha');
    const shFolha = compilar(folha);
    expect(shFolha.fragmentShader).not.toContain('step(uOclusaoTroncoMinY, vOclusaoMundo.y)');
    expect(shFolha.fragmentShader).toContain('max(oclusaoCone, clareira);');
    const casca = new THREE.MeshLambertMaterial();
    aplicarOclusao(casca, u, 'casca');
    const shCasca = compilar(casca);
    expect(shCasca.fragmentShader).toContain('step(uOclusaoTroncoMinY, vOclusaoMundo.y)');
    expect(shCasca.fragmentShader).toContain(
      'max(oclusaoCone, clareira * step(uOclusaoTroncoMinY, vOclusaoMundo.y));'
    );
  });

  it('a assinatura de programa sufixa a do patch anterior e separa folha/casca', () => {
    const u = criarOclusao(cameraJson);
    const mat = comVentoFalso();
    aplicarOclusao(mat, u, 'folha');
    expect(mat.customProgramCacheKey?.()).toBe('vento-falso|oclusao-folha');
    // Sem chave anterior declarada, a do three stringifica o onBeforeCompile
    // já patcheado; o que importa é o sufixo do tipo e a separação.
    const outra = new THREE.MeshLambertMaterial();
    aplicarOclusao(outra, u, 'casca');
    expect(outra.customProgramCacheKey?.().endsWith('|oclusao-casca')).toBe(true);
    expect(outra.customProgramCacheKey?.()).not.toBe(mat.customProgramCacheKey?.());
  });

  it('só copa e casca recebem; vegetação baixa e chão ficam fora', () => {
    expect(MATERIAIS_OCLUSAO.bark).toBe('casca');
    expect(MATERIAIS_OCLUSAO.leafTree).toBe('folha');
    expect(MATERIAIS_OCLUSAO.leafUnder).toBeUndefined();
    expect(MATERIAIS_OCLUSAO.leafGrass).toBeUndefined();
    expect(MATERIAIS_OCLUSAO.ground).toBeUndefined();
    expect(Object.keys(MATERIAIS_OCLUSAO).sort()).toEqual(['bark', 'leafTree']);
  });
});
