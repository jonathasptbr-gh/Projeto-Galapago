/**
 * Vegetação e POIs puros por janela (F3).
 *
 * Nada aqui usa three, DOM ou `Math.random`: a posição de cada árvore, tufo e
 * POI é hash da CÉLULA DE MUNDO, então a mesma célula dá o mesmo resultado em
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
  elevacao,
  nivelDeJogo,
  rotuloBioma,
  umidade,
} from './campo';
import { inicioDoMundo } from './inicio';
import type { MapaGerado } from './janela';
import { hash2 } from './ruido';
import { inclinacaoJogoEm } from './altura_jogo';
import { aguaComBordaEm, aguaFixaEm } from './relevo';
import { pesosHabitat } from './habitat';
import { porteDaArvore } from './porte';
import { BASE_DA_F1, escolherArvoreF1, type EspecieF1 } from './flora_f1';

export type Especie = 'mata' | 'figueira' | 'emergente' | 'arvoreta' | 'salgueiro';
export type TipoPoi = 'inicio' | 'clareira' | 'ninho';

export interface ArvoreMapa {
  x: number;
  z: number;
  nivel: number;
  especie: Especie;
  /** Espécie F1 (perfil `f1`); `especie` guarda a espécie-base como fallback seguro. */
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

export interface TufoMapa {
  x: number;
  z: number;
  nivel: number;
  altura: number;
  raio: number;
  giro: number;
}

export interface PoiMapa {
  x: number;
  z: number;
  tipo: TipoPoi;
  raio: number;
}

export interface VegetacaoMapa {
  arvores: ArvoreMapa[];
  tufos: TufoMapa[];
  pois: PoiMapa[];
}

/** Margem local varrida além da janela (copas que invadem a borda). */
const MARGEM = 2;
const TAU = Math.PI * 2;

const LINHA_ARVORE = 5.5;
const DECLIVE_ARVORE = 0.75;
/**
 * Encosta máxima (graus) no PONTO da árvore, no relevo contínuo do jogo (T4):
 * acima disto o tronco ficaria pendurado no morro. O `DECLIVE_ARVORE` (por
 * nível de célula) continua valendo junto.
 */
export const ENCOSTA_MAX_ARVORE = 30;
const DECLIVE_TUFO = 0.6;

const POI_GRADE = 128;
const POI_MARGEM = 8;
const POI_PROBABILIDADE = 0.35;
const POI_DISTANCIA_INICIO = 8;
const POI_RAIO_MIN = 2.5;
const POI_RAIO_FAIXA = 1.5;
const POI_INICIO_RAIO = 3.5;

const JITTER_MIN = 0.15;
const JITTER_FAIXA = 0.7;

// Sais fixos; cada atributo tem o seu para não correlacionar posição, espécie e
// escala. A semente entra nas coordenadas de mundo, não nos sais.
const SAL_ARVORE = 11003;
const SAL_ESPECIE = 12007;
const SAL_ALTURA = 13001;
const SAL_RAIO = 14009;
const SAL_GIRO = 15013;
const SAL_TOM = 16001;
const SAL_ARVORE_X = 17011;
const SAL_ARVORE_Z = 18013;
const SAL_TUFO_QTD = 19001;
const SAL_TUFO_ALTURA = 20011;
const SAL_TUFO_RAIO = 21001;
const SAL_TUFO_GIRO = 22003;
const SAL_TUFO_X = 23003;
const SAL_TUFO_Z = 24007;
const SAL_POI = 25013;
const SAL_POI_TIPO = 26003;
const SAL_POI_X = 27011;
const SAL_POI_Z = 28001;
const SAL_POI_RAIO = 29009;

/**
 * Probabilidade de árvore por célula do bioma dominante. G2 (2026-12-04): a
 * margem é mata ciliar rala (entre o campo e a floresta; calibrada para a
 * janela inicial da semente 42 manter as árvores e o orçamento de triângulos
 * de antes) e o pântano quase não tem árvore (banhado aberto). As espécies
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
    ['figueira', 0.25],
    ['emergente', 0.18],
    ['arvoreta', 0.07],
  ],
  planicie: [
    ['arvoreta', 0.45],
    ['figueira', 0.3],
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

function suave(a: number, b: number, v: number): number {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

/**
 * Probabilidade da árvore da mata ciliar num ponto a `longe` u da linha
 * d'água (0 fora da faixa): plena no meio, caindo nas duas pontas.
 */
export function chanceCiliar(longe: number, bioma: string): number {
  if (!(longe >= CILIAR_DE) || longe > CILIAR_ATE) return 0;
  const faixa = suave(CILIAR_DE, CILIAR_DE + 0.6, longe) * (1 - suave(CILIAR_ATE - 0.9, CILIAR_ATE, longe));
  return CILIAR_DENSIDADE * (CILIAR_BIOMA[bioma] ?? 0) * faixa;
}

const BIOMAS_TUFO: Readonly<Record<string, true>> = {
  planicie: true,
  floresta: true,
  margem: true,
  pantano: true,
};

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

function chaveCelula(x: number, z: number): number {
  return (x + 32768) * 65536 + (z + 32768);
}

function jitter(x: number, z: number, salt: number): number {
  return JITTER_MIN + hash2(x, z, salt) * JITTER_FAIXA;
}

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
  const chave = chaveCelula(x, z);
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
    if (h <= 0 || aguaFixaEm(x + 0.5, z + 0.5, semente)) {
      celula = { nivel: 0, bioma: 'oceano' };
    } else {
      const u = umidade(x, z, h, semente);
      const pesos = pesosHabitat(x, z, h, u, undefined, undefined, undefined, semente);
      celula = { nivel: nivelDeJogo(h), bioma: rotuloBioma(pesos, h) };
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

/** Dentro da janela + margem (coordenada local). */
function dentroDaMargem(mapa: MapaGerado, x: number, z: number): boolean {
  const lx = x - mapa.origem[0];
  const lz = z - mapa.origem[1];
  return lx >= -MARGEM && lx < LARGURA_JANELA + MARGEM && lz >= -MARGEM && lz < ALTURA_JANELA + MARGEM;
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

interface PoisGerados {
  /** Todos os POIs que podem afetar a janela (a remoção usa esta lista). */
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
): PoisGerados {
  const origemX = mapa.origem[0];
  const origemZ = mapa.origem[1];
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
  if (dentroDaMargem(mapa, inicio.x, inicio.z)) saida.push(inicio);

  const minGx = Math.floor((origemX - MARGEM - POI_MARGEM) / POI_GRADE);
  const maxGx = Math.floor((origemX + LARGURA_JANELA + MARGEM + POI_MARGEM) / POI_GRADE);
  const minGz = Math.floor((origemZ - MARGEM - POI_MARGEM) / POI_GRADE);
  const maxGz = Math.floor((origemZ + ALTURA_JANELA + MARGEM + POI_MARGEM) / POI_GRADE);

  for (let gz = minGz; gz <= maxGz; gz++) {
    for (let gx = minGx; gx <= maxGx; gx++) {
      if (hash2(gx, gz, SAL_POI) >= POI_PROBABILIDADE) continue;

      const x = gx * POI_GRADE + jitter(gx, gz, SAL_POI_X);
      const z = gz * POI_GRADE + jitter(gx, gz, SAL_POI_Z);
      const raio = POI_RAIO_MIN + hash2(gx, gz, SAL_POI_RAIO) * POI_RAIO_FAIXA;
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
      const tocaX = x + raio > origemX && x - raio < origemX + LARGURA_JANELA;
      const tocaZ = z + raio > origemZ && z - raio < origemZ + ALTURA_JANELA;
      if (tocaX && tocaZ) saida.push(poi);
    }
  }

  return { remocao, saida };
}

export interface OpcoesVegetacao {
  /**
   * Multiplica SÓ a probabilidade de árvore por célula (padrão 1). Os tufos e
   * os POIs não mudam. O jogo usa 0,28 porque cada árvore em chunks vira uma
   * malha detalhada de ~4 mil triângulos, não um cilindro; os testes e a
   * prévia continuam no padrão.
   */
  densidade?: number;
  /**
   * Não gera a lista `tufos` (2026-12-03). O JOGO não a desenha — a grama é o
   * sistema instanciado de `grama_lote` — e a lista (~14 mil objetos por
   * janela) custava 6–17 ms de desserialização na thread principal a cada
   * resposta do Worker (medido no aparelho). Prévia e testes continuam com ela.
   */
  semTufos?: boolean;
  /**
   * `f1`: espécies da F1 (o jogo usa; oficial desde 2026-12-04). Ausente: a
   * flora anterior, byte a byte (testes). Só muda a
   * espécie; posição, colisão e contagem das árvores são as mesmas.
   */
  perfilFlora?: 'f1';
}

function comPorte(p: { faixa: number; porte: number; largura: number }): Pick<ArvoreMapa, 'porte' | 'largura' | 'faixaPorte'> {
  return { porte: p.porte, largura: p.largura, faixaPorte: p.faixa };
}

/**
 * Gera árvores, tufos e POIs da janela. Puro e determinístico: só lê o mapa, a
 * semente e o campo; a ordem das listas é estável (varredura z, x e, nos POIs,
 * o selo primeiro e a grade em gz, gx).
 */
export function gerarVegetacao(
  mapa: MapaGerado,
  semente: number = mapa.semente,
  opcoes: OpcoesVegetacao = {},
): VegetacaoMapa {
  const origemX = mapa.origem[0];
  const origemZ = mapa.origem[1];
  const densidadePedida = opcoes.densidade ?? 1;
  const fatorArvore = Number.isFinite(densidadePedida) && densidadePedida >= 0 ? densidadePedida : 1;
  const arvores: ArvoreMapa[] = [];
  const tufos: TufoMapa[] = [];
  const memo: MemoCelulas = new Map();

  for (let lz = -MARGEM; lz < ALTURA_JANELA + MARGEM; lz++) {
    for (let lx = -MARGEM; lx < LARGURA_JANELA + MARGEM; lx++) {
      const wx = origemX + lx;
      const wz = origemZ + lz;
      const celula = celulaDeMundo(mapa, wx, wz, semente, memo);
      if (celula.nivel <= 0) continue;

      const declive = decliveLocal(mapa, wx, wz, semente, memo);

      // Árvore: no máximo uma por célula. O filtro só baixa a probabilidade;
      // como o hash é o mesmo, a mata reduzida é um SUBCONJUNTO da padrão (a
      // mesma célula que perdeu a árvore não ganha outra).
      let temArvore = false;
      const probabilidade = (DENSIDADE_ARVORE[celula.bioma] ?? 0) * fatorArvore;
      const acimaDaLinha =
        celula.bioma === 'montanha' && celula.nivel >= LINHA_ARVORE;
      if (
        probabilidade > 0 &&
        !acimaDaLinha &&
        declive <= DECLIVE_ARVORE &&
        hash2(wx, wz, SAL_ARVORE) < probabilidade
      ) {
        const especie = escolherEspecie(celula.bioma, hash2(wx, wz, SAL_ESPECIE));
        const ax = wx + jitter(wx, wz, SAL_ARVORE_X);
        const az = wz + jitter(wx, wz, SAL_ARVORE_Z);
        if (especie && inclinacaoJogoEm(ax, az, semente) <= ENCOSTA_MAX_ARVORE) {
          temArvore = true;
          const especieF1 = opcoes.perfilFlora === 'f1' ? escolherArvoreF1(celula.bioma, wx, wz) : null;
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
            ...comPorte(porteDaArvore(celula.bioma, especieF1 ?? especie, wx, wz, ax, az, semente)),
          });
        }
      }

      // R6b: a mata ciliar — a segunda chance de árvore na faixa junto da água.
      // Só onde a árvore do bioma não sairia nem com a densidade cheia: a mata
      // reduzida do jogo continua um subconjunto da padrão.
      const principalCheia = temArvore || (
        hash2(wx, wz, SAL_ARVORE) < (DENSIDADE_ARVORE[celula.bioma] ?? 0) && !acimaDaLinha && declive <= DECLIVE_ARVORE &&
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
            // Também no perfil F1 ficam o salgueiro e a arvoreta (as antigas seguem no
            // sorteio dele): espécie F1 sorteada abria até 12 malhas novas por chunk.
            arvores.push({
              x: ax,
              z: az,
              nivel: celula.nivel,
              especie,
              altura: 0.8 + hash2(wx, wz, SAL_CILIAR + 4) * 0.7,
              raio: 0.55 + hash2(wx, wz, SAL_CILIAR + 5) * 0.4,
              giro: hash2(wx, wz, SAL_CILIAR + 6) * TAU,
              tom: 0.85 + hash2(wx, wz, SAL_CILIAR + 7) * 0.3,
              ...comPorte(porteDaArvore(celula.bioma, especie, wx, wz, ax, az, semente)),
            });
          }
        }
      }

      // Tufos: 1..3 por célula, independentes da árvore da mesma célula.
      if (opcoes.semTufos) continue;
      if (declive > DECLIVE_TUFO || !BIOMAS_TUFO[celula.bioma]) continue;
      const quantidade = 1 + Math.floor(hash2(wx, wz, SAL_TUFO_QTD) * 3);
      for (let i = 0; i < quantidade; i++) {
        tufos.push({
          x: wx + jitter(wx, wz, SAL_TUFO_X + i * 37),
          z: wz + jitter(wx, wz, SAL_TUFO_Z + i * 37),
          nivel: celula.nivel,
          altura: 0.12 + hash2(wx, wz, SAL_TUFO_ALTURA + i * 41) * 0.2,
          raio: 0.05 + hash2(wx, wz, SAL_TUFO_RAIO + i * 43) * 0.05,
          giro: hash2(wx, wz, SAL_TUFO_GIRO + i * 47) * TAU,
        });
      }
    }
  }

  const pois = gerarPois(mapa, semente, memo);
  return {
    arvores: removerDentroDePoi(arvores, pois.remocao),
    tufos: removerDentroDePoi(tufos, pois.remocao),
    pois: pois.saida,
  };
}
