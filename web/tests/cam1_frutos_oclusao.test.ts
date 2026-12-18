import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { aplicarOclusao, atualizarOclusao, criarOclusao, forcaCone } from '../src/oclusao_view';
import {
  E3C, ESPECIES_FRUTO, fenologiaDe, frutoSegueCopa, novosBuffersFruto, PASSO_FRUTO, pontosDoFruto, preencherFrutos,
  type ArvoreComFruto,
} from '../src/sim/frutos';
import { criarMaterialFruto } from '../src/frutos_view';
import { criarUniformesPassagem } from '../src/flora_vento';
import cameraJson from '../src/data/camera3d.json';

/**
 * CAM1: o fruto no galho some junto com a copa da árvore dele quando o animal
 * passa atrás e o cone da câmera a deixa transparente; o caído (e o da moita,
 * cuja folhagem não fica transparente) fica.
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

function arvore(especie: string, x: number, z: number): ArvoreComFruto {
  const ancoras = Array.from({ length: 16 }, (_, i) => [Math.cos(i) * 1.6, 3 + (i % 4) * 0.4, Math.sin(i) * 1.6]);
  return { especie, ancoras, x, z, y: 0, giro: 0.2, escala: [1, 1, 1] };
}

describe('CAM1: quem segue a copa', () => {
  it('fruto de árvore no galho segue; no chão não; moita e cogumelo nunca', () => {
    for (const e of ['macieira', 'cerejeira', 'carvalho', 'castanheiro', 'pereira', 'conifera', 'tilia']) {
      expect(fenologiaDe(e)!.naCopa, e).toBe(true);
    }
    for (const e of ['amora', 'framboesa', 'mirtilo', 'rosa_mosqueta', 'azevinho', 'morango', 'cenoura', 'boleto', 'mata_moscas', 'ostra']) {
      expect(fenologiaDe(e)!.naCopa, e).toBe(false);
    }
    expect(ESPECIES_FRUTO.length).toBe(17);
    expect(frutoSegueCopa(true, false)).toBe(true);
    expect(frutoSegueCopa(true, true)).toBe(false);
    expect(frutoSegueCopa(false, false)).toBe(false);
  });

  it('o buffer do desenho marca 1 no galho e 0 no chão (a mesma árvore)', () => {
    const pts: number[] = [];
    pontosDoFruto(arvore('macieira', 4, 4), () => 0, null, pts);
    const n = pts.length / PASSO_FRUTO;
    const buf = novosBuffersFruto(n);
    const maca = fenologiaDe('macieira')!;
    // maduro: todos no galho
    const noGalho = preencherFrutos(pts, maca.maduro + 0.04, buf);
    expect(noGalho).toBeGreaterThan(0);
    for (let i = 0; i < noGalho; i++) {
      expect(buf.oclusoes[i]).toBe(1);
      expect(buf.matrizes[i * 16 + 13]).toBeGreaterThan(2); // no alto
    }
    // depois da queda: os que estão no chão não seguem
    const fim = preencherFrutos(pts, maca.queda + (maca.chaoAte - maca.queda) * 0.5, buf);
    let noChao = 0;
    for (let i = 0; i < fim; i++) {
      if (buf.matrizes[i * 16 + 13] < 0.5) {
        noChao++;
        expect(buf.oclusoes[i]).toBe(0);
      }
    }
    expect(noChao).toBeGreaterThan(0);
    expect(E3C.fracao_arvore).toBeGreaterThan(0);
  });

  it('fruto de moita fica 0 mesmo no galho', () => {
    const pts: number[] = [];
    pontosDoFruto({ ...arvore('amora', 0, 0), balanco: 0.3 }, () => 0, null, pts);
    const buf = novosBuffersFruto(pts.length / PASSO_FRUTO);
    const amora = fenologiaDe('amora')!;
    const n = preencherFrutos(pts, amora.maduro + 0.02, buf);
    expect(n).toBeGreaterThan(0);
    for (let i = 0; i < n; i++) expect(buf.oclusoes[i]).toBe(0);
  });
});

describe('CAM1: o fruto some com a copa', () => {
  // Câmera atrás e acima; o animal atrás da árvore (a copa entre os dois).
  const u = criarOclusao(cameraJson);
  const alvo = new THREE.Vector3(0, 0.5, 0);
  const cam = new THREE.Vector3(0, 0.5 + 60 * Math.sin(0.9), 60 * Math.cos(0.9));
  atualizarOclusao(u, cam, alvo);
  const eixo = cam.clone().sub(alvo).normalize();

  it('no eixo da câmera a copa some, e o fruto ali tem a MESMA força (o cone da copa)', () => {
    // um ponto da copa no eixo, a 6 u do animal
    const naCopa = alvo.clone().addScaledVector(eixo, 6);
    expect(forcaCone(u, naCopa)).toBe(1);
    // fora do cone (2 u ao lado, perto do animal): a copa fica, o fruto também
    const fora = alvo.clone().addScaledVector(eixo, 2).add(new THREE.Vector3(3, 0, 0));
    expect(forcaCone(u, fora)).toBe(0);
    // na beira suave: entre 0 e 1, igual para folha e fruto (mesma conta)
    const raio = Math.max(0.35, Math.tan((25 * Math.PI) / 180) * (6 - 0.8));
    const beira = alvo.clone().addScaledVector(eixo, 6).add(new THREE.Vector3(raio * 0.85, 0, 0));
    const f = forcaCone(u, beira);
    expect(f).toBeGreaterThan(0);
    expect(f).toBeLessThan(1);
  });

  it('o material do fruto ganha o cone no centro da instância, vezes a marca do galho', () => {
    const wind = { time: { value: 0 }, dir: { value: new THREE.Vector2(1, 0) }, force: { value: 0 } };
    const mat = criarMaterialFruto(wind as never, criarUniformesPassagem());
    const chaveAntes = mat.customProgramCacheKey!();
    aplicarOclusao(mat, u, 'fruto');
    expect(mat.customProgramCacheKey!()).toBe(`${chaveAntes}|oclusao-fruto`);
    const sh = compilar(mat);
    expect(sh.uniforms.uOclusaoCam).toBe(u.uOclusaoCam);
    expect(sh.uniforms.uOclusaoAlvo).toBe(u.uOclusaoAlvo);
    expect(sh.vertexShader).toContain('attribute float aOclusaoFruto;');
    expect(sh.vertexShader).toContain('vOclusaoMundo = (modelMatrix * vec4(instanceMatrix[3].xyz, 1.0)).xyz;');
    expect(sh.vertexShader).toContain('vOclusaoFruto = aOclusaoFruto;');
    // a dobra do vento (B50) continua lá
    expect(sh.vertexShader).toContain('dobraNoMundo(');
    expect(sh.fragmentShader).toContain('varying float vOclusaoFruto;');
    expect(sh.fragmentShader).toContain('float oclusaoForca = oclusaoCone * vOclusaoFruto;');
    expect(sh.fragmentShader).toContain('if (hashOclusao(gl_FragCoord.xy) < oclusaoForca) discard;');
    // a copa: a mesma conta, sem a marca
    const copa = new THREE.MeshLambertMaterial();
    aplicarOclusao(copa, u, 'folha');
    const shCopa = compilar(copa);
    expect(shCopa.fragmentShader).toContain('float oclusaoForca = oclusaoCone;');
    const conta = (s: string) => s.slice(s.indexOf('vec3 oclusaoEixo'), s.indexOf('float oclusaoForca'));
    expect(conta(sh.fragmentShader)).toBe(conta(shCopa.fragmentShader));
  });
});
