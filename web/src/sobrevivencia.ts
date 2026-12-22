import { criarLeitorPatas } from './patas_lobo';
import { gravarPreferencia, lerEscolhaDoJogador } from './armazenamento';
import type { WolfActor } from './world';
import necessidadesJson from '../../dados/necessidades.json';
import {
  CHAVE_SOBREVIVENCIA,
  ICONES,
  NECESSIDADES,
  Necessidades,
  amparar,
  energiaDoSprint,
  fraseDaMorte,
  passoDaOpcao,
  porteDoLobo,
  proximoRelogioTeste,
  sobrevivenciaLigada,
  urlDoRecomeco,
  type AcaoCorpo,
  type DefsNecessidades,
  type Evento,
} from './sim/necessidades';
import { COMIDOS, decidirComer, ehToxico, fomeDaMordida, mordidaPodre, nomeDoItem, sedeDaMordida, segueBebendo } from './sim/comer';
import { Afinidade, Recusas, decidirApagar, decidirIda, decidirMordida, forcaInstinto, hesitacaoDoTraco, ignoraComando, raioDoInstinto } from './sim/instinto';
import type { VidaSobrevivencia } from './sim/salvar_vida';
import { CicloDeVida, TRACOS, fatoresDoCiclo, habilidadesLiberadas, nomeDoTraco, textoDaVivencia, textoDoEfeito, type Opcao, type TrocaDeLua } from './sim/fases';
import type { Corpo } from './sim/corpo';
import { porcento } from './sim/estatistica';
import { clamp01 } from './sim/rng';
import { CHAVE_DIETA, NOME_DIETA, NOME_ITEM, aproveitamento, come, dietaInicial, nutricao, podePastar, proximaDieta, type Dieta, type ItemEscada } from './sim/dieta';
import type { EspecieMicro } from './sim/microfauna';
import { decidirDormir, passoMolhado, podeDormirPorToque, ritmoDoSono, temperaturaDoCalor, temperaturaSentida, type Ambiente } from './sim/frio_sono';
import { geometriaBarra, passoRastro, formaFisica, rastroInicial, svgDoSimbolo } from './sim/barra';

/**
 * SOBREVIVÊNCIA (esqueleto): a barra na tela, a opção em ⚙, a morte e o
 * recomeço. A regra é `sim/necessidades.ts`; aqui só o desenho e a entrada.
 * **Desligada por padrão** (operador, 2026-12-17): nada aparece, nada cai,
 * a estamina antiga volta e o lobo tem o tamanho de sempre — o jogo de antes.
 *
 * E1b (barra unificada): a VIDA é a caixa, e dentro dela a linha
 * fome | sede | sono é a energia; a caixa ferida aperta a linha. O trecho
 * zerado bloqueia (fome: habilidades; sede: corrida e pulo; sono: ela apaga
 * e só acorda sozinha com o sono cheio, ou pelo toque a partir de 25 %).
 * R9: faixa vermelha grossa com a linha por dentro, só em cor; ícone do
 * trecho só no alerta; rastro claro do golpe e sombra do máximo; estados na
 * ponta esquerda (geometria em `sim/barra`). R12 (FÍSICA, a barra de hoje,
 * classes `nova fisica` do `#necessidades`): a linha dentro do corpo (margem
 * nos quatro lados), cantos arredondados, sombreamento discreto e símbolos de
 * formas básicas no lugar dos emojis (`SIMBOLOS` em `sim/barra`).
 *
 * E2 → E3b: na beira da água ela bebe sozinha; come o que foi marcado (e vai
 * até lá sozinha com a afinidade alta) ou, com o instinto de fome, o comível
 * que não recusa; o tóxico envenena e ensina a recusa (`sim/comer`,
 * `sim/instinto`).
 * E3 → E3b: o toque no animal a faz deitar (sono < 50 %, ou < 80 % à noite);
 * andar acorda; sono zerado: procura copa e apaga; chuva e água molham
 * (`sim/frio_sono`). A afinidade oculta sobe e desce aos poucos.
 * E5 → E5b: a vida começa como bola de pelo e cresce; B43: quando ela dorme
 * à noite (toque ou apagada), uma vez por noite, o relatório pausa o jogo
 * com 3 opções vindas do que ela viveu no dia; a escolha soma peso e a
 * troca de lua (7 dias) sorteia e aplica a mudança (receita, números e
 * texto), mostrada no mesmo painel (`sim/fases`).
 */
const DEFS = necessidadesJson as unknown as DefsNecessidades;
const CHAVE_RELOGIO = 'galapago-relogio-teste';
/** R9 (teste): o estado forçado pelo botão ESTADO (TESTE); R12: + QUEIMADURA e TODOS, para ver os símbolos. */
const ESTADOS_TESTE = [null, 'frio', 'calor', 'queimadura', 'veneno', 'todos'] as const;
const NOME_ESTADO_TESTE = { frio: 'FRIO', calor: 'CALOR', queimadura: 'QUEIMADURA', veneno: 'ENVENENADO', todos: 'TODOS' } as const;

export interface Sobrevivencia {
  /** Um quadro: `dt` em segundos reais. */
  /** `parada`: ela não se desloca (nadando no lugar, a ação ainda é `nado`). */
  quadro(dt: number, acao: AcaoCorpo, parada?: boolean): void;
  /** Tamanho do lobo: o da fase (E5), com a opção ligada. */
  aplicarPorte(wolf: WolfActor): void;
  estado(): Record<string, unknown>;
  /** E4 (perigo): a opção, o relógio de teste e a morte. */
  ligada(): boolean;
  relogio(): number;
  morta(): boolean;
  /** AC21: no MAPA DE TESTES a criatura não morre (`amparar`: vida e trechos num piso). */
  proteger(on: boolean): void;
  /** E4b-2: a vida (0..1), que pesa na intimidação e no trato dos caçadores. */
  vida(): number;
  /** E4: dano direto (mordida); o fogo acende a queimadura (E1b). */
  ferir(dano: number, causa: 'predador' | 'fogo'): void;
  /** Ganhou a habilidade FOGO: a queimadura em curso acaba. */
  apagarQueimadura(): void;
  /** E4: comer a presa (o `comer` do E2, sem veneno). */
  reporFome(q: number): void;
  /** E5 + E1b: velocidade, pulo, sprint e bloqueios no corpo (desligada, o de sempre). */
  aplicarCorpo(corpo: Corpo): void;
  /** E5: o relatório noturno (ou o da lua, E5b) está aberto (o jogo pausa). */
  pausado(): boolean;
  /** E5b: o multiplicador do dano dos golpes dela (fase, adaptação e aperfeiçoamento); desligada, 1. */
  fatorDano(): number;
  /**
   * B43 (c): o fator de velocidade da fase e do traço (E5), sem o cansaço do
   * trecho; desligada, 1. O predador mede a corrida dele por ele.
   */
  fatorCorrida(): number;
  /** Ela segue o jogador agora? (sem gastar) Não: morta, apagada (também a caminho da copa) ou com o painel aberto. */
  obedece(): boolean;
  /** Está dormindo (ou apagada)? */
  dormindo(): boolean;
  /** E1b: um comando do jogador (custa sono). False = ela não obedece agora e o ignora. */
  comando(acao?: string): boolean;
  /** E1b: uma habilidade pontual (gasta fome). False = fome zerada, não sai. */
  habilidade(nome: Extract<Evento, 'cratera' | 'fogo' | 'vento'>): boolean;
  /** E2b: a água da corrida, `dt` s reais (gasta fome). False = fome zerada. */
  habilidadeContinua(dt: number): boolean;
  /** E1b: a habilidade sairia agora? (sem gastar) */
  podeHabilidade(): boolean;
  /** E1b: eventos do corpo que custam (o pulo gasta sede). */
  eventosCorpo(eventos: readonly string[]): void;
  /** E3c: o balanço da corrida numa árvore de fruto (gasta `esbarrao`: sede). False = sede zerada, não sai. */
  esbarrao(): boolean;
  /** E4b-1: a mordida dela num caçador (gasta `mordida`: fome). False = fome zerada (morde mais fraco). */
  mordida(): boolean;
  /** E3b: o toque no próprio animal — deita (com sono) ou acorda. */
  toqueNoAnimal(): void;
  /**
   * E3b: o traço do jogador começa (`inicio`: quanto ela hesita) ou termina
   * (`fim`: o instinto pode ignorá-lo, a afinidade baixa pode largá-lo).
   * `destino` é o fim do traço (m, mundo). Devolve a hesitação em segundos.
   */
  aoTraco(fase: 'inicio' | 'fim', destino: { x: number; z: number } | null): number;
  /** E3d: a dieta (⚙ › SOBREVIVÊNCIA › DIETA). */
  dieta(): Dieta;
  /** E3d: ela come essa microfauna agora (ligada, viva e a dieta come)? */
  comeMicro(esp: EspecieMicro): boolean;
  /** E3d: não saciada (o comido ao passar só com fome). */
  comFome(): boolean;
  /** E3d: pegou e comeu um bicho da microfauna. */
  comerMicro(esp: EspecieMicro): void;
  /** AU1: o que o som lê (bebendo, dormindo, mordidas, vida, sono); desligada, `null`. */
  sinaisSom(): { bebendo: boolean; dormindo: boolean; mordidas: number; vida: number; sono: number } | null;
  /** E5c: a vida para o save; `null` desligada ou morta (a morte apaga o save). */
  exportarVida(): VidaSobrevivencia | null;
  /** E5c: a vida guardada volta (no boot). */
  restaurarVida(v: VidaSobrevivencia): void;
}

export function criarSobrevivencia(opts: {
  sPorDia: number;
  /** A morte: guarda o que precisa antes do recomeço. `false`: joga-se em outra aba, e esta não recomeça sozinha. */
  antesDoRecomeco: () => boolean;
  /** E2: o comível mais perto ao alcance (e como comê-lo), ou `null`; `aceita` filtra a espécie (E3b). */
  procurarComida: (alcance: number, alto: number, aceita?: (especie: string) => boolean, em?: { x: number; z: number }) => { especie: string; x: number; z: number; podre?: boolean; comer: () => void } | null;
  /** E3b: a comida marcada (m, mundo), ou `null`. */
  comidaMarcada: () => { x: number; z: number; especie: string } | null;
  /** E3b: a criatura (m, mundo). */
  posicao: () => { x: number; z: number } | null;
  /** E3b: a copa mais perto com cobertura `copaMin` até `raio` m, ou `null`. */
  procurarAbrigo: (raio: number, copaMin: number) => { x: number; z: number } | null;
  /** E3b: ela anda sozinha até o ponto (m, mundo). False = a rota foi recusada. */
  irPara: (x: number, z: number) => boolean;
  /** E3b: para a rota em curso (a dela ou a do jogador). */
  cancelarRota: () => void;
  /** E3b: está andando por uma rota? */
  emRota: () => boolean;
  /** E2: a criatura está na beira (ou dentro) de alguma água, até `raio` u. */
  naBeira: (raio: number) => boolean;
  /** E3d: ela está no chão seco (a herbívora pasta em qualquer lugar fora da água). */
  noSeco: () => boolean;
  /** E5c: a morte — apaga a vida guardada e aponta o endereço para o recomeço. */
  aoMorrer?: () => void;
  /** A opção desligou na tela de morte: o recomeço não vem, e ela fica onde está. */
  aoCancelarRecomeco: () => void;
  /** A opção vai ligar. `true`: há uma vida guardada à espera, e a página recarrega nela. */
  voltarAVidaGuardada: () => boolean;
  /** E2: a opção desligou — o comido volta à planta. */
  aoDesligar: () => void;
  /** E3: ar, lugar, chuva, copa, água e luz onde a criatura está (lido a cada 0,25 s). */
  ambiente: () => Ambiente | null;
}): Sobrevivencia {
  const C = DEFS.comer;
  const FS = DEFS.frio_sono;
  // AC21: no ensaio do MAPA DE TESTES a sobrevivência, o relógio e a dieta ficam no padrão.
  let ligada = sobrevivenciaLigada(lerEscolhaDoJogador(CHAVE_SOBREVIVENCIA));
  const guardado = Number(lerEscolhaDoJogador(CHAVE_RELOGIO));
  let relogio = DEFS.relogio_teste.includes(guardado) ? guardado : 1;
  const nec = new Necessidades(DEFS, opts.sPorDia);
  const ciclo = new CicloDeVida(DEFS.fases, opts.sPorDia, Math.random);
  /** E5b: as camadas do ciclo valendo na barra (resistência ao frio e especialização). */
  const aplicarCiclo = (): void => {
    nec.resistenciaFrio = ciclo.fator('frio');
    nec.receitaX = ciclo.receita();
  };
  aplicarCiclo();
  /** E5b: o painel da troca de lua aberto (pausa como o relatório). */
  let painelLua: TrocaDeLua | null = null;
  let lobo: WolfActor | null = null;
  /** B35: a medida de nascença do lobo (escala, pé e apoio das patas na pose de descanso). */
  let base: { escala: number; foot: number; apoio: [number, number, number, number] | null } | null = null;
  let mortoS = -1;
  // E3b: afinidade (oculta), recusas, instinto, a ida sozinha e o abrigo.
  const afinidade = new Afinidade(DEFS.afinidade);
  const recusas = new Recusas();
  /** Botão de teste: `null` = normal (não força); senão o valor travado. */
  let afinidadeForcada: number | null = null;
  /** O valor de antes do teste (volta a valer em NORMAL). */
  let afinidadeAntes = DEFS.afinidade.inicial;
  /** A ida sozinha até a comida (pela marca ou pelo instinto). */
  let ida: { x: number; z: number; por: 'marca' | 'instinto'; s: number } | null = null;
  /** O alvo que ela não alcançou (evita repetir a ida por `ida_evita_s`). */
  let evitar: { x: number; z: number; s: number } | null = null;
  /** A comida que o instinto enxerga agora (m, mundo). */
  let instintoAlvo: { x: number; z: number; especie: string } | null = null;
  let procuraS = 0;
  /** Sono zerado: a copa que ela procura e há quanto tempo. */
  let abrigo: { x: number; z: number; s: number } | null = null;
  /** O fim de uma rota do jogador que ela vai largar (afinidade baixa), s reais. */
  let largarEmS = -1;
  /** A refeição em curso (a afinidade sobe uma vez por refeição). */
  let semComerS = 1e9;
  let bebendo = false;
  /** A marca já recusada (o aviso e a perda de afinidade uma vez por marca). */
  let recusouMarca = '';
  // E3d: a dieta (guardada), o pasto e o contador do que ela comeu.
  let dieta: Dieta = dietaInicial(lerEscolhaDoJogador(CHAVE_DIETA));
  let pastoS = 1e9;
  let contadorLigado = false;
  const comeu = new Map<ItemEscada, number>();
  /** AU1: mordidas desde o começo (o som de comer toca a cada nova). */
  let mordidas = 0;
  const contar = (item: ItemEscada): void => {
    comeu.set(item, (comeu.get(item) ?? 0) + 1);
    mordidas++;
  };
  const efetiva = (): number => afinidade.efetiva(nec.sono);
  const forca = (): number => forcaInstinto(nec.fome / Math.max(1e-6, nec.vida), DEFS.instinto);
  const pararIda = (): void => {
    if (ida) opts.cancelarRota();
    ida = null;
  };

  const caixa = document.getElementById('necessidades');
  const caixaVida = document.getElementById('caixaVida');
  const rastroVida = document.getElementById('rastroVida');
  let rastro = rastroInicial(nec.vida);
  /** R9 (teste): o próximo trecho que ZERAR TRECHO zera. */
  let zerarProximo = 0;
  /** R9 (teste): o estado forçado (FRIO, CALOR, ENVENENADO) ou `null`. */
  let estadoTeste: (typeof ESTADOS_TESTE)[number] = null;
  const trechos = new Map<string, { trecho: HTMLElement; barra: HTMLElement }>();
  for (const nome of NECESSIDADES) {
    const trecho = caixa?.querySelector<HTMLElement>(`[data-nec="${nome}"]`);
    const barra = trecho?.querySelector<HTMLElement>('i');
    if (trecho && barra) trechos.set(nome, { trecho, barra });
  }
  const icones = new Map<string, HTMLElement>();
  for (const nome of ICONES) {
    const el = caixa?.querySelector<HTMLElement>(`[data-icone="${nome}"]`);
    if (el) icones.set(nome, el);
  }
  // R12: cada ícone ganha o símbolo vetorial ao lado do emoji; o CSS mostra
  // um ou outro conforme a barra (FÍSICA: símbolo; R9 e ANTIGA: emoji).
  const FIS = DEFS.barra.fisica;
  const vestirSimbolo = (el: Element | null | undefined, nome: Parameters<typeof svgDoSimbolo>[0]): void => {
    if (!el || el.querySelector('.simbolo')) return;
    const emoji = document.createElement('span');
    emoji.className = 'emoji';
    emoji.textContent = el.textContent;
    el.textContent = '';
    el.append(emoji);
    el.insertAdjacentHTML('beforeend', svgDoSimbolo(nome, FIS.simbolo_px));
  };
  for (const [nome, el] of trechos) vestirSimbolo(el.trecho.querySelector('em'), nome as Parameters<typeof svgDoSimbolo>[0]);
  for (const [nome, el] of icones) vestirSimbolo(el, nome as Parameters<typeof svgDoSimbolo>[0]);
  if (caixa) {
    // As medidas da física vêm dos dados (`barra.fisica`); o CSS as lê por variável.
    const s = caixa.style;
    s.setProperty('--fis-altura', `${FIS.altura_px}px`);
    s.setProperty('--fis-margem-topo', `${FIS.margem_topo_px}px`);
    s.setProperty('--fis-margem-lado', `${FIS.margem_lado_px}px`);
    s.setProperty('--fis-margem-max', `${FIS.margem_lado_max_vida}`);
    s.setProperty('--fis-raio', `${FIS.raio_corpo_px}px`);
    s.setProperty('--fis-raio-linha', `${formaFisica(FIS, 1000, 1).linha.r}px`);
    s.setProperty('--fis-vao', `${FIS.vao_trechos_px}px`);
  }
  const energiaEl = document.getElementById('energyWrap');
  const morteEl = document.getElementById('morte');
  const faseEl = document.getElementById('faseNec');
  const relatorioEl = document.getElementById('relatorio');
  const relatorioFaseEl = document.getElementById('relatorioFase');
  const relatorioRegraEl = document.getElementById('relatorioRegra');
  const relatorioTituloEl = document.getElementById('relatorioTitulo');
  const relatorioOpcoesEl = document.getElementById('relatorioOpcoes');
  const relatorioEvolucaoEl = document.getElementById('relatorioEvolucao');
  const avisoEl = document.getElementById('avisoNec');
  let avisoS = 0;
  const avisar = (texto: string, s = 1.6): void => {
    if (!avisoEl) return;
    if (avisoEl.textContent !== texto) avisoEl.textContent = texto;
    avisoEl.hidden = false;
    avisoS = s;
  };
  const botao = document.getElementById('sobrevivencia') as HTMLButtonElement | null;
  const relogioBtn = document.getElementById('relogioTeste') as HTMLButtonElement | null;
  const reporBtn = document.getElementById('reporNecessidades') as HTMLButtonElement | null;
  const baixarBtn = document.getElementById('baixarFomeSono') as HTMLButtonElement | null;
  const afinidadeBtn = document.getElementById('afinidadeTeste') as HTMLButtonElement | null;
  const dietaBtn = document.getElementById('dieta') as HTMLButtonElement | null;
  const contadorBtn = document.getElementById('contadorComida') as HTMLButtonElement | null;
  const ferirBtn = document.getElementById('ferirVida') as HTMLButtonElement | null;
  const zerarBtn = document.getElementById('zerarTrecho') as HTMLButtonElement | null;
  const estadoBtn = document.getElementById('estadoTeste') as HTMLButtonElement | null;
  // E5b (teste): relatório agora, pular para a lua, fase e molhar.
  const relatorioAgoraBtn = document.getElementById('relatorioAgora') as HTMLButtonElement | null;
  const pularLuaBtn = document.getElementById('pularLua') as HTMLButtonElement | null;
  const faseTesteBtn = document.getElementById('faseTeste') as HTMLButtonElement | null;
  const molharBtn = document.getElementById('molharTeste') as HTMLButtonElement | null;

  const desenharOpcoes = (): void => {
    if (botao) {
      botao.textContent = `SOBREVIVÊNCIA: ${ligada ? 'ON' : 'OFF'}`;
      botao.classList.toggle('on', ligada);
    }
    if (relogioBtn) {
      relogioBtn.textContent = `RELÓGIO DE TESTE: ${relogio}×`;
      relogioBtn.classList.toggle('on', relogio !== 1);
      relogioBtn.disabled = !ligada;
    }
    if (reporBtn) reporBtn.disabled = !ligada;
    if (baixarBtn) baixarBtn.disabled = !ligada;
    if (afinidadeBtn) {
      const T = DEFS.afinidade.teste;
      afinidadeBtn.textContent = `AFINIDADE (TESTE): ${afinidadeForcada === null ? 'NORMAL' : afinidadeForcada === T.alta ? 'ALTA' : 'BAIXA'}`;
      afinidadeBtn.classList.toggle('on', afinidadeForcada !== null);
      afinidadeBtn.disabled = !ligada;
    }
    if (dietaBtn) dietaBtn.textContent = `DIETA: ${NOME_DIETA[dieta]}`;
    if (contadorBtn) {
      contadorBtn.textContent = `CONTADOR DO QUE COMEU: ${contadorLigado ? 'ON' : 'OFF'}`;
      contadorBtn.classList.toggle('on', contadorLigado);
      contadorBtn.disabled = !ligada;
    }
    if (ferirBtn) ferirBtn.disabled = !ligada;
    if (zerarBtn) {
      zerarBtn.textContent = `ZERAR TRECHO (TESTE): ${NECESSIDADES[zerarProximo].toUpperCase()}`;
      zerarBtn.disabled = !ligada;
    }
    if (estadoBtn) {
      estadoBtn.textContent = `ESTADO (TESTE): ${estadoTeste ? NOME_ESTADO_TESTE[estadoTeste] : 'OFF'}`;
      estadoBtn.classList.toggle('on', estadoTeste !== null);
      estadoBtn.disabled = !ligada;
    }
    if (caixa) caixa.hidden = !ligada;
    // E1b: ligada, a estamina deixa de existir (a energia é a linha da barra).
    if (energiaEl) energiaEl.hidden = ligada;
    for (const b of [relatorioAgoraBtn, pularLuaBtn, molharBtn]) if (b) b.disabled = !ligada;
    if (faseTesteBtn) {
      faseTesteBtn.textContent = `FASE (TESTE): ${ciclo.fase().nome}`;
      faseTesteBtn.disabled = !ligada;
    }
    if (relatorioEl) relatorioEl.hidden = !(ligada && (ciclo.relatorioAberto || painelLua) && !nec.morta);
  };
  const desenharFase = (): void => {
    if (!faseEl) return;
    const texto = `${ciclo.fase().nome} · DIA ${ciclo.idadeDias.toFixed(1).replace('.', ',')}`;
    if (faseEl.textContent !== texto) faseEl.textContent = texto;
  };
  const F5 = DEFS.fases;
  /** E5b: o cabeçalho comum (fase, dia, lua e números) e as evoluções que ela já tem. */
  const cabecalho = (titulo: string): void => {
    if (relatorioTituloEl) relatorioTituloEl.textContent = titulo;
    if (relatorioFaseEl) {
      const falta = F5.lua_dias - (ciclo.idadeDias % F5.lua_dias);
      const g = TRACOS.map((t) => `${nomeDoTraco(t)} ${porcento(ciclo.fator(t))}`).join(' · ');
      relatorioFaseEl.textContent = `${ciclo.fase().nome} · DIA ${Math.floor(ciclo.idadeDias) + 1} · LUA EM ${falta.toFixed(1).replace('.', ',')} DIAS\n${g}`;
    }
    if (relatorioEvolucaoEl) {
      const ev = ciclo.mudancas.map((m) => `${m.classe ? `${m.classe}: ` : ''}${m.nome} — ${textoDoEfeito(m)}`);
      relatorioEvolucaoEl.textContent = ev.length ? `EVOLUÇÕES\n${ev.join('\n')}` : '';
    }
  };
  const botaoDoPainel = (texto: string, sub: string, aoTocar: () => void): HTMLButtonElement => {
    const b = document.createElement('button');
    b.textContent = texto;
    if (sub) {
      const s = document.createElement('small');
      s.textContent = sub;
      b.append(s);
    }
    b.addEventListener('click', aoTocar);
    return b;
  };
  /** O relatório da noite: a vivência do dia e as 3 opções do tema da fase. */
  const abrirRelatorio = (): void => {
    cabecalho('RELATÓRIO DA NOITE');
    if (relatorioRegraEl) {
      relatorioRegraEl.textContent = `HOJE: ${textoDaVivencia(ciclo.dia, F5)}\n${F5.temas[ciclo.tema()].nome} — A ESCOLHA SOMA PESO; A TROCA DA LUA SORTEIA (FAVORECE, NÃO GARANTE).`;
    }
    relatorioOpcoesEl?.replaceChildren(...ciclo.opcoes.map((o: Opcao, i) => {
      const peso = ciclo.pesos[o.chave] ?? 0;
      const sub = `${textoDoEfeito(o)}${peso ? ` · PESO ${peso}` : ''}`;
      return botaoDoPainel(`${o.classe ? `${o.classe}: ` : ''}${o.nome}`, sub, () => {
        const e = ciclo.escolher(i);
        if (!e) return;
        desenharOpcoes();
        avisar(`${e.nome}: +${F5.peso_escolha} DE PESO ATÉ A LUA`, 3);
      });
    }));
    desenharOpcoes();
  };
  /** A troca de lua: o que mudou (três camadas) e por quê. */
  const mostrarLua = (l: TrocaDeLua): void => {
    painelLua = l;
    aplicarCiclo();
    porte();
    cabecalho(`TROCA DA LUA ${l.lua}`);
    if (relatorioRegraEl) {
      const m = l.mudanca;
      const por = l.soVivencia ? 'SEM ESCOLHAS: A VIVÊNCIA DECIDIU' : `PESOS: ${Object.entries(l.pesos).map(([k, p]) => `${l.nomes[k] ?? k} ${p.toFixed(1).replace('.', ',')}`).join(' · ')}`;
      const teto = m ? TRACOS.filter((t) => m.numeros[t] && ciclo.noTeto(t)).map(nomeDoTraco) : [];
      let texto = m ? `${F5.temas[l.tema].nome}: ${m.nome}\n${textoDoEfeito(m)}${teto.length ? ` (NO TETO: ${teto.join(', ')})` : ''}\n${por}` : 'NADA MUDOU (NEM ESCOLHA NEM VIVÊNCIA)';
      if (m?.elemento && !m.segundo) {
        const lib = habilidadesLiberadas(m.elemento, F5.libera_dias * 3, F5.libera_dias).map((e) => e.toUpperCase()).join(', ');
        texto += `\nNO JOGO: LIBERA ${m.elemento.toUpperCase()} E MAIS UMA A CADA ${F5.libera_dias} DIAS (ORDEM: ${lib}). NO TESTE AS QUATRO SEGUEM NO SELETOR.`;
      }
      relatorioRegraEl.textContent = texto;
    }
    relatorioOpcoesEl?.replaceChildren(botaoDoPainel('SEGUIR', '', () => {
      painelLua = null;
      desenharOpcoes();
    }));
    desenharOpcoes();
  };
  /**
   * A caixa (a faixa vermelha) tem a largura da vida; cada trecho ocupa um
   * terço dela e enche pela fração da caixa (o trecho nunca passa da vida):
   * ferida a 60 %, a linha inteira só cabe em 60 % da sombra. R9: o ícone do
   * trecho só aparece no alerta; o rastro claro marca o golpe.
   */
  const pctW = (v: number): string => `${(v * 100).toFixed(1)}%`;
  const desenharRastro = (): void => {
    if (!rastroVida) return;
    const w = pctW(Math.max(rastro.valor, Math.max(0, nec.vida)));
    if (rastroVida.style.width !== w) rastroVida.style.width = w;
  };
  const desenharBarras = (): void => {
    const g = geometriaBarra(nec.estado(), rastro.valor, DEFS.barra.alerta_baixo);
    if (caixaVida) {
      caixaVida.style.width = pctW(g.vida);
      // R12: a margem das pontas encolhe com a vida curta (`--fis-margem-max`).
      caixaVida.style.setProperty('--vida', g.vida.toFixed(3));
    }
    for (const t of g.trechos) {
      const el = trechos.get(t.nome);
      if (!el) continue;
      el.barra.style.width = pctW(t.cheio);
      el.trecho.classList.toggle('baixo', t.alerta === 'baixo');
      el.trecho.classList.toggle('zerado', t.alerta === 'zerado');
    }
    let acesos = 0;
    for (const [nome, el] of icones) {
      el.hidden = !g.estados.includes(nome as never);
      if (!el.hidden) acesos++;
    }
    // RT2: a barra vai até a borda esquerda; o estado aceso abre o lugar dele (`barra.topo.estado_px`).
    if (caixa && caixa.dataset.estados !== String(acesos)) {
      caixa.dataset.estados = String(acesos);
      caixa.style.setProperty('--estados-n', String(acesos));
    }
    desenharRastro();
  };
  const porte = (): void => {
    if (!lobo || !base) return;
    const p = porteDoLobo(ligada, ciclo.fase().escala, base);
    lobo.root.scale.setScalar(p.escala);
    lobo.foot = p.foot;
    // O leitor das patas guarda o plano de apoio na escala em que nasceu: é
    // refeito na pose do clipe (sem a trava da pata do quadro) e o apoio de
    // descanso vem da medida de nascença, na escala nova.
    if (lobo.patas && base.apoio) {
      lobo.mixer.update(0);
      const k = p.escala / base.escala;
      const novo = criarLeitorPatas(lobo.root, lobo.foot);
      if (novo) lobo.patas = { ...novo, apoio: base.apoio.map((h) => h * k) as [number, number, number, number] };
    }
  };

  botao?.addEventListener('click', () => {
    gravarPreferencia(CHAVE_SOBREVIVENCIA, ligada ? '0' : '1');
    // Segue desligada até a recarga: ligar aqui gravaria o lugar e a hora de agora por cima da vida.
    if (!ligada && opts.voltarAVidaGuardada()) return;
    ligada = !ligada;
    if (!ligada && mortoS >= 0) cancelarRecomeco();
    if (!ligada && COMIDOS.tamanho > 0) {
      COMIDOS.limpar();
      opts.aoDesligar();
    }
    if (!ligada && avisoEl) avisoEl.hidden = true;
    if (!ligada) {
      dormindo = false;
      pararIda();
      abrigo = null;
    }
    desenharOpcoes();
    porte();
  });
  relogioBtn?.addEventListener('click', () => {
    relogio = proximoRelogioTeste(relogio, DEFS.relogio_teste);
    gravarPreferencia(CHAVE_RELOGIO, String(relogio));
    desenharOpcoes();
  });
  // E5b (teste): o relatório agora (a vivência do dia até aqui).
  relatorioAgoraBtn?.addEventListener('click', () => {
    if (!ativa() || painelLua) return;
    ciclo.abrir();
    abrirRelatorio();
  });
  // E5b (teste): pula a idade até a próxima troca de lua e a aplica.
  pularLuaBtn?.addEventListener('click', () => {
    if (!ativa()) return;
    const r = ciclo.pularParaLua();
    if (r.mudouFase) avisar(`VIROU ${ciclo.fase().nome}`, 3);
    mostrarLua(r.lua);
  });
  // E5b (teste): BOLA DE PELO → FILHOTE → ADULTO (a idade no começo da fase; as mudanças ficam).
  faseTesteBtn?.addEventListener('click', () => {
    if (!ativa()) return;
    ciclo.irParaFase((ciclo.indiceFase() + 1) % F5.fases.length);
    painelLua = null;
    aplicarCiclo();
    porte();
    desenharOpcoes();
    desenharFase();
  });
  // E5b (teste): encharca o pelo (seca sozinho, como depois da água).
  molharBtn?.addEventListener('click', () => {
    if (!ativa()) return;
    molhado = 1;
    avisar('MOLHADA', 1.4);
  });
  reporBtn?.addEventListener('click', () => {
    nec.repor();
    desenharBarras();
  });
  // E3b (teste): fome e sono baixos, para ver o instinto e dormir pelo toque.
  baixarBtn?.addEventListener('click', () => {
    nec.fome = Math.min(nec.fome, 0.2 * nec.vida);
    nec.sono = Math.min(nec.sono, 0.4 * nec.vida);
    desenharBarras();
  });
  // R9 (teste): fere a vida em 30 % (sem matar), para ver o rastro, a sombra e, dormindo, o acordar.
  ferirBtn?.addEventListener('click', () => {
    if (!ativa()) return;
    acordarComDor('ACORDOU: GOLPE');
    nec.ferir(Math.min(0.3, nec.vida - 0.02), 'predador');
    desenharBarras();
  });
  // R9 (teste): zera FOME → SEDE → SONO, um por toque, para ver o ícone piscando.
  zerarBtn?.addEventListener('click', () => {
    if (!ativa()) return;
    nec[NECESSIDADES[zerarProximo]] = 0;
    zerarProximo = (zerarProximo + 1) % NECESSIDADES.length;
    desenharOpcoes();
    desenharBarras();
  });
  // R9 (teste): ESTADO OFF → FRIO → CALOR → ENVENENADO (o ícone na ponta, com o dano de verdade).
  estadoBtn?.addEventListener('click', () => {
    estadoTeste = ESTADOS_TESTE[(ESTADOS_TESTE.indexOf(estadoTeste) + 1) % ESTADOS_TESTE.length];
    if (estadoTeste === 'veneno' || estadoTeste === 'todos') nec.envenenar(DEFS.barra.veneno_max_s);
    else nec.venenoS = 0;
    if (estadoTeste === 'queimadura' || estadoTeste === 'todos') nec.queimar();
    else nec.queimaduraS = 0;
    desenharOpcoes();
  });
  // E3b (teste): AFINIDADE NORMAL → ALTA → BAIXA (a forçada fica travada).
  afinidadeBtn?.addEventListener('click', () => {
    const T = DEFS.afinidade.teste;
    if (afinidadeForcada === null) afinidadeAntes = afinidade.valor;
    afinidadeForcada = afinidadeForcada === null ? T.alta : afinidadeForcada === T.alta ? T.baixa : null;
    afinidade.valor = afinidadeForcada ?? afinidadeAntes;
    desenharOpcoes();
  });
  // E3d: DIETA herbívora → carnívora → onívora (guardada); o contador na linha de estado.
  dietaBtn?.addEventListener('click', () => {
    dieta = proximaDieta(dieta);
    gravarPreferencia(CHAVE_DIETA, dieta);
    pararIda();
    desenharOpcoes();
  });
  contadorBtn?.addEventListener('click', () => {
    contadorLigado = !contadorLigado;
    desenharOpcoes();
  });
  desenharOpcoes();
  desenharBarras();
  desenharFase();

  /** AC21: o MAPA DE TESTES segura a vida (a criatura não morre durante o roteiro). */
  let protegida = false;
  /** Desligada na tela de morte: a tela sai e fica pronta uma vida nova para quando religar. */
  const cancelarRecomeco = (): void => {
    mortoS = -1;
    if (morteEl) morteEl.hidden = true;
    nec.importar(new Necessidades(DEFS, opts.sPorDia).exportar());
    afinidade.valor = afinidadeAntes = DEFS.afinidade.inicial;
    recusas.importar({});
    molhado = 0;
    rastro = rastroInicial(nec.vida);
    desenharBarras();
    opts.aoCancelarRecomeco();
  };
  const morrer = (): void => {
    if (protegida) {
      amparar(nec);
      desenharBarras();
      return;
    }
    mortoS = 0;
    opts.aoMorrer?.();
    // E5: a morte zera idade, fase e escolhas (o recomeço é a bola de pelo).
    ciclo.zerar();
    painelLua = null;
    aplicarCiclo();
    desenharOpcoes();
    if (avisoEl) avisoEl.hidden = true;
    desenharBarras();
    if (morteEl) {
      morteEl.textContent = `${fraseDaMorte(nec.causaDano ?? nec.causa)}\nrecomeça como bola de pelo`;
      morteEl.hidden = false;
    }
  };

  let acumulado = 0;
  let paradaS = 0;
  let desdeMordida = 1e9;
  let nadando = false;
  let beira = false;
  let beiraLida = false;
  let beiraLidaS = 0;
  /** Ela está na beira? Relida a cada 0,2 s (17 pontos da grade de água). */
  const lerBeira = (): boolean => {
    if (beiraLidaS <= 0) {
      beiraLidaS = 0.2;
      beiraLida = opts.naBeira(C.beira);
    }
    return beiraLida;
  };
  // E3: sono, frio e molhado.
  let dormindo = false;
  /** Acorda (a exausta, só a partir de `sono_acorda_toque`), com o aviso. Devolve se acordou. */
  const acordar = (aviso: string): boolean => {
    if (nec.apagada && !nec.acordarPorToque()) return false;
    dormindo = false;
    abrigo = null;
    avisar(aviso, 1.2);
    return true;
  };
  /** Um golpe ou o fogo a acordam sempre, no lugar: ela não foge sozinha, e a ida à copa para. Antes do dano. */
  const acordarComDor = (aviso: string): void => {
    if (nec.morta) return;
    const dormia = dormindo || nec.apagada;
    nec.acordarPorGolpe(dormindo);
    if (!dormia) return;
    if (abrigo) opts.cancelarRota();
    acordar(aviso);
  };
  let molhado = 0;
  let sentidaC: number | null = null;
  let calorC: number | null = null;
  let amb: Ambiente | null = null;
  let ambS = 0;
  let apagadaAntes = false;
  /** A linha de estado quando não há aviso: APAGADA/DORMINDO · MOLHADO (frio e calor são ícones). */
  const mostrarEstado = (dt: number): void => {
    if (!avisoEl) return;
    if (avisoS > 0 && (avisoS -= dt) > 0) return;
    const partes: string[] = [];
    if (abrigo) partes.push('EXAUSTA');
    else if (nec.apagada) partes.push('APAGADA');
    else if (dormindo) partes.push('DORMINDO');
    else if (nec.desmaioS > 0) partes.push('QUASE SEM SONO: VAI DESMAIAR');
    if (molhado > FS.molhado_aviso) partes.push('MOLHADO');
    // E3d: o contador do que ela comeu (botão de teste).
    if (contadorLigado && comeu.size) partes.push(`COMEU ${[...comeu].map(([k, n]) => `${NOME_ITEM[k]} ${n}`).join(' · ')}`);
    const texto = partes.join(' · ');
    if (avisoEl.textContent !== texto) avisoEl.textContent = texto;
    avisoEl.hidden = !texto;
  };
  /**
   * E2 → E3b: beber sozinha na beira; morder o marcado ou, com o instinto, o
   * comível ao alcance que ela não recusa (tempo real, sem o relógio de teste).
   */
  const comerEBeber = (dt: number, parada: boolean): void => {
    paradaS = parada ? paradaS + dt : 0;
    desdeMordida += dt;
    semComerS += dt;
    pastoS += dt;
    beiraLidaS -= dt;
    if (!parada || paradaS < C.parado_para_agir) {
      beira = false;
      bebendo = false;
      return;
    }
    beira = lerBeira();
    // E1b: saciada é relativo à caixa (a fome não passa da vida).
    const teto = Math.max(1e-6, nec.vida);
    const base = { ligada, morta: nec.morta, parada, paradaS, desdeMordidaS: desdeMordida, fome: nec.fome / teto, sede: nec.sede / teto, naBeira: beira };
    const faz = decidirComer({ ...base, bebendo }, C);
    if (faz === 'beber') {
      if (!bebendo) afinidade.atender('beber', nec.sede / teto);
      nec.beber(dt, C.sede_por_segundo);
      bebendo = segueBebendo(nec.sede, teto);
      avisar(nec.sede >= teto ? 'SEDE MATADA' : 'BEBENDO', 0.8);
      return;
    }
    bebendo = false;
    // Nadando ela bebe (operador, 2026-12-22), mas não come.
    if (faz !== 'morder' || nadando) return;
    desdeMordida = 0;
    // A marcada ao alcance vence; sem ela, só o instinto faz comer.
    const marcada = opts.comidaMarcada();
    const f = forca();
    const comeFruta = come(dieta, 'fruta');
    // E3d: com um fruto marcado, ela morde exatamente o marcado (não o mais perto da mesma espécie).
    let achado = marcada && comeFruta ? opts.procurarComida(C.alcance, C.alcance_alto, undefined, marcada) : null;
    const pelaMarca = !!achado;
    if (marcada && !comeFruta) {
      const id = `${marcada.x.toFixed(2)},${marcada.z.toFixed(2)}`;
      if (recusouMarca !== id) {
        recusouMarca = id;
        avisar(`${NOME_DIETA[dieta]}: FRUTA NÃO ALIMENTA`, 2);
      }
    }
    if (!achado && f > 0 && comeFruta) achado = opts.procurarComida(C.alcance, C.alcance_alto, (e) => !recusas.recusa(e));
    if (!achado) {
      // E3d: a herbívora pasta a grama onde estiver (no seco), sozinha, como bebe.
      if (podePastar({ dieta, parada, noSeco: opts.noSeco(), fome: nec.fome / teto, saciada: C.saciada, desdeS: pastoS })) {
        pastoS = 0;
        if (semComerS > 10) afinidade.atender('comer', nec.fome / teto);
        semComerS = 0;
        nec.comer(nutricao(dieta, 'grama'));
        contar('grama');
        ciclo.viver('pasto');
        avisar('PASTANDO', 1);
        desenharBarras();
      }
      return;
    }
    const nome = nomeDoItem(achado.especie);
    const decide = decidirMordida({ especie: achado.especie, marcada: pelaMarca, forca: f, efetiva: efetiva(), recusas }, DEFS.afinidade);
    const idMarca = marcada ? `${marcada.x.toFixed(2)},${marcada.z.toFixed(2)}` : '';
    if (decide === 'recusa') {
      if (recusouMarca !== idMarca) {
        recusouMarca = idMarca;
        afinidade.mandouRecusado(false);
        avisar(`RECUSA ${nome}`, 2);
      }
      return;
    }
    if (decide !== 'morde') return;
    const jaRecusava = recusas.recusa(achado.especie);
    achado.comer();
    const toxico = ehToxico(achado.especie);
    if (pelaMarca && jaRecusava) afinidade.mandouRecusado(true);
    if (semComerS > 10) afinidade.atender('comer', nec.fome / teto);
    semComerS = 0;
    if (achado.podre && !toxico) {
      // E3c: o podre faz mal leve — o envenenado curto e pouca fome; não vira recusa da espécie.
      const m = mordidaPodre(C, achado.especie);
      nec.envenenar(m.venenoS);
      nec.comer(m.fome * aproveitamento(dieta, 'fruta'), m.sede);
      contar('fruta');
      avisar(`${nome} PODRE: FEZ MAL`, 2.4);
    } else if (toxico) {
      nec.envenenar(C.toxico_veneno_s);
      const g = recusas.passouMal(achado.especie);
      avisar(`${nome}: FEZ MAL${g > 1 ? ` (RECUSA ${g})` : ''}`, 2.4);
    } else {
      nec.comer(nutricao(dieta, 'fruta', fomeDaMordida(C, achado.especie)), sedeDaMordida(C, achado.especie));
      contar('fruta');
      ciclo.viver('fruta');
      avisar(`COMEU ${nome}`, 1.6);
    }
    desenharBarras();
  };

  /**
   * E3b: a ida sozinha. Pela MARCA (afinidade efetiva alta ou sono
   * controlado) ou pelo INSTINTO (fome baixa: o comível mais perto que ela
   * não recusa, num raio que cresce com a fome). Chegou (a rota acabou), fica
   * parada e a mordida faz o resto.
   */
  const quadroDaIda = (dt: number, ocupadaJogador: boolean): void => {
    const f = forca();
    if ((procuraS -= dt) <= 0) {
      procuraS = DEFS.instinto.procura_s;
      const r = raioDoInstinto(f, DEFS.instinto);
      // E3d: a carnívora não vai à fruta (não alimenta).
      instintoAlvo = f > 0 && come(dieta, 'fruta') ? opts.procurarComida(r, C.alcance_alto, (e) => !recusas.recusa(e)) : null;
    }
    const pos = opts.posicao();
    if (evitar && (evitar.s -= dt) <= 0) evitar = null;
    if (ida) {
      ida.s += dt;
      const perto = !!pos && Math.hypot(ida.x - pos.x, ida.z - pos.z) <= C.alcance * 0.9;
      // Chegou (a rota acabou ou já alcança): para e a mordida faz o resto.
      if (!opts.emRota() || perto) {
        if (perto) opts.cancelarRota();
        // Chegou ou a rota acabou: não volta a ir ao mesmo ponto já (o fruto
        // alto demais, ou fora do caminho, não a prende num vaivém).
        evitar = { x: ida.x, z: ida.z, s: DEFS.instinto.ida_evita_s };
        ida = null;
      } else if (ida.s >= DEFS.instinto.ida_prazo_s) {
        // Não alcançou (tronco, água, barranco): desiste e evita o alvo um tempo.
        evitar = { x: ida.x, z: ida.z, s: DEFS.instinto.ida_evita_s };
        pararIda();
      }
      return;
    }
    const teto = Math.max(1e-6, nec.vida);
    const marcada = come(dieta, 'fruta') ? opts.comidaMarcada() : null;
    const ocupada = ocupadaJogador || dormindo || nec.apagada || !pos;
    const decide = decidirIda({
      ocupada,
      saciada: nec.fome / teto >= C.saciada,
      marcada, instinto: instintoAlvo, forca: f, efetiva: efetiva(), recusas,
      bebe: bebendo || (!ocupada && !!instintoAlvo && nec.sede / teto < C.saciada && lerBeira()),
    }, DEFS.instinto, DEFS.afinidade);
    if (!decide.ir || !pos) return;
    const alvo = decide.por === 'marca' ? marcada! : instintoAlvo!;
    // Já ao alcance: não anda, a mordida resolve.
    if (Math.hypot(alvo.x - pos.x, alvo.z - pos.z) <= C.alcance * 0.9) return;
    if (evitar && Math.hypot(alvo.x - evitar.x, alvo.z - evitar.z) < 0.5) return;
    // Para ao lado da comida (a ~0,7 m, do lado dela): o fruto da árvore
    // fica junto do tronco, e a célula do tronco recusa a rota.
    const d = Math.hypot(alvo.x - pos.x, alvo.z - pos.z);
    const k = Math.max(0, d - 0.7) / d;
    if (!opts.irPara(pos.x + (alvo.x - pos.x) * k, pos.z + (alvo.z - pos.z) * k)) {
      evitar = { x: alvo.x, z: alvo.z, s: DEFS.instinto.ida_evita_s };
      return;
    }
    ida = { x: alvo.x, z: alvo.z, por: decide.por, s: 0 };
    if (decide.por === 'instinto') avisar('FOME: VAI COMER', 1.2);
  };

  /** E3b: sono zerado — procura a copa mais perto; sem ela, ou se demora, apaga onde está. */
  const quadroDoAbrigo = (dt: number, desmaiou: boolean): void => {
    if (!nec.apagada) {
      abrigo = null;
      return;
    }
    if (!apagadaAntes) {
      pararIda();
      // O desmaio depois do golpe é no lugar: ela não sai andando até a copa.
      if (desmaiou) {
        opts.cancelarRota();
        avisar('DESMAIOU: QUASE SEM SONO', 2.4);
        return;
      }
      const a = opts.procurarAbrigo(DEFS.instinto.abrigo_raio_m, DEFS.instinto.abrigo_copa);
      const pos = opts.posicao();
      if (a && pos && Math.hypot(a.x - pos.x, a.z - pos.z) > 1) {
        abrigo = opts.irPara(a.x, a.z) ? { ...a, s: 0 } : null;
        avisar(abrigo ? 'EXAUSTA: PROCURA ABRIGO' : 'APAGOU DE SONO', 2.4);
      } else avisar('APAGOU DE SONO', 2.4);
      return;
    }
    if (!abrigo) return;
    abrigo.s += dt;
    const pos = opts.posicao();
    const chegou = !opts.emRota() || (!!pos && Math.hypot(abrigo.x - pos.x, abrigo.z - pos.z) <= 0.8);
    if (decidirApagar({ abrigo: true, procurandoS: abrigo.s, chegou }, DEFS.instinto) === 'deita') {
      abrigo = null;
      opts.cancelarRota();
      avisar('APAGOU DE SONO', 2.4);
    }
  };

  /** A opção está valendo agora (ligada e viva). */
  const ativa = (): boolean => ligada && !nec.morta && mortoS < 0;
  /** O relatório da noite ou o painel da lua está aberto. */
  const painel = (): boolean => ciclo.relatorioAberto || !!painelLua;
  const obedece = (): boolean => !ligada || (ativa() && !nec.apagada && !painel());

  return {
    quadro(dt, acao, parada = acao === 'parado') {
      if (!ligada) return;
      nadando = acao === 'nado';
      if (mortoS >= 0) {
        mortoS += dt;
        if (mortoS >= DEFS.segundos_morto) {
          mortoS = -1e9; // uma vez só
          if (opts.antesDoRecomeco()) location.replace(urlDoRecomeco(location.href));
        }
        return;
      }
      // E5: o relatório aberto (E5b: ou o da lua) pausa tudo até a escolha.
      if (ciclo.relatorioAberto || painelLua) return;
      // AC21: no MAPA DE TESTES os trechos e a vida não passam do piso.
      if (protegida) amparar(nec);
      // E3: o ambiente não precisa ser lido a cada quadro.
      if ((ambS -= dt) <= 0) {
        ambS = 0.25;
        amb = opts.ambiente();
      }
      // E1b: apagada (sono zerado), ela dorme, parada ou não. E3b: deitar é
      // pelo toque no animal (`toqueNoAnimal`); andar acorda.
      dormindo = nec.apagada || (amb ? decidirDormir({ dormindo, parada: parada && !nadando, sono: nec.sono / Math.max(1e-6, nec.vida), luzSolar: amb.luzSolar }, FS) : dormindo && parada && !nadando);
      if (dormindo) bebendo = false;
      if (amb) {
        molhado = passoMolhado(molhado, amb, dt, FS);
        sentidaC = temperaturaSentida(amb, molhado, FS);
        calorC = temperaturaDoCalor(amb, molhado, FS);
      }
      // R9 (teste): o estado forçado vale como a temperatura de verdade (dano e gasto).
      const todos = estadoTeste === 'todos';
      if (estadoTeste === 'frio' || todos) sentidaC = Math.min(sentidaC ?? FS.limiar_c, FS.limiar_c - 5);
      if (estadoTeste === 'calor' || todos) calorC = Math.max(calorC ?? FS.limiar_calor_c, FS.limiar_calor_c + 5);
      if ((estadoTeste === 'veneno' || todos) && nec.venenoS < 5) nec.envenenar(DEFS.barra.veneno_max_s);
      // R12: a queimadura forçada se renova como quem fica no fogo.
      if ((estadoTeste === 'queimadura' || todos) && nec.queimaduraS < 1) nec.queimar();
      const ambPasso = amb && sentidaC !== null ? { sentidaC, calorC: calorC ?? sentidaC, dormindo, ritmoSono: ritmoDoSono(amb, FS), molhado } : undefined;
      // E5: a idade (no tempo do E1); B43: o relatório só dormindo à noite.
      // Exausta, só depois de deitar: não no quadro em que apaga nem a caminho da copa.
      const deitada = dormindo && !abrigo && !(nec.apagada && !apagadaAntes);
      const fase = ciclo.passo(dt * relogio, amb ? amb.luzSolar : DEFS.fases.luz_anoitecer, deitada);
      if (fase.mudouFase) {
        porte();
        aplicarCiclo();
        avisar(`VIROU ${ciclo.fase().nome}`, 3);
      }
      // E5b: a troca de lua sorteia e aplica; o painel pausa até SEGUIR.
      if (fase.lua) {
        mostrarLua(fase.lua);
        return;
      }
      if (fase.abriuRelatorio) {
        abrirRelatorio();
        return;
      }
      const iaDesmaiar = nec.desmaioS > 0;
      if (passoDaOpcao(ligada, nec, dt, relogio, acao, ambPasso)) morrer();
      else {
        // E5b: a vivência (segundos reais) — o que ela mais fez no dia.
        if (!dormindo) {
          if (acao === 'sprint') ciclo.viver('correr', dt);
          else if (acao === 'andando' || acao === 'trote') ciclo.viver('andar', dt);
          else if (acao === 'nado') ciclo.viver('nadar', dt);
        }
        if (nec.frio) ciclo.viver('frio', dt);
        quadroDoAbrigo(dt, iaDesmaiar);
        apagadaAntes = nec.apagada;
        // E3b: a afinidade (oculta) no tempo do E1; o botão de teste a trava.
        const teto = Math.max(1e-6, nec.vida);
        afinidade.passo((dt * relogio) / opts.sPorDia, dt, [nec.fome / teto, nec.sede / teto, nec.sono / teto], acao !== 'parado' && !ida && !abrigo);
        if (afinidadeForcada !== null) afinidade.valor = afinidadeForcada;
        // E3b: afinidade baixa — às vezes ela larga a rota do jogador no meio.
        if (largarEmS >= 0 && (largarEmS -= dt) < 0) {
          if (opts.emRota() && !ida && !abrigo) {
            opts.cancelarRota();
            avisar('LARGOU A ROTA', 1.4);
          }
        }
        quadroDaIda(dt, opts.emRota() && !ida && !abrigo);
        if (!dormindo) comerEBeber(dt, parada);
        mostrarEstado(dt);
      }
      // R9: o rastro claro anda a cada quadro (é curto); o resto da barra, não.
      rastro = passoRastro(rastro, nec.vida, dt, DEFS.barra.rastro_segura_s, DEFS.barra.rastro_cai_s);
      desenharRastro();
      // A barra não precisa de 60 quadros por segundo.
      acumulado += dt;
      if (acumulado >= 0.25 || nec.morta) {
        acumulado = 0;
        desenharBarras();
        desenharFase();
      }
    },
    aplicarPorte(wolf) {
      lobo = wolf;
      base = { escala: wolf.root.scale.x, foot: wolf.foot, apoio: wolf.patas ? [...wolf.patas.apoio] : null };
      porte();
    },
    exportarVida() {
      if (!ligada || nec.morta || mortoS !== -1) return null;
      return {
        necessidades: nec.exportar(),
        ciclo: ciclo.exportar(),
        afinidade: afinidadeForcada === null ? afinidade.valor : afinidadeAntes,
        recusas: recusas.estado(),
        dormindo,
        molhado,
        lua: painelLua,
      };
    },
    restaurarVida(v) {
      nec.importar(v.necessidades);
      ciclo.importar(v.ciclo);
      painelLua = null;
      aplicarCiclo();
      afinidade.valor = clamp01(v.afinidade);
      afinidadeAntes = afinidade.valor;
      recusas.importar(v.recusas);
      dormindo = v.dormindo || nec.apagada;
      apagadaAntes = nec.apagada; // já deitada: não sai outra vez à procura de copa
      molhado = v.molhado;
      rastro = rastroInicial(nec.vida);
      porte();
      desenharBarras();
      desenharFase();
      if (v.lua && v.lua.tema in F5.temas) mostrarLua(v.lua);
      else if (ciclo.relatorioAberto) abrirRelatorio();
      else desenharOpcoes();
    },
    sinaisSom() {
      return ligada ? { bebendo: bebendo && !dormindo && !painel(), dormindo, mordidas, vida: nec.vida, sono: nec.sono } : null;
    },
    estado() {
      const r1 = (v: number) => Number(v.toFixed(2));
      return {
        ligada, relogio, ...nec.estado(), dieta, comeu: Object.fromEntries(comeu),
        fase: ciclo.fase().nome, tema: ciclo.tema(), idadeDias: Number(ciclo.idadeDias.toFixed(3)), relatorio: ciclo.relatorioAberto,
        opcoes: ciclo.opcoes.map((o) => o.chave), escolhas: [...ciclo.escolhas], pesos: { ...ciclo.pesos }, luas: ciclo.luas,
        painelLua: painelLua ? painelLua.mudanca?.chave ?? 'nada' : null, mudancas: ciclo.mudancas.map((m) => m.chave),
        elementos: ciclo.elementos(), receita: ciclo.receita(), vivenciaDia: { ...ciclo.dia },
        fatores: fatoresDoCiclo(ligada, ciclo),
        dormindo, molhado: r1(molhado), venenoS: r1(nec.venenoS),
        afinidade: r1(afinidade.valor), afinidadeEfetiva: r1(efetiva()), afinidadeForcada, recusas: recusas.estado(),
        instinto: r1(forca()), instintoAlvo: instintoAlvo ? { x: r1(instintoAlvo.x), z: r1(instintoAlvo.z), especie: instintoAlvo.especie } : null,
        ida: ida ? { ...ida } : null, abrigo: abrigo ? { ...abrigo } : null, largarEmS: r1(largarEmS), sentidaC: sentidaC === null ? null : r1(sentidaC),
        calorC: calorC === null ? null : r1(calorC), escala: lobo ? Number(lobo.root.scale.x.toFixed(4)) : null,
      };
    },
    ligada: () => ligada,
    vida: () => nec.vida,
    relogio: () => relogio,
    morta: () => nec.morta,
    proteger(on) {
      protegida = on;
      if (on && amparar(nec)) desenharBarras();
    },
    ferir(dano, causa) {
      if (!ligada) return;
      acordarComDor(causa === 'fogo' ? 'ACORDOU: FOGO' : 'ACORDOU: GOLPE');
      // E1b: o fogo não arranca vida de uma vez: acende a queimadura (ícone, dano baixo).
      if (causa === 'fogo') nec.queimar();
      else if (nec.ferir(dano, causa)) morrer();
    },
    apagarQueimadura: () => { nec.queimaduraS = 0; },
    reporFome(q) {
      // E3d: a presa pela dieta (a herbívora não aproveita carne; a carnívora aproveita mais).
      const v = q * aproveitamento(dieta, 'presa');
      if (!ligada || v <= 0) return;
      nec.comer(v);
      contar('presa');
      ciclo.viver('cacar');
    },
    dieta: () => dieta,
    comeMicro: () => ativa() && come(dieta, 'micro'),
    comFome: () => nec.fome / Math.max(1e-6, nec.vida) < C.saciada,
    comerMicro(esp) {
      if (!ativa()) return;
      nec.comer(nutricao(dieta, esp));
      contar(esp);
      ciclo.viver('cacar');
      avisar(`COMEU ${NOME_ITEM[esp]}`, 1.2);
      desenharBarras();
    },
    aplicarCorpo(corpo) {
      const f = fatoresDoCiclo(ligada, ciclo);
      const on = ativa();
      corpo.fatorVelocidade = f.velocidade * (on ? nec.fatorAndar() : 1);
      corpo.fatorPulo = f.pulo;
      // R7: o porte da fase mede o que ela pula sozinha e o que contorna.
      corpo.porte = f.escala;
      corpo.energia = energiaDoSprint(on, nec, corpo.energia);
      const b = on ? nec.bloqueios() : null;
      corpo.bloqueio.correr = !!b?.correr;
      corpo.bloqueio.pular = !!b?.pular;
      // E3b: exausta, ela anda sozinha até a copa (a rota é dela, não do jogador).
      // Morta, ela para onde está.
      const morta = ligada && !on;
      corpo.bloqueio.quieta = morta || (!!b?.semControle && !abrigo);
      // B69: o passeio contaria como andar, e andar acorda.
      corpo.bloqueio.passeio = on && dormindo;
      // Apagada, a rota (ou o traço ao vivo) não vale: ela ignora o comando.
      if (corpo.bloqueio.quieta && corpo.emRota()) corpo.cancelarRota();
    },
    pausado: () => ligada && painel() && !nec.morta,
    obedece,
    dormindo: () => ligada && (dormindo || nec.apagada),
    fatorDano: () => fatoresDoCiclo(ligada, ciclo).dano,
    fatorCorrida: () => fatoresDoCiclo(ligada, ciclo).velocidade,
    comando(acao) {
      if (!ligada || acao === 'soltar_segurar') return true;
      // E1b (c): apagada, o toque nela passa (é o jeito de acordá-la a partir de 25 %).
      if (acao === 'animal' && ativa() && nec.apagada && !painel()) return true;
      if (!obedece() || !nec.gastar('comando')) return false;
      afinidade.comando();
      return true;
    },
    toqueNoAnimal() {
      if (!ativa() || ciclo.relatorioAberto || painelLua) return;
      // E1b (c): apagada, o toque a acorda a partir de 25 % do sono; antes disso, não.
      if (nec.apagada) {
        if (!acordar('ACORDOU')) avisar('EXAUSTA: AINDA NÃO ACORDA', 1.4);
        return;
      }
      if (dormindo) {
        acordar('ACORDOU');
        return;
      }
      const luz = amb ? amb.luzSolar : 1;
      if (!podeDormirPorToque(nec.sono / Math.max(1e-6, nec.vida), luz, FS)) {
        avisar('SEM SONO', 1.2);
        return;
      }
      // Onde não dá pé ela não se deita.
      if (nadando) {
        avisar('AQUI NÃO DÁ PÉ', 1.2);
        return;
      }
      pararIda();
      opts.cancelarRota();
      afinidade.atender('dormir', nec.sono / Math.max(1e-6, nec.vida));
      dormindo = true;
      avisar('DEITOU', 1.2);
    },
    aoTraco(fase, destino) {
      if (!ativa()) return 0;
      // O traço do jogador manda: a ida sozinha para.
      if (ida) ida = null;
      if (fase === 'inicio') {
        largarEmS = -1;
        return hesitacaoDoTraco(efetiva(), 1, DEFS.afinidade).esperaS;
      }
      const pos = opts.posicao();
      // Instinto: o traço que a afasta da comida é ignorado (chance = força).
      if (pos && destino && instintoAlvo) {
        const dir = { x: destino.x - pos.x, y: destino.z - pos.z };
        const dirComida = { x: instintoAlvo.x - pos.x, y: instintoAlvo.z - pos.z };
        if (ignoraComando(forca(), dir, dirComida, Math.random())) {
          opts.cancelarRota();
          avisar('QUER COMER', 1.4);
          return 0;
        }
      }
      // Afinidade baixa: às vezes larga a rota no meio.
      const h = hesitacaoDoTraco(efetiva(), Math.random(), DEFS.afinidade);
      largarEmS = h.larga ? 0.6 + Math.random() * 1.4 : -1;
      return 0;
    },
    habilidade(nome) {
      if (!ativa()) return true;
      const ok = nec.gastar(nome);
      if (ok) ciclo.viver(nome);
      return ok;
    },
    habilidadeContinua(dt) {
      if (!ativa()) return true;
      const ok = nec.gastarContinuo('agua', dt);
      if (ok) ciclo.viver('agua', dt);
      return ok;
    },
    podeHabilidade: () => !ativa() || !nec.bloqueios().habilidades,
    esbarrao() {
      return ativa() ? nec.gastar('esbarrao') : true;
    },
    mordida() {
      if (!ativa()) return true;
      ciclo.viver('cacar');
      return nec.gastar('mordida');
    },
    eventosCorpo(eventos) {
      if (!ativa()) return;
      // E2b: o bote (pulo manual) gasta bem mais sede que o pulo automático do degrau.
      for (const e of eventos) {
        if (e === 'bote:on' || e === 'bote:mira') nec.gastar('bote');
        else if (e === 'pulo:auto') nec.gastar('pulo');
        else continue;
        ciclo.viver('pular');
      }
    },
  };
}
