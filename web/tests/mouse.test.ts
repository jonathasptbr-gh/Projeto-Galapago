import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ALTURA_CAMERA_MAX, ALTURA_CAMERA_MIN, CameraRig } from '../src/controls';
import { botaoDeGesto, botaoDeGiro, deltaRodaPx, fatorRoda, ligarMouse } from '../src/mouse';
import { direcaoTeclado } from '../src/sim/teclado';

const DEG = Math.PI / 180;

type Campos = Record<string, unknown>;
function evento(tipo: string, campos: Campos): Event {
  return Object.assign(new Event(tipo, { cancelable: true }), campos);
}

describe('mouse: regras', () => {
  it('só dedo e caneta começam gesto; o mouse, nenhum botão', () => {
    expect(botaoDeGesto({ pointerType: 'touch', button: 0 })).toBe(true);
    expect(botaoDeGesto({ pointerType: 'pen', button: 0 })).toBe(true);
    expect(botaoDeGesto({ pointerType: 'mouse', button: 0 })).toBe(false);
    expect(botaoDeGesto({ pointerType: 'mouse', button: 2 })).toBe(false);
    expect(botaoDeGesto({ pointerType: 'mouse', button: 1 })).toBe(false);
    expect(botaoDeGiro({ pointerType: 'mouse', button: 2 })).toBe(true);
    expect(botaoDeGiro({ pointerType: 'touch', button: 2 })).toBe(false);
  });

  it('deltaMode normalizado e teto por evento', () => {
    expect(deltaRodaPx(100, 0)).toBe(100);
    expect(deltaRodaPx(3, 1)).toBe(48); // 3 linhas
    expect(deltaRodaPx(1, 2)).toBe(120); // página → teto
    expect(deltaRodaPx(-500, 0)).toBe(-120);
    expect(deltaRodaPx(Number.NaN, 0)).toBe(0);
  });

  it('roda para frente aproxima, para trás afasta; touchpad soma igual ao mouse', () => {
    expect(fatorRoda(-100, 0)).toBeLessThan(1);
    expect(fatorRoda(100, 0)).toBeGreaterThan(1);
    expect(fatorRoda(0, 0)).toBe(1);
    let touchpad = 1;
    for (let i = 0; i < 25; i++) touchpad *= fatorRoda(4, 0);
    expect(touchpad).toBeCloseTo(fatorRoda(100, 0), 10);
  });
});

describe('mouse: escuta no canvas', () => {
  let canvas: EventTarget & { setPointerCapture: (id: number) => void };
  let rig: CameraRig;
  beforeEach(() => {
    vi.stubGlobal('window', new EventTarget());
    vi.stubGlobal('document', Object.assign(new EventTarget(), { documentElement: new EventTarget() }));
    canvas = Object.assign(new EventTarget(), { setPointerCapture: () => {} });
    rig = new CameraRig();
    ligarMouse(canvas as unknown as HTMLElement, rig, (px) => rig.rotatePixels(px));
  });
  afterEach(() => vi.unstubAllGlobals());

  const mouse = (tipo: string, button: number, buttons: number, clientX: number): Event =>
    evento(tipo, { pointerType: 'mouse', pointerId: 1, button, buttons, clientX, clientY: 0 });

  it('direito segurado + arrastar gira o yaw como a barra (0,35°/px)', () => {
    canvas.dispatchEvent(mouse('pointerdown', 2, 2, 100));
    canvas.dispatchEvent(mouse('pointermove', -1, 2, 160));
    expect(rig.yaw).toBeCloseTo(60 * 0.35 * DEG, 10);
    canvas.dispatchEvent(mouse('pointermove', -1, 2, 140));
    expect(rig.yaw).toBeCloseTo(40 * 0.35 * DEG, 10);
    canvas.dispatchEvent(mouse('pointerup', 2, 0, 140));
    canvas.dispatchEvent(mouse('pointermove', -1, 0, 400));
    expect(rig.yaw).toBeCloseTo(40 * 0.35 * DEG, 10); // solto: não gira mais
  });

  it('o esquerdo não gira a câmera', () => {
    canvas.dispatchEvent(mouse('pointerdown', 0, 1, 100));
    canvas.dispatchEvent(mouse('pointermove', -1, 1, 300));
    expect(rig.yaw).toBe(0);
  });

  it('blur e sair da janela soltam o giro', () => {
    canvas.dispatchEvent(mouse('pointerdown', 2, 2, 0));
    window.dispatchEvent(new Event('blur'));
    canvas.dispatchEvent(mouse('pointermove', -1, 2, 100));
    expect(rig.yaw).toBe(0);
    canvas.dispatchEvent(mouse('pointerdown', 2, 2, 0));
    document.documentElement.dispatchEvent(new Event('mouseleave'));
    canvas.dispatchEvent(mouse('pointermove', -1, 2, 100));
    expect(rig.yaw).toBe(0);
  });

  it('o menu de contexto é bloqueado', () => {
    const e = new Event('contextmenu', { cancelable: true });
    canvas.dispatchEvent(e);
    expect(e.defaultPrevented).toBe(true);
  });

  it('girar com o mouse muda na hora a direção do W', () => {
    canvas.dispatchEvent(mouse('pointerdown', 2, 2, 0));
    canvas.dispatchEvent(mouse('pointermove', -1, 2, Math.round(90 / 0.35)));
    const w = direcaoTeclado({ frente: true, tras: false, esquerda: false, direita: false }, rig.yaw);
    expect(w.x).toBeCloseTo(-Math.sin(rig.yaw), 10);
    expect(w.x).toBeLessThan(-0.99); // ~90°: W aponta para −x
  });

  it('roda: zoom com preventDefault, direção e limites da pinça', () => {
    const h0 = rig.height;
    const frente = evento('wheel', { deltaY: -100, deltaMode: 0 });
    canvas.dispatchEvent(frente);
    expect(frente.defaultPrevented).toBe(true);
    expect(rig.height).toBeLessThan(h0);
    const p0 = rig.pitch;
    canvas.dispatchEvent(evento('wheel', { deltaY: 3, deltaMode: 1 }));
    expect(rig.height).toBeGreaterThan(h0 * fatorRoda(-100, 0));
    expect(rig.pitch).toBeLessThan(p0); // afastando, o pitch fica mais íngreme
    for (let i = 0; i < 100; i++) canvas.dispatchEvent(evento('wheel', { deltaY: 120, deltaMode: 0 }));
    expect(rig.height).toBe(ALTURA_CAMERA_MAX);
    for (let i = 0; i < 100; i++) canvas.dispatchEvent(evento('wheel', { deltaY: -120, deltaMode: 0 }));
    expect(rig.height).toBe(ALTURA_CAMERA_MIN);
  });
});
