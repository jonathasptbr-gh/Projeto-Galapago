/**
 * AC14 — chave de medição da copa T3 (`flora_sombra_medicao`). Ligada, o
 * programa e a chave de programa são os de hoje; desligada (só o TESTE DE
 * GPU), a cor e a gêmea do pré-passe perdem o balanço por árvore no MESMO
 * texto de vértice. A troca recompila os dois materiais no próximo desenho.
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
import { estadoChavesDaCopa } from '../src/flora_sombra_medicao';
import { SOMBRA_UMA_AMOSTRA } from '../src/sombra_amostras';
import { OTIM } from '../src/otim';
import { PERFIS } from '../src/qualidade';
import { etapasDoJogo, type ContextoTesteGpu } from '../src/teste_gpu_jogo';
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
  OTIM.copaVentoNoVertice = true;
});

describe('AC14 — chave de medição da copa T3', () => {
  it('nasce ligada e não muda a chave de programa de hoje', () => {
    expect(OTIM.copaVentoNoVertice).toBe(true);
    expect(estadoChavesDaCopa()).toBe('');
    const m = materiais();
    expect(copaDaMalha(m, 'Folhas_Mata_0').t3.customProgramCacheKey()).not.toContain('ac14');
  });

  it('o trecho de 1 amostra existe nesta versão do three', () => {
    expect(SOMBRA_UMA_AMOSTRA).not.toBe('#include <shadowmap_pars_fragment>');
    expect(SOMBRA_UMA_AMOSTRA).toContain('shadow = texture( shadowMap, shadowCoord.xyz );');
  });

  it('sem o vento no vértice: a cor e o pré-passe perdem o balanço por árvore, o resto fica', () => {
    const m = materiais();
    for (const mat of [copaDaMalha(m, 'Folhas_Mata_0').t3, copaDaMalha(m, 'Folhas_Salgueiro_0').t3, copaDaMalha(m, 'Folhas_Conifera_0').t3]) {
      const pre = m.t3.pre.get(mat)!;
      const ligado = compilar(mat);
      expect(ligado.vertexShader).toContain('transformed += dobraCopa;');
      OTIM.copaVentoNoVertice = false;
      const cor = compilar(mat);
      const pp = compilar(pre);
      expect(cor.vertexShader).not.toContain('transformed += dobraCopa;');
      expect(pp.vertexShader).toBe(cor.vertexShader);
      expect(cor.vertexShader).toContain('curvarPonto(');
      expect(cor.vertexShader).toContain('aT3.xy * aT3.z');
      expect(cor.fragmentShader).toBe(ligado.fragmentShader);
      // A copa lê a sombra com as 5 amostras do three.
      expect(cor.fragmentShader).toContain('#include <shadowmap_pars_fragment>');
      expect(mat.customProgramCacheKey()).toContain('|ac14:sem-vento');
      expect(pre.customProgramCacheKey()).toBe(`${mat.customProgramCacheKey()}|pre`);
      OTIM.copaVentoNoVertice = true;
    }
  });

  it('a etapa do TESTE DE GPU desliga a chave e a devolve', () => {
    const etapas = etapasDoJogo({
      pipeline: { dpr: 1 }, cena: new THREE.Scene(), perfil: () => PERFIS.alta, sol: () => null, lobo: () => null, camera: () => new THREE.OrthographicCamera(),
    } as unknown as ContextoTesteGpu);
    for (const [id, chave] of [['copas-sem-vento', '|ac14:sem-vento']]) {
      const desfazer = etapas.find((e) => e.id === id)!.aplicar();
      expect(estadoChavesDaCopa()).toBe(chave);
      desfazer!();
      expect(estadoChavesDaCopa()).toBe('');
    }
  });

  it('trocar a chave recompila a cor e a gêmea do pré-passe no próximo desenho; voltar também', () => {
    const m = materiais();
    const mat = copaDaMalha(m, 'Folhas_Mata_0').t3;
    const pre = m.t3.pre.get(mat)!;
    quadro(mat);
    quadro(pre);
    const vc = mat.version, vp = pre.version;
    quadro(mat);
    quadro(pre);
    expect([mat.version, pre.version]).toEqual([vc, vp]);
    OTIM.copaVentoNoVertice = false;
    quadro(mat);
    quadro(pre);
    expect(mat.version).toBeGreaterThan(vc);
    expect(pre.version).toBeGreaterThan(vp);
    const vc2 = mat.version, vp2 = pre.version;
    OTIM.copaVentoNoVertice = true;
    quadro(mat);
    quadro(pre);
    expect(mat.version).toBeGreaterThan(vc2);
    expect(pre.version).toBeGreaterThan(vp2);
  });
});
