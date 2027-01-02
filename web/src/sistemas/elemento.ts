/**
 * O ELEMENTO DELA: se está ativo, e o sinal no corpo quando muda. É o dono da pergunta: a água da corrida, o vento e o corte do
 * bote perguntam aqui, e quem pede é o toque nela ou a tecla, pelos comandos.
 */
import { gravarPreferencia, lerEscolhaDoJogador } from '../armazenamento';
import { gotasDoSinal, sacodida, SACODE_S } from '../sim/elemento';
import { Rng } from '../sim/rng';
import type { Salto } from '../sim/baque';
import { PX_CELULA as PX } from '../streaming_comum';
import type { FaceDoElemento, Jogo, Quadro, Sistema } from './tipos';

const CHAVE = 'galapago-elemento';

export function criarElemento(jogo: Pick<Jogo, 'criatura' | 'chao'>) {
  let ativo = lerEscolhaDoJogador(CHAVE) !== '0';
  /** Mudou e o quadro ainda não mostrou; e há quanto tempo (s) ela se sacode. */
  let mudou = false, sacode = SACODE_S;
  const sorteio = new Rng(83);

  /** O meio do corpo como apareceu no último quadro. */
  function gotas(): Salto[] {
    const ator = jogo.criatura.ator(), { corpo } = jogo.criatura, { x, y, z } = ator.root.position, { toque_m } = jogo.criatura.medidas();
    const l = Math.hypot(corpo.olhar.x, corpo.olhar.y) || 1, k = jogo.criatura.crescida(), longo = ator.espinha() * k, recuo = ator.adiante() * k - longo / 2, rx = corpo.olhar.x / l, rz = corpo.olhar.y / l;
    return gotasDoSinal(ativo, { x: x + rx * recuo, y: y + ator.foot + toque_m, z: z + rz * recuo, chao: jogo.chao.comLaje(x, z), rx, rz, meio: longo * 0.4, grosso: toque_m * 0.6 * k, passo: corpo.emDeslocamento() ? corpo._vel / PX : 0 }, sorteio);
  }

  return {
    mudou: { janela: 'não o afeta', salto: 'não o afeta', relevo: 'não o afeta', queimada: 'não o afeta', copas: 'não o afeta', lajes: 'não o afeta' },
    /** Depois de ela ter o lugar do quadro. As gotas que saltam agora, ou nenhuma. */
    sinal({ dt }: Quadro): readonly Salto[] {
      sacode = Math.min(SACODE_S, sacode + dt);
      if (!mudou) return [];
      mudou = false;
      if (!ativo) sacode = 0;
      return gotas();
    },
    ativo: () => ativo,
    alternar(): void {
      ativo = !ativo;
      mudou = true;
      gravarPreferencia(CHAVE, ativo ? '1' : '0');
    },
    tomba: () => sacodida(sacode),
  } satisfies Sistema & FaceDoElemento & Record<string, unknown>;
}
