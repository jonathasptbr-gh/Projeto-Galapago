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
  estadoOclusao,
  forcasOclusao,
  lerOclusao,
  raioClareira,
  tZoom,
  type OclusaoCfg,
} from '../src/oclusao_view';
import { MATERIAIS_OCLUSAO } from '../src/world';
import cameraJson from '../src/data/camera3d.json';

/**
 * DOIS SISTEMAS (quinto pedido): cone no zoom próximo, disco de polígonos
 * gradual no afastado; só copa e casca. A prova cobre configuração, forças,
 * máscara (que o disco não depende da câmera) e a injeção no Lambert real —
 * sem GPU.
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

const PEQUENO = { largura: 8, altura: 8, origem: [0, 0] as [number, number] };
const CFG_PEQUENO: OclusaoCfg = {
  cone_angulo_graus: 50,
  cone_raio_min: 0.35,
  cone_folga: 0.8,
  raio_far: 2,
  raio_perto: 3,
  espacamento: 1.2,
  lado_mascara: 256,
  atualizacao_ms: 0,
  tronco_min_y: 1,
};

describe('oclusão — configuração', () => {
  it('lê a seção `clareira` do camera3d.json', () => {
    const c = lerOclusao(cameraJson);
    expect(c.cone_angulo_graus).toBe(50);
    expect(c.cone_raio_min).toBe(0.35);
    expect(c.cone_folga).toBe(0.8);
    expect(c.raio_far).toBe(2.4);
    expect(c.raio_perto).toBe(4.0);
    expect(c.espacamento).toBe(1.25);
    expect(c.lado_mascara).toBe(1024);
    expect(c.atualizacao_ms).toBe(120);
    expect(c.tronco_min_y).toBe(1.0);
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
    expect(lerOclusao({ lado_mascara: 1000 }).lado_mascara).toBe(1024);
    expect(lerOclusao({ lado_mascara: 512 }).lado_mascara).toBe(512);
    expect(lerOclusao({ atualizacao_ms: 5000 }).atualizacao_ms).toBe(120);
    expect(lerOclusao({ atualizacao_ms: 0 }).atualizacao_ms).toBe(0);
  });

  it('cone no íntimo e malha no afastado, encontrando em força zero', () => {
    expect(tZoom(ALTURA_ZOOM_FAR)).toBe(0);
    expect(tZoom(ALTURA_ZOOM_PERTO)).toBe(1);
    expect(tZoom(16.5)).toBeCloseTo(0.5, 6);
    // Afastado: só malha; íntimo: só cone.
    expect(forcasOclusao(25)).toEqual({ cone: 0, malha: 1 });
    expect(forcasOclusao(8)).toEqual({ cone: 1, malha: 0 });
    // No meio, o cone nasce em t=0,55 e a malha morre no mesmo ponto.
    expect(forcasOclusao(15.7).cone).toBe(0);
    expect(forcasOclusao(15.6).cone).toBeGreaterThan(0);
    expect(forcasOclusao(15.7).malha).toBeGreaterThan(0.3);
    expect(forcasOclusao(16.5).malha).toBeCloseTo(0.608, 2);
    expect(forcasOclusao(8.85).cone).toBe(1);
    // As duas se sobrepõem no meio (nada de altura sem transparência), mas o
    // cone está fraco quando a malha ainda vale.
    const meio = forcasOclusao(15.7);
    expect(meio.cone).toBe(0);
    expect(meio.malha).toBeGreaterThan(0.3);
    const sobre = forcasOclusao(13.9);
    expect(sobre.cone).toBeGreaterThan(0.1);
    expect(sobre.malha).toBeGreaterThan(0.03);
    expect(raioClareira(25, cameraJson)).toBeCloseTo(2.4, 6);
    expect(raioClareira(8, cameraJson)).toBeCloseTo(4.0, 6);
  });
});

describe('oclusão — máscara do disco', () => {
  it('cria textura RGBA8 e máscara inicialmente vazia', () => {
    const u = criarOclusao({ clareira: CFG_PEQUENO }, PEQUENO);
    const tex = u.uClareiraMascara.value as THREE.DataTexture;
    expect(tex.isTexture).toBe(true);
    expect(tex.image.width).toBe(256);
    expect(tex.image.height).toBe(256);
    expect(u.uClareiraOrigem.value.toArray()).toEqual([0, 0]);
    expect(u.uClareiraTam.value.toArray()).toEqual([8, 8]);
    const dados = (tex.image as { data: Uint8Array }).data;
    let abertos = 0;
    for (let i = 0; i < dados.length; i += 4) if (dados[i]) abertos++;
    expect(abertos).toBe(0);
    expect(estadoOclusao(u)!.malha.poligonos.length).toBeGreaterThan(10);
  });

  it('o disco abre em volta do ANIMAL e não depende da câmera', () => {
    const u = criarOclusao({ clareira: CFG_PEQUENO }, PEQUENO);
    const alvo = new THREE.Vector3(4, 0.5, 4);
    for (let i = 0; i < 80; i++) {
      atualizarOclusao(u, 25, new THREE.Vector3(0, 60, 0), alvo, 1 / 60);
    }
    const a = estadoOclusao(u)!;
    const antes = Array.from(a.forcas);
    expect(a.abertos).toBeGreaterThan(0);
    // Câmera do outro lado, mesmo animal: o disco NÃO muda.
    for (let i = 0; i < 80; i++) {
      atualizarOclusao(u, 25, new THREE.Vector3(8, 60, 8), alvo, 1 / 60);
    }
    const depois = Array.from(estadoOclusao(u)!.forcas);
    for (let i = 0; i < antes.length; i++) expect(depois[i]).toBeCloseTo(antes[i], 6);
    // O polígono do animal está aberto.
    const animal = a.malha.poligonos.find(
      (p) => Math.hypot(p.centro[0] - 4, p.centro[1] - 4) < 1.5
    );
    expect(animal).toBeTruthy();
    expect(a.forcas[animal!.id]).toBeGreaterThan(0.5);
  });

  it('o disco anda com o animal', () => {
    const u = criarOclusao({ clareira: CFG_PEQUENO }, PEQUENO);
    for (let i = 0; i < 80; i++) {
      atualizarOclusao(u, 25, new THREE.Vector3(0, 60, 0), new THREE.Vector3(2, 0.5, 2), 1 / 60);
    }
    const a = Array.from(estadoOclusao(u)!.forcas);
    for (let i = 0; i < 80; i++) {
      atualizarOclusao(u, 25, new THREE.Vector3(0, 60, 0), new THREE.Vector3(6, 0.5, 6), 1 / 60);
    }
    expect(Array.from(estadoOclusao(u)!.forcas)).not.toEqual(a);
  });
});

describe('oclusão — shader', () => {
  it('injeta posição de mundo no vértice (antes do vento)', () => {
    const u = criarOclusao({ clareira: CFG_PEQUENO }, PEQUENO);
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

  it('o cone do próximo e o disco gradual do afastado convivem no fragmento', () => {
    const u = criarOclusao({ clareira: CFG_PEQUENO }, PEQUENO);
    const mat = new THREE.MeshLambertMaterial();
    aplicarOclusao(mat, u, 'folha');
    const sh = compilar(mat);
    expect(sh.fragmentShader).toContain('uniform vec3 uOclusaoCam;');
    expect(sh.fragmentShader).toContain('uniform float uOclusaoForcaCone;');
    expect(sh.fragmentShader).toContain(
      'max(uOclusaoConeRaioMin,\n        uOclusaoConeTan * max(0.0, oclusaoDist - uOclusaoConeFolga))'
    );
    expect(sh.fragmentShader).toContain('step(uOclusaoConeRaioMin, oclusaoDist)');
    expect(sh.fragmentShader).toContain('* uOclusaoForcaCone');
    // Disco: amostra o polígono e aplica o gradiente de distância ao animal.
    expect(sh.fragmentShader).toContain('uniform sampler2D uClareiraMascara;');
    expect(sh.fragmentShader).toContain('uniform float uClareiraForca;');
    expect(sh.fragmentShader).toContain(
      'vec2 clareiraUv = (vOclusaoMundo.xz - vec2(0.0000, 0.0000)) / vec2(8.0000, 8.0000);'
    );
    // A força já vem do polígono (gradiente do animal assado na máscara).
    expect(sh.fragmentShader).toContain(
      'float clareiraMalha = texture2D(uClareiraMascara, clareiraUv).r * uClareiraForca;'
    );
    expect(sh.fragmentShader).not.toContain('uClareiraRaio');
    expect(sh.fragmentShader).toContain(
      'float oclusaoForca = max(oclusaoCone, clareiraMalha);'
    );
    expect(sh.fragmentShader).toContain(
      'if (hashOclusao(gl_FragCoord.xy) < oclusaoForca) discard;'
    );
    // A câmera NÃO entra na conta do disco (só o cone usa uOclusaoCam).
    expect(sh.fragmentShader).not.toContain('uOclusaoCam.xz');
    expect(sh.uniforms.uClareiraMascara).toBe(u.uClareiraMascara);
    expect(sh.uniforms.uClareiraForca).toBe(u.uClareiraForca);
  });

  it('a casca só participa acima de tronco_min_y; a copa não', () => {
    const u = criarOclusao({ clareira: CFG_PEQUENO }, PEQUENO);
    const folha = new THREE.MeshLambertMaterial();
    aplicarOclusao(folha, u, 'folha');
    const shFolha = compilar(folha);
    expect(shFolha.fragmentShader).not.toContain('step(uOclusaoTroncoMinY, vOclusaoMundo.y)');
    const casca = new THREE.MeshLambertMaterial();
    aplicarOclusao(casca, u, 'casca');
    const shCasca = compilar(casca);
    expect(shCasca.fragmentShader).toContain('step(uOclusaoTroncoMinY, vOclusaoMundo.y)');
  });

  it('a assinatura de programa sufixa a do patch anterior', () => {
    const u = criarOclusao({ clareira: CFG_PEQUENO }, PEQUENO);
    const mat = comVentoFalso();
    aplicarOclusao(mat, u, 'folha');
    expect(mat.customProgramCacheKey?.()).toBe('vento-falso|oclusao-folha');
  });

  it('só copa e casca recebem; vegetação baixa e chão ficam fora', () => {
    expect(MATERIAIS_OCLUSAO.bark).toBe('casca');
    expect(MATERIAIS_OCLUSAO.leafTree).toBe('folha');
    expect(MATERIAIS_OCLUSAO.leafUnder).toBeUndefined();
    expect(MATERIAIS_OCLUSAO.leafGrass).toBeUndefined();
    expect(MATERIAIS_OCLUSAO.ground).toBeUndefined();
    expect(Object.keys(MATERIAIS_OCLUSAO).sort()).toEqual(['bark', 'leafTree']);
  });

  it('configOclusao devolve a configuração resolvida', () => {
    const u = criarOclusao({ clareira: CFG_PEQUENO }, PEQUENO);
    expect(configOclusao(u).raio_far).toBe(2);
    expect(configOclusao(u).lado_mascara).toBe(256);
  });
});
