import { afterEach, describe, expect, it } from 'vitest';
import * as THREE from 'three';
import {
  FOLGA_ANCORA,
  PASSO_ANCORA,
  deslocamentoDoEncaixe,
  encaixarSombraNoTexel,
  passosDaSombra,
  seguirAncora,
  ultimoEncaixe,
} from '../src/sombra_encaixe';
import { OTIM } from '../src/otim';

/** L3.4: câmera da sombra encaixada na grade de texels (P2). */

/** O sol do jogo (`mundo_chunks`): caixa 68 × 92 u, mapa 4096², pose `foco + dir·70`. */
function criarSol(mapa = 4096): THREE.DirectionalLight {
  const sol = new THREE.DirectionalLight(0xffffff, 1);
  sol.castShadow = true;
  sol.shadow.mapSize.set(mapa, mapa);
  const c = sol.shadow.camera;
  c.left = -34; c.right = 34; c.top = 46; c.bottom = -46; c.near = 1; c.far = 180;
  c.updateProjectionMatrix();
  return sol;
}

function posicionar(sol: THREE.DirectionalLight, foco: THREE.Vector3, dir: THREE.Vector3): void {
  sol.target.position.copy(foco);
  sol.position.copy(foco).addScaledVector(dir, 70);
  sol.updateMatrixWorld(true);
  sol.target.updateMatrixWorld(true);
}

/** Coordenada de texel (u, v) de um ponto de mundo no mapa, pelo `shadow.matrix` (o que os receptores usam). */
function texel(sol: THREE.DirectionalLight, p: THREE.Vector3, mapa: number): [number, number] {
  const q = p.clone().applyMatrix4(sol.shadow.matrix);
  return [q.x * mapa, q.y * mapa];
}

const frac = (x: number): number => x - Math.floor(x);
/** Distância circular entre duas frações (0,99 e 0,01 estão a 0,02). */
const difFrac = (a: number, b: number): number => {
  const d = Math.abs(frac(a) - frac(b));
  return Math.min(d, 1 - d);
};

function sorteio(semente: number): () => number {
  let s = semente >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

describe('encaixe da câmera da sombra em texel (L3.4)', () => {
  const antes = OTIM.encaixeTexel;
  afterEach(() => {
    OTIM.encaixeTexel = antes;
  });

  it('âncora: fica enquanto o foco está na folga e pula para o foco arredondado ao sair', () => {
    const a = [Number.NaN, Number.NaN, Number.NaN];
    expect(seguirAncora(a, [170.3, 2.2, -76.5])).toBe(true);
    expect(a).toEqual([176, 0, -80]);
    expect(seguirAncora(a, [176 + FOLGA_ANCORA, 2.2 - FOLGA_ANCORA, -80])).toBe(false);
    expect(seguirAncora(a, [176 + FOLGA_ANCORA + 0.01, 2.2, -80])).toBe(true);
    expect(a).toEqual([192, 0, -80]);
    // Ida e volta sobre a divisa da grade (184): não pula de novo.
    for (const x of [183.9, 184.1, 183.9, 184.1]) expect(seguirAncora(a, [x, 0, -80])).toBe(false);
    expect(PASSO_ANCORA / 2).toBeLessThan(FOLGA_ANCORA);
  });

  it('um ponto fixo cai sempre na mesma fração de texel com o foco andando, salvo nos pulos da âncora (e sem o encaixe, não)', () => {
    const r = sorteio(42);
    for (const mapa of [4096, 2048]) {
      const dir = new THREE.Vector3(-34, 58, 26).normalize();
      const P = new THREE.Vector3(170.3, 3.7, -80.9);
      const medir = (ligado: boolean): { pior: number; saltos: number } => {
        OTIM.encaixeTexel = ligado;
        const sol = criarSol(mapa);
        encaixarSombraNoTexel(sol.shadow);
        const foco = new THREE.Vector3(167.5, 2, -76.5);
        let pior = 0;
        let ref: [number, number] | null = null;
        const saltos0 = ultimoEncaixe.saltos;
        let saltos = saltos0;
        // Corrida de 400 quadros a ~0,145 u/quadro em diagonal, com o chão subindo e descendo.
        for (let k = 0; k < 400; k++) {
          foco.x += 0.1 + 0.05 * r();
          foco.z += 0.1 * r();
          foco.y = 2 + Math.sin(k * 0.05);
          posicionar(sol, foco, dir);
          sol.shadow.updateMatrices(sol);
          const t = texel(sol, P, mapa);
          // A âncora pulou: a fase recomeça (um salto de até meio texel).
          if (ultimoEncaixe.saltos !== saltos) {
            saltos = ultimoEncaixe.saltos;
            ref = null;
          }
          if (ref === null) ref = t;
          pior = Math.max(pior, difFrac(t[0], ref[0]), difFrac(t[1], ref[1]));
        }
        return { pior, saltos: saltos - saltos0 };
      };
      const ligado = medir(true);
      expect(ligado.pior).toBeLessThan(1e-6);
      // ~58 u em x e ~20 u em z: um pulo a cada ≥ 4 u andados num eixo.
      expect(ligado.saltos).toBeGreaterThan(0);
      expect(ligado.saltos).toBeLessThanOrEqual(6);
      expect(medir(false).pior).toBeGreaterThan(0.3);
    }
  });

  it('DS42: a caixa que anda leva todo ponto o mesmo número inteiro de texels, na mesma profundidade', () => {
    const r = sorteio(11), mapa = 4096;
    for (let caso = 0; caso < 20; caso++) {
      const dir = new THREE.Vector3(r() - 0.5, 0.4 + r(), r() - 0.5).normalize(), foco = new THREE.Vector3(500 * r(), 5 * r(), -500 * r());
      const sol = criarSol(mapa), k = passosDaSombra(sol.shadow);
      encaixarSombraNoTexel(sol.shadow);
      posicionar(sol, foco, dir);
      const pontos = Array.from({ length: 5 }, () => foco.clone().add(new THREE.Vector3(30 * r() - 15, 10 * r(), 30 * r() - 15)));
      const ler = () => { sol.shadow.updateMatrices(sol); return pontos.map((p) => p.clone().applyMatrix4(sol.shadow.matrix)); };
      const antes = ler();
      k[0] = Math.round(900 * (r() - 0.5));
      k[1] = Math.round(900 * (r() - 0.5));
      ler().forEach((q, i) => {
        // A caixa anda para um lado, o ponto vai para o outro no mapa.
        expect((q.x - antes[i].x) * mapa).toBeCloseTo(-k[0], 5);
        expect((q.y - antes[i].y) * mapa).toBeCloseTo(-k[1], 5);
        expect(q.z).toBeCloseTo(antes[i].z, 9);
      });
    }
  });

  it('com o sol girando a 1x, a fase perto do foco anda devagar (como antes, parado) e não pelo passo do foco', () => {
    // O giro do sol do jogo: uma volta por dia de 386 s, a 64 quadros/s.
    const dTheta = (2 * Math.PI) / 386 / 64;
    const eixo = new THREE.Vector3(0.2, 0.3, 1).normalize();
    const dir0 = new THREE.Vector3(-34, 58, 26).normalize();
    const texelU = 68 / 4096;
    const r = sorteio(9);
    // Pontos visíveis em volta do foco (até 25 u dele), andando com ele.
    const desvios = Array.from({ length: 24 }, () => new THREE.Vector3((r() - 0.5) * 50, r() * 8, (r() - 0.5) * 50).clampLength(0, 25));
    /** O passo de fase de um quadro (texels) dos pontos fixos, maior e médio, fora os quadros de pulo da âncora. */
    const medir = (modo: 'ancora' | 'origem' | 'livre', andar: boolean): { pior: number; media: number } => {
      OTIM.encaixeTexel = modo === 'ancora';
      const sol = criarSol();
      encaixarSombraNoTexel(sol.shadow);
      const foco = new THREE.Vector3(167.5, 2, -76.5);
      const pontos = desvios.map((d) => foco.clone().add(d));
      const desloc = [0, 0, 0];
      let anterior: [number, number][] | null = null;
      let pior = 0;
      let soma = 0;
      let n = 0;
      let saltos = ultimoEncaixe.saltos;
      for (let k = 0; k < 240; k++) {
        if (andar) {
          foco.x += 0.1;
          foco.z += 0.07;
        }
        const dir = dir0.clone().applyAxisAngle(eixo, k * dTheta);
        posicionar(sol, foco, dir);
        if (modo === 'origem') {
          // O encaixe preso à origem do mundo (a versão de antes desta correção).
          const cam = sol.shadow.camera;
          const p = deslocamentoDoEncaixe(sol.position.toArray(), foco.toArray(), cam.up.toArray(), cam.projectionMatrix.elements, 4096, 4096, desloc);
          expect(p).not.toBeNull();
          sol.position.add(new THREE.Vector3(...desloc));
          sol.target.position.add(new THREE.Vector3(...desloc));
          sol.updateMatrixWorld(true);
          sol.target.updateMatrixWorld(true);
        }
        sol.shadow.updateMatrices(sol);
        const agora = pontos.map((P) => texel(sol, P, 4096));
        const pulou = ultimoEncaixe.saltos !== saltos;
        saltos = ultimoEncaixe.saltos;
        if (anterior !== null && !pulou) {
          for (let i = 0; i < agora.length; i++) {
            const du = difFrac(agora[i][0], anterior[i][0]), dv = difFrac(agora[i][1], anterior[i][1]);
            pior = Math.max(pior, du, dv);
            soma += du + dv;
            n += 2;
          }
        }
        anterior = agora;
      }
      return { pior, media: soma / n };
    };
    // Parado: âncora e caminho de antes giram a grade em volta de pontos a
    // poucos u (|p − âncora|·Δθ ≤ ~0,7 texel com a âncora a até 12 u do foco).
    const limite = ((25 + FOLGA_ANCORA * Math.sqrt(3)) * dTheta) / texelU;
    const livreParado = medir('livre', false);
    const ancoraParado = medir('ancora', false);
    expect(livreParado.pior).toBeLessThan(0.5);
    expect(ancoraParado.pior).toBeLessThan(limite);
    expect(ancoraParado.media).toBeLessThan(2 * livreParado.media);
    // Fase aleatória: o passo médio fica perto de 0,25 texel (medido ~0,19).
    // Presa à origem (186 u), a fase anda ~2-3 texels por quadro: aleatória.
    expect(medir('origem', false).media).toBeGreaterThan(0.15);
    // Andando: sem o encaixe o passo do foco embaralha a fase; com a âncora, não.
    expect(medir('livre', true).media).toBeGreaterThan(0.15);
    const ancoraAndando = medir('ancora', true);
    expect(ancoraAndando.pior).toBeLessThan(limite);
    expect(ancoraAndando.media).toBeLessThan(2 * livreParado.media);
  });

  it('com o sol em outras direções, longe e com zoom da câmera da sombra, a fase também fica presa', () => {
    OTIM.encaixeTexel = true;
    const r = sorteio(7);
    for (let caso = 0; caso < 40; caso++) {
      const dir = new THREE.Vector3(r() * 2 - 1, 0.05 + r(), r() * 2 - 1).normalize();
      const sol = criarSol();
      sol.shadow.camera.zoom = caso % 3 === 0 ? 1.37 : 1;
      sol.shadow.camera.updateProjectionMatrix();
      encaixarSombraNoTexel(sol.shadow);
      const base = new THREE.Vector3((r() - 0.5) * 4000, r() * 20, (r() - 0.5) * 4000);
      const P = base.clone().add(new THREE.Vector3(3.1, 1.2, -2.7));
      let ref: [number, number] | null = null;
      let saltos = ultimoEncaixe.saltos;
      for (let k = 0; k < 20; k++) {
        const foco = base.clone().add(new THREE.Vector3(r() * 5, r(), r() * 5));
        posicionar(sol, foco, dir);
        sol.shadow.updateMatrices(sol);
        const t = texel(sol, P, 4096);
        if (ultimoEncaixe.saltos !== saltos) {
          saltos = ultimoEncaixe.saltos;
          ref = null;
        }
        if (ref === null) ref = t;
        expect(difFrac(t[0], ref[0])).toBeLessThan(1e-4);
        expect(difFrac(t[1], ref[1])).toBeLessThan(1e-4);
      }
    }
  });

  it('desloca no máximo meio texel no plano da luz, sem andar ao longo dela, e devolve a pose da luz', () => {
    const r = sorteio(1234);
    const dir = new THREE.Vector3(-34, 58, 26).normalize();
    const encaixado = criarSol();
    const livre = criarSol();
    encaixarSombraNoTexel(encaixado.shadow);
    for (let k = 0; k < 200; k++) {
      const foco = new THREE.Vector3(150 + r() * 40, r() * 6, -90 + r() * 40);
      posicionar(encaixado, foco, dir);
      posicionar(livre, foco, dir);
      const luzAntes = encaixado.matrixWorld.elements.slice();
      const alvoAntes = encaixado.target.matrixWorld.elements.slice();
      OTIM.encaixeTexel = true;
      encaixado.shadow.updateMatrices(encaixado);
      expect(ultimoEncaixe.aplicado).toBe(true);
      expect(encaixado.matrixWorld.elements).toEqual(luzAntes);
      expect(encaixado.target.matrixWorld.elements).toEqual(alvoAntes);
      OTIM.encaixeTexel = false;
      livre.shadow.updateMatrices(livre);
      // A diferença das câmeras, na base da câmera livre (em texels e ao longo da luz).
      const d = encaixado.shadow.camera.position.clone().sub(livre.shadow.camera.position);
      const m = livre.shadow.camera.matrixWorld.elements;
      const ex = d.x * m[0] + d.y * m[1] + d.z * m[2];
      const ey = d.x * m[4] + d.y * m[5] + d.z * m[6];
      const ez = d.x * m[8] + d.y * m[9] + d.z * m[10];
      expect(Math.abs(ex) / (68 / 4096)).toBeLessThanOrEqual(0.5 + 1e-9);
      expect(Math.abs(ey) / (92 / 4096)).toBeLessThanOrEqual(0.5 + 1e-9);
      expect(Math.abs(ez)).toBeLessThan(1e-9);
      // Mesma rotação: a direção da luz na sombra não muda.
      const qa = encaixado.shadow.camera.quaternion, qb = livre.shadow.camera.quaternion;
      expect(Math.abs(qa.dot(qb))).toBeGreaterThan(1 - 1e-12);
      // A mesma fração corrigida que o módulo relata.
      expect(Math.abs(ultimoEncaixe.dx)).toBeLessThanOrEqual(0.5);
    }
  });

  it('desligada, a matriz da sombra é a do three sem encaixe, número a número', () => {
    OTIM.encaixeTexel = false;
    const dir = new THREE.Vector3(-0.4, 0.8, 0.3).normalize();
    const a = criarSol();
    const b = criarSol();
    encaixarSombraNoTexel(a.shadow);
    encaixarSombraNoTexel(a.shadow); // instala uma vez só
    const foco = new THREE.Vector3(167.531, 2.2, -76.48);
    posicionar(a, foco, dir);
    posicionar(b, foco, dir);
    a.shadow.updateMatrices(a);
    b.shadow.updateMatrices(b);
    expect(a.shadow.matrix.elements).toEqual(b.shadow.matrix.elements);
    expect(ultimoEncaixe.aplicado).toBe(false);
  });

  it('sem encaixe para projeção não ortográfica ou vista paralela ao cima', () => {
    const saida = [0, 0, 0];
    const persp = new THREE.PerspectiveCamera(50, 1, 1, 100).projectionMatrix.elements;
    expect(deslocamentoDoEncaixe([0, 10, 0], [1, 0, 0], [0, 1, 0], persp, 4096, 4096, saida)).toBeNull();
    const orto = new THREE.OrthographicCamera(-34, 34, 46, -46, 1, 180).projectionMatrix.elements;
    expect(deslocamentoDoEncaixe([0, 70, 0], [0, 0, 0], [0, 1, 0], orto, 4096, 4096, saida)).toBeNull();
    expect(deslocamentoDoEncaixe([5, 5, 5], [5, 5, 5], [0, 1, 0], orto, 4096, 4096, saida)).toBeNull();
    const f = deslocamentoDoEncaixe([10, 70, 3], [0, 0, 0], [0, 1, 0], orto, 4096, 4096, saida);
    expect(f).not.toBeNull();
  });
});
