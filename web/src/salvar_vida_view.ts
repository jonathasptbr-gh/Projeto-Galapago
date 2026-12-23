import { apagarPreferencia, armazenamentoDaAba, gravarPreferencia, lerPreferencia } from './armazenamento';
import { CHAVE_VIDA, INTERVALO_SALVAR_S, VERSAO_VIDA, lerVida, resumoDaVida, serializarVida, type PosicaoSalva, type VidaSalva, type VidaSobrevivencia } from './sim/salvar_vida';

/**
 * E5c (salvar a vida): a vida no `localStorage` (formato em `sim/salvar_vida`).
 * Grava a cada `INTERVALO_SALVAR_S` e em `visibilitychange`/`pagehide` (no
 * celular a aba morre sem aviso); a morte apaga. Botões em ⚙ › SOBREVIVÊNCIA:
 * RECARREGAR E CONFERIR e APAGAR VIDA SALVA.
 */

/** Marca do RECARREGAR E CONFERIR (só nesta aba): depois do boot, mostra o que voltou. */
const CHAVE_CONFERIR = 'galapago-vida-conferir';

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

function mostrarConferencia(texto: string): void {
  const el = document.createElement('div');
  el.textContent = texto;
  el.style.cssText = 'position:fixed;left:50%;top:12px;transform:translateX(-50%);z-index:9999;max-width:calc(100% - 32px);'
    + 'background:rgba(0,0,0,.78);color:#fff;font:12px/1.5 monospace;padding:10px 14px;border-radius:8px;white-space:pre-line;text-align:center';
  el.addEventListener('pointerdown', () => el.remove());
  document.body.appendChild(el);
  setTimeout(() => el.remove(), 9000);
}

/**
 * Liga a gravação (chamar depois do boot, com o relógio e o corpo prontos) e
 * os dois botões. `restaurada` é o que voltou no boot (para a conferência).
 */
export function ligarSalvarVida(o: {
  sobrevivencia: { exportarVida(): VidaSobrevivencia | null; morta(): boolean };
  relogioS: () => number | null;
  posicao: () => PosicaoSalva | null;
  nomeFase: () => string;
  restaurada: VidaSalva | null;
  /** URL do recomeço (sem o canto da janela), para o APAGAR. */
  urlNova: () => string;
  /** M0: com uma opção que muda o mundo ligada a vida guardada (de outro chão) não se grava nem se apaga. */
  soLeitura: boolean;
  /** Outra aba tomou a posse do save (`dono_do_save`): esta não grava nem apaga. */
  perdeuPosse: () => boolean;
  /** Com a SOBREVIVÊNCIA desligada, a vida guardada espera por ela. */
  emEspera: () => boolean;
}): { gravar(): void } {
  let desligado = o.soLeitura;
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

  const s = armazenamentoDaAba();
  let conferir = false;
  try {
    conferir = s?.getItem(CHAVE_CONFERIR) === '1';
    s?.removeItem(CHAVE_CONFERIR);
  } catch {
    /* sem sessão */
  }
  if (conferir) {
    mostrarConferencia(o.restaurada ? resumoDaVida(o.restaurada, o.nomeFase())
      : o.emEspera() ? 'SOBREVIVÊNCIA DESLIGADA:\nA VIDA SALVA ESPERA VOCÊ LIGAR' : 'NADA VOLTOU: VIDA NOVA');
  }

  const avisarSoLeitura = (): void => mostrarConferencia('COM A MONTANHA, O RELEVO NOVO OU A MARGEM DE TESTE LIGADOS, A VIDA SALVA FICA GUARDADA:\nNÃO SE LÊ, NÃO SE GRAVA E NÃO SE APAGA');

  document.getElementById('vidaRecarregar')?.addEventListener('click', () => {
    if (o.soLeitura) {
      avisarSoLeitura();
      return;
    }
    gravar();
    try {
      s?.setItem(CHAVE_CONFERIR, '1');
    } catch {
      /* sem sessão: recarrega sem o aviso */
    }
    location.reload();
  });
  const apagarBtn = document.getElementById('vidaApagar') as HTMLButtonElement | null;
  apagarBtn?.addEventListener('click', () => {
    if (o.soLeitura) {
      avisarSoLeitura();
      return;
    }
    if (!confirm('Apagar a vida salva e recomeçar como bola de pelo?')) return;
    desligado = true;
    apagarVidaGuardada();
    location.replace(o.urlNova());
  });
  return { gravar };
}
