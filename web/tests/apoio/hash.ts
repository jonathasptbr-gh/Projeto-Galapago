/**
 * Hash FNV-1a dos testes que comparam (ou gravam, `hash_agua`) saídas byte a byte.
 * `float32` arredonda o número como o jogo o guarda: o último bit do Float64
 * muda entre versões do V8 nas funções `Math.*`. `semLista` marca a lista que falta.
 */
export class HashTeste {
  private h = 0x811c9dc5;
  private readonly f = new Float64Array(1);
  private readonly b = new Uint8Array(this.f.buffer);
  private readonly float32: boolean;
  private readonly semLista: number;
  constructor({ float32 = true, semLista = -1 } = {}) {
    this.float32 = float32;
    this.semLista = semLista;
  }
  bytes(b: ArrayLike<number>): void {
    let h = this.h;
    for (let i = 0; i < b.length; i++) h = Math.imul(h ^ b[i], 0x01000193);
    this.h = h;
  }
  num(v: number): void {
    this.f[0] = this.float32 ? Math.fround(v) : v;
    this.bytes(this.b);
  }
  arr(a: ArrayLike<number> | null | undefined): void {
    if (!a) { this.num(this.semLista); return; }
    this.num(a.length);
    for (let i = 0; i < a.length; i++) this.num(a[i]);
  }
  str(s: string): void {
    this.num(s.length);
    for (let i = 0; i < s.length; i++) this.num(s.charCodeAt(i));
  }
  get valor(): string { return (this.h >>> 0).toString(16).padStart(8, '0'); }
}
