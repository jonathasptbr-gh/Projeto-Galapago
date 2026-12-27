/**
 * ESTILO2: os nomes dos estilos do passe final e os números da pintura, sem
 * DOM nem `three`. O MODO escolhe (`main.ts`): ARTÍSTICO → `pintura` (AC11a),
 * a cena pintada em 1/3 e ampliada pela xBR: manchas chapadas, poucos tons,
 * sombra fria e luz dourada, o longe em faixas mais claras
 * (`estilo_pintura.ts`); NATURAL → `normal`, o quadro sem estilo.
 */

export type NomeEstilo2 = 'normal' | 'pintura';

/** Os números da pintura. */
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
  /** Força da linha do contorno (o tom mais fundo do material, nunca preto): 0–1. */
  borda: number;
  /** Quanto a cor vem da paleta própria (1) ou da cor do jogo em degraus (0). */
  paleta: number;
}

export const PINTURA_PADRAO: Readonly<ParamPintura> = {
  raio: 2,
  tons: 6,
  frio: 0.2,
  quente: 0.25,
  longe: 0.5,
  borda: 0.75,
  paleta: 1,
};
