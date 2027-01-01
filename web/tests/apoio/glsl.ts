import { expect } from 'vitest';

/**
 * AVALIADOR DE GLSL: roda em Node, em float32, a função do texto que o jogo manda à GPU, para comparar com a conta
 * repetida em TypeScript. Traduz cada função para JavaScript na primeira chamada, com os tipos conferidos: o que o
 * GLSL recusa (`1` onde pede `1.0`, nome que não existe, uniforme sem valor) aqui é erro, não um número errado.
 * Vetor é lista; matriz é lista de colunas. Não faz derivada de tela (`fwidth`) nem FMA: a GPU pode diferir no
 * último bit, e por isso quem compara dá uma folga (`conferir`).
 */

export type Valor = number | boolean | number[] | number[][];
type No = { js: string; t: string };
type Param = { nome: string; t: string; sai: boolean; entra: boolean };
type Func = { nome: string; t: string; params: Param[]; corpo: number };
type Simbolo = { t: string; n?: number; js: string; de?: 'fora' };

const f = Math.fround;
const COMP: Record<string, number> = { x: 0, y: 1, z: 2, w: 3, r: 0, g: 1, b: 2, a: 3, s: 0, t: 1, p: 2, q: 3 };
const TIPOS = /^(?:void|float|int|uint|bool|[iub]?vec[234]|mat[234]|sampler2D(?:Array)?)$/;
const QUALIFICA = /^(?:const|uniform|varying|attribute|in|out|inout|flat|highp|mediump|lowp|invariant)$/;
const escalar = (t: string): string => (/^ivec|^int/.test(t) ? 'int' : /^uvec|^uint/.test(t) ? 'uint' : /^b/.test(t) ? 'bool' : 'float');
const tam = (t: string): number => (/vec|mat/.test(t) ? Number(t.slice(-1)) : 1);
const vetor = (e: string, n: number): string => (n === 1 ? e : `${{ int: 'i', uint: 'u', bool: 'b', float: '' }[e]}vec${n}`);
const ehMat = (t: string): boolean => t.startsWith('mat');

// --- as contas em tempo de execução ------------------------------------------

const cada = (op: (...x: number[]) => number) => (...as: (number | number[])[]): number | number[] => {
  const v = as.find(Array.isArray) as number[] | undefined;
  return v ? v.map((_, i) => op(...as.map((a) => (Array.isArray(a) ? a[i] : a)))) : op(...(as as number[]));
};
const soma = (v: number[]): number => v.reduce((s, x) => f(s + x));
const dot = (a: number | number[], b: number | number[]): number => soma([cada((x, y) => f(x * y))(a, b)].flat());
const comprimento = (a: number | number[]): number => f(Math.sqrt(dot(a, a)));
const transposta = (m: number[][]): number[][] => m.map((_, i) => m.map((c) => c[i]));
function inversa(m: number[][]): number[][] {
  const n = m.length, a = m.map((c, i) => [...c, ...c.map((_, j) => (i === j ? 1 : 0))]);
  for (let i = 0; i < n; i++) {
    const p = a.slice(i).reduce((q, l, k) => (Math.abs(l[i]) > Math.abs(a[q][i]) ? i + k : q), i);
    [a[i], a[p]] = [a[p], a[i]];
    a[i] = a[i].map((x) => x / a[i][i]);
    for (let j = 0; j < n; j++) if (j !== i) a[j] = a[j].map((x, k) => x - a[j][i] * a[i][k]);
  }
  return a.map((l) => l.slice(n).map(f));
}
const suave = (a: number, b: number, x: number): number => {
  const t = Math.min(1, Math.max(0, f(f(x - a) / f(b - a))));
  return f(f(t * t) * f(3 - f(2 * t)));
};
/** Fora do domínio o GLSL não define o resultado: vira NaN, e a comparação cai. */
const potencia = (x: number, y: number): number => (x < 0 || (x === 0 && y <= 0) ? NaN : Math.pow(x, y));

/** As funções de um número por componente (o resultado tem o tipo do primeiro vetor). */
const POR_COMPONENTE: Record<string, (...x: number[]) => number> = {
  sin: Math.sin, cos: Math.cos, tan: Math.tan, asin: Math.asin, acos: Math.acos, exp: Math.exp, log: Math.log, log2: Math.log2, sqrt: Math.sqrt,
  inversesqrt: (x) => 1 / Math.sqrt(x), abs: Math.abs, sign: Math.sign, floor: Math.floor, ceil: Math.ceil,
  atan: (y, x) => (x === undefined ? Math.atan(y) : Math.atan2(y, x)), fract: (x) => x - Math.floor(x), pow: potencia,
  mod: (x, y) => x - f(y * Math.floor(f(x / y))), min: Math.min, max: Math.max, clamp: (x, a, b) => Math.min(Math.max(x, a), b),
  mix: (a, b, t) => a + f(f(b - a) * t), step: (a, x) => (x < a ? 0 : 1), smoothstep: suave,
};
const INTEIRAS = new Set(['abs', 'sign', 'min', 'max', 'clamp']);
/** As que juntam componentes: a conta e o tipo do resultado. */
const JUNTAM: Record<string, [(...x: never[]) => Valor, (t: string) => string]> = {
  dot: [dot, () => 'float'], length: [comprimento, () => 'float'],
  distance: [(a: number[], b: number[]) => comprimento(cada((x, y) => f(x - y))(a, b)), () => 'float'],
  normalize: [(a: number[]) => { const l = comprimento(a); return a.map((x) => f(x / l)); }, (t) => t],
  cross: [(a: number[], b: number[]) => [0, 1, 2].map((i) => f(f(a[(i + 1) % 3] * b[(i + 2) % 3]) - f(a[(i + 2) % 3] * b[(i + 1) % 3]))), () => 'vec3'],
  inverse: [inversa, (t) => t], transpose: [transposta, (t) => t],
};

/** Uma textura de teste: `ler(x, y)` por texel (`texelFetch`) e `em(u, v)` por coordenada (`texture2D`). */
export interface Textura { ler?(x: number, y: number): ArrayLike<number>; em?(u: number, v: number, camada?: number): ArrayLike<number> }

const R = {
  f, cada, dot, transposta, comp: POR_COMPONENTE, junta: JUNTAM,
  int: (x: number | boolean): number => Math.trunc(Number(x)), uint: (x: number | boolean): number => Math.trunc(Number(x)) >>> 0,
  float: (x: number | boolean): number => f(Number(x)), bool: (x: number | boolean): boolean => Boolean(x),
  troca: (v: number[], onde: number[], novo: number | number[]): number[] => {
    const c = v.slice();
    onde.forEach((i, k) => { c[i] = Array.isArray(novo) ? novo[k] : novo; });
    return c;
  },
  item: <T>(v: ArrayLike<T>, i: number): T => {
    if (!(i >= 0 && i < v.length)) throw new Error(`glsl: índice ${i} fora de ${v.length}`);
    return v[i];
  },
  igual: (a: Valor, b: Valor): boolean => String(a) === String(b),
  matVec: (m: number[][], v: number[]): number[] => m[0].map((_, i) => soma(m.map((c, j) => f(c[i] * v[j])))),
  vecMat: (v: number[], m: number[][]): number[] => m.map((c) => dot(v, c)),
  matriz: (n: number, as: (number | number[] | number[][])[]): number[][] => {
    const m = as[0];
    const id = (d: number, de?: number[][]): number[][] => Array.from({ length: n }, (_, i) => Array.from({ length: n }, (_, j) => de?.[i]?.[j] ?? (i === j ? d : 0)));
    if (as.length === 1) return Array.isArray(m) ? id(1, m as number[][]) : id(m);
    const p = as.flat() as number[];
    return Array.from({ length: n }, (_, i) => p.slice(i * n, i * n + n));
  },
  texel: (t: Textura, p: number[]): number[] => Array.from(t.ler!(p[0], p[1]), f),
  amostra: (t: Textura, p: number[]): number[] => Array.from(t.em!(p[0], p[1], p[2]), f),
};

// --- o texto -------------------------------------------------------------------

/** Tira os comentários e resolve `#define NOME`/`#ifdef`/`#ifndef`/`#else`; as outras linhas `#` saem. */
function preparar(fonte: string, defines: readonly string[]): string {
  const pilha: boolean[] = [], nomes = new Set(defines);
  return fonte.replace(/\/\/[^\n]*|\/\*[\s\S]*?\*\//g, ' ').split('\n').filter((l) => {
    const m = /^\s*#\s*(\w+)\s*(\w*)/.exec(l);
    if (!m) return pilha.every(Boolean);
    if (m[1] === 'ifdef') pilha.push(nomes.has(m[2]));
    else if (m[1] === 'ifndef') pilha.push(!nomes.has(m[2]));
    else if (m[1] === 'define') { if (pilha.every(Boolean)) nomes.add(m[2]); }
    else if (m[1] === 'if' || m[1] === 'elif') throw new Error(`glsl: \`${l.trim()}\` não é avaliado; recorte o trecho`);
    else if (m[1] === 'else') pilha.push(!pilha.pop());
    else if (m[1] === 'endif') pilha.pop();
    return false;
  }).join('\n');
}

/** O pedaço de `texto` de `de` (dentro) até `ate` (fora). Cada âncora tem de aparecer uma vez só (`ate`, depois de `de`). */
export function trecho(texto: string, de: string, ate: string): string {
  const i = texto.indexOf(de), j = texto.indexOf(ate, i + de.length);
  if (i < 0 || texto.indexOf(de, i + 1) >= 0) throw new Error(`glsl: a âncora \`${de}\` tem de aparecer uma vez`);
  if (j < 0) throw new Error(`glsl: não achei \`${ate}\` depois de \`${de}\``);
  return texto.slice(i, j);
}

const PRECEDENCIA: Record<string, number> = {
  '||': 1, '&&': 2, '|': 3, '^': 4, '&': 5, '==': 6, '!=': 6, '<': 7, '>': 7, '<=': 7, '>=': 7, '<<': 8, '>>': 8, '+': 9, '-': 9, '*': 10, '/': 10, '%': 10,
};

export class Glsl {
  private readonly pecas: string[];
  private i = 0;
  private readonly funcoes: Func[] = [];
  private readonly globais = new Map<string, Simbolo>();
  private readonly valores: Record<string, unknown> = {};
  private readonly prontas = new Map<string, (...a: unknown[]) => unknown>();
  private readonly iniciais: (() => void)[] = [];
  private escopos: Map<string, Simbolo>[] = [];
  private retorno = '';
  private saidas: Param[] = [];

  /** `fonte`: declarações e funções (o `main` só roda se for chamado). `defines`: os nomes que o `#ifdef` acha. */
  constructor(fonte: string, defines: readonly string[] = []) {
    this.pecas = preparar(fonte, defines).match(/\d+\.\d*(?:[eE][-+]?\d+)?|\.\d+(?:[eE][-+]?\d+)?|\d+[eE][-+]?\d+|\d+u?|\w+|<<=|>>=|[-+*/%<>=!&|^]=|&&|\|\||<<|>>|\+\+|--|\S/g) ?? [];
    while (this.i < this.pecas.length) this.global();
  }

  /** Dá valor aos uniformes, atributos e variáveis (número, lista, lista corrida para `vec4 x[N]`, ou `Textura`). */
  por(valores: Record<string, unknown>): this {
    for (const [nome, v] of Object.entries(valores)) {
      const g = this.globais.get(nome);
      if (!g) throw new Error(`glsl: o texto não declara \`${nome}\``);
      this.valores[nome] = g.t.startsWith('sampler2D') ? v : this.entrada(v, g.t, g.n, nome);
    }
    return this;
  }

  /** O valor de agora de uma variável global (a que a função deixou). */
  ler(nome: string): Valor {
    return this.valores[nome] as Valor;
  }

  /**
   * A função `nome` (com sobrecarga, a de `n` parâmetros) pronta para chamar com os parâmetros de entrada. Devolve o
   * resultado; se ela tem parâmetro `out`, `[resultado, ...saídas]`.
   */
  funcao<T = number>(nome: string, n?: number): (...a: (number | readonly number[] | readonly number[][])[]) => T {
    const achadas = this.funcoes.filter((q) => q.nome === nome && (n === undefined || q.params.length === n));
    if (achadas.length !== 1) throw new Error(`glsl: ${achadas.length} funções \`${nome}\``);
    const fn = achadas[0], roda = this.pronta(fn), entram = fn.params.filter((p) => p.entra);
    return (...a) => {
      if (a.length !== entram.length) throw new Error(`glsl: \`${nome}\` pede ${entram.length} valores, veio ${a.length}`);
      for (const g of this.iniciais) g();
      let k = 0;
      return roda(...fn.params.map((p) => (p.entra ? this.entrada(a[k++], p.t, undefined, p.nome) : undefined))) as T;
    };
  }

  private entrada(v: unknown, t: string, n: number | undefined, nome: string): Valor {
    const por = ehMat(t) ? tam(t) ** 2 : tam(t);
    const lista = (typeof v === 'number' || typeof v === 'boolean' ? [Number(v)] : Array.from(v as ArrayLike<number>).flat(2)) as number[];
    if (lista.length !== por * (n ?? 1)) throw new Error(`glsl: \`${nome}\` é ${t}${n ? `[${n}]` : ''}, veio com ${lista.length} números`);
    const e = escalar(t);
    const c = lista.map((x) => (e === 'float' ? f(x) : x));
    const um = (q: number[]): Valor => (ehMat(t) ? R.matriz(tam(t), q) : por === 1 ? (e === 'bool' ? Boolean(q[0]) : q[0]) : q);
    return n === undefined ? um(c) : (Array.from({ length: n }, (_, i) => um(c.slice(i * por, i * por + por))) as number[][]);
  }

  // --- leitura ---

  private erro(m: string): never {
    throw new Error(`glsl: ${m} em \`${this.pecas.slice(Math.max(0, this.i - 8), this.i + 4).join(' ')}\``);
  }
  private tem(p: string): boolean {
    if (this.pecas[this.i] !== p) return false;
    this.i++;
    return true;
  }
  private quer(p: string): void {
    if (!this.tem(p)) this.erro(`esperava \`${p}\``);
  }
  private pular(abre: string, fecha: string): void {
    for (let n = 1; n > 0; this.i++) {
      if (this.i >= this.pecas.length) this.erro(`falta \`${fecha}\``);
      if (this.pecas[this.i] === abre) n++;
      else if (this.pecas[this.i] === fecha) n--;
    }
  }
  private tipo(): { t: string; q: string[] } {
    const q: string[] = [];
    while (QUALIFICA.test(this.pecas[this.i])) q.push(this.pecas[this.i++]);
    const t = this.pecas[this.i++];
    if (!TIPOS.test(t)) this.erro(`tipo desconhecido \`${t}\``);
    return { t, q };
  }

  private global(): void {
    if (this.tem(';')) return;
    if (this.tem('precision')) { this.i += 3; return; }
    const { t, q } = this.tipo();
    const nome = this.pecas[this.i++];
    if (this.tem('(')) {
      const params: Param[] = [];
      while (!this.tem(')')) {
        const p = this.tipo();
        if (p.t === 'void') continue;
        params.push({ nome: this.pecas[this.i++], t: p.t, sai: p.q.includes('out') || p.q.includes('inout'), entra: !p.q.includes('out') });
        this.tem(',');
      }
      if (this.tem(';')) return;
      this.quer('{');
      this.funcoes.push({ nome, t, params, corpo: this.i });
      this.pular('{', '}');
      return;
    }
    this.i--;
    const deFora = q.some((x) => /^(?:uniform|varying|attribute|in|out)$/.test(x));
    do {
      const n = this.pecas[this.i++];
      let vezes: number | undefined;
      if (this.tem('[')) { vezes = Number(this.pecas[this.i++]); this.quer(']'); }
      this.globais.set(n, { t, n: vezes, js: `G.${n}`, de: deFora ? 'fora' : undefined });
      if (deFora) continue;
      const v = this.tem('=') ? this.converte(this.expr(), t) : this.zero(t);
      this.iniciais.push(new Function('G', 'R', `G.${n} = ${v}`).bind(null, this.valores, R) as () => void);
    } while (this.tem(','));
    this.quer(';');
  }

  /** O que o GLSL deixa sem valor vira NaN: usado antes de gravado, derruba a comparação. */
  private vazio(t: string): string {
    return this.zero(t).replace(/\b0\b/g, escalar(t) === 'float' ? 'NaN' : '0');
  }

  private zero(t: string): string {
    if (ehMat(t)) return `R.matriz(${tam(t)}, [0])`;
    const z = escalar(t) === 'bool' ? 'false' : '0';
    return tam(t) === 1 ? z : `[${Array(tam(t)).fill(z).join()}]`;
  }

  // --- tradução ---

  private assinatura(q: Func): string {
    return `${q.nome}(${q.params.map((p) => p.t).join()})`;
  }

  private pronta(q: Func): (...a: unknown[]) => unknown {
    const chave = this.assinatura(q);
    const feita = this.prontas.get(chave);
    if (feita) return feita;
    const volta = { i: this.i, escopos: this.escopos, retorno: this.retorno, saidas: this.saidas };
    this.i = q.corpo;
    this.retorno = q.t;
    this.saidas = q.params.filter((p) => p.sai);
    this.escopos = [new Map(q.params.map((p) => [p.nome, { t: p.t, js: `$${p.nome}` }]))];
    const zeradas = q.params.filter((p) => !p.entra).map((p) => `$${p.nome} = ${this.vazio(p.t)};`).join('');
    const js = `return function (${q.params.map((p) => `$${p.nome}`).join()}) { let $r; ${zeradas}${this.bloco()} ${this.sair('undefined')} }`;
    Object.assign(this, volta);
    const roda = new Function('G', 'R', 'F', js)(this.valores, R, (n: string) => this.prontas.get(n)) as (...a: unknown[]) => unknown;
    this.prontas.set(chave, roda);
    return roda;
  }

  private sair(v: string): string {
    return this.saidas.length ? `return [${[v, ...this.saidas.map((p) => `$${p.nome}`)].join()}];` : `return ${v};`;
  }

  private bloco(): string {
    this.escopos.push(new Map());
    let js = '';
    while (!this.tem('}')) js += this.comando();
    this.escopos.pop();
    return `{${js}}`;
  }

  private condicao(): string {
    const c = this.expr();
    if (c.t !== 'bool') this.erro(`condição ${c.t}`);
    return c.js;
  }

  private comando(): string {
    if (this.tem('{')) return this.bloco();
    if (this.tem(';')) return '';
    if (this.tem('if')) {
      this.quer('(');
      const c = this.condicao();
      this.quer(')');
      const sim = this.comando();
      return `if (${c}) {${sim}}${this.tem('else') ? ` else {${this.comando()}}` : ''}`;
    }
    if (this.tem('for')) {
      this.quer('(');
      this.escopos.push(new Map());
      const ini = this.comando(), c = this.condicao();
      this.quer(';');
      const passo = this.expr().js;
      this.quer(')');
      const corpo = this.comando();
      this.escopos.pop();
      return `{${ini} for (; ${c}; ${passo}) {${corpo}}}`;
    }
    for (const p of ['break', 'continue']) if (this.tem(p)) { this.quer(';'); return `${p};`; }
    if (this.tem('discard')) { this.quer(';'); return "throw new Error('glsl: discard');"; }
    if (this.tem('return')) {
      const v = this.pecas[this.i] === ';' ? 'undefined' : this.converte(this.expr(), this.retorno);
      this.quer(';');
      return this.sair(v);
    }
    if (QUALIFICA.test(this.pecas[this.i]) || (TIPOS.test(this.pecas[this.i]) && this.pecas[this.i + 1] !== '(')) {
      const { t } = this.tipo();
      let js = '';
      do {
        const nome = this.pecas[this.i++];
        const v = this.tem('=') ? this.converte(this.expr(), t) : this.vazio(t);
        const visto = this.escopos[this.escopos.length - 1];
        if (visto.has(nome)) this.erro(`\`${nome}\` declarado duas vezes`);
        // O nome leva a profundidade: `float x = x` lê o de fora, como no GLSL.
        visto.set(nome, { t, js: `$${nome}_${this.escopos.length}` });
        js += `let $${nome}_${this.escopos.length} = ${v};`;
      } while (this.tem(','));
      this.quer(';');
      return js;
    }
    const e = this.expr();
    this.quer(';');
    return `${e.js};`;
  }

  private converte(e: No, t: string): string {
    if (e.t !== t) this.erro(`${e.t} onde pede ${t}`);
    return e.js;
  }

  private expr(): No {
    const ini = this.i, alvo = this.ternario();
    const op = this.pecas[this.i];
    if (!/^(?:[-+*/%&|^]|<<|>>)?=$/.test(op)) return alvo;
    this.i++;
    const v = this.expr();
    return this.guardar(ini, alvo.t, op === '=' ? v : this.binaria(op.slice(0, -1), alvo, v));
  }

  /** Grava no alvo que começa na peça `ini`: variável, item de vetor ou matriz, ou componentes. */
  private guardar(ini: number, t: string, v: No): No {
    const fim = this.i;
    this.i = ini;
    const s = this.simbolo(this.pecas[this.i++]);
    let onde = '';
    let ts = s.t;
    const passos: string[] = [];
    while (this.pecas[this.i] === '.' || this.pecas[this.i] === '[') {
      if (this.tem('.')) {
        const c = this.pecas[this.i++];
        onde = `[${[...c].map((x) => COMP[x]).join()}]`;
        ts = vetor(escalar(ts), c.length);
      } else {
        this.quer('[');
        onde = `[${this.converte(this.expr(), 'int')}]`;
        this.quer(']');
        ts = ehMat(ts) ? `vec${tam(ts)}` : escalar(ts);
      }
      passos.push(onde);
    }
    this.i = fim;
    if (ts !== t || v.t !== t) this.erro(`grava ${v.t} em ${ts}`);
    if (s.n !== undefined || passos.length > 1) this.erro('alvo não suportado');
    return { t, js: passos.length ? `(${s.js} = R.troca(${s.js}, ${onde}, ${ehMat(s.t) ? `[${v.js}]` : v.js}))` : `(${s.js} = ${v.js})` };
  }

  private ternario(): No {
    const c = this.binarias(1);
    if (!this.tem('?')) return c;
    const a = this.expr();
    this.quer(':');
    const b = this.expr();
    if (c.t !== 'bool' || a.t !== b.t) this.erro(`ternário ${c.t} ? ${a.t} : ${b.t}`);
    return { t: a.t, js: `(${c.js} ? ${a.js} : ${b.js})` };
  }

  private binarias(min: number): No {
    let a = this.unaria();
    for (;;) {
      const op = this.pecas[this.i], p = PRECEDENCIA[op];
      if (!p || p < min) return a;
      this.i++;
      a = this.binaria(op, a, this.binarias(p + 1));
    }
  }

  private binaria(op: string, a: No, b: No): No {
    if (op === '&&' || op === '||') {
      if (a.t !== 'bool' || b.t !== 'bool') this.erro(`${a.t} ${op} ${b.t}`);
      return { t: 'bool', js: `(${a.js} ${op} ${b.js})` };
    }
    if (op === '==' || op === '!=') {
      if (a.t !== b.t) this.erro(`${a.t} ${op} ${b.t}`);
      return { t: 'bool', js: `${op === '==' ? '' : '!'}R.igual(${a.js}, ${b.js})` };
    }
    if (/^[<>]=?$/.test(op)) {
      if (a.t !== b.t || tam(a.t) !== 1) this.erro(`${a.t} ${op} ${b.t}`);
      return { t: 'bool', js: `(${a.js} ${op} ${b.js})` };
    }
    const e = escalar(a.t);
    const desloca = op === '<<' || op === '>>';
    if ((e !== escalar(b.t) && !desloca) || e === 'bool') this.erro(`${a.t} ${op} ${b.t}`);
    if (op === '*' && (ehMat(a.t) || ehMat(b.t)) && tam(a.t) > 1 && tam(b.t) > 1) {
      if (tam(a.t) !== tam(b.t)) this.erro(`${a.t} * ${b.t}`);
      if (!ehMat(b.t)) return { t: b.t, js: `R.matVec(${a.js}, ${b.js})` };
      if (!ehMat(a.t)) return { t: a.t, js: `R.vecMat(${a.js}, ${b.js})` };
      return { t: a.t, js: `${b.js}.map((c, _i, m) => R.matVec(${a.js}, c))` };
    }
    // Matriz com número, ou duas do mesmo tamanho em + e −: coluna a coluna.
    if ((ehMat(a.t) || ehMat(b.t)) && (tam(a.t) === 1 || tam(b.t) === 1 || a.t === b.t)) {
      const coluna = (n: No): No => (ehMat(n.t) ? { t: `vec${tam(n.t)}`, js: `(${n.js})[k]` } : n), t = ehMat(a.t) ? a.t : b.t;
      return { t, js: `[${Array.from({ length: tam(t) }, (_, k) => `((k) => ${this.binaria(op, coluna(a), coluna(b)).js})(${k})`).join()}]` };
    }
    if (ehMat(a.t) || ehMat(b.t) || (tam(a.t) > 1 && tam(b.t) > 1 && tam(a.t) !== tam(b.t))) this.erro(`${a.t} ${op} ${b.t}`);
    const conta = e === 'float'
      ? (/[-+*/]/.test(op) ? `R.f(x ${op} y)` : this.erro(`float ${op}`))
      : op === '*' ? 'Math.imul(x, y)' : op === '>>' && e === 'uint' ? 'x >>> y' : `x ${op} y`;
    const cheia = e === 'uint' ? `(${conta}) >>> 0` : e === 'int' ? `(${conta}) | 0` : conta;
    const t = tam(a.t) > 1 ? a.t : b.t;
    if (tam(t) === 1) return { t, js: `((x, y) => ${cheia})(${a.js}, ${b.js})` };
    return { t: desloca ? a.t : t, js: `R.cada((x, y) => ${cheia})(${a.js}, ${b.js})` };
  }

  private unaria(): No {
    if (this.tem('+')) return this.unaria();
    if (this.tem('-')) {
      const e = this.unaria();
      return { t: e.t, js: escalar(e.t) === 'uint' ? this.erro('`-` em uint') : tam(e.t) > 1 ? `R.cada((x) => -x)(${e.js})` : `(-${e.js})` };
    }
    if (this.tem('!')) return { t: 'bool', js: `(!${this.converte(this.unaria(), 'bool')})` };
    const ini = this.i;
    let e = this.primaria();
    for (;;) {
      if (this.tem('.')) {
        const c = this.pecas[this.i++], n = tam(e.t);
        const onde = [...c].map((x) => COMP[x]);
        if (ehMat(e.t) || n === 1 || onde.some((k) => !(k < n))) this.erro(`\`.${c}\` em ${e.t}`);
        e = { t: vetor(escalar(e.t), onde.length), js: onde.length === 1 ? `${e.js}[${onde[0]}]` : `((v) => [${onde.map((k) => `v[${k}]`).join()}])(${e.js})` };
      } else if (this.tem('[')) {
        const k = this.converte(this.expr(), 'int');
        this.quer(']');
        e = { t: ehMat(e.t) ? `vec${tam(e.t)}` : escalar(e.t), js: `R.item(${e.js}, ${k})` };
      } else if (this.pecas[this.i] === '++' || this.pecas[this.i] === '--') {
        const op = this.pecas[this.i++][0];
        // Vale o número de antes da conta, como no GLSL.
        return { t: e.t, js: `((v) => (${this.guardar(ini, e.t, this.binaria(op, e, { t: e.t, js: '1' })).js}, v))(${e.js})` };
      } else return e;
    }
  }

  private simbolo(nome: string): Simbolo {
    for (let k = this.escopos.length - 1; k >= 0; k--) {
      const s = this.escopos[k].get(nome);
      if (s) return s;
    }
    const g = this.globais.get(nome);
    if (!g) this.erro(`nome desconhecido \`${nome}\``);
    return g;
  }

  private primaria(): No {
    const p = this.pecas[this.i++];
    if (p === '(') {
      const e = this.expr();
      this.quer(')');
      return { t: e.t, js: `(${e.js})` };
    }
    if (/^\d+u$/.test(p)) return { t: 'uint', js: p.slice(0, -1) };
    if (/^\d+$/.test(p)) return { t: 'int', js: p };
    if (/^[\d.]/.test(p)) return { t: 'float', js: String(f(Number(p))) };
    if (p === 'true' || p === 'false') return { t: 'bool', js: p };
    if (this.pecas[this.i] !== '(') {
      const s = this.simbolo(p);
      const js = s.de ? `(${s.js} ?? (() => { throw new Error('glsl: \`${p}\` sem valor'); })())` : s.js;
      if (s.n === undefined) return { t: s.t, js };
      this.quer('[');
      const k = this.converte(this.expr(), 'int');
      this.quer(']');
      return { t: s.t, js: `R.item(${js}, ${k})` };
    }
    this.i++;
    const as: No[] = [];
    const inis: number[] = [];
    while (!this.tem(')')) {
      inis.push(this.i);
      as.push(this.expr());
      this.tem(',');
    }
    return this.chamada(p, as, inis);
  }

  private chamada(nome: string, as: No[], inis: number[]): No {
    const js = as.map((a) => a.js).join();
    if (TIPOS.test(nome)) return this.construtor(nome, as);
    const propria = this.funcoes.find((q) => q.nome === nome && q.params.length === as.length && q.params.every((p, k) => p.t === as[k].t));
    if (propria) {
      this.pronta(propria);
      const chama = `F('${this.assinatura(propria)}')(${js})`;
      const saem = propria.params.flatMap((p, k) => (p.sai ? [k] : []));
      if (!saem.length) return { t: propria.t, js: chama };
      const grava = saem.map((k, o) => this.guardar(inis[k], as[k].t, { t: as[k].t, js: `$r[${o + 1}]` }).js);
      return { t: propria.t, js: `($r = ${chama}, ${grava.join()}, $r[0])` };
    }
    if (nome === 'texelFetch') return { t: 'vec4', js: `R.texel(${as[0].js}, ${this.converte(as[1], 'ivec2')})` };
    if (nome === 'texture2D' || nome === 'texture' || nome === 'textureLod' || nome === 'textureGrad') return { t: 'vec4', js: `R.amostra(${as[0].js}, ${this.converte(as[1], as[0].t === 'sampler2DArray' ? 'vec3' : 'vec2')})` };
    const maior = as.reduce((m, a) => (tam(a.t) > tam(m) ? a.t : m), as[0]?.t ?? '');
    const mistura = as.some((a) => escalar(a.t) !== escalar(maior) || (tam(a.t) > 1 && a.t !== maior));
    if (nome in JUNTAM && !mistura) return { t: JUNTAM[nome][1](maior), js: `R.junta.${nome}[0](${js})` };
    if (nome in POR_COMPONENTE && !mistura && !ehMat(maior) && (escalar(maior) === 'float' || INTEIRAS.has(nome))) {
      return { t: maior, js: tam(maior) === 1 ? `R.f(R.comp.${nome}(${js}))` : `R.cada((...x) => R.f(R.comp.${nome}(...x)))(${js})` };
    }
    return this.erro(`não há \`${nome}(${as.map((a) => a.t).join(', ')})\``);
  }

  private construtor(t: string, as: No[]): No {
    const n = tam(t), e = escalar(t);
    if (ehMat(t)) return { t, js: `R.matriz(${n}, [${as.map((a) => a.js).join()}])` };
    if (n === 1) return { t, js: `R.${e}(${tam(as[0].t) > 1 ? `${as[0].js}[0]` : as[0].js})` };
    const total = as.reduce((s, a) => s + tam(a.t), 0);
    if (as.length === 1 && total === 1) return { t, js: `Array(${n}).fill(R.${e}(${as[0].js}))` };
    if (total < n || (total > n && as.length > 1)) this.erro(`${t} com ${total} números`);
    return { t, js: `[${as.map((a) => (tam(a.t) > 1 ? `...${a.js}` : a.js)).join()}].slice(0, ${n}).map(R.${e})` };
  }
}

/**
 * Compara as duas contas em cada amostra: o maior desvio não passa de `folga`. A folga cobre o float32 e a casa em
 * que o GLSL grava a constante, e mais nada. Exige também que o resultado varie: as duas em zero não provam a conta.
 */
export function conferir<A extends readonly unknown[]>(
  amostras: readonly A[], glsl: (...a: A) => number | readonly number[], ts: (...a: A) => number | readonly number[], folga: number,
): void {
  let pior = { desvio: -1, texto: '' };
  const vistos = new Set<string>();
  for (const a of amostras) {
    const g = [glsl(...a)].flat() as number[], t = [ts(...a)].flat() as number[];
    if (g.length !== t.length) throw new Error(`o GLSL deu ${g.length} números, o TypeScript, ${t.length}`);
    const d = Math.max(...g.map((x, k) => Math.abs(x - t[k])));
    vistos.add(t.map((x) => x.toFixed(3)).join());
    if (!(d <= pior.desvio)) pior = { desvio: d, texto: `em ${JSON.stringify(a)}: GLSL ${g}, TypeScript ${t}` };
    if (!Number.isFinite(d)) break;
  }
  expect(pior.desvio, pior.texto).toBeLessThanOrEqual(folga);
  expect(vistos.size, 'o resultado não varia nas amostras').toBeGreaterThan(2);
}

/** Todas as combinações dos valores de cada eixo. */
export function grade<A extends readonly unknown[]>(...eixos: { [K in keyof A]: readonly A[K][] }): A[] {
  return (eixos as readonly (readonly unknown[])[]).reduce<unknown[][]>((s, e) => s.flatMap((a) => e.map((x) => [...a, x])), [[]]) as unknown as A[];
}
