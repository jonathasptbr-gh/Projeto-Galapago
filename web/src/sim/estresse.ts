/**
 * TESTE DE LIMITES: as rodadas de cada estação viram um FPS com margem (puro).
 *
 * Cada estação é medida uma vez por rodada. O aparelho esquenta de uma rodada para a outra, e isso mexe em todas
 * as estações juntas: a conta separa o que é da estação, o que é da rodada e o que sobra, que é o ruído do teste.
 * Tudo em logaritmo, porque o calor tira uma PARTE do FPS, não uma quantidade fixa.
 */

const r1 = (v: number): number => Math.round(v * 10) / 10;
export const media = (v: readonly number[]): number => v.reduce((s, x) => s + x, 0) / v.length;

/** O t de Student de 95% (dois lados) por graus de liberdade, de 1 a 30; acima disso, 1,96. */
const T95 = [12.706, 4.303, 3.182, 2.776, 2.571, 2.447, 2.365, 2.306, 2.262, 2.228, 2.201, 2.179, 2.16, 2.145, 2.131,
  2.12, 2.11, 2.101, 2.093, 2.086, 2.08, 2.074, 2.069, 2.064, 2.06, 2.056, 2.052, 2.048, 2.045, 2.042];
export const t95 = (graus: number): number => (graus < 1 ? Infinity : T95[Math.floor(graus) - 1] ?? 1.96);

/** O FPS de uma estação numa rodada. */
export interface VisitaEstresse { estacao: string; rodada: number; fps: number }

export interface LinhaEstresse {
  estacao: string;
  /** A média das rodadas (geométrica): o número da estação. */
  fps: number;
  /** Com 95% de confiança o FPS está entre estes dois; `null` com uma rodada só. */
  faixa: [number, number] | null;
  /** O de cada rodada inteira, na ordem das rodadas. */
  rodadas: number[];
}

export interface ResumoEstresse {
  /** Da mais pesada para a mais leve. */
  estacoes: LinhaEstresse[];
  /** As rodadas que entraram na conta: as que mediram todas as estações. */
  rodadas: number[];
  /** Quanto uma visita varia sem motivo (%, desvio padrão do que sobra). */
  ruido_pct: number | null;
  /** A margem de cada estação (%, 95%): metade da largura da faixa. */
  margem_pct: number | null;
  /** O FPS de cada rodada em relação à primeira das que entraram (%): negativo, o aparelho ficou mais lento. */
  rodada_pct: number[];
}

/** `estacoes`: as do roteiro. Rodada em que falta alguma delas fica de fora; `null` sem nenhuma rodada inteira. */
export function resumirEstresse(visitas: readonly VisitaEstresse[], estacoes: readonly string[]): ResumoEstresse | null {
  const validas = visitas.filter((v) => v.fps > 0), ids = [...new Set(estacoes)];
  const de = (estacao: string, rodada: number): number | undefined => validas.find((v) => v.estacao === estacao && v.rodada === rodada)?.fps;
  const rodadas = [...new Set(validas.map((v) => v.rodada))].sort((a, b) => a - b).filter((r) => ids.every((id) => de(id, r) !== undefined));
  if (!rodadas.length || !ids.length) return null;
  const y = ids.map((id) => rodadas.map((r) => Math.log(de(id, r)!))), S = ids.length, R = rodadas.length;
  const daEstacao = y.map(media), geral = media(daEstacao), daRodada = rodadas.map((_, j) => media(y.map((l) => l[j])) - geral);
  // Com uma estação só não há como separar a rodada do ruído: o que varia entre as rodadas é tudo ruído.
  const graus = S > 1 ? (S - 1) * (R - 1) : R - 1;
  const sobra = y.reduce((s, l, i) => s + l.reduce((q, v, j) => q + (v - daEstacao[i] - (S > 1 ? daRodada[j] : 0)) ** 2, 0), 0);
  const desvio = graus > 0 ? Math.sqrt(sobra / graus) : null, margem = desvio === null ? null : (t95(graus) * desvio) / Math.sqrt(R);
  return {
    estacoes: ids.map((id, i): LinhaEstresse => ({
      estacao: id, fps: r1(Math.exp(daEstacao[i])),
      faixa: margem === null ? null : [r1(Math.exp(daEstacao[i] - margem)), r1(Math.exp(daEstacao[i] + margem))],
      rodadas: y[i].map((v) => r1(Math.exp(v))),
    })).sort((a, b) => a.fps - b.fps),
    rodadas,
    ruido_pct: desvio === null ? null : r1(100 * (Math.exp(desvio) - 1)),
    margem_pct: margem === null ? null : r1(100 * (Math.exp(margem) - 1)),
    rodada_pct: daRodada.map((d) => r1(100 * (Math.exp(d - daRodada[0]) - 1))),
  };
}
