import { vi } from 'vitest';

/** Um elemento da página, só com o que a entrada usa. */
class Elemento extends EventTarget {
  hidden = true;
  readonly tagName = 'DIV';
  readonly capturados: number[] = [];
  private readonly classes = new Set<string>();
  readonly classList = {
    toggle: (c: string, liga = !this.classes.has(c)): void => void (liga ? this.classes.add(c) : this.classes.delete(c)),
    contains: (c: string): boolean => this.classes.has(c),
  };
  setPointerCapture(id: number): void {
    this.capturados.push(id);
  }
}
type Dados = Record<string, unknown> & { timeStamp?: number };

/** A página de mentira, com o relógio na mão: `window`, `document` e os elementos por id, que recebem os eventos do teste. */
export function abrirPagina() {
  const relogio = { ms: 1000 }, elementos = new Map<string, Elemento>(), fila: (() => void)[] = [];
  const elemento = (id: string): Elemento => {
    if (!elementos.has(id)) elementos.set(id, new Elemento());
    return elementos.get(id)!;
  };
  const documento = Object.assign(new Elemento(), {
    visibilityState: 'visible', body: new Elemento(), documentElement: new Elemento(), getElementById: elemento,
  });
  const janela = Object.assign(new Elemento(), { setTimeout: (f: () => void) => fila.push(f) });
  vi.stubGlobal('window', janela);
  vi.stubGlobal('document', documento);
  vi.stubGlobal('HTMLElement', Elemento);
  vi.stubGlobal('Element', Elemento);
  vi.stubGlobal('matchMedia', () => ({ matches: false }));
  vi.spyOn(performance, 'now').mockImplementation(() => relogio.ms);

  function mandar(alvo: EventTarget, tipo: string, dados: Dados = {}): Event {
    const e = new Event(tipo, { cancelable: true });
    for (const [k, value] of Object.entries({ timeStamp: relogio.ms, ...dados })) Object.defineProperty(e, k, { value });
    alvo.dispatchEvent(e);
    return e;
  }
  return {
    relogio, elemento, documento, janela, mandar,
    /** `atraso`: há quantos ms o dedo se mexeu, se a fila demorou a chegar a ele. */
    dedo(alvo: EventTarget, tipo: 'down' | 'move' | 'up' | 'cancel', id: number, x: number, y: number, mais: Dados & { atraso?: number } = {}): void {
      mandar(alvo, `pointer${tipo}`, { pointerId: id, pointerType: 'touch', button: 0, buttons: 1, clientX: x, clientY: y, timeStamp: relogio.ms - (mais.atraso ?? 0), ...mais });
    },
    tecla: (tipo: 'down' | 'up', code: string): void => void mandar(janela, `key${tipo}`, { code, repeat: false, target: documento.body }),
    aba(estado: 'visible' | 'hidden'): void {
      documento.visibilityState = estado;
      mandar(documento, 'visibilitychange');
    },
    /** O que esperava a fila de eventos. */
    esvaziarFila: (): void => fila.splice(0).forEach((f) => f()),
  };
}
