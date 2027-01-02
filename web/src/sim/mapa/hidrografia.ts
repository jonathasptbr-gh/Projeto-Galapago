/**
 * HIDROGRAFIA REGIONAL (G1 do habitat, 2026-12-03) — a água de cada bacia.
 *
 * Sem mar, a água não precisa chegar a lugar nenhum: cada bacia de
 * `bacia.ts` tem um **ponto terminal** (lago de 7–12 células de raio, ou
 * lago menor cercado de pântano) no ponto mais baixo perto do sítio. O **rio
 * principal** nasce junto ao divisor, no raio mais comprido da bacia, e
 * serpenteia por ~10 chunks até o lago; **1 a 3 afluentes** nascem em outros
 * raios e desembocam nele (ou no lago, perto da foz). A água só desce
 * (nascente → riacho → rio → lago). É uma bacia fechada, local e analítica:
 * não há enchimento global nem rede até um mar. Revisão de 2026-12-04 a pedido
 * do operador (rios eram raros e curtos demais para seguir); lagos voltaram a
 * ser modestos no mesmo dia — o foco é o rio, não o lago.
 *
 * Tudo é função pura de `(x, z, semente)` e da `base` (relevo SEM água, em
 * unidades de mundo, passada por `relevo.ts` para não haver ciclo). A MESMA
 * consulta corta o leito na malha, informa o nível fixo à grade da água e dá
 * os dados de habitat (`hidroEm`): distância à água, tipo e umidade.
 */

import { SEMENTE_MUNDO, elevacao, umidade } from './campo';
import { PASSO_BACIA, baciaEm, sitioBacia } from './bacia';
import { clamp01, hash2, ruidoValor, smoothstep } from './ruido';
import { chaveInteira, hipot } from '../vec';
import { chaveDoMundo, pesoDaMontanha, somaDaMontanha } from './montanha';
import { FORA_LAGOA, barrancoDaBeira } from './relevo_formas';
import { MARGEM_FIRME, MARGEM_NO_CHAO } from './relevo_opcao';
import { CORREDEIRA_INICIO } from '../agua_fluidez';
import { DERIVA_LAGO, avancoDaOndaAlta, inclinacaoEm, receitaDaBeira } from '../beira_viva';

/**
 * Relevo SEM água. No jogo é sempre `relevo.baseJogo`: o parâmetro existe só
 * para quebrar o ciclo de import (`relevo.ts` importa esta hidrografia). Por
 * isso as memórias abaixo (bacias, `aguaEm`, vizinhança) não olham a base.
 */
export type BaseRelevo = (x: number, z: number, semente: number) => number;

/** Água fixa que bloqueia e que a grade da água recebe com nível próprio. */
export interface AguaFixa {
  nivel: number;
  direcao: { x: number; y: number };
  /**
   * Queda do nível da água por unidade de caminho ao longo do rio (média de
   * ~5 pontos da linha em volta do ponto mais próximo; 0 no lago). A A5 tira
   * daí a velocidade da correnteza e as corredeiras (`sim/agua_fluidez`).
   */
  declive: number;
  tipo: 'lago' | 'rio';
  /**
   * A6 (só desenho): água parada e turva do pântano, 0..1 — 1 no lago do
   * terminal-pântano e caindo até 0 a `RAIO_PANTANO` do centro, então o rio que
   * chega turva aos poucos, sem fronteira. Ausente = 0 (água cristalina).
   * Travessia, nível e hidráulica não leem isto.
   */
  turvo?: number;
  /**
   * N2 (só desenho): fração da velocidade da correnteza neste ponto da seção
   * do rio, 0..1 — 1 sobre o talvegue, 0 na linha d'água e nas poças. Ausente
   * = 1. A regra (`velocidadeCorrenteza`, travessia, respingos) não lê isto.
   */
  corrente?: number;
  /**
   * N3 (só desenho): quanto o ponto é dedo ou poça da várzea (R3) fora da
   * lâmina do rio, 0..1 — água parada como a do lago, onde o junco e a taboa
   * podem nascer. Ausente = 0.
   */
  poca?: number;
  /**
   * R5 (só desenho): água branca da quedinha d'água, 0..1 — da borda da laje
   * ao pé da queda; na cachoeira da montanha, a do poço. Ausente = 0. A regra (travessia, correnteza) não lê isto.
   */
  queda?: number;
  /**
   * R48 (só desenho): onde o ponto está no rio que desce depressa (u ao longo
   * dele e de lado, > 0 à esquerda de quem desce) e quanto (0..1) o poço de
   * uma queda o amansa. Ausente: não há corredeira ali (`fluxoDaCorredeira`).
   */
  brava?: { ao: number; lado: number; manso: number };
}

/** Tipo de água para o habitat (G2 e flora leem; o jogo ainda não). */
export type TipoAgua = 'nascente' | 'riacho' | 'rio' | 'lago' | 'pantano';

export interface Rio {
  /** Pontos da linha do rio (x, z intercalados), da nascente ao lago. */
  pontos: Float64Array;
  /** Nível da água em cada ponto: nunca sobe no sentido da corrente. */
  niveis: Float64Array;
  /** Comprimento total, em células. */
  comprimento: number;
  caixa: [number, number, number, number];
  /**
   * A mesma linha amostrada `FINO` vezes mais densa (x, z intercalados), pela
   * mesma fórmula do meandro; os pontos de `pontos` são os de índice múltiplo
   * de `FINO`. A distância ao rio (margem, leito, lâmina) usa esta: com
   * segmentos de 2 u, a margem saía facetada, com quina a cada vértice (A5c).
   */
  fino: Float64Array;
  /** Caixas de blocos de `BLOCO_RIO` segmentos de `fino` (x0, z0, x1, z1 por bloco), sem margem. */
  blocos: Float64Array;
  /**
   * Raio do leito em cada ponto (a lâmina é `AGUA_NO_RAIO` dele): cresce da
   * nascente à foz e abre em boca antes do destino (`FOZ_*`). Nunca constante.
   */
  raios: Float64Array;
  /** Raio na foz, sem a boca (o afluente desemboca mais estreito). */
  raio1: number;
  /** Fundo do leito sob o nível na foz (`profundidade`). */
  fundo1: number;
  /** Afluente: desemboca no rio principal da bacia, não no lago. */
  afluente: boolean;
  /**
   * R3: o lago terminal da bacia (centro, raio e se é pântano), posto por
   * `descreverBacia`: a várzea nasce perto dele.
   */
  terminal?: { x: number; z: number; raio: number; pantano: boolean };
  /** N6: baixadas no caminho, cheias até a soleira (lagoa ou brejo de passagem). */
  passagens: Passagem[];
  /**
   * N6: garganta (0..1) em cada ponto de `pontos`: o corte fundo da soleira
   * na serra. A margem vira parede dos dois lados; a R5 põe a laje de pedra.
   */
  garganta: Float32Array;
  /** N6: quanto (0..1) cada ponto de `pontos` está na serra (a encosta do vale cortado empina). */
  serra: Float32Array;
  /**
   * R5: laje de pedra (0..1) em cada ponto de `pontos`: margem e leito de
   * rocha onde o rio tem energia na serra (declive forte) e em toda garganta.
   */
  laje: Float32Array;
  /**
   * R5: altura (u) da quedinha d'água no segmento `i → i + 1` de `pontos`
   * (0: sem queda). O nível cai ali de uma vez, sobre a borda da laje, em vez
   * de descer em rampa; entre as quedas a água fica em poço de nível único.
   */
  queda: Float32Array;
  /** MA2: quanto (0..1) cada ponto de `pontos` é lago do alto; `null` fora da montanha. */
  lago: Float32Array | null;
  /**
   * R5: saídas da garganta, 4 números por saída (x, z do eixo do rio e a
   * normal unitária para o lado dela): a parede vira rampa de laje que o lobo
   * sobe a pé, alternando os lados a cada `PASSO_SAIDA` u. Ver `saidaEm`.
   */
  saidas: Float64Array;
}

/**
 * Subdivisão da linha fina (A5c, 2026-12-11): 4 pontos por segmento de 2 u.
 * Na curva mais fechada a linha de 2 u virava até 74° num vértice (P99: 38°),
 * e o recorte da margem herdava a quina; a 0,5 u a virada fica abaixo de ~19°.
 */
const FINO = 4;
/** Segmentos da linha fina por bloco de corte da busca do ponto mais próximo (8 de 2 u). */
const BLOCO_RIO = 8 * FINO;

export interface Bacia {
  gx: number;
  gz: number;
  /** Centro do lago terminal. */
  lagoX: number;
  lagoZ: number;
  raioLago: number;
  nivelLago: number;
  /** O terminal é pântano: lago pequeno cercado de banhado (`RAIO_PANTANO`). */
  pantano: boolean;
  rios: Rio[];
  /**
   * N4: o relevo em volta do lago numa grade polar (anel `k` a cada
   * `PASSO_PERFIL` do raio, até 2 raios; `SETORES_PERFIL` setores): a média
   * do anel menos a altura ali — > 0 num vale, < 0 num espigão. É o relevo
   * em escala de lago (sem o ruído miúdo), lido por `anomaliaDoLago`.
   */
  anomalia: Float64Array;
  /** N4: o delta de cada rio que deságua no lago. */
  deltas: DeltaFoz[];
  /** Caixa de tudo que a bacia altera (lago, rios, vale, banhado). */
  caixa: [number, number, number, number];
}

/** Nível mínimo do lago (o piso do relevo fica perto de 0,46). */
const NIVEL_MIN_LAGO = 0.46;
/** Fundo mínimo de lago e leito: sempre acima de y = 0,28 (o antigo mar). */
const LEITO_MIN = 0.34;
const PROF_LAGO = 0.32;
const RAIO_PANTANO = 18;
/** R4: alcance do banhado (u do centro) em volta do terminal-pântano: anel inteiro. */
const BANHADO_PANTANO = 22;
/**
 * R4: alcance do banhado (u além da beira) nos outros lagos: só em parte da
 * volta (`banhadoDoLago`), no lado baixo e plano.
 */
const BANHADO_LAGO = 10;
const CHANCE_PANTANO = 0.3;
const RIO_MIN = 24;
/** Comprimento mínimo de um afluente (mais curto vira só ruído na margem). */
const AFLUENTE_MIN = 56;
const PASSO_RIO = 2;
/**
 * Hierarquia (A8, 2026-12-12): a nascente é um fio d'água (lâmina de ~0,8 u)
 * e o rio cresce com a água que junta — pelo caminho (`CRESCIMENTO`, mais
 * devagar no começo) e em cada confluência (`engrossar`). `RAIO_FOZ` é o rio
 * sozinho chegando ao lago; com afluentes ele chega mais largo. Antes: 1,1 →
 * 3,0 em linha reta, sem ligar para as confluências.
 */
const RAIO_NASCENTE = 0.57;
const RAIO_FOZ = 2.3;
/** Expoente do crescimento do raio pelo caminho (s^k): > 1 = fica riacho fino por mais tempo. */
const CRESCIMENTO = 1.35;
/** O afluente chega com no máximo esta fração do raio do principal ali. */
const AFLUENTE_FRACAO = 0.75;
/** Pontos (de 2 u) em que o principal engrossa depois de uma confluência. */
const RAMPA_CONFLUENCIA = 8;
/**
 * Margem irregular (A8): a largura da lâmina e do leito varia com um ruído de
 * mundo de baixa frequência (cada margem tem o seu), ±`IRREGULAR_RIO` da
 * largura no rio e ±`IRREGULAR_LAGO` do raio no lago (enseadas). N2: no rio a
 * amplitude vai de `IRREGULAR_FIRME` (riacho rápido, margem firme) a
 * `IRREGULAR_RIO` (trecho calmo e largo), pela calma do rio, e uma onda curta
 * de até `ONDA_CURTA` u absolutos faz as reentrâncias e as pontas de terra.
 */
const IRREGULAR_RIO = 0.5;
const IRREGULAR_FIRME = 0.15;
/** N4: no lago o ruído só faz as enseadas miúdas; a forma vem do relevo (`contornoDoLago`). Era 0,18. */
const IRREGULAR_LAGO = 0.06;
/** N2: amplitude (u) da onda curta da margem (~3 u) no trecho mais calmo. */
const ONDA_CURTA = 0.2;
/** Meia largura mínima a que o ruído estreita a lâmina (u). */
const MEIA_LAMINA_MIN = 0.6;
const S_MARGEM = 13183;
/** A lâmina do rio ocupa esta fração do raio do leito (`aguaEm`). */
export const AGUA_NO_RAIO = 0.7;
/**
 * Olho d'água (A8b, 2026-12-12): a nascente abre num poço redondo de
 * `RAIO_OLHO` de lâmina (antes a lâmina de ~0,8 u acabava na ponta da linha,
 * numa tampa do tamanho de uma célula da malha — um corte reto). O fundo fica
 * `PROF_OLHO` sob o nível da nascente; o nível é o dela, nada mais muda.
 */
const RAIO_OLHO = 1.05;
const PROF_OLHO = 0.1;
/** A lâmina do lago vai até esta fração do raio (o resto é a margem que sobe). */
const MARGEM_LAGO = 0.93;
/**
 * Boca da foz (A5, 2026-12-11): a lâmina alarga `FOZ_ALARGA` células antes de
 * entrar no destino, numa transição de `FOZ_TRANSICAO` células, em vez de
 * chegar em canal de largura constante e virar canto reto na margem. A taxa
 * máxima (2·alarga/transição na lâmina) fica abaixo de 1: a margem abre em
 * curva côncava, não em bolha. O afluente alarga um pouco
 * mais no rio principal, em transição mais curta.
 *
 * N4: a boca no lago só abre de leve: quem a desenha é o delta (`DeltaFoz`).
 */
const FOZ_ALARGA = 0.35;
const FOZ_TRANSICAO = 10;
/**
 * O meandro chega à foz com esta fração da amplitude: curvas mais abertas que
 * a largura da boca e entrada oblíqua moderada (não corre rente à margem).
 */
const FOZ_AMPLITUDE = 0.8;
/** Virada máxima entre segmentos (graus) onde a boca abre: sem joelho na entrada. */
const FOZ_VIRADA_MAX = 20;
const FOZ_ALARGA_AFLUENTE = 0.5;
const FOZ_TRANSICAO_AFLUENTE = 5;
/** A linha, ao chegar a esta distância da margem do destino, só se aproxima dele. */
const FOZ_APROXIMACAO = 4;
/** Lago terminal: raio mínimo e faixa sorteada (limitados pelo divisor). */
const LAGO_MIN = 7;
const LAGO_AMP = 5;
/** Folga entre a margem do lago e o divisor de águas, em células. */
const FOLGA_DIVISOR = 8;
/** Nascente: até onde o raio de busca chega no perfil da bacia (1 = divisor). */
const T_NASCENTE = 0.85;
/** Inclinação do flanco do vale cortado: 1 de altura para 1,6 de largura (~32°). */
const VALE = 1.6;
/** N6: encosta do vale cortado fora da serra: 1 de altura para 5 de largura (~11°). */
const VALE_PLANO = 5;
/** Alcance do tipo de água e da umidade, em células. */
export const ALCANCE_HIDRO = 32;

// Os sais (`S_*`, aqui e adiante): dois ruídos com o mesmo sal desenham o
// mesmo campo. Quem soma +k ocupa a faixa até o maior k. `hidrografia.test.ts`
// guarda as faixas e as repetições que já existem (trocar um sal muda o mapa
// de toda semente).
const S_PANTANO = 13001;
const S_RAIO = 13037;
const S_AFLUENTES = 13063;
const S_MEANDRO = 13093;
const S_FASE = 13121;

/** Cache por mundo (`chaveDoMundo`), chave numérica da célula de grade. */
let caches = new Map<number, Map<number, Bacia>>();

/**
 * Esquece todas as bacias (e, com elas, as memórias presas a cada rio e
 * lago), a de `aguaEm` e a última vizinhança consultada. Para teste: a
 * água tem de dar o mesmo com o cache frio ou quente.
 * @soTeste esfria o cache para provar que a água é a mesma fria ou quente.
 */
export function esquecerBacias(): void {
  trocarMemoriaHidro();
}

/** O que a hidrografia guarda entre consultas (bacias, memória de `aguaEm`, vizinhança). */
export interface MemoriaHidro {
  caches: Map<number, Map<number, Bacia>>;
  memoAgua: typeof memoAgua;
  vizinhanca: [number, number, Vizinha[], ListasDaVizinhanca];
}

/**
 * Lote 11 (simulação sem desenho): troca a memória da hidrografia pela dada
 * (ausente: uma vazia) e devolve a de antes. O Worker tem a sua, separada da
 * thread principal; a corrida do bench prepara no mesmo processo e, sem esta
 * troca, aquecia as bacias da thread principal (o custo das bacias frias não
 * aparecia). O resultado é o mesmo com qualquer memória (`esquecerBacias`).
 */
export function trocarMemoriaHidro(nova?: MemoriaHidro): MemoriaHidro {
  const antes: MemoriaHidro = {
    caches,
    memoAgua,
    vizinhanca: [vizinhancaChave, vizinhancaSemente, vizinhanca, listasDaVizinhanca],
  };
  caches = nova?.caches ?? new Map();
  memoAgua = nova?.memoAgua ?? memoAguaVazia(0);
  [vizinhancaChave, vizinhancaSemente, vizinhanca, listasDaVizinhanca] = nova?.vizinhanca ?? [NaN, NaN, [], []];
  return antes;
}

function sal(base: number, semente: number): number {
  return (base + semente) | 0;
}

/** Os sorteios (0..1, pelo número `q`) da lagoa do passo `k` de um rio, do lado `sg` (±1). */
function sorteioDoLado(k: number, sg: number, id: number, sl: number): (q: number) => number {
  return (q) => hash2(k * 2 + (sg > 0 ? 1 : 0), id + q, sl);
}

function dentroDaBacia(x: number, z: number, gx: number, gz: number, semente: number): boolean {
  const b = baciaEm(x, z, semente);
  return b.gx === gx && b.gz === gz;
}

/** Ponto mais baixo da vizinhança do sítio, dentro da própria bacia. */
function terminal(gx: number, gz: number, semente: number, base: BaseRelevo): [number, number, number] {
  const [sx, sz] = sitioBacia(gx, gz, semente);
  let bx = sx, bz = sz, menor = base(sx, sz, semente);
  for (let iz = -6; iz <= 6; iz++) {
    for (let ix = -6; ix <= 6; ix++) {
      const px = sx + ix * 4, pz = sz + iz * 4;
      const h = base(px, pz, semente);
      if (h < menor && dentroDaBacia(px, pz, gx, gz, semente)) {
        menor = h;
        bx = px;
        bz = pz;
      }
    }
  }
  return [bx, bz, menor];
}

interface Nascente {
  x: number;
  z: number;
  h: number;
  raio: number;
  /** Distância ao lago (o rio mais longo nasce no raio mais comprido). */
  d: number;
}

/**
 * Em cada um dos 16 raios a partir do lago, o ponto mais distante ainda dentro
 * da bacia e abaixo do divisor (`T_NASCENTE`): a nascente fica perto da serra,
 * e o rio atravessa a bacia inteira em vez de nascer num morrote junto ao lago.
 */
function nascentes(
  lx: number, lz: number, gx: number, gz: number, semente: number, base: BaseRelevo,
): Nascente[] {
  const out: Nascente[] = [];
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2;
    const cx = Math.cos(a), cz = Math.sin(a);
    let melhor: Nascente = { x: lx, z: lz, h: -Infinity, raio: i, d: 0 };
    for (let d = 12; d <= PASSO_BACIA * 1.1; d += 4) {
      const px = lx + cx * d, pz = lz + cz * d;
      const b = baciaEm(px, pz, semente);
      if (b.gx !== gx || b.gz !== gz || b.t > T_NASCENTE) break;
      melhor = { x: px, z: pz, h: base(px, pz, semente), raio: i, d };
    }
    out.push(melhor);
  }
  return out;
}

/** O ponto `(x, z)` está na bacia e longe o bastante do divisor? */
function cabeNaBacia(x: number, z: number, gx: number, gz: number, semente: number): boolean {
  const b = baciaEm(x, z, semente);
  return b.gx === gx && b.gz === gz && b.t <= 0.92;
}

interface Destino {
  x: number;
  z: number;
  /** Nível da água no destino (lago ou ponto do rio principal). */
  nivel: number;
  /** Dentro deste raio do destino o nível é o do destino. */
  raio: number;
  /** Raio do leito na foz (sem a boca). */
  raioFoz: number;
  /** Distância do destino até a beira da água dele (lago: 0,93 do raio). */
  margem: number;
  /** Fundo do leito sob o nível no destino (afluente: o do principal ali). */
  fundo: number;
  afluente: boolean;
}

/**
 * N6: elevação (0..1, a da regra) em que o vale vira serra — onde a soleira
 * no caminho do rio é cortada em garganta em vez de encher a baixada.
 */
const SERRA_GARGANTA: readonly [number, number] = [0.5, 0.62];
/**
 * N6: fundo (u) que a baixada no caminho pode ter cheia de água, no plano e
 * na serra. Além disso a soleira rio abaixo é cortada.
 */
const ENCHE_PLANO = 1.6;
const ENCHE_SERRA = 0.15;
/** N6: corte (u, além dos 15 cm normais) em que a garganta começa e fica cheia. */
const GARGANTA_CORTE: readonly [number, number] = [0.35, 1.1];
/**
 * R5: laje de pedra — serra (0..1, `SERRA_GARGANTA`) e declive médio do nível
 * (queda / caminho, em ±`JANELA_LAJE` pontos) em que a margem e o leito viram
 * rocha. Medido (sementes 42, 7, 3, 11; 9 bacias): na serra o nível cai 0,14
 * (P75) a 0,27 u (P90) a cada 2 u; o rio do campo, quase nada.
 */
const LAJE_SERRA: readonly [number, number] = [0.2, 0.5];
const LAJE_DECLIVE: readonly [number, number] = [0.03, 0.07];
const JANELA_LAJE = 4;
/**
 * R5: quedinhas d'água — altura (u) de cada queda (sorteada entre as duas por
 * queda), a mínima que vale a pena (menos, o trecho segue em rampa), a máxima,
 * e o poço mais longo entre duas quedas (pontos de 2 u).
 */
const QUEDA_ALVO: readonly [number, number] = [0.25, 0.45];
const QUEDA_MIN = 0.14;
const QUEDA_MAX = 0.6;
const POCO_MAX = 5;
/** R5: a queda não nasce a menos disto (u) do olho d'água nem da margem do destino. */
const QUEDA_LONGE = 6;
/**
 * R5: a borda da queda ocupa `QUEDA_LARGURA` u de caminho por u de altura (o
 * degrau do leito fica a ~34°, encosta mansa: o lobo desce e sobe
 * o rio a pé). Ver `pontoNoRio`.
 */
const QUEDA_LARGURA = 2.2;
const S_QUEDA = 61613;
/** MA2: cachoeiras da montanha: altura (u) da pequena e da média, pontos de 2 u do poço de cada uma e a parte dos rios que tem a média. */
const PEQUENA_ALTA: readonly [number, number] = [1.2, 4.5];
const PEQUENA_POCO = 9;
const MEDIA_ALTA: readonly [number, number] = [6, 13];
const MEDIA_POCO = 6;
const CHANCE_MEDIA = 0.2;
/** O desnível (u) a partir do qual o degrau do rio cai a prumo. */
const CAI_A_PRUMO = 0.8;
/** Pontos de 2 u entre a nascente e a primeira queda, com o que (u) o rio ainda desce no primeiro; e, no dobro disto, entre a última e o destino. */
const NASCENTE_LONGE = 1;
const NASCENTE_DESCE = 0.5;
const CACHOEIRA_LONGE = 3;
/** O trecho plano (pontos de 2 u) que separa sempre duas quedas: coladas, elas somariam uma só, de até 30 u. */
const POCO_MENOR = 1;
const QUEDA_MEIA: readonly [number, number] = [0.9, 2.2];
/** R48: a queda (u) a partir da qual o rio estreito passa apertado entre as rochas, e a menor e a maior meia largura (u) da água ali. */
const APERTA_DE = 2;
const APERTADO: readonly [number, number] = [0.62, 0.85];
/** R48: a água de meia largura `meia` (u) que cai `alto` u passa apertada, e a queda é uma coluna? Lida por quem alarga o rio, pelas pedras e pelo traçado. */
export const passaApertado = (meia: number, alto: number): boolean => alto >= APERTA_DE && meia < APERTADO[1];
/** A fração do segmento de 2 u em que a água larga a borda: antes dela o nível é o de cima; depois, o do poço. */
export const BORDA_DA_QUEDA = 0.1;
/** O poço ao pé: o que (u) ele afunda além do leito na queda de 0 u, o que cada unidade de altura soma e o teto; até onde (u da borda) é fundo e onde acaba, com o que cada unidade soma. */
const POCO_FUNDO: readonly [number, number, number] = [0.15, 0.14, 1.15];
const POCO_ATE: readonly [number, number] = [1.6, 0.2];
const POCO_ACABA: readonly [number, number] = [3, 0.32];
/** Antes da borda seguinte (u) o leito já voltou a ser raso: onde ainda não, e onde o poço cabe inteiro. */
const POCO_ANTES: readonly [number, number] = [0.8, 2.6];
/** Até onde (u) da água vai a parede a prumo, dos lados da queda; dali em diante, quanto a rampa da encosta alarga por u e até quanto (u). */
const PAREDE_ATE = 0.6;
const ENCOSTA_RAMPA: readonly [number, number] = [1.1, 4];
/** Rio acima da borda a rampa só começa isto (u) além da parede: antes dela é a margem que segura a água do patamar. */
const MARGEM_DO_PATAMAR = 2;
/** Com o leito afundado isto (u) pelo poço, a água dele já não é corredeira. */
const POCO_AMANSA = 0.2;
/** A espuma do poço: até onde (u da borda) vai, na queda de 0 u e por unidade de altura. */
const ESPUMA_ATE: readonly [number, number] = [2, 0.3];
/** A queda (u) por segmento acima da qual é cachoeira da montanha; as quedinhas da laje vão até `QUEDA_MAX`. */
export const MENOR_CACHOEIRA = 0.65;
/** Pontos de 2 u da corredeira mais longa entre duas quedas. */
const CORREDEIRA_PONTOS = 10;
/** O que (u) ela desce no máximo a cada ponto: mais íngreme, é queda com poço. */
const CORREDEIRA_DESCE = 0.6;
const S_CACHOEIRA = 61667;
/** MA2: lagos do alto: a chance do primeiro e do segundo de cada rio, a soma (u) do maciço de onde existem, raio (u), corte (u) máximo, quanto (u) os lados ficam acima da água, fundo (u) e distância (u à foz; pontos ao outro lago). */
const LAGOS_ALTO_CHANCE = [0.8, 0.35] as const;
const LAGO_ALTO_SOMA = 10;
const LAGO_ALTO_RAIO: readonly [number, number] = [4, 9.5];
const LAGO_ALTO_CORTE = 5;
const LAGO_ALTO_FOLGA = 0.4;
const LAGO_ALTO_FUNDO = 1.4;
const LAGO_ALTO_LONGE = 12;
const S_LAGO_ALTO = 61673;
/**
 * R5: saídas da garganta — distância (u de caminho) entre duas saídas, que
 * alternam o lado, mais um sorteio de até `PASSO_SAIDA_VAR`; meio comprimento
 * (u, do eixo da saída) da rampa cheia e de onde ela some; a largura da
 * encosta por u de altura na rampa (`VALE` é 1,6: ~43° no pé; 2,6: ~30°).
 */
const PASSO_SAIDA = 10;
const PASSO_SAIDA_VAR = 4;
const SAIDA_CHEIA = 2.5;
const SAIDA_FIM = 5.5;
const VALE_SAIDA = 2.6;
/** R5: quanto (u de largura por u para o lado) a saída abre em cima. */
const SAIDA_LEQUE = 0.3;
/** R5: garganta (0..1) a partir da qual o trecho conta para as saídas. */
const GARGANTA_SAIDA = 0.2;
const S_SAIDA = 61631;
/** N6: o rio está numa baixada cheia se o nível passa disto do normal (u). */
const PASSAGEM_MIN = 0.03;
/** N6: fundo (u) e comprimento (u) a partir dos quais a baixada vira lagoa; menos, brejo. */
const LAGOA_PASSAGEM = 0.22;
const COMP_LAGOA_PASSAGEM = 4;
/** N6: alcance (u) da baixada para os lados (mínimo e máximo) e a faixa em que o aterro some. */
const ALCANCE_PASSAGEM: readonly [number, number] = [3, 12];
const BANDA_PASSAGEM = 3;
/** N6: a baixada não nasce a menos disto (u) da margem do destino: ali o nível já é o dele. */
const PERTO_DA_FOZ = 8;
/**
 * N6 (operador, 2026-12-13: mais lagoas, aterrar a planície): a baixada
 * aberta para os lados vira planície aluvial aterrada rente ao nível até o
 * alcance máximo; o aterro some numa rampa de `VALE_PLANO` u por u de aterro na borda
 * (entre a faixa normal e `BANDA_PLANICIE`), sem muro de aqueduto.
 */
const BANDA_PLANICIE = 12;
/** N6: dique da planície — altura (u) acima do aterro e largura (u) do lombo, a partir da beira da lâmina. */
const DIQUE_PLANICIE = 0.1;
const LARG_DIQUE_PLANICIE = 3;
/** N6: lagoas da planície — passo (u) dos candidatos ao longo do trecho, um de cada lado, e a chance de cada um. */
const PASSO_LAGOA_PLANICIE = 7;
const CHANCE_LAGOA_PLANICIE = 0.85;
const S_LAGOA_PLANICIE = 61609;
/** N6: o fundo do chão original (u, sob o nível) que a lagoa da planície pede em todo o eixo: é a baixada que o aterro fecha. */
const FUNDO_LAGOA_PLANICIE = 0.05;
/** N6: o brejo fica este tanto (u) acima do nível da passagem: encharcado, sem água à vista. */
const SOLEIRA_PASSAGEM = 0.03;
/** N6: inclinação do fundo da lagoa de passagem a partir da beira (u por u) onde o relevo não fecha a beira. */
const TALUDE_PASSAGEM = 0.3;

/**
 * N6: baixada no caminho do rio, cheia até a soleira rio abaixo (o nível não
 * sobe e não cava canal). Funda e comprida, é **lagoa** de passagem: a beira
 * é a curva de nível do relevo no nível dela, fechada a `alcance` do trecho.
 * Rasa, é **brejo**: o chão abaixo do nível é aterrado até rente a ele,
 * encharcado, e o rio corre por dentro.
 */
export interface Passagem {
  /** Frações do rio (0 nascente, 1 destino) onde a baixada começa e acaba. */
  s0: number;
  s1: number;
  nivel: number;
  /** Fundo máximo (u) da baixada sob o nível, na linha do rio. */
  fundo: number;
  /** Alcance (u) além do trecho, para os lados e ao longo: até onde o relevo fica sob o nível. */
  alcance: number;
  lagoa: boolean;
  /**
   * Sem encosta que suba ao nível dentro do alcance máximo, para algum lado:
   * a planície aluvial, aterrada rente ao nível, com dique e lagoas.
   */
  aberta: boolean;
  /** Faixa (u) além do alcance em que o aterro some. */
  banda: number;
  /** Meia largura (u) da lâmina do rio no trecho (a maior): onde o dique começa. */
  beira: number;
  /** N6: lagoas da planície (formas da N5), no nível da baixada. */
  lagoas: Float64Array[];
  caixa: [number, number, number, number];
  /** O trecho da linha fina do rio (x, z intercalados), um ponto de 2 u além de cada ponta. */
  linha: Float64Array;
}

/** N6: as baixadas cheias de um rio, pelos pontos em que o nível passa do normal. */
function passagensDoRio(
  pontos: Float64Array, fino: Float64Array, niveis: Float64Array, chaos: Float64Array, noDestino: Uint8Array,
  ateMargem: Float64Array, raios: Float64Array, semente: number, base: BaseRelevo,
): Passagem[] {
  const n = niveis.length - 1;
  const out: Passagem[] = [];
  const cheia = (i: number): boolean =>
    i >= 2 && !noDestino[i] && ateMargem[i] > PERTO_DA_FOZ && niveis[i] > chaos[i] - 0.1 + PASSAGEM_MIN;
  let i = 0;
  while (i <= n) {
    if (!cheia(i)) { i++; continue; }
    let b = i;
    // Um nível por baixada: onde ele muda (serra), começa outra.
    const mesmo = (k: number): boolean => Math.abs(niveis[k] - niveis[i]) < 0.01;
    while (b + 1 <= n && ((cheia(b + 1) && mesmo(b + 1)) || (b + 2 <= n && cheia(b + 2) && mesmo(b + 2) && mesmo(b + 1)))) b++;
    let fundo = 0, nivel = -Infinity, comp = 0;
    for (let k = i; k <= b; k++) {
      fundo = Math.max(fundo, niveis[k] - chaos[k]);
      nivel = Math.max(nivel, niveis[k]);
      if (k > i) comp += hipot(pontos[k * 2] - pontos[k * 2 - 2], pontos[k * 2 + 1] - pontos[k * 2 - 1]);
    }
    // Até onde a baixada vai para os lados: a encosta que passa do nível.
    // Sem encosta no alcance, a baixada é aberta (o relevo desce para outro
    // vale): não segura lagoa, fica brejo estreito ao longo do rio.
    let alcance = ALCANCE_PASSAGEM[0], aberta = false, borda = fundo;
    for (let k = i; k <= b; k++) {
      const a = Math.max(0, k - 1), c = Math.min(n, k + 1);
      const sx = pontos[c * 2] - pontos[a * 2], sz = pontos[c * 2 + 1] - pontos[a * 2 + 1];
      const l = hipot(sx, sz) || 1;
      for (const lado of [-1, 1]) {
        let d = 1;
        for (; d < ALCANCE_PASSAGEM[1]; d++) {
          if (base(pontos[k * 2] - (sz / l) * d * lado, pontos[k * 2 + 1] + (sx / l) * d * lado, semente) > nivel + 0.02) break;
        }
        if (d >= ALCANCE_PASSAGEM[1]) {
          aberta = true;
          // O aterro na borda da planície, para o lado que desce.
          borda = Math.max(borda, nivel - base(pontos[k * 2] - (sz / l) * d * lado, pontos[k * 2 + 1] + (sx / l) * d * lado, semente));
        }
        alcance = Math.max(alcance, d + 1);
      }
    }
    // Aberta: planície aluvial aterrada até o alcance máximo; o aterro some
    // numa rampa de 1:`VALE_PLANO` pelo fundo (antes o rio cortava a
    // soleira, e saía ~1 lagoa por semente).
    if (aberta) alcance = ALCANCE_PASSAGEM[1];
    const banda = aberta
      ? Math.min(BANDA_PLANICIE, Math.max(BANDA_PASSAGEM, borda * VALE_PLANO)) : BANDA_PASSAGEM;
    // Longe da foz: a lagoa de cima não cobre a água de baixo (lago, junção).
    alcance = Math.max(ALCANCE_PASSAGEM[0], Math.min(ALCANCE_PASSAGEM[1], alcance, ateMargem[b] - banda - 1));
    let beira = 0;
    for (let k = i; k <= b; k++) beira = Math.max(beira, beiraLarga(raios[k]));
    const m = alcance + banda;
    const caixa: [number, number, number, number] = [Infinity, Infinity, -Infinity, -Infinity];
    for (let k = Math.max(0, i - 1); k <= Math.min(n, b + 1); k++) {
      caixa[0] = Math.min(caixa[0], pontos[k * 2] - m); caixa[1] = Math.min(caixa[1], pontos[k * 2 + 1] - m);
      caixa[2] = Math.max(caixa[2], pontos[k * 2] + m); caixa[3] = Math.max(caixa[3], pontos[k * 2 + 1] + m);
    }
    const ja = Math.max(0, i - 1) * FINO, jb = Math.min(n, b + 1) * FINO;
    const pa: Passagem = {
      s0: i / n, s1: b / n, nivel, fundo, alcance, banda, beira, caixa, linha: fino.slice(ja * 2, jb * 2 + 2),
      aberta, lagoa: !aberta && fundo >= LAGOA_PASSAGEM && comp >= COMP_LAGOA_PASSAGEM, lagoas: [],
    };
    if (aberta) pa.lagoas = lagoasDaPlanicie(pa, out, fino, semente, base);
    out.push(pa);
    i = b + 1;
  }
  return out;
}

/**
 * N6: lagoas da planície aluvial (a baixada aberta aterrada), pela lógica
 * da N5: candidatos a cada `PASSO_LAGOA_PLANICIE` u ao longo do trecho, um
 * de cada lado, o ápice atrás do dique e as pontas a `DIQUE_LAGOA` da
 * lâmina. Cada lagoa pede o chão original abaixo do nível em todo o eixo (o
 * aterro em volta é que a fecha), cabe no alcance e não encosta em outra
 * (desta baixada nem das anteriores do rio).
 */
function lagoasDaPlanicie(
  pa: Passagem, antes: Passagem[], fino: Float64Array, semente: number, base: BaseRelevo,
): Float64Array[] {
  const out: Float64Array[] = [];
  const l = pa.linha, acc = arcoDaLinha(l);
  const sl = sal(S_LAGOA_PLANICIE, semente);
  const id = (Math.floor(l[0] * 13 + l[1] * 7) & 0xffff) * 64;
  const outras = antes.flatMap((o) => o.lagoas);
  // A lâmina do rio inteiro (outra volta do meandro pode passar perto).
  const distAgua = (x: number, z: number): number => distanciaALinha(fino, x, z) - pa.beira;
  let j = 0;
  for (let k = 0; (k + 1) * PASSO_LAGOA_PLANICIE < acc[acc.length - 1]; k++) {
    for (const sg of [-1, 1]) {
      const hh = sorteioDoLado(k, sg, id, sl);
      if (hh(1) >= CHANCE_LAGOA_PLANICIE) continue;
      const c = pontoAoLongo(l, acc, (k + 0.5 + 0.6 * (hh(0) - 0.5)) * PASSO_LAGOA_PLANICIE, j);
      j = c.j;
      const { x: px, z: pz } = c;
      if (entreAsRochas(px, pz, semente)) continue;
      const nx = -c.dz * sg, nz = c.dx * sg;
      const meia = MEIA_LAGOA[0] + (MEIA_LAGOA[1] - MEIA_LAGOA[0]) * hh(5);
      // O ápice entre a flecha mínima (atrás do dique) e o alcance.
      const eMin = PONTA_LAGOA + DIQUE_LAGOA + 0.4;
      const fim = pa.alcance - pa.beira - meia - 0.5;
      if (fim < eMin) continue;
      const e = eMin + (fim - eMin) * hh(2);
      const lagoa = formaLagoa(px + nx * (pa.beira + e), pz + nz * (pa.beira + e), nx, nz, e, hh(5), hh(6));
      if (!lagoa || !lagoaCabe(lagoa, distAgua, [...outras, ...out])) continue;
      let cabe = true;
      for (const [ex, ez, w] of eixoDaLagoa(lagoa)) {
        if (distanciaAoTrecho(pa, ex, ez) > pa.alcance - w ||
          base(ex, ez, semente) > pa.nivel - FUNDO_LAGOA_PLANICIE) { cabe = false; break; }
      }
      if (cabe) out.push(lagoa);
    }
  }
  return out;
}

/** B60: queda do nível do rio (u) que já põe o ponto fora da lagoa de cima. */
const DESCIDA_LAGOA = 0.03;
/** B60: descida do aterro de cima sobre o de baixo, por u de diferença entre as distâncias (até o dobro disto de inclinação). */
const RAMPA_BAIXADAS = 0.25;

/** B60: a fração do rio em que o nível já desceu `DESCIDA_LAGOA` abaixo da baixada `pa`. */
function saidaDaBaixada(r: Rio, pa: Passagem): number {
  const n = r.niveis.length - 1, alvo = pa.nivel - DESCIDA_LAGOA;
  let i = Math.round(pa.s1 * n);
  while (i < n && r.niveis[i + 1] >= alvo) i++;
  if (i >= n) return 1;
  return (i + clamp01((r.niveis[i] - alvo) / (r.niveis[i] - r.niveis[i + 1]))) / n;
}

/**
 * B60: as baixadas do rio `r` no ponto, encaixadas: o chão delas juntas, e o
 * contorno e o nível da lagoa mais dentro (`-Infinity`: sem lagoa). A lagoa
 * acaba onde o rio dela já desceu e onde começa a baixada mais baixa, e o
 * aterro de cima desce em rampa até o de baixo: sem isso a água fica no nível
 * de cima sobre o chão de baixo, e os aterros se encontram em degrau.
 */
function baixadasEncaixadas(
  r: Rio, x: number, z: number, original: number, semente: number, base: BaseRelevo,
  /** Recebe as lagoas de todas as baixadas (MARGEM FIRME). */
  aguas: AguaPerto[] | null = null,
): { chao: number; contorno: number; nivel: number; cava: number; ponto: PontoRio | null } {
  const aqui = r.passagens.filter((pa) => naCaixa(pa.caixa, x, z, x, z))
    .map((pa) => ({ pa, dist: distanciaAoTrecho(pa, x, z) }))
    .filter(({ pa, dist }) => dist < pa.alcance + pa.banda);
  const res = { chao: original, contorno: -Infinity, nivel: 0, cava: Infinity, ponto: null as PontoRio | null };
  if (!aqui.length) return res;
  const { s } = res.ponto = pontoNoRio(r, x, z);
  const perto = Math.min(...aqui.map((q) => q.dist));
  let alto = -Infinity, cavaDaDona = Infinity;
  for (const { pa, dist } of aqui) {
    let teto = (saidaDaBaixada(r, pa) - s) * r.comprimento;
    for (const o of aqui) if (o.pa.nivel < pa.nivel - DESCIDA_LAGOA) teto = Math.min(teto, o.dist - dist);
    const ps = passagemEm(pa, dist, x, z, original, semente, base, teto);
    alto = Math.max(alto, ps.chao - RAMPA_BAIXADAS * (dist - perto));
    if (pa.aberta && ps.contorno > -0.6) res.cava = Math.min(res.cava, ps.chao);
    if (aguas && (pa.lagoa || pa.lagoas.length)) aguas.push({ contorno: ps.contorno, nivel: pa.nivel });
    if (ps.contorno > res.contorno) {
      res.contorno = ps.contorno;
      res.nivel = pa.nivel;
      cavaDaDona = pa.aberta ? ps.chao : Infinity;
    }
  }
  // Na água de uma lagoa o fundo é o dela: o da vizinha mais baixa abriria um furo de 1 u rente à margem.
  if (res.contorno > 0) res.cava = cavaDaDona;
  // A rampa só desce: nunca abaixo do relevo, menos na lagoa cavada.
  res.chao = Math.max(alto, Math.min(original, res.cava));
  return res;
}

/** N6: distância com sinal (u, > 0 dentro) às lagoas da planície `pa`, unidas; `-Infinity` longe. */
function lagoaDaPlanicie(pa: Passagem, x: number, z: number): number {
  let melhor = -Infinity;
  for (const l of pa.lagoas) {
    const d = campoLagoa(l, x, z);
    if (d === -Infinity) continue;
    melhor = melhor === -Infinity ? d : maxSuave(melhor, d, UNIAO_POCAS);
  }
  return melhor;
}

/**
 * N6: a baixada `pa` no ponto, a `dist` u do trecho dela: o `contorno` da lagoa (u com sinal, > 0 na água; `-Infinity` no
 * brejo e fora) e o chão
 * (`chao`: o fundo da lagoa ou o aterro do brejo sobre `original`).
 * `teto` (B60) limita o contorno da lagoa.
 */
function passagemEm(
  pa: Passagem, dist: number, x: number, z: number, original: number, semente: number, base: BaseRelevo, teto: number,
): { contorno: number; chao: number } {
  const peso = 1 - smoothstep(pa.alcance, pa.alcance + pa.banda, dist);
  if (peso <= 0) return { contorno: -Infinity, chao: original };
  if (pa.aberta) {
    // Planície: aterro rente ao nível com o dique na beira; as lagoas
    // afundam o chão até o fundo da N5 sob o nível (o chão original já
    // está abaixo dele, o aterro em volta é que as fecha).
    const c = pa.lagoas.length ? Math.min(lagoaDaPlanicie(pa, x, z), teto) : -Infinity;
    const dique = smoothstep(pa.beira, pa.beira + 0.8, dist) * (1 - smoothstep(pa.beira + 1.2, pa.beira + LARG_DIQUE_PLANICIE, dist));
    let alvo = pa.nivel + SOLEIRA_PASSAGEM + DIQUE_PLANICIE * dique;
    if (c > -0.6) alvo = Math.min(alvo, pa.nivel - fundoDaLagoa(c) + (SOLEIRA_PASSAGEM + FUNDO_POCA) * (1 - smoothstep(-0.6, 0, c)));
    alvo = Math.max(alvo, LEITO_MIN);
    // Na lagoa o chão também é cavado até o fundo dela (`cava` em `aguaEm`).
    const muda = original < alvo || c > -0.6;
    return { contorno: c, chao: muda ? original + (alvo - original) * peso : original };
  }
  let contorno = -Infinity;
  if (pa.lagoa && original < pa.nivel + 0.5) {
    const gx = base(x + 0.5, z, semente) - base(x - 0.5, z, semente);
    const gz = base(x, z + 0.5, semente) - base(x, z - 0.5, semente);
    const grad = Math.max(0.04, hipot(gx, gz));
    contorno = Math.min((pa.nivel - 0.02 - original) / grad, pa.alcance - dist, teto);
  }
  if (contorno > 0) {
    return { contorno, chao: Math.max(original, LEITO_MIN, pa.nivel - LABIO - TALUDE_PASSAGEM * contorno) };
  }
  const aterro = pa.nivel + SOLEIRA_PASSAGEM;
  return { contorno, chao: original < aterro ? original + (aterro - original) * peso : original };
}

/**
 * N6: distância ao trecho do rio da baixada (contínua: não salta de uma
 * volta do meandro para outra, como a do ponto mais perto do rio inteiro).
 */
function distanciaAoTrecho(pa: Passagem, x: number, z: number): number {
  return distanciaALinha(pa.linha, x, z);
}

/** Caminho (u) do começo da linha `l` (x, z intercalados) até cada vértice dela. */
function arcoDaLinha(l: Float64Array): Float64Array {
  const acc = new Float64Array(l.length / 2);
  for (let k = 1; k < acc.length; k++) acc[k] = acc[k - 1] + hipot(l[k * 2] - l[k * 2 - 2], l[k * 2 + 1] - l[k * 2 - 1]);
  return acc;
}

/**
 * O ponto da linha `l` a `alvo` u de caminho do começo (`acc`: `arcoDaLinha`):
 * o segmento `j` (procurado a partir do dado), a fração `u` nele, a posição e
 * o rumo unitário.
 */
function pontoAoLongo(
  l: Float64Array, acc: Float64Array, alvo: number, j: number,
): { j: number; u: number; x: number; z: number; dx: number; dz: number } {
  while (j < acc.length - 2 && acc[j + 1] < alvo) j++;
  while (j > 0 && acc[j] > alvo) j--;
  const u = clamp01((alvo - acc[j]) / Math.max(1e-6, acc[j + 1] - acc[j]));
  const sx = l[j * 2 + 2] - l[j * 2], sz = l[j * 2 + 3] - l[j * 2 + 1];
  const c = hipot(sx, sz) || 1;
  return { j, u, x: l[j * 2] + sx * u, z: l[j * 2 + 1] + sz * u, dx: sx / c, dz: sz / c };
}

/** Caixas de blocos de `BLOCO_RIO` segmentos da linha `l` (x0, z0, x1, z1 por bloco). */
function blocosDaLinha(l: Float64Array): Float64Array {
  const nf = l.length / 2 - 1, n = Math.max(0, Math.ceil(nf / BLOCO_RIO)), blocos = new Float64Array(n * 4);
  for (let k = 0; k < n; k++) {
    let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
    for (let i = k * BLOCO_RIO; i <= Math.min(nf, (k + 1) * BLOCO_RIO); i++) {
      x0 = Math.min(x0, l[i * 2]); x1 = Math.max(x1, l[i * 2]);
      z0 = Math.min(z0, l[i * 2 + 1]); z1 = Math.max(z1, l[i * 2 + 1]);
    }
    blocos.set([x0, z0, x1, z1], k * 4);
  }
  return blocos;
}

const BLOCOS_DA_LINHA = new WeakMap<Float64Array, Float64Array>();

/** Distância (u) à linha poligonal `l` (x, z intercalados), que não muda depois de medida. */
export function distanciaALinha(l: Float64Array, x: number, z: number): number {
  let blocos = BLOCOS_DA_LINHA.get(l);
  if (!blocos) BLOCOS_DA_LINHA.set(l, (blocos = blocosDaLinha(l)));
  const n = blocos.length / 4;
  const ate2 = (k: number): number => {
    const ex = Math.max(blocos[k * 4] - x, 0, x - blocos[k * 4 + 2]), ez = Math.max(blocos[k * 4 + 1] - z, 0, z - blocos[k * 4 + 3]);
    return ex * ex + ez * ez;
  };
  let dist = Infinity, corte2 = Infinity, primeiro = 0;
  for (let k = 0, m = Infinity; k < n; k++) {
    const d2 = ate2(k);
    if (d2 < m) { m = d2; primeiro = k; }
  }
  // O bloco de caixa mais perto antes; dos outros, só os que ainda podem ganhar dele.
  for (let q = 0; q < n; q++) {
    const k = q === 0 ? primeiro : q <= primeiro ? q - 1 : q;
    if (ate2(k) > corte2) continue;
    for (let i = k * BLOCO_RIO * 2; i < (k + 1) * BLOCO_RIO * 2 && i + 3 < l.length; i += 2) {
      const ax = l[i], az = l[i + 1], sx = l[i + 2] - ax, sz = l[i + 3] - az;
      const l2 = sx * sx + sz * sz;
      const u = l2 > 0 ? clamp01(((x - ax) * sx + (z - az) * sz) / l2) : 0;
      const qx = x - ax - sx * u, qz = z - az - sz * u;
      // Filtro barato pelo quadrado, com folga; a distância exata só para quem pode ser o mais perto.
      if (qx * qx + qz * qz > corte2) continue;
      dist = Math.min(dist, hipot(qx, qz));
      corte2 = dist * dist * (1 + 4 * FOLGA_PODA);
    }
  }
  return dist;
}

/**
 * N6: o brejo das baixadas de passagem no ponto (0..1): o chão até ~20 cm
 * acima do nível delas, dentro do alcance — o banhado onde o junco e a
 * taboa nascem (no brejo e na volta da lagoa). `original` é o relevo sem a
 * água dali; sem ele (NaN), é calculado se alguma passagem o ler.
 */
export function brejoDePassagem(x: number, z: number, semente: number, base: BaseRelevo, original = Number.NaN): number {
  let v = 0;
  for (const b of baciasNoPonto(x, z, semente, base)) {
    for (const rr of b.rios) {
      if (!rr.passagens.length || !naCaixa(rr.caixa, x, z, x, z)) continue;
      for (const pa of rr.passagens) {
        if (!naCaixa(pa.caixa, x, z, x, z)) continue;
        if (Number.isNaN(original)) original = base(x, z, semente);
        const baixo = 1 - smoothstep(0.05, 0.25, original - pa.nivel);
        if (baixo <= 0) continue;
        // Na planície o brejo fica no alcance (a faixa em que o aterro some é
        // encosta, não banhado: longe da água não há banhado, R4).
        const d = distanciaAoTrecho(pa, x, z);
        const peso = pa.aberta
          ? 1 - smoothstep(Math.min(pa.alcance - 0.5, Math.max(pa.alcance - 2, pa.beira + 2)), pa.alcance, d)
          : 1 - smoothstep(pa.alcance, pa.alcance + pa.banda, d);
        v = Math.max(v, baixo * peso);
      }
    }
  }
  return v;
}

/** Monte binário mínimo de (custo, índice) para o caminho do vale. */
class MonteMin {
  private k: number[] = [];
  private v: number[] = [];
  get vazio(): boolean { return this.k.length === 0; }
  push(custo: number, i: number): void {
    const k = this.k, v = this.v;
    let j = k.length;
    k.push(custo); v.push(i);
    while (j > 0) {
      const p = (j - 1) >> 1;
      if (k[p] <= custo) break;
      k[j] = k[p]; v[j] = v[p];
      j = p;
    }
    k[j] = custo; v[j] = i;
  }
  pop(): number {
    const k = this.k, v = this.v;
    const topo = v[0];
    const ck = k.pop() as number, cv = v.pop() as number;
    if (k.length > 0) {
      let j = 0;
      for (;;) {
        const a = 2 * j + 1, b = a + 1;
        let m = j, km = ck;
        if (a < k.length && k[a] < km) { m = a; km = k[a]; }
        if (b < k.length && k[b] < km) { m = b; km = k[b]; }
        if (m === j) break;
        k[j] = k[m]; v[j] = v[m];
        j = m;
      }
      k[j] = ck; v[j] = cv;
    }
    return topo;
  }
}

/**
 * N6 (rio no vale, 2026-12-13): grade (u) do caminho de menor custo pelo
 * relevo, o custo de cada u de altura acima do destino por u de caminho (puxa
 * a linha para o fundo do vale) e o de cada u que ela sobe no sentido da
 * corrente (em u de caminho: contorna o espigão em vez de cortá-lo).
 */
const PASSO_VALE = 4;
const CUSTO_ALTURA = 0.8;
const CUSTO_SUBIDA = 30;
/** MA2: na montanha, o custo (por u de caminho) de cada u que o ponto passa do chão a `ALCANCE_ESPIGAO` passos da grade em volta. */
const CUSTO_ESPIGAO = 40;
const ALCANCE_ESPIGAO = 3;
/** MA2: quanto a mais custa atravessar a pedra dura, e o tamanho (u) das manchas dela. */
const PEDRA_DURA = 1.5;
const PEDRA_ESCALA = 17;
const S_PEDRA_DURA = 61657;
/** N6: média móvel da espinha (±pontos de `PASSO_RIO`) e quantas passadas. */
const JANELA_ESPINHA = 3;
const PASSADAS_ESPINHA = 3;

/**
 * N6: a espinha do vale — o caminho da nascente ao destino que mais desce e
 * menos sobe pelo relevo (Dijkstra numa grade de `PASSO_VALE` u, do destino
 * até a nascente, lendo o chão só das células que visita), reamostrado a
 * `PASSO_RIO` e suavizado. Fica na bacia e, no afluente, longe do rio
 * principal até perto da confluência. `null` se não houver caminho.
 */
function espinhaDoVale(
  n: Nascente, dest: Destino, gx: number, gz: number, semente: number, base: BaseRelevo, principal: Rio | null,
): Float64Array | null {
  const L = hipot(dest.x - n.x, dest.z - n.z);
  const M = Math.max(24, 0.35 * L);
  const ox = Math.min(n.x, dest.x) - M, oz = Math.min(n.z, dest.z) - M;
  const nx = Math.ceil((Math.abs(dest.x - n.x) + 2 * M) / PASSO_VALE) + 1;
  const nz = Math.ceil((Math.abs(dest.z - n.z) + 2 * M) / PASSO_VALE) + 1;
  const total = nx * nz;
  const h = new Float64Array(total).fill(Number.NaN);
  const folga = principal ? principal.raio1 + 4 : 0;
  const indice = (x: number, z: number): number =>
    Math.min(nx - 1, Math.max(0, Math.round((x - ox) / PASSO_VALE))) +
    nx * Math.min(nz - 1, Math.max(0, Math.round((z - oz) / PASSO_VALE)));
  const iDest = indice(dest.x, dest.z), iFonte = indice(n.x, n.z);
  const altura = (i: number): number => {
    let v = h[i];
    if (!Number.isNaN(v)) return v;
    const px = ox + (i % nx) * PASSO_VALE, pz = oz + Math.floor(i / nx) * PASSO_VALE;
    if (i !== iDest && i !== iFonte && !cabeNaBacia(px, pz, gx, gz, semente)) v = Infinity;
    else if (principal && i !== iDest && hipot(px - dest.x, pz - dest.z) > folga + 2 * PASSO_VALE &&
      pontoNoRio(principal, px, pz, folga).distancia < folga) v = Infinity;
    else v = base(px, pz, semente);
    h[i] = v;
    return v;
  };
  // MA2: na montanha, andar por cima de um espigão (mais alto que o chão em volta) custa caro: o rio procura a dobra da encosta.
  // A pedra mais dura ou mais mole (`desvios`) faz o rio dar voltas mesmo na encosta lisa.
  // Cada célula responde uma vez: as oito vizinhas dela perguntam o mesmo.
  const cristas = new Float64Array(total).fill(Number.NaN), desvios = new Float64Array(total).fill(1);
  const espigao = (i: number, hi: number): number => {
    const cx = i % nx, cz = Math.floor(i / nx), k = ALCANCE_ESPIGAO;
    if (cx < k || cz < k || cx >= nx - k || cz >= nz - k) return 0;
    const peso = pesoDaMontanha(ox + cx * PASSO_VALE, oz + cz * PASSO_VALE, semente);
    if (peso <= 0) return 0;
    desvios[i] = 1 + peso * PEDRA_DURA * smoothstep(0.35, 0.65, ruidoValor((ox + cx * PASSO_VALE) / PEDRA_ESCALA, (oz + cz * PASSO_VALE) / PEDRA_ESCALA, salPedra));
    let soma = 0, n = 0;
    for (const j of [i - k, i + k, i - k * nx, i + k * nx]) {
      const a = altura(j);
      if (Number.isFinite(a)) { soma += a; n++; }
    }
    return n ? peso * CUSTO_ESPIGAO * Math.max(0, hi - soma / n) : 0;
  };
  const salPedra = sal(S_PEDRA_DURA, semente);
  const custo = new Float64Array(total).fill(Infinity);
  const anterior = new Int32Array(total).fill(-1);
  const feito = new Uint8Array(total);
  const monte = new MonteMin();
  custo[iDest] = 0;
  monte.push(0, iDest);
  while (!monte.vazio) {
    const u = monte.pop();
    if (feito[u]) continue;
    feito[u] = 1;
    if (u === iFonte) break;
    const hu = altura(u);
    const ux = u % nx, uz = Math.floor(u / nx);
    for (let dz = -1; dz <= 1; dz++) {
      for (let dx = -1; dx <= 1; dx++) {
        if (!dx && !dz) continue;
        const vx = ux + dx, vz = uz + dz;
        if (vx < 0 || vz < 0 || vx >= nx || vz >= nz) continue;
        const v = vx + vz * nx;
        if (feito[v]) continue;
        const hv = altura(v);
        if (!Number.isFinite(hv)) continue;
        // A água corre de `v` para `u`: subir de `hv` a `hu` custa caro.
        const len = PASSO_VALE * (dx && dz ? Math.SQRT2 : 1);
        if (cristas[v] !== cristas[v]) cristas[v] = espigao(v, hv);
        const c = custo[u] + len * (1 + CUSTO_ALTURA * Math.max(0, 0.5 * (hu + hv) - dest.nivel) + cristas[v]) * desvios[v] +
          CUSTO_SUBIDA * Math.max(0, hu - hv);
        if (c < custo[v]) {
          custo[v] = c;
          anterior[v] = u;
          monte.push(c, v);
        }
      }
    }
  }
  if (!feito[iFonte]) return null;
  const bruto: number[] = [n.x, n.z];
  for (let i = anterior[iFonte]; i !== -1 && i !== iDest; i = anterior[i]) {
    bruto.push(ox + (i % nx) * PASSO_VALE, oz + Math.floor(i / nx) * PASSO_VALE);
  }
  bruto.push(dest.x, dest.z);
  // Reamostra a `PASSO_RIO` pelo caminho.
  let comp = 0;
  for (let i = 2; i < bruto.length; i += 2) comp += hipot(bruto[i] - bruto[i - 2], bruto[i + 1] - bruto[i - 1]);
  const m = Math.max(2, Math.round(comp / PASSO_RIO));
  let pts = new Float64Array((m + 1) * 2);
  let seg = 0, acc = 0;
  for (let k = 0; k <= m; k++) {
    const alvo = (comp * k) / m;
    for (;;) {
      const l = hipot(bruto[seg * 2 + 2] - bruto[seg * 2], bruto[seg * 2 + 3] - bruto[seg * 2 + 1]);
      if (acc + l >= alvo || seg * 2 + 4 >= bruto.length) {
        const t = l > 0 ? clamp01((alvo - acc) / l) : 0;
        pts[k * 2] = bruto[seg * 2] + (bruto[seg * 2 + 2] - bruto[seg * 2]) * t;
        pts[k * 2 + 1] = bruto[seg * 2 + 1] + (bruto[seg * 2 + 3] - bruto[seg * 2 + 1]) * t;
        break;
      }
      acc += l;
      seg++;
    }
  }
  // Suaviza (média móvel, pontas fixas): os degraus de 45° da grade somem.
  for (let p = 0; p < PASSADAS_ESPINHA; p++) {
    const novo = pts.slice();
    for (let k = 1; k < m; k++) {
      const w = Math.min(JANELA_ESPINHA, k, m - k);
      let sx = 0, sz = 0;
      for (let j = k - w; j <= k + w; j++) { sx += pts[j * 2]; sz += pts[j * 2 + 1]; }
      novo[k * 2] = sx / (2 * w + 1);
      novo[k * 2 + 1] = sz / (2 * w + 1);
    }
    pts = novo;
  }
  return pts;
}

/**
 * N6: onda do meandro em larguras do rio (sorteada por rio), quanto da onda
 * vira amplitude no trecho plano e livre, e a assimetria da curva (`φ(θ) = θ
 * + κ(1 − cos 2θ)/2`: o ápice de cada curva anda rio acima, como no meandro
 * de verdade, e a fase continua cruzando o zero em múltiplos de π).
 */
const ONDA_MEANDRO: readonly [number, number] = [10, 14];
const FRACAO_MEANDRO = 0.17;
const ASSIMETRIA = 0.3;
/** N6: altura (u) acima do fundo que marca a encosta do vale (o meandro cabe no fundo). */
const RELEVO_VALE = 0.5;
/** N6: distâncias (u) ao lado da espinha onde se procura a encosta. */
const AMOSTRAS_VALE = [1.5, 3, 5, 8, 12, 16, 22];
const S_ONDA = 13171;
const S_CURVA = 13177;

/**
 * Linha do rio sobre a espinha do vale (N6): o meandro é a deflexão lateral
 * da espinha (`desvio`, pela normal), com onda de `ONDA_MEANDRO` larguras do
 * rio ali (curvas curtas no riacho, longas no rio largo), assimétrica, com
 * cada curva de um tamanho, e amplitude que cabe no fundo do vale (vale
 * estreito, rio quase reto), cai no declive e não passa do raio de curva da
 * espinha (não cruza a si mesma).
 *
 * Na nascente o meandro nasce do zero (envelope). Na foz (A5, 2026-12-11) ele
 * NÃO morre: a fase desliza suavemente no último 1,5 comprimento de onda até
 * cruzar o zero exatamente no destino, então o rio chega serpenteando, com
 * tangente contínua e entrada oblíqua. Perto do destino a linha só se
 * aproxima dele (entra na água e não sai) e não vira mais que
 * `FOZ_VIRADA_MAX` por segmento; se falhar, só a amplitude de chegada
 * encolhe. Se um ponto sair da bacia (ou encostar no rio principal, para o
 * afluente), a amplitude toda encolhe até caber; sem caber, `null` (a não ser
 * com `forcar`).
 */
function linhaPelaEspinha(
  espinha: Float64Array, n: Nascente, dest: Destino, gx: number, gz: number,
  semente: number, base: BaseRelevo, salRio: number, principal: Rio | null, forcar: boolean,
): { pontos: Float64Array; fino: Float64Array; n1: number } | null {
  const ne = espinha.length / 2 - 1;
  const arco = arcoDaLinha(espinha);
  const Ls = arco[ne];
  const n1 = Math.max(2, Math.ceil(Ls / PASSO_RIO));
  const nf = n1 * FINO;
  // A espinha amostrada na linha fina: ponto, tangente e arco.
  const ex = new Float64Array(nf + 1), ez = new Float64Array(nf + 1);
  const tx = new Float64Array(nf + 1), tz = new Float64Array(nf + 1);
  const tangente = (k: number): [number, number] => {
    const a = Math.max(0, k - 1), b = Math.min(ne, k + 1);
    const dx = espinha[b * 2] - espinha[a * 2], dz = espinha[b * 2 + 1] - espinha[a * 2 + 1];
    const l = hipot(dx, dz) || 1;
    return [dx / l, dz / l];
  };
  let k = 0;
  for (let j = 0; j <= nf; j++) {
    const a = (Ls * j) / nf;
    while (k < ne - 1 && arco[k + 1] < a) k++;
    const l = arco[k + 1] - arco[k];
    const t = l > 0 ? clamp01((a - arco[k]) / l) : 0;
    ex[j] = espinha[k * 2] + (espinha[k * 2 + 2] - espinha[k * 2]) * t;
    ez[j] = espinha[k * 2 + 1] + (espinha[k * 2 + 3] - espinha[k * 2 + 1]) * t;
    const [ax, az] = tangente(k), [bx, bz] = tangente(k + 1);
    const mx = ax + (bx - ax) * t, mz = az + (bz - az) * t;
    const ml = hipot(mx, mz) || 1;
    tx[j] = mx / ml;
    tz[j] = mz / ml;
  }
  // Fundo do vale em cada ponto de 2 u: a meia largura (u) até a encosta
  // (`RELEVO_VALE` acima do chão da espinha), a menor dos dois lados.
  const livre = new Float64Array(n1 + 1);
  const chaoEsp = new Float64Array(n1 + 1);
  for (let i = 0; i <= n1; i++) {
    const j = i * FINO;
    const h0 = base(ex[j], ez[j], semente);
    chaoEsp[i] = h0;
    let w = Infinity;
    for (const lado of [-1, 1]) {
      let e = AMOSTRAS_VALE[AMOSTRAS_VALE.length - 1];
      let antes = 0;
      for (const d of AMOSTRAS_VALE) {
        const sobe = base(ex[j] - tz[j] * d * lado, ez[j] + tx[j] * d * lado, semente) - h0;
        if (sobe > RELEVO_VALE) {
          e = antes + (d - antes) * 0.5;
          break;
        }
        antes = d;
      }
      w = Math.min(w, e);
    }
    livre[i] = w;
  }
  const media = (v: Float64Array, janela: number): Float64Array => {
    const o = new Float64Array(v.length);
    for (let i = 0; i < v.length; i++) {
      let s = 0, c = 0;
      for (let j = Math.max(0, i - janela); j <= Math.min(v.length - 1, i + janela); j++) { s += v[j]; c++; }
      o[i] = s / c;
    }
    return o;
  };
  const livreM = media(livre, 3);
  const raio0 = raioNaNascente(dest);
  const salO = sal(S_ONDA, semente) + salRio * 31;
  const salC = sal(S_CURVA, semente) + salRio * 37;
  const K = ONDA_MEANDRO[0] + (ONDA_MEANDRO[1] - ONDA_MEANDRO[0]) * hash2(salRio, 2, sal(S_MEANDRO, semente));
  const kappa = ASSIMETRIA * (0.7 + 0.3 * hash2(salRio, 1, sal(S_MEANDRO, semente)));
  const limite = dest.afluente ? Math.min(12, Ls * 0.09) : Math.min(28, Ls * 0.16);
  const onda = new Float64Array(nf + 1), teta = new Float64Array(nf + 1), amp = new Float64Array(nf + 1);
  teta[0] = hash2(salRio, 3, sal(S_FASE, semente)) * Math.PI * 2;
  for (let j = 0; j <= nf; j++) {
    const s = j / nf, a = (Ls * j) / nf;
    const meia = Math.max(MEIA_LAMINA_MIN, (raio0 + (dest.raioFoz - raio0) * s ** CRESCIMENTO) * AGUA_NO_RAIO);
    onda[j] = K * 2 * meia * (0.8 + 0.4 * ruidoValor(a / 30, 0.5, salO));
    if (j > 0) teta[j] = teta[j - 1] + (Math.PI * 2 * (Ls / nf)) / (0.5 * (onda[j] + onda[j - 1]));
  }
  for (let j = 0; j <= nf; j++) {
    const i = Math.min(n1 - 1, Math.floor(j / FINO)), u = j / FINO - i;
    // Declive do chão da espinha (±10 u): encosta íngreme, rio mais reto.
    const a = Math.max(0, i - 5), b = Math.min(n1, i + 5);
    const declive = Math.abs(chaoEsp[a] - chaoEsp[b]) / Math.max(1, (b - a) * (Ls / n1));
    const meia = Math.max(MEIA_LAMINA_MIN, (raio0 + (dest.raioFoz - raio0) * (j / nf) ** CRESCIMENTO) * AGUA_NO_RAIO);
    const cabe = Math.max(0, livreM[i] + (livreM[i + 1] - livreM[i]) * u - meia - 0.5);
    // Raio de curva da espinha (±4 u): o desvio não passa de 0,6 dele.
    const ja = Math.max(0, j - 2 * FINO), jb = Math.min(nf, j + 2 * FINO);
    const ang = Math.acos(Math.max(-1, Math.min(1, tx[ja] * tx[jb] + tz[ja] * tz[jb])));
    const raioCurva = ang > 1e-6 ? ((jb - ja) * (Ls / nf)) / ang : Infinity;
    // Cada curva de um tamanho: ruído na escala de meia onda (θ/π).
    const cada = 0.6 + 0.8 * ruidoValor(teta[j] / Math.PI, 0.5, salC);
    amp[j] = Math.min(FRACAO_MEANDRO * onda[j] * (1 - 0.7 * smoothstep(0.01, 0.06, declive)) * cada,
      cabe, 0.6 * raioCurva, limite);
  }
  const amps = media(amp, FINO * 2);
  // Na foz, a fase recua até o múltiplo de π logo abaixo ao longo do último
  // 1,5 comprimento de onda: o desvio zera no destino com inclinação.
  const total = teta[nf];
  const ajuste = Math.floor(total / Math.PI) * Math.PI - total;
  const zona = Math.min(0.5 * Ls, 1.5 * onda[nf]);
  const pontos = new Float64Array((n1 + 1) * 2);
  const fino = new Float64Array((nf + 1) * 2);
  const folgaPrincipal = principal ? principal.raio1 + 4 : 0;
  const perto = dest.margem + FOZ_APROXIMACAO;
  const boca = dest.margem + (dest.afluente ? FOZ_TRANSICAO_AFLUENTE : FOZ_TRANSICAO) + FOZ_APROXIMACAO;
  const cosVirada = Math.cos(FOZ_VIRADA_MAX * Math.PI / 180);
  // Falha na boca (aproximação ou joelho) encolhe só a amplitude de chegada
  // (`fim`); falha no resto (bacia, rio principal) encolhe a amplitude toda.
  let escala = 1, fim = FOZ_AMPLITUDE, encolhidas = 0;
  /** Deflexão lateral no ponto `j` da linha fina com a amplitude atual. */
  const desvio = (j: number): number => {
    if (j >= nf) return 0;
    const a = (Ls * j) / nf;
    const w = smoothstep(0, 1, (a - (Ls - zona)) / zona);
    const nasce = smoothstep(0, 1, a / (0.75 * onda[j]));
    const th = teta[j] + ajuste * w;
    const fi = th + kappa * (1 - Math.cos(2 * th)) / 2;
    return escala * amps[j] * nasce * Math.sin(fi) * (1 - (1 - fim) * w);
  };
  let ok = false;
  for (let tentativa = 0; tentativa < 12; tentativa++) {
    let falha: 'resto' | 'boca' | null = null;
    for (let j = 0; j <= nf; j++) {
      const lado = desvio(j);
      fino[j * 2] = ex[j] - tz[j] * lado;
      fino[j * 2 + 1] = ez[j] + tx[j] * lado;
    }
    // A linha anda sempre para a frente sobre a espinha: não volta nem cruza.
    for (let j = 0; j < nf && !falha; j++) {
      if ((fino[j * 2 + 2] - fino[j * 2]) * tx[j] + (fino[j * 2 + 3] - fino[j * 2 + 1]) * tz[j] <= 0) falha = 'resto';
    }
    let antes = Infinity;
    for (let i = 0; i <= n1 && !falha; i++) {
      const s = i / n1;
      const px = fino[i * FINO * 2], pz = fino[i * FINO * 2 + 1];
      pontos[i * 2] = px;
      pontos[i * 2 + 1] = pz;
      if (i > 0 && i < n1 && !cabeNaBacia(px, pz, gx, gz, semente)) falha = 'resto';
      const d = hipot(px - dest.x, pz - dest.z);
      if (!falha && principal && (s < 0.85 || d > perto)) {
        // Longe da foz, folga do rio principal; no trecho final, chega em
        // ângulo (≥ 30°), sem correr rente a ele por cima do leito dele.
        const q = pontoNoRio(principal, px, pz).distancia;
        if (s < 0.85 && q < folgaPrincipal) falha = 'resto';
        else if (s >= 0.85 && q < Math.min(folgaPrincipal, 0.5 * d)) falha = 'boca';
      }
      // Perto da boca, só se aproxima: cruza a margem do destino uma vez.
      // (+1: a margem do principal ainda engrossa com afluentes de cima, A8.)
      if (antes < perto + (principal ? 1 : 0) && d >= antes) falha = falha ?? 'boca';
      antes = d;
    }
    // Sem joelho na boca: nenhuma virada brusca onde a margem abre.
    for (let i = 1; i < n1 && !falha; i++) {
      if (hipot(pontos[i * 2] - dest.x, pontos[i * 2 + 1] - dest.z) >= boca) continue;
      const ax = pontos[i * 2] - pontos[i * 2 - 2], az = pontos[i * 2 + 1] - pontos[i * 2 - 1];
      const bx = pontos[i * 2 + 2] - pontos[i * 2], bz = pontos[i * 2 + 3] - pontos[i * 2 + 1];
      if (ax * bx + az * bz < cosVirada * hipot(ax, az) * hipot(bx, bz)) falha = 'boca';
    }
    if (!falha) {
      ok = true;
      break;
    }
    if (falha === 'boca' && fim > 0.2) fim *= 0.6;
    else escala = ++encolhidas >= 6 ? 0 : escala * 0.6;
  }
  if (!ok && !forcar) return null;
  for (let i = 0; i <= n1; i++) {
    pontos[i * 2] = fino[i * FINO * 2];
    pontos[i * 2 + 1] = fino[i * FINO * 2 + 1];
  }
  // Pontas exatas (sem resíduo de ponto flutuante): a foz do afluente é
  // literalmente um ponto do rio principal; a linha fina contém os pontos.
  pontos[0] = fino[0] = n.x;
  pontos[1] = fino[1] = n.z;
  pontos[n1 * 2] = fino[nf * 2] = dest.x;
  pontos[n1 * 2 + 1] = fino[nf * 2 + 1] = dest.z;
  return { pontos, fino, n1 };
}

/**
 * R5: laje de pedra por ponto (0..1). A água com força na serra lava o solo
 * e deixa a rocha à vista na margem e no leito: o declive médio do nível em
 * ±`JANELA_LAJE` pontos vezes a serra; a garganta é toda laje. Nada no olho
 * d'água (os 2 primeiros pontos); nos pontos marcados em `fora` (as baixadas
 * de passagem e a volta delas), só a garganta.
 */
function lajeDoRio(
  pontos: Float64Array, niveis: Float64Array, serras: Float64Array, garganta: Float32Array, fora: Uint8Array,
): Float32Array {
  const n = niveis.length - 1;
  const laje = new Float32Array(n + 1);
  for (let i = 2; i <= n; i++) {
    laje[i] = garganta[i];
    if (fora[i]) continue;
    const a = Math.max(0, i - JANELA_LAJE), b = Math.min(n, i + JANELA_LAJE);
    let caminho = 0;
    for (let k = a; k < b; k++) caminho += hipot(pontos[k * 2 + 2] - pontos[k * 2], pontos[k * 2 + 3] - pontos[k * 2 + 1]);
    const declive = caminho > 0 ? (niveis[a] - niveis[b]) / caminho : 0;
    const serra = smoothstep(LAJE_SERRA[0], LAJE_SERRA[1], serras[i]);
    laje[i] = Math.max(garganta[i], serra * smoothstep(LAJE_DECLIVE[0], LAJE_DECLIVE[1], declive));
  }
  return laje;
}

/**
 * R5: quedinhas d'água na laje (degrau e poço). Na rocha o rio não desce em
 * rampa: corre num poço de nível único e cai de uma vez na borda da laje
 * seguinte. Cada poço vai do ponto depois de uma queda até onde o nível
 * original já desceu a altura sorteada (`QUEDA_ALVO`) ou até `POCO_MAX`
 * pontos, e fica no nível do FIM dele — o nível só desce (nunca acima do
 * original nem subindo): a queda na entrada do poço leva toda a descida
 * dele. Nada na baixada de passagem (`parada`: o nível dela é o da água
 * parada). Muda `niveis` no lugar e devolve a altura de cada queda por segmento.
 */
function quedasDoRio(
  pontos: Float64Array, niveis: Float64Array, laje: Float32Array, noDestino: Uint8Array, parada: Uint8Array,
  ateMargem: Float64Array, semente: number,
): Float32Array {
  const n = niveis.length - 1;
  const queda = new Float32Array(n);
  const s0 = sal(S_QUEDA, semente);
  // Caminho desde a nascente, para o olho d'água.
  let desdeOlho = 0;
  const longe = new Uint8Array(n + 1);
  for (let i = 1; i <= n; i++) {
    desdeOlho += hipot(pontos[i * 2] - pontos[i * 2 - 2], pontos[i * 2 + 1] - pontos[i * 2 - 1]);
    longe[i] = desdeOlho >= QUEDA_LONGE && ateMargem[i] >= QUEDA_LONGE && !noDestino[i] && !parada[i] ? 1 : 0;
  }
  const naLaje = (i: number): boolean => i <= n && longe[i] === 1 && laje[i] >= 0.5;
  let p = 1;
  while (p < n) {
    if (!naLaje(p)) { p++; continue; }
    const alvo = QUEDA_ALVO[0] + (QUEDA_ALVO[1] - QUEDA_ALVO[0]) *
      hash2(Math.floor(pontos[p * 2]), Math.floor(pontos[p * 2 + 1]), s0);
    let e = p;
    while (e + 1 < n && naLaje(e + 1) && e - p + 1 < POCO_MAX && niveis[p - 1] - niveis[e + 1] <= alvo) e++;
    const h = niveis[p - 1] - niveis[e];
    if (h < QUEDA_MIN || h > QUEDA_MAX) { p = e + 1; continue; }
    for (let k = p; k <= e; k++) niveis[k] = niveis[e];
    queda[p - 1] = h;
    p = e + 1;
  }
  return queda;
}

/**
 * MA2: os pequenos lagos do alto. Onde o rio atravessa um platô ele alarga em
 * lago: um trecho plano, no nível da soleira, que o próprio rio enche e por
 * onde sai. O lugar é o que pede menos corte: baixo o bastante para os dois
 * lados ficarem acima da água, sem cavar mais que `LAGO_ALTO_CORTE`. Muda
 * `niveis` e `raios` e devolve quanto (0..1) cada ponto é lago.
 */
function lagosDoAlto(
  pontos: Float64Array, niveis: Float64Array, raios: Float64Array, montes: Float64Array, noDestino: Uint8Array,
  ateMargem: Float64Array, semente: number, base: BaseRelevo,
): Float32Array {
  const n = niveis.length - 1, lago = new Float32Array(n + 1), s0 = sal(S_LAGO_ALTO, semente);
  for (let q = 0; q < LAGOS_ALTO_CHANCE.length; q++) {
    const R = LAGO_ALTO_RAIO[0] + (LAGO_ALTO_RAIO[1] - LAGO_ALTO_RAIO[0]) * hash2(Math.floor(pontos[0]) + q, Math.floor(pontos[1]), s0);
    if (hash2(Math.floor(pontos[0]) + q, Math.floor(pontos[1]), s0 + 1) >= LAGOS_ALTO_CHANCE[q]) continue;
    const L = R * (1 + 0.8 * hash2(Math.floor(pontos[0]) + q, Math.floor(pontos[1]), s0 + 2));
    const w = Math.ceil(L / PASSO_RIO), lados = new Float64Array(n + 1).fill(Number.NaN);
    const lado = (j: number): number => {
      if (Number.isNaN(lados[j])) lados[j] = beiraMaisBaixa(pontos, j, R, semente, base);
      return lados[j];
    };
    let melhor = -1, nota = Infinity, nivel = 0;
    for (let i = w + 1; i + w <= n; i++) {
      const a = i - w, b = i + w;
      if (montes[a] < 0.8 || montes[b] < 0.8 || noDestino[b] || ateMargem[b] < R + LAGO_ALTO_LONGE ||
        somaDaMontanha(pontos[i * 2], pontos[i * 2 + 1], semente) < LAGO_ALTO_SOMA) continue;
      // Longe do lago já posto, e num trecho quase reto: na curva o círculo se dobraria sobre o rio.
      let livre = hipot(pontos[b * 2] - pontos[a * 2], pontos[b * 2 + 1] - pontos[a * 2 + 1]) > 0.85 * (b - a) * PASSO_RIO;
      for (let j = Math.max(0, a - LAGO_ALTO_LONGE); livre && j <= Math.min(n, b + LAGO_ALTO_LONGE); j++) livre = lago[j] === 0;
      if (!livre || niveis[a] - niveis[b] > LAGO_ALTO_CORTE) continue;
      let baixo = niveis[b];
      for (let j = a; j <= b; j++) baixo = Math.min(baixo, lado(j) - LAGO_ALTO_FOLGA);
      const corte = niveis[a] - baixo;
      // Entre dois platôs parecidos, o mais alto.
      const v = corte - 2 * (i < n / 2 ? 1 : 0);
      if (corte <= LAGO_ALTO_CORTE && v < nota) { nota = v; melhor = i; nivel = baixo; }
    }
    if (melhor < 0) continue;
    for (let j = melhor - w; j <= n; j++) {
      niveis[j] = Math.min(niveis[j], nivel);
      if (j > melhor + w) { if (niveis[j] < nivel) break; continue; }
      const meia = R * Math.sqrt(Math.max(0, 1 - ((j - melhor) * PASSO_RIO / L) ** 2));
      raios[j] = Math.max(raios[j], meia / AGUA_NO_RAIO);
      lago[j] = Math.max(1e-3, smoothstep(0.3, 0.75, meia / R));
    }
  }
  return lago;
}

/**
 * MA2: as cachoeiras da montanha. O perfil vira degraus: poço de nível único e
 * queda, como `quedasDoRio`, com a altura da decisão do operador — muitas
 * pequenas e, em parte dos rios, uma média no trecho que mais desce. O poço
 * fica no nível do FIM dele: o rio cava, nunca sobe. Muda `niveis` e `raios`
 * (o poço ao pé da queda é mais largo) e escreve em `queda`.
 */
function cachoeirasDoRio(
  pontos: Float64Array, niveis: Float64Array, raios: Float64Array, montes: Float64Array, noDestino: Uint8Array,
  ateMargem: Float64Array, semente: number, lago: Float32Array, queda: Float32Array,
): void {
  const n = niveis.length - 1, s0 = sal(S_CACHOEIRA, semente);
  const sorteio = (i: number, q: number): number => hash2(Math.floor(pontos[i * 2]) + q * 7919, Math.floor(pontos[i * 2 + 1]), s0);
  const pode = (i: number): boolean => i > NASCENTE_LONGE && i <= n && lago[i] === 0 && montes[i] > 0.6 && !noDestino[i] && ateMargem[i] >= 2 * CACHOEIRA_LONGE;
  const cair = (p: number, e: number): void => {
    const alto = niveis[p - 1], h = alto - niveis[e];
    // A prumo: o desnível inteiro cai num segmento só, e o resto do trecho é o poço.
    for (let k = p; k <= e; k++) niveis[k] = niveis[e];
    queda[p - 1] = h;
    // A borda, a cortina e o poço ao pé são mais largos que o rio dali; onde ele passa apertado, só o poço.
    const aperta = passaApertado(raios[p - 1] * AGUA_NO_RAIO, h);
    const meia = Math.min(QUEDA_MEIA[1], QUEDA_MEIA[0] + 0.12 * h) / AGUA_NO_RAIO;
    const fim = p + 2 + Math.floor(h / 6);
    for (let k = Math.max(1, p - 2); k <= Math.min(n, fim); k++) {
      if (lago[k] === 0) raios[k] = Math.max(raios[k], aperta && k < p ? APERTADO[0] / AGUA_NO_RAIO : meia * (k === p - 2 || k === fim ? 0.75 : k >= p ? 1.25 : 1));
    }
  };
  // A nascente brota ao pé do degrau dela, não no meio da parede.
  if (montes[0] > 0.6) niveis[0] = Math.min(niveis[0], niveis[1] + NASCENTE_DESCE);
  // A média: onde o rio mais desce em `MEDIA_POCO` pontos.
  let media = -1;
  if (sorteio(0, 1) < CHANCE_MEDIA) {
    let maior: number = MEDIA_ALTA[0];
    // `soltos`: pontos seguidos, até o último da queda, em que ela pode ficar.
    for (let i = 1, soltos = 0; i + MEDIA_POCO <= n; i++) {
      soltos = pode(i + MEDIA_POCO - 1) ? soltos + 1 : 0;
      const desce = niveis[i - 1] - niveis[i + MEDIA_POCO - 1];
      if (desce > maior && desce <= MEDIA_ALTA[1] && soltos >= MEDIA_POCO) { maior = desce; media = i; }
    }
  }
  for (let p = 1; p < n;) {
    if (p === media) { cair(p, p + MEDIA_POCO - 1); p += MEDIA_POCO; continue; }
    if (lago[p] > 0 && lago[p - 1] === 0) {
      // O rio cai no lago pela borda de cima, se ela é um degrau.
      let e = p;
      while (e < n && lago[e + 1] > 0) e++;
      if (niveis[p - 1] - niveis[p] >= 0.5) cair(p, e);
      p = e + 1;
      continue;
    }
    if (!pode(p)) { p++; continue; }
    const alvo = PEQUENA_ALTA[0] + (PEQUENA_ALTA[1] - PEQUENA_ALTA[0]) * sorteio(p, 0) ** 1.6;
    let e = p;
    while (e + 1 < n && e + 1 !== media && pode(e + 1) && e - p + 1 < PEQUENA_POCO && (e - p < POCO_MENOR || niveis[p - 1] - niveis[e + 1] <= alvo)) e++;
    // O trecho manso continua em rampa.
    if (niveis[p - 1] - niveis[e] >= CAI_A_PRUMO) cair(p, e);
    // Depois da queda, às vezes, um trecho de corredeira.
    const solto = Math.floor(CORREDEIRA_PONTOS * Math.max(0, 2 * sorteio(p, 2) - 1));
    for (p = e + 1; p <= e + solto && p !== media && p <= n && lago[p] === 0 && niveis[p - 1] - niveis[p] < CORREDEIRA_DESCE; p++);
  }
  // A quedinha da laje que ficou dentro de um poço ou lago some: ali a água já não cai, e a espuma sairia em água parada.
  for (let i = 0; i < n; i++) queda[i] = Math.min(queda[i], Math.max(0, niveis[i] - niveis[i + 1]));
}

/**
 * R5: saídas da garganta, por lado. A parede dos dois lados prendia o lobo
 * no leito (até 146 u na semente 7): a cada `PASSO_SAIDA` u (mais um sorteio)
 * de garganta, um lado — alternando — vira uma rampa de laje e cascalho
 * grosso (o tálus de uma grota lateral), mansa o bastante para subir a pé.
 */
function saidasDaGarganta(
  pontos: Float64Array, garganta: Float32Array, semente: number,
): Float64Array {
  const n = garganta.length - 1;
  const saida: number[] = [];
  const s0 = sal(S_SAIDA, semente);
  const arco = arcoDaLinha(pontos);
  let lado = hash2(Math.floor(pontos[0]), Math.floor(pontos[1]), s0) < 0.5 ? 0 : 1;
  // A primeira saída vem logo que a parede fica alta (a entrada da garganta
  // ainda é rampa: meio passo).
  let proxima = Infinity;
  for (let i = 0; i <= n; i++) {
    if (garganta[i] < GARGANTA_SAIDA) {
      proxima = Infinity;
      continue;
    }
    if (proxima === Infinity) proxima = arco[i] + PASSO_SAIDA * 0.5;
    if (arco[i] < proxima) continue;
    const a = Math.max(0, i - 1), b = Math.min(n, i + 1);
    const tx = pontos[b * 2] - pontos[a * 2], tz = pontos[b * 2 + 1] - pontos[a * 2 + 1];
    const l = hipot(tx, tz) || 1;
    // Normal do lado: (−tz, tx) aponta para `lado` > 0 (ver `PontoRio.lado`).
    const sinal = lado ? 1 : -1;
    saida.push(pontos[i * 2], pontos[i * 2 + 1], (-tz / l) * sinal, (tx / l) * sinal);
    lado = 1 - lado;
    proxima = arco[i] + PASSO_SAIDA + PASSO_SAIDA_VAR * hash2(Math.floor(pontos[i * 2]), Math.floor(pontos[i * 2 + 1]), s0 + 1);
  }
  return Float64Array.from(saida);
}

/**
 * Linha do rio da nascente ao destino (N6): pela espinha do vale
 * (`espinhaDoVale`) e, se o caminho não existir ou a linha não couber, pela
 * corda reta, como antes da N6. Depois, nível, raio e caixa.
 */
function tracarRio(
  n: Nascente, dest: Destino, gx: number, gz: number,
  semente: number, base: BaseRelevo, salRio: number, principal: Rio | null, tentativa = 0,
): Rio | null {
  const comprimento = hipot(dest.x - n.x, dest.z - n.z);
  if (comprimento < (dest.afluente ? AFLUENTE_MIN : RIO_MIN)) return null;
  const espinha = espinhaDoVale(n, dest, gx, gz, semente, base, principal);
  const linha = (espinha && linhaPelaEspinha(espinha, n, dest, gx, gz, semente, base, salRio, principal, false)) ||
    linhaPelaEspinha(Float64Array.of(n.x, n.z, dest.x, dest.z), n, dest, gx, gz, semente, base, salRio, principal, true);
  if (!linha) return null;
  const { pontos, fino, n1 } = linha;
  const niveis = new Float64Array(n1 + 1);
  let nivel = Infinity, corteMax = 0;
  let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
  const raio0 = raioNaNascente(dest);
  const raios = new Float64Array(n1 + 1);
  const alarga = (dest.afluente ? FOZ_ALARGA_AFLUENTE : FOZ_ALARGA) / AGUA_NO_RAIO;
  const transicao = dest.afluente ? FOZ_TRANSICAO_AFLUENTE : FOZ_TRANSICAO;
  // Caminho de cada ponto até onde a linha cruza a margem do destino (zero
  // dali em diante): a boca abre ao longo do rio, compacta mesmo se a entrada
  // for oblíqua e a linha correr perto da margem.
  const ateMargem = new Float64Array(n1 + 1);
  let cruza = n1;
  for (let i = 1; i <= n1; i++) {
    if (hipot(pontos[i * 2] - dest.x, pontos[i * 2 + 1] - dest.z) < dest.margem) {
      cruza = i;
      break;
    }
  }
  if (cruza > 0) {
    const da = hipot(pontos[cruza * 2 - 2] - dest.x, pontos[cruza * 2 - 1] - dest.z);
    const db = hipot(pontos[cruza * 2] - dest.x, pontos[cruza * 2 + 1] - dest.z);
    const f = da > db ? clamp01((da - dest.margem) / (da - db)) : 1;
    let acc = f * hipot(pontos[cruza * 2] - pontos[cruza * 2 - 2], pontos[cruza * 2 + 1] - pontos[cruza * 2 - 1]);
    for (let i = cruza - 1; i >= 0; i--) {
      ateMargem[i] = acc;
      if (i > 0) acc += hipot(pontos[i * 2] - pontos[i * 2 - 2], pontos[i * 2 + 1] - pontos[i * 2 - 1]);
    }
  }
  let raioMax = 0;
  const chaos = new Float64Array(n1 + 1), alvo = new Float64Array(n1 + 1), tolera = new Float64Array(n1 + 1);
  const serras = new Float64Array(n1 + 1), montes = new Float64Array(n1 + 1);
  const noDestino = new Uint8Array(n1 + 1);
  let baixo = -1, menor = Infinity;
  for (let i = 0; i <= n1; i++) {
    const s = i / n1;
    const px = pontos[i * 2], pz = pontos[i * 2 + 1];
    // Boca em trombeta: (1 − u)² pelo caminho até a margem do destino.
    const u = Math.min(1, ateMargem[i] / transicao);
    raios[i] = raio0 + (dest.raioFoz - raio0) * s ** CRESCIMENTO + alarga * (1 - u) * (1 - u);
    raioMax = Math.max(raioMax, raios[i]);
    const h = base(px, pz, semente);
    // O afluente acompanha o chão já cavado pelo vale do principal: desce pelo
    // flanco até a confluência, sem degrau no último ponto nem lâmina alta
    // sobre o vale (A5).
    const monte = pesoDaMontanha(px, pz, semente);
    chaos[i] = principal ? chaoCortado(principal, h, pontoNoRio(principal, px, pz), undefined, 1, SEM_RECEITA, monte, px, pz) : h;
    alvo[i] = chaos[i] - (i === 0 ? 0.1 : 0.15);
    const beira = monte > 0 ? beiraMaisBaixa(pontos, i, raios[i] * AGUA_NO_RAIO, semente, base) : Infinity;
    if (monte > 0) alvo[i] -= monte * Math.min(CAVA_LADO, Math.max(0, h + FOLGA_LADO - beira));
    montes[i] = monte;
    noDestino[i] = i === n1 || hipot(px - dest.x, pz - dest.z) < dest.raio ? 1 : 0;
    serras[i] = Math.max(monte, smoothstep(SERRA_GARGANTA[0], SERRA_GARGANTA[1], elevacao(px, pz, semente)));
    tolera[i] = ENCHE_PLANO + (ENCHE_SERRA - ENCHE_PLANO) * serras[i];
    menor = Math.min(menor, h);
    if (monte > 0) {
      tolera[i] *= 1 - monte;
      if (h - menor > LOMBADA) baixo = i;
      if (!noDestino[i] && Math.min(h + FOLGA_BAIXO, beira) < dest.nivel - FOLGA_BAIXO) baixo = i;
    }
    x0 = Math.min(x0, px); z0 = Math.min(z0, pz); x1 = Math.max(x1, px); z1 = Math.max(z1, pz);
  }
  // N6: o nível nunca sobe e não corta canal no plano. `cheio` é o menor
  // perfil que não desce sob o alvo (enche cada baixada até a soleira rio
  // abaixo: lagoa ou brejo de passagem); `cortado`, o maior que não passa do
  // alvo (corta cada soleira). O nível fica no cheio enquanto a baixada tem
  // até `tolera` de fundo — muito no plano, quase nada na serra, onde a
  // soleira é cortada em garganta.
  if (baixo >= 0) {
    // MA2: na montanha o rio não atravessa chão mais baixo que o destino dele nem uma lombada: nasce depois do último trecho assim.
    const k = baixo + 1;
    if (tentativa >= 4 || k >= n1) return null;
    return tracarRio({ ...n, x: pontos[k * 2], z: pontos[k * 2 + 1] }, dest, gx, gz, semente, base, salRio, principal, tentativa + 1);
  }
  if (montes.some((m) => m > 0)) cavarVale(alvo, montes);
  const cheio = new Float64Array(n1 + 1);
  cheio[n1] = dest.nivel;
  for (let i = n1 - 1; i >= 0; i--) cheio[i] = noDestino[i] ? dest.nivel : Math.max(alvo[i], cheio[i + 1]);
  // A baixada aberta para os lados (o relevo não sobe ao nível dela) fica
  // cheia: vira planície aluvial aterrada rente ao nível, larga (até o
  // alcance máximo) e com lagoas (`passagensDoRio`). Até 2026-12-13 a
  // soleira era cortada ali, com vale largo, e saía ~1 lagoa por semente.
  let cortado = Infinity;
  for (let i = 0; i <= n1; i++) {
    cortado = Math.min(cortado, alvo[i]);
    const v = Math.min(cheio[i], cortado + tolera[i]);
    nivel = Math.min(nivel, v);
    niveis[i] = noDestino[i] ? dest.nivel : Math.max(nivel, dest.nivel);
  }
  const passagens = noDestino.some((v, i) => !v && niveis[i] > chaos[i] - 0.1 + PASSAGEM_MIN)
    ? passagensDoRio(pontos, fino, niveis, chaos, noDestino, ateMargem, raios, semente, base) : [];
  const garganta = new Float32Array(n1 + 1);
  for (let i = 0; i <= n1; i++) {
    const s = i / n1;
    corteMax = Math.max(corteMax, chaos[i] - Math.max(LEITO_MIN, niveis[i] - profundidade(s, dest.fundo)));
    // N6: garganta = corte além do normal, na serra (a R5 põe a laje de pedra).
    garganta[i] = smoothstep(GARGANTA_CORTE[0], GARGANTA_CORTE[1], alvo[i] - niveis[i]) * serras[i] * (1 - montes[i]);
  }
  // R5: laje de pedra e quedinhas d'água (pelo nível antes das quedas: a
  // garganta continua sendo o corte da N6), depois o corte com os poços.
  // A baixada de passagem (lagoa, brejo) é água parada, não laje.
  const parada = new Uint8Array(n1 + 1);
  for (const pa of passagens) {
    for (let i = Math.max(0, Math.floor(pa.s0 * n1) - 2); i <= Math.min(n1, Math.ceil(pa.s1 * n1) + 2); i++) parada[i] = 1;
  }
  const laje = lajeDoRio(pontos, niveis, serras, garganta, parada);
  const queda = quedasDoRio(pontos, niveis, laje, noDestino, parada, ateMargem, semente);
  let lago: Float32Array | null = null;
  if (montes.some((m) => m > 0)) {
    lago = lagosDoAlto(pontos, niveis, raios, montes, noDestino, ateMargem, semente, base);
    cachoeirasDoRio(pontos, niveis, raios, montes, noDestino, ateMargem, semente, lago, queda);
  }
  for (let i = 0; i <= n1; i++) {
    corteMax = Math.max(corteMax, chaos[i] - Math.max(LEITO_MIN, niveis[i] - profundidade(i / n1, dest.fundo)));
  }
  const saidas = saidasDaGarganta(pontos, garganta, semente);
  // R3: + `ALCANCE_VARZEA`: a faixa da várzea e as poças dela vão além do vale.
  const corte = Math.max(0, corteMax) * VALE_PLANO, naMontanha = montes.some((m) => m > 0) ? FIM_DO_VALE[1] : 0;
  const margem = raioMax * (1 + IRREGULAR_RIO) + ONDA_CURTA + corte + 1 + ALCANCE_VARZEA + Math.max(0, naMontanha - corte - ALCANCE_VARZEA);
  const blocos = blocosDaLinha(fino);
  let caminho = 0;
  for (let i = 1; i <= n1; i++) caminho += hipot(pontos[i * 2] - pontos[i * 2 - 2], pontos[i * 2 + 1] - pontos[i * 2 - 1]);
  const caixa: [number, number, number, number] = [x0 - margem, z0 - margem, x1 + margem, z1 + margem];
  for (const pa of passagens) {
    caixa[0] = Math.min(caixa[0], pa.caixa[0]); caixa[1] = Math.min(caixa[1], pa.caixa[1]);
    caixa[2] = Math.max(caixa[2], pa.caixa[2]); caixa[3] = Math.max(caixa[3], pa.caixa[3]);
  }
  return {
    pontos, niveis, comprimento: caminho, caixa,
    fino, blocos, raios, raio1: dest.raioFoz, fundo1: dest.fundo, afluente: dest.afluente,
    passagens, garganta, serra: Float32Array.from(serras), laje, queda, saidas, lago,
  };
}

/** MA2: 0..1: quanto o ponto `s` do rio é lago do alto. */
function lagoNoRio(r: Rio, s: number): number {
  return r.lago ? interpolaNoRio(r.lago, s) : 0;
}

/** Raio do leito em `s` (0 nascente, 1 destino), interpolado entre os pontos. */
function raioRio(r: Rio, s: number): number {
  return interpolaNoRio(r.raios, s);
}

/** Meia largura (u) da lâmina de um rio de raio `raio` com a margem ondulando ao máximo. */
function beiraLarga(raio: number): number {
  return raio * AGUA_NO_RAIO * (1 + IRREGULAR_RIO) + ONDA_CURTA;
}

/** Raio (u) do leito na nascente: o afluente nasce mais fino. */
function raioNaNascente(dest: Destino): number {
  return dest.afluente ? RAIO_NASCENTE * 0.85 : RAIO_NASCENTE;
}

/** A nascente é rasa (A8: era 0,18); o fundo cresce mais rápido que a largura. */
const PROF_NASCENTE = 0.07;
const PROF_FOZ = 0.3;
/** Fundo máximo da lâmina do rio (o leito de projeto chega a `PROF_FOZ`). */
const PROF_MAX_RIO = 0.35;

/**
 * Fundo do leito sob o nível em `s`: de `PROF_NASCENTE` ao fundo da foz. O
 * afluente chega com o fundo do rio principal na confluência (A5), sem poço
 * mais fundo onde a boca alarga.
 */
function profundidade(s: number, fundo1 = PROF_FOZ): number {
  return PROF_NASCENTE + (fundo1 - PROF_NASCENTE) * Math.sqrt(Math.max(0, s));
}

/**
 * Onda da largura da lâmina e do leito em `(x, z)` (A8), −1..1: ruído de
 * mundo de baixa frequência (comprimentos de ~10 e ~5 u), o mesmo em qualquer
 * chunk. `margem` 0 ou 1 escolhe um de dois campos: cada margem do rio lê o
 * seu e as duas ondulam cada uma a seu modo (o lago lê o 0).
 */
function ondaDaMargem(x: number, z: number, semente: number, margem: number): number {
  const s = sal(S_MARGEM, semente) + margem * 7;
  return 2 * (0.75 * ruidoValor(x / 10, z / 10, s) + 0.25 * ruidoValor(x / 5, z / 5, s + 1)) - 1;
}

/** N2: a onda curta da margem (~3 u) em `(x, z)`, −1..1, a mesma para as duas margens. */
function ondaCurta(x: number, z: number, semente: number): number {
  return 2 * ruidoValor(x / 4, z / 4, sal(S_MARGEM, semente) + 23) - 1;
}

/**
 * N2 (margem que ondula): fator da largura do rio `r` à fração `s`, dadas as
 * ondas da margem (`onda`, −1..1) e a curta (`curta`, −1..1). A amplitude
 * segue a calma do rio: riacho rápido de encosta oscila pouco (±15%), trecho
 * lento e largo oscila mais (±50%) e ganha as reentrâncias da onda curta.
 */
function fatorDoRio(r: Rio, s: number, onda: number, curta: number): number {
  // MA2: o lago do alto é largo: a mesma fração o deformaria demais.
  const calma = calmaDoRio(r, s) * (1 - 0.6 * lagoNoRio(r, s));
  const meia = raioRio(r, s) * AGUA_NO_RAIO;
  return 1 + (IRREGULAR_FIRME + (IRREGULAR_RIO - IRREGULAR_FIRME) * calma) * onda +
    ONDA_CURTA * calma * curta / meia;
}

/** DS11: a que distâncias (u) da beira o chão do lado é medido. */
const MARGEM_LADOS = [2, 4] as const;
/** DS11: pontos (2 u cada) para cada lado da média que alisa a altura, e da que diz o normal do trecho. */
const MARGEM_ALISA = 2;
const MARGEM_NORMAL = 9;
/** DS11: a diferença (u) do normal do trecho em que a margem já anda quase tudo. */
const MARGEM_DIFERENCA = 0.4;
/** DS11: quanto (fração da largura) a margem anda pelo chão, e quanto sobra da onda de ruído. */
const MARGEM_ANDA = 0.42;
const MARGEM_ONDA = 0.4;
/** DS11: por ponto do rio, −1 (o chão do lado sobe: a água recua) a 1 (baixa: ela entra) à direita e à esquerda, e quanto a opção vale ali (0 na montanha). */
const MARGEM_CHAO = new WeakMap<Rio, Float32Array>();

function margemPeloChao(r: Rio, semente: number, base: BaseRelevo): Float32Array {
  let v = MARGEM_CHAO.get(r);
  if (v) return v;
  const n = r.niveis.length, alto = [new Float64Array(n), new Float64Array(n)];
  for (let i = 0; i < n; i++) {
    const a = Math.max(0, i - 1), b = Math.min(n - 1, i + 1), x = r.pontos[i * 2], z = r.pontos[i * 2 + 1];
    const sx = r.pontos[b * 2] - r.pontos[a * 2], sz = r.pontos[b * 2 + 1] - r.pontos[a * 2 + 1], l = hipot(sx, sz) || 1;
    for (const q of [0, 1]) for (const d of MARGEM_LADOS) {
      // Normal do lado: (−sz, sx) aponta para `lado` > 0.
      const k = ((r.raios[i] * AGUA_NO_RAIO + d) / l) * (q ? 1 : -1), px = x - sz * k, pz = z + sx * k;
      alto[q][i] += (base(px, pz, semente) + barrancoDaBeira(px, pz, semente) - r.niveis[i]) / MARGEM_LADOS.length;
    }
  }
  const media = (h: Float64Array, i: number, janela: number): number => {
    let soma = 0, k = 0;
    for (let j = Math.max(0, i - janela); j <= Math.min(n - 1, i + janela); j++, k++) soma += h[j];
    return soma / k;
  };
  v = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const normal = (media(alto[0], i, MARGEM_NORMAL) + media(alto[1], i, MARGEM_NORMAL)) / 2;
    const peso = 1 - pesoDaMontanha(r.pontos[i * 2], r.pontos[i * 2 + 1], semente);
    v[i * 3 + 2] = peso;
    for (const q of [0, 1]) v[i * 3 + q] = peso * Math.tanh((normal - media(alto[q], i, MARGEM_ALISA)) / MARGEM_DIFERENCA);
  }
  MARGEM_CHAO.set(r, v);
  return v;
}

/**
 * O fator da largura do rio num lado (`lado` 0: direita, 1: esquerda, contínuo
 * entre os dois no eixo): a onda de sempre (`fatorDoRio`) e, com a MARGEM SEGUE
 * O CHÃO ligada, também o chão do lado.
 */
function fatorDaMargem(r: Rio, s: number, onda: number, curta: number, lado: number, semente: number, base: BaseRelevo): number {
  if (!MARGEM_NO_CHAO.ligada) return fatorDoRio(r, s, onda, curta);
  const v = margemPeloChao(r, semente, base), t = s * (r.niveis.length - 1), i = Math.min(r.niveis.length - 2, Math.floor(t)), u = t - i;
  const de = (k: number): number => v[k * 3] + (v[k * 3 + 1] - v[k * 3]) * lado, peso = v[i * 3 + 2] + (v[i * 3 + 5] - v[i * 3 + 2]) * u;
  // Na montanha o rio é o de sempre.
  if (peso <= 0) return fatorDoRio(r, s, onda, curta);
  // Na boca a largura é a da foz.
  const anda = MARGEM_ANDA * (1 - smoothstep(0.88, 0.96, s)) * (1 - lagoNoRio(r, s));
  const f = fatorDoRio(r, s, onda * (1 - (1 - MARGEM_ONDA) * peso), curta) + anda * (de(i) + (de(i + 1) - de(i)) * u);
  // Nunca mais larga que a caixa do rio conta (`beiraLarga`).
  return Math.min(1 + IRREGULAR_RIO, f);
}

/**
 * O principal engrossa depois da confluência (A8): a partir do ponto `j`, em
 * `RAMPA_CONFLUENCIA` pontos, o raio ganha o que faz a área das duas seções
 * somadas (√(r² + ra²) − r). Antes do ponto `j` nada muda (a foz do afluente
 * mediu a margem ali).
 */
function engrossar(r: Rio, j: number, raioAfluente: number): void {
  const n = r.raios.length - 1;
  const ganho = hipot(r.raios[j], raioAfluente) - r.raios[j];
  for (let i = j + 1; i <= n; i++) {
    const q = Math.min(1, (i - j) / RAMPA_CONFLUENCIA);
    /** @copia smoothstep: a multiplicação em outra ordem muda o último bit do relevo, e o mundo semeado. */
    r.raios[i] += ganho * q * q * (3 - 2 * q);
  }
  r.caixa[0] -= ganho; r.caixa[1] -= ganho; r.caixa[2] += ganho; r.caixa[3] += ganho;
}

/** Folga (u) entre as beiras de dois rios da montanha antes de um desaguar no outro. */
const RIOS_LONGE = 8;

/** MA2: o primeiro ponto de `r` que encosta em `outro`, fora do lago dos dois, ou -1. */
function encontroDosRios(r: Rio, outro: Rio): number {
  const n = r.niveis.length - 1, fim = r.pontos.length - 2;
  for (let i = 0; i < n; i++) {
    const x = r.pontos[i * 2], z = r.pontos[i * 2 + 1];
    // Junto do destino os rios de um lago se aproximam mesmo.
    if (hipot(x - r.pontos[fim], z - r.pontos[fim + 1]) < 2 * LAGO_MIN + RIOS_LONGE) return -1;
    const p = pontoNoRio(outro, x, z);
    if (p.distancia < AGUA_NO_RAIO * (r.raios[i] + raioRio(outro, p.s)) + RIOS_LONGE) return i;
  }
  return -1;
}

/** A foz de um afluente no ponto `s` (0..1) do rio `r`. */
function destinoNoRio(r: Rio, s: number): Destino {
  const i = Math.round(s * (r.niveis.length - 1)), raio = raioRio(r, s);
  return {
    x: r.pontos[i * 2], z: r.pontos[i * 2 + 1], nivel: r.niveis[i], raio,
    raioFoz: Math.max(RAIO_NASCENTE, Math.min(RAIO_FOZ * 0.75, AFLUENTE_FRACAO * r.raios[i])),
    margem: raio * AGUA_NO_RAIO, fundo: profundidade(s, r.fundo1), afluente: true,
  };
}

/** Descrição completa da bacia `(gx, gz)`: lago terminal e rios. Em cache. */
export function descreverBacia(gx: number, gz: number, semente: number, base: BaseRelevo): Bacia {
  const mundo = chaveDoMundo(semente);
  let cache = caches.get(mundo);
  if (!cache) {
    if (caches.size > 8) caches.clear();
    cache = new Map();
    caches.set(mundo, cache);
  }
  const chave = chaveInteira(gx, gz);
  const salvo = cache.get(chave);
  if (salvo) return salvo;
  const [lx, lz, fundo] = terminal(gx, gz, semente, base);
  const pantano = hash2(gx, gz, sal(S_PANTANO, semente)) < CHANCE_PANTANO;
  // O lago cresce até a folga do divisor: em (F2 - F1) / 2 do fundo passa a
  // mediatriz com a bacia vizinha, e a margem nunca chega lá.
  const pos = baciaEm(lx, lz, semente);
  const teto = Math.max(6, (pos.f2 - pos.f1) / 2 - FOLGA_DIVISOR);
  const desejado = pantano ? 5 : LAGO_MIN + LAGO_AMP * hash2(gx, gz, sal(S_RAIO, semente));
  const raioLago = Math.min(desejado, teto);
  let aro = Infinity;
  for (let i = 0; i < 32; i++) {
    const a = (i * Math.PI * 2) / 32;
    aro = Math.min(aro, base(lx + (raioLago - 0.2) * Math.cos(a), lz + (raioLago - 0.2) * Math.sin(a), semente));
  }
  const nivelLago = Math.max(NIVEL_MIN_LAGO, Math.min(fundo + 0.08, aro - 0.025));
  // N4: o relevo em volta do lago, anel a anel, menos a média do anel.
  const anomalia = new Float64Array((ANEIS_PERFIL + 1) * SETORES_PERFIL);
  for (let k = 0; k <= ANEIS_PERFIL; k++) {
    const rk = k * PASSO_PERFIL * raioLago;
    let soma = 0;
    for (let i = 0; i < SETORES_PERFIL; i++) {
      const a = (i * Math.PI * 2) / SETORES_PERFIL;
      const h = base(lx + rk * Math.cos(a), lz + rk * Math.sin(a), semente);
      anomalia[k * SETORES_PERFIL + i] = h;
      soma += h;
    }
    for (let i = 0; i < SETORES_PERFIL; i++) {
      anomalia[k * SETORES_PERFIL + i] = soma / SETORES_PERFIL - anomalia[k * SETORES_PERFIL + i];
    }
  }

  // Rio principal: o raio mais comprido, da serra até o lago. Afluentes: 1 a 3
  // outros raios compridos, separados do principal e entre si, que desembocam
  // no ponto mais próximo do principal (ou no lago, se for perto da foz).
  const candidatas = nascentes(lx, lz, gx, gz, semente, base)
    .filter((n) => Number.isFinite(n.h))
    .sort((a, b) => b.d - a.d || a.raio - b.raio);
  const rios: Rio[] = [];
  const salBacia = gx * 7919 + gz * 104729;
  const lago: Destino = { x: lx, z: lz, nivel: nivelLago, raio: raioLago, raioFoz: RAIO_FOZ,
    margem: raioLago * MARGEM_LAGO, fundo: PROF_FOZ, afluente: false };
  const principal = candidatas[0] ? tracarRio(candidatas[0], lago, gx, gz, semente, base, salBacia, null) : null;
  if (principal) rios.push(principal);
  const usados = principal ? [candidatas[0].raio] : [];
  const quantos = 1 + Math.floor(3 * hash2(gx, gz, sal(S_AFLUENTES, semente)));
  for (const n of candidatas.slice(1)) {
    if (rios.length > quantos) break;
    if (usados.some((u) => Math.min(Math.abs(n.raio - u), 16 - Math.abs(n.raio - u)) < 3)) continue;
    let dest: Destino = { ...lago, raioFoz: RAIO_FOZ * 0.8 };
    if (principal) {
      const p = pontoNoRio(principal, n.x, n.z);
      if (p.s > 0.2 && p.s < 0.9) dest = destinoNoRio(principal, p.s);
    }
    let rio = tracarRio(n, dest, gx, gz, semente, base, salBacia + rios.length, dest.afluente ? principal : null);
    if (rio && principal && rio.serra.some((_, i) => pesoDaMontanha(rio!.pontos[i * 2], rio!.pontos[i * 2 + 1], semente) > 0)) {
      // MA2: na encosta dois rios não correm lado a lado: o que encosta no principal deságua nele; em outro, não nasce.
      const k = rio.afluente ? -1 : encontroDosRios(rio, principal);
      if (k >= 0) {
        dest = destinoNoRio(principal, pontoNoRio(principal, rio.pontos[k * 2], rio.pontos[k * 2 + 1]).s);
        rio = tracarRio(n, dest, gx, gz, semente, base, salBacia + rios.length, principal);
      }
      if (rio && rios.some((r) => r !== principal && encontroDosRios(rio!, r) >= 0)) rio = null;
    }
    if (rio) {
      rios.push(rio);
      usados.push(n.raio);
      if (dest.afluente && principal) {
        const j = Math.round(pontoNoRio(principal, dest.x, dest.z).s * (principal.niveis.length - 1));
        engrossar(principal, j, rio.raio1);
      }
    }
  }

  // R4: o banhado (e as poças dele) vai além do lago, em todo lago. N4: o
  // contorno pelo relevo leva a beira até `RELEVO_LAGO` do raio.
  const alcanceLago = alcanceDoBanhado({ pantano, raioLago }) + 2;
  const caixa: [number, number, number, number] = [lx - alcanceLago, lz - alcanceLago, lx + alcanceLago, lz + alcanceLago];
  for (const r of rios) {
    caixa[0] = Math.min(caixa[0], r.caixa[0]);
    caixa[1] = Math.min(caixa[1], r.caixa[1]);
    caixa[2] = Math.max(caixa[2], r.caixa[2]);
    caixa[3] = Math.max(caixa[3], r.caixa[3]);
  }
  const limite = limiteDaBacia(gx, gz, semente);
  for (const q of [0, 1]) {
    caixa[q] = Math.max(caixa[q], limite[q]);
    caixa[q + 2] = Math.min(caixa[q + 2], limite[q + 2]);
  }
  for (const r of rios) r.terminal = { x: lx, z: lz, raio: raioLago, pantano };
  const bacia: Bacia = { gx, gz, lagoX: lx, lagoZ: lz, raioLago, nivelLago, pantano, rios, anomalia, deltas: [], caixa };
  // N4: o delta de cada rio que chega ao lago, onde a linha cruza a beira
  // pelo relevo (sem delta nenhum ainda). O terminal-pântano (lago de 5 u no
  // meio do banhado) não tem: o rio se perde no brejo, e 2–4 lóbulos num lago
  // desse tamanho o fechavam em gargalos.
  for (const r of rios) {
    if (r.afluente || pantano) continue;
    const d = deltaDoRio(r, bacia, semente);
    if (d) bacia.deltas.push(d);
  }
  guardarBacia(cache, chave, bacia);
  return bacia;
}

/** Teto de bacias na memória, por semente. */
const BACIAS_MAX = 256;

/**
 * Põe a bacia na memória como a mais nova. M-L4: passando de `BACIAS_MAX`,
 * sai a mais antiga, não o cache inteiro (uma viagem longa pagaria de novo,
 * num preparo só, as bacias em volta).
 */
function guardarBacia(cache: Map<number, Bacia>, chave: number, bacia: Bacia): void {
  cache.delete(chave);
  cache.set(chave, bacia);
  if (cache.size > BACIAS_MAX) cache.delete(cache.keys().next().value as number);
}

function naCaixa(c: [number, number, number, number], x0: number, z0: number, x1: number, z1: number): boolean {
  return x1 >= c[0] && x0 <= c[2] && z1 >= c[1] && z0 <= c[3];
}

/** Quanto (u) a caixa de uma bacia pode passar da célula de Voronoi dela; na medida, passa até ~70 (o vale cortado fundo). */
const FOLGA_CAIXA = 128;
/** Os limites já calculados, da semente `limitesDe`. */
const limites = new Map<number, Bacia['caixa']>();
let limitesDe = NaN;

/**
 * DS23: até onde a bacia pode mexer no chão, sabido só pelos sítios: a caixa da célula dela (os rios não saem
 * da bacia) e `FOLGA_CAIXA`. Quem pergunta longe disso não paga o traçado dos rios. `descreverBacia` corta a
 * caixa aqui: pular a bacia ou descrevê-la dá sempre o mesmo.
 */
export function limiteDaBacia(gx: number, gz: number, semente: number): Bacia['caixa'] {
  if (semente !== limitesDe || limites.size > 1024) {
    limites.clear();
    limitesDe = semente;
  }
  const chave = chaveInteira(gx, gz);
  let l = limites.get(chave);
  if (l) return l;
  const [sx, sz] = sitioBacia(gx, gz, semente), R = 3 * PASSO_BACIA;
  // A célula: um quadrado cortado pela mediatriz com cada sítio em volta.
  let celula: Array<[number, number]> = [[sx - R, sz - R], [sx + R, sz - R], [sx + R, sz + R], [sx - R, sz + R]];
  for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) {
    if (!i && !j) continue;
    const [ax, az] = sitioBacia(gx + i, gz + j, semente), nx = ax - sx, nz = az - sz;
    const fora = celula.map(([x, z]) => (x - (ax + sx) / 2) * nx + (z - (az + sz) / 2) * nz);
    celula = celula.flatMap(([x, z], k) => {
      const m = (k + 1) % celula.length, t = fora[k] / (fora[k] - fora[m]), fica: Array<[number, number]> = fora[k] <= 0 ? [[x, z]] : [];
      if (fora[k] > 0 !== fora[m] > 0) fica.push([x + (celula[m][0] - x) * t, z + (celula[m][1] - z) * t]);
      return fica;
    });
  }
  const xs = celula.map((p) => p[0]), zs = celula.map((p) => p[1]);
  l = [Math.min(...xs) - FOLGA_CAIXA, Math.min(...zs) - FOLGA_CAIXA, Math.max(...xs) + FOLGA_CAIXA, Math.max(...zs) + FOLGA_CAIXA];
  limites.set(chave, l);
  return l;
}

/** Uma bacia em volta da célula consultada: o limite dela e, só depois que alguém chega nele, ela. */
interface Vizinha { gx: number; gz: number; limite: Bacia['caixa']; bacia: Bacia | null }
type ListasDaVizinhanca = Array<readonly Bacia[] | undefined>;
/** Última vizinhança 3×3 consultada (a consulta por vértice repete a célula). */
let vizinhancaChave = NaN;
let vizinhancaSemente = NaN;
let vizinhanca: Vizinha[] = [];
/** DS23: as listas já feitas desta vizinhança, pelas bacias que entram nela (um bit por célula 3×3): a consulta de um ponto não cria outra. */
let listasDaVizinhanca: ListasDaVizinhanca = [];

/** Põe em `vizinhanca` as 3×3 células em volta de `(cx, cz)`. */
function porVizinhanca(cx: number, cz: number, semente: number): void {
  const chave = chaveInteira(cx, cz), mundo = chaveDoMundo(semente);
  if (chave === vizinhancaChave && mundo === vizinhancaSemente) return;
  const lista: Vizinha[] = [];
  for (let gz = cz - 1; gz <= cz + 1; gz++) {
    for (let gx = cx - 1; gx <= cx + 1; gx++) lista.push({ gx, gz, limite: limiteDaBacia(gx, gz, semente), bacia: null });
  }
  vizinhanca = lista;
  listasDaVizinhanca = [];
  vizinhancaChave = chave;
  vizinhancaSemente = mundo;
}

/** As bacias da vizinhança com o bit ligado em `quais`, na ordem das células. */
const listaDaVizinhanca = (quais: number): readonly Bacia[] =>
  (listasDaVizinhanca[quais] ??= vizinhanca.filter((_, i) => quais & (1 << i)).map((v) => v.bacia!));

/** `baciasNaArea` de um ponto só, a consulta de cada vértice. */
function baciasNoPonto(x: number, z: number, semente: number, base: BaseRelevo): readonly Bacia[] {
  porVizinhanca(Math.floor(x / PASSO_BACIA), Math.floor(z / PASSO_BACIA), semente);
  let quais = 0;
  for (let i = 0; i < 9; i++) {
    const v = vizinhanca[i], l = v.limite;
    if (!(x >= l[0] && x <= l[2] && z >= l[1] && z <= l[3])) continue;
    const c = (v.bacia ??= descreverBacia(v.gx, v.gz, semente, base)).caixa;
    if (x >= c[0] && x <= c[2] && z >= c[1] && z <= c[3]) quais |= 1 << i;
  }
  return listaDaVizinhanca(quais);
}

/** Bacias cuja caixa toca o retângulo (as 3×3 células de grade vizinhas bastam). */
function baciasNaArea(
  x0: number, z0: number, x1: number, z1: number, semente: number, base: BaseRelevo,
): readonly Bacia[] {
  const cx0 = Math.floor(x0 / PASSO_BACIA), cx1 = Math.floor(x1 / PASSO_BACIA);
  const cz0 = Math.floor(z0 / PASSO_BACIA), cz1 = Math.floor(z1 / PASSO_BACIA);
  if (cx0 === cx1 && cz0 === cz1) {
    porVizinhanca(cx0, cz0, semente);
    let quais = 0;
    for (let i = 0; i < 9; i++) {
      const v = vizinhanca[i];
      if (!naCaixa(v.limite, x0, z0, x1, z1)) continue;
      const b = (v.bacia ??= descreverBacia(v.gx, v.gz, semente, base));
      if (naCaixa(b.caixa, x0, z0, x1, z1)) quais |= 1 << i;
    }
    return listaDaVizinhanca(quais);
  }
  const out: Bacia[] = [];
  for (let gz = cz0 - 1; gz <= cz1 + 1; gz++) {
    for (let gx = cx0 - 1; gx <= cx1 + 1; gx++) {
      if (!naCaixa(limiteDaBacia(gx, gz, semente), x0, z0, x1, z1)) continue;
      const b = descreverBacia(gx, gz, semente, base);
      if (naCaixa(b.caixa, x0, z0, x1, z1)) out.push(b);
    }
  }
  return out;
}

/**
 * B52: as bacias da grade que `baciasNaArea` pode pedir para pontos do
 * retângulo (as células dele e o anel de 1 em volta), descritas nesta
 * thread. O Worker as manda à thread principal com o estático da janela. Vai o
 * anel inteiro, sem `limiteDaBacia`: as formas do relevo leem a água além do
 * ponto pedido, e a bacia que faltasse seria traçada no quadro.
 */
export function baciasDescritasNaArea(
  x0: number, z0: number, x1: number, z1: number, semente: number, base: BaseRelevo,
): Bacia[] {
  const out: Bacia[] = [];
  const cx0 = Math.floor(x0 / PASSO_BACIA), cx1 = Math.floor(x1 / PASSO_BACIA);
  const cz0 = Math.floor(z0 / PASSO_BACIA), cz1 = Math.floor(z1 / PASSO_BACIA);
  for (let gz = cz0 - 1; gz <= cz1 + 1; gz++) {
    for (let gx = cx0 - 1; gx <= cx1 + 1; gx++) out.push(descreverBacia(gx, gz, semente, base));
  }
  return out;
}

/**
 * B52: põe na memória desta thread as bacias descritas em outra (o Worker,
 * por cópia estruturada: os mesmos números). A que já está fica (a
 * identidade dela segura as memórias por rio e lago) e volta a ser a mais
 * nova, para o teto não a tirar com o jogador perto. Devolve quantas entraram.
 * Sem isto a thread principal descrevia a bacia fria no quadro (~40 ms no
 * headless, o traçado dos rios) quando um bicho, uma planta ou a criatura
 * chegava perto dela.
 */
export function instalarBacias(semente: number, bacias: readonly Bacia[]): number {
  const mundo = chaveDoMundo(semente);
  let cache = caches.get(mundo);
  if (!cache) {
    if (caches.size > 8) caches.clear();
    cache = new Map();
    caches.set(mundo, cache);
  }
  let n = 0;
  for (const b of bacias) {
    const chave = chaveInteira(b.gx, b.gz);
    const salva = cache.get(chave);
    guardarBacia(cache, chave, salva ?? b);
    if (!salva) n++;
  }
  return n;
}

/**
 * DO1: as bacias que `baciasNaArea` pode pedir para pontos do retângulo já
 * estão na memória desta thread? Só olha (nada é descrito): quem lê a água na
 * thread principal espera as do Worker em vez de as traçar no quadro.
 */
export function baciasProntas(x0: number, z0: number, x1: number, z1: number, semente: number): boolean {
  const cache = caches.get(chaveDoMundo(semente));
  if (!cache) return false;
  const cx1 = Math.floor(x1 / PASSO_BACIA) + 1, cz1 = Math.floor(z1 / PASSO_BACIA) + 1;
  for (let gz = Math.floor(z0 / PASSO_BACIA) - 1; gz <= cz1; gz++) {
    for (let gx = Math.floor(x0 / PASSO_BACIA) - 1; gx <= cx1; gx++) if (!cache.has(chaveInteira(gx, gz))) return false;
  }
  return true;
}

interface PontoRio {
  distancia: number;
  /** 0 na nascente, 1 no lago. */
  s: number;
  nivel: number;
  dx: number;
  dz: number;
  /** Queda do nível por unidade de caminho em volta do ponto (ver `AguaFixa`). */
  declive: number;
  /** Distância com sinal ao eixo: > 0 à esquerda de quem desce o rio (A8). */
  lado: number;
  /** R5: espuma da quedinha d'água no ponto (0..1; ver `Rio.queda`). */
  espuma: number;
  /** R48: quanto (u) o poço ao pé da cachoeira afunda o leito ali. */
  poco: number;
}

/** Pontos da linha antes e depois de cada ponto para medir o declive (±6 u). */
const JANELA_DECLIVE = 3;

/** Declive médio em volta de cada ponto da linha (queda / caminho), por rio. */
const DECLIVES = new WeakMap<Rio, Float64Array>();
function declivesDoRio(r: Rio): Float64Array {
  let d = DECLIVES.get(r);
  if (d) return d;
  const n = r.niveis.length - 1;
  d = new Float64Array(n + 1);
  for (let k = 0; k <= n; k++) {
    const a = Math.max(0, k - JANELA_DECLIVE), b = Math.min(n, k + JANELA_DECLIVE);
    let caminho = 0, cai = 0;
    for (let i = a; i < b; i++) {
      // R48: a queda vizinha não é correnteza: o patamar e o poço ficam mansos.
      if (r.lago && r.queda[i] > MENOR_CACHOEIRA) cai += r.niveis[i] - r.niveis[i + 1];
      caminho += hipot(r.pontos[i * 2 + 2] - r.pontos[i * 2], r.pontos[i * 2 + 3] - r.pontos[i * 2 + 1]);
    }
    d[k] = caminho > 0 ? Math.max(0, r.niveis[a] - r.niveis[b] - cai) / caminho : 0;
  }
  DECLIVES.set(r, d);
  return d;
}
const decliveNoPonto = (r: Rio, k: number): number => declivesDoRio(r)[k];

/**
 * N2: pontos da linha (2 u) de cada lado na média do declive da energia
 * (±10 u): a receita da margem vira ao longo de trechos, não a cada degrau.
 */
const JANELA_ENERGIA = 5;
/**
 * N2: declives (queda / caminho) que fazem a força do rio ir de 0 a cheia.
 * Medido nas sementes 42 e 7 (2026-12-13): ~43% dos pontos dos rios são
 * planos (0), mediana 0,004, p75 0,03, p90 0,07, p95 0,1.
 */
const DECLIVE_FRACO = 0.004;
const DECLIVE_FORTE = 0.06;
/** N2: raios do leito (u) em que o tamanho do rio vai de fio a rio cheio (p25 0,7, p75 1,45). */
const TAMANHO_RIO: readonly [number, number] = [0.6, 1.6];
const ENERGIA = new WeakMap<Rio, Float32Array>();

/**
 * Energia do rio `r` à fração `s` (N2, 2026-12-13), 0..1: força da água pelo
 * declive médio do trecho (±10 u) vezes o tamanho (o fio tem pouca, o rio
 * cheio tem toda a do declive). Escolhe as receitas da margem no lugar dos
 * ruídos soltos: rio forte tem barranco, parede e cascalho; rio fraco tem
 * gramado, várzea e margem que ondula. Contínua ao longo do rio.
 */
export function energiaDoRio(r: Rio, s: number): number {
  const n = r.niveis.length - 1;
  let e = ENERGIA.get(r);
  if (!e) {
    e = new Float32Array(n + 1);
    for (let k = 0; k <= n; k++) {
      const a = Math.max(0, k - JANELA_ENERGIA), b = Math.min(n, k + JANELA_ENERGIA);
      let soma = 0;
      for (let i = a; i <= b; i++) soma += decliveNoPonto(r, i);
      const forca = smoothstep(DECLIVE_FRACO, DECLIVE_FORTE, soma / (b - a + 1));
      e[k] = forca * (0.35 + 0.65 * smoothstep(TAMANHO_RIO[0], TAMANHO_RIO[1], r.raios[k]));
    }
    ENERGIA.set(r, e);
  }
  return interpolaNoRio(e, s);
}

/**
 * N2: calma do rio à fração `s`, 0..1 — o contrário da energia, maior no rio
 * largo: o trecho lento e largo é o que mais ondula na margem.
 */
function calmaDoRio(r: Rio, s: number): number {
  return (1 - energiaDoRio(r, s)) * (0.5 + 0.5 * smoothstep(TAMANHO_RIO[0], TAMANHO_RIO[1], raioRio(r, s)));
}

/** M-L1: quadrado da distância de cada bloco ao ponto (rascunho reaproveitado; `pontoNoRio` não é reentrante). */
let DIST_BLOCO = new Float64Array(64);
/**
 * M-L1: folga relativa da poda. Um bloco só é pulado com a caixa claramente
 * além do melhor (a conta da caixa e a do segmento arredondam diferente); a
 * poda é conservadora, então o resultado não depende da ordem.
 */
const FOLGA_PODA = 1e-9;

/**
 * Ponto mais próximo da linha do rio, com nível e direção interpolados. Com
 * `limite`, só procura mais perto que ele (blocos além são podados) e devolve
 * `distancia = limite` se nada estiver mais perto.
 *
 * M-L1 (RV-M, 2026-12-14): o primeiro bloco visto é o de caixa mais perto, que quase sempre tem o ponto; dos
 * outros, só se abrem os de caixa mais perto que o melhor achado. O resultado não
 * depende da ordem: o segmento de menor distância e, no empate, o de
 * menor índice (o primeiro na ordem do rio). O melhor fica em escalares; o
 * objeto é criado uma vez, no fim.
 */
function pontoNoRio(r: Rio, x: number, z: number, limite = Infinity): PontoRio {
  const n = r.niveis.length - 1, nf = n * FINO;
  const fino = r.fino, blocos = r.blocos;
  const nBlocos = blocos.length / 4;
  if (DIST_BLOCO.length < nBlocos) DIST_BLOCO = new Float64Array(Math.max(nBlocos, DIST_BLOCO.length * 2));
  const dist = DIST_BLOCO;
  let primeiro = 0;
  for (let k = 0; k < nBlocos; k++) {
    const ax = blocos[k * 4] - x, bx = x - blocos[k * 4 + 2], az = blocos[k * 4 + 1] - z, bz = z - blocos[k * 4 + 3];
    const ex = ax > 0 ? ax : bx > 0 ? bx : 0, ez = az > 0 ? az : bz > 0 ? bz : 0;
    dist[k] = ex * ex + ez * ez;
    if (dist[k] < dist[primeiro]) primeiro = k;
  }
  let melhorD = limite, melhorI = -1, melhorU = 0;
  for (let v = -1; v < nBlocos; v++) {
    const k = v < 0 ? primeiro : v;
    if (v === primeiro || dist[k] > melhorD * melhorD * (1 + 4 * FOLGA_PODA)) continue;
    // Filtro barato pelo quadrado; a distância exata (`hypot`) só perto do melhor.
    let corte2 = melhorD * melhorD * (1 + 4 * FOLGA_PODA);
    const fim = Math.min(nf, (k + 1) * BLOCO_RIO);
    for (let i = k * BLOCO_RIO; i < fim; i++) {
      const ax = fino[i * 2], az = fino[i * 2 + 1];
      const sx = fino[i * 2 + 2] - ax, sz = fino[i * 2 + 3] - az;
      const l2 = sx * sx + sz * sz;
      const u = l2 > 0 ? clamp01(((x - ax) * sx + (z - az) * sz) / l2) : 0;
      const qx = x - (ax + sx * u), qz = z - (az + sz * u);
      if (qx * qx + qz * qz > corte2) continue;
      const d = hipot(qx, qz);
      if (d < melhorD || (d === melhorD && melhorI >= 0 && i < melhorI)) {
        melhorD = d; melhorI = i; melhorU = u;
        corte2 = d * d * (1 + 4 * FOLGA_PODA);
      }
    }
  }
  const achou = melhorI >= 0;
  let melhor: PontoRio;
  if (!achou) {
    melhor = { distancia: limite, s: 0, nivel: r.niveis[0], dx: 0, dz: 0, declive: 0, lado: 0, espuma: 0, poco: 0 };
  } else {
    const i = melhorI;
    const ax = fino[i * 2], az = fino[i * 2 + 1];
    const sx = fino[i * 2 + 2] - ax, sz = fino[i * 2 + 3] - az;
    const l = Math.sqrt(sx * sx + sz * sz) || 1;
    const lado = ((z - az) * sx - (x - ax) * sz) / l;
    melhor = { distancia: melhorD, s: (i + melhorU) / nf, nivel: 0, dx: sx / l, dz: sz / l, declive: 0, lado, espuma: 0, poco: 0 };
  }
  if (achou) {
    // Nível e declive pelos pontos de 2 u, interpolados em `s`; o declive é a
    // média numa janela da linha: contínuo, sem degrau de um segmento ao outro.
    const t = melhor.s * n;
    const i = Math.min(n - 1, Math.floor(t)), u = t - i;
    const h = r.queda[i];
    if (r.lago) pocoDaQueda(r, i, u, melhor);
    if (r.lago && h > MENOR_CACHOEIRA) {
      // R48: a cachoeira — a água larga a borda de uma vez; quem cai é a cortina (`traco_queda`), não a lâmina.
      melhor.nivel = r.niveis[u < BORDA_DA_QUEDA ? i : i + 1];
    } else if (h > 0) {
      // R5: a quedinha — o nível fica no do poço de cima até a borda da laje
      // e cai de uma vez, numa largura de `QUEDA_LARGURA` u por u de altura
      // (o leito acompanha: degrau a ~34°, que o lobo anda). Espuma da borda
      // ao pé, e um pouco no poço de baixo.
      const comp = hipot(r.pontos[i * 2 + 2] - r.pontos[i * 2], r.pontos[i * 2 + 3] - r.pontos[i * 2 + 1]) || 1;
      const meia = Math.min(0.45, (QUEDA_LARGURA * h) / comp / 2);
      const t = smoothstep(0.5 - meia, 0.5 + meia, u);
      melhor.nivel = r.niveis[i] + (r.niveis[i + 1] - r.niveis[i]) * t;
      melhor.espuma = Math.min(1, h / 0.25) * smoothstep(0.5 - meia - 0.05, 0.5 - meia * 0.5, u) *
        (1 - smoothstep(0.5 + meia, Math.min(1, 0.5 + meia + 0.35), u));
    } else {
      melhor.nivel = r.niveis[i] + (r.niveis[i + 1] - r.niveis[i]) * u;
    }
    if (r.lago) melhor.nivel += naEncosta(r, i, u, melhor.distancia);
    const declives = declivesDoRio(r);
    melhor.declive = declives[i] * (1 - u) + declives[i + 1] * u;
  }
  return melhor;
}

/** R48: o poço e a espuma ao pé da queda mais perto rio acima, a `u` do segmento `i`; antes da borda seguinte os dois já acabaram. */
function pocoDaQueda(r: Rio, i: number, u: number, p: PontoRio): void {
  for (let k = i; k >= 0 && k > i - 4; k--) {
    const h = r.queda[k], d = PASSO_RIO * (i + u - k - BORDA_DA_QUEDA);
    if (h <= MENOR_CACHOEIRA || d < 0) continue;
    let resta = Infinity;
    for (let j = k + 1; j < r.queda.length && j < i + 3; j++) if (r.queda[j] > MENOR_CACHOEIRA) { resta = PASSO_RIO * (j + BORDA_DA_QUEDA - i - u); break; }
    p.poco = Math.min(POCO_FUNDO[2], POCO_FUNDO[0] + POCO_FUNDO[1] * h) * (1 - smoothstep(POCO_ATE[0] + POCO_ATE[1] * h, POCO_ACABA[0] + POCO_ACABA[1] * h, d)) * smoothstep(POCO_ANTES[0], POCO_ANTES[1], resta);
    p.espuma = Math.min(1, 0.45 + 0.12 * h) * (1 - smoothstep(0.4, ESPUMA_ATE[0] + ESPUMA_ATE[1] * h, d));
    return;
  }
}

/** R48: ao lado da queda, longe da água, a encosta desce em rampa: a parede a prumo não corta o vale inteiro. O quanto (u) isso muda o nível. */
function naEncosta(r: Rio, i: number, u: number, distancia: number): number {
  const longe = distancia - (r.raios[i] + (r.raios[i + 1] - r.raios[i]) * u) - PAREDE_ATE;
  let muda = 0;
  if (longe > 0) for (let k = Math.max(0, i - 2); k < r.queda.length && k <= i + 2; k++) {
    const h = r.queda[k], ao = i + u - k - BORDA_DA_QUEDA, w = Math.min(ENCOSTA_RAMPA[1], ENCOSTA_RAMPA[0] * (ao < 0 ? longe - MARGEM_DO_PATAMAR : longe)), d = PASSO_RIO * ao / w;
    if (h > MENOR_CACHOEIRA && w > 0 && Math.abs(d) < 1) muda += (d < 0 ? -h * (1 + d) : h * (1 - d)) / 2;
  }
  return muda;
}

function sino(q: number): number {
  return q >= 1 ? 0 : (1 - q * q) ** 2;
}

/**
 * N2: quanto (fração da meia lâmina) o talvegue anda para a margem de fora na
 * curva cheia; o fundo do trecho reto, em fração da profundidade do leito
 * (raso entre as curvas), e o do poço da curva cheia.
 */
const TALVEGUE_FORA = 0.45;
const RASO_ENTRE = 0.75;
const POCO_CURVA = 1.35;

/** Chão sob a beira da lâmina (A8c): a água acaba rente ao chão, não suspensa. */
const LABIO = 0.06;
/**
 * B107: quanto (u por u) o leito desce, no máximo, nos primeiros
 * `BEIRA_MANSA` u da beira da lâmina para o meio, e daí em diante. O chão
 * desenhado liga vértices a cada 0,5 u: um vértice fundo rente à beira puxa o
 * chão da linha d'água para baixo, e a lâmina acaba no ar; o mais de dentro
 * quase não pesa nela.
 */
const DESCE_NA_BEIRA = 0.35;
const DESCE_DEPOIS = 3;
const BEIRA_MANSA = 0.4;
/** B107: no rio estreito a beira mansa contém o fundo de fora; o banco de dentro chega ao raso esta fração antes da beira. */
const BANCO_ESTREITO = 0.4;
/** Faixa rasa além da beira da lâmina, antes do barranco (u). */
const PRAIA_BEIRA = 0.4;
/** Largura do barranco íngreme por unidade de altura (o `VALE` é a encosta mansa). */
const VALE_BARRANCO = 0.28;
/** R1: quanto o gramado alarga a subida da margem além do `VALE`. */
const GRAMADO_ALARGA = 2.5;

/**
 * R3: quanto (0..1) as poças da várzea afundam o chão no ponto: inteiro já
 * no contorno — a linha d'água é a do contorno analítico, não a da treliça
 * —, nada 0,45 u fora dele. Perto das poças vale o contorno `unido` (o
 * final, com o rio e o lago): o máximo suave abre uma ponte d'água entre a
 * poça e a lâmina, e o chão ali tem de estar sob ela; longe delas (`poca` <
 * −1,2), nada.
 */
function afundaPoca(poca: number, unido: number): number {
  const perto = smoothstep(-1.2, -0.6, poca);
  return perto <= 0 ? 0 : smoothstep(-0.45, 0, unido) * perto;
}

/** R3: fundo da beira das lagoas sob o nível (u): a linha d'água é a do contorno. */
const FUNDO_POCA = 0.05;

/**
 * N5: fundo (u) da lagoa a `dentro` u da beira dela: `FUNDO_POCA` na beira,
 * `FUNDO_LAGOA` a partir de ~1,3 u (o miolo é espelho aberto, sem junco).
 */
function fundoDaLagoa(dentro: number): number {
  return FUNDO_POCA + (FUNDO_LAGOA - FUNDO_POCA) * smoothstep(0, 1, (dentro - 0.3) / 1);
}
/**
 * N5: altura da crista do dique marginal acima da faixa rasa com o peso cheio
 * (u; ~13 cm acima da água) e fração da faixa da várzea que ele ocupa.
 */
const DIQUE_ALTO = 0.16;
const DIQUE_LARG = 0.3;
/**
 * N5: altura da baixada atrás do dique acima da faixa rasa (u; ~1,5 cm acima
 * da água: encharcada), cheia já com 1/3 do peso — mais baixa, a faixa larga
 * ficava sob o nível sem água (cova seca).
 */
const BAIXADA_ALTO = 0.045;
/**
 * R3/N5: até onde vai a várzea além da beira da lâmina (u): faixa rasa (0,4)
 * + dique e baixada (até 8), onde as lagoas acabam (a borda de fora delas
 * passa até 0,5 u do fim), com folga.
 */
const ALCANCE_VARZEA = 10;

/**
 * Chão depois do corte do rio `r` (leito e flancos do vale) sobre `original`,
 * dado o ponto `p` dele mais próximo. `leito`, se dado, substitui o do rio.
 *
 * Perfil da A8c, amarrado ao nível da água: concha do leito até a beira da
 * lâmina (`AGUA_NO_RAIO` do raio), onde o chão fica só `LABIO` sob o nível;
 * faixa rasa de `PRAIA_BEIRA`; depois a margem sobe do nível até o chão
 * original em `(1 − (1 − u)^p)` — íngreme junto à água, arredondada em cima.
 * Antes o flanco era um sino de `corte × VALE` a partir do miolo e, num leito
 * fundo, o chão na beira da lâmina ainda estava 0,1–0,4 u abaixo do nível: a
 * água parecia uma placa suspensa. A receita do lado (`ReceitaMargem`) muda a
 * subida: `barranco` (0..1) estreita e empina a margem até quase parede
 * (erosão da curva de fora, canal encaixado); `gramado` (R1) a abre em
 * encosta mansa e larga; `varzea` (R3) põe antes da subida uma faixa larga
 * quase no nível (as poças dela são cavadas em `aguaEm`, contra o nível final).
 */
function chaoCortado(
  r: Rio, original: number, p: PontoRio, leito?: number, fator = 1, receita: ReceitaMargem = SEM_RECEITA,
  monte = 0, x = 0, z = 0,
): number {
  noVale.dique = -Infinity;
  noVale.teto = Infinity;
  if (monte > 0) {
    const vale = chaoCortado(r, original, p, leito, fator, receita);
    medirVale(r, x, z, fator, original);
    // Na praia o chão já é o da beira.
    if (p.distancia <= raioRio(r, p.s) * fator * AGUA_NO_RAIO + PRAIA_BEIRA) return vale;
    return vale + (noVale.chao - vale) * monte;
  }
  const { barranco, gramado, cascalho, parede, varzea, largVarzea } = receita;
  const leito0 = leito ?? Math.max(LEITO_MIN, p.nivel - profundidade(p.s, r.fundo1));
  // N2: poço na curva e raso entre as curvas — o fundo do trecho reto sobe
  // (`RASO_ENTRE` da profundidade) e o da curva cheia desce (`POCO_CURVA`),
  // sem passar de `PROF_MAX_RIO` (a lâmina desceria com o chão).
  const k = Math.abs(receita.talvegue);
  const prof0 = Math.max(0, p.nivel - leito0);
  const escala = receita === SEM_RECEITA ? 1 : RASO_ENTRE + (POCO_CURVA - RASO_ENTRE) * k;
  const prof = Math.min(Math.max(prof0, PROF_MAX_RIO - 0.02), prof0 * escala);
  const fundo = Math.max(Math.min(leito0, LEITO_MIN), p.nivel - prof);
  if (original <= fundo) return original;
  const raio = raioRio(r, p.s) * fator;
  const d = p.distancia;
  const beira = raio * AGUA_NO_RAIO;
  if (d <= beira) {
    // N2: seção assimétrica — o talvegue (o fundo) anda para a margem de
    // fora; ela desce íngreme até o poço (contida rente à beira, B107) e a de
    // dentro sobe rasa e comprida sobre o banco. Cada lado do talvegue estica
    // a concha até a sua beira.
    const desloc = -receita.talvegue * TALVEGUE_FORA * beira;
    const rel = Math.sign(p.lado || 1) * d - desloc;
    const fora = desloc !== 0 && Math.sign(rel) === Math.sign(desloc);
    const meia = fora ? beira - Math.abs(desloc) : beira + Math.abs(desloc);
    const q = Math.min(1, Math.abs(rel) / meia);
    const dentro = fora ? 0 : k;
    const nucleo = 0.4 * (1 - 0.6 * dentro) / AGUA_NO_RAIO;
    const beirada = p.nivel - LABIO - DESCE_NA_BEIRA * (beira - d) - (DESCE_DEPOIS - DESCE_NA_BEIRA) * Math.max(0, beira - d - BEIRA_MANSA);
    if (q <= nucleo) return Math.min(original, Math.max(fundo, beirada));
    const naBeira = Math.max(fundo, p.nivel - LABIO);
    const estreito = dentro * (1 - smoothstep(0.6, 1.4, beira));
    const t = Math.min(1, (q - nucleo) / (1 - nucleo) / (1 - BANCO_ESTREITO * estreito));
    return Math.min(original, Math.max(beirada, fundo + (naBeira - fundo) * t ** (2 - 1.1 * dentro)));
  }
  const naBeira = Math.max(fundo, p.nivel - LABIO);
  // Ainda sob o nível no fim da faixa: o contorno unido por máximo suave
  // (junção, foz) avança até `UNIAO`/4 além da beira e precisa de água ali.
  const raso = Math.max(naBeira, p.nivel - 0.03);
  // Pé do barranco mais largo: a parede começa a mais de uma diagonal da
  // malha (0,71 u) da beira, senão a linha d'água cortava a treliça.
  const fimPraia = beira + PRAIA_BEIRA * (1 + 1.5 * barranco);
  if (d <= fimPraia) return Math.min(original, naBeira + (raso - naBeira) * (d - beira) / (fimPraia - beira));
  if (original <= raso) return original;
  let alto = original - raso;
  let base = raso, inicio = fimPraia;
  // R3/N5: várzea — rente à água o dique marginal (a cheia deposita a areia
  // grossa logo que sai do leito: sobe até `DIQUE_ALTO` e desce), atrás dele
  // a baixada encharcada quase no nível até a subida da margem. Largura e
  // alturas crescem juntas com o peso. As lagoas são cavadas na baixada (`aguaEm`).
  if (varzea > 0 && largVarzea > 0) {
    const hBaixada = Math.min(alto, BAIXADA_ALTO * Math.min(1, 3 * varzea));
    if (d <= inicio + largVarzea) {
      const larg = DIQUE_LARG * largVarzea;
      const hDique = Math.min(alto, DIQUE_ALTO * varzea);
      const t = (d - inicio) / larg;
      if (t >= 1) return Math.min(original, base + hBaixada);
      // Sobe em `1 − (1 − u)²` até a crista (a 30% da largura) e desce em
      // curva suave até a baixada: sem degrau dos dois lados.
      const c = 0.3;
      const h = t <= c
        ? hDique * (1 - (1 - t / c) ** 2)
        : hBaixada + (hDique - hBaixada) * (1 - smoothstep(0, 1, (t - c) / (1 - c)));
      return Math.min(original, base + h);
    }
    base += hBaixada;
    alto -= hBaixada;
    inicio += largVarzea;
    if (alto <= 0) return original;
  }
  // R2: banco de cascalho na curva de dentro — uma rampa larga e baixa logo
  // acima da água (sobe rápido os primeiros centímetros, para a linha d'água
  // não andar sobre ele), antes da subida da margem. Altura e largura crescem
  // juntas com o peso: sem degrau quando o cascalho some.
  if (cascalho > 0) {
    const largBanco = LARGURA_BANCO * cascalho;
    const hBanco = Math.min(alto, ALTURA_BANCO * cascalho);
    if (d <= inicio + largBanco) {
      const t = (d - inicio) / largBanco;
      return Math.min(original, base + hBanco * (1 - (1 - t) ** 2));
    }
    base += hBanco;
    alto -= hBanco;
    inicio += largBanco;
    if (alto <= 0) return original;
  }
  // R2: o barranco sobe em parede só uma fração `parede` da altura; o resto
  // vem em encosta mansa por cima (degrau baixo com a rampa atrás, ou a
  // parede inteira). Fora do barranco a fração é 1 (perfil da A8c).
  const frac = 1 - barranco * (1 - parede);
  const h1 = alto * frac;
  // R1: o gramado abre a subida em encosta mansa (até `GRAMADO_ALARGA` vezes
  // mais larga, nunca menos de ~1,5 u) com expoente baixo.
  // N6: o vale tem a escala do rio — onde o rio corta a soleira no plano,
  // a encosta é mansa (`VALE_PLANO`); íngreme só na serra (garganta).
  // R5: na saída da garganta a encosta abre em rampa de laje (~30° no pé).
  const vale0 = valeEm(r, p.s);
  const vale = vale0 + Math.max(0, VALE_SAIDA - vale0) * saidaNoPonto(r, p);
  const largura = Math.max(0.2 + 1.3 * gramado,
    h1 * (vale + (VALE_BARRANCO - vale) * barranco) * (1 + GRAMADO_ALARGA * gramado));
  const u = (d - inicio) / largura;
  if (u < 1) return Math.min(original, base + h1 * (1 - (1 - u) ** (1.5 + 2 * barranco - 0.3 * gramado)));
  const h2 = alto - h1;
  if (h2 <= 1e-4) return original;
  const v = (d - inicio - largura) / Math.max(0.3, h2 * vale);
  if (v >= 1) return original;
  /** @copia smoothstep: a multiplicação em outra ordem muda o último bit do relevo, e o mundo semeado. */
  return Math.min(original, base + h1 + h2 * v * v * (3 - 2 * v));
}

/** MA2: a inclinação (u por u) a que a encosta do vale da montanha tende (~29°: marcha cheia) e a largura (u) em que ela nasce mansa, junto da água. */
const INCLINACAO_VALE = 0.55;
const FUNDO_DO_VALE = 4;

/** MA2: distância (u) da praia em que o vale da montanha começa a sumir na encosta e em que acaba. */
const FIM_DO_VALE: readonly [number, number] = [13, 32];
/** MA2: o maior corte (u) do vale junto da praia; ele diminui até zero no fim do vale, sem empinar a encosta. */
const CORTE_VALE = 11;
/** MA2: subida (u por u) da ladeira entre a praia e o corte, onde o rio corre mais fundo que ele, e quanto ela empina por u: sempre alcança o chão antes do fim do vale. */
const PAREDE_VALE = 1.2;
const PAREDE_CRESCE = 0.1;
/** MA2: quanto a margem erguida fica mais íngreme por u, para sempre alcançar o chão da encosta antes do fim do vale. */
const MARGEM_CAI = 0.04;
/** Até onde (u do eixo) um trecho de rio mexe na encosta: o fim do vale e a meia largura do rio maior. */
const ALCANCE_VALE = 38;

/** MA2: quanto (u) o rio da montanha corre abaixo do chão que o leva, e em quantos pontos rio abaixo o declive paga por isso. */
const CAVA_VALE = 3;
const PONTOS_CAVA = 12;
/** MA2: o rio desce até ficar `FOLGA_LADO` u sob o lado mais baixo do vale, cavando no máximo `CAVA_LADO` u. */
const FOLGA_LADO = 0.8;
const CAVA_LADO = 7;
/** MA2: quanto (u) o chão do caminho pode ficar abaixo do destino do rio antes de o trecho ser recusado. */
const FOLGA_BAIXO = 0.4;
/** MA2: quanto (u) o chão do caminho pode voltar a subir: mais que isso, o corte viraria desfiladeiro. */
const LOMBADA = 5;
/** MA2: na montanha, a lâmina de outro rio só puxa a deste a menos de `JUNTO` u; além, a rampa empina `LONGE_JUNTO` por u². */
const JUNTO = 2;
const LONGE_JUNTO = 4;
/** MA2: a que distâncias (u) da beira o lado mais baixo é medido. */
const LADOS_DO_VALE = [2, 5, 9] as const;
/** MA2: a margem que o chão baixo ao lado ganha: sobe até `MARGEM_ALTA` u sobre a água a `MARGEM_LARGA` u dela e desce por fora a `MARGEM_FORA` u por u. */
const MARGEM_ALTA = 0.8;
const MARGEM_LARGA = 4;
const MARGEM_FORA = 0.5;

/**
 * MA2: afunda o perfil `alvo` do rio na montanha: o rio corre no fundo de um
 * vale, não rente à encosta lisa. Só onde há declive rio abaixo que pague: no
 * pé da montanha o nível volta ao do chão, sem abrir canal na planície.
 */
function cavarVale(alvo: Float64Array, montes: Float64Array): void {
  const n = alvo.length - 1, desce = Float64Array.from(alvo);
  for (let i = 1; i <= n; i++) desce[i] = Math.min(desce[i], desce[i - 1]);
  for (let i = 0; i <= n; i++) {
    if (montes[i] > 0) alvo[i] = Math.min(alvo[i], desce[i] - montes[i] * Math.min(CAVA_VALE, 0.6 * (desce[i] - desce[Math.min(n, i + PONTOS_CAVA)])));
  }
}

/** MA2: na montanha, o chão (u sobre a beira) a `d` da praia do rio: quase plano junto da água, depois encosta que se anda a passo cheio. */
function encostaDoVale(d: number): number {
  return (INCLINACAO_VALE * d * d) / (d + FUNDO_DO_VALE);
}

/** MA2: a altura (u sobre a água) da margem erguida a `c` u da beira. */
function margemErguida(c: number): number {
  return c < MARGEM_LARGA ? MARGEM_ALTA * smoothstep(0, MARGEM_LARGA, c) : MARGEM_ALTA - (MARGEM_FORA + MARGEM_CAI * (c - MARGEM_LARGA)) * (c - MARGEM_LARGA);
}

/**
 * MA2: o vale do rio `r` em `(x, z)`: o chão cortado (`chao`), a altura até
 * onde a margem se ergue ao lado de chão baixo (`dique`) e a que nenhum chão
 * erguido passa (`teto`), para não tapar outro rio mais baixo.
 */
const noVale = { chao: 0, dique: -Infinity, teto: Infinity };

/**
 * Mede `noVale` pelo nível de todos os trechos perto, cada um com o peso do
 * inverso da distância (à beira e ao eixo) à sexta, e não só pelo mais próximo: no rio que desce a
 * montanha dois trechos vizinhos têm níveis muito diferentes, e trocar de um
 * para o outro abriria uma parede no meio do chão. O menor deles também não
 * serve: na torrente mais íngreme que o vale, o trecho de baixo cavaria a
 * margem do de cima.
 */
function medirVale(r: Rio, x: number, z: number, fator: number, original: number): void {
  const { niveis, raios, fino, blocos } = r, n = niveis.length - 1, nf = n * FINO, longe2 = ALCANCE_VALE * ALCANCE_VALE;
  let pesos = 0, soma = 0, c = Infinity;
  for (let k = 0; k * 4 < blocos.length; k++) {
    const fx = blocos[k * 4] - x, gx = x - blocos[k * 4 + 2], fz = blocos[k * 4 + 1] - z, gz = z - blocos[k * 4 + 3];
    const ex = fx > 0 ? fx : gx > 0 ? gx : 0, ez = fz > 0 ? fz : gz > 0 ? gz : 0;
    if (ex * ex + ez * ez > longe2) continue;
    for (let i = k * BLOCO_RIO, fim = Math.min(nf, (k + 1) * BLOCO_RIO); i < fim; i++) {
      const ax = fino[i * 2], az = fino[i * 2 + 1], sx = fino[i * 2 + 2] - ax, sz = fino[i * 2 + 3] - az, l2 = sx * sx + sz * sz;
      const u = l2 > 0 ? clamp01(((x - ax) * sx + (z - az) * sz) / l2) : 0;
      const qx = x - (ax + sx * u), qz = z - (az + sz * u), q2 = qx * qx + qz * qz;
      if (q2 >= longe2) continue;
      const t = (i + u) / FINO, j = Math.min(n - 1, Math.floor(t));
      // O raio do rio (`raioRio`) ali, escrito por extenso: esta é a conta mais repetida da montanha.
      const s = t / n * n, l = s < n ? Math.floor(s) : n - 1, raio = raios[l] + (raios[l + 1] - raios[l]) * ((s < n ? s : n) - l);
      // O peso some no alcance: nenhum trecho entra de repente.
      // Da beira, não do eixo: onde a largura muda (poço, lago) o trecho mais perto não troca de repente.
      const daBeira = Math.max(0, Math.sqrt(q2) - raio * fator * AGUA_NO_RAIO);
      const w = (1 - q2 / longe2) / ((daBeira + 0.5) ** 2 * (q2 + 0.05) ** 2);
      pesos += w;
      soma += w * (niveis[j] + (niveis[j + 1] - niveis[j]) * (t - j));
      if (daBeira < c) c = daBeira;
    }
  }
  noVale.chao = original;
  noVale.dique = -Infinity;
  noVale.teto = Infinity;
  if (c === Infinity) return;
  const nivel = soma / pesos - 0.03;
  const d = Math.max(0, c - PRAIA_BEIRA);
  const encosta = nivel + encostaDoVale(d);
  // Na encosta tão íngreme quanto o vale ele não acabaria nunca: some aos poucos, antes da caixa do rio.
  const some = smoothstep(FIM_DO_VALE[0], FIM_DO_VALE[1], d);
  const corte = CORTE_VALE * Math.max(0, 1 - d / FIM_DO_VALE[1]) ** 2;
  // O rio mais fundo que o corte: da praia o chão sobe em ladeira até ele, sem parede.
  if (corte > 0 && encosta < original) noVale.chao = Math.min(original, maxSuave(encosta, Math.min(original - corte, nivel + (PAREDE_VALE + PAREDE_CRESCE * d) * d), Math.min(1.5, corte, d + 0.01)));
  noVale.dique = nivel + margemErguida(c);
  noVale.teto = encosta + 0.03 + 40 * some;
}

/** M0: o chão mais baixo dos dois lados do ponto `i` do rio, até `LADOS_DO_VALE` u da beira (a `d` do eixo): na encosta, o lado que desce. */
function beiraMaisBaixa(pontos: Float64Array, i: number, d: number, semente: number, base: BaseRelevo): number {
  const a = Math.max(0, i - 1), b = Math.min(pontos.length / 2 - 1, i + 1);
  const sx = pontos[b * 2] - pontos[a * 2], sz = pontos[b * 2 + 1] - pontos[a * 2 + 1], l = hipot(sx, sz) || 1;
  const x = pontos[i * 2], z = pontos[i * 2 + 1];
  let menor = Infinity;
  for (const fora of LADOS_DO_VALE) {
    const k = (d + fora) / l;
    menor = Math.min(menor, base(x - sz * k, z + sx * k, semente), base(x + sz * k, z - sx * k, semente));
  }
  return menor;
}

/**
 * R2: largura (u) do banco de cascalho com o peso cheio, além da faixa rasa:
 * o banco acaba a ~1,9 u da linha d'água, dentro dos `MARGEM_MAX` (2 u) que o
 * desenho do chão lê.
 */
export const LARGURA_BANCO = 1.5;
/** R2: quanto o banco de cascalho sobe (u) do pé dele à subida da margem. */
const ALTURA_BANCO = 0.16;

/**
 * Barranco íngreme (A8c), 0..1, na margem do rio `r` do lado de `p`: na curva
 * de FORA, onde a correnteza escava e a margem desmorona, e no canal
 * encaixado (chão original mais de ~1 u acima da água), dos dois lados.
 * N2: a energia do rio decide onde (antes um ruído de ~9 u): a curva de fora
 * do rio com força vira barranco, a do rio lento não; o canal encaixado só no
 * rio forte. Contínuo em tudo. Longe do olho d'água, que tem a sua forma.
 */
function barrancoEm(
  r: Rio, p: PontoRio, x: number, z: number, original: number, semente: number, curva: number,
): number {
  const e = energiaDoRio(r, p.s);
  // A curva de fora do rio médio sempre escava (o meandro é isso); no fio,
  // só com força. A energia sobe a parede (`paredeEm`).
  const forca = Math.max(smoothstep(0.08, 0.3, e), (0.6 + 0.4 * smoothstep(0.05, 0.25, e)) * smoothstep(0.5, 0.9, raioRio(r, p.s)));
  const fora = smoothstep(0.2, 0.65, -curva) * forca;
  // No meandro encaixado, o lado de dentro continua a rampa mansa da praia.
  const canal = smoothstep(0.8, 1.8, original - p.nivel) * (0.45 + 0.55 * smoothstep(0.1, 0.3, e)) * (1 - smoothstep(0.02, 0.2, curva));
  const olho = smoothstep(RAIO_OLHO * 3, RAIO_OLHO * 6, hipot(x - r.pontos[0], z - r.pontos[1]));
  // N6: na garganta, parede dos dois lados. R5: menos na saída, a rampa de
  // laje por onde o lobo sobe.
  // Na metade da saída a parede já sumiu: a borda dela é rampa, não muro.
  const saida = Math.min(1, 2 * saidaNoPonto(r, p));
  return Math.min(1, Math.max(fora + canal, gargantaDoRio(r, p.s))) * olho * (1 - saida) * (1 - pesoDaMontanha(x, z, semente));
}


/**
 * Receita "gramado até a água" (R1, 2026-12-13), 0..1, no lado do rio `r` em
 * que está `p`: encosta mansa e larga, a grama até a beira, sem faixa de
 * lama. Nasce onde o chão do lado mal sobe acima da água (< ~0,4 u, medido a
 * 2 u além da beira, fora do vale cortado), no trecho reto ou de remanso, em
 * campo e planície (nem serra nem mata úmida), longe do olho d'água, do
 * barranco e do banco de cascalho. N2: só no rio calmo (energia baixa; antes
 * um ruído de ~14 u). Contínuo em tudo: a receita do lado vira devagar ao
 * longo do rio, sem fronteira.
 */
function gramadoEm(
  r: Rio, p: PontoRio, x: number, z: number, curva: number, barranco: number, cascalho: number,
  semente: number, base: BaseRelevo,
): number {
  const reto = 1 - smoothstep(0.3, 0.7, Math.abs(curva));
  if (reto <= 0 || barranco >= 1 || cascalho >= 1) return 0;
  // N6: o banco de cascalho pleno (≥ 0,5) não tem gramado — com o meandro
  // pela largura há muita curva média, onde as duas receitas se cruzavam.
  const n = (1 - smoothstep(0.12, 0.3, energiaDoRio(r, p.s))) * (1 - smoothstep(0.2, 0.5, cascalho));
  if (n <= 0) return 0;
  const olho = smoothstep(RAIO_OLHO * 3, RAIO_OLHO * 6, hipot(x - r.pontos[0], z - r.pontos[1]));
  if (olho <= 0) return 0;
  return reto * n * olho * contextoEmS(r, p.s, p.lado, 0, semente, base) * (1 - barranco);
}

/** O contexto do lado (`campo` 0: gramado, 1: várzea) interpolado na linha fina em `s`. */
function contextoEmS(r: Rio, s: number, lado: number, campo: number, semente: number, base: BaseRelevo): number {
  const nf = r.fino.length / 2 - 1;
  const t = s * nf;
  const i = Math.min(nf - 1, Math.floor(t)), u = t - i;
  const sinal = lado >= 0 ? 1 : 0;
  return contextoDoLado(r, i, sinal, semente, base, campo) * (1 - u) +
    contextoDoLado(r, i + 1, sinal, semente, base, campo) * u;
}

/** Contexto do gramado e da várzea por ponto da linha fina e lado (cache: NaN = ainda não calculado). */
const CONTEXTO_LADO = new WeakMap<Rio, Float32Array>();

/**
 * O que o gramado pede do lado `sinal` (1: `lado` > 0) no ponto `i` da linha
 * fina, 0..1: chão baixo — um ponto a 2 u além da beira, na normal do eixo,
 * a menos de ~0,35–0,7 u acima da água — em campo ou planície (a serra, chão
 * alto, e a mata, úmida, têm outras margens). Calculado uma vez por ponto e
 * guardado no rio: o chão e o bioma custam caro e mudam devagar.
 *
 * `campo` 1 (R3) é o que a várzea pede: o mesmo ponto a menos de ~0,3–0,6 u
 * acima da água, fora da serra (a mata úmida serve: é brejo).
 */
function contextoDoLado(r: Rio, i: number, sinal: number, semente: number, base: BaseRelevo, campo = 0): number {
  let cache = CONTEXTO_LADO.get(r);
  if (!cache) {
    cache = new Float32Array(r.fino.length * 2).fill(Number.NaN);
    CONTEXTO_LADO.set(r, cache);
  }
  const k = (i * 2 + sinal) * 2;
  const guardado = cache[k + campo];
  if (!Number.isNaN(guardado)) return guardado;
  const nf = r.fino.length / 2 - 1;
  const a = Math.max(0, i - 1), b = Math.min(nf, i + 1);
  const sx = r.fino[b * 2] - r.fino[a * 2], sz = r.fino[b * 2 + 1] - r.fino[a * 2 + 1];
  const l = hipot(sx, sz) || 1;
  const s = i / nf;
  const n = r.niveis.length - 1;
  const tn = s * n;
  const j = Math.min(n - 1, Math.floor(tn));
  const nivel = r.niveis[j] + (r.niveis[j + 1] - r.niveis[j]) * (tn - j);
  // Normal do lado: (−sz, sx) aponta para `lado` > 0.
  const alem = (raioRio(r, s) * AGUA_NO_RAIO + 2) * (sinal ? 1 : -1);
  const rx = r.fino[i * 2] - (sz / l) * alem, rz = r.fino[i * 2 + 1] + (sx / l) * alem;
  const acima = base(rx, rz, semente) - nivel;
  let v = 1 - smoothstep(0.35, 0.7, acima);
  let w = 1 - smoothstep(0.3, 0.6, acima);
  if (v > 0 || w > 0) {
    const h = elevacao(rx, rz, semente);
    const serra = 1 - smoothstep(0.5, 0.62, h);
    v *= serra * (1 - smoothstep(0.6, 0.68, umidade(rx, rz, h, semente)));
    w *= serra;
  }
  cache[k] = v;
  cache[k + 1] = w;
  // Devolve o que ficou guardado (Float32), não o Float64 da conta: a
  // primeira consulta tem de dar o mesmo que as seguintes.
  return cache[k + campo];
}

/**
 * Receita de margem (R1, 2026-12-13): o peso contínuo de cada tipo de margem
 * num lado do rio, escolhido pelo contexto (curva, altura do chão do lado,
 * bioma) e por ruídos largos — sem fronteira entre um tipo e outro. O perfil
 * do chão (`chaoCortado`), a grama e a lama leem a mesma receita. Os tipos
 * das etapas seguintes entram como campos novos (R2: `cascalho` e `parede`).
 */
export interface ReceitaMargem {
  /** A8c: parede de terra na curva de fora e no canal encaixado. */
  barranco: number;
  /** R1: encosta mansa com a grama até a água (e um pouco dentro dela). */
  gramado: number;
  /** R2: banco de seixos largo e baixo na curva de dentro forte. */
  cascalho: number;
  /**
   * R2: fração (0,3..1) da altura da margem que o barranco sobe em parede; o
   * resto vem em encosta mansa por cima. Só vale onde há `barranco`.
   */
  parede: number;
  /** R3: várzea / brejo — faixa larga quase no nível, com dedos d'água e poças rasas. */
  varzea: number;
  /**
   * N2: curva do rio no ponto (−1..1, > 0: vira para o lado de `lado` > 0,
   * com o atraso rio abaixo). Desloca o fundo para a margem de fora, aprofunda
   * o poço da curva e deixa raso o trecho entre as curvas.
   */
  talvegue: number;
  /** R3: largura (u) da faixa da várzea além da faixa rasa (já com o peso). */
  largVarzea: number;
  /**
   * R3: distância com sinal (u, aproximada) à beira dos dedos d'água e das
   * poças da várzea: > 0 dentro. Entra no contorno da água (`aguaEm`) e
   * afunda o chão (`chaoCortado`); `-Infinity` fora da várzea.
   */
  poca: number;
}

const SEM_RECEITA: ReceitaMargem = {
  barranco: 0, gramado: 0, cascalho: 0, parede: 1, varzea: 0, talvegue: 0, largVarzea: 0, poca: -Infinity,
};

function receitaEm(
  r: Rio, p: PontoRio, x: number, z: number, original: number, semente: number, base: BaseRelevo,
): ReceitaMargem {
  const talvegue = curvaAssinada(r, p.s);
  const curva = talvegue * Math.sign(p.lado);
  const barranco = barrancoEm(r, p, x, z, original, semente, curva);
  const cascalho = cascalhoEm(r, p.s, x, z, curva, semente);
  const gramado = gramadoEm(r, p, x, z, curva, barranco, cascalho, semente, base);
  const parede = barranco > 0 ? paredeEm(r, p.s) : 1;
  const varzea = varzeaEm(r, p, x, z, curva, barranco, cascalho, semente, base);
  const largVarzea = varzea > 0 ? larguraDaVarzea(varzea, x, z, semente) : 0;
  // As poças valem também fora da várzea do ponto: cada uma é decidida pela
  // receita no centro dela, e a borda dela não pode ser cortada pela do lado.
  const poca = pocaEm(r, x, z, semente, base);
  return { barranco, gramado, cascalho, parede, varzea, talvegue, largVarzea, poca };
}

function larguraDaVarzea(varzea: number, x: number, z: number, semente: number): number {
  return Math.min(1, 2 * varzea) * (LARG_VARZEA[0] + (LARG_VARZEA[1] - LARG_VARZEA[0]) *
    ruidoValor(x / 9, z / 9, sal(S_LARG_VARZEA, semente)));
}

const S_VARZEA = 61561;
const S_LARG_VARZEA = 61567;
/** R3/N5: largura da faixa da várzea (u), mínima e máxima, por um ruído de ~9 u; cheia já com metade do peso. */
const LARG_VARZEA: readonly [number, number] = [5, 8];
/** R3: até onde, além da beira do lago terminal, a várzea alcança (u); o pântano, mais longe. */
const ALCANCE_LAGO = 24;
const ALCANCE_PANTANO = 34;

/**
 * Várzea / brejo (R3, 2026-12-13), 0..1, no lado do rio `r` em que está `p`:
 * a baixada perto do lago terminal (e mais longe em volta do pântano), onde o
 * chão do lado mal sobe acima da água (< ~0,3–0,6 u, o mesmo ponto do
 * contexto do gramado). Fora da curva forte, do barranco e do banco de
 * cascalho, e da boca da foz (a margem ali é a do lago); um ruído de ~16 u
 * apaga alguns trechos e, desde a N2, o rio com força não tem. Contínua em tudo.
 */
function varzeaEm(
  r: Rio, p: PontoRio, x: number, z: number, curva: number, barranco: number, cascalho: number,
  semente: number, base: BaseRelevo,
): number {
  const t = r.terminal;
  if (!t || barranco >= 1) return 0;
  const alcance = t.pantano ? ALCANCE_PANTANO : ALCANCE_LAGO;
  const perto = 1 - smoothstep(alcance * 0.5, alcance, hipot(x - t.x, z - t.z) - t.raio);
  if (perto <= 0) return 0;
  // Na boca que abre no lago (os últimos ~5%) a margem é a do lago: sem várzea.
  const boca = 1 - smoothstep(0.9, 0.95, p.s);
  if (boca <= 0) return 0;
  const reto = 1 - smoothstep(0.5, 0.9, Math.abs(curva));
  if (reto <= 0) return 0;
  // N2: o rio com força não tem várzea. O ruído de ~16 u fica até a N5, que
  // refaz a várzea como dique e lagoas: sem ele a baixada do lago do início
  // virava várzea inteira e as poças caíam na costura do rio editável.
  const n = smoothstep(0.28, 0.42, ruidoValor(x / 16, z / 16, sal(S_VARZEA, semente))) *
    (1 - smoothstep(0.05, 0.2, energiaDoRio(r, p.s)));
  if (n <= 0) return 0;
  const lado = contextoEmS(r, p.s, p.lado, 1, semente, base);
  return perto * boca * reto * n * lado * (1 - barranco) * (1 - cascalho);
}

// --- lagoas da planície (N5, 2026-12-13) -----------------------------------

/**
 * N5: meia largura (u) das pontas da lagoa — redondas: abaixo de ~1,3 u a
 * treliça de 0,5 u desenha a ponta solta como polígono de quinas (R4).
 */
const PONTA_LAGOA = 1.35;
/** N5: meia largura (u) no meio da lagoa, mínima e máxima. */
const MEIA_LAGOA: readonly [number, number] = [1.6, 2.1];
/** N5: meio comprimento (u, ao longo do arco), mínimo e máximo. */
const COMP_LAGOA: readonly [number, number] = [3, 6.5];
/**
 * N5: terra (u) entre a ponta de uma lagoa solta e a água: o dique. Com o
 * máximo suave de 1,6 u, uma tira mais estreita que ~1 u viraria gargalo.
 */
const DIQUE_LAGOA = 1.6;
/** N5: chance de a lagoa ser ligada à água por uma das pontas (as outras ficam soltas atrás do dique). */
const LIGADA = 0.35;
/** N5: meia largura (u) do sangradouro que liga a ponta da lagoa à água. */
const CANAL_LAGOA = 0.8;
/** N5: maior meio ângulo do arco (rad): o crescente fechado do meandro abandonado. */
const ARCO_MAX = 1.45;
/**
 * N5: fundo (u) no miolo da lagoa — além do raso do junco (0,3 u) fica um
 * espelho aberto, sem passar do fundo máximo do rio (a lâmina desceria).
 */
const FUNDO_LAGOA = 0.32;
/** N5: passo (u) ao longo do rio entre candidatos a lagoa, por lado. */
const PASSO_LAGOA = 8;
/** N5: chance de lagoa por candidato com a várzea cheia (antes da alternância, média 1/2, compensada). */
const CHANCE_LAGOA = 0.9;
const S_LAGOA = 61589;
/** Folga (u) da caixa da lagoa além da meia largura: fora dela o campo é < −4 e não mexe nas uniões. */
const CAIXA_LAGOA = 4.5;
/** Lagoas da várzea por rio (cache). */
const LAGOAS = new WeakMap<Rio, Float64Array[]>();

/**
 * Campo da lagoa `l` (N5): distância com sinal (u, > 0 dentro) a um arco de
 * círculo engrossado de `PONTA_LAGOA` nas pontas a `meia` no meio — a lagoa
 * alongada (arco aberto) ou em crescente (meandro abandonado). `l` = [cx, cz,
 * R, rumo do ápice, meio ângulo, meia, caixa x0, z0, x1, z1, ponta ligada].
 * `-Infinity` fora da caixa.
 */
function campoLagoa(l: Float64Array, x: number, z: number): number {
  if (x < l[6] || x > l[8] || z < l[7] || z > l[9]) return -Infinity;
  const dx = x - l[0], dz = z - l[1];
  let a = Math.atan2(dz, dx) - l[3];
  a -= Math.round(a / (2 * Math.PI)) * 2 * Math.PI;
  let dist: number, q: number;
  if (Math.abs(a) <= l[4]) {
    dist = Math.abs(hipot(dx, dz) - l[2]);
    q = a / l[4];
  } else {
    const ap = l[3] + Math.sign(a) * l[4];
    dist = hipot(dx - l[2] * Math.cos(ap), dz - l[2] * Math.sin(ap));
    q = 1;
  }
  const arco = PONTA_LAGOA + (l[5] - PONTA_LAGOA) * sino(q) - dist;
  if (!l[10]) return arco;
  // O sangradouro: cápsula da ponta ligada até dentro da água.
  const sx = l[13] - l[11], sz = l[14] - l[12];
  const u = clamp01(((x - l[11]) * sx + (z - l[12]) * sz) / (sx * sx + sz * sz || 1));
  const canal = CANAL_LAGOA - hipot(x - l[11] - sx * u, z - l[12] - sz * u);
  return maxSuave(arco, canal, 1);
}

/**
 * N5: liga a lagoa `l` à água pela ponta do lado `lado` (±1): um sangradouro
 * reto da ponta até `alvo` (dentro da lâmina) corta o dique. Só uma ponta.
 */
function ligaLagoa(l: Float64Array, lado: number, alvo: (x: number, z: number) => [number, number]): void {
  const a = l[3] + lado * l[4];
  const tx = l[0] + l[2] * Math.cos(a), tz = l[1] + l[2] * Math.sin(a);
  const [ex, ez] = alvo(tx, tz);
  l.set([lado, tx, tz, ex, ez], 10);
  l[6] = Math.min(l[6], ex - CANAL_LAGOA - CAIXA_LAGOA);
  l[7] = Math.min(l[7], ez - CANAL_LAGOA - CAIXA_LAGOA);
  l[8] = Math.max(l[8], ex + CANAL_LAGOA + CAIXA_LAGOA);
  l[9] = Math.max(l[9], ez + CANAL_LAGOA + CAIXA_LAGOA);
}

/** Pontos (x, z, meia largura, q de −1 a 1) ao longo do eixo da lagoa. */
function eixoDaLagoa(l: Float64Array, n = 12): number[][] {
  const out: number[][] = [];
  for (let k = 0; k <= n; k++) {
    const q = (k / n) * 2 - 1;
    const a = l[3] + q * l[4];
    out.push([l[0] + l[2] * Math.cos(a), l[1] + l[2] * Math.sin(a), PONTA_LAGOA + (l[5] - PONTA_LAGOA) * sino(q), q]);
  }
  return out;
}

/**
 * N5: forma da lagoa com o ápice (o meio do arco) em `(ax, az)`, a `e` u da
 * água, com a normal `(nx, nz)` apontando para longe dela. As pontas se
 * curvam para a água — o rio cortou o colo do meandro e a volta ficou — e
 * param a `DIQUE_LAGOA` dela: quanto mais longe o ápice, mais fechado o
 * crescente; rente ao dique, a lagoa é quase reta, deitada ao longo da água.
 * `h0` e `h1` são dois sorteios (largura, comprimento). `null` se não couber.
 */
function formaLagoa(
  ax: number, az: number, nx: number, nz: number, e: number, h0: number, h1: number,
): Float64Array | null {
  const meia = MEIA_LAGOA[0] + (MEIA_LAGOA[1] - MEIA_LAGOA[0]) * h0;
  // Flecha do arco: as pontas ficam a `DIQUE_LAGOA` da água.
  const flecha = e - PONTA_LAGOA - DIQUE_LAGOA;
  if (flecha < 0) return null;
  let comp = COMP_LAGOA[0] + (COMP_LAGOA[1] - COMP_LAGOA[0]) * h1;
  // Meio ângulo pela flecha: (1 − cos φ)/φ = flecha/comp, crescente em φ.
  const razao = (f: number): number => (1 - Math.cos(f)) / f;
  let phi: number;
  if (flecha / comp >= razao(ARCO_MAX)) {
    phi = ARCO_MAX;
    comp = flecha / razao(ARCO_MAX);
  } else {
    let lo = 0, hi = ARCO_MAX;
    for (let k = 0; k < 30; k++) {
      const m = (lo + hi) / 2;
      if (razao(m) < flecha / comp) lo = m;
      else hi = m;
    }
    phi = Math.max(0.02, (lo + hi) / 2);
  }
  let R = comp / phi;
  // A terra dentro do crescente sem tira fina: raio de dentro ≥ 1,6 u.
  if (R < meia + 1.6) {
    R = meia + 1.6;
    if (flecha / R >= 1) return null;
    phi = Math.acos(1 - flecha / R);
  }
  const cx = ax - nx * R, cz = az - nz * R, a0 = Math.atan2(nz, nx);
  const l = Float64Array.of(cx, cz, R, a0, phi, meia, Infinity, Infinity, -Infinity, -Infinity, 0, 0, 0, 0, 0);
  for (const [px, pz] of eixoDaLagoa(l)) {
    l[6] = Math.min(l[6], px - meia - CAIXA_LAGOA);
    l[7] = Math.min(l[7], pz - meia - CAIXA_LAGOA);
    l[8] = Math.max(l[8], px + meia + CAIXA_LAGOA);
    l[9] = Math.max(l[9], pz + meia + CAIXA_LAGOA);
  }
  return l;
}

/** Soma (u) da montanha a partir da qual não há lagoa ao lado do rio nem do lago: entre as rochas ela parece rio cortado, ou um poço. */
const SEM_LAGOA = 0.5;
const entreAsRochas = (x: number, z: number, semente: number): boolean => somaDaMontanha(x, z, semente) > SEM_LAGOA;

/** N5: uma lagoa como arco (para os testes e a leitura de fora). */
export interface LagoaArco {
  /** Centro e raio do arco do eixo, rumo do ápice (rad) e meio ângulo. */
  cx: number; cz: number; raio: number; rumo: number; meioAngulo: number;
  /** Meia largura no meio (nas pontas, `PONTA_LAGOA`). */
  meia: number;
  /** Ponta ligada à água por sangradouro (±1) ou 0. */
  ligada: number;
}

function comoArco(l: Float64Array): LagoaArco {
  return { cx: l[0], cz: l[1], raio: l[2], rumo: l[3], meioAngulo: l[4], meia: l[5], ligada: l[10] };
}

/**
 * N5: as lagoas da várzea do rio `r`.
 * @soTeste mostra as lagoas que `aguaEm` usa por dentro, para conferir a forma delas.
 */
export function lagoasDaVarzea(r: Rio, semente: number, base: BaseRelevo): LagoaArco[] {
  return lagoasDoRio(r, semente, base).map(comoArco);
}

/** Raio (u, do centro do lago) até onde o banhado em volta dele vai. */
function alcanceDoBanhado(b: Pick<Bacia, 'pantano' | 'raioLago'>): number {
  return Math.max(b.pantano ? BANHADO_PANTANO : 0, b.raioLago * RELEVO_LAGO + BANHADO_LAGO);
}

/** O lago `b` pode mexer no chão e na água a `r` u do centro dele? */
function noAlcanceDoLago(b: Bacia, r: number): boolean {
  return r < b.raioLago * (RELEVO_LAGO + 0.6);
}

/**
 * N5: as lagoas do banhado do lago `b`.
 * @soTeste mostra as lagoas que `aguaEm` usa por dentro, para conferir a forma delas.
 */
export function lagoasDoBanhado(b: Bacia, semente: number, base: BaseRelevo): LagoaArco[] {
  const alcance = alcanceDoBanhado(b);
  const out: LagoaArco[] = [];
  const i0 = Math.floor((b.lagoX - alcance) / PASSO_POCA_LAGO), i1 = Math.floor((b.lagoX + alcance) / PASSO_POCA_LAGO);
  const j0 = Math.floor((b.lagoZ - alcance) / PASSO_POCA_LAGO), j1 = Math.floor((b.lagoZ + alcance) / PASSO_POCA_LAGO);
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
    const l = criarPocaDoLago(b, i, j, semente, base);
    if (l) out.push(comoArco(l));
  }
  return out;
}

/**
 * N5: a lagoa `l` cabe? Cada ponto do eixo fica a `DIQUE_LAGOA` da água além
 * da meia largura (`distAgua` dá a distância à beira) e longe das outras lagoas (sem se fundir em mancha).
 */
function lagoaCabe(l: Float64Array, distAgua: (x: number, z: number) => number, outras: Float64Array[]): boolean {
  for (const [px, pz, w] of eixoDaLagoa(l)) {
    if (distAgua(px, pz) < w + DIQUE_LAGOA * 0.8) return false;
    for (const o of outras) if (campoLagoa(o, px, pz) > -(w + DIQUE_LAGOA)) return false;
  }
  return true;
}

/**
 * Lagoas da várzea do rio `r` (N5), sorteadas uma vez: candidatos a cada
 * `PASSO_LAGOA` u ao longo da linha, um de cada lado. A várzea logo atrás do
 * dique decide a chance (com a alternância de lados da R3: o meandro antigo
 * ia de um lado e do outro); o ápice cai na baixada, entre a flecha mínima e
 * o fim da faixa. A beira conta com a margem que ondula (até `IRREGULAR_RIO`).
 */
function lagoasDoRio(r: Rio, semente: number, base: BaseRelevo): Float64Array[] {
  const guardado = LAGOAS.get(r);
  if (guardado) return guardado;
  const out: Float64Array[] = [];
  LAGOAS.set(r, out);
  const t = r.terminal;
  if (!t) return out;
  const nf = r.fino.length / 2 - 1;
  const acc = arcoDaLinha(r.fino);
  const sl = sal(S_LAGOA, semente);
  const id = (Math.floor(r.pontos[0] * 13 + r.pontos[1] * 7) & 0xffff) * 64;
  const distAgua = (x: number, z: number): number => {
    const p = pontoNoRio(r, x, z, 40);
    const doRio = p.distancia - beiraLarga(raioRio(r, p.s));
    // O lago terminal: o círculo com o desvio máximo do relevo (N4).
    const doLago = hipot(x - t.x, z - t.z) - t.raio * (1 + DESLOCA_LAGO);
    return Math.min(doRio, doLago);
  };
  let i = 0;
  for (let k = 0; (k + 1) * PASSO_LAGOA < acc[nf]; k++) {
    for (const sg of [-1, 1]) {
      const hh = sorteioDoLado(k, sg, id, sl);
      const c = pontoAoLongo(r.fino, acc, (k + 0.5 + 0.6 * (hh(0) - 0.5)) * PASSO_LAGOA, i);
      i = c.j;
      const { x: px, z: pz } = c;
      if (entreAsRochas(px, pz, semente)) continue;
      // Normal do lado: (−dz, dx) aponta para `lado` > 0.
      const nx = -c.dz * sg, nz = c.dx * sg;
      const s = (i + c.u) / nf;
      const beira = beiraLarga(raioRio(r, s));
      const bx = px + nx * (beira + 2.5), bz = pz + nz * (beira + 2.5);
      const pc = pontoNoRio(r, bx, bz);
      if (Math.sign(pc.lado) !== sg) continue;
      const curva = curvaDoLado(r, pc.s, pc.lado);
      const original = base(bx, bz, semente);
      const barranco = barrancoEm(r, pc, bx, bz, original, semente, curva);
      const cascalho = cascalhoEm(r, pc.s, bx, bz, curva, semente);
      const varzea = varzeaEm(r, pc, bx, bz, curva, barranco, cascalho, semente, base);
      if (varzea < 0.35) continue;
      if (hh(1) >= Math.min(0.95, CHANCE_LAGOA * varzea * 2 * alternaEnseada(r, pc, semente))) continue;
      // O ápice na baixada: a borda de fora da lagoa até o fim da faixa.
      const meia = MEIA_LAGOA[0] + (MEIA_LAGOA[1] - MEIA_LAGOA[0]) * hh(5);
      const fim = raioRio(r, s) * AGUA_NO_RAIO + PRAIA_BEIRA + larguraDaVarzea(varzea, bx, bz, semente) + 0.5 - meia - beira;
      const eMin = PONTA_LAGOA + DIQUE_LAGOA;
      if (fim < eMin) continue;
      const e = eMin + (fim - eMin) * hh(2);
      const lagoa = formaLagoa(px + nx * (beira + e), pz + nz * (beira + e), nx, nz, e, hh(5), hh(6));
      if (!lagoa || !lagoaCabe(lagoa, distAgua, out)) continue;
      // O sangradouro vai até 0,6 u dentro da lâmina, no ponto do rio mais perto da ponta.
      if (hh(3) < LIGADA) {
        ligaLagoa(lagoa, hh(4) < 0.5 ? -1 : 1, (tx, tz) => {
          const q = pontoNoRio(r, tx, tz);
          const ox = -q.dz * Math.sign(q.lado || 1), oz = q.dx * Math.sign(q.lado || 1);
          const dentro = Math.max(0, raioRio(r, q.s) * AGUA_NO_RAIO - 0.6);
          return [tx - ox * (q.distancia - dentro), tz - oz * (q.distancia - dentro)];
        });
      }
      out.push(lagoa);
    }
  }
  return out;
}

/**
 * R3: arredondamento (u) da união das poças entre si: fecha as tiras de terra
 * mais estreitas que ~0,8 u entre duas delas (a malha as desenhava em quina).
 */
const UNIAO_POCAS = 1.6;
/** R3: arredondamento (u) da união das poças com a lâmina do rio (fecha as ilhas de terra estreitas). */
const UNIAO_POCA = 1.6;
/**
 * Lagoas da várzea (N5; eram os dedos d'água e as poças da R3, cápsulas
 * deitadas na normal do rio, que liam como pente): lagoas alongadas e em
 * crescente atrás do dique, paralelas ao rio, ligadas a ele por uma ponta
 * só em ~1/3 delas (`lagoasDoRio`). Devolve a distância com sinal à beira
 * delas, unidas por máximo suave: > 0 dentro; `-Infinity` sem lagoa perto.
 */
function pocaEm(r: Rio, x: number, z: number, semente: number, base: BaseRelevo): number {
  const t = r.terminal;
  if (!t) return -Infinity;
  const alcance = t.pantano ? ALCANCE_PANTANO : ALCANCE_LAGO;
  if (hipot(x - t.x, z - t.z) - t.raio > alcance + ALCANCE_VARZEA) return -Infinity;
  let melhor = -Infinity;
  for (const l of lagoasDoRio(r, semente, base)) {
    const d = campoLagoa(l, x, z);
    if (d === -Infinity) continue;
    melhor = melhor === -Infinity ? d : maxSuave(melhor, d, UNIAO_POCAS);
  }
  return melhor;
}

/** R3 (ajuste do operador): comprimento (u) de um par de enseadas, uma de cada lado. */
const ONDA_ENSEADA = 13;
const S_ENSEADA = 61583;

/**
 * Alternância das enseadas da várzea (ajuste do operador, 2026-12-13), 0..1:
 * uma de frente para a outra não é natural — elas se alternam de um lado e
 * do outro, como se o rio serpenteasse dentro da faixa enquanto o meio segue
 * reto. Uma onda ao longo do rio (`ONDA_ENSEADA`, a fase torcida por um
 * ruído de ~20 u para não ficar regular) liga um lado quando desliga o outro.
 */
function alternaEnseada(r: Rio, pc: PontoRio, semente: number): number {
  const aoLongo = pc.s * (r.fino.length / 2 - 1) * 0.5;
  const fase = (aoLongo / ONDA_ENSEADA) * Math.PI * 2 +
    3 * ruidoValor(aoLongo / 20, r.pontos[0], sal(S_ENSEADA, semente));
  return smoothstep(-0.35, 0.35, Math.sin(fase) * Math.sign(pc.lado));
}


/**
 * Banco de cascalho (R2, 2026-12-13), 0..1, no lado do rio `r` (à fração `s`
 * dele) cuja curva é `curva`: na curva de DENTRO a água perde força e deposita seixos — a
 * praia da A8b vira um banco largo e baixo. N2: em quase toda curva do rio
 * médio (antes um ruído de ~11 u apagava a maioria): cresce com a curvatura
 * e com o tamanho do rio (o fio da nascente não tem), e a energia o completa
 * (o rio forte carrega mais seixo); longe do olho d'água, e nada na foz (a
 * curva já é 0 ali). Contínuo em tudo, como as outras receitas.
 */
function cascalhoEm(r: Rio, s: number, x: number, z: number, curva: number, _semente: number): number {
  const forte = smoothstep(0.3, 0.7, curva);
  if (forte <= 0) return 0;
  const tamanho = smoothstep(0.5, 1, raioRio(r, s));
  const carga = 0.7 + 0.3 * smoothstep(0, 0.25, energiaDoRio(r, s));
  const olho = smoothstep(RAIO_OLHO * 3, RAIO_OLHO * 6, hipot(x - r.pontos[0], z - r.pontos[1]));
  // N6: a garganta tem parede dos dois lados, sem banco (a R5 põe a laje).
  const garganta = 1 - smoothstep(0, 0.05, gargantaDoRio(r, s));
  return forte * tamanho * carga * olho * garganta;
}

/**
 * Altura da parede do barranco (R2), em fração da altura da margem: a parede
 * inteira (terra cortada do pé ao gramado) ou um degrau baixo, de ~30% da
 * altura, com a encosta mansa atrás. N2: o rio de mais energia corta a parede
 * inteira (antes um ruído de ~12 u alternava as duas).
 */
function paredeEm(r: Rio, s: number): number {
  return Math.max(0.3 + 0.7 * smoothstep(0.04, 0.25, energiaDoRio(r, s)), gargantaDoRio(r, s));
}

/**
 * N6: garganta do rio `r` à fração `s` (0..1): onde a soleira na serra foi
 * cortada fundo. Ali a margem e o leito são laje de pedra (R5).
 */
export function gargantaDoRio(r: Rio, s: number): number {
  return interpolaNoRio(r.garganta, s);
}

/**
 * R5: saída da garganta (0..1) do rio `r` no ponto de mundo `(x, z)`: a
 * parede vira rampa de laje (ver `saidasDaGarganta`). Medida no MUNDO, pelo
 * eixo de cada saída (do ponto do rio para o lado dela), e não pela fração do
 * rio: no alto da rampa, numa curva, o ponto do eixo mais perto anda vários u
 * e a parede voltava no meio dela. Cheia até `SAIDA_CHEIA` u do eixo, some em
 * `SAIDA_FIM`, um pouco mais larga em cima (`SAIDA_LEQUE`); nada do outro lado.
 */
export function saidaEm(r: Rio, x: number, z: number): number {
  const sd = r.saidas;
  let v = 0;
  for (let k = 0; k < sd.length; k += 4) {
    const rx = x - sd[k], rz = z - sd[k + 1];
    if (Math.abs(rx) > 30 || Math.abs(rz) > 30) continue;
    const nx = sd[k + 2], nz = sd[k + 3];
    const fora = rx * nx + rz * nz;
    if (fora <= 0) continue;
    const ao = Math.abs(rx * nz - rz * nx);
    const leque = SAIDA_LEQUE * fora;
    v = Math.max(v, 1 - smoothstep(SAIDA_CHEIA + leque, SAIDA_FIM + leque, ao));
  }
  return v;
}

/** R5: a saída da garganta (`saidaEm`) no ponto da margem `p` do rio `r` (posição refeita pelo pé no eixo). */
function saidaNoPonto(r: Rio, p: PontoRio): number {
  if (!r.saidas.length) return 0;
  const nf = r.fino.length / 2 - 1;
  const t = Math.min(nf, Math.max(0, p.s * nf));
  const i = Math.min(nf - 1, Math.floor(t)), u = t - i;
  const fx = r.fino[i * 2] + (r.fino[i * 2 + 2] - r.fino[i * 2]) * u;
  const fz = r.fino[i * 2 + 1] + (r.fino[i * 2 + 3] - r.fino[i * 2 + 1]) * u;
  // `lado` é a distância com sinal; a normal esquerda é (−dz, dx).
  return saidaEm(r, fx - p.dz * p.lado, fz + p.dx * p.lado);
}

/** R5: laje de pedra (0..1) do rio `r` à fração `s`: margem e leito de rocha. */
export function lajeDoRioEm(r: Rio, s: number): number {
  return interpolaNoRio(r.laje, s);
}

/**
 * B26 (lote L11): até onde a laje é rocha à vista na margem — a mesma faixa
 * que o chão pinta (`terreno_relevo_view`: rocha cheia até ~1 u da água,
 * sumindo até ~1,8 u, recortada por um ruído de ~1,8 u).
 */
export const LAJE_ROCHA: readonly [number, number] = [1.0, 1.8];
const S_LAJE_ROCHA = 52817;
const S_LAJE_FENDA = 52831;

/**
 * B26: quanto o chão da margem é rocha da laje (0..1), pela laje do rio
 * (`MargemViva.laje`, a mesma rampa 0,15–0,6 do desenho) e pela distância
 * `longe` (u) à linha d'água. Na rocha não nasce planta da beira nem grama
 * (só nas fendas, `fendaDaLaje`).
 */
export function rochaDaLaje(laje: number, longe: number, x: number, z: number, semente: number): number {
  if (laje <= 0.15) return 0;
  const r = (ruidoValor(x / 1.8, z / 1.8, S_LAJE_ROCHA + semente) - 0.5) * 0.8;
  return smoothstep(0.15, 0.6, laje) * (1 - smoothstep(LAJE_ROCHA[0], LAJE_ROCHA[1], longe + r));
}

/**
 * B26: fendas da laje (0..1): linhas finas e tortas (um ruído de ~0,8 u perto
 * do meio), ~1/6 da área. É ali que a rocha guarda um pouco de terra: musgo
 * e capim baixo.
 */
export function fendaDaLaje(x: number, z: number, semente: number): number {
  const n = ruidoValor(x / 0.8, z / 0.8, S_LAJE_FENDA + semente);
  return 1 - smoothstep(0.04, 0.09, Math.abs(n - 0.5));
}

/** N6: largura da encosta do vale por u de corte no ponto `s`: mansa no plano, íngreme na serra. */
function valeEm(r: Rio, s: number): number {
  return VALE_PLANO + (VALE - VALE_PLANO) * interpolaNoRio(r.serra, s);
}

/** Valor por ponto de `pontos` interpolado em `s` (0 nascente, 1 destino). */
function interpolaNoRio(v: Float32Array | Float64Array, s: number): number {
  const n = v.length - 1;
  const t = Math.min(n, Math.max(0, s * n));
  const i = Math.min(n - 1, Math.floor(t));
  return v[i] + (v[i + 1] - v[i]) * (t - i);
}

/**
 * Forma do olho d'água (A8b): o raio no ângulo de `(x, z)` em volta da
 * nascente, em fração de `RAIO_OLHO`. Dois lóbulos suaves (harmônicos 2 e 3,
 * fase pela posição da nascente) e um pouco mais comprido rio acima: poço de
 * mina, não círculo de compasso. Ondas longas: sem quina na malha de 0,5 u.
 */
function formaDoOlho(r: Rio, x: number, z: number): number {
  const ox = r.pontos[0], oz = r.pontos[1];
  const ang = Math.atan2(z - oz, x - ox);
  const saida = Math.atan2(r.pontos[3] - oz, r.pontos[2] - ox);
  const f1 = hash2(Math.floor(ox * 8), Math.floor(oz * 8), S_OLHO) * Math.PI * 2;
  const f2 = hash2(Math.floor(oz * 8), Math.floor(ox * 8), S_OLHO + 1) * Math.PI * 2;
  const montante = Math.cos(ang - saida - Math.PI);
  return 0.9 + 0.12 * Math.cos(2 * ang + f1) + 0.08 * Math.cos(3 * ang + f2) + 0.1 * Math.max(0, montante);
}
const S_OLHO = 61483;
/** MA2: quanto a volta do olho d'água empina por u: chega à altura da ladeira do vale antes de acabar. */
const OLHO_CRESCE = 0.5;

/**
 * Chão do olho d'água (A8b) a `d` da nascente: fundo plano `PROF_OLHO` sob o
 * nível dela até metade do raio do poço, depois sobe em sino até o flanco do
 * vale (o mesmo `VALE` do leito).
 */
function chaoDoOlho(r: Rio, original: number, d: number, monte: number): number {
  const corte = original - Math.max(LEITO_MIN, r.niveis[0] - PROF_OLHO);
  if (corte <= 0) return original;
  const raio = RAIO_OLHO / AGUA_NO_RAIO;
  const largura = raio + corte * VALE;
  if (d >= largura) return original;
  const nucleo = raio * 0.5;
  const k = d <= nucleo ? 1 : sino((d - nucleo) / (largura - nucleo));
  const vale = original - corte * k;
  // M0: na encosta o corte acaba logo, senão a volta do olho vira degrau.
  return monte > 0 ? vale + monte * (Math.max(vale, Math.min(original, r.niveis[0] + (INCLINACAO_VALE + OLHO_CRESCE * Math.max(0, d - raio)) * (d - raio))) - vale) : vale;
}

/** Até onde, a partir do eixo do rio principal, o afluente respeita o leito dele. */
const ALCANCE_CONFLUENCIA = 7;

/**
 * Leito do afluente perto do rio principal (A5, 2026-12-11): onde o principal
 * desce íngreme até a confluência, o corte do afluente (no nível da junção)
 * cavava sob a lâmina mais alta do principal um poço escuro. Perto do eixo do
 * principal o leito do afluente sobe, suave (`sino`), até o leito do
 * principal ali — nunca desce, e deixa ao afluente ao menos 5 cm de água.
 */
function leitoNaConfluencia(principal: Rio, x: number, z: number, leito: number, nivel: number): number {
  const q = pontoNoRio(principal, x, z, ALCANCE_CONFLUENCIA);
  if (q.distancia >= ALCANCE_CONFLUENCIA) return leito;
  const dele = Math.min(nivel - 0.05, Math.max(LEITO_MIN, q.nivel - profundidade(q.s, principal.fundo1)));
  if (dele <= leito) return leito;
  return leito + (dele - leito) * sino(q.distancia / ALCANCE_CONFLUENCIA);
}

/**
 * União suave dos contornos (A5c, 2026-12-11), em unidades: onde dois canais
 * (ou o rio e o lago) se encontram, a união pelo máximo deixava uma ponta de
 * terra em quina entre as margens. O máximo suave arredonda essa ponta numa
 * curva de ~`UNIAO` de raio, sem mexer no contorno longe da junção.
 */
const UNIAO = 1.2;
/** Subida do nível de um rio por unidade além do contorno dele (ver `aguaEm`). */
const RAMPA_NIVEL = 0.5;

/** Máximo suave polinomial: igual a `max` quando `|a − b| ≥ k`. */
function maxSuave(a: number, b: number, k: number): number {
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.max(a, b) + h * h * k * 0.25;
}

/**
 * Chão escavado e, se houver lâmina, o nível fixo local. `borda` é o contorno
 * analítico da água (A5c): distância com sinal, em unidades, até a beira do
 * lago (`MARGEM_LAGO`) ou da lâmina do rio (`AGUA_NO_RAIO` do raio), unidas
 * por `maxSuave` — positiva dentro, `-Infinity` longe de toda água. Onde o
 * chão ainda está abaixo do nível, é ela, e não o relevo, que faz a margem.
 *
 * M-L5 (2026-12-14): uma conta por ponto. A janela consulta o mesmo ponto
 * ~5 vezes (margem, lâmina, viva, campo de relevo, `aguaFixaEm`, o halo do
 * vizinho), quase sempre na treliça de 0,5 u; esses pontos ficam guardados por
 * semente (a base é sempre a do jogo), em duas gerações de até
 * `MEMO_AGUA_GERACAO` (a mais velha cai inteira quando a nova enche). Os de fora dela têm uma
 * vaga cada (`soltos`). O resultado é o mesmo com ou sem a
 * memória (`agua_ordem.test`, `agua_memo.test`). Quem recebe não altera.
 */
export function aguaEm(
  x: number, z: number, semente: number, base: BaseRelevo,
): ResultadoAgua {
  if (!memoriaAguaLigada) return calcularAguaEm(x, z, semente, base);
  const ix = x * 2, iz = z * 2;
  const mundo = chaveDoMundo(semente);
  if (memoAgua.semente !== mundo) {
    memoAgua = memoAguaVazia(mundo);
  }
  if (!Number.isInteger(ix) || !Number.isInteger(iz) || Math.abs(ix) >= 0x1000000 || Math.abs(iz) >= 0x1000000) {
    const v = ((Math.floor(x * 4) & 255) << 7) | (Math.floor(z * 4) & 127);
    const { soltos } = memoAgua, guardado = soltos[v];
    if (guardado?.x === x && guardado.z === z) return guardado.r;
    const solto = calcularAguaEm(x, z, semente, base);
    soltos[v] = { x, z, r: solto };
    return solto;
  }
  const chave = (ix + 0x1000000) * 0x2000000 + (iz + 0x1000000);
  let r = memoAgua.nova.get(chave);
  if (r) return r;
  r = memoAgua.velha.get(chave) ?? calcularAguaEm(x, z, semente, base);
  if (memoAgua.nova.size >= MEMO_AGUA_GERACAO) {
    memoAgua.velha = memoAgua.nova;
    memoAgua.nova = new Map();
  }
  memoAgua.nova.set(chave, r);
  return r;
}

export type ResultadoAgua = { chao: number; agua: AguaFixa | null; borda: number };

/** Pontos por geração da memória de `aguaEm` (uma janela tem ~46 mil distintos). */
const MEMO_AGUA_GERACAO = 65_536;
/** Vagas dos pontos fora da treliça: uma por quarto de unidade, em 64 × 32 u. */
const PONTOS_SOLTOS = 1 << 15;
interface MemoAgua {
  semente: number;
  nova: Map<number, ResultadoAgua>;
  velha: Map<number, ResultadoAgua>;
  /** O último ponto de cada vaga (pé de planta, folha caída): a flora, a grama e as folhas pedem os mesmos. */
  soltos: Array<{ x: number; z: number; r: ResultadoAgua } | undefined>;
}
const memoAguaVazia = (semente: number): MemoAgua => ({ semente, nova: new Map(), velha: new Map(), soltos: new Array(PONTOS_SOLTOS) });
let memoAgua = memoAguaVazia(0);

/**
 * Liga e desliga a memória de `aguaEm`, sem esvaziá-la (teste: janelas iguais com e sem).
 * @soTeste desliga a memória para provar que ela não muda a água.
 */
export function memoriaDaAgua(ligada: boolean): void {
  memoriaAguaLigada = ligada;
}
let memoriaAguaLigada = true;

/** Por rio: o maior dos `niveis` que o ponto achado em cada bloco pode interpolar. */
const TETO_BLOCOS = new WeakMap<Rio, Float64Array>();
function tetoDosBlocos(r: Rio): Float64Array {
  let t = TETO_BLOCOS.get(r);
  if (t) return t;
  const n = r.niveis.length - 1, nf = n * FINO;
  const nB = r.blocos.length / 4;
  t = new Float64Array(nB);
  for (let k = 0; k < nB; k++) {
    // `s·n` do segmento fino i ∈ [k·BLOCO, (k+1)·BLOCO] cai entre i/FINO e
    // (i+1)/FINO; 1 índice a mais de cada lado contra o arredondamento.
    const a = Math.max(0, Math.floor((k * BLOCO_RIO) / FINO) - 1);
    const b = Math.min(n, Math.floor(Math.min(nf, (k + 1) * BLOCO_RIO) / FINO) + 2);
    let m = -Infinity;
    for (let j = a; j <= b; j++) if (!(r.niveis[j] <= m)) m = r.niveis[j];
    t[k] = m;
  }
  TETO_BLOCOS.set(r, t);
  return t;
}

/**
 * L1.1 (2026-12-15): limite SUPERIOR de `aguaEm(x, z).agua?.nivel` — `-Infinity`
 * onde não pode haver água fixa. Bem mais barato que `aguaEm` (só as caixas
 * dos blocos do rio, sem a linha fina, a onda da margem nem o relevo): quem
 * só precisa saber se a água PODE passar de uma altura pula a conta inteira.
 *
 * A água de `calcularAguaEm` nasce só em 4 lugares, e cada um entra aqui:
 * lago e poça do lago (`nivelLago`, dentro do alcance de cada um), lagoa de
 * passagem (`pa.nivel` das passagens na caixa) e rio (`min(perto.nivel, …)`,
 * com `perto.nivel` interpolado entre dois `niveis` do bloco do ponto mais
 * próximo). A barra de foz só tira água. Fonte nova em `aguaEm` tem de entrar
 * aqui (`agua_teto.test`). A folga (`|teto|·2⁻⁴⁰ + 1e-9`) cobre o último bit
 * da interpolação, que com `u = 1` pode passar do maior dos dois níveis.
 */
export function tetoNivelAguaEm(x: number, z: number, semente: number, base: BaseRelevo): number {
  const bacias = baciasNoPonto(x, z, semente, base);
  let teto = -Infinity;
  for (const b of bacias) {
    if (b.nivelLago > teto) {
      // Os mesmos alcances de `calcularAguaEm` (lago) e de `pocaDoLago` (poça).
      const r = hipot(x - b.lagoX, z - b.lagoZ);
      if (noAlcanceDoLago(b, r) || !(r > alcanceDoBanhado(b) + ALCANCE_LAGOA_LAGO)) teto = b.nivelLago;
    }
    for (const rr of b.rios) {
      if (!naCaixa(rr.caixa, x, z, x, z)) continue;
      for (const pa of rr.passagens) if (pa.nivel > teto && naCaixa(pa.caixa, x, z, x, z)) teto = pa.nivel;
      const blocos = rr.blocos, nB = blocos.length / 4;
      const tb = tetoDosBlocos(rr);
      // O bloco do ponto achado por `pontoNoRio` está a no máximo a distância
      // dele, que não passa da maior distância a qualquer bloco (o segmento
      // fica dentro da caixa do seu bloco).
      let longe = Infinity;
      for (let k = 0; k < nB; k++) {
        const lx = Math.max(Math.abs(x - blocos[k * 4]), Math.abs(x - blocos[k * 4 + 2]));
        const lz = Math.max(Math.abs(z - blocos[k * 4 + 1]), Math.abs(z - blocos[k * 4 + 3]));
        const d = hipot(lx, lz);
        if (d < longe) longe = d;
      }
      if (!(longe < Infinity)) {
        // Sem bloco (ou coordenada inválida): qualquer nível do rio.
        for (let j = 0; j < rr.niveis.length; j++) if (!(rr.niveis[j] <= teto)) teto = rr.niveis[j];
        continue;
      }
      longe = longe * (1 + 1e-9) + 1e-9;
      for (let k = 0; k < nB; k++) {
        if (tb[k] <= teto) continue;
        const ex = Math.max(blocos[k * 4] - x, 0, x - blocos[k * 4 + 2]);
        const ez = Math.max(blocos[k * 4 + 1] - z, 0, z - blocos[k * 4 + 3]);
        if (!(hipot(ex, ez) > longe)) teto = tb[k];
      }
    }
  }
  return teto === -Infinity ? teto : teto + Math.abs(teto) * 2 ** -40 + 1e-9;
}

/** B60: até onde (u) da beira a margem fica no nível da água, quanto desce por u depois, e onde (u) ela já sumiu no chão de sempre. */
const FIRME_LARGA = 1;
const FIRME_DESCE = 0.6;
const FIRME_ALCANCE = 3;
/** B60: a margem firme fica este tanto (u) sob o nível, como a praia de sempre (`chaoCortado`). */
const FIRME_SOB = 0.03;

/** B60: uma água perto do ponto: o contorno (u, < 0 fora dela), o nível e, no rio, o ponto mais perto do eixo. */
interface AguaPerto { contorno: number; nivel: number; eixo?: readonly [number, number] }

/** Folga (u) de `secoCerto`: bem mais que o que as uniões suaves do contorno (`UNIAO`) somam. */
const FOLGA_DO_SECO = 2;
/**
 * Com certeza não há água no ponto, pela distância só: `false` é "talvez", e aí quem diz é `aguaEm`. Poupa a conta
 * inteira do vale a quem só pergunta se há lâmina, nos milhares de nós em volta de cada rio da montanha.
 */
export function secoCerto(x: number, z: number, semente: number, base: BaseRelevo): boolean {
  for (const b of baciasNoPonto(x, z, semente, base)) {
    const r = hipot(x - b.lagoX, z - b.lagoZ);
    if (noAlcanceDoLago(b, r) || r <= alcanceDoBanhado(b) + ALCANCE_LAGOA_LAGO) return false;
    for (const rr of b.rios) {
      if (!naCaixa(rr.caixa, x, z, x, z)) continue;
      const t = rr.terminal;
      if (t && hipot(x - t.x, z - t.z) - t.raio <= (t.pantano ? ALCANCE_PANTANO : ALCANCE_LAGO) + ALCANCE_VARZEA) return false;
      if (hipot(x - rr.pontos[0], z - rr.pontos[1]) < RAIO_OLHO * 4 || rr.passagens.some((pa) => naCaixa(pa.caixa, x, z, x, z))) return false;
      const p = pontoNoRio(rr, x, z);
      if (p.distancia < Math.max(MEIA_LAMINA_MIN, raioRio(rr, p.s) * AGUA_NO_RAIO * (1 + IRREGULAR_RIO) + ONDA_CURTA) + FOLGA_DO_SECO) return false;
    }
  }
  return true;
}

/** O ponto do rio à fração `s`. */
function eixoDoRio(r: Rio, s: number): readonly [number, number] {
  const t = s * (r.fino.length / 2 - 1), i = Math.min(r.fino.length / 2 - 2, Math.floor(t)), u = t - i, f = r.fino;
  return [f[i * 2] + (f[i * 2 + 2] - f[i * 2]) * u, f[i * 2 + 1] + (f[i * 2 + 3] - f[i * 2 + 1]) * u];
}

/** B60: o nível da água parada (NaN: não há) sem a margem firme, nos pontos da grade de `GRADE_PARADA` u, por mundo. */
const GRADE_PARADA = 0.5;
const PARADA_MAX = 60000;
const PARADA = { mundo: Number.NaN, niveis: new Map<number, number>() };

function nivelParado(i: number, j: number, semente: number, base: BaseRelevo): number {
  const mundo = chaveDoMundo(semente);
  if (PARADA.mundo !== mundo || PARADA.niveis.size > PARADA_MAX) { PARADA.mundo = mundo; PARADA.niveis.clear(); }
  const chave = chaveInteira(i, j);
  let nivel = PARADA.niveis.get(chave);
  if (nivel === undefined) {
    const { agua } = calcularAguaEm(i * GRADE_PARADA, j * GRADE_PARADA, semente, base, false);
    PARADA.niveis.set(chave, nivel = agua?.tipo === 'lago' ? agua.nivel : Number.NaN);
  }
  return nivel;
}

/**
 * B60: distância (u) à água parada de nível `nivel` que existe mesmo, até
 * `FIRME_ALCANCE`. O contorno da lagoa não serve: ela é cortada onde o rio dela
 * já desceu, e o corte salta de uma volta do rio à outra.
 */
function distanciaDaParada(x: number, z: number, nivel: number, semente: number, base: BaseRelevo): number {
  const g = GRADE_PARADA, longe = FIRME_ALCANCE + g / 2;
  let melhor = longe;
  for (let j = Math.ceil((z - longe) / g); j * g <= z + longe; j++) for (let i = Math.ceil((x - longe) / g); i * g <= x + longe; i++) {
    const d = hipot(i * g - x, j * g - z);
    if (d < melhor && Math.abs(nivelParado(i, j, semente, base) - nivel) < 0.02) melhor = d;
  }
  return Math.max(0, melhor - g / 2);
}

/**
 * B60: a altura mínima do chão no ponto, dadas as `aguas` perto: a margem fica
 * no nível da água dela e depois desce até o chão de sempre. O nível do rio é o da lâmina na beira (na encosta e na junção ela fica
 * abaixo do nível dele).
 */
function margemFirme(aguas: readonly AguaPerto[], chao: number, x: number, z: number, semente: number, base: BaseRelevo): number {
  let firme = chao;
  for (const a of aguas) {
    if (a.nivel - FIRME_SOB <= firme) continue;
    const longe = a.eixo ? Math.max(0, -a.contorno) : distanciaDaParada(x, z, a.nivel, semente, base);
    if (longe >= FIRME_ALCANCE) continue;
    let nivel = a.nivel;
    if (a.eixo) {
      const dx = a.eixo[0] - x, dz = a.eixo[1] - z, k = Math.min(1, (longe + 0.25) / (hipot(dx, dz) || 1));
      const lamina = calcularAguaEm(x + dx * k, z + dz * k, semente, base, false).agua;
      if (!lamina) continue;
      nivel = Math.min(nivel, lamina.nivel);
    }
    const alvo = nivel - FIRME_SOB - FIRME_DESCE * Math.max(0, longe - FIRME_LARGA);
    if (alvo > chao) firme = Math.max(firme, chao + (alvo - chao) * (1 - smoothstep(FIRME_LARGA, FIRME_ALCANCE, longe)));
  }
  return firme;
}

/**
 * A conta de `aguaEm`. Toda fonte nova de água (`agua = …`/`rio = …`) tem de
 * entrar também em `tetoNivelAguaEm`: a câmera, o corpo e os respingos pulam
 * esta conta onde o teto fica sob o chão (`agua_teto.test`).
 */
function calcularAguaEm(
  x: number, z: number, semente: number, base: BaseRelevo, firme = MARGEM_FIRME.ligada,
): ResultadoAgua {
  const original = base(x, z, semente);
  const monte = pesoDaMontanha(x, z, semente);
  let chao = original;
  let agua: AguaFixa | null = null;
  let rio: AguaFixa | null = null;
  let borda = -Infinity;
  // Nível da lâmina do rio: o do rio de contorno mais perto (`perto`, que dá
  // também direção e declive), rebaixado pelos outros: no máximo `nivel +
  // RAMPA_NIVEL × (distância além do contorno)` de cada um. Na junção a
  // superfície de cima desce em rampa até a de baixo, sem degrau de nível nem
  // dente na margem onde as duas lâminas se tocam; nunca sobe acima do nível
  // do próprio rio.
  let perto: PontoRio | null = null, bordaPerto = -Infinity, nivelRio = Infinity, rioPerto = 0, pocoPerto = 0, poca = -Infinity, dique = -Infinity, tetoDique = Infinity;
  let turvo = 0;
  const aguas: AguaPerto[] | null = firme && monte < 1 ? [] : null;
  const bacias = baciasNoPonto(x, z, semente, base);
  // Margem irregular (A8): dois campos de onda, um por margem do rio (a
  // direita lê o 0, a esquerda o 1, misturados em 1 u em volta do eixo); o
  // lago lê o 0 com amplitude menor. O mesmo fator vale para lâmina e leito.
  // N2: a amplitude no rio vem da calma dele (`fatorDoRio`), com a onda curta.
  const oDireita = bacias.length ? ondaDaMargem(x, z, semente, 0) : 0;
  const oEsquerda = bacias.length ? ondaDaMargem(x, z, semente, 1) : 0;
  const oCurta = bacias.length ? ondaCurta(x, z, semente) : 0;
  // N2: o rio mais perto, para o perfil de velocidade na seção.
  let pertoRio: Rio | null = null, pertoFator = 1, pertoTalvegue = 0, pertoLago = 0;
  // N4: o relevo depois do lago (o delta e a soleira aterram) é o que os rios
  // cortam; a barra de foz mais perto e o nível do lago dela.
  let solo = original, barra = -Infinity, nivelBarra = 0;
  // N6: as baixadas no caminho dos rios, antes de qualquer corte — o brejo
  // (e a volta da lagoa) é aterrado até rente ao nível e os rios cortam o
  // canal depois, no chão aterrado (inclusive o de outro rio que passe ali);
  // a lagoa entra no contorno e ganha água no fim, sobre o chão final.
  let lagoaContorno = -Infinity, lagoaNivel = 0;
  // A lagoa da planície vale sobre o aterro de outra baixada que passe ali.
  let cava = Infinity;
  /** O ponto de cada rio que a baixada já achou. */
  let achados: Map<Rio, PontoRio> | null = null;
  for (const b of bacias) {
    for (const rr of b.rios) {
      if (!rr.passagens.length || !naCaixa(rr.caixa, x, z, x, z)) continue;
      const e = baixadasEncaixadas(rr, x, z, original, semente, base, aguas);
      if (e.ponto) (achados ??= new Map()).set(rr, e.ponto);
      // Na água, como dentro de um rio só: o fundo é o da lagoa mais dentro, não o da vizinha.
      if (Math.max(e.contorno, lagoaContorno) <= 0) cava = Math.min(cava, e.cava);
      else if (e.contorno > lagoaContorno) cava = e.cava;
      if (e.contorno > -Infinity) borda = maxSuave(borda, e.contorno, UNIAO);
      if (e.contorno > lagoaContorno) {
        lagoaContorno = e.contorno;
        lagoaNivel = e.nivel;
      }
      solo = Math.max(solo, e.chao);
    }
  }
  solo = Math.min(solo, cava);
  chao = solo;
  for (const b of bacias) {
    const r = hipot(x - b.lagoX, z - b.lagoZ);
    if (b.pantano) turvo = Math.max(turvo, turbidezPantano(r, b.raioLago));
    // N4: a beira pelo relevo, com o delta; o fundo e a margem pelo contorno.
    const cLago = contornoDoLago(b, x, z, semente);
    borda = maxSuave(borda, cLago, UNIAO);
    if (aguas && cLago > -2 * FIRME_ALCANCE) aguas.push({ contorno: cLago, nivel: b.nivelLago });
    let doLago = Infinity;
    if (noAlcanceDoLago(b, r)) {
      // B60: o alcance do lago não desfaz o aterro da baixada.
      let g = chaoDoLago(b, x, z, cLago, solo, semente, base);
      // MA1: junto da encosta alta a margem alargaria além do alcance do lago: volta ao chão antes dele.
      if (monte > 0 && cLago < 0) g += (solo - g) * monte * smoothstep(0, 1, (r / b.raioLago - 1) / (RELEVO_LAGO - 0.4)) * smoothstep(0, 3, -cLago);
      if (g < chao) {
        chao = g;
        if (cLago <= 0) doLago = g;
      } else if (cLago <= 0 && g > original) {
        // Terra fora da água nunca abaixo do nível: a baixada rente ao lago e
        // o delta são aterrados até a soleira (o rio corta depois).
        chao = Math.max(chao, g);
        solo = Math.max(solo, g);
      }
      if (cLago > 0 && chao < b.nivelLago - 0.008) {
        agua = { nivel: b.nivelLago, direcao: { x: 0, y: 0 }, declive: 0, tipo: 'lago' };
      }
      const bb = barraDoLago(b, x, z);
      if (bb > barra) {
        barra = bb;
        nivelBarra = b.nivelLago;
      }
    }
    for (const rr of b.rios) {
      if (!naCaixa(rr.caixa, x, z, x, z)) continue;
      const p = achados?.get(rr) ?? pontoNoRio(rr, x, z);
      // O ruído não estreita a lâmina abaixo de `MEIA_LAMINA_MIN` (a malha
      // de 0,5 u faria dente num fio mais fino); alargar, sempre pode.
      const raio0 = raioRio(rr, p.s);
      const t = clamp01(p.lado + 0.5), lado = smoothstep(0, 1, t);
      /** @copia smoothstep: a multiplicação em outra ordem muda o último bit do relevo, e o mundo semeado. */
      const fRio = fatorDaMargem(rr, p.s, oDireita + (oEsquerda - oDireita) * t * t * (3 - 2 * t), oCurta, lado, semente, base);
      // N4: dentro do delta o canal estreita (distributário mais fino que o
      // tronco): o lóbulo de terra fica à vista dos dois lados.
      const estreito = rr.afluente ? 1 : estreitoNoDelta(rr, b, p.s);
      const fator = Math.max(fRio * estreito, Math.min(1, MEIA_LAMINA_MIN / (raio0 * AGUA_NO_RAIO)));
      const raio = raio0 * fator;
      let contorno = raio * AGUA_NO_RAIO - p.distancia;
      // A8b: o olho d'água da nascente, unido ao fio pelo mesmo máximo suave.
      const dOlho = hipot(x - rr.pontos[0], z - rr.pontos[1]);
      if (dOlho < RAIO_OLHO * 4) {
        const forma = formaDoOlho(rr, x, z);
        contorno = maxSuave(contorno, RAIO_OLHO * forma - dOlho, 0.6);
        // N6: no chão já aterrado da baixada, se a nascente cair numa.
        chao = Math.min(chao, chaoDoOlho(rr, solo, dOlho / forma, monte));
      }
      // R3/N5: a várzea e as lagoas dela vão até `ALCANCE_VARZEA` além da beira da lâmina.
      const receita = p.distancia < raio + ALCANCE_VARZEA + 1 ? receitaEm(rr, p, x, z, original, semente, base) : SEM_RECEITA;
      // R3: os dedos d'água e as poças da várzea entram no contorno do rio.
      const daCalha = contorno;
      if (receita.poca > -Infinity) contorno = maxSuave(contorno, receita.poca, UNIAO_POCA);
      borda = maxSuave(borda, contorno, UNIAO);
      nivelRio = Math.min(nivelRio, p.nivel + RAMPA_NIVEL * Math.max(0, -contorno) + (monte > 0 ? monte * LONGE_JUNTO * Math.max(0, -contorno - JUNTO) ** 2 : 0));
      if (aguas && contorno > -FIRME_ALCANCE) {
        aguas.push({ contorno, nivel: p.nivel, eixo: eixoDoRio(rr, p.s) });
      }
      if (contorno > -PAREDE_ATE) pocoPerto = Math.max(pocoPerto, p.poco);
      if (contorno > bordaPerto) {
        bordaPerto = contorno;
        perto = p;
        rioPerto = daCalha;
        pertoRio = rr;
        pertoFator = fator;
        pertoLago = lagoNoRio(rr, p.s);
        pertoTalvegue = receita.talvegue;
      }

      const noLago = lagoNoRio(rr, p.s);
      let leito = Math.max(LEITO_MIN, p.nivel - Math.max(profundidade(p.s, rr.fundo1), LAGO_ALTO_FUNDO * noLago) - p.poco);
      if (rr.afluente) leito = leitoNaConfluencia(b.rios[0], x, z, leito, p.nivel);
      // MA2: a margem recortada do lago não fura o leito do rio que ainda corre acima dele.
      if (monte > 0 && contorno > 0 && chao === doLago && chao < leito) chao += (leito - chao) * monte;
      chao = Math.min(chao, chaoCortado(rr, solo, p, leito, fator, receita, monte, x, z));
      if (monte > 0) {
        dique = Math.max(dique, noVale.dique);
        tetoDique = Math.min(tetoDique, noVale.teto);
      }
      poca = Math.max(poca, receita.poca);
    }
    // R4: as poças do banhado entram no contorno do lago (dedos rente a ele,
    // soltas mais longe) e afundam o chão até `FUNDO_POCA` sob o nível dele.
    const pl = pocaDoLago(b, x, z, semente, base);
    if (pl > -1.2) {
      const contornoLago = maxSuave(cLago, pl, UNIAO_POCA_LAGO);
      // Só a poça entra na borda: o contorno do lago já está nela, e somá-lo
      // de novo pelo máximo suave inchava a margem 0,3 u.
      borda = maxSuave(borda, pl, UNIAO_POCA_LAGO);
      const afunda = afundaPoca(pl, contornoLago);
      if (afunda > 0) chao = Math.min(chao, chao + (b.nivelLago - fundoDaLagoa(pl) - chao) * afunda);
      if (!agua && contornoLago > 0 && chao < b.nivelLago - 0.008) {
        agua = { nivel: b.nivelLago, direcao: { x: 0, y: 0 }, declive: 0, tipo: 'lago' };
      }
    }
  }
  // N6: a lagoa de passagem, água parada no nível dela.
  // Onde a lâmina de outro rio (mais baixa) passa, a água é a dele.
  const outroRio = perto && bordaPerto > -0.5 && perto.nivel < lagoaNivel - 0.02;
  if (!agua && !outroRio && lagoaContorno > 0 && chao < lagoaNivel - 0.008) {
    agua = { nivel: lagoaNivel, direcao: { x: 0, y: 0 }, declive: 0, tipo: 'lago' };
  }
  // MA2: ao lado de chão baixo a margem se ergue acima da água e desce mansa
  // por fora, sem passar do vale de nenhum outro trecho.
  if (monte > 0 && borda <= 0) chao += Math.max(0, Math.min(dique, tetoDique) - chao) * monte;
  // Sobre o vale mais fundo de outro canal (junção), a lâmina desce com o
  // chão em vez de ficar alta sobre ele: o rio nunca passa de `PROF_MAX_RIO`.
  const nivel = perto ? Math.min(perto.nivel, nivelRio, chao + Math.max(PROF_MAX_RIO, LAGO_ALTO_FUNDO * pertoLago) + pocoPerto) : 0;
  // R3: os dedos d'água e as poças da várzea afundam o chão até `FUNDO_POCA`
  // sob o nível final (na foz e na junção ele pode ficar abaixo do rio da
  // poça), pelo contorno final (as uniões com o lago e os outros rios
  // também abrem pontes d'água perto delas). Nunca sobe o chão.
  const afunda = poca > -Infinity ? afundaPoca(poca, borda) : 0;
  if (afunda > 0 && perto) chao = Math.min(chao, chao + (nivel - fundoDaLagoa(poca) - chao) * afunda);
  if (!agua && perto && borda > 0 && chao < nivel - 0.008) {
    // R3: nos dedos e nas poças da várzea a água fica parada (sem correnteza).
    const declive = perto.declive * smoothstep(-0.6, 0, rioPerto);
    rio = { nivel, direcao: { x: perto.dx, y: perto.dz }, declive, tipo: 'rio' };
    if (pertoRio) rio.corrente = correnteNaSecao(pertoRio, perto, pertoFator, pertoTalvegue) * smoothstep(-0.6, 0, rioPerto);
    if (rioPerto < 0) rio.poca = 1 - smoothstep(-0.6, 0, rioPerto);
    if (perto.espuma > 0) rio.queda = perto.espuma;
    if (pertoRio && declive > CORREDEIRA_INICIO) rio.brava = { ao: perto.s * pertoRio.comprimento, lado: perto.lado, manso: smoothstep(0, POCO_AMANSA, perto.poco) };
    // MA2: no lago do alto a água para; no meio dele é lago.
    if (pertoLago > 0) {
      rio.declive *= 1 - pertoLago;
      if (rio.corrente) rio.corrente *= 1 - pertoLago;
      if (pertoLago > 0.6) rio = { nivel, direcao: { x: 0, y: 0 }, declive: 0, tipo: 'lago', queda: rio.queda };
    }
  }
  // N4: a barra de foz na ponta do delta é terra baixa dentro da água (do
  // lago e do canal): tira a lâmina dali e ergue o fundo em volta num baixio
  // que desce `BAIXIO_BARRA` por u, até encontrar o fundo.
  if (barra > -Infinity) borda = minSuave(borda, -barra, 0.3);
  if (barra > -1.5) {
    const alvo = barra >= 0
      ? nivelBarra - 0.02 + 0.07 * smoothstep(0, 0.5, barra)
      : nivelBarra - 0.02 + barra * BAIXIO_BARRA;
    chao = Math.max(chao, alvo);
    if (borda <= 0) {
      agua = null;
      rio = null;
    }
  }
  if (aguas && agua && bordaPerto < -0.5) {
    // A lagoa encostada em outra mais alta recua até o pé da margem dela.
    const nivelBaixo = agua.nivel;
    const altas = aguas.filter((a) => !a.eixo && a.nivel > nivelBaixo + 0.1);
    if (altas.length) {
      chao += (margemFirme(altas, chao, x, z, semente, base) - chao) * (1 - monte);
      if (chao >= nivelBaixo) agua = null;
      borda = Math.min(borda, (nivelBaixo - chao) / FIRME_DESCE);
    }
  }
  const fixa = agua ?? rio;
  if (aguas && !fixa && borda <= 0) chao += (margemFirme(aguas, chao, x, z, semente, base) - chao) * (1 - monte);
  if (fixa && turvo > 0) fixa.turvo = turvo;
  return { chao, agua: fixa, borda };
}

/**
 * N2 (correnteza na seção, só desenho): fração da velocidade do rio `r` no
 * ponto `p` da lâmina, 0..1 — 1 sobre o talvegue (que anda para a margem de
 * fora na curva), caindo como `1 − q²` até 0 na linha d'água de cada lado.
 */
function correnteNaSecao(r: Rio, p: PontoRio, fator: number, talvegue: number): number {
  const beira = raioRio(r, p.s) * fator * AGUA_NO_RAIO;
  const desloc = -talvegue * TALVEGUE_FORA * beira;
  const rel = Math.sign(p.lado || 1) * p.distancia - desloc;
  const fora = desloc !== 0 && Math.sign(rel) === Math.sign(desloc);
  const q = Math.min(1, Math.abs(rel) / (fora ? beira - Math.abs(desloc) : beira + Math.abs(desloc)));
  return 1 - q * q;
}

// --- margem viva (A8b, 2026-12-12) --------------------------------------------

/**
 * O que o desenho da margem lê do rio mais perto: de que lado da curva o ponto
 * está e quão perto da nascente. Só desenho: nível, travessia e hidráulica não
 * leem isto.
 */
export interface MargemViva {
  /**
   * +1 na margem de DENTRO da curva (a água é lenta, deposita: praia de
   * cascalho e areia), −1 na de FORA (a correnteza escava: barranco), 0 no
   * trecho reto e no lago.
   */
  curva: number;
  /** 1 no olho d'água, caindo a 0 a `ALCANCE_NASCENTE` do centro dele. */
  nascente: number;
  /** A8c: barranco íngreme (0..1) da margem — o mesmo que empina o chão. */
  barranco: number;
  /** R1: gramado até a água (0..1) — o mesmo que abre a encosta mansa. */
  gramado: number;
  /** R2: banco de cascalho (0..1) — o mesmo que alarga a praia da curva de dentro. */
  cascalho: number;
  /**
   * R2: altura de mundo do topo da parede do barranco (de onde pendem as
   * raízes e começam as camadas de terra); só vale onde há `barranco`.
   */
  topoParede: number;
  /** R3: várzea / brejo (0..1) — a mesma que abre a faixa rasa com as poças. */
  varzea: number;
  /**
   * N1: nível da água mais perto (do rio ou do lago cuja beira está mais
   * perto). O desenho mede a altura do chão acima dele: a terra molhada, a
   * lama e a grama da beira seguem a altura, não a distância horizontal.
   */
  nivel: number;
  /**
   * N1: lama com causa (0..1): onde a beira pode ter lama à vista, se o chão
   * estiver na faixa em que o nível oscila. Manchas soltas (bebedouro,
   * depósito em água lenta), mais nas bordas das poças da várzea e do
   * banhado; quase nada no gramado, nada no banco de cascalho. Fora dela a
   * beira é vegetada até a água.
   */
  lama: number;
  /**
   * N3: o banhado do lago mais perto (0..1, o mesmo de `hidroEm().banhado`,
   * só medido perto do lago): onde o junco e a taboa tomam o raso e a beira.
   */
  banhado: number;
  /**
   * CB3 (operador, 2026-12-14): causa hídrica da lama na beira, 0..1 — a
   * curva (de dentro, onde deposita, ou de fora), a água lenta, o banco de
   * cascalho, a várzea, as poças e o banhado. A mancha de lama sem ela
   * (`lama` alta e `causaHidrica` baixa) é um bebedouro, onde os animais
   * descem para beber: ganha o trilho de grama gasta (`margem_grama`).
   */
  causaHidrica: number;
  /**
   * R5: laje de pedra (0..1) do rio mais perto — a margem e o leito de rocha
   * (serra com declive forte, garganta e a rampa da saída dela).
   */
  laje: number;
  /**
   * R7: a água mais perto é lago (1) ou rio (0) — a ondulação da margem é
   * menor e mais lenta na água parada (`sim/beira_viva.fatorOndulacao`).
   */
  lago: number;
  /** R7: energia do rio mais perto (0 no lago e no remanso, 1 na corredeira). */
  corrente: number;
  /**
   * R7c: coordenada ao longo da corrente (u) — o caminho rio abaixo desde a
   * nascente da água mais perto; no lago, a projeção do ponto na direção da
   * deriva lenta (`beira_viva.DERIVA_LAGO`). A ondulação da margem corre
   * para `aoLongo` maior.
   */
  aoLongo: number;
}

/** Até onde a nascente decora o chão em volta (musgo), a partir do centro do olho. */
const ALCANCE_NASCENTE = 4.5;
/** Curvatura (1/u: radiano por unidade de caminho) que já conta como curva cheia. */
const CURVA_CHEIA = 0.14;
/** Pontos da linha fina (0,5 u) de cada lado na medida da curvatura (±3 u). */
const JANELA_CURVA = 6;

/**
 * Curvatura com sinal da linha fina em volta do ponto `i` (> 0: a linha vira
 * para a esquerda de quem desce, o lado de `PontoRio.lado` > 0). Mede a virada
 * entre as cordas de ±`JANELA_CURVA` pontos: o meandro, não a quina da amostra.
 */
function curvaturaNoFino(r: Rio, i: number): number {
  const nf = r.fino.length / 2 - 1;
  const b = Math.min(nf, Math.max(0, i));
  const a = Math.max(0, b - JANELA_CURVA), c = Math.min(nf, b + JANELA_CURVA);
  if (b - a < 2 || c - b < 2) return 0;
  const ux = r.fino[b * 2] - r.fino[a * 2], uz = r.fino[b * 2 + 1] - r.fino[a * 2 + 1];
  const vx = r.fino[c * 2] - r.fino[b * 2], vz = r.fino[c * 2 + 1] - r.fino[b * 2 + 1];
  const lu = hipot(ux, uz), lv = hipot(vx, vz);
  if (lu < 1e-6 || lv < 1e-6) return 0;
  const angulo = Math.atan2(ux * vz - uz * vx, ux * vx + uz * vz);
  return angulo / ((lu + lv) / 2);
}

/**
 * N2: quanto (u de caminho) o banco, o barranco e o poço ficam rio abaixo do
 * ápice da curva: a correnteza bate na margem de fora e deposita na de
 * dentro um pouco depois de virar.
 */
const ATRASO_CURVA = 2;

/**
 * Curva do rio à fração `s` (−1..1, > 0: vira para o lado de `lado` > 0, que
 * é a margem de dentro), lida `ATRASO_CURVA` rio acima: o que a curva faz na
 * margem e no fundo aparece rio abaixo do ápice. 0 na boca da foz.
 */
export function curvaAssinada(r: Rio, s: number): number {
  const nf = r.fino.length / 2 - 1;
  const k = curvaturaNoFino(r, Math.round(s * nf) - ATRASO_CURVA * 2) / CURVA_CHEIA;
  // Perto da foz a margem é a boca que abre no destino: sem praia nem barranco.
  const foz = 1 - clamp01((s - 0.94) / 0.05);
  return Math.max(-1, Math.min(1, k)) * foz;
}

/** Lado da curva (−1..1) de quem está do lado `lado` (sinal) do eixo. */
function curvaDoLado(r: Rio, s: number, lado: number): number {
  return curvaAssinada(r, s) * Math.sign(lado);
}

/**
 * R7: até onde a crista da ondulação leva a linha d'água no ponto (u; +
 * terra adentro) — `beira_viva.avancoDaOndaAlta` com a receita do ponto (a
 * mesma que os vértices levam, `margem_chunk.vivaDoCampo`: o chão perto da
 * água é `aguaEm().chao`).
 * A planta de terra, o seixo seco e a grama nascem além disto.
 */
export function ondaAltaEm(x: number, z: number, semente: number, base: BaseRelevo): number {
  const v = margemVivaEm(x, z, semente, base);
  const incl = inclinacaoEm((a, b) => aguaEm(a, b, semente, base).chao, x, z);
  return avancoDaOndaAlta(x, z, receitaDaBeira(v, incl));
}

/** R7c: comprimento (u) da linha fina de cada rio, para `aoLongo`. */
const COMPRIMENTO_FINO = new WeakMap<Rio, number>();
function comprimentoFino(r: Rio): number {
  let l = COMPRIMENTO_FINO.get(r);
  if (l === undefined) {
    l = 0;
    for (let i = 2; i < r.fino.length; i += 2) l += hipot(r.fino[i] - r.fino[i - 2], r.fino[i + 1] - r.fino[i - 1]);
    COMPRIMENTO_FINO.set(r, l);
  }
  return l;
}

/** Margem viva no ponto `(x, z)` (ver `MargemViva`). */
export function margemVivaEm(x: number, z: number, semente: number, base: BaseRelevo): MargemViva {
  let curva = 0, nascente = 0, barranco = 0, gramado = 0, cascalho = 0, topoParede = 0, varzea = 0;
  let nivel = Number.NaN, banhado = 0, lenta = 0, laje = 0, ehLago = 0, corrente = 0;
  let aoLongo = DERIVA_LAGO[0] * x + DERIVA_LAGO[1] * z;
  let melhor = -Infinity;
  // O relevo sem a água no ponto, calculado só se alguém o ler.
  let original = Number.NaN;
  for (const b of baciasNoPonto(x, z, semente, base)) {
    // O lago (água parada, margem de enseada) não tem lado de curva. N4: a
    // beira dele é a do relevo, com o delta.
    const lago = contornoDoLago(b, x, z, semente);
    if (lago > melhor) {
      melhor = lago; curva = 0; barranco = 0; gramado = 0; cascalho = 0; topoParede = 0; varzea = 0;
      nivel = b.nivelLago; lenta = 0; laje = 0; ehLago = 1; corrente = 0;
      aoLongo = DERIVA_LAGO[0] * x + DERIVA_LAGO[1] * z;
    }
    // N1: as bordas das poças do banhado (R4) têm lama à vista.
    if (lago > -BANHADO_LAGO - 2 || b.pantano) {
      if (Number.isNaN(original)) original = base(x, z, semente);
      banhado = Math.max(banhado, banhadoDoLago(b, x, z, original, semente, lago));
    }
    for (const rr of b.rios) {
      if (!naCaixa(rr.caixa, x, z, x, z)) continue;
      const dOlho = hipot(x - rr.pontos[0], z - rr.pontos[1]);
      if (dOlho < ALCANCE_NASCENTE) {
        nascente = Math.max(nascente, 1 - smoothstep(RAIO_OLHO, ALCANCE_NASCENTE, dOlho));
      }
      const p = pontoNoRio(rr, x, z, MARGEM_MAX_VIVA + raioRio(rr, 1) * 2);
      const contorno = raioRio(rr, p.s) * AGUA_NO_RAIO - p.distancia;
      if (contorno > melhor) {
        melhor = contorno;
        if (Number.isNaN(original)) original = base(x, z, semente);
        const receita = receitaEm(rr, p, x, z, original, semente, base);
        ({ barranco, gramado, cascalho, varzea } = receita);
        nivel = p.nivel;
        curva = curvaDoLado(rr, p.s, p.lado);
        lenta = calmaDoRio(rr, p.s);
        laje = lajeDoRioEm(rr, p.s);
        ehLago = 0;
        corrente = energiaDoRio(rr, p.s);
        // R7c: `s` é linear no índice da linha fina (segmentos quase iguais).
        aoLongo = p.s * comprimentoFino(rr);
        // Topo da parede (R2): a margem sobe `frac` da altura em parede (ver
        // `chaoCortado`), a partir da faixa rasa logo abaixo do nível.
        const raso = p.nivel - 0.03;
        topoParede = raso + Math.max(0, original - raso) * (1 - barranco * (1 - receita.parede));
      }
    }
  }
  // N6: o brejo das baixadas de passagem é banhado (junco, taboa, chão encharcado).
  banhado = Math.max(banhado, brejoDePassagem(x, z, semente, base, original));
  // R5: a laje é rocha lavada, sem lama.
  const lama = lamaDaBeira(x, z, semente, gramado, cascalho, varzea, banhado) * (1 - laje);
  const causaHidrica = Math.max(smoothstep(CURVA_HIDRICA[0], CURVA_HIDRICA[1], Math.abs(curva)),
    smoothstep(LENTA_HIDRICA[0], LENTA_HIDRICA[1], lenta), smoothstep(0, 0.25, Math.max(varzea, cascalho)),
    smoothstep(0.2, 0.5, banhado));
  return { curva, nascente, barranco, gramado, cascalho, topoParede, varzea, nivel, lama, banhado, causaHidrica, laje, lago: ehLago, corrente, aoLongo };
}

const S_LAMA = 61589;
/** CB3: `|curva|` que já é causa hídrica da lama (a curva deposita na de dentro e escava na de fora). */
const CURVA_HIDRICA: readonly [number, number] = [0.25, 0.5];
/** CB3: calma do rio (`calmaDoRio`) que já é água lenta, que deposita lama. */
const LENTA_HIDRICA: readonly [number, number] = [0.6, 0.8];

/**
 * N1 (revisão de naturalidade, 2026-12-13): lama com causa, 0..1. Lama à
 * vista é exceção na beira: manchas soltas (~1/5 da beira comum: bebedouro,
 * depósito em água lenta) num ruído de ~6 u e, na várzea e no banhado, as
 * bordas das poças em parte dos trechos (0,4 fica no começo da borda do
 * desenho, que soma um ruído de ±0,15); o gramado quase não tem, o banco de cascalho não tem. O
 * desenho ainda a limita à faixa em que o nível oscila (a altura do chão
 * acima da água), então ela nunca vira faixa paralela à beira.
 */
function lamaDaBeira(
  x: number, z: number, semente: number, gramado: number, cascalho: number, varzea: number, banhado: number,
): number {
  const mancha = smoothstep(0.6, 0.72, ruidoValor(x / 6, z / 6, sal(S_LAMA, semente)));
  const poca = 0.4 * Math.max(varzea, smoothstep(0.3, 0.7, banhado));
  return Math.max(mancha * (1 - 0.75 * gramado), poca) * (1 - cascalho);
}

/**
 * Alcance da margem viva além da beira (u): o chão do desenho só lê até 2 u
 * da linha d'água — e a da várzea (R3) vai até as poças do fim da faixa.
 */
const MARGEM_MAX_VIVA = 3 + ALCANCE_VARZEA;

/** O que a margem viva põe na beira: pedras, seixos e plantas baixas. */
export interface DecorMargem {
  tipo: 'rocha' | 'planta' | 'samambaia' | 'raiz';
  x: number;
  z: number;
  escala: number;
  giro: number;
  /** Quanto a peça afunda abaixo do chão (u): a pedra assenta, não flutua. */
  afundar: number;
}

/**
 * Distância (ao eixo, pela normal `(nx, nz)` a partir de `(px, pz)`) da borda
 * de cima da parede do barranco, ou `null` sem parede de ao menos 0,35 u: anda
 * da beira para fora até o chão subir íngreme (o pé) e parar de subir (a
 * borda). R2: de onde pendem as raízes.
 */
function bordaDoBarranco(
  px: number, pz: number, nx: number, nz: number, beira: number, semente: number, base: BaseRelevo,
): number | null {
  const passo = 0.1;
  let anterior = Number.NaN, hPe = Number.NaN, pe = false;
  for (let d = beira + 0.2; d < beira + 4; d += passo) {
    const h = aguaEm(px + nx * d, pz + nz * d, semente, base).chao;
    if (!Number.isNaN(anterior)) {
      const sobe = h - anterior;
      if (!pe && sobe > 0.06) { pe = true; hPe = anterior; }
      else if (pe && sobe < 0.02) return anterior - hPe >= 0.35 ? d - passo : null;
    }
    anterior = h;
  }
  return null;
}

/** Passo, em pontos da linha fina (0,5 u), entre candidatos da beira. */
const PASSO_DECOR = 3;
const S_DECOR = 52361;

/**
 * Pedras, seixos e plantas da margem viva com centro em `[x0, x1) × [z0, z1)`
 * (A8b). Tudo sai da linha do rio e de hashes de posição de mundo: o mesmo
 * em qualquer chunk ou janela. Na curva de fora e na correnteza há mais
 * pedra (a água escava e lava o barranco); na de dentro, seixos miúdos na
 * praia. A nascente ganha um anel de pedras em volta do olho d'água, plantas
 * baixas na borda dele (entre as pedras, em terra) e samambaias em volta.
 */
export function decorDaMargem(
  x0: number, z0: number, x1: number, z1: number, semente: number, base: BaseRelevo,
): DecorMargem[] {
  const out: DecorMargem[] = [];
  const dentro = (x: number, z: number): boolean => x >= x0 && x < x1 && z >= z0 && z < z1;
  const s0 = sal(S_DECOR, semente);
  // Pedra que cairia longe dentro de outra água (junção) ou de um lago sai.
  const aceita = (x: number, z: number, max: number): boolean => aguaEm(x, z, semente, base).borda < max;
  // R7: planta de terra e seixo seco só além da crista da ondulação (a linha
  // d'água que anda com o micro-relevo e a ondulação da margem, `ondaAltaEm`).
  const seca = (x: number, z: number, max: number): boolean => {
    const b = aguaEm(x, z, semente, base).borda;
    return b < max && -b >= ondaAltaEm(x, z, semente, base);
  };
  const folga = 4;
  for (const b of baciasNaArea(x0 - folga, z0 - folga, x1 + folga, z1 + folga, semente, base)) {
    for (const rr of b.rios) {
      if (!naCaixa(rr.caixa, x0 - folga, z0 - folga, x1 + folga, z1 + folga)) continue;
      const nf = rr.fino.length / 2 - 1;
      const n = rr.niveis.length - 1;
      const ox = rr.pontos[0], oz = rr.pontos[1];
      // Olho d'água: anel de pedras (sem fechar a saída do fio), plantas
      // baixas na borda e samambaias em volta. Chão da beira (2026-12-13):
      // as plantas saíram de dentro d'água (liam como arbustos de terra
      // plantados no olho); o raso fica para o junco e a taboa da N3.
      if (ox > x0 - folga && ox < x1 + folga && oz > z0 - folga && oz < z1 + folga) {
        const qx = Math.floor(ox * 8), qz = Math.floor(oz * 8);
        const saida = Math.atan2(rr.pontos[3] - oz, rr.pontos[2] - ox);
        const nPedras = 6 + Math.floor(hash2(qx, qz, s0) * 3);
        for (let k = 0; k < nPedras; k++) {
          const ang = saida + 0.75 + (k + 0.2 + 0.6 * hash2(qx + k, qz, s0 + 1)) * ((Math.PI * 2 - 1.5) / nPedras);
          const r = RAIO_OLHO * formaDoOlho(rr, ox + Math.cos(ang), oz + Math.sin(ang)) * (0.95 + 0.35 * hash2(qx, qz + k, s0 + 2));
          const x = ox + Math.cos(ang) * r, z = oz + Math.sin(ang) * r;
          if (!dentro(x, z)) continue;
          out.push({ tipo: 'rocha', x, z, escala: 0.22 + 0.3 * hash2(qx + k, qz + k, s0 + 3),
            giro: hash2(qx - k, qz, s0 + 4) * Math.PI * 2, afundar: 0.05 });
        }
        for (let k = 0; k < 3; k++) {
          // Fora da saída do fio, como as pedras, e logo além delas.
          const ang = saida + 0.9 + hash2(qx + k, qz, s0 + 5) * (Math.PI * 2 - 1.8);
          const r = RAIO_OLHO * formaDoOlho(rr, ox + Math.cos(ang), oz + Math.sin(ang)) * (1.35 + 0.25 * hash2(qx, qz + k, s0 + 6));
          const x = ox + Math.cos(ang) * r, z = oz + Math.sin(ang) * r;
          if (dentro(x, z) && seca(x, z, 0)) out.push({ tipo: 'planta', x, z, escala: 0.32 + 0.14 * hash2(qx + k, qz - k, s0 + 7),
            giro: ang * 3.1, afundar: 0 });
        }
        for (let k = 0; k < 3; k++) {
          const ang = saida + 1.2 + k * 1.3 + hash2(qx - k, qz, s0 + 8) * 0.6;
          const r = RAIO_OLHO * 1.75 + 0.5 * hash2(qx, qz - k, s0 + 9);
          const x = ox + Math.cos(ang) * r, z = oz + Math.sin(ang) * r;
          if (dentro(x, z) && seca(x, z, 0)) out.push({ tipo: 'samambaia', x, z, escala: 0.5 + 0.25 * hash2(qx + k, qz + 2 * k, s0 + 10),
            giro: ang, afundar: 0 });
        }
      }
      for (let i = PASSO_DECOR; i < nf - PASSO_DECOR; i += PASSO_DECOR) {
        const px = rr.fino[i * 2], pz = rr.fino[i * 2 + 1];
        if (px < x0 - folga || px > x1 + folga || pz < z0 - folga || pz > z1 + folga) continue;
        if (hipot(px - ox, pz - oz) < RAIO_OLHO * 2.2) continue;
        const s = i / nf;
        if (s > 0.94) continue;
        const sx = rr.fino[i * 2 + 2] - rr.fino[i * 2 - 2], sz = rr.fino[i * 2 + 3] - rr.fino[i * 2 - 1];
        const l = hipot(sx, sz) || 1;
        const raio0 = raioRio(rr, s);
        const k = Math.min(n, Math.round(s * n));
        // Correnteza: queda do nível por caminho (0 a ~0,08 nos rios do jogo).
        const correnteza = Math.min(1, decliveNoPonto(rr, k) / 0.05);
        const qx = Math.floor(px * 4), qz = Math.floor(pz * 4);
        for (const lado of [-1, 1]) {
          const nx = (-sz / l) * lado, nz = (sx / l) * lado;
          const curva = curvaDoLado(rr, s, lado);
          const mx = px + nx * raio0, mz = pz + nz * raio0;
          const f = fatorDaMargem(rr, s, ondaDaMargem(mx, mz, semente, lado > 0 ? 1 : 0), ondaCurta(mx, mz, semente), lado > 0 ? 1 : 0, semente, base);
          const beira = raio0 * AGUA_NO_RAIO * Math.max(f, Math.min(1, MEIA_LAMINA_MIN / (raio0 * AGUA_NO_RAIO)));
          // R2 (ajuste do operador): raízes pequenas, do tamanho da grama,
          // pendendo da borda do barranco — só onde a parede tem altura.
          if (curva < 0.3) {
            const bx = px + nx * (beira + 0.8), bz = pz + nz * (beira + 0.8);
            const pb = pontoNoRio(rr, bx, bz);
            const barranco = barrancoEm(rr, pb, bx, bz, base(bx, bz, semente), semente, curva);
            // N6: na baixada aterrada (brejo, planície) não sobra parede.
            // R5: na laje a parede é rocha, sem raiz.
            if (barranco > 0.5 && lajeDoRioEm(rr, pb.s) < 0.5 && brejoDePassagem(bx, bz, semente, base) < 0.05) {
              const borda = bordaDoBarranco(px, pz, nx, nz, beira, semente, base);
              if (borda) {
                const n = 1 + Math.floor(hash2(qx, qz, s0 + 28 + lado) * 3);
                for (let m = 0; m < n; m++) {
                  const t = (hash2(qx + m, qz + 2 * m, s0 + 29 + lado) - 0.5) * 1.4;
                  // Um pouco abaixo da borda, já na face: a malha do chão, de
                  // 0,5 u, arredonda a quina (na borda exata a raiz ficava
                  // enterrada) e a franja da grama de cima cobre o topo.
                  const d = borda + 0.2;
                  const x = px + nx * d + (sx / l) * t, z = pz + nz * d + (sz / l) * t;
                  if (!dentro(x, z)) continue;
                  out.push({ tipo: 'raiz', x, z, escala: 0.8 + 0.4 * hash2(qx - m, qz + m, s0 + 30 + lado),
                    // +Z local da malha para a água (−normal do lado).
                    giro: Math.atan2(-nx, -nz) + (hash2(qx + 3 * m, qz, s0 + 31 + lado) - 0.5) * 0.5,
                    afundar: -0.02 });
                }
              }
            }
          }
          // R2: o banco de cascalho espalha seixos por toda a largura dele,
          // com um calhau maior de vez em quando.
          const cascalho = cascalhoEm(rr, s, px + nx * beira, pz + nz * beira, curva, semente);
          if (cascalho > 0.05) {
            const nSeixos = Math.round(1 + 5 * cascalho);
            const alcance = PRAIA_BEIRA + LARGURA_BANCO * cascalho;
            for (let m = 0; m < nSeixos; m++) {
              const d = beira + 0.1 + hash2(qx + m, qz - m, s0 + 23 + lado) * alcance;
              const t = (hash2(qx - m, qz + m, s0 + 24 + lado) - 0.5) * 1.5;
              const x = px + nx * d + (sx / l) * t, z = pz + nz * d + (sz / l) * t;
              // Na terra, mas sem passar do fim do banco (a beira daqui é estimada).
              if (!dentro(x, z) || !aceita(x, z, -0.05)) continue;
              if (aguaEm(x, z, semente, base).borda < -(alcance + 0.3)) continue;
              const calhau = hash2(qx + 2 * m, qz, s0 + 25 + lado) < 0.15;
              out.push({ tipo: 'rocha', x, z,
                escala: calhau ? 0.17 + 0.1 * hash2(qx, qz + 2 * m, s0 + 26 + lado) : 0.07 + 0.08 * hash2(qx, qz + 2 * m, s0 + 26 + lado),
                giro: hash2(qx + m, qz + 3 * m, s0 + 27 + lado) * Math.PI * 2, afundar: calhau ? 0.04 : 0.02 });
            }
          }
          const sorte = hash2(qx, qz, s0 + 11 + lado);
          const pRocha = 0.05 + 0.32 * Math.max(0, -curva) + 0.3 * correnteza;
          const pSeixo = 0.45 * Math.max(0, curva);
          if (sorte < pRocha) {
            // Pedra da beira: meio dentro d'água, maior no barranco.
            const d = beira + (hash2(qx, qz, s0 + 13 + lado) - 0.35) * 0.5;
            const x = px + nx * d, z = pz + nz * d;
            if (!dentro(x, z) || !aceita(x, z, 0.4)) continue;
            out.push({ tipo: 'rocha', x, z, escala: 0.2 + 0.28 * hash2(qx + 1, qz, s0 + 14 + lado) * (1 + 0.4 * Math.max(0, -curva)),
              giro: hash2(qx, qz + 1, s0 + 15 + lado) * Math.PI * 2, afundar: 0.04 });
          } else if (sorte < pRocha + pSeixo) {
            // Seixos da praia: miúdos, já na terra, em par.
            for (let m = 0; m < 2; m++) {
              const d = beira + 0.15 + hash2(qx + m, qz, s0 + 16 + lado) * 0.9;
              const t = (hash2(qx, qz + m, s0 + 17 + lado) - 0.5) * 1.2;
              const x = px + nx * d + (sx / l) * t, z = pz + nz * d + (sz / l) * t;
              if (!dentro(x, z) || !seca(x, z, -0.05)) continue;
              out.push({ tipo: 'rocha', x, z, escala: 0.09 + 0.08 * hash2(qx - m, qz, s0 + 18 + lado),
                giro: hash2(qx + m, qz + m, s0 + 19 + lado) * Math.PI * 2, afundar: 0.02 });
            }
          } else if (sorte > 0.93 && curva < 0.3) {
            // Planta baixa de beira (fora da praia).
            const d = beira + 0.35 + hash2(qx, qz, s0 + 20 + lado) * 0.6;
            const x = px + nx * d, z = pz + nz * d;
            if (!dentro(x, z) || !seca(x, z, -0.1)) continue;
            out.push({ tipo: 'planta', x, z, escala: 0.45 + 0.25 * hash2(qx, qz - 1, s0 + 21 + lado),
              giro: hash2(qx - 1, qz, s0 + 22 + lado) * Math.PI * 2, afundar: 0 });
          }
        }
      }
    }
  }
  return out;
}

/**
 * Turbidez do pântano (A6) a `r` do centro do lago-terminal: 1 até a margem
 * do lago e descendo em S até 0 no alcance do banhado (`RAIO_PANTANO`).
 */
export function turbidezPantano(r: number, raioLago: number): number {
  return 1 - smoothstep(0, 1, (r - raioLago) / Math.max(1e-6, RAIO_PANTANO - raioLago));
}

/** A turbidez do pântano no ponto, na água ou fora dela: a que `aguaEm` põe na água fixa dali. */
export function turbidezEm(x: number, z: number, semente: number, base: BaseRelevo): number {
  let turvo = 0;
  for (const b of baciasNoPonto(x, z, semente, base)) {
    if (b.pantano) turvo = Math.max(turvo, turbidezPantano(hipot(x - b.lagoX, z - b.lagoZ), b.raioLago));
  }
  return turvo;
}

// --- lago pelo relevo e delta na foz (N4, 2026-12-13) -------------------------

/** N4: grade polar do relevo em volta do lago (`Bacia.anomalia`): anéis a cada `PASSO_PERFIL` do raio e setores. */
const ANEIS_PERFIL = 16;
const PASSO_PERFIL = 0.125;
const SETORES_PERFIL = 32;
/**
 * N4: a beira anda até ±`DESLOCA_LAGO` do raio pelo relevo: o quanto o chão
 * em volta está abaixo (vale) ou acima (espigão) da tendência da tigela
 * naquele anel, saturado em `ANOM_LAGO` u de altura. É a curva de nível do
 * terreno com o desvio radial exagerado: a tigela do relevo é mansa (~0,035
 * por u) e a curva de nível crua só se afastaria ~1,5 u do círculo.
 */
const DESLOCA_LAGO = 0.35;
/** N4: no terminal-pântano (lago de 5 u, o banhado em volta é que faz a forma) o relevo mexe pouco na beira. */
const DESLOCA_PANTANO = 0.12;
const ANOM_LAGO = 0.07;
/** N4: passo (u) do gradiente que devolve o contorno pelo relevo à escala de distância. */
const H_GRADIENTE = 0.5;
/** N4: o relevo só molda a beira até esta fração do raio (some entre 1,35 e 1,8). */
const RELEVO_LAGO = 1.8;
/** N4: fundo junto à linha d'água do lago (u sob o nível) e subida da margem fora dela (u por u). */
const LABIO_LAGO = 0.06;
const TALUDE_LAGO = 0.5;
/**
 * N4: o raso da beira (u de largura até o fundo cheio) vai de `RASO_LAGO[0]`
 * no lado íngreme a `RASO_LAGO[1]` no lado manso, pelo declive do chão logo
 * além da beira (`DECLIVE_LAGO`, u por u).
 */
const RASO_LAGO: readonly [number, number] = [0.8, 3];
const DECLIVE_LAGO: readonly [number, number] = [0.04, 0.2];
/** N4: a terra fora do lago nunca fica abaixo do nível + isto (u): sem cova seca rente à água. */
const SOLEIRA_LAGO = 0.03;
/** N4: o delta sobe até isto (u) acima da soleira no miolo dele (chão de aluvião, baixo). */
const COROA_DELTA = 0.06;
/** N4: arredondamento (u) da união do delta com a beira (lóbulo que nasce da margem, sem quina). */
const UNIAO_DELTA = 2;
/** N4: amplitude dos três lóbulos da frente do delta (fração do raio do lóbulo). */
const LOBOS_DELTA = 0.12;
const S_DELTA = 61603;
/** N4: o baixio em volta da barra de foz desce isto (u) por u até o fundo. */
const BAIXIO_BARRA = 0.25;

/**
 * N4: o delta de um rio no lago. A partir da boca (`x`, `z`: onde a linha do
 * rio cruza a beira pelo relevo), um lóbulo de terra baixa avança `comp` u no
 * lago na direção `ux`, `uz`, com `larg` u de meia largura; o canal do rio o
 * atravessa e, na ponta, uma barra de foz (ilhota de areia) divide a saída em
 * duas. Só onde o rio tem `meia` (meia largura da lâmina na boca) que chegue.
 */
export interface DeltaFoz {
  rio: Rio;
  x: number;
  z: number;
  ux: number;
  uz: number;
  comp: number;
  larg: number;
  meia: number;
  /** Fase dos lóbulos da frente (0..2π). */
  fase: number;
  /** Tem barra de foz: rio com `meia` ≥ 0,9 e espaço antes do centro do lago. */
  barra: boolean;
  /** Índice do ponto do rio logo depois da boca. */
  i: number;
}

/** Catmull-Rom entre `b` e `c` (vizinhos `a` e `d`) em `t` ∈ [0, 1]. */
function catmull(a: number, b: number, c: number, d: number, t: number): number {
  return b + 0.5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a)));
}

/**
 * N4: o relevo do lago `b` em `(x, z)` relativo ao anel (> 0 vale, < 0
 * espigão), da grade polar por Catmull-Rom nos dois eixos: liso, sem quina
 * nas linhas da grade.
 */
function anomaliaDoLago(b: Bacia, x: number, z: number): number {
  const q = hipot(x - b.lagoX, z - b.lagoZ) / b.raioLago;
  const t = Math.min(ANEIS_PERFIL, q / PASSO_PERFIL);
  const k = Math.min(ANEIS_PERFIL - 1, Math.floor(t));
  const ang = Math.atan2(z - b.lagoZ, x - b.lagoX) / (Math.PI * 2) * SETORES_PERFIL;
  const s = Math.floor(ang);
  const u = ang - s;
  const anel = (kk: number): number => {
    const o = Math.min(ANEIS_PERFIL, Math.max(0, kk)) * SETORES_PERFIL;
    const v = (j: number): number => b.anomalia[o + (((s + j) % SETORES_PERFIL) + SETORES_PERFIL) % SETORES_PERFIL];
    return catmull(v(-1), v(0), v(1), v(2), u);
  };
  return catmull(anel(k - 1), anel(k), anel(k + 1), anel(k + 2), t - k);
}

/** Mínimo suave polinomial (o espelho de `maxSuave`). */
function minSuave(a: number, b: number, k: number): number {
  return -maxSuave(-a, -b, k);
}

/**
 * N4: campo do lóbulo do delta `d` em `(x, z)`, em u: > 0 dentro (terra do
 * delta), ~distância à borda perto dela. Elipse de `comp` × `larg` com o
 * centro na boca (metade de trás cai na terra da margem) e três ondas na
 * frente (os lóbulos de deposição).
 */
function campoDelta(d: DeltaFoz, x: number, z: number): number {
  const dx = x - d.x, dz = z - d.z;
  const a = (dx * d.ux + dz * d.uz) / d.comp;
  const l = (-dx * d.uz + dz * d.ux) / d.larg;
  const rho = hipot(a, l);
  const lobo = 1 + LOBOS_DELTA * Math.cos(3 * Math.atan2(l, a) + d.fase);
  return Math.min(d.comp, d.larg) * (lobo - rho);
}

/**
 * N4: a barra de foz na ponta do delta `d`: > 0 dentro da ilhota (u, ~
 * distância à borda). Uma elipse deitada no eixo do rio, ~meia largura além
 * da ponta do lóbulo, que divide a saída do canal em duas.
 */
function campoBarra(d: DeltaFoz, x: number, z: number): number {
  if (!d.barra) return -Infinity;
  const ponta = d.comp * (1 + LOBOS_DELTA * Math.cos(d.fase));
  const cx = d.x + d.ux * (ponta + 1.3 * d.meia), cz = d.z + d.uz * (ponta + 1.3 * d.meia);
  const dx = x - cx, dz = z - cz;
  const ca = 0.9 * d.meia, cl = 0.6 * d.meia;
  const a = (dx * d.ux + dz * d.uz) / ca;
  const l = (-dx * d.uz + dz * d.ux) / cl;
  return cl * (1 - hipot(a, l));
}

/**
 * N4 (lago pelo relevo): contorno do lago `b` em `(x, z)` — distância com
 * sinal (u, > 0 na água) até a beira. A beira é a curva de nível do terreno
 * na volta da tigela: onde o chão original (`original`) fica abaixo da média
 * do anel (um vale que chega) ela avança num braço; onde fica acima (um
 * espigão) ela recua numa ponta. O desvio vai até ±`DESLOCA_LAGO` do raio e
 * some além de 1,35–1,8 raio (lá o contorno é o círculo). O ruído antigo
 * (±`IRREGULAR_LAGO`) só faz as enseadas miúdas, e o delta de cada foz
 * (`campoDelta`) entra como terra que avança no lago. Era um disco de ±18%.
 */
function contornoDoLago(b: Bacia, x: number, z: number, semente: number, comDelta = true): number {
  const r = hipot(x - b.lagoX, z - b.lagoZ);
  const q = r / b.raioLago;
  let c = b.raioLago * (MARGEM_LAGO + IRREGULAR_LAGO * ondaDaMargem(x, z, semente, 0)) - r;
  const w = 1 - smoothstep(1.35, RELEVO_LAGO, q);
  if (w > 0) {
    // O desvio pelo relevo é íngreme no campo (~50 u de beira por u de
    // altura): dividido pelo gradiente (medido a `H_GRADIENTE`), o contorno
    // volta a ser ~distância, e as uniões suaves (rio, delta) arredondam na
    // escala certa em vez de fazer quina.
    const desvio = (px: number, pz: number): number => {
      const pr = hipot(px - b.lagoX, pz - b.lagoZ);
      return -pr + (1 - smoothstep(1.35, RELEVO_LAGO, pr / b.raioLago)) * (b.pantano ? DESLOCA_PANTANO : DESLOCA_LAGO) * b.raioLago *
        Math.tanh(anomaliaDoLago(b, px, pz) / ANOM_LAGO);
    };
    const d0 = desvio(x, z);
    const gx = (desvio(x + H_GRADIENTE, z) - d0) / H_GRADIENTE;
    const gz = (desvio(x, z + H_GRADIENTE) - d0) / H_GRADIENTE;
    c = (c + r + d0) / Math.max(1, hipot(gx, gz));
  }
  if (comDelta) for (const d of b.deltas) c = minSuave(c, -campoDelta(d, x, z), UNIAO_DELTA);
  return c;
}

/**
 * N4: chão do lago `b` em `(x, z)` pelo contorno `c` (já com o delta). Na
 * água, o fundo desce de `LABIO_LAGO` na beira ao fundo cheio ao longo do
 * raso, que é largo no lado manso (chão quase plano além da beira) e curto no
 * íngreme; fora, a margem sobe do lábio ao chão em `1 − (1 − u)²`, com
 * inclinação inicial ~`TALUDE_LAGO`, até o relevo — ou até a soleira
 * (`soleiraDoLago`), se ele estiver abaixo dela: a terra rente ao lago é
 * aterrada, nunca uma cova seca abaixo do nível.
 */
function chaoDoLago(
  b: Bacia, x: number, z: number, c: number, original: number, semente: number, base: BaseRelevo,
): number {
  if (c <= 0) {
    const labio = b.nivelLago - LABIO_LAGO;
    const topo = Math.max(original, b.nivelLago + soleiraDoLago(b, x, z));
    const largura = 0.4 + (2 * (topo - labio)) / TALUDE_LAGO;
    const u = Math.min(1, -c / largura);
    return labio + (topo - labio) * (1 - (1 - u) * (1 - u));
  }
  // Declive do chão logo além da beira, na direção radial (a beira fica ~c
  // u para fora): mede o lado manso e o íngreme.
  const r = hipot(x - b.lagoX, z - b.lagoZ) || 1;
  const ex = (x - b.lagoX) / r, ez = (z - b.lagoZ) / r;
  const h1 = base(x + ex * (c + 1), z + ez * (c + 1), semente);
  const h2 = base(x + ex * (c + 3), z + ez * (c + 3), semente);
  const manso = 1 - smoothstep(DECLIVE_LAGO[0], DECLIVE_LAGO[1], Math.abs(h2 - h1) / 2);
  const raso = RASO_LAGO[0] + (RASO_LAGO[1] - RASO_LAGO[0]) * manso;
  const fundo = Math.min(PROF_LAGO, b.nivelLago - LEITO_MIN);
  return b.nivelLago - LABIO_LAGO - Math.max(0, fundo - LABIO_LAGO) * smoothstep(0, raso, c);
}

/** N4: a soleira da terra rente ao lago (u acima do nível): mais alta no miolo do delta. */
function soleiraDoLago(b: Bacia, x: number, z: number): number {
  let s = SOLEIRA_LAGO;
  for (const d of b.deltas) s = Math.max(s, SOLEIRA_LAGO + COROA_DELTA * smoothstep(0, 2, campoDelta(d, x, z)));
  return s;
}

/** N4: o canal dentro do delta fica com esta fração da largura do tronco. */
const CANAL_DELTA = 0.6;

/**
 * N4: fator da largura do rio `r` à fração `s` pelo delta dele no lago `b`:
 * 1 até 3 u antes da boca, `CANAL_DELTA` a partir de 1,5 u depois dela.
 */
function estreitoNoDelta(r: Rio, b: Bacia, s: number): number {
  for (const d of b.deltas) {
    if (d.rio !== r) continue;
    const n = r.niveis.length - 1;
    const sBoca = (d.i - 0.5) / n;
    return 1 - (1 - CANAL_DELTA) * smoothstep(sBoca - 3 / r.comprimento, sBoca + 1.5 / r.comprimento, s);
  }
  return 1;
}

/** N4: a barra de foz mais perto entre os deltas do lago `b` (> 0 dentro), ou `-Infinity`. */
export function barraDoLago(b: Bacia, x: number, z: number): number {
  let m = -Infinity;
  for (const d of b.deltas) m = Math.max(m, campoBarra(d, x, z));
  return m;
}

/**
 * N4: o delta do rio `r` no lago `b`: a boca é o primeiro ponto da linha em
 * que o contorno pelo relevo (sem delta) fica positivo; o lóbulo cresce com a
 * largura do rio ali (~2,5 vezes a meia largura), até metade do raio do lago.
 */
function deltaDoRio(r: Rio, b: Bacia, semente: number): DeltaFoz | null {
  const n = r.niveis.length - 1;
  let antes = -Infinity;
  for (let i = 1; i <= n; i++) {
    const px = r.pontos[i * 2], pz = r.pontos[i * 2 + 1];
    const c = contornoDoLago(b, px, pz, semente, false);
    if (i === 1 || c <= 0) {
      antes = c;
      continue;
    }
    const ax = r.pontos[i * 2 - 2], az = r.pontos[i * 2 - 1];
    const f = antes < 0 ? -antes / (c - antes) : 0;
    const sx = px - ax, sz = pz - az;
    const l = hipot(sx, sz) || 1;
    const meia = (r.raios[i - 1] + (r.raios[i] - r.raios[i - 1]) * f) * AGUA_NO_RAIO;
    // O lóbulo não chega ao meio do caminho até o centro (dois rios de lados
    // opostos não fecham o lago); a barra, só se couber antes de 60% dele.
    const mx = ax + sx * f, mz = az + sz * f;
    const centro = hipot(mx - b.lagoX, mz - b.lagoZ);
    const comp = Math.min(1.5 + 1.8 * meia, 0.5 * b.raioLago, 0.5 * centro);
    // Lóbulo que mal passa da largura do canal não se lê como delta.
    if (comp < 1.4 * meia) return null;
    const barra = comp * (1 + LOBOS_DELTA) + 2.2 * meia < 0.6 * centro;
    return {
      rio: r, x: mx, z: mz, ux: sx / l, uz: sz / l,
      comp, larg: 1.3 * comp, meia, barra: barra && meia >= 0.9,
      fase: hash2(b.gx, b.gz, sal(S_DELTA, semente) + i) * Math.PI * 2, i,
    };
  }
  return null;
}

// --- banhado e poças do lago (R4, 2026-12-13) --------------------------------

const S_BANHADO = 61577;
const S_POCA_LAGO = 61583;
/** R4: o banhado do lago comum só pega o chão até esta altura acima do nível (u), cheio até a metade. */
const BAIXO_BANHADO = 0.45;
/** R4: poça do banhado só com o centro de 0 a este tanto acima do nível do lago (u): fora disso, cova ou água suspensa. */
const ALTO_POCA_LAGO = 0.13;
/**
 * R4/N5: passo (u) da grade dos ápices das lagoas do banhado; uma lagoa por
 * vizinhança de ±1 célula (`criarPocaDoLago`).
 */
const PASSO_POCA_LAGO = 4.5;
/** N5: até onde (u) do ápice a lagoa do banhado pode chegar, com a caixa do campo. */
const ALCANCE_LAGOA_LAGO = 16;
/** R4: arredondamento (u) da união das poças do banhado entre si e com o lago (mais largo deixava gargalos em quina: censo da A5c). */
const UNIAO_POCA_LAGO = 1.6;
/** Poças do banhado por bacia, por célula da grade (cache: `null` = sem poça). */
const POCAS_LAGO = new WeakMap<Bacia, Map<number, Float64Array | null>>();

/**
 * Banhado (R4, 2026-12-13), 0..1, em volta do lago terminal da bacia `b`:
 * chão de lama úmido o tempo todo. No terminal-pântano é o anel inteiro (até
 * `BANHADO_PANTANO` do centro); nos outros lagos, só um ou dois trechos da
 * volta (um ruído no ângulo, ~1/3–1/2 do contorno) e só no lado baixo e plano
 * (chão até `BAIXO_BANHADO` acima da água), até `BANHADO_LAGO` além da beira.
 * `original` é o relevo sem a água em `(x, z)` e `contorno`, o
 * `contornoDoLago` dali (quem já tem passa). Contínuo em tudo.
 */
function banhadoDoLago(
  b: Bacia, x: number, z: number, original: number, semente: number, contorno = contornoDoLago(b, x, z, semente),
): number {
  const r = hipot(x - b.lagoX, z - b.lagoZ);
  // N4: o delta é aluvião baixo e encharcado: banhado cheio no lóbulo,
  // caindo a 0 a 1,5 u dele.
  let anel = b.pantano ? sino(r / BANHADO_PANTANO) : 0;
  for (const d of b.deltas) anel = Math.max(anel, smoothstep(-1.5, 0.5, campoDelta(d, x, z)));
  // N4: a distância conta da beira pelo relevo (era do círculo do raio, que
  // fica 7% fora da lâmina: o mesmo recuo).
  const e = Math.max(0, -contorno - (1 - MARGEM_LAGO) * b.raioLago);
  if (e >= BANHADO_LAGO) return anel;
  // Ruído no ângulo: lido num círculo de raio 2,2 em volta de um ponto da
  // bacia, periódico na volta e com 2–3 lóbulos.
  const a = Math.atan2(z - b.lagoZ, x - b.lagoX);
  const cx = b.gx * 37.1 + 0.5, cz = b.gz * 41.3 + 0.5;
  const n = ruidoValor(cx + 2.2 * Math.cos(a), cz + 2.2 * Math.sin(a), sal(S_BANHADO, semente));
  const setor = smoothstep(0.4, 0.55, n);
  if (setor <= 0) return anel;
  const baixo = 1 - smoothstep(BAIXO_BANHADO * 0.5, BAIXO_BANHADO, original - b.nivelLago);
  return Math.max(anel, setor * baixo * sino(e / BANHADO_LAGO));
}

/**
 * Lagoas do banhado (R4; N5: eram cápsulas deitadas rumo ao centro do lago,
 * os dedos): as mesmas lagoas da várzea (`formaLagoa`), com o ápice sorteado
 * na grade de `PASSO_POCA_LAGO` e deitadas ao longo da beira — alongadas ou em
 * crescente, com as pontas para o lago, soltas atrás de uma faixa de terra ou
 * ligadas a ele por uma ponta. Água no nível do lago, parada; raso na beira e
 * espelho aberto no miolo (`fundoDaLagoa`).
 * Devolve a distância com sinal à beira delas (> 0 dentro), ou `-Infinity`.
 */
function pocaDoLago(b: Bacia, x: number, z: number, semente: number, base: BaseRelevo): number {
  const r = hipot(x - b.lagoX, z - b.lagoZ);
  if (r > alcanceDoBanhado(b) + ALCANCE_LAGOA_LAGO) return -Infinity;
  let cache = POCAS_LAGO.get(b);
  if (!cache) {
    cache = new Map();
    POCAS_LAGO.set(b, cache);
  }
  let melhor = -Infinity;
  const gi = Math.floor(x / PASSO_POCA_LAGO), gj = Math.floor(z / PASSO_POCA_LAGO);
  const n = Math.ceil(ALCANCE_LAGOA_LAGO / PASSO_POCA_LAGO);
  for (let j = gj - n; j <= gj + n; j++) for (let i = gi - n; i <= gi + n; i++) {
    const chave = chaveInteira(i, j);
    let poca = cache.get(chave);
    if (poca === undefined) {
      poca = criarPocaDoLago(b, i, j, semente, base);
      cache.set(chave, poca);
    }
    if (!poca) continue;
    const d = campoLagoa(poca, x, z);
    if (d === -Infinity) continue;
    melhor = melhor === -Infinity ? d : maxSuave(melhor, d, UNIAO_POCA_LAGO);
  }
  return melhor;
}

/** A lagoa do banhado com o ápice no candidato `(i, j)`, ou `null`. */
function criarPocaDoLago(b: Bacia, i: number, j: number, semente: number, base: BaseRelevo): Float64Array | null {
  const s = sal(S_POCA_LAGO, semente);
  const cx = (i + 0.15 + 0.7 * hash2(i, j, s)) * PASSO_POCA_LAGO;
  const cz = (j + 0.15 + 0.7 * hash2(i, j, s + 1)) * PASSO_POCA_LAGO;
  if (entreAsRochas(cx, cz, semente) || !candidatoDoLago(b, i, j, semente, base)) return null;
  // Uma lagoa por vizinhança: só o candidato de maior prioridade entre os
  // que se alcançam (sem se fundir em mancha).
  const prio = hash2(i, j, s + 7);
  for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
    if ((di || dj) && candidatoDoLago(b, i + di, j + dj, semente, base) && hash2(i + di, j + dj, s + 7) > prio) return null;
  }
  // A normal sai do lago (contra o gradiente do contorno pelo relevo).
  const h = 0.5;
  const gx = contornoDoLago(b, cx - h, cz, semente) - contornoDoLago(b, cx + h, cz, semente);
  const gz = contornoDoLago(b, cx, cz - h, semente) - contornoDoLago(b, cx, cz + h, semente);
  const g = hipot(gx, gz);
  if (g < 1e-6) return null;
  const e = -contornoDoLago(b, cx, cz, semente);
  const lagoa = formaLagoa(cx, cz, gx / g, gz / g, e, hash2(i, j, s + 5), hash2(i, j, s + 6));
  if (!lagoa) return null;
  // Longe da lâmina dos rios (1 u a mais) e das lagoas da várzea deles: água de lago
  // colada à de rio, de nível diferente, fazia serrote na margem (censo da
  // A5c); ali a várzea põe as lagoas dela.
  const distAgua = (x: number, z: number): number => {
    let d = -contornoDoLago(b, x, z, semente);
    for (const rr of b.rios) {
      const p = pontoNoRio(rr, x, z, 30);
      d = Math.min(d, p.distancia - raioRio(rr, p.s) * AGUA_NO_RAIO * (1 + IRREGULAR_RIO) - ONDA_CURTA - 1,
        -pocaEm(rr, x, z, semente, base) - 1);
    }
    return d;
  };
  if (!lagoaCabe(lagoa, distAgua, [])) return null;
  // O corpo da lagoa no banhado (as pontas podem passar um pouco do fim do trecho).
  for (const [px, pz, , q] of eixoDaLagoa(lagoa, 6)) {
    if (Math.abs(q) < 0.7 && banhadoDoLago(b, px, pz, base(px, pz, semente), semente) < 0.05) return null;
  }
  // O sangradouro desce o gradiente do contorno até 0,6 u dentro do lago.
  if (hash2(i, j, s + 3) < LIGADA) {
    ligaLagoa(lagoa, hash2(i, j, s + 4) < 0.5 ? -1 : 1, (tx, tz) => {
      const c = contornoDoLago(b, tx, tz, semente);
      const hx = contornoDoLago(b, tx + h, tz, semente) - contornoDoLago(b, tx - h, tz, semente);
      const hz = contornoDoLago(b, tx, tz + h, semente) - contornoDoLago(b, tx, tz - h, semente);
      const k = (0.6 - c) / (hipot(hx, hz) || 1);
      return [tx + hx * k, tz + hz * k];
    });
  }
  return lagoa;
}

/** Candidatos a lagoa do banhado já testados (posição boa, sorteio passou), por bacia. */
const CANDIDATOS_LAGO = new WeakMap<Bacia, Map<number, boolean>>();

/**
 * R4/N5: o ápice sorteado na célula `(i, j)` serve para lagoa? Fora do lago
 * o bastante para as pontas pararem antes dele, no banhado (≥ 0,2), num chão
 * de 0 a `ALTO_POCA_LAGO` acima do nível (fora disso, cova ou água suspensa),
 * e o sorteio pelo banhado — mais lagoas perto do lago.
 */
function candidatoDoLago(b: Bacia, i: number, j: number, semente: number, base: BaseRelevo): boolean {
  let cache = CANDIDATOS_LAGO.get(b);
  if (!cache) {
    cache = new Map();
    CANDIDATOS_LAGO.set(b, cache);
  }
  const chave = chaveInteira(i, j);
  const guardado = cache.get(chave);
  if (guardado !== undefined) return guardado;
  const s = sal(S_POCA_LAGO, semente);
  const cx = (i + 0.15 + 0.7 * hash2(i, j, s)) * PASSO_POCA_LAGO;
  const cz = (j + 0.15 + 0.7 * hash2(i, j, s + 1)) * PASSO_POCA_LAGO;
  let ok = false;
  const e = -contornoDoLago(b, cx, cz, semente);
  if (e >= PONTA_LAGOA + DIQUE_LAGOA) {
    const original = base(cx, cz, semente);
    const banhado = banhadoDoLago(b, cx, cz, original, semente, -e);
    const acima = original - b.nivelLago;
    ok = banhado >= 0.2 && acima > 0.01 && acima < ALTO_POCA_LAGO &&
      hash2(i, j, s + 2) < banhado * (0.8 - 0.4 * Math.min(1, e / BANHADO_LAGO));
  }
  cache.set(chave, ok);
  return ok;
}

/**
 * Boca de um rio no lago (A5b, só para o DESENHO da pluma): onde a linha cruza
 * a margem da lâmina do lago, a tangente de entrada, a meia largura da lâmina
 * ali e o declive local. A hidráulica (`aguaEm`, `Agua.rio`) não lê isto.
 */
export interface BocaRio {
  x: number;
  z: number;
  /** Tangente de entrada (unitária), para dentro do lago. */
  dx: number;
  dz: number;
  meiaLargura: number;
  declive: number;
  lagoX: number;
  lagoZ: number;
  /** Raio da lâmina do lago (`MARGEM_LAGO` do raio). */
  margem: number;
}

const BOCAS = new WeakMap<Rio, BocaRio | null>();

function bocaDoRio(r: Rio, b: Bacia): BocaRio | null {
  if (BOCAS.has(r)) return BOCAS.get(r) ?? null;
  let boca: BocaRio | null = null;
  const margem = b.raioLago * MARGEM_LAGO;
  const n = r.niveis.length - 1;
  // N4: com delta, a água do rio entra no lago na ponta do lóbulo.
  const d = b.deltas.find((dd) => dd.rio === r);
  if (d) {
    const ponta = d.comp * (1 + LOBOS_DELTA * Math.cos(d.fase));
    boca = {
      x: d.x + d.ux * ponta, z: d.z + d.uz * ponta, dx: d.ux, dz: d.uz, meiaLargura: d.meia,
      declive: decliveNoPonto(r, d.i), lagoX: b.lagoX, lagoZ: b.lagoZ, margem,
    };
  }
  for (let i = 1; i <= n && !r.afluente && !boca; i++) {
    const db = hipot(r.pontos[i * 2] - b.lagoX, r.pontos[i * 2 + 1] - b.lagoZ);
    if (db >= margem) continue;
    const ax = r.pontos[i * 2 - 2], az = r.pontos[i * 2 - 1];
    const sx = r.pontos[i * 2] - ax, sz = r.pontos[i * 2 + 1] - az;
    const da = hipot(ax - b.lagoX, az - b.lagoZ);
    const u = da > db ? clamp01((da - margem) / (da - db)) : 1;
    const l = hipot(sx, sz) || 1;
    const raio = r.raios[i - 1] + (r.raios[i] - r.raios[i - 1]) * u;
    boca = {
      x: ax + sx * u, z: az + sz * u, dx: sx / l, dz: sz / l,
      meiaLargura: raio * AGUA_NO_RAIO,
      declive: decliveNoPonto(r, i - 1) * (1 - u) + decliveNoPonto(r, i) * u,
      lagoX: b.lagoX, lagoZ: b.lagoZ, margem,
    };
    break;
  }
  BOCAS.set(r, boca);
  return boca;
}

/** Bocas dos rios principais nos lagos das bacias que tocam a área, em ordem estável. */
export function bocasNaArea(
  x0: number, z0: number, x1: number, z1: number, semente: number, base: BaseRelevo,
): BocaRio[] {
  const out: BocaRio[] = [];
  for (const b of baciasNaArea(x0, z0, x1, z1, semente, base)) {
    for (const r of b.rios) {
      const boca = bocaDoRio(r, b);
      if (boca) out.push(boca);
    }
  }
  return out;
}

/** O lago mais perto do ponto, até onde o banhado dele vai, e a distância (u) à beira dele: > 0 na água. */
export function lagoNoPonto(x: number, z: number, semente: number, base: BaseRelevo): { bacia: Bacia; contorno: number } | null {
  let achado: { bacia: Bacia; contorno: number } | null = null;
  for (const b of baciasNoPonto(x, z, semente, base)) {
    if (hipot(x - b.lagoX, z - b.lagoZ) > alcanceDoBanhado(b)) continue;
    const contorno = contornoDoLago(b, x, z, semente);
    if (!achado || contorno > achado.contorno) achado = { bacia: b, contorno };
  }
  return achado;
}

/** Rejeição barata: nenhuma bacia altera esta área (sem amostrar o relevo). */
export function aguaPodeTocar(
  x0: number, z0: number, largura: number, altura: number, semente: number, base: BaseRelevo,
): boolean {
  if (!largura && !altura) return baciasNoPonto(x0, z0, semente, base).length > 0;
  return baciasNaArea(x0, z0, x0 + largura, z0 + altura, semente, base).length > 0;
}

export interface HidroCelula {
  /** Distância até a água mais próxima (borda do lago ou eixo do rio), até `ALCANCE_HIDRO`. */
  distAgua: number;
  /** Distância até o eixo do rio mais próximo, até `ALCANCE_HIDRO`. */
  distRio: number;
  /** Tipo da água mais próxima; `null` além do alcance. */
  tipoAgua: TipoAgua | null;
  /** 0..1: 1 junto à água e no banhado, 0 além do alcance. */
  umidadeHidro: number;
  /**
   * 0..1: o banhado (G2: bioma pântano) — anel inteiro em volta do
   * terminal-pântano e, desde a R4, parte da volta de todo lago.
   */
  banhado: number;
}

/** MA2: a meia largura (u) de lâmina até a qual a distância à água se mede do eixo, e o máximo que um lago do alto passa dela. */
const RIO_COMUM = 2.2;
const LARGURA_FORA = 12;

/**
 * MA1: distância (u) ao eixo do rio, à beira do lago ou à baixada cheia mais perto, até
 * `alcance`. Não acaba na caixa do rio, como a `borda` de `aguaEm`: os degraus da
 * montanha somem por ela. Mas erra uns 4 u, e em alguns lugares salta até 8 u.
 */
export function distanciaDaAguaEm(x: number, z: number, alcance: number, semente: number, base: BaseRelevo): number {
  let dist = alcance;
  for (const b of baciasNaArea(x - alcance, z - alcance, x + alcance, z + alcance, semente, base)) {
    if (hipot(x - b.lagoX, z - b.lagoZ) < b.raioLago * (RELEVO_LAGO + 0.5) + alcance) {
      dist = Math.min(dist, Math.max(0, -contornoDoLago(b, x, z, semente)));
    }
    for (const rr of b.rios) {
      if (!naCaixa(rr.caixa, x - alcance, z - alcance, x + alcance, z + alcance)) continue;
      // MA2: no lago do alto e no poço largo conta a beira, não o eixo.
      const p = pontoNoRio(rr, x, z, dist + LARGURA_FORA);
      if (p.distancia < dist + LARGURA_FORA) dist = Math.min(dist, Math.max(0, p.distancia - Math.max(0, AGUA_NO_RAIO * raioRio(rr, p.s) - RIO_COMUM)));
      for (const pa of rr.passagens) {
        if (naCaixa(pa.caixa, x - alcance, z - alcance, x + alcance, z + alcance)) dist = Math.min(dist, Math.max(0, distanciaAoTrecho(pa, x, z) - pa.alcance));
      }
    }
  }
  return dist;
}

/**
 * RT8: a distância (u, até `alcance`) à água, como em `distanciaDaAguaEm`, e o
 * nível dela pela média dos rios e lagos perto, cada um com o inverso da
 * distância à quarta: entre dois rios de níveis diferentes ele passa de um ao
 * outro sem degrau. A planície aterrada, seca, conta como água; `lamina` é a
 * mesma média sem ela (`NaN` sem rio nem lago ao alcance).
 */
export function aguaPertoEm(x: number, z: number, alcance: number, semente: number, base: BaseRelevo): { dist: number; nivel: number; lamina: number } {
  let dist = alcance, soma = 0, pesos = 0, somaDaLamina = 0, pesosDaLamina = 0;
  const conta = (d: number, nivel: number, seca = false): void => {
    if (d >= alcance) return;
    if (d < dist) dist = d;
    const w = (1 - d / alcance) / (d + 0.5) ** 4;
    soma += w * nivel;
    pesos += w;
    if (seca) return;
    somaDaLamina += w * nivel;
    pesosDaLamina += w;
  };
  for (const b of baciasNaArea(x - alcance, z - alcance, x + alcance, z + alcance, semente, base)) {
    if (hipot(x - b.lagoX, z - b.lagoZ) < b.raioLago * (RELEVO_LAGO + 0.5) + alcance) conta(Math.max(0, -contornoDoLago(b, x, z, semente)), b.nivelLago);
    for (const rr of b.rios) {
      if (!naCaixa(rr.caixa, x - alcance, z - alcance, x + alcance, z + alcance)) continue;
      const p = pontoNoRio(rr, x, z, alcance + LARGURA_FORA);
      if (p.distancia < alcance + LARGURA_FORA) conta(Math.max(0, p.distancia - AGUA_NO_RAIO * raioRio(rr, p.s)), p.nivel);
      for (const pa of rr.passagens) {
        if (naCaixa(pa.caixa, x - alcance, z - alcance, x + alcance, z + alcance)) conta(Math.max(0, distanciaAoTrecho(pa, x, z) - pa.alcance), pa.nivel, true);
      }
    }
  }
  return { dist, nivel: pesos > 0 ? soma / pesos : -Infinity, lamina: pesosDaLamina > 0 ? somaDaLamina / pesosDaLamina : Number.NaN };
}

/** RT8: até onde (u) `foraDaAguaEm` mede o rio e o lago. */
const FORA_MAX = 12;

/**
 * RT8: a que distância (u) o ponto está de toda água fixa, contínua (a `borda`
 * de `aguaEm` salta na caixa das lagoas): `calha` até a beira do rio ou do
 * lago, até `FORA_MAX`; `lagoa` até as lagoas e as poças deles, até `FORA_LAGOA`.
 */
export function foraDaAguaEm(x: number, z: number, semente: number, base: BaseRelevo): { calha: number; lagoa: number } {
  const a = FORA_MAX + 2;
  let calha = FORA_MAX, lagoa = FORA_LAGOA, original = Number.NaN;
  for (const b of baciasNaArea(x - a, z - a, x + a, z + a, semente, base)) {
    if (hipot(x - b.lagoX, z - b.lagoZ) < b.raioLago * (RELEVO_LAGO + 0.5) + a) calha = Math.min(calha, -contornoDoLago(b, x, z, semente));
    lagoa = Math.min(lagoa, -pocaDoLago(b, x, z, semente, base));
    for (const rr of b.rios) {
      if (!naCaixa(rr.caixa, x - a, z - a, x + a, z + a)) continue;
      const p = pontoNoRio(rr, x, z);
      calha = Math.min(calha, p.distancia - AGUA_NO_RAIO * raioRio(rr, p.s));
      if (p.distancia < ALCANCE_VARZEA * 2) lagoa = Math.min(lagoa, -pocaEm(rr, x, z, semente, base));
      for (const pa of rr.passagens) {
        if (!naCaixa(pa.caixa, x - FORA_LAGOA, z - FORA_LAGOA, x + FORA_LAGOA, z + FORA_LAGOA)) continue;
        if (pa.aberta) { lagoa = Math.min(lagoa, -lagoaDaPlanicie(pa, x, z)); continue; }
        const fora = distanciaAoTrecho(pa, x, z) - pa.alcance;
        if (!pa.lagoa || fora >= FORA_LAGOA) continue;
        if (Number.isNaN(original)) original = base(x, z, semente);
        // A beira é a curva de nível do relevo, fechada no alcance do trecho; 4 u por u: a encosta mais mansa que ela tem.
        lagoa = Math.min(lagoa, Math.max(fora, (original - pa.nivel) * 4));
      }
    }
  }
  return { calha, lagoa };
}

/** MA3: a água mais perto de um ponto da montanha, para a margem dela. */
export interface BeiraDoAlto {
  /** Distância (u) à linha d'água: negativa dentro, `alcance` sem água por perto. */
  dist: number;
  /** 0..1: quanto a corrente é forte ali (declive da água em ±`JANELA_FORCA` pontos, com a queda). */
  forca: number;
  /** 0..1: quanto a água é lago. */
  parada: number;
}

/** Pontos do rio (2 u cada) para cada lado em que o declive é medido, e o declive (u por u) da corrente cheia. */
const JANELA_FORCA = 3;
const DECLIVE_CHEIO = 0.3;

/** MA3: a beira mais perto até `alcance` (u): o rio, o lago do alto e o lago do pé. */
export function beiraDoAltoEm(x: number, z: number, alcance: number, semente: number, base: BaseRelevo): BeiraDoAlto {
  const out: BeiraDoAlto = { dist: alcance, forca: 0, parada: 0 };
  for (const b of baciasNaArea(x - alcance, z - alcance, x + alcance, z + alcance, semente, base)) {
    if (hipot(x - b.lagoX, z - b.lagoZ) < b.raioLago * (RELEVO_LAGO + 0.5) + alcance) {
      const d = -contornoDoLago(b, x, z, semente);
      if (d < out.dist) { out.dist = d; out.forca = 0; out.parada = 1; }
    }
    for (const rr of b.rios) {
      if (!naCaixa(rr.caixa, x - alcance, z - alcance, x + alcance, z + alcance)) continue;
      const p = pontoNoRio(rr, x, z, alcance + LARGURA_FORA);
      if (p.distancia >= alcance + LARGURA_FORA) continue;
      const d = p.distancia - AGUA_NO_RAIO * raioRio(rr, p.s);
      if (d >= out.dist) continue;
      const n = rr.niveis.length - 1, s0 = Math.max(0, p.s - JANELA_FORCA / n), s1 = Math.min(1, p.s + JANELA_FORCA / n);
      out.dist = d;
      out.parada = rr.lago ? interpolaNoRio(rr.lago, p.s) : 0;
      out.forca = clamp01((interpolaNoRio(rr.niveis, s0) - interpolaNoRio(rr.niveis, s1)) / Math.max(1e-6, (s1 - s0) * rr.comprimento) / DECLIVE_CHEIO);
    }
  }
  return out;
}

/** Dados de habitat da hidrografia num ponto (G1; consumo na G2 e na flora). */
export function hidroEm(x: number, z: number, semente: number = SEMENTE_MUNDO, base: BaseRelevo): HidroCelula {
  let dist = ALCANCE_HIDRO;
  let distRio = ALCANCE_HIDRO;
  let tipo: TipoAgua | null = null;
  let banhado = 0;
  let original = Number.NaN;
  const a = ALCANCE_HIDRO;
  for (const b of baciasNaArea(x - a, z - a, x + a, z + a, semente, base)) {
    const r = hipot(x - b.lagoX, z - b.lagoZ);
    // N4: da beira pelo relevo (mais o recuo de 7% que o círculo do raio tinha).
    const contorno = r > b.raioLago * (RELEVO_LAGO + 0.5) + a ? undefined : contornoDoLago(b, x, z, semente);
    const dLago = contorno === undefined ? r - b.raioLago : Math.max(0, -contorno - (1 - MARGEM_LAGO) * b.raioLago);
    if (dLago < dist) {
      dist = dLago;
      tipo = b.pantano ? 'pantano' : 'lago';
    }
    if (r < b.raioLago * RELEVO_LAGO + BANHADO_LAGO + 1 || (b.pantano && r < BANHADO_PANTANO)) {
      if (Number.isNaN(original)) original = base(x, z, semente);
      banhado = Math.max(banhado, banhadoDoLago(b, x, z, original, semente, contorno));
    }
    for (const rr of b.rios) {
      if (!naCaixa(rr.caixa, x - a, z - a, x + a, z + a)) continue;
      // Só interessa o que fica mais perto que o rio mais próximo até aqui
      // (≥ a água mais próxima): poda os blocos longe, mesmo resultado.
      const p = pontoNoRio(rr, x, z, distRio);
      distRio = Math.min(distRio, p.distancia);
      if (p.distancia < dist) {
        dist = p.distancia;
        tipo = p.s < 0.12 ? 'nascente' : p.s < 0.5 ? 'riacho' : 'rio';
      }
    }
  }
  banhado = Math.max(banhado, brejoDePassagem(x, z, semente, base, original));
  if (banhado > 0.05 && (tipo === null || tipo === 'pantano' || dist > 2)) tipo = 'pantano';
  const perto = dist >= ALCANCE_HIDRO ? 0 : Math.exp(-dist / 8);
  return { distAgua: dist, distRio, tipoAgua: tipo, umidadeHidro: Math.max(perto, banhado), banhado };
}
