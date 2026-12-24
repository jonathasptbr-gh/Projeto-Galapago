/**
 * LC4 — REVISÃO (⚙ › MEDIÇÃO E TESTES): passa pelas cenas de
 * `dados/revisao.json` no mundo de ensaio (o do MAPA DE TESTES: sem ler nem
 * gravar o save) e troca ANTES e DEPOIS no mesmo lugar e na mesma câmera. A
 * opção que só vale recarregando recarrega e volta ao ponto em que ela estava.
 * O andamento mora na aba; ✕ volta ao jogo do jogador.
 */
import cfgJson from '../../dados/revisao.json';
import { armazenamentoDaAba as aba } from './armazenamento';
import { CONFIG_MAPA, guardarVolta, urlDoEnsaio, voltarDoEnsaio } from './mapa_testes_view';
import { LARGURA_JANELA } from './sim/mapa/campo';
import { cantoDaJanela, cenaVizinha, filaDaRevisao, opcoesDaCena, pacoteSeguinte, type CenaNaFila, type CenaRevisao, type ConfigRevisao } from './sim/revisao';
import { TESTES_LIGA_DESLIGA, aplicarTestesIniciais, estadoDosTestes } from './testes_versao';

export const CONFIG_REVISAO = cfgJson as ConfigRevisao;
const FILA = filaDaRevisao(CONFIG_REVISAO);
const CHAVE = 'galapago-revisao';
/** Teto (ms) de cada espera pela janela: passa adiante com o que houver. */
const ESPERA_MS = 45_000;
/** Quadros para o aviso aparecer antes de uma conta longa, e para a cena assentar. */
const QUADROS_DO_AVISO = 2;
/** Quanto (ms) a câmera leva para chegar nela depois do salto. */
const ASSENTA_MS = 1_200;
/** Até aqui (m) do ponto da cena, a troca a põe de volta nele. */
const DERIVA = 3;

/** Onde ela está e como se olha: metros do mundo, rumo dela, giro e altura da vista. */
export interface Pose { x: number; z: number; olhar: [number, number]; yaw: number; altura: number }

interface Andamento {
  i: number;
  depois: boolean;
  /** Onde a busca dos lugares começa: o começo do mundo. */
  inicio: Pose | null;
  /** O ponto achado de cada cena. */
  poses: Record<number, Pose>;
  /** O ponto a que a recarga volta. */
  aqui: Pose | null;
}

function lerAndamento(): Andamento {
  const novo: Andamento = { i: 0, depois: true, inicio: null, poses: {}, aqui: null };
  try {
    const a = JSON.parse(aba()?.getItem(CHAVE) ?? 'null') as Andamento | null;
    return a && FILA[a.i] ? { ...novo, ...a } : novo;
  } catch {
    return novo;
  }
}

/** Botão: grava o save e vai ao mundo de ensaio, na primeira cena. */
function irARevisao(gravarSave: () => void): void {
  gravarSave();
  guardarVolta();
  aba()?.removeItem(CHAVE);
  const url = new URL(urlDoEnsaio(location.href));
  url.searchParams.set('revisao', '1');
  location.assign(url.toString());
}

/** O botão de ⚙: quantas cenas esperam; sem nenhuma, fica apagado. */
export function ligarBotaoRevisao(gravarSave: () => void, noEnsaio: boolean): void {
  const b = document.getElementById('revisao') as HTMLButtonElement | null;
  if (!b) return;
  b.hidden = noEnsaio;
  b.textContent = FILA.length ? `REVISÃO: ${FILA.length} CENAS À ESPERA` : 'REVISÃO: NADA À ESPERA';
  b.disabled = !FILA.length;
  b.addEventListener('click', () => irARevisao(gravarSave));
}

/** O que a revisão usa do jogo (`main.ts`). */
export interface ContextoRevisao {
  /** Corpo, mundo e relógio prontos. */
  pronto(): boolean;
  /** Ela no miolo da janela, a janela inteira montada e nenhuma busca do TELEPORTE em curso. */
  livre(): boolean;
  programasProntos(): boolean;
  pose(): Pose;
  /** Põe ela parada ali. */
  porPose(p: Pose): void;
  /** A parada do TELEPORTE › MONTANHA; leva segundos na primeira vez. */
  montanha(nome: string): Pose | null;
  /** A parada do TELEPORTE › SERRA. */
  serra(nome: string): Pose | null;
  /** A parada do TELEPORTE › MATA. */
  mata(nome: string): Pose | null;
  /** Encerra a busca do TELEPORTE em curso. */
  parar(): void;
  /** Clima, relógio parado, chão e cheia da cena; `chegando`, também a poça e a cratera (a troca não mexe no terreno). */
  momento(c: CenaRevisao, chegando: boolean): void;
  /** Uma opção mudou ao vivo: a sombra refaz. */
  trocou(): void;
}

type Fase = 'comecar' | 'procurar' | 'achar' | 'chegar' | 'assentar' | 'pronta';

export class Revisao {
  private readonly a = lerAndamento();
  /** As opções no padrão do código, lidas antes de a cena mexer nelas. */
  private readonly padrao = estadoDosTestes();
  private ctx: ContextoRevisao | null = null;
  private fase: Fase = 'comecar';
  private quadros = 0;
  private desde = 0;
  private falhou = false;
  private titulo!: HTMLElement;
  private olhe!: HTMLElement;
  private botoes!: Record<'antes' | 'depois', HTMLButtonElement>;

  /** Antes de o mundo nascer: as opções da cena valem desde o boot. */
  aplicarOpcoes(): void {
    const quer = this.quer();
    aplicarTestesIniciais('', (chave) => {
      const t = TESTES_LIGA_DESLIGA.find((x) => x.chave === chave);
      return t ? (quer[t.param] ? '1' : '0') : null;
    });
  }

  /** O canto da janela do boot: em volta do ponto a que se volta; `null` = o começo do mundo. */
  origem(): [number, number] | null {
    const p = this.a.aqui ?? this.a.poses[this.a.i];
    return p ? cantoDaJanela(p.x, p.z, LARGURA_JANELA) : null;
  }

  ligar(ctx: ContextoRevisao): void {
    this.ctx = ctx;
    this.montar();
    this.recomecar();
  }

  /** Para a prova no navegador. */
  get estado(): { codigo: string; depois: boolean; pronta: boolean; falhou: boolean; recarrega: boolean } {
    return { recarrega: TESTES_LIGA_DESLIGA.some((t) => t.recarrega && this.item.pacote.opcoes.includes(t.param)), codigo: this.item.codigo, depois: this.a.depois, pronta: this.fase === 'pronta', falhou: this.falhou };
  }

  private get item(): CenaNaFila {
    return FILA[this.a.i];
  }

  private quer(): Record<string, boolean> {
    return opcoesDaCena(this.padrao, this.item.pacote, this.a.depois);
  }

  private guardar(): void {
    aba()?.setItem(CHAVE, JSON.stringify(this.a));
  }

  private entrarEm(f: Fase): void {
    this.fase = f;
    this.quadros = 0;
    this.desde = performance.now();
  }

  private recomecar(): void {
    this.falhou = false;
    this.entrarEm('comecar');
    this.mostrar();
  }

  /** Põe as opções no que a cena pede; `false` se foi preciso recarregar. */
  private opcoesNoLugar(): boolean {
    const quer = this.quer(), mudam = TESTES_LIGA_DESLIGA.filter((t) => t.ler() !== quer[t.param]);
    this.guardar();
    if (mudam.some((t) => t.recarrega)) {
      this.ctx = null;
      this.titulo.textContent = 'RECARREGANDO…';
      location.reload();
      return false;
    }
    for (const t of mudam) t.escrever(quer[t.param]);
    if (mudam.length) this.ctx?.trocou();
    return true;
  }

  /** Outra cena, sempre no DEPOIS. */
  private irPara(i: number): void {
    if (!this.ctx) return;
    this.ctx.parar();
    this.a.i = i;
    this.a.depois = true;
    this.a.aqui = null;
    if (this.opcoesNoLugar()) this.recomecar();
  }

  private trocar(depois: boolean): void {
    if (!this.ctx || this.fase !== 'pronta' || depois === this.a.depois) return;
    this.a.depois = depois;
    this.a.aqui = this.ctx.pose();
    if (!this.opcoesNoLugar()) return;
    this.a.aqui = null;
    this.guardar();
    // A corrente a leva devagar: a comparação é do mesmo ponto. Se foi o jogador que a levou longe, fica onde está.
    const p = this.a.poses[this.a.i], aqui = this.ctx.pose();
    if (p && Math.hypot(p.x - aqui.x, p.z - aqui.z) < DERIVA) this.ctx.porPose({ ...aqui, x: p.x, z: p.z });
    this.ctx.momento(this.item.cena, false);
    this.mostrar();
  }

  /** A cada quadro do jogo: leva à cena e espera ela ficar pronta. */
  quadro(agora: number): void {
    const ctx = this.ctx, c = this.item.cena;
    if (!ctx || this.fase === 'pronta' || !ctx.pronto()) return;
    this.quadros++;
    const livre = ctx.livre() || agora - this.desde > ESPERA_MS;
    switch (this.fase) {
      case 'comecar': {
        if (this.quadros <= QUADROS_DO_AVISO) return;
        this.a.inicio ??= ctx.pose();
        const base = this.a.inicio, volta = this.a.aqui ?? this.a.poses[this.a.i];
        const est = CONFIG_MAPA.estacoes.find((e) => e.id === c.estacao);
        let p: Pose | null = volta ?? null;
        if (!p && est) p = { ...base, x: est.x, z: est.z, yaw: est.yaw };
        if (!p && c.montanha) p = ctx.montanha(c.montanha);
        if (!p && c.serra) p = ctx.serra(c.serra);
        if (!p && c.mata) p = ctx.mata(c.mata);
        this.falhou = !p && !c.lugar;
        ctx.porPose(p ?? base);
        this.entrarEm(p || !c.lugar ? 'chegar' : 'procurar');
        return;
      }
      case 'procurar':
        if (!livre) return;
        document.getElementById(c.lugar!)?.click();
        this.entrarEm('achar');
        return;
      case 'achar': {
        // A busca tem o teto dela (`procura_lugar.ts`): aqui se espera até ela dizer se achou.
        const rotulo = document.getElementById(c.lugar!)?.textContent ?? '';
        if (!livre || /PROCURANDO|…$/.test(rotulo)) return;
        this.falhou = /NÃO ACHEI|NENHUM|INTERROMPIDA|SÓ DE DIA|LIGUE/.test(rotulo);
        this.entrarEm('chegar');
        return;
      }
      case 'chegar': {
        if (!livre || this.quadros <= QUADROS_DO_AVISO) return;
        const p = ctx.pose();
        if (!this.a.aqui && !this.a.poses[this.a.i] && c.zoom) ctx.porPose({ ...p, altura: c.zoom });
        ctx.momento(c, true);
        this.entrarEm('assentar');
        return;
      }
      case 'assentar':
        if (this.quadros <= QUADROS_DO_AVISO || agora - this.desde < ASSENTA_MS || !(livre && (ctx.programasProntos() || agora - this.desde > ESPERA_MS))) return;
        if (!this.falhou) this.a.poses[this.a.i] ??= ctx.pose();
        this.a.aqui = null;
        this.guardar();
        this.entrarEm('pronta');
        this.mostrar();
    }
  }

  private montar(): void {
    const el = <T extends keyof HTMLElementTagNameMap>(tag: T, id: string, texto = ''): HTMLElementTagNameMap[T] => {
      const e = document.createElement(tag);
      e.id = id;
      e.textContent = texto;
      return e;
    };
    const botao = (id: string, texto: string, f: () => void): HTMLButtonElement => {
      const b = el('button', id, texto);
      b.addEventListener('click', f);
      return b;
    };
    const barra = el('div', 'revisaoBarra'), texto = el('div', 'revisaoTexto');
    this.titulo = el('div', 'revisaoTitulo');
    this.olhe = el('div', 'revisaoOlhe');
    texto.append(this.titulo, this.olhe);
    this.botoes = { antes: botao('revisaoAntes', 'ANTES', () => this.trocar(false)), depois: botao('revisaoDepois', 'DEPOIS', () => this.trocar(true)) };
    const fechar = botao('revisaoFechar', '✕', () => {
      aba()?.removeItem(CHAVE);
      voltarDoEnsaio();
    });
    fechar.setAttribute('aria-label', 'Fechar a revisão');
    const anterior = botao('revisaoAnterior', '◀', () => this.irPara(cenaVizinha(FILA.length, this.a.i, -1)));
    anterior.setAttribute('aria-label', 'Cena anterior');
    const pacote = botao('revisaoPacote', 'OUTRO PACOTE', () => this.irPara(pacoteSeguinte(FILA, this.a.i)));
    pacote.disabled = CONFIG_REVISAO.pacotes.length < 2;
    barra.append(texto, fechar, this.botoes.antes, this.botoes.depois, anterior, pacote,
      botao('revisaoProxima', 'PRÓXIMA ▶', () => this.irPara(cenaVizinha(FILA.length, this.a.i, 1))));
    document.body.appendChild(barra);
  }

  private mostrar(): void {
    const { codigo, cena, pacote } = this.item, pronta = this.fase === 'pronta';
    this.titulo.textContent = `${codigo} · ${cena.nome}`;
    this.olhe.textContent = !pronta ? 'LEVANDO ATÉ LÁ…'
      : `${pacote.nome} (${this.a.i + 1} de ${FILA.length}) · ${this.falhou ? 'não achei este lugar' : cena.olhe}`;
    for (const [nome, b] of Object.entries(this.botoes)) {
      b.disabled = !pronta;
      b.classList.toggle('on', (nome === 'depois') === this.a.depois);
    }
  }
}

/** A página é a revisão (`?ensaio=1&revisao=1`) e há o que revisar? */
export function abrirRevisao(noEnsaio: boolean, search = location.search): Revisao | null {
  return noEnsaio && FILA.length && new URLSearchParams(search).get('revisao') === '1' ? new Revisao() : null;
}
