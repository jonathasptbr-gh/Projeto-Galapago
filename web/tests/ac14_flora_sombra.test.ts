/**
 * AC14 — chaves de medição da copa T3 (`flora_sombra_medicao`). Ligadas, o
 * programa e a chave de programa são os de hoje; desligadas (só o TESTE DE
 * GPU), a cor e a gêmea do pré-passe perdem o balanço por árvore no MESMO
 * texto de vértice, e a cor lê a sombra com 1 amostra. A troca recompila os
 * dois materiais no próximo desenho.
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
import { SOMBRA_SO_NA_BORDA, SOMBRA_UMA_AMOSTRA } from '../src/sombra_amostras';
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
  OTIM.copaSombraCincoAmostras = OTIM.copaSombraCincoEmTudo = true;
});

describe('AC14 — chaves de medição da copa T3', () => {
  it('nascem ligadas e não mudam a chave de programa de hoje', () => {
    expect(OTIM.copaVentoNoVertice).toBe(true);
    expect(OTIM.copaSombraCincoAmostras).toBe(true);
    expect(OTIM.copaSombraCincoEmTudo).toBe(true);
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
      expect(mat.customProgramCacheKey()).toContain('|ac14:-s5');
      expect(pre.customProgramCacheKey()).toBe(`${mat.customProgramCacheKey()}|pre`);
      OTIM.copaVentoNoVertice = true;
    }
  });

  it('1 amostra de sombra: só o fragmento da cor muda', () => {
    const m = materiais();
    const ligado = compilar(copaDaMalha(m, 'Folhas_Mata_0').t3);
    OTIM.copaSombraCincoAmostras = false;
    const um = compilar(copaDaMalha(m, 'Folhas_Mata_0').t3);
    expect(um.vertexShader).toBe(ligado.vertexShader);
    expect(ligado.fragmentShader).toContain('#include <shadowmap_pars_fragment>');
    expect(um.fragmentShader).not.toContain('#include <shadowmap_pars_fragment>');
    expect(um.fragmentShader).toContain('shadow = texture( shadowMap, shadowCoord.xyz );');
    expect(copaDaMalha(m, 'Folhas_Mata_0').t3.customProgramCacheKey()).toContain('|ac14:vs1');
  });

  it('5 amostras só na borda (DS1): 2 bastam se concordam; senão, as mesmas 5 de hoje, com o mesmo peso', () => {
    const m = materiais(), t3 = copaDaMalha(m, 'Folhas_Mata_0').t3, ligado = compilar(t3);
    OTIM.copaSombraCincoEmTudo = false;
    const borda = compilar(t3);
    expect(borda.vertexShader).toBe(ligado.vertexShader);
    expect(borda.fragmentShader).toBe(ligado.fragmentShader.replace('#include <shadowmap_pars_fragment>', () => SOMBRA_SO_NA_BORDA));
    expect(t3.customProgramCacheKey()).toContain('|ac14:vs2');
    // A conta do trecho, rodada com leituras quaisquer nas cinco amostras.
    const trecho = /shadow = texture\([\s\S]*?else shadow \*= 0\.5;/.exec(SOMBRA_SO_NA_BORDA)![0]
      .replace(/texture\( shadowMap, vec3\( shadowCoord\.xy \+ vogelDiskSample\( (\d), 5, phi \) \* radius, shadowCoord\.z \) \)/g, 'ler($1)');
    const conta = new Function('ler', `let shadow = 1; ${trecho} return shadow;`) as (ler: (i: number) => number) => number;
    const rodar = (l: number[]): { sombra: number; lidas: number[] } => {
      const lidas: number[] = [];
      return { sombra: conta((i) => { lidas.push(i); return l[i]; }), lidas: lidas.sort() };
    };
    expect(rodar([1, 1, 1, 1, 1])).toEqual({ sombra: 1, lidas: [3, 4] });
    expect(rodar([1, 1, 1, 0, 0])).toEqual({ sombra: 0, lidas: [3, 4] });
    for (const l of [[0, 1, 1, 0, 1], [1, 0, 0, 1, 0], [0.5, 0.25, 0, 0.5, 0.5], [1, 1, 1, 1, 0.75]]) {
      const r = rodar(l);
      expect(r.lidas).toEqual([0, 1, 2, 3, 4]);
      expect(r.sombra).toBeCloseTo(l.reduce((a, b) => a + b) * 0.2);
    }
  });

  it('cada etapa do TESTE DE GPU desliga a sua chave e a devolve', () => {
    const etapas = etapasDoJogo({
      pipeline: { dpr: 1 }, cena: new THREE.Scene(), perfil: () => PERFIS.alta, sol: () => null, lobo: () => null, camera: () => new THREE.OrthographicCamera(),
    } as unknown as ContextoTesteGpu);
    for (const [id, chave] of [['copas-sem-vento', '|ac14:-s5'], ['copas-sombra-1-amostra', '|ac14:vs1'], ['copas-sombra-so-na-borda', '|ac14:vs2']]) {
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
