import * as THREE from 'three';
import { afterEach, describe, expect, it } from 'vitest';
import { DISTANCIA_MAX_DO_RAIO, GLSL_GUARDAR_RAIO, GLSL_LER_RAIO, REDUCAO_DO_RAIO, VERTICE_DO_RAIO, raioDaAgua, raioGuardado } from '../src/agua_raio_passe';
import { configurarQualidadeAgua, copiarFundoAgua, ligarFundoAgua, luzAgua, materialAguaRasa } from '../src/agua_relevo_view';
import { Glsl, trecho } from './apoio/glsl';
import { compilar } from './apoio/shader';

afterEach(() => {
  configurarQualidadeAgua(true, true, 'cheio');
  ligarFundoAgua(null);
  raioGuardado.ligado = false;
});

/** Um quadro com um lago (`comLago`), uma poça e uma folha na lista do three; anota o que o passe do raio faz, na ordem. */
function montar(comLago = true, w = 9, h = 6) {
  const feito: string[] = [];
  const prof = new THREE.DepthTexture(w, h), profCena = new THREE.DepthTexture(w, h);
  const alvo = new THREE.WebGLRenderTarget(w, h, { depthTexture: profCena });
  const fundo = { textura: new THREE.FramebufferTexture(w, h), profundidade: prof, alvoProf: new THREE.WebGLRenderTarget(w, h, { depthTexture: prof }), copiado: false };
  ligarFundoAgua(fundo);
  const malha = (nome: string, m: THREE.Material): THREE.Mesh => Object.assign(new THREE.Mesh(new THREE.PlaneGeometry(1, 1), m), { name: nome });
  const lago = malha('lago', materialAguaRasa(undefined, { fixa: true })), poca = malha('poca', materialAguaRasa());
  const folha = malha('folha', new THREE.MeshBasicMaterial({ transparent: true }));
  lago.position.set(3, 0, 0);
  lago.updateMatrixWorld();
  const pintados: { nome: string; m: THREE.Material; alvo: THREE.WebGLRenderTarget; passos: number }[] = [];
  let atual: THREE.WebGLRenderTarget = alvo, limpo = 0x123456;
  const cena = new THREE.Scene(), camera = new THREE.OrthographicCamera(-4, 4, 3, -3, 1, 200);
  camera.position.set(0, 50, 40);
  camera.lookAt(0, 0, 0);
  camera.updateMatrixWorld();
  const renderer = {
    getRenderTarget: () => atual,
    setRenderTarget: (t: THREE.WebGLRenderTarget) => { atual = t; feito.push(t === alvo ? 'cena' : 'raio'); },
    copyFramebufferToTexture: () => feito.push('cor'),
    copyTextureToTexture: () => feito.push('prof'),
    getClearColor: (c: THREE.Color) => c.setHex(limpo), getClearAlpha: () => 1,
    setClearColor: (c: THREE.ColorRepresentation) => { limpo = new THREE.Color(c).getHex(); },
    clear: (cor: boolean, p: boolean) => { if (cor && !p && limpo === 0) feito.push('limpa'); },
    renderLists: { get: () => ({ transparent: (comLago ? [lago, poca, folha] : [poca, folha]).map((object) => ({ object, geometry: object.geometry, material: object.material, group: null })) }) },
    renderBufferDirect: (_c: unknown, _s: unknown, _g: unknown, m: THREE.Material, o: THREE.Object3D) => {
      pintados.push({ nome: o.name, m, alvo: atual, passos: luzAgua.uAguaRefPassos.value });
    },
  } as unknown as THREE.WebGLRenderer;
  const quadro = (): void => {
    fundo.copiado = false;
    feito.length = pintados.length = 0;
    for (let k = 0; k < 2; k++) copiarFundoAgua(renderer, cena, camera);
  };
  return { quadro, feito, pintados, lago, camera, limpo: () => limpo };
}

describe('DS7: o raio do reflexo em meia resolução', () => {
  it('uma vez por quadro, depois das cópias, só as lâminas, com o raio já ligado; e religa a cena', () => {
    const { quadro, feito, pintados, lago, camera, limpo } = montar();
    for (let q = 0; q < 2; q++) {
      quadro();
      expect(feito).toEqual(['cor', 'prof', 'raio', 'limpa', 'cena']);
      expect(pintados.map((p) => p.nome)).toEqual(['lago']);
    }
    expect(limpo()).toBe(0x123456);
    for (const p of pintados) {
      expect([p.alvo.width, p.alvo.height]).toEqual([Math.ceil(9 / REDUCAO_DO_RAIO), Math.ceil(6 / REDUCAO_DO_RAIO)]);
      expect(p.alvo.texture).toBe(raioDaAgua.tAguaRaio.value);
      expect(p.passos).toBe(16);
      // Cada distância substitui a de baixo, e quem diz se a cena cobre a água é o shader.
      expect([p.m.blending, p.m.depthTest, p.m.depthWrite, p.m.transparent]).toEqual([THREE.NoBlending, false, false, false]);
    }
    expect('BEIRA_VIVA' in pintados[0].m.defines!).toBe(true);
    // A matriz da lâmina que o three ainda não desenhou neste quadro.
    expect(lago.modelViewMatrix.equals(new THREE.Matrix4().multiplyMatrices(camera.matrixWorldInverse, lago.matrixWorld))).toBe(true);
  });

  it('sem rio nem lago no quadro (na cheia, ou a poça longe da água) só se copia a cor', () => {
    const { quadro, feito, pintados } = montar(false);
    quadro();
    expect(feito).toEqual(['cor']);
    expect(pintados).toEqual([]);
    expect(luzAgua.uAguaRefracao.value).toBe(1);
  });

  it('`agua-raio`, no TESTE DE GPU: o passe não se refaz, a cena volta a ser o alvo e a lâmina lê o mesmo raio', () => {
    const { quadro, feito, pintados } = montar();
    raioGuardado.ligado = true;
    // Outro tamanho de tela: o raio guardado não serve, e se faz um.
    quadro();
    const antes = raioDaAgua.tAguaRaio.value;
    quadro();
    expect(feito).toEqual(['cor', 'prof', 'cena']);
    expect(pintados).toEqual([]);
    expect(raioDaAgua.tAguaRaio.value).toBe(antes);
    const maior = montar(true, 21, 14);
    maior.quadro();
    expect(maior.pintados.map((p) => p.nome)).toEqual(['lago']);
    raioGuardado.ligado = false;
    maior.quadro();
    expect(maior.feito).toContain('raio');
  });

  it('sem o reflexo da cena não há passe', () => {
    const { quadro, feito, pintados } = montar();
    configurarQualidadeAgua(true, true, 'ceu');
    quadro();
    expect(feito).toEqual(['cor']);
    expect(pintados).toEqual([]);
  });

  it('a distância guardada volta até meio milímetro adiante, nunca para trás, e zero volta zero', () => {
    const guardar = new Glsl(trecho(GLSL_GUARDAR_RAIO, 'vec4 aguaGuardarRaio', '// Algum dos pixels')).funcao<number[]>('aguaGuardarRaio');
    let texel = [0, 0, 0, 0];
    const ler = new Glsl(trecho(GLSL_LER_RAIO, 'uniform sampler2D tAguaRaio;', '// O ponto do raio')).por({ tAguaRaio: { ler: () => texel } }).funcao('aguaDistancia');
    for (const t of [0, 0.04, 0.0947, 0.3, 1, 3.915, 7.77, 14.04, DISTANCIA_MAX_DO_RAIO]) {
      // O alvo tem 8 bits por canal.
      texel = guardar(t).map((v) => Math.round(v * 255) / 255);
      if (t === 0) expect(ler([0, 0], [4, 4])).toBe(0);
      else {
        // Para trás, sairia do objeto pela borda onde o refino parou (os furos no reflexo dos nenúfares).
        const adiante = ler([0, 0], [4, 4]) - t;
        expect(adiante).toBeGreaterThan(t < DISTANCIA_MAX_DO_RAIO ? 2e-4 : -1e-6);
        expect(adiante).toBeLessThan(5e-4);
      }
    }
  });

  it('a marcha longa só existe no programa do passe', () => {
    const marcha = 'float aguaRaioNaCena(';
    const corta = (fonte: string, so: boolean): string => {
      const i = fonte.indexOf('#ifdef AGUA_SO_RAIO'), m = fonte.indexOf('#else', i), f = fonte.indexOf('#endif', m);
      return so ? fonte.slice(i, m) : fonte.slice(m, f);
    };
    const { fragmentShader } = compilar(materialAguaRasa());
    expect(corta(fragmentShader, true)).toContain(marcha);
    expect(corta(fragmentShader, false)).not.toContain(marcha);
    const passe = compilar(materialAguaRasa(undefined, { fixa: true, soRaio: true }));
    expect(passe.fragmentShader).toContain('gl_FragColor = aguaGuardarRaio(aguaRaio);');
    expect(passe.vertexShader).toContain(VERTICE_DO_RAIO);
    expect(compilar(materialAguaRasa()).vertexShader).not.toContain(VERTICE_DO_RAIO);
  });
});
