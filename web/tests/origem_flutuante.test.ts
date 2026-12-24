import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { separarTranslacaoDaVista, somarRestoNaProjecao } from '../src/origem_render';
import { ALTURA_CAMERA_MIN, CameraRig } from '../src/controls';
import { DIST_POLO } from '../src/sim/mapa/temperatura';
import { alturaJogoEm } from '../src/sim/mapa/altura_jogo';
import { gerarJanela } from '../src/sim/mapa/janela';
import { alturaEm } from '../src/sim/niveis';
import { LIMITE_COORDENADA } from '../src/sim/mapa/campo';

/**
 * GL1 — escala. A GPU é emulada em float32 (`Math.fround` em cada uniforme,
 * atributo, produto e soma), na ordem do GLSL `mat4 * vec4`: colunas x, y, z
 * e por último w. O "tremor" é quanto o erro de um vértice FIXO na tela muda
 * de um quadro para outro enquanto a câmera anda.
 */

type V4 = [number, number, number, number];
const f = Math.fround;

function matVecGpu(m: ArrayLike<number>, v: V4, fma: boolean): V4 {
  const out: V4 = [0, 0, 0, 0];
  for (let i = 0; i < 4; i++) {
    let acc = f(f(m[i]) * v[0]);
    for (let j = 1; j < 4; j++) {
      const prod = f(m[j * 4 + i]) * v[j];
      acc = fma ? f(acc + prod) : f(acc + f(prod));
    }
    out[i] = acc;
  }
  return out;
}

function matVecExato(m: ArrayLike<number>, v: V4): V4 {
  const out: V4 = [0, 0, 0, 0];
  for (let i = 0; i < 4; i++) out[i] = m[i] * v[0] + m[4 + i] * v[1] + m[8 + i] * v[2] + m[12 + i] * v[3];
  return out;
}

/** Posição na tela (em células: NDC × meia altura) pela GPU emulada. */
function telaGpu(proj: THREE.Matrix4, mv: THREE.Matrix4, p: V4, fma: boolean, meia: number): [number, number] {
  const c = matVecGpu(proj.elements, matVecGpu(mv.elements, p, fma), fma);
  return [(c[0] / c[3]) * meia, (c[1] / c[3]) * meia];
}

function telaExata(proj: THREE.Matrix4, mv: THREE.Matrix4, p: V4, meia: number): [number, number] {
  const c = matVecExato(proj.elements, matVecExato(mv.elements, p));
  return [(c[0] / c[3]) * meia, (c[1] / c[3]) * meia];
}

/**
 * Anda a câmera em passos menores que o float32 perto de `foco` e devolve o
 * maior tremor (células) de vértices fixos do mundo (malha absoluta, como o
 * chão) e de um objeto que segue a câmera (como o lobo).
 */
function medirTremor(foco: THREE.Vector3, partida: boolean, fma: boolean): { mundo: number; lobo: number; deriva: number } {
  const rig = new CameraRig();
  rig.setHeight(ALTURA_CAMERA_MIN);
  rig.setViewport(1080, 2340);
  const meia = ALTURA_CAMERA_MIN / 2;
  // Vértices do mundo: Float32Array, como os buffers do chão.
  const vertices: V4[] = [];
  for (let i = 0; i < 12; i++) {
    const b = new Float32Array([foco.x + (i % 4) * 1.37 - 2, foco.y + (i % 3) * 0.5, foco.z + Math.floor(i / 4) * 1.91 - 2]);
    vertices.push([b[0], b[1], b[2], 1]);
  }
  const lobo = new THREE.Object3D();
  const pontoLobo: V4 = [0.2, 0.3, -0.1, 1];
  const erros: Array<Array<[number, number]>> = vertices.map(() => []);
  const errosLobo: Array<[number, number]> = [];
  for (let q = 0; q < 240; q++) {
    const alvo = foco.clone().add(new THREE.Vector3(q * 0.00137, 0, q * 0.00071));
    rig.focusOn(alvo.x, alvo.y, alvo.z);
    const cam = rig.camera;
    cam.updateMatrixWorld();
    const vista = cam.matrixWorldInverse.clone();
    const proj = cam.projectionMatrix.clone();
    const vistaExata = vista.clone();
    const projExata = proj.clone();
    if (partida) somarRestoNaProjecao(proj, separarTranslacaoDaVista(vista));
    for (let i = 0; i < vertices.length; i++) {
      const g = telaGpu(proj, vista, vertices[i], fma, meia);
      const e = telaExata(projExata, vistaExata, vertices[i], meia);
      erros[i].push([g[0] - e[0], g[1] - e[1]]);
    }
    lobo.position.copy(alvo);
    lobo.updateMatrixWorld();
    // three faz `vista · modelo` em float64 e manda em float32.
    const mvLobo = new THREE.Matrix4().multiplyMatrices(vista, lobo.matrixWorld);
    const mvExato = new THREE.Matrix4().multiplyMatrices(vistaExata, lobo.matrixWorld);
    const g = telaGpu(proj, mvLobo, pontoLobo, fma, meia);
    const e = telaExata(projExata, mvExato, pontoLobo, meia);
    errosLobo.push([g[0] - e[0], g[1] - e[1]]);
  }
  // Em perspectiva o erro também deriva devagar com a distância, e isso não é tremor: conta-se o salto entre quadros.
  const salto = (serie: Array<[number, number]>): number =>
    Math.max(...serie.slice(1).map((s, q) => Math.max(Math.abs(s[0] - serie[q][0]), Math.abs(s[1] - serie[q][1]))));
  const deriva = Math.max(...erros.flatMap((l) => [0, 1].map((k) => Math.max(...l.map((s) => s[k])) - Math.min(...l.map((s) => s[k])))));
  return { mundo: Math.max(...erros.map(salto)), lobo: salto(errosLobo), deriva };
}

describe('GL1 — origem flutuante do desenho', () => {
  it('a partição preserva a matriz: P·V = P′·V′', () => {
    const rig = new CameraRig();
    rig.setViewport(1080, 2340);
    rig.focusOn(100_000.37, 3.5, -99_999.81);
    const cam = rig.camera;
    cam.updateMatrixWorld();
    const antes = new THREE.Matrix4().multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
    const v = cam.matrixWorldInverse.clone();
    const p = cam.projectionMatrix.clone();
    const r = separarTranslacaoDaVista(v);
    somarRestoNaProjecao(p, r);
    // A translação grossa é exata em float32 e o resto é pequeno.
    for (const k of [12, 13, 14]) expect(Math.fround(v.elements[k])).toBe(v.elements[k]);
    for (const x of r) expect(Math.abs(x)).toBeLessThanOrEqual(1 / 128);
    const depois = new THREE.Matrix4().multiplyMatrices(p, v);
    for (let i = 0; i < 16; i++) expect(depois.elements[i]).toBeCloseTo(antes.elements[i], 9);
  });

  for (const fma of [false, true]) {
    it(`a ~100 mil células o mundo não treme com a vista partida (${fma ? 'com' : 'sem'} fma)`, () => {
      const longe = new THREE.Vector3(DIST_POLO + 0.31, 4.2, DIST_POLO - 0.77);
      const sem = medirTremor(longe, false, fma);
      const com = medirTremor(longe, true, fma);
      // Sem a partição: tremor de ~1/100 de célula (1–3 px na pinça mais próxima).
      expect(sem.mundo).toBeGreaterThan(2e-3);
      // Com ela: o erro de cada vértice é estático.
      expect(com.mundo).toBeLessThan(1e-5);
      expect(com.deriva).toBeLessThan(5e-4);
      // O lobo (malha pequena com posição) continua firme.
      expect(com.lobo).toBeLessThan(1e-5);
      // Perto da origem a partição não piora nada.
      const perto = medirTremor(new THREE.Vector3(12.31, 4.2, -7.77), true, fma);
      expect(perto.mundo).toBeLessThan(1e-5);
      expect(perto.lobo).toBeLessThan(1e-5);
    });
  }

  it('a simulação a ~100 mil células: janela, relevo e altura batem como na origem', () => {
    expect(DIST_POLO * 3).toBeLessThan(LIMITE_COORDENADA);
    for (const [ox, oz] of [[0, 0], [0, DIST_POLO], [-DIST_POLO, -DIST_POLO], [99_984, 100_000]] as const) {
      const mapa = gerarJanela(ox, oz);
      expect(mapa.origem).toEqual([ox, oz]);
      const relevo = mapa.relevo!;
      for (let i = 0; i < 40; i++) {
        // Pontos de mundo no miolo da janela, com fração (como o lobo).
        const x = ox + 3 + ((i * 7.31) % 74);
        const z = oz + 3 + ((i * 11.17) % 74);
        const a = alturaEm(relevo, x, z);
        expect(Number.isFinite(a)).toBe(true);
        // A consulta solta (sem campo) e a da janela concordam em float32,
        // longe ou perto: a sim não perde precisão com a distância.
        expect(Math.abs(a - alturaJogoEm(x, z))).toBeLessThan(1e-5);
      }
    }
  });
});
