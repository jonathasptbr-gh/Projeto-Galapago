import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { criarChao } from '../src/chao_view';
import { criarSistemaGrama } from '../src/grama_view';
import { ALFA_NA_BEIRA, CARTAO_LADO, laminasDoCartaoPintado, texturaCartaoPintada } from '../src/grama_textura';
import { NOMES_ESTILO_CHAO, matiz } from '../src/estilo_chao';
import { ESTILO_PADRAO } from '../src/estilo';
import { criarNuvens } from '../src/nuvens';
import { instanciarGrama, prepararCamposGrama } from './apoio/de_uma_vez';
import superficieJson from '../../dados/superficie.json';
import { compilar } from './apoio/shader';

/**
 * CHÃO E GRAMA PINTADOS (E5 do estilo). Sem GPU: o patch roda sobre o fonte
 * real do Lambert e confere ligação de uniforms, troca de arte e as âncoras.
 * A imagem e o FPS não são provados aqui.
 */

function cena() {
  const chaoMat = new THREE.MeshLambertMaterial();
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
  for (let i = 3; i < dados.length; i += 4) if (dados[i] >= ALFA_NA_BEIRA * 255) n++;
  return n / (dados.length / 4);
}

describe('estilo pintado — chão e grama', () => {
  it('chão e grama dividem os MESMOS uniforms do estilo', () => {
    const { chao, sistema } = cena();
    for (const nome of NOMES_ESTILO_CHAO) expect(sistema.uniforms[nome]).toBe(chao.uniforms[nome]);
    expect(chao.uniforms.uChaoMancha.value).toBe(ESTILO_PADRAO.chao.mancha);
    expect(chao.uniforms.uChaoTerraForca.value).toBe(ESTILO_PADRAO.chao.terraForca);
  });

  it('o cartão do carpete nasce com a arte pintada, sem troca em tempo de jogo', () => {
    const { malhas } = cena();
    const mat = malhas.camadas.cartoes[0].material as THREE.MeshLambertMaterial;
    const pintada = texturaCartaoPintada();
    expect(mat.map).not.toBeNull();
    expect((mat.map!.image as { width: number }).width).toBe(pintada.lado);
  });

  it('estados: o matiz pintado da lâmina segue a estação sem recompilar', () => {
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
    // Os mips do cartão vêm prontos, com a cobertura de perto: o `generateMipmap` a perderia de longe.
    const { map } = malhas.camadas.cartoes[0].material as THREE.MeshLambertMaterial;
    expect([map!.generateMipmaps, map!.mipmaps!.length]).toEqual([false, Math.log2(CARTAO_LADO) + 1]);
    for (const sh of [cartao, cerda]) {
      expect(sh.vertexShader).toContain('aEstilo.y');
      expect(sh.vertexShader).toContain('uGramaAltura');
      expect(sh.fragmentShader).toContain('corPintada');
      expect(sh.fragmentShader.split('#include <color_fragment>').length - 1).toBe(1);
      expect(sh.vertexShader.split('#include <begin_vertex>').length - 1).toBe(1);
      expect(sh.uniforms.uChaoMancha).toBeDefined()
    }
    expect(cerda.vertexShader).toContain('uGramaLargura');
    expect(chao.fragmentShader).toContain('estiloTerraFaixas(vChaoXZ)');
    expect(chao.fragmentShader).toContain('estiloTinta(quenteChao)');
    expect(chao.uniforms.uChaoTerra).toBeDefined();
    // LC10: o ladrilho dos restos pinta a clareira.
    expect(chao.uniforms.tRestos).toBeDefined();
    expect(chao.fragmentShader).toContain('cor = mix(cor, terraMiolo, terraPeso);');
    // O piso do gramado sai da conta de cor da lâmina, com os uniforms dela e a mesma mancha do campo.
    expect(chao.fragmentShader).toContain('cor = mix(cor, corDoPiso(quenteGrama, vChaoXZ), verdeChao)');
    expect(chao.fragmentShader).toContain('return corMediaDaGrama(quente, 0.5, 0.30) * corDoCampo(estiloCampo(xz));');
    expect(chao.uniforms.uGramaA).toBe(cerda.uniforms.uGramaA);
    for (const sh of [cartao, cerda]) expect(sh.vertexShader).toContain('vCampo = corDoCampo(aEstilo.z);');
  });

  it('a grama é fina sem perder cobertura: mais lâminas estreitas, o mesmo quadrado cheio', () => {
    // As 7 pinceladas de 15–25 px de antes cobriam 43 % do quadrado.
    const pintada = laminasDoCartaoPintado();
    expect(Math.max(...pintada.map((l) => l.largura))).toBeLessThan(18);
    expect(pintada.length).toBeGreaterThanOrEqual(14);
    const t = texturaCartaoPintada();
    expect(t.lado).toBe(CARTAO_LADO);
    expect(cobertura(t.dados)).toBeGreaterThan(0.41);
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

  it('o fundo transparente tem a cor da lâmina: a beira filtrada não escurece', () => {
    const { dados } = texturaCartaoPintada();
    const cor = (k: number): string => `${dados[k]},${dados[k + 1]},${dados[k + 2]}`;
    const daLamina = new Set<string>(), doFundo = new Set<string>();
    for (let k = 0; k < dados.length; k += 4) (dados[k + 3] > 0 ? daLamina : doFundo).add(cor(k));
    expect(doFundo.size).toBeGreaterThan(1);
    expect([...doFundo].filter((c) => !daLamina.has(c))).toEqual([]);
  });

  it('o alfa cresce da silhueta para o miolo, e o corte segue na silhueta', () => {
    const { dados } = texturaCartaoPintada(), a = (x: number, y: number): number => dados[(y * CARTAO_LADO + x) * 4 + 3] / 255;
    let beira = 0, miolo = 0;
    for (let y = 1; y < CARTAO_LADO - 1; y++) for (let x = 1; x < CARTAO_LADO - 1; x++) {
      if (a(x, y) < ALFA_NA_BEIRA) continue;
      const naBeira = [a(x - 1, y), a(x + 1, y), a(x, y - 1), a(x, y + 1)].some((v) => v < ALFA_NA_BEIRA);
      if (naBeira) { beira++; expect(a(x, y)).toBeLessThan(0.5); } else if (a(x, y) === 1) miolo++;
    }
    expect(beira).toBeGreaterThan(500);
    expect(miolo).toBeGreaterThan(1000);
  });

  it('matiz não escurece nem clareia (luminância 1)', () => {
    for (const hex of ['#ffd27a', '#86c9b4', '#4a7a4c']) {
      const v = matiz(hex);
      expect(0.2126 * v.x + 0.7152 * v.y + 0.0722 * v.z).toBeCloseTo(1, 5);
    }
  });
});
