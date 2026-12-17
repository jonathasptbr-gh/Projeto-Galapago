/**
 * R11 — FLORES NO VENTO: o estado do botão de ⚙ › TESTES DA VERSÃO e o
 * uniform que ele move (o MESMO objeto na camada `flores` da grama e na
 * rasteira do cenário vivo). A conta mora em `sim/flor_vento`.
 *
 * - ON: a flor das manchas balança com a brisa como o capim da mesma altura
 *   no mesmo ponto, e o sopro do bote chega pela mola rápida do B41;
 * - OFF (como antes): a rasteira do cenário vivo fica parada e a flor da
 *   grama volta ao sopro em crista do B38.
 */
export const FLORES_VENTO = { ligado: true };

/** 1 = ligado, 0 = desligado (`FLORES_VENTO.ligado`). */
export const uFloresNoVento = { value: 1 };

export function definirFloresNoVento(on: boolean): void {
  FLORES_VENTO.ligado = on;
  uFloresNoVento.value = on ? 1 : 0;
}
