/**
 * O ESTÁTICO DA JANELA (M-L6, 2026-12-14) — a parte cara e pura da fase
 * `dados` do streaming, calculada no Worker junto com o resto do preparo.
 *
 * A thread principal montava a `Superficie` e a `Agua` da janela nova inteira
 * numa etapa só de quadro: o banhado (`hidroDoRelevo` a cada 2 células), o chão
 * médio de cada célula, o rio/lago fixo de cada célula d'água (`aguaFixaEm`)
 * e os bolsões. Com a memória da hidrografia fria na thread principal, a etapa
 * passava de 250 ms com a CPU 4× mais lenta. Aqui ficam os MESMOS números,
 * nas mesmas contas; a thread principal só os repassa às mesmas chamadas, na
 * mesma ordem (`aplicarAguaEstatica`), então a água e a superfície saem
 * idênticas.
 *
 * O chão depende dos selos de cratera/aterro: o estático guarda quantos selos
 * o campo tinha. Se a janela ganhou selo depois do pedido, a água é refeita na
 * thread principal (a regra da margem do chunk).
 */

import { Agua } from '../agua';
import { velocidadeCorrenteza } from '../agua_fluidez';
import { bolsoesDaJanela } from '../chuva_agua';
import { smoothstep } from '../rng';
import type { Vec2i } from '../vec';
import { Y_MAR_JOGO, alturaChao, alturaChaoGrampeada, alturaJogoEm, chaoMedioDaCelula } from './altura_jogo';
import { friezaDaArea } from './neve_montanha';
import { pedrasDaMontanha } from './pedras_montanha';
import type { VegetacaoMapa } from './vegetacao';
import { folhagemDaArvore } from '../folhas_especie';
import type { CampoEditavel } from './edicao_relevo';
import type { MapaGerado } from './janela';
import { bocasDaJanela, type BocasJanela } from './bocas_janela';
import { ladoDaCurva } from './margem_chunk';
import { larguraDaPraia } from './praia';
import { coberturaDaMontanha, coberturaVazia } from './cobertura_montanha';
import { chaveDoMundo, pesoDaMontanha } from './montanha';
import { fundosNaArea, type FundoPronto } from './fundo_lago';
import { BASE_DAS_FORMAS, LONGE_DO_RELEVO, alturaProcedural, aguaComBordaEm, aguaFixaEm, baciasDoRelevo, hidroDoRelevo, margemVivaDoRelevo, tetoAguaFixaEm } from './relevo';
import type { Bacia } from './hidrografia';
import { ravinasNaArea, type RavinaPronta } from './relevo_formas';
import { pedrasNaArea, type PedrasProntas } from './montanha_pedra';
import { COPA_NO_AR } from '../cobertura_copa';
import { serraDoFogo, verdorDaJanela } from '../fogo_janela';
import { ALTURA_NIVEL, TRONCO_BASE } from '../natureza';
import { Superficie, type CopaCenario, type SuperficieConfig, type SuperficieEstatica } from '../superficie';
import superficieJson from '../../../../dados/superficie.json';

/** Parâmetros de cada célula de rio/lago em `rioPar`. */
const RIO_PAR = 5;

export interface AguaEstatica {
  /** O chão de cada célula (`definirChao`), linha a linha. */
  chao: Float64Array;
  /** Índices das células fixas (`~`), em ordem. */
  rioIdx: Int32Array;
  /** Por célula fixa: profundidade, direção x e z, velocidade e `enche` (0/1). */
  rioPar: Float64Array;
  /** Capacidade dos bolsões (`bolsoesDaJanela`) depois do chão e dos rios. */
  bolsao: Float32Array;
  /** Quantos selos o campo tinha quando o chão foi medido. */
  selos: number;
}

export interface EstaticoJanela {
  agua: AguaEstatica;
  /** O banhado da superfície (`banhadoDaJanela`); ausente sem relevo. */
  banhado?: Float32Array;
  /** M-L8: copas das partículas (`copasDaJanela`), com a vegetação do preparo. */
  copas?: Float64Array;
  /** Quantos selos o mapa tinha (vale para as copas). */
  selos?: number;
  /** L4: exposição, lama e piso da `Superficie` (`superficieEstaticaDaJanela`). */
  superficie?: SuperficieEstatica;
  /** As bocas dos rios do rastro, por célula da janela (`bocas_janela`). */
  bocas?: BocasJanela;
  /**
   * B52: as bacias que a janela (com `MARGEM_BACIAS` em volta) pode pedir,
   * descritas no Worker; a thread principal as instala (`instalarBacias`)
   * em vez de traçar os rios no quadro. Vão por cópia (não transferidas):
   * o Worker fica com as dele.
   */
  bacias?: Bacia[];
  /** O fundo dos lagos da janela, que a cor das poças da beira lê (`fundosNaArea`). */
  fundos?: FundoPronto[];
  /** DS20: as ravinas que o chão da janela (com `MARGEM_RAVINAS` em volta) lê, também por cópia. */
  ravinas?: RavinaPronta[];
  /** B102: as pedras da montanha na janela e em `MARGEM_PEDRAS` em volta; ausente sem montanha ali. */
  pedras?: PedrasProntas;
  /** DS20: a urze e o capim da serra por célula, para o fogo (`serraDoFogo`); ausente sem serra. */
  serra?: Uint8Array;
  /** Quanto cada célula segura o incêndio (`verdorDaJanela`). */
  verdor?: Float32Array;
  /** Quanto cada meia unidade da janela é grama na montanha (`relvaDaJanela`); ausente sem montanha nela. */
  relva?: Uint8Array;
}

/** Os pontos da relva por unidade. */
const RELVA_POR_U = 2;
/** A relva da última janela: a seguinte, quase toda por cima dela, só faz a faixa nova. */
let relvaAnterior: { chave: number; janela: Pick<MapaGerado, 'origem' | 'largura' | 'altura'>; relva: Uint8Array } | null = null;
/** A grama da montanha (0..255) na janela: ler a rocha a frio, no quadro, custa dezenas de ms por mancha de flor. */
export function relvaDaJanela({ origem, largura, altura, semente }: Pick<MapaGerado, 'origem' | 'largura' | 'altura' | 'semente'>): Uint8Array | undefined {
  const n = largura * RELVA_POR_U, c = coberturaVazia(), chao = (x: number, z: number): number => alturaProcedural(x, z, semente);
  const chave = chaveDoMundo(semente), antes = relvaAnterior?.chave === chave ? relvaAnterior : null;
  let out: Uint8Array | undefined;
  for (let k = 0; k < altura * RELVA_POR_U; k++) for (let i = 0; i < n; i++) {
    const x = origem[0] + (i + 0.5) / RELVA_POR_U, z = origem[1] + (k + 0.5) / RELVA_POR_U;
    if (pesoDaMontanha(x, z, semente) <= 0) continue;
    out ??= new Uint8Array(n * altura * RELVA_POR_U).fill(255);
    out[k * n + i] = Math.round(255 * ((antes && relvaEm(antes.relva, antes.janela, x, z)) ?? coberturaDaMontanha(x, z, semente, chao, c).grama));
  }
  // A cópia fica: a outra vai transferida para a thread principal.
  if (out) relvaAnterior = { chave, janela: { origem: [origem[0], origem[1]], largura, altura }, relva: out.slice() };
  return out;
}

/** A grama (0..1) no ponto, da `relva` da janela; `null` fora dela. */
export function relvaEm(relva: Uint8Array, { origem, largura, altura }: Pick<MapaGerado, 'origem' | 'largura' | 'altura'>, x: number, z: number): number | null {
  const i = Math.floor((x - origem[0]) * RELVA_POR_U), k = Math.floor((z - origem[1]) * RELVA_POR_U), n = largura * RELVA_POR_U;
  return i < 0 || k < 0 || i >= n || k >= altura * RELVA_POR_U ? null : relva[k * n + i] / 255;
}

/** B52: folga em volta da janela para as bacias mandadas (o alcance da hidrografia, 32, com sobra). */
export const MARGEM_BACIAS = 64;
/** DS20: folga (u) das ravinas mandadas: até onde bicho, planta e árvore caída leem o chão além da janela. */
export const MARGEM_RAVINAS = 24;
/** B102: folga (u) das pedras mandadas: o anel dos bichos e das plantas além da janela mais o alcance de um bloco. */
export const MARGEM_PEDRAS = 32;

/** O cfg da `Superficie` da janela: `superficie.json` com a origem dela. */
export function cfgSuperficieDaJanela(mapa: MapaGerado): SuperficieConfig {
  return {
    ...(superficieJson as unknown as SuperficieConfig),
    origem: { x0: mapa.origem[0], z0: mapa.origem[1] },
  };
}

/** O raio da copa que abriga o chão da neve, sobre o raio da árvore. */
const COPA_NO_CHAO = 1.4;

/** Copas da exposição de neve e serapilheira da `Superficie` (mundo). */
export function copasDaSuperficie(vegetacao: VegetacaoMapa): CopaCenario[] {
  return vegetacao.arvores.map((a) => ({
    x: a.x,
    z: a.z,
    raio: a.raio * COPA_NO_CHAO * (a.largura ?? 1),
  }));
}

/** A escala a partir da qual a rocha segura neve atrás dela. */
const ROCHA_NA_NEVE = 0.45;

/** As mesmas copas a partir da lista das partículas (a que o fogo filtra). */
export function copasDoChao(copas: readonly CopaParticula[]): CopaCenario[] {
  return copas.map((c) => ({ x: c.x, z: c.z, raio: c.raio * (COPA_NO_CHAO / COPA_NO_AR) }));
}

/** Faixa (u) além da praia em que a lama volta: mais que um texel do chão (0,5 u). */
const PRAIA_SOME = 0.7;

/**
 * B94: a praia (0..1) no ponto — o banco de cascalho e a praia da curva de
 * dentro, até onde o chão os pinta (`largPraia` em `terreno_relevo_view`;
 * mudar uma pede mudar a outra). A lama do banhado não cobre a praia: ela é
 * pedra lavada, e a mancha a cortava numa borda quase reta.
 */
export function praiaNoPonto(x: number, z: number, semente: number): number {
  const dist = -aguaComBordaEm(x, z, semente).borda;
  if (!(dist < larguraDaPraia(1) + PRAIA_SOME)) return 0;
  const v = margemVivaDoRelevo(x, z, semente);
  const curva = smoothstep(0.1, 0.7, ladoDaCurva(v));
  const peso = smoothstep(0, 0.3, Math.max(curva, v.cascalho));
  if (!(peso > 0)) return 0;
  const largura = Math.max(0.4 + 1.5 * curva, larguraDaPraia(v.cascalho));
  return peso * (1 - smoothstep(largura, largura + PRAIA_SOME, dist));
}

/**
 * L4: os arrays estáticos da `Superficie` da
 * janela (a conta do construtor), com o banhado já medido.
 */
export function superficieEstaticaDaJanela(
  mapa: MapaGerado,
  vegetacao: VegetacaoMapa,
  banhado: Float32Array | undefined = banhadoDaJanela(mapa),
): SuperficieEstatica {
  return Superficie.estaticoDe(cfgSuperficieDaJanela(mapa), {
    largura: mapa.largura,
    altura: mapa.altura,
    celulas: mapa.celulas,
    copas: copasDaSuperficie(vegetacao),
    banhado,
    praia: (x, z) => praiaNoPonto(x, z, mapa.semente),
    frieza: friezaDaJanela(mapa),
  }, selosDoCampo(mapa));
}

/** Até onde (u) além da janela uma rocha ainda deita mancha de neve nela. */
const VOLTA_DAS_ROCHAS = 6;

/** A frieza da neve perene, por texel da `Superficie` da janela; `undefined` longe do alto da montanha. */
export function friezaDaJanela(mapa: MapaGerado): Float32Array | undefined {
  const [x0, z0] = mapa.origem, s = mapa.semente, campo = mapa.relevo;
  if (!campo) return undefined;
  // Fora da janela, o chão da regra: a mancha da rocha logo além da beira entra, e as janelas vizinhas concordam.
  const x1 = x0 + mapa.largura, z1 = z0 + mapa.altura, V = VOLTA_DAS_ROCHAS;
  const chao = (x: number, z: number): number => (x >= x0 && x <= x1 && z >= z0 && z <= z1 ? alturaChaoGrampeada(campo, x, z) : alturaJogoEm(x, z, s));
  // O contorno da água só é medido junto das células dela (e na volta da janela, que não tem células).
  const naAgua = (i: number, j: number): boolean => (mapa.celulas[j]?.[i] ?? '~') === '~';
  const agua = (x: number, z: number): number => {
    const i = Math.floor(x - x0), j = Math.floor(z - z0);
    for (let b = j - 2; b <= j + 2; b++) for (let a = i - 2; a <= i + 2; a++) if (naAgua(a, b)) return aguaComBordaEm(x, z, s).borda;
    return -Infinity;
  };
  return friezaDaArea(x0, z0, mapa.largura, mapa.altura, superficieJson.resolucao, s, chao, () =>
    pedrasDaMontanha(x0 - V, z0 - V, x1 + V, z1 + V, s, chao).filter((p) => p.escala > ROCHA_NA_NEVE && !p.pes).map((p) => ({ x: p.x, z: p.z, raio: p.escala })), agua);
}

/** Selos já aplicados ao campo de relevo da janela. */
export function selosDoCampo(mapa: MapaGerado): number {
  return (mapa.relevo as CampoEditavel | undefined)?.edicoes ?? 0;
}

/**
 * R4: banhado (0..1) por célula da janela: o chão da superfície fica úmido o
 * tempo todo ali e a lama atrasa a marcha. Medido a cada 2 células e
 * interpolado (o banhado muda em metros, não em palmos; 1/4 do custo, que é
 * pago a cada troca de janela). Recortes sem relevo (mapas antigos) não têm.
 */
export function banhadoDaJanela(mapa: MapaGerado): Float32Array | undefined {
  if (!mapa.relevo) return undefined;
  const L = mapa.largura, A = mapa.altura;
  const gl = Math.floor((L - 1) / 2) + 2, ga = Math.floor((A - 1) / 2) + 2;
  const grossa = new Float32Array(gl * ga);
  for (let j = 0; j < ga; j++) {
    for (let i = 0; i < gl; i++) {
      grossa[j * gl + i] = hidroDoRelevo(mapa.origem[0] + i * 2 + 0.5, mapa.origem[1] + j * 2 + 0.5, mapa.semente).banhado;
    }
  }
  const out = new Float32Array(L * A);
  for (let z = 0; z < A; z++) {
    const j = z >> 1, tz = (z & 1) * 0.5;
    for (let x = 0; x < L; x++) {
      const i = x >> 1, tx = (x & 1) * 0.5;
      const a = grossa[j * gl + i], b = grossa[j * gl + i + 1];
      const c = grossa[(j + 1) * gl + i], d = grossa[(j + 1) * gl + i + 1];
      out[z * L + x] = (a + (b - a) * tx) * (1 - tz) + (c + (d - c) * tx) * tz;
    }
  }
  return out;
}

/**
 * O chão e os rios/lagos fixos da janela (as contas de `campoAguaDaJanela`),
 * mais os bolsões, que só dependem deles.
 */
export function aguaEstaticaDaJanela(mapa: MapaGerado, cfg: unknown = {}): AguaEstatica {
  const n = mapa.largura * mapa.altura;
  const chao = new Float64Array(n);
  const idx: number[] = [];
  const par: number[] = [];
  const relevo = mapa.relevo;
  for (let z = 0; z < mapa.altura; z++) {
    for (let x = 0; x < mapa.largura; x++) {
      const nivel = mapa.alturas?.[z]?.[x] ?? 0;
      // O chão real sustenta o fluxo da grade, lago e rio com níveis próprios.
      const c = relevo
        ? chaoMedioDaCelula(relevo, mapa.origem[0] + x, mapa.origem[1] + z)
        : nivel <= 0 ? alturaChao(undefined, mapa.origem[0] + x + 0.5, mapa.origem[1] + z + 0.5, mapa.semente) : nivel * ALTURA_NIVEL;
      chao[z * mapa.largura + x] = c;
      if (mapa.celulas[z]?.[x] === '~') {
        const interior = aguaFixaEm(mapa.origem[0] + x + 0.5, mapa.origem[1] + z + 0.5, mapa.semente);
        const nivelFixo = interior?.nivel ?? c;
        const dir = interior?.direcao ?? { x: 0, y: 1 };
        idx.push(z * mapa.largura + x);
        // A5: a velocidade sai do declive do nível (Manning), a mesma da malha.
        // A7e: rio e lago interiores sobem na cheia; o mar não.
        par.push(Math.max(0, nivelFixo - c), dir.x, dir.y, interior ? velocidadeCorrenteza(interior.declive, interior.tipo) : 0, interior ? 1 : 0);
      }
    }
  }
  const est: AguaEstatica = {
    chao,
    rioIdx: Int32Array.from(idx),
    rioPar: Float64Array.from(par),
    bolsao: new Float32Array(0),
    selos: selosDoCampo(mapa),
  };
  // A7d: os bolsões leem o chão e os rios: numa água só com o estático.
  const agua = new Agua(mapa.largura, mapa.altura, cfg);
  aplicarAguaEstatica(agua, est);
  est.bolsao = bolsoesDaJanela(agua, { x: mapa.origem[0], y: mapa.origem[1] }, mapa.semente);
  return est;
}

/**
 * Repassa o estático à água, nas mesmas chamadas e na mesma ordem de antes
 * (célula a célula: chão, e o rio logo depois do chão da célula). Com os
 * bolsões já calculados, só os atribui.
 */
export function aplicarAguaEstatica(agua: Agua, est: AguaEstatica): void {
  const L = agua.largura;
  let k = 0;
  const c: Vec2i = { x: 0, y: 0 };
  for (let i = 0; i < est.chao.length; i++) {
    c.x = i % L;
    c.y = (i - c.x) / L;
    agua.definirChao(c, est.chao[i]);
    if (k < est.rioIdx.length && est.rioIdx[k] === i) {
      const p = k * RIO_PAR;
      agua.rio(c, est.rioPar[p], { x: est.rioPar[p + 1], y: est.rioPar[p + 2] }, est.rioPar[p + 3], est.rioPar[p + 4] === 1);
      k++;
    }
  }
  if (est.bolsao.length) agua.bolsao = est.bolsao;
}

/**
 * Altura VISÍVEL do chão num ponto de mundo: o relevo contínuo da janela, ou
 * o nível da água fixa onde ela cobre o chão (`alturaDoPonto` da cena).
 */
export function alturaVisivel(mapa: MapaGerado, x: number, z: number): number {
  const chao = alturaChao(mapa.relevo, x, z, mapa.semente);
  // Sem mar: a água fixa tem o próprio nível; o chão abaixo dele nunca é
  // arbitrariamente elevado até o antigo datum do mar.
  const agua = aguaFixaEm(x, z, mapa.semente);
  return agua ? Math.max(chao, agua.nivel) : chao;
}

/**
 * L1.1: o mesmo número de `alturaVisivel`, sem a água analítica onde o teto
 * do nível (`tetoAguaFixaEm`) fica abaixo do chão — ali o máximo é o chão.
 * Para pontos fora da treliça de 0,5 u (câmera, rota, corpo), onde a memória
 * de `aguaEm` não acerta e o teto custa bem menos que a conta inteira.
 */
export function alturaVisivelPeloTeto(mapa: MapaGerado, x: number, z: number): number {
  const chao = alturaChao(mapa.relevo, x, z, mapa.semente);
  if (tetoAguaFixaEm(x, z, mapa.semente) < chao) return chao;
  const agua = aguaFixaEm(x, z, mapa.semente);
  return agua ? Math.max(chao, agua.nivel) : chao;
}

/** A copa de uma árvore da janela, para as partículas e o cenário vivo (alturas de cena). */
export interface CopaParticula {
  x: number;
  z: number;
  raio: number;
  topo: number;
  chao: number;
  porte: number;
  /** R35: a linha da tabela de espécies (`folhas_especie.FOLHAGENS`). */
  folhagem: number;
}

/** Copas para as partículas (cobertura da chuva/neve e a queda da folha). */
export function copasParaParticulas(
  vegetacao: VegetacaoMapa,
  chaoEm?: (x: number, z: number) => number,
): CopaParticula[] {
  return vegetacao.arvores.map((a) => {
    const chao = chaoEm ? chaoEm(a.x, a.z) : alturaDoNivel(a.nivel);
    return {
      x: a.x,
      z: a.z,
      raio: a.raio * COPA_NO_AR * (a.largura ?? 1),
      topo: chao + TRONCO_BASE[a.especie] * (a.porte ?? 1),
      chao,
      // R18c: o porte da árvore (o raio do tronco em pé sai dele, `contato.raioDoTroncoEmPe`; o esquilo sobe na casca).
      porte: a.porte ?? 1,
      folhagem: folhagemDaArvore(a).indice,
    };
  });
}

function alturaDoNivel(nivel: number): number {
  return Number.isFinite(nivel) && nivel > 0 ? nivel * ALTURA_NIVEL : Y_MAR_JOGO;
}

/**
 * M-L8: as copas das partículas da janela (`CopaParticula`, 7 números por árvore), com
 * o chão visível do mapa já com os selos do pedido.
 */
export function copasDaJanela(mapa: MapaGerado, vegetacao: VegetacaoMapa): Float64Array {
  const lista = copasParaParticulas(vegetacao, (x, z) => alturaVisivel(mapa, x, z));
  const out = new Float64Array(lista.length * 7);
  lista.forEach((c, i) => out.set([c.x, c.z, c.raio, c.topo, c.chao, c.porte, c.folhagem], i * 7));
  return out;
}

/** As copas de `copasDaJanela` de volta em objetos. */
export function copasDeBuffer(b: Float64Array): CopaParticula[] {
  const out: CopaParticula[] = [];
  for (let i = 0; i < b.length; i += 7) out.push({ x: b[i], z: b[i + 1], raio: b[i + 2], topo: b[i + 3], chao: b[i + 4], porte: b[i + 5], folhagem: b[i + 6] });
  return out;
}

/** O estático inteiro da janela (água e banhado), para o Worker. */
export function estaticoDaJanela(mapa: MapaGerado, cfgAgua: unknown = {}, vegetacao?: VegetacaoMapa): EstaticoJanela {
  const banhado = banhadoDaJanela(mapa), relva = relvaDaJanela(mapa), serra = serraDoFogo(mapa), M = MARGEM_PEDRAS;
  // Só com as formas na mesma janela: sem os caminhos delas, quem as instala os traçaria, em segundos.
  const pedras = mapa.montanha && pedrasNaArea(mapa.origem[0] - M, mapa.origem[1] - M, mapa.origem[0] + mapa.largura + M, mapa.origem[1] + mapa.altura + M, mapa.semente, LONGE_DO_RELEVO);
  return {
    ...(relva ? { relva } : {}),
    ...(serra ? { serra } : {}),
    ...(pedras ? { pedras } : {}),
    agua: aguaEstaticaDaJanela(mapa, cfgAgua),
    bocas: bocasDaJanela(mapa.origem, mapa.largura, mapa.altura, mapa.semente),
    bacias: baciasDoRelevo(
      mapa.origem[0] - MARGEM_BACIAS, mapa.origem[1] - MARGEM_BACIAS,
      mapa.origem[0] + mapa.largura + MARGEM_BACIAS, mapa.origem[1] + mapa.altura + MARGEM_BACIAS, mapa.semente,
    ),
    fundos: fundosNaArea(mapa.origem[0], mapa.origem[1], mapa.origem[0] + mapa.largura, mapa.origem[1] + mapa.altura, mapa.semente),
    ravinas: ravinasNaArea(
      mapa.origem[0] - MARGEM_RAVINAS, mapa.origem[1] - MARGEM_RAVINAS,
      mapa.origem[0] + mapa.largura + MARGEM_RAVINAS, mapa.origem[1] + mapa.altura + MARGEM_RAVINAS, mapa.semente, BASE_DAS_FORMAS,
    ),
    ...(banhado ? { banhado } : {}),
    ...(vegetacao ? {
      copas: copasDaJanela(mapa, vegetacao),
      verdor: verdorDaJanela(mapa, vegetacao),
      selos: selosDoCampo(mapa),
      superficie: superficieEstaticaDaJanela(mapa, vegetacao, banhado),
    } : {}),
  };
}

/** Buffers do estático (transferíveis). */
export function buffersDoEstatico(e: EstaticoJanela): ArrayBuffer[] {
  const a = e.agua;
  const out = [a.chao.buffer, a.rioIdx.buffer, a.rioPar.buffer, a.bolsao.buffer] as ArrayBuffer[];
  if (e.banhado) out.push(e.banhado.buffer as ArrayBuffer);
  if (e.relva) out.push(e.relva.buffer as ArrayBuffer);
  if (e.serra) out.push(e.serra.buffer as ArrayBuffer);
  if (e.verdor) out.push(e.verdor.buffer as ArrayBuffer);
  if (e.pedras) out.push(e.pedras.telhas.buffer as ArrayBuffer, e.pedras.blocos.buffer as ArrayBuffer, e.pedras.miolo.buffer as ArrayBuffer);
  if (e.copas) out.push(e.copas.buffer as ArrayBuffer);
  if (e.bocas) out.push(e.bocas.inicio.buffer as ArrayBuffer, e.bocas.dados.buffer as ArrayBuffer);
  if (e.superficie) {
    const s = e.superficie;
    out.push(s.exposicao.buffer as ArrayBuffer, s.lama.buffer as ArrayBuffer, s.piso.buffer as ArrayBuffer, ...(s.frieza ? [s.frieza.buffer as ArrayBuffer] : []));
  }
  return out;
}
