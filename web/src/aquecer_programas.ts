/**
 * AC18 — PROGRAMAS COMPILADOS ANTES DO JOGO.
 *
 * O registro de caminhada da 0.1.169 (S24) mostrou programas novos no meio do
 * jogo (68 → 71 e 74 → 75, quadros de ~0,55 s duas vezes e de 0,17 s): o
 * Adreno compila e liga o programa no primeiro desenho que o usa. O desenho
 * de aquecimento do boot (`aquecer_boot`, atrás da tela de carregamento) só
 * compila o que está na cena naquele instante; ficavam de fora:
 *
 * - o que só nasce depois (as variantes de sombra do esmaecer, na primeira
 *   troca de janela; a malha da flora que a janela do boot não tem);
 * - o que desenha numa cena própria (as pegadas na lama, num alvo seu).
 *
 * Quem tem algo assim REGISTRA aqui uma preparação: ela roda logo antes do
 * desenho de aquecimento (põe na cena o que falta, ou compila a cena própria
 * com o alvo dela) e devolve o desfazer, chamado logo depois. Nada fica
 * diferente no jogo: os mesmos programas, só que já prontos. Não há lista
 * fixa de materiais: cada módulo cuida dos seus (a flora monta uma instância
 * de cada malha do asset, com os materiais que o sistema der a ela).
 */

import type * as THREE from 'three';

/**
 * O que uma preparação devolve: o desfazer, ou também `entre`, chamado entre
 * os dois desenhos de aquecimento (o segundo é o que o jogo faz do segundo
 * quadro em diante: a sombra com as gêmeas indexadas).
 */
export type DesfazerAquecimento = (() => void) | { entre?: () => void; desfazer: () => void };

/** Uma preparação: roda antes do desenho de aquecimento. */
export type PreparoAquecimento = (renderer: THREE.WebGLRenderer) => DesfazerAquecimento | void;

/** As preparações de um aquecimento: `entre` os dois desenhos e `desfazer` no fim. */
export interface Aquecimentos {
  entre(): void;
  desfazer(): void;
}

const registrados = new Map<string, PreparoAquecimento>();

/** Registra (ou troca, pelo nome) uma preparação para o desenho de aquecimento. */
export function registrarAquecimento(nome: string, preparo: PreparoAquecimento): void {
  registrados.set(nome, preparo);
}

/**
 * Tira uma preparação (o dono foi descartado).
 * @soTeste os testes tiram do registro o que eles mesmos puseram.
 */
export function soltarAquecimento(nome: string): void {
  registrados.delete(nome);
}

/**
 * Os nomes registrados.
 * @soTeste os testes conferem quem se registrou para o aquecimento.
 */
export function aquecimentosRegistrados(): string[] {
  return [...registrados.keys()];
}

/**
 * Roda todas as preparações (uma que falha não derruba o boot: fica no log);
 * `entre` e `desfazer` de todas, este na ordem inversa.
 */
export function prepararAquecimentos(renderer: THREE.WebGLRenderer): Aquecimentos {
  const entre: Array<() => void> = [];
  const desfazer: Array<() => void> = [];
  const protegido = (nome: string, f: () => void): void => {
    try {
      f();
    } catch (err) {
      console.warn('GALAPAGO_AQUECER', { nome, erro: err instanceof Error ? err.message : String(err) });
    }
  };
  for (const [nome, preparo] of registrados) {
    protegido(nome, () => {
      const d = preparo(renderer);
      if (!d) return;
      if (typeof d === 'function') desfazer.push(d);
      else {
        if (d.entre) entre.push(d.entre);
        desfazer.push(d.desfazer);
      }
    });
  }
  return {
    entre: () => {
      for (const f of entre) protegido('entre', f);
    },
    desfazer: () => {
      for (let i = desfazer.length - 1; i >= 0; i--) protegido('desfazer', desfazer[i]);
    },
  };
}

/**
 * A pré-compilação de um grupo recém-montado (um chunk da janela seguinte, ainda
 * fora da cena): o `main` liga ao `Pipeline` (alvo e luzes da cena de verdade).
 * Devolve quantos objetos tinham material sem programa (0: nada a fazer).
 */
export type CompiladorFaltantes = (raiz: THREE.Object3D) => number;

/** DS23: manda à GPU os buffers de malhas de um chunk escondido (`subida_adiantada`); o `main` liga ao renderer. */
export type SubidaDeMalhas = (malhas: readonly THREE.Mesh[]) => void;

let subida: SubidaDeMalhas | null = null;

export function definirSubidaDeMalhas(fn: SubidaDeMalhas | null): void {
  subida = fn;
}

/** Sem renderer (Node, boot) nada sobe: cada malha sobe no primeiro desenho dela, como o three faz. */
export function subirMalhas(malhas: readonly THREE.Mesh[]): void {
  if (malhas.length > 0) subida?.(malhas);
}

let compilador: CompiladorFaltantes | null = null;
/** Totais para o teste e o relatório (`__GALAPAGO__.aquecerProgramas`). */
export const ESTADO_AQUECER = { chunks: 0, objetos: 0 };

export function definirCompiladorFaltantes(fn: CompiladorFaltantes | null): void {
  compilador = fn;
}

/**
 * AC18: um chunk terminou de montar (em geral antes da troca, escondido):
 * material que ainda não tem programa começa a compilar AGORA, sem esperar o
 * primeiro desenho. Com `KHR_parallel_shader_compile` o driver compila em
 * paralelo e o desenho da troca encontra o programa pronto.
 */
export function compilarFaltantes(raiz: THREE.Object3D): void {
  if (!compilador) return;
  const n = compilador(raiz);
  if (n > 0) {
    ESTADO_AQUECER.chunks++;
    ESTADO_AQUECER.objetos += n;
  }
}
