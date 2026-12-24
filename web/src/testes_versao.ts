import { apagarPreferencia, gravarPreferencia, lerPreferencia } from './armazenamento';
import { OTIM } from './otim';
import { PAREDOES_NOVOS } from './sim/mapa/relevo_opcao';
import { MATA_ZONAS } from './sim/mapa/mata_zonas';
import { SERRA_VIVA } from './sim/mapa/serra_viva';

/**
 * TESTES DA VERSÃO (operador, 2026-12-16): todo teste que o operador faz numa
 * versão ganha um botão em ⚙ > MEDIÇÃO E TESTES, nunca só um parâmetro na URL.
 * Cada botão troca em tempo real, grava a escolha como as outras preferências e
 * mostra o estado no rótulo. A URL continua valendo e vence a preferência.
 *
 * R19 (operador, 2026-12-17): aqui ficam só as escolhas ainda abertas e as
 * entregas que o operador ainda não viu; a entrega aprovada perde o
 * liga/desliga e fica fixa. Levar a um lugar ou disparar um momento mora na aba TELEPORTE de ⚙ (LUGARES e MOMENTOS), com os mesmos ids.
 *
 * T1b (operador, 2026-12-17): quem aplica o resultado de um teste do operador
 * tira, no mesmo commit, o liga/desliga do que foi aprovado. Saíram assim
 * SOM: AU1b / AU1 (AU1b aprovado) e as escolhas do T1 — COR DO CAMINHO (A,
 * creme), CONTORNO DO CAMINHO (sem), FAIXA DO JUNCO (A, 0,6 · 0,5 u) e SOPRO
 * DO BOTE (1×).
 *
 * RT1 (TG1, operador, 2026-12-17): saíram SOMBRA DA FAIXA NOVA (AC13, ESMAECE),
 * RASTRO NA ÁGUA (B45c, ANTIGO), SOMBRA DO ARBUSTO (R14b, NOVA) e MANCHA DE
 * CONTATO (R14c: fica só nos cogumelos, no A).
 *
 * RT2 (operador, 2026-12-23): saíram os que já tinham virado padrão, de
 * desempenho, de sombra e o destaque do maduro (`CHAVES_APOSENTADAS`).
 */

/**
 * O que os botões aposentados guardavam no aparelho: ninguém mais lê, e a
 * abertura apaga. Só escolhas de teste; o save e a vida têm outras chaves.
 */
export const CHAVES_APOSENTADAS: readonly string[] = [
  'galapago-teste-nitidez', 'galapago-teste-fxaa-alta', 'galapago-teste-lamina-minima', 'galapago-teste-cartao-ajustado',
  'galapago-teste-cartao-ajustado-copas', 'galapago-teste-cartao-ajustado-copas-ac7c', 'galapago-teste-ordem-opacos', 'galapago-teste-mediump',
  'galapago-teste-atributos-compactos', 'galapago-teste-copa-caida', 'galapago-teste-sub-bosque',
  'galapago-sombra-grade', 'galapago-sombra-guardada', 'galapago-teto-sombra', 'galapago-teste-destaque-maduro',
  'galapago-teste-contorno-linha-ag1b', 'galapago-teste-espuma-correnteza-rt7', 'galapago-teste-rastro-v-rt7',
  'galapago-teste-contraste-criatura-lc3', 'galapago-teste-agua-acertos-cb5', 'galapago-teste-poca-grama-rt7',
  'galapago-teste-montanha-m0', 'galapago-teste-relevo-novo-rt8', 'galapago-teste-chao-pedras-ma3b',
  'galapago-teste-margem-no-chao-ds11', 'galapago-teste-margem-firme-b60',
  'galapago-teste-camera-proxima-cp1', 'galapago-teste-boia-reage-rt7',
  'galapago-teste-arvore-caida-r37', 'galapago-teste-folha-especie-r35', 'galapago-teste-folhas-chao-r32', 'galapago-teste-camera-frente-r24',
  'galapago-teste-furo-copas-r29', 'galapago-teste-contato-corrida-r31', 'galapago-teste-tremor-r31', 'galapago-teste-urze-ma3',
  'galapago-teste-som-ambiente-r30', 'galapago-teste-vento-visivel-r22',
];

export function apagarChavesAposentadas(apagar: (chave: string) => void = apagarPreferencia): void {
  for (const c of CHAVES_APOSENTADAS) apagar(c);
}

/** `1`/`0` (ou `on`/`off`) da URL vence o guardado; senão o padrão. */
export function ligadoInicial(busca: string, param: string, salvo: string | null, padrao: boolean): boolean {
  const daUrl = new URLSearchParams(busca).get(param);
  for (const v of [daUrl, salvo]) {
    if (v === '1' || v === 'on') return true;
    if (v === '0' || v === 'off') return false;
  }
  return padrao;
}

/** Um botão liga/desliga sobre uma chave `OTIM` (ou outra troca booleana). */
export interface TesteLigaDesliga {
  /** `id` do botão no `index.html`. */
  readonly botao: string;
  /** Rótulo antes dos dois-pontos. */
  readonly nome: string;
  /** Parâmetro da URL (`?<param>=1|0`). */
  readonly param: string;
  /** Chave do `localStorage`. */
  readonly chave: string;
  readonly ler: () => boolean;
  readonly escrever: (on: boolean) => void;
  /** Rótulos do estado (padrão ON/OFF). */
  readonly sim?: string;
  readonly nao?: string;
  /** A troca só vale com o jogo recarregado (ex.: o mapa): o clique grava e recarrega. */
  readonly recarrega?: boolean;
}

/** Os liga/desliga vigentes; a lista pode ficar vazia. */
export const TESTES_LIGA_DESLIGA: readonly TesteLigaDesliga[] = [
  {
    // DO1: na chuva, a malha das poças se refaz quando a água muda o bastante, e não sem parar.
    botao: 'testePocasMudanca', nome: 'POÇAS POR MUDANÇA', param: 'pocasPorMudanca', chave: 'galapago-teste-pocas-por-mudanca-do1',
    ler: () => OTIM.pocasPorMudanca, escrever: (on) => { OTIM.pocasPorMudanca = on; },
  },
  {
    // DO1: menos leituras no reflexo da água onde há mata na beira.
    botao: 'testeReflexoEnxuto', nome: 'REFLEXO ENXUTO', param: 'reflexoEnxuto', chave: 'galapago-teste-reflexo-enxuto-do1',
    ler: () => OTIM.reflexoEnxuto, escrever: (on) => { OTIM.reflexoEnxuto = on; },
  },
  {
    // LC2: a serra coberta: capim baixo, urze, zimbro, pedra que aflora em fiadas, castelos de pedra e árvores tortas de vento.
    botao: 'testeSerraViva', nome: 'SERRA VIVA', param: 'serraViva', chave: 'galapago-teste-serra-viva-lc2',
    ler: () => SERRA_VIVA.viva, escrever: (on) => { SERRA_VIVA.viva = on; },
    recarrega: true,
  },
  {
    // SERRA NOVA: a charneca do vento — degraus de rocha, urzal, giesta e capim dourado, sem terra nua. Traz a base da SERRA VIVA e vale por cima dela.
    botao: 'testeSerraNova', nome: 'SERRA NOVA', param: 'serraNova', chave: 'galapago-teste-serra-nova',
    ler: () => SERRA_VIVA.nova, escrever: (on) => { SERRA_VIVA.nova = on; },
    recarrega: true,
  },
  {
    // LC5: a mata em bosque, borda e clareira, com trilhas de bicho e um marco em cada clareira.
    botao: 'testeMataZonas', nome: 'MATA EM ZONAS', param: 'mataZonas', chave: 'galapago-teste-mata-zonas-lc5',
    ler: () => MATA_ZONAS.ligada, escrever: (on) => { MATA_ZONAS.ligada = on; },
    recarrega: true,
  },
  {
    // PN1: a montanha inteira de rocha, partida em blocos de três portes, com caminhos gramados do pé ao cume.
    botao: 'testeParedoesNovos', nome: 'MONTANHA DE PEDRA', param: 'paredoesNovos', chave: 'galapago-teste-paredoes-novos-pn1',
    ler: () => PAREDOES_NOVOS.ligada, escrever: (on) => { PAREDOES_NOVOS.ligada = on; },
    recarrega: true,
  },
];

/**
 * AC12: RAJADA FORTE AGORA solta uma banda de rajada forte atrás do animal,
 * no rumo do vento, que passa por ele em ~2 s (sem esperar o clima). A força
 * vai ao `Vento.criarFrente` e, como as outras bandas, sai × o fator do clima
 * no `main` (no dia limpo ~1,2: acima do limiar do vento visível, 0,7–1,1).
 */
export const RAJADA_TESTE = { forca: 1.05, atras: 9, entrada: 3 } as const;

export function rotuloRajadaTeste(n: number): string {
  return n > 0 ? `RAJADA FORTE AGORA (${n})` : 'RAJADA FORTE AGORA';
}

/**
 * R13: SOPRO DO PULO AGORA solta o sopro do bote (1×) como se ela pulasse
 * `avanco` m para a frente (a linha do bote do lugar dela ao ponto à frente
 * do olhar), sem pular: as folhas sobem do chão rolando no rumo do pulo.
 */
export const SOPRO_PULO_TESTE = { avanco: 2.5 } as const;

export function rotuloSoproPulo(n: number): string {
  return n > 0 ? `SOPRO DO PULO AGORA (${n})` : 'SOPRO DO PULO AGORA';
}

/**
 * AC10: VIRADA DA ESTAÇÃO pula o relógio para o MEIO da próxima virada (dia 3
 * às 12 h da estação seguinte = 3,5 dos 7 dias da rampa, mistura de 50 %), para
 * ver grama, chão e copas meio a meio. Daí o acelerador do HUD mostra o resto
 * (a 100× a rampa inteira leva ~27 s). `estacaoAtual` é `EstadoTempo.estacao`.
 */
export function alvoDaVirada(estacaoAtual: number, total = 4): { estacao: number; diaDaEstacao: number; hora: number } {
  const n = Math.max(1, Math.floor(total));
  const e = Number.isFinite(estacaoAtual) ? Math.floor(estacaoAtual) : 0;
  return { estacao: (((e + 1) % n) + n) % n, diaDaEstacao: 3, hora: 12 };
}

export function rotuloVirada(nomeDestino?: string): string {
  return nomeDestino ? `VIRADA DA ESTAÇÃO: MEIO → ${nomeDestino.toUpperCase()}` : 'VIRADA DA ESTAÇÃO: PULAR AO MEIO';
}

const virgula = (v: number): string => String(v).replace('.', ',');

/** B45: rótulos dos botões de nado e do tronco; com `v`, depois do clique. */
export function rotuloNado(rio: boolean, v?: number): string {
  const nome = rio ? 'LOBO NADANDO NO RIO' : 'LOBO NADANDO NA ÁGUA PARADA';
  if (v === undefined) return nome;
  return rio ? `${nome} · ${virgula(Math.round(v * 10) / 10)} U/S` : nome;
}

export function rotuloTroncoAgua(v?: number): string {
  if (v === undefined) return 'LOBO NO TRONCO NA ÁGUA';
  return `LOBO NO TRONCO NA ÁGUA · ${virgula(Math.round(v * 10) / 10)} U/S`;
}

/** AG1b: os lugares das pedras por fundura (o nome do botão em ⚙ › TELEPORTE). */
export const NOME_PEDRA_FUNDURA = { meia: 'LEVAR À PEDRA MEIO AFUNDADA', submersa: 'LEVAR À PEDRA SUBMERSA' } as const;

/** AG1b: rótulo depois do clique — a fração da altura da pedra fora d'água (`fora`, 0..1) ou null (nenhuma na janela). */
export function rotuloPedraFundura(fundura: keyof typeof NOME_PEDRA_FUNDURA, fora?: number): string {
  const nome = NOME_PEDRA_FUNDURA[fundura];
  if (fora === undefined) return nome;
  return fundura === 'submersa' ? `${nome}: INTEIRA NA ÁGUA` : `${nome}: ${Math.round(fora * 100)}% FORA D'ÁGUA`;
}

/** R8: rótulo do LOBO NO RIO COM PEDRA; com `v`, depois do clique. */
export function rotuloRioPedra(v?: number, pedra = true): string {
  if (v === undefined) return 'LOBO NO RIO COM PEDRA';
  return `LOBO NO RIO COM PEDRA: ${pedra ? 'PEDRA' : 'TRONCO'} · ${virgula(Math.round(v * 10) / 10)} U/S`;
}

export function rotuloLigaDesliga(t: TesteLigaDesliga, on: boolean): string {
  return `${t.nome}: ${on ? (t.sim ?? 'ON') : (t.nao ?? 'OFF')}`;
}

/** Estado inicial: URL, senão guardado, senão o padrão de agora (o do código). */
export function aplicarTestesIniciais(busca: string, ler = lerPreferencia): void {
  for (const t of TESTES_LIGA_DESLIGA) t.escrever(ligadoInicial(busca, t.param, ler(t.chave), t.ler()));
}

/** AC21: o estado de cada teste agora (pelo `param`), para o MAPA DE TESTES. */
export function estadoDosTestes(): Record<string, boolean> {
  return Object.fromEntries(TESTES_LIGA_DESLIGA.map((t) => [t.param, t.ler()]));
}

/** Liga os botões do subgrupo TESTES DA VERSÃO. `aoTrocar`: o mapa de sombra refaz. */
export function ligarBotoesTestes(aoTrocar: () => void): void {
  for (const t of TESTES_LIGA_DESLIGA) {
    const b = document.getElementById(t.botao);
    if (!b) continue;
    const pintar = (): void => {
      const on = t.ler();
      b.textContent = rotuloLigaDesliga(t, on);
      b.classList.toggle('on', on);
    };
    b.addEventListener('click', () => {
      const on = !t.ler();
      t.escrever(on);
      gravarPreferencia(t.chave, on ? '1' : '0');
      pintar();
      if (t.recarrega) {
        location.reload();
        return;
      }
      aoTrocar();
    });
    pintar();
  }
}
