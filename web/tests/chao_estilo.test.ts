import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { criarChao } from '../src/chao_view';
import { criarSistemaGrama } from '../src/grama_view';
import {
  CARTAO_LADO,
  laminasDoCartao,
  laminasDoCartaoPintado,
  texturaCartao,
  texturaCartaoPintada,
} from '../src/grama_textura';
import { NOMES_ESTILO_CHAO, matiz } from '../src/estilo_chao';
import { ESTILO_PADRAO } from '../src/estilo';
import { criarNuvens } from '../src/nuvens';
import { instanciarGrama, prepararCamposGrama } from '../src/sim/grama_lote';
import superficieJson from '../src/data/superficie.json';

/**
 * CHÃO E GRAMA PINTADOS (E5 do estilo). Sem GPU: o patch roda sobre o fonte
 * real do Lambert e confere ligação de uniforms, troca de arte e as âncoras.
 * A imagem e o FPS não são provados aqui.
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

function cena() {
  const chaoMat = new THREE.MeshLambertMaterial({ vertexColors: true });
  const chao = criarChao(chaoMat, superficieJson);
  const sistema = criarSistemaGrama(chao.uniforms, superficieJson, criarNuvens());
  const celulas = Array.from({ length: 8 }, () => ','.repeat(12));
  const campos = prepararCamposGrama(celulas, { origem: [0, 0] });
  const lote = instanciarGrama(campos, superficieJson);
  const malhas = sistema.malhas(lote, [0, 0]);
  return { chaoMat, chao, sistema, malhas };
}

function cobertura(dados: Uint8Array): number {
  let n = 0;
  for (let i = 3; i < dados.length; i += 4) if (dados[i] > 0) n++;
  return n / (dados.length / 4);
}

describe('estilo E5 — chão e grama pintados', () => {
  it('chão e grama dividem os MESMOS uniforms do estilo, desligado de partida', () => {
    const { chao, sistema } = cena();
    for (const nome of NOMES_ESTILO_CHAO) expect(sistema.uniforms[nome]).toBe(chao.uniforms[nome]);
    expect(chao.uniforms.uEstiloChao.value).toBe(0);
  });

  it('setEstilo liga o uniform e troca a arte do cartão; volta igual', () => {
    const { chao, sistema, malhas } = cena();
    const mat = malhas.camadas.cartoes[0].material as THREE.MeshLambertMaterial;
    const antiga = mat.map;
    const chave = mat.customProgramCacheKey();
    sistema.setEstilo(true);
    expect(chao.uniforms.uEstiloChao.value).toBe(1);
    expect(mat.map).not.toBe(antiga);
    const largura = (t: THREE.Texture | null) => (t?.image as { width: number } | undefined)?.width;
    expect(largura(mat.map)).toBe(largura(antiga));
    // Mesmo programa: a troca não recompila.
    expect(mat.customProgramCacheKey()).toBe(chave);
    sistema.setEstilo(false);
    expect(chao.uniforms.uEstiloChao.value).toBe(0);
    expect(mat.map).toBe(antiga);
  });

  it('estados (E8): o matiz pintado da lâmina segue a estação sem recompilar', () => {
    const { sistema, malhas } = cena();
    const mat = malhas.camadas.tufos[0].material as THREE.Material;
    const chave = mat.customProgramCacheKey();
    const [pri, , out] = ESTILO_PADRAO.chao.gramaMatizEstacao;
    sistema.atualizar(2, null);
    expect(sistema.uniforms.uGramaMatiz.value).toBe(out);
    sistema.atualizar(0, null);
    expect(sistema.uniforms.uGramaMatiz.value).toBe(pri);
    expect(mat.customProgramCacheKey()).toBe(chave);
    expect(compilar(mat).fragmentShader).toContain('uGramaMatiz');
  });

  it('os três shaders levam o estilo com as âncoras únicas', () => {
    const { chaoMat, malhas } = cena();
    const cartao = compilar(malhas.camadas.cartoes[0].material as THREE.Material);
    const cerda = compilar(malhas.camadas.tufos[0].material as THREE.Material);
    const chao = compilar(chaoMat);
    for (const sh of [cartao, cerda]) {
      expect(sh.vertexShader).toContain('estiloTerra(');
      expect(sh.vertexShader).toContain('uGramaAltura');
      expect(sh.fragmentShader).toContain('corPintada');
      expect(sh.fragmentShader.split('#include <color_fragment>').length - 1).toBe(1);
      expect(sh.vertexShader.split('#include <begin_vertex>').length - 1).toBe(1);
      expect(sh.uniforms.uEstiloChao).toBeDefined();
    }
    expect(cerda.vertexShader).toContain('uGramaLargura');
    expect(chao.fragmentShader).toContain('estiloTerra(vChaoXZ)');
    expect(chao.fragmentShader).toContain('estiloTinta(quenteChao)');
    expect(chao.uniforms.uChaoTerra).toBeDefined();
  });

  it('a arte pintada tem lâminas mais largas e cobre ao menos o mesmo que a antiga', () => {
    const antiga = laminasDoCartao();
    const pintada = laminasDoCartaoPintado();
    expect(Math.min(...pintada.map((l) => l.largura))).toBeGreaterThan(Math.max(...antiga.map((l) => l.largura)));
    expect(pintada.length).toBeLessThan(antiga.length);
    const t = texturaCartaoPintada();
    expect(t.lado).toBe(CARTAO_LADO);
    expect(cobertura(t.dados)).toBeGreaterThanOrEqual(cobertura(texturaCartao().dados));
    const alfa = (x: number, y: number) => t.dados[(y * CARTAO_LADO + x) * 4 + 3];
    const ult = CARTAO_LADO - 1;
    for (const [x, y] of [[0, 0], [ult, 0], [0, ult], [ult, ult]]) expect(alfa(x, y)).toBe(0);
    // Nenhuma pincelada sai pela borda.
    for (const l of pintada) {
      expect(l.x - l.largura / 2).toBeGreaterThan(0);
      expect(l.x + l.largura / 2).toBeLessThan(CARTAO_LADO);
      expect(l.x + l.verga).toBeGreaterThan(0);
      expect(l.x + l.verga).toBeLessThan(CARTAO_LADO);
    }
  });

  it('matiz não escurece nem clareia (luminância 1)', () => {
    for (const hex of ['#ffd27a', '#86c9b4', '#2f6b5c']) {
      const v = matiz(hex);
      expect(0.2126 * v.x + 0.7152 * v.y + 0.0722 * v.z).toBeCloseTo(1, 5);
    }
  });
});
