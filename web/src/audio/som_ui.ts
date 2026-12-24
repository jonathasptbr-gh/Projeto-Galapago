/**
 * AU1 — o som no ⚙ (SOM: ON/OFF e VOLUME, guardados), a lista do TESTAR SONS
 * no TELEPORTE, o destrave no primeiro gesto e a pausa com a aba escondida.
 */
import { NOME_TESTE, rotuloSom, rotuloVolume, SEQUENCIA_TESTE, type ItemTeste } from '../sim/som';
import { SONS_ANTIGOS, type SomJogo } from './som_jogo';

/** SM1: os sons criados na revisão (nos trocados, o de antes está em `SONS_ANTIGOS`). */
const CRIADOS: readonly ItemTeste[] = ['mergulho', 'vento_pulo', 'trovao'];

/** A lista do TESTAR SONS: um botão por som; no trocado, o NOVO e logo depois o ANTIGO. */
export function gruposDoTeste(): { titulo: string; botoes: { rotulo: string; item?: ItemTeste; antigo: boolean }[] }[] {
  const botao = (item: ItemTeste): { rotulo: string; item: ItemTeste; antigo: boolean } => ({ rotulo: NOME_TESTE[item], item, antigo: false });
  const trocados = SEQUENCIA_TESTE.filter((i) => SONS_ANTIGOS[i]);
  return [
    { titulo: 'SONS TROCADOS: NOVO E ANTIGO', botoes: trocados.flatMap((item) => [false, true].map((antigo) => ({ rotulo: `${NOME_TESTE[item]}: ${antigo ? 'ANTIGO' : 'NOVO'}`, item, antigo }))) },
    { titulo: 'SONS CRIADOS', botoes: CRIADOS.map(botao) },
    { titulo: 'SONS MANTIDOS', botoes: SEQUENCIA_TESTE.filter((i) => !SONS_ANTIGOS[i] && !CRIADOS.includes(i)).map(botao) },
    { titulo: 'TODOS', botoes: [{ rotulo: 'TOCAR TODOS EM SEQUÊNCIA', antigo: false }] },
  ];
}

/** Monta a lista na caixa; com o som desligado, o toque avisa em vez de ficar mudo. */
function montarLista(caixa: HTMLElement, som: SomJogo): void {
  for (const g of gruposDoTeste()) {
    const t = document.createElement('div');
    t.className = 'subtitulo';
    t.textContent = g.titulo;
    caixa.append(t);
    for (const b of g.botoes) {
      const el = document.createElement('button');
      el.textContent = b.rotulo;
      el.addEventListener('click', () => {
        const mudo = !som.estado.prefs.ligado || som.estado.prefs.volume <= 0;
        el.textContent = mudo ? 'LIGUE O SOM EM ⚙ › SOM' : b.rotulo;
        if (mudo) return;
        som.testar(b.item, b.antigo, (tocou) => {
          el.classList.remove('on');
          if (!tocou) el.textContent = 'AINDA NÃO BAIXOU: TOQUE DE NOVO';
        });
        el.classList.add('on');
      });
      caixa.append(el);
    }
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
    if (!lista.hidden) void som.carregarAntigos();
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
