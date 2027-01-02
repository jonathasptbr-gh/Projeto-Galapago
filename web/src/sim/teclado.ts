/**
 * TECLADO do computador (2026-12-15, pedido do operador) — LÓGICA PURA.
 *
 * W A S D andam a criatura DIRETO, sem rota, na direção relativa à câmera
 * (W = para o fundo da tela); Espaço pula; Shift segurado é a corrida
 * acelerada (o sprint do segurar); F é o golpe do corpo; Q liga e desliga o elemento; E segurado faz o que o ícone mostra. Tudo
 * vira pedido aos mesmos comandos do caminho (`sim/comandos`): não há física paralela. A escuta do DOM mora em
 * `src/teclado.ts`.
 */
import type { Segurar } from './caminho';
import type { Comandos } from './comandos';
import { type Vec2, v2 } from './vec';

export type Tecla = 'frente' | 'tras' | 'esquerda' | 'direita' | 'pulo' | 'corrida' | 'interagir' | 'golpe' | 'elemento';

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
    case 'KeyE':
      return 'interagir';
    case 'KeyF':
      return 'golpe';
    case 'KeyQ':
      return 'elemento';
    case 'Space':
      return 'pulo';
    case 'ShiftLeft':
    case 'ShiftRight':
      return 'corrida';
  }
  return null;
}

/**
 * Direção no plano do mundo (x, z), de comprimento 1, para tanto à direita e
 * tanto à frente da vista, relativa ao `yaw` da câmera (`CameraRig`: a câmera
 * fica em `foco + (sin yaw, ·, cos yaw)` e olha para o lado oposto). Frente =
 * (−sin yaw, −cos yaw); direita da tela = (cos yaw, −sin yaw).
 */
export function direcaoNoChao(direita: number, frente: number, yaw: number): Vec2 {
  if (direita === 0 && frente === 0) return v2(0, 0);
  const s = Math.sin(yaw), c = Math.cos(yaw);
  const x = -s * frente + c * direita, z = -c * frente - s * direita, l = Math.hypot(x, z);
  return v2(x / l, z / l);
}

/** A direção das teclas apertadas. Diagonais normalizadas; teclas opostas se anulam. */
export function direcaoTeclado(
  t: { frente: boolean; tras: boolean; esquerda: boolean; direita: boolean },
  yaw: number
): Vec2 {
  const f = (t.frente ? 1 : 0) - (t.tras ? 1 : 0);
  const r = (t.direita ? 1 : 0) - (t.esquerda ? 1 : 0);
  return direcaoNoChao(r, f, yaw);
}

/**
 * Estado das teclas e tradução para os comandos, uma vez por quadro (`aplicar`).
 * O pulo, o golpe e o elemento são por BORDA (uma tecla, um; a repetição do SO é ignorada).
 */
export class ControleTeclado {
  private readonly baixas = new Set<Tecla>();
  private puloPedido = false;
  private golpePedido = false;
  private elementoPedido = false;
  private sprintPedido = false;
  private dirigia = false;
  private segurava = false;

  /** Devolve se a tecla é do jogo (quem chama decide o `preventDefault`). */
  pressionar(code: string, repeticao = false): boolean {
    const t = teclaDeCodigo(code);
    if (!t) return false;
    if (t === 'pulo' && !repeticao && !this.baixas.has('pulo')) this.puloPedido = true;
    if (t === 'golpe' && !repeticao && !this.baixas.has('golpe')) this.golpePedido = true;
    if (t === 'elemento' && !repeticao && !this.baixas.has('elemento')) this.elementoPedido = true;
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
    this.puloPedido = this.golpePedido = this.elementoPedido = false;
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
   * Pede o que as teclas dizem, uma vez por quadro, antes dos passos da
   * simulação. A direção do mundo (x, z) é a mesma do corpo (x, y): só muda a
   * escala. Devolve as respostas dos comandos emitidos.
   */
  aplicar(comandos: Comandos, yaw: number, mundo: Pick<Segurar, 'segurar' | 'soltar'>): string[] {
    const saida: string[] = [];
    const correndo = (): boolean => comandos.corpo()?.correndo() ?? false;
    const dir = this.direcao(yaw);
    const anda = dir.x !== 0 || dir.y !== 0;
    // Só larga o corpo se FOI o teclado que o pôs a andar: não corta rota de toque.
    if (anda) this.dirigia = comandos.dirigir(dir, 'trote');
    else if (this.dirigia) this.dirigia = comandos.dirigir(v2(0, 0), 'trote');
    // SHIFT = corrida acelerada, só andando
    const querCorrer = this.baixas.has('corrida') && this.dirigia;
    // a corrida parou sozinha (golpe) e a tecla segue apertada: volta quando puder
    const volta = this.sprintPedido && !correndo();
    if (querCorrer && (!this.sprintPedido || volta)) {
      saida.push(comandos.correr());
      this.sprintPedido = true;
    } else if (!querCorrer && this.sprintPedido) {
      if (correndo()) saida.push(comandos.pararDeCorrer());
      this.sprintPedido = false;
    }
    // Apertada antes de o ícone aparecer, vale assim que ele aparece.
    const segura = this.baixas.has('interagir');
    if (segura) mundo.segurar('tecla');
    else if (this.segurava) mundo.soltar('tecla');
    this.segurava = segura;
    if (this.puloPedido) {
      this.puloPedido = false;
      saida.push(comandos.pular());
    }
    if (this.golpePedido) {
      this.golpePedido = false;
      saida.push(comandos.golpear(null));
    }
    if (this.elementoPedido) {
      this.elementoPedido = false;
      saida.push(comandos.alternarElemento());
    }
    return saida;
  }
}
