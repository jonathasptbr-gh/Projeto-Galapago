import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import * as THREE from 'three';
import superficieJson from '../src/data/superficie.json';
import { gramaDosChunks } from '../src/sim/mapa/grama_chunk';
import {
  DEFINE_ESTILO_INST,
  DEFINE_INVARIANTE,
  ORDEM_GRAMA_ANTES_DO_CHAO,
  ORDEM_PREPASSE,
  criarSistemaGrama,
} from '../src/grama_view';
import { criarNuvens } from '../src/nuvens';
import { OTIM } from '../src/otim';

/**
 * L2.2 — pré-passe de profundidade dos cartões. Prova por leitura: (1) o
 * vértice do pré-passe é o MESMO texto do cartão (C6: nuvem, patch, aEstilo,
 * passagem) com `invariant gl_Position` nos dois; (2) o fragmento do
 * pré-passe só faz o teste de alfa do three; (3) o estado de profundidade
 * segue a chave; (4) cada malha de cartão tem a gêmea com a mesma geometria,
 * o mesmo buffer de instância, o mesmo recorte e a mesma visibilidade; (5) a
 * reserva põe a grama antes do chão. A imagem (0 px) é a captura à parte.
 */

interface ShaderFalso {
  uniforms: Record<string, THREE.IUniform>;
  vertexShader: string;
  fragmentShader: string;
}
function compilar(mat: THREE.Material): ShaderFalso {
  const sh: ShaderFalso = {
    uniforms: {},
    vertexShader: THREE.ShaderLib.lambert.vertexShader,
    fragmentShader: THREE.ShaderLib.lambert.fragmentShader,
  };
  mat.onBeforeCompile(sh as never, null as never);
  return sh;
}
const quadro = (mat: THREE.Material, malha: THREE.Object3D): void =>
  mat.onBeforeRender(null as never, null as never, null as never, null as never, malha, null as never);

function montar() {
  const sis = criarSistemaGrama({}, superficieJson, criarNuvens());
  const [{ lote }] = gramaDosChunks([[8, 11]], 42);
  const m = sis.malhas(lote, [8 * 16, 11 * 16]);
  const cartao = m.camadas.cartoes[0];
  const grupo = cartao.parent as THREE.Group;
  const gemeas = grupo.children.filter((o) => o.name.endsWith(':pre')) as THREE.InstancedMesh[];
  return { sis, m, cartao, grupo, gemeas };
}

// A chave nasce ligada (2026-12-16, medida no aparelho); o teste garante e devolve o padrão.
beforeEach(() => {
  OTIM.prepasseCartoes = true;
});

afterEach(() => {
  OTIM.prepasseCartoes = true;
  OTIM.gramaAntesDoChao = false;
  OTIM.estiloPorInstancia = true;
});

describe('L2.2 — pré-passe de profundidade dos cartões', () => {
  it('o material do pré-passe: clone do cartão, mesmo vértice com invariant, fragmento só de alfa', () => {
    const { cartao, gemeas } = montar();
    const matCartao = cartao.material as THREE.MeshLambertMaterial;
    const pre = gemeas[0].material as THREE.MeshLambertMaterial;
    expect(pre).not.toBe(matCartao);
    expect(pre.name).toBe('grama-cartao-pre');
    expect(pre.colorWrite).toBe(false);
    expect(pre.depthWrite).toBe(true);
    expect(pre.depthFunc).toBe(THREE.LessEqualDepth);
    // As mesmas entradas do vértice e do alfa.
    expect(pre.map).toBe(matCartao.map);
    expect(pre.alphaTest).toBe(matCartao.alphaTest);
    expect(pre.side).toBe(THREE.DoubleSide);
    expect(pre.transparent).toBe(false);
    expect(pre.customProgramCacheKey()).toBe(`${matCartao.customProgramCacheKey()}|pre`);
    expect(matCartao.customProgramCacheKey()).toContain('nuvem');

    // C6: o vértice é o mesmo texto; os defines também (estilo + invariante).
    const shC = compilar(matCartao);
    const shP = compilar(pre);
    expect(shP.vertexShader).toBe(shC.vertexShader);
    expect(shP.vertexShader.startsWith(`#ifdef ${DEFINE_INVARIANTE}\ninvariant gl_Position;\n#endif\n`)).toBe(true);
    expect(shP.vertexShader).toContain('vNuvemXZ');
    expect(shP.vertexShader).toContain('aEstilo');
    expect(shP.vertexShader).toContain('passagemEm(');
    expect(pre.defines).toEqual(matCartao.defines);
    expect(pre.defines?.[DEFINE_INVARIANTE]).toBe('');
    expect(pre.defines?.[DEFINE_ESTILO_INST]).toBe('');
    // Os uniforms vivos são os mesmos objetos (vento, passagem, splat).
    for (const k of ['uPassagem', 'uVentoTime', 'tSplat', 'uGramaAltura']) expect(shP.uniforms[k]).toBe(shC.uniforms[k]);

    // Fragmento: o alfa do three (map_fragment + alphatest_fragment) e nada de luz.
    const main = shP.fragmentShader.slice(shP.fragmentShader.indexOf('void main()'));
    expect(main).toContain('#include <map_fragment>');
    expect(main).toContain('#include <alphatest_fragment>');
    expect(main).not.toContain('lights_');
    expect(main).not.toContain('nuvemMascara');
    expect(shC.fragmentShader.indexOf('#include <map_fragment>')).toBeLessThan(shC.fragmentShader.indexOf('#include <alphatest_fragment>'));
    // No cartão, entre os dois, nada mexe no alfa (só no rgb).
    const entre = shC.fragmentShader.slice(
      shC.fragmentShader.indexOf('#include <map_fragment>'),
      shC.fragmentShader.indexOf('#include <alphatest_fragment>')
    );
    expect(entre).not.toMatch(/diffuseColor\s*(\.a\b|\.[rgb]*a[rgb]*\s*[*+-]?=|\s*[*+-]?=)/);
  });

  it('o cartão segue a chave: EQUAL sem gravar profundidade e com invariant; desligada, o de antes', () => {
    const { cartao } = montar();
    const mat = cartao.material as THREE.MeshLambertMaterial;
    expect(mat.depthFunc).toBe(THREE.EqualDepth);
    expect(mat.depthWrite).toBe(false);
    expect(mat.defines?.[DEFINE_INVARIANTE]).toBe('');
    const v = mat.version;
    OTIM.prepasseCartoes = false;
    quadro(mat, cartao);
    expect(mat.depthFunc).toBe(THREE.LessEqualDepth);
    expect(mat.depthWrite).toBe(true);
    expect(mat.defines && DEFINE_INVARIANTE in mat.defines).toBe(false);
    expect(mat.version).toBeGreaterThan(v);
    // O estilo continua com a chave dele.
    expect(mat.defines?.[DEFINE_ESTILO_INST]).toBe('');
    OTIM.prepasseCartoes = true;
    quadro(mat, cartao);
    expect(mat.depthFunc).toBe(THREE.EqualDepth);
    expect(mat.depthWrite).toBe(false);
    expect(mat.defines?.[DEFINE_INVARIANTE]).toBe('');
  });

  it('o estilo por instância desligado chega também ao pré-passe (C6)', () => {
    const { cartao, gemeas } = montar();
    const mat = cartao.material as THREE.Material;
    const pre = gemeas[0].material as THREE.Material;
    OTIM.estiloPorInstancia = false;
    quadro(mat, cartao);
    quadro(pre, gemeas[0]);
    expect(mat.defines && DEFINE_ESTILO_INST in mat.defines).toBe(false);
    expect(pre.defines && DEFINE_ESTILO_INST in pre.defines).toBe(false);
    expect(compilar(pre).vertexShader).toBe(compilar(mat).vertexShader);
  });

  it('uma gêmea por malha de cartão: mesma geometria, mesmo buffer, mesmo recorte, renderOrder −2', () => {
    const { m, grupo, gemeas } = montar();
    const cartoes = m.camadas.cartoes;
    expect(cartoes.length).toBeGreaterThan(1);
    expect(gemeas.length).toBe(cartoes.length);
    // `camadas` não muda: quem conta grama não vê as gêmeas.
    expect(cartoes.every((c) => !c.name.endsWith(':pre'))).toBe(true);
    // Tufo, flor e beira não têm gêmea.
    for (const nome of ['tufos', 'flores', 'beira'] as const)
      for (const c of m.camadas[nome]) expect(c.parent!.children.some((o) => o.name.endsWith(':pre'))).toBe(false);
    const frustum = new THREE.Frustum();
    const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 200);
    cam.position.set(8 * 16 + 2, 40, 11 * 16 + 2);
    cam.lookAt(8 * 16 + 2, 0, 11 * 16 + 2);
    cam.updateMatrixWorld();
    frustum.setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
    grupo.updateMatrixWorld(true);
    let dentro = 0;
    for (const c of cartoes) {
      const g = gemeas.find((x) => x.name === `${c.name}:pre`)!;
      expect(g).toBeDefined();
      expect(g.parent).toBe(c.parent);
      expect(g.geometry).toBe(c.geometry);
      expect(g.geometry.getAttribute('aEstilo')).toBe(c.geometry.getAttribute('aEstilo'));
      expect(g.instanceMatrix).toBe(c.instanceMatrix);
      expect(g.instanceColor).toBe(null);
      expect(g.count).toBe(c.count);
      expect(g.layers).toBe(c.layers);
      expect(g.renderOrder).toBe(ORDEM_PREPASSE);
      expect(c.renderOrder).toBe(0);
      expect(g.castShadow).toBe(false);
      expect(g.receiveShadow).toBe(c.receiveShadow);
      expect(g.matrixAutoUpdate).toBe(false);
      expect(g.frustumCulled).toBe(true);
      expect(g.boundingSphere).toBe(c.boundingSphere);
      const v = c.intersectsFrustum(frustum);
      expect(g.intersectsFrustum(frustum)).toBe(v);
      if (v) dentro++;
      // Visibilidade: com a malha e com a chave.
      expect(g.visible).toBe(true);
      c.visible = false;
      expect(g.visible).toBe(false);
      c.visible = true;
      OTIM.prepasseCartoes = false;
      expect(g.visible).toBe(false);
      OTIM.prepasseCartoes = true;
    }
    expect(dentro).toBeGreaterThan(0);
    expect(dentro).toBeLessThan(cartoes.length);
  });

  it('o dispose da malha leva a gêmea junto', () => {
    const { m, gemeas } = montar();
    let soltas = 0;
    for (const g of gemeas) g.addEventListener('dispose', () => soltas++);
    m.dispose();
    expect(soltas).toBe(gemeas.length);
  });

  it('reserva: com gramaAntesDoChao as quatro camadas vão a renderOrder −1 (a gêmea segue antes)', () => {
    const { m, gemeas } = montar();
    const todas = [...m.camadas.cartoes, ...m.camadas.tufos, ...m.camadas.flores, ...m.camadas.beira];
    expect(todas.every((c) => c.renderOrder === 0)).toBe(true);
    OTIM.gramaAntesDoChao = true;
    expect(todas.every((c) => c.renderOrder === ORDEM_GRAMA_ANTES_DO_CHAO)).toBe(true);
    expect(gemeas.every((g) => g.renderOrder < ORDEM_GRAMA_ANTES_DO_CHAO)).toBe(true);
  });
});
