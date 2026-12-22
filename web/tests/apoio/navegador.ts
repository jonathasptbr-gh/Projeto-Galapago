import { vi } from 'vitest';

/** `localStorage` de mentira, comum às "abas" do teste. */
export function armazenamentoFalso(inicial: Record<string, string> = {}): Map<string, string> {
  const dados = new Map(Object.entries(inicial));
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => dados.get(k) ?? null,
    setItem: (k: string, v: string) => { dados.set(k, v); },
    removeItem: (k: string) => { dados.delete(k); },
  });
  return dados;
}

/** Um elemento de mentira: o que os botões e painéis do jogo usam (`clicar()` chama os ouvintes). */
export function elementoFalso() {
  const ouvintes: Record<string, (() => void)[]> = {};
  const classes = new Set<string>();
  const el = {
    hidden: false, disabled: false, textContent: '', id: '', style: { setProperty: () => undefined } as Record<string, unknown>, dataset: {} as Record<string, string>,
    filhos: [] as unknown[],
    classList: {
      add: (...c: string[]) => c.forEach((x) => classes.add(x)),
      remove: (...c: string[]) => c.forEach((x) => classes.delete(x)),
      contains: (c: string) => classes.has(c),
      toggle: (c: string, on = !classes.has(c)) => { if (on) classes.add(c); else classes.delete(c); return on; },
    },
    addEventListener: (t: string, f: () => void) => { (ouvintes[t] ??= []).push(f); },
    querySelector: () => null, querySelectorAll: () => [], getAttribute: () => null, setAttribute: () => undefined,
    append: (...f: unknown[]) => { el.filhos.push(...f); },
    appendChild: (f: unknown) => { el.filhos.push(f); return f; },
    replaceChildren: (...f: unknown[]) => { el.filhos = f; },
    clicar: () => { for (const f of ouvintes.click ?? []) f(); },
  };
  return el;
}
export type ElementoFalso = ReturnType<typeof elementoFalso>;
