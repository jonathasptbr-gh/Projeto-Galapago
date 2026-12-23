import { apagarPreferencia, gravarPreferencia, lerPreferencia } from './armazenamento';
import { OTIM } from './otim';
import { ARVORE_CAIDA } from './sim/arvore_deitada';
import { FOLHA_POR_ESPECIE } from './sim/folhas_especie';
import { FOLHAS_CHAO } from './sim/mapa/folhas_chao';
import { MONTANHA } from './sim/mapa/montanha';
import { MARGEM_FIRME, MARGEM_NO_CHAO, RELEVO_NOVO } from './sim/mapa/relevo_opcao';
import { URZE } from './sim/urze';
import { CHAO_PEDRAS } from './sim/mapa/chao_pedras';
import { mostrarChaoPedras } from './chao_pedras_view';
import { CAMERA_FRENTE } from './sim/camera3d';
import { CONTATO_CORRIDA } from './sim/contato';
import { TREMOR } from './controls';
import { FURO_COPAS } from './oclusao_view';
import { SOM_AMBIENTE } from './sim/som_ambiente';
import { AR_VENTO } from './sim/ar_vento';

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

/** Os liga/desliga vigentes. */
export const TESTES_LIGA_DESLIGA: readonly TesteLigaDesliga[] = [
  {
    // R36 e R37: a caída recente com touceira de grama, cova e o tronco com galhos da espécie, contra a de antes. RT5b: e a antiga com o tronco da espécie, e o abrigo do tamanho da copa.
    botao: 'testeArvoreCaida', nome: 'ÁRVORE CAÍDA', param: 'arvoreCaida', chave: 'galapago-teste-arvore-caida-r37', sim: 'NOVA', nao: 'ANTIGA',
    ler: () => ARVORE_CAIDA.nova, escrever: (on) => { ARVORE_CAIDA.nova = on; },
    recarrega: true,
  },
  {
    // R35: a folha pela espécie (perene, semiperene, caduca; o novo segura folha seca), contra a de antes (só a conífera guarda a folha).
    botao: 'testeFolhaEspecie', nome: 'FOLHA NO INVERNO', param: 'folhaEspecie', chave: 'galapago-teste-folha-especie-r35', sim: 'POR ESPÉCIE', nao: 'ANTIGA',
    ler: () => FOLHA_POR_ESPECIE.ligada, escrever: (on) => { FOLHA_POR_ESPECIE.ligada = on; },
  },
  {
    // R32: no outono, a folha seca sobre o chão e a grama em volta das árvores que a perdem.
    botao: 'testeFolhasChao', nome: 'FOLHAS NO CHÃO', param: 'folhasChao', chave: 'galapago-teste-folhas-chao-r32',
    ler: () => FOLHAS_CHAO.ligado, escrever: (on) => { FOLHAS_CHAO.ligado = on; },
  },
  {
    // AG1b: a espuma, o anel e o V do rastro na seção do objeto na linha
    // d'água (o AG1, revertido no acf498b, agora como escolha isolada).
    // Desligado = a água de hoje; recompila a lâmina no próximo desenho.
    botao: 'testeContornoLinha', nome: "CONTORNO NA LINHA D'ÁGUA", param: 'contornoLinha', chave: 'galapago-teste-contorno-linha-ag1b',
    ler: () => OTIM.aguaContornoLinha, escrever: (on) => { OTIM.aguaContornoLinha = on; },
  },
  {
    // R24/B85: perto, a vista abre o lado do caminho e o giro automático é devagar. Desligado = o meio-termo com o destino, o giro de longe e ela no terço de baixo.
    botao: 'testeCameraFrente', nome: 'CÂMERA NA FRENTE', param: 'cameraFrente', chave: 'galapago-teste-camera-frente-r24',
    ler: () => CAMERA_FRENTE.ligada, escrever: (on) => { CAMERA_FRENTE.ligada = on; },
  },
  {
    // R29: o furo largo junto dela e estreito perto da câmera, contra o cone que só abre.
    botao: 'testeFuroCopas', nome: 'FURO DAS COPAS', param: 'furoCopas', chave: 'galapago-teste-furo-copas-r29', sim: 'NOVO', nao: 'ANTIGO',
    ler: () => FURO_COPAS.novo, escrever: (on) => { FURO_COPAS.novo = on; },
  },
  {
    // R31: correndo, o corpo conta mais fino contra a árvore.
    botao: 'testeContatoCorrida', nome: 'CONTATO NA CORRIDA', param: 'contatoCorrida', chave: 'galapago-teste-contato-corrida-r31', sim: 'MENOR', nao: 'ANTIGO',
    ler: () => CONTATO_CORRIDA.fino, escrever: (on) => { CONTATO_CORRIDA.fino = on; },
  },
  {
    // R31: a câmera chacoalha quando ela bate na árvore correndo.
    botao: 'testeTremor', nome: 'CHACOALHAR NO ESBARRÃO', param: 'tremor', chave: 'galapago-teste-tremor-r31',
    ler: () => TREMOR.ligado, escrever: (on) => { TREMOR.ligado = on; },
  },
  {
    // CB5: os defeitos da lista da caça que mudam como a água parece, num botão só.
    botao: 'testeAguaAcertos', nome: 'ACERTOS DA ÁGUA', param: 'aguaAcertos', chave: 'galapago-teste-agua-acertos-cb5',
    ler: () => OTIM.aguaAcertos, escrever: (on) => { OTIM.aguaAcertos = on; },
  },
  {
    // R20: a espuma da pedra e do tronco levada pela corrente, e nenhuma em quem está quase submerso.
    botao: 'testeEspumaCorrenteza', nome: 'ESPUMA NA CORRENTEZA', param: 'espumaCorrenteza', chave: 'galapago-teste-espuma-correnteza-rt7',
    ler: () => OTIM.aguaEspumaPedra, escrever: (on) => { OTIM.aguaEspumaPedra = on; },
  },
  {
    // DS9: o V da pedra, do tronco e do animal em dois braços contínuos.
    botao: 'testeRastroV', nome: 'V DO RASTRO', param: 'rastroV', chave: 'galapago-teste-rastro-v-rt7',
    ler: () => OTIM.aguaRastroV, escrever: (on) => { OTIM.aguaRastroV = on; },
  },
  {
    // R33: o que boia se afasta do animal e balança com as ondas dele.
    botao: 'testeBoiaReage', nome: 'VITÓRIA-RÉGIA REAGE', param: 'boiaReage', chave: 'galapago-teste-boia-reage-rt7',
    ler: () => OTIM.boiaReage, escrever: (on) => { OTIM.boiaReage = on; },
  },
  {
    // DS10: a grama encurta dentro da poça de chuva.
    botao: 'testePocaGrama', nome: 'POÇA NO GRAMADO', param: 'pocaNaGrama', chave: 'galapago-teste-poca-grama-rt7',
    ler: () => OTIM.pocaNaGrama, escrever: (on) => { OTIM.pocaNaGrama = on; },
  },
  {
    // M0 e MA1: a primeira montanha, longe do início; muda chão, água e flora em volta dela.
    botao: 'testeMontanha', nome: 'MONTANHA', param: 'montanha', chave: 'galapago-teste-montanha-m0',
    ler: () => MONTANHA.ligada, escrever: (on) => { MONTANHA.ligada = on; },
    recarrega: true,
  },
  {
    // MA3: a urze também na serra e no campo alto fora da montanha (nela, a urze vem com a MONTANHA).
    botao: 'testeUrze', nome: 'URZE FORA DA MONTANHA', param: 'urze', chave: 'galapago-teste-urze-ma3',
    ler: () => URZE.fora, escrever: (on) => { URZE.fora = on; },
    recarrega: true,
  },
  {
    // MA3b: a pedra solta do chão; só aparece com a MONTANHA ligada. Troca ao vivo.
    botao: 'testeChaoPedras', nome: 'CHÃO DE PEDRAS', param: 'chaoPedras', chave: 'galapago-teste-chao-pedras-ma3b',
    ler: () => CHAO_PEDRAS.ligado, escrever: (on) => mostrarChaoPedras(on),
  },
  {
    // RT8: colinas, barrancos, ravinas e desníveis fora da montanha, com o rio sempre no vale.
    botao: 'testeRelevoNovo', nome: 'RELEVO NOVO', param: 'relevoNovo', chave: 'galapago-teste-relevo-novo-rt8',
    ler: () => RELEVO_NOVO.ligada, escrever: (on) => { RELEVO_NOVO.ligada = on; },
    recarrega: true,
  },
  {
    // DS11: a margem do rio recua onde o chão ao lado sobe e entra onde ele baixa.
    botao: 'testeMargemNoChao', nome: 'MARGEM SEGUE O CHÃO', param: 'margemNoChao', chave: 'galapago-teste-margem-no-chao-ds11',
    ler: () => MARGEM_NO_CHAO.ligada, escrever: (on) => { MARGEM_NO_CHAO.ligada = on; },
    recarrega: true,
  },
  {
    // B60: a terra da beira segura o nível da água e desce depois em barranco.
    botao: 'testeMargemFirme', nome: 'MARGEM FIRME', param: 'margemFirme', chave: 'galapago-teste-margem-firme-b60',
    ler: () => MARGEM_FIRME.ligada, escrever: (on) => { MARGEM_FIRME.ligada = on; },
    recarrega: true,
  },
  {
    // R30: a água pela força dela e os bichos que há em volta, ou o ambiente de antes; troca ao vivo.
    botao: 'testeSomAmbiente', nome: 'SOM AMBIENTE', param: 'somAmbiente', chave: 'galapago-teste-som-ambiente-r30',
    ler: () => SOM_AMBIENTE.novo, escrever: (on) => { SOM_AMBIENTE.novo = on; },
    sim: 'NOVO', nao: 'ANTES',
  },
  {
    // R22: o vento como vapor e a folha e a grama numa mecânica só, ou as linhas e folhas de antes; troca ao vivo.
    botao: 'testeArVento', nome: 'VENTO VISÍVEL', param: 'ventoVisivel', chave: 'galapago-teste-vento-visivel-r22',
    ler: () => AR_VENTO.novo, escrever: (on) => { AR_VENTO.novo = on; },
    sim: 'NOVO', nao: 'ANTES',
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
