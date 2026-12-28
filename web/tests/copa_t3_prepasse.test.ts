/**
 * AC1 — pré-passe de profundidade nas copas T3 (o L2.2 da grama na folhagem
 * recortada). Prova por leitura: (1) o vértice do pré-passe é o MESMO texto da
 * copa (vento, brisa, pêndulo, curva, queda, billboard) com `invariant
 * gl_Position` nos dois; (2) o fragmento do pré-passe é o da copa cortado logo
 * depois do teste de alfa, com os dois `discard` (oclusão e recorte do atlas)
 * e nada de luz; (3) o estado de profundidade segue a chave; (4) a gêmea lê a
 * geometria, o `count`, o buffer e a esfera da copa na hora e só aparece com a
 * copa T3 e a chave. A imagem (0 px) é a captura à parte.
 */
import { afterEach, describe, expect, it } from 'vitest';
import * as THREE from 'three';
import camera3dJson from '../../dados/camera3d.json';
import folhagemJson from '../../dados/folhagem.json';
import { criarFolhagem } from '../src/folhagem_view';
import { criarOclusao } from '../src/oclusao_view';
import type { ChaoUniforms } from '../src/chao_view';
import { copaDaMalha, criarMateriaisFlora } from '../src/flora_detalhada';
import { criarUniformesPassagem } from '../src/flora_vento';
import { DEFINE_INVARIANTE_T3, ORDEM_PREPASSE_T3, fragmentoDePrepasseT3, gemeaDePrepasseT3 } from '../src/copa_t3_view';
import { OTIM } from '../src/otim';
import { FOLHAGENS } from '../src/sim/folhas_especie';
import { compilar, quadro } from './apoio/shader';

function materiais() {
  return criarMateriaisFlora({
    wind: { time: { value: 0 }, dir: { value: new THREE.Vector2(1, 0) }, force: { value: 0.4 } },
    folhagem: criarFolhagem(folhagemJson),
    oclusao: criarOclusao(camera3dJson),
    chao: {} as ChaoUniforms,
    passagem: criarUniformesPassagem(),
  });
}

afterEach(() => {
  OTIM.prepasseCopasT3 = true;
});

describe('AC1 — pré-passe de profundidade das copas T3', () => {
  it('a chave nasce ligada', () => {
    expect(OTIM.prepasseCopasT3).toBe(true);
  });

  it('cada copa T3 tem o material de pré-passe: clone, mesmo vértice com invariant, fragmento cortado no alfa', () => {
    const m = materiais();
    const copas = { copa: copaDaMalha(m, 'Folhas_Mata_0').t3, salgueiro: copaDaMalha(m, 'Folhas_Salgueiro_0').t3, perene: copaDaMalha(m, 'Folhas_Conifera_0').t3, betula: copaDaMalha(m, 'Folhas_Betula_0').t3 };
    expect(m.t3.pre.size).toBe(FOLHAGENS.length);
    for (const [nome, mat] of Object.entries(copas)) {
      const pre = m.t3.pre.get(mat)!;
      expect(pre, nome).toBeDefined();
      expect(pre).not.toBe(mat);
      expect(pre.name).toBe('copa-t3-pre');
      expect(pre.colorWrite).toBe(false);
      expect(pre.depthWrite).toBe(true);
      expect(pre.depthFunc).toBe(THREE.LessEqualDepth);
      expect(pre.side).toBe(mat.side);
      expect(pre.side).toBe(THREE.DoubleSide);
      expect(pre.vertexColors).toBe(mat.vertexColors);
      expect(pre.transparent).toBe(false);
      expect(pre.customProgramCacheKey()).toBe(`${mat.customProgramCacheKey()}|pre`);
      expect(mat.customProgramCacheKey()).toContain('copa-t3');
      expect(pre.defines).toEqual(mat.defines);
      expect(pre.defines?.[DEFINE_INVARIANTE_T3]).toBe('');

      const shC = compilar(mat);
      const shP = compilar(pre);
      // O vértice é o mesmo texto: vento, curva, queda e billboard.
      expect(shP.vertexShader).toBe(shC.vertexShader);
      expect(shP.vertexShader.startsWith(`#ifdef ${DEFINE_INVARIANTE_T3}\ninvariant gl_Position;\n#endif\n`)).toBe(true);
      expect(shP.vertexShader).toContain('aT3.xy * aT3.z');
      expect(shP.vertexShader).toContain('curvarPonto(');
      if (nome === 'salgueiro') expect(shP.vertexShader).toContain('aPendulo');
      // Os mesmos uniformes; os vivos são os mesmos objetos (atlas, queda, vento, oclusão).
      expect(Object.keys(shP.uniforms)).toEqual(Object.keys(shC.uniforms));
      for (const k of Object.keys(shC.uniforms)) expect(shP.uniforms[k], k).toStrictEqual(shC.uniforms[k]);
      for (const k of ['uAtlasT3', 'uWindTime', 'uWindForce', 'uQuedaT3', 'uOclusaoCam'])
        if (k in shC.uniforms) expect(shP.uniforms[k], k).toBe(shC.uniforms[k]);
      expect(shP.uniforms.uAtlasT3).toBe(m.t3.u.uAtlasT3);

      // Fragmento: o da copa até o teste de alfa, inclusive, e a saída vazia.
      const corte = shC.fragmentShader.indexOf('#include <alphatest_fragment>') + '#include <alphatest_fragment>'.length;
      expect(shP.fragmentShader.slice(0, corte)).toBe(shC.fragmentShader.slice(0, corte));
      expect(shP.fragmentShader.slice(corte)).toBe('\n\tgl_FragColor = vec4( 0.0 );\n}\n');
      const main = shP.fragmentShader.slice(shP.fragmentShader.indexOf('void main()'));
      // Os três `discard` da copa: dither da oclusão, sumiço da CÂMERA PRÓXIMA e recorte do atlas.
      expect(main.match(/discard/g)?.length).toBe(3);
      expect(main).toContain('oclusaoSome * 1.02)) discard;');
      expect(main).toContain('hashOclusao(gl_FragCoord.xy) < oclusaoForca) discard');
      expect(main).toContain('if (t3Tex.g * (1.0 + t3Lod * 0.35) < 0.5) discard;');
      expect(main).not.toContain('lights_');
      expect(main).not.toContain('outgoingLight');
      // Na copa, nenhum `discard` depois do corte.
      expect(shC.fragmentShader.slice(corte)).not.toContain('discard');
    }
  });

  it('o corte recusa fragmento sem teste de alfa ou com discard depois dele', () => {
    expect(() => fragmentoDePrepasseT3('void main() { }')).toThrow();
    expect(() => fragmentoDePrepasseT3('void main() {\n#include <alphatest_fragment>\nif (x) discard;\n}')).toThrow();
  });

  it('a copa segue a chave: EQUAL sem gravar profundidade e com invariant; desligada, o de antes', () => {
    const m = materiais();
    for (const mat of [copaDaMalha(m, 'Folhas_Mata_0').t3, copaDaMalha(m, 'Folhas_Salgueiro_0').t3, copaDaMalha(m, 'Folhas_Conifera_0').t3]) {
      expect(mat.depthFunc).toBe(THREE.EqualDepth);
      expect(mat.depthWrite).toBe(false);
      expect(mat.defines?.[DEFINE_INVARIANTE_T3]).toBe('');
      const v = mat.version;
      OTIM.prepasseCopasT3 = false;
      quadro(mat);
      expect(mat.depthFunc).toBe(THREE.LessEqualDepth);
      expect(mat.depthWrite).toBe(true);
      expect(mat.defines && DEFINE_INVARIANTE_T3 in mat.defines).toBe(false);
      expect(mat.version).toBeGreaterThan(v);
      expect(compilar(mat).vertexShader.startsWith('#ifdef')).toBe(true);
      OTIM.prepasseCopasT3 = true;
      quadro(mat);
      expect(mat.depthFunc).toBe(THREE.EqualDepth);
      expect(mat.depthWrite).toBe(false);
    }
    // A copa deitada e as sombras não mudam.
    expect(copaDaMalha(m, 'Folhas_Mata_0').deitadaT3.depthFunc).toBe(THREE.LessEqualDepth);
    expect(copaDaMalha(m, 'Folhas_Mata_0').deitadaT3.depthWrite).toBe(true);
    expect(copaDaMalha(m, 'Folhas_Mata_0').sombraT3.depthFunc).toBe(THREE.LessEqualDepth);
    expect(m.t3.pre.has(m.semCopa)).toBe(false);
    expect(m.semCopa.visible, 'a copa que não chegou não se desenha').toBe(false);
  });

  it('a gêmea lê da copa na hora: geometria, count, buffers, esfera; visível só com a copa T3 e a chave', () => {
    const m = materiais();
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(9), 3));
    const malha = new THREE.InstancedMesh(geo, copaDaMalha(m, 'Folhas_Mata_0').t3, 5);
    malha.name = 'flora:Folhas_Teste';
    malha.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(15), 3);
    malha.receiveShadow = false;
    const grupo = new THREE.Group();
    grupo.add(malha);
    const pre = (x: THREE.Material | THREE.Material[]): THREE.Material | undefined =>
      Array.isArray(x) ? undefined : m.t3.pre.get(x);
    const g = gemeaDePrepasseT3(malha, pre);

    expect(g.parent).toBe(malha);
    expect(g.name.startsWith('flora:')).toBe(false);
    expect(g.userData.gemeaPrepasse).toBe(true);
    expect(g.renderOrder).toBe(ORDEM_PREPASSE_T3);
    expect(malha.renderOrder).toBe(0);
    expect(g.castShadow).toBe(false);
    expect(g.layers).toBe(malha.layers);
    expect(g.material).toBe(m.t3.pre.get(copaDaMalha(m, 'Folhas_Mata_0').t3));
    // Matriz de mundo = a da copa (filha com identidade).
    grupo.position.set(3, 1, -2);
    grupo.updateMatrixWorld(true);
    expect(g.matrixWorld.equals(malha.matrixWorld)).toBe(true);
    // O que muda na copa chega à gêmea (receiveShadow depois da montagem, recorte, indexada).
    malha.receiveShadow = true;
    expect(g.receiveShadow).toBe(true);
    const outra = geo.clone();
    malha.geometry = outra;
    malha.count = 2;
    expect(g.geometry).toBe(outra);
    expect(g.count).toBe(2);
    expect(g.instanceMatrix).toBe(malha.instanceMatrix);
    expect(g.instanceColor).toBe(malha.instanceColor);
    malha.computeBoundingSphere();
    expect(g.boundingSphere).toBe(malha.boundingSphere);
    expect(g.frustumCulled).toBe(malha.frustumCulled);
    expect(g.intersectsFrustum).toBe(THREE.Mesh.prototype.intersectsFrustum);
    // Visibilidade: com a copa, a chave e o material T3.
    expect(g.visible).toBe(true);
    malha.visible = false;
    expect(g.visible).toBe(false);
    malha.visible = true;
    OTIM.prepasseCopasT3 = false;
    expect(g.visible).toBe(false);
    OTIM.prepasseCopasT3 = true;
    malha.material = m.semCopa;
    expect(g.visible).toBe(false);
    malha.material = copaDaMalha(m, 'Folhas_Salgueiro_0').t3;
    expect(g.visible).toBe(true);
    expect(g.material).toBe(m.t3.pre.get(copaDaMalha(m, 'Folhas_Salgueiro_0').t3));
    // Morre com a copa.
    let solta = 0;
    g.addEventListener('dispose', () => solta++);
    malha.dispose();
    expect(solta).toBe(1);
  });
});
