/**
 * SALVAR A VIDA (E5c do esqueleto, 2026-12-17). Regra pura: o formato do save
 * da vida inteira, a gravação em texto e a leitura que nunca quebra o jogo.
 * Guia: `docs/guias/criatura.md#salvar-a-vida-e5c`.
 *
 * Entra: vida, fome, sede, sono e estados (veneno, queimadura, apagada,
 * dormindo, molhada); fase e idade, as escolhas, os pesos, a vivência do dia,
 * da semana e do adulto e as mudanças das luas; afinidade e recusas; o relógio
 * do jogo; e a posição e o rumo dela na semente em que estava.
 * Não entra: caçadores e microfauna (voltam pela regra da janela), o que foi
 * comido no mundo (memória do mundo é músculo) e as opções de ⚙ (têm as
 * chaves delas). A morte apaga a vida guardada.
 *
 * Um save de outra versão do formato ou corrompido vira `null`, com o motivo:
 * quem chama começa uma vida nova e registra no console.
 */
import calendarioJson from '../../../dados/calendario.json';
import { SEGUNDOS_DIA } from './tempo';
import { luaValida, type EstadoCiclo, type TrocaDeLua } from './fases';
import type { EstadoNecessidades } from './necessidades';
import { ehRegistro, finito } from './cfg';
import { porcento } from './estatistica';
import { clamp01 } from './rng';

/** Chave única do `localStorage` (o número de versão também vai dentro). */
export const CHAVE_VIDA = 'galapago-vida-v1';
/** Versão do formato; mudou o formato, sobe aqui e na chave. */
export const VERSAO_VIDA = 1;
/** Segundos reais entre as gravações durante o jogo (mais `visibilitychange`/`pagehide`). */
export const INTERVALO_SALVAR_S = 4;

/** A parte da sobrevivência (`sobrevivencia.ts` exporta e restaura). */
export interface VidaSobrevivencia {
  necessidades: EstadoNecessidades;
  ciclo: EstadoCiclo;
  /** A afinidade de verdade (o valor travado pelo botão de teste não vai). */
  afinidade: number;
  recusas: Record<string, number>;
  dormindo: boolean;
  molhado: number;
  /** O painel da troca de lua aberto, esperando o SEGUIR (save antigo não tem). */
  lua?: TrocaDeLua | null;
}

/**
 * Posição (m, mundo) e rumo (vetor do olhar) na semente em que ela estava,
 * com o canto da janela (o mesmo que a URL guarda), para o boot montar a
 * janela em volta dela mesmo quando o PWA abre sem `?x=&z=`.
 */
export interface PosicaoSalva {
  semente: number;
  origemX: number;
  origemZ: number;
  x: number;
  z: number;
  olharX: number;
  olharZ: number;
}

export interface VidaSalva {
  versao: typeof VERSAO_VIDA;
  sobrevivencia: VidaSobrevivencia;
  /** `Tempo.segundos` do relógio do jogo (dia, hora, estação e lua saem dele). */
  relogioS: number;
  posicao: PosicaoSalva | null;
}

/**
 * O relógio negativo (o tempo voltou para antes do primeiro ano, R26) vai em
 * `relogioAntesS`, com o mesmo instante do ano, positivo, em `relogioS`: uma
 * versão antiga guardada no aparelho recusa o negativo e apagaria a vida.
 */
export function serializarVida(v: VidaSalva): string {
  if (!(v.relogioS < 0)) return JSON.stringify(v);
  const anoS = calendarioJson.escala.dias_por_mes * calendarioJson.escala.meses_por_ano * SEGUNDOS_DIA;
  return JSON.stringify({ ...v, relogioS: ((v.relogioS % anoS) + anoS) % anoS, relogioAntesS: v.relogioS });
}

/**
 * Lê o texto guardado. `vida: null` = começa uma vida nova; `motivo` diz por
 * quê (sem save não há motivo: é o caso normal).
 */
export function lerVida(texto: string | null): { vida: VidaSalva | null; motivo?: string } {
  if (texto === null || texto === '') return { vida: null };
  let bruto: unknown;
  try {
    bruto = JSON.parse(texto);
  } catch {
    return { vida: null, motivo: 'save corrompido (JSON inválido)' };
  }
  if (!ehRegistro(bruto)) return { vida: null, motivo: 'save corrompido (não é objeto)' };
  if (bruto.versao !== VERSAO_VIDA) return { vida: null, motivo: `save de outra versão (${String(bruto.versao)}; esta lê ${VERSAO_VIDA})` };
  const s = bruto.sobrevivencia;
  if (!ehRegistro(s) || !ehRegistro(s.necessidades) || !ehRegistro(s.ciclo)) return { vida: null, motivo: 'save corrompido (sobrevivência)' };
  const n = s.necessidades;
  for (const k of ['fome', 'sede', 'sono', 'vida'] as const) if (!finito(n[k])) return { vida: null, motivo: `save corrompido (${k})` };
  if (!finito(s.ciclo.idadeDias)) return { vida: null, motivo: 'save corrompido (idade)' };
  if (!finito(s.afinidade)) return { vida: null, motivo: 'save corrompido (afinidade)' };
  // Negativo vale: o tempo voltou para antes do primeiro ano (R26).
  if (!finito(bruto.relogioS)) return { vida: null, motivo: 'save corrompido (relógio)' };
  const p = bruto.posicao;
  const posicao: PosicaoSalva | null =
    ehRegistro(p) && finito(p.semente) && finito(p.origemX) && finito(p.origemZ) && finito(p.x) && finito(p.z) && finito(p.olharX) && finito(p.olharZ)
      ? { semente: p.semente, origemX: p.origemX, origemZ: p.origemZ, x: p.x, z: p.z, olharX: p.olharX, olharZ: p.olharZ }
      : null;
  const recusas: Record<string, number> = {};
  if (ehRegistro(s.recusas)) for (const [k, g] of Object.entries(s.recusas)) if (finito(g)) recusas[k] = g;
  return {
    vida: {
      versao: VERSAO_VIDA,
      sobrevivencia: {
        necessidades: {
          fome: n.fome as number, sede: n.sede as number, sono: n.sono as number, vida: n.vida as number,
          venenoS: finito(n.venenoS) ? n.venenoS : 0, queimaduraS: finito(n.queimaduraS) ? n.queimaduraS : 0, apagada: n.apagada === true,
          ...(finito(n.desmaioS) && n.desmaioS > 0 ? { desmaioS: n.desmaioS } : {}),
        },
        ciclo: s.ciclo as unknown as EstadoCiclo,
        afinidade: clamp01(s.afinidade),
        recusas,
        dormindo: s.dormindo === true,
        molhado: finito(s.molhado) ? clamp01(s.molhado) : 0,
        ...(luaValida(s.lua) ? { lua: s.lua } : {}),
      },
      relogioS: finito(bruto.relogioAntesS) && bruto.relogioAntesS < 0 ? bruto.relogioAntesS : bruto.relogioS,
      posicao,
    },
  };
}

/**
 * A posição guardada vale nesta semente e cai dentro da janela `origem`
 * (`largura` × `altura` células de 1 m)? Devolve o ponto local (m) ou `null`.
 */
export function posicaoNaJanela(p: PosicaoSalva | null, semente: number, origem: readonly [number, number], largura: number, altura: number): { x: number; z: number } | null {
  if (!p || p.semente !== semente) return null;
  const x = p.x - origem[0];
  const z = p.z - origem[1];
  return x >= 0 && z >= 0 && x < largura && z < altura ? { x, z } : null;
}

/** O que voltou, em uma linha (o botão RECARREGAR E CONFERIR mostra depois do recarregamento). */
export function resumoDaVida(v: VidaSalva, nomeFase: string): string {
  const n = v.sobrevivencia.necessidades;
  const c = v.sobrevivencia.ciclo;
  const pesos = Object.keys(c.pesos ?? {}).length;
  return [
    `VOLTOU: ${nomeFase} · DIA ${c.idadeDias.toFixed(1).replace('.', ',')}`,
    `VIDA ${porcento(n.vida)} · FOME ${porcento(n.fome)} · SEDE ${porcento(n.sede)} · SONO ${porcento(n.sono)}`,
    `ESCOLHAS ${c.escolhas?.length ?? 0} · PESOS ${pesos} · MUDANÇAS ${c.mudancas?.length ?? 0} · RECUSAS ${Object.keys(v.sobrevivencia.recusas).length}`,
    v.posicao ? 'NO MESMO LUGAR' : 'LUGAR: INÍCIO',
  ].join('\n');
}
