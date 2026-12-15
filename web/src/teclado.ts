/**
 * Entrada de TECLADO no navegador de computador (2026-12-15). A regra (WASD,
 * Espaço, Shift → corpo) é pura e mora em `sim/teclado.ts`; aqui só a escuta
 * do DOM e a detecção de "computador" para mostrar a dica certa.
 *
 * - As teclas valem sempre que chegam (um tablet com teclado também anda),
 *   exceto digitando num campo, com Ctrl/Alt/Meta, ou com a abertura aberta.
 * - "Computador" = ponteiro principal fino com hover (`(pointer: fine)` e
 *   `(hover: hover)`); um toque de dedo chegando (notebook com tela de toque)
 *   volta ao modo toque, e uma tecla do jogo volta ao modo computador. Só a
 *   classe `teclado` no `<body>` muda: no celular nada muda.
 * - Perder o foco (`blur`) ou esconder a aba solta todas as teclas.
 */
import { ControleTeclado } from './sim/teclado';

function campoDeTexto(alvo: EventTarget | null): boolean {
  if (!(alvo instanceof HTMLElement)) return false;
  if (alvo.isContentEditable) return true;
  const tag = alvo.tagName;
  if (tag === 'TEXTAREA' || tag === 'SELECT') return true;
  if (tag !== 'INPUT') return false;
  const tipo = (alvo as HTMLInputElement).type;
  // slider e caixas não recebem letras: as teclas do jogo continuam valendo
  return !['range', 'checkbox', 'radio', 'button', 'submit'].includes(tipo);
}

function pareceComputador(): boolean {
  if (typeof matchMedia !== 'function') return false;
  return matchMedia('(pointer: fine)').matches && matchMedia('(hover: hover)').matches;
}

export function ligarTeclado(bloqueado: () => boolean = () => false): ControleTeclado {
  const controle = new ControleTeclado();
  const marcar = (pc: boolean): void => {
    document.body.classList.toggle('teclado', pc);
  };
  marcar(pareceComputador());

  window.addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.altKey || e.metaKey || campoDeTexto(e.target) || bloqueado()) return;
    // Dentro do painel de opções o Espaço continua abrindo grupo/apertando botão
    if (e.code === 'Space' && e.target instanceof Element && e.target.closest('#configPanel')) return;
    if (!controle.pressionar(e.code, e.repeat)) return;
    // Espaço não rola a página nem "clica" o botão em foco
    e.preventDefault();
    marcar(true);
  });
  window.addEventListener('keyup', (e) => {
    // soltar vale sempre (a tecla pode ter descido antes do Ctrl ou do campo)
    if (controle.soltar(e.code) && !campoDeTexto(e.target)) e.preventDefault();
  });
  window.addEventListener('blur', () => controle.soltarTudo());
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible') controle.soltarTudo();
  });
  window.addEventListener(
    'pointerdown',
    (e) => {
      if (e.pointerType === 'touch') marcar(false);
    },
    { capture: true, passive: true }
  );
  return controle;
}
