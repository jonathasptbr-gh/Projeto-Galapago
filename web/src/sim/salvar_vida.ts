/**
 * SALVAR A VIDA (E5c do esqueleto, 2026-12-17). Regra pura: o formato do save
 * da vida inteira, a gravação em texto e a leitura que nunca quebra o jogo.
 * Conceito: `docs/conceito/nucleo.md#esqueleto-jogável` (Salvar a vida).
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
import type { EstadoCiclo } from './fases';
import type { EstadoNecessidades } from './necessidades';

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

export function serializarVida(v: VidaSalva): string {
  return JSON.stringify(v);
}

const finito = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const objeto = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);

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
  if (!objeto(bruto)) return { vida: null, motivo: 'save corrompido (não é objeto)' };
  if (bruto.versao !== VERSAO_VIDA) return { vida: null, motivo: `save de outra versão (${String(bruto.versao)}; esta lê ${VERSAO_VIDA})` };
  const s = bruto.sobrevivencia;
  if (!objeto(s) || !objeto(s.necessidades) || !objeto(s.ciclo)) return { vida: null, motivo: 'save corrompido (sobrevivência)' };
  const n = s.necessidades;
  for (const k of ['fome', 'sede', 'sono', 'vida'] as const) if (!finito(n[k])) return { vida: null, motivo: `save corrompido (${k})` };
  if (!finito(s.ciclo.idadeDias)) return { vida: null, motivo: 'save corrompido (idade)' };
  if (!finito(s.afinidade)) return { vida: null, motivo: 'save corrompido (afinidade)' };
  if (!finito(bruto.relogioS) || bruto.relogioS < 0) return { vida: null, motivo: 'save corrompido (relógio)' };
  const p = bruto.posicao;
  const posicao: PosicaoSalva | null =
    objeto(p) && finito(p.semente) && finito(p.origemX) && finito(p.origemZ) && finito(p.x) && finito(p.z) && finito(p.olharX) && finito(p.olharZ)
      ? { semente: p.semente, origemX: p.origemX, origemZ: p.origemZ, x: p.x, z: p.z, olharX: p.olharX, olharZ: p.olharZ }
      : null;
  const recusas: Record<string, number> = {};
  if (objeto(s.recusas)) for (const [k, g] of Object.entries(s.recusas)) if (finito(g)) recusas[k] = g;
  return {
    vida: {
      versao: VERSAO_VIDA,
      sobrevivencia: {
        necessidades: {
          fome: n.fome as number, sede: n.sede as number, sono: n.sono as number, vida: n.vida as number,
          venenoS: finito(n.venenoS) ? n.venenoS : 0, queimaduraS: finito(n.queimaduraS) ? n.queimaduraS : 0, apagada: n.apagada === true,
        },
        ciclo: s.ciclo as unknown as EstadoCiclo,
        afinidade: Math.min(1, Math.max(0, s.afinidade)),
        recusas,
        dormindo: s.dormindo === true,
        molhado: finito(s.molhado) ? Math.min(1, Math.max(0, s.molhado)) : 0,
      },
      relogioS: bruto.relogioS,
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
  const pct = (x: number): string => `${Math.round(x * 100)}%`;
  const n = v.sobrevivencia.necessidades;
  const c = v.sobrevivencia.ciclo;
  const pesos = Object.keys(c.pesos ?? {}).length;
  return [
    `VOLTOU: ${nomeFase} · DIA ${c.idadeDias.toFixed(1).replace('.', ',')}`,
    `VIDA ${pct(n.vida)} · FOME ${pct(n.fome)} · SEDE ${pct(n.sede)} · SONO ${pct(n.sono)}`,
    `ESCOLHAS ${c.escolhas?.length ?? 0} · PESOS ${pesos} · MUDANÇAS ${c.mudancas?.length ?? 0} · RECUSAS ${Object.keys(v.sobrevivencia.recusas).length}`,
    v.posicao ? 'NO MESMO LUGAR' : 'LUGAR: INÍCIO',
  ].join('\n');
}
