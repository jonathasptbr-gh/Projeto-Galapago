/** DS25 — o chão pinta depois do que o cobre e, sob a água, só calcula o leito. */
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import superficieJson from '../../dados/superficie.json';
import { criarChao } from '../src/chao_view';
import { criarRelevo, LAMA_BEIRA_GLSL } from '../src/relevo_view';
import { AVANCO_MAX, RECUO_MAX } from '../src/sim/beira_viva';
import { gerarChunkRelevo } from '../src/sim/mapa/relevo_chunk';
import { ORDEM_CHAO, comBiomasRelevo, malhaTerrenoRelevo } from '../src/terreno_relevo_view';
import { semParteDoChao } from '../src/teste_gpu_jogo';
import { Glsl, grade, trecho } from './apoio/glsl';
import { compilar } from './apoio/shader';

const mat = new THREE.MeshLambertMaterial(), chao = criarChao(mat, superficieJson);
comBiomasRelevo(mat);
const f = compilar(mat).fragmentShader;

describe('a ordem do chão', () => {
  it('depois dos opacos e da casca dele (0), antes das manchas (1) e da água (2)', () => {
    const malha = malhaTerrenoRelevo(gerarChunkRelevo(9, -5, 42), mat);
    expect(malha.renderOrder).toBe(ORDEM_CHAO);
    // No empate de profundidade ganha quem já está no pixel.
    expect(mat.depthFunc).toBe(THREE.LessDepth);
    expect(ORDEM_CHAO).toBeGreaterThan(0);
    expect(ORDEM_CHAO).toBeLessThan(1);
    expect(criarRelevo(malha, chao.uniforms, superficieJson).mesh.renderOrder).toBe(0);
  });
});

describe('sob a água só o leito', () => {
  const v = (nome: string, valor: number): string => `float ${nome} = ${valor.toFixed(6)};`;

  it('a terra se calcula onde o leito não cobre tudo e onde a pisada, a clareira ou a trilha da montanha a leem', () => {
    const conta = /float terraAqui = ([^;]+);/.exec(f)![1];
    const g = new Glsl(`float alvo(float noFundo, float noMonte, vec4 sp, float gramaBruta, float vTrilhaChao) { return ${conta}; }`);
    const terra = (dentro: number, monte: number, pisada = 0, grama = 0, trilha = 0): number =>
      g.funcao<number>('alvo')(dentro, monte, [0, 0, 0, pisada], grama, trilha);
    for (const monte of [0, 0.5, 1]) {
      expect(terra(1, monte)).toBe(0);
      expect(terra(0.99, monte)).toBeGreaterThan(0);
    }
    // Os limiares com que o chão lê cada uma (chao_view).
    expect(f).toContain('float pisadoChao = smoothstep(0.10, 0.55, sp.a)');
    for (const [p, gr, t] of [[0.101, 0, 0], [0, 0.01, 0], [0, 0, 0.05]]) expect(terra(1, 0.5, p, gr, t)).toBeGreaterThan(0);
  });

  it('a terra inteira fica dentro do desvio, e a etapa `chao-sem-beira` não a põe no lugar do leito', () => {
    expect(f).toMatch(/float terraAqui = [^;]+;\s*if \(NO_QUADRADO\(terraAqui\) > 0\.0\) \{\s*vec4 pesoBase/);
    const sem = semParteDoChao(f, 'beira');
    const conta = /float terraAqui = ([^;]+);/.exec(sem)![1];
    const terra = new Glsl(`${LAMA_BEIRA_GLSL} float alvo(float vBeiraAgua, float noFundo, float noMonte, vec4 sp, float gramaBruta, float vTrilhaChao) { ${trecho(f, 'float dAguaBruta =', ';')}; return ${conta}; }`).funcao<number>('alvo');
    expect(terra(1.5, 0, 0, [0, 0, 0, 0], 0, 0)).toBe(0);
    expect(terra(0.5, 0, 0, [0, 0, 0, 0], 0, 0)).toBe(1);
  });

  it('as placas da laje se leem uma vez, e a margem e o leito as usam', () => {
    expect(f.split('if (NO_QUADRADO(laje) > 0.0)')).toHaveLength(3);
    expect(f.split('lajeT1 = texture2D')).toHaveLength(2);
  });

  it('a ondulação só fica de fora onde o recém-molhado seria zero', () => {
    const [, longe, perto] = /dAguaBruta > (-[\d.]+) && dAguaBruta < ([\d.]+)\)/.exec(f)!.map(Number);
    const molha = trecho(f, 'float c0 =', 'float idade').replace(/beiraOndulacaoT\([^)]*\)/g, 'onda');
    const g = new Glsl(`float beiraAnda(float s, float i) { return clamp(s / max(0.08, i), ${(-RECUO_MAX).toFixed(3)}, ${AVANCO_MAX.toFixed(3)}); }
      float alvo(float dAguaBruta, float onda) { ${v('bvMicro', 0)} vec4 vBeiraViva = vec4(0.0); ${molha} return max(c1, c2) * (1.0 - c0); }`);
    const recem = g.funcao<number>('alvo');
    for (const [d, onda] of grade([-2, -1, longe, perto, 0.5, 1.1], [-1, -0.02, 0, 0.02, 1])) expect(recem(d, onda), `${d}, ${onda}`).toBeLessThan(1e-9);
  });
});
