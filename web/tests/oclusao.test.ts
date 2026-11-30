import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import {
  OCLUSAO_PADRAO,
  aplicarOclusao,
  atualizarOclusao,
  configOclusao,
  coneTan,
  criarOclusao,
  distanciaAoSegmento,
  forcasOclusao,
  lerOclusao,
  mascaraCorredor,
  raioConeOclusao,
  smoothstep,
} from '../src/oclusao_view';
import {
  FOLHAS_COBERTURA_MAX,
  FOLHAS_COBERTURA_MIN,
  FOLHAS_LADO,
  texturaFolhasOclusao,
} from '../src/oclusao_folhas';
import { MATERIAIS_OCLUSAO } from '../src/world';
import cameraJson from '../src/data/camera3d.json';

/**
 * Oclusão da vegetação (revisão de 2026-12-01): como no resto das fatias de
 * desenho, a prova é a INJEÇÃO no fonte real do three (`ShaderLib.lambert`),
 * sem executar GLSL. A compilação de verdade roda na página temporária do
 * Chromium/SwiftShader; aqui se verifica que o código certo entra na âncora
 * certa, que o patch anterior (vento) é encadeado, que a copa ganha o véu de
 * folhas e a casca não, e que o sub-bosque fica FORA da fiação.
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

describe('oclusão da vegetação (revisão de 2026-12-01)', () => {
  it('lê a seção `oclusao` do camera3d.json', () => {
    const c = lerOclusao(cameraJson);
    expect(c.cone_angulo_graus).toBe(65);
    expect(c.cone_raio_min).toBe(0.35);
    expect(c.clareira_raio).toBe(2.2);
    expect(c.cone_de).toBe(9);
    expect(c.cone_ate).toBe(13);
    expect(c.clareira_de).toBe(20);
    expect(c.clareira_ate).toBe(24);
    expect(c.folhas_escala).toBe(1.5);
    expect(c.folhas_densidade).toBe(0.9);
    expect(c.tronco_min_y).toBe(1.0);
  });

  it('cfg ausente/lixo/fora da faixa cai na reserva; rampa invertida volta ao padrão', () => {
    expect(lerOclusao(undefined)).toEqual(OCLUSAO_PADRAO);
    expect(lerOclusao({})).toEqual(OCLUSAO_PADRAO);
    expect(lerOclusao({ clareira_raio: -2, folhas_densidade: 1.5 })).toEqual(OCLUSAO_PADRAO);
    // Ângulo de 0° ou 90° não descreve cone: volta à reserva.
    expect(lerOclusao({ cone_angulo_graus: 0 }).cone_angulo_graus).toBe(65);
    expect(lerOclusao({ cone_angulo_graus: 120 }).cone_angulo_graus).toBe(65);
    // `cone_de` acima de `cone_ate` não descreve rampa: o par inteiro volta.
    const c = lerOclusao({ cone_de: 18, cone_ate: 12, clareira_raio: 4 });
    expect(c.cone_de).toBe(OCLUSAO_PADRAO.cone_de);
    expect(c.cone_ate).toBe(OCLUSAO_PADRAO.cone_ate);
    expect(c.clareira_raio).toBe(4);
  });

  it('cone de 65°: o raio abre por ângulo, 6,37 a 10 unidades e 19,1 a 30', () => {
    // tan(32,5°) ≈ 0,6371: o meio-ângulo da abertura CHEIA de 65°.
    expect(coneTan(65)).toBeCloseTo(0.63707, 4);
    expect(raioConeOclusao(10, cameraJson)).toBeCloseTo(6.3707, 3);
    expect(raioConeOclusao(30, cameraJson)).toBeCloseTo(19.112, 2);
    // Perto do animal o raio mínimo manda (protege o corpo dele).
    expect(raioConeOclusao(0, cameraJson)).toBe(0.35);
    expect(raioConeOclusao(0.1, cameraJson)).toBe(0.35);
    expect(raioConeOclusao(0.6, cameraJson)).toBeCloseTo(0.3822, 3);
    // Distância negativa/lixo não vira raio negativo.
    expect(raioConeOclusao(-5, cameraJson)).toBe(0.35);
    expect(raioConeOclusao(Number.NaN, cameraJson)).toBe(0.35);
  });

  it('smoothstep com as bordas na ordem certa: cheio ≤9, meio em 11, zero ≥13', () => {
    // Rampa ascendente é a única forma usada (edge0 < edge1): nada de
    // `smoothstep(13, 9, h)`, que é indefinido no GLSL.
    expect(smoothstep(9, 13, 8)).toBe(0);
    expect(smoothstep(9, 13, 9)).toBe(0);
    expect(smoothstep(9, 13, 11)).toBeCloseTo(0.5, 6);
    expect(smoothstep(9, 13, 13)).toBe(1);
    expect(smoothstep(9, 13, 40)).toBe(1);
    expect(smoothstep(9, 13, 10)).toBeGreaterThan(smoothstep(9, 13, 9.5));
  });

  it('forças: cone cheio no zoom máximo, corredor cheio no afastado', () => {
    const perto = forcasOclusao(8);
    expect(perto.cone).toBe(1);
    expect(perto.corredor).toBe(0);
    const longe = forcasOclusao(25);
    expect(longe.cone).toBe(0);
    expect(longe.corredor).toBe(1);
    // Meio da rampa do cone (9→13) e do corredor (20→24).
    expect(forcasOclusao(11).cone).toBeCloseTo(0.5, 6);
    expect(forcasOclusao(10).cone).toBeGreaterThan(0.5);
    expect(forcasOclusao(12).cone).toBeLessThan(0.5);
    expect(forcasOclusao(22).corredor).toBeCloseTo(0.5, 6);
    // Bordas exatas: 13 zera o cone, 9 já está cheio.
    expect(forcasOclusao(13).cone).toBe(0);
    expect(forcasOclusao(9).cone).toBe(1);
    // Fora da faixa, grampeia; altura inválida cai no afastado (seguro).
    expect(forcasOclusao(0).cone).toBe(1);
    expect(forcasOclusao(40).corredor).toBe(1);
    expect(forcasOclusao(Number.NaN)).toEqual(forcasOclusao(25));
  });

  it('corredor: 1 na linha câmera→animal, 0 no raio e 0 atrás do animal', () => {
    const cam = new THREE.Vector3(0, 30, 30);
    const alvo = new THREE.Vector3(0, 0.5, 0);
    const meio = cam.clone().lerp(alvo, 0.5);
    expect(mascaraCorredor(meio, cam, alvo, cameraJson)).toBe(1);
    expect(mascaraCorredor(cam, cam, alvo, cameraJson)).toBe(1);
    expect(mascaraCorredor(alvo, cam, alvo, cameraJson)).toBe(1);
    // A 70% do raio ainda é 1; a 2,2 (o raio) já é 0; além, 0.
    const dir = alvo.clone().sub(cam).normalize();
    const lado = new THREE.Vector3(1, 0, 0);
    const a70 = meio.clone().addScaledVector(lado, 2.2 * 0.7);
    expect(mascaraCorredor(a70, cam, alvo, cameraJson)).toBe(1);
    const noRaio = meio.clone().addScaledVector(lado, 2.2);
    expect(mascaraCorredor(noRaio, cam, alvo, cameraJson)).toBeLessThan(0.01);
    const fora = meio.clone().addScaledVector(lado, 4);
    expect(mascaraCorredor(fora, cam, alvo, cameraJson)).toBe(0);
    // Atrás do animal (além da ponta do segmento): a distância cai na ponta
    // (o animal), e o véu não abre o que está do outro lado dele.
    const atras = alvo.clone().addScaledVector(dir, 5);
    expect(distanciaAoSegmento(atras, cam, alvo)).toBeCloseTo(5, 6);
    expect(mascaraCorredor(atras, cam, alvo, cameraJson)).toBe(0);
    // E a distância é 3D: um deslocamento perpendicular ao segmento (aqui,
    // subindo no plano dele) também conta, mesmo com a câmera inclinada.
    const cima = dir.clone().cross(lado).normalize();
    const acima = meio.clone().addScaledVector(cima, 2.2);
    expect(distanciaAoSegmento(acima, cam, alvo)).toBeCloseTo(2.2, 6);
    expect(mascaraCorredor(acima, cam, alvo, cameraJson)).toBeLessThan(0.01);
  });

  it('injeta a posição de mundo no vértice (instanciada e não instanciada)', () => {
    const u = criarOclusao(cameraJson);
    const mat = comVentoFalso();
    aplicarOclusao(mat, u, 'folha');
    const sh = compilar(mat);

    expect(sh.vertexShader).toContain('varying vec3 vOclusaoMundo;');
    expect(sh.vertexShader).toContain(
      'vOclusaoMundo = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz;'
    );
    expect(sh.vertexShader).toContain(
      'vOclusaoMundo = (modelMatrix * vec4(transformed, 1.0)).xyz;'
    );
    // O código cai depois do `begin_vertex` e ANTES do deslocamento do vento:
    // a máscara fica presa à copa, não escorrega a cada rajada.
    const posInjecao = sh.vertexShader.indexOf('vOclusaoMundo = (modelMatrix * instanceMatrix');
    expect(posInjecao).toBeGreaterThan(sh.vertexShader.indexOf('#include <begin_vertex>'));
    expect(sh.vertexShader.indexOf('transformed.x += sin(uVentoTime) * 0.01;')).toBeGreaterThan(
      posInjecao
    );
  });

  it('injeta o cone de 65° e o corredor no fragmento, com os uniforms vivos', () => {
    const u = criarOclusao(cameraJson);
    const mat = comVentoFalso();
    aplicarOclusao(mat, u, 'folha');
    const sh = compilar(mat);

    expect(sh.fragmentShader).toContain('uniform vec3 uOclusaoCam;');
    expect(sh.fragmentShader).toContain('uniform vec3 uOclusaoAlvo;');
    expect(sh.fragmentShader).toContain('uniform float uOclusaoConeTan;');
    expect(sh.fragmentShader).toContain('uniform float uOclusaoConeRaioMin;');
    expect(sh.fragmentShader).toContain('uniform float uOclusaoForcaCone;');
    // Raio ANGULAR, raio mínimo e a proteção do animal.
    expect(sh.fragmentShader).toContain(
      'max(uOclusaoConeRaioMin, uOclusaoConeTan * max(oclusaoDist, 0.0))'
    );
    expect(sh.fragmentShader).toContain('step(uOclusaoConeRaioMin, oclusaoDist)');
    expect(sh.fragmentShader).toContain(
      '1.0 - smoothstep(oclusaoRaioCone * 0.7, oclusaoRaioCone, oclusaoPerp)'
    );
    // Corredor: segmento câmera→animal, s grampeado nas pontas, raio 2,2.
    expect(sh.fragmentShader).toContain('uniform float uOclusaoRaioCorredor;');
    expect(sh.fragmentShader).toContain('uniform float uOclusaoForcaCorredor;');
    expect(sh.fragmentShader).toContain(
      'clamp(dot(vOclusaoMundo - uOclusaoCam, oclusaoSegDir), 0.0, oclusaoSegL)'
    );
    expect(sh.fragmentShader).toContain(
      '1.0 - smoothstep(uOclusaoRaioCorredor * 0.7, uOclusaoRaioCorredor, oclusaoPerpSeg)'
    );
    expect(sh.fragmentShader).toContain('hashOclusao(gl_FragCoord.xy)');
    // Os uniforms do shader são os MESMOS objetos vivos do conjunto.
    expect(sh.uniforms.uOclusaoCam).toBe(u.uOclusaoCam);
    expect(sh.uniforms.uOclusaoForcaCone).toBe(u.uOclusaoForcaCone);
    expect(sh.uniforms.uOclusaoFolhas).toBe(u.uOclusaoFolhas);
    expect(u.uOclusaoConeTan.value).toBeCloseTo(0.63707, 4);
    expect(u.uOclusaoRaioCorredor.value).toBe(2.2);
  });

  it('a folha ganha o véu de folhas; a casca NÃO', () => {
    const u = criarOclusao(cameraJson);
    const folha = new THREE.MeshLambertMaterial();
    aplicarOclusao(folha, u, 'folha');
    const sh = compilar(folha);
    expect(sh.fragmentShader).toContain('uniform sampler2D uOclusaoFolhas;');
    expect(sh.fragmentShader).toContain('uniform float uOclusaoFolhasEscala;');
    expect(sh.fragmentShader).toContain('uniform float uOclusaoFolhasDensidade;');
    // Amostra em xz de MUNDO: o padrão fica preso à copa.
    expect(sh.fragmentShader).toContain(
      'texture2D(uOclusaoFolhas, vOclusaoMundo.xz * uOclusaoFolhasEscala).r'
    );
    // Limiar interpolado: 0 no corredor = todas as folhas; 1 = só a máscara.
    expect(sh.fragmentShader).toContain(
      'mix(1.0, oclusaoFolha * uOclusaoFolhasDensidade, oclusaoCorredor)'
    );
    expect(sh.fragmentShader).toContain('> oclusaoLimiar) discard;');

    const casca = new THREE.MeshLambertMaterial();
    aplicarOclusao(casca, u, 'casca');
    const shCasca = compilar(casca);
    expect(shCasca.fragmentShader).not.toContain('uOclusaoFolhas');
    expect(shCasca.fragmentShader).not.toContain('texture2D(');
    // A casca obedece ao corredor por dither e só acima de tronco_min_y.
    expect(shCasca.fragmentShader).toContain('uniform float uOclusaoTroncoMinY;');
    expect(shCasca.fragmentShader).toContain('step(uOclusaoTroncoMinY, vOclusaoMundo.y)');
    expect(shCasca.fragmentShader).toContain('discard;');
  });

  it('textura de folhas: 128×128, densa (~69%), com falhas e determinística', () => {
    const a = texturaFolhasOclusao();
    const b = texturaFolhasOclusao();
    expect(a.lado).toBe(FOLHAS_LADO);
    expect(a.dados.length).toBe(FOLHAS_LADO * FOLHAS_LADO);
    expect(a.cobertura).toBeGreaterThanOrEqual(FOLHAS_COBERTURA_MIN);
    expect(a.cobertura).toBeLessThanOrEqual(FOLHAS_COBERTURA_MAX);
    let falhas = 0;
    let cheios = 0;
    for (const v of a.dados) {
      if (v === 0) falhas++;
      else cheios++;
    }
    // "Densa mas com falhas": existe muito pixel de folha e muito de vazio.
    expect(cheios).toBeGreaterThan(0);
    expect(falhas).toBeGreaterThan(FOLHAS_LADO * FOLHAS_LADO * 0.2);
    // Determinística: mesma semente, mesmos bytes.
    expect(Array.from(a.dados)).toEqual(Array.from(b.dados));
    expect(a.cobertura).toBeCloseTo(b.cobertura, 12);
  });

  it('a textura de folhas entra no material como textura viva', () => {
    const u = criarOclusao(cameraJson);
    const tex = u.uOclusaoFolhas.value as THREE.DataTexture;
    expect(tex.isTexture).toBe(true);
    expect(tex.image.width).toBe(FOLHAS_LADO);
    expect(tex.image.height).toBe(FOLHAS_LADO);
    expect(tex.wrapS).toBe(THREE.RepeatWrapping);
    expect(tex.generateMipmaps).toBe(true);
  });

  it('só copa e casca recebem oclusão; sub-bosque, capim e chão ficam fora', () => {
    // A fiação do `buildWorld` itera ESTA tabela, então ela é a prova do que
    // recebe o patch — samambaias/arbustos (`leafUnder`) não estão nela.
    expect(MATERIAIS_OCLUSAO.bark).toBe('casca');
    expect(MATERIAIS_OCLUSAO.leafTree).toBe('folha');
    expect(MATERIAIS_OCLUSAO.leafUnder).toBeUndefined();
    expect(MATERIAIS_OCLUSAO.leafGrass).toBeUndefined();
    expect(MATERIAIS_OCLUSAO.ground).toBeUndefined();
    expect(Object.keys(MATERIAIS_OCLUSAO).sort()).toEqual(['bark', 'leafTree']);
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

  it('atualizar escreve câmera, alvo e as forças do quadro', () => {
    const u = criarOclusao(cameraJson);
    const cam = new THREE.Vector3(1, 30, 2);
    const alvo = new THREE.Vector3(3, 0.5, 4);
    atualizarOclusao(u, 8, cam, alvo);
    expect(u.uOclusaoCam.value.equals(cam)).toBe(true);
    expect(u.uOclusaoAlvo.value.equals(alvo)).toBe(true);
    expect(u.uOclusaoForcaCone.value).toBe(1);
    expect(u.uOclusaoForcaCorredor.value).toBe(0);
    expect(u.uOclusaoConeRaioMin.value).toBe(0.35);
    expect(u.uOclusaoFolhasEscala.value).toBe(1.5);
    expect(u.uOclusaoFolhasDensidade.value).toBe(0.9);
    expect(u.uOclusaoTroncoMinY.value).toBe(1);

    atualizarOclusao(u, 25, cam, alvo);
    expect(u.uOclusaoForcaCone.value).toBe(0);
    expect(u.uOclusaoForcaCorredor.value).toBe(1);
    expect(configOclusao(u).clareira_raio).toBe(2.2);

    // Altura intermediária: as duas forças convivem (nenhuma explode).
    atualizarOclusao(u, 16, cam, alvo);
    expect(u.uOclusaoForcaCone.value).toBe(0);
    expect(u.uOclusaoForcaCorredor.value).toBe(0);
  });
});
