/**
 * CALIBRAÇÃO (item 5) — o texto do painel `?calib=1` e os saltos de relógio.
 *
 * Puro: recebe o estado do relógio, do clima e o chão sob o animal e devolve
 * as linhas que o operador lê no celular para calibrar temperatura, neve,
 * chuva, vento e noite. O desenho (botões, caixa) fica em `calibracao_view.ts`.
 */

import type { EstadoTempo } from './tempo';
import type { EstadoClima } from './clima';
import { formatarHora } from './tempo';

const NOMES_SEMANA = ['lua nova', 'crescente', 'lua cheia', 'minguante'];

export interface ChaoCalibracao {
  neve: number;
  umidade: number;
  lama: number;
}

function f2(v: number): string {
  return (Number.isFinite(v) ? v : 0).toFixed(2);
}

function f1(v: number): string {
  return (Number.isFinite(v) ? v : 0).toFixed(1).replace('.', ',');
}

/**
 * Linhas do painel. `segundosReaisPorDia` converte a noite em minutos reais
 * (no ritmo 1×); `copaNeve` é a neve nas folhas (0..1), se houver árvore.
 */
export function linhasCalibracao(
  t: EstadoTempo,
  c: EstadoClima | null,
  chao: ChaoCalibracao | null,
  segundosReaisPorDia: number,
  copaNeve: number | null,
  forcado: string | null
): string[] {
  const semana = NOMES_SEMANA[t.semana] ?? `semana ${t.semana + 1}`;
  const noiteMin = ((1 - t.luz) * segundosReaisPorDia) / 60;
  const linhas = [
    `dia ${t.diaDaEstacao + 1}/${t.diasDaEstacao} ${t.nomeEstacao} · sem. ${t.semana + 1} (${semana}) · ${formatarHora(t.hora)}`,
    `sol ${Math.round(t.elevacaoSol)}° luz ${f2(t.luzSolar)} · lua: ${t.nomeFaseLua} ${f2(t.iluminacaoLua)}`,
    `nasce ${formatarHora(t.nascer)} põe ${formatarHora(t.porDoSol)} · noite ${f1(noiteMin)} min reais`,
  ];
  if (c) {
    linhas.push(
      `clima ${c.rotulo}${forcado ? ` [forçado ${forcado}]` : ' [plano]'} · ${f1(c.temperatura)} °C (relógio ${f1(t.temperatura)})`,
      `nuvem ${f2(c.nuvens)} chuva ${f2(c.chuva)} neve ${f2(c.neve)} vento ${f2(c.vento)} névoa ${f2(c.neblina)}`
    );
  }
  if (chao || copaNeve !== null) {
    const partes: string[] = [];
    if (chao) partes.push(`chão: neve ${f2(chao.neve)} úmido ${f2(chao.umidade)} lama ${f2(chao.lama)}`);
    if (copaNeve !== null) partes.push(`copa: neve ${f2(copaNeve)}`);
    linhas.push(partes.join(' · '));
  }
  return linhas;
}

/** Saltos dos botões, em segundos de jogo a somar ao relógio. */
export const SALTOS_CALIBRACAO = {
  hora: 3600,
  seisHoras: 6 * 3600,
  dia: 86400,
  semana: 7 * 86400,
} as const;

/**
 * Segundos de jogo até o mesmo instante da PRÓXIMA estação (dia e hora da
 * estação mantidos), para comparar a mesma cena nas quatro.
 */
export function saltoParaProximaEstacao(t: EstadoTempo): number {
  return t.diasDaEstacao * 86400;
}
