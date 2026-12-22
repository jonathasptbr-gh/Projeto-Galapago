import type { ObjetoMapa } from './mundo';
import type { Vec2 } from './vec';

/** Alvo que reage ao golpe (criatura, boneco de teste): posição, raio e empurrão. */
export interface AlvoReativo {
  pos: Vec2;
  raio: number;
  alvoVisivel?(): boolean;
  empurrar?(dir: Vec2, forca: number): void;
}

export interface Alvo {
  id: string;
  tipo: string;
  pos: Vec2;
  raio: number;
  travavel: boolean;
  dados: ObjetoMapa | AlvoReativo;
}

export interface MundoCentro {
  centro(c: { x: number; y: number }): Vec2;
}

export function montar(objetos: ObjetoMapa[], reativos: AlvoReativo[], mundo: MundoCentro): Alvo[] {
  const out: Alvo[] = [];
  for (const o of objetos) {
    const c = { x: o.celula[0], y: o.celula[1] };
    const pos = mundo.centro(c);
    out.push({
      id: `${o.tipo}:${c.x},${c.y}`,
      tipo: o.tipo ?? '',
      pos: { x: pos.x, y: pos.y + 6 },
      raio: 14,
      // B34: objeto do mapa (árvore, tronco, ponto de interesse) NÃO é alvo da
      // rota — a árvore é só obstáculo. Antes `o.tipo === 'arvore'` punha uma
      // marca de batida em cada árvore que a rota roçava ("atacava" a árvore).
      travavel: false,
      dados: o,
    });
  }
  reativos.forEach((a, i) => {
    out.push({
      id: `reativo:${i}`,
      tipo: 'reativo',
      pos: { ...a.pos },
      raio: a.raio,
      travavel: visivel(a),
      dados: a,
    });
  });
  return out;
}

export function sincronizar(out: Alvo[], reativos: AlvoReativo[]): void {
  let n = 0;
  for (const a of out) {
    if (a.tipo === 'reativo') {
      if (n < reativos.length) {
        a.pos = { ...reativos[n].pos };
        a.travavel = visivel(reativos[n]);
        n++;
      }
    }
  }
}

function visivel(dados: unknown): boolean {
  if (!dados || typeof dados !== 'object') return false;
  const d = dados as AlvoReativo;
  if (typeof d.alvoVisivel === 'function') return d.alvoVisivel();
  return true;
}

/**
 * O índice por id de cada lista de alvos, montado na primeira busca. A lista é
 * trocada inteira por `montar` (o `sincronizar` só mexe nos campos dos alvos);
 * o tamanho confere quem acrescente ou tire no lugar.
 */
const INDICES = new WeakMap<readonly Alvo[], { n: number; ids: Map<string, Alvo> }>();

export function porId(out: Alvo[], id: string): Alvo | null {
  let ix = INDICES.get(out);
  if (ix === undefined || ix.n !== out.length) {
    ix = { n: out.length, ids: new Map() };
    // Id repetido: vale o primeiro.
    for (const a of out) if (!ix.ids.has(a.id)) ix.ids.set(a.id, a);
    INDICES.set(out, ix);
  }
  return ix.ids.get(id) ?? null;
}

export function posDe(out: Alvo[], id: string): Vec2 {
  return porId(out, id)?.pos ?? { x: 0, y: 0 };
}

export function empurrar(out: Alvo[], id: string, dir: Vec2, forca: number): boolean {
  const a = porId(out, id);
  if (!a || !reage(a)) return false;
  const dados = a.dados as AlvoReativo;
  if (typeof dados.empurrar !== 'function') return false;
  dados.empurrar(dir, forca);
  return true;
}

export function reage(a: Alvo): boolean {
  const dados = a.dados as AlvoReativo;
  if (!dados || typeof dados.empurrar !== 'function') return false;
  if (typeof dados.alvoVisivel === 'function') return dados.alvoVisivel();
  return true;
}
