/**
 * AU1 — o som no ⚙ (SOM: ON/OFF e VOLUME, guardados), a lista do TESTAR SONS
 * no TELEPORTE, o destrave no primeiro gesto e a pausa com a aba escondida.
 */
import { NOME_TESTE, rotuloSom, rotuloVolume, SEQUENCIA_TESTE, type ItemTeste } from '../sim/som';
import type { SomJogo } from './som_jogo';

/** A lista do TESTAR SONS: um botão por som e, no fim, todos em sequência. */
export function botoesDoTeste(): { rotulo: string; item?: ItemTeste }[] {
  return [...SEQUENCIA_TESTE.map((item) => ({ rotulo: NOME_TESTE[item], item })), { rotulo: 'TOCAR TODOS EM SEQUÊNCIA' }];
}

/** Monta a lista na caixa; com o som desligado, o toque avisa em vez de ficar mudo. */
function montarLista(caixa: HTMLElement, som: SomJogo): void {
  for (const b of botoesDoTeste()) {
    const el = document.createElement('button');
    el.textContent = b.rotulo;
    el.addEventListener('click', () => {
      const mudo = !som.estado.prefs.ligado || som.estado.prefs.volume <= 0;
      el.textContent = mudo ? 'LIGUE O SOM EM ⚙ › SOM' : b.rotulo;
      if (mudo) return;
      som.testar(b.item, (tocou) => {
        el.classList.remove('on');
        if (!tocou) el.textContent = 'AINDA NÃO BAIXOU: TOQUE DE NOVO';
      });
      el.classList.add('on');
    });
    caixa.append(el);
  }
}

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
  const lista = document.getElementById('sonsBox');
  document.getElementById('testeSons')?.addEventListener('click', () => {
    if (!lista) return;
    if (!lista.childElementCount) montarLista(lista, som);
    lista.hidden = !lista.hidden;
  });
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
