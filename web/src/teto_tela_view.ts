/**
 * TETO DA TELA (⚙ › MEDIÇÃO E TESTES): quantos quadros por segundo o navegador deixa chegar à tela. O jogo espera
 * parado atrás desta tela, sem pedir quadro nenhum, e só um quadradinho se mexe: na página e depois num Worker,
 * primeiro sem tocar e depois com o dedo. As contas e as frases são de `sim/teto_tela.ts`.
 */
import { BOTAO, ESTILO, abrirTelaDeResultado } from './resultado_mapa_testes';
import { FASES_DO_TETO, duracao, medirFase, pintarPasso, respostaDoTeto, taxaDaTela, type FaseDoTeto, type MedidaDoTeto, type Trecho } from './sim/teto_tela';
import type { PedidoDoTeto, QuadrosDoWorker } from './teto_tela_worker';

/** Quanto se mede em cada fase (ms). */
const MEDE_MS = 4000;
/** Antes de contar: sem tocar, a tela ainda corre por causa do último toque; com o dedo, ela acelera logo (ms). */
const ACALMA_MS = { solto: 2500, dedo: 800 };
/** Sem o que a fase pede (o dedo, ou a mão longe da tela), ela fica sem medida depois disto (ms). */
const DESISTE_MS = 25_000;
/** O Worker que não responde não prende o teste (ms). */
const RESPOSTA_MS = 2000;
const LADO = 96;

const agora = (): number => performance.timeOrigin + performance.now();

interface OpcoesDoTeto {
  /** `new Worker(new URL(...))` fica no `main.ts`, para o Vite empacotá-lo. */
  criarWorker(): Worker;
  /** Versão, build e aparelho, para o arquivo. */
  dados(): Record<string, unknown> & { versao: string };
  /** A medida acabou ou foi cancelada: o jogo volta a andar. */
  aoSair(): void;
}

export class TesteDoTeto {
  private readonly tela = document.createElement('div');
  private readonly texto = document.createElement('div');
  private readonly daPagina = document.createElement('canvas');
  private readonly doWorker = document.createElement('canvas');
  private readonly dedos = new Set<number>();
  private worker: Worker | null = null;
  private erroDoWorker: string | null = null;
  private receber: ((tempos: number[]) => void) | null = null;
  private saiu = false;
  private readonly aoEsconder = (): void => { if (document.hidden) this.sair(); };

  constructor(private readonly op: OpcoesDoTeto) {
    this.montar();
    document.addEventListener('visibilitychange', this.aoEsconder);
    this.ligarWorker();
    void this.rodar();
  }

  private montar(): void {
    this.tela.id = 'tetoTela';
    this.tela.style.cssText = `${ESTILO};touch-action:none;user-select:none;-webkit-user-select:none;display:flex;flex-direction:column;gap:16px`;
    const titulo = document.createElement('div');
    titulo.textContent = 'TETO DA TELA';
    titulo.style.cssText = 'font-size:20px;font-weight:700';
    // O CANCELAR em cima, ao lado do título: com o celular deitado, embaixo ele ficaria fora da tela.
    const topo = document.createElement('div');
    topo.style.cssText = 'display:flex;justify-content:space-between;align-items:center';
    this.texto.style.cssText = 'white-space:pre-line;font-size:19px;min-height:7em';
    const par = document.createElement('div');
    par.style.cssText = 'display:flex;gap:24px;justify-content:center;flex:1;align-items:center';
    for (const c of [this.daPagina, this.doWorker]) {
      c.width = c.height = LADO;
      c.style.cssText = `width:${LADO}px;height:${LADO}px;border-radius:10px;background:#22303a`;
      par.appendChild(c);
    }
    const cancelar = document.createElement('button');
    cancelar.id = 'tetoCancelar';
    cancelar.textContent = 'CANCELAR';
    cancelar.style.cssText = `${BOTAO};width:auto;margin:0;padding:0 20px;background:#2b3a42;color:#eef3f0`;
    cancelar.addEventListener('click', () => this.sair());
    // Os toques não chegam ao jogo; o do CANCELAR não conta como o dedo na tela.
    for (const ev of ['pointerdown', 'pointermove', 'pointerup', 'pointercancel', 'touchstart', 'touchmove'] as const) {
      this.tela.addEventListener(ev, (e) => {
        e.stopPropagation();
        if (ev === 'pointerdown' && e.target !== cancelar) this.dedos.add((e as PointerEvent).pointerId);
        if (ev === 'pointerup' || ev === 'pointercancel') this.dedos.delete((e as PointerEvent).pointerId);
      });
    }
    // O toque longo não pode abrir o menu do navegador, que solta o dedo.
    this.tela.addEventListener('contextmenu', (e) => e.preventDefault());
    topo.append(titulo, cancelar);
    this.tela.append(topo, this.texto, par);
    document.body.appendChild(this.tela);
  }

  private ligarWorker(): void {
    try {
      const canvas = this.doWorker.transferControlToOffscreen();
      this.worker = this.op.criarWorker();
      this.worker.onmessage = (ev: MessageEvent<QuadrosDoWorker>) => this.receber?.(ev.data.tempos);
      this.worker.onerror = () => { this.erroDoWorker = 'o Worker não abriu'; };
      this.worker.postMessage({ canvas } satisfies PedidoDoTeto, [canvas]);
    } catch {
      this.erroDoWorker = 'este navegador não desenha fora da página';
    }
  }

  private async rodar(): Promise<void> {
    const medidas: MedidaDoTeto[] = [];
    for (const [i, f] of FASES_DO_TETO.entries()) {
      if (this.saiu) return;
      medidas.push(f.worker && this.erroDoWorker ? medirFase(f.id, [], [], this.erroDoWorker) : await this.medir(f, `${i + 1} de ${FASES_DO_TETO.length}`));
    }
    if (this.saiu) return;
    const bateria = await lerBateria();
    if (this.saiu) return;
    this.sair();
    const dados = this.op.dados();
    abrirTelaDeResultado({
      titulo: 'TETO DA TELA',
      notas: ['Quantos quadros por segundo o navegador deixa chegar à tela, com o jogo parado e só um quadradinho se mexendo.', `versão ${dados.versao}`],
      secoes: respostaDoTeto(medidas),
      arquivo: 'teto-da-tela',
      versao: dados.versao,
      tudo: () => JSON.stringify({ teto_tela: {
        ...dados, tela_hz: taxaDaTela(medidas), bateria, medidas,
        metodo: 'fps = quadros (requestAnimationFrame) por segundo dentro do tempo medido; ritmo = 1000 / a mediana do intervalo; tela_hz = a taxa comum mais perto do maior ritmo; pagina = canvas 2D na thread da página; worker = OffscreenCanvas 2D num Worker, com a página parada; _dedo = só o tempo com o dedo na tela; que o quadro do Worker aparece na tela não se mede, só que o navegador o pediu',
      } }),
    });
  }

  /** Uma fase: anda, espera o dedo estar como ela pede e conta só esse tempo. */
  private async medir(f: FaseDoTeto, qual: string): Promise<MedidaDoTeto> {
    const tempos: number[] = [], trechos: Trecho[] = [], comeco = agora();
    let andando = true, certoDesde = comeco;
    if (f.worker) this.worker!.postMessage({ andar: true } satisfies PedidoDoTeto);
    else {
      const c = this.daPagina.getContext('2d')!;
      const passo = (t: number): void => {
        if (!andando) return;
        tempos.push(performance.timeOrigin + t);
        pintarPasso(c, LADO, tempos.length);
        requestAnimationFrame(passo);
      };
      requestAnimationFrame(passo);
    }
    let desistiu = false;
    while (!this.saiu) {
      await new Promise((r) => setTimeout(r, 50));
      const t = agora(), certo = this.dedos.size > 0 === f.dedo, aberto = certo && t - certoDesde > ACALMA_MS[f.dedo ? 'dedo' : 'solto'];
      if (!certo) certoDesde = t;
      // O trecho aberto cresce; o dedo que muda o fecha onde estava na última olhada.
      if (aberto) {
        const inicio = certoDesde + ACALMA_MS[f.dedo ? 'dedo' : 'solto'], ultimo = trechos.at(-1);
        if (ultimo?.[0] === inicio) trechos[trechos.length - 1] = [inicio, t];
        else trechos.push([inicio, t]);
      }
      const feito = duracao(trechos);
      if (feito >= MEDE_MS) break;
      if (t - comeco > DESISTE_MS) { desistiu = true; break; }
      this.dizer(f, qual, certo, Math.ceil((MEDE_MS - feito) / 1000));
    }
    andando = false;
    const lidos = f.worker ? await this.pararWorker() : tempos;
    const falta = desistiu ? (f.dedo ? 'faltou o dedo na tela' : 'o dedo não saiu da tela') : null;
    return medirFase(f.id, falta ? [] : lidos, falta ? [] : trechos, falta ?? (f.worker ? this.erroDoWorker : null));
  }

  private pararWorker(): Promise<number[]> {
    return new Promise((ok) => {
      const relogio = setTimeout(() => {
        this.erroDoWorker ??= 'o Worker não respondeu';
        ok([]);
      }, RESPOSTA_MS);
      this.receber = (tempos) => { clearTimeout(relogio); ok(tempos); };
      this.worker!.postMessage({ andar: false } satisfies PedidoDoTeto);
    });
  }

  private dizer(f: FaseDoTeto, qual: string, certo: boolean, falta: number): void {
    const pede = f.dedo ? (certo ? 'Continue mexendo o dedo devagar, sem tirar da tela.' : 'ENCOSTE O DEDO na tela e fique mexendo devagar.')
      : (certo ? 'Não toque na tela.' : 'TIRE O DEDO da tela.');
    const t = `${qual} · ${f.worker ? 'fora da página' : 'na página'}\n${pede}\n${certo ? `faltam ${falta} s` : 'esperando'}\n\nA economia de bateria tem de estar DESLIGADA: ela trava a tela em 60.`;
    // Só quando muda: escrever a cada volta pediria quadros à página.
    if (this.texto.textContent !== t) this.texto.textContent = t;
  }

  private sair(): void {
    if (this.saiu) return;
    this.saiu = true;
    document.removeEventListener('visibilitychange', this.aoEsconder);
    this.worker?.terminate();
    this.tela.remove();
    this.op.aoSair();
  }
}

/** A carga e o carregador, onde o navegador conta; se a economia está ligada, nenhum conta. */
async function lerBateria(): Promise<{ carregando: boolean; nivel: number } | null> {
  try {
    const b = await (navigator as Navigator & { getBattery?: () => Promise<{ charging: boolean; level: number }> }).getBattery?.();
    return b ? { carregando: b.charging, nivel: b.level } : null;
  } catch {
    return null;
  }
}
