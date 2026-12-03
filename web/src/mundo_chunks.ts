/**
 * CENA DO MUNDO EM CHUNKS — a janela procedural no jogo de verdade.
 *
 * É o caminho único do jogo: a cena exportada do Godot (`cena.json`, em
 * `?mundo=antigo`) foi removida em 2026-12-02 por decisão do operador. Aqui a
 * janela de 80×80 células vira a cena rica do jogo:
 *
 * - terreno em blocos (topo plano + paredes), com o MESMO material do
 *   `chao_view` (detalhe, splat de superfície, tinta da estação e sombra de
 *   nuvem);
 * - casca de relevo (`relevo_view`), grama volumétrica (`grama_view`), mata
 *   (`world_gen.construirMata`), POIs e o mar com a textura de distância da
 *   costa (`mapa_view.construirTexturaMar`);
 * - lobo (`world_gen.carregarLobo`), luz/sol, vento e nuvens — os sistemas que
 *   o `main` já atualiza por quadro.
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
  PISO_NIVEL_1,
  carregarLobo,
  construirMata,
  construirTerreno,
  type MataGerada,
} from './world_gen';
import { criarChao, type Chao } from './chao_view';
import {
  criarGramaDoLote,
  criarSistemaGrama,
  type Grama,
  type SistemaGrama,
} from './grama_view';
import { criarMaterialRelevo, criarRelevo, type Relevo } from './relevo_view';
import { criarFolhagem, type UniformesFolhagem } from './folhagem_view';
import { criarOclusao, type UniformesOclusao } from './oclusao_view';
import { criarNuvens, comSombraDeNuvens, type NuvensUniforms } from './nuvens';
import {
  carregarFloraDetalhada,
  criarSistemaFlora,
  type CenaFlora,
  type SistemaFlora,
} from './flora_detalhada';
import { construirTexturaMar } from './mapa_view';
import { Agua } from './sim/agua';
import { Superficie, type CopaCenario } from './sim/superficie';
import {
  ALTURA_JANELA,
  LARGURA_JANELA,
  TAMANHO_CHUNK,
  elevacao,
  inicioDoMundo,
  nivelDeJogo,
} from './sim/mapa/campo';
import type { MapaGerado } from './sim/mapa/janela';
import { gerarVegetacao, type VegetacaoMapa } from './sim/mapa/vegetacao';
import {
  DENSIDADE_ARVORES_JOGO,
  DENSIDADE_SUB_BOSQUE_JOGO,
  Y_NIVEL_1_JOGO,
  instanciarGramaDoJogo,
} from './sim/mapa/preparo';
import {
  prepararCamposGrama,
  type CamposGrama,
  type LoteGrama,
} from './sim/grama_lote';
import { Mundo, SUPERFICIE, type ObjetoMapa, type Terrenos } from './sim/mundo';
import type { Vec2, Vec2i } from './sim/vec';
import type { Arvore } from './sim/natureza';
import folhagemJson from './data/folhagem.json';
import superficieJson from './data/superficie.json';
import camera3dJson from './data/camera3d.json';

const UNIDADE_POR_NIVEL = PISO_NIVEL_1;
/** Superfície do mar da cena (a mesma do GDD). */
const Y_MAR = 0.28;

/** Densidades do jogo: agora moram na camada pura (`sim/mapa/preparo.ts`). */
export { DENSIDADE_ARVORES_JOGO, DENSIDADE_SUB_BOSQUE_JOGO };

/**
 * A vegetação do jogo: a MESMA lista para colisão, alvos, superfície,
 * partículas e cena (`main` e esta camada chamam esta função, não
 * `gerarVegetacao` direto). A redução é só de probabilidade de árvore; a mata
 * reduzida é subconjunto determinístico da padrão.
 */
export function gerarVegetacaoDaJanela(mapa: MapaGerado): VegetacaoMapa {
  return gerarVegetacao(mapa, mapa.semente, { densidade: DENSIDADE_ARVORES_JOGO, semTufos: true });
}

/** Altura do plantio: o piso do nível 1 é 0,4; a grama nasce 2 cm abaixo. */
const Y_NIVEL_1 = Y_NIVEL_1_JOGO;

// --- conversões puras -------------------------------------------------------

/** Canto de mundo da janela que abriga o selo de início, em múltiplos de 16. */
export function origemDoSelo(semente: number): [number, number] {
  const [x, z] = inicioDoMundo(semente);
  return [
    Math.floor((x - LARGURA_JANELA / 2) / TAMANHO_CHUNK) * TAMANHO_CHUNK,
    Math.floor((z - ALTURA_JANELA / 2) / TAMANHO_CHUNK) * TAMANHO_CHUNK,
  ];
}

export function nivelDoPonto(mapa: MapaGerado, x: number, z: number): number {
  const cx = Math.floor(x);
  const cz = Math.floor(z);
  const lx = cx - mapa.origem[0];
  const lz = cz - mapa.origem[1];
  const alturas = mapa.alturas;
  if (alturas && lx >= 0 && lx < mapa.largura && lz >= 0 && lz < mapa.altura) {
    return alturas[lz][lx];
  }
  return nivelDeJogo(elevacao(cx, cz, mapa.semente));
}

function alturaDoNivel(nivel: number): number {
  return Number.isFinite(nivel) && nivel > 0 ? nivel * UNIDADE_POR_NIVEL : Y_MAR;
}

/** Copas para a exposição de neve/serapilheira da `Superficie` (mundo). */
export function copasDaVegetacao(vegetacao: VegetacaoMapa): CopaCenario[] {
  return vegetacao.arvores.map((a) => ({
    x: a.x,
    z: a.z,
    raio: a.raio * 1.4,
  }));
}

/** Copas para as partículas (cobertura da chuva/neve e altura da folha). */
export function copasParaParticulas(
  vegetacao: VegetacaoMapa,
): { x: number; z: number; raio: number; topo: number }[] {
  const tronco: Record<string, number> = {
    mata: 3,
    figueira: 2.4,
    emergente: 4.8,
    arvoreta: 1.4,
    palmeira: 3.4,
  };
  return vegetacao.arvores.map((a) => ({
    x: a.x,
    z: a.z,
    raio: a.raio * 2.2,
    topo: alturaDoNivel(a.nivel) + (tronco[a.especie] ?? 3),
  }));
}

/**
 * Árvores da janela no formato do construtor de cena (`natureza.Arvore`).
 * O nível vai na árvore porque a janela pode ter árvores na MARGEM de 2
 * células, fora da `Mundo`; consultar a grade local ali daria altura errada.
 */
export function arvoresDaCena(vegetacao: VegetacaoMapa): Arvore[] {
  return vegetacao.arvores.map((a) => {
    const escala = 0.78 + 0.44 * Math.min(1.4, Math.max(0, (a.altura - 0.8) / 0.7));
    const largura = 0.9 + 0.2 * Math.min(1.4, Math.max(0, (a.raio - 0.55) / 0.4));
    return {
      x: a.x,
      z: a.z,
      yaw: a.giro,
      escala,
      especie: a.especie,
      nivel: a.nivel,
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

/** `Mundo` da janela com os troncos da vegetação já bloqueando. */
export function mundoDaJanela(
  mapa: MapaGerado,
  terrenos: Terrenos,
  vegetacao: VegetacaoMapa = gerarVegetacao(mapa),
): Mundo {
  return Mundo.criar(
    {
      ...mapa,
      objetos: objetosDaVegetacao(mapa.origem, vegetacao, mapa.largura, mapa.altura),
    },
    terrenos,
  );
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

/** Acha a célula andável mais próxima de `alvo` (varre anéis). */
export function celulaAndavelPerto(
  mundo: Mundo,
  alvo: Vec2i,
  raioMax = 40,
): Vec2i {
  if (mundo.andavel(alvo, SUPERFICIE)) return alvo;
  for (let raio = 1; raio <= raioMax; raio++) {
    for (const c of anel(alvo, raio)) {
      if (mundo.dentro(c) && mundo.andavel(c, SUPERFICIE)) return c;
    }
  }
  return alvo;
}

/**
 * Célula de início: o selo mundial, se caiu nesta janela; senão o `inicio`
 * local da janela. Sempre andável (procura o vizinho mais próximo).
 */
export function celulaInicial(mapa: MapaGerado, mundo: Mundo, semente: number): Vec2i {
  const [sx, sz] = inicioDoMundo(semente);
  const lx = sx - mapa.origem[0];
  const lz = sz - mapa.origem[1];
  const selo = { x: lx, y: lz };
  const base =
    lx >= 0 && lx < mapa.largura && lz >= 0 && lz < mapa.altura
      ? selo
      : { x: mapa.inicio[0], y: mapa.inicio[1] };
  return celulaAndavelPerto(mundo, base);
}

/**
 * Célula do adversário: um POI (ninho/clareira) longe o bastante do início,
 * senão uma célula andável no miolo. Puro e determinístico (ordem dos POIs).
 */
export function celulaAdversario(
  mapa: MapaGerado,
  mundo: Mundo,
  inicio: Vec2i,
  vegetacao: VegetacaoMapa,
): Vec2i {
  const ordem = vegetacao.pois
    .filter((p) => p.tipo !== 'inicio')
    .map((p) => ({
      p,
      dist: Math.hypot(p.x - (mapa.origem[0] + inicio.x + 0.5), p.z - (mapa.origem[1] + inicio.y + 0.5)),
    }))
    .sort((a, b) => a.dist - b.dist || a.p.x - b.p.x || a.p.z - b.p.z);
  for (const { p, dist } of ordem) {
    if (dist < 10) continue;
    const celula = {
      x: Math.floor(p.x - mapa.origem[0]),
      y: Math.floor(p.z - mapa.origem[1]),
    };
    if (!mundo.dentro(celula)) continue;
    const andavel = celulaAndavelPerto(mundo, celula, 3);
    if (mundo.andavel(andavel, SUPERFICIE)) return andavel;
  }
  const centro = { x: Math.floor(mapa.largura / 2), y: Math.floor(mapa.altura / 2) };
  for (let raio = 6; raio <= 40; raio++) {
    for (const c of anel(centro, raio)) {
      if (!mundo.dentro(c) || !mundo.andavel(c, SUPERFICIE)) continue;
      if (Math.hypot(c.x - inicio.x, c.y - inicio.y) < 6) continue;
      return c;
    }
  }
  return celulaAndavelPerto(mundo, inicio);
}

/** Superfície do chão da janela (splat de neve/umidade/pegada e copas). */
export function superficieDaJanela(mapa: MapaGerado, vegetacao: VegetacaoMapa): Superficie {
  const cfg = {
    ...(superficieJson as unknown as Record<string, unknown>),
    origem: { x0: mapa.origem[0], z0: mapa.origem[1] },
  };
  return new Superficie(cfg as never, {
    largura: mapa.largura,
    altura: mapa.altura,
    celulas: mapa.celulas,
    copas: copasDaVegetacao(vegetacao),
  });
}

/**
 * Campo de água da janela (poças dos tiros e o mar como sorvedouro).
 *
 * O DESENHO da água é o plano do mar; o campo continua existindo para a regra
 * dos depósitos de água não sumir da sim (o `main` o avança e despeja). Célula
 * de mar é fixa, então a água de terra escoa para a costa em vez de atravessar.
 */
export function campoAguaDaJanela(mapa: MapaGerado, cfg: unknown = {}): Agua {
  const agua = new Agua(mapa.largura, mapa.altura, cfg);
  for (let z = 0; z < mapa.altura; z++) {
    for (let x = 0; x < mapa.largura; x++) {
      const c: Vec2i = { x, y: z };
      const nivel = mapa.alturas?.[z]?.[x] ?? 0;
      agua.definirChao(c, nivel > 0 ? nivel * UNIDADE_POR_NIVEL : 0);
      if (mapa.celulas[z]?.[x] === '~') agua.rio(c, 0.35, { x: 0, y: 1 }, 0);
    }
  }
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
  /** Remoção/descarte do terreno e do relevo da janela anterior. */
  descarteMs: number;
  terrenoMs: number;
  relevoMs: number;
  floraMs: number;
  poisMs: number;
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
  campos: CamposGrama;
  grama: LoteGrama;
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
  readonly campos: CamposGrama;
  readonly grama: Grama;
  readonly flora: CenaFlora | null;
  readonly relevo: Relevo | null;
  /** Textura do mar desta janela (o material é compartilhado; a troca a liga). */
  readonly texturaMar: THREE.Texture | null;
  readonly medicao: MedicaoJanela;
  readonly pronto: boolean;
  /** 0..1, para o relatório da pré-construção. */
  readonly progresso: number;
  /** Avança até o orçamento (ms) ou até acabar. `Infinity` monta tudo. */
  passo(orcamentoMs: number): boolean;
  /**
   * Etapas do descarte, na ordem: terreno (geometria), flora, mata (grupo e
   * objetos), POIs, grama (malhas + máscara) e mar (malha + textura).
   *
   * Cada etapa é INDEPENDENTE — não depende de o grupo estar no pai; `aplicar`
   * e `descartarConteudo` já tiraram — e IDEMPOTENTE: soltar o que já foi solto
   * não estraga nada. É o que deixa a fila executá-las uma por vez, em quadros
   * diferentes, em vez de soltar uma janela inteira por quadro.
   */
  passosDescarte(): Array<() => void>;
  /**
   * Tira da cena (se ainda estiver) e executa TODAS as etapas agora. É o atalho
   * síncrono (boot/erro e teste); o caminho normal do jogo enfileira
   * `passosDescarte` e fatia pelo orçamento.
   */
  dispose(): void;
}

/**
 * Uma janela na fila de descarte: as etapas que faltam e onde elas pararam.
 */
export interface JanelaEmDescarte {
  passos: Array<() => void>;
  /** Índice da PRÓXIMA etapa a executar. */
  proximo: number;
}

/** O que uma passada da fila de descarte fez. */
export interface DescarteFeito {
  /** Janelas que terminaram de ser soltas nesta passada. */
  janelas: number;
  /** Etapas executadas nesta passada. */
  etapas: number;
}

/**
 * DESCARTA FATIADO (2026-11-30): solta as janelas antigas em ETAPAS.
 *
 * Antes a fila era uma janela por vez e `processarDescarte` executava no mínimo
 * uma janela inteira por quadro, mesmo estourando o orçamento — então logo
 * depois de cada shift havia outro engasgo, com terreno, flora, POIs, grama e mar
 * (GPU e textura) caindo todos no mesmo quadro.
 *
 * Executa etapas enquanto houver fila e o orçamento permitir; se o orçamento já
 * estourou, executa UMA etapa e para: progresso garantido, mas pequeno. Com
 * orçamento 0 cada chamada solta exatamente uma etapa — é o caso do teste.
 * `agora` é injetável para o teste medir o orçamento sem relógio real.
 */
export function executarDescarte(
  fila: JanelaEmDescarte[],
  orcamentoMs: number,
  agora: () => number = () => performance.now()
): DescarteFeito {
  const t0 = agora();
  let janelas = 0;
  let etapas = 0;
  while (fila.length) {
    if (etapas > 0 && agora() - t0 >= orcamentoMs) break;
    const janela = fila[0];
    if (janela.proximo >= janela.passos.length) {
      // Janela sem etapas (ou já terminada): sai da fila sem gastar orçamento.
      fila.shift();
      janelas++;
      continue;
    }
    const passo = janela.passos[janela.proximo];
    janela.proximo++;
    etapas++;
    passo();
    if (janela.proximo >= janela.passos.length) {
      fila.shift();
      janelas++;
    }
  }
  return { janelas, etapas };
}

export interface CenaJanela extends World {
  readonly origem: [number, number];
  readonly vegetacao: VegetacaoMapa;
  /** Flora detalhada da janela (null quando o asset não veio e caiu na F6). */
  readonly flora: CenaFlora | null;
  /** Breakdown da última reconstrução (null antes da primeira). */
  readonly ultimaMedicao: MedicaoJanela | null;
  /** Janela que está na cena agora (para a pré-construção comparar). */
  readonly conteudoAtual: ConteudoJanela | null;
  /** Reconstrói terreno/vegetação/grama/mar para uma janela nova (síncrono). */
  atualizar(
    mapa: MapaGerado,
    mundo: Mundo,
    vegetacao?: VegetacaoMapa,
    campos?: CamposGrama
  ): VegetacaoMapa;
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
}

function descartarObjetos(raiz: THREE.Object3D): void {
  raiz.traverse((o) => {
    const malha = o as THREE.Mesh;
    if (!malha.isMesh) return;
    malha.geometry?.dispose();
    const materiais = Array.isArray(malha.material) ? malha.material : [malha.material];
    for (const mat of materiais) {
      if (!mat) continue;
      // Texturas próprias de material (o carpete da grama tem a dele) não
      // morrem com `material.dispose`; sem isto cada shift deixaria uma na GPU.
      const comMapas = mat as unknown as Record<string, THREE.Texture | null | undefined>;
      for (const chave of ['map', 'alphaMap', 'normalMap', 'emissiveMap', 'roughnessMap', 'metalnessMap']) {
        const tex = comMapas[chave];
        if (tex && typeof tex.dispose === 'function') tex.dispose();
      }
      mat.dispose();
    }
  });
}

function criarPois(
  mapa: MapaGerado,
  vegetacao: VegetacaoMapa,
  geo: THREE.BufferGeometry,
  mat: THREE.Material
): THREE.InstancedMesh {
  const mesh = new THREE.InstancedMesh(geo, mat, Math.max(1, vegetacao.pois.length));
  mesh.count = vegetacao.pois.length;
  mesh.name = 'pois';
  mesh.receiveShadow = false;
  mesh.castShadow = false;
  mesh.frustumCulled = false;
  const m = new THREE.Matrix4();
  const p = new THREE.Vector3();
  const q = new THREE.Quaternion();
  const s = new THREE.Vector3();
  for (let i = 0; i < vegetacao.pois.length; i++) {
    const poi = vegetacao.pois[i];
    const y = alturaDoNivel(nivelDoPonto(mapa, poi.x, poi.z)) + 0.015;
    p.set(poi.x, y, poi.z);
    s.set(poi.raio, 1, poi.raio);
    m.compose(p, q, s);
    mesh.setMatrixAt(i, m);
  }
  mesh.instanceMatrix.needsUpdate = true;
  return mesh;
}

/**
 * O mar de uma janela: a textura de distância da costa é por janela, mas a
 * geometria e o material são da CENA (um programa só, sem recompilar no shift).
 */
function criarMar(
  mapa: MapaGerado,
  origem: [number, number],
  geo: THREE.BufferGeometry,
  mat: THREE.MeshLambertMaterial
): { mesh: THREE.Mesh; textura: THREE.Texture } {
  const textura = construirTexturaMar(mapa);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'mar';
  mesh.position.set(origem[0] + mapa.largura / 2, Y_MAR, origem[1] + mapa.altura / 2);
  mesh.renderOrder = 1;
  mesh.receiveShadow = false;
  mesh.castShadow = false;
  return { mesh, textura };
}

/** Quantos triângulos as três camadas da grama desenham. */
function triangulosDaGrama(grama: Grama): number {
  let total = 0;
  grama.mesh.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh || !m.geometry?.index) return;
    total += (m.geometry.index.count / 3) * ((m as THREE.InstancedMesh).count ?? 1);
  });
  return total;
}

export interface OpcoesCenaJanela {
  /** Início em px LOCAIS da janela (posição inicial do lobo). */
  inicio: Vec2;
}

/**
 * Monta a cena da janela. O lobo nasce no `inicio`; o `main` o move por quadro
 * com `syncViews`, então a posição aqui é só o ponto de partida (e o `foot`).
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
  scene.add(grupo);
  const conteudo = new THREE.Group();
  conteudo.name = 'janela_conteudo';
  grupo.add(conteudo);

  // O chão é UM material para todas as janelas: o `chao_view` é um patch de
  // shader com os uniforms vivos (splat sobe, origem/tamanho mudam) e recriar
  // o material a cada shift recompilaria o programa sem necessidade.
  const chaoMat = new THREE.MeshLambertMaterial({ vertexColors: true });
  chaoMat.name = 'chao';
  comSombraDeNuvens(chaoMat, nuvens);
  const chao: Chao = criarChao(chaoMat, superficieJson, nuvens);
  // Um sistema de grama para a cena inteira: materiais/geometrias/textura
  // compartilhados entre a janela atual e a preparada (o shift seguinte não
  // recompila programa nem reenvia textura).
  const sistemaGrama: SistemaGrama = criarSistemaGrama(chao.uniforms, superficieJson, nuvens);
  // Recursos de cena compartilhados por TODAS as janelas: mudam só os buffers
  // de instância (flora/grama/POIs) e a textura do mar. Sem isto cada shift
  // criava material novo e o programa era recompilado na troca.
  const materialRelevo = criarMaterialRelevo(chao.uniforms, superficieJson, nuvens);
  const geoPois = new THREE.CircleGeometry(1, 14);
  geoPois.rotateX(-Math.PI / 2);
  const matPois = new THREE.MeshLambertMaterial({
    color: 0x8a6040,
    transparent: true,
    opacity: 0.6,
    depthWrite: false,
  });
  const geoMar = new THREE.PlaneGeometry(LARGURA_JANELA, ALTURA_JANELA);
  geoMar.rotateX(-Math.PI / 2);
  const matMar = new THREE.MeshLambertMaterial({
    transparent: true,
    opacity: 0.94,
    depthWrite: false,
  });
  const folhagem: UniformesFolhagem = criarFolhagem(folhagemJson);
  const oclusao: UniformesOclusao = criarOclusao(camera3dJson);

  // FLORA DETALHADA (cena antiga, 2026-11-30): asset separado de 2,2 MB,
  // buscado UMA vez (o `cena.json` de 8 MB de onde ele saiu foi removido com o
  // mundo antigo em 2026-12-02; o `flora.json` é agora o asset-fonte).
  // Sem o asset — rede fora, arquivo faltando — o `montar` cai na mata
  // simples da F6; o jogo não quebra.
  const assetFlora = await carregarFloraDetalhada();
  const sistemaFlora: SistemaFlora | null = assetFlora
    ? criarSistemaFlora({
        asset: assetFlora,
        wind,
        folhagem,
        oclusao,
        chao: chao.uniforms,
      })
    : null;

  const waterUniforms: World['waterUniforms'] = {
    uTime: { value: 0 },
    uLuz: { value: new THREE.Color(1, 1, 1) },
  };

  const pathMesh = new THREE.Mesh(
    new THREE.BufferGeometry(),
    new THREE.MeshBasicMaterial({ visible: false }),
  );
  pathMesh.visible = false;
  scene.add(pathMesh);
  const path = {
    mesh: pathMesh,
    update(): void {
      // O caminho vivo é o `PathView` do `main`; esta fita fica desligada.
    },
    clear(): void {
      // idem
    },
  };

  let origem: [number, number] = [mapa.origem[0], mapa.origem[1]];
  let mundoAtual = mundo;
  let vegetacao: VegetacaoMapa = gerarVegetacaoDaJanela(mapa);
  let floraAtual: CenaFlora | null = null;
  let gramaAtual: Grama | null = null;
  let relevoAtual: Relevo | null = null;
  let conteudoAtual: ConteudoJanela | null = null;
  let ultimaMedicao: MedicaoJanela | null = null;
  let floraLogada = false;
  const filaDescarte: JanelaEmDescarte[] = [];

  /**
   * A FÁBRICA: uma janela inteira, montada em etapas. Ela não toca em nada da
   * cena (nem nos uniforms do chão) — só devolve o grupo e os dados. É o que
   * deixa a pré-construção montar a janela SEGUINTE sem perturbar a atual.
   */
  const criarConteudo = (
    novoMapa: MapaGerado,
    novoMundo: Mundo,
    dados: DadosConteudo
  ): ConteudoJanela => {
    const novoOrigem: [number, number] = [novoMapa.origem[0], novoMapa.origem[1]];
    const grupoJanela = new THREE.Group();
    grupoJanela.name = 'janela_conteudo_montada';
    const medicao: MedicaoJanela = {
      // O descarte é assíncrono (quadros seguintes); o log `GALAPAGO_DESCARTE`
      // mostra o custo real fora do quadro da troca.
      descarteMs: 0,
      terrenoMs: 0,
      relevoMs: 0,
      floraMs: 0,
      poisMs: 0,
      gramaMs: 0,
      marMs: 0,
      totalMs: 0,
      triangulosTerreno: 0,
      triangulosGrama: 0,
    };
    // O terreno é construído em 25 recortes (para fatiar o custo), mas
    // FUNDIDO numa malha só antes de entrar na cena: 1 draw call de terreno e
    // 1 de relevo, como antes, em vez de 50.
    const partesTerreno: Array<{ pos: Float32Array; nor: Float32Array; cor: Float32Array }> = [];
    let terrenoMesh: THREE.Mesh | null = null;
    let relevoUnico: Relevo | null = null;
    let flora: CenaFlora | null = null;
    let mata: MataGerada | null = null;
    let pois: THREE.InstancedMesh | null = null;
    let grama: Grama | null = null;
    let mar: { mesh: THREE.Mesh; textura: THREE.Texture } | null = null;
    let pronto = false;
    let feitos = 0;
    /** Soma do tempo DENTRO dos jobs (sem contar os quadros de espera). */
    let msTrabalho = 0;

    const jobs: Array<() => void> = [];
    const larguraChunk = TAMANHO_CHUNK;
    const colunas = Math.ceil(novoMapa.largura / larguraChunk);
    const linhas = Math.ceil(novoMapa.altura / larguraChunk);
    for (let cz = 0; cz < linhas; cz++) {
      for (let cx = 0; cx < colunas; cx++) {
        const x0 = cx * larguraChunk;
        const z0 = cz * larguraChunk;
        jobs.push(() => {
          const t = performance.now();
          const t2 = construirTerreno(novoMundo, {
            origem: novoOrigem,
            material: chaoMat,
            saia: false,
            fundo: false,
            regiao: {
              x0,
              z0,
              largura: Math.min(larguraChunk, novoMapa.largura - x0),
              altura: Math.min(larguraChunk, novoMapa.altura - z0),
            },
          });
          const geo = t2.mesh.geometry;
          partesTerreno.push({
            pos: geo.getAttribute('position').array as Float32Array,
            nor: geo.getAttribute('normal').array as Float32Array,
            cor: geo.getAttribute('color').array as Float32Array,
          });
          // A geometria do recorte não vai para a GPU (a malha final é uma
          // só); soltar já mantém o pico de memória baixo.
          geo.dispose();
          medicao.terrenoMs += performance.now() - t;
          medicao.triangulosTerreno += t2.triangulos;
        });
      }
    }

    // Depois dos 25 recortes: funde e sobe UMA malha de terreno.
    jobs.push(() => {
      const t = performance.now();
      let total = 0;
      for (const p of partesTerreno) total += p.pos.length;
      const pos = new Float32Array(total);
      const nor = new Float32Array(total);
      const cor = new Float32Array(total);
      let off = 0;
      for (const p of partesTerreno) {
        pos.set(p.pos, off);
        nor.set(p.nor, off);
        cor.set(p.cor, off);
        off += p.pos.length;
      }
      partesTerreno.length = 0;
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
      geo.setAttribute('color', new THREE.BufferAttribute(cor, 3));
      geo.computeBoundingSphere();
      const malha = new THREE.Mesh(geo, chaoMat);
      malha.name = 'terreno_gerado';
      malha.receiveShadow = true;
      malha.castShadow = false;
      grupoJanela.add(malha);
      terrenoMesh = malha;
      medicao.terrenoMs += performance.now() - t;
      const tr = performance.now();
      relevoUnico = criarRelevo(malha, chao.uniforms, superficieJson, nuvens, materialRelevo);
      grupoJanela.add(relevoUnico.mesh);
      medicao.relevoMs += performance.now() - tr;
    });

    jobs.push(() => {
      const t = performance.now();
      if (sistemaFlora) {
        // Uma InstancedMesh por malha do asset, matrizes em coordenada de MUNDO.
        // A geometria e os materiais são do sistema: sobrevivem ao shift.
        flora = sistemaFlora.montar(novoMapa, dados.vegetacao, {
          densidadeSubBosque: DENSIDADE_SUB_BOSQUE_JOGO,
        });
        grupoJanela.add(flora.grupo);
      } else {
        mata = construirMata(novoMundo, wind, folhagem, chao.uniforms, oclusao, {
          arvores: arvoresDaCena(dados.vegetacao),
          origem: novoOrigem,
          rochas: false,
          troncosCaidos: false,
        });
        grupoJanela.add(mata.grupo);
      }
      medicao.floraMs = performance.now() - t;
      if (!floraLogada) {
        floraLogada = true;
        console.log('GALAPAGO_FLORA', {
          detalhada: Boolean(flora),
          arvores: flora?.plano.arvores ?? mata?.arvores ?? 0,
          subBosque: flora?.plano.subBosque ?? 0,
          malhas: flora?.plano.malhas.length ?? 0,
          drawCalls: flora?.drawCalls ?? 0,
          triangulos: flora?.triangulos ?? 0,
          ms: Number(medicao.floraMs.toFixed(1)),
        });
      }
    });

    jobs.push(() => {
      const t = performance.now();
      const nova = criarGramaDoLote(sistemaGrama, dados.campos, dados.grama, false);
      nova.uniforms.uVentoTime = wind.time;
      nova.uniforms.uVentoDir = wind.dir;
      nova.uniforms.uVentoForca = wind.force;
      grupoJanela.add(nova.mesh);
      grama = nova;
      medicao.gramaMs = performance.now() - t;
      medicao.triangulosGrama = triangulosDaGrama(nova);
    });

    jobs.push(() => {
      const t = performance.now();
      pois = criarPois(novoMapa, dados.vegetacao, geoPois, matPois);
      grupoJanela.add(pois);
      medicao.poisMs = performance.now() - t;
    });

    jobs.push(() => {
      const t = performance.now();
      mar = criarMar(novoMapa, novoOrigem, geoMar, matMar);
      grupoJanela.add(mar.mesh);
      medicao.marMs = performance.now() - t;
    });

    const total = jobs.length;
    const prep: ConteudoJanela = {
      grupo: grupoJanela,
      mapa: novoMapa,
      mundo: novoMundo,
      vegetacao: dados.vegetacao,
      campos: dados.campos,
      get grama(): Grama {
        if (!grama) throw new Error('grama ainda não montada');
        return grama;
      },
      get flora(): CenaFlora | null {
        return flora;
      },
      get relevo(): Relevo | null {
        return relevoUnico;
      },
      get texturaMar(): THREE.Texture | null {
        return mar?.textura ?? null;
      },
      medicao,
      get pronto(): boolean {
        return pronto;
      },
      get progresso(): number {
        return total ? feitos / total : 0;
      },
      passo(orcamentoMs: number): boolean {
        if (pronto) return true;
        const t0 = performance.now();
        do {
          const job = jobs[feitos];
          feitos++;
          const tJob = performance.now();
          job();
          msTrabalho += performance.now() - tJob;
        } while (feitos < total && performance.now() - t0 < orcamentoMs);
        if (feitos >= total) {
          pronto = true;
          // Tempo de CPU da montagem (a soma dos jobs), não a parede: o
          // preparo roda espalhado por vários quadros.
          medicao.totalMs = Number(msTrabalho.toFixed(1));
        }
        return pronto;
      },
      // DESCARTE EM ETAPAS: a ordem é a de antes (terreno, flora, mata, POIs,
      // grama, mar), mas cada etapa é independente e idempotente — as variáveis
      // locais viram null depois de soltas, então repetir não estraga nada. A
      // fila (`executarDescarte`) roda uma etapa por vez; nada aqui depende de o
      // grupo estar no pai.
      passosDescarte(): Array<() => void> {
        return [
          // 1. Chão: a geometria do terreno é o que segura a GPU. O relevo usa a
          //    MESMA geometria (não é clone): soltar ela e esquecer a casca basta.
          () => {
            grupoJanela.removeFromParent();
            terrenoMesh?.geometry.dispose();
            terrenoMesh = null;
            relevoUnico = null;
          },
          // 2. Flora detalhada: o sistema devolve as instâncias desta janela.
          () => {
            if (!flora) return;
            flora.descartar();
            flora = null;
          },
          // 3. Mata simples (o fallback sem o asset detalhado): grupo + objetos.
          () => {
            if (!mata) return;
            mata.grupo.removeFromParent();
            descartarObjetos(mata.grupo);
            mata = null;
          },
          // 4. POIs: o InstancedMesh.
          () => {
            if (!pois) return;
            pois.removeFromParent();
            pois.dispose();
            pois = null;
          },
          // 5. Grama: as três malhas e a MÁSCARA (é o chão que aponta para ela).
          () => {
            if (!grama) return;
            grama.mesh.removeFromParent();
            grama.dispose();
            grama = null;
          },
          // 6. Mar: a malha (geometria/material são da CENA) e a textura da janela.
          () => {
            if (!mar) return;
            mar.mesh.removeFromParent();
            mar.textura.dispose();
            mar = null;
          },
        ];
      },
      dispose(): void {
        grupoJanela.removeFromParent();
        for (const passo of prep.passosDescarte()) passo();
      },
    };
    return prep;
  };

  /** Troca a janela da cena; a antiga vai para a fila de descarte. */
  const aplicar = (prep: ConteudoJanela): void => {
    const anterior = conteudoAtual;
    if (anterior) {
      anterior.grupo.removeFromParent();
      filaDescarte.push({ passos: anterior.passosDescarte(), proximo: 0 });
    }
    conteudo.add(prep.grupo);
    conteudoAtual = prep;
    origem = [prep.mapa.origem[0], prep.mapa.origem[1]];
    mundoAtual = prep.mundo;
    vegetacao = prep.vegetacao;
    floraAtual = prep.flora;
    gramaAtual = prep.grama;
    relevoAtual = prep.relevo;
    (chao.uniforms.uChaoOrigem.value as THREE.Vector2).set(origem[0], origem[1]);
    (chao.uniforms.uChaoTam.value as THREE.Vector2).set(prep.mapa.largura, prep.mapa.altura);
    chao.uniforms.tMascaraGrama.value = prep.grama.mascara;
    if (prep.texturaMar) {
      matMar.map = prep.texturaMar;
      matMar.needsUpdate = true;
    }
    prep.grama.uniforms.uVentoTime = wind.time;
    prep.grama.uniforms.uVentoDir = wind.dir;
    prep.grama.uniforms.uVentoForca = wind.force;
    ultimaMedicao = { ...prep.medicao };
  };

  /** Caminho síncrono (boot e fallback): monta tudo e troca. */
  const montar = (
    novoMapa: MapaGerado,
    novoMundo: Mundo,
    vegetacaoDados?: VegetacaoMapa,
    camposDados?: CamposGrama
  ): VegetacaoMapa => {
    const dadosVegetacao = vegetacaoDados ?? gerarVegetacaoDaJanela(novoMapa);
    const campos =
      camposDados ??
      prepararCamposGrama(novoMapa.celulas, {
        origem: novoMapa.origem,
        yNivel1: Y_NIVEL_1,
        niveis: novoMapa.alturas,
      });
    const lote = instanciarGramaDoJogo(campos);
    const prep = criarConteudo(novoMapa, novoMundo, {
      vegetacao: dadosVegetacao,
      campos,
      grama: lote,
    });
    while (!prep.passo(Infinity)) {
      // monta até o fim
    }
    aplicar(prep);
    return dadosVegetacao;
  };

  // Janela inicial: a tela de carregamento paga o custo uma vez.
  montar(mapa, mundo, vegetacao);

  const worldX = origem[0] + opcoes.inicio.x / 32;
  const worldZ = origem[1] + opcoes.inicio.y / 32;
  const celula = mundo.celulaDe(opcoes.inicio);
  const chaoInicio = alturaDoNivel(mundo.altura(celula));
  const { wolf } = await carregarLobo(scene, worldX, worldZ, chaoInicio);

  const sunDir = new THREE.Vector3(-34, 58, 26).normalize();
  const target = new THREE.Vector3(worldX, 0, worldZ);
  const updateSun = (focus: THREE.Vector3): void => {
    target.copy(focus);
    sun.target.position.copy(target);
    sun.position.copy(target).addScaledVector(sunDir, 70);
    sun.target.updateMatrixWorld();
    sun.shadow.camera.updateMatrixWorld();
  };
  updateSun(new THREE.Vector3(worldX, 0, worldZ));

  const cena: CenaJanela = {
    group: grupo,
    wolf,
    waterUniforms,
    wind,
    path,
    sun,
    hemi,
    sunDir,
    nuvens,
    chao,
    get grama(): Grama {
      if (!gramaAtual) throw new Error('grama indisponível');
      return gramaAtual;
    },
    folhagem,
    oclusao,
    get relevo(): Relevo | undefined {
      return relevoAtual ?? undefined;
    },
    start: [worldX, worldZ],
    updateSun,
    setWolfAt(x: number, z: number): void {
      const cx = Math.floor(x - origem[0]);
      const cz = Math.floor(z - origem[1]);
      wolf.root.position.set(
        x,
        alturaDoNivel(mundoAtual.altura({ x: cx, y: cz })) - wolf.foot,
        z,
      );
    },
    get origem(): [number, number] {
      return [origem[0], origem[1]];
    },
    get vegetacao(): VegetacaoMapa {
      return vegetacao;
    },
    get flora(): CenaFlora | null {
      return floraAtual;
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
    atualizar(
      novoMapa: MapaGerado,
      novoMundo: Mundo,
      dados?: VegetacaoMapa,
      campos?: CamposGrama
    ): VegetacaoMapa {
      return montar(novoMapa, novoMundo, dados, campos);
    },
    preparar(novoMapa: MapaGerado, novoMundo: Mundo, dados: DadosConteudo): ConteudoJanela {
      return criarConteudo(novoMapa, novoMundo, dados);
    },
    aplicar(prep: ConteudoJanela): void {
      aplicar(prep);
    },
    descartarConteudo(prep: ConteudoJanela): void {
      // DECISÃO: a janela descartada (previsão furada) entra na fila de ETAPAS,
      // não é solta na hora. Ela costuma ter pouco montado — as etapas viram
      // no-op —, mas quando a discordância acontece com a janela quase pronta
      // soltar tudo de uma vez era justamente o engasgo que a fila evita.
      prep.grupo.removeFromParent();
      filaDescarte.push({ passos: prep.passosDescarte(), proximo: 0 });
    },
    processarDescarte(orcamentoMs = 2): number {
      if (!filaDescarte.length) return 0;
      const t0 = performance.now();
      const { janelas, etapas } = executarDescarte(filaDescarte, orcamentoMs);
      const ms = performance.now() - t0;
      // O descarte é o único trabalho que fica para os quadros seguintes ao
      // shift; se um dia pesar, este log mostra (fora do quadro da troca). Antes
      // ele soltava no mínimo UMA janela por quadro; agora conta etapas.
      if (ms > 10) {
        console.log('GALAPAGO_DESCARTE', {
          janelas,
          etapas,
          restantes: filaDescarte.length,
          ms: Number(ms.toFixed(1)),
        });
      }
      return janelas;
    },
  };
  return cena;
}
