/**
 * TEMPO DE GPU POR PASSE (registro detalhado, 2026-12-15) —
 * `EXT_disjoint_timer_query_webgl2`.
 *
 * O registro (sempre ligado) o cria onde a extensão existe (no Chrome do
 * Android ela costuma faltar): uma consulta `TIME_ELAPSED` por trecho e um
 * `coletar()` por quadro. Sem a extensão o `Pipeline` tem `cronometro = null`
 * e não faz chamada de GL a mais.
 *
 * Uma consulta de tempo por trecho, uma de cada vez (o GL não aninha
 * `TIME_ELAPSED`): o passe da cena é partido em volta do da sombra, que
 * acontece dentro do `render` dela, e os dois pedaços somam em `cena`. O
 * resultado chega alguns quadros depois; os de um quadro com `GPU_DISJOINT`
 * (troca de frequência, outra aba) são jogados fora.
 */

export type PasseGpu = 'sombra' | 'cena' | 'meio' | 'final';
const PASSES_GPU: readonly PasseGpu[] = ['sombra', 'cena', 'meio', 'final'];

interface ExtTimer {
  readonly TIME_ELAPSED_EXT: number;
  readonly GPU_DISJOINT_EXT: number;
}

interface Pendente {
  q: WebGLQuery;
  passe: PasseGpu;
  /** Último trecho do quadro: ao ler este, o quadro conta como completo. */
  fim: boolean;
}

export class CronometroGpu {
  /** Trechos livres, reaproveitados com a consulta (sem alocar por quadro). */
  private readonly livres: Pendente[] = [];
  private readonly pendentes: Pendente[] = [];
  private ativo: Pendente | null = null;
  /** ns por passe do quadro em leitura (os trechos chegam em ordem). */
  private readonly doQuadro: Record<PasseGpu, number> = { sombra: 0, cena: 0, meio: 0, final: 0 };
  /** Registro detalhado: chamado a cada quadro completo lido, com ms por passe (`registro_desempenho`). */
  aoQuadro: ((sombra: number, cena: number, meio: number, final: number) => void) | null = null;

  private constructor(
    private readonly gl: WebGL2RenderingContext,
    private readonly ext: ExtTimer,
  ) {}

  /** `null` sem a extensão. */
  static criar(gl: WebGL2RenderingContext): CronometroGpu | null {
    const ext = gl.getExtension('EXT_disjoint_timer_query_webgl2') as ExtTimer | null;
    return ext ? new CronometroGpu(gl, ext) : null;
  }

  /** Há um trecho medindo (estamos dentro do `Pipeline.render`). */
  get medindo(): boolean {
    return this.ativo !== null;
  }

  /** Fecha o trecho aberto (se houver) e abre outro para `passe`. */
  trocar(passe: PasseGpu): void {
    this.fechar(false);
    let t = this.livres.pop();
    if (!t) {
      const q = this.gl.createQuery();
      if (!q) return;
      t = { q, passe, fim: false };
    }
    t.passe = passe;
    t.fim = false;
    this.gl.beginQuery(this.ext.TIME_ELAPSED_EXT, t.q);
    this.ativo = t;
  }

  /** Fecha o trecho aberto; `fimDoQuadro` marca o último do quadro. */
  fechar(fimDoQuadro = true): void {
    const a = this.ativo;
    if (!a) return;
    this.gl.endQuery(this.ext.TIME_ELAPSED_EXT);
    a.fim = fimDoQuadro;
    this.pendentes.push(a);
    this.ativo = null;
  }

  /** Lê os resultados prontos, em ordem (no começo do quadro, fora de trecho). */
  coletar(): void {
    const gl = this.gl;
    if (gl.getParameter(this.ext.GPU_DISJOINT_EXT)) {
      for (const p of this.pendentes) this.livres.push(p);
      this.pendentes.length = 0;
      for (const p of PASSES_GPU) this.doQuadro[p] = 0;
      return;
    }
    let lidos = 0;
    for (; lidos < this.pendentes.length; lidos++) {
      const p = this.pendentes[lidos];
      if (!gl.getQueryParameter(p.q, gl.QUERY_RESULT_AVAILABLE)) break;
      this.doQuadro[p.passe] += gl.getQueryParameter(p.q, gl.QUERY_RESULT) as number;
      if (p.fim) {
        const q = this.doQuadro;
        this.aoQuadro?.(q.sombra / 1e6, q.cena / 1e6, q.meio / 1e6, q.final / 1e6);
        q.sombra = 0;
        q.cena = 0;
        q.meio = 0;
        q.final = 0;
      }
      this.livres.push(p);
    }
    if (lidos) {
      // Desloca no lugar (o `splice` devolvia um array novo a cada quadro).
      const n = this.pendentes.length - lidos;
      for (let i = 0; i < n; i++) this.pendentes[i] = this.pendentes[i + lidos];
      this.pendentes.length = n;
    }
  }

  /** O contexto WebGL voltou: as consultas do contexto velho nunca respondem, e a extensão se pede de novo. */
  recomecar(): void {
    this.gl.getExtension('EXT_disjoint_timer_query_webgl2');
    this.livres.length = 0;
    this.pendentes.length = 0;
    this.ativo = null;
    for (const p of PASSES_GPU) this.doQuadro[p] = 0;
  }
}
