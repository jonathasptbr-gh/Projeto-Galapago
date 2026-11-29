import type { ObjetoMapa } from './mundo';
import type { Vec2 } from './vec';

export interface AdversarioAlvo {
  pos: Vec2;
  raio: number;
  alvo_visivel?(): boolean;
  alvoVisivel?(): boolean;
  empurrar?(dir: Vec2, forca: number): void;
}

export interface Alvo {
  id: string;
  tipo: string;
  pos: Vec2;
  raio: number;
  travavel: boolean;
  dados: ObjetoMapa | AdversarioAlvo;
}

export interface MundoCentro {
  centro(c: { x: number; y: number }): Vec2;
}

export function montar(objetos: ObjetoMapa[], adversarios: AdversarioAlvo[], mundo: MundoCentro): Alvo[] {
  const out: Alvo[] = [];
  for (const o of objetos) {
    const c = { x: o.celula[0], y: o.celula[1] };
    const pos = mundo.centro(c);
    out.push({
      id: `${o.tipo}:${c.x},${c.y}`,
      tipo: o.tipo ?? '',
      pos: { x: pos.x, y: pos.y + 6 },
      raio: 14,
      travavel: o.tipo === 'arvore' || o.tipo === 'adversario',
      dados: o,
    });
  }
  adversarios.forEach((a, i) => {
    out.push({
      id: `adversario:${i}`,
      tipo: 'adversario',
      pos: { ...a.pos },
      raio: a.raio,
      travavel: visivel(a),
      dados: a,
    });
  });
  return out;
}

export function sincronizar(out: Alvo[], adversarios: AdversarioAlvo[]): void {
  let n = 0;
  for (const a of out) {
    if (a.tipo === 'adversario') {
      if (n < adversarios.length) {
        a.pos = { ...adversarios[n].pos };
        a.travavel = visivel(adversarios[n]);
        n++;
      }
    }
  }
}

function visivel(dados: unknown): boolean {
  if (!dados || typeof dados !== 'object') return false;
  const d = dados as AdversarioAlvo;
  if (typeof d.alvoVisivel === 'function') return d.alvoVisivel();
  if (typeof d.alvo_visivel === 'function') return d.alvo_visivel();
  return true;
}

export function porId(out: Alvo[], id: string): Alvo | null {
  return out.find((a) => a.id === id) ?? null;
}

export function posDe(out: Alvo[], id: string): Vec2 {
  return porId(out, id)?.pos ?? { x: 0, y: 0 };
}

export function empurrar(out: Alvo[], id: string, dir: Vec2, forca: number): boolean {
  const a = porId(out, id);
  if (!a || !reage(a)) return false;
  const dados = a.dados as AdversarioAlvo;
  if (typeof dados.empurrar !== 'function') return false;
  dados.empurrar(dir, forca);
  return true;
}

export function reage(a: Alvo): boolean {
  const dados = a.dados as AdversarioAlvo;
  if (!dados || typeof dados.empurrar !== 'function') return false;
  if (typeof dados.alvoVisivel === 'function') return dados.alvoVisivel();
  if (typeof dados.alvo_visivel === 'function') return dados.alvo_visivel();
  return true;
}
