import { gravarPreferencia, lerPreferencia } from './armazenamento';
import { NITIDEZ_PADRAO, nitidezDaUrl } from './nitidez';
import { OTIM } from './otim';
import { definirCartaoAjustadoCopas, definirCopaCaidaRala } from './flora_detalhada';
import { ATRIBUTOS_COMPACTOS } from './atributos_compactos';
import { ALTURA_JANELA, LARGURA_JANELA } from './sim/mapa/campo';
import { MARGEM_JANELA } from './sim/mapa/gerenciador';
import { MONTANHA } from './sim/mapa/montanha';
import { MARGEM_FIRME, MARGEM_NO_CHAO, RELEVO_NOVO } from './sim/mapa/relevo_opcao';
import { URZE } from './sim/urze';
import { CAMERA_FRENTE } from './sim/camera3d';
import { CONTATO_CORRIDA } from './sim/contato';
import { TREMOR } from './controls';
import { FURO_COPAS } from './oclusao_view';
import { SOM_AMBIENTE } from './sim/som_ambiente';
import { AR_VENTO } from './sim/ar_vento';
import { clamp } from './sim/rng';
import {
  CHAO_MATA, CHAVE_CHAO_MATA, FATOR_CHAO_MATA_PADRAO, definirFatorChaoMata, fatorChaoMataInicial, proximoFatorChaoMata,
} from './sim/chao_mata';

/**
 * TESTES DA VERSÃO (operador, 2026-12-16): todo teste que o operador faz numa
 * versão ganha um botão em ⚙ > MEDIÇÃO E TESTES, nunca só um parâmetro na URL.
 * Cada botão troca em tempo real o que o TESTE DE GPU já troca (chaves `OTIM`,
 * a força da nitidez, o corte do FXAA), grava a escolha como as outras
 * preferências e mostra o estado no rótulo. A URL continua valendo e vence a
 * preferência (como o `?tetoSombra=`). O teto da sombra (AC6b) fica no
 * subgrupo SOMBRA (TESTE), com os outros testes da sombra.
 *
 * R19 (operador, 2026-12-17): aqui ficam só os de desempenho, as escolhas
 * visuais ainda abertas e as entregas que o operador ainda não viu; a entrega
 * aprovada perde o liga/desliga e fica fixa. Levar a um lugar ou disparar um
 * momento mora na aba TELEPORTE de ⚙ (LUGARES e MOMENTOS), com os mesmos ids.
 *
 * T1b (operador, 2026-12-17): quem aplica o resultado de um teste do operador
 * tira, no mesmo commit, o liga/desliga do que foi aprovado. Saíram assim
 * SOM: AU1b / AU1 (AU1b aprovado) e as escolhas do T1 — COR DO CAMINHO (A,
 * creme), CONTORNO DO CAMINHO (sem), FAIXA DO JUNCO (A, 0,6 · 0,9 u) e SOPRO
 * DO BOTE (1×).
 *
 * RT1 (TG1, operador, 2026-12-17): saíram SOMBRA DA FAIXA NOVA (AC13, ESMAECE),
 * RASTRO NA ÁGUA (B45c, ANTIGO), SOMBRA DO ARBUSTO (R14b, NOVA) e MANCHA DE
 * CONTATO (R14c: fica só nos cogumelos, no A).
 */

/** Onde o teste liga: as chaves OTIM e o passe final. */
export interface AlvoTestes {
  /** Força da nitidez (0–1) do passe final (`Pipeline.nitidez`). */
  nitidez: number;
  /** FXAA na ALTA com a nitidez ligada (`Pipeline.fxaaForcado`). */
  fxaaForcado: boolean;
}

/** Forças do botão NITIDEZ (AC4). */
export const FORCAS_NITIDEZ = [0, 0.4, 0.6, 0.8, 1] as const;

/** `1`/`0` (ou `on`/`off`) da URL vence o guardado; senão o padrão. */
export function ligadoInicial(busca: string, param: string, salvo: string | null, padrao: boolean): boolean {
  const daUrl = new URLSearchParams(busca).get(param);
  for (const v of [daUrl, salvo]) {
    if (v === '1' || v === 'on') return true;
    if (v === '0' || v === 'off') return false;
  }
  return padrao;
}

/** `?nitidez=` (0–1) vence o guardado; senão `NITIDEZ_PADRAO` (1). */
export function nitidezInicial(busca: string, salvo: string | null): number {
  if (new URLSearchParams(busca).has('nitidez')) return nitidezDaUrl(busca);
  return salvo === null ? NITIDEZ_PADRAO : nitidezDaUrl(`?nitidez=${encodeURIComponent(salvo)}`);
}

/** 0 → 0,4 → 0,6 → 0,8 → 1 → 0; um valor fora da lista vai ao próximo acima. */
export function proximaNitidez(atual: number): number {
  return FORCAS_NITIDEZ.find((f) => f > atual + 1e-6) ?? FORCAS_NITIDEZ[0];
}

export function rotuloNitidez(v: number): string {
  return `${String(Math.round(v * 100) / 100).replace('.', ',')}×`;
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
  readonly ler: (alvo: AlvoTestes) => boolean;
  readonly escrever: (alvo: AlvoTestes, on: boolean) => void;
  /** Rótulos do estado (padrão ON/OFF). */
  readonly sim?: string;
  readonly nao?: string;
  /** A troca só vale com o jogo recarregado (ex.: as malhas da flora): o clique grava e recarrega. */
  readonly recarrega?: boolean;
}

/** Os liga/desliga vigentes (a nitidez, que tem 5 forças, fica à parte). */
export const TESTES_LIGA_DESLIGA: readonly TesteLigaDesliga[] = [
  {
    // AC4: ligado (o padrão), a ALTA em 720p tem FXAA e nitidez; desligado, só a nitidez.
    botao: 'testeFxaa', nome: 'FXAA NA ALTA', param: 'fxaaAlta', chave: 'galapago-teste-fxaa-alta',
    ler: (a) => a.fxaaForcado, escrever: (a, on) => { a.fxaaForcado = on; },
    sim: 'LIGADO', nao: 'DESLIGADO',
  },
  {
    // AC3: espessura mínima da lâmina da grama na tela.
    botao: 'testeLamina', nome: 'LÂMINA MÍNIMA', param: 'laminaMinima', chave: 'galapago-teste-lamina-minima',
    ler: () => OTIM.laminaMinima, escrever: (_a, on) => { OTIM.laminaMinima = on; },
  },
  {
    // AC7: o cartão da grama no contorno da lâmina (ON) ou no quadrado inteiro (OFF).
    botao: 'testeCartaoAjustado', nome: 'CARTÃO AJUSTADO', param: 'cartaoAjustado', chave: 'galapago-teste-cartao-ajustado',
    ler: () => OTIM.cartaoAjustado, escrever: (_a, on) => { OTIM.cartaoAjustado = on; },
  },
  {
    // AC7b: o ramo e o miolo das copas T3 no contorno do desenho (ON) ou no triângulo e no quadrado inteiros (OFF); troca ao vivo.
    // AC7c: padrão OFF; chave nova para o ON guardado antes não valer.
    botao: 'testeCartaoCopas', nome: 'CARTÃO AJUSTADO NAS COPAS', param: 'cartaoAjustadoCopas', chave: 'galapago-teste-cartao-ajustado-copas-ac7c',
    ler: () => OTIM.cartaoAjustadoCopas, escrever: (_a, on) => { definirCartaoAjustadoCopas(on); },
  },
  {
    // AC8: ordem dos opacos (sem discard primeiro).
    botao: 'testeOrdemOpacos', nome: 'ORDEM DOS OPACOS', param: 'ordemOpacos', chave: 'galapago-teste-ordem-opacos',
    ler: () => OTIM.ordemOpacos, escrever: (_a, on) => { OTIM.ordemOpacos = on; },
  },
  {
    // AC5: mediump no fragmento da grama, da copa T3 e do chão (recompila no próximo desenho).
    botao: 'testeMediump', nome: 'MEDIUMP', param: 'mediump', chave: 'galapago-teste-mediump',
    ler: () => OTIM.mediumpFragmento, escrever: (_a, on) => { OTIM.mediumpFragmento = on; },
  },
  {
    // AC9: atributos de vértice da flora e da grama compactos (f16, int8, uint8, uint16) × todos em Float32.
    botao: 'testeAtributosCompactos', nome: 'ATRIBUTOS COMPACTOS', param: 'atributosCompactos', chave: 'galapago-teste-atributos-compactos',
    ler: () => ATRIBUTOS_COMPACTOS.ligado, escrever: (_a, on) => { ATRIBUTOS_COMPACTOS.ligado = on; },
    recarrega: true,
  },
  {
    // RT2: a copa deitada da caída recente com ~50 % das folhas ou os ~70 % do B49c; troca ao vivo.
    botao: 'testeCopaCaida', nome: 'COPA CAÍDA', param: 'copaCaida', chave: 'galapago-teste-copa-caida',
    ler: () => OTIM.copaCaidaRala, escrever: (_a, on) => { definirCopaCaidaRala(on); },
    sim: '50 %', nao: '70 %',
  },
  {
    // AG1b: a espuma, o anel e o V do rastro na seção do objeto na linha
    // d'água (o AG1, revertido no acf498b, agora como escolha isolada).
    // Desligado = a água de hoje; recompila a lâmina no próximo desenho.
    botao: 'testeContornoLinha', nome: "CONTORNO NA LINHA D'ÁGUA", param: 'contornoLinha', chave: 'galapago-teste-contorno-linha-ag1b',
    ler: () => OTIM.aguaContornoLinha, escrever: (_a, on) => { OTIM.aguaContornoLinha = on; },
  },
  {
    // R24/B85: perto, a vista abre o lado do caminho e o giro automático é devagar. Desligado = o meio-termo com o destino e o giro de longe.
    botao: 'testeCameraFrente', nome: 'CÂMERA NA FRENTE', param: 'cameraFrente', chave: 'galapago-teste-camera-frente-r24',
    ler: () => CAMERA_FRENTE.ligada, escrever: (_a, on) => { CAMERA_FRENTE.ligada = on; },
  },
  {
    // R29: o furo largo junto dela e estreito perto da câmera, contra o cone que só abre.
    botao: 'testeFuroCopas', nome: 'FURO DAS COPAS', param: 'furoCopas', chave: 'galapago-teste-furo-copas-r29', sim: 'NOVO', nao: 'ANTIGO',
    ler: () => FURO_COPAS.novo, escrever: (_a, on) => { FURO_COPAS.novo = on; },
  },
  {
    // R31: correndo, o corpo conta mais fino contra a árvore.
    botao: 'testeContatoCorrida', nome: 'CONTATO NA CORRIDA', param: 'contatoCorrida', chave: 'galapago-teste-contato-corrida-r31', sim: 'MENOR', nao: 'ANTIGO',
    ler: () => CONTATO_CORRIDA.fino, escrever: (_a, on) => { CONTATO_CORRIDA.fino = on; },
  },
  {
    // R31: a câmera chacoalha quando ela bate na árvore correndo.
    botao: 'testeTremor', nome: 'CHACOALHAR NO ESBARRÃO', param: 'tremor', chave: 'galapago-teste-tremor-r31',
    ler: () => TREMOR.ligado, escrever: (_a, on) => { TREMOR.ligado = on; },
  },
  {
    // CB5: os defeitos da lista da caça que mudam como a água parece, num botão só.
    botao: 'testeAguaAcertos', nome: 'ACERTOS DA ÁGUA', param: 'aguaAcertos', chave: 'galapago-teste-agua-acertos-cb5',
    ler: () => OTIM.aguaAcertos, escrever: (_a, on) => { OTIM.aguaAcertos = on; },
  },
  {
    // R20: a espuma da pedra e do tronco levada pela corrente, e nenhuma em quem está quase submerso.
    botao: 'testeEspumaCorrenteza', nome: 'ESPUMA NA CORRENTEZA', param: 'espumaCorrenteza', chave: 'galapago-teste-espuma-correnteza-rt7',
    ler: () => OTIM.aguaEspumaPedra, escrever: (_a, on) => { OTIM.aguaEspumaPedra = on; },
  },
  {
    // DS9: o V da pedra, do tronco e do animal em dois braços contínuos.
    botao: 'testeRastroV', nome: 'V DO RASTRO', param: 'rastroV', chave: 'galapago-teste-rastro-v-rt7',
    ler: () => OTIM.aguaRastroV, escrever: (_a, on) => { OTIM.aguaRastroV = on; },
  },
  {
    // R33: o que boia se afasta do animal e balança com as ondas dele.
    botao: 'testeBoiaReage', nome: 'VITÓRIA-RÉGIA REAGE', param: 'boiaReage', chave: 'galapago-teste-boia-reage-rt7',
    ler: () => OTIM.boiaReage, escrever: (_a, on) => { OTIM.boiaReage = on; },
  },
  {
    // DS10: a grama encurta dentro da poça de chuva.
    botao: 'testePocaGrama', nome: 'POÇA NO GRAMADO', param: 'pocaNaGrama', chave: 'galapago-teste-poca-grama-rt7',
    ler: () => OTIM.pocaNaGrama, escrever: (_a, on) => { OTIM.pocaNaGrama = on; },
  },
  {
    // M0 e MA1: a primeira montanha, longe do início; muda chão, água e flora em volta dela.
    botao: 'testeMontanha', nome: 'MONTANHA', param: 'montanha', chave: 'galapago-teste-montanha-m0',
    ler: () => MONTANHA.ligada, escrever: (_a, on) => { MONTANHA.ligada = on; },
    recarrega: true,
  },
  {
    // MA3: a urze também na serra e no campo alto fora da montanha (nela, a urze vem com a MONTANHA).
    botao: 'testeUrze', nome: 'URZE FORA DA MONTANHA', param: 'urze', chave: 'galapago-teste-urze-ma3',
    ler: () => URZE.fora, escrever: (_a, on) => { URZE.fora = on; },
    recarrega: true,
  },
  {
    // RT8: colinas, barrancos, ravinas e desníveis fora da montanha, com o rio sempre no vale.
    botao: 'testeRelevoNovo', nome: 'RELEVO NOVO', param: 'relevoNovo', chave: 'galapago-teste-relevo-novo-rt8',
    ler: () => RELEVO_NOVO.ligada, escrever: (_a, on) => { RELEVO_NOVO.ligada = on; },
    recarrega: true,
  },
  {
    // DS11: a margem do rio recua onde o chão ao lado sobe e entra onde ele baixa.
    botao: 'testeMargemNoChao', nome: 'MARGEM SEGUE O CHÃO', param: 'margemNoChao', chave: 'galapago-teste-margem-no-chao-ds11',
    ler: () => MARGEM_NO_CHAO.ligada, escrever: (_a, on) => { MARGEM_NO_CHAO.ligada = on; },
    recarrega: true,
  },
  {
    // B60: a terra da beira segura o nível da água e desce depois em barranco.
    botao: 'testeMargemFirme', nome: 'MARGEM FIRME', param: 'margemFirme', chave: 'galapago-teste-margem-firme-b60',
    ler: () => MARGEM_FIRME.ligada, escrever: (_a, on) => { MARGEM_FIRME.ligada = on; },
    recarrega: true,
  },
  {
    // R30: a água pela força dela e os bichos que há em volta, ou o ambiente de antes; troca ao vivo.
    botao: 'testeSomAmbiente', nome: 'SOM AMBIENTE', param: 'somAmbiente', chave: 'galapago-teste-som-ambiente-r30',
    ler: () => SOM_AMBIENTE.novo, escrever: (_a, on) => { SOM_AMBIENTE.novo = on; },
    sim: 'NOVO', nao: 'ANTES',
  },
  {
    // R22: o vento como vapor e a folha e a grama numa mecânica só, ou as linhas e folhas de antes; troca ao vivo.
    botao: 'testeArVento', nome: 'VENTO VISÍVEL', param: 'ventoVisivel', chave: 'galapago-teste-vento-visivel-r22',
    ler: () => AR_VENTO.novo, escrever: (_a, on) => { AR_VENTO.novo = on; },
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

export const CHAVE_NITIDEZ = 'galapago-teste-nitidez';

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
export function aplicarTestesIniciais(alvo: AlvoTestes, busca: string, ler = lerPreferencia): void {
  alvo.nitidez = nitidezInicial(busca, ler(CHAVE_NITIDEZ));
  for (const t of TESTES_LIGA_DESLIGA) t.escrever(alvo, ligadoInicial(busca, t.param, ler(t.chave), t.ler(alvo)));
  // FL1: o fator do chão da mata antes de qualquer flora planejada (e antes do Worker nascer).
  definirFatorChaoMata(fatorChaoMataInicial(busca, ler(CHAVE_CHAO_MATA)));
}

/**
 * AC21: o leitor do mundo de ensaio do MAPA DE TESTES — nenhuma escolha
 * guardada vale (cada chave de TESTES DA VERSÃO e de SOMBRA (TESTE) cai no
 * padrão do código, inclusive as que entrarem depois), só o SUB-BOSQUE do mapa.
 */
export function leitorDoEnsaio(subBosque: number): (chave: string) => string | null {
  return (chave) => (chave === CHAVE_CHAO_MATA ? String(subBosque) : null);
}

/** AC21: o estado de cada teste agora (nitidez e os liga/desliga pelo `param`), para o MAPA DE TESTES. */
export function estadoDosTestes(alvo: AlvoTestes): { nitidez: number; testes: Record<string, boolean> } {
  return {
    nitidez: alvo.nitidez,
    testes: Object.fromEntries(TESTES_LIGA_DESLIGA.map((t) => [t.param, t.ler(alvo)])),
  };
}

/** FL1: rótulo do botão SUB-BOSQUE (o fator do chão da mata). */
export function rotuloChaoMata(fator: number): string {
  return `SUB-BOSQUE: ${fator}×${fator === FATOR_CHAO_MATA_PADRAO ? ' (PADRÃO)' : ''}`;
}

/** Liga os botões do subgrupo TESTES DA VERSÃO. `aoTrocar`: o mapa de sombra refaz. */
export function ligarBotoesTestes(alvo: AlvoTestes, aoTrocar: () => void): void {
  const nit = document.getElementById('testeNitidez');
  const pintarNitidez = (): void => {
    if (!nit) return;
    nit.textContent = `NITIDEZ: ${rotuloNitidez(alvo.nitidez)}`;
    nit.classList.toggle('on', alvo.nitidez > 0);
  };
  nit?.addEventListener('click', () => {
    alvo.nitidez = proximaNitidez(alvo.nitidez);
    gravarPreferencia(CHAVE_NITIDEZ, String(alvo.nitidez));
    pintarNitidez();
    aoTrocar();
  });
  pintarNitidez();
  // FL1: 1× (o chão de antes) → 2× (padrão) → 3×; a flora é planejada de novo, então recarrega.
  const chao = document.getElementById('testeSubBosque');
  if (chao) {
    chao.textContent = rotuloChaoMata(CHAO_MATA.fator);
    chao.classList.toggle('on', CHAO_MATA.fator > 1);
    chao.addEventListener('click', () => {
      const f = proximoFatorChaoMata(CHAO_MATA.fator);
      gravarPreferencia(CHAVE_CHAO_MATA, String(f));
      chao.textContent = `${rotuloChaoMata(f)} · RECARREGANDO`;
      location.reload();
    });
  }
  for (const t of TESTES_LIGA_DESLIGA) {
    const b = document.getElementById(t.botao);
    if (!b) continue;
    const pintar = (): void => {
      const on = t.ler(alvo);
      b.textContent = rotuloLigaDesliga(t, on);
      b.classList.toggle('on', on);
    };
    b.addEventListener('click', () => {
      const on = !t.ler(alvo);
      t.escrever(alvo, on);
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

/**
 * AC13 (momento SOL BAIXO NA TROCA DE FAIXA): de onde ela sai e aonde vai, em
 * células locais da janela, para cruzar a borda do lado do sol (o eixo que
 * mais pesa no azimute) — a faixa que entra fica entre ela e o sol, e as
 * árvores dela fazem a sombra longa na direção da tela. Sai a
 * `MARGEM_JANELA + 14` células daquela borda e anda até `MARGEM_JANELA − 4`
 * (a troca acontece ao cruzar a margem); no outro eixo fica onde está, longe
 * das bordas.
 */
export function planoSolNaTroca(
  azimuteGraus: number,
  localX: number,
  localZ: number,
): { de: { x: number; z: number }; para: { x: number; z: number }; lado: 'leste' | 'oeste' | 'norte' | 'sul' } {
  const az = (azimuteGraus * Math.PI) / 180;
  // `direcaoDoLuminar`: x = sen(az), z = −cos(az) (para o sol).
  const sx = Math.sin(az);
  const sz = -Math.cos(az);
  const meio = (v: number, lado: number): number => clamp(v, MARGEM_JANELA + 8, lado - MARGEM_JANELA - 8);
  const longe = MARGEM_JANELA + 14;
  const perto = MARGEM_JANELA - 4;
  if (Math.abs(sx) >= Math.abs(sz)) {
    const z = meio(localZ, ALTURA_JANELA);
    return sx > 0
      ? { de: { x: LARGURA_JANELA - longe, z }, para: { x: LARGURA_JANELA - perto, z }, lado: 'leste' }
      : { de: { x: longe, z }, para: { x: perto, z }, lado: 'oeste' };
  }
  const x = meio(localX, LARGURA_JANELA);
  return sz > 0
    ? { de: { x, z: ALTURA_JANELA - longe }, para: { x, z: ALTURA_JANELA - perto }, lado: 'sul' }
    : { de: { x, z: longe }, para: { x, z: perto }, lado: 'norte' };
}
