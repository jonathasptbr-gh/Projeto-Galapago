/** Folga (u) para dois lugares serem o mesmo. */
const TOLERANCIA = 0.02;

/**
 * O QUE ACONTECEU COM CADA FRUTO NESTA SESSÃO: pela semente dele (a do buffer)
 * e pelo lugar (x, z), para a semente repetida noutra árvore não ir junto.
 * Ao bater no teto o registro inteiro recomeça vazio.
 */
export class RegistroPorLugar<T> {
  private readonly porSemente = new Map<number, Array<{ x: number; z: number; valor: T }>>();
  private n = 0;
  /** Muda a cada marca ou esquecimento (o desenho refaz quando muda). */
  versao = 0;

  constructor(private readonly max = 4096) {}

  get tamanho(): number {
    return this.n;
  }

  /** Marca o lugar com `valor`; o lugar já marcado troca de valor. */
  protected guardar(semente: number, x: number, z: number, valor: T): void {
    if (this.n >= this.max) this.limpar();
    const l = this.porSemente.get(semente) ?? [];
    const i = this.indice(l, x, z);
    if (i >= 0) l[i].valor = valor;
    else {
      l.push({ x, z, valor });
      this.n++;
    }
    this.porSemente.set(semente, l);
    this.versao++;
  }

  /** O valor guardado no lugar, ou `undefined`. */
  protected buscar(semente: number, x: number, z: number): T | undefined {
    if (this.n === 0) return undefined;
    const l = this.porSemente.get(semente);
    if (!l) return undefined;
    const i = this.indice(l, x, z);
    return i < 0 ? undefined : l[i].valor;
  }

  /** Esquece o fruto (a janela dele passou: volta a crescer no próximo ciclo). */
  esquecer(semente: number, x: number, z: number): void {
    const l = this.porSemente.get(semente);
    if (!l) return;
    const i = this.indice(l, x, z);
    if (i < 0) return;
    l.splice(i, 1);
    if (!l.length) this.porSemente.delete(semente);
    this.n--;
    this.versao++;
  }

  /** Esquece os que `passou` diz. */
  protected esquecerSe(passou: (valor: T) => boolean): void {
    if (this.n === 0) return;
    for (const [semente, l] of [...this.porSemente]) for (const { x, z, valor } of [...l]) if (passou(valor)) this.esquecer(semente, x, z);
  }

  limpar(): void {
    this.porSemente.clear();
    this.n = 0;
    this.versao++;
  }

  private indice(l: ReadonlyArray<{ x: number; z: number }>, x: number, z: number): number {
    for (let i = 0; i < l.length; i++) if (Math.abs(l[i].x - x) < TOLERANCIA && Math.abs(l[i].z - z) < TOLERANCIA) return i;
    return -1;
  }
}
