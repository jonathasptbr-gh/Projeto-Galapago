import { type Vec2, normalized } from './vec';

export const AO_ALCANCE = 110;

export interface EventoGesto {
  gesto?: string;
  alvo?: Vec2;
  pontos_mundo?: Vec2[];
  vetor?: Vec2;
}

export interface Comando {
  acao: string;
  alvo: Vec2;
  pontos: Vec2[];
  direcao: Vec2;
  alcance: number;
  gesto: string;
}

export function traduzir(ev: EventoGesto, mapa: Record<string, string>): Comando | null {
  const g = ev.gesto ?? '';
  let acao = '';
  if (g === 'toque' || g === 'toque_duplo' || g === 'trajetoria') acao = mapa[g] ?? '';
  else if (g === 'segurar_inicio') acao = mapa.segurar ?? 'segurar';
  else if (g === 'segurar_fim') acao = 'soltar_segurar';
  else return null;
  if (!acao) return null;
  return {
    gesto: g,
    alvo: ev.alvo ?? { x: 0, y: 0 },
    pontos: ev.pontos_mundo ?? [],
    direcao: normalized(ev.vetor ?? { x: 0, y: 0 }),
    alcance: AO_ALCANCE,
    acao,
  };
}
