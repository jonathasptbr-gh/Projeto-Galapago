/**
 * O PESO DO CORPO (docs/guias/peso.md): o animal grande não gira no próprio eixo, faz um arco que cresce com a velocidade, e
 * correndo demora a pegar e a frear. Aqui não se sabe que animal é; sem as medidas, nada disto roda. Lógica pura, em metros.
 */
import { clamp, smoothstep } from './rng';
import { GRAU, angle, fromAngle, sub, wrapPi, type Vec2 } from './vec';

/** O arco com que ele vira: o raio a passo lento (m), quanto ele cresce por m/s, a quanto do ponto do jogo fica o meio das patas de trás (m), e, parado, o raio dos passos curtos em volta (m) e quantos graus por segundo ele gira neles. */
export interface DadosDaCurva {
  readonly raio_m: number;
  readonly por_m_s: number;
  readonly garupa_m: number;
  readonly parado_m: number;
  readonly parado_graus_s: number;
}
/** Acima do trote: quanto ele ganha e quanto perde de velocidade por segundo (m/s²). */
export interface DadosDaInercia {
  readonly pega_m_s2: number;
  readonly freia_m_s2: number;
}

/** O arco que não passa encolhe até caber: as partes dele que se tentam, antes de virar como der. */
const ENCOLHE = [1, 0.65, 0.4] as const;
/** Em quantos pedaços o arco se confere, e o menor ângulo (rad) que é curva. */
const PEDACOS = 4, CURVA = 0.25;
/** Por virar mais que isto (rad), se a água funda não deixa o arco passar por um lado, ele tenta o outro. */
const OUTRO_LADO = 2.1;
/** Andando, ele se vira até tantas vezes o que se vira parado. */
const GIRA_MAIS = 3;
/** Correndo, a curva fechada o freia: de que ângulo a que ângulo (rad) entre o rumo e o que se pede, e quanto lhe resta. */
const FREIA_DE = 0.6, FREIA_ATE = 1.9, NA_CURVA = 0.5;
/** Chegando ao fim do caminho ele não vai abaixo disto (m/s). */
const CHEGA = 0.35;
/** Em quanto tempo (s) o corpo se baixa ao frear, e se ergue (~63 %). */
const BAIXA_S = 0.12;

/** O raio do arco (m) a `vel` (m/s). */
export const raioDoArco = (c: DadosDaCurva, vel: number): number => c.raio_m + c.por_m_s * Math.max(vel, 0);
/** Quanto ele ainda anda (m) até parar. */
export const paraEm = (i: DadosDaInercia, vel: number): number => (vel * vel) / (2 * i.freia_m_s2);

/** Partindo parado, ele ainda dá os passos curtos em volta com isto (rad) por virar; e a velocidade deles (m/s). */
export const AINDA_VIRA = 0.9;
export const passosEmVolta = (c: DadosDaCurva): number => c.parado_graus_s * GRAU * c.parado_m;

/** O corpo vai atrás da cabeça: andando `andou` (m) para `rumo`, a garupa segue por onde ele passou, sem virar mais depressa do que o peso deixa. */
export function segueACabeca(c: DadosDaCurva, olhar: Vec2, rumo: Vec2, andou: number, dt: number): Vec2 {
  const a = angle(olhar), teto = GIRA_MAIS * c.parado_graus_s * GRAU * dt;
  return fromAngle(a + clamp(wrapPi(angle(rumo) - a) * (1 - Math.exp(-andou / c.garupa_m)), -teto, teto));
}

/** O raio (m) com que ele vai de `rumo` a `alvo` (m, a partir dele): o do arco, ou menor se ele não passa (`livre`) ou se, `fecha`, o alvo está dentro dele. Negativo: pelo lado mais comprido, se o outro não passa e é caso disso (`outro`). 0: vira como der. */
export function raioQueCabe(c: DadosDaCurva, vel: number, rumo: Vec2, alvo: Vec2, fecha: boolean, livre: (de: Vec2, ate: Vec2) => boolean, outro: () => boolean = () => false): number {
  const longe = Math.hypot(alvo.x, alvo.y), falta = wrapPi(angle(alvo) - angle(rumo)), a = Math.abs(falta), cheio = raioDoArco(c, vel);
  if (a < CURVA || longe < 1e-6) return cheio;
  // O círculo que toca o rumo e passa pelo alvo: menor que o dele, ele giraria em volta do alvo sem chegar.
  const ate = fecha && a <= Math.PI / 2 + 0.05 ? Math.min(cheio, longe / (2 * Math.sin(a))) : cheio;
  const passa = (vira: number, r: number): boolean => {
    let p: Vec2 = { x: 0, y: 0 }, t = angle(rumo);
    for (let i = 0; i < PEDACOS; i++) {
      const d = (vira / PEDACOS) / 2, corda = 2 * r * Math.sin(Math.abs(d)), q = { x: p.x + Math.cos(t + d) * corda, y: p.y + Math.sin(t + d) * corda };
      if (!livre(p, q)) return false;
      p = q;
      t += 2 * d;
    }
    return true;
  };
  for (const k of ENCOLHE) if (passa(falta, ate * k)) return ate * k;
  // Junto da árvore ele não troca de lado: a cada passo o outro voltaria a caber.
  if (a > OUTRO_LADO && outro()) for (const k of ENCOLHE) if (passa(falta - Math.sign(falta) * 2 * Math.PI, ate * k)) return -ate * k;
  return 0;
}

/** A velocidade do pesado, de um passo ao outro. */
export class Peso {
  /** A que ele já pegou (m/s); `null`, a do corpo no passo. */
  private vel: number | null = null;
  private usou = false;
  /** Quanto ele freia agora (0 a 1): o corpo se baixa. */
  freia = 0;
  /** O passo se inverteu contra o corpo, escorregando num tronco: ele quase para e se vira. */
  deCostas = false;

  /** No fim do passo: quem não pediu velocidade a este peso recomeça da do corpo. `vel`: a de agora (m/s). */
  passo(dt: number, i: DadosDaInercia | undefined, vel: number, antes: number, trote: number, barrado: boolean, noAr: boolean): void {
    // (no ar ele guarda a que tinha: a do pulo é outra)
    if (!this.usou && !noAr) this.vel = null;
    // Parou no que o barra: dali ele pega a corrida de novo.
    else if (barrado && this.vel !== null) this.vel = Math.min(this.vel, trote);
    this.usou = false;
    const perde = i && dt > 0 && antes > trote * 1.05 ? clamp((antes - vel) / dt / i.freia_m_s2, 0, 1) : 0;
    this.freia += (perde - this.freia) * (1 - Math.exp(-dt / BAIXA_S));
  }
  /** Ele já pegou a corrida? `trote` em m/s. */
  corre(trote: number): boolean {
    return this.vel !== null && this.vel > trote * 1.1;
  }
  largar(): void {
    this.vel = null;
    this.freia = 0;
    this.deCostas = false;
  }
  /** A velocidade (m/s) deste passo para a que se `pede`: até o `trote`, na hora; acima dele, aos poucos. `tem`: a do corpo. */
  rumoA(i: DadosDaInercia, pede: number, tem: number, trote: number, dt: number): number {
    const de = this.vel ?? tem;
    this.usou = true;
    const perde = de - i.freia_m_s2 * dt;
    return (this.vel = pede > de ? Math.min(pede, Math.max(de, Math.min(pede, trote)) + i.pega_m_s2 * dt) : perde > Math.max(pede, trote) ? perde : pede);
  }
}

/** Correndo, o que lhe resta da velocidade com o rumo a `falta` (rad) do que se pede. */
export const naCurva = (falta: number): number => 1 - (1 - NA_CURVA) * smoothstep(FREIA_DE, FREIA_ATE, Math.abs(falta));
/** A mais depressa (m/s) que ele pode ir com `resta` (m) de caminho, para parar no fim. */
export const atePararEm = (i: DadosDaInercia, resta: number): number => Math.max(CHEGA, Math.sqrt(2 * i.freia_m_s2 * Math.max(resta, 0)));
/** Quanto falta (rad) do rumo `de` ao ponto `para`, visto de `base`. */
export const faltaVirar = (de: Vec2, base: Vec2, para: Vec2): number => wrapPi(angle(sub(para, base)) - angle(de));
