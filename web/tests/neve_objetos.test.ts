import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { criarChao } from '../src/chao_view';
import {
  aplicarNeveNoObjeto,
  lerNeveObjetos,
  NEVE_PADRAO,
} from '../src/neve_objetos';
import superficieJson from '../src/data/superficie.json';

/**
 * Neve nos objetos (2026-11-30): o patch é um `onBeforeCompile` num Lambert que
 * já existe (troncos, pedras e troncos caídos). Como no resto das fatias de
 * desenho, a prova é a INJEÇÃO no fonte real do three
 * (`THREE.ShaderLib.lambert`), sem executar GLSL: o WebGL local não rasteriza de
 * forma confiável. A compilação de verdade roda na página temporária do
 * Chromium/SwiftShader.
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

function contar(texto: string, agulha: string): number {
  return texto.split(agulha).length - 1;
}

/** Os uniforms vivos do chão (splat, detalhe, canto e tamanho). */
function chaoDeProva(): ReturnType<typeof criarChao> {
  return criarChao(new THREE.MeshLambertMaterial(), superficieJson);
}

describe('neve nos objetos (2026-11-30)', () => {
  it('injeta `vNeveXZ`/`tSplat` no Lambert e encadeia o patch de vento', () => {
    const mat = new THREE.MeshLambertMaterial({ vertexColors: true });
    // Finge o patch de vento do `barkMat` do `world.ts` (mesma âncora).
    mat.onBeforeCompile = (shader) => {
      shader.vertexShader = shader.vertexShader.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\n      float ventoSway = 1.0;'
      );
    };
    mat.customProgramCacheKey = () => 'casca-vento';

    aplicarNeveNoObjeto(mat, chaoDeProva().uniforms, superficieJson);
    const sh = compilar(mat);

    // O patch anterior continua lá e nada foi duplicado.
    expect(sh.vertexShader).toContain('float ventoSway = 1.0;');
    expect(contar(sh.vertexShader, '#include <begin_vertex>')).toBe(1);
    expect(contar(sh.fragmentShader, '#include <color_fragment>')).toBe(1);

    // Vértice: posição e normal de MUNDO, com o caso instanciado.
    expect(sh.vertexShader).toContain('varying vec2 vNeveXZ');
    expect(sh.vertexShader).toContain('varying float vNeveUp');
    expect(sh.vertexShader).toContain('#ifdef USE_INSTANCING');
    expect(sh.vertexShader).toContain('instanceMatrix');
    expect(sh.vertexShader).toContain('vNeveXZ = (neveMatriz * vec4(transformed, 1.0)).xz');
    expect(sh.vertexShader).toContain('vNeveUp = normalize(neveNormal).y');

    // A neve fica presa ao REPOUSO do tronco: o nosso código é injetado no
    // primeiro `begin_vertex`, que cai ANTES do deslocamento do vento.
    expect(sh.vertexShader.indexOf('vNeveXZ')).toBeLessThan(sh.vertexShader.indexOf('ventoSway'));

    // Fragmento: splat e detalhe na posição de mundo, neve pela normal e por R.
    expect(sh.fragmentShader).toContain('uniform sampler2D tSplat');
    expect(sh.fragmentShader).toContain('texture2D(tSplat, neveUv)');
    expect(sh.fragmentShader).toContain('smoothstep(uNeveNormal - 0.15, uNeveNormal + 0.25, vNeveUp)');
    expect(sh.fragmentShader).toContain('diffuseColor.rgb = mix(diffuseColor.rgb, neveCor');

    // Programa próprio sem perder a chave do vento.
    expect(mat.customProgramCacheKey()).toBe('casca-vento|neve-obj');
  });

  it('os uniforms vêm do `NEVE_PADRAO` e os do chão são os MESMOS objetos', () => {
    const chao = chaoDeProva();
    const mat = new THREE.MeshLambertMaterial();
    const u = aplicarNeveNoObjeto(mat, chao.uniforms, superficieJson);
    const sh = compilar(mat);

    for (const nome of Object.keys(u)) {
      expect(sh.uniforms[nome]).toBe(u[nome]);
    }
    // Por REFERÊNCIA: o splat sobe em `chao.atualizar` e a pedra vê na hora.
    expect(sh.uniforms.tSplat).toBe(chao.uniforms.tSplat);
    expect(sh.uniforms.tDetalhe).toBe(chao.uniforms.tDetalhe);
    expect(sh.uniforms.uChaoOrigem).toBe(chao.uniforms.uChaoOrigem);
    expect(sh.uniforms.uChaoTam).toBe(chao.uniforms.uChaoTam);

    // Os números da reserva chegam ao material.
    expect(sh.uniforms.uNeveNormal.value).toBeCloseTo(NEVE_PADRAO.limiar_normal!, 6);
    expect(sh.uniforms.uNeveLimiar.value).toBeCloseTo(NEVE_PADRAO.limiar_neve!, 6);
    expect(sh.uniforms.uNeveForca.value).toBeCloseTo(NEVE_PADRAO.forca!, 6);
    expect(sh.uniforms.uNeveGrao.value).toBeCloseTo(NEVE_PADRAO.grao!, 6);
    expect(sh.uniforms.uNeveBorda.value).toBeCloseTo(NEVE_PADRAO.borda!, 6);
    expect((sh.uniforms.uNeveCor.value as THREE.Vector3).toArray()).toEqual(NEVE_PADRAO.cor);
    // Branco-azulado: o azul é o canal mais alto.
    const cor = sh.uniforms.uNeveCor.value as THREE.Vector3;
    expect(cor.z).toBeGreaterThan(cor.x);
  });

  it('a borda é ruído no limiar, não degrau, e o cfg de verdade manda', () => {
    const mat = new THREE.MeshLambertMaterial();
    const u = aplicarNeveNoObjeto(mat, chaoDeProva().uniforms, {
      neve_objetos: { limiar_neve: 0.4, limiar_normal: 0.6, cor: [0.8, 0.85, 1], forca: 0.5 },
    });
    const sh = compilar(mat);

    expect(u.uNeveLimiar.value).toBeCloseTo(0.4, 6);
    expect(u.uNeveNormal.value).toBeCloseTo(0.6, 6);
    expect((u.uNeveCor.value as THREE.Vector3).toArray()).toEqual([0.8, 0.85, 1]);
    expect(u.uNeveForca.value).toBeCloseTo(0.5, 6);

    // O ruído entra NOS DOIS lados do smoothstep: a borda fica orgânica e o
    // par nunca se inverte (edge0 < edge1).
    expect(sh.fragmentShader).toContain('(neveGrao - 0.5) * 2.0 * uNeveBorda');
    expect(sh.fragmentShader).toContain('smoothstep(uNeveLimiar + neveRuido, uNeveLimiar + 0.22 + neveRuido, neveSp.r)');
    expect(u.uNeveBorda.value).toBeGreaterThan(0);
  });

  it('lê `neve_objetos` ou `visual.neve_objetos`, com reserva', () => {
    // Campo solto na raiz não é a seção: cai na reserva.
    expect(lerNeveObjetos({ limiar_neve: 0.3 }).limiar_neve).toBe(NEVE_PADRAO.limiar_neve);
    // Na raiz.
    expect(lerNeveObjetos({ neve_objetos: { limiar_normal: 0.5 } }).limiar_normal).toBe(0.5);
    // Em `visual`, como as outras seções de desenho.
    expect(lerNeveObjetos({ visual: { neve_objetos: { forca: 0.25 } } }).forca).toBe(0.25);
    // O JSON inteiro do chão não tem a seção: cai na reserva, sem quebrar.
    expect(lerNeveObjetos(superficieJson)).toEqual({
      limiar_normal: NEVE_PADRAO.limiar_normal,
      limiar_neve: NEVE_PADRAO.limiar_neve,
      cor: NEVE_PADRAO.cor,
      forca: NEVE_PADRAO.forca,
      grao: NEVE_PADRAO.grao,
      borda: NEVE_PADRAO.borda,
    });
    // Lixo cai na reserva e o ruído nunca vira a rampa (o smoothstep
    // inverteria e metade da neve sumiria).
    const lixo = lerNeveObjetos({ neve_objetos: { limiar_neve: Number.NaN, cor: [1], borda: 5, grao: -1 } });
    expect(lixo.limiar_neve).toBe(NEVE_PADRAO.limiar_neve);
    expect(lixo.cor).toEqual(NEVE_PADRAO.cor);
    expect(lixo.grao).toBe(NEVE_PADRAO.grao);
    expect(lixo.borda).toBeLessThan(0.22);
  });
});
