import { apagarPreferencia } from './armazenamento';

/**
 * TESTES DA VERSÃO: os momentos do TELEPORTE que o operador dispara (rajada, sopro do pulo,
 * virada da estação) e as chaves dos botões de teste que já saíram. Mudança nova entra
 * valendo, sem liga/desliga (regra do operador).
 */

/**
 * O que os botões e as opções aposentados guardavam no aparelho: ninguém mais
 * lê, e a abertura apaga. O save (as crateras) tem outra chave.
 */
export const CHAVES_APOSENTADAS: readonly string[] = [
  'galapago-semente-ultima',
  'galapago-teste-nitidez', 'galapago-teste-fxaa-alta', 'galapago-teste-lamina-minima', 'galapago-teste-cartao-ajustado',
  'galapago-teste-cartao-ajustado-copas', 'galapago-teste-cartao-ajustado-copas-ac7c', 'galapago-teste-ordem-opacos', 'galapago-teste-mediump',
  'galapago-teste-atributos-compactos', 'galapago-teste-copa-caida', 'galapago-teste-sub-bosque',
  'galapago-sombra-grade', 'galapago-sombra-guardada', 'galapago-teto-sombra', 'galapago-teste-destaque-maduro',
  'galapago-teste-contorno-linha-ag1b', 'galapago-teste-espuma-correnteza-rt7', 'galapago-teste-rastro-v-rt7',
  'galapago-teste-contraste-criatura-lc3', 'galapago-teste-agua-acertos-cb5', 'galapago-teste-poca-grama-rt7',
  'galapago-teste-montanha-m0', 'galapago-teste-paredoes-novos-pn1', 'galapago-teste-relevo-novo-rt8', 'galapago-teste-chao-pedras-ma3b',
  'galapago-teste-margem-no-chao-ds11', 'galapago-teste-margem-firme-b60',
  'galapago-teste-camera-proxima-cp1', 'galapago-teste-boia-reage-rt7',
  'galapago-teste-arvore-caida-r37', 'galapago-teste-folha-especie-r35', 'galapago-teste-folhas-chao-r32', 'galapago-teste-camera-frente-r24',
  'galapago-teste-furo-copas-r29', 'galapago-teste-contato-corrida-r31', 'galapago-teste-tremor-r31', 'galapago-teste-urze-ma3',
  'galapago-teste-som-ambiente-r30', 'galapago-teste-vento-visivel-r22', 'galapago-teste-mata-zonas-lc5',
  'galapago-teste-pocas-por-mudanca-do1', 'galapago-teste-reflexo-enxuto-do1', 'galapago-debug', 'galapago-debug-gpu', 'galapago-perf', 'galapago-calib',
  'galapago-sobrevivencia', 'galapago-vida-v1', 'galapago-dieta', 'galapago-relogio-teste',
  'galapago-hab-fogo', 'galapago-hab-cratera', 'galapago-hab-agua', 'galapago-hab-vento',
];

export function apagarChavesAposentadas(apagar: (chave: string) => void = apagarPreferencia): void {
  for (const c of CHAVES_APOSENTADAS) apagar(c);
}

/**
 * AC12: RAJADA FORTE AGORA solta uma banda de rajada forte atrás do animal,
 * no rumo do vento, que passa por ele em ~2 s (sem esperar o clima). A força
 * vai ao `Vento.criarFrente` e, como as outras bandas, sai × o fator do clima
 * no sistema do vento (no dia limpo ~1,2: acima do limiar do vento visível, 0,7–1,1).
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

/** INCÊNDIO NO MATO SECO: o meio do verão, de céu limpo, com o mato seco mais perto dela aceso. */
export const VERAO_SECO = { estacao: 1, diaDaEstacao: 14, hora: 14 } as const;

export function rotuloIncendio(aceso?: boolean): string {
  return aceso === undefined ? 'INCÊNDIO NO MATO SECO' : aceso ? 'INCÊNDIO: ACESO PERTO DELA' : 'INCÊNDIO: SEM MATO SECO AQUI (VÁ AO CAMPO)';
}

export function rotuloArvoreEmChamas(acesa: boolean): string {
  return acesa ? 'ÁRVORE EM CHAMAS: ACESA PERTO DELA' : 'ÁRVORE EM CHAMAS: NENHUMA AQUI (VÁ À MATA)';
}

/** FOGO EM CADA PLANTA: a altura da chama de cada combustível, um perto do outro. */
export function rotuloCadaPlanta(pegaram: readonly string[]): string {
  return `FOGO EM CADA PLANTA: ${pegaram.length ? `ACESO EM ${pegaram.join(', ').toUpperCase()}` : 'NADA PEGA AQUI (VÁ AO CAMPO)'}`;
}

/** QUEIMADA EM VOLTA: a cada toque, a idade seguinte da mesma queimada; `capim` é quanto dele já voltou (0..1). */
export const IDADES_DA_QUEIMADA = [
  { nome: 'FRESCA, COM BRASA', capim: 0 }, { nome: 'A CINZA SOME', capim: 0.34 }, { nome: 'OS BROTOS VOLTAM', capim: 0.56 }, { nome: 'QUASE VERDE', capim: 0.76 },
] as const;

export function rotuloQueimada(k: number, pegou: boolean): string {
  return pegou ? `QUEIMADA EM VOLTA: ${IDADES_DA_QUEIMADA[k].nome}` : 'QUEIMADA: SEM MATO AQUI (VÁ AO CAMPO)';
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
