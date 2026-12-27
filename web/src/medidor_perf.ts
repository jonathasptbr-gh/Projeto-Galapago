/**
 * MEDIDOR DE DESEMPENHO PARA O APARELHO (`?perf=1`, RV-D) — números para o
 * operador medir no celular e mandar de volta, sem console.
 *
 * Desligado, não existe: `main.ts` só cria o medidor com `?perf=1` (ou depois
 * de um link com ele, guardado em `galapago-perf`; `?perf=0` desliga) e os
 * ganchos do laço são `perf?.…`. Ligado, mostra no canto da tela: FPS médio e
 * 1% pior dos últimos 5 s, ms por quadro (real e só CPU), draw calls,
 * triângulos, qualidade, DPR e resolução; e botões que DESLIGAM um sistema
 * por vez para ver o FPS mudar:
 *
 * - SOMBRA: o mapa de sombra para de ser redesenhado (fica congelado; a
 *   leitura nos materiais continua) — mede o passe da sombra;
 * - COPA T3: some a folhagem T3 (`copa-t3`); as árvores ficam sem copa;
 * - FLORA: some toda a flora instanciada (troncos, copas, plantas, rochas);
 * - GRAMA: some a grama volumétrica (tufos, cartões, flores, moitas da beira);
 * - ÁGUA: some a lâmina d'água (lago, rio e poças), como a etapa `agua` do
 *   etapas da GPU;
 * - PÓS: sem feixes, tilt-shift e FXAA (o passe final continua);
 * - DPR 1: desenha a 1 pixel por pixel CSS (mede o custo da resolução).
 *
 * Mostra também o p95 e o p99 do quadro e, se o navegador tiver
 * `EXT_disjoint_timer_query_webgl2`, o tempo de GPU por passe (sombra, cena,
 * meio, final; `cronometro_gpu.ts`) — no Chrome do Android ela costuma faltar.
 *
 * MEDIR roda a sequência sozinho (base e cada sistema desligado, ~5 s cada) e
 * monta a tabela; COPIAR põe o texto na área de transferência. O medidor só
 * esconde objetos durante o desenho e devolve tudo depois: nada do jogo muda.
 */
import type * as THREE from 'three';
import type { Pipeline } from './render';
import { copiarTexto } from './copiar_baixar';
import { CronometroGpu, PASSES_GPU } from './cronometro_gpu';
import { percentilOrdenado } from './sim/estatistica';
import { categoriaDe, type Categoria } from './visibilidade';

/** Resumo de uma janela de intervalos de quadro (ms). */
export interface ResumoPerf {
  quadros: number;
  fpsMedio: number;
  /** FPS do 1% de quadros mais lentos (média dos intervalos desse 1%). */
  fps1Pior: number;
  msMedio: number;
  msMax: number;
  /** Percentis do intervalo de quadro (ms), a mesma conta do painel `debug=1`. */
  msP95: number;
  msP99: number;
}

/** FPS médio e 1% pior de uma lista de intervalos (ms). Pura, testada. */
export function resumirPerf(intervalos: readonly number[]): ResumoPerf | null {
  const n = intervalos.length;
  if (n === 0) return null;
  let soma = 0;
  let max = 0;
  for (const v of intervalos) {
    soma += v;
    if (v > max) max = v;
  }
  const ordenados = Float64Array.from(intervalos).sort();
  const k = Math.max(1, Math.round(n * 0.01));
  let somaPior = 0;
  for (let i = 0; i < k; i++) somaPior += ordenados[n - 1 - i];
  const msMedio = soma / n;
  return {
    quadros: n, fpsMedio: 1000 / msMedio, fps1Pior: 1000 / (somaPior / k), msMedio, msMax: max,
    msP95: percentilOrdenado(ordenados, 95), msP99: percentilOrdenado(ordenados, 99),
  };
}

/** `?perf=1` liga e guarda; `?perf=0` desliga e apaga; sem parâmetro, vale o guardado. */
export function perfPedido(busca: string, ler: (k: string) => string | null, gravar: (k: string, v: string | null) => void): boolean {
  const v = new URLSearchParams(busca).get('perf');
  if (v === '1') gravar('galapago-perf', '1');
  if (v === '0') gravar('galapago-perf', null);
  return v === '1' || (v !== '0' && ler('galapago-perf') === '1');
}

type Chave = 'sombra' | 't3' | 'flora' | 'grama' | 'agua' | 'pos' | 'dpr';
const BOTOES: ReadonlyArray<[Chave, string]> = [
  ['sombra', 'SOMBRA'], ['t3', 'COPA T3'], ['flora', 'FLORA'], ['grama', 'GRAMA'],
  ['agua', 'ÁGUA'], ['pos', 'PÓS'], ['dpr', 'DPR 1'],
];
const JANELA_MS = 5000;
/** Na sequência MEDIR: espera para assentar e janela medida, por etapa. */
const ASSENTAR_MS = 1500;
const MEDIR_MS = 5000;

const FLORA: readonly Categoria[] = ['copas', 'troncos', 'plantas', 'rochas'];
/** A categoria de cada objeto visto: a varredura roda todo quadro e não pode pesar no `cpu` medido. */
const categorias = new WeakMap<THREE.Object3D, Categoria>();

/** O que esconder: true = o objeto (e tudo embaixo dele) some no desenho. */
function esconde(o: THREE.Object3D, off: Record<Chave, boolean>): boolean {
  if (off.grama && o.name === 'grama') return true;
  if (off.t3 && ((o as THREE.Mesh).material as THREE.Material | undefined)?.name === 'copa-t3') return true;
  if (!off.flora && !off.agua) return false;
  let c = categorias.get(o);
  if (c === undefined) categorias.set(o, (c = categoriaDe(o)));
  return (off.agua && c === 'agua') || (off.flora && FLORA.includes(c));
}

export interface DependenciasPerf {
  pipeline: Pipeline;
  qualidade: () => string;
  /** Reaplica o perfil de qualidade atual (desfaz PÓS e DPR 1). */
  reaplicarQualidade: () => void;
}

export class MedidorPerf {
  private readonly d: DependenciasPerf;
  private readonly intervalos: number[] = [];
  private readonly cpu: number[] = [];
  private readonly tempos: number[] = [];
  private readonly off: Record<Chave, boolean> = { sombra: false, t3: false, flora: false, grama: false, agua: false, pos: false, dpr: false };
  private readonly escondidos: THREE.Object3D[] = [];
  private readonly painel: HTMLDivElement;
  private readonly texto: HTMLPreElement;
  private readonly botoes = new Map<Chave, HTMLButtonElement>();
  private calls = 0;
  private tris = 0;
  private ultimoTexto = 0;
  private sequencia: { etapas: Array<Chave | null>; i: number; inicio: number; linhas: string[] } | null = null;
  private resultado = '';
  /** Tempo de GPU por passe; `null` sem a extensão. */
  private readonly cronometro: CronometroGpu | null;

  constructor(d: DependenciasPerf) {
    this.d = d;
    const gl = d.pipeline.renderer.getContext();
    this.cronometro = typeof WebGL2RenderingContext !== 'undefined' && gl instanceof WebGL2RenderingContext
      ? CronometroGpu.criar(gl)
      : null;
    d.pipeline.cronometro = this.cronometro;
    const p = document.createElement('div');
    p.id = 'perf';
    p.style.cssText = 'position:fixed;left:6px;top:calc(env(safe-area-inset-top) + 120px);z-index:70;max-width:calc(100vw - 12px);'
      + 'font:11px/1.3 ui-monospace,monospace;color:#fff;background:rgba(0,0,0,.6);border-radius:6px;padding:5px 6px;';
    this.texto = document.createElement('pre');
    this.texto.style.cssText = 'margin:0 0 4px;white-space:pre-wrap;pointer-events:none;text-shadow:0 1px 2px #000';
    p.appendChild(this.texto);
    const linha = document.createElement('div');
    linha.style.cssText = 'display:flex;flex-wrap:wrap;gap:3px';
    const botao = (rotulo: string, f: () => void): HTMLButtonElement => {
      const b = document.createElement('button');
      b.textContent = rotulo;
      b.style.cssText = 'font:10px ui-monospace,monospace;padding:5px 6px;border:1px solid #fff8;border-radius:4px;background:#2a4;color:#fff';
      b.addEventListener('click', (e) => { e.stopPropagation(); f(); });
      linha.appendChild(b);
      return b;
    };
    for (const [k, r] of BOTOES) this.botoes.set(k, botao(r, () => this.alternar(k)));
    botao('MEDIR', () => this.iniciarSequencia()).style.background = '#246';
    botao('COPIAR', () => this.copiar()).style.background = '#246';
    p.appendChild(linha);
    document.body.appendChild(p);
    this.painel = p;
  }

  private alternar(k: Chave, valor = !this.off[k]): void {
    this.off[k] = valor;
    const b = this.botoes.get(k);
    if (b) b.style.background = valor ? '#a33' : '#2a4';
    if (k === 'pos' || k === 'dpr') {
      this.d.reaplicarQualidade();
      this.reafirmar();
    }
    // Recomeça a janela: o número novo não mistura com o de antes.
    this.intervalos.length = 0;
    this.cpu.length = 0;
    this.tempos.length = 0;
    this.cronometro?.zerar();
  }

  /** PÓS e DPR 1 por cima do perfil (a troca de qualidade nas opções os desfaz). */
  private reafirmar(): void {
    const pl = this.d.pipeline;
    if (this.off.pos) pl.setQualidade(false, false, false);
    if (this.off.dpr && pl.dpr !== 1) pl.setDpr(1);
  }

  /** Antes do `pipeline.render`: esconde o que está desligado. */
  antes(cena: THREE.Object3D): void {
    this.reafirmar();
    this.d.pipeline.renderer.shadowMap.autoUpdate = !this.off.sombra;
    if (this.off.t3 || this.off.flora || this.off.grama || this.off.agua) this.varrer(cena);
  }

  private varrer(o: THREE.Object3D): void {
    for (const f of o.children) {
      if (!f.visible) continue;
      if (esconde(f, this.off)) {
        f.visible = false;
        this.escondidos.push(f);
      } else if (f.children.length) this.varrer(f);
    }
  }

  /** Depois do `pipeline.render`: devolve o que foi escondido e lê os contadores. */
  depois(): void {
    for (const o of this.escondidos) o.visible = true;
    this.escondidos.length = 0;
    const s = this.d.pipeline.getStats();
    this.calls = s.calls;
    this.tris = s.triangles;
  }

  /** Um quadro: intervalo real (ms, desde o anterior) e trabalho de CPU do laço (ms). */
  quadro(intervaloMs: number, cpuMs: number): void {
    const agora = performance.now();
    if (intervaloMs > 0 && intervaloMs < 2000) {
      this.intervalos.push(intervaloMs);
      this.cpu.push(cpuMs);
      this.tempos.push(agora);
    }
    while (this.tempos.length && agora - this.tempos[0] > JANELA_MS) {
      this.tempos.shift();
      this.intervalos.shift();
      this.cpu.shift();
    }
    this.passoSequencia(agora);
    if (agora - this.ultimoTexto > 500) {
      this.ultimoTexto = agora;
      this.texto.textContent = this.linhas().join('\n');
    }
  }

  private media(v: readonly number[]): number {
    let s = 0;
    for (const x of v) s += x;
    return v.length ? s / v.length : 0;
  }

  /** Uma linha curta com o estado agora (vai na tabela do MEDIR). */
  private linhaCurta(rotulo: string): string {
    const r = resumirPerf(this.intervalos);
    if (!r) return `${rotulo}: —`;
    return `${rotulo.padEnd(8)} ${r.fpsMedio.toFixed(1).padStart(5)} fps  1%pior ${r.fps1Pior.toFixed(1).padStart(5)}  `
      + `${r.msMedio.toFixed(1)} ms  p95 ${r.msP95.toFixed(1)}  p99 ${r.msP99.toFixed(1)}  `
      + `cpu ${this.media(this.cpu).toFixed(1)} ms  calls ${this.calls}  tri ${Math.round(this.tris / 1000)}k${this.cronometro ? `  gpu ${this.textoGpu()}` : ''}`;
  }

  /** ms de GPU por passe (média da janela), ou o aviso de que não há como medir. */
  private textoGpu(): string {
    if (!this.cronometro) return 'sem EXT_disjoint_timer_query_webgl2';
    const m = this.cronometro.media();
    if (!m) return '—';
    let total = 0;
    const partes = PASSES_GPU.map((p) => {
      total += m[p];
      return `${p} ${m[p].toFixed(1)}`;
    });
    return `${partes.join(' ')} = ${total.toFixed(1)} ms`;
  }

  private cabecalho(): string {
    const pl = this.d.pipeline;
    const t = pl.getSize();
    return `qualidade ${this.d.qualidade()}  dpr ${pl.dpr} (tela ${window.devicePixelRatio.toFixed(2)})  ${t.w}×${t.h}`;
  }

  private linhas(): string[] {
    const r = resumirPerf(this.intervalos);
    const out = [this.cabecalho()];
    if (r) {
      out.push(`fps ${r.fpsMedio.toFixed(1)}  1% pior ${r.fps1Pior.toFixed(1)}  (${r.quadros} q em 5 s)`);
      out.push(`quadro ${r.msMedio.toFixed(1)} ms  p95 ${r.msP95.toFixed(1)}  p99 ${r.msP99.toFixed(1)}  (max ${r.msMax.toFixed(0)})  cpu ${this.media(this.cpu).toFixed(1)} ms`);
    } else out.push('fps —');
    out.push(`gpu ms/quadro: ${this.textoGpu()}`);
    out.push(`calls ${this.calls}  tri ${(this.tris / 1e6).toFixed(2)}M`);
    const desl = BOTOES.filter(([k]) => this.off[k]).map(([, r2]) => r2);
    if (desl.length) out.push(`desligado: ${desl.join(', ')}`);
    if (this.sequencia) out.push(`MEDINDO ${this.sequencia.i + 1}/${this.sequencia.etapas.length}… não toque na tela`);
    else if (this.resultado) out.push(this.resultado);
    return out;
  }

  private iniciarSequencia(): void {
    for (const [k] of BOTOES) if (this.off[k]) this.alternar(k, false);
    this.resultado = '';
    this.sequencia = { etapas: [null, ...BOTOES.map(([k]) => k), null], i: 0, inicio: performance.now(), linhas: [this.cabecalho()] };
  }

  private passoSequencia(agora: number): void {
    const s = this.sequencia;
    if (!s || agora - s.inicio < ASSENTAR_MS + MEDIR_MS) return;
    const k = s.etapas[s.i];
    const rotulo = k === null ? (s.i === 0 ? 'base' : 'base fim') : `-${BOTOES.find(([c]) => c === k)?.[1] ?? k}`;
    s.linhas.push(this.linhaCurta(rotulo));
    if (k !== null) this.alternar(k, false);
    s.i++;
    if (s.i >= s.etapas.length) {
      this.resultado = s.linhas.join('\n');
      this.sequencia = null;
      return;
    }
    const prox = s.etapas[s.i];
    if (prox !== null) this.alternar(prox, true);
    s.inicio = agora;
    // A janela só conta depois de assentar (o primeiro quadro sem o sistema é o caro).
    setTimeout(() => { this.intervalos.length = 0; this.cpu.length = 0; this.tempos.length = 0; this.cronometro?.zerar(); }, ASSENTAR_MS);
  }

  private copiar(): void {
    const texto = (this.resultado || this.linhas().join('\n')) + `\n${navigator.userAgent}`;
    /** Última via: o texto à vista, selecionado, para copiar à mão. */
    const area = (): void => {
      const t = document.createElement('textarea');
      t.value = texto;
      t.style.cssText = 'position:fixed;left:6px;right:6px;bottom:6px;height:40vh;z-index:80;font:10px monospace';
      t.addEventListener('blur', () => t.remove());
      document.body.appendChild(t);
      t.focus();
      t.select();
    };
    void copiarTexto(texto).then((ok) => {
      if (ok) this.resultado = this.resultado || 'copiado';
      else area();
    });
  }

  /** Para testes e captura: o painel existe. */
  get elemento(): HTMLDivElement {
    return this.painel;
  }

  /** Captura (RV-D): liga ou desliga um sistema pelo nome. */
  definir(k: Chave, desligado: boolean): void {
    this.alternar(k, desligado);
  }

  /** Captura (RV-D): resumo da janela atual. */
  resumo(): (ResumoPerf & { cpuMs: number; calls: number; tris: number; gpuMs: Record<string, number> | null }) | null {
    const r = resumirPerf(this.intervalos);
    return r ? { ...r, cpuMs: this.media(this.cpu), calls: this.calls, tris: this.tris, gpuMs: this.cronometro?.media() ?? null } : null;
  }
}
