import type { Vec2 } from './vec';

export interface EventoGesto {
  gesto?: string;
  alvo?: Vec2;
  pontos_mundo?: Vec2[];
}

export interface Comando {
  acao: string;
  alvo: Vec2;
  pontos: Vec2[];
}

/**
 * Gesto → comando do corpo, pela tabela `mapa` de `gestos.json`. O toque e a
 * trajetória o `main` trata antes (marca e traço ao vivo); aqui chegam o toque
 * duplo e o segurar.
 */
export function traduzir(ev: EventoGesto, mapa: Record<string, string>): Comando | null {
  const g = ev.gesto ?? '';
  let acao = '';
  if (g === 'toque_duplo') acao = mapa[g] ?? '';
  else if (g === 'segurar_inicio') acao = mapa.segurar ?? 'segurar';
  else if (g === 'segurar_fim') acao = 'soltar_segurar';
  else return null;
  if (!acao) return null;
  return {
    alvo: ev.alvo ?? { x: 0, y: 0 },
    pontos: ev.pontos_mundo ?? [],
    acao,
  };
}
