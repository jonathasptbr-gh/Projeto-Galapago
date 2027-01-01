/**
 * Um erro no meio do desenho deixa o three um nível adiante (`renderListStack` não se desfaz): dali em diante
 * ele desenha a lista 1 da cena, e a 0 fica como estava no erro. A ordem dos opacos e quem lê a lista do quadro (a
 * água em 1/3, o animal refletido, a névoa da queda) têm de seguir a que ele desenha.
 */
import { afterEach, describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { aguaMenor, prepararAguaMenor } from '../src/agua_menor';
import { informarAnimal } from '../src/agua_reflexo_corpo';
import { configurarQualidadeAgua, copiarFundoAgua, ligarAguaDoQuadro, ligarFundoAgua, materialAguaRasa, NOME_NEVOA_DA_QUEDA } from '../src/agua_relevo_view';
import { criarOrdemOpacos } from '../src/ordem_opacos';
import type { Pipeline } from '../src/render';
import { rendererSemGpu } from './apoio/renderer_node';

const W = 90, H = 180;
/** O contador de quadros do three nunca volta: cada renderer do teste começa depois do anterior. */
let quadros = 0;
afterEach(() => {
  informarAnimal(null);
  ligarFundoAgua(null);
  prepararAguaMenor(W, H, false);
});

function jogo() {
  const r = rendererSemGpu(W, H), cena = new THREE.Scene(), ordem = criarOrdemOpacos(r, () => true);
  const camera = new THREE.OrthographicCamera(-10, 10, 20, -20, 1, 200);
  camera.position.set(0, 40, 40);
  r.info.render.frame = quadros += 1000;
  camera.lookAt(0, 0, 0);
  const alvo = new THREE.WebGLRenderTarget(W, H, { depthTexture: new THREE.DepthTexture(W, H) }), profundidade = new THREE.DepthTexture(W, H);
  const fundoAgua = { textura: new THREE.FramebufferTexture(W, H), profundidade, alvoProf: new THREE.WebGLRenderTarget(W, H, { depthTexture: profundidade }), copiado: false };
  ligarFundoAgua(fundoAgua);
  aguaMenor.escolha = 3;
  configurarQualidadeAgua(true, true, 'cena');
  const pipeline = { renderer: r, antesDaCena: null as Pipeline['antesDaCena'], fundoAgua };
  ligarAguaDoQuadro(pipeline);
  const feito: { cena: string[]; menor: string[]; corpo: string[]; prof: number } = { cena: [], menor: [], corpo: [], prof: 0 };
  const direto = r.renderBufferDirect;
  r.renderBufferDirect = (c, s, g, m, o, grupo) => {
    const t = r.getRenderTarget();
    if (t === alvo) feito.cena.push(o.name);
    else if (t?.width === W / 3) { if (o.name) feito.menor.push(o.name); } else feito.corpo.push(o.name);
    direto.call(r, c, s, g, m, o, grupo);
  };
  r.copyFramebufferToTexture = () => undefined;
  r.copyTextureToTexture = () => { feito.prof++; };
  const caixa = new THREE.BoxGeometry(1, 1, 1);
  const malha = (nome: string, material: THREE.Material, pai: THREE.Object3D = cena): THREE.Mesh => {
    const m = new THREE.Mesh(caixa, material);
    m.name = nome;
    pai.add(m);
    return m;
  };
  // O recortado nasce antes: pela ordem do three (id do material) ele viria na frente.
  malha('recortado', new THREE.MeshLambertMaterial({ alphaTest: 0.5 }));
  const chao = malha('chao', new THREE.MeshLambertMaterial());
  const daAgua = materialAguaRasa(undefined, { fixa: true });
  const lamina = (nome: string): THREE.Mesh => {
    const m = malha(nome, daAgua);
    m.onBeforeRender = copiarFundoAgua as THREE.Object3D['onBeforeRender'];
    return m;
  };
  const animal = (nome: string): THREE.Group => {
    const raiz = new THREE.Group();
    malha(nome, new THREE.MeshLambertMaterial(), raiz);
    cena.add(raiz);
    informarAnimal({ raiz, comprimento: 1.2, nivel: 0, naPoca: false });
    return raiz;
  };
  /** Um quadro, como `Pipeline.render`: a ordem, o que vem antes da cena e a cena no alvo dela. */
  const quadro = () => {
    Object.assign(feito, { cena: [], menor: [], corpo: [], prof: 0 });
    fundoAgua.copiado = false;
    ordem(cena);
    pipeline.antesDaCena!(camera, W, H);
    r.setRenderTarget(alvo);
    r.render(cena, camera);
    return { ...feito, cena: feito.cena.filter((n) => n === 'chao' || n === 'recortado') };
  };
  const cair = (): void => {
    const antes = chao.onBeforeRender;
    chao.onBeforeRender = () => { throw new Error('caiu'); };
    expect(quadro).toThrow('caiu');
    chao.onBeforeRender = antes;
  };
  return { r, cena, malha, lamina, animal, quadro, cair };
}

describe('a lista em uso no desenho, com o three de verdade', () => {
  it('o gancho entra uma vez só: os quadros seguintes não o empilham', () => {
    const j = jogo();
    j.quadro();
    const { get } = j.r.renderLists;
    j.quadro();
    expect(j.r.renderLists.get).toBe(get);
  });

  it.each([0, 1, 3])('depois de %i erros no meio do desenho, o quadro é o de quem nunca caiu', (erros) => {
    const j = jogo(), lago = j.lamina('chunk-a'), lobo = j.animal('lobo');
    expect(j.quadro()).toEqual({ cena: ['chao', 'recortado'], menor: ['chunk-a'], corpo: ['lobo'], prof: 0 });
    for (let k = 0; k < erros; k++) j.cair();
    // Anda: o chunk troca, o animal troca e uma cachoeira entra na vista.
    j.cena.remove(lago, lobo);
    j.lamina('chunk-b');
    j.animal('onca');
    j.malha(NOME_NEVOA_DA_QUEDA, new THREE.MeshBasicMaterial({ transparent: true })).renderOrder = 9;
    const certo = { cena: ['chao', 'recortado'], menor: ['chunk-b'], corpo: ['onca'], prof: 1 };
    expect(j.quadro()).toEqual(certo);
    // As listas novas do three (a volta do contexto e o `dispose` as trocam) também.
    j.r.renderLists.dispose();
    expect(j.quadro()).toEqual(certo);
  });
});
