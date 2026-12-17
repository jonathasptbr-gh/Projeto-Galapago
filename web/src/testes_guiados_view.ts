import { apagarPreferencia, gravarPreferencia, lerPreferencia } from './armazenamento';
import { baixarTexto, copiarTexto } from './copiar_baixar';
import {
  CHAVE_ANDAMENTO, CHAVE_ENTREGUES, DIA_PADRAO, LUGARES_GUIADOS, MOMENTOS_GUIADOS,
  chaveDoTeste, dataCurta, lerAndamentos, lerEntregues, marcar, markdownResultado, nomeDoArquivo,
  pendentes, respondido, rotuloDaLista, textoResultado, validarTeste,
  type AndamentoGuiado, type ContextoResultado, type PassoGuiado, type RespostaGuiada, type TesteGuiado,
} from './testes_guiados';
import { VERSAO } from './versao';

/**
 * T1 — a tela dos TESTES GUIADOS: a lista em ⚙ › TESTES GUIADOS, o cartão
 * discreto no canto (recolhível), a folha das opções (RESPONDER) e o resumo
 * (COPIAR RESULTADO / BAIXAR ARQUIVO). O teste não dispara nada sozinho: leva
 * ao lugar pelos botões do TELEPORTE e para ali; o operador age. Durante o
 * teste a criatura não morre (`proteger`) e REPETIR O LUGAR volta ao ponto,
 * à hora e à estação do passo (e dispara o momento de novo).
 */

/** O que o jogo entrega ao teste guiado (ganchos curtos no `main`). */
export interface JogoGuiado {
  pronto(): boolean;
  /** Posição do corpo em metros do mundo (x, z). */
  posicao(): { x: number; y: number } | null;
  /** Põe o corpo no ponto (metros do mundo), sem rota. */
  porEm(p: { x: number; y: number }): void;
  /** Cancela a rota e solta o segurar (nada se move sozinho). */
  parar(): void;
  /** O fim da rota que um botão mandou andar (a moita), em metros do mundo. */
  destinoDaRota(): { x: number; y: number } | null;
  tempo(): { estacao: number; diaDaEstacao: number; hora: number } | null;
  pularTempo(t: { estacao: number; diaDaEstacao: number; hora: number }): void;
  /** A rede de segurança: a criatura não morre. */
  proteger(on: boolean): void;
  fecharOpcoes(): void;
  renderizador(): string;
}

/** Os testes dos dados (`web/src/data/testes_guiados/*.json`), válidos, na ordem dos arquivos. */
export function testesDosDados(): TesteGuiado[] {
  const mods = import.meta.glob('./data/testes_guiados/*.json', { eager: true, import: 'default' }) as Record<string, unknown>;
  const r: TesteGuiado[] = [];
  for (const nome of Object.keys(mods).sort()) {
    const erros = validarTeste(mods[nome]);
    if (erros.length) console.warn(`teste guiado ${nome} recusado:`, erros);
    else r.push(mods[nome] as TesteGuiado);
  }
  return r;
}

/** O aparelho pelo user agent (o que está entre parênteses, sem o "Linux; "). */
export function aparelhoDoUa(ua: string): string {
  const m = /\(([^)]*)\)/.exec(ua);
  const dentro = m ? m[1].replace(/^Linux; /, '').replace(/; wv$/, '') : '';
  const nav = /(Chrome|Firefox|Version)\/(\d+)/.exec(ua);
  return [dentro, nav ? `${nav[1] === 'Version' ? 'Safari' : nav[1]} ${nav[2]}` : ''].filter(Boolean).join(' · ');
}

/** Espera do segundo toque (B49: a caída fora da janela). */
const ESPERA_REPETIR_MS = 1600;
const MAX_REPETIR = 3;

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, texto?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (texto !== undefined) e.textContent = texto;
  return e;
}

function clicar(id: string): HTMLElement | null {
  const b = document.getElementById(id);
  b?.click();
  return b;
}

interface Retrato {
  pos: { x: number; y: number } | null;
  tempo: { estacao: number; diaDaEstacao: number; hora: number } | null;
}

export function ligarTestesGuiados(jogo: JogoGuiado, testes: TesteGuiado[] = testesDosDados()): void {
  const lista = document.getElementById('guiadosLista');
  const cartao = document.getElementById('guiadoCartao');
  const folha = document.getElementById('guiadoFolha');
  const resumo = document.getElementById('guiadoResumo');
  if (!lista || !cartao || !folha || !resumo) return;

  let teste: TesteGuiado | null = null;
  let passoI = 0;
  let respostas: Record<string, RespostaGuiada> = {};
  let retrato: Retrato = { pos: null, tempo: null };
  let notaLugar = '';
  let token = 0;
  let recolhido = false;

  const andamentos = (): Record<string, AndamentoGuiado> => lerAndamentos(lerPreferencia(CHAVE_ANDAMENTO));
  /** O resultado deste teste já saiu: nada mais é guardado (a lista não o traz de volta). */
  let jaEntregue = false;
  const guardar = (): void => {
    if (!teste || jaEntregue) return;
    const todos = andamentos();
    const k = chaveDoTeste(teste);
    todos[k] = { chave: k, passo: passoI, respostas };
    gravarPreferencia(CHAVE_ANDAMENTO, JSON.stringify(todos));
  };
  const entregar = (t: TesteGuiado): void => {
    jaEntregue = true;
    const k = chaveDoTeste(t);
    const ent = lerEntregues(lerPreferencia(CHAVE_ENTREGUES)).filter((x) => x !== k);
    gravarPreferencia(CHAVE_ENTREGUES, JSON.stringify([...ent, k]));
    const todos = andamentos();
    delete todos[k];
    if (Object.keys(todos).length) gravarPreferencia(CHAVE_ANDAMENTO, JSON.stringify(todos));
    else apagarPreferencia(CHAVE_ANDAMENTO);
    desenharLista();
  };

  // ---------- a lista em ⚙ ----------
  const desenharLista = (): void => {
    lista.replaceChildren();
    const entregues = lerEntregues(lerPreferencia(CHAVE_ENTREGUES));
    const pend = pendentes(testes, entregues);
    const and = andamentos();
    if (!pend.length) lista.append(el('div', 'dica', 'NENHUM TESTE PENDENTE NESTA VERSÃO.'));
    for (const t of pend) {
      const b = el('button', 'guiadoItem', rotuloDaLista(t, and[chaveDoTeste(t)]));
      b.dataset.lote = t.lote;
      b.addEventListener('click', () => comecar(t));
      lista.append(b);
    }
    const feitos = testes.filter((t) => !pend.includes(t));
    if (feitos.length) {
      lista.append(el('div', 'subtitulo', 'RESPONDIDOS (TOQUE PARA REFAZER)'));
      for (const t of feitos) {
        const b = el('button', 'guiadoItem feito', `✓ ${t.lote} · ${t.titulo.toUpperCase()}`);
        b.dataset.lote = t.lote;
        b.addEventListener('click', () => comecar(t));
        lista.append(b);
      }
    }
  };

  // ---------- o passo ----------
  const passo = (): PassoGuiado | null => (teste ? teste.passos[passoI] ?? null : null);

  const tirarRetrato = (): void => {
    retrato = { pos: jogo.posicao(), tempo: jogo.tempo() };
  };

  const aplicarHora = (p: PassoGuiado): void => {
    if (p.hora === undefined && p.estacao === undefined) return;
    const t = jogo.tempo();
    if (!t) return;
    jogo.pularTempo({
      estacao: p.estacao ?? t.estacao,
      diaDaEstacao: p.estacao !== undefined ? (p.dia ?? DIA_PADRAO) : t.diaDaEstacao,
      hora: p.hora ?? t.hora,
    });
  };

  /** Leva ao lugar pelo botão do TELEPORTE e deixa o animal parado ali. */
  const levar = async (p: PassoGuiado, meu: number): Promise<void> => {
    notaLugar = '';
    if (p.lugar) {
      const lugar = LUGARES_GUIADOS[p.lugar];
      let b = clicar(lugar.botao);
      for (let i = 0; i < MAX_REPETIR && lugar.repetirSe && b?.textContent?.includes(lugar.repetirSe); i++) {
        notaLugar = 'procurando o lugar…';
        desenharCartao();
        await new Promise((r) => setTimeout(r, ESPERA_REPETIR_MS));
        if (meu !== token) return;
        b = clicar(lugar.botao);
      }
      if (lugar.depois === 'ao_destino') {
        const d = jogo.destinoDaRota();
        if (d) jogo.porEm(d);
      }
      if (lugar.depois !== 'fica') jogo.parar();
      notaLugar = b?.textContent?.trim() ?? lugar.nome;
    }
    if (p.momento) {
      const m = MOMENTOS_GUIADOS[p.momento];
      const b = clicar(m.botao);
      notaLugar = [notaLugar, b?.textContent?.trim() ?? m.nome].filter(Boolean).join(' · ');
    }
    aplicarHora(p);
    tirarRetrato();
  };

  const irAoPasso = (i: number): void => {
    if (!teste) return;
    passoI = Math.max(0, Math.min(teste.passos.length - 1, i));
    guardar();
    const p = passo();
    const meu = ++token;
    recolhido = false;
    desenharCartao();
    if (p) void levar(p, meu).then(() => { if (meu === token) desenharCartao(); });
  };

  const repetir = (): void => {
    const p = passo();
    if (!p) return;
    if (retrato.pos) jogo.porEm(retrato.pos);
    jogo.parar();
    if (p.momento) clicar(MOMENTOS_GUIADOS[p.momento].botao);
    if (retrato.tempo) jogo.pularTempo(retrato.tempo);
  };

  const comecar = (t: TesteGuiado): void => {
    if (!jogo.pronto()) return;
    teste = t;
    jaEntregue = false;
    const a = andamentos()[chaveDoTeste(t)];
    respostas = a ? { ...a.respostas } : {};
    jogo.fecharOpcoes();
    jogo.proteger(true);
    folha.hidden = true;
    resumo.hidden = true;
    irAoPasso(a ? Math.min(a.passo, t.passos.length - 1) : 0);
  };

  const sair = (): void => {
    guardar();
    teste = null;
    token++;
    jogo.proteger(false);
    cartao.hidden = true;
    folha.hidden = true;
    resumo.hidden = true;
    desenharLista();
  };

  const avancar = (): void => {
    if (!teste) return;
    if (passoI >= teste.passos.length - 1) abrirResumo();
    else irAoPasso(passoI + 1);
  };

  // ---------- o cartão ----------
  const desenharCartao = (): void => {
    const p = passo();
    if (!teste || !p) { cartao.hidden = true; return; }
    cartao.hidden = false;
    cartao.classList.toggle('recolhido', recolhido);
    cartao.replaceChildren();
    const topo = el('div', 'guiadoTopo');
    const titulo = el('div', 'guiadoTitulo', `TESTE ${teste.lote} · ${passoI + 1}/${teste.passos.length}${respondido(respostas[p.id]) ? ' ✓' : ''}`);
    const dobrar = el('button', 'guiadoDobrar', recolhido ? '▸' : '▾');
    dobrar.id = 'guiadoDobrar';
    dobrar.setAttribute('aria-label', recolhido ? 'Abrir o cartão do teste' : 'Recolher o cartão do teste');
    dobrar.addEventListener('click', () => { recolhido = !recolhido; desenharCartao(); });
    topo.append(titulo, dobrar);
    cartao.append(topo);
    // Recolhido: some o texto; ficam o título, os botões da versão e as ações (a cena aparece).
    if (!recolhido) {
      if (notaLugar) cartao.append(el('div', 'guiadoLugar', notaLugar));
      cartao.append(el('div', 'guiadoTexto', p.texto));
    }
    if (p.botoes?.length) {
      const caixa = el('div', 'guiadoAlternar');
      for (const id of p.botoes) {
        const alvo = document.getElementById(id);
        if (!alvo) continue;
        const b = el('button', 'guiadoBotaoVersao', alvo.textContent ?? id);
        b.dataset.alvo = id;
        b.addEventListener('click', () => { alvo.click(); b.textContent = alvo.textContent ?? id; });
        caixa.append(b);
      }
      cartao.append(caixa);
    }
    const acoes = el('div', 'guiadoAcoes');
    const botao = (id: string, txt: string, fn: () => void, cls = ''): void => {
      const b = el('button', cls, txt);
      b.id = id;
      b.addEventListener('click', fn);
      acoes.append(b);
    };
    botao('guiadoResponder', 'RESPONDER', abrirFolha, 'forte');
    botao('guiadoRepetir', 'REPETIR O LUGAR', repetir);
    botao('guiadoAvancar', passoI >= teste.passos.length - 1 ? 'FIM' : 'AVANÇAR', avancar);
    botao('guiadoSair', 'SAIR', sair);
    cartao.append(acoes);
  };

  // ---------- a folha das opções ----------
  const abrirFolha = (): void => {
    const p = passo();
    if (!teste || !p) return;
    const atual: RespostaGuiada = respostas[p.id] ? { ...respostas[p.id], escolhas: [...respostas[p.id].escolhas] } : { escolhas: [], texto: '' };
    folha.replaceChildren();
    folha.hidden = false;
    const caixa = el('div', 'guiadoFolhaCaixa');
    caixa.append(el('div', 'guiadoTitulo', `${teste.lote} · ${passoI + 1}/${teste.passos.length} · ${p.multipla ? 'UMA OU MAIS' : 'UMA'}`));
    caixa.append(el('div', 'guiadoPergunta', p.pergunta));
    const ops = el('div', 'guiadoOpcoes');
    const botoes: HTMLButtonElement[] = [];
    const pintar = (): void => botoes.forEach((b, i) => {
      const on = atual.escolhas.includes(i);
      b.classList.toggle('on', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    p.opcoes.forEach((o, i) => {
      const b = el('button', 'guiadoOpcao');
      b.dataset.opcao = String(i);
      const r = el('b', undefined, o.rotulo);
      b.append(r);
      if (o.recomendada) b.append(el('span', 'guiadoRec', 'RECOMENDADA'));
      b.append(el('small', undefined, o.descricao));
      b.addEventListener('click', () => { atual.escolhas = marcar(atual.escolhas, i, !!p.multipla); pintar(); });
      botoes.push(b);
      ops.append(b);
    });
    pintar();
    caixa.append(ops);
    const campo = el('textarea', 'guiadoCampo');
    campo.id = 'guiadoCampo';
    campo.rows = 3;
    campo.placeholder = 'Escreva aqui (opcional)';
    campo.value = atual.texto;
    campo.addEventListener('input', () => { atual.texto = campo.value; });
    caixa.append(campo);
    const acoes = el('div', 'guiadoAcoes');
    const ok = el('button', 'forte', passoI >= teste.passos.length - 1 ? 'SALVAR E VER O RESULTADO' : 'SALVAR E AVANÇAR');
    ok.id = 'guiadoSalvar';
    ok.addEventListener('click', () => {
      respostas[p.id] = { escolhas: atual.escolhas, texto: atual.texto };
      guardar();
      folha.hidden = true;
      avancar();
    });
    const voltar = el('button', '', 'VOLTAR');
    voltar.addEventListener('click', () => { folha.hidden = true; });
    acoes.append(ok, voltar);
    caixa.append(acoes);
    folha.append(caixa);
  };

  // ---------- o resumo ----------
  const abrirResumo = (): void => {
    if (!teste) return;
    const t = teste;
    token++;
    cartao.hidden = true;
    folha.hidden = true;
    const ctx = (): ContextoResultado => ({
      versaoJogo: VERSAO,
      data: dataCurta(new Date()),
      aparelho: aparelhoDoUa(navigator.userAgent),
      renderizador: jogo.renderizador(),
    });
    const c = ctx();
    const texto = textoResultado(t, respostas, c);
    resumo.replaceChildren();
    resumo.hidden = false;
    const caixa = el('div', 'guiadoFolhaCaixa');
    caixa.append(el('div', 'guiadoTitulo', `RESULTADO · ${t.lote}`));
    const pre = el('pre', 'guiadoTextoResultado', texto);
    pre.id = 'guiadoTextoResultado';
    caixa.append(pre);
    const aviso = el('div', 'dica', 'Copie e cole no chat, ou baixe o arquivo .md.');
    const acoes = el('div', 'guiadoAcoes');
    const copiar = el('button', 'forte', 'COPIAR RESULTADO');
    copiar.id = 'guiadoCopiar';
    copiar.addEventListener('click', () => {
      void copiarTexto(texto).then((ok) => {
        copiar.textContent = ok ? 'COPIADO ✓' : 'NÃO COPIOU — BAIXE O ARQUIVO';
        if (ok) entregar(t);
      });
    });
    const baixar = el('button', '', 'BAIXAR ARQUIVO');
    baixar.id = 'guiadoBaixar';
    baixar.addEventListener('click', () => {
      baixarTexto(nomeDoArquivo(t, c.data), markdownResultado(t, respostas, c), 'text/markdown');
      baixar.textContent = 'BAIXADO ✓';
      entregar(t);
    });
    const voltar = el('button', '', 'VOLTAR AO TESTE');
    voltar.addEventListener('click', () => { resumo.hidden = true; irAoPasso(passoI); });
    const fechar = el('button', '', 'FECHAR');
    fechar.id = 'guiadoFechar';
    fechar.addEventListener('click', sair);
    acoes.append(copiar, baixar, voltar, fechar);
    caixa.append(aviso, acoes);
    resumo.append(caixa);
  };

  desenharLista();
}
