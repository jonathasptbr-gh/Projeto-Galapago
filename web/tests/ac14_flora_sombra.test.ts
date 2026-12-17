/**
 * AC14 — chaves de medição da copa T3 (`flora_sombra_medicao`). Ligadas, o
 * programa e a chave de programa são os de hoje; desligadas (só o TESTE DE
 * GPU), a cor e a gêmea do pré-passe perdem o balanço por árvore no MESMO
 * texto de vértice, e a cor lê a sombra com 1 amostra. A troca recompila os
 * dois materiais no próximo desenho.
 */
import { afterEach, describe, expect, it } from 'vitest';
import * as THREE from 'three';
import camera3dJson from '../src/data/camera3d.json';
import folhagemJson from '../src/data/folhagem.json';
import { criarFolhagem } from '../src/folhagem_view';
import { criarOclusao } from '../src/oclusao_view';
import type { ChaoUniforms } from '../src/chao_view';
import { criarMateriaisFlora } from '../src/flora_detalhada';
import { criarUniformesPassagem } from '../src/flora_vento';
import { estadoChavesDaCopa } from '../src/flora_sombra_medicao';
import { SOMBRA_UMA_AMOSTRA } from '../src/sombra_amostras';
import { OTIM } from '../src/otim';

type Shader = { uniforms: Record<string, THREE.IUniform>; vertexShader: string; fragmentShader: string };

function compilar(mat: THREE.Material): Shader {
  const sh: Shader = { uniforms: {}, vertexShader: THREE.ShaderLib.lambert.vertexShader, fragmentShader: THREE.ShaderLib.lambert.fragmentShader };
  mat.onBeforeCompile(sh as never, null as never);
  return sh;
}
const quadro = (mat: THREE.Material): void =>
  mat.onBeforeRender(null as never, null as never, null as never, null as never, null as never, null as never);

function materiais() {
  return criarMateriaisFlora({
    wind: { time: { value: 0 }, dir: { value: new THREE.Vector2(1, 0) }, force: { value: 0.4 } },
    folhagem: criarFolhagem(folhagemJson),
    oclusao: criarOclusao(camera3dJson),
    chao: {} as ChaoUniforms,
    passagem: criarUniformesPassagem(),
  }, true);
}

afterEach(() => {
  OTIM.copaVentoNoVertice = true;
  OTIM.copaSombraCincoAmostras = true;
});

describe('AC14 — chaves de medição da copa T3', () => {
  it('nascem ligadas e não mudam a chave de programa de hoje', () => {
    expect(OTIM.copaVentoNoVertice).toBe(true);
    expect(OTIM.copaSombraCincoAmostras).toBe(true);
    expect(estadoChavesDaCopa()).toBe('');
    const m = materiais();
    expect(m.t3.copa.customProgramCacheKey()).not.toContain('ac14');
  });

  it('o trecho de 1 amostra existe nesta versão do three', () => {
    expect(SOMBRA_UMA_AMOSTRA).not.toBe('#include <shadowmap_pars_fragment>');
    expect(SOMBRA_UMA_AMOSTRA).toContain('shadow = texture( shadowMap, shadowCoord.xyz );');
  });

  it('sem o vento no vértice: a cor e o pré-passe perdem o balanço por árvore, o resto fica', () => {
    const m = materiais();
    for (const mat of [m.t3.copa, m.t3.copaSalgueiro, m.t3.copaPerene!]) {
      const pre = m.t3.pre.get(mat)!;
      const ligado = compilar(mat);
      expect(ligado.vertexShader).toContain('transformed.xz += dirCopa * windSway;');
      expect(ligado.vertexShader).toContain('transformed.xz += soproCopaL;');
      OTIM.copaVentoNoVertice = false;
      const cor = compilar(mat);
      const pp = compilar(pre);
      expect(cor.vertexShader).not.toContain('dirCopa * windSway;');
      expect(cor.vertexShader).not.toContain('+= soproCopaL;');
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
    const ligado = compilar(m.t3.copa);
    OTIM.copaSombraCincoAmostras = false;
    const um = compilar(m.t3.copa);
    expect(um.vertexShader).toBe(ligado.vertexShader);
    expect(ligado.fragmentShader).toContain('#include <shadowmap_pars_fragment>');
    expect(um.fragmentShader).not.toContain('#include <shadowmap_pars_fragment>');
    expect(um.fragmentShader).toContain('shadow = texture( shadowMap, shadowCoord.xyz );');
    expect(m.t3.copa.customProgramCacheKey()).toContain('|ac14:vs1');
  });

  it('trocar a chave recompila a cor e a gêmea do pré-passe no próximo desenho; voltar também', () => {
    const m = materiais();
    const mat = m.t3.copa;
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
