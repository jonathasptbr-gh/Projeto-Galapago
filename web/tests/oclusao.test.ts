import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import {
  ALTURA_ZOOM_FAR,
  ALTURA_ZOOM_PERTO,
  OCLUSAO_PADRAO,
  alcanceClareira,
  aplicarOclusao,
  atualizarOclusao,
  configOclusao,
  criarOclusao,
  lerOclusao,
  tZoom,
} from '../src/oclusao_view';
import { MATERIAIS_OCLUSAO } from '../src/world';
import cameraJson from '../src/data/camera3d.json';

/**
 * UM CONE SÓ (sétimo pedido): o cone aprovado do zoom próximo vale também no
 * afastado, com uma diferença só — o COMPRIMENTO, que cresce com o zoom até
 * encostar na câmera. Sem máscara, sem textura, sem malha. A prova cobre
 * configuração, alcance, uniformes, a atualização por quadro e a injeção no
 * Lambert real — sem GPU.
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

/** Câmera de teste a 60 unidades do alvo (a `distancia` do JSON). */
const CAM = new THREE.Vector3(4, 60.5, 4);
const ALVO = new THREE.Vector3(4, 0.5, 4);

describe('oclusão — configuração', () => {
  it('lê a seção `clareira` do camera3d.json (sem máscara)', () => {
    const c = lerOclusao(cameraJson);
    expect(c.cone_angulo_graus).toBe(50);
    expect(c.cone_raio_min).toBe(0.35);
    expect(c.cone_folga).toBe(0.8);
    expect(c.alcance_far).toBe(6.0);
    expect(c.tronco_min_y).toBe(1.0);
    // O modelo de máscara saiu: os campos dele não existem mais na reserva.
    expect(Object.keys(c).sort()).toEqual([
      'alcance_far',
      'cone_angulo_graus',
      'cone_folga',
      'cone_raio_min',
      'tronco_min_y',
    ]);
  });

  it('lixo/fora da faixa cai na reserva', () => {
    expect(lerOclusao(undefined)).toEqual(OCLUSAO_PADRAO);
    expect(lerOclusao({})).toEqual(OCLUSAO_PADRAO);
    expect(lerOclusao({ clareira: {} })).toEqual(OCLUSAO_PADRAO);
    expect(lerOclusao({ cone_angulo_graus: 0 }).cone_angulo_graus).toBe(50);
    expect(lerOclusao({ cone_angulo_graus: 120 }).cone_angulo_graus).toBe(50);
    expect(lerOclusao({ cone_folga: 0 }).cone_folga).toBe(0.8);
    expect(lerOclusao({ alcance_far: -2 }).alcance_far).toBe(6.0);
    expect(lerOclusao({ alcance_far: 0 }).alcance_far).toBe(6.0);
    // Os campos dos modelos antigos são ignorados (nem chegam a existir).
    expect(
      lerOclusao({ raio_far: 9, raio_perto: 12, espacamento: 9, lado_mascara: 1024 })
    ).toEqual(OCLUSAO_PADRAO);
  });

  it('tZoom vai de 0 no afastado a 1 no íntimo', () => {
    expect(tZoom(ALTURA_ZOOM_FAR)).toBe(0);
    expect(tZoom(ALTURA_ZOOM_PERTO)).toBe(1);
    expect(tZoom(16.5)).toBeCloseTo(0.5, 6);
    expect(tZoom(30)).toBe(0);
    expect(tZoom(2)).toBe(1);
    expect(tZoom(Number.NaN)).toBe(0);
  });
});

describe('oclusão — comprimento do cone', () => {
  it('afastado: alcance_far; íntimo: a distância da câmera; e cresce com o zoom', () => {
    expect(alcanceClareira(25, 60, cameraJson)).toBeCloseTo(6, 6);
    expect(alcanceClareira(8, 60, cameraJson)).toBeCloseTo(60, 6);
    expect(alcanceClareira(16.5, 60, cameraJson)).toBeCloseTo(33, 6);
    // Monotônico: quanto mais perto (altura menor), mais longo.
    const alturas = [25, 22, 18, 14, 10, 8];
    const alcances = alturas.map((h) => alcanceClareira(h, 60, cameraJson));
    for (let i = 1; i < alcances.length; i++) expect(alcances[i]).toBeGreaterThan(alcances[i - 1]);
    // O número do JSON manda; a distância da câmera pode ser outra.
    expect(alcanceClareira(25, 60, { clareira: { alcance_far: 2 } })).toBeCloseTo(2, 6);
    expect(alcanceClareira(8, 60, { clareira: { alcance_far: 2 } })).toBeCloseTo(60, 6);
    // Distância inválida (ou menor que o próprio alcance) não encolhe abaixo dele.
    expect(alcanceClareira(25, Number.NaN, cameraJson)).toBeCloseTo(6, 6);
    expect(alcanceClareira(8, 0, cameraJson)).toBeCloseTo(6, 6);
  });

  it('no afastado a ponta do cone tem o raio de antes (~2,4)', () => {
    const c = lerOclusao(cameraJson);
    const raio =
      Math.tan(((c.cone_angulo_graus * 0.5) * Math.PI) / 180) * (c.alcance_far - c.cone_folga);
    expect(raio).toBeGreaterThan(2.3);
    expect(raio).toBeLessThan(2.6);
  });
});

describe('oclusão — uniformes', () => {
  it('criarOclusao devolve só os uniformes do cone e o alcance', () => {
    const u = criarOclusao(cameraJson);
    expect(Object.keys(u).sort()).toEqual([
      'uOclusaoAlvo',
      'uOclusaoCam',
      'uOclusaoConeAlcance',
      'uOclusaoConeFolga',
      'uOclusaoConeRaioMin',
      'uOclusaoConeTan',
      'uOclusaoTroncoMinY',
    ]);
    expect(u.uOclusaoConeRaioMin.value).toBe(0.35);
    expect(u.uOclusaoConeFolga.value).toBe(0.8);
    expect(u.uOclusaoConeAlcance.value).toBe(6.0);
    expect(u.uOclusaoTroncoMinY.value).toBe(1.0);
    // Nada de textura/DataTexture/UV: o cone não usa máscara.
    expect((u as unknown as Record<string, unknown>).uClareiraMascara).toBeUndefined();
    expect((u as unknown as Record<string, unknown>).uClareiraRaio).toBeUndefined();
    expect((u as unknown as Record<string, unknown>).uOclusaoForcaCone).toBeUndefined();
    for (const valor of Object.values(u)) {
      expect((valor.value as { isTexture?: boolean }).isTexture).toBeUndefined();
    }
  });

  it('atualizarOclusao: alcance pela altura do zoom e câmera/alvo copiados', () => {
    const u = criarOclusao(cameraJson);
    // Afastado: cone curto.
    atualizarOclusao(u, 25, CAM, ALVO);
    expect(u.uOclusaoConeAlcance.value).toBeCloseTo(6, 6);
    // Íntimo: o cone chega à câmera (60 unidades).
    atualizarOclusao(u, 8, CAM, ALVO);
    expect(u.uOclusaoConeAlcance.value).toBeCloseTo(60, 6);
    // Meio: metade do caminho entre 6 e 60.
    atualizarOclusao(u, 16.5, CAM, ALVO);
    expect(u.uOclusaoConeAlcance.value).toBeCloseTo(33, 6);
    expect(u.uOclusaoCam.value.toArray()).toEqual([4, 60.5, 4]);
    expect(u.uOclusaoAlvo.value.toArray()).toEqual([4, 0.5, 4]);
  });

  it('configOclusao devolve a configuração resolvida', () => {
    const u = criarOclusao({ clareira: { alcance_far: 2, cone_angulo_graus: 40 } });
    expect(configOclusao(u).alcance_far).toBe(2);
    expect(configOclusao(u).cone_angulo_graus).toBe(40);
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

  it('o cone é o mesmo do íntimo, cortado pelo alcance', () => {
    const u = criarOclusao(cameraJson);
    const mat = new THREE.MeshLambertMaterial();
    aplicarOclusao(mat, u, 'folha');
    const sh = compilar(mat);
    // Cone aprovado: eixo animal→câmera, raio angular e beira suave por dither.
    expect(sh.fragmentShader).toContain('uniform vec3 uOclusaoCam;');
    expect(sh.fragmentShader).toContain('uniform vec3 uOclusaoAlvo;');
    expect(sh.fragmentShader).toContain(
      'max(uOclusaoConeRaioMin,\n        uOclusaoConeTan * max(0.0, oclusaoDist - uOclusaoConeFolga))'
    );
    expect(sh.fragmentShader).toContain('step(uOclusaoConeRaioMin, oclusaoDist)');
    expect(sh.fragmentShader).toContain('1.0 - smoothstep(oclusaoRaioCone * 0.7, oclusaoRaioCone, oclusaoPerp)');
    // O comprimento: um corte no eixo, alimentado por quadro.
    expect(sh.fragmentShader).toContain('uniform float uOclusaoConeAlcance;');
    expect(sh.fragmentShader).toContain('step(oclusaoDist, uOclusaoConeAlcance)');
    expect(sh.fragmentShader).toContain(
      'if (hashOclusao(gl_FragCoord.xy) < oclusaoForca) discard;'
    );
    // Sem textura, sem máscara e sem os uniforms dos modelos antigos.
    expect(sh.fragmentShader).not.toContain('texture2D');
    expect(sh.fragmentShader).not.toContain('uClareiraMascara');
    expect(sh.fragmentShader).not.toContain('uClareiraRaio');
    expect(sh.fragmentShader).not.toContain('uOclusaoForcaCone');
    expect(sh.uniforms.uOclusaoConeAlcance).toBe(u.uOclusaoConeAlcance);
    expect(sh.uniforms.uOclusaoAlvo).toBe(u.uOclusaoAlvo);
  });

  it('a casca só participa acima de tronco_min_y; a copa não', () => {
    const u = criarOclusao(cameraJson);
    const folha = new THREE.MeshLambertMaterial();
    aplicarOclusao(folha, u, 'folha');
    const shFolha = compilar(folha);
    expect(shFolha.fragmentShader).not.toContain('step(uOclusaoTroncoMinY, vOclusaoMundo.y)');
    expect(shFolha.fragmentShader).toContain('float oclusaoForca = oclusaoCone;');
    const casca = new THREE.MeshLambertMaterial();
    aplicarOclusao(casca, u, 'casca');
    const shCasca = compilar(casca);
    expect(shCasca.fragmentShader).toContain('step(uOclusaoTroncoMinY, vOclusaoMundo.y)');
    expect(shCasca.fragmentShader).toContain(
      'float oclusaoForca = oclusaoCone * step(uOclusaoTroncoMinY, vOclusaoMundo.y);'
    );
  });

  it('a assinatura de programa sufixa a do patch anterior e separa folha/casca', () => {
    const u = criarOclusao(cameraJson);
    const mat = comVentoFalso();
    aplicarOclusao(mat, u, 'folha');
    expect(mat.customProgramCacheKey?.()).toBe('vento-falso|oclusao-folha');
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
