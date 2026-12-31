/**
 * Vegetação e POIs puros por janela (F3).
 *
 * Nada aqui usa three, DOM ou `Math.random`: a posição de cada árvore e POI
 * é hash da CÉLULA DE MUNDO, então a mesma célula dá o mesmo resultado em
 * qualquer janela que a contenha. A janela só decide o intervalo varrido (com
 * margem de 2 células para copas que invadem a borda); dentro dela os arrays de
 * `MapaGerado` são a fonte, fora dela o campo puro é a fonte.
 *
 * POIs: o `inicio` é o selo mundial de `inicioDoMundo` (fixo no mundo, não a
 * varredura local da janela) e entra na lista de remoção sempre, para a
 * clareira do spawn não depender de onde a janela está; a saída só o mostra
 * quando ele cai na janela+margem. Os POIs de grade (128 células) são gerados
 * para todas as células de grade que tocam a janela expandida em `POI_MARGEM`,
 * e só depois filtrados; assim uma árvore perto de um POI tem o mesmo destino
 * nas duas janelas sobrepostas.
 */

import {
  ALTURA_JANELA,
  LARGURA_JANELA,
  altitudeDoClima,
  elevacao,
  florestaLonga,
  nivelDeJogo,
  rotuloBioma,
  umidade,
} from './campo';
import { deUmaVez, type AosPoucos } from '../aos_poucos';
import { TAU, chaveInteira } from '../vec';
import { POI_GRADE, POI_INICIO_RAIO, clareiraDaGrade, jitter } from './clareiras';
import { pinheirosNaArea } from './bancadas_serra';
import { inicioDoMundo } from './inicio';
import type { MapaGerado } from './janela';
import { hash2, smoothstep } from './ruido';
import { arvoresDoRecanto, recantoDe, recantoLimpa } from './recanto';
import { inclinacaoJogoEm } from './altura_jogo';
import { aguaComBordaEm, aguaFixaEm, alturaProcedural, rampaDoRelevo } from './relevo';
import { pesosHabitat } from './habitat';
import { LINHA_ARVORE_MONTANHA, MONTANHA, pesoDaMontanha, somaDaMontanha } from './montanha';
import { biomaDaArvore, chanceDeArvore, porteNoAlto } from './flora_montanha';
import { FORA_DA_MATA, MAIOR_A_VELHA, MAIS_ARVORE, MATA_ZONAS, VELHA, arvoreDaZona, arvoresNaZona, biomaDaMata, velhasNaArea, zonaEm } from './mata_zonas';
import { porteDaArvore } from './porte';
import { BASE_DA_F1, escolherArvoreF1, type EspecieF1 } from './flora_f1';

export type Especie = 'mata' | 'tilia' | 'betula' | 'arvoreta' | 'salgueiro';
export type TipoPoi = 'inicio' | 'clareira' | 'ninho';

export interface ArvoreMapa {
  x: number;
  z: number;
  nivel: number;
  especie: Especie;
  /** Espécie F1; `especie` guarda a espécie-base como fallback seguro. */
  especieF1?: EspecieF1;
  altura: number;
  raio: number;
  giro: number;
  tom: number;
  /**
   * T1: faixa de porte (`sim/mapa/porte`): multiplicador da altura e da
   * largura da árvore desenhada. Ausente = 1 (árvore montada à mão em teste).
   */
  porte?: number;
  largura?: number;
  faixaPorte?: number;
}

export interface PoiMapa {
  x: number;
  z: number;
  tipo: TipoPoi;
  raio: number;
}

export interface VegetacaoMapa {
  arvores: ArvoreMapa[];
  pois: PoiMapa[];
  /** No recorte de um chunk, as árvores dos vizinhos rente à beira dele: a pedra daqui não pode cobrir o tronco de lá. */
  arvoresNaBeira?: ArvoreMapa[];
}

/** Margem local varrida além da janela (copas que invadem a borda). */
const MARGEM = 2;

const LINHA_ARVORE = 5.5;
const DECLIVE_ARVORE = 0.75;
/**
 * Encosta máxima (graus) no PONTO da árvore, no relevo contínuo do jogo (T4):
 * acima disto o tronco ficaria pendurado no morro. O `DECLIVE_ARVORE` (por
 * nível de célula) continua valendo junto.
 */
export const ENCOSTA_MAX_ARVORE = 30;

const POI_MARGEM = 8;
const POI_DISTANCIA_INICIO = 8;

// Sais fixos; cada atributo tem o seu para não correlacionar posição, espécie e
// escala. A semente entra nas coordenadas de mundo, não nos sais.
const SAL_ARVORE = 11003;
const SAL_QUADRO = 11027;
const SAL_ESPECIE = 12007;
const SAL_ALTURA = 13001;
const SAL_RAIO = 14009;
const SAL_GIRO = 15013;
const SAL_TOM = 16001;
const SAL_ARVORE_X = 17011;
const SAL_ARVORE_Z = 18013;
const SAL_POI_TIPO = 26003;

/**
 * Probabilidade de árvore por célula do bioma dominante. G2 (2026-12-04): a
 * margem é mata ciliar rala (entre o campo e a floresta; calibrada para a
 * janela inicial da semente 42 manter as árvores e o orçamento de triângulos
 * de antes) e o pântano quase não tem árvore (banhado aberto; na floresta longa, só o de água turva: `biomaDaMata`). As espécies
 * novas e a pereira são da F1.
 */
const DENSIDADE_ARVORE: Readonly<Record<string, number>> = {
  floresta: 0.22,
  planicie: 0.035,
  margem: 0.1,
  pantano: 0.015,
  montanha: 0.012,
};

/** Espécies por bioma, em ordem de sorteio acumulado. */
const ESPECIES_POR_BIOMA: Readonly<Record<string, ReadonlyArray<readonly [Especie, number]>>> = {
  margem: [
    ['arvoreta', 0.55],
    ['mata', 0.45],
  ],
  pantano: [['arvoreta', 1]],
  floresta: [
    ['mata', 0.5],
    ['tilia', 0.25],
    ['betula', 0.18],
    ['arvoreta', 0.07],
  ],
  planicie: [
    ['arvoreta', 0.45],
    ['tilia', 0.3],
    ['mata', 0.25],
  ],
  montanha: [
    ['arvoreta', 0.7],
    ['mata', 0.3],
  ],
};

/**
 * R6b (mata ciliar, 2026-12-13): a mata cresce junto da água (a irrigação; a
 * mesma razão da grama alta rente à água da CB2). Além da árvore do bioma, a
 * célula com terra numa FAIXA ESTREITA ao longo de rios e lagos (de
 * `CILIAR_DE` a `CILIAR_ATE` u da linha d'água, medido na posição da árvore)
 * ganha uma segunda chance de árvore, `CILIAR_DENSIDADE` (× o fator do
 * bioma), num sorteio próprio: as árvores de antes não mudam. Espécie leve
 * (a arvoreta, ~440 triângulos com a copa de cartões; `ESPECIE_CILIAR`).
 * A árvore dela inclina para a
 * água como as outras (R6, `beira_mata`).
 */
export const CILIAR_DE = 1.1;
export const CILIAR_ATE = 3.8;
export const CILIAR_DENSIDADE = 0.5;
/** Fator da faixa por bioma: o banhado é aberto, a serra quase não tem árvore. */
const CILIAR_BIOMA: Readonly<Record<string, number>> = {
  margem: 1,
  floresta: 1,
  planicie: 0.85,
  pantano: 0.25,
  montanha: 0.35,
};
/**
 * Só arvoreta: é a espécie que a margem já tem em quase todo chunk junto da
 * água, e espécie (ou variante) nova no chunk é grupo de instância novo —
 * draw call, e outro na sombra. Com um quarto de mata a captura do campo
 * ganhava ~40 draw calls; misturar a mata só na floresta ainda abria +18
 * grupos na janela da mata (as duas variantes dela). O volume vem da
 * densidade e da altura sorteada.
 */
const ESPECIE_CILIAR: Especie = 'arvoreta';
/**
 * T2 (2026-12-14): na frente da faixa, até `SALGUEIRO_ATE` u da água, a
 * árvore ciliar é o salgueiro (no lugar da palmeira, que saiu do ecossistema
 * temperado): é a que se curva sobre a água (L5) e deixa a cortina pender
 * para ela. Atrás dele segue a arvoreta. Mesmo sorteio, mesma densidade.
 */
export const SALGUEIRO_ATE = 2.3;
const ESPECIE_BEIRA: Especie = 'salgueiro';
const SAL_CILIAR = 30011;

/**
 * Probabilidade da árvore da mata ciliar num ponto a `longe` u da linha
 * d'água (0 fora da faixa): plena no meio, caindo nas duas pontas.
 */
export function chanceCiliar(longe: number, bioma: string): number {
  if (!(longe >= CILIAR_DE) || longe > CILIAR_ATE) return 0;
  const faixa = smoothstep(CILIAR_DE, CILIAR_DE + 0.6, longe) * (1 - smoothstep(CILIAR_ATE - 0.9, CILIAR_ATE, longe));
  return CILIAR_DENSIDADE * (CILIAR_BIOMA[bioma] ?? 0) * faixa;
}

const VIZINHOS: ReadonlyArray<readonly [number, number]> = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
];

interface CelulaMundo {
  nivel: number;
  bioma: string;
}

/**
 * Memória local de uma chamada (nunca global): a varredura consulta cada célula
 * de margem como ela mesma e como vizinha, e o campo puro é caro. O resultado é
 * o mesmo; o cache só evita repetir `elevacao`/`umidade`/`pesosBioma`.
 */
type MemoCelulas = Map<number, CelulaMundo>;

/**
 * Nível e bioma dominante de uma célula de MUNDO.
 *
 * Dentro da janela usa os arrays já quantizados (mesmo valor do campo: o chunk
 * amostra a mesma função); fora dela, o campo puro. Os dois caminhos são
 * idênticos por construção, então a célula não muda ao atravessar a borda.
 */
function celulaDeMundo(
  mapa: MapaGerado,
  x: number,
  z: number,
  semente: number,
  memo: MemoCelulas,
): CelulaMundo {
  const chave = chaveInteira(x, z);
  const guardada = memo.get(chave);
  if (guardada) return guardada;

  let celula: CelulaMundo;
  const lx = x - mapa.origem[0];
  const lz = z - mapa.origem[1];
  const alturas = mapa.alturas;
  if (alturas && lx >= 0 && lx < mapa.largura && lz >= 0 && lz < mapa.altura) {
    celula = { nivel: alturas[lz][lx], bioma: mapa.biomas[lz][lx] };
  } else {
    const h = elevacao(x, z, semente);
    if (aguaFixaEm(x + 0.5, z + 0.5, semente)) {
      celula = { nivel: 0, bioma: 'oceano' };
    } else {
      const u = umidade(x, z, h, semente);
      const pesos = pesosHabitat(x, z, h, u, undefined, undefined, semente);
      celula = { nivel: nivelDeJogo(h), bioma: rotuloBioma(pesos) };
    }
  }
  memo.set(chave, celula);
  return celula;
}

/** Maior diferença de nível para os 4 vizinhos (declive local, em níveis). */
function decliveLocal(
  mapa: MapaGerado,
  x: number,
  z: number,
  semente: number,
  memo: MemoCelulas,
): number {
  const nivel = celulaDeMundo(mapa, x, z, semente, memo).nivel;
  let maior = 0;
  for (const [dx, dz] of VIZINHOS) {
    const vizinho = celulaDeMundo(mapa, x + dx, z + dz, semente, memo).nivel;
    maior = Math.max(maior, Math.abs(nivel - vizinho));
  }
  return maior;
}

function escolherEspecie(bioma: string, sorte: number): Especie | null {
  const tabela = ESPECIES_POR_BIOMA[bioma];
  if (!tabela) return null;
  return escolherNaTabela(tabela, sorte);
}

function escolherNaTabela(tabela: ReadonlyArray<readonly [Especie, number]>, sorte: number): Especie {
  let acumulado = 0;
  for (const [especie, probabilidade] of tabela) {
    acumulado += probabilidade;
    if (sorte < acumulado) return especie;
  }
  return tabela[tabela.length - 1][0];
}

function removerDentroDePoi<T extends { x: number; z: number }>(itens: T[], pois: PoiMapa[]): T[] {
  return itens.filter((item) =>
    pois.every((poi) => {
      const dx = item.x - poi.x;
      const dz = item.z - poi.z;
      return dx * dx + dz * dz >= poi.raio * poi.raio;
    }),
  );
}

/** O retângulo de mundo que `gerarPois` serve. */
interface AreaDeMundo { x0: number; z0: number; largura: number; altura: number }

interface PoisGerados {
  /** Os POIs que alcançam a área com a margem dela, e o selo de início (a remoção usa esta lista). */
  remocao: PoiMapa[];
  /** Só os que desenham/afetam a janela (saída de `gerarVegetacao`). */
  saida: PoiMapa[];
}

/**
 * Selo de início + POIs de grade. O selo é fixo no mundo e entra na remoção
 * mesmo quando está fora da janela: a clareira do spawn não pode depender de
 * onde a janela está. Os POIs de grade são gerados para a janela expandida por
 * `POI_MARGEM` (cobre o raio máximo + jitter) e só depois filtrados.
 */
function gerarPois(
  mapa: MapaGerado,
  semente: number,
  memo: MemoCelulas,
  { x0, z0, largura, altura }: AreaDeMundo,
): PoisGerados {
  const remocao: PoiMapa[] = [];
  const saida: PoiMapa[] = [];

  const [seloX, seloZ] = inicioDoMundo(semente);
  const inicio: PoiMapa = {
    x: seloX + 0.5,
    z: seloZ + 0.5,
    tipo: 'inicio',
    raio: POI_INICIO_RAIO,
  };
  remocao.push(inicio);
  if (inicio.x >= x0 - MARGEM && inicio.x < x0 + largura + MARGEM && inicio.z >= z0 - MARGEM && inicio.z < z0 + altura + MARGEM) saida.push(inicio);

  const minGx = Math.floor((x0 - MARGEM - POI_MARGEM) / POI_GRADE);
  const maxGx = Math.floor((x0 + largura + MARGEM + POI_MARGEM) / POI_GRADE);
  const minGz = Math.floor((z0 - MARGEM - POI_MARGEM) / POI_GRADE);
  const maxGz = Math.floor((z0 + altura + MARGEM + POI_MARGEM) / POI_GRADE);

  for (let gz = minGz; gz <= maxGz; gz++) {
    for (let gx = minGx; gx <= maxGx; gx++) {
      const circulo = clareiraDaGrade(gx, gz);
      if (!circulo) continue;
      const { x, z, raio } = circulo;
      // B115: a que não alcança a área não tira nem desenha nada. Ler o chão dela pode descrever, a frio, uma bacia que só ela pede (1 s).
      const longe = MARGEM + 1 + raio;
      if (x <= x0 - longe || x >= x0 + largura + longe || z <= z0 - longe || z >= z0 + altura + longe) continue;
      const celula = celulaDeMundo(mapa, Math.floor(x), Math.floor(z), semente, memo);
      if (celula.nivel < 1 || celula.nivel > 4.5) continue;

      const dxInicio = x - inicio.x;
      const dzInicio = z - inicio.z;
      if (dxInicio * dxInicio + dzInicio * dzInicio <= POI_DISTANCIA_INICIO * POI_DISTANCIA_INICIO) {
        continue;
      }

      const tipo: TipoPoi = hash2(gx, gz, SAL_POI_TIPO) < 0.5 ? 'clareira' : 'ninho';
      const poi: PoiMapa = { x, z, tipo, raio };
      remocao.push(poi);

      // "afeta a janela": o círculo do POI toca o retângulo da janela.
      const tocaX = x + raio > x0 && x - raio < x0 + largura;
      const tocaZ = z + raio > z0 && z - raio < z0 + altura;
      if (tocaX && tocaZ) saida.push(poi);
    }
  }

  return { remocao, saida };
}

export interface OpcoesVegetacao {
  /**
   * Multiplica SÓ a probabilidade de árvore por célula (padrão 1). Os POIs
   * não mudam. O jogo usa 0,18 (`DENSIDADE_ARVORES_JOGO`) porque cada árvore em chunks vira uma
   * malha detalhada de ~4 mil triângulos, não um cilindro; os testes
   * continuam no padrão.
   */
  densidade?: number;
}

/** Lado (células) do quadro em que as árvores da floresta longa se repartem. */
const QUADRO = 8;

/**
 * O sorteio (0..1) da árvore da célula. Na floresta longa ele se reparte: num quadro de 8×8 as primeiras quatro
 * chances caem uma em cada quarto, então a copa fecha por igual, sem monte nem vazio. Só da célula, como o outro.
 */
function sorteioDaArvore(wx: number, wz: number, semente: number, longas: Map<number, boolean>): number {
  const solto = hash2(wx, wz, SAL_ARVORE), i = Math.floor(wx / QUADRO), k = Math.floor(wz / QUADRO), chave = chaveInteira(i, k);
  let longa = longas.get(chave);
  if (longa === undefined) longas.set(chave, longa = MATA_ZONAS.ligada && florestaLonga((i + 0.5) * QUADRO, (k + 0.5) * QUADRO, semente) > 0.5);
  if (!longa) return solto;
  const x = wx - i * QUADRO, z = wz - k * QUADRO, qx = x >> 2, qz = z >> 2, quarto = qx + 2 * qz;
  // Duas trocas de ordem sorteadas: a dos quartos no quadro e a das 16 células no quarto.
  const ordemQuarto = quarto ^ Math.floor(4 * hash2(i, k, SAL_QUADRO));
  const a = 2 * Math.floor(8 * hash2(2 * i + qx, 2 * k + qz, SAL_QUADRO + 1)) + 1, b = Math.floor(16 * hash2(2 * i + qx, 2 * k + qz, SAL_QUADRO + 2));
  const ordem = (a * ((x & 3) + 4 * (z & 3)) + b) & 15;
  return (4 * ordem + ordemQuarto + solto) / (QUADRO * QUADRO);
}

function comPorte(p: { faixa: number; porte: number; largura: number }, alto: number): Pick<ArvoreMapa, 'porte' | 'largura' | 'faixaPorte'> {
  return { porte: p.porte * alto, largura: p.largura * alto, faixaPorte: p.faixa };
}

/**
 * Gera árvores e POIs da janela. Puro e determinístico: só lê o mapa, a
 * semente e o campo; a ordem das listas é estável (varredura z, x e, nos POIs,
 * o selo primeiro e a grade em gz, gx). A espécie é a da F1 (oficial desde
 * 2026-12-04): o sorteio da F1 escolhe a espécie, `especie` guarda a base dela.
 */
export function gerarVegetacao(
  mapa: MapaGerado,
  semente: number = mapa.semente,
  opcoes: OpcoesVegetacao = {},
): VegetacaoMapa {
  const { arvores, pois } = deUmaVez(vegetacaoNaArea(mapa, semente, opcoes, {
    x0: mapa.origem[0], z0: mapa.origem[1], largura: LARGURA_JANELA, altura: ALTURA_JANELA,
  }, MARGEM));
  return { arvores, pois };
}

const ehDaF1 = (e: Especie | EspecieF1): e is EspecieF1 => e in BASE_DA_F1;

/** A maior chance de árvore por célula entre os biomas: acima dela o sorteio dispensa ler a célula. */
const DENSIDADE_MAXIMA = Math.max(...Object.values(DENSIDADE_ARVORE));

/**
 * As árvores de um retângulo de mundo com `folga` células em volta (R32: as que
 * cobrem um chunk de folhas), as mesmas de qualquer janela que as contenha; o
 * `mapa` só poupa a leitura do campo nas células que ele tem.
 * B115: em pedaços; parando ou não, o resultado é o mesmo.
 */
export function* arvoresNaAreaAosPoucos(mapa: MapaGerado, semente: number, densidade: number, area: AreaDeMundo, folga: number): AosPoucos<ArvoreMapa[]> {
  return (yield* vegetacaoNaArea(mapa, semente, { densidade }, area, folga)).arvores;
}

/** A trilha da montanha fica livre de árvore, na largura toda. */
const naTrilhaDaMontanha = (x: number, z: number, semente: number): boolean =>
  MONTANHA.ligada && somaDaMontanha(x, z, semente) > 0 && rampaDoRelevo(x, z, semente) > 0;

function* vegetacaoNaArea(mapa: MapaGerado, semente: number, opcoes: OpcoesVegetacao, area: AreaDeMundo, folga: number): AosPoucos<VegetacaoMapa> {
  const densidadePedida = opcoes.densidade ?? 1;
  const fatorArvore = Number.isFinite(densidadePedida) && densidadePedida >= 0 ? densidadePedida : 1;
  const arvores: ArvoreMapa[] = [];
  const memo: MemoCelulas = new Map(), longas = new Map<number, boolean>();
  const pinheiros = pinheirosNaArea(area.x0 - folga, area.z0 - folga, area.x0 + area.largura + folga, area.z0 + area.altura + folga, semente);
  // LC5: com a mata em zonas, a chance e a espécie são as do lugar, e a clareira pode ter a árvore velha.
  const velhas = velhasNaArea(area.x0 - folga, area.z0 - folga, area.x0 + area.largura + folga, area.z0 + area.altura + folga, semente);
  const chanceMaxima = DENSIDADE_MAXIMA * fatorArvore * (MATA_ZONAS.ligada ? MAIS_ARVORE : 1);

  for (let wz = area.z0 - folga; wz < area.z0 + area.altura + folga; wz++) {
    yield;
    for (let wx = area.x0 - folga; wx < area.x0 + area.largura + folga; wx++) {
      const pinheiro = pinheiros.size > 0 && fatorArvore > 0 && pinheiros.has(`${wx},${wz}`);
      const velha = velhas.size > 0 && fatorArvore > 0 && velhas.has(`${wx},${wz}`), solitario = pinheiro || velha;
      const sorteio = sorteioDaArvore(wx, wz, semente, longas);
      if (!solitario && sorteio >= chanceMaxima && hash2(wx, wz, SAL_CILIAR) >= CILIAR_DENSIDADE * fatorArvore) continue;
      const celula = celulaDeMundo(mapa, wx, wz, semente, memo);
      if (celula.nivel <= 0) continue;

      const declive = decliveLocal(mapa, wx, wz, semente, memo);

      // Árvore: no máximo uma por célula. O filtro só baixa a probabilidade;
      // como o hash é o mesmo, a mata reduzida é um SUBCONJUNTO da padrão (a
      // mesma célula que perdeu a árvore não ganha outra).
      let temArvore = false;
      // A margem, o pântano e o campo ficam com as árvores deles; na floresta longa, o chão molhado de água limpa é mata.
      const doBioma = biomaDaMata(celula.bioma, wx + 0.5, wz + 0.5, semente);
      const zona = doBioma === 'floresta' ? zonaEm(wx + 0.5, wz + 0.5, semente) : FORA_DA_MATA;
      const densidade = chanceDeArvore(DENSIDADE_ARVORE[doBioma] ?? 0, wx + 0.5, wz + 0.5, semente) * arvoresNaZona(zona);
      const probabilidade = densidade * fatorArvore;
      const acimaDaLinha =
        pesoDaMontanha(wx + 0.5, wz + 0.5, semente) >= 0.5
          // M0: na montanha o nível não conhece o maciço; a linha é pela altura do chão.
          ? alturaProcedural(wx + 0.5, wz + 0.5, semente) >= LINHA_ARVORE_MONTANHA
          : celula.bioma === 'montanha' && celula.nivel >= LINHA_ARVORE
            // Na floresta longa a serra começa mais alto, e a linha sobe junto.
            && nivelDeJogo(altitudeDoClima(wx, wz, elevacao(wx, wz, semente), semente)) >= LINHA_ARVORE;
      if (
        // O pinheiro solitário da serra vai até o topo dela.
        declive <= DECLIVE_ARVORE &&
        (solitario || (!acimaDaLinha && probabilidade > 0 && sorteio < probabilidade))
      ) {
        const daZona = velha ? VELHA : pinheiro ? null : arvoreDaZona(zona, wx, wz, semente);
        const especie = daZona && !ehDaF1(daZona.especie) ? daZona.especie : escolherEspecie(celula.bioma, hash2(wx, wz, SAL_ESPECIE));
        const ax = wx + jitter(wx, wz, SAL_ARVORE_X);
        const az = wz + jitter(wx, wz, SAL_ARVORE_Z);
        // No chão molhado, ela guarda da água o mesmo recuo da mata ciliar.
        const recuada = doBioma === celula.bioma || -aguaComBordaEm(ax, az, semente).borda >= CILIAR_DE;
        if (especie && recuada && inclinacaoJogoEm(ax, az, semente) <= ENCOSTA_MAX_ARVORE) {
          temArvore = true;
          // MA3: na encosta da montanha as árvores são as da serra (a conífera e a arvoreta).
          const especieF1 = pinheiro ? 'conifera' : daZona ? (ehDaF1(daZona.especie) ? daZona.especie : null) : escolherArvoreF1(biomaDaArvore(celula.bioma, ax, az, semente), wx, wz);
          arvores.push({
            x: ax,
            z: az,
            nivel: celula.nivel,
            especie: especieF1 ? BASE_DA_F1[especieF1] : especie,
            ...(especieF1 ? { especieF1 } : {}),
            altura: 0.8 + hash2(wx, wz, SAL_ALTURA) * 0.7,
            raio: 0.55 + hash2(wx, wz, SAL_RAIO) * 0.4,
            giro: hash2(wx, wz, SAL_GIRO) * TAU,
            tom: 0.85 + hash2(wx, wz, SAL_TOM) * 0.3,
            ...comPorte(porteDaArvore(celula.bioma, especieF1 ?? especie, wx, wz, ax, az, semente, daZona?.portes), porteNoAlto(ax, az, semente) * (velha ? MAIOR_A_VELHA : 1)),
          });
        }
      }

      // R6b: a mata ciliar — a segunda chance de árvore na faixa junto da água.
      // Só onde a árvore do bioma não sairia nem com a densidade cheia: a mata
      // reduzida do jogo continua um subconjunto da padrão.
      const principalCheia = temArvore || (
        sorteio < densidade && !acimaDaLinha && declive <= DECLIVE_ARVORE &&
        inclinacaoJogoEm(wx + jitter(wx, wz, SAL_ARVORE_X), wz + jitter(wx, wz, SAL_ARVORE_Z), semente) <= ENCOSTA_MAX_ARVORE);
      if (!principalCheia && !acimaDaLinha && declive <= DECLIVE_ARVORE && fatorArvore > 0 && CILIAR_BIOMA[celula.bioma]) {
        const sorte = hash2(wx, wz, SAL_CILIAR);
        // A chance máxima da faixa poda o sorteio antes da consulta da água.
        if (sorte < CILIAR_DENSIDADE * fatorArvore) {
          const ax = wx + jitter(wx, wz, SAL_CILIAR + 1);
          const az = wz + jitter(wx, wz, SAL_CILIAR + 2);
          const { agua, borda } = aguaComBordaEm(ax, az, semente);
          const p = agua ? 0 : chanceCiliar(-borda, celula.bioma) * fatorArvore;
          if (sorte < p && inclinacaoJogoEm(ax, az, semente) <= ENCOSTA_MAX_ARVORE) {
            const especie = -borda <= SALGUEIRO_ATE ? ESPECIE_BEIRA : ESPECIE_CILIAR;
            // Fica o salgueiro ou a arvoreta, sem sorteio da F1: espécie F1
            // sorteada abria até 12 malhas novas por chunk.
            arvores.push({
              x: ax,
              z: az,
              nivel: celula.nivel,
              especie,
              altura: 0.8 + hash2(wx, wz, SAL_CILIAR + 4) * 0.7,
              raio: 0.55 + hash2(wx, wz, SAL_CILIAR + 5) * 0.4,
              giro: hash2(wx, wz, SAL_CILIAR + 6) * TAU,
              tom: 0.85 + hash2(wx, wz, SAL_CILIAR + 7) * 0.3,
              ...comPorte(porteDaArvore(celula.bioma, especie, wx, wz, ax, az, semente), porteNoAlto(ax, az, semente)),
            });
          }
        }
      }
    }
  }

  yield;
  const pois = gerarPois(mapa, semente, memo, {
    x0: area.x0 - folga + MARGEM, z0: area.z0 - folga + MARGEM,
    largura: area.largura + 2 * (folga - MARGEM), altura: area.altura + 2 * (folga - MARGEM),
  });
  // E6h, ensaio: o recanto tira as árvores do miolo e do anel dele e planta as suas.
  const rec = recantoDe(semente);
  const doMundo = rec ? arvores.filter((a) => !recantoLimpa(a.x, a.z, semente, 0.6) && (rec.tipo === 'vale' || Math.hypot(a.x - rec.x, a.z - rec.z) > rec.raio + rec.anel)) : arvores;
  for (const a of rec ? arvoresDoRecanto(semente, (x, z, longe) => -aguaComBordaEm(x, z, semente).borda >= longe && inclinacaoJogoEm(x, z, semente) <= ENCOSTA_MAX_ARVORE) : []) {
    if (a.x < area.x0 - folga || a.x >= area.x0 + area.largura + folga || a.z < area.z0 - folga || a.z >= area.z0 + area.altura + folga) continue;
    if (rec!.tipo === 'vale' && a.faixa < 4 && arvores.some((o) => Math.hypot(o.x - a.x, o.z - a.z) < 2.4)) continue;
    const { nivel } = celulaDeMundo(mapa, Math.floor(a.x), Math.floor(a.z), semente, memo);
    doMundo.push({ x: a.x, z: a.z, nivel, especie: a.especie, ...(a.especieF1 ? { especieF1: a.especieF1 } : {}), altura: 1.1, raio: 0.7, giro: a.sorte * TAU, tom: 0.9 + 0.2 * a.sorte, porte: a.porte, largura: a.largura ?? a.porte ** 1.15, faixaPorte: a.faixa });
  }
  return {
    arvores: removerDentroDePoi(doMundo.filter((a) => !naTrilhaDaMontanha(a.x, a.z, semente)), pois.remocao),
    pois: pois.saida,
  };
}
