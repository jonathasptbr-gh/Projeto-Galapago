/**
 * TECLADO do computador (2026-12-15, pedido do operador) — LÓGICA PURA.
 *
 * W A S D andam a criatura DIRETO, sem rota, na direção relativa à câmera
 * (W = para o fundo da tela); Espaço pula; Shift segurado é a corrida
 * acelerada (o sprint do segurar). Tudo vira chamadas do MESMO `Corpo`
 * (`dirigir`, `comandar('pular' | 'segurar' | 'soltar_segurar')`): não há
 * física paralela. A escuta do DOM mora em `src/teclado.ts`.
 */
import type { Alvo } from './alvos';
import type { Comando } from './comandos';
import type { Corpo } from './corpo';
import type { Mundo } from './mundo';
import { type Vec2, v2 } from './vec';

export type Tecla = 'frente' | 'tras' | 'esquerda' | 'direita' | 'pulo' | 'corrida';

/** `KeyboardEvent.code` → tecla do jogo (posição física: ZQSD do AZERTY vale). */
export function teclaDeCodigo(code: string): Tecla | null {
  switch (code) {
    case 'KeyW':
      return 'frente';
    case 'KeyS':
      return 'tras';
    case 'KeyA':
      return 'esquerda';
    case 'KeyD':
      return 'direita';
    case 'Space':
      return 'pulo';
    case 'ShiftLeft':
    case 'ShiftRight':
      return 'corrida';
  }
  return null;
}

/**
 * Direção no plano do mundo (x, z) para as teclas apertadas, relativa ao
 * `yaw` da câmera (`CameraRig`: a câmera fica em `foco + (sin yaw, ·, cos yaw)`
 * e olha para o lado oposto). Frente = (−sin yaw, −cos yaw); direita da tela =
 * (cos yaw, −sin yaw). Diagonais normalizadas; teclas opostas se anulam.
 */
export function direcaoTeclado(
  t: { frente: boolean; tras: boolean; esquerda: boolean; direita: boolean },
  yaw: number
): Vec2 {
  const f = (t.frente ? 1 : 0) - (t.tras ? 1 : 0);
  const r = (t.direita ? 1 : 0) - (t.esquerda ? 1 : 0);
  if (f === 0 && r === 0) return v2(0, 0);
  const s = Math.sin(yaw);
  const c = Math.cos(yaw);
  const x = -s * f + c * r;
  const z = -c * f - s * r;
  const l = Math.hypot(x, z);
  return v2(x / l, z / l);
}



/** Energia com que o Shift segurado volta a correr depois de a estamina zerar (com menos, ligaria e desligaria sem parar). */
export const ENERGIA_VOLTA_A_CORRER = 0.3;

function cmd(acao: string): Comando {
  return { acao, alvo: v2(0, 0), pontos: [] };
}

/**
 * Estado das teclas e tradução para o corpo, uma vez por quadro (`aplicar`).
 * O pulo é por BORDA (uma tecla, um pulo; a repetição do SO é ignorada).
 */
export class ControleTeclado {
  private readonly baixas = new Set<Tecla>();
  private puloPedido = false;
  private sprintPedido = false;
  private dirigia = false;

  /** Devolve se a tecla é do jogo (quem chama decide o `preventDefault`). */
  pressionar(code: string, repeticao = false): boolean {
    const t = teclaDeCodigo(code);
    if (!t) return false;
    if (t === 'pulo' && !repeticao && !this.baixas.has('pulo')) this.puloPedido = true;
    this.baixas.add(t);
    return true;
  }

  soltar(code: string): boolean {
    const t = teclaDeCodigo(code);
    if (!t) return false;
    this.baixas.delete(t);
    return true;
  }

  /** Perdeu o foco (`blur`, aba oculta): nenhuma tecla fica presa. */
  soltarTudo(): void {
    this.baixas.clear();
    this.puloPedido = false;
  }

  /**
   * Ela não obedece agora (jogo em pausa, apagada, morta): larga a direção e
   * esquece o pulo pedido. As teclas seguem apertadas e voltam a valer depois.
   */
  ignorar(corpo: Corpo): void {
    this.puloPedido = false;
    if (this.dirigia) corpo.dirigir(v2(0, 0));
    this.dirigia = false;
    this.sprintPedido = false;
  }

  direcao(yaw: number): Vec2 {
    return direcaoTeclado(
      {
        frente: this.baixas.has('frente'),
        tras: this.baixas.has('tras'),
        esquerda: this.baixas.has('esquerda'),
        direita: this.baixas.has('direita'),
      },
      yaw
    );
  }

  /**
   * Aplica ao corpo, uma vez por quadro, antes dos passos da simulação. A
   * direção do mundo (x, z) é a mesma do corpo (x, y): só muda a escala.
   * Devolve as respostas dos comandos emitidos (para a HUD/registro).
   */
  aplicar(corpo: Corpo, mundo: Mundo, alvos: Alvo[], yaw: number): string[] {
    const saida: string[] = [];
    const comandar = (acao: string): void => {
      saida.push(corpo.comandar(cmd(acao), mundo, alvos));
    };
    const dir = this.direcao(yaw);
    const anda = dir.x !== 0 || dir.y !== 0;
    // Só larga o corpo se FOI o teclado que o pôs a andar: não corta rota de toque.
    if (anda) corpo.dirigir(dir);
    else if (this.dirigia) corpo.dirigir(v2(0, 0));
    this.dirigia = anda && corpo.dirigindo();
    // SHIFT = corrida acelerada, só andando (parado não vira a habilidade do segurar)
    const querCorrer = this.baixas.has('corrida') && this.dirigia;
    // a corrida parou sozinha (estamina no fim) e a tecla segue apertada: volta quando há fôlego
    const volta = this.sprintPedido && !corpo.correndo() && !corpo.bloqueio.correr && corpo.energia >= ENERGIA_VOLTA_A_CORRER;
    if (querCorrer && (!this.sprintPedido || volta)) {
      comandar('segurar');
      this.sprintPedido = true;
    } else if (!querCorrer && this.sprintPedido) {
      if (corpo.correndo()) comandar('soltar_segurar');
      this.sprintPedido = false;
    }
    if (this.puloPedido) {
      this.puloPedido = false;
      comandar('pular');
    }
    return saida;
  }
}
