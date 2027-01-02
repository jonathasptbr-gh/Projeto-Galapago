/**
 * A ALTURA DO VOO NA TELA: de longe a câmera não tem perspectiva, e sobe junto com quem voa alto. O que mostra a altura é ela crescer na
 * imagem, a vista abrir e ela sair do lugar dela enquanto sobe ou desce. Lógica pura; quem usa é o sistema da câmera.
 */
import { clamp, clamp01, smoothstep } from './rng';
import type { DadosDoVoo } from './voo';

/** O que o voo dá à vista: quanto ela vai acima do voo comum (m), quanto está no alto, de 0 (no voo comum) a 1 (no teto), e quanto já saiu de rente ao chão (0 a 1). */
export interface VooNaVista { readonly sobe: number; readonly noAlto: number; readonly solta: number }

/** No teto: quantas vezes maior ela aparece, de longe e na pinça mais perto, e quantas vezes mais mapa a vista mostra de ponta a ponta. */
export const NO_TETO = { longe: 1.6, perto: 1.4, abre: 1.05 };
/** A asa aberta toma no máximo isto da largura da tela. */
const ASA_NA_TELA = 0.96;

/** Abaixo da primeira altura sobre o chão logo embaixo (m), conta o que houver de menos, ele ou a região; acima da segunda, só a região: o morro e a vala que passam lá embaixo não mudam nada. */
const SO_REGIAO_M = [2.4, 5.5] as const;
/** A partida macia do crescer: com isto do caminho até o teto, ele já vai pela metade do passo. */
const PARTIDA = 0.15;

/** A altura (m) que se mostra de quem voa a `altitude`, com o `chao` embaixo e o chão `medio` da região. */
export function alturaNaVista(altitude: number, chao: number, medio: () => number, { cruza_m: [baixa] }: Pick<DadosDoVoo, 'cruza_m'>): number {
  const ali = altitude - chao;
  // No voo comum e rente, não há o que mostrar, e a média não se lê.
  if (ali <= baixa) return ali;
  const regiao = altitude - medio(), menos = Math.min(ali, regiao);
  return menos + (regiao - menos) * smoothstep(...SO_REGIAO_M, ali);
}

/** Quanto (0 a 1) ela está no alto: nada até a altura mínima do voo, quase nada no planeio comum, tudo no teto. */
export function quantoNoAlto(altura: number, { cruza_m: [baixa], teto_m }: Pick<DadosDoVoo, 'cruza_m' | 'teto_m'>): number {
  const u = clamp01((altura - baixa) / (teto_m - baixa));
  return (u * u * (1 + PARTIDA)) / (u + PARTIDA);
}

/** Quantas vezes maior ela aparece no teto: pela pinça (`aproxima`, 0 a 1), e até a asa caber na tela, de que ela toma `asa` da largura no tamanho de verdade. */
export function cresceNoTeto(aproxima: number, asa: number): number {
  return Math.max(1, Math.min(NO_TETO.longe + (NO_TETO.perto - NO_TETO.longe) * aproxima, ASA_NA_TELA / asa));
}

/** O crescer e o abrir amaciam o degrau do chão neste tempo (s). */
const MACIA_S = 0.18;
/** Até onde (fração da meia tela) ela sai do lugar, subindo e descendo: de longe e no zoom mais perto, onde a mola da câmera já a deixa ir mais. */
const SAI = { cima: [0.3, 0.12], baixo: [0.11, 0.05] } as const;
/** Parada na altura, ela volta ao lugar neste tempo (s); a esta velocidade (m/s) subindo ou descendo, a volta já leva o dobro. */
const VOLTA_S = 1.5, FIRME_M_S = 0.3;
/** Mais que isto (m) num quadro não é voo: é ela em outro lugar. */
const SALTO_M = 2;

/** A vista de agora: quantos metros do mundo são meia tela, na vertical, e quanto a pinça aproximou (0 a 1). */
export interface MeiaTela { readonly metros: number; readonly aproxima: number }

export class AlturaNaVista {
  /** Quanto ela está no alto, amaciado (0 a 1). */
  noAlto = 0;
  /** Quanto a vista a deixa ir acima (positivo) ou abaixo do lugar dela (m). */
  sai = 0;
  /** Quanto ela vai acima do voo comum, amaciado (m): o chão da região fica isso mais longe da vista. */
  acima = 0;
  private sobe = 0;

  /** `voo` nulo: no chão. `surgiu`: ela apareceu ali agora. */
  quadro(dt: number, voo: VooNaVista | null, meia: MeiaTela, surgiu = false): void {
    // Só acima do voo comum a câmera sobe com ela: o planeio dele não a tira do lugar.
    const { sobe, noAlto: alvo } = voo ?? { sobe: 0, noAlto: 0 }, andou = sobe - this.sobe;
    this.sobe = sobe;
    if (surgiu) { this.noAlto = alvo; this.acima = sobe; this.sai = 0; return; }
    if (!(dt > 0)) return;
    const k = 1 - Math.exp(-dt / MACIA_S);
    this.noAlto += (alvo - this.noAlto) * k;
    this.acima += (sobe - this.acima) * k;
    if (this.noAlto < 1e-4 && !alvo) this.noAlto = 0;
    const vel = Math.abs(andou) < SALTO_M ? andou / dt : 0;
    this.sai *= Math.exp(-dt / (VOLTA_S * (1 + Math.abs(vel) / FIRME_M_S)));
    const [longe, perto] = vel > 0 ? SAI.cima : SAI.baixo, ate = (longe + (perto - longe) * meia.aproxima) * meia.metros;
    // Indo para onde já saiu, cada vez menos; voltando, inteiro.
    this.sai += vel * dt * (1 - clamp((this.sai * Math.sign(vel)) / ate, 0, 1) ** 2);
    if (Math.abs(this.sai) < 1e-4) this.sai = 0;
  }
}
