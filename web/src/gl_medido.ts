/**
 * O contexto WebGL trocado, só na medição: por um instante (`medida_cpu`), VAZIO, em que nada chega ao
 * driver e sobra o JS, ou CRONOMETRADO, que diz que chamadas demoram; ou VIGIADO, na corrida inteira do
 * mapa. Troca as funções no próprio objeto
 * do contexto (o three as chama por ele) e as devolve na ordem inversa, para ele voltar ao que era.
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

/** O que só manda desenhar ou escolhe com que estado: some no GL vazio. O resto (criar, compilar, ler, `pixelStorei`) segue real. */
const SO_ESTADO = /^(uniform|draw|clear|blend|depth|stencil|scissor|viewport|cullFace|frontFace|polygonOffset|colorMask|lineWidth|sampleCoverage|enable$|disable$|useProgram|blitFramebuffer|invalidate|copyTex|copyBuffer|readBuffer|framebuffer|renderbufferStorage|vertexAttrib\d|vertexAttribI4|bindFramebuffer|bindRenderbuffer|bindSampler|bindBufferBase|bindBufferRange)/;
const ENVIA_BUFFER = /^buffer(Sub)?Data$/;
const ENVIA_TEXTURA = /^(compressed)?[tT]ex((Sub)?Image|Storage|Parameter)|^generateMipmap$/;
/** O que fica gravado no VAO: perdido, o desenho seguinte sairia com atributo velho. */
const NO_VAO = /^(enable|disable)VertexAttribArray$|^vertexAttrib(I?Pointer|Divisor)$/;
const [ARRAY_BUFFER, ELEMENT_ARRAY_BUFFER, TEXTURE0, CUBO, CUBO_FACE] = [0x8892, 0x8893, 0x84c0, 0x8513, 0x8515];

/** Quantas chamadas passaram ao driver com o GL vazio (envio de dado e atributo, que o quadro de verdade vai precisar) e alvos nascidos nele. */
export interface PassouNoVazio { envios: number; alvos: number }

/**
 * O GL sem fazer nada. O dado que sobe (buffer, textura) e o atributo do VAO passam de verdade, ligados no
 * objeto que o three crê ligado: o three não os manda de novo. O estado volta por quem chama (`soltarEstado`).
 */
export function esvaziarGl(gl: object, passou: PassouNoVazio): () => void {
  const buffers = new Map<unknown, unknown>(), texturas = new Map<string, unknown>();
  let unidade: unknown = TEXTURE0, vao: unknown = null;
  const real: Record<string, Fn> = {};
  const nada = (): void => {};
  const ligarBuffer = (alvo: unknown): void => {
    // O índice mora no VAO; os outros alvos são do contexto.
    if (alvo === ELEMENT_ARRAY_BUFFER) real.bindVertexArray(vao);
    real.bindBuffer(alvo, buffers.get(alvo) ?? null);
  };
  return trocarFuncoes(gl, (nome, original) => {
    real[nome] = original;
    if (nome === 'bindBuffer') return (alvo, b) => {
      buffers.set(alvo, b);
      if (alvo === ELEMENT_ARRAY_BUFFER) { passou.envios++; ligarBuffer(alvo); }
    };
    if (nome === 'bindTexture') return (alvo, t) => { texturas.set(`${String(unidade)}:${String(alvo)}`, t); };
    if (nome === 'activeTexture') return (u) => { unidade = u; };
    if (nome === 'bindVertexArray') return (v) => { vao = v; };
    if (ENVIA_BUFFER.test(nome)) return (...a) => {
      passou.envios++;
      ligarBuffer(a[0]);
      return original(...a);
    };
    if (ENVIA_TEXTURA.test(nome)) return (...a) => {
      passou.envios++;
      const n = Number(a[0]), alvo = n >= CUBO_FACE && n < CUBO_FACE + 6 ? CUBO : n;
      real.activeTexture(unidade);
      real.bindTexture(alvo, texturas.get(`${String(unidade)}:${alvo}`) ?? null);
      return original(...a);
    };
    if (NO_VAO.test(nome)) return (...a) => {
      passou.envios++;
      real.bindVertexArray(vao);
      ligarBuffer(ARRAY_BUFFER);
      return original(...a);
    };
    if (nome === 'createFramebuffer') return (...a) => {
      passou.alvos++;
      return original(...a);
    };
    return SO_ESTADO.test(nome) ? nada : null;
  });
}

/** Chamada mais longa que isto (ms) é longa: o envio comum leva microssegundos, e só a fila cheia (ou uma leitura) segura tanto. */
const LONGA_MS = 0.5;
export interface ChamadasGl { chamadas: number; ms: number; longas: number; longas_ms: number; quais: Record<string, { vezes: number; ms: number; pior_ms: number }> }
export const semChamadas = (): ChamadasGl => ({ chamadas: 0, ms: 0, longas: 0, longas_ms: 0, quais: {} });

/** Cronometra cada chamada e soma em `c`. */
export function cronometrarGl(gl: object, c: ChamadasGl, agora: () => number = () => performance.now()): () => void {
  return trocarFuncoes(gl, (nome, original) => (...a) => {
    const t = agora(), r = original(...a), ms = agora() - t;
    c.chamadas++;
    c.ms += ms;
    if (ms > LONGA_MS) {
      const q = (c.quais[nome] ??= { vezes: 0, ms: 0, pior_ms: 0 });
      c.longas++;
      c.longas_ms += ms;
      q.vezes++;
      q.ms += ms;
      q.pior_ms = Math.max(q.pior_ms, ms);
    }
    return r;
  });
}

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
 * Vigia o contexto quadro a quadro na corrida do MAPA DE TESTES. Todas as chamadas: com a fila da GPU cheia, a que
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
