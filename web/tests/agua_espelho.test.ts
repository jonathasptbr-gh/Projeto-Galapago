import * as THREE from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { apontarEspelho, desenharEspelho, espelho, grupoDoEspelho, nivelDeReferencia, recomecarEspelho, soltarEspelho, uniformsDoEspelho } from '../src/agua_espelho';
import { copiarFundoAgua, ligarFundoAgua, materialAguaRasa, trocarReflexoPeloEspelho } from '../src/agua_relevo_view';
import { comBoiaSobreALamina } from '../src/grama_view';
import { PERFIS } from '../src/qualidade';
import { Pipeline } from '../src/render';
import { desenhosPorQuadro, OPCOES_PADRAO } from '../src/teste_gpu';
import { TesteGpuJogo, type ContextoTesteGpu } from '../src/teste_gpu_jogo';
import { Glsl, trecho } from './apoio/glsl';
import { compilar } from './apoio/shader';

afterEach(() => {
  soltarEspelho();
  ligarFundoAgua(null);
  vi.unstubAllGlobals();
});

const malha = (nome: string, m: THREE.Material = new THREE.MeshBasicMaterial(), tipo?: string): THREE.Mesh => {
  const o = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), m);
  o.name = nome;
  if (tipo) o.userData = { tipo };
  return o;
};
function camera(x = 3, z = -4): THREE.OrthographicCamera {
  const c = new THREE.OrthographicCamera(-4, 4, 7, -7, 1, 200);
  c.position.set(x + 5, 24, z + 14);
  c.lookAt(x, 2, z);
  c.updateMatrixWorld();
  return c;
}
/** Um renderer que só anota o que o espelho desenha. */
function renderer() {
  const feito: string[][] = [], info = { calls: 0, triangles: 0 };
  let alvo: unknown = null;
  const r = {
    autoClear: true, shadowMap: { autoUpdate: true, needsUpdate: true }, info: { render: info },
    getRenderTarget: () => alvo, setRenderTarget: (t: unknown) => { alvo = t; },
    getClearColor: (c: THREE.Color) => c, getClearAlpha: () => 1, setClearColor: () => {}, clear: () => {},
    state: { buffers: { color: { setClear: () => {} } } },
    render: (c: THREE.Scene) => { feito.push(c.children.map((o) => o.name)); info.calls += c.children.length; info.triangles += 10; },
  };
  return { r: r as unknown as THREE.WebGLRenderer, cru: r, feito };
}

describe('o espelho de plantas (só no TESTE DE GPU)', () => {
  it('reflete árvore, planta, beira, bicho e o animal; não reflete chão, grama, pedra, inseto, água nem malha de sombra', () => {
    const lobo = new THREE.Group(), pele = malha('Corpo'), silhueta = malha('Corpo', new THREE.MeshBasicMaterial({ transparent: true }));
    lobo.name = 'Wolf';
    lobo.add(pele, silhueta);
    const grupos = [malha('flora:Folhas_salgueiro', undefined, 'copa'), malha('flora:Troncos_salgueiro', undefined, 'tronco'), malha('flora:Samambaia', undefined, 'samambaia'), malha('beira:0'), malha('cenario-formas'), pele];
    expect(grupos.map(grupoDoEspelho)).toEqual(['arvores', 'arvores', 'arbustos', 'beira', 'bichos', 'animal']);
    const fora = [silhueta, malha('terreno_gerado'), malha('tufos:0'), malha('cartoes:0'), malha('flora:Pedras_da_agua', undefined, 'rocha'), malha('microfauna-formas'), malha('pocas_relevo'),
      malha('sombra-moita-beira'), malha('sombra-bloco:0:1,1|Folhas_salgueiro'), malha('prepasse:flora:Folhas_salgueiro')];
    expect(fora.map(grupoDoEspelho)).toEqual(fora.map(() => null));
  });

  it('o que boia (nenúfar, vitória-régia) sai do espelho; o junco e a copa do arbusto ficam', () => {
    const feitos: THREE.Material[] = [], { r, cru } = renderer(), cena = new THREE.Scene(), beiraMat = new THREE.MeshLambertMaterial();
    comBoiaSobreALamina(beiraMat);
    cru.render = (c: THREE.Scene) => { feitos.push(...c.children.map((o) => (o as THREE.Mesh).material as THREE.Material)); };
    cena.add(malha('beira:0', beiraMat), malha('flora:Samambaia', new THREE.MeshBasicMaterial(), 'samambaia'));
    desenharEspelho(r, cena, camera(), 720, 1280, () => [], new THREE.Color());
    const [beira, planta] = feitos.map((m) => compilar(m).vertexShader);
    expect(beira).toContain('vBeiraBoia = beiraPlano > 0.5 && beiraTampa < 0.5 ? 1.0 : 0.0;');
    expect(beira).toMatch(/if \(vBeiraBoia > 0\.5\) gl_Position = vec4\(2\.0, 2\.0, 2\.0, 1\.0\);\s*}$/);
    expect(planta).not.toContain('vBeiraBoia');
  });

  it('a água de qualquer nível lê o alvo onde está a imagem do que o raio dela acha', () => {
    const cam = camera(), alvo = new THREE.OrthographicCamera(), nivel = 2, w = 280, h = 500;
    alvo.matrixAutoUpdate = alvo.matrixWorldAutoUpdate = false;
    apontarEspelho(cam, nivel, w, h, alvo);
    const m = materialAguaRasa();
    m.defines!.AGUA_ESPELHO = '';
    const { fragmentShader } = compilar(m);
    const u = uniformsDoEspelho, ler = new Glsl(trecho(fragmentShader, 'uniform sampler2D tAguaEspelho;', 'vec4 aguaEspelho('))
      .por({ uAguaEspelhoIda: u.uAguaEspelhoIda.value.toArray(), uAguaEspelhoNivel: u.uAguaEspelhoNivel.value.toArray() }).funcao<number[]>('aguaNoEspelho');
    const d = new THREE.Vector3(0, 0, -1).transformDirection(cam.matrixWorld).reflect(new THREE.Vector3(0, 1, 0));
    for (const agua of [2, 1.6, 2.7]) for (const [x, y, z] of [[3, 3.5, -4], [4.2, 5, -6], [2, 2.9, -2]]) {
      const alto = new THREE.Vector3(x, y, z), o = alto.clone().addScaledVector(d, -(y - agua) / d.y);
      const q = alto.clone().applyMatrix4(alvo.matrixWorldInverse).applyMatrix4(alvo.projectionMatrix), lido = ler(o.toArray(), agua);
      expect(Math.abs(q.x * 0.5 + 0.5 - lido[0]) * w).toBeLessThan(0.05);
      expect(Math.abs(q.y * 0.5 + 0.5 - lido[1]) * h).toBeLessThan(0.05);
    }
  });

  it('andando, o mesmo ponto do mundo cai sempre no mesmo lugar do pixel do alvo', () => {
    const alvo = new THREE.OrthographicCamera(), w = 280, h = 500;
    alvo.matrixAutoUpdate = alvo.matrixWorldAutoUpdate = false;
    const fracao = (dx: number): number[] => {
      apontarEspelho(camera(3 + dx, -4 + dx / 3), 2, w, h, alvo);
      const p = new THREE.Vector3(3, 4, -4).applyMatrix4(alvo.matrixWorldInverse).applyMatrix4(alvo.projectionMatrix);
      return [(p.x * 0.5 + 0.5) * w, (p.y * 0.5 + 0.5) * h];
    };
    const [x0, y0] = fracao(0);
    for (const dx of [0.013, 0.2, 0.77]) {
      const [x, y] = fracao(dx);
      expect(Math.abs(x - x0 - Math.round(x - x0))).toBeLessThan(1e-3);
      expect(Math.abs(y - y0 - Math.round(y - y0))).toBeLessThan(1e-3);
    }
  });

  it('o nível é o de baixo entre os da tela, sem o que está fora dela', () => {
    const agua = (y: number, x: number): THREE.Mesh => { const m = malha('lago_rio'); m.geometry.rotateX(-Math.PI / 2); m.position.set(x, y, -4); m.updateMatrixWorld(); return m; };
    expect(nivelDeReferencia([agua(2, 3), agua(3, 4), agua(-9, 60)], camera())).toBeCloseTo(2);
    expect(nivelDeReferencia([agua(-9, 60)], camera())).toBeNull();
  });

  it('refaz o alvo quadro sim, quadro não, só com os grupos ligados, e devolve o estado do renderer', () => {
    const { r, cru, feito } = renderer(), cena = new THREE.Scene(), escondida = malha('beira:1');
    escondida.visible = false;
    cena.add(malha('flora:Folhas_salgueiro', undefined, 'copa'), malha('beira:0'), escondida, malha('terreno_gerado'));
    const quadros = (n: number): void => { for (let k = 0; k < n; k++) desenharEspelho(r, cena, camera(), 720, 1280, () => [], new THREE.Color()); };
    quadros(4);
    expect(feito).toEqual([['flora:Folhas_salgueiro', 'beira:0'], ['flora:Folhas_salgueiro', 'beira:0']]);
    expect(espelho.gasto).toEqual({ chamadas: 2, triangulos: 10 });
    expect([cru.autoClear, cru.shadowMap.autoUpdate, cru.shadowMap.needsUpdate, cru.getRenderTarget()]).toEqual([true, true, true, null]);
    quadros(1);
    recomecarEspelho();
    espelho.reflete.arvores = false;
    espelho.cada = 1;
    quadros(2);
    espelho.reflete.arvores = true;
    espelho.cada = 2;
    expect(feito.slice(3)).toEqual([['beira:0'], ['beira:0']]);
  });

  it('a etapa troca o shader de toda a água e tira o raio, a cópia da profundidade e o passe do animal; o desfazer devolve o jogo', () => {
    const w = 9, h = 6, prof = new THREE.DepthTexture(w, h), alvo = new THREE.WebGLRenderTarget(w, h, { depthTexture: new THREE.DepthTexture(w, h) });
    const fundo = { textura: new THREE.FramebufferTexture(w, h), profundidade: prof, alvoProf: new THREE.WebGLRenderTarget(w, h, { depthTexture: prof }), copiado: false };
    ligarFundoAgua(fundo);
    const cena = new THREE.Scene(), aguas = [malha('lago_rio', materialAguaRasa(undefined, { fixa: true })), malha('pocas_relevo', materialAguaRasa())], feito: string[] = [];
    cena.add(...aguas);
    const r = {
      getRenderTarget: () => alvo, setRenderTarget: (t: unknown) => feito.push(t === alvo ? 'cena' : 'outro'), copyFramebufferToTexture: () => feito.push('cor'), copyTextureToTexture: () => feito.push('prof'),
      getClearColor: (c: THREE.Color) => c, getClearAlpha: () => 1, setClearColor: () => {}, clear: () => {}, renderBufferDirect: () => {},
      renderLists: { get: () => ({ opaque: [], transparent: aguas.map((object) => ({ object, geometry: object.geometry, material: object.material, group: null })) }) },
    } as unknown as THREE.WebGLRenderer;
    const pipeline = { renderer: r, antesDaCena: null as Parameters<typeof trocarReflexoPeloEspelho>[1]['antesDaCena'] };
    const quadro = (): string[] => { feito.length = 0; fundo.copiado = false; copiarFundoAgua(r, cena, camera()); return [...feito]; };
    const estado = (): unknown[] => aguas.map((o) => ({ ...(o.material as THREE.Material).defines }));
    const antes = estado(), jogo = quadro();
    expect(jogo).toEqual(['cor', 'prof', 'outro', 'cena']);
    const desfazer = trocarReflexoPeloEspelho(cena, pipeline);
    expect(aguas.map((o) => 'AGUA_ESPELHO' in (o.material as THREE.Material).defines!)).toEqual([true, true]);
    expect(pipeline.antesDaCena).not.toBeNull();
    expect(quadro()).toEqual(['cor']);
    desfazer();
    expect([estado(), pipeline.antesDaCena, quadro()]).toEqual([antes, null, jogo]);
  });

  it('na vista espelhada a face troca de lado, e o que está abaixo da água não se desenha', () => {
    const feitos: THREE.Material[] = [], { r, cru } = renderer(), cena = new THREE.Scene();
    cru.render = (c: THREE.Scene) => { feitos.push(...c.children.map((o) => (o as THREE.Mesh).material as THREE.Material)); };
    cena.add(malha('cenario-formas'), malha('beira:0', new THREE.MeshBasicMaterial({ side: THREE.DoubleSide })));
    desenharEspelho(r, cena, camera(), 720, 1280, () => [], new THREE.Color());
    expect(feitos.map((m) => m.side)).toEqual([THREE.BackSide, THREE.DoubleSide]);
    expect(compilar(feitos[0]).fragmentShader).toContain('if (vEspelhoAlto < -0.3) discard;');
  });

  it('um erro no meio do espelho não deixa o renderer torto', () => {
    const { r, cru } = renderer(), cena = new THREE.Scene();
    cena.add(malha('cenario-formas'));
    cru.render = () => { throw new Error('caiu'); };
    expect(() => desenharEspelho(r, cena, camera(), 720, 1280, () => [], new THREE.Color())).toThrow('caiu');
    expect([cru.autoClear, cru.shadowMap.autoUpdate, cru.shadowMap.needsUpdate, cru.getRenderTarget()]).toEqual([true, true, true, null]);
  });

  it('o quadro do jogo chama o gancho antes de ligar o alvo da cena, e só quando há gancho', () => {
    const rodar = (gancho: Pipeline['antesDaCena']): string[] => {
      const feito: string[] = [], alvo = { width: 90, height: 160 };
      const falso = { renderer: { info: { reset() {} }, setRenderTarget: () => { feito.push('alvo'); throw new Error('fim'); } }, fundoAgua: {}, ordemOpacos() {}, target: alvo,
        antesDaCena: gancho && ((_c: unknown, _k: unknown, w: number, h: number) => { feito.push(`gancho ${w}x${h}`); }) };
      expect(() => Pipeline.prototype.render.call(falso as never, new THREE.Scene(), camera())).toThrow('fim');
      return feito;
    };
    expect(rodar(() => {})).toEqual(['gancho 90x160', 'alvo']);
    expect(rodar(null)).toEqual(['alvo']);
  });

  it('no TESTE DE GPU: a média pega um desenho refeito e um não, o pior quadro só refeitos, e a referência desenha tanto quanto; no fim nada sobra', () => {
    const ouvinte = { addEventListener: () => {}, innerWidth: 360, innerHeight: 640 };
    vi.stubGlobal('window', ouvinte);
    vi.stubGlobal('document', { getElementById: () => null, addEventListener: () => {} });
    const cena = new THREE.Scene();
    cena.add(malha('beira:0'), malha('lago_rio', materialAguaRasa(undefined, { fixa: true })));
    const { r, cru, feito } = renderer();
    Object.assign(cru, { info: { render: cru.info.render, programs: [] }, domElement: ouvinte, getContext: () => ({ readPixels() {} }) });
    let desenhos = 0;
    const pipeline = {
      renderer: r, dpr: 1, uniforms: { uBrumaForca: { value: 0 } }, antesDaCena: null as Pipeline['antesDaCena'],
      render(c: THREE.Scene, k: THREE.Camera) { desenhos++; this.antesDaCena?.(c, k, 720, 1280); },
    };
    const cam = camera(), teste = new TesteGpuJogo({
      pipeline, cena, perfil: () => PERFIS.alta, sol: () => null, lobo: () => null, camera: () => cam, prepararQuadro() {}, invalidarSombra() {},
      estavel: () => true, aoTerminar() {}, dadosRegistro: () => ({}),
    } as unknown as ContextoTesteGpu, { ...OPCOES_PADRAO });
    const antes = espelho.cada;
    for (const [id, rajada, certos] of [['agua-espelho', 1, ['2/0', '2/1']], ['agua-espelho-refeito', 2, ['2/0', '2/2']]] as const) {
      const vistos = new Set<string>();
      teste.iniciar({ rajada }, [id]);
      for (let q = 0; teste.ativo && q < 20000; q++) {
        desenhos = feito.length = 0;
        teste.quadro(performance.now() + q * 16);
        if (desenhos) vistos.add(`${desenhos}/${feito.length}`);
      }
      expect(teste.ativo, id).toBe(false);
      // desenhos do quadro / espelhos refeitos nele
      for (const c of certos) expect([...vistos], id).toContain(c);
      expect([...vistos].filter((v) => !v.endsWith('/0')), id).toEqual([certos[1]]);
      expect([espelho.cada, pipeline.antesDaCena, uniformsDoEspelho.tAguaEspelho.value]).toEqual([antes, null, null]);
    }
  });

  it('a etapa alternada mede sempre um número par de desenhos; as outras, o que se pediu', () => {
    expect([1, 2, 3, undefined].map((n) => [desenhosPorQuadro(n, true), desenhosPorQuadro(n, false)])).toEqual([[2, 1], [2, 2], [4, 3], [2, 1]]);
  });
});
