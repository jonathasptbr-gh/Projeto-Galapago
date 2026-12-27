/**
 * O contexto WebGL VIGIADO na corrida do TESTE GERAL: que chamadas demoram e onde a CPU ficou sem chamar nada.
 * Troca as funções no próprio objeto do contexto (o three as chama por ele) e as devolve na ordem inversa, para ele
 * voltar ao que era.
 */
import { chamar, type Fn } from './contador_gl';


/** Põe `criar(nome, original, crua)` no lugar de cada função do contexto; `null` deixa a que está. A `crua` é a do contexto, por posição, para quem não pode alocar. Devolve o desfazer. */
function trocarFuncoes(gl: object, criar: (nome: string, real: Fn, crua: Fn) => Fn | null): () => void {
  const alvo = gl as Record<string, unknown>, voltas: (() => void)[] = [];
  const nomes = new Set<string>();
  for (let p: object | null = gl; p && p !== Object.prototype; p = Object.getPrototypeOf(p) as object | null) {
    for (const [nome, d] of Object.entries(Object.getOwnPropertyDescriptors(p))) if (typeof d.value === 'function' && nome !== 'constructor') nomes.add(nome);
  }
  for (const nome of nomes) {
    const antes = alvo[nome] as Fn, propria = Object.hasOwn(gl, nome), nova = criar(nome, (...a) => antes.apply(gl, a), antes);
    if (!nova) continue;
    alvo[nome] = nova;
    voltas.push(() => {
      if (propria) alvo[nome] = antes;
      else delete alvo[nome];
    });
  }
  let feito = false;
  return () => {
    if (feito) return;
    feito = true;
    for (const v of voltas.reverse()) v();
  };
}

/** Chamada mais longa que isto (ms) é longa: o envio comum leva microssegundos, e só a fila cheia (ou uma leitura) segura tanto. */
const LONGA_MS = 0.5;

/** As que recebem o programa: a primeira consulta de um programa novo é a que espera ele ficar pronto. */
const DO_PROGRAMA = /^(useProgram|getProgram(Parameter|InfoLog)|getActive(Uniform|Attrib)|get(Uniform|Attrib)Location)$/;
/** As chamadas longas guardadas por quadro, as piores; as outras só somam. */
const LONGAS_MAX = 12;
/** `programa`: o que estava em uso, nos desenhos, ou o da própria chamada. */
export interface ChamadaLonga { nome: string; ms: number; programa?: string }
/** O trecho mais longo sem chamada GL nenhuma, do começo do quadro à última delas: ali a CPU estava no JS, na coleta de memória ou parada pelo sistema. `de`: a chamada antes dele (`null`: o começo do quadro). */
export interface VaoDoGl { ms: number; de: string | null; ate: string; programa?: string }
/**
 * O GL de um quadro: o tempo em todas as chamadas, as longas, o maior vão até uma delas (`null`: nenhuma chamada) e
 * `depois_ms`, da última até o quadro seguinte: o que veio depois do desenho e a espera normal da tela.
 */
export interface GlDoQuadro { ms: number; longas: ChamadaLonga[]; vao: VaoDoGl | null; depois_ms: number }

/**
 * Vigia o contexto quadro a quadro na corrida do TESTE GERAL. Todas as chamadas: com a fila da GPU cheia, a que
 * espera é qualquer uma, até um uniform. Nenhum objeto por chamada, só na longa e no fim do quadro: o lixo daria ele
 * mesmo o engasgo que se procura.
 */
export class VigiaGl {
  private readonly voltar: () => void;
  private ms = 0;
  private longas: ChamadaLonga[] = [];
  private programa: unknown = null;
  /** Quando acabou a última chamada (ou começou o quadro), e qual foi. */
  private fim: number;
  private ultima: string | null = null;
  private vaoMs = -1;
  private vaoDe: string | null = null;
  private vaoAte = '';
  private vaoPrograma: unknown = null;

  constructor(gl: object, private readonly nomeDe: (programa: unknown) => string | undefined, private readonly agora: () => number = () => performance.now()) {
    this.fim = agora();
    this.voltar = trocarFuncoes(gl, (nome, _, crua) => {
      const vigia = this, usa = nome === 'useProgram', recebe = DO_PROGRAMA.test(nome), desenha = nome.startsWith('draw');
      return function (a?: unknown, b?: unknown, c?: unknown, d?: unknown, e?: unknown, g?: unknown, h?: unknown, i?: unknown, j?: unknown, k?: unknown, l?: unknown, m?: unknown) {
        // eslint-disable-next-line prefer-rest-params
        const n = arguments.length, t = agora(), r = chamar(crua, gl, n, a, b, c, d, e, g, h, i, j, k, l, m), fim = agora(), ms = fim - t;
        if (t - vigia.fim > vigia.vaoMs) {
          vigia.vaoMs = t - vigia.fim;
          vigia.vaoDe = vigia.ultima;
          vigia.vaoAte = nome;
          vigia.vaoPrograma = vigia.programa;
        }
        vigia.fim = fim;
        vigia.ultima = nome;
        if (usa) vigia.programa = a;
        vigia.ms += ms;
        if (ms > LONGA_MS) vigia.guardar(nome, ms, recebe || desenha ? nomeDe(recebe ? a : vigia.programa) : undefined);
        return r;
      };
    });
  }

  /** Com a lista cheia, sai a menor: a chamada culpada pode vir depois de muitas curtas. */
  private guardar(nome: string, ms: number, programa: string | undefined): void {
    if (this.longas.length === LONGAS_MAX) {
      const menor = this.longas.reduce((m, l, i, t) => (l.ms < t[m].ms ? i : m), 0);
      if (this.longas[menor].ms >= ms) return;
      this.longas.splice(menor, 1);
    }
    this.longas.push(programa ? { nome, ms, programa } : { nome, ms });
  }

  /** O que passou desde a última vez; chamar no começo do quadro. A lista sai com quem a pediu: a do quadro seguinte é outra. */
  quadro(): GlDoQuadro {
    const programa = this.vaoPrograma === null ? undefined : this.nomeDe(this.vaoPrograma);
    const vao = this.vaoMs < 0 ? null : { ms: this.vaoMs, de: this.vaoDe, ate: this.vaoAte, ...(programa ? { programa } : {}) };
    const agora = this.agora(), r = { ms: this.ms, longas: this.longas, vao, depois_ms: agora - this.fim };
    this.ms = 0;
    this.longas = [];
    this.vaoMs = -1;
    this.ultima = null;
    this.fim = agora;
    return r;
  }

  soltar(): void {
    this.voltar();
  }
}
