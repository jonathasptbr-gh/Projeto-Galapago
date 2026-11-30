/**
 * CENA DO MUNDO EM CHUNKS — a janela procedural no jogo de verdade.
 *
 * A cena exportada (`cena.json` + `buildWorld`) fica no caminho antigo
 * (`?mundo=antigo`). Aqui a janela de 80×80 células vira a cena rica do jogo:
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
import { criarGrama, type Grama } from './grama_view';
import { criarRelevo, type Relevo } from './relevo_view';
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
import { Mundo, SUPERFICIE, type ObjetoMapa, type Terrenos } from './sim/mundo';
import type { Vec2, Vec2i } from './sim/vec';
import type { Arvore } from './sim/natureza';
import folhagemJson from './data/folhagem.json';
import superficieJson from './data/superficie.json';
import camera3dJson from './data/camera3d.json';

const UNIDADE_POR_NIVEL = PISO_NIVEL_1;
/** Superfície do mar da cena (a mesma do GDD). */
const Y_MAR = 0.28;

/**
 * Densidade de árvores do JOGO (0,28): a janela do selo tem 658 árvores no
 * padrão da sim, e cada uma em chunks vira uma malha detalhada de ~4 mil
 * triângulos. A 0,28 sobram ~175 e o orçamento fechado (com a grama de ~400
 * mil triângulos) fica em ~1,20 M. Tufos, POIs e a vegetação dos testes
 * continuam no padrão (1); a mata reduzida é subconjunto determinístico.
 */
export const DENSIDADE_ARVORES_JOGO = 0.28;

/**
 * Sub-bosque do jogo: 0,7 da densidade do planejamento. Samambaia é a malha
 * mais cara do sub-bosque (800 tri) e a que mais pesa no orçamento; a 0,7 a
 * janela do selo fica com ~84 samambaias, ~158 sub-bosques, ~30 rochas e ~9
 * troncos caídos.
 */
export const DENSIDADE_SUB_BOSQUE_JOGO = 0.7;

/**
 * A vegetação do jogo: a MESMA lista para colisão, alvos, superfície,
 * partículas e cena (`main` e esta camada chamam esta função, não
 * `gerarVegetacao` direto). A redução é só de probabilidade de árvore; a mata
 * reduzida é subconjunto determinístico da padrão.
 */
export function gerarVegetacaoDaJanela(mapa: MapaGerado): VegetacaoMapa {
  return gerarVegetacao(mapa, mapa.semente, { densidade: DENSIDADE_ARVORES_JOGO });
}

/** Altura do plantio: o piso do nível 1 é 0,4; a grama nasce 2 cm abaixo. */
const Y_NIVEL_1 = PISO_NIVEL_1;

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

export interface CenaJanela extends World {
  readonly origem: [number, number];
  readonly vegetacao: VegetacaoMapa;
  /** Flora detalhada da janela (null quando o asset não veio e caiu na F6). */
  readonly flora: CenaFlora | null;
  /** Reconstrói terreno/vegetação/grama/mar para uma janela nova. */
  atualizar(mapa: MapaGerado, mundo: Mundo, vegetacao?: VegetacaoMapa): VegetacaoMapa;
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

function criarPois(mapa: MapaGerado, vegetacao: VegetacaoMapa): THREE.InstancedMesh {
  const geo = new THREE.CircleGeometry(1, 14);
  geo.rotateX(-Math.PI / 2);
  const mat = new THREE.MeshLambertMaterial({
    color: 0x8a6040,
    transparent: true,
    opacity: 0.6,
    depthWrite: false,
  });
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
  opcoes: OpcoesCenaJanela,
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
  const folhagem: UniformesFolhagem = criarFolhagem(folhagemJson);
  const oclusao: UniformesOclusao = criarOclusao(camera3dJson);

  // FLORA DETALHADA (cena antiga, 2026-11-30): asset separado de 2,2 MB,
  // buscado UMA vez (o `cena.json` de 8 MB continua só em `?mundo=antigo`).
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

  const geoMar = new THREE.PlaneGeometry(LARGURA_JANELA, ALTURA_JANELA);
  geoMar.rotateX(-Math.PI / 2);
  const mar = new THREE.Mesh(
    geoMar,
    new THREE.MeshLambertMaterial({
      transparent: true,
      opacity: 0.94,
      depthWrite: false,
    }),
  );
  mar.name = 'mar';
  mar.position.y = Y_MAR;
  mar.renderOrder = 1;
  mar.receiveShadow = false;
  mar.castShadow = false;
  conteudo.add(mar);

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

  let terreno: THREE.Mesh | null = null;
  let mata: MataGerada | null = null;
  let flora: CenaFlora | null = null;
  let floraLogada = false;
  let pois: THREE.InstancedMesh | null = null;
  let grama: Grama | null = null;
  let relevo: Relevo | null = null;
  let vegetacao: VegetacaoMapa = gerarVegetacaoDaJanela(mapa);
  let origem: [number, number] = [mapa.origem[0], mapa.origem[1]];
  let mundoAtual = mundo;

  const montar = (novoMapa: MapaGerado, novoMundo: Mundo, dados?: VegetacaoMapa): VegetacaoMapa => {
    const dadosJanela = dados ?? gerarVegetacaoDaJanela(novoMapa);
    origem = [novoMapa.origem[0], novoMapa.origem[1]];
    mundoAtual = novoMundo;
    (chao.uniforms.uChaoOrigem.value as THREE.Vector2).set(origem[0], origem[1]);
    (chao.uniforms.uChaoTam.value as THREE.Vector2).set(novoMapa.largura, novoMapa.altura);

    if (terreno) {
      conteudo.remove(terreno);
      terreno.geometry.dispose();
      terreno = null;
    }
    const t = construirTerreno(novoMundo, {
      origem,
      material: chaoMat,
      saia: false,
      fundo: false,
    });
    terreno = t.mesh;
    conteudo.add(terreno);

    if (relevo) {
      conteudo.remove(relevo.mesh);
      relevo.mesh.geometry.dispose();
      (relevo.mesh.material as THREE.Material).dispose();
      relevo = null;
    }
    relevo = criarRelevo(terreno, chao.uniforms, superficieJson, nuvens);
    conteudo.add(relevo.mesh);

    if (mata) {
      conteudo.remove(mata.grupo);
      descartarObjetos(mata.grupo);
      mata = null;
    }
    if (flora) {
      flora.descartar();
      flora = null;
    }
    const inicioFlora = performance.now();
    if (sistemaFlora) {
      // Uma InstancedMesh por malha do asset, matrizes em coordenada de MUNDO.
      // A geometria e os materiais são do sistema: sobrevivem ao shift.
      flora = sistemaFlora.montar(novoMapa, dadosJanela, {
        densidadeSubBosque: DENSIDADE_SUB_BOSQUE_JOGO,
      });
      conteudo.add(flora.grupo);
    } else {
      mata = construirMata(novoMundo, wind, folhagem, chao.uniforms, oclusao, {
        arvores: arvoresDaCena(dadosJanela),
        origem,
        rochas: false,
        troncosCaidos: false,
      });
      conteudo.add(mata.grupo);
    }
    const msFlora = performance.now() - inicioFlora;
    if (!floraLogada) {
      floraLogada = true;
      console.log('GALAPAGO_FLORA', {
        detalhada: Boolean(flora),
        arvores: flora?.plano.arvores ?? mata?.arvores ?? 0,
        subBosque: flora?.plano.subBosque ?? 0,
        malhas: flora?.plano.malhas.length ?? 0,
        drawCalls: flora?.drawCalls ?? 0,
        triangulos: flora?.triangulos ?? 0,
        ms: Number(msFlora.toFixed(1)),
      });
    }

    if (pois) {
      conteudo.remove(pois);
      descartarObjetos(pois);
      pois = null;
    }
    pois = criarPois(novoMapa, dadosJanela);
    conteudo.add(pois);

    if (grama) {
      conteudo.remove(grama.mesh);
      descartarObjetos(grama.mesh);
      grama.mascara.dispose();
      grama = null;
    }
    grama = criarGrama(novoMapa.celulas, chao.uniforms, superficieJson, nuvens, {
      niveis: novoMapa.alturas,
      yNivel1: Y_NIVEL_1,
    });
    grama.uniforms.uVentoTime = wind.time;
    grama.uniforms.uVentoDir = wind.dir;
    grama.uniforms.uVentoForca = wind.force;
    conteudo.add(grama.mesh);

    const materialMar = mar.material as THREE.MeshLambertMaterial;
    const velha = materialMar.map;
    materialMar.map = construirTexturaMar(novoMapa);
    materialMar.needsUpdate = true;
    velha?.dispose();
    mar.position.set(
      origem[0] + novoMapa.largura / 2,
      Y_MAR,
      origem[1] + novoMapa.altura / 2,
    );

    vegetacao = dadosJanela;
    return dadosJanela;
  };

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
    grama: grama as unknown as Grama,
    folhagem,
    oclusao,
    relevo: relevo ?? undefined,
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
      return flora;
    },
    get grupoConteudo(): THREE.Group {
      return conteudo;
    },
    atualizar(novoMapa: MapaGerado, novoMundo: Mundo, dados?: VegetacaoMapa): VegetacaoMapa {
      return montar(novoMapa, novoMundo, dados);
    },
  };
  return cena;
}
