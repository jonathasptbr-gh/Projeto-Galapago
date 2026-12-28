/**
 * GRAMA DE UM CHUNK (2026-12-03, etapa 2 da revisão do carregamento).
 *
 * A grama era semeada para a janela 80×80 inteira a cada troca — 25 chunks
 * refeitos para andar 16 células. Agora cada chunk tem o seu lote, calculado
 * uma vez e guardado pela cena enquanto ele estiver por perto.
 *
 * Os campos da grama (borda, orla, água, altura) leem a vizinhança: a orla de
 * um gramado depende de onde a areia está até ~3 células adiante. Então o
 * chunk é calculado com `MARGEM_GRAMA_CHUNK` células de cada lado, vindas dos
 * chunks vizinhos (puros), e só as instâncias que caem DENTRO do chunk ficam.
 * Com o sorteio por célula de mundo (etapa 1), as posições são as mesmas que a
 * janela daria nessas células, venha o chunk de que janela vier; só o espelho
 * dos cartões (par ou ímpar no lote) depende de quais chunks saem juntos.
 *
 * Puro: sem `three`, DOM ou `Math.random`; roda no Worker.
 */

import superficieJson from '../../../../dados/superficie.json';
import {
  gramaNaBorda,
  instanciarGramaAosPoucos,
  prepararCamposGramaAosPoucos,
  type LoteGrama,
} from '../grama_lote';
import {
  CAMADAS_EXTENSAO,
  EXTENSAO_POR_BALDE,
  extensaoDaBeira,
  extensaoDaCamada,
  pontosCartao,
  pontosCerdas,
  pontosFlor,
} from '../grama_caixas';
import { estilizarLoteAosPoucos, FIOS_POR_PASSO, PASSO_ESTILO, type ParamsEstiloGrama } from '../grama_estilo';
import { deUmaVez, type AosPoucos } from '../aos_poucos';
import { lerGrama } from '../vegetacao';
import { ALTURA_NIVEL } from '../natureza';
import type { CampoNiveis } from '../niveis';
import { alturaChaoGrampeada, campoDoJogo } from './altura_jogo';
import { TAMANHO_CHUNK } from './campo';
import { aguaComBordaEm, aguaPodeTocarArea, alturaProcedural, margemVivaDoRelevo } from './relevo';
import { moitasDaMataDoRelevo } from './moitas_mata';
import { CARTAO_ARBUSTO, CARTAO_ARBUSTO_FLOR, cartoesDaBeira, MOLHO_RAIO, type CartaoBeira, type PlantaBeira } from './beira_plantas';
import { chaoDoChunk } from './relevo_chunk';
import { CRESCE_MAX, campoGramaAlta, tomDosMontes } from './grama_alta';
import { coberturaDaMontanha, coberturaVazia, porteDaGrama, tomDoAlto } from './cobertura_montanha';
import { MONTANHA, encostaSemPlanta, pesoDaMontanha } from './montanha';
import { clareirasPerto } from './clareiras';
import { RELEVO_NOVO } from './relevo_opcao';
import { SOB_A_COPA, sobUrzeDaSerra } from '../urze';
import { MATA_ZONAS, florNaMata, gramaNaTrilha, porteNaMata, tomNaMata, tomboNaTrilha, trilhaLimpa } from './mata_zonas';
import { celulasComCapimDaSerra, gramaNaSerra, serraPorCima, serraVazia } from './serra';
import { douradoDaSerra, porteDaSerra } from './zonas_serra';
import type { MapaGerado } from './janela';
import { arbustosDoChunk } from './mancha_contato';
import { FAIXA_JUNCO, faixaDoJuncoNoChunk, pesDeJuncoNaArea, plantasDosPes } from './abrigo_junco';
import { fendaDaLaje, LARGURA_BANCO, rochaDaLaje } from './hidrografia';
import { ruidoValor, smoothstep } from './ruido';
import { AVANCO_MAX, ONDA_AMP, beiraAnda, inclinacaoEm, microRelevoEm, receitaDaBeira } from '../beira_viva';
import { gramaDasRecentes } from '../arvore_deitada';
import { recentesDaRegiao } from '../flora_plano';
import { adiantarChunk, gerarRegiao, type MemoChunks } from './regiao';
import { ALCANCE_FOLHAS, buffersDasFolhas, folhasDoChunkAosPoucos } from './folhas_chao';
import { arvoresNaAreaAosPoucos, type VegetacaoMapa } from './vegetacao';
import { buffersDasPedras, lajesDoChunk, pedrasDoChunkAosPoucos } from './chao_pedras';
import { naLajeDaMontanha, sobreALaje, type Laje } from './lajes_montanha';
import { fundoDeCratera, removerArvoresDasCrateras, seloTocaArea, type CampoEditavel, type EdicaoRelevo } from './edicao_relevo';

/** Células de vizinhança dos campos da grama (os campos alcançam ~3). */
export const MARGEM_GRAMA_CHUNK = 4;

/**
 * L2.1 (2026-12-15, corrigido): a grama de cada chunk é desenhada em TRECHOS,
 * cada um uma malha com a sua caixa (a câmera ortográfica vê uma faixa
 * estreita; a caixa do chunk inteiro aceitava instâncias que não tocam a tela).
 *
 * O trecho é um pedaço CONTÍGUO da ordem de antes (a do lote: balde de 16 u da
 * região, depois a ordem do semeio, linha a linha). Desenhados em sequência e
 * com a esfera do chunk (a mesma ordem dos opacos de antes), as instâncias
 * chegam à GPU na MESMA ordem — os empates de profundidade (cerda e beira em
 * `DoubleSide` cruzadas) dão o mesmo pixel. A 1ª versão (2×2 sub-baldes de
 * 8 u, reordenados) trocava essa ordem: 13-17 px de até 7 níveis.
 *
 * Trecho `t = peca * 2 + faixa`: `peca` (0..3) é o pedaço do chunk em cada
 * balde do lote (a região começa `MARGEM_GRAMA_CHUNK` antes do chunk, então
 * cada chunk cai em até 2×2 baldes); `faixa` (0..1) corta a peça na linha
 * `FAIXA_TRECHO_GRAMA` do chunk — a 1ª instância que passa dela (z local) abre
 * a faixa 1 e o resto da peça fica nela (monótono: continua contíguo).
 */
export const FAIXA_TRECHO_GRAMA = 8;
/** Trechos por chunk (4 peças × 2 faixas; os vazios não viram malha). */
export const TRECHOS_GRAMA = 8;

/**
 * Margem viva (A8b): onde a grama começa a encolher e onde fica inteira, em
 * unidades de distância REAL à linha d'água (o contorno analítico de
 * `aguaComBordaEm`). O ruído largo desencontra a faixa (lama em manchas).
 */
const GRAMA_BEIRA: readonly [number, number] = [0.3, 1.8];
const S_GRAMA_BEIRA = 71023;
/**
 * Gramado até a água (R1): a grama fica inteira até `GRAMADO_BEIRA` u da
 * linha d'água e encolhe pouco até ela. Desde o chão da beira (2026-12-13)
 * nenhum fio entra na água: num fio d'água de ~1,2 u os fios até 0,45 u
 * dentro cobriam ~3/4 do canal (lia como tufos plantados no rio).
 */
const GRAMADO_BEIRA = 0.4;
/**
 * Chão da beira: abaixo desta distância interpolada à água vale a distância
 * EXATA (`aguaComBordaEm`) — a amostra de 1 u achata o fio d'água estreito e
 * dava distância positiva (terra) dentro dele. E a grama só nasce a partir
 * de `BEIRA_SECA` u da linha d'água.
 */
const PERTO_EXATO = 0.8;
const BEIRA_SECA = 0.03;
/** Passo (u) da grade fina e preguiçosa da distância exata rente à água. */
const PASSO_FINO = 0.5;
/**
 * N1 (revisão de naturalidade): a beira comum é vegetada até a água. A grama
 * fica inteira acima de `GRAMA_ALTA` u sobre a água e encurta até
 * `GRAMA_RENTE` do tamanho na linha d'água (a faixa em que o nível oscila);
 * só onde há lama com causa ela recua pela distância, como antes.
 */
const GRAMA_ALTA = 0.14;
const GRAMA_RENTE = 0.55;

/**
 * CB2 (operador, 2026-12-13: "a grama fica gradualmente maior conforme se
 * aproxima do rio"; o tapete baixo da CB leu como grama rasa): a altura da
 * grama cresce de ×1 a `CRESCE_LONGE` u da linha d'água até ×`CRESCE_MAX` a
 * `CRESCE_PERTO` u dela (rente à água a orla da N1 ainda a encurta um pouco).
 */
export const CRESCE_PERTO = 0.5;
export const CRESCE_LONGE = 3.2;
/**
 * CB3 (operador, 2026-12-14; refina a descida da CB2): a mancha de lama SEM
 * causa hídrica (`MargemViva.causaHidrica` < `BEBEDOURO_CAUSA` no trecho
 * do meio dela) é um bebedouro — onde os animais descem para beber — e ganha um
 * trilho de grama baixa e gasta (×`TRILHO_ALTURA`, fios ralos) da lama até
 * `TRILHO_ALCANCE` u da água, já no campo, no lugar da grama alta da margem.
 * A lama com causa (curva, água lenta, cascalho, várzea, banhado) não tem.
 */
const TRILHO_ALTURA = 0.42;
const TRILHO_ALCANCE = 4.6;
const BEBEDOURO_CAUSA = 0.5;
/** CB3: meia extensão (u) do trecho da beira, em volta do meio da mancha, que tem de estar sem causa. */
const BEBEDOURO_TRECHO = 2;
const S_TRILHO = 71089;
/** Lama com causa na beira (`margemVivaDoRelevo.lama`) que conta como mancha. */
const DESCIDA_LAMA = 0.45;
/** Até onde (u, de cada lado) procura o fim da mancha ao longo da beira. */
const DESCIDA_VARRE = 6;
/** Largura (u, da linha d'água) da praia pintada no banco de cascalho (a conta de `terreno_relevo_view`). */
export const larguraDaPraia = (cascalho: number): number => 0.55 + LARGURA_BANCO * cascalho;

/** Meia largura (u) do trilho inteiro e a borda em que ele some (~1,2–1,8 u de largura). */
const DESCIDA_MEIA = 0.4;
const DESCIDA_BORDA = 0.5;

/**
 * B22 (lote L11): no banco de cascalho a grama começa onde a praia pintada
 * acaba, sem faixa de chão nu entre as duas. A praia (`terreno_relevo_view`)
 * some de 0,7 a 1× a largura dela (0,55 + `LARGURA_BANCO` × cascalho) mais
 * 0,25 u; `meioDaPraia` é o meio dessa borda. A orla da grama sobe de
 * `BANCO_GRAMA_ANTES` u antes dele até cheia `BANCO_GRAMA_FAIXA` u depois,
 * e já passa do limiar (`GRAMA_SOME`) no meio, com o ruído da borda. Antes
 * ela começava 0,3 u além do fim do banco e só passava do limiar a ~2,5 u da
 * água: sobrava ~0,6 u de chão liso (o verde do campo sem grama).
 */
export function meioDaPraia(cascalho: number): number {
  const largura = larguraDaPraia(cascalho);
  return (largura * 0.7 + largura + 0.25) / 2;
}
const BANCO_GRAMA_ANTES = 0.55;
const BANCO_GRAMA_FAIXA = 0.8;
const BANCO_GRAMA_RUIDO = 0.3;
/**
 * B22: na entrada do cascalho para o campo, a grama baixa do trilho do
 * bebedouro (CB3): rente ao fim do banco ×`TRILHO_ALTURA` (no lugar da
 * grama alta da margem) e crescendo até ×1 a `ENTRADA_ALCANCE` u dele, um
 * pouco rala (metade do gasto do trilho). Só onde o banco é largo
 * (cascalho de `ENTRADA_CASCALHO`): na ponta do banco a beira comum volta.
 */
const ENTRADA_ALCANCE = 2.6;
const ENTRADA_CASCALHO: readonly [number, number] = [0.3, 0.7];
const ENTRADA_GASTO = 0.5;
/**
 * B26 (lote L11): na rocha da laje (`rochaDaLaje`) a grama não nasce, só
 * nas fendas (`fendaDaLaje`): ali a orla fica em `FENDA_GRAMA` (rala, perto
 * do limiar) e a altura em ×`FENDA_ALTURA` — musgo e capim baixo, não a
 * grama alta da margem.
 */
const FENDA_GRAMA = 0.62;
/** Até onde (u da água) a grade de 1 u lê a receita da margem. */
const AMOSTRA_RECEITA = 5;
const FENDA_ALTURA = 0.5;

/** Receita mínima do gramado para a célula d'água rasa receber grama. */
const GRAMADO_CELULA = 0.35;

/** A rampa suave 0..1, aparada fora da faixa. */
const suave = (t: number): number => smoothstep(0, 1, t);

/** A grama pela água na área: tamanho e quanto o fio deita (R1). */
export interface MargemDaGrama {
  /** Fator 0..1 da grama (0 na água, 1 longe dela). */
  perto: (x: number, z: number) => number;
  /** 0..1: quanto o fio deita — no gramado, rente à linha d'água (só em terra). */
  deitar: (x: number, z: number) => number;
  /**
   * CB2: fator da ALTURA da grama (1 longe da água, até `CRESCE_MAX` perto
   * dela; `TRILHO_ALTURA` no trilho do bebedouro).
   */
  crescer: (x: number, z: number) => number;
  /** CB3: 0..1, o trilho de grama gasta do bebedouro (1 no miolo dele). */
  trilho: (x: number, z: number) => number;
  /**
   * 0..1, quanto a grama é gasta (fios ralos, sem flor): o trilho do
   * bebedouro e, pela metade, a entrada do banco de cascalho (B22).
   */
  gastar: (x: number, z: number) => number;
}

/**
 * A grama pela distância à água na área (`undefined` sem água perto): o
 * contorno e a receita do gramado (R1) são amostrados numa grade de 1 u e
 * interpolados.
 */
export function margemDaGramaNaArea(
  x0: number,
  z0: number,
  largura: number,
  altura: number,
  semente: number,
): MargemDaGrama | undefined {
  return deUmaVez(margemDaGramaAosPoucos(x0, z0, largura, altura, semente));
}

function* margemDaGramaAosPoucos(x0: number, z0: number, largura: number, altura: number, semente: number): AosPoucos<MargemDaGrama | undefined> {
  const grade = gradeDaMargem(x0, z0, largura, altura, semente);
  if (!grade) return undefined;
  yield* grade.lerTudo();
  return grade.temBeira() ? grade.margem : undefined;
}

/** O fator de crescer da grama numa área, lido do mundo ponto a ponto. */
export interface CrescerDaGrama {
  /** O mesmo número da grama desenhada: `MargemDaGrama.crescer` perto da água e a grama alta (R27) longe dela; 1 no resto. */
  crescer: (x: number, z: number) => number;
  /** SM2: `MargemDaGrama.perto`, 1 sem água na área. */
  perto: (x: number, z: number) => number;
  /** Quantos pontos da grade já foram lidos do mundo — medição. */
  lidos: () => number;
}

/**
 * O `crescer` de `margemDaGramaNaArea` para quem pede poucos pontos (a
 * microfauna e o cenário vivo): a mesma área, a mesma grade de 1 u e os mesmos
 * números, mas cada ponto da grade só é lido quando uma consulta o usa — ~50 µs
 * por ponto, 1089 numa área de 32 u.
 */
export function crescerDaGramaNaArea(
  x0: number,
  z0: number,
  largura: number,
  altura: number,
  semente: number,
): CrescerDaGrama {
  const grade = gradeDaMargem(x0, z0, largura, altura, semente);
  const alta = campoGramaAlta(semente), altura1 = alturaDaGrama(alta, semente);
  if (!grade) return { crescer: (x, z) => altura1(1, x, z), perto: () => 1, lidos: () => 0 };
  return {
    crescer: (x, z) => {
      // Longe da beira só a grama alta (R27) muda o fator, com ou sem água na área.
      if (grade.distancia(x, z) >= TRILHO_ALCANCE + 0.8) return altura1(1, x, z);
      grade.alocar();
      const k = grade.margem.crescer(x, z);
      // A busca da beira (`temBeira`) pode varrer a área: só quando a resposta depende dela.
      return altura1(k === 1 || !grade.temBeira() ? 1 : k, x, z);
    },
    perto: (x, z) => {
      if (grade.distancia(x, z) >= TRILHO_ALCANCE + 0.8) return 1;
      grade.alocar();
      const k = grade.margem.perto(x, z);
      return k === 1 || !grade.temBeira() ? 1 : k;
    },
    lidos: grade.lidos,
  };
}

/** R27: o fator da margem com o da grama alta: onde a margem encurta a grama (orla, trilho do bebedouro), vale o dela. */
function comGramaAlta(margem: number, alta: (x: number, z: number) => number, x: number, z: number): number {
  return margem < 1 ? margem : Math.max(margem, alta(x, z));
}

/** Abaixo deste fator não há grama (margem aberta): quem lê a altura da grama conta com isso, e o capim do alto não passa dele. */
const GRAMA_MIN = 0.45;

/** R27 e MA3: quantas vezes a grama cresce no ponto, dado o fator da margem: com as manchas altas, e na montanha mais curta morro acima. */
function alturaDaGrama(alta: (x: number, z: number) => number, semente: number): (margem: number, x: number, z: number) => number {
  if (MATA_ZONAS.ligada) return (margem, x, z) => {
    const k = comGramaAlta(margem, alta, x, z);
    if (k <= GRAMA_MIN) return k;
    // O capim alto da beira e o dos montes têm o porte deles também na mata.
    const daMata = 1 + (porteNaMata(x, z, semente) - 1) * (1 - smoothstep(1, 1.3, k));
    return Math.max(GRAMA_MIN, k * porteDaGrama(x, z, semente) * porteDaSerra(x, z, semente) * daMata);
  };
  return (margem, x, z) => {
    const k = comGramaAlta(margem, alta, x, z);
    return k <= GRAMA_MIN ? k : Math.max(GRAMA_MIN, k * porteDaGrama(x, z, semente) * porteDaSerra(x, z, semente));
  };
}

/** Cobertura de grama em que os fios começam a sumir e em que o tapete é cheio, e quanto o ruído miúdo (u) a parte em tufos soltos. */
const COBERTURA_CHEIA: readonly [number, number] = [0.12, 0.8];
const TUFO_SOLTO = 0.75;
const TUFO_LADO = 1.3;
const S_TUFO_SOLTO = 71123;

/**
 * MA3: o fator 0..1 da grama pela cobertura da montanha e da serra,
 * lida numa grade de 0,5 u só onde se pergunta (`undefined` fora delas): a orla
 * encolhe os fios e o limiar da beira (`GRAMA_SOME`) os corta, sem degrau de
 * célula. No pé da urze da serra não nasce fio.
 */
function gramaPelaCobertura(r: MapaGerado, semente: number, chao: (x: number, z: number) => number): ((x: number, z: number) => number) | undefined {
  const [x0, z0] = r.origem;
  const monte = MONTANHA.ligada && [0, 1].some((a) => [0, 1].some((b) => pesoDaMontanha(x0 + a * r.largura, z0 + b * r.altura, semente) > 0));
  const serra = r.celulas.some((l) => l.includes('^')) ? serraVazia() : null;
  if (!monte && !serra) return undefined;
  const nx = r.largura * 2 + 3, nz = r.altura * 2 + 3, lido = new Float32Array(nx * nz).fill(NaN);
  const c = coberturaVazia(), urze = serra && sobUrzeDaSerra(semente);
  const em = (i: number, k: number): number => {
    const q = k * nx + i;
    if (Number.isNaN(lido[q])) {
      const x = x0 - 0.5 + i / 2, z = z0 - 0.5 + k / 2;
      let v = 1;
      if (monte) {
        coberturaDaMontanha(x, z, semente, chao, c);
        // Os tufos soltos ficam na orla: nem no meio do gramado nem onde já não há grama nenhuma.
        const solto = TUFO_SOLTO * (ruidoValor(x / TUFO_LADO, z / TUFO_LADO, S_TUFO_SOLTO + semente) - 0.5) * smoothstep(0.02, 0.2, c.grama);
        v = 1 - c.peso * (1 - smoothstep(COBERTURA_CHEIA[0], COBERTURA_CHEIA[1], c.grama + solto));
      }
      if (serra) {
        v *= gramaNaSerra(x, z, semente, chao, serra);
        if (v > 0 && serra.peso > 0.5 && urze!(x, z)) v = 0;
      }
      lido[q] = v;
    }
    return lido[q];
  };
  return (x, z) => {
    const u = Math.min(nx - 2, Math.max(0, (x - x0 + 0.5) * 2)), v = Math.min(nz - 2, Math.max(0, (z - z0 + 0.5) * 2));
    const i = Math.floor(u), k = Math.floor(v), fx = u - i, fz = v - k;
    return (em(i, k) * (1 - fx) + em(i + 1, k) * fx) * (1 - fz) + (em(i, k + 1) * (1 - fx) + em(i + 1, k + 1) * fx) * fz;
  };
}

/** Um campo da grade da margem ainda não criado (`alocar`). */
const SEM_CAMPO = new Float32Array(0);

/** O quanto um ponto da grade da margem já foi lido: a distância à água, a receita da margem, e a altura e a onda. */
const LIDO_DISTANCIA = 1, LIDO_RECEITA = 2, LIDO_TUDO = 3;

/** A grade de 1 u da margem na área e as contas sobre ela (`undefined` sem água que toque a área). */
function gradeDaMargem(x0: number, z0: number, largura: number, altura: number, semente: number): {
  /** Cria os campos da receita e a grade fina; obrigatório antes de usar `margem` (`distancia` e `temBeira` não os usam). */
  alocar: () => void;
  /** Lê a grade inteira, no nível de `perto` (sem isto, cada conta lê os pontos que usa). */
  lerTudo: () => AosPoucos<void>;
  lidos: () => number;
  /** Algum ponto da grade está perto da beira? Sem nenhum, a grama da área é a de longe da água. */
  temBeira: () => boolean;
  /** A distância à água (u) interpolada. */
  distancia: (x: number, z: number) => number;
  margem: MargemDaGrama;
} | undefined {
  if (!aguaPodeTocarArea(x0, z0, largura, altura, semente)) return undefined;
  const nx = Math.ceil(largura) + 1;
  const nz = Math.ceil(altura) + 1;
  const dist = new Float32Array(nx * nz);
  // Os campos da receita nascem em `alocar`: a área consultada só longe da água guarda só a distância.
  let gram = SEM_CAMPO;
  let casc = SEM_CAMPO;
  // N1: altura do chão acima da água mais perto e lama com causa.
  let alto = SEM_CAMPO;
  let lama = SEM_CAMPO;
  let causa = SEM_CAMPO;
  let laje = SEM_CAMPO;
  // R7: a receita da beira viva (subida da crista = `ONDA_AMP` × fator,
  // inclinação, amplitude e grão do micro-relevo) para a linha da crista da
  // ondulação; o micro-relevo em si é exato no ponto.
  let rSobe = SEM_CAMPO;
  let rIncl = SEM_CAMPO;
  let rAmp = SEM_CAMPO;
  let rGrao = SEM_CAMPO;
  // Rente à água, a distância exata numa grade fina de `PASSO_FINO`, só nos
  // pontos pedidos (uma conta por ponto, não por instância: ~8× menos).
  const fx = Math.ceil(largura / PASSO_FINO) + 2;
  const fz = Math.ceil(altura / PASSO_FINO) + 2;
  let fino = SEM_CAMPO;
  const alocar = (): void => {
    if (gram !== SEM_CAMPO) return;
    const n = nx * nz;
    gram = new Float32Array(n);
    casc = new Float32Array(n);
    alto = new Float32Array(n).fill(1);
    lama = new Float32Array(n);
    causa = new Float32Array(n).fill(1);
    laje = new Float32Array(n);
    rSobe = new Float32Array(n);
    rIncl = new Float32Array(n).fill(1);
    rAmp = new Float32Array(n);
    rGrao = new Float32Array(n);
    fino = new Float32Array(fx * fz).fill(NaN);
  };
  const chao = (a: number, b: number): number => alturaProcedural(a, b, semente);
  const lido = new Uint8Array(nx * nz);
  let algum = false, procurada = false, cheia = false, nLidos = 0;
  /** Lê o ponto (x, z) da grade até o nível pedido (o que já foi lido não se repete). */
  const ler = (x: number, z: number, ate: number): void => {
    const i = z * nx + x;
    const antes = lido[i];
    if (antes >= ate) return;
    lido[i] = ate;
    if (antes < LIDO_DISTANCIA) {
      nLidos++;
      const b = aguaComBordaEm(x0 + x, z0 + z, semente).borda;
      dist[i] = Number.isFinite(b) ? Math.min(8, -b) : 8;
      if (dist[i] < GRAMA_BEIRA[1] + 1 + LARGURA_BANCO) algum = true;
    }
    // B22: a receita até `AMOSTRA_RECEITA` u (antes 3): a entrada do banco
    // de cascalho e a grama alta que cresce do fim dele vão até ~4,5 u.
    if (ate < LIDO_RECEITA || !(dist[i] < AMOSTRA_RECEITA)) return;
    const v = margemVivaDoRelevo(x0 + x, z0 + z, semente);
    gram[i] = v.gramado;
    casc[i] = v.cascalho;
    lama[i] = v.lama;
    causa[i] = v.causaHidrica;
    laje[i] = v.laje;
    if (ate < LIDO_TUDO) return;
    if (dist[i] < AVANCO_MAX + 1.5) {
      const rb = receitaDaBeira(v, inclinacaoEm(chao, x0 + x, z0 + z));
      rSobe[i] = ONDA_AMP * rb.fator;
      rIncl[i] = rb.incl;
      rAmp[i] = rb.amp;
      rGrao[i] = rb.grao;
    }
    if (Number.isFinite(v.nivel)) alto[i] = Math.min(1, alturaProcedural(x0 + x, z0 + z, semente) - v.nivel);
  };
  const lerTudo = function* (): AosPoucos<void> {
    alocar();
    for (let z = 0; z < nz; z++, yield) for (let x = 0; x < nx; x++) ler(x, z, LIDO_TUDO);
    cheia = true;
  };
  const temBeira = (): boolean => {
    if (!procurada && !cheia) {
      for (let z = 0; z < nz && !algum; z++) for (let x = 0; x < nx && !algum; x++) ler(x, z, LIDO_DISTANCIA);
      procurada = true;
    }
    return algum;
  };
  const lerp = (campo: Float32Array, x: number, z: number): number => {
    const fx = Math.min(nx - 1.001, Math.max(0, x - x0));
    const fz = Math.min(nz - 1.001, Math.max(0, z - z0));
    const ix = Math.floor(fx), iz = Math.floor(fz);
    const u = fx - ix, v = fz - iz;
    const i = iz * nx + ix;
    if (!cheia) {
      const ate = campo === dist ? LIDO_DISTANCIA
        : campo === gram || campo === casc || campo === lama || campo === causa || campo === laje ? LIDO_RECEITA : LIDO_TUDO;
      ler(ix, iz, ate);
      ler(ix + 1, iz, ate);
      ler(ix, iz + 1, ate);
      ler(ix + 1, iz + 1, ate);
    }
    return (campo[i] * (1 - u) + campo[i + 1] * u) * (1 - v) + (campo[i + nx] * (1 - u) + campo[i + nx + 1] * u) * v;
  };
  const noFino = (ix: number, iz: number): number => {
    const i = Math.min(fz - 1, Math.max(0, iz)) * fx + Math.min(fx - 1, Math.max(0, ix));
    let v = fino[i];
    if (Number.isNaN(v)) {
      v = -aguaComBordaEm(x0 + (i % fx) * PASSO_FINO, z0 + Math.floor(i / fx) * PASSO_FINO, semente).borda;
      fino[i] = v;
    }
    return v;
  };
  const exata = (x: number, z: number): number => {
    const gx = (x - x0) / PASSO_FINO, gz = (z - z0) / PASSO_FINO;
    const ix = Math.floor(gx), iz = Math.floor(gz);
    const u = gx - ix, v = gz - iz;
    return (noFino(ix, iz) * (1 - u) + noFino(ix + 1, iz) * u) * (1 - v) +
      (noFino(ix, iz + 1) * (1 - u) + noFino(ix + 1, iz + 1) * u) * v;
  };
  const [a, b] = GRAMA_BEIRA;
  /** R7: até onde a crista da ondulação leva a linha no ponto (u terra adentro; `beira_viva.avancoDaOndaAlta`). */
  const ondaAlta = (x: number, z: number): number => {
    const micro = microRelevoEm(x, z, { amp: lerp(rAmp, x, z), grao: lerp(rGrao, x, z) });
    return beiraAnda(lerp(rSobe, x, z) - micro, lerp(rIncl, x, z));
  };
  /** B26: a rocha da laje no ponto (0 fora dela). */
  const rocha = (x: number, z: number, d: number): number => {
    const l = lerp(laje, x, z);
    return l > 0.15 ? rochaDaLaje(l, d, x, z, semente) : 0;
  };
  const perto = (x: number, z: number): number => {
    const di = lerp(dist, x, z);
    // R2: no banco de cascalho a grama só começa onde ele acaba.
    const cb = lerp(casc, x, z);
    const banco = LARGURA_BANCO * cb;
    if (di >= b + 0.5 + banco) return 1;
    const g0 = pertoSemLaje(x, z, di, cb);
    // B26: na rocha da laje, só a grama rala das fendas.
    const ro = rocha(x, z, di);
    if (ro <= 0) return g0;
    return g0 + (Math.min(g0, FENDA_GRAMA * fendaDaLaje(x, z, semente)) - g0) * ro;
  };
  const pertoSemLaje = (x: number, z: number, di: number, cb: number): number => {
    // Chão da beira: rente à água, a distância exata; na água, nada — nem
    // no gramado (os fios deitados da R1 saíram).
    // R7: a grama conta da crista da ondulação, não da linha média.
    const d0 = di < PERTO_EXATO ? exata(x, z) : di;
    const d = d0 < AVANCO_MAX + BEIRA_SECA ? d0 - Math.max(0, ondaAlta(x, z)) : d0;
    if (d < BEIRA_SECA) return 0;
    const r = ruidoValor(x / 1.7, z / 1.7, S_GRAMA_BEIRA + semente) - 0.5;
    // No banco de cascalho a grama recua pela distância; B22: ela começa
    // onde a praia pintada acaba, sem a faixa de chão nu.
    const pb = suave(cb / 0.5);
    const de = a + (meioDaPraia(cb) - BANCO_GRAMA_ANTES - a) * pb;
    const faixa = (b - a) + (BANCO_GRAMA_FAIXA - (b - a)) * pb;
    const recua = suave((d + r * (0.9 + (BANCO_GRAMA_RUIDO - 0.9) * pb) - de) / faixa);
    // N1: fora dela, vegetada até a água — inteira acima da faixa em que o
    // nível oscila, mais curta rente à água; na água, nada (só no gramado).
    const h = lerp(alto, x, z) + r * 0.05;
    const vegetada = GRAMA_RENTE + (1 - GRAMA_RENTE) * suave(h / GRAMA_ALTA);
    // Na lama com causa (a mesma faixa que o chão pinta: até ~0,1 u acima da
    // água e sumindo de 0,6 a 1,7 u) a grama sai; em volta, fica.
    const naLama = suave((lerp(lama, x, z) - 0.32) / 0.23) * (1 - suave((h - 0.04) / 0.08)) *
      (1 - suave((d + r * 0.6 - 0.6) / 1.1));
    // O banco de cascalho continua sem grama até o fim dele.
    const semBanco = vegetada + (recua - vegetada) * suave(cb / 0.3);
    const normal = semBanco * (1 - naLama);
    const g = lerp(gram, x, z);
    if (g <= 0) return normal;
    // Gramado: inteira até perto da beira e encolhe pouco até a linha d'água.
    const gramado = 0.6 + 0.4 * suave((d + r * 0.3) / GRAMADO_BEIRA);
    return normal + (gramado - normal) * g;
  };
  const deitar = (x: number, z: number): number => {
    const d = lerp(dist, x, z);
    if (d >= 0.3) return 0;
    return lerp(gram, x, z) * (1 - suave((d + 0.05) / 0.3));
  };
  /**
   * CB3: o trilho do bebedouro. Do ponto, pela normal da beira (gradiente da
   * distância), acha o pé na linha d'água; se ali há lama (`lama` ≥
   * `DESCIDA_LAMA`), anda ao longo da beira até a mancha acabar dos dois
   * lados (até `DESCIDA_VARRE` u) e lê a causa hídrica no trecho do meio
   * dela (±`BEBEDOURO_TRECHO` u): sem causa ali, é bebedouro. O trilho é a faixa pela normal que passa pelo meio,
   * serpenteando um pouco (ruído de ~3 u) e sumindo no campo.
   */
  const bebedouro = (x: number, z: number, di: number): number => {
    if (di >= TRILHO_ALCANCE + 0.8) return 0;
    const gx = lerp(dist, x + 0.5, z) - lerp(dist, x - 0.5, z);
    const gz = lerp(dist, x, z + 0.5) - lerp(dist, x, z - 0.5);
    const gn = Math.hypot(gx, gz);
    if (gn < 1e-3) return 0;
    const nx = gx / gn, nz = gz / gn;
    const px = x - nx * di, pz = z - nz * di;
    const naBeira = (s: number): boolean => lerp(lama, px - nz * s, pz + nx * s) >= DESCIDA_LAMA;
    if (!naBeira(0)) return 0;
    let a = 0, b = 0;
    while (a > -DESCIDA_VARRE && naBeira(a - 0.5)) a -= 0.5;
    while (b < DESCIDA_VARRE && naBeira(b + 0.5)) b += 0.5;
    // Mancha pequena demais, ou longa demais (a poça da várzea e do banhado).
    if (b - a < 1 || a <= -DESCIDA_VARRE || b >= DESCIDA_VARRE) return 0;
    // Isolada: no trecho da beira por onde o trilho desce (até
    // `BEBEDOURO_TRECHO` u do meio da mancha) nenhum ponto tem causa hídrica
    // — a mancha cujo meio já entra na curva ou na água lenta não é bebedouro.
    const m = (a + b) / 2;
    for (let s = Math.max(a, m - BEBEDOURO_TRECHO); s <= Math.min(b, m + BEBEDOURO_TRECHO); s += 0.5) {
      if (lerp(causa, px - nz * s, pz + nx * s) >= BEBEDOURO_CAUSA) return 0;
    }
    const serpente = (ruidoValor(x / 3, z / 3, S_TRILHO + semente) - 0.5) * 0.9 * suave(di / 2);
    const lado = Math.abs(m + serpente);
    return (1 - suave((lado - DESCIDA_MEIA) / DESCIDA_BORDA)) *
      (1 - suave((di - TRILHO_ALCANCE + 0.8) / 1.2));
  };
  /**
   * B22: a entrada do banco de cascalho para o campo — [peso do banco largo,
   * 0..1 do fim do banco (1) até `ENTRADA_ALCANCE` u dele (0)].
   */
  const entrada = (x: number, z: number, di: number): [number, number] => {
    const cb = lerp(casc, x, z);
    const w = suave((cb - ENTRADA_CASCALHO[0]) / (ENTRADA_CASCALHO[1] - ENTRADA_CASCALHO[0]));
    if (w <= 0) return [0, 0];
    return [w, 1 - suave((di - meioDaPraia(cb)) / ENTRADA_ALCANCE)];
  };
  const trilho = (x: number, z: number): number => bebedouro(x, z, lerp(dist, x, z));
  /** O gasto: o trilho do bebedouro e, B22, metade dele na entrada do banco de cascalho. */
  const gastar = (x: number, z: number): number => {
    const di = lerp(dist, x, z);
    if (di >= TRILHO_ALCANCE + 0.8) return 0;
    const [w, e] = entrada(x, z, di);
    return Math.max(bebedouro(x, z, di), ENTRADA_GASTO * w * e);
  };
  const crescer = (x: number, z: number): number => {
    const di = lerp(dist, x, z);
    if (di >= TRILHO_ALCANCE + 0.8) return 1;
    const tr = bebedouro(x, z, di);
    const r = ruidoValor(x / 2.3, z / 2.3, S_GRAMA_BEIRA + 7 + semente) - 0.5;
    // Da beira (ou do fim do banco de cascalho) para o campo.
    const banco = LARGURA_BANCO * lerp(casc, x, z);
    const t = suave((di - banco + r * 0.8 - CRESCE_PERTO) / (CRESCE_LONGE - CRESCE_PERTO));
    let k = CRESCE_MAX + (1 - CRESCE_MAX) * t;
    // B22: do banco largo para o campo, a grama baixa do trilho (no lugar da
    // alta da margem), crescendo até a do campo.
    const [w, e] = entrada(x, z, di);
    if (w > 0) k += (1 + (TRILHO_ALTURA - 1) * e - k) * w;
    // B26: na rocha da laje, o capim baixo das fendas.
    const ro = rocha(x, z, di);
    if (ro > 0) k += (FENDA_ALTURA - k) * ro;
    return tr > 0 ? k + (TRILHO_ALTURA - k) * tr : k;
  };
  return { alocar, lerTudo, lidos: () => nLidos, temBeira, distancia: (x, z) => lerp(dist, x, z), margem: { perto, deitar, crescer, trilho, gastar } };
}

/**
 * Fator 0..1 da grama pela distância à água na área (`undefined` sem água
 * perto). Ver `margemDaGramaNaArea`.
 * @soTeste mostra só o fator da água que `margemDaGramaNaArea` calcula com o resto.
 */
export function pertoDaAguaNaArea(
  x0: number,
  z0: number,
  largura: number,
  altura: number,
  semente: number,
): ((x: number, z: number) => number) | undefined {
  return margemDaGramaNaArea(x0, z0, largura, altura, semente)?.perto;
}

/**
 * Gramado até a água (R1): a célula d'água (`~`) rasa, rente à beira de um
 * lado de rio com receita de gramado — e, desde a N1, a de toda beira comum
 * (sem lama com causa, cascalho ou barranco) com o centro a menos de 0,6 u da
 * linha d'água —, vira célula de grama (`,`) para o
 * semeio: a parte seca dela recebe o tapete cheio até a beira; a distância
 * real à linha d'água (`margemDaGramaNaArea`) tira tudo o que cai na água. Só a cópia para a grama:
 * o mapa e a travessia não mudam.
 */
export function celulasComGramaNaAgua(
  celulas: string[],
  origem: readonly [number, number],
  semente: number,
): string[] {
  const altura = celulas.length;
  const largura = celulas[0]?.length ?? 0;
  if (!aguaPodeTocarArea(origem[0], origem[1], largura, altura, semente)) return celulas;
  let saida: string[] | null = null;
  for (let z = 0; z < altura; z++) {
    const linha = celulas[z];
    let nova: string[] | null = null;
    for (let x = 0; x < linha.length; x++) {
      if (linha[x] !== '~') continue;
      const wx = origem[0] + x + 0.5, wz = origem[1] + z + 0.5;
      const b = aguaComBordaEm(wx, wz, semente).borda;
      if (!(b > 0 && b < 1.2)) continue;
      const v = margemVivaDoRelevo(wx, wz, semente);
      // N1: a beira comum é vegetada até a água — a célula d'água rente à
      // beira (centro a menos de 0,6 u dela) também entra no semeio, senão a
      // densidade da máscara rareava a grama na última célula de terra; a
      // distância real à água (`margemDaGramaNaArea`) tira os fios da água.
      const vegetada = b < 0.6 && v.lama < 0.45 && v.cascalho < 0.3 && v.barranco < 0.5;
      if (v.gramado < GRAMADO_CELULA && !vegetada) continue;
      nova ??= linha.split('');
      nova[x] = ',';
    }
    if (nova) {
      saida ??= celulas.slice();
      saida[z] = nova.join('');
    }
  }
  return saida ?? celulas;
}

/** A touceira do urzal que o plano da flora aceita: a que ele recusa (laje, parede, pedra da montanha, clareira, água) não tira cerda nenhuma. */
const urzalPlantado = (semente: number, chao: (x: number, z: number) => number) => ({ x, z }: { x: number; z: number }): boolean => {
  if (naLajeDaMontanha(x, z, semente) || encostaSemPlanta(x, z, semente, chao) || aguaComBordaEm(x, z, semente).borda > -1) return false;
  if (clareirasPerto(x, z, x, z, semente).some((c) => Math.hypot(x - c.x, z - c.z) <= c.raio + 0.8)) return false;
  return !MONTANHA.ligada || pesoDaMontanha(x, z, semente) <= 0 || coberturaDaMontanha(x, z, semente, chao).grama >= 0.35;
};

/**
 * O lote de uma região inteira, na densidade de projeto (sem teto por janela):
 * a água rasa do gramado recebe grama (R1, os fios que entram nela), o plantio
 * nasce em `alturaChao` e a margem da água encolhe, deita e cresce os fios.
 * `beira`: os cartões de junco e ciperácea, se houver. `recentes`: a cova e a
 * touceira das árvores caídas (R36). `chaoExato`: o chão que vale também fora da
 * região (a inclinação na borda), se `alturaChao` não valer.
 * B115: em pedaços; parando ou não, o resultado é o mesmo.
 */
export function* gramaDaRegiaoAosPoucos(
  regiao: MapaGerado, semente: number, alturaChao: (x: number, z: number) => number, beira?: readonly CartaoBeira[],
  recentes?: ReturnType<typeof gramaDasRecentes>, chaoExato = alturaChao,
): AosPoucos<LoteGrama> {
  const naAgua = celulasComGramaNaAgua(regiao.celulas, regiao.origem, semente);
  yield;
  const celulas = celulasComCapimDaSerra(naAgua, regiao.origem, semente);
  yield;
  const campos = yield* prepararCamposGramaAosPoucos(celulas, {
    origem: regiao.origem,
    yNivel1: ALTURA_NIVEL,
    niveis: regiao.alturas,
  });
  yield;
  const margem = yield* margemDaGramaAosPoucos(regiao.origem[0], regiao.origem[1], regiao.largura, regiao.altura, semente);
  yield;
  const altura1 = alturaDaGrama(campoGramaAlta(semente), semente), monte = gramaPelaCobertura(regiao, semente, chaoExato);
  const perto = monte ? (x: number, z: number): number => monte(x, z) * (margem ? margem.perto(x, z) : 1) : margem?.perto ?? (RELEVO_NOVO.ligada ? () => 1 : undefined);
  // R27: as manchas de grama alta ficam além do capim da beira; onde a grama da margem é outra, vale a da margem.
  const crescerNaAgua = (x: number, z: number): number => altura1(margem ? margem.crescer(x, z) : 1, x, z);
  const naMata = MATA_ZONAS.ligada;
  yield;
  return yield* instanciarGramaAosPoucos(campos, superficieJson, {
    beira: naMata ? beira?.filter((b) => b.tipo === CARTAO_ARBUSTO || b.tipo === CARTAO_ARBUSTO_FLOR || !trilhaLimpa(b.x, b.z, semente)) : beira,
    recentes,
    alturaChao, chaoExato,
    // RT8: com o relevo novo a regra da parede de terra (`instanciarGramaAosPoucos`) vale também longe da água.
    // LC5: e na trilha de bicho da mata não nasce fio; o da beira dela tomba sobre a terra.
    pertoDaAgua: naMata ? (x, z) => (perto ? perto(x, z) : 1) * gramaNaTrilha(x, z, semente) : perto,
    deitarNaAgua: naMata ? (x, z) => Math.max(margem ? margem.deitar(x, z) : 0, tomboNaTrilha(x, z, semente, crescerNaAgua)) : margem?.deitar,
    crescerNaAgua,
    gastarNaAgua: margem?.gastar,
    sobPlanta: regiao.celulas.some((l) => l.includes('^')) ? sobUrzeDaSerra(semente, SOB_A_COPA, urzalPlantado(semente, chaoExato)) : undefined,
    florir: MATA_ZONAS.ligada ? (x, z) => florNaMata(x, z, semente) : undefined,
  });
}

/** Até onde (u) do meio dela as patas pisam: a grama ao lado também é a que se vê e se ouve. */
const PATAS = 0.4;
/** Até onde (u) o fio nasce para fora da célula de grama dele. */
const PASSA_DA_CELULA = 0.3;
/** Onde se lê em volta dela: no meio, a meio caminho e na ponta, para não pular uma faixa estreita de grama. */
const EM_VOLTA: readonly (readonly [number, number])[] = [[0, 0], ...[1, 0.5].flatMap((r) => [0, 1, 2, 3, 4, 5, 6, 7].map((i) => [r * PATAS * Math.cos((i * Math.PI) / 4), r * PATAS * Math.sin((i * Math.PI) / 4)] as const))];

/**
 * SM2: ela pisa grama desenhada no ponto da janela? As regras de `gramaDaRegiaoAosPoucos`
 * (célula, cobertura da montanha e da serra, margem e trilha), lidas só onde se
 * pergunta: o passo que se ouve segue o que se vê. A urze da serra conta como grama. `margem` é `crescerDaGramaNaArea`
 * na área do ponto. A cratera e a laje, que tiram a grama depois, ficam com quem chama;
 * a clareira do estilo, a cova da árvore caída e o capim queimado não contam: ali o chão nu ainda soa a grama.
 */
export function gramaDesenhada(
  janela: MapaGerado, margem: (x: number, z: number) => Pick<CrescerDaGrama, 'perto'>, chao: (x: number, z: number) => number,
): (x: number, z: number) => boolean {
  const { origem, semente } = janela, monte = gramaPelaCobertura(janela, semente, chao);
  const urze = sobUrzeDaSerra(semente);
  const simboloEm = (x: number, z: number): string | undefined => janela.celulas[Math.floor(z) - origem[1]]?.[Math.floor(x) - origem[0]];
  const comGrama = (x: number, z: number): boolean => {
    const simbolo = simboloEm(x, z), aqui: [number, number] = [Math.floor(x), Math.floor(z)];
    return !!simbolo && celulasComCapimDaSerra(celulasComGramaNaAgua([simbolo], aqui, semente), aqui, semente)[0] === ',';
  };
  const p = PASSA_DA_CELULA;
  const noPonto = (x: number, z: number): boolean => {
    if (!comGrama(x, z)) {
      if (!comGrama(x - p, z) && !comGrama(x + p, z) && !comGrama(x, z - p) && !comGrama(x, z + p)) return false;
    } else if (simboloEm(x, z) === '^' && urze(x, z)) return true;
    return gramaNaBorda((monte ? monte(x, z) : 1) * margem(x, z).perto(x, z) * (MATA_ZONAS.ligada ? gramaNaTrilha(x, z, semente) : 1), x, z);
  };
  return (x, z) => EM_VOLTA.some(([a, b]) => noPonto(x + a, z + b));
}

/** Um chunk e o seu lote. */
export interface GramaChunk {
  cx: number;
  cz: number;
  lote: LoteGrama;
}

/**
 * R36: a vegetação e a densidade do sub-bosque, de onde a grama tira as árvores caídas recentes. R32: e a
 * densidade das árvores, para as folhas no chão (elas vêm do mundo: o chunk da borda tem as de fora da janela).
 */
export interface FloraDaGrama { vegetacao: VegetacaoMapa; densidadeSub: number; densidadeArvores?: number }

/**
 * R36: as covas e touceiras de uma região. O chão leva todos os selos da
 * janela, dentro e fora do campo: a mesma conta da flora (`planejarFlora`,
 * `selosEmVolta`).
 */
function gramaDasCaidas(regiao: MapaGerado, semente: number, campo: CampoNiveis, flora: FloraDaGrama): ReturnType<typeof gramaDasRecentes> | undefined {
  const caidas = recentesDaRegiao(regiao, flora.vegetacao, flora.densidadeSub, chaoDoChunk({ campo, semente }), (campo as CampoEditavel).selos ?? []);
  return caidas.length ? gramaDasRecentes(caidas) : undefined;
}

/** R36: as moitas do chunk (abrigo e sombra) sem as que estavam numa cova, de árvore dele ou do vizinho. */
export function arbustosForaDasCovas(
  cx: number, cz: number, semente: number, crateras: readonly EdicaoRelevo[], campo: CampoNiveis | undefined, flora: FloraDaGrama, memo?: MemoChunks,
): PlantaBeira[] {
  const todos = arbustosDoChunk(cx, cz, semente, crateras);
  if (!todos.length || !campo) return todos;
  const m = MARGEM_GRAMA_CHUNK, lado = TAMANHO_CHUNK + 2 * m;
  const regiao = gerarRegiao(cx * TAMANHO_CHUNK - m, cz * TAMANHO_CHUNK - m, lado, lado, semente, memo);
  const covas = gramaDasCaidas(regiao, semente, campo, flora);
  return covas ? todos.filter((p) => !covas.tira(p.x, p.z, 0)) : todos;
}

/**
 * Os lotes de vários chunks de uma vez: UMA região cobre todos (o retângulo
 * envolvente mais a margem dos campos) e cada chunk fica com as instâncias que
 * caem nele. As mesmas posições e contagens que `gramaDoChunk` um a um (a
 * margem é a mesma; o espelho dos cartões segue o índice no lote e pode mudar),
 * mas a vizinhança comum é calculada uma vez só (a faixa de 5 chunks de uma troca
 * custa ~27% menos; a janela inteira do boot, ~46%).
 */
export function gramaDosChunks(
  chunks: ReadonlyArray<readonly [number, number]>,
  semente: number,
  memo?: MemoChunks,
  relevo?: CampoNiveis,
  /**
   * L2.3: os números do estilo do chão (`dados/estilo.json`). Dados, cada
   * chunk sai com o estilo por instância e sem as instâncias que a clareira
   * apaga (`sim/grama_estilo`), DEPOIS dos cortes, y e extensão (C7).
   */
  estilo?: ParamsEstiloGrama,
  /** R36: com ela, a grama conhece as árvores caídas; R32: e, com a densidade das árvores, o chunk ganha as folhas no chão. */
  flora?: FloraDaGrama
): GramaChunk[] {
  return deUmaVez(gramaDosChunksAosPoucos(chunks, semente, memo, relevo, estilo, flora));
}

/** B115: `gramaDosChunks` em pedaços: a página planta ao longo de vários quadros o chunk que o Worker não entregou. O lote é o mesmo, parando ou não. */
export function* gramaDosChunksAosPoucos(
  chunks: ReadonlyArray<readonly [number, number]>, semente: number, memo: MemoChunks = new Map(), relevo?: CampoNiveis, estilo?: ParamsEstiloGrama, flora?: FloraDaGrama,
): AosPoucos<GramaChunk[]> {
  if (!chunks.length) return [];
  let cx0 = Infinity;
  let cz0 = Infinity;
  let cx1 = -Infinity;
  let cz1 = -Infinity;
  for (const [cx, cz] of chunks) {
    cx0 = Math.min(cx0, cx);
    cz0 = Math.min(cz0, cz);
    cx1 = Math.max(cx1, cx);
    cz1 = Math.max(cz1, cz);
  }
  const m = MARGEM_GRAMA_CHUNK;
  // Os chunks do mapa que a região lê, um por vez.
  for (let cz = cz0 - 1; cz <= cz1 + 1; cz++) for (let cx = cx0 - 1; cx <= cx1 + 1; cx++) {
    yield* adiantarChunk(cx, cz, semente, memo);
    yield;
  }
  const regiao = gerarRegiao(
    cx0 * TAMANHO_CHUNK - m,
    cz0 * TAMANHO_CHUNK - m,
    (cx1 - cx0 + 1) * TAMANHO_CHUNK + 2 * m,
    (cz1 - cz0 + 1) * TAMANHO_CHUNK + 2 * m,
    semente,
    memo
  );
  // Altura do plantio (T2): a do relevo contínuo. O campo da janela cobre todos
  // os chunks pedidos; o que cai na MARGEM fora dele é descartado por
  // `repartirAosPoucos`, então grampear ali não muda nada que fica (o segundo tufo
  // da moita, que pode cair além da borda, lê o chão exato: R62). Sem campo dado
  // (testes, ferramenta), um campo do retângulo dos chunks.
  const campoRelevo =
    relevo ??
    campoDoJogo(
      cx0 * TAMANHO_CHUNK,
      cz0 * TAMANHO_CHUNK,
      (cx1 - cx0 + 1) * TAMANHO_CHUNK,
      (cz1 - cz0 + 1) * TAMANHO_CHUNK,
      semente
    );
  // N3b: os molhos de junco e ciperácea dos chunks pedidos, com a faixa do
  // raio do molho em volta (o molho do vizinho que entra no chunk); cada
  // cartão fica no chunk onde cai (`repartirAosPoucos`).
  const folga = MOLHO_RAIO * 1.5;
  const area = [cx0 * TAMANHO_CHUNK, cz0 * TAMANHO_CHUNK, (cx1 + 1) * TAMANHO_CHUNK, (cz1 + 1) * TAMANHO_CHUNK] as const;
  const areaBeira = [area[0] - folga, area[1] - folga, area[2] + folga, area[3] + folga] as const;
  // As plantas de uma consulta só: a dos pés de junco (B40), que vai mais longe.
  const longe = plantasDosPes(...area, semente, FAIXA_JUNCO.alcance);
  const plantas = longe.filter((p) => p.x >= areaBeira[0] && p.x < areaBeira[2] && p.z >= areaBeira[1] && p.z < areaBeira[3]);
  yield;
  const dasCaidas = flora ? gramaDasCaidas(regiao, semente, campoRelevo, flora) : undefined;
  yield;
  // Um ladrilho de moitas por vez: cada um fica guardado.
  for (let z = cz0 - 1; z <= cz1 + 1; z++) for (let x = cx0 - 1; x <= cx1 + 1; x++) {
    moitasDaMataDoRelevo(x * TAMANHO_CHUNK, z * TAMANHO_CHUNK, (x + 1) * TAMANHO_CHUNK, (z + 1) * TAMANHO_CHUNK, semente);
    yield;
  }
  // FL1c: e as moitas de esconder longe da água (os mesmos cartões da moita da beira).
  // R36: a moita que estava na cova saiu com a terra (`arbustosForaDasCovas` tira o abrigo e a sombra).
  const cartoesBeira = cartoesDaBeira([...plantas, ...moitasDaMataDoRelevo(...areaBeira, semente)]
    .filter((p) => p.tipo !== 'arbusto' || !dasCaidas?.tira(p.x, p.z, 0)));
  // Fundo de cratera não tem grama: o campo editado carrega as crateras.
  // Só as que tocam os chunks pedidos (o teste roda por instância).
  const crs = ((relevo as CampoEditavel | undefined)?.crateras ?? []).filter((e) =>
    seloTocaArea(
      e,
      cx0 * TAMANHO_CHUNK,
      cz0 * TAMANHO_CHUNK,
      (cx1 - cx0 + 1) * TAMANHO_CHUNK,
      (cz1 - cz0 + 1) * TAMANHO_CHUNK,
    ),
  );
  const chao = (x: number, z: number): number => alturaChaoGrampeada(campoRelevo, x, z);
  const lote = yield* gramaDaRegiaoAosPoucos(regiao, semente, chao, cartoesBeira, dasCaidas, chaoDoChunk({ campo: campoRelevo, semente }));
  yield;
  // MA4d: a grama não atravessa as lajes da montanha. Uma cratera no chunk vizinho também tira a laje que alcança este.
  const lajes = chunks.map(([cx, cz]) => lajesDoChunk(cx, cz, semente, (relevo as CampoEditavel | undefined)?.crateras));
  yield;
  const porChunk = yield* repartirAosPoucos(lote, chunks, crs, lajes);
  yield;
  if (dasCaidas) {
    // Só no chunk que tem touceira: a chave de cada tufo custa mais que o estilo dele.
    for (const g of porChunk) {
      const daqui = [...dasCaidas.tufos, ...dasCaidas.cartoes].filter((t) => Math.floor(t.x / TAMANHO_CHUNK) === g.cx && Math.floor(t.z / TAMANHO_CHUNK) === g.cz);
      if (daqui.length) g.lote.touceiras = new Set(daqui.map((t) => `${Math.fround(t.x)},${Math.fround(t.z)}`));
    }
  }
  for (const g of porChunk) {
    g.lote.semente = semente;
    if (estilo) yield* estilizarNoLugarAosPoucos(g.lote, estilo);
    yield;
  }
  // B40: a faixa do junco na água, com os pés até o alcance fora dos chunks
  // (a faixa do vizinho entra sem corte na divisa).
  const pes = pesDeJuncoNaArea(...area, semente, FAIXA_JUNCO.alcance, longe);
  if (pes.length) {
    for (const g of porChunk) {
      const f = faixaDoJuncoNoChunk(g.cx, g.cz, semente, pes);
      if (f) g.lote.faixaJunco = f;
    }
  }
  yield;
  // MA3b: o chão de pedra e de terra da montanha ganha pedra solta.
  for (const [i, g] of porChunk.entries()) {
    const p = yield* pedrasDoChunkAosPoucos(g.cx, g.cz, semente, campoRelevo, crs, undefined, lajes[i]);
    if (p) g.lote.pedras = p;
    yield;
  }
  if (flora?.densidadeArvores) {
    const arvores = yield* arvoresNaAreaAosPoucos(regiao, semente, flora.densidadeArvores, { x0: area[0], z0: area[1], largura: area[2] - area[0], altura: area[3] - area[1] }, ALCANCE_FOLHAS);
    yield;
    // A árvore que uma cratera levou não solta mais folha, nem no chunk vizinho (todas as crateras, não só as daqui).
    // O vizinho já montado que o selo não toca só muda quando for refeito.
    removerArvoresDasCrateras({ arvores }, (relevo as CampoEditavel | undefined)?.crateras ?? []);
    // 1 u em volta: o monte da moita vizinha entra sem corte na divisa.
    const moitas = [...longe, ...moitasDaMataDoRelevo(area[0] - 1, area[1] - 1, area[2] + 1, area[3] + 1, semente)].filter((p) => p.tipo === 'arbusto' && !p.naAgua && !dasCaidas?.tira(p.x, p.z, 0));
    for (const [i, g] of porChunk.entries()) {
      // MA4d: a folha não nasce por dentro da laje.
      const tira = lajes[i].length ? (x: number, z: number, folga: number): boolean => !!dasCaidas?.tira(x, z, folga) || lajes[i].some((l) => sobreALaje(l, x, z)) : dasCaidas?.tira;
      const f = yield* folhasDoChunkAosPoucos(g.cx, g.cz, semente, campoRelevo, arvores, crs, tira, moitas);
      if (f) g.lote.folhas = f;
      yield;
    }
  }
  return porChunk;
}

/**
 * B87 e MA3: a mancha quente do estilo no lugar: a grama do alto da
 * montanha puxa para ela, e a do monte alto só um pouco, a partir do verde em volta.
 */
export function quenteNoLugar(semente: number): (quente: number, x: number, z: number) => number {
  const doMonte = tomDosMontes(semente);
  return (quente, x, z) => {
    const q = quente + doMonte(x, z) * TOM_DO_MONTE + (MATA_ZONAS.ligada ? tomNaMata(x, z, semente) : 0);
    const alto = MONTANHA.ligada ? q + tomDoAlto(x, z, semente) * (TOM_DO_ALTO - q) : q;
    return alto + douradoDaSerra(x, z, semente) * (TOM_DOURADO - alto);
  };
}

/** O estilo do lote (`estilizarLoteAosPoucos`) com o tom do lugar dele: no preparo do chunk e na vista, que o refaz quando os números mudam. */
export function estilizarNoLugar(lote: LoteGrama, p: ParamsEstiloGrama): LoteGrama {
  return deUmaVez(estilizarNoLugarAosPoucos(lote, p));
}

function* estilizarNoLugarAosPoucos(lote: LoteGrama, p: ParamsEstiloGrama): AosPoucos<LoteGrama> {
  const semente = lote.semente;
  yield* estilizarLoteAosPoucos(lote, p, semente !== undefined ? (x, z) => serraPorCima(x, z, semente) > SEM_CLAREIRA : undefined);
  if (lote.semente === undefined) return lote;
  const tom = quenteNoLugar(lote.semente);
  for (const [m, e] of [[lote.matrizesCartoes, lote.estiloCartoes!], [lote.matrizesTufos, lote.estiloTufos!]] as const) {
    for (let i = 0, j = 0; i < e.length; i += PASSO_ESTILO, j += 16) {
      if (i % (FIOS_POR_PASSO * PASSO_ESTILO) === 0) yield;
      e[i] = tom(e[i], m[j + 12], m[j + 14]);
    }
  }
  return lote;
}
/** O tom do capim dourado da serra, e a serra do clima a partir da qual ela não tem clareira de terra. */
const TOM_DOURADO = 1.9;
const SEM_CLAREIRA = 0.3;
/** O tom quente da grama no cume (1 é o da mancha mais quente do campo). */
const TOM_DO_ALTO = 1.25;
/** Quanto a grama do miolo do monte alto é mais quente que a do lugar dela. */
const TOM_DO_MONTE = 0.12;

/** Os pontos da forma de cada camada fixa (a largura da cerda vem do mesmo JSON da vista). */
let formas: { cartao: number[]; cerda: number[]; flor: number[] } | null = null;
function formasDaGrama(): { cartao: number[]; cerda: number[]; flor: number[] } {
  formas ??= { cartao: pontosCartao(), cerda: pontosCerdas(lerGrama(superficieJson).largura), flor: pontosFlor() };
  return formas;
}

/** R5b: os tons da beira (3 por cartão) com o nível da água como 4º número. */
function tonsComAgua(lote: LoteGrama): Float32Array {
  const n = lote.beira;
  const out = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) {
    out.set(lote.tonsBeira.subarray(i * 3, i * 3 + 3), i * 4);
    out[i * 4 + 3] = lote.aguaBeira ? lote.aguaBeira[i] : Number.NaN;
  }
  return out;
}

/** R5b: o inverso de `tonsComAgua`. */
function separarTonsAgua(e: Float32Array): { tons: Float32Array; agua: Float32Array } {
  const n = e.length / 4;
  const tons = new Float32Array(n * 3);
  const agua = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    tons.set(e.subarray(i * 4, i * 4 + 3), i * 3);
    agua[i] = e[i * 4 + 3];
  }
  return { tons, agua };
}

/**
 * Reparte as instâncias de `lote` entre os chunks pedidos numa passada só por
 * camada (a instância vai para o chunk onde a POSIÇÃO cai; fora de todos, sai).
 * Dentro do chunk a ordem é a do lote (a de antes do L2.1), em
 * `TRECHOS_GRAMA` trechos contíguos (ver `FAIXA_TRECHO_GRAMA`); `yMin`/`yMax`,
 * o retângulo das posições e a extensão real (C7) por trecho.
 * B115: em pedaços; parando ou não, o resultado é o mesmo.
 */
export function* repartirAosPoucos(
  lote: LoteGrama, chunks: ReadonlyArray<readonly [number, number]>, crateras: readonly EdicaoRelevo[] = [], lajes: ReadonlyArray<readonly Laje[]> = [],
): AosPoucos<GramaChunk[]> {
  const n = chunks.length;
  // O índice de cada chunk pedido no retângulo que envolve todos (-1: não pedido).
  let cx0 = Infinity, cz0 = Infinity, cx1 = -Infinity, cz1 = -Infinity;
  for (const [cx, cz] of chunks) {
    cx0 = Math.min(cx0, cx);
    cz0 = Math.min(cz0, cz);
    cx1 = Math.max(cx1, cx);
    cz1 = Math.max(cz1, cz);
  }
  const nx = n ? cx1 - cx0 + 1 : 0;
  const indice = new Int32Array(n ? nx * (cz1 - cz0 + 1) : 0).fill(-1);
  chunks.forEach(([cx, cz], i) => { indice[(cz - cz0) * nx + cx - cx0] = i; });
  const NT = TRECHOS_GRAMA;
  const { colunas, lado } = lote.baldes;
  if (lado < TAMANHO_CHUNK) throw new Error(`repartir: balde do lote (${lado}) menor que o chunk`);
  type Camada = { matrizes: Float32Array; total: number; cortes: Uint32Array; extra?: Float32Array };
  const camadas: Camada[] = [
    { matrizes: lote.matrizesCartoes, total: lote.cartoes, cortes: lote.baldes.cortesCartoes },
    { matrizes: lote.matrizesTufos, total: lote.tufos, cortes: lote.baldes.cortesTufos },
    { matrizes: lote.matrizesFlores, total: lote.flores, cortes: lote.baldes.cortesFlores },
    { matrizes: lote.matrizesBeira, total: lote.beira, cortes: lote.baldes.cortesBeira, extra: tonsComAgua(lote) },
  ];
  // 1ª passada: o chunk e o balde do lote de cada instância; o menor balde
  // (coluna, linha) de cada chunk em todas as camadas numera as peças igual
  // nas quatro.
  const dono = camadas.map((cm) => new Int32Array(cm.total));
  const baldeLote = camadas.map((cm) => new Int32Array(cm.total));
  const minCol = new Int32Array(n).fill(2 ** 30);
  const minLin = new Int32Array(n).fill(2 ** 30);
  for (const [li, cm] of camadas.entries()) {
    let b = 0;
    for (let i = 0; i < cm.total; i++) {
      if (i % FIOS_POR_PASSO === 0) yield;
      while (b + 1 < cm.cortes.length && cm.cortes[b + 1] <= i) b++;
      const x = cm.matrizes[i * 16 + 12];
      const z = cm.matrizes[i * 16 + 14];
      const cx = Math.floor(Math.floor(x) / TAMANHO_CHUNK);
      const cz = Math.floor(Math.floor(z) / TAMANHO_CHUNK);
      let k = cx >= cx0 && cx <= cx1 && cz >= cz0 && cz <= cz1 ? indice[(cz - cz0) * nx + cx - cx0] : -1;
      if (k >= 0 && crateras.length && fundoDeCratera(crateras, x, z)) k = -1;
      if (k >= 0 && lajes[k]?.length && lajes[k].some((l) => sobreALaje(l, x, z))) k = -1;
      dono[li][i] = k;
      baldeLote[li][i] = b;
      if (k < 0) continue;
      minCol[k] = Math.min(minCol[k], b % colunas);
      minLin[k] = Math.min(minLin[k], Math.floor(b / colunas));
    }
  }
  // Por trecho (chunk × trecho): a altura de plantio e o retângulo das
  // posições (piso das células) das quatro camadas.
  const yMin = new Float32Array(n * NT).fill(Infinity);
  const yMax = new Float32Array(n * NT).fill(-Infinity);
  const ret = new Float32Array(n * NT * 4);
  for (let v = 0; v < n * NT; v++) ret.set([Infinity, Infinity, -Infinity, -Infinity], v * 4);
  const reparte = function* (cm: Camada, li: number): AosPoucos<{ m: Float32Array[]; n: number[]; e: Float32Array[]; cortes: Uint32Array[] }> {
    const vaga = new Int32Array(cm.total);
    const conta = new Uint32Array(n * NT);
    // A faixa corrente de cada peça de cada chunk (monótona na ordem do lote).
    const faixa = new Uint8Array(n * 4);
    for (let i = 0; i < cm.total; i++) {
      const k = dono[li][i];
      if (k < 0) {
        vaga[i] = -1;
        continue;
      }
      const b = baldeLote[li][i];
      const dx = (b % colunas) - minCol[k];
      const dz = Math.floor(b / colunas) - minLin[k];
      if (dx > 1 || dz > 1) throw new Error('repartir: chunk em mais de 2×2 baldes do lote');
      const peca = dz * 2 + dx;
      const fx = Math.floor(cm.matrizes[i * 16 + 12]);
      const fz = Math.floor(cm.matrizes[i * 16 + 14]);
      if (fz - chunks[k][1] * TAMANHO_CHUNK >= FAIXA_TRECHO_GRAMA) faixa[k * 4 + peca] = 1;
      const v = k * NT + peca * 2 + faixa[k * 4 + peca];
      vaga[i] = v;
      conta[v]++;
      const y = cm.matrizes[i * 16 + 13];
      if (y < yMin[v]) yMin[v] = y;
      if (y > yMax[v]) yMax[v] = y;
      const r = v * 4;
      if (fx < ret[r]) ret[r] = fx;
      if (fz < ret[r + 1]) ret[r + 1] = fz;
      if (fx + 1 > ret[r + 2]) ret[r + 2] = fx + 1;
      if (fz + 1 > ret[r + 3]) ret[r + 3] = fz + 1;
    }
    yield;
    // Cortes de cada chunk (NT + 1) e o cursor de cada trecho. O trecho cresce
    // ao longo da ordem do lote dentro do chunk: a cópia pelos cursores
    // devolve a MESMA sequência de antes, só com os cortes.
    const cortes: Uint32Array[] = [];
    const cursor = new Uint32Array(n * NT);
    for (let k = 0; k < n; k++) {
      const cs = new Uint32Array(NT + 1);
      for (let s = 0; s < NT; s++) {
        cursor[k * NT + s] = cs[s];
        cs[s + 1] = cs[s] + conta[k * NT + s];
      }
      cortes.push(cs);
    }
    const totais = cortes.map((cs) => cs[NT]);
    const m = totais.map((c) => new Float32Array(c * 16));
    const e = totais.map((c) => new Float32Array(cm.extra ? c * 4 : 0));
    for (let i = 0; i < cm.total; i++) {
      const v = vaga[i];
      if (v < 0) continue;
      const k = (v / NT) | 0;
      const destino = cursor[v]++;
      if (cm.extra) for (let q = 0; q < 4; q++) e[k][destino * 4 + q] = cm.extra[i * 4 + q];
      const mk = m[k];
      for (let q = 0; q < 16; q++) mk[destino * 16 + q] = cm.matrizes[i * 16 + q];
    }
    return { m, n: totais, e, cortes };
  };
  const c = yield* reparte(camadas[0], 0);
  yield;
  const t = yield* reparte(camadas[1], 1);
  yield;
  const f = yield* reparte(camadas[2], 2), be = yield* reparte(camadas[3], 3);
  yield;
  const forma = formasDaGrama();
  const passo = NT * EXTENSAO_POR_BALDE;
  return chunks.map(([cx, cz], k) => {
    const ym = yMin.slice(k * NT, (k + 1) * NT);
    const yM = yMax.slice(k * NT, (k + 1) * NT);
    const trechos = ret.slice(k * NT * 4, (k + 1) * NT * 4);
    for (let s = 0; s < NT; s++) {
      if (ym[s] > yM[s]) {
        ym[s] = 0;
        yM[s] = 0;
        trechos.fill(0, s * 4, s * 4 + 4);
      }
    }
    // C7: o alcance real de cada camada em cada trecho (antes de qualquer
    // descarte de instância por cima).
    const extensao = new Float32Array(CAMADAS_EXTENSAO * passo);
    extensaoDaCamada(extensao, 0, c.m[k], c.cortes[k], forma.cartao);
    extensaoDaCamada(extensao, passo, t.m[k], t.cortes[k], forma.cerda);
    extensaoDaCamada(extensao, 2 * passo, f.m[k], f.cortes[k], forma.flor);
    const { tons: tonsBeira, agua: aguaBeira } = separarTonsAgua(be.e[k]);
    extensaoDaBeira(extensao, 3 * passo, be.m[k], tonsBeira, be.cortes[k]);
    return {
      cx,
      cz,
      lote: {
        matrizesCartoes: c.m[k],
        cartoes: c.n[k],
        matrizesTufos: t.m[k],
        tufos: t.n[k],
        matrizesFlores: f.m[k],
        flores: f.n[k],
        matrizesBeira: be.m[k],
        tonsBeira,
        aguaBeira,
        beira: be.n[k],
        baldes: {
          // O chunk é UM balde de 16 u (como antes); os cortes, os y e a
          // extensão são por trecho.
          colunas: 1,
          linhas: 1,
          lado: TAMANHO_CHUNK,
          cortesCartoes: c.cortes[k],
          cortesTufos: t.cortes[k],
          cortesFlores: f.cortes[k],
          cortesBeira: be.cortes[k],
          yMin: ym,
          yMax: yM,
          trechos,
          extensao,
        },
      },
    };
  });
}

/**
 * O lote de grama de um chunk só (`gramaDosChunks` com um elemento).
 * @soTeste um chunk só, para comparar com o lote que o jogo gera.
 */
export function gramaDoChunk(
  cx: number,
  cz: number,
  semente: number,
  memo?: MemoChunks,
  relevo?: CampoNiveis,
  estilo?: ParamsEstiloGrama
): LoteGrama {
  return gramaDosChunks([[cx, cz]], semente, memo, relevo, estilo)[0].lote;
}

/** Os buffers de um lote que atravessam o Worker sem cópia. */
export function buffersDoLote(lote: LoteGrama): ArrayBuffer[] {
  return [
    lote.matrizesCartoes.buffer as ArrayBuffer,
    lote.matrizesTufos.buffer as ArrayBuffer,
    lote.matrizesFlores.buffer as ArrayBuffer,
    lote.baldes.cortesCartoes.buffer as ArrayBuffer,
    lote.baldes.cortesTufos.buffer as ArrayBuffer,
    lote.baldes.cortesFlores.buffer as ArrayBuffer,
    lote.matrizesBeira.buffer as ArrayBuffer,
    lote.tonsBeira.buffer as ArrayBuffer,
    ...(lote.aguaBeira ? [lote.aguaBeira.buffer as ArrayBuffer] : []),
    ...(lote.faixaJunco ? [lote.faixaJunco.buffer as ArrayBuffer] : []),
    lote.baldes.cortesBeira.buffer as ArrayBuffer,
    lote.baldes.yMin.buffer as ArrayBuffer,
    lote.baldes.yMax.buffer as ArrayBuffer,
    ...(lote.baldes.extensao ? [lote.baldes.extensao.buffer as ArrayBuffer] : []),
    ...(lote.baldes.trechos ? [lote.baldes.trechos.buffer as ArrayBuffer] : []),
    ...(lote.estiloCartoes ? [lote.estiloCartoes.buffer as ArrayBuffer] : []),
    ...(lote.estiloTufos ? [lote.estiloTufos.buffer as ArrayBuffer] : []),
    ...(lote.pedras ? buffersDasPedras(lote.pedras) : []),
    ...(lote.folhas ? buffersDasFolhas(lote.folhas) : []),
  ];
}
