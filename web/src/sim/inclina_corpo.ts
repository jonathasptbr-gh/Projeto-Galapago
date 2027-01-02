/**
 * O CORPO NA ENCOSTA: subindo ou descendo, ela se deita no chão que tem sob as
 * quatro patas; de lado, fica quase a prumo e as pernas compensam (a de cima
 * dobra, a de baixo estica); na diagonal, cada parte da rampa vai para o seu
 * lado. O plano sai das alturas nos quatro apoios; o chão troca de inclinação
 * de triângulo em triângulo, então ele chega ao corpo amaciado, sem tremor.
 *
 * Puro: sem DOM, `three` nem `Math.random`.
 */
import { SALTO_U } from './altura_corpo';
import { GRAVIDADE } from './pedra_rola';
import { wrapPi } from './vec';

/** Do ponto do corpo às patas: as da frente, as de trás e as de lado. */
export interface Apoios { readonly frente: number; readonly tras: number; readonly lado: number }
/** As do `Lobo.glb` parado (u, no adulto), que o porte aumenta. */
const DO_LOBO: Apoios = { frente: 0.31, tras: 0.18, lado: 0.083 };
/** De lado o chão se lê um pouco além delas: a passada abre. */
const ALEM = 0.037;
/** Tempo (s) em que a diferença do plano do chão para o do corpo cai a ~37 %. */
export const INCLINA_S = 0.07;
/** A maior rampa (altura por distância) que o corpo acompanha: a do teto da subida, com folga. */
const RAMPA_MAX = 3;
/** Na quina, quanto (u, no adulto) o chão do meio pode passar do plano das patas: mais que isso a barriga entraria nele. */
const VAO_DA_BARRIGA = 0.12;
/** De lado, a parte da rampa que o corpo acompanha: quase a prumo. */
const TOMBA = 0.15;
/** O maior desnível (u, no adulto) entre a pata de cima e a de baixo que as pernas tiram: mais que isso, elas se juntam sob o corpo. */
const DESNIVEL_MAX = 0.11;
/** Quanto do desnível da pata de baixo o corpo desce para ela alcançar; o resto a perna estica. */
const AGACHA = 0.88;
/** Altura do salto (u) em que ela já não acompanha o chão. */
const SALTO_NIVELA = 1.2;

/** Em quanto tempo (s) o corpo se deita na curva, ou volta dela (~63 %). */
const CURVA_S = 0.06;

/** O CORPO NA CURVA: depressa, ele se deita para o lado de dentro. Puro. */
export class DeitaNaCurva {
  private antes: number | null = null;
  /** O giro (rad/s) sem os saltos do quadro: o rumo só muda no passo da simulação. */
  private gira = 0;
  /** Quanto está deitado (rad, positivo para a direita). */
  agora = 0;
  /** `rumo` (rad) e velocidade (m/s) deste quadro; `quanto`, em partes da inclinação que segura a curva, até `ate` graus. */
  quadro(dt: number, rumo: number, vel: number, quanto: number, ate: number): number {
    const gira = this.antes === null || dt <= 0 ? 0 : wrapPi(rumo - this.antes) / dt, teto = (ate * Math.PI) / 180, k = 1 - Math.exp(-Math.max(0, dt) / CURVA_S);
    this.antes = rumo;
    this.gira += (gira - this.gira) * k;
    const pede = Math.max(-teto, Math.min(teto, Math.atan((vel * this.gira) / GRAVIDADE) * quanto));
    return (this.agora += (pede - this.agora) * k);
  }
}

const prende = (v: number): number => Math.max(-RAMPA_MAX, Math.min(RAMPA_MAX, v));

/** O chão sob as patas: quanto ele sobe por u em x e em z do mundo, quanto passa do corpo no meio dele (u: o que ela agachou) e quanto do afastamento de lado as patas guardam (1: todo). */
export interface ChaoDasPatas { x: number; z: number; acima: number; afasta: number }

export class InclinacaoDoCorpo {
  /** Altura por distância no plano, para a frente e para a direita de quem olha com ela. */
  private rampaF = 0;
  private rampaL = 0;
  private antes: { x: number; z: number } | null = null;
  /** A altura do plano das patas no meio do corpo, sobre a do chão ali (u). */
  private plano = 0;
  /** O plano do chão que as pernas alcançam (`LeitorPatas.fixar`). */
  readonly chao: ChaoDasPatas = { x: 0, z: 0, acima: 0, afasta: 1 };

  /**
   * O quadro: `chao` dá a altura do apoio num ponto de mundo, ou `null` quando
   * ela se apoia num topo que não é o chão (tronco, pedra, lâmina): nivelada.
   * `(fx, fz)`: para onde olha; `salto`: altura do pulo (u);
   * `apoios`: as patas de quem não as tem onde o porte diz (u).
   */
  quadro(dt: number, chao: ((x: number, z: number) => number) | null, x: number, z: number, fx: number, fz: number, porte: number, salto = 0, apoios?: Apoios): void {
    const { frente, tras, lado } = apoios ? { frente: apoios.frente / porte, tras: apoios.tras / porte, lado: apoios.lado / porte } : DO_LOBO;
    const l = Math.hypot(fx, fz) || 1, ux = fx / l, uz = fz / l;
    let f = 0, d = 0, sobe = 0;
    if (chao) {
      // As patas ficam à distância delas ao longo do chão: no plano, mais perto.
      const e = porte / Math.hypot(1, this.rampaF), b = (lado + ALEM) * porte;
      const em = (a: number, s: number): number => chao(x + ux * e * a - uz * b * s, z + uz * e * a + ux * b * s);
      const fd = em(frente, 1), fe = em(frente, -1), td = em(-tras, 1), te = em(-tras, -1), peso = Math.max(0, 1 - salto / SALTO_NIVELA);
      f = prende((fd + fe - td - te) / (2 * e * (frente + tras))) * peso;
      d = prende((fd + td - fe - te) / (4 * b)) * peso;
      sobe = Math.max(((fd + fe) * tras + (td + te) * frente) / (2 * (frente + tras)) - chao(x, z), -VAO_DA_BARRIGA * porte) * peso;
    }
    const corte = !this.antes || Math.hypot(x - this.antes.x, z - this.antes.z) > SALTO_U;
    const k = corte ? 1 : 1 - Math.exp(-Math.max(0, dt) / INCLINA_S);
    this.rampaF += (f - this.rampaF) * k;
    this.rampaL += (d - this.rampaL) * k;
    this.plano += (sobe - this.plano) * k;
    this.antes = { x, z };
    this.chao.x = this.rampaF * ux - this.rampaL * uz;
    this.chao.z = this.rampaF * uz + this.rampaL * ux;
    // A rampa de lado que sobra para as pernas.
    const resta = Math.abs(this.rampaL) * (1 - TOMBA);
    this.chao.afasta = Math.min(1, DESNIVEL_MAX / Math.max(1e-6, 2 * lado * resta * this.noPlano));
    this.chao.acima = AGACHA * lado * porte * this.chao.afasta * resta;
  }

  /** O que o apoio soma à altura do chão no meio do corpo (u): o plano das patas, menos o que ela agacha para a pata de baixo alcançar. */
  get sobe(): number { return this.plano - this.chao.acima; }
  /** O giro (rad) que levanta a frente. */
  get frente(): number { return Math.atan(this.rampaF); }
  /** O giro (rad) que levanta a direita, depois do da frente: só a parte `TOMBA` da rampa. */
  get lado(): number { return Math.atan(TOMBA * this.rampaL * Math.cos(this.frente)); }
  /** Quanto do comprimento andado aparece no plano (1: sem inclinação). */
  get noPlano(): number { return Math.cos(this.frente); }
}
