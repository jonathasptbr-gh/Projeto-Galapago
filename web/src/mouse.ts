/**
 * MOUSE no computador (2026-12-15, pedido do operador): botão direito
 * segurado + arrastar gira a câmera (yaw) pelo mesmo caminho da barra lateral
 * (`CameraRig.rotatePixels`); a RODA muda o zoom pelo mesmo caminho da pinça
 * (`CameraRig.setHeight`, com o pitch seguindo a altura). No canvas o mouse
 * NÃO começa gesto nenhum (nem rota, toque, duplo toque ou segurar): no
 * computador o andar é direto pelo WASD (operador, 2026-12-15). O esquerdo
 * não faz nada no jogo; a HUD e os painéis (DOM fora do canvas) seguem
 * clicáveis. No celular nada disso dispara (não há botão direito nem roda).
 */
import type { CameraRig } from './controls';

/** O ponteiro pode começar um GESTO no canvas? Só dedo e caneta; mouse nunca. */
export function botaoDeGesto(e: { pointerType: string; button: number }): boolean {
  return e.pointerType !== 'mouse';
}

/** É o começo de um giro de câmera (mouse, botão direito)? */
export function botaoDeGiro(e: { pointerType: string; button: number }): boolean {
  return e.pointerType === 'mouse' && e.button === 2;
}

/** px por "linha" e por "página" do `WheelEvent.deltaMode` (1 e 2). */
const PX_LINHA = 16;
const PX_PAGINA = 800;
/** Um evento conta no máximo isto (um "dente" de mouse comum dá ~100–120 px). */
const RODA_TETO_PX = 120;
/** Zoom por px de roda: um dente (~100 px) muda a altura em ~16%. */
const RODA_GANHO = 0.0015;

/** `deltaY` da roda em px, qualquer que seja o `deltaMode`, com teto por evento. */
export function deltaRodaPx(deltaY: number, deltaMode: number): number {
  if (!Number.isFinite(deltaY)) return 0;
  const px = deltaMode === 1 ? deltaY * PX_LINHA : deltaMode === 2 ? deltaY * PX_PAGINA : deltaY;
  return Math.max(-RODA_TETO_PX, Math.min(RODA_TETO_PX, px));
}

/**
 * Fator de zoom da roda: para FRENTE (`deltaY < 0`) aproxima (altura menor),
 * para TRÁS afasta. Exponencial: o touchpad, com muitos deltas pequenos, soma
 * o mesmo que um dente do mouse de mesmo total.
 */
export function fatorRoda(deltaY: number, deltaMode: number): number {
  return Math.exp(deltaRodaPx(deltaY, deltaMode) * RODA_GANHO);
}

/** `girar`: o arrasto em px, no mesmo caminho da barra do topo. */
export function ligarMouse(canvas: HTMLElement, rig: Pick<CameraRig, 'height' | 'setHeight'>, girar: (px: number) => void): void {
  let girando = false;
  let x0 = 0;
  const parar = (): void => {
    girando = false;
  };
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  canvas.addEventListener('pointerdown', (e) => {
    if (!botaoDeGiro(e)) return;
    girando = true;
    x0 = e.clientX;
    try {
      canvas.setPointerCapture(e.pointerId);
    } catch {
      /* sem captura: o giro para quando o mouse sair da janela */
    }
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!girando) return;
    // o direito foi solto fora do nosso alcance (outro app, menu do sistema)
    if (e.pointerType === 'mouse' && (e.buttons & 2) === 0) return parar();
    if (e.clientX !== x0) girar(e.clientX - x0);
    x0 = e.clientX;
  });
  canvas.addEventListener('pointerup', (e) => {
    if (e.button === 2 || (e.buttons & 2) === 0) parar();
  });
  canvas.addEventListener('pointercancel', parar);
  canvas.addEventListener('lostpointercapture', parar);
  document.documentElement.addEventListener('mouseleave', parar);
  window.addEventListener('blur', parar);
  document.addEventListener('visibilitychange', parar);
  canvas.addEventListener(
    'wheel',
    (e) => {
      // a página não rola, e a pinça do touchpad (ctrl+roda) não amplia a página
      e.preventDefault();
      rig.setHeight(rig.height * fatorRoda(e.deltaY, e.deltaMode));
    },
    { passive: false }
  );
}
