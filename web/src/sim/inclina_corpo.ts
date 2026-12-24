/**
 * O CORPO NA ENCOSTA: ela se deita no chão que tem sob as quatro patas, para
 * cima, para baixo e de lado. O plano sai das alturas nos quatro apoios; o
 * chão troca de inclinação de triângulo em triângulo, então ele chega ao corpo
 * amaciado, sem tremor.
 *
 * Puro: sem DOM, `three` nem `Math.random`.
 */
import { SALTO_U } from './altura_corpo';

/** Do ponto do corpo às patas do `Lobo.glb` parado (u, no adulto): as da frente, as de trás e o lado (um pouco além delas: a passada abre). */
const FRENTE = 0.31, TRAS = 0.18, LADO = 0.12;
/** Tempo (s) em que a diferença do plano do chão para o do corpo cai a ~37 %. */
export const INCLINA_S = 0.07;
/** A maior rampa (altura por distância) que o corpo acompanha: a do teto da subida, com folga. */
const RAMPA_MAX = 3;
/** Na quina, quanto (u, no adulto) o chão do meio pode passar do plano das patas: mais que isso a barriga entraria nele. */
const VAO_DA_BARRIGA = 0.12;
/** Altura do salto (u) em que ela já não acompanha o chão. */
const SALTO_NIVELA = 1.2;

const prende = (v: number): number => Math.max(-RAMPA_MAX, Math.min(RAMPA_MAX, v));

export class InclinacaoDoCorpo {
  /** Altura por distância no plano, para a frente e para a direita de quem olha com ela. */
  private rampaF = 0;
  private rampaL = 0;
  private antes: { x: number; z: number } | null = null;
  /** O que o apoio no plano das patas soma à altura do chão no meio do corpo (u). */
  sobe = 0;

  /**
   * O quadro: `chao` dá a altura do apoio num ponto de mundo, ou `null` quando
   * ela se apoia num topo que não é o chão (tronco, pedra, lâmina): nivelada.
   * `(fx, fz)`: para onde olha; `salto`: altura do pulo (u).
   */
  quadro(dt: number, chao: ((x: number, z: number) => number) | null, x: number, z: number, fx: number, fz: number, porte: number, salto = 0): void {
    const l = Math.hypot(fx, fz) || 1, ux = fx / l, uz = fz / l;
    let f = 0, d = 0, sobe = 0;
    if (chao) {
      // As patas ficam à distância delas ao longo do chão: no plano, mais perto.
      const e = porte / Math.hypot(1, this.rampaF), b = (LADO * porte) / Math.hypot(1, this.rampaL);
      const em = (a: number, s: number): number => chao(x + ux * e * a - uz * b * s, z + uz * e * a + ux * b * s);
      const fd = em(FRENTE, 1), fe = em(FRENTE, -1), td = em(-TRAS, 1), te = em(-TRAS, -1), peso = Math.max(0, 1 - salto / SALTO_NIVELA);
      f = prende((fd + fe - td - te) / (2 * e * (FRENTE + TRAS))) * peso;
      d = prende((fd + td - fe - te) / (4 * b)) * peso;
      sobe = Math.max(((fd + fe) * TRAS + (td + te) * FRENTE) / (2 * (FRENTE + TRAS)) - chao(x, z), -VAO_DA_BARRIGA * porte) * peso;
    }
    const corte = !this.antes || Math.hypot(x - this.antes.x, z - this.antes.z) > SALTO_U;
    const k = corte ? 1 : 1 - Math.exp(-Math.max(0, dt) / INCLINA_S);
    this.rampaF += (f - this.rampaF) * k;
    this.rampaL += (d - this.rampaL) * k;
    this.sobe += (sobe - this.sobe) * k;
    this.antes = { x, z };
  }

  /** O giro (rad) que levanta a frente. */
  get frente(): number { return Math.atan(this.rampaF); }
  /** O giro (rad) que levanta a direita, depois do da frente. */
  get lado(): number { return Math.atan(this.rampaL * Math.cos(this.frente)); }
  /** Quanto do comprimento andado aparece no plano (1: sem inclinação). */
  get noPlano(): number { return Math.cos(this.frente); }
}
