import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest';
import * as THREE from 'three';
import {
  ATRASO_MAX_PX,
  Assinatura,
  SONDA_SOL,
  alturaSobreOChao,
  andarDaSombra,
  caixaDosDinamicos,
  definirSombraSempreRefeita,
  escalaMaxima,
  estadoCacheSombra,
  guardarVigiados,
  invalidarSombra,
  limiarCruzado,
  pedidosSombra,
  pxPorUnidade,
  RESERVA,
  RESERVA_MAX,
  repartirReserva,
  retanguloNoMapa,
  type Remendo,
  verticesDaVista,
  vigiadosAndaram,
  vigiadosMudaram,
  vigiarNaSombra,
  tesouraDosPontos,
  area,
  contido,
  faixasNovas,
  intersecao,
  retanguloDosPontos,
  type Ret,
} from '../src/sombra_cache';

/** Remendos seguidos antes de cada redesenho pedido, nos ciclos de cópia. */
const REMENDOS = 7;
import { FOLGA_ESFERA_TESOURA, definirBlocosDaSombra, definirChaoDaSombra, ligarSombraSoDaTela, sombraGuardada, ultimoCorteSombra } from '../src/sombra_tela';
import { podeFazerSombra } from '../src/sombra_chao';
import { dividirEmRamos } from '../src/percurso_cena';
import { GradeDoChao } from '../src/sombra_altura';
import { registrarQueda } from '../src/folha_caida';
import { Rng } from '../src/sim/rng';
import { OTIM } from '../src/otim';
import { ligarVoltaDoContexto } from '../src/contexto_gl';
import { uContornoSombra } from '../src/sombra_contorno';
import { novoMapaDaSombra, parDoMapa } from '../src/sombra_alvo';
import { LE_OS_DOIS_MAPAS, SOMBRA_UMA_AMOSTRA } from '../src/sombra_amostras';
import { INTERVALO_MISTURA_MS, MISTURA_DA_SOMBRA } from '../src/sombra_mistura';

/** L3.5: cache do mapa de sombra estático + remendo dos dinâmicos (P1). */

describe('regras puras do cache', () => {
  it('só redesenha se a mudança do uniforme pode cruzar um limiar da faixa', () => {
    expect(limiarCruzado(0.3, 0.3, [0, 1])).toBe(false);
    expect(limiarCruzado(0.3, 0.30001, [0, 1])).toBe(true);
    // Fora da faixa dos limiares (verão 0 → 0, inverno 1 → 1,2): nada muda na sombra.
    expect(limiarCruzado(1.1, 1.2, [0, 1])).toBe(false);
    expect(limiarCruzado(-0.2, -0.1, [0, 1])).toBe(false);
    // A banda de 1e-4 é conservadora: encostar na faixa já redesenha.
    expect(limiarCruzado(1.00005, 1.2, [0, 1])).toBe(true);
    expect(limiarCruzado(-0.1, -0.00005, [0, 1])).toBe(true);
    // Sem faixa: qualquer mudança.
    expect(limiarCruzado(5, 6, null)).toBe(true);
    expect(limiarCruzado(Number.NaN, 0, [0, 1])).toBe(true);
  });

  it('vigia de uniformes: compara com o valor do último redesenho', () => {
    const queda = { value: 0 };
    const atlas = { value: null as unknown };
    vigiarNaSombra(queda, [0, 1]);
    vigiarNaSombra(atlas);
    guardarVigiados();
    expect(vigiadosMudaram()).toBe(false);
    queda.value = 0.2;
    expect(vigiadosMudaram()).toBe(true);
    guardarVigiados();
    expect(vigiadosMudaram()).toBe(false);
    atlas.value = {};
    expect(vigiadosMudaram()).toBe(true);
    guardarVigiados();
    queda.value = 1.5;
    guardarVigiados();
    queda.value = 1.7;
    expect(vigiadosMudaram()).toBe(false);
    // Quadro a quadro: compara com o quadro anterior e guarda.
    vigiadosAndaram();
    expect(vigiadosAndaram()).toBe(false);
    queda.value = 0.5;
    expect(vigiadosAndaram()).toBe(true);
    expect(vigiadosAndaram()).toBe(false);
  });

  it('atraso da sombra: h·|Δ(d.xz/−d.y)| e px por unidade da ortográfica', () => {
    const d0 = new THREE.Vector3(0.3, -0.9, 0.1).normalize();
    expect(andarDaSombra(d0, d0, 20)).toBe(0);
    const d1 = d0.clone().applyAxisAngle(new THREE.Vector3(0, 0, 1), 1e-3);
    const esperado = 20 * Math.hypot(d0.x / -d0.y - d1.x / -d1.y, d0.z / -d0.y - d1.z / -d1.y);
    expect(andarDaSombra(d0, d1, 20)).toBeCloseTo(esperado, 12);
    expect(andarDaSombra(d0, new THREE.Vector3(1, 0, 0), 1)).toBe(Infinity);
    const cam = new THREE.OrthographicCamera(-10, 10, 20, -20, 0.1, 100);
    // 800 px de alto para 40 u: 20 px/u (o eixo x dá 400/20 = 20 também).
    expect(pxPorUnidade(cam, 400, 800)).toBeCloseTo(20, 12);
    expect(Number.isNaN(pxPorUnidade(new THREE.PerspectiveCamera(), 400, 800))).toBe(true);
  });

  it('altura da sombra: do topo ao menor chão tocado pela pegada varrida, nunca abaixo do visto', () => {
    const dir = new THREE.Vector3(1, -1, 0).normalize();
    const caixa = new THREE.Box3(new THREE.Vector3(0, 0, 0), new THREE.Vector3(1, 10, 1));
    // Chão: perto a 0, longe (no sentido da luz) a −5, atrás a −20 (a sombra não vai lá).
    const chao = [-2, -2, 2, 2, 0, 1, 2, -2, 30, 2, -5, 0, -30, -2, -2, 2, -20, 0];
    expect(alturaSobreOChao(caixa, 10, dir, -8, chao)).toBe(15);
    // O chão mais baixo visto limita por baixo.
    expect(alturaSobreOChao(caixa, 10, dir, -3, chao)).toBe(13);
    expect(alturaSobreOChao(caixa, 10, dir, -3, null)).toBe(13);
    expect(Number.isNaN(alturaSobreOChao(caixa, 10, dir, Number.NaN, chao))).toBe(true);
  });

  it('vértices da vista: a caixa recuada para trás do perto, cortada entre o chão e o topo', () => {
    const cam = new THREE.OrthographicCamera(-5, 5, 5, -5, 1, 60);
    cam.position.set(0, 30, 30);
    cam.lookAt(0, 0, 0);
    cam.updateMatrixWorld();
    const pv = new THREE.Matrix4().multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
    const inv = pv.clone().invert();
    const cantos: number[] = [];
    for (const z of [-1, 1]) for (let k = 0; k < 4; k++) {
      const p = new THREE.Vector3(k & 1 ? 1 : -1, k & 2 ? 1 : -1, z).applyMatrix4(inv);
      cantos.push(p.x, p.y, p.z);
    }
    const saida: number[] = [];
    const n = verticesDaVista(cantos, -2, 12, saida);
    expect(n).toBeGreaterThanOrEqual(8);
    // Pontos sorteados dentro da caixa (com o perto recuado) e da faixa ficam no fecho:
    // cada um está dentro dos planos que os vértices respeitam — basta conferir que a
    // faixa de y e a caixa xz dos vértices cobrem os sorteados.
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (let i = 0; i < n; i++) {
      x0 = Math.min(x0, saida[i * 3]); x1 = Math.max(x1, saida[i * 3]);
      y0 = Math.min(y0, saida[i * 3 + 1]); y1 = Math.max(y1, saida[i * 3 + 1]);
      z0 = Math.min(z0, saida[i * 3 + 2]); z1 = Math.max(z1, saida[i * 3 + 2]);
    }
    expect(y0).toBeCloseTo(-2, 9);
    expect(y1).toBeCloseTo(12, 9);
    const dirVista = new THREE.Vector3(0, -1, -1).normalize();
    for (let s = 0; s < 500; s++) {
      const u = Math.random() * 2 - 1, v = Math.random() * 2 - 1, t = Math.random();
      // Ponto da vista em qualquer profundidade, inclusive atrás do perto (os feixes).
      const p = new THREE.Vector3(u, v, t * 2 - 1).applyMatrix4(inv).addScaledVector(dirVista, -Math.random() * 40);
      if (p.y < -2 || p.y > 12) continue;
      expect(p.x).toBeGreaterThanOrEqual(x0 - 1e-9);
      expect(p.x).toBeLessThanOrEqual(x1 + 1e-9);
      expect(p.z).toBeGreaterThanOrEqual(z0 - 1e-9);
      expect(p.z).toBeLessThanOrEqual(z1 + 1e-9);
    }
    // Câmera sem inclinação (olhando na horizontal): sem região limitada.
    const plano = cantos.slice();
    for (let i = 1; i < 24; i += 3) plano[i] = 3;
    expect(verticesDaVista(plano, -2, 12, saida)).toBe(-1);
  });

  it('assinatura exata: iguais não mudam; matriz, versão, atributo trocado e lista mais curta mudam', () => {
    const geo = new THREE.BoxGeometry();
    const a = new THREE.InstancedMesh(geo, new THREE.MeshLambertMaterial(), 3);
    const b = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshLambertMaterial());
    const s = new Assinatura();
    const escrever = (...ms: THREE.Mesh[]): boolean => {
      s.comecar();
      for (const m of ms) s.malha(m);
      return s.terminar();
    };
    expect(escrever(a, b)).toBe(true);
    expect(escrever(a, b)).toBe(false);
    a.instanceMatrix.needsUpdate = true;
    expect(escrever(a, b)).toBe(true);
    expect(escrever(a, b)).toBe(false);
    b.position.x = 1e-9;
    b.updateMatrixWorld();
    expect(escrever(a, b)).toBe(true);
    expect(escrever(a, b)).toBe(false);
    // Atributo trocado por outro de mesma versão (o caso da copa T3).
    geo.setAttribute('position', geo.getAttribute('position').clone());
    expect(escrever(a, b)).toBe(true);
    a.count = 2;
    expect(escrever(a, b)).toBe(true);
    expect(escrever(a)).toBe(true);
    expect(escrever(a)).toBe(false);
    a.customDepthMaterial = new THREE.MeshDepthMaterial();
    expect(escrever(a)).toBe(true);
    a.customDepthMaterial.needsUpdate = true;
    expect(escrever(a)).toBe(true);
  });

  it('escala máxima: exata em rotação × escala uniforme, cota acima no resto', () => {
    const m = new THREE.Matrix4().compose(new THREE.Vector3(1, 2, 3), new THREE.Quaternion().setFromEuler(new THREE.Euler(0.3, 1, -2)), new THREE.Vector3(0.25, 0.25, 0.25));
    expect(escalaMaxima(m)).toBeCloseTo(0.25, 12);
    const n = new THREE.Matrix4().makeScale(1, 3, 1).multiply(new THREE.Matrix4().makeRotationZ(0.7));
    const sv = 3; // maior valor singular
    expect(escalaMaxima(n)).toBeGreaterThanOrEqual(sv - 1e-12);
  });

  it('caixa dos dinâmicos: cobre todo vértice da malha com esqueleto em poses sorteadas', () => {
    const geo = new THREE.CylinderGeometry(0.3, 0.3, 4, 8, 8);
    const pos = geo.attributes.position;
    const idx: number[] = [], pes: number[] = [];
    for (let i = 0; i < pos.count; i++) {
      const y = pos.getY(i) + 2; // 0..4
      const w = Math.min(1, Math.max(0, y / 4));
      idx.push(0, 1, 0, 0);
      pes.push(1 - w, w, 0, 0);
    }
    geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(idx, 4));
    geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(pes, 4));
    const osso0 = new THREE.Bone();
    const osso1 = new THREE.Bone();
    osso0.position.y = -2;
    osso1.position.y = 4;
    osso0.add(osso1);
    const malha = new THREE.SkinnedMesh(geo, new THREE.MeshBasicMaterial());
    malha.castShadow = true;
    const raiz = new THREE.Group();
    raiz.add(malha, osso0);
    raiz.scale.setScalar(0.25);
    raiz.position.set(10, 2, -3);
    raiz.updateMatrixWorld(true);
    malha.bind(new THREE.Skeleton([osso0, osso1]));
    const caixa = new THREE.Box3();
    const v = new THREE.Vector3();
    for (let s = 0; s < 40; s++) {
      osso1.rotation.set(Math.random() * 3, Math.random() * 3, Math.random() * 3);
      osso0.rotation.z = Math.random();
      raiz.rotation.y = Math.random() * 6;
      raiz.updateMatrixWorld(true);
      malha.skeleton.update();
      expect(caixaDosDinamicos([raiz], caixa)).toBe(true);
      caixa.expandByScalar(1e-6);
      for (let i = 0; i < pos.count; i++) {
        malha.getVertexPosition(i, v);
        v.applyMatrix4(malha.matrixWorld);
        expect(caixa.containsPoint(v)).toBe(true);
      }
    }
  });

  it('a caixa do esqueleto é justa: cada osso com o seu raio, e uma malha a mais do mesmo corpo não a estica', () => {
    // Dois ossos a 4 u um do outro: o de baixo move um vértice a 0,1 u dele, e o de cima um a 1 u.
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute([0.1, 0, 0, 1, 4, 0], 3));
    geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute([0, 0, 0, 0, 1, 0, 0, 0], 4));
    geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute([1, 0, 0, 0, 1, 0, 0, 0], 4));
    const osso0 = new THREE.Bone(), osso1 = new THREE.Bone();
    osso1.position.y = 4;
    osso0.add(osso1);
    const raiz = new THREE.Group();
    raiz.add(osso0);
    raiz.updateMatrixWorld(true);
    const esqueleto = new THREE.Skeleton([osso0, osso1]);
    const caixas = [1, 3].map(() => new THREE.Box3());
    for (const [i, n] of [1, 3].entries()) {
      while (raiz.children.length < 1 + n) {
        const malha = new THREE.SkinnedMesh(geo, new THREE.MeshBasicMaterial());
        malha.castShadow = true;
        raiz.add(malha);
        malha.bind(esqueleto);
      }
      raiz.updateMatrixWorld(true);
      expect(caixaDosDinamicos([raiz], caixas[i])).toBe(true);
    }
    expect(caixas[0].min.y).toBeCloseTo(-0.1, 6);
    expect(caixas[0].max.y).toBeCloseTo(5, 6);
    expect(caixas[1].min.toArray()).toEqual(caixas[0].min.toArray());
    expect(caixas[1].max.toArray()).toEqual(caixas[0].max.toArray());
  });

  it('a reserva guarda cada pedaço num lugar só dele: juntos só os que se cruzam de verdade, na menor que couber', () => {
    const lugares = (l: number[][]): [number, Remendo[]] => { const r = l.map((a) => [...a, -1, -1] as Remendo); return [repartirReserva(r), r]; };
    // O tronco dentro da copa: um só. Os de longe, cada um o seu, ainda que a caixa dos dois não caiba em reserva nenhuma.
    expect(lugares([[100, 100, 300, 300], [150, 120, 100, 200]])).toEqual([RESERVA, [[100, 100, 300, 300, 0, 0]]]);
    expect(lugares([[0, 0, 60, 80], [3900, 2800, 600, 700]])[0]).toBe(RESERVA);
    expect(lugares([[0, 0, 60, 80], [3900, 2800, 600, 700]])[1]).toHaveLength(2);
    // Juntos, estes dois não caberiam.
    expect(lugares([[1000, 1000, 1270, 900], [1900, 1050, 1270, 900]])[0]).toBe(RESERVA_MAX);
    expect(lugares([[1000, 1000, 900, 1270], [1050, 1900, 900, 1270]])[0]).toBe(RESERVA_MAX);
    expect(lugares([[0, 0, 1100, 40]])[0]).toBe(RESERVA_MAX);
    expect(lugares([[0, 0, 40, 2100]])[0]).toBe(0);
    expect(lugares([[7, 7, 0, 90], [7, 7, 90, 0]])).toEqual([RESERVA, []]);
    const r = new Rng(3);
    let cheias = 0, grandes = 0;
    for (let n = 0; n < 300; n++) {
      const pedidos = Array.from({ length: 1 + Math.floor(r.next() * 9) }, () => [Math.floor(r.next() * 4000), Math.floor(r.next() * 3000), 20 + Math.floor(r.next() * 1300), 20 + Math.floor(r.next() * 1300)]), [lado, l] = lugares(pedidos);
      // Todo pedido está coberto por um dos pedaços.
      for (const [x, y, w, h] of pedidos) expect(l.some((p) => p[0] <= x && p[1] <= y && p[0] + p[2] >= x + w && p[1] + p[3] >= y + h)).toBe(true);
      if (!lado) { cheias++; continue; }
      if (lado === RESERVA_MAX) grandes++;
      l.forEach((a, i) => {
        expect(a[4] >= 0 && a[5] >= 0 && a[4] + a[2] <= lado && a[5] + a[3] <= lado).toBe(true);
        for (const b of l.slice(i + 1)) expect(a[4] + a[2] <= b[4] || b[4] + b[2] <= a[4] || a[5] + a[3] <= b[5] || b[5] + b[3] <= a[5]).toBe(true);
      });
    }
    expect([cheias > 5, grandes > 50]).toEqual([true, true]);
  });

  it('retângulo no mapa: texels da caixa vista pela câmera da sombra, cortados no mapa; fora da profundidade dele é null', () => {
    const cam = new THREE.OrthographicCamera(-34, 34, 46, -46, 1, 180);
    cam.position.set(0, 70, 0);
    cam.lookAt(0, 0, 0);
    cam.updateMatrixWorld();
    const saida: [number, number, number, number] = [0, 0, 0, 0];
    const caixa = new THREE.Box3(new THREE.Vector3(-1, 0, -1), new THREE.Vector3(1, 2, 1));
    const r = retanguloNoMapa(caixa, cam.matrixWorldInverse, cam.projectionMatrix, 4096, 4096, 3, saida);
    expect(r).not.toBeNull();
    // 2 u em 68 u de 4096 texels: ~120 texels + folga.
    expect(r![2]).toBeGreaterThanOrEqual(Math.ceil((2 / 68) * 4096));
    expect(r![2]).toBeLessThanOrEqual(Math.ceil((2 / 68) * 4096) + 8);
    const longe = new THREE.Box3(new THREE.Vector3(33, 0, 0), new THREE.Vector3(36, 1, 1));
    const naBorda = retanguloNoMapa(longe, cam.matrixWorldInverse, cam.projectionMatrix, 4096, 4096, 3, saida)!;
    expect(naBorda[0]).toBe(Math.floor((67 / 68) * 4096) - 3);
    expect(naBorda[0] + naBorda[2]).toBe(4096);
    // E no pedaço do mapa que alguém lê; quem cai todo fora não tem texel.
    expect(retanguloNoMapa(caixa, cam.matrixWorldInverse, cam.projectionMatrix, 4096, 4096, 3, saida, [2048, 0, 2060, 4096])!.filter((_, i) => i % 2 === 0)).toEqual([2048, 12]);
    expect(retanguloNoMapa(longe.translate(new THREE.Vector3(9, 0, 0)), cam.matrixWorldInverse, cam.projectionMatrix, 4096, 4096, 3, saida)![2]).toBe(0);
    expect(retanguloNoMapa(longe.translate(new THREE.Vector3(0, 80, 0)), cam.matrixWorldInverse, cam.projectionMatrix, 4096, 4096, 3, saida)).toBeNull();
  });
});

// --- o envoltório com renderer de mentira ----------------------------------

interface Passe {
  desenhados: THREE.Object3D[];
  tesoura: number[] | null;
  /** Quantas instâncias cada malha instanciada levou, e com que geometria. */
  instancias: Map<THREE.Object3D, { n: number; geo: THREE.BufferGeometry }>;
  /** Quantas posições do índice cada malha indexada mandou. */
  indices: Map<THREE.Object3D, number>;
  /** Do mundo ao mapa, na câmera com que o passe desenhou. */
  matriz: THREE.Matrix4;
  /** O mapa em que o passe desenhou. */
  alvo: THREE.WebGLRenderTarget;
  /** O contorno que o vértice da copa leu. */
  contorno: number[];
}

/** Uma cópia de profundidade como a GPU a faria: de onde leu e onde gravou (os framebuffers ligados de verdade). */
interface Copia {
  de: object | null;
  para: object | null;
  /** O retângulo lido e o gravado. */
  lido: string;
  gravado: string;
}

function rendererFalso() {
  const passes: Passe[] = [];
  const copias: Copia[] = [];
  let alvoAtual: unknown = null;
  const alvoCena = { width: 400, height: 800 };
  const FRAMEBUFFER = 0x8d40, READ_FRAMEBUFFER = 0x8ca8, DRAW_FRAMEBUFFER = 0x8ca9;
  // O GL de verdade: ligar FRAMEBUFFER liga o READ e o DRAW.
  const real = { read: null as object | null, draw: null as object | null };
  const gl = {
    FRAMEBUFFER, READ_FRAMEBUFFER, DRAW_FRAMEBUFFER, DEPTH_BUFFER_BIT: 0x100, NEAREST: 0x2600,
    drawingBufferWidth: 400, drawingBufferHeight: 800,
    COLOR_ATTACHMENT0: 0x8ce0, TEXTURE_2D: 0xde1,
    framebufferTexture2D: vi.fn(), deleteTexture: vi.fn(),
    invalidateFramebuffer: vi.fn(),
    bindFramebuffer: (alvo: number, fb: object | null): void => {
      if (alvo === FRAMEBUFFER || alvo === READ_FRAMEBUFFER) real.read = fb;
      if (alvo === FRAMEBUFFER || alvo === DRAW_FRAMEBUFFER) real.draw = fb;
    },
    blitFramebuffer: vi.fn((...r: number[]) => {
      copias.push({ de: real.read, para: real.draw, lido: String(r.slice(0, 4)), gravado: String(r.slice(4, 8)) });
    }),
  };
  // O registro do `WebGLState.bindFramebuffer` do three 0.187: pula o bind igual
  // ao anotado; FRAMEBUFFER anota também o DRAW (e vice-versa), nunca o READ.
  const anotado = new Map<number, object | null>();
  const bindDoThree = (alvo: number, fb: object | null): boolean => {
    if (anotado.has(alvo) && anotado.get(alvo) === fb) return false;
    gl.bindFramebuffer(alvo, fb);
    anotado.set(alvo, fb);
    if (alvo === DRAW_FRAMEBUFFER) anotado.set(FRAMEBUFFER, fb);
    if (alvo === FRAMEBUFFER) anotado.set(DRAW_FRAMEBUFFER, fb);
    return true;
  };
  const props = new Map<unknown, { __webglFramebuffer: object }>();
  const fbDe = (alvo: unknown): object | null => (alvo === null ? null : r.properties.get(alvo).__webglFramebuffer);
  let limpezas = 0;
  const r = {
    shadowMap: {
      enabled: true,
      autoUpdate: true,
      needsUpdate: false,
      type: THREE.PCFShadowMap,
      render: (luzes: THREE.Light[], cena: THREE.Object3D) => {
        // Como o three: cria o mapa, põe a câmera, liga o alvo, limpa e desenha quem projeta.
        const antes = alvoAtual;
        const sol = luzes[0] as THREE.DirectionalLight;
        if (!sol.shadow.map) {
          const m = new THREE.WebGLRenderTarget(sol.shadow.mapSize.x, sol.shadow.mapSize.y);
          m.depthTexture = new THREE.DepthTexture(m.width, m.height, THREE.UnsignedIntType);
          sol.shadow.map = m;
        }
        sol.shadow.updateMatrices(sol);
        const mapa = sol.shadow.map as THREE.WebGLRenderTarget;
        r.setRenderTarget(mapa);
        r.clear();
        const desenhados: THREE.Object3D[] = [];
        const visitar = (o: THREE.Object3D): void => {
          if (!o.visible) return;
          if ((o as THREE.Mesh).isMesh && o.castShadow) desenhados.push(o);
          for (const f of o.children) visitar(f);
        };
        visitar(cena);
        const instancias: Passe['instancias'] = new Map();
        for (const o of desenhados as THREE.InstancedMesh[]) if (o.isInstancedMesh) instancias.set(o, { n: o.count, geo: o.geometry });
        const indices: Passe['indices'] = new Map();
        for (const o of desenhados as THREE.Mesh[]) if (o.geometry.index) indices.set(o, Math.min(o.geometry.drawRange.count, o.geometry.index.count));
        passes.push({ desenhados, tesoura: mapa.scissorTest ? mapa.scissor.toArray() : null, instancias, indices, matriz: sol.shadow.matrix.clone(), alvo: mapa, contorno: [...uContornoSombra.value] });
        r.setRenderTarget(antes);
      },
    },
    state: {
      buffers: { color: { setMask: vi.fn() }, depth: { getReversed: () => false } },
      setScissorTest: vi.fn(),
      bindFramebuffer: bindDoThree,
    },
    properties: {
      get: (o: unknown) => {
        // Cada framebuffer com o seu número (o `toEqual` das cópias os distingue).
        if (!props.has(o)) props.set(o, { __webglFramebuffer: { fb: props.size } });
        return props.get(o)!;
      },
    },
    getContext: () => gl,
    getRenderTarget: () => alvoAtual,
    setRenderTarget: (alvo: unknown) => {
      alvoAtual = alvo;
      // Como o three: o alvo entra por FRAMEBUFFER (a cena tem o seu framebuffer).
      bindDoThree(FRAMEBUFFER, fbDe(alvo));
    },
    getActiveCubeFace: () => 0,
    getActiveMipmapLevel: () => 0,
    // Como o three: monta o alvo com a textura da cor.
    initRenderTarget: vi.fn((alvo: THREE.WebGLRenderTarget) => {
      Object.assign(r.properties.get(alvo.texture), { __webglTexture: alvo.texture });
    }),
    clear: () => {
      limpezas++;
    },
  };
  r.setRenderTarget(alvoCena);
  return { r: r as unknown as THREE.WebGLRenderer, passes, gl, copias, fbDe, alvoCena, limpezas: () => limpezas };
}

/** O mundo do teste: sol a ~60°, chão, uma árvore, uma pedra longe e o "lobo" (dinâmico). */
function mundo() {
  const sol = new THREE.DirectionalLight(0xffffff, 1);
  sol.castShadow = true;
  sol.shadow.mapSize.set(1024, 1024);
  const sc = sol.shadow.camera;
  sc.left = -34; sc.right = 34; sc.top = 46; sc.bottom = -46; sc.near = 1; sc.far = 180;
  sc.updateProjectionMatrix();
  const dir = new THREE.Vector3(0.3, 0.85, 0.2).normalize();
  const posicionar = (foco: THREE.Vector3, d = dir): void => {
    sol.target.position.copy(foco);
    sol.position.copy(foco).addScaledVector(d, 70);
    sol.updateMatrixWorld();
    sol.target.updateMatrixWorld();
  };
  posicionar(new THREE.Vector3());
  const cena = new THREE.Scene();
  const chao = new THREE.Mesh(new THREE.PlaneGeometry(60, 60).rotateX(-Math.PI / 2), new THREE.MeshLambertMaterial());
  chao.castShadow = true;
  const arvore = new THREE.Mesh(new THREE.BoxGeometry(1, 8, 1).translate(0, 4, 0), new THREE.MeshLambertMaterial());
  arvore.castShadow = true;
  arvore.position.set(2, 0, -1);
  const longe = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshLambertMaterial());
  longe.castShadow = true;
  longe.position.set(200, 0, 200);
  const lobo = new THREE.Group();
  lobo.userData.sombraDinamica = true;
  const corpoLobo = new THREE.Mesh(new THREE.BoxGeometry(1, 0.6, 0.4), new THREE.MeshLambertMaterial());
  corpoLobo.castShadow = true;
  lobo.add(corpoLobo);
  lobo.position.set(0, 0.5, 0);
  cena.add(chao, arvore, longe, lobo, sol, sol.target);
  cena.updateMatrixWorld(true);
  const camera = new THREE.OrthographicCamera(-8, 8, 16, -16, 1, 70);
  camera.position.set(0, 30, 30);
  camera.lookAt(0, 0, 0);
  camera.updateMatrixWorld();
  return { sol, cena, camera, chao, arvore, longe, lobo, posicionar, dir };
}

/** O relógio dos testes: anda um quadro de 60 Hz por passe do sol. */
let relogio = 0;
beforeEach(() => {
  relogio = 0;
  vi.spyOn(performance, 'now').mockImplementation(() => relogio);
});
afterEach(() => vi.restoreAllMocks());

/** Um mapa só, refeito quando a sombra anda 1 px: o caminho que `OTIM.sombraMisturada` desligada mantém. */
function umMapaSo(): void {
  const antes = OTIM.sombraMisturada;
  OTIM.sombraMisturada = false;
  onTestFinished(() => {
    OTIM.sombraMisturada = antes;
  });
}

describe('cache do mapa de sombra no passe', () => {
  // A chave nasce ligada (decisão do operador, 2026-12-15); aqui o caminho novo é o testado.
  const cachePadrao = OTIM.cacheSombra;
  const mundoPadrao = OTIM.sombraPresaAoMundo;
  beforeEach(() => {
    OTIM.cacheSombra = true;
    // O cache seguindo o foco (L3.5); o preso ao mundo (AC2) tem o bloco dele.
    OTIM.sombraPresaAoMundo = false;
    // O chão montado (o rastro e a altura do atraso): uma caixa de 60 × 60 em y 0.
    definirChaoDaSombra(() => ({ caixas: [-30, -30, 30, 30, 0, 0] }));
    definirBlocosDaSombra(null);
    pedidosSombra.tudo = '';
    pedidosSombra.objetos.length = 0;
  });
  afterEach(() => {
    definirChaoDaSombra(null);
    definirSombraSempreRefeita(null);
    OTIM.cacheSombra = cachePadrao;
    OTIM.sombraPresaAoMundo = mundoPadrao;
  });

  function quadro(f: ReturnType<typeof rendererFalso>, m: ReturnType<typeof mundo>): { ultimo: string; motivo: string; passes: Passe[] } {
    const antes = f.passes.length;
    m.cena.updateMatrixWorld(true);
    f.r.shadowMap.render([m.sol], m.cena, m.camera);
    return { ultimo: estadoCacheSombra.ultimo, motivo: estadoCacheSombra.ultimoMotivo, passes: f.passes.slice(antes) };
  }

  it('redesenha o estático, remenda só o lobo e devolve a matriz do cache', () => {
    const f = rendererFalso();
    ligarSombraSoDaTela(f.r, { leitorDoMapa: () => false });
    const m = mundo();
    // 1º quadro: o mapa ainda não existe — o caminho de antes.
    expect(quadro(f, m).ultimo).toBe('inteiro');
    // 2º: redesenho (o estático sem o lobo) e o lobo por cima, na tesoura.
    const q2 = quadro(f, m);
    expect(q2.ultimo).toBe('redesenho');
    expect(q2.passes).toHaveLength(2);
    expect(q2.passes[0].desenhados).toContain(m.arvore);
    expect(q2.passes[0].desenhados).not.toContain(m.longe);
    expect(q2.passes[0].desenhados).not.toContain(m.lobo.children[0]);
    // L5: o redesenho vai só ao retângulo que a vista lê (dentro do mapa, menor que ele).
    const t2 = q2.passes[0].tesoura!;
    expect(t2).not.toBeNull();
    expect(t2[0]).toBeGreaterThanOrEqual(0);
    expect(t2[1]).toBeGreaterThanOrEqual(0);
    expect(t2[0] + t2[2]).toBeLessThanOrEqual(m.sol.shadow.map!.width);
    expect(t2[1] + t2[3]).toBeLessThanOrEqual(m.sol.shadow.map!.height);
    expect(t2[2] * t2[3]).toBeLessThan(m.sol.shadow.map!.width * m.sol.shadow.map!.height);
    expect(q2.passes[1].desenhados).toEqual([m.lobo.children[0]]);
    expect(q2.passes[1].tesoura).not.toBeNull();
    const matriz = m.sol.shadow.matrix.clone();
    // 3º: nada mudou — remendo: devolve o retângulo velho, guarda o novo, desenha o lobo.
    f.gl.blitFramebuffer.mockClear();
    f.gl.invalidateFramebuffer.mockClear();
    const limpou = f.limpezas();
    const q3 = quadro(f, m);
    expect(q3.ultimo).toBe('remendo');
    expect(q3.passes).toHaveLength(1);
    expect(q3.passes[0].desenhados).toEqual([m.lobo.children[0]]);
    expect(f.gl.blitFramebuffer).toHaveBeenCalledTimes(2);
    // Sem limpar o mapa; a cor é descartada ao entrar (nada a carregar).
    expect(f.limpezas()).toBe(limpou);
    expect(f.gl.invalidateFramebuffer).toHaveBeenCalledWith(f.gl.FRAMEBUFFER, [0x8ce0]);
    expect(m.sol.shadow.matrix.equals(matriz)).toBe(true);
    // O lobo anda: continua remendo (ele é dinâmico).
    m.lobo.position.x = 0.7;
    expect(quadro(f, m).ultimo).toBe('remendo');
    expect(m.sol.shadow.matrix.equals(matriz)).toBe(true);
  });

  it('o contexto que volta esvazia o mapa guardado: redesenha antes de remendar', () => {
    const f = rendererFalso();
    const doThree = f.r.shadowMap.render;
    f.r.domElement = new EventTarget() as unknown as HTMLCanvasElement;
    ligarSombraSoDaTela(f.r, { leitorDoMapa: () => false });
    ligarVoltaDoContexto(f.r);
    const m = mundo();
    quadro(f, m);
    quadro(f, m);
    expect(quadro(f, m).ultimo).toBe('remendo');
    f.r.shadowMap.render = doThree;
    f.r.domElement.dispatchEvent(new Event('webglcontextrestored'));
    expect(quadro(f, m).ultimo).toBe('redesenho');
    expect(quadro(f, m).ultimo).toBe('remendo');
  });

  it('o quadro do redesenho não corta a malha que chegou; a conferência do quadro seguinte mede', () => {
    umMapaSo();
    OTIM.sombraPresaAoMundo = true;
    const f = rendererFalso();
    ligarSombraSoDaTela(f.r, { leitorDoMapa: () => false });
    const m = mundo();
    const caixas = [-30, -30, 30, 30, 0, 0], grade = new GradeDoChao();
    grade.refazer([m.chao]);
    definirChaoDaSombra(() => ({ caixas, grade }));
    quadro(f, m);
    quadro(f, m);
    expect(quadro(f, m).ultimo).toBe('remendo');
    // Um chunk entra: o índice é lido só por quem corta a malha em células.
    const geo = new THREE.PlaneGeometry(12, 12, 20, 20).rotateX(-Math.PI / 2).translate(0, 12, 0);
    let cortes = 0;
    const indice = geo.index!, dados = indice.array;
    Object.defineProperty(indice, 'array', { get: () => (cortes++, dados) });
    const nova = new THREE.Mesh(geo, new THREE.MeshLambertMaterial());
    nova.castShadow = true;
    m.cena.add(nova);
    podeFazerSombra(nova, m.dir.clone().negate());
    cortes = 0;
    invalidarSombra('pedido');
    expect(quadro(f, m)).toMatchObject({ ultimo: 'redesenho', motivo: 'pedido' });
    expect(cortes).toBe(0);
    quadro(f, m);
    expect(cortes).toBeGreaterThan(0);
  });

  it('sem teto, o remendo segue enquanto nada muda', () => {
    const f = rendererFalso();
    ligarSombraSoDaTela(f.r, { leitorDoMapa: () => false });
    const m = mundo();
    quadro(f, m);
    expect(quadro(f, m).ultimo).toBe('redesenho');
    for (let i = 0; i < 300; i++) expect(quadro(f, m).ultimo).toBe('remendo');
    expect(estadoCacheSombra.seguidos).toBe(300);
    // Uma mudança de verdade ainda redesenha na hora.
    m.arvore.position.x += 1e-6;
    expect(quadro(f, m)).toMatchObject({ ultimo: 'redesenho', motivo: 'cena' });
  });

  it('cada cópia lê e grava os alvos certos com a regra de bind do GL (redesenho → remendo → redesenho, o lobo parando em outro lugar)', () => {
    const f = rendererFalso();
    ligarSombraSoDaTela(f.r, { leitorDoMapa: () => false });
    const m = mundo();
    quadro(f, m);
    f.copias.length = 0;
    // Redesenho: guarda na reserva o estático do retângulo do lobo.
    expect(quadro(f, m).ultimo).toBe('redesenho');
    const mapa = f.fbDe(m.sol.shadow.map);
    expect(f.copias).toHaveLength(1);
    const reserva = f.copias[0].para;
    expect(reserva).not.toBeNull();
    expect(reserva).not.toBe(mapa);
    expect(reserva).not.toBe(f.fbDe(f.alvoCena));
    expect(f.copias.splice(0)).toMatchObject([{ de: mapa, para: reserva }]);
    const ciclo = (): void => {
      // Remendos: devolve o velho ao mapa e guarda o novo; o redesenho pedido guarda.
      for (let i = 0; i < REMENDOS; i++) {
        expect(quadro(f, m).ultimo).toBe('remendo');
        expect(f.copias.splice(0)).toMatchObject([
          { de: reserva, para: mapa },
          { de: mapa, para: reserva },
        ]);
      }
      invalidarSombra('pedido');
      expect(quadro(f, m)).toMatchObject({ ultimo: 'redesenho', motivo: 'pedido' });
      // Antes da correção, esta lia do alvo da cena (o READ anotado ainda era o mapa).
      expect(f.copias.splice(0)).toMatchObject([{ de: mapa, para: reserva }]);
    };
    ciclo();
    // O lobo anda e para em outro lugar: os mesmos alvos, ciclo após ciclo.
    m.lobo.position.set(3, 0.5, 2);
    ciclo();
    m.lobo.position.set(-2, 0.5, 1);
    ciclo();
    ciclo();
  });

  it('redesenha pelos motivos: cena, sol, uniforme, produtor, vista; o chunk longe não redesenha', () => {
    const f = rendererFalso();
    ligarSombraSoDaTela(f.r, { leitorDoMapa: () => false });
    const m = mundo();
    quadro(f, m);
    expect(quadro(f, m).motivo).toBe('inicio');
    // Cena: a árvore mexe (comparação exata da matriz).
    m.arvore.position.x += 1e-6;
    expect(quadro(f, m)).toMatchObject({ ultimo: 'redesenho', motivo: 'cena' });
    expect(quadro(f, m).ultimo).toBe('remendo');
    // A pedra longe (fora da região) mexe: o mapa não muda.
    m.longe.position.x += 3;
    expect(quadro(f, m).ultimo).toBe('remendo');
    // Sol: um passo minúsculo fica no cache; um maior que o atraso padrão redesenha.
    m.posicionar(new THREE.Vector3(), m.dir.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), 1e-6));
    expect(quadro(f, m).ultimo).toBe('remendo');
    expect(estadoCacheSombra.atrasoPx).toBeLessThanOrEqual(ATRASO_MAX_PX);
    // Um passo de 2e-3 por quadro (menos que o atraso padrão): o atraso soma até passar e redesenha.
    const passo = (k: number): void => m.posicionar(new THREE.Vector3(), m.dir.clone().applyAxisAngle(new THREE.Vector3(0, 0, 1), k * 2e-3));
    let k = 0;
    let q = quadro(f, m);
    while (q.ultimo === 'remendo' && k < 50) {
      passo(++k);
      q = quadro(f, m);
    }
    expect(q).toMatchObject({ ultimo: 'redesenho', motivo: 'sol' });
    expect(k).toBeGreaterThan(1);
    expect(estadoCacheSombra.atrasoMaxPx).toBeLessThanOrEqual(ATRASO_MAX_PX);
    // Sol rápido: o passo de UM quadro já passa do tolerado — o caminho de antes, sem conferir.
    passo(k + 100);
    expect(quadro(f, m)).toMatchObject({ ultimo: 'inteiro', motivo: 'sol' });
    expect(estadoCacheSombra.passoSolPx).toBeGreaterThan(ATRASO_MAX_PX);
    // O sol para: o cache volta, redesenhando pelo sol.
    expect(quadro(f, m)).toMatchObject({ ultimo: 'redesenho', motivo: 'sol' });
    expect(quadro(f, m).ultimo).toBe('remendo');
    // Uniforme vigiado da profundidade.
    const queda = { value: 0 };
    vigiarNaSombra(queda, [0, 1]);
    expect(quadro(f, m)).toMatchObject({ ultimo: 'inteiro', motivo: 'uniforme' });
    expect(quadro(f, m)).toMatchObject({ ultimo: 'redesenho', motivo: 'uniforme' });
    expect(quadro(f, m).ultimo).toBe('remendo');
    // Andando (o outono): o caminho de antes enquanto anda; parou, redesenha e volta ao remendo.
    queda.value = 0.4;
    expect(quadro(f, m)).toMatchObject({ ultimo: 'inteiro', motivo: 'uniforme' });
    queda.value = 0.41;
    expect(quadro(f, m)).toMatchObject({ ultimo: 'inteiro', motivo: 'uniforme' });
    expect(quadro(f, m)).toMatchObject({ ultimo: 'redesenho', motivo: 'uniforme' });
    expect(quadro(f, m).ultimo).toBe('remendo');
    // Fora da faixa dos limiares (inverno: 1,2 → 1,3) não muda a sombra.
    queda.value = 1.2;
    quadro(f, m);
    quadro(f, m);
    queda.value = 1.3;
    expect(quadro(f, m).ultimo).toBe('remendo');
    // Sol baixo (amanhecer, entardecer): o caminho de antes todo quadro.
    m.posicionar(new THREE.Vector3(), new THREE.Vector3(0.97, 0.2, 0).normalize());
    expect(quadro(f, m)).toMatchObject({ ultimo: 'inteiro', motivo: 'solBaixo' });
    expect(quadro(f, m)).toMatchObject({ ultimo: 'inteiro', motivo: 'solBaixo' });
    m.posicionar(new THREE.Vector3());
    quadro(f, m);
    quadro(f, m);
    // Produtores: sem objeto redesenha; com objeto, só se cair na região (C4).
    invalidarSombra('partida');
    expect(quadro(f, m)).toMatchObject({ ultimo: 'redesenho', motivo: 'partida' });
    invalidarSombra('chunks', m.longe);
    expect(quadro(f, m).ultimo).toBe('remendo');
    invalidarSombra('chunks', m.arvore);
    expect(quadro(f, m)).toMatchObject({ ultimo: 'redesenho', motivo: 'produtor' });
    // Pose: o foco anda (a câmera da sombra é outra). Andando, o caminho de
    // antes; parou, redesenha uma vez e volta ao remendo.
    m.posicionar(new THREE.Vector3(0.5, 0, 0));
    expect(quadro(f, m)).toMatchObject({ ultimo: 'inteiro', motivo: 'pose' });
    m.posicionar(new THREE.Vector3(0.75, 0, 0));
    expect(quadro(f, m)).toMatchObject({ ultimo: 'inteiro', motivo: 'pose' });
    expect(quadro(f, m)).toMatchObject({ ultimo: 'redesenho', motivo: 'pose' });
    expect(quadro(f, m).ultimo).toBe('remendo');
    // A mola da câmera assentando: um float a menos já é outra pose.
    m.posicionar(new THREE.Vector3(0.75 + 1e-12, 0, 0));
    expect(quadro(f, m)).toMatchObject({ ultimo: 'inteiro', motivo: 'pose' });
    expect(quadro(f, m)).toMatchObject({ ultimo: 'redesenho', motivo: 'pose' });
    m.posicionar(new THREE.Vector3());
    quadro(f, m);
    quadro(f, m);
    expect(quadro(f, m).ultimo).toBe('remendo');
    // Vista: a câmera anda 1 u (dentro da folga) e depois 6 u, com o foco parado.
    // (Zoom e giro da câmera mexem a vista sem mexer o foco.)
    m.camera.position.x += 1;
    m.camera.updateMatrixWorld();
    expect(quadro(f, m).ultimo).toBe('remendo');
    m.camera.position.x += 5;
    m.camera.updateMatrixWorld();
    expect(quadro(f, m)).toMatchObject({ ultimo: 'redesenho', motivo: 'vista' });
  });

  it('acelerador, chave desligada, mapa à parte e pulo noturno', () => {
    const f = rendererFalso();
    ligarSombraSoDaTela(f.r, { leitorDoMapa: () => false });
    const m = mundo();
    quadro(f, m);
    quadro(f, m);
    expect(quadro(f, m).ultimo).toBe('remendo');
    // C11: com o acelerador, o caminho de antes todo quadro.
    let acelerado = true;
    definirSombraSempreRefeita(() => acelerado);
    expect(quadro(f, m).ultimo).toBe('inteiro');
    acelerado = false;
    expect(quadro(f, m)).toMatchObject({ ultimo: 'redesenho', motivo: 'inteiro' });
    // Chave desligada: o caminho de antes; religada, redesenha.
    OTIM.cacheSombra = false;
    const q = quadro(f, m);
    expect(q.ultimo).toBe('inteiro');
    expect(q.passes[0].desenhados).toContain(m.lobo.children[0]);
    OTIM.cacheSombra = true;
    expect(quadro(f, m).ultimo).toBe('redesenho');
    expect(quadro(f, m).ultimo).toBe('remendo');
    // Desenhar num mapa à parte (o de outra faixa de zoom) não estraga o guardado: ele continua valendo.
    const mapa = m.sol.shadow.map;
    const outro = new THREE.WebGLRenderTarget(1024, 1024);
    outro.depthTexture = new THREE.DepthTexture(1024, 1024, THREE.UnsignedIntType);
    m.sol.shadow.map = outro;
    OTIM.cacheSombra = false;
    expect(quadro(f, m).ultimo).toBe('inteiro');
    OTIM.cacheSombra = true;
    m.sol.shadow.map = mapa;
    expect(quadro(f, m).ultimo).toBe('remendo');
    // C12: o pulo noturno deixa o mapa velho; a volta da luz redesenha.
    m.sol.intensity = 0;
    expect(quadro(f, m).passes).toHaveLength(0);
    m.sol.intensity = 1;
    expect(quadro(f, m)).toMatchObject({ ultimo: 'redesenho', motivo: 'noite' });
  });

  it('sol rápido: caminho de antes, com uma sonda a cada SONDA_SOL quadros que mede a altura de novo', () => {
    const f = rendererFalso();
    ligarSombraSoDaTela(f.r, { leitorDoMapa: () => false });
    const m = mundo();
    quadro(f, m);
    quadro(f, m);
    expect(quadro(f, m).ultimo).toBe('remendo');
    const eixo = new THREE.Vector3(0, 0, 1);
    const ultimos: string[] = [];
    for (let i = 1; i <= 2 * SONDA_SOL + 4; i++) {
      m.posicionar(new THREE.Vector3(), m.dir.clone().applyAxisAngle(eixo, i * 0.01));
      ultimos.push(quadro(f, m).ultimo);
    }
    // Só a sonda (redesenho + conferência que redesenha pelo sol) vai ao cache.
    const noCache = ultimos.map((u, i) => (u === 'inteiro' ? -1 : i)).filter((i) => i >= 0);
    expect(noCache).toEqual([SONDA_SOL - 1, SONDA_SOL, 2 * SONDA_SOL, 2 * SONDA_SOL + 1]);
    expect(estadoCacheSombra.ultimoMotivo).toBe('sol');
  });

  it('o redesenho corta pela região do cache (folga), o caminho de antes pela tela', () => {
    const f = rendererFalso();
    ligarSombraSoDaTela(f.r, { leitorDoMapa: () => false });
    const m = mundo();
    // Uma pedra 4,5 u para fora do plano lateral da vista, do lado para onde a
    // sombra se afasta (entre MARGEM e MARGEM + folga).
    const borda = new THREE.Mesh(new THREE.SphereGeometry(0.01), new THREE.MeshLambertMaterial());
    borda.castShadow = true;
    borda.position.set(-(8 + 0.01 + 4.5), 0, 0);
    m.cena.add(borda);
    OTIM.cacheSombra = false;
    quadro(f, m);
    expect(quadro(f, m).passes[0].desenhados).not.toContain(borda);
    OTIM.cacheSombra = true;
    expect(quadro(f, m).passes[0].desenhados).toContain(borda);
  });
});

describe('tesoura do passe de sombra', () => {
  const padrao = { cache: OTIM.cacheSombra, tesoura: OTIM.tesouraSombra, mundo: OTIM.sombraPresaAoMundo };
  beforeEach(() => {
    definirChaoDaSombra(() => ({ caixas: [-30, -30, 30, 30, 0, 0] }));
    definirBlocosDaSombra(null);
    pedidosSombra.tudo = '';
    pedidosSombra.objetos.length = 0;
  });
  afterEach(() => {
    definirChaoDaSombra(null);
    OTIM.cacheSombra = padrao.cache;
    OTIM.tesouraSombra = padrao.tesoura;
    OTIM.sombraPresaAoMundo = padrao.mundo;
    OTIM.sombraD16 = true;
  });

  it('o mapa em 16 bits, sem cor, nasce antes do three (já com tesoura); desligada, o do three volta', () => {
    OTIM.cacheSombra = false;
    OTIM.sombraD16 = true;
    const f = rendererFalso();
    ligarSombraSoDaTela(f.r, { leitorDoMapa: () => true });
    const m = mundo();
    m.sol.shadow.mapSize.set(1024, 768);
    expect(passe(f, m).tesoura).not.toBeNull();
    const mapa = m.sol.shadow.map!;
    expect([mapa.width, mapa.height]).toEqual([1024, 768]);
    expect(mapa.depthTexture!.type).toBe(THREE.UnsignedShortType);
    expect(mapa.depthTexture!.format).toBe(THREE.DepthFormat);
    expect(mapa.depthTexture!.compareFunction).toBe(THREE.LessEqualCompare);
    // A cor sai do framebuffer dele e do par uma vez só, e o alvo da cena volta a ser o ligado.
    const solta = f.gl.framebufferTexture2D, semCor = [f.gl.FRAMEBUFFER, f.gl.COLOR_ATTACHMENT0, f.gl.TEXTURE_2D, null, 0];
    expect(solta.mock.calls).toEqual([semCor, semCor]);
    // E a memória dela é solta.
    expect(f.gl.deleteTexture.mock.calls).toEqual([[mapa.texture], [parDoMapa(f.r, mapa as THREE.WebGLRenderTarget).texture]]);
    expect(f.r.getRenderTarget()).toBe(f.alvoCena);
    passe(f, m);
    expect(m.sol.shadow.map).toBe(mapa);
    expect(solta).toHaveBeenCalledTimes(2);
    // O contexto volta: o three monta outro framebuffer, com a cor, e ela sai dele também.
    (f.r.properties.get(mapa) as { __webglFramebuffer: object }).__webglFramebuffer = { fb: 'novo' };
    passe(f, m);
    expect(solta).toHaveBeenCalledTimes(3);
    OTIM.sombraD16 = false;
    passe(f, m);
    expect(m.sol.shadow.map).not.toBe(mapa);
    expect(m.sol.shadow.map!.depthTexture!.type).toBe(THREE.UnsignedIntType);
  });

  it('tesouraDosPontos: o retângulo em texels dos pontos, com folga e recortado ao mapa', () => {
    const ex = new THREE.Vector3(1, 0, 0), ey = new THREE.Vector3(0, 1, 0);
    const p = new THREE.Matrix4().makeOrthographic(-10, 10, 10, -10, 1, 100).elements;
    const saida: [number, number, number, number] = [0, 0, 0, 0];
    // x de −5 a 5 e y de 0 a 2,5 numa grade de 100 texels por 20 u: 25..75 × 50..62,5 (+1 de folga).
    const r = tesouraDosPontos([-5, 0, 0, 5, 2.5, 0], 2, new THREE.Vector3(), ex, ey, p, 100, 100, 0, 0, 1, saida);
    expect(r).toEqual([24, 49, 52, 15]);
    // Folga em NDC (0,5 = 25 texels) e o recorte na borda do mapa.
    expect(tesouraDosPontos([-12, -12, 0, 0, 0, 0], 2, new THREE.Vector3(), ex, ey, p, 100, 100, 0.5, 0.5, 0, saida)).toEqual([0, 0, 75, 75]);
    expect(tesouraDosPontos([], 0, new THREE.Vector3(), ex, ey, p, 100, 100, 0, 0, 0, saida)).toBeNull();
  });

  function passe(f: ReturnType<typeof rendererFalso>, m: ReturnType<typeof mundo>): Passe {
    m.cena.updateMatrixWorld(true);
    f.r.shadowMap.render([m.sol], m.cena, m.camera);
    return f.passes[f.passes.length - 1];
  }

  it('sem cache: só o retângulo da vista, que cobre todo ponto lido; o clear fica no mapa inteiro', () => {
    OTIM.cacheSombra = false;
    OTIM.tesouraSombra = true;
    // O mapa do three (24 bits) nasce no passe; o de 16 bits nasceria antes (teste abaixo).
    OTIM.sombraD16 = false;
    const f = rendererFalso();
    ligarSombraSoDaTela(f.r, { leitorDoMapa: () => true });
    const m = mundo();
    // 1º quadro: o mapa nasce no passe — inteiro.
    expect(passe(f, m).tesoura).toBeNull();
    const setScissor = (f.r.state as unknown as { setScissorTest: ReturnType<typeof vi.fn> }).setScissorTest;
    setScissor.mockClear();
    const t = passe(f, m).tesoura!;
    expect(t).not.toBeNull();
    expect(estadoCacheSombra.tesoura).toEqual(t);
    // O clear do three desliga a tesoura e a religa para os desenhos.
    expect(setScissor.mock.calls.map((c) => c[0])).toEqual([false, true]);
    const mapa = m.sol.shadow.map!;
    expect(t[2] * t[3]).toBeLessThan(mapa.width * mapa.height);
    expect(mapa.scissorTest).toBe(false);
    // Todo ponto da vista entre o chão (y 0) e o topo da árvore (8) + 3 u cai
    // dentro do retângulo, com a folga do filtro (8 texels).
    const pv = new THREE.Matrix4().multiplyMatrices(m.camera.projectionMatrix, m.camera.matrixWorldInverse);
    const inv = pv.clone().invert();
    const q = new THREE.Vector3();
    let testados = 0;
    for (let i = 0; i <= 10; i++) for (let j = 0; j <= 10; j++) for (let k = 0; k <= 20; k++) {
      q.set(-1 + i / 5, -1 + j / 5, -1 + k / 10).applyMatrix4(inv);
      if (q.y < 0 || q.y > 11) continue;
      testados++;
      q.applyMatrix4(m.sol.shadow.matrix);
      const tx = q.x * mapa.width, ty = q.y * mapa.height;
      expect(tx - 8).toBeGreaterThanOrEqual(t[0]);
      expect(tx + 8).toBeLessThanOrEqual(t[0] + t[2]);
      expect(ty - 8).toBeGreaterThanOrEqual(t[1]);
      expect(ty + 8).toBeLessThanOrEqual(t[1] + t[3]);
    }
    expect(testados).toBeGreaterThan(100);
  });

  it('desligada: o mapa inteiro, como antes', () => {
    OTIM.cacheSombra = false;
    OTIM.tesouraSombra = false;
    const f = rendererFalso();
    ligarSombraSoDaTela(f.r, { leitorDoMapa: () => true });
    const m = mundo();
    passe(f, m);
    expect(passe(f, m).tesoura).toBeNull();
    expect(estadoCacheSombra.tesoura).toBeNull();
  });

  it('com cache: a vista que sai do retângulo do redesenho redesenha', () => {
    OTIM.cacheSombra = true;
    OTIM.tesouraSombra = true;
    OTIM.sombraPresaAoMundo = false;
    const f = rendererFalso();
    ligarSombraSoDaTela(f.r, { leitorDoMapa: () => false });
    const m = mundo();
    passe(f, m);
    passe(f, m);
    expect(estadoCacheSombra.ultimo).toBe('redesenho');
    passe(f, m);
    expect(estadoCacheSombra.ultimo).toBe('remendo');
    // A câmera abre (zoom para fora) sem mexer no foco nem no sol: a vista nova passa do retângulo.
    m.camera.left = -14; m.camera.right = 14; m.camera.top = 28; m.camera.bottom = -28;
    m.camera.updateProjectionMatrix();
    passe(f, m);
    expect(estadoCacheSombra.ultimo).toBe('redesenho');
  });
});

describe('corte pelo retângulo da tesoura', () => {
  const padrao = { cache: OTIM.cacheSombra, tesoura: OTIM.tesouraSombra, corte: OTIM.corteNaTesoura, contorno: OTIM.contornoSombra };
  beforeEach(() => {
    // Só o retângulo: o contorno (DS19), que corta mais, tem a prova dele.
    OTIM.contornoSombra = false;
    definirChaoDaSombra(() => ({ caixas: [-60, -60, 60, 60, 0, 0] }));
    definirBlocosDaSombra(null);
    OTIM.cacheSombra = false;
    OTIM.tesouraSombra = true;
  });
  afterEach(() => {
    definirChaoDaSombra(null);
    OTIM.cacheSombra = padrao.cache;
    OTIM.tesouraSombra = padrao.tesoura;
    OTIM.corteNaTesoura = padrao.corte;
    OTIM.contornoSombra = padrao.contorno;
  });

  it('só sai quem projeta inteiro fora do retângulo; desligada, ninguém', () => {
    const m = mundo();
    const caixas: THREE.Mesh[] = [];
    for (let x = -45; x <= 45; x += 3) for (let z = -45; z <= 45; z += 3) {
      const c = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.5, 0.5), new THREE.MeshLambertMaterial());
      c.castShadow = true;
      c.position.set(x, 0.25, z);
      m.cena.add(c);
      caixas.push(c);
    }
    const desenhadas = (ligado: boolean): { set: Set<THREE.Object3D>; tes: number[] } => {
      OTIM.corteNaTesoura = ligado;
      const f = rendererFalso();
      ligarSombraSoDaTela(f.r, { leitorDoMapa: () => true });
      m.cena.updateMatrixWorld(true);
      f.r.shadowMap.render([m.sol], m.cena, m.camera);
      f.r.shadowMap.render([m.sol], m.cena, m.camera);
      const p = f.passes[f.passes.length - 1];
      return { set: new Set(p.desenhados), tes: p.tesoura! };
    };
    const sem = desenhadas(false);
    expect(ultimoCorteSombra.pelaTesoura).toBe(0);
    const com = desenhadas(true);
    const cortadas = caixas.filter((c) => sem.set.has(c) && !com.set.has(c));
    expect(cortadas.length).toBeGreaterThan(0);
    expect(ultimoCorteSombra.pelaTesoura).toBe(cortadas.length);
    expect(caixas.every((c) => sem.set.has(c) || !com.set.has(c))).toBe(true);
    // Cada cortada: a caixa inteira (8 cantos) cai fora do retângulo, no mapa do passe.
    const mapa = m.sol.shadow.map!;
    const t = com.tes;
    const q = new THREE.Vector3();
    for (const c of cortadas) {
      let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
      for (let i = 0; i < 8; i++) {
        q.set(c.position.x + (i & 1 ? 0.25 : -0.25), c.position.y + (i & 2 ? 0.25 : -0.25), c.position.z + (i & 4 ? 0.25 : -0.25));
        q.applyMatrix4(m.sol.shadow.matrix);
        x0 = Math.min(x0, q.x * mapa.width); x1 = Math.max(x1, q.x * mapa.width);
        y0 = Math.min(y0, q.y * mapa.height); y1 = Math.max(y1, q.y * mapa.height);
      }
      expect(x1 < t[0] || x0 > t[0] + t[2] || y1 < t[1] || y0 > t[1] + t[3]).toBe(true);
    }
  });
});

describe('contorno da vista no mapa guardado', () => {
  const padrao = { cache: OTIM.cacheSombra, mundo: OTIM.sombraPresaAoMundo, contorno: OTIM.contornoSombra };
  beforeEach(() => {
    definirChaoDaSombra(() => ({ caixas: [-30, -30, 30, 30, 0, 0] }));
    definirBlocosDaSombra(null);
    OTIM.cacheSombra = OTIM.sombraPresaAoMundo = OTIM.contornoSombra = true;
    pedidosSombra.tudo = '';
    pedidosSombra.objetos.length = 0;
  });
  afterEach(() => {
    definirChaoDaSombra(null);
    OTIM.cacheSombra = padrao.cache;
    OTIM.sombraPresaAoMundo = padrao.mundo;
    OTIM.contornoSombra = padrao.contorno;
  });

  /** Quadros com o sol girando `giro` rad cada; devolve o que o último redesenho desenhou. */
  const montar = (giro: number, foco = new THREE.Vector3()) => {
    const f = rendererFalso();
    ligarSombraSoDaTela(f.r, { leitorDoMapa: () => false });
    const m = mundo();
    const caixas: THREE.Mesh[] = [];
    for (let x = -28; x <= 28; x += 2) for (let z = -28; z <= 28; z += 2) {
      const c = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.3, 0.3), new THREE.MeshLambertMaterial());
      c.castShadow = true;
      c.position.set(x, 0.15, z);
      m.cena.add(c);
      caixas.push(c);
    }
    const dir = m.dir.clone();
    const quadro = (g = giro): Passe[] => {
      const antes = f.passes.length;
      m.posicionar(foco, dir.applyAxisAngle(new THREE.Vector3(0, 1, 0), g));
      m.cena.updateMatrixWorld(true);
      f.r.shadowMap.render([m.sol], m.cena, m.camera);
      return f.passes.slice(antes);
    };
    let redesenho: Passe | null = null, noVertice: number[] = [], nosEixos: number[][] = [];
    const luzDoRedesenho = new THREE.Vector3();
    for (let i = 0; i < 40; i++) {
      const p = quadro();
      if (estadoCacheSombra.ultimo !== 'redesenho') continue;
      redesenho = p[0];
      luzDoRedesenho.copy(dir).negate();
      noVertice = p[0].contorno;
      const luz = m.sol.shadow.camera.matrixWorldInverse;
      nosEixos = caixas.map((c) => c.position.clone().applyMatrix4(luz).toArray());
    }
    return { f, m, caixas, foco, quadro, redesenho: redesenho!, noVertice, nosEixos, luzDoRedesenho };
  };
  const GIRO = 0.003;

  it('com o sol andando, sai quem não alcança o contorno; com ele parado, vale o retângulo', () => {
    umMapaSo();
    const conta = (giro: number, ligado: boolean): number => {
      OTIM.contornoSombra = ligado;
      const { redesenho, caixas } = montar(giro);
      const set = new Set(redesenho.desenhados);
      return caixas.filter((c) => set.has(c)).length;
    };
    const com = conta(GIRO, true), sem = conta(GIRO, false);
    expect(com).toBeGreaterThan(20);
    expect(com).toBeLessThan(sem * 0.9);
    expect(conta(0, true)).toBe(conta(0, false));
  });

  it('o redesenho com contorno o leva ao vértice da copa; sem ele, o vértice não corta nada', () => {
    umMapaSo();
    const TUDO_DENTRO = [0, 1, 2, 3, 4, 5].flatMap(() => [0, 0, 1]);
    // Fora da origem: com o foco nela, a posição da luz não pesa no uniforme.
    const { m, noVertice, nosEixos, luzDoRedesenho, caixas, redesenho } = montar(GIRO, new THREE.Vector3(5, 0, -4)), foram = new Set(redesenho.desenhados), raio = Math.hypot(0.15, 0.15, 0.15) + FOLGA_ESFERA_TESOURA;
    expect(noVertice).toHaveLength(18);
    // As normais são unitárias no plano da luz.
    const lados = [0, 1, 2, 3, 4, 5].map((i) => noVertice.slice(i * 3, i * 3 + 3)).filter(([x, y]) => x !== 0 || y !== 0);
    expect(lados.length).toBeGreaterThanOrEqual(3);
    for (const [x, y] of lados) expect(Math.hypot(x, y)).toBeCloseTo(1, 5);
    expect(noVertice).not.toEqual(TUDO_DENTRO);
    // Nos eixos da câmera da sombra, o uniforme escolhe as mesmas caixas que o passe escolheu em mundo (menos a rente ao lado, pelo encaixe no texel, e a da borda do mapa, que sai por ela).
    const vista = new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(m.camera.projectionMatrix, m.camera.matrixWorldInverse));
    const deSaida = vista.planes.slice(0, 4).filter((l) => l.normal.dot(luzDoRedesenho) <= 0);
    /** Quanto (u) o ponto passa do lado da vista que a luz atravessa para fora. */
    const passa = (p: THREE.Vector3): number => Math.max(...deSaida.map((l) => -l.distanceToPoint(p)));
    let fora = 0, depoisDaVista = 0;
    caixas.forEach((c, i) => {
      const folga = Math.min(...lados.map(([x, y, d]) => x * nosEixos[i][0] + y * nosEixos[i][1] + d)) + raio;
      if (Math.abs(folga) < 0.05 || Math.abs(nosEixos[i][0]) > 33) return;
      // Depois da vista, no sentido da luz, ela sai mesmo dentro do contorno: com 1 u de folga e a margem do filtro (menos de 1 u aqui).
      const alem = passa(c.position) - raio - 1;
      if (folga > 0 && alem > 0) {
        if (alem < 1) return;
        expect(foram.has(c), `caixa ${i}, depois da vista`).toBe(false);
        depoisDaVista++;
        return;
      }
      expect(foram.has(c), `caixa ${i}`).toBe(folga > 0);
      if (folga < 0) fora++;
    });
    expect(fora).toBeGreaterThan(20);
    expect(depoisDaVista).toBeGreaterThan(20);
    expect(montar(0).noVertice).toEqual(TUDO_DENTRO);
  });

  it('o passe leva a moita só no trecho do contorno e a copa sem a folha caída; a nua não vai', () => {
    const { f, m, quadro } = montar(GIRO), g = new Rng(3), Q = 600;
    const pos = new Float32Array(Q * 12), indice = new Uint16Array(Q * 6);
    for (let q = 0; q < Q; q++) {
      const x = g.next() * 56 - 28, z = g.next() * 56 - 28;
      pos.set([x, 0, z, x + 0.5, 0, z, x + 0.5, 0.5, z, x, 0.5, z], q * 12);
      indice.set([0, 1, 2, 0, 2, 3].map((v) => v + q * 4), q * 6);
    }
    const geoMoita = new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(pos, 3)).setIndex(new THREE.BufferAttribute(indice, 1));
    const moita = new THREE.Mesh(geoMoita, new THREE.MeshLambertMaterial());
    moita.name = 'sombra-moita-beira';
    // Uma copa de cartões soltos (6 vértices, 4 iguais), com o sorteio andando de 0 a 0,7.
    const C = 100, vs = new Float32Array(C * 18), aT3 = new Float32Array(C * 24);
    for (let c = 0; c < C; c++) {
      vs.set([0, 1, 0, 1, 1, 0, 1, 2, 0, 0, 1, 0, 1, 2, 0, 0, 2, 0], c * 18);
      for (let k = 0; k < 6; k++) aT3[(c * 6 + k) * 4 + 3] = (c / C) * 0.7;
    }
    const geoCopa = new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(vs, 3)).setAttribute('aT3', new THREE.BufferAttribute(aT3, 4));
    geoCopa.setAttribute('aCurva', new THREE.InstancedBufferAttribute(new Float32Array(4), 4));
    const queda = { uQuedaT3: { value: 0 }, uRetem: { value: new THREE.Vector2(0, 1) } }, prof = new THREE.MeshDepthMaterial();
    registrarQueda(prof, queda);
    (f.r.properties.get(prof) as unknown as { programs: unknown }).programs =
      new Map([[1, { getAttributes: () => ({ position: 0, aT3: 1, aCurva: 2, instanceMatrix: 3 }) }]]);
    const copa = new THREE.InstancedMesh(geoCopa, new THREE.MeshLambertMaterial(), 1);
    copa.setMatrixAt(0, new THREE.Matrix4());
    copa.customDepthMaterial = prof;
    for (const o of [moita, copa]) {
      o.castShadow = true;
      m.cena.add(o);
    }
    const redesenho = (valor: number): Passe => {
      queda.uQuedaT3.value = valor;
      pedidosSombra.tudo = 'teste';
      const [p] = quadro();
      expect([moita.geometry, copa.geometry, copa.visible]).toEqual([geoMoita, geoCopa, true]);
      return p;
    };
    const cheia = redesenho(0);
    expect(estadoCacheSombra.ultimo).toBe('redesenho');
    expect(cheia.indices.get(copa)).toBe(C * 6);
    expect(cheia.indices.get(moita)).toBeGreaterThan(0);
    expect(cheia.indices.get(moita)).toBeLessThan(Q * 6 * 0.9);
    const meia = redesenho(0.5).indices.get(copa)!;
    expect(meia).toBeGreaterThan(C * 6 * 0.4);
    expect(meia).toBeLessThan(C * 6 * 0.6);
    const nua = redesenho(1);
    expect(nua.desenhados).not.toContain(copa);
    expect(nua.desenhados).toContain(moita);
  });

  it('o redesenho que o sol pede não confere a cena antes; a sonda e o remendo, sim', () => {
    umMapaSo();
    const { m, quadro } = montar(GIRO), conferidas = vi.spyOn(Assinatura.prototype, 'malha');
    const conta = (g?: number): [string, number] => {
      conferidas.mockClear();
      quadro(g);
      return [estadoCacheSombra.ultimo, conferidas.mock.calls.length];
    };
    try {
      // O sol parado: um remendo confere a cena uma vez.
      while (conta(0)[0] !== 'remendo');
      let pelosol = 0, andou = 0;
      const altura = estadoCacheSombra.hSol;
      expect(altura).toBeGreaterThan(0);
      for (let i = 0; i < 100; i++) {
        const [ultimo, n] = conta(5e-4);
        andou += estadoCacheSombra.passoSolPx;
        if (ultimo !== 'redesenho' || estadoCacheSombra.ultimoMotivo !== 'sol') continue;
        // Só a conta da região dele, depois do desenho: a mesma que o remendo seguinte faz.
        pelosol++;
        // E só depois de a sombra passar do atraso (o primeiro já vinha com o de antes).
        if (pelosol > 1) expect(andou).toBeGreaterThan(ATRASO_MAX_PX * 0.98);
        andou = 0;
        expect(n).toBeGreaterThan(20);
        expect(conta(0)).toEqual(['remendo', n]);
      }
      expect(pelosol).toBeGreaterThan(3);
      // Quem era alto saiu: com o sol sempre rápido, a altura só baixa pela sonda.
      for (const o of [...m.cena.children]) {
        if ((o as THREE.Mesh).isMesh && (o as THREE.Mesh).geometry.type === 'BoxGeometry' && o.position.y !== 0.15) o.removeFromParent();
      }
      estadoCacheSombra.hSol = 1000;
      for (let i = 0; i < 2 * SONDA_SOL + 4; i++) quadro(5e-4);
      expect(estadoCacheSombra.hSol).toBeLessThan(altura);
    } finally {
      conferidas.mockRestore();
    }
  });

  it('a vista que sai do contorno redesenha na hora, com o motivo dela', () => {
    const { m, foco, quadro } = montar(GIRO);
    // Quadro de remendo: o contorno do último redesenho segue valendo.
    for (let i = 0; i < 40 && estadoCacheSombra.ultimo !== 'remendo'; i++) quadro();
    expect(estadoCacheSombra.ultimo).toBe('remendo');
    // A vista anda mais que a folga de 1 u.
    foco.x += 3;
    m.camera.position.x += 3;
    m.camera.updateMatrixWorld();
    // Com o sol parado neste quadro, só o contorno pode pedir.
    quadro(0);
    expect([estadoCacheSombra.ultimo, estadoCacheSombra.ultimoMotivo]).toEqual(['redesenho', 'contorno']);
  });

  it('nos dois caminhos, todo ponto lido tem no mapa quem lhe faz sombra; a malha instanciada volta inteira', () => {
    const inversa = new THREE.Matrix4(), mm = new THREE.Matrix4(), q = new THREE.Vector3(), c = new THREE.Vector3(), luz = new THREE.Vector3();
    for (const cache of [true, false]) {
      OTIM.cacheSombra = cache;
      const f = rendererFalso();
      ligarSombraSoDaTela(f.r, { leitorDoMapa: () => true });
      const m = mundo(), LADO = 41, total = LADO * LADO, geo = new THREE.BoxGeometry(0.6, 0.6, 0.6);
      geo.computeBoundingSphere();
      geo.setAttribute('aCurva', new THREE.InstancedBufferAttribute(new Float32Array(total * 4), 4));
      const flora = new THREE.InstancedMesh(geo, new THREE.MeshLambertMaterial(), total);
      flora.customDepthMaterial = new THREE.MeshDepthMaterial();
      flora.castShadow = true;
      const soltas: THREE.Mesh[] = [];
      for (let i = 0; i < total; i++) {
        const x = (i % LADO) * 1.4 - 28, z = Math.floor(i / LADO) * 1.4 - 28;
        flora.setMatrixAt(i, mm.makeTranslation(x, 0.3, z));
        const s = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.6, 0.6), new THREE.MeshLambertMaterial());
        s.castShadow = true;
        s.position.set(x, 0.3, z);
        soltas.push(s);
      }
      m.cena.add(flora, ...soltas);
      const dir = m.dir.clone();
      for (let i = 0; i < 40; i++) {
        const antes = f.passes.length;
        m.posicionar(new THREE.Vector3(), dir.applyAxisAngle(new THREE.Vector3(0, 1, 0), GIRO));
        m.cena.updateMatrixWorld(true);
        f.r.shadowMap.render([m.sol], m.cena, m.camera);
        expect([flora.count, flora.geometry === geo]).toEqual([total, true]);
        if (i < 30 || (cache && estadoCacheSombra.ultimo !== 'redesenho')) continue;
        expect(estadoCacheSombra.ultimo).toBe(cache ? 'redesenho' : 'inteiro');
        const p = f.passes[antes], set = new Set(p.desenhados), x = p.instancias.get(flora)!;
        expect(x.n).toBeGreaterThan(50);
        expect(x.n).toBeLessThan(total * 0.8);
        const matrizes = x.geo.getAttribute('instanceMatrix').array, vao = new Set<string>();
        for (let k = 0; k < x.n; k++) vao.add(`${matrizes[k * 16 + 12].toFixed(2)},${matrizes[k * 16 + 14].toFixed(2)}`);
        // Pontos do chão na tela, e quem fica no raio deles até o sol.
        inversa.multiplyMatrices(m.camera.projectionMatrix, m.camera.matrixWorldInverse);
        luz.copy(dir).normalize();
        let testados = 0;
        for (const s of soltas) for (const [dx, dz] of [[0, 0], [0.2, 0.2], [-0.2, 0.2], [0.2, -0.2], [-0.2, -0.2]]) {
          // O pé, no chão, da sombra deste ponto da caixa.
          c.set(s.position.x + dx, 0.3, s.position.z + dz);
          q.copy(c).addScaledVector(luz, -c.y / luz.y).applyMatrix4(inversa);
          if (Math.abs(q.x) > 1 || Math.abs(q.y) > 1 || Math.abs(q.z) > 1) continue;
          testados++;
          expect(set.has(s)).toBe(true);
          expect(vao.has(`${s.position.x.toFixed(2)},${s.position.z.toFixed(2)}`)).toBe(true);
        }
        expect(testados).toBeGreaterThan(200);
        break;
      }
      expect(f.passes[f.passes.length - 1].instancias.size).toBeLessThanOrEqual(1);
    }
  });

  it('girando a câmera, a vista que sai do contorno leva o retângulo, e não outro contorno que ela deixaria logo', () => {
    umMapaSo();
    const { m, caixas, f, quadro } = montar(GIRO);
    for (let i = 0; i < 40 && estadoCacheSombra.ultimo !== 'remendo'; i++) quadro();
    const conta = (p: Passe): number => { const set = new Set(p.desenhados); return caixas.filter((c) => set.has(c)).length; };
    quadro(0);
    m.camera.position.x += 3;
    m.camera.updateMatrixWorld();
    const comRetangulo = conta(quadro(0)[0]);
    expect(estadoCacheSombra.ultimoMotivo).toBe('contorno');
    // O redesenho seguinte, pelo sol, volta ao contorno: menos malhas.
    for (let i = 0; i < 40; i++) {
      const p = quadro();
      if (estadoCacheSombra.ultimo === 'redesenho') {
        expect(estadoCacheSombra.ultimoMotivo).toBe('sol');
        expect(conta(p[0])).toBeLessThan(comRetangulo);
        return;
      }
    }
    expect(f.passes.length, 'sem redesenho pelo sol').toBe(-1);
  });

  it('com o sol congelado (etapas da GPU), o redesenho pedido segue o do jogo: nem uma malha a mais', () => {
    const { caixas, redesenho, quadro } = montar(GIRO);
    const conta = (p: Passe): number => { const set = new Set(p.desenhados); return caixas.filter((c) => set.has(c)).length; };
    for (let i = 0; i < 20; i++) quadro(0);
    invalidarSombra('teste');
    const p = quadro(0);
    expect(estadoCacheSombra.ultimo).toBe('redesenho');
    expect(Math.abs(conta(p[0]) - conta(redesenho))).toBeLessThan(conta(redesenho) * 0.05);
  });

  it('o sol que para devolve o retângulo: a vista andando cresce por faixas, sem redesenhar', () => {
    umMapaSo();
    const { m, foco, quadro } = montar(GIRO);
    for (let i = 0; i < 20; i++) quadro(0);
    const anda = (): void => {
      foco.x += 1.5;
      m.camera.position.x += 1.5;
      m.camera.updateMatrixWorld();
      quadro(0);
    };
    // O primeiro passo ainda sai do contorno guardado; daí em diante, o retângulo.
    anda();
    const antes = estadoCacheSombra.redesenhos;
    for (let i = 0; i < 4; i++) anda();
    expect(estadoCacheSombra.redesenhos).toBe(antes);
    expect(estadoCacheSombra.faixas).toBeGreaterThan(0);
  });
});

describe('sombra presa ao mundo: regras puras', () => {
  it('faixasNovas cobre o retângulo que junta as duas regiões, sem sobrepor a desenhada nem as faixas entre si', () => {
    const casos: [Ret, Ret][] = [
      [[10, 10, 50, 40], [20, 15, 70, 45]],
      [[10, 10, 50, 40], [0, 0, 30, 20]],
      [[10, 10, 50, 40], [12, 12, 48, 38]],
      [[10, 10, 50, 40], [-5, 20, 60, 30]],
      [[0, 0, 8, 8], [20, 20, 30, 30]],
    ];
    for (const [v, n] of casos) {
      const u: Ret = [0, 0, 0, 0];
      const faixas: number[] = [];
      const soma = faixasNovas(v, n, u, faixas);
      expect(u).toEqual([Math.min(v[0], n[0]), Math.min(v[1], n[1]), Math.max(v[2], n[2]), Math.max(v[3], n[3])]);
      // Célula a célula: cada texel de u está em v ou em exatamente uma faixa.
      let contados = 0;
      for (let x = u[0]; x < u[2]; x++) {
        for (let y = u[1]; y < u[3]; y++) {
          const emV = x >= v[0] && x < v[2] && y >= v[1] && y < v[3] ? 1 : 0;
          let emF = 0;
          for (let i = 0; i < faixas.length; i += 4) {
            if (x >= faixas[i] && x < faixas[i + 2] && y >= faixas[i + 1] && y < faixas[i + 3]) emF++;
          }
          expect(emV + emF).toBe(1);
          contados += emF;
        }
      }
      expect(soma).toBe(contados);
      expect(soma).toBe(area(u) - area(v));
    }
  });

  it('contido, intersecao e retanguloDosPontos (o da tesoura sem o corte no mapa)', () => {
    expect(contido([2, 2, 5, 5], [0, 0, 5, 5])).toBe(true);
    expect(contido([2, 2, 6, 5], [0, 0, 5, 5])).toBe(false);
    const s: Ret = [0, 0, 0, 0];
    expect(intersecao([0, 0, 10, 10], [5, -3, 20, 4], s)).toEqual([5, 0, 10, 4]);
    expect(intersecao([0, 0, 10, 10], [10, 0, 20, 4], s)).toBeNull();
    const pLuz = new THREE.Vector3(1, 50, -2);
    const ex = new THREE.Vector3(1, 0, 0), ey = new THREE.Vector3(0, 0, -1);
    const p = new THREE.OrthographicCamera(-34, 34, 46, -46, 1, 180).projectionMatrix.elements;
    const dentro = [0, 0, 0, 5, 0, 3, -4, 0, -6];
    const fora = [0, 0, 0, 60, 0, 3, -4, 0, -70];
    const t: [number, number, number, number] = [0, 0, 0, 0];
    for (const v of [dentro, fora]) {
      const r = retanguloDosPontos(v, 3, pLuz, ex, ey, p, 1024, 1024, 0.01, 0.01, 9, s)!;
      const c = tesouraDosPontos(v, 3, pLuz, ex, ey, p, 1024, 1024, 0.01, 0.01, 9, t)!;
      const cortado: Ret = [Math.max(0, r[0]), Math.max(0, r[1]), Math.min(1024, r[2]), Math.min(1024, r[3])];
      expect([c[0], c[1], c[0] + c[2], c[1] + c[3]]).toEqual(cortado);
    }
    expect(retanguloDosPontos(fora, 3, pLuz, ex, ey, p, 1024, 1024, 0.01, 0.01, 9, s)![2]).toBeGreaterThan(1024);
  });
});

describe('sombra presa ao mundo no passe', () => {
  const padrao = { cache: OTIM.cacheSombra, tesoura: OTIM.tesouraSombra, mundo: OTIM.sombraPresaAoMundo, corte: OTIM.corteNaTesoura };
  beforeEach(() => {
    OTIM.cacheSombra = true;
    OTIM.tesouraSombra = true;
    OTIM.corteNaTesoura = true;
    OTIM.sombraPresaAoMundo = true;
    definirChaoDaSombra(() => ({ caixas: [-30, -30, 30, 30, 0, 0] }));
    definirBlocosDaSombra(null);
    pedidosSombra.tudo = '';
    pedidosSombra.objetos.length = 0;
  });
  afterEach(() => {
    definirChaoDaSombra(null);
    OTIM.cacheSombra = padrao.cache;
    OTIM.tesouraSombra = padrao.tesoura;
    OTIM.sombraPresaAoMundo = padrao.mundo;
    OTIM.corteNaTesoura = padrao.corte;
  });

  function quadro(f: ReturnType<typeof rendererFalso>, m: ReturnType<typeof mundo>): { ultimo: string; motivo: string; passes: Passe[] } {
    const antes = f.passes.length;
    m.cena.updateMatrixWorld(true);
    f.r.shadowMap.render([m.sol], m.cena, m.camera);
    return { ultimo: estadoCacheSombra.ultimo, motivo: estadoCacheSombra.ultimoMotivo, passes: f.passes.slice(antes) };
  }
  /** Anda o foco (luz, alvo, câmera e lobo juntos) `dx` u em x e `dz` em z. */
  function andar(m: ReturnType<typeof mundo>, dx: number, dz = 0): void {
    const passo = new THREE.Vector3(dx, 0, dz);
    m.posicionar(m.sol.target.position.clone().add(passo));
    m.camera.position.add(passo);
    m.camera.updateMatrixWorld();
    m.lobo.position.add(passo);
  }

  it('o foco andando não derruba o mapa: remenda o lobo e a matriz fica a do redesenho', () => {
    const f = rendererFalso();
    ligarSombraSoDaTela(f.r, { leitorDoMapa: () => false });
    const m = mundo();
    // O mapa de 16 bits nasce antes do three: o 1º quadro já redesenha (preso ao mundo, o foco novo não conta).
    const q = quadro(f, m);
    expect(q.ultimo).toBe('redesenho');
    expect(estadoCacheSombra.mundo).toBe(true);
    const matriz = m.sol.shadow.matrix.clone();
    andar(m, 0.3);
    const r = quadro(f, m);
    expect(r.ultimo).toBe('remendo');
    // Só o lobo vai ao mapa; a matriz dos receptores é a do redesenho (presa ao mundo).
    expect(r.passes).toHaveLength(1);
    expect(r.passes[0].desenhados).toEqual([m.lobo.children[0]]);
    expect(m.sol.shadow.matrix.equals(matriz)).toBe(true);
  });

  it('o chão que não faz sombra fica fora do redesenho, das faixas e da conferência; com o barranco, entra', () => {
    umMapaSo();
    const f = rendererFalso();
    ligarSombraSoDaTela(f.r, { leitorDoMapa: () => false });
    const m = mundo();
    Object.assign(m.camera, { left: -4, right: 4, top: 6, bottom: -6 });
    m.camera.updateProjectionMatrix();
    m.chao.name = 'terreno_gerado';
    const nasce = quadro(f, m);
    expect(nasce.ultimo).toBe('redesenho');
    expect(nasce.passes[0].desenhados).toContain(m.arvore);
    expect(nasce.passes[0].desenhados).not.toContain(m.chao);
    expect(m.chao.castShadow).toBe(true);
    expect(quadro(f, m).ultimo).toBe('remendo');
    // O chunk plano que chega não muda o mapa; o pedido dele não o derruba.
    const outro = new THREE.Mesh(m.chao.geometry.clone(), m.chao.material);
    outro.name = 'terreno_gerado';
    outro.castShadow = true;
    m.cena.add(outro);
    outro.updateMatrixWorld();
    invalidarSombra('chunks', outro);
    expect(quadro(f, m).ultimo).toBe('remendo');
    const faixas = estadoCacheSombra.faixas;
    andar(m, 3);
    const anda = quadro(f, m);
    expect(anda.ultimo).toBe('remendo');
    expect(estadoCacheSombra.faixas).toBeGreaterThan(faixas);
    for (const p of anda.passes) expect(p.desenhados).not.toContain(m.chao);
    // Um buraco fundo na mesma malha, do lado de lá do sol: a parede faz sombra e volta ao mapa.
    const pos = m.chao.geometry.attributes.position as THREE.BufferAttribute;
    pos.setY(0, -500);
    pos.needsUpdate = true;
    m.chao.geometry.computeBoundingSphere();
    m.chao.geometry.computeBoundingBox();
    const cai = quadro(f, m);
    expect(cai).toMatchObject({ ultimo: 'redesenho', motivo: 'cena' });
    expect(cai.passes[0].desenhados).toContain(m.chao);
    expect(cai.passes[0].desenhados).not.toContain(outro);
  });

  it('o sol que cruza o declive do chão com o mapa guardado não o redesenha por isso', () => {
    const f = rendererFalso();
    ligarSombraSoDaTela(f.r, { leitorDoMapa: () => false });
    const m = mundo();
    m.chao.name = 'terreno_gerado';
    // Um plano inclinado cujo limite fica entre as duas posições do sol.
    const limite = (k: number): void => {
      const pos = m.chao.geometry.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < pos.count; i++) pos.setY(i, pos.getX(i) * k);
      pos.needsUpdate = true;
    };
    const d0 = m.dir, d1 = m.dir.clone().applyAxisAngle(new THREE.Vector3(0, 0, 1), -4e-4);
    let a = 0, b = 20;
    for (let i = 0; i < 60; i++) {
      limite((a + b) / 2);
      if (podeFazerSombra(m.chao, d0.clone().negate())) b = (a + b) / 2;
      else a = (a + b) / 2;
    }
    limite(a);
    expect(podeFazerSombra(m.chao, d0.clone().negate())).toBe(false);
    expect(podeFazerSombra(m.chao, d1.clone().negate())).toBe(true);
    definirChaoDaSombra(() => ({ caixas: [-300, -300, 300, 300, 0, 0] }));
    expect(quadro(f, m).ultimo).toBe('redesenho');
    m.posicionar(new THREE.Vector3(), d1);
    expect(quadro(f, m).ultimo).toBe('remendo');
  });

  it.each([[3, 0], [-3, 0], [0, 3], [0, -3]])('andando (%i, %i) u, além da meia folga, só a faixa que entra é desenhada; a região cresce e a conferência segue', (dx, dz) => {
    umMapaSo();
    const f = rendererFalso();
    ligarSombraSoDaTela(f.r, { leitorDoMapa: () => false });
    const m = mundo();
    // Vista pequena: as quatro bordas da região caem dentro do mapa.
    Object.assign(m.camera, { left: -4, right: 4, top: 6, bottom: -6 });
    m.camera.updateProjectionMatrix();
    const nasce = quadro(f, m);
    expect(nasce.ultimo).toBe('redesenho');
    // A região é o que o redesenho desenhou, nem um texel a mais.
    const [x, y, w, h] = nasce.passes[0].tesoura!;
    expect(estadoCacheSombra.regiao).toEqual([x, y, x + w, y + h]);
    expect(Math.min(x, y)).toBeGreaterThan(0);
    expect(Math.max(x + w, y + h)).toBeLessThan(1024);
    quadro(f, m);
    const antes = estadoCacheSombra.regiao!.slice();
    const faixas0 = estadoCacheSombra.faixas;
    andar(m, dx, dz);
    const r = quadro(f, m);
    expect(r.ultimo).toBe('remendo');
    expect(estadoCacheSombra.faixas).toBeGreaterThan(faixas0);
    const depois = estadoCacheSombra.regiao! as Ret;
    // A região cresce (contém a de antes) e cada faixa é pedaço novo dela, fora da de antes.
    expect(contido(antes as Ret, depois)).toBe(true);
    expect(area(depois)).toBeGreaterThan(area(antes as Ret));
    const faixas = r.passes.filter((p) => p.desenhados.includes(m.chao));
    expect(faixas.length).toBe(estadoCacheSombra.faixas - faixas0);
    // A borda da frente anda o quanto a vista andou (a folga em volta dela é a mesma do redesenho); as outras ficam.
    const mt = m.sol.shadow.matrix;
    const andou = new THREE.Vector3(dx, 0, dz).applyMatrix4(mt).sub(new THREE.Vector3().applyMatrix4(mt)).multiplyScalar(1024);
    for (const [i, d] of [andou.x, andou.y, andou.x, andou.y].entries()) {
      const paraFora = i < 2 ? Math.min(0, d) : Math.max(0, d);
      expect(Math.abs(depois[i] - antes[i] - paraFora), `borda ${i}`).toBeLessThanOrEqual(2);
    }
    let novos = 0;
    for (const p of faixas) {
      const t = p.tesoura!;
      const ret: Ret = [t[0], t[1], t[0] + t[2], t[1] + t[3]];
      expect(contido(ret, depois)).toBe(true);
      expect(intersecao(ret, antes as Ret, [0, 0, 0, 0])).toBeNull();
      expect(p.desenhados).not.toContain(m.lobo.children[0]);
      novos += area(ret);
    }
    expect(novos).toBe(area(depois) - area(antes as Ret));
    // O quadro seguinte, parado, só remenda (a assinatura já tem a região nova).
    const s = quadro(f, m);
    expect(s.ultimo).toBe('remendo');
    expect(s.passes).toHaveLength(1);
  });

  it.each([['u', 1], ['u', -1], ['v', 1], ['v', -1]] as const)('andando só no eixo %s do mapa (%i), a vista chega à borda dele e o redesenho vem: nunca lê fora', (eixo, lado) => {
    umMapaSo();
    const f = rendererFalso();
    ligarSombraSoDaTela(f.r, { leitorDoMapa: () => false });
    const m = mundo();
    Object.assign(m.camera, { left: -4, right: 4, top: 6, bottom: -6 });
    m.camera.updateProjectionMatrix();
    // Chão que não acaba antes do mapa.
    m.chao.scale.set(3, 1, 3);
    definirChaoDaSombra(() => ({ caixas: [-90, -90, 90, 90, 0, 0] }));
    quadro(f, m);
    // O passo de 1/4 u no chão que, no mapa guardado, anda num eixo só.
    const e = m.sol.shadow.matrix.elements;
    const passo = eixo === 'u' ? new THREE.Vector2(e[9], -e[1]) : new THREE.Vector2(-e[8], e[0]);
    const det = e[0] * e[9] - e[8] * e[1];
    passo.multiplyScalar((lado * Math.sign(det)) / (4 * passo.length()));
    let fim = quadro(f, m), passos = 0;
    while (fim.ultimo === 'remendo' && passos++ < 300) {
      andar(m, passo.x, passo.y);
      fim = quadro(f, m);
    }
    expect([fim.ultimo, fim.motivo]).toEqual(['redesenho', 'borda']);
  });

  describe('com uma árvore alta a vista não cabe no mapa centrado no foco', () => {
    /** A vista lê ~10 u além da borda do mapa num eixo dele (o do rumo do sol), do lado da câmera, e sobra mapa do outro. */
    const naMata = (eixo: 'u' | 'v' = 'u') => {
      const f = rendererFalso();
      ligarSombraSoDaTela(f.r, { leitorDoMapa: () => false });
      const m = mundo();
      Object.assign(m.camera, { left: -4, right: 4, top: 8, bottom: -8, far: 120 });
      m.camera.updateProjectionMatrix();
      m.camera.position.set(0, 50, 50);
      m.camera.updateMatrixWorld();
      m.arvore.scale.y = 30 / 8;
      m.chao.scale.set(3, 1, 3);
      m.dir.set(eixo === 'u' ? 0.5 : 0, 0.85, eixo === 'u' ? 0 : -0.5).normalize();
      m.posicionar(new THREE.Vector3());
      definirChaoDaSombra(() => ({ caixas: [-90, -90, 90, 90, 0, 0] }));
      return { f, m };
    };
    /** Os pontos da vista de agora, do chão ao topo da árvore, no mapa (0 a 1). */
    const lidos = (m: ReturnType<typeof mundo>) => {
      const olhar = m.camera.getWorldDirection(new THREE.Vector3()), r: THREE.Vector3[] = [];
      for (const x of [-1, 1]) for (const y of [-1, 1]) for (const alto of [0, 30]) {
        const p = new THREE.Vector3(x, y, -1).unproject(m.camera);
        r.push(p.addScaledVector(olhar, (alto - p.y) / olhar.y).applyMatrix4(m.sol.shadow.matrix));
      }
      return r;
    };
    const cabe = (m: ReturnType<typeof mundo>) => {
      for (const p of lidos(m)) for (const v of [p.x, p.y]) {
        expect(v).toBeGreaterThan(0);
        expect(v).toBeLessThan(1);
      }
    };

    it.each([['u', 1], ['u', -1], ['v', 1], ['v', -1]] as const)('faltando mapa em %s, andando 5 u (%i em z): ninguém redesenha pela borda, e tudo o que se lê está no mapa, o lobo também', (eixo, lado) => {
      const { f, m } = naMata(eixo);
      expect(quadro(f, m).ultimo).toBe('redesenho');
      const { passo } = sombraGuardada.estado()!;
      expect(passo[eixo === 'u' ? 0 : 1]).not.toBe(0);
      expect(passo[eixo === 'u' ? 1 : 0]).toBe(0);
      const matriz = m.sol.shadow.matrix.clone();
      for (let i = 0; i < 20; i++) {
        andar(m, 0, 0.25 * lado);
        // A vista fecha um pouco: a caixa de agora pediria outro passo, e o mapa guardado fica no dele.
        m.camera.zoom = 1 + i * 0.02;
        m.camera.updateProjectionMatrix();
        const q = quadro(f, m);
        expect(q.ultimo).toBe('remendo');
        expect(m.sol.shadow.matrix.equals(matriz)).toBe(true);
        cabe(m);
        // O remendo desenha o lobo na câmera do mapa guardado, onde quem lê o procura.
        expect(q.passes.at(-1)!.matriz.elements).toEqual(matriz.elements);
        const lobo = m.lobo.position.clone().applyMatrix4(matriz), [x, y, w, h] = q.passes.at(-1)!.tesoura!;
        expect(lobo.x * 1024 - x).toBeGreaterThan(0);
        expect(x + w - lobo.x * 1024).toBeGreaterThan(0);
        expect(lobo.y * 1024 - y).toBeGreaterThan(0);
        expect(y + h - lobo.y * 1024).toBeGreaterThan(0);
      }
    });

    it('o passe sem mapa guardado anda a caixa do mesmo jeito: a sombra do canto não pisca entre os dois', () => {
      const a = naMata(), b = naMata();
      expect(quadro(a.f, a.m).ultimo).toBe('redesenho');
      OTIM.cacheSombra = false;
      expect(quadro(b.f, b.m).ultimo).toBe('inteiro');
      cabe(b.m);
      expect(b.m.sol.shadow.matrix.elements).toEqual(a.m.sol.shadow.matrix.elements);
    });

    it.each(['u', 'v'] as const)('parada, com a vista maior que o mapa em %s ou do tamanho dele e a caixa encostada na borda dela, não redesenha', (eixo) => {
      let encostou = 0;
      for (let i = 0; i < 60; i++) {
        const { f, m } = naMata(eixo);
        // A tela cada vez mais comprida: do que cabe folgado ao que passa do mapa, ainda só de um lado do foco.
        m.camera.top = 8 + i * (eixo === 'u' ? 0.15 : 0.25);
        m.camera.bottom = -m.camera.top;
        m.camera.updateProjectionMatrix();
        m.posicionar(new THREE.Vector3(0.37 * i, 0, 0.21 * i));
        m.camera.position.add(m.sol.target.position);
        m.camera.updateMatrixWorld();
        quadro(f, m);
        if (sombraGuardada.estado()!.passo[eixo === 'u' ? 0 : 1] !== 0) encostou++;
        expect(quadro(f, m), `vista ${i}`).toMatchObject({ ultimo: 'remendo' });
        // Maior que o mapa, ela anda 1 u e espera o relógio; além de `TOLERANCIA_BORDA_U` ele já não serve.
        if (i < 59) continue;
        andar(m, 0, 1);
        expect(quadro(f, m).ultimo).toBe('remendo');
        andar(m, 0, 2.5);
        expect(quadro(f, m)).toMatchObject({ ultimo: 'redesenho', motivo: 'borda' });
      }
      expect(encostou).toBe(60);
    });

    it('a prova manda no passo do redesenho seguinte, e solta', () => {
      onTestFinished(() => { sombraGuardada.passo = null; });
      const { f, m } = naMata();
      quadro(f, m);
      const { passo } = sombraGuardada.estado()!;
      for (const p of [[7, -9], [0, 0], null] as const) {
        sombraGuardada.passo = p;
        invalidarSombra('conferir');
        expect(quadro(f, m).ultimo).toBe('redesenho');
        expect(sombraGuardada.estado()!.passo).toEqual(p ?? passo);
      }
    });

    it.each(['tesouraSombra', 'sombraPresaAoMundo'] as const)('desligando %s, a caixa volta ao foco', (chave) => {
      onTestFinished(() => { OTIM[chave] = true; });
      const { f, m } = naMata(), foco = (q: ReturnType<typeof quadro>) => new THREE.Vector3().applyMatrix4(q.passes[0].matriz);
      expect(Math.abs(foco(quadro(f, m)).x - 0.5)).toBeGreaterThan(0.1);
      OTIM[chave] = false;
      invalidarSombra('conferir');
      expect(foco(quadro(f, m)).x).toBeCloseTo(0.5, 2);
    });

    it('sem a grade de texels a caixa não anda, e a borda volta a redesenhar', () => {
      onTestFinished(() => { OTIM.encaixeTexel = true; });
      OTIM.encaixeTexel = false;
      const { f, m } = naMata();
      quadro(f, m);
      expect(sombraGuardada.estado()!.passo).toEqual([0, 0]);
      expect(quadro(f, m).ultimo).toBe('remendo');
      const motivos = [1, -1].map((lado) => { andar(m, 0, 3 * lado); return quadro(f, m).motivo; });
      expect(motivos).toContain('borda');
    });
  });

  it('o passe vai em ordem de material de profundidade, cada malha uma vez, com o ramo dentro da raiz', () => {
    const f = rendererFalso();
    ligarSombraSoDaTela(f.r, { leitorDoMapa: () => false });
    const m = mundo();
    const a = new THREE.MeshDepthMaterial(), b = new THREE.MeshDepthMaterial();
    const por = (mat: THREE.Material, x: number): THREE.Mesh => {
      const o = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshLambertMaterial());
      o.customDepthMaterial = mat;
      o.castShadow = true;
      o.position.set(x, 0, 1);
      return o;
    };
    const raiz = por(a, 1), filho = por(b, 0.5), apagado = por(a, 2);
    raiz.add(filho);
    apagado.visible = false;
    const soltos = [por(b, -1), por(a, -2), por(b, 2), por(a, 0)];
    m.cena.add(raiz, apagado, ...soltos);
    m.cena.updateMatrixWorld(true);
    const { desenhados } = quadro(f, m).passes[0];
    expect(new Set(desenhados).size).toBe(desenhados.length);
    expect(desenhados).toEqual(expect.arrayContaining([m.chao, m.arvore, raiz, filho, ...soltos]));
    expect(desenhados).not.toContain(apagado);
    expect(desenhados.indexOf(filho)).toBe(desenhados.indexOf(raiz) + 1);
    const ids = desenhados.filter((o) => o !== filho).map((o) => ((o as THREE.Mesh).customDepthMaterial ?? (o as THREE.Mesh).material as THREE.Material).id);
    expect(ids).toEqual([...ids].sort((x, y) => x - y));
  });

  it('a vista maior que o mapa, parada, não acusa a borda quando só o sol gira', () => {
    const f = rendererFalso();
    ligarSombraSoDaTela(f.r, { leitorDoMapa: () => false });
    const m = mundo();
    Object.assign(m.camera, { left: -60, right: 60, top: 60, bottom: -60 });
    m.camera.updateProjectionMatrix();
    m.chao.scale.set(3, 1, 3);
    definirChaoDaSombra(() => ({ caixas: [-90, -90, 90, 90, 0, 0] }));
    quadro(f, m);
    expect(quadro(f, m).ultimo).toBe('remendo');
    // O sol gira ~0,1°: a luz anda mais de um texel (70 u de distância), a sombra bem menos que um pixel.
    m.posicionar(new THREE.Vector3(), m.dir.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), 0.004));
    expect(quadro(f, m)).toMatchObject({ ultimo: 'remendo' });
  });

  it('a vista que sai do mapa guardado redesenha (borda); desligada, o foco andando redesenha (pose)', () => {
    umMapaSo();
    const f = rendererFalso();
    ligarSombraSoDaTela(f.r, { leitorDoMapa: () => false });
    const m = mundo();
    quadro(f, m);
    quadro(f, m);
    for (let i = 0; i < 4; i++) {
      andar(m, 1.5);
      expect(quadro(f, m).ultimo).toBe('remendo');
    }
    andar(m, 30);
    expect(quadro(f, m)).toMatchObject({ ultimo: 'redesenho', motivo: 'borda' });
    OTIM.sombraPresaAoMundo = false;
    expect(quadro(f, m)).toMatchObject({ ultimo: 'redesenho', motivo: 'parametros' });
    andar(m, 0.3);
    expect(quadro(f, m)).toMatchObject({ ultimo: 'inteiro', motivo: 'pose' });
  });

  it('a região guardada tem as quatro bordas certas: a pedra que encosta nela redesenha, a que passa rente não', () => {
    umMapaSo();
    const f = rendererFalso();
    ligarSombraSoDaTela(f.r, { leitorDoMapa: () => false });
    const m = mundo();
    andar(m, 7); // fora da origem: a posição da luz também entra na conta
    quadro(f, m);
    quadro(f, m);
    const regiao = estadoCacheSombra.regiao!.slice();
    const e = m.sol.shadow.matrix.elements;
    /** O ponto a 3 u do chão que cai no texel (u, v) do mapa guardado, pela matriz que os receptores usam. */
    const doTexel = (u: number, v: number): THREE.Vector3 => {
      const a = u / 1024 - e[12] - e[4] * 3, b = v / 1024 - e[13] - e[5] * 3;
      const det = e[0] * e[9] - e[8] * e[1];
      return new THREE.Vector3((a * e[9] - e[8] * b) / det, 3, (e[0] * b - a * e[1]) / det);
    };
    // A pedra é um cubo de 1 u: esfera de raio √3/2, mais 0,5 u de folga (`FOLGA_ESFERA_TESOURA`). Meia unidade para cada lado da borda.
    const raio = Math.sqrt(3) / 2 + 0.5;
    const px = [1024 / 68, 1024 / 92];
    const meio = [(regiao[0] + regiao[2]) / 2, (regiao[1] + regiao[3]) / 2];
    const por = (lado: number, d: number): string => {
      const t = [...meio];
      t[lado % 2] = regiao[lado] + (lado < 2 ? -1 : 1) * (raio + d) * px[lado % 2];
      m.longe.position.copy(doTexel(t[0], t[1]));
      const q = quadro(f, m);
      return q.ultimo === 'redesenho' ? `redesenho: ${q.motivo}` : q.ultimo;
    };
    for (const lado of [0, 1, 2, 3]) {
      expect([lado, por(lado, 0.5)]).toEqual([lado, 'remendo']);
      expect([lado, por(lado, 0.25)]).toEqual([lado, 'remendo']);
      expect([lado, por(lado, -0.25)]).toEqual([lado, 'redesenho: cena']);
      // Sair também muda o que está desenhado.
      expect([lado, por(lado, 0.5)]).toEqual([lado, 'redesenho: cena']);
    }
    expect(estadoCacheSombra.regiao).toEqual(regiao);
  });

  it('a árvore que mexe dentro da região redesenha; a pedra longe, fora dela, não', () => {
    umMapaSo();
    const f = rendererFalso();
    ligarSombraSoDaTela(f.r, { leitorDoMapa: () => false });
    const m = mundo();
    quadro(f, m);
    quadro(f, m);
    andar(m, 0.2);
    expect(quadro(f, m).ultimo).toBe('remendo');
    m.longe.position.x += 1;
    expect(quadro(f, m).ultimo).toBe('remendo');
    m.arvore.position.x += 0.01;
    expect(quadro(f, m)).toMatchObject({ ultimo: 'redesenho', motivo: 'cena' });
  });
});

describe('a mistura de dois mapas (`sombra_mistura`)', () => {
  const M = MISTURA_DA_SOMBRA;
  beforeEach(() => {
    definirChaoDaSombra(() => ({ caixas: [-30, -30, 30, 30, 0, 0] }));
    definirBlocosDaSombra(null);
    pedidosSombra.tudo = '';
    pedidosSombra.objetos.length = 0;
  });
  afterEach(() => definirChaoDaSombra(null));

  /** O jogo em miniatura: `quadro(giro)` gira o sol (rad), anda 1/60 s e diz o que o passe fez. */
  const montar = (relogioAnda = 1000 / 60) => {
    const f = rendererFalso(), m = mundo(), dir = m.dir.clone(), foco = new THREE.Vector3();
    ligarSombraSoDaTela(f.r, { leitorDoMapa: () => false });
    const quadro = (giro = 0) => {
      relogio += relogioAnda;
      const antes = f.passes.length;
      m.posicionar(foco, dir.applyAxisAngle(new THREE.Vector3(0, 1, 0), giro));
      m.cena.updateMatrixWorld(true);
      const secos = estadoCacheSombra.secos, luz = m.sol.matrixWorld.clone(), alvo = m.sol.target.matrixWorld.clone();
      f.r.shadowMap.render([m.sol], m.cena, m.camera);
      // O mapa pode nascer com a luz de antes; quem lê o sol depois do passe acha a de agora.
      expect([m.sol.matrixWorld.equals(luz), m.sol.target.matrixWorld.equals(alvo)]).toEqual([true, true]);
      const e = estadoCacheSombra;
      return { ultimo: e.ultimo, motivo: e.ultimo === 'redesenho' ? e.ultimoMotivo : '', seco: e.secos > secos, peso: M.uPesoAntes.value[0], mapa: m.sol.shadow.map!, passes: f.passes.slice(antes) };
    };
    return { f, m, foco, dir, quadro };
  };
  /** O sol do jogo com a sombra andando mais de 1 px por quadro (o crepúsculo). */
  const GIRO = 0.004;

  it('o sol andando pede um mapa a cada 8 quadros a 60 por segundo e a cada 4 a 30, um em cada alvo do par', () => {
    for (const [porSegundo, cada] of [[60, 8], [30, 4]]) {
      const { quadro } = montar(1000 / porSegundo);
      for (let i = 0; i < 40; i++) quadro(GIRO);
      const vistos = Array.from({ length: cada * 6 }, () => quadro(GIRO));
      const novos = vistos.map((q, i) => ({ ...q, i })).filter((q) => q.ultimo === 'redesenho');
      expect(novos.length).toBe(6);
      expect(novos.every((q) => q.motivo === 'sol' && !q.seco)).toBe(true);
      novos.slice(1).forEach((q, i) => expect([q.i - novos[i].i, q.mapa === novos[i].mapa]).toEqual([cada, false]));
      expect(new Set(vistos.map((q) => q.mapa)).size).toBe(2);
    }
  });

  it('o peso sai de 1 no mapa que nasce e cai em linha reta até 0: nada salta quando ele chega nem quando o de antes sai', () => {
    const { quadro } = montar();
    for (let i = 0; i < 40; i++) quadro(GIRO);
    let antes = quadro(GIRO);
    for (let i = 0; i < 40; i++) {
      const q = quadro(GIRO);
      if (q.ultimo === 'redesenho') {
        expect(q.peso).toBe(1);
        // O que aparecia por inteiro no quadro anterior é o que pesa agora.
        expect(M.tSombraAntes.value[0]).toBe(antes.mapa.depthTexture);
        expect(antes.peso).toBeLessThan(1000 / 60 / INTERVALO_MISTURA_MS);
      } else expect(antes.peso - q.peso).toBeCloseTo(1000 / 60 / INTERVALO_MISTURA_MS, 5);
      antes = q;
    }
  });

  it('a matriz leva o ponto do mapa novo ao mesmo ponto no de antes', () => {
    const { m, quadro } = montar();
    const matrizes = new Map<THREE.Texture, THREE.Matrix4>();
    for (let i = 0; i < 60; i++) {
      const q = quadro(GIRO);
      matrizes.set(q.mapa.depthTexture!, m.sol.shadow.matrix.clone());
      if (q.peso === 0) continue;
      const p = new THREE.Vector3(3, 1.5, -2), noNovo = p.clone().applyMatrix4(m.sol.shadow.matrix);
      const noAntes = p.clone().applyMatrix4(matrizes.get(M.tSombraAntes.value[0]!)!);
      expect(noNovo.applyMatrix4(M.uSombraAntes.value[0]).distanceTo(noAntes)).toBeLessThan(1e-5);
      // Quem lê a câmera da sombra depois do passe a acha na pose do mapa novo.
      const c = m.sol.shadow.camera;
      for (const v of [c.matrixWorldInverse, c.matrixWorld.clone().invert()]) {
        const noClip = p.clone().applyMatrix4(v).applyMatrix4(c.projectionMatrix).multiplyScalar(0.5).addScalar(0.5);
        expect(noClip.distanceTo(p.clone().applyMatrix4(m.sol.shadow.matrix))).toBeLessThan(1e-5);
      }
    }
  });

  it('o lobo anda nos dois mapas enquanto o de antes pesa, e só no novo depois', () => {
    const { m, quadro } = montar();
    // Longe do eixo e num mapa fino, as duas poses põem o lobo em texels bem diferentes.
    m.sol.shadow.mapSize.set(4096, 4096);
    m.lobo.position.x = 5;
    const poses = new Map<THREE.WebGLRenderTarget, THREE.Matrix4>();
    const andar = (giro: number): ReturnType<typeof quadro> => {
      const q = quadro(giro);
      poses.set(q.mapa as THREE.WebGLRenderTarget, m.sol.shadow.matrix.clone());
      return q;
    };
    for (let i = 0; i < 40; i++) andar(GIRO);
    let comDois = 0, separados = 0;
    for (let i = 0; i < 24; i++) {
      m.lobo.position.x -= 0.05;
      const q = andar(i < 12 ? GIRO : 0), so = q.passes.filter((p) => p.desenhados.length === 1 && p.desenhados[0] === m.lobo.children[0]);
      expect(so.length).toBe(q.peso > 0 ? 2 : 1);
      expect(new Set(so.map((p) => p.alvo)).size).toBe(so.length);
      const lugares = so.map((p) => {
        const [x, y, w, h] = p.tesoura!, c = m.lobo.position.clone().applyMatrix4(poses.get(p.alvo)!).multiplyScalar(4096);
        // No mapa em que entrou, na pose dele.
        expect(Math.hypot(x + w / 2 - c.x, y + h / 2 - c.y)).toBeLessThan(1.5);
        return c;
      });
      if (q.peso === 0) continue;
      comDois++;
      if (lugares[0].distanceTo(lugares[1]) > 4) separados++;
    }
    expect(comDois).toBeGreaterThan(8);
    expect(separados).toBeGreaterThan(4);
  });

  it('a árvore que tomba anda no mapa todo quadro, sem derrubar a mistura nem pedir mapa: a reserva cresce e o pedaço fora do mapa se corta', () => {
    const { f, m, quadro } = montar(), copa = new THREE.InstancedMesh(new THREE.BoxGeometry(4, 12, 4).translate(0, 6, 0), new THREE.MeshLambertMaterial(), 1);
    m.sol.shadow.mapSize.set(4096, 4096);
    copa.castShadow = true;
    copa.userData.sombraDinamica = true;
    copa.frustumCulled = false;
    const por = (x: number, giro: number, e = 1): void => {
      copa.setMatrixAt(0, new THREE.Matrix4().makeRotationZ(giro).scale(new THREE.Vector3(e, e, e)).setPosition(x, 0, 0));
      copa.computeBoundingBox();
    };
    por(3, 0);
    for (let i = 0; i < 40; i++) quadro(GIRO);
    // No quadro em que ela sai de pé o mapa se refaz na hora, com a luz em que a sombra aparecia.
    m.cena.add(copa);
    /** O que cada reserva guarda, e de onde saiu: volta tudo ao mesmo lugar antes do pedaço seguinte, salvo no mapa que se refez. */
    const guardado = new Map<object, Copia[]>();
    const conferirCopias = (refez: boolean): void => {
      const nestas = new Set<object>();
      for (const c of f.copias) {
        const volta = guardado.get(c.de!)?.findIndex((g) => g.de === c.para && g.gravado === c.lido && g.lido === c.gravado) ?? -1;
        if (volta >= 0) { guardado.get(c.de!)!.splice(volta, 1); continue; }
        expect(guardado.has(c.de!), 'devolveu o que não guardou').toBe(false);
        if (!nestas.has(c.para!)) {
          if (!refez) expect(guardado.get(c.para!) ?? []).toEqual([]);
          guardado.set(c.para!, []);
          nestas.add(c.para!);
        }
        guardado.get(c.para!)!.push(c);
      }
    };
    let pedacos = 0;
    const medir = (x: number, quadros: number, e = 1) => {
      guardado.clear();
      let mapas = 0, maior = 0;
      const reservas = new Set<object | null>();
      por(x, 0, e);
      pedidosSombra.tudo = 'corte';
      f.copias.length = 0;
      expect(quadro(GIRO)).toMatchObject({ motivo: 'corte', seco: true });
      conferirCopias(true);
      expect(m.sol.shadow.camera.getWorldDirection(new THREE.Vector3()).angleTo(m.sol.target.position.clone().sub(m.sol.position))).toBeGreaterThan(GIRO);
      for (let i = 0; i < quadros; i++) {
        por(x, (-i / quadros) * (Math.PI / 2), e);
        f.copias.length = 0;
        const q = quadro(GIRO), dela = q.passes.filter((p) => p.desenhados.includes(copa));
        expect([q.motivo, q.seco, dela.length]).toEqual([q.ultimo === 'redesenho' ? 'sol' : '', false, q.peso > 0 ? 2 : 1]);
        if (q.ultimo === 'redesenho') mapas++;
        conferirCopias(q.ultimo === 'redesenho');
        pedacos = Math.max(0, ...[...guardado.values()].map((g) => g.length));
        // A última cópia do quadro é a que guarda o estático.
        if (i > 9) reservas.add(f.copias.at(-1)!.para);
        for (const p of dela) {
          // O contorno é do último mapa inteiro: na copa que cai ele cortaria o miolo.
          expect(p.contorno).toEqual([0, 1, 2, 3, 4, 5].flatMap(() => [0, 0, 1]));
          expect(p.desenhados).toEqual(expect.arrayContaining([m.lobo.children[0], copa]));
          const [x0, y0, w, h] = p.tesoura!;
          maior = Math.max(maior, w, h);
          expect([x0 >= 0, y0 >= 0, x0 + w <= 4096, y0 + h <= 4096]).toEqual([true, true, true, true]);
          if (p.alvo !== q.mapa) continue;
          // Toda a copa que cai no que o mapa desenhou está no retângulo, e nada dele fica fora dali.
          const g = estadoCacheSombra.regiao!;
          expect([x0 >= g[0], y0 >= g[1], x0 + w <= g[2], y0 + h <= g[3]]).toEqual([true, true, true, true]);
          const v = new THREE.Vector3(), mat = new THREE.Matrix4(), pos = copa.geometry.getAttribute('position');
          copa.getMatrixAt(0, mat);
          for (let k = 0; k < pos.count; k++) {
            v.fromBufferAttribute(pos, k).applyMatrix4(mat).applyMatrix4(m.sol.shadow.matrix).multiplyScalar(4096);
            if (v.x < g[0] || v.x > g[2] || v.y < g[1] || v.y > g[3]) continue;
            expect([v.x >= x0, v.x <= x0 + w, v.y >= y0, v.y <= y0 + h]).toEqual([true, true, true, true]);
          }
        }
      }
      return { mapas, maior, reservas };
    };
    const perto = medir(3, 48);
    // Só os que o sol já pedia: um a cada 8 quadros.
    expect(perto.mapas).toBe(6);
    expect(perto.maior).toBeGreaterThan(600);
    const largo = medir(-6, 48, 2);
    expect(largo.maior).toBeGreaterThan(1024);
    expect([...largo.reservas].filter((r) => !perto.reservas.has(r)).length).toBeGreaterThan(0);
    expect(medir(33, 48).mapas).toBe(6);
    // A reserva nova tem mesmo o lado maior.
    expect(vi.mocked(f.r.initRenderTarget).mock.calls.map(([a]) => a.width)).toContain(RESERVA_MAX);
    // Ela corre para longe da que tomba: cada uma com o seu pedaço, e nenhum mapa a mais.
    m.lobo.position.set(-22, 0.5, 9);
    const longe = medir(20, 48);
    expect(longe.mapas).toBe(6);
    expect(pedacos).toBe(2);
    // Os dois fora do que o mapa desenhou: nada a desenhar, nem no mapa que nasce.
    m.lobo.position.set(-60, 0.5, 0);
    por(70, 0);
    pedidosSombra.tudo = 'corte';
    for (let i = 0; i < 16; i++) {
      f.copias.length = 0;
      // O mapa que nasceu sem eles não recebe o estático velho.
      if (quadro(GIRO).ultimo === 'redesenho') for (const k of guardado.keys()) guardado.set(k, []);
      conferirCopias(false);
    }
    let nasceram = 0;
    for (let i = 0; i < 24; i++) {
      const q = quadro(GIRO);
      if (q.ultimo === 'redesenho') nasceram++;
      expect([q.motivo, q.passes.length]).toEqual(q.ultimo === 'redesenho' ? ['sol', 1] : ['', 0]);
    }
    expect(nasceram).toBe(3);
  });

  it('a conferência da cena, que custa quase um mapa, roda uma vez por intervalo e longe do quadro que desenha', () => {
    const conta = vi.spyOn(Assinatura.prototype, 'terminar');
    const { quadro } = montar();
    const medir = (n: number, giro: number): { mapas: number; fora: number } => {
      let mapas = 0, fora = 0;
      for (let i = 0; i < n; i++) {
        conta.mockClear();
        if (quadro(giro).ultimo === 'redesenho') mapas++;
        else fora += conta.mock.calls.length;
      }
      return { mapas, fora };
    };
    for (let i = 0; i < 40; i++) quadro();
    expect(medir(80, 0)).toEqual({ mapas: 0, fora: 10 });
    for (let i = 0; i < 40; i++) quadro(GIRO);
    // O sol já pede cada mapa: só um intervalo em quatro confere.
    expect(medir(160, GIRO)).toEqual({ mapas: 20, fora: 5 });
  });

  it('o quadro que só remenda não olha quem projeta; o que desenha ou confere, sim', () => {
    const { m, quadro } = montar();
    let leituras = 0;
    // A pedra longe só se lê para saber se ela projeta: o passe nunca a desenha.
    Object.defineProperty(m.longe, 'castShadow', { get: () => { leituras++; return true; }, set: () => {} });
    const conta = vi.spyOn(Assinatura.prototype, 'terminar');
    const medir = (n: number, giro: number): { olhou: number; precisou: number } => {
      const r = { olhou: 0, precisou: 0 };
      for (let i = 0; i < n; i++) {
        leituras = 0;
        conta.mockClear();
        const precisou = quadro(giro).ultimo === 'redesenho' || conta.mock.calls.length > 0;
        expect(leituras > 0).toBe(precisou);
        if (leituras) r.olhou++;
        if (precisou) r.precisou++;
      }
      return r;
    };
    for (let i = 0; i < 40; i++) quadro();
    expect(medir(80, 0)).toEqual({ olhou: 10, precisou: 10 });
    for (let i = 0; i < 40; i++) quadro(GIRO);
    expect(medir(160, GIRO)).toEqual({ olhou: 25, precisou: 25 });
  });

  it('quem entra, sai, some, volta a projetar ou troca de forma ou de chunk chega ao mapa em até 16 quadros, sem ninguém avisar', () => {
    const { m, quadro } = montar();
    const janela = new THREE.Group(), chunk = (): THREE.Group => { const g = new THREE.Group(); janela.add(g); return g; };
    dividirEmRamos(janela);
    m.cena.add(janela);
    const a = chunk(), b = chunk(), pe = new THREE.Mesh(new THREE.BoxGeometry(1, 3, 1).translate(0, 1.5, 0), new THREE.MeshLambertMaterial());
    pe.castShadow = true;
    pe.position.set(-2, 0, 1);
    /** O que o mapa novo desenhou depois de `mudar` a cena, em qualquer altura do intervalo. */
    const depoisDe = (espera: number, mudar: () => void): THREE.Object3D[] => {
      for (let i = 0; i < 40 + espera; i++) quadro();
      mudar();
      for (let n = 1; n <= 16; n++) {
        const q = quadro();
        if (q.ultimo === 'redesenho') return q.passes[0].desenhados;
      }
      throw new Error('a mudança não chegou ao mapa');
    };
    for (let espera = 0; espera < 8; espera++) {
      expect(depoisDe(espera, () => a.add(pe))).toContain(pe);
      expect(depoisDe(espera, () => { a.visible = false; })).not.toContain(pe);
      expect(depoisDe(espera, () => { a.visible = true; })).toContain(pe);
      expect(depoisDe(espera, () => { pe.castShadow = false; })).not.toContain(pe);
      expect(depoisDe(espera, () => { pe.castShadow = true; })).toContain(pe);
      // A cratera refaz o chão no lugar; a troca de janela leva a malha a outro chunk, e o de antes sai.
      expect(depoisDe(espera, () => { m.chao.geometry = m.chao.geometry.clone(); })).toContain(m.chao);
      expect(depoisDe(espera, () => { b.position.x = 1; b.add(pe); janela.remove(a); })).toContain(pe);
      expect(depoisDe(espera, () => b.remove(pe))).not.toContain(pe);
      b.position.x = 0;
      janela.add(a);
    }
  });

  it('o que se mexe entra e sai do remendo no quadro seguinte, também dentro de um grupo', () => {
    const { m, quadro } = montar();
    for (let i = 0; i < 41; i++) quadro();
    const noRemendo = (): THREE.Object3D[] => {
      const q = quadro();
      expect(q.ultimo).toBe('remendo');
      return q.passes.flatMap((p) => p.desenhados);
    };
    const doLobo = m.lobo.children[0], grupo = new THREE.Group(), outro = m.lobo.clone();
    expect(noRemendo()).toEqual([doLobo]);
    outro.position.set(1, 0.5, 1);
    grupo.add(outro);
    m.cena.add(grupo);
    expect(noRemendo()).toEqual([doLobo, outro.children[0]]);
    grupo.visible = false;
    expect(noRemendo()).toEqual([doLobo]);
    grupo.visible = true;
    outro.visible = false;
    expect(noRemendo()).toEqual([doLobo]);
    // Escondido e longe, também não alarga o pedaço que se redesenha; o de volta traz o material da sombra.
    const tesoura = quadro().passes[0].tesoura;
    outro.position.set(4, 0.5, 4);
    quadro();
    expect(quadro().passes[0].tesoura).toEqual(tesoura);
    outro.position.set(1, 0.5, 1);
    const malha = outro.children[0] as THREE.Mesh, vestida = malha.customDepthMaterial;
    expect(vestida).toBeDefined();
    malha.customDepthMaterial = undefined;
    outro.visible = true;
    expect(noRemendo()).toEqual([doLobo, malha]);
    expect(malha.customDepthMaterial).toBe(vestida);
    m.cena.remove(m.lobo);
    expect(noRemendo()).toEqual([outro.children[0]]);
    // Escondido e sozinho, é como não haver nenhum: o mapa guardado serve, sem se refazer inteiro.
    outro.visible = false;
    for (let i = 0; i < 20; i++) expect(quadro().ultimo).toBe('remendo');
  });

  it('andando com o sol parado, o mapa nasce antes de a vista chegar à borda; o de antes só cai se faltar mais que a tolerância', () => {
    // Em 8 quadros a vista anda 1,6 ou 2,7 u; a arrancada de 2,6 u ainda cabe no mapa novo, e só no de antes do passo curto.
    for (const [passo, cai] of [[0.2, false], [0.33, true]] as const) {
      const { m, foco, quadro } = montar();
      definirChaoDaSombra(() => ({ caixas: [-90, -90, 90, 90, 0, 0] }));
      m.chao.scale.set(3, 1, 3);
      const andar = (u: number = passo): ReturnType<typeof quadro> => {
        m.lobo.position.x = foco.x += u;
        m.camera.position.x += u;
        m.camera.updateMatrixWorld();
        return quadro();
      };
      for (let i = 0; i < 30; i++) quadro();
      const vistos = Array.from({ length: 60 }, () => andar()), novos = vistos.filter((q) => q.ultimo === 'redesenho');
      expect(novos.length, String(passo)).toBeGreaterThan(5);
      expect(novos.every((q) => q.motivo === 'contorno' && !q.seco), String(passo)).toBe(true);
      for (let i = 0; i < 20 && andar().peso !== 1; i++);
      const q = andar(2.6);
      expect([q.ultimo, q.peso > 0], String(passo)).toEqual(['remendo', !cai]);
    }
    // Depressa, o mapa que entrou de uma vez não espera o relógio: o seguinte entra misturado.
    const { m, foco, quadro } = montar();
    definirChaoDaSombra(() => ({ caixas: [-90, -90, 90, 90, 0, 0] }));
    m.chao.scale.set(3, 1, 3);
    for (let i = 0; i < 30; i++) quadro();
    let misturados = 0;
    for (let i = 0; i < 60; i++) {
      m.lobo.position.x = foco.x += 0.4;
      m.camera.position.x += 0.4;
      m.camera.updateMatrixWorld();
      const q = quadro();
      if (q.ultimo === 'redesenho' && !q.seco) misturados++;
    }
    expect(misturados).toBeGreaterThan(2);
  });

  it.each([
    ['a noite sem lua', (m: ReturnType<typeof mundo>) => { m.sol.intensity = 0; }],
    ['o relógio acelerado', () => definirSombraSempreRefeita(() => true)],
    ['a chave desligada', () => umMapaSo()],
    ['o erro no passe', (_m: unknown, f: ReturnType<typeof rendererFalso>) => { f.gl.blitFramebuffer.mockImplementation(() => { throw new Error('provocado'); }); }],
  ] as [string, (m: ReturnType<typeof mundo>, f: ReturnType<typeof rendererFalso>) => void][])('%s tira o mapa de antes dos materiais', (_, provocar) => {
    onTestFinished(() => definirSombraSempreRefeita(null));
    const { f, m, quadro } = montar();
    for (let i = 0; i < 40; i++) quadro(GIRO);
    for (let i = 0; i < 10 && quadro(GIRO).peso < 0.5; i++);
    expect(M.uPesoAntes.value[0]).toBeGreaterThan(0.4);
    provocar(m, f);
    try {
      quadro(GIRO);
    } catch (e) {
      expect((e as Error).message).toBe('provocado');
    }
    expect(M.uPesoAntes.value[0]).toBe(0);
  });

  it('com tudo parado nenhum mapa nasce e o de antes não se lê', () => {
    const { quadro } = montar();
    for (let i = 0; i < 30; i++) quadro();
    for (let i = 0; i < 60; i++) expect(quadro()).toMatchObject({ ultimo: 'remendo', peso: 0 });
  });

  it('quem muda na cena espera o relógio e entra misturado, avisado ou não; o que troca o mapa inteiro entra na hora', () => {
    const { m, quadro } = montar();
    for (let i = 0; i < 30; i++) quadro();
    const ateONovo = (): { n: number; q: ReturnType<typeof quadro> } => {
      for (let n = 1; n <= 20; n++) {
        const q = quadro();
        if (q.ultimo === 'redesenho') return { n, q };
      }
      throw new Error('nenhum mapa novo');
    };
    invalidarSombra('chunks', m.arvore);
    let r = ateONovo();
    expect(r.q).toMatchObject({ motivo: 'produtor', seco: false, peso: 1 });
    expect(r.n).toBeLessThanOrEqual(8);
    // Ninguém avisa: a conferência do meio do caminho vê. No pior caso ela acabou de passar.
    for (let i = 0; i < 30; i++) quadro();
    m.arvore.position.x += 0.5;
    r = ateONovo();
    expect(r.q).toMatchObject({ motivo: 'cena', seco: false, peso: 1 });
    expect(r.n).toBeLessThanOrEqual(16);
    expect(r.q.passes[0].desenhados).toContain(m.arvore);
    // A pedra longe não pede nada.
    for (let i = 0; i < 30; i++) quadro();
    invalidarSombra('chunks', m.longe);
    for (let i = 0; i < 20; i++) expect(quadro().ultimo).toBe('remendo');
    invalidarSombra('botao');
    expect(quadro()).toMatchObject({ ultimo: 'redesenho', motivo: 'botao', seco: true, peso: 0 });
  });

  it('o sol que salta (hora pulada, troca de luminar) entra na hora, sem misturar duas luzes', () => {
    const { quadro } = montar();
    for (let i = 0; i < 42; i++) quadro(GIRO);
    expect(quadro(0.2)).toMatchObject({ ultimo: 'redesenho', motivo: 'salto', seco: true, peso: 0 });
  });

  it('a vista que sai do mapa novo o redesenha na hora; girando devagar, só pelo relógio', () => {
    const { m, quadro } = montar();
    const girar = (g: number): void => {
      m.camera.position.applyAxisAngle(new THREE.Vector3(0, 1, 0), g);
      m.camera.lookAt(0, 0, 0);
      m.camera.updateMatrixWorld();
    };
    for (let i = 0; i < 40; i++) quadro(GIRO);
    for (let i = 0; i < 60; i++) {
      girar(0.004);
      expect(quadro(GIRO).seco).toBe(false);
    }
    girar(0.8);
    expect(quadro(GIRO)).toMatchObject({ ultimo: 'redesenho', seco: true, peso: 0 });
  });

  it('a vista que nem cabe no mapa (montanha) segue o relógio: refazê-lo não a faria caber', () => {
    // Maior que o mapa nos lados; e um chão que afunda abaixo do longe da câmera da luz.
    for (const [caso, motivo] of [['lados', 'vista maior'], ['fundo', 'profundidade']]) {
      const { m, quadro } = montar();
      Object.assign(m.camera, { left: -60, right: 60, top: 60, bottom: -60, far: 400 });
      m.camera.updateProjectionMatrix();
      m.chao.scale.set(3, 1, 3);
      if (caso === 'fundo') {
        m.sol.shadow.camera.far = 75;
        m.sol.shadow.camera.updateProjectionMatrix();
      }
      definirChaoDaSombra(() => ({ caixas: [-90, -90, 90, 90, 0, 0] }));
      // De tão longe a sombra tem de andar mais para dar 1 px.
      const giro = 0.007;
      for (let i = 0; i < 40; i++) quadro(giro);
      const vistos = Array.from({ length: 48 }, () => quadro(giro));
      expect(vistos.filter((q) => q.ultimo === 'redesenho').length, motivo).toBe(6);
      expect(vistos.some((q) => q.seco), motivo).toBe(false);
      // Com tudo parado, nenhum.
      for (let i = 0; i < 30; i++) quadro();
      expect(Array.from({ length: 96 }, () => quadro()).filter((q) => q.ultimo === 'redesenho').length, motivo).toBe(0);
      // O que muda na cena continua entrando.
      m.arvore.position.x += 0.5;
      expect(Array.from({ length: 16 }, () => quadro()).filter((q) => q.ultimo === 'redesenho').map((q) => [q.motivo, q.seco]), motivo).toEqual([['cena', false]]);
      // E ela segue conferida pelo contorno: a vista que pula para o lado redesenha na hora.
      m.camera.position.x += 12;
      m.camera.updateMatrixWorld();
      expect(quadro(GIRO), motivo).toMatchObject({ ultimo: 'redesenho', seco: true });
    }
  });

  it('andando onde a vista é maior que o mapa (cachoeira, cume), ele nasce pelo relógio, misturado', () => {
    // Um passo de lobo (6 u/s) e o da corrida (12 u/s), com o sol parado e andando.
    for (const passo of [0.1, 0.2]) for (const giro of [0, 0.007]) {
      const { m, foco, quadro } = montar();
      Object.assign(m.camera, { left: -60, right: 60, top: 60, bottom: -60, far: 400 });
      m.camera.updateProjectionMatrix();
      m.chao.scale.set(9, 1, 9);
      m.sol.shadow.camera.far = 800; // o fundo da vista cabe: quem pede é a borda, não a profundidade
      m.sol.shadow.camera.updateProjectionMatrix();
      definirChaoDaSombra(() => ({ caixas: [-270, -270, 270, 270, 0, 0] }));
      for (let i = 0; i < 40; i++) quadro(giro);
      const vistos = Array.from({ length: 80 }, () => {
        m.lobo.position.x = foco.x += passo;
        m.camera.position.x += passo;
        m.camera.updateMatrixWorld();
        return quadro(giro);
      });
      const novos = vistos.filter((q) => q.ultimo === 'redesenho'), caso = `${passo} ${giro}`;
      expect(novos.length, caso).toBeGreaterThan(3);
      expect(novos.length, caso).toBeLessThanOrEqual(10);
      expect(novos.filter((q) => q.seco), caso).toEqual([]);
    }
  });

  it('o foco que anda menos que o contorno pede também traz um mapa: a borda não fica para trás', () => {
    const { m, foco, quadro } = montar();
    Object.assign(m.camera, { left: -60, right: 60, top: 60, bottom: -60, far: 400 });
    m.camera.updateProjectionMatrix();
    m.chao.scale.set(9, 1, 9);
    m.sol.shadow.camera.far = 800;
    m.sol.shadow.camera.updateProjectionMatrix();
    definirChaoDaSombra(() => ({ caixas: [-270, -270, 270, 270, 0, 0] }));
    const ir = (u: number): void => {
      m.lobo.position.x = foco.x += u;
      m.camera.position.x += u;
      m.camera.updateMatrixWorld();
    };
    for (let i = 0; i < 40; i++) quadro();
    ir(0.8);
    // Um só, no relógio (até 8 quadros), e misturado.
    const vindos = Array.from({ length: 20 }, () => ({ ...quadro() }));
    const mapas = vindos.filter((q) => q.ultimo === 'redesenho');
    expect(mapas).toMatchObject([{ motivo: 'borda', seco: false, peso: 1 }]);
    expect(vindos.indexOf(mapas[0])).toBeLessThan(9);
    // Além da tolerância ele entra na hora, e também com a luz em que a sombra aparecia.
    for (let i = 0; i < 43; i++) quadro(0.007);
    const naTela = (): THREE.Vector3 => { const e = sombraGuardada.estado()!; return e.alvo.sub(e.luz).normalize(); };
    ir(6);
    expect(quadro(0.007)).toMatchObject({ ultimo: 'redesenho', motivo: 'borda', seco: true });
    expect(naTela().angleTo(m.sol.target.position.clone().sub(m.sol.position))).toBeGreaterThan(0.007);
  });

  it('a hora que salta com o mapa já derrubado (o lobo não coube) entra na hora, com o sol de agora', () => {
    const { m, quadro } = montar();
    for (let i = 0; i < 42; i++) quadro(GIRO);
    // O lobo que não cabe na reserva derruba o mapa a cada quadro, e a conferência do salto não chega a rodar.
    m.lobo.scale.setScalar(60);
    expect(quadro(GIRO).ultimo).toBe('redesenho');
    expect(quadro(1).ultimo).toBe('redesenho');
    const alvo = m.sol.shadow.camera.getWorldDirection(new THREE.Vector3());
    expect(alvo.angleTo(m.sol.target.position.clone().sub(m.sol.position))).toBeLessThan(1e-3);
  });

  it('a vista que sai do mapa com o sol andando não faz a sombra saltar: ela segue de onde aparecia e alcança o sol depois', () => {
    // A direção da luz na tela é a dos dois mapas, pesada. Ela segue ~8 passos do sol atrás dele: saltar isso é o defeito.
    for (const porQuadro of [0.02, 0.05, 0.09, 0.3]) {
      const { m, dir, quadro } = montar();
      const deCada = new Map<THREE.Texture, THREE.Vector3>();
      const naTela = (q: ReturnType<typeof quadro>): THREE.Vector3 => {
        const e = sombraGuardada.estado()!;
        deCada.set(q.mapa.depthTexture!, e.alvo.clone().sub(e.luz).normalize());
        const nova = deCada.get(q.mapa.depthTexture!)!.clone();
        return q.peso === 0 ? nova : nova.lerp(deCada.get(M.tSombraAntes.value[0]!)!, q.peso).normalize();
      };
      const girar = (g: number): void => {
        m.camera.position.applyAxisAngle(new THREE.Vector3(0, 1, 0), g);
        m.camera.lookAt(0, 0, 0);
        m.camera.updateMatrixWorld();
      };
      let q = quadro(GIRO), antes = naTela(q), secos = 0, maior = 0, atraso = 0;
      for (let i = 0; i < 40; i++) antes = naTela(quadro(GIRO));
      for (let i = 0; i < 120; i++) {
        girar(porQuadro);
        q = quadro(GIRO);
        if (q.seco) secos++;
        const agora = naTela(q);
        maior = Math.max(maior, agora.angleTo(antes));
        atraso = Math.max(atraso, agora.angleTo(dir.clone().negate()));
        antes = agora;
      }
      const passoDoSol = dir.angleTo(dir.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), GIRO));
      if (porQuadro > 0.02) expect(secos, String(porQuadro)).toBeGreaterThan(2);
      expect(maior / passoDoSol, String(porQuadro)).toBeLessThan(5);
      expect(atraso / passoDoSol, String(porQuadro)).toBeLessThan(18);
    }
  });

  it('o par nasce com o mapa, sem cor, e morre com ele, por qualquer dos dois', () => {
    const { f } = montar();
    for (const qual of [0, 1]) {
      const a = novoMapaDaSombra(64, 32, 'x', false), b = parDoMapa(f.r, a);
      expect([b.width, b.height, parDoMapa(f.r, b) === a, parDoMapa(f.r, a) === b]).toEqual([64, 32, true, true]);
      const mortos: string[] = [];
      a.addEventListener('dispose', () => mortos.push('a'));
      b.addEventListener('dispose', () => mortos.push('b'));
      // A memória está na profundidade; quem solta um solta a dele, e o par vai junto.
      [b, a][qual].depthTexture!.addEventListener('dispose', () => mortos.push('profundidade do outro'));
      expect(f.gl.deleteTexture).toHaveBeenCalledWith(b.texture);
      [a, b][qual].dispose();
      expect([...mortos].sort()).toEqual(['a', 'b', 'profundidade do outro']);
      expect(parDoMapa(f.r, a)).not.toBe(b);
    }
  });

  it('o mapa que morre não fica nos materiais: o giro do aparelho não deixa textura órfã', () => {
    const { m, quadro } = montar();
    for (let i = 0; i < 40; i++) quadro(GIRO);
    for (let i = 0; i < 10 && quadro(GIRO).peso < 0.5; i++);
    const novo = m.sol.shadow.map!, deAntes = M.tSombraAntes.value[0];
    expect(deAntes).not.toBeNull();
    expect(deAntes).not.toBe(novo.depthTexture);
    novo.depthTexture!.dispose();
    novo.dispose();
    m.sol.shadow.map = null;
    expect([M.tSombraAntes.value[0], M.uPesoAntes.value[0]]).toEqual([null, 0]);
    expect(quadro(GIRO)).toMatchObject({ ultimo: 'redesenho', seco: true, peso: 0 });
  });

  it('todo material do three que lê a sombra do sol divide os uniforms do segundo mapa, com o clone dele no meio', () => {
    for (const id of ['basic', 'lambert', 'phong', 'standard', 'toon', 'shadow'] as const) {
      const fonte = THREE.ShaderLib[id].uniforms;
      if (!('directionalShadowMatrix' in fonte)) continue;
      const u = THREE.UniformsUtils.clone(fonte) as typeof M;
      for (const k of Object.keys(M) as (keyof typeof M)[]) expect(u[k].value, `${id} ${k}`).toBe(M[k].value);
    }
    expect('tSombraAntes' in THREE.ShaderLib.lambert.uniforms).toBe(true);
  });

  it('as leituras são as de antes, repartidas: 5 no disco, cada ponto dele uma vez, ou 1', () => {
    expect(LE_OS_DOIS_MAPAS).toBe(true);
    const cinco = THREE.ShaderChunk.shadowmap_pars_fragment;
    // Limite fixo e saída no `break`: com voltas variáveis o D3D não compila.
    const lacos = [...cinco.matchAll(/for \( int j = ([^)]+) \) \{\s*if \( ([^)]+) \) break;\s*shadow \+= texture\( (\w+)/g)].map((x) => x.slice(1, 4));
    expect(lacos).toEqual([['0; j < 5; j ++', 'j >= doAntes', 'tSombraAntes'], ['4; j >= 0; j --', 'j < doAntes', 'shadowMap']]);
    for (const linha of ['int doAntes = int( 5.0 * uPesoAntes[ 0 ] + interleavedGradientNoise(', 'shadow = 0.0;', 'shadow *= 0.2;']) expect(cinco).toContain(linha);
    expect(new Set([0, 1, 2, 3, 4].map((j) => (j * 3) % 5)).size).toBe(5);
    expect(SOMBRA_UMA_AMOSTRA.split('shadow = texture(').length - 1).toBe(2);
    expect(SOMBRA_UMA_AMOSTRA).not.toContain('vogelDiskSample( ( j');
  });
});
