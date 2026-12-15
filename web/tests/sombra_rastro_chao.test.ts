import { afterEach, describe, expect, it } from 'vitest';
import * as THREE from 'three';
import {
  DIR_Y_RASANTE,
  chaoMinimoSobAVista,
  definirChaoDaSombra,
  ligarSombraSoDaTela,
  rastroAteOChao,
  retanguloCoberto,
  sombraPodeAparecer,
  ultimoCorteSombra,
} from '../src/sombra_tela';
import { OTIM } from '../src/otim';

/** L3.1: rastro do corte da sombra só até o chão que a vista enxerga. */

/** Morro contínuo (a malha de altura dos chunks) e a janela de 5×5 chunks de 16 u. */
const altura = (x: number, z: number): number => 4 + 3 * Math.sin(x * 0.11) * Math.cos(z * 0.07) + 0.03 * x;
const CHUNK = 16;

function caixasDaJanela(cx0: number, cz0: number, n = 5, faltando: Array<[number, number]> = []): number[] {
  const caixas: number[] = [];
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < n; j++) {
      if (faltando.some(([a, b]) => a === i && b === j)) continue;
      const x0 = (cx0 + i) * CHUNK, z0 = (cz0 + j) * CHUNK;
      let y0 = Infinity, y1 = -Infinity;
      // A caixa da malha: os vértices da treliça de 1 u (a superfície é a
      // interpolação deles, então fica dentro da faixa).
      for (let a = 0; a <= CHUNK; a++) {
        for (let b = 0; b <= CHUNK; b++) {
          const y = altura(x0 + a, z0 + b);
          y0 = Math.min(y0, y);
          y1 = Math.max(y1, y);
        }
      }
      caixas.push(x0, z0, x0 + CHUNK, z0 + CHUNK, y0, y1);
    }
  }
  return caixas;
}

/** A câmera do jogo (`controls.ts`): ortográfica, 60 u do foco, pitch da pinça. */
function cameraJogo(foco: THREE.Vector3, h: number, yaw: number, aspecto = 390 / 844): THREE.OrthographicCamera {
  const c = new THREE.OrthographicCamera(-h / 2 * aspecto, h / 2 * aspecto, h / 2, -h / 2, 1, 200);
  const t = (25 - h) / (25 - 8);
  const pitch = (-60 + 25 * t) * Math.PI / 180;
  const back = new THREE.Vector3(0, 0, 1).applyEuler(new THREE.Euler(pitch, yaw, 0, 'YXZ'));
  c.position.copy(foco).addScaledVector(back, 60);
  c.lookAt(foco);
  c.updateMatrixWorld();
  c.updateProjectionMatrix();
  return c;
}

function cantosDe(c: THREE.Camera): Float64Array {
  const inv = new THREE.Matrix4().multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse).invert();
  const out = new Float64Array(24);
  const v = new THREE.Vector3();
  for (let k = 0; k < 4; k++) {
    for (const [z, base] of [[-1, 0], [1, 12]] as const) {
      v.set(k & 1 ? 1 : -1, k & 2 ? 1 : -1, z).applyMatrix4(inv);
      out[base + k * 3] = v.x;
      out[base + k * 3 + 1] = v.y;
      out[base + k * 3 + 2] = v.z;
    }
  }
  return out;
}

/** Primeiro ponto do raio de um pixel sobre o morro (marcha fina), ou null se passar ao largo. */
function batida(c: THREE.Camera, nx: number, ny: number, caixas: number[]): THREE.Vector3 | null {
  const inv = new THREE.Matrix4().multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse).invert();
  const a = new THREE.Vector3(nx, ny, -1).applyMatrix4(inv);
  const b = new THREE.Vector3(nx, ny, 1).applyMatrix4(inv);
  const p = new THREE.Vector3();
  const sobreChao = (x: number, z: number): boolean => {
    for (let i = 0; i < caixas.length; i += 6) {
      if (caixas[i] <= x && x <= caixas[i + 2] && caixas[i + 1] <= z && z <= caixas[i + 3]) return true;
    }
    return false;
  };
  const passos = 4000;
  for (let s = 0; s <= passos; s++) {
    p.lerpVectors(a, b, s / passos);
    if (sobreChao(p.x, p.z) && p.y <= altura(p.x, p.z)) return p.clone();
  }
  return null;
}

describe('retângulo coberto pelas caixas do chão', () => {
  const grade = caixasDaJanela(0, 0, 3);
  it('dentro da grade, na borda exata e atravessando divisas: coberto', () => {
    expect(retanguloCoberto(grade, 1, 1, 47, 47)).toBe(true);
    expect(retanguloCoberto(grade, 0, 0, 48, 48)).toBe(true);
    expect(retanguloCoberto(grade, 15, 15, 17, 33)).toBe(true);
    // Degenerado (um segmento ou um ponto) também.
    expect(retanguloCoberto(grade, 16, 5, 16, 40)).toBe(true);
  });
  it('fora da grade ou sobre um chunk que falta: não', () => {
    expect(retanguloCoberto(grade, -0.01, 1, 10, 10)).toBe(false);
    expect(retanguloCoberto(grade, 40, 40, 48.5, 47)).toBe(false);
    const furada = caixasDaJanela(0, 0, 3, [[1, 1]]);
    expect(retanguloCoberto(furada, 2, 2, 46, 46)).toBe(false);
    // Pegando só um canto do buraco.
    expect(retanguloCoberto(furada, 2, 2, 16.5, 16.5)).toBe(false);
    expect(retanguloCoberto(furada, 2, 2, 16, 16)).toBe(true);
  });
  it('bordas repetidas não pulam células (caixas sobrepostas)', () => {
    // Duas caixas com a mesma borda em x = 5 e um buraco em [5, 10] × [6, 10].
    const caixas = [0, 0, 5, 10, 0, 1, 0, 0, 5, 10, 0, 1, 5, 0, 10, 6, 0, 1];
    expect(retanguloCoberto(caixas, 0, 0, 10, 10)).toBe(false);
    expect(retanguloCoberto(caixas, 0, 0, 10, 6)).toBe(true);
  });
});

describe('chão mínimo sob a vista', () => {
  const caixas = caixasDaJanela(0, 0);
  const centro = new THREE.Vector3(40, altura(40, 40), 40);

  it('com a vista sobre a janela, devolve o menor y das caixas que ela toca', () => {
    for (const h of [8, 18.75, 25]) {
      for (const yaw of [0, 0.8, 2.4]) {
        const c = cameraJogo(centro, h, yaw);
        const y = chaoMinimoSobAVista(cantosDe(c), caixas);
        expect(Number.isFinite(y)).toBe(true);
        let yJanela = Infinity;
        for (let i = 4; i < caixas.length; i += 6) yJanela = Math.min(yJanela, caixas[i]);
        expect(y).toBeGreaterThanOrEqual(yJanela);
      }
    }
  });

  it('todo raio da vista bate no chão antes do fundo e nunca abaixo do y devolvido', () => {
    const focos = [centro, new THREE.Vector3(26, 0, 54), new THREE.Vector3(55, 0, 30)];
    for (const f of focos) {
      f.y = altura(f.x, f.z);
      for (const h of [8, 25]) {
        for (const yaw of [0.3, 1.9, 4]) {
          const c = cameraJogo(f, h, yaw);
          const y = chaoMinimoSobAVista(cantosDe(c), caixas);
          if (!Number.isFinite(y)) continue;
          for (let i = 0; i <= 6; i++) {
            for (let j = 0; j <= 6; j++) {
              const p = batida(c, -1 + i / 3, -1 + j / 3, caixas);
              expect(p).not.toBeNull();
              expect(p!.y).toBeGreaterThanOrEqual(y - 0.05);
            }
          }
        }
      }
    }
  });

  it('com a borda da janela (ou um chunk faltando) na vista, NaN: o rastro fica inteiro', () => {
    const borda = new THREE.Vector3(40, altura(40, 6), 6);
    expect(chaoMinimoSobAVista(cantosDe(cameraJogo(borda, 25, 0)), caixas)).toBeNaN();
    const furada = caixasDaJanela(0, 0, 5, [[2, 2]]);
    expect(chaoMinimoSobAVista(cantosDe(cameraJogo(centro, 18.75, 0.5)), furada)).toBeNaN();
    expect(chaoMinimoSobAVista(cantosDe(cameraJogo(centro, 18.75, 0.5)), [])).toBeNaN();
  });

  it('plano de perto abaixo do topo do chão: NaN', () => {
    const c = cameraJogo(centro, 18.75, 0);
    const morro = caixas.slice();
    for (let i = 5; i < morro.length; i += 6) morro[i] = 200;
    expect(chaoMinimoSobAVista(cantosDe(c), morro)).toBeNaN();
  });
});

describe('comprimento do rastro', () => {
  it('para quando a esfera com folga passa abaixo do chão; rasante ou sem chão, inteiro', () => {
    // Topo da esfera a 13 u acima do chão, sol descendo a 0,62.
    expect(rastroAteOChao(10, 5, -0.62, 2, 179)).toBeCloseTo(13 / 0.62, 9);
    expect(rastroAteOChao(10, 5, -0.05, 2, 179)).toBe(179);
    expect(rastroAteOChao(-10, 5, -0.62, 2, 179)).toBe(0);
    expect(rastroAteOChao(10, 5, -0.62, Number.NaN, 179)).toBe(179);
    expect(rastroAteOChao(10, 5, -DIR_Y_RASANTE, 2, 179)).toBe(179);
    expect(rastroAteOChao(10, 5, 0.3, 2, 179)).toBe(179);
  });

  it('o que sai pelo rastro curto não tem sombra dentro da vista acima do chão − folga', () => {
    const caixas = caixasDaJanela(0, 0);
    const foco = new THREE.Vector3(40, altura(40, 40), 40);
    const c = cameraJogo(foco, 25, 0.7);
    const y = chaoMinimoSobAVista(cantosDe(c), caixas);
    expect(Number.isFinite(y)).toBe(true);
    const pv = new THREE.Matrix4().multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse);
    const fr = new THREE.Frustum().setFromProjectionMatrix(pv);
    const dir = new THREE.Vector3(-0.7, -0.62, 0.35).normalize();
    const MARGEM = 3;
    let cortadosAMais = 0;
    // Semente fixa: objetos espalhados pela janela, de 0,3 a 6 u de raio.
    let s = 12345;
    const rnd = (): number => ((s = (s * 1103515245 + 12345) % 2147483648) / 2147483648);
    const q = new THREE.Vector3();
    for (let n = 0; n < 1500; n++) {
      const r = 0.3 + 5.7 * rnd();
      const cx = 80 * rnd(), cz = 80 * rnd();
      const centro = new THREE.Vector3(cx, altura(cx, cz) + 14 * rnd(), cz);
      const longo = sombraPodeAparecer(fr, centro, r + MARGEM, dir, 179);
      const curto = sombraPodeAparecer(fr, centro, r + MARGEM, dir, rastroAteOChao(centro.y, r + MARGEM, dir.y, y, 179));
      if (curto) {
        expect(longo).toBe(true);
        continue;
      }
      if (!longo) continue;
      cortadosAMais++;
      // Nenhum ponto do volume de sombra (esfera varrida) dentro dos 5 planos
      // fica acima de y − folga.
      for (let t = 0; t <= 179; t += 0.5) {
        for (const [ox, oy, oz] of [[0, 0, 0], [1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]]) {
          q.copy(centro).addScaledVector(dir, t).add(new THREE.Vector3(ox, oy, oz).multiplyScalar(r));
          let dentro = true;
          for (let i = 0; i < 5 && dentro; i++) dentro = fr.planes[i].distanceToPoint(q) >= 0;
          if (dentro) expect(q.y).toBeLessThan(y - MARGEM + 1e-9);
        }
      }
    }
    expect(cortadosAMais).toBeGreaterThan(0);
  });
});

describe('envoltório: o passe usa o rastro até o chão', () => {
  afterEach(() => {
    OTIM.rastroAteOChao = true;
    definirChaoDaSombra(null);
  });

  function cenario() {
    const visto: Record<string, boolean> = {};
    const r = {
      shadowMap: {
        enabled: true,
        autoUpdate: true,
        needsUpdate: false,
        render: (_l: THREE.Light[], cena: THREE.Scene) => {
          cena.traverse((o) => {
            if ((o as THREE.Mesh).isMesh) visto[o.name] = o.castShadow;
          });
        },
      },
      state: { buffers: { color: { setMask: () => undefined } } },
      getContext: () => ({ FRAMEBUFFER: 0, invalidateFramebuffer: () => undefined }),
      getRenderTarget: () => null,
      setRenderTarget: () => undefined,
    } as unknown as THREE.WebGLRenderer;
    ligarSombraSoDaTela(r, { leitorDoMapa: () => true });
    const caixas = caixasDaJanela(0, 0);
    const foco = new THREE.Vector3(40, altura(40, 40), 40);
    const cam = cameraJogo(foco, 18.75, 0);
    const sol = new THREE.DirectionalLight(0xffffff, 1);
    sol.castShadow = true;
    sol.shadow.camera.near = 1;
    sol.shadow.camera.far = 180;
    sol.target.position.copy(foco);
    sol.position.copy(foco).addScaledVector(new THREE.Vector3(-34, 58, 26).normalize(), 70);
    sol.updateMatrixWorld();
    sol.target.updateMatrixWorld();
    const cena = new THREE.Scene();
    // Uma esfera pousada no chão de onde só o rastro longo (por baixo do chão)
    // chega ao volume da câmera: procurada na janela pela própria conta.
    const yVista = chaoMinimoSobAVista(cantosDe(cam), caixas);
    const fr = new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
    const dir = new THREE.Vector3().subVectors(sol.target.position, sol.position).normalize();
    const geo = new THREE.SphereGeometry(1, 8, 8);
    geo.computeBoundingSphere();
    const longe = new THREE.Mesh(geo, new THREE.MeshBasicMaterial());
    longe.name = 'longe';
    longe.castShadow = true;
    const p = new THREE.Vector3();
    busca: for (let x = 0; x <= 80; x += 2) {
      for (let z = 0; z <= 80; z += 2) {
        p.set(x, altura(x, z) + 1, z);
        const r = 1 + 3;
        if (sombraPodeAparecer(fr, p, r, dir, 179) && !sombraPodeAparecer(fr, p, r, dir, rastroAteOChao(p.y, r, dir.y, yVista, 179))) {
          longe.position.copy(p);
          break busca;
        }
      }
    }
    expect(longe.position.lengthSq()).toBeGreaterThan(0);
    const perto = new THREE.Mesh(geo, new THREE.MeshBasicMaterial());
    perto.name = 'perto';
    perto.castShadow = true;
    perto.position.copy(foco);
    cena.add(longe, perto);
    cena.updateMatrixWorld(true);
    return { r, visto, cena, cam, sol, caixas, longe };
  }

  it('com o chão, sai do passe o que só o rastro de antes alcançava; a chave volta ao de antes', () => {
    const { r, visto, cena, cam, sol, caixas, longe } = cenario();
    // Conferência: com o rastro inteiro a esfera de longe entra.
    r.shadowMap.render([sol], cena, cam);
    expect(visto).toEqual({ longe: true, perto: true });
    expect(ultimoCorteSombra.yChao).toBeNaN();

    definirChaoDaSombra(() => ({ caixas }));
    r.shadowMap.render([sol], cena, cam);
    expect(visto).toEqual({ longe: false, perto: true });
    expect(Number.isFinite(ultimoCorteSombra.yChao)).toBe(true);
    expect(ultimoCorteSombra.desligados).toBe(1);
    // Depois do passe o castShadow volta.
    expect(longe.castShadow).toBe(true);

    OTIM.rastroAteOChao = false;
    r.shadowMap.render([sol], cena, cam);
    expect(visto).toEqual({ longe: true, perto: true });

    // Sol rasante: rastro inteiro.
    OTIM.rastroAteOChao = true;
    sol.position.copy(sol.target.position).addScaledVector(new THREE.Vector3(-1, 0.01, 0.2).normalize(), 70);
    sol.updateMatrixWorld();
    r.shadowMap.render([sol], cena, cam);
    expect(ultimoCorteSombra.yChao).toBeNaN();
  });
});
