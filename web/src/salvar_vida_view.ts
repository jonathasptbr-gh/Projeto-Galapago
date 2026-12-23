import { apagarPreferencia, gravarPreferencia, lerPreferencia } from './armazenamento';
import { CHAVE_VIDA, INTERVALO_SALVAR_S, VERSAO_VIDA, lerVida, serializarVida, type PosicaoSalva, type VidaSalva, type VidaSobrevivencia } from './sim/salvar_vida';

/**
 * E5c (salvar a vida): a vida no `localStorage` (formato em `sim/salvar_vida`).
 * Grava a cada `INTERVALO_SALVAR_S` e em `visibilitychange`/`pagehide` (no
 * celular a aba morre sem aviso); a morte apaga. Botão em ⚙ › SOBREVIVÊNCIA:
 * APAGAR VIDA SALVA.
 */

/** A vida guardada, ou `null` (save de outra versão ou corrompido: registra e apaga). */
export function lerVidaGuardada(): VidaSalva | null {
  const { vida, motivo } = lerVida(lerPreferencia(CHAVE_VIDA));
  if (motivo) {
    console.warn(`E5c: ${motivo} — começa uma vida nova (formato ${VERSAO_VIDA}).`);
    apagarPreferencia(CHAVE_VIDA);
  }
  return vida;
}

/** Há uma vida guardada (lida ou não)? */
export function haVidaGuardada(): boolean {
  return lerPreferencia(CHAVE_VIDA) !== null;
}

export function apagarVidaGuardada(): void {
  apagarPreferencia(CHAVE_VIDA);
}


/**
 * Liga a gravação (chamar depois do boot, com o relógio e o corpo prontos) e
 * o botão APAGAR VIDA SALVA.
 */
export function ligarSalvarVida(o: {
  sobrevivencia: { exportarVida(): VidaSobrevivencia | null; morta(): boolean };
  relogioS: () => number | null;
  posicao: () => PosicaoSalva | null;
  /** URL do recomeço (sem o canto da janela), para o APAGAR. */
  urlNova: () => string;

  /** Outra aba tomou a posse do save (`dono_do_save`): esta não grava nem apaga. */
  perdeuPosse: () => boolean;
}): { gravar(): void } {
  let desligado = false;
  const gravar = (): void => {
    if (desligado || o.perdeuPosse()) return;
    if (o.sobrevivencia.morta()) {
      apagarVidaGuardada();
      return;
    }
    const s = o.sobrevivencia.exportarVida();
    const relogioS = o.relogioS();
    if (!s || relogioS === null) return;
    gravarPreferencia(CHAVE_VIDA, serializarVida({ versao: VERSAO_VIDA, sobrevivencia: s, relogioS, posicao: o.posicao() }));
  };
  setInterval(gravar, INTERVALO_SALVAR_S * 1000);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') gravar();
  });
  window.addEventListener('pagehide', gravar);

  const apagarBtn = document.getElementById('vidaApagar') as HTMLButtonElement | null;
  apagarBtn?.addEventListener('click', () => {

    if (!confirm('Apagar a vida salva e recomeçar como bola de pelo?')) return;
    desligado = true;
    apagarVidaGuardada();
    location.replace(o.urlNova());
  });
  return { gravar };
}
