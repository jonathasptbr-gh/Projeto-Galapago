import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { criarChao, VISUAL_PADRAO } from '../src/chao_view';
import { comSombraDeNuvens, criarNuvens } from '../src/nuvens';
import { Superficie } from '../src/sim/superficie';
import superficieJson from '../src/data/superficie.json';

/**
 * A camada de desenho do chão (C4) é um PATCH de shader, então o teste prova a
 * INJEÇÃO no fonte real do three (`THREE.ShaderLib.lambert`), sem executar
 * GLSL: o ambiente local não rasteriza WebGL de forma confiável.
 */

interface ShaderFalso {
  uniforms: Record<string, THREE.IUniform>;
  vertexShader: string;
  fragmentShader: string;
}

/** Compila o `onBeforeCompile` do material sobre o fonte do Lambert. */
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

/** Superfície pequena (4×3 células → splat 8×6) com origem na célula 0,0. */
function superficiePequena(): Superficie {
  const cfg = { ...superficieJson, origem: { x0: 0, z0: 0 } };
  return new Superficie(cfg as never, {
    largura: 4,
    altura: 3,
    celulas: ['....', '....', '....'],
  });
}

function vetor(v: unknown): THREE.Vector3 {
  expect(v).toBeInstanceOf(THREE.Vector3);
  return v as THREE.Vector3;
}

describe('chão (camada de desenho C4)', () => {
  it('injeta o splat no fragmento e a posição de mundo no vértice', () => {
    const mat = new THREE.MeshLambertMaterial({ vertexColors: true });
    criarChao(mat, superficieJson);
    const sh = compilar(mat);

    for (const agulha of ['vChaoXZ', 'tSplat', 'tDetalhe', 'uTinta', '#include <map_fragment>']) {
      expect(sh.fragmentShader).toContain(agulha);
    }
    // O patch usa `map_fragment` como âncora e não duplica o include.
    expect(contar(sh.fragmentShader, '#include <map_fragment>')).toBe(1);
    // O vértice calcula o varying e trata o caso instanciado.
    expect(sh.vertexShader).toContain('vChaoXZ = chaoMundo.xz');
    expect(sh.vertexShader).toContain('#ifdef USE_INSTANCING');
    expect(sh.vertexShader).toContain('instanceMatrix');
    expect(sh.vertexShader).toContain('varying vec2 vChaoXZ');
    expect(sh.vertexShader).toContain('varying vec3 vChaoNormal');
  });

  it('a cor do vértice entra no patch (e sai compensada do color_fragment)', () => {
    const mat = new THREE.MeshLambertMaterial({ vertexColors: true });
    criarChao(mat, superficieJson);
    const sh = compilar(mat);
    // A neve precisa saber sobre que cor está cobrindo: a cor do vértice entra
    // em `vCorVertice` e o `diffuseColor` sai dividido por ela, porque o
    // `color_fragment` multiplica de novo logo depois.
    expect(sh.fragmentShader).toContain('vCorVertice = vColor.rgb');
    expect(sh.fragmentShader).toContain('/ max(vCorVertice, vec3(1e-3))');
    expect(sh.fragmentShader).toContain('diffuseColor.rgb = clamp(cor, 0.0, 1.0)');
  });

  it('convive com o patch de nuvens (um color_fragment, um map_fragment)', () => {
    const mat = new THREE.MeshLambertMaterial({ vertexColors: true });
    const nuvens = criarNuvens();
    comSombraDeNuvens(mat, nuvens);
    criarChao(mat, superficieJson, nuvens);
    const sh = compilar(mat);

    expect(sh.fragmentShader).toContain('vNuvemXZ');
    expect(sh.fragmentShader).toContain('vChaoXZ');
    expect(contar(sh.fragmentShader, '#include <color_fragment>')).toBe(1);
    expect(contar(sh.fragmentShader, '#include <map_fragment>')).toBe(1);
    // As duas chaves entram na chave do programa (nada de cache compartilhado).
    const chave = mat.customProgramCacheKey();
    expect(chave).toContain('nuvem');
    expect(chave).toContain('chao');
  });

  it('os uniformes do desenho existem com os valores do JSON', () => {
    const mat = new THREE.MeshLambertMaterial({ vertexColors: true });
    const chao = criarChao(mat, superficieJson);
    const u = chao.uniforms;

    expect(u.tSplat.value).toBeInstanceOf(THREE.DataTexture);
    expect(u.tDetalhe.value).toBeInstanceOf(THREE.DataTexture);
    expect((u.uChaoOrigem.value as THREE.Vector2).toArray()).toEqual([-23, -39]);
    expect((u.uChaoTam.value as THREE.Vector2).toArray()).toEqual([46, 62]);
    expect(u.uDetalheEscala.value).toBeCloseTo(VISUAL_PADRAO.detalhe.escala, 6);
    expect(u.uDetalheBase.value).toBeCloseTo(VISUAL_PADRAO.detalhe.base, 6);
    expect(u.uDetalheForca.value).toBeCloseTo(VISUAL_PADRAO.detalhe.forca, 6);
    expect(u.uUmidadeForca.value).toBeCloseTo(VISUAL_PADRAO.umidade.forca, 6);
    expect(u.uSerapilheiraForca.value).toBeCloseTo(VISUAL_PADRAO.serapilheira.forca, 6);
    expect(u.uNeveForca.value).toBeCloseTo(VISUAL_PADRAO.neve.forca, 6);
    expect(u.uPegadaForca.value).toBeCloseTo(VISUAL_PADRAO.pegada.forca, 6);
    expect(u.uTintaForca.value).toBeCloseTo(VISUAL_PADRAO.tinta.forca, 6);
    // A tinta começa na primavera (estação 0).
    expect(vetor(u.uTinta.value).toArray()).toEqual(VISUAL_PADRAO.tinta.estacoes[0]);
    expect(vetor(u.uUmidadeCor.value).toArray()).toEqual(VISUAL_PADRAO.umidade.cor);
    expect(vetor(u.uPegadaTerra.value).toArray()).toEqual(VISUAL_PADRAO.pegada.terra);
  });

  it('sobe o splat só quando a sim suja', () => {
    const mat = new THREE.MeshLambertMaterial({ vertexColors: true });
    const chao = criarChao(mat, superficieJson);
    const s = superficiePequena();

    chao.atualizar(s, null, 0);
    const tex = chao.uniforms.tSplat.value as THREE.DataTexture;
    // A textura é a MESMA grade da sim (sem cópia) e tem o tamanho do splat.
    expect(tex.image.data).toBe(s.textura);
    expect(tex.image.width).toBe(s.larguraTex);
    expect(tex.image.height).toBe(s.alturaTex);
    expect(tex.flipY).toBe(false);
    expect((chao.uniforms.uChaoTam.value as THREE.Vector2).toArray()).toEqual([
      s.larguraTex / 2,
      s.alturaTex / 2,
    ]);

    const versao = tex.version;
    chao.atualizar(s, null, 0);
    expect(tex.version).toBe(versao);

    // Pisar muda bytes de verdade: aí a marca de sujo aparece e o upload sobe.
    // O ponto é o CENTRO de um texel: com o disco de raio 0,26 um ponto na
    // quina de quatro texels pode não alcançar nenhum centro.
    expect(s.pisar(1.25, 1.25)).toBe(true);
    chao.atualizar(s, null, 0);
    expect(tex.version).toBeGreaterThan(versao);
  });

  it('troca a tinta ao trocar a estação', () => {
    const mat = new THREE.MeshLambertMaterial({ vertexColors: true });
    const chao = criarChao(mat, superficieJson);
    const s = superficiePequena();

    chao.atualizar(s, null, 0);
    const primavera = vetor(chao.uniforms.uTinta.value).clone();
    chao.atualizar(s, null, 2);
    const outono = vetor(chao.uniforms.uTinta.value).clone();
    expect(outono.equals(primavera)).toBe(false);

    const alvo = superficieJson.visual.tinta.estacoes[2];
    expect(outono.x).toBeCloseTo(alvo[0], 6);
    expect(outono.y).toBeCloseTo(alvo[1], 6);
    expect(outono.z).toBeCloseTo(alvo[2], 6);

    // Estação fora da faixa cai na última, sem quebrar.
    chao.atualizar(s, null, 99);
    expect(vetor(chao.uniforms.uTinta.value).equals(outono)).toBe(false);
    // E voltar para 0 volta para a primavera.
    chao.atualizar(s, null, 0);
    expect(vetor(chao.uniforms.uTinta.value).equals(primavera)).toBe(true);
  });

  it('a textura de detalhe é 128×128, tem variação e nenhum byte fora de 0–255', () => {
    const mat = new THREE.MeshLambertMaterial({ vertexColors: true });
    const chao = criarChao(mat, superficieJson);
    const tex = chao.uniforms.tDetalhe.value as THREE.DataTexture;

    expect(tex.image.width).toBe(128);
    expect(tex.image.height).toBe(128);
    expect(tex.wrapS).toBe(THREE.RepeatWrapping);
    expect(tex.wrapT).toBe(THREE.RepeatWrapping);
    expect(tex.magFilter).toBe(THREE.LinearFilter);

    const dados = tex.image.data as Uint8Array;
    expect(dados.length).toBe(128 * 128);

    let min = 255;
    let max = 0;
    let soma = 0;
    let soma2 = 0;
    for (let i = 0; i < dados.length; i++) {
      const v = dados[i];
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThanOrEqual(255);
      if (v < min) min = v;
      if (v > max) max = v;
      soma += v;
      soma2 += v * v;
    }
    const media = soma / dados.length;
    const desvio = Math.sqrt(soma2 / dados.length - media * media);
    // Não é plana: tem contraste de grama e grão fino de verdade.
    expect(max - min).toBeGreaterThan(60);
    expect(desvio).toBeGreaterThan(6);
  });
});
