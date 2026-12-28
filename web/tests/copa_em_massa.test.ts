/**
 * A COPA EM MASSA do modo ARTÍSTICO: a normal e a altura da copa inteira, o programa que só ela muda (o do NATURAL
 * fica letra por letra) e a ida e volta do MODO nos materiais. A imagem é a captura à parte.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import camera3dJson from '../../dados/camera3d.json';
import folhagemJson from '../../dados/folhagem.json';
import type { ChaoUniforms } from '../src/chao_view';
import { DEFINE_MASSA, massaDaCopa, uMassaT3 } from '../src/copa_t3_view';
import { carregarFloraT3, criarSistemaFlora, definirCopaEmMassa, reiniciarFolhagemT3ParaTeste, type FloraAsset } from '../src/flora_detalhada';
import { gemeaDeSombra } from '../src/sombra_indexada';
import { ARQUIVO_T3, criarFloraDeTeste, floraDoJogo } from './apoio/flora';
import { criarFolhagem } from '../src/folhagem_view';
import { criarOclusao } from '../src/oclusao_view';
import { compilar } from './apoio/shader';

const sistema = () => criarSistemaFlora({
  asset: { versao: 1, meshes: {} } as unknown as FloraAsset,
  wind: { time: { value: 0 }, dir: { value: new THREE.Vector2(1, 0) }, force: { value: 0.4 } },
  folhagem: criarFolhagem(folhagemJson), oclusao: criarOclusao(camera3dJson), chao: {} as ChaoUniforms,
});

/** Pontos de uma copa de meia largura `r`, do chão `y0` à altura `y0 + h`. */
function copa(r: number, y0: number, h: number): THREE.BufferAttribute {
  const p: number[] = [];
  for (let k = 0; k <= 8; k++) for (let a = 0; a < 12; a++) {
    const v = (k / 8) * 2 - 1, raio = r * Math.sqrt(1 - v * v), t = (a * Math.PI) / 6;
    p.push(raio * Math.cos(t), y0 + ((v + 1) / 2) * h, raio * Math.sin(t));
  }
  return new THREE.BufferAttribute(new Float32Array(p), 3);
}

afterEach(() => definirCopaEmMassa(false));

describe('a normal e a altura da copa em massa', () => {
  it.each([[3, 2, 4], [6, 4, 2.5], [1, 3, 9]])('copa de raio %f, base %f e altura %f: normal unitária, topo para cima e base para baixo', (r, y0, h) => {
    const p = copa(r, y0, h), m = massaDaCopa(p);
    for (let i = 0; i < p.count; i++) {
      expect(Math.hypot(m.getX(i), m.getY(i), m.getZ(i))).toBeCloseTo(1, 5);
      expect(m.getW(i)).toBeCloseTo((p.getY(i) - y0) / h, 5);
      // Sai do eixo da copa: nunca aponta para dentro dela.
      expect(m.getX(i) * p.getX(i) + m.getZ(i) * p.getZ(i)).toBeGreaterThanOrEqual(-1e-6);
    }
    expect(m.getY(p.count - 1)).toBeCloseTo(1, 5);
    expect(m.getY(0)).toBeCloseTo(-1, 5);
    // No meio da altura ela já pende para cima: o topo fica claro com o sol em qualquer rumo.
    expect(m.getY(4 * 12)).toBeGreaterThan(0.3);
  });

  it('sobe com a altura, sem degrau', () => {
    const m = massaDaCopa(copa(3, 1, 4));
    for (let k = 1; k <= 8; k++) expect(m.getY(k * 12)).toBeGreaterThan(m.getY((k - 1) * 12));
  });

  it('copa sem altura não divide por zero', () => {
    const m = massaDaCopa(new THREE.BufferAttribute(new Float32Array(9), 3));
    expect([...m.array].every(Number.isFinite)).toBe(true);
  });
});

describe('o programa da copa em cada MODO', () => {
  it('no NATURAL nada da massa entra no programa', () => {
    const { copas, t3 } = sistema().materiais;
    for (const { t3: cor, deitadaT3 } of copas) for (const m of [cor, deitadaT3, t3.pre.get(cor)!]) {
      const natural = compilar(m);
      expect(natural.vertexShader + natural.fragmentShader).not.toMatch(/Massa/);
      expect(natural.uniforms.uMassaT3).toBeUndefined();
      expect(natural.fragmentShader).toContain('< 0.5) discard;');
    }
  });

  it('o ARTÍSTICO troca a normal, a cor e o recorte, na cor, na deitada e no pré-passe; o NATURAL volta letra por letra', () => {
    const { copas, t3 } = sistema().materiais;
    const todos = copas.flatMap(({ t3: cor, deitadaT3 }) => [cor, deitadaT3, t3.pre.get(cor)!]);
    const fonte = (m: THREE.Material) => {
      const s = { ...THREE.ShaderLib.lambert, uniforms: {} as Record<string, THREE.IUniform>, defines: m.defines };
      m.onBeforeCompile(s as never, null as never);
      return s;
    };
    const antes = todos.map((m) => { const s = fonte(m); return s.vertexShader + s.fragmentShader; });
    const versoes = todos.map((m) => m.version);

    definirCopaEmMassa(true);
    todos.forEach((m, i) => {
      const s = fonte(m);
      expect(DEFINE_MASSA in m.defines!).toBe(true);
      expect(m.version).toBe(versoes[i] + 1);
      expect(s.vertexShader).toContain('objectNormal = aMassaT3.xyz;');
      expect(s.fragmentShader).toContain('< 0.22) discard;');
      expect(s.uniforms.uMassaT3).toBe(uMassaT3);
    });
    // O recorte da cor e o do pré-passe são o mesmo, ou o teste de profundidade igual abre furos.
    for (const { t3: cor } of copas) expect(fonte(t3.pre.get(cor)!).fragmentShader).toContain('< 0.22) discard;');
    definirCopaEmMassa(true);
    todos.forEach((m, i) => expect(m.version).toBe(versoes[i] + 1));

    definirCopaEmMassa(false);
    todos.forEach((m, i) => {
      const s = fonte(m);
      expect(DEFINE_MASSA in m.defines!).toBe(false);
      expect(s.vertexShader + s.fragmentShader).toBe(antes[i]);
    });
  });

  it('o sistema criado já no ARTÍSTICO nasce em massa', () => {
    definirCopaEmMassa(true);
    for (const { t3 } of sistema().materiais.copas) expect(DEFINE_MASSA in (t3.defines ?? {})).toBe(true);
  });
});

describe('a copa do jogo na troca do MODO', () => {
  afterEach(() => {
    reiniciarFolhagemT3ParaTeste();
    vi.unstubAllGlobals();
  });

  it('veste a massa nas copas de ramos que estão na cena, sem deixar a gêmea de antes; na volta, nada sobra', async () => {
    vi.stubGlobal('fetch', vi.fn(async (url: string) => (String(url).includes('flora_t3') ? new Response(ARQUIVO_T3, { status: 200 }) : new Response('', { status: 404 }))));
    reiniciarFolhagemT3ParaTeste();
    const cena = criarFloraDeTeste(floraDoJogo()).montarAquecimento();
    await carregarFloraT3();
    await new Promise((r) => setTimeout(r, 20));
    const copas = () => (cena.grupo.children as THREE.InstancedMesh[]).map((m) => m.geometry).filter((g) => g.hasAttribute('aT3'));
    const massa = () => copas().filter((g) => g.hasAttribute('aMassaT3')).length;
    const total = copas().length, ativos = ['position', 'normal', 'aT3', 'aUvT3', 'aMassaT3'];
    expect(total).toBeGreaterThan(5);
    expect(massa()).toBe(0);
    const gemea = () => gemeaDeSombra(copas()[0], ativos)!, natural = gemea(), vertices = natural.getAttribute('position');
    let soltas = 0;
    natural.addEventListener('dispose', () => soltas++);
    expect(natural.hasAttribute('aMassaT3')).toBe(false);

    definirCopaEmMassa(true);
    expect([massa(), soltas]).toEqual([total, 1]);
    for (const g of copas()) expect(g.getAttribute('aMassaT3').count).toBe(g.getAttribute('position').count);
    const arte = gemea();
    arte.addEventListener('dispose', () => soltas++);
    expect(arte.hasAttribute('aMassaT3')).toBe(true);

    definirCopaEmMassa(false);
    expect([massa(), copas().length, soltas]).toEqual([0, total, 2]);
    expect(gemea().hasAttribute('aMassaT3')).toBe(false);
    // Os vértices compactados de antes também saíram: a de agora é outra.
    expect(gemea().getAttribute('position')).not.toBe(vertices);
  });
});
