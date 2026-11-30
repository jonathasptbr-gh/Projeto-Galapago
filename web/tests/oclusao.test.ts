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
  lerOclusao,
  raioClareira,
  tZoom,
  type OclusaoCfg,
} from '../src/oclusao_view';
import { MATERIAIS_OCLUSAO } from '../src/world';
import cameraJson from '../src/data/camera3d.json';

/**
 * CLAREIRA DE POLÍGONOS (terceiro modelo): a bolha virou uma malha de células
 * ativas/inativas. Aqui se prova a CONFIGURAÇÃO, a MÁSCARA (que nasce zerada e
 * recebe os polígonos abertos) e a INJEÇÃO no fonte real do Lambert. A
 * compilação de verdade do GLSL roda no Chromium/SwiftShader da página de
 * prova; estes testes não executam GPU.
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

/** Opções pequenas para a prova não rasterizar o mapa inteiro em cada caso. */
const PEQUENO = { largura: 8, altura: 8, origem: [0, 0] as [number, number] };
const CFG_PEQUENO: OclusaoCfg = {
  raio_far: 2,
  raio_perto: 3,
  histerese: 0.25,
  espacamento: 1.2,
  lado_mascara: 256,
  atualizacao_ms: 0,
};

describe('clareira de polígonos — configuração', () => {
  it('lê a seção `clareira` do camera3d.json', () => {
    const c = lerOclusao(cameraJson);
    expect(c.raio_far).toBe(2.4);
    expect(c.raio_perto).toBe(4.0);
    expect(c.histerese).toBe(0.25);
    expect(c.espacamento).toBe(1.25);
    expect(c.lado_mascara).toBe(1024);
    expect(c.atualizacao_ms).toBe(120);
  });

  it('lixo/fora da faixa cai na reserva; raios invertidos voltam ao padrão', () => {
    expect(lerOclusao(undefined)).toEqual(OCLUSAO_PADRAO);
    expect(lerOclusao({})).toEqual(OCLUSAO_PADRAO);
    expect(lerOclusao({ clareira: {} })).toEqual(OCLUSAO_PADRAO);
    expect(lerOclusao({ raio_far: -2, histerese: 2 }).raio_far).toBe(2.4);
    expect(lerOclusao({ histerese: 2 }).histerese).toBe(0.25);
    // 0 é válido para a histerese (sem folga).
    expect(lerOclusao({ histerese: 0 }).histerese).toBe(0);
    // Lado de textura precisa ser potência de dois na faixa.
    expect(lerOclusao({ lado_mascara: 512 }).lado_mascara).toBe(512);
    expect(lerOclusao({ lado_mascara: 1000 }).lado_mascara).toBe(1024);
    expect(lerOclusao({ lado_mascara: 64 }).lado_mascara).toBe(1024);
    // Intervalo de atualização 0..1000.
    expect(lerOclusao({ atualizacao_ms: 0 }).atualizacao_ms).toBe(0);
    expect(lerOclusao({ atualizacao_ms: 5000 }).atualizacao_ms).toBe(120);
    // Corredor que ENCOLHE ao aproximar não existe: o par inteiro volta.
    const c = lerOclusao({ raio_far: 5, raio_perto: 3 });
    expect(c.raio_far).toBe(OCLUSAO_PADRAO.raio_far);
    expect(c.raio_perto).toBe(OCLUSAO_PADRAO.raio_perto);
  });

  it('o raio do caminho interpola 2,4→4,0 com o zoom', () => {
    expect(tZoom(ALTURA_ZOOM_FAR)).toBe(0);
    expect(tZoom(ALTURA_ZOOM_PERTO)).toBe(1);
    expect(tZoom(16.5)).toBeCloseTo(0.5, 6);
    expect(raioClareira(25, cameraJson)).toBeCloseTo(2.4, 6);
    expect(raioClareira(8, cameraJson)).toBeCloseTo(4.0, 6);
    expect(raioClareira(16.5, cameraJson)).toBeCloseTo(3.2, 6);
  });
});

describe('clareira de polígonos — máscara', () => {
  it('cria a textura RGBA8 do tamanho configurado e uma malha por cobertura', () => {
    const u = criarOclusao({ clareira: CFG_PEQUENO }, PEQUENO);
    const tex = u.uClareiraMascara.value as THREE.DataTexture;
    expect(tex.isTexture).toBe(true);
    expect(tex.image.width).toBe(256);
    expect(tex.image.height).toBe(256);
    expect(tex.wrapS).toBe(THREE.ClampToEdgeWrapping);
    expect(tex.generateMipmaps).toBe(false);
    expect(u.uClareiraOrigem.value.toArray()).toEqual([0, 0]);
    expect(u.uClareiraTam.value.toArray()).toEqual([8, 8]);
    const estado = estadoOclusao(u);
    expect(estado).not.toBeNull();
    expect(estado!.malha.poligonos.length).toBeGreaterThan(10);
    // Nasce TODA opaca: nenhum caminho aberto antes do primeiro quadro.
    let abertos = 0;
    for (const v of (tex.image as { data: Uint8Array }).data) if (v) abertos++;
    expect(abertos).toBe(0);
  });

  it('atualizar abre os polígonos do segmento e pinta a máscara', () => {
    const u = criarOclusao({ clareira: CFG_PEQUENO }, PEQUENO);
    const cam = new THREE.Vector3(4, 30, 14);
    const alvo = new THREE.Vector3(4, 0.5, 4);
    atualizarOclusao(u, 25, cam, alvo);
    const estado = estadoOclusao(u)!;
    expect(estado.abertos).toBeGreaterThan(0);
    const dados = (u.uClareiraMascara.value.image as { data: Uint8Array }).data;
    let pintados = 0;
    for (const v of dados) if (v) pintados++;
    expect(pintados).toBeGreaterThan(100);
    // O polígono do animal (centro do mapa) está aberto.
    const animal = estado.malha.poligonos.find(
      (p) => Math.hypot(p.centro[0] - 4, p.centro[1] - 4) < 1.5
    );
    expect(animal).toBeTruthy();
    expect(estado.ativos[animal!.id]).toBe(1);
  });

  it('o estado vira com a câmera: outro lado abre outros polígonos', () => {
    const u = criarOclusao({ clareira: CFG_PEQUENO }, PEQUENO);
    const alvo = new THREE.Vector3(4, 0.5, 4);
    atualizarOclusao(u, 25, new THREE.Vector3(4, 30, 14), alvo);
    const a = estadoOclusao(u)!;
    const antes = Array.from(a.ativos);
    atualizarOclusao(u, 25, new THREE.Vector3(14, 30, 4), alvo);
    const depois = Array.from(a.ativos);
    expect(depois).not.toEqual(antes);
    expect(estadoOclusao(u)!.abertos).toBeGreaterThan(0);
  });
});

describe('clareira de polígonos — shader', () => {
  it('injeta a posição de mundo no vértice (instanciada e não instanciada)', () => {
    const u = criarOclusao({ clareira: CFG_PEQUENO }, PEQUENO);
    const mat = comVentoFalso();
    aplicarOclusao(mat, u, 'folha');
    const sh = compilar(mat);
    expect(sh.vertexShader).toContain('varying vec3 vClareiraMundo;');
    expect(sh.vertexShader).toContain(
      'vClareiraMundo = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz;'
    );
    expect(sh.vertexShader).toContain(
      'vClareiraMundo = (modelMatrix * vec4(transformed, 1.0)).xyz;'
    );
    // A posição cai depois do begin_vertex e ANTES do vento do patch anterior.
    const pos = sh.vertexShader.indexOf('vClareiraMundo = (modelMatrix * instanceMatrix');
    expect(pos).toBeGreaterThan(sh.vertexShader.indexOf('#include <begin_vertex>'));
    expect(sh.vertexShader.indexOf('transformed.x += sin(uVentoTime) * 0.01;')).toBeGreaterThan(pos);
  });

  it('o fragmento amostra a máscara no xz e descarta o texel aberto', () => {
    const u = criarOclusao({ clareira: CFG_PEQUENO }, PEQUENO);
    const mat = new THREE.MeshLambertMaterial();
    aplicarOclusao(mat, u, 'folha');
    const sh = compilar(mat);
    expect(sh.fragmentShader).toContain('uniform sampler2D uClareiraMascara;');
    // Origem e tamanho ficam FIXOS no fonte (o mapa de prova é 8×8 em 0,0).
    expect(sh.fragmentShader).toContain(
      'vec2 clareiraUv = (vClareiraMundo.xz - vec2(0.0000, 0.0000)) / vec2(8.0000, 8.0000);'
    );
    expect(sh.fragmentShader).not.toContain('uniform vec2 uClareiraOrigem;');
    expect(sh.fragmentShader).toContain(
      'if (texture2D(uClareiraMascara, clareiraUv).r > 0.5) discard;'
    );
    // Sem dither, sem ruído, sem máscara de folhas: a decisão é a célula.
    expect(sh.fragmentShader).not.toContain('hashOclusao');
    expect(sh.fragmentShader).not.toContain('texture2D(uOclusaoFolhas');
    // Os uniforms são os MESMOS objetos vivos do conjunto.
    expect(sh.uniforms.uClareiraMascara).toBe(u.uClareiraMascara);
    expect(sh.uniforms.uClareiraOrigem).toBe(u.uClareiraOrigem);
    expect(sh.uniforms.uClareiraTam).toBe(u.uClareiraTam);
  });

  it('a assinatura de programa sufixa a do patch anterior', () => {
    const u = criarOclusao({ clareira: CFG_PEQUENO }, PEQUENO);
    const mat = comVentoFalso();
    aplicarOclusao(mat, u, 'folha');
    expect(mat.customProgramCacheKey?.()).toBe('vento-falso|clareira-folha');
    const cru = new THREE.MeshLambertMaterial();
    cru.customProgramCacheKey = () => '';
    aplicarOclusao(cru, u, 'casca');
    expect(cru.customProgramCacheKey?.()).toBe('|clareira-casca');
  });

  it('copa, casca, sub-bosque e capim recebem clareira; só o chão fica fora', () => {
    expect(MATERIAIS_OCLUSAO.bark).toBe('casca');
    expect(MATERIAIS_OCLUSAO.leafTree).toBe('folha');
    // Toda a vegetação abre o caminho: sub-bosque e capim inclusive. A grama
    // volumétrica é patcheada dentro de `criarGrama`.
    expect(MATERIAIS_OCLUSAO.leafUnder).toBe('folha');
    expect(MATERIAIS_OCLUSAO.leafGrass).toBe('folha');
    expect(MATERIAIS_OCLUSAO.ground).toBeUndefined();
    expect(Object.keys(MATERIAIS_OCLUSAO).sort()).toEqual(['bark', 'leafGrass', 'leafTree', 'leafUnder']);
  });

  it('configOclusao devolve a configuração resolvida presa ao conjunto', () => {
    const u = criarOclusao({ clareira: CFG_PEQUENO }, PEQUENO);
    expect(configOclusao(u).raio_far).toBe(2);
    expect(configOclusao(u).lado_mascara).toBe(256);
  });
});
