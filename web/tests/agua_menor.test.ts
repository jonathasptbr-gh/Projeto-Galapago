/** DS47 — a água em menos pixels: a opção, a lâmina que compõe, a gêmea do alvo menor e a vida dos alvos. */
import { afterEach, describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { alvoDaAgua, aguaMenor, FATORES_DA_AGUA, FRAGMENTO_COMPOR, OpcaoDaAgua, prepararAguaMenor } from '../src/agua_menor';
import { configurarQualidadeAgua, copiarFundoAgua, definirPesoCheia, ligarFundoAgua, ligarReflexoDaAgua, luzAgua, materialAguaRasa, trocarAguaDoModo } from '../src/agua_relevo_view';
import type { Pipeline } from '../src/render';
import { etapasDoTesteDaAgua } from '../src/etapas_teste_agua';
import { PERFIS } from '../src/qualidade';
import { etapasDoJogo, TesteGpuJogo, type ContextoTesteGpu } from '../src/teste_gpu_jogo';
import { contar } from './apoio/shader';

const W = 720, H = 1444;
/** Como no three, o contador de quadros nunca volta. */
let quadros = 0;
afterEach(() => {
  Object.assign(aguaMenor, { escolha: 0, doTeste: null, soTroca: false, guardar: false });
  prepararAguaMenor(W, H, false);
  configurarQualidadeAgua(true, true, 'cena');
  definirPesoCheia(0);
});

/** O texto com as chaves do material, como o three o entrega. */
const texto = (m: THREE.Material) => {
  const s = { ...THREE.ShaderLib.lambert, defines: m.defines, uniforms: {} as Record<string, THREE.IUniform> };
  m.onBeforeCompile(s as never, null as never);
  return s;
};
const lamina = (nome: string, material: THREE.Material): THREE.Mesh => Object.assign(new THREE.Mesh(new THREE.BufferGeometry(), material), { name: nome });

/** Um renderer que anota o que se desenha e em que alvo, com as lâminas na lista do quadro. */
function jogo(laminas: THREE.Mesh[]) {
  const alvo = new THREE.WebGLRenderTarget(W, H, { depthTexture: new THREE.DepthTexture(W, H) }), feito: [string, string, number][] = [];
  let atual: THREE.WebGLRenderTarget | null = alvo, copias = 0;
  const r = {
    info: { render: { frame: 0 } }, getRenderTarget: () => atual, setRenderTarget: (t: THREE.WebGLRenderTarget | null) => { atual = t; }, copyFramebufferToTexture: () => { copias++; },
    getClearAlpha: () => 1, getClearColor: (c: THREE.Color) => c, setClearColor() {}, clear() {},
    renderLists: { get: () => ({ transparent: laminas.map((object) => ({ object, geometry: object.geometry, material: object.material, group: null })) }) },
    renderBufferDirect: (_c: unknown, _s: unknown, _g: unknown, m: THREE.Material) => { feito.push([m.name, atual === alvo ? 'cena' : `${atual!.width}x${atual!.height}`, m.opacity]); },
  } as unknown as THREE.WebGLRenderer;
  const fundoAgua = { textura: new THREE.FramebufferTexture(W, H), profundidade: null, alvoProf: null, copiado: false };
  const pipeline = { renderer: r, antesDaCena: null as Pipeline['antesDaCena'], fundoAgua, estiloImagem: null as Pipeline['estiloImagem'] };
  ligarFundoAgua(fundoAgua);
  configurarQualidadeAgua(true, true, 'ceu');
  ligarReflexoDaAgua(pipeline);
  const cena = new THREE.Scene(), camera = new THREE.OrthographicCamera();
  /** Um quadro: o começo e o gancho de cada lâmina, como o three o chama. */
  const quadro = (w = W, h = H) => {
    feito.length = 0;
    fundoAgua.copiado = false;
    pipeline.antesDaCena!(cena, camera, w, h);
    r.info.render.frame = ++quadros;
    for (const _ of laminas) copiarFundoAgua(r, cena, camera);
    return feito.map((f) => [...f]);
  };
  return { quadro, pipeline, alvo, atual: () => atual, copias: () => copias };
}

it('a opção nasce em 2/3, alterna com 1/3 e guarda a escolha', () => {
  let tocar = (): void => {};
  const botao = { textContent: '', addEventListener: (_: string, f: () => void) => { tocar = f; } }, guardado: string[] = [];
  const abrir = (g: string | null) => new OpcaoDaAgua(botao as never, g, (v) => guardado.push(v));
  for (const g of [null, '2/3', '1/2', 'cheia']) {
    expect(abrir(g).tamanho).toBe('2/3');
    expect([botao.textContent, aguaMenor.escolha]).toEqual(['ÁGUA: 2/3', 1.5]);
  }
  tocar();
  expect([botao.textContent, aguaMenor.escolha, guardado]).toEqual(['ÁGUA: 1/3', 3, ['1/3']]);
  tocar();
  expect([botao.textContent, guardado]).toEqual(['ÁGUA: 2/3', ['1/3', '2/3']]);
  expect(abrir('1/3').tamanho).toBe('1/3');
});

describe('os materiais', () => {
  it.each([['rio e lago', true], ['poça e cheia', false]])('%s: a lâmina compõe e a gêmea calcula, sem ler o fundo nem recortar a margem', (_, fixa) => {
    const m = materialAguaRasa(undefined, { fixa }), j = jogo([lamina('lago_rio', m)]), cheia = texto(m).fragmentShader;
    expect(cheia).not.toBe(FRAGMENTO_COMPOR);
    aguaMenor.escolha = 1.5;
    const antes = m.version;
    j.quadro();
    // Trocar de 2/3 para 1/3 não pede programa novo.
    const v = m.version;
    expect(v).toBeGreaterThan(antes);
    aguaMenor.escolha = 3;
    j.quadro();
    expect(m.version).toBe(v);
    const compor = texto(m);
    expect(compor.fragmentShader).toBe(FRAGMENTO_COMPOR);
    for (const u of ['tAguaA', 'tAguaK', 'tAguaD', 'tAguaFundo', 'uAguaTela', 'uAguaRefracaoForca']) expect(compor.uniforms, u).toHaveProperty(u);
    // Sem `discard`, a placa rejeita o que está atrás da pedra antes de rodar.
    expect(FRAGMENTO_COMPOR).not.toContain('discard');
    // A malha que chega andando já nasce na lâmina certa.
    expect(texto(materialAguaRasa(undefined, { fixa })).fragmentShader).toBe(FRAGMENTO_COMPOR);
    aguaMenor.escolha = 0;
    j.quadro();
    expect(texto(m).fragmentShader).toBe(cheia);
  });

  it('cada passo da cor que o fundo atravessa também está em K', () => {
    const f = texto(materialAguaRasa(undefined, { fixa: true })).fragmentShader;
    expect(contar(f, '#ifdef AGUA_MENOR')).toBe(7);
    expect(contar(f, 'kFundo')).toBeGreaterThanOrEqual(6);
    // Toda conta que mistura ou cobre `outgoingLight` depois da refração: mudou uma, K tem de mudar junto.
    const depois = f.slice(f.indexOf('kFundo = transm'));
    expect(depois.match(/^\s*outgoingLight \+?= .*$/gm)!.map((l) => l.trim().slice(0, 48))).toEqual([
      'outgoingLight = corpoAgua * (1.0 - transm);', 'outgoingLight = fundo * transm + corpoAgua * (1.', 'outgoingLight = corpoAgua + irradAgua * caustica',
      'outgoingLight = mix(outgoingLight, corEspuma, ag', 'outgoingLight = (refletido * forcaRef + outgoing', 'outgoingLight += brilho * uAguaBrilho * semEspum',
    ]);
  });
});

describe('o TESTE DE GPU', () => {
  it('o teste que compara os tamanhos parte da água cheia, com os alvos guardados; os outros, da opção', () => {
    const { prepararAgua } = TesteGpuJogo.prototype, estado = () => [aguaMenor.doTeste, aguaMenor.guardar];
    prepararAgua(['agua', 'agua-2-3']);
    expect(estado()).toEqual([0, true]);
    for (const ids of [['agua', 'agua-copia'], []]) {
      prepararAgua(ids);
      expect(estado()).toEqual([null, false]);
    }
  });

  it('cada etapa troca só o dela e devolve', () => {
    aguaMenor.cabe = true;
    const cena = new THREE.Scene(), antes = { ...aguaMenor };
    cena.add(lamina('lago_rio', materialAguaRasa(undefined, { fixa: true })));
    for (const [id, troca] of [['agua-2-3', { doTeste: 1.5 }], ['agua-1-3', { doTeste: 3 }], ['agua-troca', { soTroca: true }]] as const) {
      const volta = etapasDoTesteDaAgua(cena).find((e) => e.id === id)!.aplicar();
      expect(aguaMenor, id).toEqual({ ...antes, ...troca });
      volta();
      expect(aguaMenor, id).toEqual(antes);
    }
  });

  it('em menos pixels nenhuma etapa desliga a refração: a água voltaria inteira', () => {
    const m = materialAguaRasa(undefined, { fixa: true }), j = jogo([lamina('lago_rio', m)]);
    const etapas = () => etapasDoJogo({ pipeline: { dpr: 1 }, cena: new THREE.Scene(), perfil: () => PERFIS.alta, sol: () => null, lobo: () => null, camera: () => new THREE.OrthographicCamera() } as unknown as ContextoTesteGpu);
    const naLuz = (): number => { const volta = etapas().find((e) => e.id === 'agua-luz')!.aplicar(), n = j.quadro().length; volta(); return n; };
    expect(etapas().map((e) => e.id)).toContain('agua-sem-refracao');
    expect(etapas().find((e) => e.id === 'agua-luz')!.rotulo).toContain('refração');
    aguaMenor.escolha = 1.5;
    j.quadro();
    expect(etapas().map((e) => e.id)).not.toContain('agua-sem-refracao');
    expect(etapas().find((e) => e.id === 'agua-luz')!.rotulo).not.toContain('refração');
    expect(naLuz()).toBe(2);
    aguaMenor.escolha = 0;
    j.quadro();
    expect(naLuz()).toBe(0);
    expect(luzAgua.uAguaRefracao.value).toBe(0);
  });
});

describe('o quadro', () => {
  const rio = (): THREE.Mesh => lamina('lago_rio', materialAguaRasa(undefined, { fixa: true })), pocas = (): THREE.Mesh => lamina('pocas_relevo', materialAguaRasa());

  it('todas as lâminas vão ao alvo menor uma vez, e o alvo da cena volta', () => {
    const j = jogo([rio(), rio(), pocas()]);
    expect(j.quadro()).toEqual([]);
    for (const [fator, tela] of [[1.5, '480x963'], [3, '240x481']] as const) {
      aguaMenor.escolha = fator;
      expect(j.quadro().map(([n, a]) => [n, a])).toEqual([['agua_prof', tela], ...Array(3).fill(['agua_menor', tela])]);
      expect(j.atual()).toBe(j.alvo);
      expect(luzAgua.uAguaRefracao.value).toBe(1);
    }
    expect(j.copias()).toBe(3);
  });

  it('na meia cheia a gêmea leva a opacidade da lâmina fixa', () => {
    const j = jogo([rio(), pocas()]);
    aguaMenor.escolha = 1.5;
    definirPesoCheia(0.25);
    expect(j.quadro().slice(1).map((x) => x[2])).toEqual([0.75, 1]);
  });

  it('a etapa que pula a cópia da cena não pula a água', () => {
    const j = jogo([rio()]);
    aguaMenor.escolha = 1.5;
    Object.defineProperty(j.pipeline.fundoAgua, 'copiado', { get: () => true, set() {} });
    expect(j.quadro()).toHaveLength(2);
    expect(j.copias()).toBe(0);
    expect(j.atual()).toBe(j.alvo);
  });

  it('fora da ALTA e do NATURAL a água é a cheia', () => {
    const m = rio(), j = jogo([m]);
    aguaMenor.escolha = 1.5;
    j.quadro();
    expect(alvoDaAgua()).toBeDefined();
    j.pipeline.estiloImagem = {} as never;
    expect(j.quadro()).toEqual([]);
    expect([alvoDaAgua(), m.material]).toEqual([undefined, expect.objectContaining({ defines: { BEIRA_VIVA: '' } })]);
    j.pipeline.estiloImagem = null;
    expect(j.quadro()).toHaveLength(2);
    configurarQualidadeAgua(false, true, 'ceu');
    expect(j.quadro()).toEqual([]);
    expect(alvoDaAgua()).toBeUndefined();
  });

  it('trocar o MODO compila já a lâmina de todas as águas, no alvo da cena', () => {
    const rios = rio(), poca = pocas(), j = jogo([rios, poca]), pedidos: unknown[] = [], cena = new THREE.Scene();
    // A poça sem água está escondida, e o desenho parou noutro alvo.
    poca.visible = false;
    j.pipeline.renderer.setRenderTarget(null);
    cena.add(rios, new THREE.Mesh(rios.geometry, rios.material), poca);
    Object.assign(j.pipeline.renderer, {
      properties: { get: () => ({ programs: new Map() }) },
      compile: (g: THREE.Object3D, _: unknown, luzes: unknown) => { pedidos.push([g.children.map((o) => ((o as THREE.Mesh).material as THREE.Material).name), j.atual() === j.alvo, luzes === cena]); },
    });
    aguaMenor.escolha = 1.5;
    trocarAguaDoModo({ ...j.pipeline, target: j.alvo }, cena, new THREE.OrthographicCamera());
    expect(rios.material).toHaveProperty('defines.AGUA_COMPOR');
    trocarAguaDoModo({ ...j.pipeline, estiloImagem: {} as never, target: j.alvo }, cena, new THREE.OrthographicCamera());
    expect(rios.material).not.toHaveProperty('defines.AGUA_COMPOR');
    expect(pedidos).toEqual(Array(2).fill([['agua_contorno', 'agua_contorno'], true, true]));
    expect(j.atual()).toBeNull();
  });

  it('o alvo velho se solta na troca da opção e da tela; no teste os dois ficam', () => {
    const j = jogo([rio()]), soltos: string[] = [];
    const olhar = (): void => { const a = alvoDaAgua()!, nome = `${a.width}x${a.height}`; a.addEventListener('dispose', () => soltos.push(nome)); };
    aguaMenor.escolha = 1.5;
    j.quadro();
    olhar();
    j.quadro();
    expect(soltos).toEqual([]);
    aguaMenor.escolha = 3;
    j.quadro();
    olhar();
    expect(soltos).toEqual(['480x963']);
    // Deitou a tela: o alvo de antes sai já no começo do quadro.
    prepararAguaMenor(H, W, true);
    expect(soltos).toEqual(['480x963', '240x481']);
    prepararAguaMenor(W, H, true);
    aguaMenor.guardar = true;
    aguaMenor.doTeste = FATORES_DA_AGUA['2/3'];
    j.quadro();
    olhar();
    aguaMenor.doTeste = 0;
    expect(j.quadro()).toEqual([]);
    aguaMenor.soTroca = true;
    // Só a ida e volta: a profundidade, e nenhuma lâmina.
    expect(j.quadro().map((x) => x[0])).toEqual(['agua_prof']);
    expect(soltos).toHaveLength(2);
    Object.assign(aguaMenor, { soTroca: false, guardar: false });
    j.quadro();
    expect(soltos).toHaveLength(3);
  });

  it('a lâmina que sai leva a gêmea', () => {
    const m = materialAguaRasa(undefined, { fixa: true }), j = jogo([lamina('lago_rio', m)]);
    aguaMenor.escolha = 1.5;
    expect(j.quadro()).toHaveLength(2);
    m.dispose();
    expect(j.quadro()).toHaveLength(1);
  });
});
