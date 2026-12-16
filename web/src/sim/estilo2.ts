/**
 * ESTILO2 (estudo do operador, 2026-12-16; `docs/ESTUDO-ESTILO2.md`) — lógica
 * pura, sem DOM nem `three`. Ficou o xBR, base do modo Artístico; a aquarela
 * e o chão pintado foram descartados pelo operador no mesmo dia e o código
 * deles saiu. Atrás do parâmetro de endereço `?estilo2=`; sem ele nada muda
 * no jogo.
 *
 * - `xbr`: o Pixel 1/3 com a ampliação xBR (nível 2) no lugar da crua;
 * - `pintura` (AC11a, `docs/ESTUDO-ARTISTICO.md`): o xBR sobre a cena
 *   pintada em 1/3 — manchas chapadas, poucos tons, sombra fria e luz
 *   dourada, o longe em faixas mais claras (`estilo_pintura.ts`);
 * - `normal`: o quadro de sempre (para comparar na mesma página).
 */

export type NomeEstilo2 = 'normal' | 'xbr' | 'pintura';

export const ESTILOS2: readonly NomeEstilo2[] = ['normal', 'xbr', 'pintura'];

/**
 * O estilo pedido no endereço. `null` sem o parâmetro (o jogo de sempre);
 * valor desconhecido vale `normal` (o estudo ligado, para trocar na página).
 */
export function estilo2DaUrl(busca: string): NomeEstilo2 | null {
  const v = new URLSearchParams(busca).get('estilo2');
  if (v === null) return null;
  return (ESTILOS2 as readonly string[]).includes(v) ? (v as NomeEstilo2) : 'normal';
}

/**
 * Os números da pintura, para as rodadas de gosto do operador
 * (`&pinta=raio,tons,frio,quente,longe,borda`; vazio = o padrão).
 */
export interface ParamPintura {
  /** Raio do filtro de manchas (Kuwahara) em texels do alvo de 1/3: 1–3. */
  raio: number;
  /** Degraus de valor (claro-escuro) na escala toda: 3–10. */
  tons: number;
  /** Quanto a sombra puxa para o azul-esverdeado frio: 0–1. */
  frio: number;
  /** Quanto a luz puxa para o dourado: 0–1. */
  quente: number;
  /** Força da perspectiva atmosférica (faixas do longe): 0–1. */
  longe: number;
  /** Escurecido da borda de forma (na cor dela, nunca preto): 0–0,5. */
  borda: number;
}

export const PINTURA_PADRAO: Readonly<ParamPintura> = {
  raio: 2,
  tons: 6,
  frio: 0.45,
  quente: 0.35,
  longe: 0.5,
  borda: 0.18,
};

const LIMITES: Record<keyof ParamPintura, [number, number, boolean]> = {
  raio: [1, 3, true],
  tons: [3, 10, true],
  frio: [0, 1, false],
  quente: [0, 1, false],
  longe: [0, 1, false],
  borda: [0, 0.5, false],
};

const ORDEM: readonly (keyof ParamPintura)[] = ['raio', 'tons', 'frio', 'quente', 'longe', 'borda'];

/** `&pinta=` do endereço sobre o padrão; valor ausente ou inválido fica o padrão, fora da faixa é preso nela. */
export function pinturaDaUrl(busca: string): ParamPintura {
  const r: ParamPintura = { ...PINTURA_PADRAO };
  const v = new URLSearchParams(busca).get('pinta');
  if (!v) return r;
  const partes = v.split(',');
  ORDEM.forEach((k, i) => {
    const s = partes[i]?.trim();
    if (!s) return;
    const n = Number(s);
    if (!Number.isFinite(n)) return;
    const [min, max, inteiro] = LIMITES[k];
    const x = Math.min(max, Math.max(min, n));
    r[k] = inteiro ? Math.round(x) : x;
  });
  return r;
}
