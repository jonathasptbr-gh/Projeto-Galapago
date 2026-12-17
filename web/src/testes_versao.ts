import { gravarPreferencia, lerPreferencia } from './armazenamento';
import { NITIDEZ_PADRAO, nitidezDaUrl } from './nitidez';
import { OTIM } from './otim';
import { refazerFrutos } from './frutos_view';
import { FRUTOS_CHAO } from './sim/frutos';
import { ESTILO_CENARIO } from './cenario_vivo_view';
import { FLORES_VENTO, definirFloresNoVento } from './flores_vento_view';
import { CONTATO_TESTE } from './sim/contato';
import { CACADORES_TESTE } from './sim/cacadores';
import { ESTILO_RASTRO_AGUA, MODOS_RASTRO_AGUA, type ModoRastroAgua } from './agua_relevo_view';
import { ESTILO_CAIDAS, definirCartaoAjustadoCopas } from './flora_detalhada';
import { VENTO_PULO } from './sim/vento_visivel';
import { ATRIBUTOS_COMPACTOS } from './atributos_compactos';
import { ESTILO_MANCHA, SOMBRA_ARBUSTO, aplicarPresetMancha } from './mancha_contato_view';
import { PRESETS_MANCHA } from './sim/mapa/mancha_contato';
import {
  CHAVE_COR_CAMINHO, ESTILO_CAMINHO, corCaminhoInicial, proximaCorCaminho, rotuloCorCaminho,
} from './cor_caminho';

/**
 * TESTES DA VERSÃO (operador, 2026-12-16): todo teste que o operador faz numa
 * versão ganha um botão em ⚙ > MEDIÇÃO E TESTES, nunca só um parâmetro na URL.
 * Cada botão troca em tempo real o que o TESTE DE GPU já troca (chaves `OTIM`,
 * a força da nitidez, o corte do FXAA), grava a escolha como as outras
 * preferências e mostra o estado no rótulo. A URL continua valendo e vence a
 * preferência (como o `?tetoSombra=`). O teto da sombra (AC6b) fica no
 * subgrupo SOMBRA (TESTE), com os outros testes da sombra.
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
    // AC4: com a nitidez a ALTA em 720p fica sem FXAA; ligado, o corte volta a 2 (D-L9).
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
    botao: 'testeCartaoCopas', nome: 'CARTÃO AJUSTADO NAS COPAS', param: 'cartaoAjustadoCopas', chave: 'galapago-teste-cartao-ajustado-copas',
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
    // B33: o pontilhado do caminho por cima de tudo (grama, mato, folhas) ou na cena, como antes.
    botao: 'testeCaminhoPorCima', nome: 'CAMINHO POR CIMA', param: 'caminhoPorCima', chave: 'galapago-teste-caminho-por-cima',
    ler: () => OTIM.caminhoPorCima, escrever: (_a, on) => { OTIM.caminhoPorCima = on; },
  },
  {
    // B33: o contorno escuro fino do pontilhado e do marcador.
    botao: 'testeCaminhoContorno', nome: 'CONTORNO DO CAMINHO', param: 'caminhoContorno', chave: 'galapago-teste-caminho-contorno',
    ler: () => OTIM.caminhoContorno, escrever: (_a, on) => { OTIM.caminhoContorno = on; },
  },
  {
    // R4: o mip pintado do junco (de longe, menos hastes e mais grossas) × o de antes.
    botao: 'testeJuncoLonge', nome: 'JUNCO DE LONGE', param: 'juncoLonge', chave: 'galapago-teste-junco-longe',
    ler: () => OTIM.juncoLonge, escrever: (_a, on) => { OTIM.juncoLonge = on; },
    sim: 'NOVO', nao: 'ANTIGO',
  },
  {
    // B40: a faixa escura do junco na água (antes R5, a mancha sob o facho).
    botao: 'testeSombraJunco', nome: 'SOMBRA DO JUNCO', param: 'sombraJunco', chave: 'galapago-teste-sombra-junco',
    ler: () => OTIM.sombraJunco, escrever: (_a, on) => { OTIM.sombraJunco = on; },
  },
  {
    // R14: a lâmina da grama lê a sombra do sol perto da base (a sombra do arbusto aparece na grama) × no fragmento, como antes.
    botao: 'testeSombraArbusto', nome: 'SOMBRA DO ARBUSTO', param: 'sombraArbusto', chave: 'galapago-teste-sombra-arbusto',
    ler: () => SOMBRA_ARBUSTO.nova, escrever: (_a, on) => { SOMBRA_ARBUSTO.nova = on; },
    sim: 'NOVA', nao: 'ANTIGA',
  },
  {
    // AC12: linhas de vento, folhas, poeira e gotículas no sopro e nas rajadas fortes.
    botao: 'testeVentoVisivel', nome: 'VENTO VISÍVEL', param: 'ventoVisivel', chave: 'galapago-teste-vento-visivel',
    ler: () => OTIM.ventoVisivel, escrever: (_a, on) => { OTIM.ventoVisivel = on; },
  },
  {
    // R13b: a folha do sopro em redemoinho (laço que deriva) e as linhas em véu × o R13.
    botao: 'testeVentoPulo', nome: 'VENTO DO PULO', param: 'ventoPulo', chave: 'galapago-teste-vento-pulo',
    ler: () => VENTO_PULO.r13b, escrever: (_a, on) => { VENTO_PULO.r13b = on; },
    sim: 'R13b', nao: 'R13',
  },
  {
    // B42: o fruto no chão maior e acima da grama (e todos um pouco maiores) × o de antes.
    botao: 'testeFrutosChao', nome: 'FRUTOS NO CHÃO', param: 'frutosChao', chave: 'galapago-teste-frutos-chao',
    ler: () => FRUTOS_CHAO.visivel, escrever: (_a, on) => { FRUTOS_CHAO.visivel = on; refazerFrutos(); },
    sim: 'VISÍVEIS', nao: 'ANTIGO',
  },
  {
    // E3e: vagalumes, borboletas, libélulas, esquilos e manchas de flor (só visual), para comparar.
    botao: 'testeCenarioVivo', nome: 'CENÁRIO VIVO', param: 'cenarioVivo', chave: 'galapago-teste-cenario-vivo',
    ler: () => ESTILO_CENARIO.vivo, escrever: (_a, on) => { ESTILO_CENARIO.vivo = on; },
  },
  {
    // R10: o vagalume como disco suave de miolo claro e halo saturado × o quadrado de 5 px de antes.
    botao: 'testeVagalume', nome: 'VAGALUME', param: 'vagalumeNovo', chave: 'galapago-teste-vagalume-novo',
    ler: () => ESTILO_CENARIO.vagalumeNovo, escrever: (_a, on) => { ESTILO_CENARIO.vagalumeNovo = on; },
    sim: 'NOVO', nao: 'ANTIGO',
  },
  {
    // R10: a borboleta com cores vivas, brilho leve e 1,2× × a de antes.
    botao: 'testeBorboleta', nome: 'BORBOLETA', param: 'borboletaNova', chave: 'galapago-teste-borboleta-nova',
    ler: () => ESTILO_CENARIO.borboletaNova, escrever: (_a, on) => { ESTILO_CENARIO.borboletaNova = on; },
    sim: 'NOVA', nao: 'ANTIGA',
  },
  {
    // R10: a libélula azul viva, brilho leve e 1,15× × a de antes.
    botao: 'testeLibelula', nome: 'LIBÉLULA', param: 'libelulaNova', chave: 'galapago-teste-libelula-nova',
    ler: () => ESTILO_CENARIO.libelulaNova, escrever: (_a, on) => { ESTILO_CENARIO.libelulaNova = on; },
    sim: 'NOVA', nao: 'ANTIGA',
  },
  {
    // R10: as flores e a folhagem rasteira dentro da grama local × acima dela, como antes.
    botao: 'testeFloresNaGrama', nome: 'FLORES', param: 'floresNaGrama', chave: 'galapago-teste-flores-na-grama',
    ler: () => ESTILO_CENARIO.floresNaGrama, escrever: (_a, on) => { ESTILO_CENARIO.floresNaGrama = on; },
    sim: 'NA GRAMA', nao: 'ACIMA',
  },
  {
    // R11: as flores das manchas balançam com a brisa (como o capim da mesma altura) e com o sopro do bote (mola do B41) × paradas, como antes.
    botao: 'testeFloresVento', nome: 'FLORES NO VENTO', param: 'floresVento', chave: 'galapago-teste-flores-vento',
    ler: () => FLORES_VENTO.ligado, escrever: (_a, on) => { definirFloresNoVento(on); },
  },
  {
    // R7: o pulo automático no obstáculo e no degrau baixos (o mesmo PULO AUTO de CONTROLE E CÂMERA).
    botao: 'testePuloAuto', nome: 'PULO AUTOMÁTICO', param: 'puloAuto', chave: 'galapago-teste-pulo-auto',
    ler: () => CONTATO_TESTE.puloAuto, escrever: (_a, on) => { CONTATO_TESTE.puloAuto = on; },
  },
  {
    // R7: colisores finos (tronco, pedra, caído; contorno que não trava) × a célula inteira da árvore.
    botao: 'testeContato', nome: 'CONTATO', param: 'contato', chave: 'galapago-teste-contato',
    ler: () => CONTATO_TESTE.novo, escrever: (_a, on) => { CONTATO_TESTE.novo = on; },
    sim: 'NOVO', nao: 'ANTIGO',
  },
  {
    // E4b-1: os caçadores (lugar, motivo, zona vermelha) × o predador genérico do E4.
    botao: 'testeCacadores', nome: 'CAÇADORES', param: 'cacadores', chave: 'galapago-teste-cacadores',
    ler: () => CACADORES_TESTE.novos, escrever: (_a, on) => { CACADORES_TESTE.novos = on; },
    sim: 'NOVOS', nao: 'ANTIGO',
  },
  {
    // R6: as caídas em dois tipos (a recente com a copa deitada, as raízes novas) × o desenho de antes.
    botao: 'testeCaidas', nome: 'CAÍDAS', param: 'caidas', chave: 'galapago-teste-caidas',
    ler: () => ESTILO_CAIDAS.r6, escrever: (_a, on) => { ESTILO_CAIDAS.r6 = on; },
    sim: 'NOVAS', nao: 'ANTIGAS', recarrega: true,
  },
  {
    // AC9: atributos de vértice da flora e da grama compactos (f16, int8, uint8, uint16) × todos em Float32.
    botao: 'testeAtributosCompactos', nome: 'ATRIBUTOS COMPACTOS', param: 'atributosCompactos', chave: 'galapago-teste-atributos-compactos',
    ler: () => ATRIBUTOS_COMPACTOS.ligado, escrever: (_a, on) => { ATRIBUTOS_COMPACTOS.ligado = on; },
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
 * R13: SOPRO DO PULO AGORA solta o sopro do bote como se ela pulasse
 * `avanco` m para a frente (a linha do bote do lugar dela ao ponto à frente
 * do olhar), sem pular: as folhas sobem do chão rolando no rumo do pulo. Com
 * o SOPRO DO BOTE em DESLIGADO o botão usa 1×.
 */
export const SOPRO_PULO_TESTE = { avanco: 2.5 } as const;

export function rotuloSoproPulo(n: number): string {
  return n > 0 ? `SOPRO DO PULO AGORA (${n})` : 'SOPRO DO PULO AGORA';
}

export const CHAVE_NITIDEZ = 'galapago-teste-nitidez';

/**
 * B38: a força do SOPRO DO BOTE (a onda visível na grama, na flora e nas
 * copas; `sim/sopro`) para comparar: 1× (a de agora), 2× e DESLIGADO (como
 * antes: o bote só mexia o campo da CPU, nada na tela). O `main` lê
 * `ESTILO_SOPRO.fator` a cada bote.
 */
export const FATORES_SOPRO = [1, 2, 0] as const;
export const ESTILO_SOPRO = { fator: 1 as number };
export const CHAVE_SOPRO = 'galapago-teste-sopro-bote';

/** 1× → 2× → DESLIGADO → 1×; um valor fora da lista volta a 1×. */
export function proximoSopro(atual: number): number {
  const i = FATORES_SOPRO.findIndex((f) => Math.abs(f - atual) < 1e-6);
  return i < 0 ? 1 : FATORES_SOPRO[(i + 1) % FATORES_SOPRO.length];
}

export function rotuloSopro(f: number): string {
  return `SOPRO DO BOTE: ${f > 0 ? `${String(f).replace('.', ',')}×` : 'DESLIGADO'}`;
}

/** `?soproBote=` vence o guardado; senão 1×. Só valores da lista. */
export function soproInicial(busca: string, salvo: string | null): number {
  for (const v of [new URLSearchParams(busca).get('soproBote'), salvo]) {
    const n = v === null ? NaN : Number(v);
    if ((FATORES_SOPRO as readonly number[]).includes(n)) return n;
  }
  return 1;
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

/**
 * B40: a FAIXA DO JUNCO na água (`grama_view`, malha `sombra-junco`) para
 * comparar força × largura: A (a padrão), B (mais escura), C (mais larga).
 * B43 (operador, 2026-12-17): A = 0,6 · 0,9 u (era 0,6 · 1,2); B a mesma
 * largura, mais escura; C a padrão de antes, para comparar. O shader lê `ESTILO_FAIXA_JUNCO` a cada desenho; SOMBRA DO JUNCO liga e
 * desliga.
 */
export const FAIXAS_JUNCO = [
  { nome: 'A', forca: 0.6, largura: 0.9 },
  { nome: 'B', forca: 0.75, largura: 0.9 },
  { nome: 'C', forca: 0.6, largura: 1.2 },
] as const;
export const ESTILO_FAIXA_JUNCO = { nome: 'A' as string, forca: 0.6 as number, largura: 0.9 as number };
export const CHAVE_FAIXA_JUNCO = 'galapago-teste-faixa-junco';

/** A → B → C → A; um nome fora da lista volta à A. */
export function proximaFaixaJunco(atual: string): (typeof FAIXAS_JUNCO)[number] {
  const i = FAIXAS_JUNCO.findIndex((f) => f.nome === atual);
  return FAIXAS_JUNCO[i < 0 ? 0 : (i + 1) % FAIXAS_JUNCO.length];
}

const virgula = (v: number): string => String(v).replace('.', ',');

export function rotuloFaixaJunco(nome: string): string {
  const f = FAIXAS_JUNCO.find((x) => x.nome === nome) ?? FAIXAS_JUNCO[0];
  return `FAIXA DO JUNCO: ${f.nome} (${virgula(f.forca)} · ${virgula(f.largura)} u)`;
}

/** `?faixaJunco=A|B|C` vence o guardado; senão A. */
export function faixaJuncoInicial(busca: string, salvo: string | null): (typeof FAIXAS_JUNCO)[number] {
  for (const v of [new URLSearchParams(busca).get('faixaJunco'), salvo]) {
    const f = FAIXAS_JUNCO.find((x) => x.nome === v?.toUpperCase());
    if (f) return f;
  }
  return FAIXAS_JUNCO[0];
}

function aplicarFaixaJunco(f: (typeof FAIXAS_JUNCO)[number]): void {
  ESTILO_FAIXA_JUNCO.nome = f.nome;
  ESTILO_FAIXA_JUNCO.forca = f.forca;
  ESTILO_FAIXA_JUNCO.largura = f.largura;
}

/**
 * R14: a MANCHA DE CONTATO das plantas baixas (`mancha_contato_view`): A (a
 * padrão, 0,6 · 0,9 raio, como o junco), B mais escura, C mais larga, OFF sem
 * mancha. O shader lê `ESTILO_MANCHA` a cada desenho.
 */
export const CHAVE_MANCHA = 'galapago-teste-mancha-contato';

/** A → B → C → OFF → A; um nome fora da lista volta à A. */
export function proximaMancha(atual: string): string {
  const i = PRESETS_MANCHA.findIndex((p) => p.nome === atual);
  return PRESETS_MANCHA[i < 0 ? 0 : (i + 1) % PRESETS_MANCHA.length].nome;
}

export function rotuloMancha(nome: string): string {
  const p = PRESETS_MANCHA.find((x) => x.nome === nome) ?? PRESETS_MANCHA[0];
  return p.forca > 0 ? `MANCHA DE CONTATO: ${p.nome} (${virgula(p.forca)} · ${virgula(p.alcance)} RAIO)` : 'MANCHA DE CONTATO: OFF';
}

/** `?manchaContato=A|B|C|OFF` vence o guardado; senão A. */
export function manchaInicial(busca: string, salvo: string | null): string {
  for (const v of [new URLSearchParams(busca).get('manchaContato'), salvo]) {
    const p = PRESETS_MANCHA.find((x) => x.nome === v?.toUpperCase());
    if (p) return p.nome;
  }
  return PRESETS_MANCHA[0].nome;
}

/**
 * R8: INTENSIDADE DO RASTRO (o ganho do V, da espuma da frente e dos anéis do
 * RASTRO NA ÁGUA: NOVO): SUAVE → MÉDIO (padrão) → FORTE. O shader lê
 * `ESTILO_RASTRO_AGUA.ganho` por uniform a cada quadro.
 */
export const INTENSIDADES_RASTRO = [
  { nome: 'SUAVE', ganho: 0.6 },
  { nome: 'MÉDIO', ganho: 1 },
  { nome: 'FORTE', ganho: 1.5 },
] as const;
export const CHAVE_INTENSIDADE_RASTRO = 'galapago-teste-intensidade-rastro';

export function proximaIntensidadeRastro(ganho: number): number {
  const i = INTENSIDADES_RASTRO.findIndex((x) => Math.abs(x.ganho - ganho) < 1e-6);
  return INTENSIDADES_RASTRO[i < 0 ? 1 : (i + 1) % INTENSIDADES_RASTRO.length].ganho;
}

export function rotuloIntensidadeRastro(ganho: number): string {
  const x = INTENSIDADES_RASTRO.find((i) => Math.abs(i.ganho - ganho) < 1e-6) ?? INTENSIDADES_RASTRO[1];
  return `INTENSIDADE DO RASTRO: ${x.nome}`;
}

/** `?intensidadeRastro=suave|medio|forte` vence o guardado; senão MÉDIO. */
export function intensidadeRastroInicial(busca: string, salvo: string | null): number {
  const sem = (s: string): string => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase();
  for (const v of [new URLSearchParams(busca).get('intensidadeRastro'), salvo]) {
    if (v === null) continue;
    const x = INTENSIDADES_RASTRO.find((i) => sem(i.nome) === sem(v) || String(i.ganho) === v);
    if (x) return x.ganho;
  }
  return 1;
}

/**
 * B45: RASTRO NA ÁGUA em três degraus: B45 (padrão) → R8 (0.1.107) → ANTIGO
 * (antes do R8). `?rastroAgua=b45|r8|antigo` (os antigos `1`/`0` valem R8 e
 * ANTIGO) vence o guardado. Chave nova: o NOVO/ANTIGO guardado do R8 não vale.
 */
export const CHAVE_MODO_RASTRO = 'galapago-teste-rastro-agua-modo';

export function proximoModoRastro(m: ModoRastroAgua): ModoRastroAgua {
  const i = MODOS_RASTRO_AGUA.indexOf(m);
  return MODOS_RASTRO_AGUA[(i < 0 ? 0 : i + 1) % MODOS_RASTRO_AGUA.length];
}

export function rotuloModoRastro(m: ModoRastroAgua): string {
  return `RASTRO NA ÁGUA: ${m === 'b45' ? 'B45' : m === 'r8' ? 'R8' : 'ANTIGO'}`;
}

export function modoRastroInicial(busca: string, salvo: string | null): ModoRastroAgua {
  for (const v of [new URLSearchParams(busca).get('rastroAgua'), salvo]) {
    if (v === null) continue;
    const x = v.trim().toLowerCase();
    if ((MODOS_RASTRO_AGUA as readonly string[]).includes(x)) return x as ModoRastroAgua;
    if (x === '1' || x === 'novo') return 'r8';
    if (x === '0') return 'antigo';
  }
  return 'b45';
}

/** B45: rótulos dos botões de nado e do tronco depois do clique (null = nada na janela). */
export function rotuloNado(rio: boolean, v?: number | null): string {
  const nome = rio ? 'LOBO NADANDO NO RIO' : 'LOBO NADANDO NA ÁGUA PARADA';
  if (v === undefined) return nome;
  if (v === null) return `${nome}: NADA AQUI`;
  return rio ? `${nome} · ${virgula(Math.round(v * 10) / 10)} U/S` : nome;
}

export function rotuloTroncoAgua(v?: number | null): string {
  if (v === undefined) return 'LOBO NO TRONCO NA ÁGUA';
  if (v === null) return 'LOBO NO TRONCO NA ÁGUA: NADA AQUI';
  return `LOBO NO TRONCO NA ÁGUA · ${virgula(Math.round(v * 10) / 10)} U/S`;
}

/** R8: rótulo do LOBO NO RIO COM PEDRA depois do clique (null = nada na janela). */
export function rotuloRioPedra(v?: number | null, pedra = true): string {
  if (v === undefined) return 'LOBO NO RIO COM PEDRA';
  if (v === null) return 'LOBO NO RIO COM PEDRA: NADA AQUI';
  return `LOBO NO RIO COM PEDRA: ${pedra ? 'PEDRA' : 'TRONCO'} · ${virgula(Math.round(v * 10) / 10)} U/S`;
}

export function rotuloLigaDesliga(t: TesteLigaDesliga, on: boolean): string {
  return `${t.nome}: ${on ? (t.sim ?? 'ON') : (t.nao ?? 'OFF')}`;
}

/** Estado inicial: URL, senão guardado, senão o padrão de agora (o do código). */
export function aplicarTestesIniciais(alvo: AlvoTestes, busca: string, ler = lerPreferencia): void {
  alvo.nitidez = nitidezInicial(busca, ler(CHAVE_NITIDEZ));
  ESTILO_CAMINHO.cor = corCaminhoInicial(busca, ler(CHAVE_COR_CAMINHO));
  ESTILO_SOPRO.fator = soproInicial(busca, ler(CHAVE_SOPRO));
  aplicarFaixaJunco(faixaJuncoInicial(busca, ler(CHAVE_FAIXA_JUNCO)));
  aplicarPresetMancha(manchaInicial(busca, ler(CHAVE_MANCHA)));
  ESTILO_RASTRO_AGUA.ganho = intensidadeRastroInicial(busca, ler(CHAVE_INTENSIDADE_RASTRO));
  ESTILO_RASTRO_AGUA.modo = modoRastroInicial(busca, ler(CHAVE_MODO_RASTRO));
  for (const t of TESTES_LIGA_DESLIGA) t.escrever(alvo, ligadoInicial(busca, t.param, ler(t.chave), t.ler(alvo)));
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
  // COR DO CAMINHO: A → B → C → ANTIGA (o `PathView` lê a cada quadro).
  const cor = document.getElementById('testeCorCaminho');
  const pintarCor = (): void => {
    if (cor) cor.textContent = rotuloCorCaminho(ESTILO_CAMINHO.cor);
  };
  cor?.addEventListener('click', () => {
    ESTILO_CAMINHO.cor = proximaCorCaminho(ESTILO_CAMINHO.cor);
    gravarPreferencia(CHAVE_COR_CAMINHO, ESTILO_CAMINHO.cor);
    pintarCor();
  });
  pintarCor();
  // B38: SOPRO DO BOTE: 1× → 2× → DESLIGADO (o `main` lê a cada bote).
  const sopro = document.getElementById('testeSoproBote');
  const pintarSopro = (): void => {
    if (!sopro) return;
    sopro.textContent = rotuloSopro(ESTILO_SOPRO.fator);
    sopro.classList.toggle('on', ESTILO_SOPRO.fator > 0);
  };
  sopro?.addEventListener('click', () => {
    ESTILO_SOPRO.fator = proximoSopro(ESTILO_SOPRO.fator);
    gravarPreferencia(CHAVE_SOPRO, String(ESTILO_SOPRO.fator));
    pintarSopro();
  });
  pintarSopro();
  // B40: FAIXA DO JUNCO: A → B → C (o shader da faixa lê a cada desenho).
  const faixa = document.getElementById('testeFaixaJunco');
  const pintarFaixa = (): void => {
    if (faixa) faixa.textContent = rotuloFaixaJunco(ESTILO_FAIXA_JUNCO.nome);
  };
  faixa?.addEventListener('click', () => {
    aplicarFaixaJunco(proximaFaixaJunco(ESTILO_FAIXA_JUNCO.nome));
    gravarPreferencia(CHAVE_FAIXA_JUNCO, ESTILO_FAIXA_JUNCO.nome);
    pintarFaixa();
  });
  pintarFaixa();
  // R14: MANCHA DE CONTATO: A → B → C → OFF (o shader da mancha lê a cada desenho).
  const mancha = document.getElementById('testeManchaContato');
  const pintarMancha = (): void => {
    if (!mancha) return;
    mancha.textContent = rotuloMancha(ESTILO_MANCHA.nome);
    mancha.classList.toggle('on', ESTILO_MANCHA.forca > 0);
  };
  mancha?.addEventListener('click', () => {
    aplicarPresetMancha(proximaMancha(ESTILO_MANCHA.nome));
    gravarPreferencia(CHAVE_MANCHA, ESTILO_MANCHA.nome);
    pintarMancha();
  });
  pintarMancha();
  // R8: INTENSIDADE DO RASTRO: SUAVE → MÉDIO → FORTE (uniform a cada quadro).
  const intens = document.getElementById('testeIntensidadeRastro');
  const pintarIntens = (): void => {
    if (intens) intens.textContent = rotuloIntensidadeRastro(ESTILO_RASTRO_AGUA.ganho);
  };
  intens?.addEventListener('click', () => {
    ESTILO_RASTRO_AGUA.ganho = proximaIntensidadeRastro(ESTILO_RASTRO_AGUA.ganho);
    gravarPreferencia(CHAVE_INTENSIDADE_RASTRO, String(ESTILO_RASTRO_AGUA.ganho));
    pintarIntens();
  });
  pintarIntens();
  // B45: RASTRO NA ÁGUA: B45 → R8 → ANTIGO (uniform a cada quadro).
  const modoR = document.getElementById('testeRastroAgua');
  const pintarModoR = (): void => {
    if (!modoR) return;
    modoR.textContent = rotuloModoRastro(ESTILO_RASTRO_AGUA.modo);
    modoR.classList.toggle('on', ESTILO_RASTRO_AGUA.modo === 'b45');
  };
  modoR?.addEventListener('click', () => {
    ESTILO_RASTRO_AGUA.modo = proximoModoRastro(ESTILO_RASTRO_AGUA.modo);
    gravarPreferencia(CHAVE_MODO_RASTRO, ESTILO_RASTRO_AGUA.modo);
    pintarModoR();
  });
  pintarModoR();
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
