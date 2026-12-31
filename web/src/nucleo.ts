/**
 * O que liga os sistemas ao jogo (`docs/guias/sistema.md`): quem monta o `jogo`, quem avisa e quem marca o tempo de cada
 * linha do quadro. Sem three nem DOM: roda em Node.
 */
import type { Avisar, Avisos, DoCentral, Jogo, Nascidos, Preparo, Quadro, Resposta, Sistema, Tela } from './sistemas/tipos';
import type { Vec2 } from './sim/vec';

/** O índice da fase (`F.x`) e o da etapa (`E.x`) no registro de desempenho. */
export interface Marcas {
  fase(f: number): void;
  etapa(e: number): void;
}
/** `fase` também recomeça o relógio das etapas. */
export function criarMarcas(registro: { marca(f: number): void; etapa(e: number, ms: number): void }, relogio: () => number): Marcas {
  let t = 0;
  return {
    fase(f) {
      registro.marca(f);
      t = relogio();
    },
    etapa(e) {
      const agora = relogio();
      registro.etapa(e, agora - t);
      t = agora;
    },
  };
}

/** Todos ouvem, na ordem de nascer. O aviso feito dentro de outro espera esse chegar ao último. A resposta que quebra não cala ninguém: o primeiro erro sai no fim. */
export function criarAvisador(sistemas: () => readonly Sistema[]): Avisar {
  const fila: (() => void)[] = [];
  let andando = false;
  const erros: unknown[] = [];
  function avisar<T extends keyof Avisos>(tipo: T, aviso: Avisos[T]): void {
    fila.push(() => {
      for (const { mudou } of sistemas()) {
        const resposta: Resposta<Avisos[T]> = mudou[tipo];
        if (typeof resposta !== 'function') continue;
        try {
          resposta(aviso);
        } catch (e) {
          erros.push(e);
        }
      }
    });
    if (andando) return;
    andando = true;
    for (let f = fila.shift(); f; f = fila.shift()) f();
    andando = false;
    if (erros.length) throw erros.splice(0)[0];
  }
  return {
    janela: (a) => avisar('janela', a),
    salto: (a) => avisar('salto', a),
    relevo: (a) => avisar('relevo', a),
    queimada: (a) => avisar('queimada', a),
    copas: (a) => avisar('copas', a),
    lajes: (a) => avisar('lajes', a),
  };
}

/** O que já existe; antes disso, um erro que diz o nome. */
export function pronto<T>(parte: T | null | undefined, nome: string): T {
  if (parte === null || parte === undefined) throw new Error(`jogo.${nome} lido antes de existir`);
  return parte;
}

/** O que a lista devolve: quem os outros leem (`faces`), quem ouve e o quadro. */
export interface Nascimento {
  readonly faces: Nascidos;
  readonly sistemas: readonly Sistema[];
  quadro(q: Quadro): void;
}

/**
 * Monta o `jogo`: a parte do central, quem avisa e o que nasce na lista, tudo no MESMO objeto (as partes do central são
 * getters; copiá-lo as congelaria). Os sistemas o recebem antes de ele estar completo: só o leem dentro das funções.
 */
export function ligar(central: Omit<DoCentral, 'avisar'>, nascer: (jogo: Jogo) => Nascimento) {
  let sistemas: readonly Sistema[] = [];
  const avisar = criarAvisador(() => sistemas);
  const jogo = Object.assign(central, { avisar }) as unknown as Jogo;
  const nascido = nascer(jogo);
  Object.assign(jogo, nascido.faces);
  sistemas = nascido.sistemas;

  /** Os mapas de que cada sistema já fez a sua parte. */
  const preparados = new WeakSet<object>();
  function preparar(em: Preparo): void {
    preparados.add(em.mapa);
    for (const s of sistemas) s.preparar?.(em);
  }

  let salto: { de: Vec2; para: Vec2 } | null = null;
  /** Fora da janela, o salto espera a troca: o chão de lá ainda não existe. */
  function avisarSalto(): void {
    if (!salto) return;
    const { origem, mapa } = jogo.janela, x = salto.para.x - origem.x, z = salto.para.y - origem.y;
    if (x < 0 || z < 0 || x >= mapa.largura || z >= mapa.altura) return;
    const aviso = salto;
    salto = null;
    avisar.salto(aviso);
  }
  return {
    jogo,
    quadro: (q: Quadro): void => nascido.quadro(q),
    /** A janela vai andar (células). */
    rebase(dx: number, dz: number): void {
      for (const s of sistemas) s.rebase?.(dx, dz);
    },
    /** A janela nova já está no lugar. `em`: a troca feita às pressas chega sem ter passado por `preparar`. */
    trocou(antes: Vec2, em?: Preparo): void {
      // O que quebra num passo não cala o seguinte.
      try {
        if (em && !preparados.has(em.mapa)) preparar(em);
      } finally {
        try {
          avisar.janela({ antes, agora: jogo.janela.origem });
        } finally {
          avisarSalto();
        }
      }
    },
    /** Ela apareceu em `para` (m), sem andar. */
    apareceu(de: Vec2, para: Vec2): void {
      salto = { de: salto?.de ?? de, para };
      avisarSalto();
    },
    preparar,
    tela(t: Tela): void {
      for (const s of sistemas) s.tela?.(t);
    },
    aquecer(raiz: Parameters<NonNullable<Sistema['aquecer']>>[0]): void {
      for (const s of sistemas) s.aquecer?.(raiz);
    },
  };
}

/** O quadro que o laço reescreve. */
export const novoQuadro = (): { -readonly [K in keyof Quadro]: Quadro[K] } => ({ real: 0, dt: 0, tempo: 0, calendario: 0, agora: 0 });
