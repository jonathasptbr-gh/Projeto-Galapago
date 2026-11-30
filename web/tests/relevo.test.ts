import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { alturaRelevo, cobreLama, cobreNeve, lerVolume, PADRAO, type Volume } from '../src/sim/relevo';
import { criarChao } from '../src/chao_view';
import { criarRelevo } from '../src/relevo_view';
import superficieJson from '../src/data/superficie.json';

/**
 * Relevo volumétrico (C6): a CONTA (quanto a casca levanta) é provada pelos
 * números; o desenho é um PATCH de shader, então as últimas provas checam a
 * INJEÇÃO no fonte real do three (`THREE.ShaderLib.lambert`) e a duplicação da
 * malha, sem executar GLSL — o WebGL local perde o contexto na cena inteira.
 */

const VOLUME = superficieJson.visual.volume as Volume;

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

function contar(texto: string, agulha: string): number {
  return texto.split(agulha).length - 1;
}

/** Os uniforms vivos do chão (o splat, o detalhe e o canto do mundo). */
function chaoDeProva(): ReturnType<typeof criarChao> {
  return criarChao(new THREE.MeshLambertMaterial(), superficieJson);
}

describe('relevo (regra pura)', () => {
  it('sem neve e sem umidade o chão não levanta', () => {
    expect(alturaRelevo(0, 0, VOLUME)).toBe(0);
    // Negativo e NaN caem em 0 (nada de altura negativa).
    expect(alturaRelevo(-1, -2, VOLUME)).toBe(0);
    expect(alturaRelevo(Number.NaN, Number.NaN, VOLUME)).toBe(0);
    // Só uma das máscaras inválida vira 0 NAQUELE canal: a outra continua.
    expect(alturaRelevo(Number.NaN, 0.8, VOLUME)).toBeCloseTo(alturaRelevo(0, 0.8, VOLUME), 6);
    expect(alturaRelevo(0.8, Number.NaN, VOLUME)).toBeGreaterThan(0);
  });

  it('a altura cresce com a neve e com a umidade', () => {
    const neveBaixa = alturaRelevo(0.3, 0, VOLUME);
    const neveAlta = alturaRelevo(0.6, 0, VOLUME);
    expect(neveBaixa).toBeGreaterThan(0);
    expect(neveAlta).toBeGreaterThan(neveBaixa);

    const lamaFraca = alturaRelevo(0, 0.5, VOLUME);
    const lamaForte = alturaRelevo(0, 0.9, VOLUME);
    expect(lamaFraca).toBeGreaterThan(0);
    expect(lamaForte).toBeGreaterThan(lamaFraca);
  });

  it('a neve domina: cobre a lama e levanta mais que ela', () => {
    // Com R = 1 a neve cobre por inteiro: a altura é só a da neve.
    expect(alturaRelevo(1, 1, VOLUME)).toBeCloseTo(VOLUME.neve_altura, 6);
    expect(alturaRelevo(1, 1, VOLUME)).toBeGreaterThan(alturaRelevo(0, 1, VOLUME));
    expect(VOLUME.neve_altura).toBeGreaterThan(VOLUME.lama_altura);
    expect(cobreLama(1, 1, VOLUME)).toBe(0);
  });

  it('a lama some onde a neve cobre', () => {
    // Umidade máxima sem neve: lama cheia.
    expect(cobreLama(1, 0, VOLUME)).toBeCloseTo(1, 6);
    expect(alturaRelevo(0, 1, VOLUME)).toBeCloseTo(VOLUME.lama_altura, 6);
    // A mesma umidade com neve cheia não levanta nada de lama.
    expect(cobreLama(1, 1, VOLUME)).toBe(0);
    expect(alturaRelevo(1, 1, VOLUME)).toBeCloseTo(VOLUME.neve_altura, 6);
  });

  it('entrada absurda não produz NaN nem negativo', () => {
    const casos: [number, number][] = [
      [Number.NaN, Number.NaN],
      [Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY],
      [99, 99],
      [-99, 99],
      [0.001, Number.NaN],
    ];
    for (const [neve, umidade] of casos) {
      const h = alturaRelevo(neve, umidade, VOLUME);
      expect(Number.isFinite(h)).toBe(true);
      expect(h).toBeGreaterThanOrEqual(0);
      expect(h).toBeLessThanOrEqual(VOLUME.neve_altura + VOLUME.lama_altura);
    }
  });
});

describe('cobertura de neve e de lama', () => {
  it('as bordas do JSON viram 0 e 1 (e o meio fica entre eles)', () => {
    const [n0, n1] = VOLUME.neve_borda;
    expect(cobreNeve(0, VOLUME)).toBe(0);
    expect(cobreNeve(n0, VOLUME)).toBe(0);
    expect(cobreNeve((n0 + n1) / 2, VOLUME)).toBeGreaterThan(0);
    expect(cobreNeve((n0 + n1) / 2, VOLUME)).toBeLessThan(1);
    expect(cobreNeve(n1, VOLUME)).toBe(1);
    expect(cobreNeve(1, VOLUME)).toBe(1);
    expect(cobreNeve(Number.NaN, VOLUME)).toBe(0);

    const [l0, l1] = VOLUME.lama_borda;
    expect(cobreLama(0, 0, VOLUME)).toBe(0);
    expect(cobreLama(l0, 0, VOLUME)).toBe(0);
    expect(cobreLama((l0 + l1) / 2, 0, VOLUME)).toBeGreaterThan(0);
    expect(cobreLama((l0 + l1) / 2, 0, VOLUME)).toBeLessThan(1);
    expect(cobreLama(l1, 0, VOLUME)).toBe(1);
  });

  it('a lama é o complemento da neve: cobreLama = lama·(1 − neve)', () => {
    const umidade = 1;
    const comNeve = cobreLama(umidade, 1, VOLUME);
    expect(comNeve).toBeCloseTo(0, 6);
    expect(cobreLama(umidade, 0, VOLUME)).toBeCloseTo(1, 6);
    // Meia neve: a lama perde exatamente a fração coberta.
    const neve = 0.4;
    const coberta = cobreNeve(neve, VOLUME);
    expect(cobreLama(umidade, neve, VOLUME)).toBeCloseTo(1 - coberta, 6);
  });

  it('a reserva do código repete o JSON', () => {
    expect(VOLUME).toEqual(PADRAO);
    // Cfg ausente, nulo ou com lixo cai na mesma reserva.
    expect(lerVolume(undefined)).toEqual(PADRAO);
    expect(lerVolume(null)).toEqual(PADRAO);
    expect(lerVolume({ neve_altura: Number.NaN, lama_borda: 'x', cor_neve: [1] })).toEqual(PADRAO);
    // Um valor válido é lido sem trocar o resto.
    expect(lerVolume({ neve_altura: 0.4 }).neve_altura).toBe(0.4);
    expect(lerVolume({ neve_altura: 0.4 }).lama_altura).toBe(PADRAO.lama_altura);
  });
});

describe('relevo (camada de desenho C6)', () => {
  it('injeta o descarte, o bump e a cor no fonte real do Lambert', () => {
    const chao = chaoDeProva();
    const fonte = new THREE.Mesh(new THREE.PlaneGeometry(2, 2, 1, 1), new THREE.MeshLambertMaterial());
    const relevo = criarRelevo(fonte, chao.uniforms, superficieJson);
    const sh = compilar(relevo.mesh.material as THREE.Material);

    // Vértice: varying, splat por mundo, deslocamento e instância.
    expect(sh.vertexShader).toContain('varying vec2 vRelevoXZ');
    expect(sh.vertexShader).toContain('vRelevoXZ = relevoMundo.xz');
    expect(sh.vertexShader).toContain('#ifdef USE_INSTANCING');
    expect(sh.vertexShader).toContain('instanceMatrix');
    expect(sh.vertexShader).toContain('transformed.y += relevoAltura / relevoEscalaY');

    // Fragmento: UM clipping_planes_fragment (com o descarte) e âncoras únicas.
    expect(contar(sh.fragmentShader, '#include <clipping_planes_fragment>')).toBe(1);
    expect(sh.fragmentShader).toContain('discard');
    expect(contar(sh.fragmentShader, '#include <color_fragment>')).toBe(1);
    expect(contar(sh.fragmentShader, '#include <normal_fragment_begin>')).toBe(1);
    expect(sh.fragmentShader).toContain('diffuseColor.rgb *= mix(relevoCorLama, relevoCorNeve');
    // Textura volumétrica: derivadas de tela do grão (bump sem normal map).
    expect(sh.fragmentShader).toContain('dFdx(relevoGrao)');
    expect(sh.fragmentShader).toContain('dFdy(relevoGrao)');
    expect(sh.fragmentShader).toContain('uRelevoBump');
    expect(sh.fragmentShader).toContain('uRelevoBrilho');
    expect(sh.fragmentShader).toContain('vRelevoUp < 0.55');
  });

  it('os uniforms ativos vêm do JSON e os do chão são os MESMOS objetos', () => {
    const chao = chaoDeProva();
    const fonte = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshLambertMaterial());
    const relevo = criarRelevo(fonte, chao.uniforms, superficieJson);
    const sh = compilar(relevo.mesh.material as THREE.Material);

    for (const nome of [
      'tSplat',
      'tDetalhe',
      'uChaoOrigem',
      'uChaoTam',
      'uRelevoNeve',
      'uRelevoLama',
      'uRelevoBordaN',
      'uRelevoBordaL',
      'uRelevoGrao',
      'uRelevoBump',
      'uRelevoBrilho',
      'uRelevoCorNeve',
      'uRelevoCorLama',
    ]) {
      expect(sh.uniforms[nome]).toBeDefined();
    }
    // Por REFERÊNCIA: o splat sobe em `chao.atualizar` e a casca vê na hora.
    expect(sh.uniforms.tSplat).toBe(chao.uniforms.tSplat);
    expect(sh.uniforms.tDetalhe).toBe(chao.uniforms.tDetalhe);
    expect(sh.uniforms.uChaoOrigem).toBe(chao.uniforms.uChaoOrigem);
    expect(sh.uniforms.uChaoTam).toBe(chao.uniforms.uChaoTam);

    // Os números do desenho são os do JSON.
    expect(sh.uniforms.uRelevoNeve.value).toBeCloseTo(VOLUME.neve_altura, 6);
    expect(sh.uniforms.uRelevoLama.value).toBeCloseTo(VOLUME.lama_altura, 6);
    expect((sh.uniforms.uRelevoBordaN.value as THREE.Vector2).toArray()).toEqual(VOLUME.neve_borda);
    expect((sh.uniforms.uRelevoBordaL.value as THREE.Vector2).toArray()).toEqual(VOLUME.lama_borda);
    expect(sh.uniforms.uRelevoGrao.value).toBeCloseTo(VOLUME.grao, 6);
    expect(sh.uniforms.uRelevoBump.value).toBeCloseTo(VOLUME.relevo, 6);
    expect(sh.uniforms.uRelevoBrilho.value).toBeCloseTo(VOLUME.brilho_neve, 6);
    expect((sh.uniforms.uRelevoCorNeve.value as THREE.Vector3).toArray()).toEqual(VOLUME.cor_neve);
    expect((sh.uniforms.uRelevoCorLama.value as THREE.Vector3).toArray()).toEqual(VOLUME.cor_lama);

    const material = relevo.mesh.material as THREE.MeshLambertMaterial;
    expect(material.customProgramCacheKey()).toContain('relevo');
    expect(material.polygonOffset).toBe(true);
    expect(material.polygonOffsetFactor).toBe(-2);
    expect(material.polygonOffsetUnits).toBe(-2);
    expect(material.color.getHex()).toBe(0xffffff);
  });

  it('duplica o InstancedMesh com a mesma geometria e as mesmas matrizes', () => {
    const chao = chaoDeProva();
    const geo = new THREE.BoxGeometry(1, 1, 1);
    const fonte = new THREE.InstancedMesh(geo, new THREE.MeshLambertMaterial(), 2);
    const m = new THREE.Matrix4();
    m.compose(
      new THREE.Vector3(1, 0.5, -2),
      new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), 0.4),
      new THREE.Vector3(1, 1, 1)
    );
    fonte.setMatrixAt(0, m);
    m.compose(new THREE.Vector3(-3, 0, 4), new THREE.Quaternion(), new THREE.Vector3(1, 1, 1));
    fonte.setMatrixAt(1, m);
    fonte.instanceMatrix.needsUpdate = true;
    fonte.visible = false;
    fonte.computeBoundingSphere();

    const relevo = criarRelevo(fonte, chao.uniforms, superficieJson);
    const copia = relevo.mesh as THREE.InstancedMesh;

    expect(copia).toBeInstanceOf(THREE.InstancedMesh);
    expect(copia.geometry).toBe(geo);
    expect(copia.count).toBe(2);
    expect(copia.visible).toBe(false);
    expect(copia.castShadow).toBe(false);
    expect(copia.receiveShadow).toBe(true);
    expect(copia.name).toBe('relevo');
    expect(copia.material).not.toBe(fonte.material);
    // Sem cor de instância: a casca pinta neve/lama, não herda a cor do chão.
    expect(copia.instanceColor).toBeNull();

    const a = new THREE.Matrix4();
    const b = new THREE.Matrix4();
    for (let i = 0; i < 2; i++) {
      fonte.getMatrixAt(i, a);
      copia.getMatrixAt(i, b);
      expect(b.equals(a)).toBe(true);
    }
  });

  it('duplica um Mesh comum com posição, rotação, escala e visibilidade', () => {
    const chao = chaoDeProva();
    const geo = new THREE.PlaneGeometry(3, 3, 2, 2);
    const fonte = new THREE.Mesh(geo, new THREE.MeshLambertMaterial());
    fonte.position.set(1, 0.4, -2);
    fonte.rotation.set(0.2, 0.7, -0.1);
    fonte.scale.set(1.5, 2, 0.5);
    fonte.visible = false;

    const relevo = criarRelevo(fonte, chao.uniforms, superficieJson);
    const copia = relevo.mesh as THREE.Mesh;
    expect(copia).toBeInstanceOf(THREE.Mesh);
    expect(copia.geometry).toBe(geo);
    expect(copia.position.equals(fonte.position)).toBe(true);
    expect(copia.quaternion.equals(fonte.quaternion)).toBe(true);
    expect(copia.scale.equals(fonte.scale)).toBe(true);
    expect(copia.visible).toBe(false);
    expect(copia.receiveShadow).toBe(true);
    expect(copia.castShadow).toBe(false);
    // `atualizar` existe e não faz upload: o splat sobe pelo chão.
    expect(() => relevo.atualizar()).not.toThrow();
  });
});
