// Núcleo (web/src/sistemas/tipos.ts). Só tipos: não gera código.
export const FASES = ['entrada', 'corpo', 'janela', 'vida', 'agua', 'camera', 'render'] as const;
export const ETAPAS = ['vida_eventos', 'vida_micro', 'agua_passo', 'agua_pocas'] as const;
export type NomeFase = (typeof FASES)[number];
export type NomeEtapa = (typeof ETAPAS)[number];

/** Um objeto só, criado uma vez e reescrito pelo laço; ninguém o guarda. */
export interface Quadro { readonly real: number; readonly dt: number; readonly agora: number; readonly tempo: number; readonly jogo: number; readonly n: number }
type Mutavel<T> = { -readonly [K in keyof T]: T[K] };
export type QuadroDoLaco = Mutavel<Quadro>;

export type Ponto = { readonly x: number; readonly z: number };
export type Lista = { readonly length: number; readonly [i: number]: number };
/** Leitura: a grade sem escrita NEM métodos que mudam (readonly no campo não bastaria: ver `prova_tipos.ts`). */
export interface AguaLida { readonly agua: Lista; readonly nivel: number }
export interface AguaViva extends AguaLida { readonly agua: Float32Array; nivel: number; passo(dt: number): void }
/** O que troca JUNTO, no mesmo instante. `cena` e `edicoes` vivem a sessão toda e ficam fora daqui. */
export interface Janela { readonly origem: Ponto; readonly mapa: { readonly semente: number }; readonly agua: AguaLida }

export type Susto = 'fogo' | 'cratera' | 'agua';
export interface Fauna { assustar(tipo: Susto, x: number, z: number): void; readonly fugindo: number }
export interface Agua { readonly passos: number; chover(mm: number): void }
export interface Corpo { readonly pos: Ponto; readonly eventos: readonly string[] }
export interface Chao { altura(x: number, z: number): number; fundura(x: number, z: number): number }
export interface Jogo {
  readonly janela: Janela; readonly chao: Chao;
  readonly corpo: Corpo; readonly fauna: Fauna; readonly agua: Agua;
  readonly chuva: number;
}

export interface Troca { readonly de: Janela; readonly para: Janela }
export type SemGancho = `nada: ${string}`;
export type Gancho<A extends unknown[] = []> = ((...a: A) => void) | SemGancho;
export interface Ganchos {
  aquecer: Gancho; rebase: Gancho<[dx: number, dz: number]>; troca: Gancho<[Troca]>;
  gravar: Gancho<[Record<string, unknown>]>;
}
export interface Sistema<P> { readonly nome: string; readonly publico: P; readonly ganchos: Ganchos }
export type Passo = (q: Quadro) => void;
/** [fase, passo] ou [fase, passo, etapa dentro da fase]. */
export type Linha = readonly [NomeFase, Passo] | readonly [NomeFase, Passo, NomeEtapa];
