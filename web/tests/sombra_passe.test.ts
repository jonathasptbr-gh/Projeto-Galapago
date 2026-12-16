import { afterEach, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import {
  aceitaProfundidadeComum,
  chaveProfundidade,
  ligarSombraSoDaTela,
  profundidadeSemCor,
  sombraDispensavel,
  vestirProfundidade,
} from '../src/sombra_tela';
import { OTIM } from '../src/otim';

/** Renderer de mentira: só o que o envoltório da sombra toca. */
function rendererFalso() {
  const passes: Array<{ alvo: unknown }> = [];
  let alvoAtual: unknown = null;
  const gl = { FRAMEBUFFER: 0x8d40, invalidateFramebuffer: vi.fn() };
  const setMask = vi.fn();
  const mapaSombra = { name: 'mapa' };
  const r = {
    shadowMap: {
      enabled: true,
      autoUpdate: true,
      needsUpdate: false,
      render: (luzes: THREE.Light[]) => {
        // Como o three: liga o alvo da sombra, desenha e volta ao anterior.
        const antes = alvoAtual;
        const sol = luzes[0] as THREE.DirectionalLight;
        if (!sol.shadow.map) sol.shadow.map = mapaSombra as unknown as THREE.WebGLRenderTarget;
        r.setRenderTarget(sol.shadow.map);
        passes.push({ alvo: sol.shadow.map });
        r.setRenderTarget(antes);
      },
    },
    state: { buffers: { color: { setMask } } },
    getContext: () => gl,
    getRenderTarget: () => alvoAtual,
    setRenderTarget: (alvo: unknown) => {
      alvoAtual = alvo;
    },
  };
  return { r: r as unknown as THREE.WebGLRenderer, passes, gl, setMask, mapaSombra };
}

function solComSombra(): THREE.DirectionalLight {
  const sol = new THREE.DirectionalLight(0xffffff, 1);
  sol.castShadow = true;
  sol.position.set(10, 20, 5);
  sol.updateMatrixWorld();
  sol.target.updateMatrixWorld();
  return sol;
}

function camera(): THREE.OrthographicCamera {
  const c = new THREE.OrthographicCamera(-10, 10, 10, -10, 1, 100);
  c.position.set(0, 50, 0);
  c.lookAt(0, 0, 0);
  c.updateMatrixWorld();
  return c;
}

describe('passe de sombra dispensável (L1.9)', () => {
  it('só com o mapa já criado, sem leitor de fora e com luz ou sombra em zero exato', () => {
    expect(sombraDispensavel(0, 1, true, false)).toBe(true);
    expect(sombraDispensavel(1, 0, true, false)).toBe(true);
    expect(sombraDispensavel(1e-9, 1, true, false)).toBe(false);
    expect(sombraDispensavel(1, 1e-9, true, false)).toBe(false);
    // Boot à noite: o mapa ainda não existe — o passe o cria.
    expect(sombraDispensavel(0, 0, false, false)).toBe(false);
    // Os feixes leem o mapa: o passe continua.
    expect(sombraDispensavel(0, 0, true, true)).toBe(false);
  });
});

describe('envoltório do passe de sombra', () => {
  afterEach(() => {
    OTIM.pularSombraApagada = true;
    OTIM.sombraSemCor = true;
  });

  it('pula o passe com o sol apagado e o mapa pronto; com leitor, desenha', () => {
    const { r, passes } = rendererFalso();
    let leitor = false;
    ligarSombraSoDaTela(r, { leitorDoMapa: () => leitor });
    const sol = solComSombra();
    const cena = new THREE.Scene();
    const cam = camera();
    r.shadowMap.render([sol], cena, cam);
    expect(passes).toHaveLength(1);
    sol.intensity = 0;
    r.shadowMap.render([sol], cena, cam);
    expect(passes).toHaveLength(1);
    leitor = true;
    r.shadowMap.render([sol], cena, cam);
    expect(passes).toHaveLength(2);
    leitor = false;
    OTIM.pularSombraApagada = false;
    r.shadowMap.render([sol], cena, cam);
    expect(passes).toHaveLength(3);
  });

  it('descarta a cor só ao sair do alvo da sombra e religa a máscara de cor (C13)', () => {
    const { r, gl, setMask } = rendererFalso();
    ligarSombraSoDaTela(r, { leitorDoMapa: () => false });
    const sol = solComSombra();
    const alvoCena = { name: 'cena' };
    r.setRenderTarget(alvoCena as unknown as THREE.WebGLRenderTarget);
    r.shadowMap.render([sol], new THREE.Scene(), camera());
    expect(gl.invalidateFramebuffer).toHaveBeenCalledTimes(1);
    expect(gl.invalidateFramebuffer).toHaveBeenCalledWith(gl.FRAMEBUFFER, [0x8ce0]);
    expect(r.getRenderTarget()).toBe(alvoCena);
    expect(setMask).toHaveBeenLastCalledWith(true);
    // Fora do passe, trocar de alvo não descarta nada.
    r.setRenderTarget(null);
    r.setRenderTarget(sol.shadow.map as THREE.WebGLRenderTarget);
    r.setRenderTarget(null);
    expect(gl.invalidateFramebuffer).toHaveBeenCalledTimes(1);
    // Chave desligada: nem descarte, e a máscara volta mesmo assim.
    OTIM.sombraSemCor = false;
    r.shadowMap.render([sol], new THREE.Scene(), camera());
    expect(gl.invalidateFramebuffer).toHaveBeenCalledTimes(1);
    expect(setMask).toHaveBeenLastCalledWith(true);
  });

  it('o colorWrite dos materiais de profundidade segue a chave', () => {
    const { r } = rendererFalso();
    ligarSombraSoDaTela(r, { leitorDoMapa: () => false });
    // O estado aplicado é o do último passe: um passe com a chave ligada antes.
    r.shadowMap.render([solComSombra()], new THREE.Scene(), camera());
    const m = profundidadeSemCor(new THREE.MeshDepthMaterial());
    expect(m.colorWrite).toBe(false);
    OTIM.sombraSemCor = false;
    r.shadowMap.render([solComSombra()], new THREE.Scene(), camera());
    expect(m.colorWrite).toBe(true);
    OTIM.sombraSemCor = true;
    r.shadowMap.render([solComSombra()], new THREE.Scene(), camera());
    expect(m.colorWrite).toBe(false);
  });

  it('veste a variante de profundidade de quem projeta sombra, no próprio passe', () => {
    const { r } = rendererFalso();
    ligarSombraSoDaTela(r, { leitorDoMapa: () => false });
    const cena = new THREE.Scene();
    const chao = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshLambertMaterial());
    chao.castShadow = true;
    const semSombra = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshLambertMaterial());
    cena.add(chao, semSombra);
    cena.updateMatrixWorld();
    r.shadowMap.render([solComSombra()], cena, camera());
    expect(chao.customDepthMaterial).toBeInstanceOf(THREE.MeshDepthMaterial);
    expect(chao.customDepthMaterial!.colorWrite).toBe(false);
    expect(semSombra.customDepthMaterial).toBeUndefined();
    OTIM.profundidadePorVariante = false;
    r.shadowMap.render([solComSombra()], cena, camera());
    expect(chao.customDepthMaterial).toBeUndefined();
    OTIM.profundidadePorVariante = true;
  });
});

describe('material de profundidade por variante (L1.3a)', () => {
  const geo = new THREE.BoxGeometry(1, 1, 1);

  it('recusa o que o three trataria com uma cópia própria', () => {
    const tex = new THREE.Texture();
    expect(aceitaProfundidadeComum(new THREE.MeshLambertMaterial())).toBe(true);
    expect(aceitaProfundidadeComum(new THREE.MeshLambertMaterial({ map: tex }))).toBe(true);
    expect(aceitaProfundidadeComum(new THREE.MeshLambertMaterial({ map: tex, alphaTest: 0.5 }))).toBe(false);
    expect(aceitaProfundidadeComum(new THREE.MeshLambertMaterial({ alphaMap: tex, alphaTest: 0.5 }))).toBe(false);
    expect(aceitaProfundidadeComum(new THREE.MeshLambertMaterial({ alphaToCoverage: true }))).toBe(false);
    expect(aceitaProfundidadeComum(new THREE.MeshStandardMaterial({ displacementMap: tex }))).toBe(false);
    const recortado = new THREE.MeshLambertMaterial({ clipShadows: true, clippingPlanes: [new THREE.Plane()] });
    expect(aceitaProfundidadeComum(recortado)).toBe(false);
    expect(aceitaProfundidadeComum([new THREE.MeshLambertMaterial(), new THREE.MeshLambertMaterial({ map: tex, alphaTest: 0.1 })])).toBe(false);
  });

  it('a chave separa o que troca de programa no three', () => {
    const mat = new THREE.MeshLambertMaterial();
    const simples = new THREE.Mesh(geo, mat);
    const inst = new THREE.InstancedMesh(geo, mat, 2);
    const instCor = new THREE.InstancedMesh(geo, mat, 2);
    instCor.setColorAt(0, new THREE.Color(1, 0, 0));
    const pele = new THREE.SkinnedMesh(geo, mat);
    const chaves = [simples, inst, instCor, pele].map((m) => chaveProfundidade(m));
    expect(new Set(chaves).size).toBe(4);
    expect(chaveProfundidade(new THREE.Mesh(geo, new THREE.MeshBasicMaterial()))).toBe(chaves[0]);
  });

  it('mesma variante para a mesma chave; não mexe no material de sombra próprio', () => {
    const mat = new THREE.MeshLambertMaterial();
    const a = new THREE.Mesh(geo, mat);
    const b = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ color: 'red' }));
    const c = new THREE.InstancedMesh(geo, mat, 3);
    vestirProfundidade(a, true);
    vestirProfundidade(b, true);
    vestirProfundidade(c, true);
    expect(a.customDepthMaterial).toBeDefined();
    expect(a.customDepthMaterial).toBe(b.customDepthMaterial);
    expect(c.customDepthMaterial).not.toBe(a.customDepthMaterial);
    // A árvore traz a dela (curva, queda): fica.
    const arvore = new THREE.InstancedMesh(geo, mat, 1);
    const propria = new THREE.MeshDepthMaterial();
    arvore.customDepthMaterial = propria;
    vestirProfundidade(arvore, true);
    expect(arvore.customDepthMaterial).toBe(propria);
    // Material que passa a exigir a cópia do three: a variante sai.
    b.material = new THREE.MeshLambertMaterial({ map: new THREE.Texture(), alphaTest: 0.5 });
    vestirProfundidade(b, true);
    expect(b.customDepthMaterial).toBeUndefined();
    // Chave desligada: volta ao material único do three.
    vestirProfundidade(a, false);
    expect(a.customDepthMaterial).toBeUndefined();
  });

  it('a variante é um MeshDepthMaterial padrão (o mesmo programa do interno do three)', () => {
    const a = new THREE.Mesh(geo, new THREE.MeshLambertMaterial());
    vestirProfundidade(a, true);
    const v = a.customDepthMaterial as THREE.MeshDepthMaterial;
    const padrao = new THREE.MeshDepthMaterial();
    expect(v.depthPacking).toBe(padrao.depthPacking);
    // Lote 12: com o fragmento vazio a chave ganha o sufixo; sem ele, é a do interno (o mesmo programa).
    expect(v.customProgramCacheKey()).toBe(padrao.customProgramCacheKey() + '|frag-vazio');
    const shader = { fragmentShader: 'void main() { gl_FragColor = vec4(1.0); }', vertexShader: '', uniforms: {} };
    v.onBeforeCompile(shader as never, null as never);
    expect(shader.fragmentShader).toBe('void main() {}\n');
    v.alphaTest = 0.5;
    const recorte = { fragmentShader: 'x', vertexShader: '', uniforms: {} };
    v.onBeforeCompile(recorte as never, null as never);
    expect(recorte.fragmentShader).toBe('x');
    expect(v.customProgramCacheKey()).toBe(padrao.customProgramCacheKey());
    v.alphaTest = 0;
    expect(v.map).toBeNull();
    expect(v.alphaTest).toBe(0);
  });
});
