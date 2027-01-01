/** DS47 — a água em menos pixels: a lâmina que compõe, a gêmea do alvo menor e a vida dos alvos. */
import { afterEach, describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { alvoDaAgua, aguaMenor, FATOR_DA_AGUA, FRAGMENTO_COMPOR, prepararAguaMenor } from '../src/agua_menor';
import { definirAguaPlana, FRAGMENTO_COMPOR_PLANA } from '../src/agua_plana';
import { configurarQualidadeAgua, copiarFundoAgua, definirPesoCheia, ligarAguaDoQuadro, ligarFundoAgua, luzAgua, materialAguaRasa } from '../src/agua_relevo_view';
import { Pipeline } from '../src/render';
import { PERFIL } from '../src/qualidade';
import { etapasDoJogo, type ContextoTesteGpu } from '../src/teste_gpu_jogo';
import { contar } from './apoio/shader';

const W = 720, H = 1444;
/** Como no three, o contador de quadros nunca volta. */
let quadros = 0;
// A água cheia é a base dos testes; no jogo, a escolha é a de nascença.
const DE_NASCENCA = aguaMenor.escolha;
aguaMenor.escolha = 0;
afterEach(() => {
  definirAguaPlana(false);
  Object.assign(aguaMenor, { escolha: 0 });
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
  const pipeline = { renderer: r, antesDaCena: null as Pipeline['antesDaCena'], fundoAgua };
  ligarFundoAgua(fundoAgua);
  configurarQualidadeAgua(true, true, 'ceu');
  ligarAguaDoQuadro(pipeline);
  const cena = new THREE.Scene(), camera = new THREE.OrthographicCamera();
  /** Um quadro: o começo e o gancho de cada lâmina, como o three o chama. */
  const quadro = (w = W, h = H) => {
    feito.length = 0;
    fundoAgua.copiado = false;
    pipeline.antesDaCena!(camera, w, h);
    r.info.render.frame = ++quadros;
    for (const _ of laminas) copiarFundoAgua(r, cena, camera);
    return feito.map((f) => [...f]);
  };
  return { quadro, pipeline, alvo, atual: () => atual, copias: () => copias };
}

it('a água é sempre em 1/3 (operador)', () => {
  expect([DE_NASCENCA, FATOR_DA_AGUA]).toEqual([3, 3]);
});

describe('os materiais', () => {
  it.each([['rio e lago', true], ['poça e cheia', false]])('%s: a lâmina compõe e a gêmea calcula, sem ler o fundo nem recortar a margem', (_, fixa) => {
    const m = materialAguaRasa(undefined, { fixa }), j = jogo([lamina('lago_rio', m)]), cheia = texto(m).fragmentShader;
    expect(cheia).not.toBe(FRAGMENTO_COMPOR);
    aguaMenor.escolha = 3;
    const antes = m.version;
    j.quadro();
    expect(m.version).toBeGreaterThan(antes);
    const compor = texto(m);
    expect(compor.fragmentShader).toBe(FRAGMENTO_COMPOR);
    for (const u of ['tAguaA', 'tAguaK', 'tAguaD', 'tAguaT', 'tAguaFundo', 'uAguaTela', 'uAguaRefracaoForca']) expect(compor.uniforms, u).toHaveProperty(u);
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
      'outgoingLight = mix(outgoingLight, corEspuma, ag', 'outgoingLight = (refletido * forcaRef + outgoing', 'outgoingLight += brilho * aguaEspelha.y * semEsp',
      // Só na água cheia: no alvo menor quem o risca é a lâmina que compõe.
      'outgoingLight = mix(outgoingLight * (1.0 - rastr',
    ]);
  });
});

describe('as etapas da GPU', () => {

  it('em menos pixels nenhuma etapa desliga a refração: a água voltaria inteira', () => {
    const m = materialAguaRasa(undefined, { fixa: true }), j = jogo([lamina('lago_rio', m)]);
    const etapas = () => etapasDoJogo({ pipeline: { dpr: 1 }, cena: new THREE.Scene(), perfil: () => PERFIL, sol: () => null, lobo: () => null, camera: () => new THREE.OrthographicCamera() } as unknown as ContextoTesteGpu);
    const naLuz = (): number => { const volta = etapas().find((e) => e.id === 'agua-luz')!.aplicar(), n = j.quadro().length; volta(); return n; };
    expect(etapas().map((e) => e.id)).toContain('agua-sem-refracao');
    expect(etapas().find((e) => e.id === 'agua-luz')!.rotulo).toContain('refração');
    aguaMenor.escolha = 3;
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

describe('antes da cena', () => {
  it('a câmera da água já é a do quadro: o fundo dos lagos se desenha antes da primeira lâmina', () => {
    const pipeline = { antesDaCena: null as Pipeline['antesDaCena'], fundoAgua: { copiado: false } as never }, camera = new THREE.OrthographicCamera();
    ligarAguaDoQuadro(pipeline);
    for (const x of [3, 40]) {
      camera.position.x = x;
      pipeline.antesDaCena!(camera, W, H);
      expect(luzAgua.uAguaCamPos.value.toArray()).toEqual(camera.position.toArray());
    }
  });

  it('o quadro do jogo chama o gancho antes de ligar o alvo da cena, e só quando há gancho', () => {
    const rodar = (gancho: Pipeline['antesDaCena']): string[] => {
      const feito: string[] = [], alvo = { width: 90, height: 160 };
      const falso = { renderer: { info: { reset() {} }, setRenderTarget: () => { feito.push('alvo'); throw new Error('fim'); } }, fundoAgua: {}, ordemOpacos() {}, target: alvo,
        antesDaCena: gancho && ((_k: unknown, w: number, h: number) => { feito.push(`gancho ${w}x${h}`); }) };
      expect(() => Pipeline.prototype.render.call(falso as never, new THREE.Scene(), new THREE.OrthographicCamera())).toThrow('fim');
      return feito;
    };
    expect(rodar(() => {})).toEqual(['gancho 90x160', 'alvo']);
    expect(rodar(null)).toEqual(['alvo']);
  });
});

describe('o quadro', () => {
  const rio = (): THREE.Mesh => lamina('lago_rio', materialAguaRasa(undefined, { fixa: true })), pocas = (): THREE.Mesh => lamina('pocas_relevo', materialAguaRasa());

  it('todas as lâminas vão ao alvo menor uma vez, e o alvo da cena volta', () => {
    const j = jogo([rio(), rio(), pocas()]);
    expect(j.quadro()).toEqual([]);
    aguaMenor.escolha = 3;
    expect(j.quadro().map(([n, a]) => [n, a])).toEqual([['agua_prof', '240x481'], ...Array(3).fill(['agua_menor', '240x481'])]);
    expect(j.atual()).toBe(j.alvo);
    expect(luzAgua.uAguaRefracao.value).toBe(1);
    expect(j.copias()).toBe(2);
  });

  it('a água plana vai ao mesmo alvo sem copiar a cena, com os programas dela, e na volta a de sempre copia', () => {
    const m = rio(), j = jogo([m, pocas()]);
    aguaMenor.escolha = 3;
    configurarQualidadeAgua(false, false, 'ceu');
    definirAguaPlana(true);
    luzAgua.uAguaTela.value.set(1, 1);
    expect(j.quadro().map(([n, a]) => [n, a])).toEqual([['agua_prof', '240x481'], ...Array(2).fill(['agua_menor', '240x481'])]);
    expect([j.atual() === j.alvo, j.copias(), j.pipeline.fundoAgua.copiado, luzAgua.uAguaRefracao.value]).toEqual([true, 0, false, 0]);
    expect(luzAgua.uAguaTela.value.toArray()).toEqual([W, H]);
    expect(texto(m.material as THREE.Material).fragmentShader).toBe(FRAGMENTO_COMPOR_PLANA);
    definirAguaPlana(false);
    configurarQualidadeAgua(true, true, 'ceu');
    expect(j.quadro()).toHaveLength(3);
    expect(j.copias()).toBe(1);
    expect(texto(m.material as THREE.Material).fragmentShader).toBe(FRAGMENTO_COMPOR);
  });

  it('na meia cheia a gêmea leva a opacidade da lâmina fixa', () => {
    const j = jogo([rio(), pocas()]);
    aguaMenor.escolha = 3;
    definirPesoCheia(0.25);
    expect(j.quadro().slice(1).map((x) => x[2])).toEqual([0.75, 1]);
  });

  it('a etapa que pula a cópia da cena não pula a água', () => {
    const j = jogo([rio()]);
    aguaMenor.escolha = 3;
    Object.defineProperty(j.pipeline.fundoAgua, 'copiado', { get: () => true, set() {} });
    expect(j.quadro()).toHaveLength(2);
    expect(j.copias()).toBe(0);
    expect(j.atual()).toBe(j.alvo);
  });

  it('sem a refração a água é a cheia', () => {
    const m = rio(), j = jogo([m]);
    aguaMenor.escolha = 3;
    j.quadro();
    expect(alvoDaAgua()).toBeDefined();
    configurarQualidadeAgua(false, true, 'ceu');
    expect(j.quadro()).toEqual([]);
    expect([alvoDaAgua(), m.material]).toEqual([undefined, expect.objectContaining({ defines: { BEIRA_VIVA: '', AGUA_TRACO: '' } })]);
    configurarQualidadeAgua(true, true, 'ceu');
    expect(j.quadro()).toHaveLength(2);
  });

  it('o alvo velho se solta quando a tela gira', () => {
    const j = jogo([rio()]), soltos: string[] = [];
    const olhar = (): void => { const a = alvoDaAgua()!, nome = `${a.width}x${a.height}`; a.addEventListener('dispose', () => soltos.push(nome)); };
    aguaMenor.escolha = 3;
    j.quadro();
    olhar();
    j.quadro();
    expect(soltos).toEqual([]);
    // Deitou a tela: o alvo de antes sai já no começo do quadro.
    prepararAguaMenor(H, W, true);
    expect(soltos).toEqual(['240x481']);
    prepararAguaMenor(W, H, true);
    j.quadro();
    olhar();
    // A água cheia não guarda o alvo.
    aguaMenor.escolha = 0;
    expect(j.quadro()).toEqual([]);
    expect(soltos).toHaveLength(2);
  });

  it('a lâmina que sai leva a gêmea', () => {
    const m = materialAguaRasa(undefined, { fixa: true }), j = jogo([lamina('lago_rio', m)]);
    aguaMenor.escolha = 3;
    expect(j.quadro()).toHaveLength(2);
    m.dispose();
    expect(j.quadro()).toHaveLength(1);
  });
});
