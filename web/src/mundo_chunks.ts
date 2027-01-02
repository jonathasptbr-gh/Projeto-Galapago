/**
 * CENA DO MUNDO EM CHUNKS — a janela procedural no jogo de verdade.
 *
 * É o caminho único do jogo: a cena exportada do Godot (`cena.json`, em
 * `?mundo=antigo`) foi removida em 2026-12-02 por decisão do operador. Aqui a
 * janela de 80×80 células vira a cena rica do jogo:
 *
 * - terreno contínuo por chunk (T2 do relevo: malha de altura, sem degrau,
 *   fronteiras orgânicas por peso), com o MESMO material do
 *   `chao_view` (detalhe, splat de superfície, tinta da estação e sombra de
 *   nuvem);
 * - casca de relevo (`relevo_view`), grama volumétrica (`grama_view`), mata
 *   (`world_gen.construirMata`) e o mar por chunk, colorido pela
 *   profundidade sobre o relevo contínuo (`terreno_relevo_view`);
 * - lobo (`world_gen.carregarLobo`), luz/sol, vento e nuvens — os sistemas que
 *   o `main` já atualiza por quadro.
 *
 * O dono aqui é a JANELA: o que está na cena, a troca (`aplicar`), o preparo da
 * seguinte e o boot. O chunk tem dono próprio: monta e se solta no
 * `montagem_chunk`, é guardado, trocado e despejado pelo `cache_chunks`, refeito
 * pela cratera no `chunks_refeitos`, andado pelo `passo_chunks` e solto aos
 * poucos pela `fila_descarte`.
 *
 * O que esta camada NÃO faz: clima, HUD, gestos, partículas e superfície são
 * do `main`/`sim`. Ela só entrega um `World` compatível e sabe se reconstruir
 * quando a janela anda, sem recriar o lobo, a luz, o vento ou as nuvens.
 *
 * Coordenadas: a cena é montada em UNIDADES DE MUNDO (`mapa.origem` + local).
 * O corpo, a `Mundo` e o traço continuam em px LOCAIS; o `main` faz a soma. Com
 * isso, quando a janela anda, o ponto de mundo de cada coisa não muda e a
 * câmera não precisa pular: só as posições locais são rebaseadas.
 */

import * as THREE from 'three';
import type { World } from './world';
import {
  carregarLobo,
  construirMata,
  type MataGerada,
} from './world_gen';
import { criarCacheDeChunks, CHUNKS_JANELA_CENA } from './cache_chunks';
import { criarChunksRefeitos, type PreparoDeChunks } from './chunks_refeitos';
import { criarFilaDescarte, descartarObjetos } from './fila_descarte';
import { criarMontagemDeChunk, JOBS_POR_CHUNK, type ChunkCena } from './montagem_chunk';
import { criarPassoDosChunks, type PassoDosChunks } from './passo_chunks';
import { comBiomasRelevo, PALETA_AGUA_INTERIOR } from './terreno_relevo_view';
import { ceder } from './ceder';
import { criarChao, type Chao } from './chao_view';
import { configurarEstiloAgua, ligarSplatAgua, materialAguaRasa } from './agua_relevo_view';
import { lerVolume } from './sim/relevo';
import {
  criarSistemaGrama,
  type CamadasGrama,
  type Grama,
  type MalhasGrama,
  type SistemaGrama,
} from './grama_view';
import { criarFundoVivo, type FundoVivoNaCena } from './fundo_vivo_view';
import { criarMaterialRelevo, type Relevo } from './relevo_view';
import { criarFolhagem, type UniformesFolhagem } from './folhagem_view';
import { criarOclusao, type UniformesOclusao } from './oclusao_view';
import { criarNuvens, comSombraDeNuvens, type NuvensUniforms } from './nuvens';
import {
  carregarFloraDetalhada,
  carregarFloraF1,
  criarSistemaFlora,
  resumoDaFlora,
  type CenaFlora,
  type FloraAsset,
  type ResumoFlora,
  type SistemaFlora,
} from './flora_detalhada';
import { floraTipada, type FloraTipada, type ItemFlora, type PlanoFlora, type TipoFlora } from './sim/flora_plano';
import { Agua } from './sim/agua';
import { aguaSobreSelo, soltarTrechos } from './sim/mapa/agua_solta';
import type { DadosDoChunk, FonteChunk } from './sim/mapa/dados_chunk';
import {
  aguaEstaticaDaJanela,
  alturaVisivel,
  aplicarAguaEstatica,
  banhadoDaJanela,
  praiaNoPonto,
  cfgSuperficieDaJanela,
  copasDaSuperficie,
  copasDoChao,
  copasParaParticulas,
  selosDoCampo,
  type EstaticoJanela,
  friezaDaJanela,
} from './sim/mapa/estatico_janela';
import type { ObstaculoAgua } from './sim/agua_fluidez';
import { alturaDaArvore } from './sim/chama_altura';
import { CONTATO_DADOS, colisoresDasArvores, colisoresDe, type ColisorMundo } from './sim/contato';
import type { CaidaDoPlano } from './sim/corte';
import { FICAM } from './sim/tronco_levado';
import { PEDRAS_QUE_FICAM, type PedraDoPlano } from './sim/pedra_solta';
import { ABRIGO_DE_PEDRA, PASSO_SOMBRA_MOITA, type PlantaChao } from './sim/mapa/mancha_contato';
import { malhaSombraMoitas } from './mancha_contato_view';
import type { FormaCaida } from './sim/caidas';
import { Superficie, type CopaCenario } from './sim/superficie';
import {
  ALTURA_JANELA,
  LARGURA_JANELA,
  TAMANHO_CHUNK,
  chaveChunk,
} from './sim/mapa/campo';
import { inicioDoMundo } from './sim/mapa/inicio';
import type { MapaGerado } from './sim/mapa/janela';
import { gerarVegetacao, type VegetacaoMapa } from './sim/mapa/vegetacao';
import {
  DENSIDADE_ARVORES_JOGO,
  DENSIDADE_SUB_BOSQUE_JOGO,
  chunksDaJanela,
  type DadosJanelaPreparados,
  type FloraChunk,
  type MargemChunk,
} from './sim/mapa/preparo';
import { gramaDosChunks } from './sim/mapa/grama_chunk';
import type { GramaChunk } from './sim/mapa/repartir_grama';
import type { MemoChunks } from './sim/mapa/regiao';
import type { ChunkMapa } from './sim/mapa/chunk';
import {
  crateras,
  fundoDeCratera,
  removerArvoresDasCrateras,
  type CampoEditavel,
  type EdicaoRelevo,
  contribuicao,
} from './sim/mapa/edicao_relevo';
import { alturaChao } from './sim/mapa/altura_jogo';
import { mascaraGrama } from './sim/vegetacao';
import type { LoteGrama } from './sim/grama_lote';
import { Mundo, SUPERFICIE, type ObjetoMapa, type Terrenos } from './sim/mundo';
import type { Vec2, Vec2i } from './sim/vec';
import type { Arvore } from './sim/natureza';
import { clamp } from './sim/rng';
import folhagemJson from '../../dados/folhagem.json';
import superficieJson from '../../dados/superficie.json';
import camera3dJson from '../../dados/camera3d.json';
import estiloJson from '../../dados/estilo.json';
import { lerEstilo } from './estilo';
import { configurarEstiloChao } from './estilo_chao';
import { congelarFixo, fecharRamo } from './matrizes_fixas';
import { GradeDoChao } from './sombra_altura';
import type { ChaoDaSombra } from './sombra_tela';
import { criarBlocosDaSombra, type GerenteBlocosSombra } from './sombra_blocos';
import { invalidarSombra } from './sombra_cache';
import { dividirEmRamos } from './percurso_cena';
import { criarEsmaecer, marcarEsmaecivel } from './sombra_esmaecer';
import { compilarFaltantes, registrarAquecimento } from './aquecer_programas';
import { MONTANHA } from './sim/mapa/montanha';
import { celulasComCapimDaSerra } from './sim/mapa/serra';
import { MEDIUMP_CHAO, comMediumpNoFragmento } from './fragmento_mediump';
import { criarEstiloCriatura } from './criatura_estilo';

/**
 * A vegetação do jogo: a MESMA lista para colisão, alvos, superfície,
 * partículas e cena (`main` e esta camada chamam esta função, não
 * `gerarVegetacao` direto). A redução é só de probabilidade de árvore; a mata
 * reduzida é subconjunto determinístico da padrão.
 */
export function gerarVegetacaoDaJanela(mapa: MapaGerado): VegetacaoMapa {
  const vegetacao = gerarVegetacao(mapa, mapa.semente, { densidade: DENSIDADE_ARVORES_JOGO });
  // T6: árvore no fundo de uma cratera do jogador não existe (nem colide).
  removerArvoresDasCrateras(vegetacao, (mapa.relevo as CampoEditavel | undefined)?.crateras ?? []);
  return vegetacao;
}

/**
 * Resumo do asset da flora que a cena usa (nomes das malhas e triângulos):
 * a thread principal manda UMA vez ao Worker, que então planeja a flora dos
 * chunks novos. `null` até o asset carregar (ou sem asset: mata simples).
 */
let resumoFloraCena: ResumoFlora | null = null;
export function resumoFloraAtual(): ResumoFlora | null {
  return resumoFloraCena;
}
/** B62: o asset inteiro da flora da cena (com os vértices), para quem mede a malha desenhada; `null` como o resumo. */
let assetFloraCena: FloraAsset | null = null;
export function assetFloraAtual(): FloraAsset | null {
  return assetFloraCena;
}

// --- conversões puras -------------------------------------------------------

/** Canto de mundo da janela que abriga o selo de início, em múltiplos de 16. */
export function origemDoSelo(semente: number): [number, number] {
  const [x, z] = inicioDoMundo(semente);
  return [
    Math.floor((x - LARGURA_JANELA / 2) / TAMANHO_CHUNK) * TAMANHO_CHUNK,
    Math.floor((z - ALTURA_JANELA / 2) / TAMANHO_CHUNK) * TAMANHO_CHUNK,
  ];
}

/**
 * Altura VISÍVEL do chão num ponto de mundo (T2): o relevo contínuo da janela
 * (o mesmo da malha), ou o mar onde o chão está submerso. Fora do campo da
 * janela, calculada na hora. É o que o lobo e as partículas usam.
 */
export function alturaDoPonto(mapa: MapaGerado, x: number, z: number): number {
  // A regra mora na simulação (M-L8: o Worker usa a mesma nas copas).
  return alturaVisivel(mapa, x, z);
}

/** O chão de verdade no ponto, mesmo sob a água (leito do rio/lago). */
export function alturaDoLeito(mapa: MapaGerado, x: number, z: number): number {
  return alturaChao(mapa.relevo, x, z, mapa.semente);
}

/** Copas para as partículas: a regra mora na simulação (M-L8). */
export { copasDoChao, copasParaParticulas };

/** A água que o selo solta: a conta mora na simulação (`sim/mapa/agua_solta`). */
export { aguaSobreSelo };

/**
 * Árvores da janela no formato do construtor de cena (`natureza.Arvore`).
 * O nível vai na árvore porque a janela pode ter árvores na MARGEM de 2
 * células, fora da `Mundo`; consultar a grade local ali daria altura errada.
 */
export function arvoresDaCena(vegetacao: VegetacaoMapa): Arvore[] {
  return vegetacao.arvores.map((a) => {
    // T1: o porte (`sim/mapa/porte`) multiplica a altura; a largura cresce um
    // pouco mais (o `world_gen` já multiplica o raio pela escala).
    const porte = a.porte ?? 1;
    const escala = (0.78 + 0.44 * clamp((a.altura - 0.8) / 0.7, 0, 1.4)) * porte;
    const largura = (0.9 + 0.2 * clamp((a.raio - 0.55) / 0.4, 0, 1.4)) * ((a.largura ?? 1) / porte);
    return {
      x: a.x,
      z: a.z,
      yaw: a.giro,
      escala,
      especie: a.especie,
      altura: 1,
      largura,
      inclinacao: 0,
      direcao: 0,
      tom: a.tom,
      matiz: (a.tom - 1) * 0.5,
    };
  });
}

/**
 * T6, janela viva: uma cratera nova tira as árvores do fundo dela da lista de
 * vegetação (a cena e a janela usam a mesma) e da colisão da `Mundo`. As
 * janelas geradas depois já nascem sem elas (`gerarVegetacaoDaJanela`).
 * `edicoes` é a lista inteira, com a cratera nova: o chunk refeito conta o
 * rebaixo somado, e duas rasas no mesmo lugar também abrem fundo.
 */
export function limparCrateraDaJanela(
  mapa: MapaGerado,
  vegetacao: VegetacaoMapa,
  mundo: Mundo | null,
  edicoes: readonly EdicaoRelevo[],
): number {
  const crs = crateras(edicoes);
  const saem = vegetacao.arvores.filter((a) => fundoDeCratera(crs, a.x, a.z));
  if (!saem.length) return 0;
  removerArvoresDasCrateras(vegetacao, crs);
  mundo?.removerArvores(saem.map((a) => ({ x: Math.floor(a.x - mapa.origem[0]), y: Math.floor(a.z - mapa.origem[1]) })));
  return saem.length;
}

/** B72: o selo mexe no chão de alguma árvore da lista (as copas dela são refeitas com a altura nova)? */
export function seloMoveArvore(vegetacao: { arvores: readonly { x: number; z: number }[] }, selo: EdicaoRelevo): boolean {
  return vegetacao.arvores.some((a) => contribuicao(selo, a.x, a.z) !== 0);
}

/**
 * Objetos da `Mundo` (colisão) a partir da vegetação: tronco bloqueia a célula.
 * A célula é a local da janela; árvore na margem fica de fora.
 */
export function objetosDaVegetacao(
  origem: [number, number],
  vegetacao: VegetacaoMapa,
  largura = LARGURA_JANELA,
  altura = ALTURA_JANELA,
): ObjetoMapa[] {
  const out: ObjetoMapa[] = [];
  const vistos = new Set<string>();
  for (const a of vegetacao.arvores) {
    const cx = Math.floor(a.x - origem[0]);
    const cz = Math.floor(a.z - origem[1]);
    if (cx < 0 || cz < 0 || cx >= largura || cz >= altura) continue;
    const chave = `${cx},${cz}`;
    if (vistos.has(chave)) continue;
    vistos.add(chave);
    out.push({ tipo: 'arvore', celula: [cx, cz] });
  }
  return out;
}

/** Alvos (traváveis/POIs) da janela: árvores + selo/clareiras/ninhos. */
export function alvosDaJanela(
  origem: [number, number],
  vegetacao: VegetacaoMapa,
  largura = LARGURA_JANELA,
  altura = ALTURA_JANELA,
): ObjetoMapa[] {
  const out = objetosDaVegetacao(origem, vegetacao, largura, altura);
  for (const p of vegetacao.pois) {
    const cx = Math.floor(p.x - origem[0]);
    const cz = Math.floor(p.z - origem[1]);
    if (cx < 0 || cz < 0 || cx >= largura || cz >= altura) continue;
    out.push({ tipo: p.tipo, celula: [cx, cz] });
  }
  return out;
}

/**
 * Legenda do mundo procedural: rio e lago (`~`) são ANDÁVEIS — a criatura
 * entra na água, mais devagar quanto mais funda (`fatorVau`), e nada onde não
 * dá pé (operador, 2026-12-04). Os mapas de teste antigos (com o vau `v`)
 * seguem com a legenda original.
 */
export function legendaDoMundo(terrenos: Terrenos): Terrenos {
  const agua = terrenos['~'];
  return agua ? { ...terrenos, '~': { ...agua, andavel: true } } : terrenos;
}

/** `Mundo` da janela com os troncos da vegetação já bloqueando. */
export function mundoDaJanela(
  mapa: MapaGerado,
  terrenos: Terrenos,
  vegetacao: VegetacaoMapa,
): Mundo {
  const mundo = Mundo.criar(
    {
      ...mapa,
      objetos: objetosDaVegetacao(mapa.origem, vegetacao, mapa.largura, mapa.altura),
    },
    legendaDoMundo(terrenos),
  );
  // R7: o tronco de cada árvore é um colisor fino (o contato novo do corpo).
  const origem = { x: mapa.origem[0], y: mapa.origem[1] };
  const arvores = vegetacao.arvores.filter((a) => {
    const cx = Math.floor(a.x - origem.x), cz = Math.floor(a.z - origem.y);
    return cx >= 0 && cz >= 0 && cx < mapa.largura && cz < mapa.altura;
  });
  colisoresDe(mundo).definir('arvores', colisoresDasArvores(arvores, origem, mundo.celulaPx, CONTATO_DADOS.raio_arvore_m, arvores.map(alturaDaArvore)));
  return mundo;
}

/** Andável e em SECO: onde a criatura e o adversário podem nascer. */
function andavelSeco(mundo: Mundo, c: Vec2i): boolean {
  return mundo.dentro(c) && mundo.andavel(c, SUPERFICIE) && mundo.celulas[c.y]?.[c.x] !== '~';
}

/** Anel de células a partir de uma origem, em ordem determinística. */
function* anel(centro: Vec2i, raio: number): Generator<Vec2i> {
  for (let dz = -raio; dz <= raio; dz++) {
    for (let dx = -raio; dx <= raio; dx++) {
      if (Math.max(Math.abs(dx), Math.abs(dz)) !== raio) continue;
      yield { x: centro.x + dx, y: centro.y + dz };
    }
  }
}

/** Acha a célula andável (e seca) mais próxima de `alvo` (varre anéis). */
export function celulaAndavelPerto(
  mundo: Mundo,
  alvo: Vec2i,
  raioMax = 40,
): Vec2i {
  if (andavelSeco(mundo, alvo)) return alvo;
  for (let raio = 1; raio <= raioMax; raio++) {
    for (const c of anel(alvo, raio)) {
      if (andavelSeco(mundo, c)) return c;
    }
  }
  return alvo;
}

/**
 * Maior região andável conectada da janela (4-vizinhos com caminho livre):
 * rios e lagos repartem a janela em margens, e o início não deve nascer numa
 * nesga entre dois braços d'água. Devolve a máscara da região.
 */
function maiorRegiaoAndavel(mundo: Mundo, largura: number, altura: number): Uint8Array | null {
  const rotulo = new Int32Array(largura * altura).fill(-1);
  let melhor = -1, tamanhoMelhor = 0, proximo = 0;
  const fila: number[] = [];
  for (let inicio = 0; inicio < largura * altura; inicio++) {
    if (rotulo[inicio] >= 0) continue;
    const ix = inicio % largura, iz = (inicio - ix) / largura;
    if (!mundo.andavel({ x: ix, y: iz }, SUPERFICIE)) continue;
    const id = proximo++;
    rotulo[inicio] = id;
    fila.length = 0;
    fila.push(inicio);
    for (let h = 0; h < fila.length; h++) {
      const x = fila[h] % largura, z = (fila[h] - x) / largura;
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = x + dx, nz = z + dz;
        if (nx < 0 || nz < 0 || nx >= largura || nz >= altura) continue;
        const j = nz * largura + nx;
        if (rotulo[j] >= 0 || !mundo.andavel({ x: nx, y: nz }, SUPERFICIE)) continue;
        if (!mundo.caminhoLivre({ x: x * 32 + 16, y: z * 32 + 16 }, { x: nx * 32 + 16, y: nz * 32 + 16 }, SUPERFICIE)) continue;
        rotulo[j] = id;
        fila.push(j);
      }
    }
    if (fila.length > tamanhoMelhor) {
      tamanhoMelhor = fila.length;
      melhor = id;
    }
  }
  if (melhor < 0) return null;
  const mascara = new Uint8Array(largura * altura);
  for (let i = 0; i < mascara.length; i++) if (rotulo[i] === melhor) mascara[i] = 1;
  return mascara;
}

/**
 * Célula de início: o selo mundial, se caiu nesta janela; senão a célula da
 * maior margem andável mais perto do `inicio` local da janela. Sempre andável.
 */
export function celulaInicial(mapa: MapaGerado, mundo: Mundo, semente: number): Vec2i {
  const [sx, sz] = inicioDoMundo(semente);
  const lx = sx - mapa.origem[0];
  const lz = sz - mapa.origem[1];
  if (lx >= 0 && lx < mapa.largura && lz >= 0 && lz < mapa.altura) {
    return celulaAndavelPerto(mundo, { x: lx, y: lz });
  }
  const base = { x: mapa.inicio[0], y: mapa.inicio[1] };
  const regiao = maiorRegiaoAndavel(mundo, mapa.largura, mapa.altura);
  if (!regiao) return celulaAndavelPerto(mundo, base);
  let escolha = base, menor = Infinity;
  for (let i = 0; i < regiao.length; i++) {
    if (!regiao[i]) continue;
    const x = i % mapa.largura, z = (i - x) / mapa.largura;
    if (!andavelSeco(mundo, { x, y: z })) continue;
    const d = (x - base.x) ** 2 + (z - base.y) ** 2;
    if (d < menor) {
      menor = d;
      escolha = { x, y: z };
    }
  }
  return escolha;
}

/** Superfície do chão da janela (splat de neve/umidade/pegada e copas). */
export function superficieDaJanela(mapa: MapaGerado, vegetacao: VegetacaoMapa, estatico?: EstaticoJanela): Superficie {
  // L4: exposição, lama e piso do Worker, se ele viu os mesmos selos (a
  // cratera tira árvores, e com elas a copa): o construtor só os recebe.
  const pronto = estatico?.superficie && estatico.superficie.selos === selosDoCampo(mapa)
    ? estatico.superficie
    : null;
  // Copas e banhado vão também no caminho rápido: se o construtor recusar o
  // estático (chave ou tamanho), ele faz a conta inteira com eles. Só são
  // calculados nesse caso (getters lidos pelo construtor, uma conta cada).
  let copas: CopaCenario[] | null = null;
  let banhado: ReturnType<typeof banhadoDaJanela> | undefined;
  let banhadoFeito = false;
  return new Superficie(cfgSuperficieDaJanela(mapa), {
    largura: mapa.largura,
    altura: mapa.altura,
    celulas: mapa.celulas,
    get copas(): CopaCenario[] {
      return (copas ??= copasDaSuperficie(vegetacao));
    },
    // M-L6: o banhado do Worker (não depende dos selos), ou a conta aqui.
    get banhado() {
      if (!banhadoFeito) {
        banhado = estatico ? estatico.banhado : banhadoDaJanela(mapa);
        banhadoFeito = true;
      }
      return banhado;
    },
    praia: (x, z) => praiaNoPonto(x, z, mapa.semente),
    deOutrosSelos: estatico?.superficie,
    get frieza() {
      return friezaDaJanela(mapa);
    },
  }, pronto);
}

/**
 * Campo de água da janela (rio, lago, chuva e emissão do corpo).
 *
 * O rio/lago fixo vira água comum nas zonas editáveis; o restante funciona
 * como fronteira. O campo guarda níveis e vazão da simulação, e as duas malhas
 * compartilham a mesma faixa visual sem alterar a hidráulica.
 */
export function campoAguaDaJanela(mapa: MapaGerado, cfg: unknown = {}, estatico?: EstaticoJanela): Agua {
  const agua = new Agua(mapa.largura, mapa.altura, cfg);
  // Chão médio, rio/lago fixo (A5: velocidade de Manning; A7e: interiores
  // sobem na cheia) e bolsões da A7d: as contas moram em
  // `sim/mapa/estatico_janela`. M-L6: o Worker já as fez; vale se o campo tem
  // os mesmos selos de quando ele mediu o chão, senão refaz aqui.
  const est = estatico && estatico.agua.selos === selosDoCampo(mapa) ? estatico.agua : aguaEstaticaDaJanela(mapa, cfg);
  aplicarAguaEstatica(agua, est);
  // Rio interativo: o trecho em volta de cada selo é água comum da grade.
  soltarTrechos(agua, mapa, (mapa.relevo as CampoEditavel | undefined)?.selos ?? []);
  return agua;
}

// --- cena -------------------------------------------------------------------

/**
 * Tempo de cada etapa da reconstrução da janela, em ms (`performance.now`).
 * É o breakdown que o `main` publica no `GALAPAGO_JANELA`: sem ele o total do
 * headless esconde qual camada engasga (o WebGL de software infla o upload e o
 * descarte de GPU, não a semeadura pura).
 */
export interface MedicaoJanela {
  /** Chunks que esta janela montou (os outros já estavam guardados). */
  chunksNovos?: number;
  terrenoMs: number;
  relevoMs: number;
  floraMs: number;
  gramaMs: number;
  marMs: number;
  totalMs: number;
  /** Triângulos do terreno gerado (orçamento). */
  triangulosTerreno: number;
  triangulosGrama: number;
}

/** Os dados puros de uma janela, já calculados (Worker ou fallback síncrono). */
export interface DadosConteudo {
  vegetacao: VegetacaoMapa;
  /**
   * Grama já preparada dos chunks que a cena não tinha (etapa 2, 2026-12-03).
   * Chunk sem lote aqui e fora do cache tem a grama calculada na hora.
   */
  gramaChunks: GramaChunk[];
  /** Chunks do mapa já gerados pelo Worker: semeiam a memória da janela. */
  chunksMapa?: readonly ChunkMapa[];
  /**
   * Margem d'água dos chunks pedidos, calculada pelo Worker. Só é usada se
   * nenhum selo novo apareceu depois do pedido (o relevo é o mesmo); senão o
   * chunk calcula a dele, como antes.
   */
  margens?: readonly MargemChunk[];
  /** Flora dos chunks pedidos, planejada pelo Worker (mesma regra de validade da água). */
  floras?: readonly FloraChunk[];
}

/**
 * UMA JANELA MONTADA (ou em montagem), destacada da cena.
 *
 * `passo` avança o preparo em pequenas etapas (um chunk de terreno, a flora, a
 * grama...), para a pré-construção não travar um quadro. `grupo` só entra na
 * cena quando `aplicar` é chamado; até lá nada é desenhado.
 */
export interface ConteudoJanela {
  readonly grupo: THREE.Group;
  readonly mapa: MapaGerado;
  readonly mundo: Mundo;
  readonly vegetacao: VegetacaoMapa;
  /** Os 25 chunks da janela (compartilhados com o cache e outras janelas). */
  readonly chunks: readonly ChunkCena[];
  readonly grama: Grama;
  readonly flora: CenaFlora | null;
  readonly relevo: Relevo | null;
  readonly medicao: MedicaoJanela;
  readonly pronto: boolean;
  /** 0..1, para o relatório da pré-construção. */
  readonly progresso: number;
  /** Avança até o orçamento (ms) ou até acabar. `Infinity` monta tudo. */
  passo(orcamentoMs: number): boolean;
  /**
   * L4: os trabalhos DA JANELA (máscara da grama, mata simples) feitos. Os
   * chunks a fila por chunk consulta na cena (`chunkMontado`).
   */
  readonly janelaPronta: boolean;
  /** L4: roda o próximo trabalho da janela (não os dos chunks); devolve `janelaPronta`. */
  passoJanela(): boolean;
  /**
   * Etapas do descarte, na ordem: terreno (geometria), flora, mata (grupo e
   * objetos) e grama (malhas + máscara). O mar é dos chunks (T2).
   *
   * Cada etapa é INDEPENDENTE — não depende de o grupo estar no pai; `aplicar`
   * e `descartarConteudo` já tiraram — e IDEMPOTENTE: soltar o que já foi solto
   * não estraga nada. É o que deixa a fila executá-las uma por vez, em quadros
   * diferentes, em vez de soltar uma janela inteira por quadro.
   */
  passosDescarte(): Array<() => void>;
  /** Devolve o uso dos chunks (idempotente); o cache solta os que ficaram longe. */
  liberar(): void;
  /**
   * Tira da cena (se ainda estiver) e executa TODAS as etapas agora. É o atalho
   * síncrono (boot/erro e teste); o caminho normal do jogo enfileira
   * `passosDescarte` e fatia pelo orçamento.
   */
  dispose(): void;
}

export interface CenaJanela extends World, PassoDosChunks {
  readonly origem: [number, number];
  /**
   * Altura VISÍVEL do chão num ponto de MUNDO (T2): o relevo contínuo da janela
   * atual (a mesma malha desenhada) ou o mar, onde o chão está submerso.
   */
  alturaChao(x: number, z: number): number;
  readonly vegetacao: VegetacaoMapa;
  /** Chunks guardados pela cena (na tela ou retidos por perto). */
  readonly chunksGuardados: number;
  /** Chunks da janela de canto `(origemX, origemZ)` que a cena ainda não tem. */
  chunksFaltando(origemX: number, origemZ: number): Array<[number, number]>;
  /** Flora detalhada da janela (null quando o asset não veio e caiu na F6). */
  readonly flora: CenaFlora | null;
  /** A5: rochas e troncos caídos tocando a água nos chunks da janela atual. */
  obstaculosAgua(): readonly ObstaculoAgua[];
  /** R7: pedras e troncos caídos (colisores do corpo, m) nos chunks da janela atual. */
  colisoresCorpo(): readonly ColisorMundo[];
  /** R6: as árvores caídas nos chunks da janela atual (abrigo, ponte, obstáculo do R7). */
  caidas(): readonly FormaCaida[];
  /** VF1e: os troncos caídos dos chunks da janela atual, como o plano os põe. */
  troncos(): readonly CaidaDoPlano[];
  /** VF1e: o que as árvores cortadas somam às listas daqui, e onde o mato foi cortado, que não abriga. */
  porCortadas(cortadas: Cortadas): void;
  /** Os troncos que alguém tirou do lugar, no de agora. */
  porLevados(levados: Levados): void;
  /** As pedras soltas dos chunks da janela que não saíram do lugar, como o plano as põe. */
  pedras(): readonly PedraDoPlano[];
  porPedras(levadas: PedrasLevadas): void;
  /** O grupo da flora de cada chunk da janela. */
  florasDaJanela(): readonly THREE.Object3D[];
  /** Desenha itens soltos com as malhas e os materiais da flora; quem pede põe na cena e descarta. `null` sem o asset. */
  montarFlora(itens: readonly ItemFlora[]): CenaFlora | null;
  /** Os troncos em que se anda sobre a água: as caídas e os do fundo dos lagos (estes não abrigam nem criam larva). */
  pontes(): readonly FormaCaida[];
  /** R14: os arbustos e as moitas nos chunks da janela atual (abrigo para esconder-se e para a microfauna). */
  abrigosPlantas(): readonly PlantaChao[];
  /** Breakdown da última reconstrução (null antes da primeira). */
  readonly ultimaMedicao: MedicaoJanela | null;
  /** Janela que está na cena agora (para a pré-construção comparar). */
  readonly conteudoAtual: ConteudoJanela | null;
  /** Reconstrói terreno/vegetação/grama/mar para uma janela nova (síncrono). */
  atualizar(mapa: MapaGerado, mundo: Mundo, vegetacao?: VegetacaoMapa): VegetacaoMapa;
  /**
   * Monta uma janela DESTACADA, em etapas. O chamador avança com `passo` nos
   * quadros seguintes e troca com `aplicar` quando a hora chegar.
   */
  preparar(mapa: MapaGerado, mundo: Mundo, dados: DadosConteudo): ConteudoJanela;
  /** Troca a janela da cena pela preparada (a antiga é descartada depois). */
  aplicar(prep: ConteudoJanela): void;
  /** Enfileira o descarte de um conteúdo que NÃO entrou na cena (previsão furada). */
  descartarConteudo(prep: ConteudoJanela): void;
  /**
   * Solta as etapas pendentes das janelas antigas fora do quadro do shift, até o
   * orçamento. Devolve quantas janelas terminou de soltar.
   */
  processarDescarte(orcamentoMs?: number): number;
  /** Marca a janela que a cena está desenhando (o `main` já moveu a `Mundo`). */
  readonly grupoConteudo: THREE.Group;
  /** Uma instância degenerada de cada material da flora na cena, até a função devolvida rodar: a troca do MODO compila com ela o que a janela não tem. */
  porFloraDeAquecer(): () => void;
  /** O fundo vivo dos lagos nasce sem malha: o MODO diz se ele se monta inteiro ou só o que sai da água. */
  readonly fundoVivo: Pick<FundoVivoNaCena, 'ligar' | 'barreiras'>;
  /** L3.2: o grupo cujos filhos são os chunks na cena (`recorte_chunks`). */
  readonly grupoChunks: THREE.Group;
  /**
   * T6: põe na fila os chunks guardados da lista para montar de novo sobre o
   * campo (já editado) da janela atual. M-L9: a montagem e a troca acontecem
   * em `processarRefeitos`, nos quadros seguintes. Devolve quantos entraram.
   */
  refazerChunks(
    chunks: ReadonlyArray<readonly [number, number]>,
    /** B13: janelas em preparo (campo já com o selo) para os chunks fora da atual. */
    outras?: readonly FonteChunk[]
  ): number;
  /**
   * M-L9: monta os chunks refeitos até o orçamento (pelo menos um job) e troca
   * na cena os que ficaram prontos. Devolve quantos trocou.
   */
  processarRefeitos(orcamentoMs?: number): number;
  /**
   * M-L6: liga o pedido dos chunks refeitos ao Worker (o coordenador do
   * streaming). Sem isto, a cena calcula tudo na thread principal.
   */
  ligarPreparoDeChunks(pedir: PreparoDeChunks | null): void;
  /** Chunks refeitos ainda montando (a cena mostra o velho). */
  readonly refeitosPendentes: number;
  /** O chunk `(cx, cz)` está na fila de refeitos? */
  refeitoPendente(cx: number, cz: number): boolean;
  /**
   * L3.1: caixas de mundo das malhas de chão na cena (`sombra_tela` limita o
   * rastro da sombra ao chão sob a vista). Refeitas só quando o chão muda.
   */
  chaoDaSombra(): ChaoDaSombra;
  /** L3.1: o chão mudou fora dos pontos que a cena já vê (rebase): refazer as caixas. */
  marcarChaoDaSombra(): void;
  /** L3.3: a sombra da flora por bloco de 2×2 chunks (`sombra_blocos`). */
  readonly blocosSombra: GerenteBlocosSombra;
  // --- L4: montagem por chunk (a fila do `coordenador_fila`) ---------------
  /**
   * Garante o chunk no cache: cria (com `fonte`, a janela cujo campo o cobre)
   * ou, se já existe e nenhum job rodou, entrega os dados do Worker. Devolve
   * `true` se os dados foram aceitos (sem dados: `false`).
   */
  garantirChunk(cx: number, cz: number, fonte: FonteChunk, dados?: DadosDoChunk): boolean;
  /** O chunk está no cache e montado. */
  chunkMontado(cx: number, cz: number): boolean;
  /** O chunk está no cache com os dados do Worker (ou já montando/montado). */
  chunkTemDados(cx: number, cz: number): boolean;
  /** B115: o plantio do chunk lê algo que um Worker ainda faz (`esperaPlantio`)? */
  plantioEspera(cx: number, cz: number): boolean;
  /** Chunks do mapa que o Worker gerou: entram na memória da cena (com teto). */
  guardarMapa(chunks: readonly ChunkMapa[]): void;
  /** Chunks que `despejar` não solta (janelas em preparo, dados pedidos). */
  protegerChunks(chaves: ReadonlySet<string>): void;
  /**
   * Um selo novo alcança o chunk guardado que tem dados do Worker e ainda não
   * começou: os dados voltam a faltar (`ChunkCena.soltarDadosVelhos`).
   */
  soltarDadosVelhos(cx: number, cz: number): boolean;
}

/** L4: teto da memória dos chunks do mapa da cena (entre `preparar`s). */
const TETO_MEMO_CENA = 160;

/** L4: memória de chunks do mapa com teto (sai o mais antigo). */
class MemoComTeto extends Map<string, ChunkMapa> {
  teto = Infinity;
  override set(chave: string, valor: ChunkMapa): this {
    super.set(chave, valor);
    while (this.size > this.teto) {
      const primeiro = this.keys().next().value;
      if (primeiro === undefined) break;
      this.delete(primeiro);
    }
    return this;
  }
}

export interface OpcoesCenaJanela {
  /** Início em px LOCAIS da janela (posição inicial do lobo). */
  inicio: Vec2;
  /**
   * T6: os selos de cratera/aterro feitos até agora, lidos na hora (a lista
   * cresce). O chunk montado fora do campo da janela os soma ao próprio campo;
   * a grama que veio de um preparo anterior a um selo que a alcança é refeita.
   */
  edicoes?: () => readonly EdicaoRelevo[];
  /** A vegetação da janela, se o `main` já a gerou (a cena não gera de novo). */
  vegetacao?: VegetacaoMapa;
  /**
   * M-L3 (2026-12-14): os dados do boot preparados pelo Worker (grama,
   * relevo, margem, lâmina e flora dos 25 chunks). Recebe o resumo do asset
   * da flora assim que ele carrega; `null` (sem Worker, ou ele falhou): a cena
   * calcula tudo na thread principal, como antes.
   */
  preparo?: (resumo: ResumoFlora | null) => Promise<DadosJanelaPreparados | null>;
  /** B115: algo que o plantio neste retângulo lê ainda vem de um Worker, e fazê-lo aqui para o jogo por segundos? O plantio adiantado espera. */
  esperaPlantio?: (x0: number, z0: number, x1: number, z1: number) => boolean;
}

/**
 * O asset da flora que a cena usa (F1 somada ao congelado, ou só o congelado),
 * memorizado: o boot pede cedo, para o resumo ir ao Worker antes da cena.
 */
export async function carregarFloraDaCena(): Promise<FloraAsset | null> {
  return (await carregarFloraF1()) ?? await carregarFloraDetalhada();
}

/**
 * A lista de `campo` de todos os chunks da janela, achatada. Só se refaz quando
 * muda a janela ou a lista de algum chunk (cada uma é trocada inteira, nunca
 * mexida): parada, é o mesmo objeto, e quem a usa compara só a identidade.
 */
export function listaDosChunks<T>(campo: (c: ChunkCena) => readonly T[]): (chunks: readonly ChunkCena[] | undefined) => T[] {
  let de: readonly ChunkCena[] | null = null, listas: (readonly T[])[] = [], lista: T[] = [];
  return (chunks) => {
    if (!chunks) return [];
    if (de !== chunks || listas.length !== chunks.length || listas.some((l, i) => l !== campo(chunks[i]))) {
      de = chunks;
      listas = chunks.map(campo);
      lista = listas.flat() as T[];
    }
    return lista;
  };
}

/** O que as árvores cortadas da janela somam ao mundo: as formas, o contato e o que a água contorna. */
export interface Cortadas { formas: readonly FormaCaida[]; colisores: readonly ColisorMundo[]; naAgua: readonly ObstaculoAgua[]; rocado: (x: number, z: number) => boolean }

/** Os troncos que mudaram de lugar (`sistemas/troncos`): de onde saíram, e o que são onde estão. */
export interface Levados { fora: ReadonlySet<string>; /** Os pés da grama que saiu no torrão das recentes. */ pes?: readonly { x: number; z: number }[]; itens: readonly CaidaDoPlano[]; formas: readonly FormaCaida[]; colisores: readonly ColisorMundo[]; naAgua: readonly ObstaculoAgua[] }
/** As pedras soltas que mudaram de lugar (`sistemas/pedras`): de onde saíram, e o que as paradas barram e marcam na água. */
export interface PedrasLevadas { fora: ReadonlySet<string>; colisores: readonly ColisorMundo[]; naAgua: readonly ObstaculoAgua[] }
/** A lista sem os que saíram e com os que chegaram, a mesma enquanto nada mudar. */
function comLevados<T, L extends { fora: ReadonlySet<string> } = Levados>(fica: (t: T, fora: ReadonlySet<string>) => boolean, chegam: (l: L) => readonly T[]): (lista: readonly T[], l: L) => readonly T[] {
  let de: { lista: readonly T[]; l: L } | null = null, junta: readonly T[] = [];
  return (lista, l) => {
    const novos = chegam(l);
    // A árvore cortada que mudou de lugar chega sem nada do mapa ter saído.
    if (!l.fora.size && !novos.length) return lista;
    if (de?.lista !== lista || de.l !== l) {
      de = { lista, l };
      junta = [...lista.filter((t) => fica(t, l.fora)), ...novos];
    }
    return junta;
  };
}

/** Junta duas listas numa, a mesma enquanto nenhuma das duas mudar. */
export function duasListas<T>(): (a: readonly T[], b: readonly T[]) => readonly T[] {
  let de: readonly [readonly T[], readonly T[]] | null = null, junta: readonly T[] = [];
  return (a, b) => {
    if (!de || de[0] !== a || de[1] !== b) {
      de = [a, b];
      junta = b.length ? [...a, ...b] : a;
    }
    return junta;
  };
}

/**
 * Lote 8: a geometria compartilhada de cada malha da
 * flora (o tronco do asset, a versão do estilo e a copa T3, ~15 mil vértices
 * com a cor em texto) nasce na PRIMEIRA vez que a malha aparece num chunk —
 * dentro do job `flora` da montagem. No Node isso leva 2–7 ms por malha
 * (bench `geometria_fria`); no aparelho, ~3×, e o chunk que entra numa mata
 * nova traz duas ou três espécies de uma vez: o `prep_passo` de 53–65 ms.
 * Aqui, no boot, um plano sintético com um grupo vazio por malha passa pelo
 * mesmo `montarPreparada` e é solto em seguida: as geometrias ficam no cache
 * do sistema (iguais às que o job faria) e nenhuma instância sobra. A copa
 * T3 que ainda não chegou é vestida pelo sistema quando chega (também no boot).
 */
export function aquecerGeometriasFlora(sistema: SistemaFlora, asset: FloraAsset): number {
  const nomes = Object.keys(asset.meshes).sort();
  const vazio = new Float32Array(0);
  const grupos = nomes.map((malha) => ({
    malha,
    tipo: (malha.startsWith('Folhas_') ? 'copa' : /^Troncos_(?!caidos)/.test(malha) ? 'tronco' : 'rocha') as TipoFlora,
    sombra: true,
    inicio: 0,
    quantidade: 0,
  }));
  const cena = sistema.montarPreparada({
    grupos,
    matrizes: vazio,
    cores: vazio,
    curvas: vazio,
    frutos: vazio,
    arvores: 0,
    subBosque: 0,
    contagens: {} as FloraTipada['contagens'],
    malhas: nomes,
    triangulos: 0,
  });
  cena.descartar();
  return nomes.length;
}

/** B115: até onde (u) do chunk o plantio lê o chão, com folga. */
const LE_EM_VOLTA = 32;

/** Fatia da montagem do boot com os dados do Worker, por tarefa (ms). */
const FATIA_BOOT_MS = 24;

/**
 * Monta a cena da janela. O lobo nasce no `inicio`; a criatura (`sistemas/criatura.ts`) o move por
 * quadro, então a posição aqui é só o ponto de partida (e o `foot`).
 */
export async function construirCenaJanela(
  scene: THREE.Scene,
  mapa: MapaGerado,
  mundo: Mundo,
  opcoes: OpcoesCenaJanela
): Promise<CenaJanela> {
  scene.background = new THREE.Color('#9fd3e6');

  const hemi = new THREE.HemisphereLight(0xb8dcc8, 0x3a2a1a, 1.25);
  scene.add(hemi);

  const sun = new THREE.DirectionalLight(0xfff0cf, 2.2);
  sun.castShadow = true;
  sun.shadow.mapSize.set(4096, 4096);
  sun.shadow.camera.left = -34;
  sun.shadow.camera.right = 34;
  sun.shadow.camera.top = 46;
  sun.shadow.camera.bottom = -46;
  sun.shadow.camera.near = 1;
  sun.shadow.camera.far = 180;
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.04;
  sun.shadow.radius = 2;
  scene.add(sun);
  scene.add(sun.target);

  const wind = {
    time: { value: 0 },
    dir: { value: new THREE.Vector2(1, 0.18).normalize() },
    force: { value: 0.38 },
  };

  const nuvens: NuvensUniforms = criarNuvens();
  const grupo = new THREE.Group();
  grupo.name = 'mundo_chunks';
  congelarFixo(grupo);
  scene.add(grupo);
  const conteudo = new THREE.Group();
  conteudo.name = 'janela_conteudo';
  congelarFixo(conteudo);
  grupo.add(conteudo);

  // O chão é UM material para todas as janelas: o `chao_view` é um patch de
  // shader com os uniforms vivos (splat sobe, origem/tamanho mudam) e recriar
  // o material a cada shift recompilaria o programa sem necessidade.
  const chaoMat = new THREE.MeshLambertMaterial();
  chaoMat.name = 'chao';
  comSombraDeNuvens(chaoMat, nuvens);
  const chao: Chao = criarChao(chaoMat, superficieJson, nuvens);
  // T2: a cor de base do chão sai dos 4 pesos de material por vértice, com a
  // borda orgânica no fragmento (o patch entra DEPOIS do `chao_view`).
  comBiomasRelevo(chaoMat);
  // AC5: mediump no fragmento do chão, por último na cadeia.
  comMediumpNoFragmento(chaoMat, MEDIUMP_CHAO);
  // Um sistema de grama para a cena inteira: materiais/geometrias/textura
  // compartilhados entre a janela atual e a preparada (o shift seguinte não
  // recompila programa nem reenvia textura).
  const sistemaGrama: SistemaGrama = criarSistemaGrama(chao.uniforms, superficieJson, nuvens);
  scene.add(sistemaGrama.folhasNoAr, sistemaGrama.terraSolta.movendo);
  // E5: números do chão e da grama pintados.
  const estiloCena = lerEstilo(estiloJson);
  const estiloChao = estiloCena.chao;
  configurarEstiloChao(chao.uniforms, estiloChao);
  // E6: água e sombra das nuvens (tinta azul-acinzentada, não preta).
  configurarEstiloAgua(estiloCena.agua);
  // A7c: a lâmina com contorno sobe junto com a casca de lama do chão.
  const volume = lerVolume((superficieJson as { visual?: { volume?: unknown } }).visual?.volume);
  ligarSplatAgua(chao.uniforms, volume.lama_altura, volume.neve_borda);
  nuvens.uNuvemTinta.value.set(estiloCena.ceu.nuvemSombra);
  sistemaGrama.configurarEstilo(estiloChao);
  // Recursos de cena compartilhados por TODAS as janelas: mudam só os buffers
  // de instância (flora/grama) e a textura do mar. Sem isto cada shift
  // criava material novo e o programa era recompilado na troca.
  const materialRelevo = criarMaterialRelevo(chao.uniforms, superficieJson, nuvens);
  const atualizarCasca = materialRelevo.userData.atualizarCasca as ((t: Uint8Array) => void) | undefined;
  // A8c: chunk com beira d'água tem lama de beira na casca mesmo sem neve nem
  // chuva: material próprio, que a otimização do splat não esconde.
  const materialRelevoBeira = criarMaterialRelevo(chao.uniforms, superficieJson, nuvens);
  if (atualizarCasca) chao.aoSubirSplat(atualizarCasca);
  // Lagos e afluentes: o material das poças em modo contorno (água A1: linha
  // d'água pela distância à margem, espuma fina, transparência pela profundidade).
  const matAguaInterior = materialAguaRasa(PALETA_AGUA_INTERIOR, { fixa: true });
  const folhagem: UniformesFolhagem = criarFolhagem(folhagemJson);
  const oclusao: UniformesOclusao = criarOclusao(camera3dJson);

  // FLORA DETALHADA: asset separado de ~2,3 MB (árvores da oficina F0),
  // buscado UMA vez (o `cena.json` de 8 MB de onde ele saiu foi removido com o
  // mundo antigo em 2026-12-02; o `flora.json` é agora o asset-fonte).
  // Sem o asset — rede fora, arquivo faltando — o `montar` cai na mata
  // simples da F6; o jogo não quebra.
  // F1 (oficial): soma as árvores novas ao asset congelado; se faltar, fica o de
  // antes (a árvore F1 cai na espécie-base, nunca some).
  const assetFlora = await carregarFloraDaCena();
  const sistemaFlora: SistemaFlora | null = assetFlora
    ? criarSistemaFlora({
        asset: assetFlora,
        wind,
        folhagem,
        oclusao,
        chao: chao.uniforms,
        // L13: a passada do animal abre a taboa, a samambaia e o sub-bosque
        // com os MESMOS uniformes da grama (cheios a cada quadro).
        passagem: {
          uPassagem: sistemaGrama.uniforms.uPassagem as { value: Float32Array },
          uPassagemCaixa: sistemaGrama.uniforms.uPassagemCaixa as { value: Float32Array },
          uPassagemGrupos: sistemaGrama.uniforms.uPassagemGrupos as { value: Float32Array },
          uRajadas: sistemaGrama.uniforms.uRajadas as { value: Float32Array },
          uBrisas: sistemaGrama.uniforms.uBrisas as { value: Float32Array },
          uVentoBase: sistemaGrama.uniforms.uVentoBase as { value: number },
          uSopro: sistemaGrama.uniforms.uSopro as { value: Float32Array },
        },
      })
    : null;
  assetFloraCena = assetFlora;
  resumoFloraCena = assetFlora ? resumoDaFlora(assetFlora) : null;

  // O vento da grama é o MESMO objeto do vento das árvores, ligado UMA vez no
  // sistema (antes de qualquer programa compilar): todo chunk o herda.
  sistemaGrama.uniforms.uVentoTime = wind.time;
  sistemaGrama.uniforms.uVentoDir = wind.dir;

  let origem: [number, number] = [mapa.origem[0], mapa.origem[1]];
  let vegetacao: VegetacaoMapa = opcoes.vegetacao ?? gerarVegetacaoDaJanela(mapa);
  let conteudoAtual: ConteudoJanela | null = null;
  const caidasDaJanela = listaDosChunks((c) => c.caidas);
  const obstaculosDaJanela = listaDosChunks((c) => c.obstaculosAgua);
  const colisoresDaJanela = listaDosChunks((c) => c.colisoresCorpo);
  const troncosDaJanela = listaDosChunks((c) => c.troncos);
  const pedrasDaJanela = listaDosChunks((c) => c.pedras);
  let pedrasLevadas: PedrasLevadas = { fora: new Set(), colisores: [], naAgua: [] };
  const pedrasDeAgora = comLevados<PedraDoPlano, PedrasLevadas>(PEDRAS_QUE_FICAM.itens, () => []), barramAgora = comLevados<ColisorMundo, PedrasLevadas>(PEDRAS_QUE_FICAM.colisores, (l) => l.colisores), naAguaAgora = comLevados<ObstaculoAgua, PedrasLevadas>(PEDRAS_QUE_FICAM.obstaculos, (l) => l.naAgua);
  /** VF1e: as árvores cortadas da janela (`sistemas/corte`), junto das caídas e dos colisores dos chunks. */
  let cortadas: Omit<Cortadas, 'rocado'> & Partial<Pick<Cortadas, 'rocado'>> = { formas: [], colisores: [], naAgua: [] };
  /** As plantas de abrigo que o corte deixou: a última resposta, e de que listas saiu. */
  let abrigosAgora: { de: readonly PlantaChao[]; cortes: typeof cortadas; lista: readonly PlantaChao[] } | null = null;
  const abrigosQueFicam = (): readonly PlantaChao[] => {
    const de = abrigosDaJanela(conteudoAtual?.chunks), { rocado } = cortadas;
    if (!rocado) return de;
    if (abrigosAgora?.de !== de || abrigosAgora.cortes !== cortadas) abrigosAgora = { de, cortes: cortadas, lista: de.filter((p) => p.especie === ABRIGO_DE_PEDRA || !rocado(p.x, p.z)) };
    return abrigosAgora.lista;
  };
  const caidasComCortadas = duasListas<FormaCaida>(), colisoresComCortadas = duasListas<ColisorMundo>(), obstaculosComCortadas = duasListas<ObstaculoAgua>();
  let levados: Levados = { fora: new Set(), itens: [], formas: [], colisores: [], naAgua: [] };
  const troncosDeAgora = comLevados<CaidaDoPlano>(FICAM.itens, (l) => l.itens), caidasDeAgora = comLevados<FormaCaida>(FICAM.formas, (l) => l.formas), colisoresDeAgora = comLevados<ColisorMundo>(FICAM.colisores, (l) => l.colisores), obstaculosDeAgora = comLevados<ObstaculoAgua>(FICAM.obstaculos, (l) => l.naAgua);
  const todasAsCaidas = (): readonly FormaCaida[] => caidasDeAgora(caidasComCortadas(caidasDaJanela(conteudoAtual?.chunks), cortadas.formas), levados);
  const pontesDaJanela = duasListas<FormaCaida>(), colisoresComApoios = duasListas<ColisorMundo>();
  const abrigosDaJanela = listaDosChunks((c) => c.abrigos);
  let ultimaMedicao: MedicaoJanela | null = null;
  let floraLogada = false;

  // Cada chunk é um grupo com as suas malhas (e as suas caixas): a câmera
  // descarta o que está fora da tela, e a GPU só recebe o que aparece.
  // `aplicar` põe em `chunksGrupo` os da janela atual e tira os outros, que
  // continuam guardados se estiverem por perto (`cache_chunks`).
  const chunksGrupo = new THREE.Group();
  chunksGrupo.name = 'chunks';
  congelarFixo(chunksGrupo);
  dividirEmRamos(chunksGrupo);
  conteudo.add(chunksGrupo);
  // AC13: a sombra da faixa que entra aparece aos poucos e a da que sai se
  // apaga (os fantasmas: a flora que saiu, só no passe de sombra, por ~1 s).
  const esmaecer = criarEsmaecer();
  congelarFixo(esmaecer.fantasmas);
  conteudo.add(esmaecer.fantasmas);
  // DS23: o que é da janela, num grupo dividido: a troca não refaz as listas do resto da cena.
  const janelasGrupo = new THREE.Group();
  janelasGrupo.name = 'janelas';
  congelarFixo(janelasGrupo);
  dividirEmRamos(janelasGrupo);
  conteudo.add(janelasGrupo);
  /** AC13: já houve uma troca de janela de verdade (o boot e o teleporte não esmaecem). */
  let esmaecerLigado = false;
  // L3.1: as caixas do chão montado para o rastro da sombra (`sombra_tela`).
  // Toda entrada e saída de chunk passa por `chunksGrupo` (aplicar, troca do
  // refeito, despejo); `aplicar`, `refazerChunks` e o rebase também marcam.
  // Um anel de chunks fora da janela, se vier, entra nesta mesma lista.
  const chaoSombra = { caixas: [] as number[], grade: new GradeDoChao() };
  const malhasDoChao: THREE.Mesh[] = [];
  let chaoSujo = true;
  const marcarChao = (): void => {
    chaoSujo = true;
  };
  chunksGrupo.addEventListener('childadded', marcarChao);
  chunksGrupo.addEventListener('childremoved', marcarChao);
  // L3.5: chunk (aplicar, refeito de cratera, despejo) ou conteúdo da janela
  // que entra ou sai avisa o cache da sombra; só redesenha se cair na região
  // do mapa guardado (C4). A assinatura da cena é a rede.
  const avisarSombra = (e: { child: THREE.Object3D }): void => invalidarSombra('chunks', e.child);
  chunksGrupo.addEventListener('childadded', avisarSombra);
  chunksGrupo.addEventListener('childremoved', avisarSombra);
  for (const g of [conteudo, janelasGrupo]) {
    g.addEventListener('childadded', avisarSombra);
    g.addEventListener('childremoved', avisarSombra);
  }
  const caixaChao = new THREE.Box3();
  const chaoDaSombra = (): ChaoDaSombra => {
    if (!chaoSujo) return chaoSombra;
    chaoSujo = false;
    const caixas = chaoSombra.caixas;
    caixas.length = 0;
    malhasDoChao.length = 0;
    for (const grupoChunk of chunksGrupo.children) {
      if (!grupoChunk.visible) continue;
      for (const o of grupoChunk.children) {
        const m = o as THREE.Mesh;
        if (!m.isMesh || !m.visible || m.name !== 'terreno_gerado') continue;
        const geo = m.geometry;
        if (geo.boundingBox === null) geo.computeBoundingBox();
        caixaChao.copy(geo.boundingBox!).applyMatrix4(m.matrixWorld);
        caixas.push(caixaChao.min.x, caixaChao.min.z, caixaChao.max.x, caixaChao.max.z, caixaChao.min.y, caixaChao.max.y);
        malhasDoChao.push(m);
      }
    }
    chaoSombra.grade.refazer(malhasDoChao);
    malhasDoChao.length = 0;
    return chaoSombra;
  };
  // L3.3: as malhas só de sombra da flora por bloco de 2×2 chunks. O grupo
  // fica invisível (nenhuma câmera o vê) e só aparece dentro do passe de
  // sombra; os blocos são refeitos lá, quando os chunks do bloco mudam.
  const blocosSombra = criarBlocosDaSombra();
  fecharRamo(blocosSombra.grupo);
  // Um bloco montado ou solto não refaz a lista do resto da cena.
  dividirEmRamos(blocosSombra.grupo);
  conteudo.add(blocosSombra.grupo);
  const edicoesRelevo = opcoes.edicoes ?? ((): readonly EdicaoRelevo[] => []);
  /**
   * L4: a memória dos chunks do mapa da cena, entre `preparar`s (os do
   * Worker e os gerados aqui), com teto. Usada pelos chunks da fila por chunk.
   */
  const memoCena = new MemoComTeto();
  memoCena.teto = TETO_MEMO_CENA;

  // Os chunks: quem monta, quem solta, quem guarda e quem refaz (um arquivo cada).
  const descarte = criarFilaDescarte();
  const cache = criarCacheDeChunks(chunksGrupo, descarte);
  const fundoVivo = criarFundoVivo(chao.uniforms, nuvens, sistemaGrama.uniforms);
  const criarChunk = criarMontagemDeChunk({
    chao,
    chaoMat,
    nuvens,
    materialRelevo,
    materialRelevoBeira,
    matAguaInterior,
    fundoVivo,
    sistemaGrama,
    sistemaFlora,
    estiloChao,
    edicoes: edicoesRelevo,
    resumoFlora: resumoFloraAtual,
  });
  const refeitos = criarChunksRefeitos({
    cache,
    criar: criarChunk,
    descarte,
    edicoes: edicoesRelevo,
    atual: () => conteudoAtual,
    naJanela: (c) => conteudoAtual?.chunks.includes(c) ?? false,
    chaoMudou: marcarChao,
  });

  /**
   * L4: um chunk da janela ATUAL que terminou depois da troca entra na cena
   * agora, inteiro (nada de chunk pela metade na tela).
   */
  const aoTerminarChunk = (c: ChunkCena): void => {
    if (!c.pronto || c.grupo.parent === chunksGrupo) return;
    // AC18: o chunk montado escondido (a janela seguinte) começa a compilar o
    // material que ainda não tem programa agora, não no desenho da troca.
    compilarFaltantes(c.grupo);
    if (!conteudoAtual?.chunks.includes(c)) return;
    chunksGrupo.add(c.grupo);
    // AC13: o chunk da faixa nova que terminou depois da troca também esmaece.
    if (esmaecerLigado) esmaecer.entrar([c.grupo], performance.now());
  };
  const passo = criarPassoDosChunks({
    cache,
    noCache: (cx, cz, fonte) => cache.pegar(cx, cz) ?? cache.por(criarChunk(cx, cz, fonte, memoCena)),
    terminou: aoTerminarChunk,
  });

  /**
   * A FÁBRICA: uma janela montada em etapas. Ela não toca em nada da cena
   * (nem nos uniforms do chão) — pega os chunks que já existem e monta só os
   * que faltam. É o que deixa a pré-construção preparar a janela SEGUINTE sem
   * perturbar a atual.
   */
  const criarConteudo = (
    novoMapa: MapaGerado,
    novoMundo: Mundo,
    dados: DadosConteudo
  ): ConteudoJanela => {
    const novoOrigem: [number, number] = [novoMapa.origem[0], novoMapa.origem[1]];
    const grupoJanela = new THREE.Group();
    grupoJanela.name = 'janela_conteudo_montada';
    congelarFixo(grupoJanela);
    const medicao: MedicaoJanela = {
      chunksNovos: 0,
      terrenoMs: 0,
      relevoMs: 0,
      floraMs: 0,
      gramaMs: 0,
      marMs: 0,
      totalMs: 0,
      triangulosTerreno: 0,
      triangulosGrama: 0,
    };

    // Os 25 chunks da janela: os guardados entram como estão; os outros são
    // criados agora (com o lote do Worker quando veio) e montados em etapas.
    const lotes = new Map<string, LoteGrama>();
    for (const g of dados.gramaChunks) lotes.set(chaveChunk(g.cx, g.cz), g.lote);
    const chunks: ChunkCena[] = [];
    const aMontar: ChunkCena[] = [];
    // Chunks do mapa gerados para as regiões dos chunks novos desta janela
    // (vizinhos se repetem). Não cresce depois: morre com a janela e com os
    // chunks que ela criou (cada um a retém enquanto está no cache).
    const memo: MemoChunks = new Map();
    // Os que o Worker já gerou entram prontos (a geração é pura: dá o mesmo).
    for (const ch of dados.chunksMapa ?? []) memo.set(chaveChunk(ch.cx, ch.cz), ch);
    const margens = new Map<string, MargemChunk>();
    for (const m of dados.margens ?? []) margens.set(chaveChunk(m.cx, m.cz), m);
    const floras = new Map<string, FloraChunk>();
    for (const f of dados.floras ?? []) floras.set(chaveChunk(f.cx, f.cz), f);
    const fonte: FonteChunk = { mapa: novoMapa, vegetacao: dados.vegetacao };
    for (const [cx, cz] of chunksDaJanela(novoOrigem[0], novoOrigem[1])) {
      let c = cache.pegar(cx, cz);
      if (!c) {
        const chave = chaveChunk(cx, cz), lote = lotes.get(chave) ?? null;
        c = cache.por(criarChunk(cx, cz, fonte, memo, { temDados: lote !== null, lote, agua: margens.get(chave), flora: floras.get(chave) }));
      }
      if (!c.pronto) aMontar.push(c);
      chunks.push(c);
    }
    medicao.chunksNovos = aMontar.length;
    // Os chunks mais perto do centro da janela primeiro.
    const centroX = novoOrigem[0] / TAMANHO_CHUNK + CHUNKS_JANELA_CENA / 2;
    const centroZ = novoOrigem[1] / TAMANHO_CHUNK + CHUNKS_JANELA_CENA / 2;
    aMontar.sort(
      (a, b) =>
        Math.hypot(a.cx + 0.5 - centroX, a.cz + 0.5 - centroZ) -
        Math.hypot(b.cx + 0.5 - centroX, b.cz + 0.5 - centroZ)
    );
    const liberar = cache.usar(chunks, aMontar);

    // Da janela (não do chunk): a máscara de grama do chão e, sem o asset da
    // flora, a mata simples. O mar é dos chunks desde a T2 do relevo.
    let mascara: THREE.DataTexture | null = null;
    let mata: MataGerada | null = null;
    const grupoGrama = new THREE.Group();
    grupoGrama.name = 'grama';
    congelarFixo(grupoGrama);
    grupoJanela.add(grupoGrama);
    const jobsJanela: Array<() => void> = [
      () => {
        const t = performance.now();
        mascara = sistemaGrama.mascara(mascaraGrama(celulasComCapimDaSerra(novoMapa.celulas, novoMapa.origem, novoMapa.semente)), novoMapa.largura, novoMapa.altura);
        medicao.gramaMs += performance.now() - t;
      },
      () => {
        if (sistemaFlora) return;
        const t = performance.now();
        mata = construirMata(wind, {
          arvores: arvoresDaCena(dados.vegetacao),
          alturaChao: (x: number, z: number) => alturaChao(novoMapa.relevo, x, z, novoMapa.semente),
        }, folhagem, chao.uniforms, oclusao);
        grupoJanela.add(mata.grupo);
        medicao.floraMs += performance.now() - t;
      },
    ];
    let feitosJanela = 0;
    let pronto = false;
    let msTrabalho = 0;
    const totalPassos = (): number => aMontar.length * JOBS_POR_CHUNK + jobsJanela.length;
    let passosFeitos = 0;

    /** Um job: o próximo do chunk em montagem, ou o próximo da janela. */
    const proximoJob = (): boolean => {
      for (const c of aMontar) {
        if (c.pronto) continue;
        const antes = { ...c.medicao };
        const k = c.proximoJob;
        c.passoJob();
        medicao.terrenoMs += c.medicao.terrenoMs - antes.terrenoMs;
        medicao.relevoMs += c.medicao.relevoMs - antes.relevoMs;
        medicao.floraMs += c.medicao.floraMs - antes.floraMs;
        medicao.gramaMs += c.medicao.gramaMs - antes.gramaMs;
        medicao.marMs += c.medicao.marMs - antes.marMs;
        if (c.proximoJob !== k) passosFeitos++;
        aoTerminarChunk(c);
        return true;
      }
      if (feitosJanela < jobsJanela.length) {
        jobsJanela[feitosJanela++]();
        passosFeitos++;
        return true;
      }
      return false;
    };

    const camadas = (): CamadasGrama => {
      const out: CamadasGrama = { cartoes: [], tufos: [], flores: [], beira: [] };
      for (const c of chunks) {
        const g = c.grama;
        if (!g) continue;
        out.cartoes.push(...g.camadas.cartoes);
        out.tufos.push(...g.camadas.tufos);
        out.flores.push(...g.camadas.flores);
        out.beira.push(...g.camadas.beira);
      }
      return out;
    };
    const soma = (f: (g: MalhasGrama) => number): number =>
      chunks.reduce((t, c) => t + (c.grama ? f(c.grama) : 0), 0);
    const gramaJanela: Grama = {
      mesh: grupoGrama,
      get camadas(): CamadasGrama {
        return camadas();
      },
      get mascara(): THREE.DataTexture {
        if (!mascara) throw new Error('máscara da grama ainda não montada');
        return mascara;
      },
      atualizar: (estacao, clima) => sistemaGrama.atualizar(estacao, clima),
      uniforms: sistemaGrama.uniforms,
      quenteEm: sistemaGrama.quenteEm,
      coberto: sistemaGrama.coberto,
      alturaEm: sistemaGrama.alturaEm,
      terraSolta: sistemaGrama.terraSolta,
      get tufos(): number {
        return soma((g) => g.tufos);
      },
      get cartoes(): number {
        return soma((g) => g.cartoes);
      },
      get flores(): number {
        return soma((g) => g.flores);
      },
      dispose: (): void => {
        mascara?.dispose();
        mascara = null;
      },
    };

    const floraJanela = (): CenaFlora | null => {
      if (!sistemaFlora) return null;
      const contagens = { tronco: 0, copa: 0, samambaia: 0, sub_bosque: 0, rocha: 0, tronco_caido: 0, galho: 0, raiz: 0, beira: 0, arbusto: 0, copa_caida: 0, cova: 0, urze: 0 };
      let arvores = 0;
      let subBosque = 0;
      let triangulos = 0;
      let drawCalls = 0;
      let ms = 0;
      const malhas = new Set<string>();
      for (const c of chunks) {
        const f = c.flora;
        if (!f) continue;
        arvores += f.plano.arvores;
        subBosque += f.plano.subBosque;
        triangulos += f.triangulos;
        drawCalls += f.drawCalls;
        ms += f.ms;
        for (const k of Object.keys(contagens) as Array<keyof typeof contagens>) contagens[k] += f.plano.contagens[k];
        for (const m of f.plano.malhas) malhas.add(m);
      }
      return {
        grupo: chunksGrupo,
        plano: { itens: [], arvores, subBosque, contagens, malhas: [...malhas].sort(), triangulos, frutos: [] },
        triangulos,
        drawCalls,
        ms,
        descartar: (): void => {
          // A flora é de cada chunk; o cache a solta com ele.
        },
      };
    };

    const prep: ConteudoJanela = {
      grupo: grupoJanela,
      mapa: novoMapa,
      mundo: novoMundo,
      vegetacao: dados.vegetacao,
      chunks,
      get grama(): Grama {
        return gramaJanela;
      },
      get flora(): CenaFlora | null {
        return floraJanela();
      },
      get relevo(): Relevo | null {
        for (const c of chunks) if (c.relevo) return c.relevo;
        return null;
      },
      medicao,
      get pronto(): boolean {
        return pronto;
      },
      get progresso(): number {
        const total = totalPassos();
        return total ? Math.min(1, passosFeitos / total) : 1;
      },
      passo(orcamentoMs: number): boolean {
        if (pronto) return true;
        const t0 = performance.now();
        do {
          const tJob = performance.now();
          const andou = proximoJob();
          msTrabalho += performance.now() - tJob;
          if (!andou) {
            pronto = true;
            break;
          }
        } while (performance.now() - t0 < orcamentoMs);
        if (!pronto && aMontar.every((c) => c.pronto) && feitosJanela >= jobsJanela.length) pronto = true;
        if (pronto) {
          medicao.totalMs = Number(msTrabalho.toFixed(1));
          medicao.triangulosTerreno = chunks.reduce((t, c) => t + c.medicao.triangulosTerreno, 0);
          medicao.triangulosGrama = chunks.reduce((t, c) => t + c.medicao.triangulosGrama, 0);
        }
        return pronto;
      },
      get janelaPronta(): boolean {
        return feitosJanela >= jobsJanela.length;
      },
      passoJanela(): boolean {
        if (feitosJanela < jobsJanela.length) {
          jobsJanela[feitosJanela++]();
          passosFeitos++;
        }
        return feitosJanela >= jobsJanela.length;
      },
      liberar,
      // DESCARTE EM ETAPAS: só o que é DA JANELA (máscara, mata simples, mar).
      // Os chunks são do cache: `liberar` devolve o uso deles e `despejar` solta
      // os que ficaram longe.
      passosDescarte(): Array<() => void> {
        return [
          () => {
            grupoJanela.removeFromParent();
          },
          () => {
            if (!mata) return;
            mata.grupo.removeFromParent();
            descartarObjetos(mata.grupo);
            mata = null;
          },
          () => {
            gramaJanela.dispose();
          },
        ];
      },
      dispose(): void {
        grupoJanela.removeFromParent();
        liberar();
        for (const passo of prep.passosDescarte()) passo();
      },
    };
    return prep;
  };

  /** Troca a janela da cena; a antiga vai para a fila de descarte. */
  const aplicar = (prep: ConteudoJanela): void => {
    // AC13: a transição anterior termina (os fantasmas voltam aos chunks) antes
    // de qualquer chunk sair ou ser despejado.
    esmaecer.concluir();
    const naCena = new Set<THREE.Object3D>(chunksGrupo.children);
    const anterior = conteudoAtual;
    if (anterior && anterior !== prep) {
      anterior.grupo.removeFromParent();
      anterior.liberar();
      descarte.soltar(anterior);
    }
    janelasGrupo.add(prep.grupo);
    // Os chunks da janela nova entram; os que saíram ficam guardados (fora da
    // tela) ou, longe, vão para o descarte.
    const grupos = new Set<THREE.Object3D>(prep.chunks.map((c) => c.grupo));
    for (const filho of [...chunksGrupo.children]) {
      if (!grupos.has(filho)) filho.removeFromParent();
    }
    // L4: só os chunks PRONTOS; os que ainda montam entram ao terminar
    // (`aoTerminarChunk`). No caminho de antes a janela chega inteira.
    for (const c of prep.chunks) if (c.pronto && c.grupo.parent !== chunksGrupo) chunksGrupo.add(c.grupo);
    // AC13: só na troca que anda (chunks que continuam); o boot e o teleporte
    // (nenhum chunk em comum) chegam inteiros.
    const ficaram = prep.chunks.some((c) => naCena.has(c.grupo));
    esmaecerLigado = ficaram;
    if (anterior && anterior !== prep && ficaram) {
      const agora = performance.now();
      esmaecer.entrar(prep.chunks.filter((c) => c.grupo.parent === chunksGrupo && !naCena.has(c.grupo)).map((c) => c.grupo), agora);
      esmaecer.sair([...naCena].filter((g) => !grupos.has(g)), agora);
    }
    marcarChao();
    conteudoAtual = prep;
    origem = [prep.mapa.origem[0], prep.mapa.origem[1]];
    vegetacao = prep.vegetacao;
    cache.despejar(origem);
    (chao.uniforms.uChaoOrigem.value as THREE.Vector2).set(origem[0], origem[1]);
    (chao.uniforms.uChaoTam.value as THREE.Vector2).set(prep.mapa.largura, prep.mapa.altura);
    chao.uniforms.tMascaraGrama.value = prep.grama.mascara;
    ultimaMedicao = { ...prep.medicao };
    if (!floraLogada) {
      floraLogada = true;
      const f = prep.flora;
      console.log('GALAPAGO_FLORA', {
        detalhada: Boolean(f),
        arvores: f?.plano.arvores ?? prep.vegetacao.arvores.length,
        subBosque: f?.plano.subBosque ?? 0,
        malhas: f?.plano.malhas.length ?? 0,
        drawCalls: f?.drawCalls ?? 0,
        triangulos: f?.triangulos ?? 0,
        chunks: cache.tamanho,
      });
    }
  };

  /** Caminho síncrono (boot e fallback): monta tudo e troca. */
  const montar = (
    novoMapa: MapaGerado,
    novoMundo: Mundo,
    vegetacaoDados?: VegetacaoMapa
  ): VegetacaoMapa => {
    const dadosVegetacao = vegetacaoDados ?? gerarVegetacaoDaJanela(novoMapa);
    // A grama dos chunks que faltam, numa região só (o boot paga uma vez).
    const faltando = chunksDaJanela(novoMapa.origem[0], novoMapa.origem[1]).filter(
      ([cx, cz]) => !cache.pegar(cx, cz)
    );
    // Com o campo da janela (T6: já editado), a grama planta no chão de verdade.
    const gramaChunks = gramaDosChunks(faltando, novoMapa.semente, undefined, novoMapa.relevo, estiloChao, { vegetacao: dadosVegetacao, densidadeSub: DENSIDADE_SUB_BOSQUE_JOGO, densidadeArvores: DENSIDADE_ARVORES_JOGO });
    novoMapa.edicoesGrama = (novoMapa.relevo as CampoEditavel | undefined)?.edicoes ?? 0;
    const prep = criarConteudo(novoMapa, novoMundo, { vegetacao: dadosVegetacao, gramaChunks });
    while (!prep.passo(Infinity)) {
      // monta até o fim
    }
    aplicar(prep);
    return dadosVegetacao;
  };

  // AC18 (`aquecer_programas`): o desenho de aquecimento do boot desenha
  // também a flora de todos os materiais (uma instância degenerada de cada,
  // `montarAquecimento`) e a sombra das moitas, com as variantes do
  // esmaecer vestidas em todo lançador: os programas da primeira troca e da
  // espécie que a janela do boot não tem compilam atrás da tela de carregamento.
  registrarAquecimento('flora-e-esmaecer', () => {
    // Duas cópias: uma com a sombra de sempre (os programas de profundidade de
    // cada material) e outra vestida com o esmaecer (as variantes), como os
    // chunks da janela (o mesmo caminho da troca).
    const grupo = new THREE.Group();
    grupo.name = 'aquecer-programas';
    const vestido = new THREE.Group();
    vestido.name = 'aquecer-programas-esmaecer';
    grupo.add(vestido);
    const soltar: Array<() => void> = [];
    for (const alvo of [grupo, vestido]) {
      const flora = sistemaFlora?.montarAquecimento() ?? null;
      if (flora) {
        if (alvo === vestido) marcarEsmaecivel(flora.grupo);
        alvo.add(flora.grupo);
        soltar.push(() => flora.descartar());
      }
      const casca = malhaSombraMoitas(new Float32Array(4 * PASSO_SOMBRA_MOITA));
      if (casca) {
        if (alvo === vestido) marcarEsmaecivel(casca);
        alvo.add(casca);
        soltar.push(() => casca.geometry.dispose());
      }
    }
    if (MONTANHA.ligada) for (const alvo of [grupo, vestido]) {
      const pedras = sistemaGrama.pedrasDeAquecer();
      if (alvo === vestido) marcarEsmaecivel(pedras.grupo);
      alvo.add(pedras.grupo);
      soltar.push(pedras.soltar);
    }
    const folhas = sistemaGrama.folhasDeAquecer();
    grupo.add(folhas.grupo);
    soltar.push(folhas.soltar);
    const terra = sistemaGrama.terraSolta.aquecer();
    grupo.add(terra.malha);
    soltar.push(terra.soltar);
    for (const alvo of [grupo, vestido]) {
      const fundo = fundoVivo.aquecer();
      if (alvo === vestido) marcarEsmaecivel(fundo.malha);
      alvo.add(fundo.malha);
      soltar.push(fundo.soltar);
    }
    conteudo.add(grupo);
    esmaecer.entrar([vestido, chunksGrupo], performance.now(), true);
    return {
      // Vestir de novo marca as variantes (`needsUpdate`), como na troca: o
      // segundo desenho compila a delas com a gêmea indexada da sombra.
      entre: () => {
        esmaecer.concluir();
        esmaecer.entrar([vestido, chunksGrupo], performance.now(), true);
      },
      desfazer: () => {
        esmaecer.concluir();
        grupo.removeFromParent();
        for (const f of soltar) f();
      },
    };
  });

  // Janela inicial: a tela de carregamento paga o custo uma vez.
  // M-L3 (2026-12-14): com os dados do Worker (grama, relevo, margem, lâmina
  // e flora dos 25 chunks), a thread principal só monta as malhas, em fatias
  // que devolvem a vez ao navegador; sem eles, o caminho síncrono de sempre.
  // Lote 8: as geometrias da flora antes de esperar o Worker (o tempo dele cobre).
  if (sistemaFlora && assetFlora) {
    const t = performance.now();
    const malhas = aquecerGeometriasFlora(sistemaFlora, assetFlora);
    console.log('GALAPAGO_BOOT', { aquecerFlora: malhas, ms: Number((performance.now() - t).toFixed(1)) });
  }
  const dadosBoot = opcoes.preparo ? await opcoes.preparo(resumoFloraCena) : null;
  if (dadosBoot) {
    const t0 = performance.now();
    mapa.edicoesGrama = (mapa.relevo as CampoEditavel | undefined)?.edicoes ?? 0;
    const prep = criarConteudo(mapa, mundo, {
      vegetacao,
      gramaChunks: dadosBoot.gramaChunks,
      ...(dadosBoot.chunksMapa ? { chunksMapa: dadosBoot.chunksMapa } : {}),
      ...(dadosBoot.margens ? { margens: dadosBoot.margens } : {}),
      ...(dadosBoot.floras ? { floras: dadosBoot.floras } : {}),
    });
    let fatias = 0;
    let maiorFatia = 0;
    for (;;) {
      const t = performance.now();
      const pronto = prep.passo(FATIA_BOOT_MS);
      maiorFatia = Math.max(maiorFatia, performance.now() - t);
      fatias++;
      if (pronto) break;
      await ceder();
    }
    aplicar(prep);
    console.log('GALAPAGO_BOOT', {
      worker: true,
      workerMs: dadosBoot.ms.totalMs,
      montagemMs: Number((performance.now() - t0).toFixed(1)),
      fatias,
      maiorFatiaMs: Number(maiorFatia.toFixed(1)),
    });
  } else {
    montar(mapa, mundo, vegetacao);
  }

  const worldX = origem[0] + opcoes.inicio.x / 32;
  const worldZ = origem[1] + opcoes.inicio.y / 32;
  const chaoInicio = alturaDoPonto(mapa, worldX, worldZ);
  const { wolf } = await carregarLobo(scene, worldX, worldZ, chaoInicio);
  wolf.pelo = criarEstiloCriatura(wolf.root, estiloCena.criatura);

  const sunDir = new THREE.Vector3(-34, 58, 26).normalize();
  // No quadro quem move o sol é o céu.
  sun.target.position.set(worldX, 0, worldZ);
  sun.position.copy(sun.target.position).addScaledVector(sunDir, 70);
  sun.target.updateMatrixWorld();
  sun.shadow.camera.updateMatrixWorld();

  const cena: CenaJanela = {
    group: grupo,
    wolf,
    wind,
    sun,
    hemi,
    sunDir,
    nuvens,
    chao,
    get grama(): Grama {
      if (!conteudoAtual) throw new Error('grama indisponível');
      return conteudoAtual.grama;
    },
    folhagem,
    oclusao,

    alturaChao(x: number, z: number): number {
      const mapaAtual = conteudoAtual?.mapa ?? mapa;
      return alturaDoPonto(mapaAtual, x, z);
    },
    get origem(): [number, number] {
      return [origem[0], origem[1]];
    },
    get vegetacao(): VegetacaoMapa {
      return vegetacao;
    },
    get flora(): CenaFlora | null {
      return conteudoAtual?.flora ?? null;
    },
    caidas: todasAsCaidas,
    troncos: () => troncosDeAgora(troncosDaJanela(conteudoAtual?.chunks), levados),
    porCortadas: (novas) => { cortadas = novas; },
    porLevados: (novos) => {
      levados = novos;
      sistemaGrama.arrancar(novos.pes ?? []);
    },
    pedras: () => pedrasDeAgora(pedrasDaJanela(conteudoAtual?.chunks), pedrasLevadas),
    porPedras: (novas) => { pedrasLevadas = novas; },
    florasDaJanela: () => conteudoAtual?.chunks.flatMap((c) => c.flora?.grupo ?? []) ?? [],
    montarFlora: (itens) => {
      const malhas = [...new Set(itens.map((it) => it.malha))].sort();
      return sistemaFlora?.montarPreparada(floraTipada({ itens: [...itens], arvores: 0, subBosque: 0, contagens: {} as PlanoFlora['contagens'], malhas, triangulos: 0, frutos: [] })) ?? null;
    },
    pontes: () => pontesDaJanela(todasAsCaidas(), fundoVivo.apoios().formas),
    obstaculosAgua: () => naAguaAgora(obstaculosDeAgora(obstaculosComCortadas(obstaculosDaJanela(conteudoAtual?.chunks), cortadas.naAgua), levados), pedrasLevadas),
    colisoresCorpo: () => barramAgora(colisoresDeAgora(colisoresComCortadas(colisoresComApoios(colisoresDaJanela(conteudoAtual?.chunks), fundoVivo.apoios().colisores), cortadas.colisores), levados), pedrasLevadas),
    abrigosPlantas: abrigosQueFicam,
    get chunksGuardados(): number {
      return cache.tamanho;
    },
    chunksFaltando(origemX: number, origemZ: number): Array<[number, number]> {
      return chunksDaJanela(origemX, origemZ).filter(([cx, cz]) => !cache.pegar(cx, cz));
    },
    get ultimaMedicao(): MedicaoJanela | null {
      return ultimaMedicao;
    },
    get conteudoAtual(): ConteudoJanela | null {
      return conteudoAtual;
    },
    get grupoConteudo(): THREE.Group {
      return conteudo;
    },
    get grupoChunks(): THREE.Group {
      return chunksGrupo;
    },
    atualizar(novoMapa: MapaGerado, novoMundo: Mundo, dados?: VegetacaoMapa): VegetacaoMapa {
      return montar(novoMapa, novoMundo, dados);
    },
    preparar(novoMapa: MapaGerado, novoMundo: Mundo, dados: DadosConteudo): ConteudoJanela {
      return criarConteudo(novoMapa, novoMundo, dados);
    },
    aplicar(prep: ConteudoJanela): void {
      aplicar(prep);
    },
    fundoVivo,
    refazerChunks: refeitos.refazer,
    ligarPreparoDeChunks: refeitos.ligar,
    processarRefeitos: (orcamentoMs = 4) => refeitos.processar(orcamentoMs),
    get refeitosPendentes(): number {
      return refeitos.pendentes;
    },
    refeitoPendente: refeitos.pendente,
    chaoDaSombra,
    marcarChaoDaSombra: marcarChao,
    porFloraDeAquecer: () => {
      const flora = sistemaFlora?.montarAquecimento() ?? null;
      if (!flora) return () => {};
      conteudo.add(flora.grupo);
      return () => {
        flora.grupo.removeFromParent();
        flora.descartar();
      };
    },
    blocosSombra,
    garantirChunk(cx: number, cz: number, fonte: FonteChunk, dados?: DadosDoChunk): boolean {
      const c = cache.pegar(cx, cz);
      if (c) return dados ? c.receberDados(dados) : false;
      cache.por(criarChunk(cx, cz, fonte, memoCena, { ...dados, temDados: !!dados }));
      return !!dados;
    },
    chunkMontado(cx: number, cz: number): boolean {
      return cache.pegar(cx, cz)?.pronto ?? false;
    },
    chunkTemDados(cx: number, cz: number): boolean {
      const c = cache.pegar(cx, cz);
      return !!c && (c.pronto || c.iniciado || c.temDados);
    },
    passoChunks: passo.passoChunks,
    plantarAntes: passo.plantarAntes,
    montarChunkJa: passo.montarChunkJa,
    picoPasso: passo.picoPasso,
    plantioEspera(cx: number, cz: number): boolean {
      const x0 = cx * TAMANHO_CHUNK - LE_EM_VOLTA, z0 = cz * TAMANHO_CHUNK - LE_EM_VOLTA, lado = TAMANHO_CHUNK + 2 * LE_EM_VOLTA;
      return opcoes.esperaPlantio?.(x0, z0, x0 + lado, z0 + lado) ?? false;
    },
    guardarMapa(chunks: readonly ChunkMapa[]): void {
      for (const ch of chunks) {
        const chave = chaveChunk(ch.cx, ch.cz);
        if (!memoCena.has(chave)) memoCena.set(chave, ch);
      }
    },
    protegerChunks: cache.proteger,
    soltarDadosVelhos(cx: number, cz: number): boolean {
      return cache.pegar(cx, cz)?.soltarDadosVelhos() ?? false;
    },
    descartarConteudo(prep: ConteudoJanela): void {
      // DECISÃO: a janela descartada (previsão furada) entra na fila de ETAPAS,
      // não é solta na hora. Ela costuma ter pouco montado — as etapas viram
      // no-op —, mas quando a discordância acontece com a janela quase pronta
      // soltar tudo de uma vez era justamente o engasgo que a fila evita.
      prep.grupo.removeFromParent();
      prep.liberar();
      descarte.soltar(prep);
      cache.despejar(origem);
    },
    processarDescarte(orcamentoMs = 2): number {
      // AC13: o esmaecer anda a cada quadro (o `main` chama o descarte todo quadro).
      esmaecer.quadro(performance.now());
      return descarte.processar(orcamentoMs);
    },
  };
  return cena;
}
