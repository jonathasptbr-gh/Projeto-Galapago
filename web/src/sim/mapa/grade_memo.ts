/**
 * Uma grade de mundo com `campos` números por nó, calculados na primeira
 * pergunta e guardados: para a regra cara que muita gente lê (o chão, a grama,
 * as plantas) e que muda devagar. Entre nós, a média dos quatro em volta.
 * Troca de mundo ou memória cheia esvazia tudo.
 */
import { chaveDoMundo } from './montanha';

/** Nós por lado de um bloco, e quantos blocos ficam guardados. */
const LADO = 16;
const BLOCOS = 512;

/** O nó (u) em que a serra e as zonas dela ficam guardadas: a grama, a cobertura e o chão perguntam nos mesmos. */
export const NO_DA_SERRA = 0.5;

export class GradeMemo {
  private readonly blocos = new Map<string, Float64Array<ArrayBuffer>>();
  private mundo = Number.NaN;
  private bi = Number.NaN;
  private bk = Number.NaN;
  private bloco: Float64Array<ArrayBuffer> | null = null;
  /** Onde estão os números do último `no`. */
  dados = new Float64Array(0);

  constructor(
    readonly passo: number,
    private readonly campos: number,
    /** Escreve os campos do ponto de mundo em `saida`, a partir de `o`. */
    private readonly calcular: (x: number, z: number, semente: number, saida: Float64Array, o: number) => void,
  ) {}

  /** O começo dos campos do nó `(i, k)` em `dados`. */
  no(i: number, k: number, semente: number): number {
    const mundo = chaveDoMundo(semente);
    if (mundo !== this.mundo) {
      this.blocos.clear();
      this.mundo = mundo;
      this.bi = Number.NaN;
    }
    return this.ler(i, k, semente);
  }

  private ler(i: number, k: number, semente: number): number {
    const bi = Math.floor(i / LADO), bk = Math.floor(k / LADO);
    if (bi !== this.bi || bk !== this.bk) {
      const chave = `${bi},${bk}`;
      let novo = this.blocos.get(chave);
      if (!novo) {
        if (this.blocos.size >= BLOCOS) this.blocos.clear();
        this.blocos.set(chave, novo = new Float64Array(LADO * LADO * this.campos).fill(Number.NaN));
      }
      this.bloco = novo;
      this.bi = bi;
      this.bk = bk;
    }
    const bloco = this.bloco!, o = ((k - bk * LADO) * LADO + i - bi * LADO) * this.campos;
    // O cálculo pode perguntar a esta mesma grade: o bloco daqui está na mão.
    if (Number.isNaN(bloco[o])) this.calcular(i * this.passo, k * this.passo, semente, bloco, o);
    this.dados = bloco;
    return o;
  }

  /** O campo no nó `(i, k)`: `dados` só se lê depois da pergunta, que pode trocá-lo. */
  doNo(campo: number, i: number, k: number, semente: number): number {
    return this.dados_(this.no(i, k, semente), campo);
  }

  /** O campo no ponto, entre os quatro nós em volta. */
  entre(campo: number, x: number, z: number, semente: number): number {
    const u = x / this.passo, v = z / this.passo, i = Math.floor(u), k = Math.floor(v), fx = u - i, fz = v - k;
    const a = this.doNo(campo, i, k, semente), b = this.dados_(this.ler(i + 1, k, semente), campo);
    const c = this.dados_(this.ler(i, k + 1, semente), campo), d = this.dados_(this.ler(i + 1, k + 1, semente), campo);
    return (a * (1 - fx) + b * fx) * (1 - fz) + (c * (1 - fx) + d * fx) * fz;
  }

  private dados_(o: number, campo: number): number {
    return this.dados[o + campo];
  }
}
