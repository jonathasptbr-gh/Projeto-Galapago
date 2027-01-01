/**
 * A ALTURA DO CORPO quando ela troca de apoio: do chão para o tronco-ponte ou a pedra da travessia, da
 * lâmina (correndo por cima da água) para o nado. O apoio novo pode estar
 * dezenas de centímetros acima ou abaixo; o corpo vai até ele em vez de
 * aparecer lá. No mesmo apoio a altura é a dele, sem atraso.
 *
 * Puro: sem DOM, `three` nem `Math.random`.
 */

import type { Laje } from './mapa/lajes_montanha';

/** Onde o corpo se apoia; cada laje da montanha é um apoio, e no voo ele segue o que passa embaixo aos poucos. */
export type Apoio = 'chao' | 'lamina' | 'ponte' | 'voo' | Laje;

/** Tempo (s) em que a diferença da troca cai a ~37 %. */
export const TROCA_APOIO_S = 0.1;
/** A lâmina muda de nível de uma célula para a outra: acima disto (u) num quadro é troca de apoio. */
const DEGRAU_DA_LAMINA = 0.05;
/** Deslocamento (u) num quadro que é teleporte ou janela nova, não passo: sem transição. */
export const SALTO_U = 2;

export class AlturaDoCorpo {
  private antes: { apoio: Apoio; y: number; x: number; z: number } | null = null;
  private resto = 0;

  /** A altura a desenhar, com `y` a do apoio no ponto (x, z). `acima`: quanto o voo o põe acima dela; o atraso do voo cabe aí, e ele não entra no chão. */
  quadro(dt: number, apoio: Apoio, y: number, x: number, z: number, acima = 0): number {
    const a = this.antes;
    if (!a || Math.hypot(x - a.x, z - a.z) > SALTO_U) this.resto = 0;
    else {
      if (a.apoio !== apoio || apoio === 'voo' || (apoio === 'lamina' && Math.abs(a.y - y) > DEGRAU_DA_LAMINA)) this.resto += a.y - y;
      this.resto *= Math.exp(-Math.max(0, dt) / TROCA_APOIO_S);
      if (apoio === 'voo' || a.apoio === 'voo') this.resto = Math.max(this.resto, -acima);
      if (Math.abs(this.resto) < 1e-3) this.resto = 0;
    }
    this.antes = { apoio, y, x, z };
    return y + this.resto;
  }
}
