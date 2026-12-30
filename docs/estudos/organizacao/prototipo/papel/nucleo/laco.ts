import { ETAPAS, FASES, type Gancho, type Ganchos, type Linha, type Passo, type Quadro, type Sistema } from './tipos.js';
export interface Medida { marca(fase: number): void; etapa(e: number, ms: number): void }
/** Compila a lista uma vez. Marca só onde a fase muda (as mesmas leituras de relógio de hoje); no quadro, só índice e chamada. */
export function percorrer(linhas: readonly Linha[], m: Medida, relogio: () => number): (q: Quadro) => void {
  const n = linhas.length, passos: Passo[] = [], fase = new Int8Array(n), etapa = new Int8Array(n).fill(-1);
  linhas.forEach(([f, p, e], i) => { passos.push(p); fase[i] = FASES.indexOf(f); if (e) etapa[i] = ETAPAS.indexOf(e); });
  return (q) => {
    let t = 0;
    for (let i = 0; i < n; i++) {
      if (etapa[i] >= 0) t = relogio();
      passos[i](q);
      if (etapa[i] >= 0) m.etapa(etapa[i], relogio() - t);
      if (i + 1 === n || fase[i + 1] !== fase[i]) m.marca(fase[i]);
    }
  };
}
/** Um gancho de todos, na ordem de nascer; as frases somem aqui, uma vez. */
export function chamar<K extends keyof Ganchos>(sistemas: readonly Sistema<unknown>[], k: K): (...a: Parameters<Extract<Ganchos[K], (...a: never[]) => void>>) => void {
  type A = Parameters<Extract<Ganchos[K], (...a: never[]) => void>>;
  const fs = sistemas.map((s) => s.ganchos[k] as Gancho<A>).filter((g): g is (...a: A) => void => typeof g === 'function');
  return (...a) => { for (const f of fs) f(...a); };
}
