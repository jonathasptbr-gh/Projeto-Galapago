/**
 * O VENTO LOCAL — LÓGICA PURA: o vento que nasce num lugar, dura e acaba, por cima do vento do clima (`sim/vento`, que o
 * guarda e o envelhece). Por ora só o ANEL, o do pulo, com os números em `dados/vento.json` (`anel`).
 *
 * O anel é uma ONDA (`sim/sopro`), que corre para fora da linha do pulo: é a mesma que se vê, que leva o que voa e que o fogo
 * sente.
 */
import { dadosDoSopro, passoDoSoproDoBote, soproEm, type SoproDoBote } from './sopro';
import type { Vec2 } from './vec';

export interface DadosDoAnel { forca: number }

const SEM_ONDA = { x: 0, z: 0 } as const;

export class VentoLocal {
  private onda: SoproDoBote | null = null;
  /** A onda de agora como o shader a lê (`uSopro`); zeros sem ela. */
  readonly dados = new Float32Array(8);

  constructor(private readonly A: Readonly<DadosDoAnel>) {}

  /** O anel que ainda corre: um só, o seguinte toma o lugar dele. */
  get anel(): Readonly<SoproDoBote> | null {
    return this.onda;
  }

  /** Um anel novo, da linha `a`→`b` do pulo (m de mundo). */
  soltarAnel(a: Vec2, b: Vec2): void {
    const { forca } = this.A;
    this.onda = { a, b, idade: 0, forca };
    dadosDoSopro(this.dados, a, b, 0, forca);
  }

  avancar(dt: number): void {
    this.onda = passoDoSoproDoBote(this.onda, dt, this.dados);
  }

  /** O que a onda empurra em `p`. */
  ondaEm(p: Vec2): { readonly x: number; readonly z: number } {
    return !this.onda ? SEM_ONDA : soproEm(this.dados, p.x, p.y);
  }
}
