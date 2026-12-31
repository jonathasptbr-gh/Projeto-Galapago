/**
 * O VENTO LOCAL — LÓGICA PURA: o vento que nasce num lugar, dura e acaba, por cima do vento do clima (`sim/vento`, que o
 * guarda e o envelhece). Por ora só o ANEL, o do pulo, com os números em `dados/vento.json` (`anel`).
 *
 * O anel são duas contas do mesmo sopro. A ONDA (`sim/sopro`) corre para fora da linha do pulo: é a que se vê e a que leva
 * o que voa. Os EMPURRÕES ficam parados em volta de quem pulou e enfraquecem: são os que o fogo sente. O fogo lendo a onda
 * queima mais do que com eles.
 */
import { smoothstep } from './rng';
import { dadosDoSopro, passoDoSoproDoBote, soproEm, type SoproDoBote } from './sopro';
import { type Vec2, distance, fromAngle } from './vec';

export interface DadosDoAnel {
  forca: number;
  /** Quantos empurrões, a que distância (m) de quem pulou, o raio (m) e a duração (s) de cada um. */
  empurroes: number; distancia: number; raio: number; duracao_s: number;
  /** Empurrões vivos ao mesmo tempo; os mais velhos saem. */
  teto: number;
}

/** Piso do raio (m) e da duração (s): número absurdo nos dados não vira divisão por zero. */
const PISO = 0.001;
const SEM_ONDA = { x: 0, z: 0 } as const;

interface Empurrao { pos: Vec2; dir: Vec2; idade: number }

export class VentoLocal {
  private onda: SoproDoBote | null = null;
  private empurroes: Empurrao[] = [];
  /** A onda de agora como o shader a lê (`uSopro`); zeros sem ela. */
  readonly dados = new Float32Array(8);

  private readonly A: Readonly<DadosDoAnel>;

  constructor(dados: Readonly<DadosDoAnel>) {
    this.A = { ...dados, raio: Math.max(PISO, dados.raio), duracao_s: Math.max(PISO, dados.duracao_s) };
  }

  /** O anel que ainda corre: um só, o seguinte toma o lugar dele. */
  get anel(): Readonly<SoproDoBote> | null {
    return this.onda;
  }

  /** Um anel novo, da linha `a`→`b` do pulo de quem está em `centro` (m de mundo). */
  soltarAnel(a: Vec2, b: Vec2, centro: Vec2): void {
    const { forca, empurroes: n, distancia, teto } = this.A;
    this.onda = { a, b, idade: 0, forca };
    dadosDoSopro(this.dados, a, b, 0, forca);
    for (let k = 0; k < n; k++) {
      const dir = fromAngle((k / n) * Math.PI * 2);
      this.empurroes.push({ pos: { x: centro.x + dir.x * distancia, y: centro.y + dir.y * distancia }, dir, idade: 0 });
    }
    this.empurroes.splice(0, this.empurroes.length - teto);
  }

  avancar(dt: number): void {
    this.onda = passoDoSoproDoBote(this.onda, dt, this.dados);
    for (const e of this.empurroes) e.idade += dt;
    this.empurroes = this.empurroes.filter((e) => e.idade < this.A.duracao_s);
  }

  /** O que a onda empurra em `p`. */
  ondaEm(p: Vec2): { readonly x: number; readonly z: number } {
    return !this.onda ? SEM_ONDA : soproEm(this.dados, p.x, p.y);
  }

  /** A soma dos empurrões em `p`: caem com a idade e com a distância. */
  empurraoEm(p: Vec2): Vec2 {
    const { forca, raio, duracao_s } = this.A, v = { x: 0, y: 0 };
    for (const e of this.empurroes) {
      const k = forca * (1 - e.idade / duracao_s) * (1 - smoothstep(0, raio, distance(p, e.pos)));
      v.x += e.dir.x * k;
      v.y += e.dir.y * k;
    }
    return v;
  }
}
