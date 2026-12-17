/**
 * AU1 — o som no ⚙ (SOM: ON/OFF e VOLUME, guardados), o TESTAR SONS dos
 * TESTES DA VERSÃO, o destrave no primeiro gesto e a pausa com a aba
 * escondida.
 */
import { rotuloMistura, rotuloSom, rotuloVolume } from '../sim/som';
import type { SomJogo } from './som_jogo';

export function ligarSomNaTela(som: SomJogo): void {
  const botao = document.getElementById('somLigado');
  const vol = document.getElementById('somVolume') as HTMLInputElement | null;
  const volValor = document.getElementById('somVolumeValor');
  const pintar = (): void => {
    const p = som.estado.prefs;
    if (botao) {
      botao.textContent = rotuloSom(p.ligado);
      botao.classList.toggle('on', p.ligado);
    }
    if (vol) vol.value = String(p.volume);
    if (volValor) volValor.textContent = rotuloVolume(p.volume);
  };
  botao?.addEventListener('click', () => {
    som.definir({ ligado: !som.estado.prefs.ligado });
    pintar();
  });
  vol?.addEventListener('input', () => {
    som.definir({ volume: Number(vol.value) });
    pintar();
  });
  document.getElementById('testeSons')?.addEventListener('click', () => som.testar());
  // AU1b: SOM: AU1b / AU1 (TESTES DA VERSÃO) — a mistura nova ou a da 0.1.119.
  const mistura = document.getElementById('testeSomMistura');
  const pintarMistura = (): void => {
    if (!mistura) return;
    mistura.textContent = rotuloMistura(som.modo);
    mistura.classList.toggle('on', som.modo === 'au1b');
  };
  mistura?.addEventListener('click', () => {
    som.definirMistura(som.modo === 'au1b' ? 'au1' : 'au1b');
    pintarMistura();
  });
  pintarMistura();
  pintar();

  // Autoplay: o som só sai depois de um gesto do jogador (o primeiro toque, clique ou tecla).
  // No toque, só o `touchend`/`pointerup` ativa (o `pointerdown` do dedo não):
  // os ouvintes ficam até o contexto rodar.
  const gesto = (): void => {
    som.destravar();
    if (som.estado.prefs.ligado && som.motor.ctx?.state !== 'running') return;
    for (const t of ['pointerdown', 'pointerup', 'keydown', 'touchend']) window.removeEventListener(t, gesto, true);
  };
  for (const t of ['pointerdown', 'pointerup', 'keydown', 'touchend']) window.addEventListener(t, gesto, true);
  document.addEventListener('visibilitychange', () => som.motor.pausar(document.hidden));
}
