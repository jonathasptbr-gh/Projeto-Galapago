import { vi } from 'vitest';
/** Hash fundo de qualquer dado (números exatos, listas, objetos, mapas). */
export function h(v: unknown): string {
  let a = 0x811c9dc5, b = 0x1234567;
  const f = new Float64Array(1), u = new Uint32Array(f.buffer);
  const n = (x: number) => { f[0] = x === 0 ? 0 : x; a = Math.imul(a ^ u[0], 0x01000193); a = Math.imul(a ^ u[1], 0x01000193); b = (Math.imul(b, 31) + u[0] + Math.imul(u[1], 7)) | 0; };
  const s = (t: string) => { n(t.length); for (let i = 0; i < t.length; i++) n(t.charCodeAt(i)); };
  const go = (x: unknown): void => {
    if (x === undefined || x === null) return n(-77);
    if (typeof x === 'number') return n(x);
    if (typeof x === 'boolean') return n(x ? 1 : 2);
    if (typeof x === 'string') return s(x);
    if (typeof x === 'function') return;
    if (ArrayBuffer.isView(x) || Array.isArray(x)) { const l = x as ArrayLike<unknown>; n(l.length); for (let i = 0; i < l.length; i++) go(l[i]); return; }
    if (x instanceof Map) { for (const [k, w] of x) { go(k); go(w); } return; }
    if (x instanceof Set) { for (const k of x) go(k); return; }
    for (const k of Object.keys(x as object).sort()) { if ((x as Record<string, unknown>)[k] === undefined) continue; s(k); go((x as Record<string, unknown>)[k]); }
  };
  go(v);
  return (a >>> 0).toString(16) + (b >>> 0).toString(16);
}
export type Mods = Awaited<ReturnType<typeof frio>>;
/** Módulos novos: toda memória fria. */
export async function frio() {
  vi.resetModules();
  const preparo = await import('../../src/sim/mapa/preparo');
  const janela = await import('../../src/sim/mapa/janela');
  const plano = await import('../../src/sim/flora_plano');
  const montanha = await import('../../src/sim/mapa/montanha');
  const inicio = await import('../../src/sim/mapa/inicio');
  const formas = await import('../../src/sim/mapa/formacoes_montanha');
  const lugares = await import('../../src/sim/mapa/lugares_bioma');
  const trav = await import('../../src/sim/mapa/travessias_montanha');
  const est = await import('../../src/sim/mapa/estatico_janela');
  const hidro = await import('../../src/sim/mapa/hidrografia');
  const relevo = await import('../../src/sim/mapa/relevo');
  return { preparo, janela, plano, montanha, inicio, formas, lugares, trav, est, hidro, relevo };
}
export const prop = (campo: string, v: Record<string, unknown> | null | undefined): Record<string, string> =>
  Object.fromEntries(Object.entries(v ?? {}).map(([k, w]) => [`${campo}.${k}`, h(w)]));
