// O que todos usam: quem avisa, quem troca a janela, quem prepara a seguinte e as marcas do registro. Sem three nem DOM: roda em Node.
import type { Avisar, Avisos, Janela, Preparo, Resposta, Salto, Sistema } from './tipos.ts';

/** O índice da fase (`F.x`) e o da etapa (`E.x`) no registro de desempenho. */
export interface Marcas { fase(f: number): void; etapa(e: number): void }
/** `fase` também zera o relógio das etapas: os lugares onde hoje ele recomeça (main 4298, 4354) vêm logo depois de uma. */
export function criarMarcas(registro: { marca(f: number): void; etapa(e: number, ms: number): void }, relogio: () => number): Marcas {
  const s = { t: 0 };
  return {
    fase(f) { registro.marca(f); s.t = relogio(); },
    etapa(e) { const t = relogio(); registro.etapa(e, t - s.t); s.t = t; },
  };
}

/** Todos ouvem, na ordem de nascer. Aviso feito dentro de aviso espera o atual chegar ao último. */
export function criarAvisador(sistemas: () => readonly Sistema[]): Avisar {
  const fila: (() => void)[] = [];
  const s = { andando: false };
  function avisar<T extends keyof Avisos>(tipo: T, aviso: Avisos[T]): void {
    fila.push(() => {
      for (const { mudou } of sistemas()) {
        const resposta: Resposta<Avisos[T]> = mudou[tipo];
        if (typeof resposta === 'function') resposta(aviso);
      }
    });
    if (s.andando) return;
    s.andando = true;
    // O `finally` solta a fila: uma resposta que quebra não cala os avisos seguintes, nem os repete.
    try { for (let f = fila.shift(); f; f = fila.shift()) f(); } finally { s.andando = false; fila.length = 0; }
  }
  return {
    janela: (a) => avisar('janela', a), salto: (a) => avisar('salto', a), relevo: (a) => avisar('relevo', a),
    queimada: (a) => avisar('queimada', a), copas: (a) => avisar('copas', a), lajes: (a) => avisar('lajes', a),
  };
}

/** A janela que o `Preparo` já completou; `null` enquanto faltar parte. */
export function janelaPronta(em: Preparo): Janela | null {
  const { mapa, mundo, superficie, agua, fogo } = em;
  return mundo && superficie && agua && fogo ? { origem: { x: mapa.origem[0], y: mapa.origem[1] }, mapa, mundo, superficie, agua, fogo } : null;
}
/** Uma etapa por quadro, na ordem de nascer; acabada a volta, recomeça se um aviso pôs `null` numa parte. */
export function criarPreparador(sistemas: () => readonly Sistema[], em: Preparo) {
  const comQuem = sistemas().filter((x) => x.preparar), s = { i: 0 };
  return {
    em,
    passo(): void {
      if (s.i === comQuem.length && !janelaPronta(em)) s.i = 0;
      if (s.i < comQuem.length) comQuem[s.i++].preparar?.(em);
    },
    /** Todos já prepararam e nenhuma parte foi invalidada depois. */
    pronta: (): Janela | null => (s.i === comQuem.length ? janelaPronta(em) : null),
  };
}

/** A ordem de hoje (coordenador_fila 1655-1659): `rebase` de todos, a janela nova no lugar, `janela` de todos, e só então `salto`. */
export function trocarJanela(p: {
  sistemas: readonly Sistema[]; avisar: Avisar; antes: Janela; agora: Janela; salto: Salto | null; por(j: Janela): void;
}): void {
  const { antes, agora } = p;
  for (const x of p.sistemas) x.rebase?.(agora.origem.x - antes.origem.x, agora.origem.y - antes.origem.y);
  p.por(agora);
  p.avisar.janela({ antes, agora });
  if (p.salto) p.avisar.salto(p.salto);
}
