import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { cobreLama, lerVolume, PADRAO, type Volume } from '../src/sim/relevo';
import { criarChao } from '../src/chao_view';
import { criarRelevo } from '../src/relevo_view';
import superficieJson from '../../dados/superficie.json';

/**
 * Relevo volumétrico (C6): a conta de quanto a casca levanta mora no shader;
 * aqui se provam a leitura dos números (`lerVolume`, `cobreLama`) e, como o
 * desenho é um PATCH de shader, a INJEÇÃO no fonte real do three
 * (`THREE.ShaderLib.lambert`) e a duplicação da malha, sem executar GLSL — o
 * WebGL local perde o contexto na cena inteira.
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

describe('cobertura de lama', () => {
  it('as bordas do JSON viram 0 e 1 (e o meio fica entre eles)', () => {
    const [l0, l1] = VOLUME.lama_borda;
    expect(cobreLama(0, 0, VOLUME)).toBe(0);
    expect(cobreLama(l0, 0, VOLUME)).toBe(0);
    expect(cobreLama((l0 + l1) / 2, 0, VOLUME)).toBeGreaterThan(0);
    expect(cobreLama((l0 + l1) / 2, 0, VOLUME)).toBeLessThan(1);
    expect(cobreLama(l1, 0, VOLUME)).toBe(1);
  });

  it('a lama é o complemento da neve: cobreLama = lama·(1 − neve)', () => {
    const umidade = 1;
    expect(cobreLama(umidade, 1, VOLUME)).toBeCloseTo(0, 6);
    expect(cobreLama(umidade, 0, VOLUME)).toBeCloseTo(1, 6);
    // Neve abaixo da borda não tira lama; neve no meio da borda tira uma parte.
    const [n0, n1] = VOLUME.neve_borda;
    expect(cobreLama(umidade, n0, VOLUME)).toBeCloseTo(1, 6);
    const meia = cobreLama(umidade, (n0 + n1) / 2, VOLUME);
    expect(meia).toBeGreaterThan(0);
    expect(meia).toBeLessThan(1);
    expect(cobreLama(umidade, n1, VOLUME)).toBe(0);
    expect(cobreLama(umidade, Number.NaN, VOLUME)).toBeCloseTo(1, 6);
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

describe('trilha: cor e vala (2026-11-30)', () => {
  it('a trilha é mais ESCURA que a neve e a vala não cava abaixo do chão', () => {
    const neve = VOLUME.cor_neve;
    const trilha = VOLUME.cor_trilha;
    const media = (c: [number, number, number]): number => (c[0] + c[1] + c[2]) / 3;
    // O contraste é o que faz a passagem ler no branco.
    expect(media(trilha)).toBeLessThan(media(neve));
    // Azul-acinzentada: o azul é o canal mais alto.
    expect(trilha[2]).toBeGreaterThan(trilha[0]);
    expect(trilha[2]).toBeGreaterThan(trilha[1]);
    // Com neve cheia e trilha cheia, a neve levanta mais do que a vala afunda
    // (o shader ainda grampeia em 0, senão a casca entraria no terreno).
    expect(VOLUME.neve_altura - VOLUME.vala).toBeGreaterThan(0);
  });

  it('a reserva do código repete a trilha do JSON', () => {
    expect(PADRAO.cor_trilha).toEqual(VOLUME.cor_trilha);
    expect(PADRAO.vala).toBe(VOLUME.vala);
    expect(PADRAO.trilha_borda).toEqual(VOLUME.trilha_borda);
    expect(PADRAO.vala_borda).toEqual(VOLUME.vala_borda);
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
    // O deslocamento continua por VÉRTICE, agora com a vala da trilha (que só
    // BAIXA o levantamento, nunca abaixo do terreno).
    expect(sh.vertexShader).toContain('transformed.y += max(relevoAltura - relevoVala + relevoTorrao, 0.0) / relevoEscalaY');
    // A8c: a lama da beira dos rios entra como G do splat.
    expect(sh.vertexShader).toContain('relevoSp.g = max(relevoSp.g, relevoSobe)');
    expect(sh.vertexShader).toContain('uRelevoValaBorda');

    // Fragmento: UM clipping_planes_fragment (com o descarte) e âncoras únicas.
    expect(contar(sh.fragmentShader, '#include <clipping_planes_fragment>')).toBe(1);
    expect(sh.fragmentShader).toContain('discard');
    // A cobertura/cor/trilha são do FRAGMENTO (borda fora dos triângulos).
    expect(sh.fragmentShader).toContain('uniform sampler2D tSplat');
    expect(sh.fragmentShader).toContain('vec4 relevoSp = texture2D(tSplat, relevoUv)');
    expect(sh.fragmentShader).toContain('relevoCobreT');
    expect(sh.fragmentShader).toContain('uRelevoBordaRuido');
    expect(sh.fragmentShader).toContain('uRelevoCorTrilha');
    // A trilha afunda pela cor e pelo gradiente de A.
    expect(sh.fragmentShader).toContain('vec3 relevoCorTrilha');
    expect(sh.fragmentShader).toContain('dFdx(relevoTrilha)');
    expect(sh.fragmentShader).toContain('uRelevoTrilhaBump');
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
      'uRelevoCorTrilha',
      'uRelevoVala',
      'uRelevoTrilhaBorda',
      'uRelevoValaBorda',
      'uRelevoBordaRuido',
      'uRelevoTrilhaBump',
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
    expect((sh.uniforms.uRelevoCorTrilha.value as THREE.Vector3).toArray()).toEqual(VOLUME.cor_trilha);
    expect(sh.uniforms.uRelevoVala.value).toBeCloseTo(VOLUME.vala, 6);
    expect((sh.uniforms.uRelevoTrilhaBorda.value as THREE.Vector2).toArray()).toEqual(VOLUME.trilha_borda);
    expect((sh.uniforms.uRelevoValaBorda.value as THREE.Vector2).toArray()).toEqual(VOLUME.vala_borda);
    // O ruído da borda é o que tira a aresta reta dos triângulos.
    expect(sh.uniforms.uRelevoBordaRuido.value).toBeGreaterThan(0.1);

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
