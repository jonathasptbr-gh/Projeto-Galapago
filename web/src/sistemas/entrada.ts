/**
 * A ENTRADA: que dedos estão na tela e o que cada um faz (o gesto, a barra do topo, o par que gira ou dá zoom), o mouse e as
 * teclas. Não manda no corpo: passa o dedo do gesto ao `caminho` e as teclas aos comandos dela.
 */
import gestosJson from '../../../dados/gestos.json';
import { gravarPreferencia, lerPreferencia } from '../armazenamento';
import { botaoDeGesto, ligarMouse } from '../mouse';
import { BarraGiro, DedosNoGiro, DoisDedos } from '../sim/dois_dedos';
import type { Vec2 } from '../sim/vec';
import { ligarTeclado } from '../teclado';
import type { FaceDaEntrada, Jogo, Sistema } from './tipos';

const CHAVE_GIRO = 'galapago-inverter-giro';

/** Quadro (ms) depois do qual o gesto não é decidido na hora: o dedo que subiu ou desceu pode estar na fila. */
const ENGASGO_MS = 100;
/** Evento mais velho que isto (ms) tem a hora errada. */
const ATRASO_MAX_MS = 2000;

/** Quando o dedo se mexeu de verdade (não quando a fila chegou a ele: com o quadro lento, um toque virava segurar). */
function quandoFoi(e: Event): number {
  const agora = performance.now(), atraso = agora - e.timeStamp;
  return atraso >= 0 && atraso <= ATRASO_MAX_MS ? e.timeStamp : agora;
}
const naTela = (e: PointerEvent): Vec2 => ({ x: e.clientX, y: e.clientY });

export function criarEntrada(jogo: Pick<Jogo, 'pipeline' | 'camera' | 'caminho' | 'criatura' | 'interacao'>) {
  /** CAM1: um dedo (gesto), pinça, giro de dois dedos e giro enquanto desenha. */
  const dedos = new DoisDedos();
  const giroDaBarra = new BarraGiro();
  const dedosNoGiro = new DedosNoGiro();
  const jogoNaTela = jogo.pipeline.renderer.domElement, barra = document.getElementById('bar') as HTMLElement;
  /** INVERTER GIRO, a escolha do jogador. */
  let inverte = lerPreferencia(CHAVE_GIRO) === '1';
  /** A barra, o mouse e o dedo que gira com o outro desenhando: a vista acompanha o arraste. */
  const girar = (px: number): void => jogo.camera.girar(inverte ? -px : px);
  /** O dedo que gira com o joystick andando sai ao contrário deles (operador). */
  const girarNoJoystick = (px: number): void => girar(-px);

  /** Onde o dedo está, sem salto se a tela girou com ele nela. */
  const pontoDoDedo = (e: PointerEvent): Vec2 => dedosNoGiro.ponto(e.pointerId, naTela(e));

  barra.addEventListener('pointerdown', (e) => {
    dedosNoGiro.baixar(e.pointerId, naTela(e));
    giroDaBarra.baixar(e.pointerId, e.clientX);
    barra.setPointerCapture(e.pointerId);
  });
  barra.addEventListener('pointermove', (e) => girar(giroDaBarra.mover(e.pointerId, pontoDoDedo(e).x)));
  function saiuDaBarra(e: PointerEvent): void {
    dedosNoGiro.soltar(e.pointerId);
    giroDaBarra.soltar(e.pointerId);
  }
  barra.addEventListener('pointerup', saiuDaBarra);
  barra.addEventListener('pointercancel', saiuDaBarra);

  jogoNaTela.addEventListener('pointerdown', (e) => {
    const gesto = jogo.caminho.gesto();
    if (!gesto || !botaoDeGesto(e)) return; // mouse não faz gesto; o direito gira a câmera (mouse.ts)
    jogoNaTela.setPointerCapture(e.pointerId);
    if (!gesto.conduz()) {
      // Sem salto na barra: o dedo dela muda de lugar sem girar a vista.
      for (const [id, p] of dedosNoGiro.naTela()) {
        dedos.mover(id, p);
        giroDaBarra.mover(id, p.x);
      }
    }
    dedosNoGiro.baixar(e.pointerId, naTela(e));
    const descida = dedos.baixar(e.pointerId, naTela(e), gesto.conduz(), jogo.camera.rig.height);
    // CAM1: o 2º dedo com o 1º desenhando só gira a câmera (o caminho segue), ou faz o que o joystick diz; um 3º dedo não faz nada.
    // CAM1b: o 2º dedo na tela para a CÂMERA AUTO até o próximo traço. No joystick, ele também toca e corre: só para se girar.
    if ((descida === 'giro_traco' && !gesto.segundo) || descida === 'dois_dedos') jogo.camera.esperarOTraco();
    if (descida === 'giro_traco') gesto.segundo?.baixar(e.pointerId, naTela(e), quandoFoi(e));
    if (descida === 'giro_traco' || descida === 'ignorar') return;
    if (descida === 'dois_dedos') {
      // Cancela o que o 1º dedo começou: segurando, o sprint para aqui (o soltar dele já não é do gesto e não o pararia).
      gesto.cancelar();
      return;
    }
    jogo.camera.esperar();
    gesto.baixar(e.pointerId, naTela(e), quandoFoi(e));
  });
  jogoNaTela.addEventListener('pointermove', (e) => {
    const gesto = jogo.caminho.gesto();
    if (!gesto) return;
    const p = pontoDoDedo(e), mov = dedos.mover(e.pointerId, p);
    if (mov.altura !== null) jogo.camera.zoom(mov.altura);
    // Os dois dedos juntos levam a vista com eles: esse giro não se inverte.
    if (!mov.doSegundo) jogo.camera.girar(mov.girarPx);
    else if (!gesto.segundo) girar(mov.girarPx);
    else if (gesto.segundo.mover(e.pointerId, p, quandoFoi(e))) girarNoJoystick(mov.girarPx);
    if (mov.doGesto) gesto.mover(e.pointerId, p, quandoFoi(e));
  });
  jogoNaTela.addEventListener('pointerup', (e) => {
    const p = pontoDoDedo(e);
    dedosNoGiro.soltar(e.pointerId);
    if (dedos.segundo(e.pointerId)) jogo.caminho.gesto()?.segundo?.soltar(e.pointerId, p, naTela(e), quandoFoi(e));
    if (dedos.soltar(e.pointerId)) jogo.caminho.gesto()?.soltar(e.pointerId, p, naTela(e), quandoFoi(e));
  });
  // Ser cancelado NÃO é soltar: o que o toque começou é anulado.
  jogoNaTela.addEventListener('pointercancel', (e) => {
    dedosNoGiro.soltar(e.pointerId);
    if (dedos.segundo(e.pointerId)) jogo.caminho.gesto()?.segundo?.perder(e.pointerId);
    if (dedos.soltar(e.pointerId)) jogo.caminho.gesto()?.perder(e.pointerId);
  });
  // App ou aba em segundo plano com o dedo na tela: o toque foi interrompido (B2).
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') return;
    dedos.limpar();
    dedosNoGiro.limpar();
    giroDaBarra.limpar();
    jogo.caminho.gesto()?.cancelar();
  });

  const teclado = ligarTeclado(() => document.getElementById('abertura')?.hidden === false);
  ligarMouse(jogoNaTela, { get height() { return jogo.camera.rig.height; }, setHeight: (h) => jogo.camera.zoom(h) }, girar);

  return {
    mudou: { janela: 'não o afeta', salto: 'não o afeta', relevo: 'não o afeta', queimada: 'não o afeta', copas: 'não o afeta', lajes: 'não o afeta' },
    decidir(agora: number, intervalo: number): void {
      // Depois de um quadro lento, só com a fila vazia: os eventos do dedo que esperavam chegam antes.
      if (intervalo > ENGASGO_MS) window.setTimeout(() => jogo.caminho.gesto()?.decidir(performance.now()), 0);
      else jogo.caminho.gesto()?.decidir(agora);
      teclado.aplicar(jogo.criatura.comandos, jogo.camera.rig.yaw, jogo.interacao);
    },
    giroInvertido: () => inverte,
    inverterGiro(): void {
      inverte = !inverte;
      gravarPreferencia(CHAVE_GIRO, inverte ? '1' : '0');
    },
    ritmo: () => (jogo.caminho.gesto()?.planejando() ? gestosJson.planejamento.escala_tempo : 1),
    girou(): void {
      // O que o dedo já desenhou vira chão com a tela em que foi desenhado (a câmera ainda é a dela).
      jogo.caminho.gesto()?.fixar();
      dedos.soltarPar();
      dedosNoGiro.girou();
    },
  } satisfies Sistema & FaceDaEntrada & Record<string, unknown>;
}
