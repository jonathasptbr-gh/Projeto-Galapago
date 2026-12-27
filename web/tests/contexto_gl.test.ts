import { describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { aoVoltarContexto, envolverPasseDeSombra, ligarVoltaDoContexto } from '../src/contexto_gl';
import { CronometroGpu } from '../src/cronometro_gpu';
import { UNIFORMS_PEGADAS, criarPegadasView } from '../src/pegadas_view';
import { ligarRecorteDeChunks } from '../src/recorte_chunks';
import { ligarRecorteFloraNaTela } from '../src/recorte_flora';
import { estadoCacheSombra } from '../src/sombra_cache';
import { VISTA_LARGA } from '../src/sim/vista_larga';
import { ligarSombraSoDaTela } from '../src/sombra_tela';

/** Renderer de mentira que, como o three, troca `shadowMap` e `state` inteiros quando o contexto volta. */
function rendererFalso() {
  const domElement = new EventTarget();
  const passes: string[] = [];
  const r = {
    domElement, getContext: () => ({}), getRenderTarget: () => null, setRenderTarget: () => undefined,
    getActiveCubeFace: () => 0, getActiveMipmapLevel: () => 0, clear: () => undefined,
    initRenderTarget: () => undefined, properties: { get: () => ({}) },
  } as Record<string, unknown>;
  const nascer = (nome: string): void => {
    r.shadowMap = { enabled: true, autoUpdate: true, needsUpdate: false, type: THREE.PCFShadowMap, render: () => { passes.push(nome); } };
    r.state = { buffers: { color: { setMask: () => { passes.push(`mascara ${nome}`); } }, depth: { getReversed: () => false } } };
  };
  nascer('velho');
  domElement.addEventListener('webglcontextrestored', () => nascer('novo'));
  return { r: r as unknown as THREE.WebGLRenderer, passes, voltar: () => domElement.dispatchEvent(new Event('webglcontextrestored')) };
}

function sol(): THREE.DirectionalLight {
  const s = new THREE.DirectionalLight(0xffffff, 1);
  s.castShadow = true;
  s.position.set(10, 20, 5);
  s.updateMatrixWorld();
  s.target.updateMatrixWorld();
  return s;
}

describe('volta do contexto WebGL', () => {
  it('refaz na ordem do registro, depois do three, e só no renderer que voltou', () => {
    const a = rendererFalso(), b = rendererFalso();
    const ordem: string[] = [];
    aoVoltarContexto(a.r, () => ordem.push(a.r.shadowMap.render.name ? '1' : '1 sem mapa'));
    aoVoltarContexto(a.r, () => ordem.push('2'));
    aoVoltarContexto(b.r, () => ordem.push('b'));
    ligarVoltaDoContexto(a.r);
    ligarVoltaDoContexto(b.r);
    a.voltar();
    expect(ordem).toEqual(['1', '2']);
  });

  it('os invólucros do passe de sombra voltam na mesma ordem, sobre o passe novo', () => {
    const { r, passes, voltar } = rendererFalso();
    for (const n of ['dentro', 'fora']) envolverPasseDeSombra(r, (passe) => (...a) => { passes.push(n); passe(...a); });
    ligarVoltaDoContexto(r);
    const render = (): string[] => { passes.length = 0; r.shadowMap.render([], new THREE.Scene(), new THREE.Camera()); return [...passes]; };
    expect(render()).toEqual(['fora', 'dentro', 'velho']);
    voltar();
    expect(render()).toEqual(['fora', 'dentro', 'novo']);
    voltar();
    expect(render()).toEqual(['fora', 'dentro', 'novo']);
  });

  it('o passe do jogo (corte, cache, recortes) segue valendo, com o estado de GL novo', () => {
    const { r, passes, voltar } = rendererFalso();
    const cena = new THREE.Scene();
    const camera = new THREE.OrthographicCamera(-10, 10, 10, -10, 1, 100);
    ligarSombraSoDaTela(r, { leitorDoMapa: () => true });
    ligarRecorteDeChunks(r, cena, { camera: () => camera, chunks: () => null });
    ligarRecorteFloraNaTela(r, cena, () => camera);
    ligarVoltaDoContexto(r);
    const refeitos = (): number => estadoCacheSombra.inteiros + estadoCacheSombra.redesenhos;
    const passe = (): number => { const n = refeitos(); r.shadowMap.render([sol()], cena, camera); return refeitos() - n; };
    expect(passe()).toBe(1);
    voltar();
    passes.length = 0;
    expect(passe()).toBe(1);
    expect(passes).toContain('novo');
    expect(passes.filter((p) => p.includes('velho'))).toEqual([]);
  });

  it('as pegadas se pintam de novo sem marca nova', () => {
    const r = {
      getRenderTarget: () => null, setRenderTarget: vi.fn(), getClearColor: vi.fn(), getClearAlpha: () => 1, setClearColor: vi.fn(),
      clear: vi.fn(), render: vi.fn(), autoClear: true,
    } as unknown as THREE.WebGLRenderer;
    const v = criarPegadasView();
    const marcas = [{ id: 1, x: 0, z: 0, rumo: 0, tamanho: 0.2, forca: 1, pata: 0 }] as never;
    v.atualizar(r, marcas, 1, 0, 0, 0);
    v.atualizar(r, marcas, 1, 0, 0, 0);
    expect(v.repinturas).toBe(1);
    v.repintar();
    v.atualizar(r, marcas, 1, 0, 0, 0);
    v.atualizar(r, marcas, 1, 0, 0, 0);
    expect(v.repinturas).toBe(2);
    v.dispose();
  });

  it('girar o aparelho dobra a área das pegadas na mesma finura, e as pinta na hora; desgirar volta', () => {
    const r = {
      getRenderTarget: () => null, setRenderTarget: vi.fn(), getClearColor: vi.fn(), getClearAlpha: () => 1, setClearColor: vi.fn(),
      clear: vi.fn(), render: vi.fn(), autoClear: true,
    } as unknown as THREE.WebGLRenderer;
    const v = criarPegadasView();
    const marcas = [{ id: 1, x: 15, z: 0, rumo: 0, tamanho: 0.2, forca: 1, pata: 0 }] as never;
    const finura = (): number => v.alvo.width / UNIFORMS_PEGADAS.uPegadasTam.value;
    v.atualizar(r, marcas, 1, 0, 0, 0);
    const [lado, antes] = [UNIFORMS_PEGADAS.uPegadasTam.value, finura()];
    expect(UNIFORMS_PEGADAS.uPegadasOrigem.value.x + lado).toBeLessThan(15); // fora da área em pé
    try {
      VISTA_LARGA.aMais = 8;
      v.atualizar(r, marcas, 1, 0, 0, 0);
      expect(v.repinturas).toBe(2);
      expect(UNIFORMS_PEGADAS.uPegadasTam.value).toBe(2 * lado);
      expect(UNIFORMS_PEGADAS.uPegadasOrigem.value.x + 2 * lado).toBeGreaterThan(15);
      expect(finura()).toBe(antes);
    } finally {
      VISTA_LARGA.aMais = 0;
    }
    v.atualizar(r, marcas, 1, 0, 0, 0);
    expect([v.repinturas, UNIFORMS_PEGADAS.uPegadasTam.value, v.alvo.width / lado]).toEqual([3, lado, antes]);
    v.dispose();
  });

  it('o cronômetro da GPU larga as consultas que nunca vão responder', () => {
    let geracao = 1;
    const gl = {
      QUERY_RESULT_AVAILABLE: 1, QUERY_RESULT: 2,
      getExtension: vi.fn(() => ({ TIME_ELAPSED_EXT: 3, GPU_DISJOINT_EXT: 4 })),
      getParameter: () => false,
      createQuery: () => ({ geracao }), beginQuery: () => undefined, endQuery: () => undefined,
      getQueryParameter: (q: { geracao: number }, p: number) => (q.geracao !== geracao ? null : p === 1 ? true : 1e6),
    };
    const c = CronometroGpu.criar(gl as unknown as WebGL2RenderingContext)!;
    let quadros = 0;
    c.aoQuadro = () => { quadros++; };
    const quadro = (): void => { c.coletar(); c.trocar('cena'); c.fechar(); };
    quadro(); quadro();
    expect(quadros).toBe(1);
    geracao = 2;
    quadro();
    expect(quadros).toBe(1);
    c.recomecar();
    expect(gl.getExtension).toHaveBeenCalledTimes(2);
    quadro(); quadro();
    expect(quadros).toBe(2);
  });
});
