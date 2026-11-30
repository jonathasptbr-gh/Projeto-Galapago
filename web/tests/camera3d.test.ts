import { describe, expect, it } from 'vitest';
import { Camera3DSim, distanciaMinimaCameraAuto } from '../src/sim/camera3d';
import cameraJson from '../src/data/camera3d.json';
import type { Vec2 } from '../src/sim/vec';
import { dot3, len3, normalized3, v3 } from '../src/sim/vec3';

const cfg = cameraJson as unknown as never;
const TELA: Vec2 = { x: 720, y: 1280 };
const cam = () => new Camera3DSim(cfg);
const near = (a: number, b: number, eps = 1e-5) => expect(Math.abs(a - b)).toBeLessThan(eps);
const nearV = (a: Vec2, b: Vec2, eps = 1e-4) => {
  near(a.x, b.x, eps);
  near(a.y, b.y, eps);
};

describe('câmera 3D ortográfica', () => {
  it('carrega o JSON e começa na vista alta', () => {
    const c = cam();
    expect(c.vista).toBe('alta');
    near(c.pitch, (-60 * Math.PI) / 180, 1e-9);
    near(c.alturaMundo, 25, 1e-9);
    near(c.distancia(), 60, 1e-9);
    near(c.snap().texel, 25 / 640, 1e-9);
  });

  it('espaços ida e volta', () => {
    const q = { x: 96, y: -40 };
    const p = Camera3DSim.para3d(q, 2);
    near(p.x, 3);
    near(p.y, 2);
    near(p.z, -1.25);
    nearV(Camera3DSim.paraPlano(p), q);
  });

  it('foco no centro da tela em qualquer yaw', () => {
    const c = cam();
    for (const yaw of [0, 37, -120, 179]) {
      c.yaw = (yaw * Math.PI) / 180;
      c.posicionar(v3(5.5, 1, -3.25));
      const q = Camera3DSim.paraPlano(c.foco);
      nearV(c.chaoParaTela(TELA, 1).apply(q), { x: TELA.x / 2, y: TELA.y / 2 }, 1e-3);
      nearV(c.pontoParaTela(c.foco, TELA), { x: TELA.x / 2, y: TELA.y / 2 }, 1e-3);
    }
    const t = c.transformCamera();
    near(len3({ x: t.origin.x - c.foco.x, y: t.origin.y - c.foco.y, z: t.origin.z - c.foco.z }), 60, 1e-4);
    expect(t.origin.y).toBeGreaterThan(c.foco.y);
  });

  it('chão ⇄ tela ida e volta e coerência com a projeção 3D', () => {
    const c = cam();
    c.posicionar(v3(2, 0, 7));
    const pontos: Vec2[] = [
      { x: 0, y: 0 },
      { x: 100, y: -50 },
      { x: -333.3, y: 812 },
      { x: 64, y: 224 },
    ];
    for (const pitch of [-60, -35, -80]) {
      for (const yaw of [0, 45, 90, -150]) {
        c.pitch = (pitch * Math.PI) / 180;
        c.yaw = (yaw * Math.PI) / 180;
        for (const h of [0, 1.5]) {
          const ida = c.chaoParaTela(TELA, h);
          const volta = c.telaParaChao(TELA, h);
          for (const q of pontos) {
            const tela = ida.apply(q);
            nearV(volta.apply(tela), q, 1e-3);
            nearV(c.pontoParaTela(Camera3DSim.para3d(q, h), TELA), tela, 1e-3);
          }
        }
      }
    }
  });

  it('yaw troca os eixos', () => {
    const c = cam();
    const s = TELA.y / c.alturaMundo;
    const seno = Math.abs(Math.sin(c.pitch));
    const t0 = c.chaoParaTela(TELA);
    nearV(t0.vector({ x: 32, y: 0 }), { x: s, y: 0 }, 1e-3);
    nearV(t0.vector({ x: 0, y: 32 }), { x: 0, y: s * seno }, 1e-3);
    c.yaw = Math.PI / 2;
    const t90 = c.chaoParaTela(TELA);
    nearV(t90.vector({ x: 32, y: 0 }), { x: 0, y: s * seno }, 1e-3);
    nearV(t90.vector({ x: 0, y: 32 }), { x: -s, y: 0 }, 1e-3);
  });

  it('encurtamento vertical é o seno do pitch', () => {
    const c = cam();
    for (const pitch of [-60, -35, -20, -89]) {
      for (const yaw of [0, 30, -100]) {
        c.pitch = (pitch * Math.PI) / 180;
        c.yaw = (yaw * Math.PI) / 180;
        const b = c.base();
        const prof = normalized3({ x: -b.z.x, y: 0, z: -b.z.z });
        const dir = normalized3({ x: b.x.x, y: 0, z: b.x.z });
        const t = c.chaoParaTela(TELA);
        const s = TELA.y / c.alturaMundo;
        const dv = t.vector({ x: prof.x * 32, y: prof.z * 32 });
        const dh = t.vector({ x: dir.x * 32, y: dir.z * 32 });
        near(Math.hypot(dv.x, dv.y) / s, Math.abs(Math.sin(c.pitch)), 1e-4);
        expect(dv.y).toBeLessThan(0);
        near(Math.hypot(dh.x, dh.y) / s, 1, 1e-4);
      }
    }
  });

  it('snap reconstrói a câmera suave e ancora o texel', () => {
    const c = cam();
    const focos = [v3(0.123, 0, 4.567), v3(-17.31, 2, 9.99), v3(3.3333, 0.5, -8)];
    for (const yaw of [0, 33, -140]) {
      c.yaw = (yaw * Math.PI) / 180;
      for (const f of focos) {
        c.posicionar(f);
        const sn = c.snap(640);
        near(sn.texel, c.alturaMundo / 640, 1e-9);
        expect(Math.abs(sn.resto.x)).toBeLessThanOrEqual(0.5 + 1e-6);
        expect(Math.abs(sn.resto.y)).toBeLessThanOrEqual(0.5 + 1e-6);
        const b = c.base();
        const t = sn.transform;
        const reconst = {
          x: t.origin.x + b.x.x * (sn.resto.x * sn.texel) - b.y.x * (sn.resto.y * sn.texel),
          y: t.origin.y + b.x.y * (sn.resto.x * sn.texel) - b.y.y * (sn.resto.y * sn.texel),
          z: t.origin.z + b.x.z * (sn.resto.x * sn.texel) - b.y.z * (sn.resto.y * sn.texel),
        };
        const suave = c.transformCamera().origin;
        near(len3({ x: reconst.x - suave.x, y: reconst.y - suave.y, z: reconst.z - suave.z }), 0, 1e-5);
        expect(b.almost(t.basis)).toBe(true);
        const fs = {
          x: t.origin.x - b.z.x * c.distancia(),
          y: t.origin.y - b.z.y * c.distancia(),
          z: t.origin.z - b.z.z * c.distancia(),
        };
        near(dot3(fs, b.x) / sn.texel, sn.celulaTrama.x, 1e-3);
        near(-dot3(fs, b.y) / sn.texel, sn.celulaTrama.y, 1e-3);
      }
    }
  });

  it('seguir converge e independe do fps', () => {
    const c = cam();
    const alvo = v3(10, 0, -4);
    c.posicionar(v3(0, 0, 0));
    for (let i = 0; i < 300; i++) c.seguir(alvo, 1 / 60);
    near(len3({ x: c.foco.x - alvo.x, y: c.foco.y - alvo.y, z: c.foco.z - alvo.z }), 0, 1e-3);
    const um = cam();
    const dois = cam();
    um.seguir(alvo, 0.1);
    dois.seguir(alvo, 0.05);
    dois.seguir(alvo, 0.05);
    near(len3({ x: um.foco.x - dois.foco.x, y: um.foco.y - dois.foco.y, z: um.foco.z - dois.foco.z }), 0, 1e-4);
  });

  it('transição de vista', () => {
    const c = cam();
    const dur = 0.35;
    expect(c.definirVista('intima')).toBe(true);
    expect(c.definirVista('inexistente')).toBe(false);
    expect(c.vista).toBe('intima');
    expect(c.emTransicao()).toBe(true);
    c.avancar(dur * 0.5);
    near(c.pitch, (-60 + 25 * 0.5) * (Math.PI / 180), 1e-4);
    near(c.alturaMundo, 16.5, 1e-4);
    c.avancar(dur * 0.25);
    expect(c.emTransicao()).toBe(true);
    c.avancar(dur * 0.25 + 1e-4);
    expect(c.emTransicao()).toBe(false);
    near(c.pitch, (-35 * Math.PI) / 180, 1e-6);
    near(c.alturaMundo, 8, 1e-6);
    expect(c.alternarVista()).toBe('alta');
    c.avancar(1);
    near(c.pitch, (-60 * Math.PI) / 180, 1e-6);
    near(c.alturaMundo, 25, 1e-6);
  });

  it('zoom contínuo da pinça', () => {
    const c = cam();
    c.definirVista('intima');
    c.avancar(0.1);
    c.definirZoom(0.37);
    near(c.alturaMundo, 25 + (8 - 25) * 0.37, 1e-5);
    near(c.pitch, (-60 + 25 * 0.37) * (Math.PI / 180), 1e-5);
    expect(c.emTransicao()).toBe(false);
    c.avancar(4);
    near(c.alturaMundo, 25 + (8 - 25) * 0.37, 1e-5);
    c.definirZoom(1);
    near(c.alturaMundo, 8, 1e-5);
    near(c.pxPorUnidade(TELA), 160, 1e-5);
    c.definirZoom(-2);
    near(c.alturaMundo, 25, 1e-5);
    c.definirZoom(2);
    near(c.alturaMundo, 8, 1e-5);
  });

  it('giro normaliza sem salto', () => {
    const c = cam();
    c.girarPx(100);
    near(c.yaw, (35 * Math.PI) / 180, 1e-6);
    c.yaw = (178 * Math.PI) / 180;
    const antes = c.base();
    const telaAntes = c.chaoParaTela(TELA).apply({ x: 200, y: 50 });
    c.girar((4 * Math.PI) / 180);
    expect(c.yaw).toBeGreaterThanOrEqual(-Math.PI);
    expect(c.yaw).toBeLessThan(Math.PI);
    near(c.yaw, (-178 * Math.PI) / 180, 1e-5);
    c.girar((-4 * Math.PI) / 180);
    expect(c.base().almost(antes)).toBe(true);
    nearV(c.chaoParaTela(TELA).apply({ x: 200, y: 50 }), telaAntes, 1e-3);
  });
});

describe('distância mínima do giro automático (2026-12-01)', () => {
  it('no zoom máximo gira com um caminho curto', () => {
    near(distanciaMinimaCameraAuto(8), 10, 1e-9);
  });

  it('no zoom afastado mantém os 56 px de sempre', () => {
    near(distanciaMinimaCameraAuto(25), 56, 1e-9);
  });

  it('no meio da faixa é linear (altura 16,5 → 33 px)', () => {
    near(distanciaMinimaCameraAuto(16.5), 33, 1e-9);
    // Um passo a mais na altura anda sempre o mesmo tanto em px.
    const passo = distanciaMinimaCameraAuto(17) - distanciaMinimaCameraAuto(16);
    near(passo, 46 / 17, 1e-9);
  });

  it('grampeia fora da faixa e cai no máximo com altura inválida', () => {
    near(distanciaMinimaCameraAuto(0), 10, 1e-9);
    near(distanciaMinimaCameraAuto(-30), 10, 1e-9);
    near(distanciaMinimaCameraAuto(40), 56, 1e-9);
    near(distanciaMinimaCameraAuto(Number.NaN), 56, 1e-9);
    near(distanciaMinimaCameraAuto(Number.POSITIVE_INFINITY), 56, 1e-9);
  });
});
