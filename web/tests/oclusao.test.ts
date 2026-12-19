import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import {
  OCLUSAO_PADRAO,
  aplicarOclusao,
  atualizarOclusao,
  coneTan,
  criarOclusao,
  lerOclusao,
} from '../src/oclusao_view';
import { MATERIAIS_OCLUSAO } from '../src/world';
import cameraJson from '../src/data/camera3d.json';

/**
 * UM CONE SÓ (oitavo pedido): o cone aprovado do zoom próximo vale igual no
 * afastado e vai até a CÂMERA nos dois — sem máscara, textura, malha, peso de
 * zoom ou comprimento máximo. A prova cobre configuração, uniformes, a
 * atualização por quadro e a injeção no Lambert real — sem GPU.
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
  it('lê a seção `clareira` do camera3d.json (só o cone, sem máscara)', () => {
    const c = lerOclusao(cameraJson);
    expect(c.cone_angulo_graus).toBe(50);
    expect(c.cone_raio_min).toBe(0.35);
    expect(c.cone_folga).toBe(0.8);
    expect(c.tronco_min_y).toBe(1.0);
    expect(Object.keys(c).sort()).toEqual([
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
    expect(lerOclusao({ cone_raio_min: -1 }).cone_raio_min).toBe(0.35);
    // Os campos dos modelos antigos são ignorados (nem chegam a existir).
    expect(
      lerOclusao({
        alcance_far: 9,
        raio_far: 9,
        raio_perto: 12,
        espacamento: 9,
        lado_mascara: 1024,
      })
    ).toEqual(OCLUSAO_PADRAO);
  });
});

describe('oclusão — uniformes', () => {
  it('criarOclusao devolve só os uniformes do cone (sem alcance)', () => {
    const u = criarOclusao(cameraJson);
    expect(Object.keys(u).sort()).toEqual([
      'uOclusaoAlvo',
      'uOclusaoCam',
      'uOclusaoConeFolga',
      'uOclusaoConeRaioMin',
      'uOclusaoConeTan',
      'uOclusaoTroncoMinY',
    ]);
    expect(u.uOclusaoConeRaioMin.value).toBe(0.35);
    expect(u.uOclusaoConeFolga.value).toBe(0.8);
    expect(u.uOclusaoTroncoMinY.value).toBe(1.0);
    // Nada de textura, máscara, alcance ou peso de zoom.
    const bruto = u as unknown as Record<string, unknown>;
    expect(bruto.uClareiraMascara).toBeUndefined();
    expect(bruto.uClareiraRaio).toBeUndefined();
    expect(bruto.uOclusaoConeAlcance).toBeUndefined();
    expect(bruto.uOclusaoForcaCone).toBeUndefined();
    for (const valor of Object.values(u)) {
      expect((valor.value as { isTexture?: boolean }).isTexture).toBeUndefined();
    }
  });

  it('atualizarOclusao só copia câmera e alvo (o cone vai até a câmera)', () => {
    const u = criarOclusao(cameraJson);
    atualizarOclusao(u, CAM, ALVO);
    expect(u.uOclusaoCam.value.toArray()).toEqual([4, 60.5, 4]);
    expect(u.uOclusaoAlvo.value.toArray()).toEqual([4, 0.5, 4]);
    // O alvo é o ANIMAL: o cone acompanha o bicho, não a câmera.
    const outro = new THREE.Vector3(10, 1, -3);
    atualizarOclusao(u, CAM, outro);
    expect(u.uOclusaoAlvo.value.toArray()).toEqual([10, 1, -3]);
    expect(u.uOclusaoCam.value.toArray()).toEqual([4, 60.5, 4]);
  });

  it('os uniformes nascem da configuração resolvida', () => {
    const u = criarOclusao({ clareira: { cone_angulo_graus: 40, cone_folga: 1.2 } });
    expect(u.uOclusaoConeTan.value).toBe(coneTan(40));
    expect(u.uOclusaoConeFolga.value).toBe(1.2);
    const p = criarOclusao(undefined);
    expect(p.uOclusaoConeTan.value).toBe(coneTan(OCLUSAO_PADRAO.cone_angulo_graus));
    expect(p.uOclusaoConeRaioMin.value).toBe(OCLUSAO_PADRAO.cone_raio_min);
    expect(p.uOclusaoConeFolga.value).toBe(OCLUSAO_PADRAO.cone_folga);
    expect(p.uOclusaoTroncoMinY.value).toBe(OCLUSAO_PADRAO.tronco_min_y);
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

  it('o cone é o mesmo nos dois zooms, inteiro até a câmera', () => {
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
    expect(
      sh.fragmentShader
    ).toContain('1.0 - smoothstep(oclusaoRaioCone * 0.7, oclusaoRaioCone, oclusaoPerp)');
    expect(sh.fragmentShader).toContain(
      'if (hashOclusao(gl_FragCoord.xy) < oclusaoForca) discard;'
    );
    // Sem corte de comprimento, textura, máscara ou peso de zoom.
    expect(sh.fragmentShader).not.toContain('uOclusaoConeAlcance');
    expect(sh.fragmentShader).not.toContain('uClareiraMascara');
    expect(sh.fragmentShader).not.toContain('uClareiraRaio');
    expect(sh.fragmentShader).not.toContain('uOclusaoForcaCone');
    expect(sh.fragmentShader).not.toContain('texture2D');
    expect(sh.uniforms.uOclusaoCam).toBe(u.uOclusaoCam);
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
