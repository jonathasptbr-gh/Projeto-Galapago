import * as THREE from 'three';
import { CameraRig } from './controls';
import { Hud } from './hud';
import { Overlays } from './overlays';
import { PathView, comprimentoTraco, pontoEm } from './path_view';
import { WaterView } from './water_view';
import { Pipeline } from './render';
import { buildWorld, type World } from './world';
import { Ceu } from './ceu_view';
import { atualizarFolhagem } from './folhagem_view';
import { atualizarOclusao } from './oclusao_view';
import { Particulas, type ModoParticulas } from './particulas_view';
import { loadCena } from './data';
import type { Cena, Mundo as MundoDados } from './types';
import { Adversario } from './sim/adversario';
import { type Alvo, montar as montarAlvos, sincronizar as sincronizarAlvos } from './sim/alvos';
import { type Comando as ComandoCorpo, Corpo, type Defs } from './sim/corpo';
import { traduzir } from './sim/comandos';
import { fatorSensibilidade, Gestos, type EventoGesto } from './sim/gestos';
import { Mundo, type Terrenos } from './sim/mundo';
import { aguaMapa, ALTURA_NIVEL, X0, Z0 } from './sim/natureza';
import { passoTraco } from './sim/trajetoria';
import { v2, wrapPi, type Vec2 } from './sim/vec';
import { distanciaMinimaCameraAuto } from './sim/camera3d';
import { Clima, opcoesDeForcar, type EstadoClima, type OpcaoForcar } from './sim/clima';
import { Tempo, formatarHora } from './sim/tempo';
import { Vento } from './sim/vento';
import { Superficie, type CopaCenario } from './sim/superficie';
import type { MapaGerado } from './sim/mapa/janela';
import { ALTURA_JANELA, LARGURA_JANELA } from './sim/mapa/campo';
import { direcaoMaisProxima, GerenciadorJanela } from './sim/mapa/gerenciador';
import { origemDaBusca, sementeDaBusca } from './sim/mapa/semente';
import {
  alvosDaJanela,
  campoAguaDaJanela,
  celulaAdversario,
  celulaInicial,
  construirCenaJanela,
  copasParaParticulas,
  gerarVegetacaoDaJanela,
  mundoDaJanela,
  origemDoSelo,
  superficieDaJanela,
  type CenaJanela,
  type ConteudoJanela,
} from './mundo_chunks';
import type { DadosJanelaPreparados } from './sim/mapa/preparo';
import type { VegetacaoMapa } from './sim/mapa/vegetacao';
import acoesJson from './data/acoes.json';
import adversarioJson from './data/adversario.json';
import gestosJson from './data/gestos.json';
import ventoJson from './data/vento.json';
import aguaJson from './data/agua.json';
import calendarioJson from './data/calendario.json';
import climaJson from './data/clima.json';
import particulasJson from './data/particulas.json';
import terrenosJson from './data/terrenos.json';
import superficieJson from './data/superficie.json';

const FIXED = 1 / 60;
const PX = 32;
// Passo da superfície do chão (o mesmo 0,1 s do plano de clima).
const PASSO_SUPERFICIE = 0.1;
// Distância andada entre dois carimbos de pisada (unidades de mundo). O disco
// tem raio 0,26 (JSON): 0,30 ainda sobrepõe os carimbos, mas cada um é pequeno
// o bastante para a pegada ficar DISCRETA em vez de virar uma mancha larga.
const CARIMBO_PISADA = 0.3;
// A cena detalhada do Godot tem o topo do solo em y=0 (o mundo da sim usa
// níveis, mas o export já está no espaço visual local).
const GROUND_Y = 0;
const TERRENOS = terrenosJson as unknown as Terrenos;
const busca = new URLSearchParams(location.search);
/** Caminho antigo (cena exportada) só a pedido: `?mundo=antigo`. */
const mundoAntigo = busca.get('mundo') === 'antigo';

const canvas = document.getElementById('game') as HTMLCanvasElement;
const bar = document.getElementById('bar') as HTMLElement;
const pipeline = new Pipeline(canvas);
const scene = new THREE.Scene();
const rig = new CameraRig();
const hud = new Hud({
  onHostil: () => toggleHostil(),
  onPuloAuto: () => togglePuloAuto(),
  onCameraAuto: () => toggleCameraAuto(),
  onVelocidade: (v: number) => mudarVelocidade(v),
  onParticulas: () => cicloParticulas(),
  onClimaForcado: () => cicloClima(),
  onRecord: () => gravarDados(),
  onCopy: () => copiarRegistro(),
});
pipeline.setOutline(false);

let cena: Cena | null = null;
let world: World | null = null;
let cenaJanela: CenaJanela | null = null;
let mundo: Mundo | null = null;
let gerente: GerenciadorJanela | null = null;
let mapaJanela: MapaGerado | null = null;

/**
 * PRÉ-CONSTRUÇÃO DA JANELA SEGUINTE (2026-12-01).
 *
 * O shift síncrono custava ~0,5–1,5 s: mapa, vegetação, campos da grama
 * (~40% do custo), semeio e malhas, tudo no mesmo quadro. Agora, quando o corpo
 * chega a 32 células da borda (~5,5 s no sprint), um Worker prepara os dados
 * puros da próxima janela e a cena monta o conteúdo escondido em etapas de
 * ~5 ms por quadro. No cruzamento da borda a troca é só de ponteiros: nada de
 * geometria nasce no quadro do shift.
 *
 * O caminho síncrono continua existindo como fallback (previsão errada, worker
 * indisponível, teletransporte): o jogo nunca depende da pré-construção para
 * andar.
 */
interface PrefetchJanela {
  origem: [number, number];
  fase: 'pedido' | 'dados' | 'cena' | 'pronto';
  id: number;
  pedidoEm: number;
  workerMs: number;
  dados: DadosJanelaPreparados | null;
  mapa: MapaGerado | null;
  vegetacao: VegetacaoMapa | null;
  mundo: Mundo | null;
  superficie: Superficie | null;
  agua: ReturnType<typeof campoAguaDaJanela> | null;
  conteudo: ConteudoJanela | null;
  msDados: number;
  msTotal: number;
}
let prefetch: PrefetchJanela | null = null;
let prefetchId = 0;
let prefetchWorker: Worker | null = null;
let prefetchWorkerFalhou = false;
/** Quadros seguidos em que a previsão discorda da janela já preparada. */
let prefetchDiscordancia = 0;
/** Para qual origem foi contada a discordância (evita somar alvos alternados). */
let prefetchDiscordanciaAlvo: string | null = null;
/**
 * Quantas células de antecedência a pré-construção começa, medidas do disparo
 * de borda (o shift acontece a 16 da borda).
 *
 * 32 → 40 (2026-11-30): dentro de 80×80 a maior distância possível entre o
 * corpo e o disparo de QUALQUER eixo é 24 (o miolo). Com 40, todo ponto da
 * janela tem um eixo ao alcance, então mesmo PARADO (`direcaoMaisProxima`)
 * existe um lado para preparar; com 32 a borda chegava sem preparo em parte dos
 * casos e o shift caía no caminho síncrono (0,5–1,5 s de engasgo).
 */
const PREFETCH_DISTANCIA = 40;
/** Orçamento de trabalho da cena por quadro durante a pré-construção. */
const PREFETCH_ORCAMENTO_MS = 5;
/**
 * Canto de MUNDO da janela: o `main` soma isto às posições locais (px) da
 * `Mundo`. No caminho antigo vale o canto fixo do mapa NATUREZA; no novo, a
 * origem do `GerenciadorJanela` e ela muda a cada deslocamento.
 */
let origemMundo: Vec2 = { x: X0, y: Z0 };
let corpo: Corpo | null = null;
let adv: Adversario | null = null;
let alvos: Alvo[] = [];
let gestos: Gestos | null = null;
let overlays: Overlays | null = null;
let vento: Vento | null = null;
let agua: ReturnType<typeof aguaMapa> | null = null;
let aguaAcc = 0;
let superficie: Superficie | null = null;
let superficieAcc = 0;
let ultimoCarimbo: Vec2 | null = null;
/** Posição da criatura no quadro anterior: mede a velocidade real da marcha. */
const posAnterior: Vec2 = { x: 0, y: 0 };
/** Velocidade da marcha suavizada (px/s): o passo fixo não cai todo quadro. */
let velMarcha = 0;
let waterView: WaterView | null = null;
let pathView: PathView | null = null;
let advView: THREE.Group | null = null;
let advMat: THREE.MeshStandardMaterial | null = null;
let last = performance.now();
let acc = 0;
let time = 0;
let fpsAcc = 0;
let fpsFrames = 0;
let tracoStarted = false;
let gestoPontosMundo: Vec2[] = [];
let gestoIndice = 0;
let gestoCorpoInicio: Vec2 = v2(0, 0);
let lastFps = 60;

/**
 * PAINEL DE DIAGNÓSTICO (`?debug=1`) — números na tela, sem console no celular.
 *
 * Existe para separar três causas de FPS caindo que se parecem (2026-11-30):
 * - `geo`/`tex`/`prog` SUBINDO a cada shift → vazamento de recurso;
 * - `tri` SUBINDO conforme o bioma → densidade da janela (floresta/serra);
 * - tudo estável e o fps caindo → térmica do aparelho.
 *
 * `shift` é o ms do último `atualizarJanela`, `n` quantos shifts já houve e
 * `pref` a fase da pré-construção (`—` quando não há). `traco perdidos` conta os
 * pontos que o teto do traço rejeitou — é o número para calibrar o limite no
 * aparelho.
 */
let painelDebug: HTMLPreElement | null = null;
let ultimoShiftMs = 0;
let deslocamentos = 0;
let pontosPerdidos = 0;

/**
 * SHIFT PENDENTE (2026-11-30). Quando o corpo chega à borda e a janela seguinte
 * ainda NÃO está montada, o jogo não reconstrói mais no mesmo quadro: o shift
 * fica pendente com a origem que ele vai ter, a `Mundo` atual (que ainda cobre
 * 16 células à frente) segura o corpo, e a pré-construção aponta para ESTA
 * janela. Era o caminho síncrono (campos + grama no fio principal, 0,5–1,5 s)
 * que o operador sentia como "travada" a cada troca.
 */
let janelaPendente: { origemX: number; origemZ: number } | null = null;
/** Quantas vezes um shift teve de esperar conteúdo (uma por origem). */
let adiamentos = 0;

/** Últimos shifts fechados, para o relatório de teste (`GALAPAGO_JANELA`). */
const shiftLog: Array<Record<string, unknown>> = [];
const MAX_LOG = 12;

/** Bundle que está rodando (`index-xxxx.js`): identifica a build testada. */
const BUILD = (() => {
  const src = document.querySelector('script[type="module"]')?.getAttribute('src') ?? '';
  return src.split('/').pop() || 'dev';
})();

function registrarShift(dados: Record<string, unknown>): void {
  shiftLog.push({ t: Math.round(performance.now()), ...dados });
  if (shiftLog.length > MAX_LOG) shiftLog.shift();
}

/** Quadros acima de 50 ms: o relatório mostra o que estava acontecendo neles. */
const quadrosLentos: Array<Record<string, unknown>> = [];

function registrarQuadroLento(ms: number): void {
  quadrosLentos.push({
    t: Math.round(performance.now()),
    ms: Number(ms.toFixed(1)),
    pref: prefetch?.fase ?? null,
    pendente: janelaPendente ? [janelaPendente.origemX, janelaPendente.origemZ] : null,
    desenhando: !!gestos?.desenhando(),
  });
  if (quadrosLentos.length > MAX_LOG) quadrosLentos.shift();
}

function criarPainelDebug(): void {
  if (new URLSearchParams(location.search).get('debug') !== '1') return;
  const el = document.createElement('pre');
  el.id = 'debug';
  el.style.cssText = [
    'position:fixed',
    'left:8px',
    'bottom:8px',
    'margin:0',
    'padding:6px 8px',
    'z-index:60',
    'font:11px/1.35 ui-monospace,monospace',
    'color:#fff',
    'background:rgba(0,0,0,.55)',
    'border-radius:6px',
    'white-space:pre',
    'pointer-events:none',
    'text-shadow:0 1px 2px #000',
  ].join(';');
  document.body.appendChild(el);
  painelDebug = el;
}

function atualizarPainelDebug(): void {
  if (!painelDebug) return;
  const info = pipeline.renderer.info;
  const { calls, triangles } = pipeline.getStats();
  const tri =
    triangles >= 1e6 ? `${(triangles / 1e6).toFixed(2)}M` : `${Math.round(triangles / 1000)}k`;
  const fase = prefetch ? prefetch.fase : '—';
  const worker = prefetch && prefetch.workerMs > 0 ? ` ${Math.round(prefetch.workerMs)}ms` : '';
  painelDebug.textContent = [
    `fps ${lastFps.toFixed(1)}  tri ${tri}  calls ${calls}`,
    `geo ${info.memory.geometries}  tex ${info.memory.textures}  prog ${info.programs?.length ?? 0}`,
    `shift ${ultimoShiftMs.toFixed(1)}ms  n ${deslocamentos}  pref ${fase}${worker}`,
    `janela ${origemMundo.x},${origemMundo.y}  traco perdidos ${pontosPerdidos}`,
  ].join('\n');
}
let cameraAuto = localStorage.getItem('galapago-camera-auto') !== '0';
let cameraAutoDelay = 0;
const CAMERA_AUTO_DELAY = 0.7;
/** Máximo da distância mínima do giro automático (altura 25). */
const CAMERA_AUTO_MIN_DIST = distanciaMinimaCameraAuto(25);
let tempo: Tempo | null = null;
let clima: Clima | null = null;
let climaAgora: EstadoClima | null = null;
let climaForcado = 0;
let opcoesClima: OpcaoForcar[] = [];
let ceu: Ceu | null = null;
let particulas: Particulas | null = null;
let modoParticulas: ModoParticulas =
  (localStorage.getItem('galapago-particulas') as ModoParticulas | null) ?? 'auto';
let velocidade = Math.max(
  1,
  Math.min(1000, Number(localStorage.getItem('galapago-velocidade') ?? '1') || 1)
);

const pointers = new Map<number, Vec2>();
let pinching = false;
let pinchStart = 0;
let pinchHeight = 25;
let barDrag = false;
let barX = 0;

function nowMs(): number {
  return performance.now();
}

function localDe(q: Vec2): Vec2 {
  return { x: origemMundo.x + q.x / PX, y: origemMundo.y + q.y / PX };
}

/** Ponto local (px da sim) no formato `{x, z}` das vistas de cena. */
function paraCena(q: Vec2): { x: number; z: number } {
  const l = localDe(q);
  return { x: l.x, z: l.y };
}

/**
 * Altura do chão em unidades de MUNDO. No caminho antigo o topo do mapa está em
 * y=0 (o export do Godot); na janela procedural cada célula tem o seu nível.
 */
/** Quantas células da borda da `Mundo` ainda deixam o shift adiado. */
const BORDA_ESPERA_CELULAS = 2;

/**
 * O corpo está a `BORDA_ESPERA_CELULAS` (ou menos) da borda da `Mundo`? É o
 * ponto em que adiar o shift deixaria de ser invisível: a `Mundo` já barra o
 * passo ali, então é hora do último recurso síncrono.
 */
function naBordaDaMundo(localX: number, localZ: number): boolean {
  return (
    localX <= BORDA_ESPERA_CELULAS ||
    localZ <= BORDA_ESPERA_CELULAS ||
    localX >= LARGURA_JANELA - BORDA_ESPERA_CELULAS ||
    localZ >= ALTURA_JANELA - BORDA_ESPERA_CELULAS
  );
}

function alturaChaoEm(l: { x: number; z: number }): number {
  if (!mundo || !mapaJanela) return GROUND_Y;
  const c = {
    x: Math.floor(l.x - origemMundo.x),
    y: Math.floor(l.z - origemMundo.y),
  };
  if (!mundo.dentro(c)) return 0.28;
  return mundo.altura(c) * ALTURA_NIVEL;
}

/**
 * Converte um ponto de tela do chão em ponto de MUNDO (px da sim).
 *
 * `null` quando o raio da câmera não corta o plano do chão (dedo acima do
 * horizonte). Antes a função devolvia a posição do CORPO nesse caso, e era isso
 * que fabricava o salto do traço na troca de janela (2026-11-30): um evento sem
 * projeção virava um delta de tela inteira. Quem chama decide o que fazer com o
 * buraco — `pontosMundo` filtra, o traço do gesto PULA o ponto.
 */
function mundoDeTela(p: Vec2): Vec2 | null {
  const rect = canvas.getBoundingClientRect();
  const base = corpo ? localDe(corpo.pos) : null;
  const altura = base ? alturaChaoEm({ x: base.x, z: base.y }) : 0;
  const local = rig.screenToGround(p.x, p.y, rect, altura);
  if (!local) return null;
  return { x: (local.x - origemMundo.x) * PX, y: (local.z - origemMundo.y) * PX };
}

function pontosMundo(screen: Vec2[]): Vec2[] {
  const out: Vec2[] = [];
  for (const p of screen) {
    const mundo = mundoDeTela(p);
    if (mundo) out.push(mundo);
  }
  return out;
}

/**
 * Teto de um passo do traço, em px de mundo: 96 px = 3 células. Um arrasto
 * legítimo anda poucos px de mundo por evento (o ganho de 2× no máximo
 * dobra); o que passa disto é projeção que falhou, não dedo rápido.
 */
const LIMITE_PASSO_TRACO_PX = 96;

/**
 * Traço FIXO no chão: cada novo ponto de tela entra como DELTA de mundo a partir
 * do ponto anterior. O primeiro ponto nasce no corpo, não no dedo. Como a
 * câmera acompanha o animal, converter a tela absoluta a cada quadro moveria o
 * traço; acumular os deltas mantém o desenho parado no chão.
 *
 * Ponto de tela sem projeção no chão é PULADO (o índice avança mesmo assim, para
 * o ponto não ser reprocessado a cada quadro), e passo acima do limite também:
 * os dois eram o "vai e vem" enorme ao atravessar a borda da janela.
 */
function pontosMundoGest(): Vec2[] {
  if (!gestos) return [];
  const screen = gestos.pontos();
  while (gestoIndice < screen.length) {
    const i = gestoIndice;
    let world: Vec2;
    if (i === 0) {
      world = { ...gestoCorpoInicio };
    } else {
      const a = mundoDeTela(screen[i - 1]);
      const b = mundoDeTela(screen[i]);
      if (!a || !b) {
        gestoIndice = i + 1;
        pontosPerdidos++;
        continue;
      }
      const last = gestoPontosMundo[gestoPontosMundo.length - 1] ?? gestoCorpoInicio;
      // SENSIBILIDADE POR DIREÇÃO (2026-11-30): o delta de TELA decide o ganho
      // (2× para os lados e para baixo, 1× para cima) e ele multiplica o delta
      // de mundo. No retrato, o traço lateral e o para baixo param de morrer na
      // borda antes de a câmera girar.
      const ganho = fatorSensibilidade(
        screen[i].x - screen[i - 1].x,
        screen[i].y - screen[i - 1].y
      );
      const passo = passoTraco(last, a, b, ganho, LIMITE_PASSO_TRACO_PX);
      if (!passo) {
        gestoIndice = i + 1;
        pontosPerdidos++;
        continue;
      }
      world = passo;
    }
    gestoPontosMundo.push(world);
    gestoIndice = i + 1;
  }
  return gestoPontosMundo;
}

function snapshot(): string {
  const now = new Date().toISOString();
  const body = corpo
    ? {
        pos: [Number(corpo.pos.x.toFixed(2)), Number(corpo.pos.y.toFixed(2))],
        camada: corpo.camada,
        emRota: corpo.emRota(),
        rotaT: Number(corpo.rotaT.toFixed(1)),
        totalRota: Number(corpo.totalRota.toFixed(1)),
        energia: Number(corpo.energia.toFixed(3)),
        carga: Number(corpo.carga().toFixed(3)),
        carregando: corpo.carregando(),
        miraFinalId: corpo.miraFinalId,
      }
    : null;
  const enemy = adv
    ? {
        pos: [Number(adv.pos.x.toFixed(2)), Number(adv.pos.y.toFixed(2))],
        hostil: adv.hostil,
        estado: adv.estadoAtual(),
        acao: adv.acaoAtual(),
        preparando: adv.preparando(),
        oculto: adv.oculto(),
      }
    : null;
  const camera = { altura: Number(rig.height.toFixed(2)), yaw: Number(rig.yaw.toFixed(3)) };
  const t = tempo?.estado() ?? null;
  const relogio = t
    ? {
        dia_no_ano: t.diaNoAno,
        estacao: t.nomeEstacao,
        hora: Number(t.hora.toFixed(2)),
        velocidade: tempo?.velocidade ?? 1,
        lua: t.nomeFaseLua,
        iluminacao_lua: Number(t.iluminacaoLua.toFixed(3)),
        luz_solar: Number(t.luzSolar.toFixed(3)),
        elevacao_sol: Number(t.elevacaoSol.toFixed(1)),
      }
    : null;
  return JSON.stringify(
    {
      app: 'galapago-port',
      versao: 'web-0.1.0',
      build: BUILD,
      gerado_em: now,
      fps: Number(lastFps.toFixed(1)),
      cena: cena ? 'detalhada' : 'chunks',
      debug: {
        fps: Number(lastFps.toFixed(1)),
        triangulos: pipeline.getStats().triangles,
        chamadas: pipeline.getStats().calls,
        geometrias: pipeline.renderer.info.memory.geometries,
        texturas: pipeline.renderer.info.memory.textures,
        programas: pipeline.renderer.info.programs?.length ?? 0,
        ultimo_shift_ms: Number(ultimoShiftMs.toFixed(1)),
        deslocamentos,
        adiamentos,
        pendente: janelaPendente ? [janelaPendente.origemX, janelaPendente.origemZ] : null,
        pref: prefetch ? { fase: prefetch.fase, worker_ms: Math.round(prefetch.workerMs) } : null,
        traco_perdidos: pontosPerdidos,
      },
      shifts: shiftLog,
      quadros_lentos: quadrosLentos,
      janela: mapaJanela
        ? {
            origem: mapaJanela.origem,
            semente: mapaJanela.semente,
            largura: mapaJanela.largura,
            altura: mapaJanela.altura,
          }
        : null,
      corpo: body,
      adversario: enemy,
      alvos: alvos.length,
      camera,
      cameraAuto,
      particulas: modoParticulas,
      clima_forcado: clima?.forcado ?? null,
      tempo: relogio,
      clima: climaAgora
        ? {
            tipo: climaAgora.tipo,
            rotulo: climaAgora.rotulo,
            nuvens: Number(climaAgora.nuvens.toFixed(2)),
            chuva: Number(climaAgora.chuva.toFixed(2)),
            neve: Number(climaAgora.neve.toFixed(2)),
            vento: Number(climaAgora.vento.toFixed(2)),
            neblina: Number(climaAgora.neblina.toFixed(2)),
            temperatura: Number(climaAgora.temperatura.toFixed(1)),
          }
        : null,
    },
    null,
    2
  );
}

function gravarDados(): void {
  const blob = new Blob([snapshot()], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `galapago-teste-${new Date().toISOString().replace(/[:.]/g, '-')}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

async function copiarRegistro(): Promise<void> {
  const text = snapshot();
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    document.execCommand('copy');
    ta.remove();
  }
}

function processar(evs: EventoGesto[]): void {
  if (!corpo || !mundo) return;
  for (const ev of evs) {
    if (ev.gesto === 'trajetoria') {
      const pts = pontosMundoGest();
      if (pts.length >= 2) {
        corpo.tracar(pts, mundo, !tracoStarted, alvos);
        corpo.finalizarRota(alvos);
      }
      tracoStarted = false;
      continue;
    }
    const pm = pontosMundo(ev.pontos);
    const cmd = traduzir({ ...ev, pontos_mundo: pm, alvo: pm[pm.length - 1] ?? corpo.pos }, gestosJson.mapa);
    if (!cmd) continue;
    corpo.comandar(cmd as ComandoCorpo, mundo, alvos);
  }
}

/**
 * Altura do caminho sobre o chão no ponto: 0,02 fixo mais a neve do splat. A
 * casca de relevo levanta até 0,22 (e a vala só afunda onde a trilha é
 * repetida), então o pontilhado e o marcador têm de subir com ela — antes
 * ficavam em y fixo e sumiam embaixo do branco (2026-11-30).
 */
function alturaCaminho(l: { x: number; z: number }): number {
  // O `PathView` soma +0,09 ao valor; a base do terreno entra aqui para o
  // caminho não ficar enterrado no mundo em chunks (no antigo a base é 0).
  const base = alturaChaoEm(l);
  return base + (superficie ? 0.02 + 0.26 * superficie.amostrar(l.x, l.z).neve : 0);
}

function livePath(): void {
  if (!corpo || !mundo || !gestos || !world) return;
  if (gestos.desenhando()) {
    const pts = pontosMundoGest();
    if (pts.length >= 2) {
      corpo.tracar(pts, mundo, !tracoStarted, alvos);
      tracoStarted = true;
    }
  }
  if (corpo.emRota() || gestos.desenhando()) {
    pathView?.update(
      corpo.traco,
      corpo.tracoT,
      paraCena,
      alturaCaminho
    );
  } else {
    pathView?.update(
      [],
      0,
      paraCena,
      alturaCaminho
    );
  }
}

/** Escreve semente e canto da janela na URL (o link reconstrói o mesmo mundo). */
function atualizarUrl(): void {
  if (!gerente) return;
  const url = new URL(location.href);
  url.searchParams.set('semente', String(gerente.semente));
  url.searchParams.set('x', String(gerente.origem[0]));
  url.searchParams.set('z', String(gerente.origem[1]));
  history.replaceState(null, '', url);
}

/**
 * Rebase de TUDO o que é LOCAL (px) quando a janela anda. O mundo não anda: a
 * cena é desenhada em coordenada de mundo (origem + local), então o mesmo
 * ponto continua no mesmo lugar e a câmera não pula.
 */
function rebasearJanela(dx: number, dz: number): void {
  if (!corpo || !adv) return;
  corpo.rebasear(dx * PX, dz * PX);
  adv.rebasear(dx * PX, dz * PX);
  posAnterior.x -= dx * PX;
  posAnterior.y -= dz * PX;
  for (const p of gestoPontosMundo) {
    p.x -= dx * PX;
    p.y -= dz * PX;
  }
  gestoCorpoInicio.x -= dx * PX;
  gestoCorpoInicio.y -= dz * PX;
  ultimoCarimbo = null;
}

/** Alvos da janela nova; a mira que saiu da janela é limpa. */
function refazerAlvos(nova: MapaGerado, vegetacao: VegetacaoMapa): void {
  if (!corpo || !adv || !mundo) return;
  alvos = montarAlvos(
    alvosDaJanela(nova.origem, vegetacao, nova.largura, nova.altura),
    [adv],
    mundo
  );
  const mirado = corpo.miraFinalId;
  if (mirado && !alvos.some((a) => a.id === mirado)) corpo.miraFinalId = '';
}

// --- pré-construção da janela seguinte -------------------------------------

/** Liga o Worker do preparo. Falha de Worker não quebra o jogo: cai no sync. */
function iniciarPrefetch(): void {
  if (prefetchWorker || prefetchWorkerFalhou) return;
  try {
    prefetchWorker = new Worker(new URL('./prefetch_worker.ts', import.meta.url), {
      type: 'module',
    });
    prefetchWorker.onmessage = (ev: MessageEvent<{ id: number; dados: DadosJanelaPreparados; ms: number }>) => {
      const tMsg = performance.now();
      const resposta = ev.data;
      if (!prefetch || prefetch.fase !== 'pedido' || resposta.id !== prefetch.id) return;
      prefetch.dados = resposta.dados;
      prefetch.workerMs = resposta.ms;
      prefetch.fase = 'dados';
      const msMsg = performance.now() - tMsg;
      if (msMsg > 20) console.log('GALAPAGO_TAREFA', { onde: 'worker_msg', ms: Number(msMsg.toFixed(1)) });
    };
    prefetchWorker.onerror = (ev) => {
      prefetchWorkerFalhou = true;
      prefetchWorker?.terminate();
      prefetchWorker = null;
      console.warn('GALAPAGO_PREFETCH_ERRO', ev.message ?? 'worker falhou');
    };
  } catch (err) {
    prefetchWorkerFalhou = true;
    console.warn('GALAPAGO_PREFETCH_ERRO', err instanceof Error ? err.message : String(err));
  }
}

/** Joga fora a janela preparada (direção mudou, borda deixou de ser próxima). */
function descartarPrefetch(): void {
  if (!prefetch) return;
  if (prefetch.conteudo) cenaJanela?.descartarConteudo(prefetch.conteudo);
  prefetch = null;
}

/**
 * Avança a pré-construção um pouco por quadro. Enquanto o corpo está a mais de
 * `PREFETCH_DISTANCIA` células de qualquer borda não há nada a preparar; ao se
 * aproximar, a janela que VAI valer é prevista por `gerente.aproximacao` (a
 * mesma regra do shift) e o trabalho é fatiado:
 *
 * 1. Worker: mapa + vegetação + campos + matrizes da grama (~fora do quadro);
 * 2. principal, uma vez: `Mundo`, `Superficie` e campo de água (~10 ms medidos);
 * 3. principal, em etapas de ~5 ms: terreno (25 chunks), flora, grama, POIs, mar.
 *
 * Se a direção mudar, a previsão muda e tudo é refeito; nada disso mexe na
 * janela que está na tela.
 */
function atualizarPrefetch(): void {
  if (!gerente || !corpo || !cenaJanela || !mundo || !mapaJanela) return;
  const tPrefetch = performance.now();
  const localX = corpo.pos.x / PX;
  const localZ = corpo.pos.y / PX;
  // A direção do ÚLTIMO quadro (px → células): andando, é ela que diz para qual
  // borda o corpo vai e evita preparar a errada.
  const dir = {
    x: (corpo.pos.x - posAnterior.x) / PX,
    z: (corpo.pos.y - posAnterior.y) / PX,
  };
  // PARADO (2026-11-30): a direção do último quadro é zero e antes não havia
  // preparo nenhum — a borda chegava com o jogo no caminho síncrono. No lugar
  // do zero, aponta para o eixo cujo disparo de borda está mais perto; andando,
  // a direção real continua mandando (ela evita preparar a borda errada).
  const parado = Math.hypot(dir.x, dir.z) < 1e-4;
  const direcao = parado
    ? direcaoMaisProxima(
        gerente.origem[0],
        gerente.origem[1],
        localX,
        localZ,
        16,
        PREFETCH_DISTANCIA
      )
    : dir;
  // Com o shift PENDENTE o alvo não é previsão: é a janela que o jogo está
  // esperando para trocar. É ela que precisa ficar pronta primeiro.
  const alvo = janelaPendente
    ? {
        origem: [janelaPendente.origemX, janelaPendente.origemZ] as [number, number],
        dx: janelaPendente.origemX - gerente.origem[0],
        dz: janelaPendente.origemZ - gerente.origem[1],
      }
    : gerente.aproximacao(localX, localZ, PREFETCH_DISTANCIA, 16, direcao);
  const perto = alvo.dx !== 0 || alvo.dz !== 0;

  /** A janela preparada ainda serve para a posição atual? */
  const aindaPerto = (): boolean => {
    if (!prefetch) return false;
    const ddx = prefetch.origem[0] - gerente!.origem[0];
    const ddz = prefetch.origem[1] - gerente!.origem[1];
    const oeste = localX - 16;
    const leste = LARGURA_JANELA - 16 - localX;
    const norte = localZ - 16;
    const sul = ALTURA_JANELA - 16 - localZ;
    const folga = PREFETCH_DISTANCIA + 4;
    if (ddx > 0 && leste > folga) return false;
    if (ddx < 0 && oeste > folga) return false;
    if (ddz > 0 && sul > folga) return false;
    if (ddz < 0 && norte > folga) return false;
    return true;
  };

  if (
    prefetch &&
    prefetch.fase === 'pedido' &&
    performance.now() - prefetch.pedidoEm > 15000
  ) {
    // Worker travado/perdido: solta o pedido e deixa uma próxima tentativa.
    console.warn('GALAPAGO_PREFETCH_ERRO', 'pedido sem resposta em 15 s');
    descartarPrefetch();
    return;
  }

  if (!perto) {
    // Sem lado a preparar (empate no miolo ou borda do mundo): mantém o que já
    // está perto da borda e descarta só quando o corpo realmente se afastou.
    if (prefetch && !aindaPerto()) descartarPrefetch();
    if (!prefetch) return;
  } else if (prefetch && (prefetch.origem[0] !== alvo.origem[0] || prefetch.origem[1] !== alvo.origem[1])) {
    if (janelaPendente) {
      // Com shift PENDENTE o alvo é certo e urgente: não há o que esperar dos
      // 60 quadros que existem só para o vagar da autonomia. Troca já.
      descartarPrefetch();
      prefetchDiscordancia = 0;
      prefetchDiscordanciaAlvo = null;
    } else if (prefetch.fase === 'pronto' && aindaPerto()) {
      // Já pronta e ainda perto da borda dela: o vagar da autonomia troca a
      // direção por alguns quadros, mas a janela continua valendo. Não joga fora.
      prefetchDiscordancia = 0;
      prefetchDiscordanciaAlvo = null;
      return;
    } else {
      // Ainda montando: só descarta quando o MESMO alvo novo se sustenta por
      // 60 quadros (~1 s). Alvos alternados não somam (o vagar oscila).
      const chave = `${alvo.origem[0]},${alvo.origem[1]}`;
      if (prefetchDiscordanciaAlvo === chave) prefetchDiscordancia++;
      else {
        prefetchDiscordanciaAlvo = chave;
        prefetchDiscordancia = 1;
      }
      if (prefetchDiscordancia < 60) return;
      descartarPrefetch();
      prefetchDiscordancia = 0;
      prefetchDiscordanciaAlvo = null;
    }
  } else {
    prefetchDiscordancia = 0;
    prefetchDiscordanciaAlvo = null;
  }

  if (!prefetch) {
    if (!prefetchWorker || prefetchWorkerFalhou) return;
    prefetchDiscordancia = 0;
    const id = ++prefetchId;
    prefetch = {
      origem: [alvo.origem[0], alvo.origem[1]],
      fase: 'pedido',
      id,
      pedidoEm: performance.now(),
      workerMs: 0,
      dados: null,
      mapa: null,
      vegetacao: null,
      mundo: null,
      superficie: null,
      agua: null,
      conteudo: null,
      msDados: 0,
      msTotal: 0,
    };
    prefetchWorker.postMessage({
      id,
      origemX: alvo.origem[0],
      origemZ: alvo.origem[1],
      semente: gerente.semente,
    });
    return;
  }

  if (prefetch.fase === 'dados' && prefetch.dados) {
    const t = performance.now();
    const dados = prefetch.dados;
    prefetch.mapa = dados.mapa;
    prefetch.vegetacao = dados.vegetacao;
    prefetch.mundo = mundoDaJanela(dados.mapa, TERRENOS, dados.vegetacao);
    prefetch.superficie = superficieDaJanela(dados.mapa, dados.vegetacao);
    prefetch.agua = campoAguaDaJanela(dados.mapa, aguaJson);
    prefetch.msDados = performance.now() - t;
    prefetch.conteudo = cenaJanela.preparar(dados.mapa, prefetch.mundo, {
      vegetacao: dados.vegetacao,
      campos: dados.campos,
      grama: dados.grama,
    });
    prefetch.fase = 'cena';
  }

  if (prefetch.fase === 'cena' && prefetch.conteudo) {
    const tPasso = performance.now();
    const terminou = prefetch.conteudo.passo(PREFETCH_ORCAMENTO_MS);
    const msPasso = performance.now() - tPasso;
    if (msPasso > 20) console.log('GALAPAGO_TAREFA', { onde: 'passo', ms: Number(msPasso.toFixed(1)), jobs: prefetch.conteudo.progresso });
    if (terminou) {
      prefetch.fase = 'pronto';
      prefetch.msTotal = performance.now() - prefetch.pedidoEm;
      console.log('GALAPAGO_PREFETCH', {
        origem: prefetch.origem,
        atual: [mapaJanela.origem[0], mapaJanela.origem[1]],
        workerMs: Number(prefetch.workerMs.toFixed(1)),
        dadosMs: Number(prefetch.msDados.toFixed(1)),
        cenaMs: prefetch.conteudo.medicao.totalMs,
        cenaEtapas: {
          terreno: prefetch.conteudo.medicao.terrenoMs,
          relevo: prefetch.conteudo.medicao.relevoMs,
          flora: prefetch.conteudo.medicao.floraMs,
          grama: prefetch.conteudo.medicao.gramaMs,
          pois: prefetch.conteudo.medicao.poisMs,
          mar: prefetch.conteudo.medicao.marMs,
        },
        totalMs: Number(prefetch.msTotal.toFixed(1)),
      });
    }
  }
  const msPrefetch = performance.now() - tPrefetch;
  if (msPrefetch > 20) console.log('GALAPAGO_TAREFA', { onde: 'prefetch_frame', ms: Number(msPrefetch.toFixed(1)) });
}

/**
 * STREAMING (mundo em chunks): a janela anda quando o corpo chega a 16 células
 * de uma borda. A `Mundo` é regenerada e TODA posição local é rebaseada — corpo,
 * adversário, traço, rota, marcas, tiros, depósitos e o buffer de gesto. O lobo,
 * o clima, a câmera e o HUD NÃO são recriados; a cena troca só o conteúdo da
 * janela (terreno, flora, grama, mar, POIs).
 *
 * Caminho normal: a janela seguinte já foi montada escondida (pré-construção) e
 * a troca só APLICA o conteúdo. Fallback: reconstrói tudo aqui, como na F6.
 */
function atualizarJanela(): void {
  if (mundoAntigo || !gerente || !corpo || !adv || !world) return;
  if (!mapaJanela) return;
  const inicioTroca = performance.now();
  const localX = corpo.pos.x / PX;
  const localZ = corpo.pos.y / PX;
  const prevista = gerente.prever(localX, localZ);
  if (!prevista.mudou) {
    janelaPendente = null;
    return;
  }

  // --- caminho da pré-construção: só troca o que já está pronto ----------
  if (
    prefetch &&
    prefetch.fase === 'pronto' &&
    prefetch.conteudo &&
    prefetch.mapa &&
    prefetch.vegetacao &&
    prefetch.mundo &&
    prefetch.superficie &&
    prefetch.agua &&
    prefetch.origem[0] === prevista.origemX &&
    prefetch.origem[1] === prevista.origemZ &&
    gerente.aplicarPrevisto(prefetch.mapa, localX, localZ)
  ) {
    const nova = prefetch.mapa;
    const novoMundo = prefetch.mundo;
    const vegetacao = prefetch.vegetacao;
    const conteudoPronto = prefetch.conteudo;
    const [dx, dz] = gerente.deslocamento;

    const tRebase = performance.now();
    rebasearJanela(dx, dz);
    origemMundo = { x: nova.origem[0], y: nova.origem[1] };
    mundo = novoMundo;
    mapaJanela = nova;
    superficie = prefetch.superficie;
    agua = prefetch.agua;
    const msRebase = performance.now() - tRebase;

    const tAlvos = performance.now();
    refazerAlvos(nova, vegetacao);
    const msAlvos = performance.now() - tAlvos;

    const tCena = performance.now();
    cenaJanela?.aplicar(conteudoPronto);
    const msCena = performance.now() - tCena;

    const tCopas = performance.now();
    particulas?.definirCopas(copasParaParticulas(vegetacao));
    atualizarUrl();
    const msCopas = performance.now() - tCopas;

    const msTotal = performance.now() - inicioTroca;
    ultimoShiftMs = msTotal;
    deslocamentos++;
    janelaPendente = null;
    registrarShift({
      origem: [nova.origem[0], nova.origem[1]],
      ms: Number(msTotal.toFixed(1)),
      prefetch: true,
      adiado: false,
      worker: Math.round(prefetch.workerMs),
      cena: conteudoPronto.medicao.totalMs,
    });
    console.log('GALAPAGO_JANELA', {
      origem: origemMundo,
      deslocamento: [dx, dz],
      corpo: [Number(corpo.pos.x.toFixed(1)), Number(corpo.pos.y.toFixed(1))],
      alvos: alvos.length,
      ms: Number(msTotal.toFixed(1)),
      prefetch: true,
      prefetchMs: {
        worker: Number(prefetch.workerMs.toFixed(1)),
        dados: Number(prefetch.msDados.toFixed(1)),
        cena: conteudoPronto.medicao.totalMs,
        preparo: Number(prefetch.msTotal.toFixed(1)),
      },
      etapas: {
        rebase: Number(msRebase.toFixed(1)),
        alvos: Number(msAlvos.toFixed(1)),
        cena: Number(msCena.toFixed(1)),
        copas: Number(msCopas.toFixed(1)),
      },
      cena: conteudoPronto.medicao,
    });
    prefetch = null;
    return;
  }

  // --- SEM CONTEÚDO PRONTO: adia o shift, não reconstrói no quadro ---------
  // Já houve a tentativa de casar a janela preparada; se chegou aqui, ela não
  // serve. Antes o jogo refazia mapa + vegetação + campos + grama + cena no fio
  // principal: 0,5–1,5 s de tela travada a cada 16 células. Agora o shift fica
  // PENDENTE (esta origem), o corpo continua andando nas 16 células que a
  // `Mundo` atual ainda cobre, e a pré-construção passa a mirar esta janela. O
  // caminho síncrono só entra como último recurso, com o corpo já colado na
  // borda da `Mundo` — parar ali seria pior do que um engasgo.
  if (
    !janelaPendente ||
    janelaPendente.origemX !== prevista.origemX ||
    janelaPendente.origemZ !== prevista.origemZ
  ) {
    janelaPendente = { origemX: prevista.origemX, origemZ: prevista.origemZ };
    adiamentos++;
    registrarShift({
      origem: [prevista.origemX, prevista.origemZ],
      ms: 0,
      prefetch: false,
      adiado: true,
      pref: prefetch?.fase ?? null,
    });
  }
  if (!naBordaDaMundo(localX, localZ)) return;

  // --- fallback síncrono: último recurso, na borda da `Mundo` -------------
  if (!gerente.atualizar(localX, localZ)) return;
  const msGerente = performance.now() - inicioTroca;
  const [dx, dz] = gerente.deslocamento;
  const nova = gerente.mapa;

  const tVegetacao = performance.now();
  const vegetacao = gerarVegetacaoDaJanela(nova);
  const msVegetacao = performance.now() - tVegetacao;

  const tMundo = performance.now();
  const novoMundo = mundoDaJanela(nova, TERRENOS, vegetacao);
  const msMundo = performance.now() - tMundo;

  const tRebase = performance.now();
  rebasearJanela(dx, dz);
  const msRebase = performance.now() - tRebase;

  origemMundo = { x: nova.origem[0], y: nova.origem[1] };
  mundo = novoMundo;
  mapaJanela = nova;

  const tSuperficie = performance.now();
  superficie = superficieDaJanela(nova, vegetacao);
  const msSuperficie = performance.now() - tSuperficie;
  const tAgua = performance.now();
  agua = campoAguaDaJanela(nova, aguaJson);
  const msAgua = performance.now() - tAgua;

  const tAlvos = performance.now();
  refazerAlvos(nova, vegetacao);
  const msAlvos = performance.now() - tAlvos;

  const tCena = performance.now();
  cenaJanela?.atualizar(nova, novoMundo, vegetacao);
  const msCena = performance.now() - tCena;

  const tCopas = performance.now();
  particulas?.definirCopas(copasParaParticulas(vegetacao));
  atualizarUrl();
  const msCopas = performance.now() - tCopas;

  const msTotal = performance.now() - inicioTroca;
  ultimoShiftMs = msTotal;
  deslocamentos++;
  janelaPendente = null;
  registrarShift({
    origem: [nova.origem[0], nova.origem[1]],
    ms: Number(msTotal.toFixed(1)),
    prefetch: false,
    adiado: false,
  });
  console.log('GALAPAGO_JANELA', {
    origem: origemMundo,
    deslocamento: [dx, dz],
    corpo: [Number(corpo.pos.x.toFixed(1)), Number(corpo.pos.y.toFixed(1))],
    alvos: alvos.length,
    ms: Number(msTotal.toFixed(1)),
    prefetch: false,
    msBruto: Number(msGerente.toFixed(1)),
    // Breakdown do `atualizarJanela`. `cena` traz o de dentro do `montar`
    // (terreno/relevo/flora/grama/mar/descarte) medido na própria camada.
    etapas: {
      janela: Number(msGerente.toFixed(1)),
      vegetacao: Number(msVegetacao.toFixed(1)),
      mundo: Number(msMundo.toFixed(1)),
      rebase: Number(msRebase.toFixed(1)),
      superficie: Number(msSuperficie.toFixed(1)),
      agua: Number(msAgua.toFixed(1)),
      alvos: Number(msAlvos.toFixed(1)),
      cena: Number(msCena.toFixed(1)),
      copas: Number(msCopas.toFixed(1)),
    },
    cena: cenaJanela?.ultimaMedicao ?? null,
  });
}

function toggleHostil(): void {
  if (!adv) return;
  adv.definirHostil(!adv.hostil);
  hud.setHostil(adv.hostil);
}

function togglePuloAuto(): void {
  if (!corpo) return;
  corpo.puloAuto = !corpo.puloAuto;
  hud.setPuloAuto(corpo.puloAuto);
}

function toggleCameraAuto(): void {
  cameraAuto = !cameraAuto;
  cameraAutoDelay = cameraAuto ? CAMERA_AUTO_DELAY : 0;
  localStorage.setItem('galapago-camera-auto', cameraAuto ? '1' : '0');
  hud.setCameraAuto(cameraAuto);
}

/**
 * Botão do clima: AUTO → cada opção → AUTO. Forçar um clima também leva o
 * relógio para a estação e a hora em que ele faz sentido (neve no inverno de
 * madrugada, tempestade no verão de tarde), para o ambiente ficar coerente.
 */
function cicloClima(): void {
  if (!clima || !tempo) return;
  const total = opcoesClima.length + 1;
  climaForcado = (climaForcado + 1) % total;
  if (climaForcado === 0) {
    clima.forcar(null);
    hud.setClimaForcado(null);
    atualizarHudTempo();
    return;
  }
  const op = opcoesClima[climaForcado - 1];
  clima.forcar(op.estado, op.frioC);
  tempo.pularPara({ estacao: op.estacao, diaDaEstacao: 14, hora: op.hora });
  hud.setClimaForcado(op.rotulo);
  // Feedback imediato: o cartão não espera o próximo ciclo de 0,4 s.
  atualizarHudTempo();
}

/** Cartão do canto: hora, estação, lua e o clima de agora. */
function atualizarHudTempo(): void {
  if (!tempo) return;
  const e = tempo.estado();
  hud.setRelogio(`${formatarHora(e.hora)} · ${e.nomeEstacao}`, e.nomeFaseLua);
  if (clima) {
    const c = clima.atualizar(e);
    hud.setClima(`${c.rotulo} · ${Math.round(c.temperatura)}°C`);
  }
}

function cicloParticulas(): void {
  const ordem: ModoParticulas[] = ['auto', 'ligado', 'desligado'];
  const proximo = ordem[(ordem.indexOf(modoParticulas) + 1) % ordem.length];
  modoParticulas = proximo;
  particulas?.definirModo(proximo);
  localStorage.setItem('galapago-particulas', proximo);
  hud.setParticulas(proximo);
}

function mudarVelocidade(v: number): void {
  if (!tempo) return;
  velocidade = Math.max(1, Math.min(1000, v));
  tempo.definirVelocidade(velocidade);
  localStorage.setItem('galapago-velocidade', String(velocidade));
}

/** NDC do alvo (reutilizado; evita alocar um Vector3 por quadro). */
const ndcAlvo = new THREE.Vector3();
/** Alvo da clareira (o animal), reutilizado a cada quadro. */
const oclusaoAlvo = new THREE.Vector3();

/**
 * Câmera automática: aponta o "para cima" da tela para o destino final do
 * caminho em relação ao animal. Forte suavização angular (tau ~1,2 s e teto de
 * 45°/s) para o desenho não sacudir a vista.
 *
 * BORDA DA TELA (2026-12-01): no retrato sobra pouca tela horizontal, e um
 * caminho lateral morre na borda antes de a câmera virar. Quando o alvo se
 * aproxima das laterais (|NDC.x| > 0,45), o atraso de início cai rápido, o tau
 * encurta e o teto de giro sobe — a câmera "persegue" o dedo e libera espaço
 * para continuar desenhando. O reforço é maior durante o DESENHO; ao seguir um
 * caminho já fechado ele fica mais discreto para não sacudir a vista.
 */
function atualizarCameraAuto(dt: number): void {
  if (!cameraAuto || !corpo || !gestos) return;
  let alvo: Vec2 | null = null;
  if (corpo.traco.length && (corpo.emRota() || gestos.desenhando())) {
    alvo = corpo.traco[corpo.traco.length - 1];
  } else if (gestos.desenhando() && gestoPontosMundo.length) {
    alvo = gestoPontosMundo[gestoPontosMundo.length - 1];
  }
  if (!alvo) return;
  // Quanto o alvo está para a LATERAL da tela (0 no centro, 1 na borda).
  const alvoLocal = localDe(alvo);
  // `lookAt` não atualiza a matriz inversa; sem isto o NDC usaria a câmera do
  // quadro anterior (e a borda errada no primeiro quadro).
  rig.camera.updateMatrixWorld();
  ndcAlvo.set(alvoLocal.x, 0.0, alvoLocal.y).project(rig.camera);
  const borda = Math.min(1, Math.max(0, (Math.abs(ndcAlvo.x) - 0.45) / 0.5));
  const forcaBorda = borda * (gestos.desenhando() ? 1 : 0.6);
  // Atraso inicial: um recuo curto no começo do gesto não vira a câmera — mas
  // perto da borda ele é consumido até 10× mais rápido.
  if (cameraAutoDelay > 0) {
    cameraAutoDelay = Math.max(0, cameraAutoDelay - Math.max(0, dt) * (1 + 9 * forcaBorda));
    if (cameraAutoDelay > 0) return;
  }
  const dx = alvo.x - corpo.pos.x;
  const dz = alvo.y - corpo.pos.y;
  // Perto, um caminho curto já justifica o giro; afastado, mantém o máximo.
  if (Math.hypot(dx, dz) < Math.min(CAMERA_AUTO_MIN_DIST, distanciaMinimaCameraAuto(rig.height))) return;
  const desejado = Math.atan2(-dx, -dz);
  const delta = wrapPi(desejado - rig.yaw);
  if (Math.abs(delta) < 0.0005) return;
  const tau = 1.2 - 0.85 * forcaBorda; // 1,2 s → 0,35 s na borda
  let passo = delta * (1 - Math.exp(-Math.max(0, dt) / tau));
  const teto = ((45 + 170 * forcaBorda) * Math.PI) / 180 * Math.max(0, dt);
  passo = Math.max(-teto, Math.min(teto, passo));
  rig.yaw = Math.atan2(Math.sin(rig.yaw + passo), Math.cos(rig.yaw + passo));
  rig.updatePosition();
}

function resize(): void {
  rig.setViewport(window.innerWidth, window.innerHeight);
  pipeline.resize(window.innerWidth, window.innerHeight);
}

function makeAdvView(): THREE.Group {
  const g = new THREE.Group();
  advMat = new THREE.MeshStandardMaterial({ color: '#b65b4a', roughness: 0.6, metalness: 0.05 });
  const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.24, 0.42, 6, 12), advMat);
  body.position.y = 0.55;
  body.castShadow = true;
  body.receiveShadow = true;
  g.add(body);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.2, 16, 12), advMat);
  head.position.y = 1.0;
  head.position.z = -0.08;
  head.castShadow = true;
  g.add(head);
  scene.add(g);
  return g;
}

function syncViews(dt: number): void {
  if (!world || !mundo || !corpo || !adv || !advView) return;
  const local = localDe(corpo.pos);
  const chaoY = alturaChaoEm({ x: local.x, z: local.y });
  const y = chaoY + corpo.z / PX;
  world.wolf.root.position.set(local.x, y - world.wolf.foot, local.y);
  world.wolf.root.rotation.y = Math.PI + Math.atan2(-corpo.olhar.x, -corpo.olhar.y);
  // ANDAR NÃO É SÓ ROTA (2026-11-29): a inércia de chegada, a perseguição e o
  // VAGAR da autonomia movem o corpo com `emRota()` falso. Antes o clipe caía
  // em Idle e o lobo "travava duro" escorregando pelo chão.
  const andando = corpo.emDeslocamento();
  world.wolf.setClip(
    corpo.ataque
      ? 'Attack'
      : corpo.noAr()
        ? 'Gallop_Jump'
        : andando
          ? (corpo.trotando() ? 'Gallop' : 'Walk')
          : 'Idle'
  );
  // A passada do clipe é calibrada para 28 px/s (Walk) e 110 px/s (Gallop);
  // na neve (0,65×), na rampa, na inércia e no sprint o corpo anda em outra
  // velocidade — sem casar o clipe, o pé patina. A velocidade sai do próprio
  // deslocamento do quadro, então vale para qualquer causa.
  const velPx = dt > 0 ? Math.hypot(corpo.pos.x - posAnterior.x, corpo.pos.y - posAnterior.y) / dt : 0;
  posAnterior.x = corpo.pos.x;
  posAnterior.y = corpo.pos.y;
  // Suaviza a medida: com passo fixo de 1/60 s há quadro sem passo, e sem o
  // filtro a velocidade do clipe piscava (0,65× ↔ 1×) e travava a passada.
  velMarcha += (velPx - velMarcha) * (1 - Math.exp(-Math.max(dt, 0) / 0.12));
  const nominal = corpo.trotando() ? corpo.velocidade : corpo.velocidadeCaminhada;
  world.wolf.setMarcha(
    andando && !corpo.ataque && !corpo.noAr() ? velMarcha / Math.max(nominal, 1) : 1
  );
  world.wolf.mixer.update(dt);

  const al = localDe(adv.pos);
  advView.position.set(al.x, alturaChaoEm({ x: al.x, z: al.y }) - 0.08, al.y);
  advView.visible = !adv.oculto();
  if (advMat) {
    advMat.color.set(adv.hostil ? '#c94f3d' : '#b65b4a');
    if (adv.piscando()) advMat.color.set('#f5e6d0');
    if (adv.preparando()) advMat.color.set('#ffd36a');
  }

  // Eixo da câmera: no animal, mas ADIANTADO ao longo do caminho conforme o
  // trecho que falta. Caminhos longos mostram o destino; a mola abaixo evita
  // que arrancadas/recuos sacudam a vista.
  let fx = local.x;
  let fy = chaoY + 0.55;
  let fz = local.y;
  if (corpo.traco.length >= 2 && (corpo.emRota() || gestos?.desenhando())) {
    const total = comprimentoTraco(corpo.traco);
    const restante = Math.max(0, total - corpo.tracoT);
    if (restante > 8) {
      const leadPx = Math.min(restante * 0.42, 10 * PX);
      const ahead = pontoEm(corpo.traco, Math.min(total, corpo.tracoT + leadPx));
      if (ahead) {
        const al = localDe(ahead);
        const ah = alturaChaoEm({ x: al.x, z: al.y }) + 0.55;
        const mistura = 0.62;
        fx = local.x + (al.x - local.x) * mistura;
        fz = local.y + (al.y - local.y) * mistura;
        fy = fy + (ah - fy) * mistura;
      }
    }
  }
  rig.elasticFollow(fx, fy, fz, dt);
  atualizarCameraAuto(dt);
  // CONE DE OCLUSÃO (2026-12-01): a câmera e o animal definem o eixo; o cone
  // vai até a câmera em qualquer zoom (um sistema só, sem máscara, textura ou
  // upload). A posição vem depois do `elasticFollow`/giro para o quadro usar a
  // câmera que vai desenhar.
  atualizarOclusao(
    world.oclusao,
    rig.camera.position,
    oclusaoAlvo.set(local.x, chaoY + 0.5, local.y)
  );
  world.updateSun(rig.focus);
}

function loop(now: number): void {
  requestAnimationFrame(loop);
  const intervalo = now - last;
  if (intervalo > 50) registrarQuadroLento(intervalo);
  const dt = Math.min(0.1, Math.max(0.0001, intervalo / 1000));
  last = now;
  time += dt;
  if (!mundo || !corpo || !adv || !world) {
    pipeline.render(scene, rig.camera);
    return;
  }

  if (gestos) processar(gestos.tick(now));
  const escala = gestos?.planejando() ? 0.35 : 1;
  const dtSim = dt * escala;
  acc += dtSim;
  while (acc >= FIXED) {
    corpo.passo(FIXED, mundo, alvos);
    adv.passo(FIXED, mundo, corpo.camada === 'superficie' ? corpo : null);
    sincronizarAlvos(alvos, [adv]);
    acc -= FIXED;
  }
  // O streaming vem DEPOIS do passo (o corpo já se moveu) e ANTES dos efeitos
  // desta fatia: depósitos, marcas e tiros nascem na janela nova.
  atualizarJanela();
  // A janela antiga é solta aos poucos, em ETAPAS de até 2 ms por quadro (antes
  // era no mínimo uma janela inteira por quadro, e isso era o engasgo seguinte
  // ao shift), e a próxima começa a ser montada escondida assim que o corpo se
  // aproxima de uma borda.
  cenaJanela?.processarDescarte(2);
  atualizarPrefetch();
  corpo.drenarEventos();
  adv.drenarEventos();
  for (const d of corpo.drenarDepositos()) {
    agua?.adicionarAgua(mundo.celulaDe(d.pos), d.volume, d.raio);
  }
  aguaAcc = Math.min(aguaAcc + dt, 1 / 10);
  let passosAgua = 0;
  while (aguaAcc >= 1 / 30 && passosAgua < 3) {
    agua?.passo(1 / 30);
    aguaAcc -= 1 / 30;
    passosAgua++;
  }
  if (agua && waterView) waterView.update(agua, time);

  livePath();
  syncViews(dt);
  if (tempo && clima && ceu) {
    tempo.avancar(dt);
    const et = tempo.estado();
    climaAgora = clima.atualizar(et);
    ceu.atualizar(et, climaAgora, rig.focus, dt);
    // Folhagem: paleta da estação, neve nas copas (segundos de JOGO, como o
    // chão) e folha molhada (segundos reais: a chuva molha na hora e não seca
    // instantaneamente em 1000×). A direção do sol/lua é a viva do `sunDir`,
    // escrita pelo `ceu_view`; a luz é a mesma cor que ilumina o resto.
    atualizarFolhagem(
      world.folhagem,
      et.estacao,
      climaAgora,
      dt * tempo.fator * tempo.velocidade,
      dt,
      world.sunDir,
      ceu.luzCena
    );
    if (superficie) {
      // A superfície anda em SEGUNDOS DE JOGO (o `fator` e o acelerador já
      // entram aqui, como no relógio). Passo fixo de 0,1 s com teto de 3 por
      // quadro; o que sobra vira UM passo agregado, senão em 1× o chão andaria
      // a 30% do tempo e em 1000× quase parado.
      superficieAcc += dt * tempo.fator * tempo.velocidade;
      let passos = 0;
      while (superficieAcc >= PASSO_SUPERFICIE && passos < 3) {
        superficie.passo(PASSO_SUPERFICIE, climaAgora, et.estacao);
        superficieAcc -= PASSO_SUPERFICIE;
        passos++;
      }
      if (superficieAcc > 0) {
        superficie.passo(superficieAcc, climaAgora, et.estacao);
        superficieAcc = 0;
      }
      // Pisada: carimba a cada 0,30 unidade andada na superfície (o raio do
      // disco é 0,26, então os carimbos se sobrepõem de propósito: o rastro
      // fica contínuo; o que se evita é carimbar todo quadro parado).
      if (corpo.camada === 'superficie') {
        const w = localDe(corpo.pos);
        const ult = ultimoCarimbo;
        if (!ult || Math.hypot(w.x - ult.x, w.y - ult.y) > CARIMBO_PISADA) {
          superficie.pisar(w.x, w.y);
          ultimoCarimbo = { x: w.x, y: w.y };
        }
      }
      world.chao?.atualizar(superficie, climaAgora, et.estacao);
    }
    // Grama volumétrica: a estação troca a paleta das cerdas e liga a flor na
    // primavera; a neve e a umidade chegam pelo splat que o chão já subiu.
    world.grama?.atualizar(et.estacao, climaAgora);
  }
  pathView?.rotateMarker(time);
  overlays?.update(corpo, adv, alvos, time, paraCena, (q) => alturaChaoEm(paraCena(q)));
  vento?.avancar(dt);
  if (vento && world) {
    // O clima escala a base do campo; as fontes de habilidade somam por cima.
    vento.ambiente = climaAgora?.vento ?? 1;
    const u = vento.uniformizar(localDe(corpo.pos));
    // A frente de rajada entra na força visual: é ela que faz a copa (e agora
    // o tronco) dar aquele empurrão a cada tantos segundos.
    const rajada = u.frente_total * 1.2 * (0.7 + 0.5 * (climaAgora?.vento ?? 1));
    // Direção com inércia (2,5 s): o campo pode virar, mas o desenho (chuva,
    // neve, folhas, tronco) não troca de lado num quadro.
    const alvoX = u.direcao.x;
    const alvoY = u.direcao.y;
    const dir = world.wind.dir.value;
    const k = 1 - Math.exp(-Math.max(0, dt) / 2.5);
    dir.x += (alvoX - dir.x) * k;
    dir.y += (alvoY - dir.y) * k;
    if (dir.lengthSq() > 1e-6) dir.normalize();
    world.wind.force.value = u.forca + rajada;
    world.wind.time.value = u.tempo;
  }
  if (particulas && tempo && climaAgora && ceu && world) {
    particulas.atualizar(
      dt,
      tempo.estado(),
      climaAgora,
      rig.focus,
      { x: world.wind.dir.value.x, y: world.wind.dir.value.y, forca: world.wind.force.value },
      ceu.luzCena
    );
  }
  // Nuvens: a máscara anda com o vento e fica mais densa com o céu fechado.
  if (world.nuvens) {
    const nuvensAgora = climaAgora?.nuvens ?? 0;
    world.nuvens.uNuvens.value = nuvensAgora;
    world.nuvens.uNuvemForca.value = 0.35 + 0.3 * nuvensAgora;
    // A sombra anda com o vento a ~0,35 unidade/s (a máscara cobre ~36).
    const passo = dt * 0.01;
    world.nuvens.uNuvemOff.value.x = (world.nuvens.uNuvemOff.value.x + world.wind.dir.value.x * passo) % 1000;
    world.nuvens.uNuvemOff.value.y = (world.nuvens.uNuvemOff.value.y + world.wind.dir.value.y * passo) % 1000;
  }
  world.waterUniforms.uTime.value = time;
  if (world.waterUniforms.uNeblina && world.waterUniforms.uNeblinaCor) {
    world.waterUniforms.uNeblina.value = climaAgora?.neblina ?? 0;
    const cena = world.group.parent;
    const nevoa = cena instanceof THREE.Scene ? cena.fog : null;
    if (nevoa instanceof THREE.Fog) world.waterUniforms.uNeblinaCor.value.copy(nevoa.color);
  }
  pipeline.render(scene, rig.camera);

  fpsAcc += dt;
  fpsFrames++;
  if (fpsAcc >= 0.4) {
    lastFps = fpsFrames / fpsAcc;
    hud.setFps(lastFps);
    atualizarPainelDebug();
    hud.setEnergia(corpo.energia);
    particulas?.ajustarAuto(lastFps, 0.4);
    atualizarHudTempo();
    fpsAcc = 0;
    fpsFrames = 0;
    /* estado detalhado fica só no registro, não na tela
    hud.setState({
      emRota: corpo.emRota(),
      barrado: corpo.barrado(),
      subsolo: corpo.camada === 'subsolo',
      trote: corpo.trotando(),
      ataque: corpo.ataque,
      carregando: corpo.carregando(),
      carga: corpo.carga(),
      cargaTiroS: corpo.cargaTiroS,
      energia: corpo.energia,
      correndo: corpo.correndo(),
      atordoado: corpo.atordoado(),
      planejando: !!gestos?.planejando(),
      miraFinal: corpo.miraFinalId,
      rotaT: corpo.rotaT,
      totalRota: corpo.totalRota,
      autonomia: corpo.autonomia,
      noAr: corpo.noAr(),
      habilidade: corpo.habilidadeAtiva(),
    }, {
      estado: adv.estadoAtual(),
      acao: adv.acaoAtual(),
      preparando: adv.preparando(),
      progresso: adv.progressoPreparo(),
      oculto: adv.oculto(),
      hostil: adv.hostil,
    });
    */
  }
}

function onBarDown(e: PointerEvent): void {
  barDrag = true;
  barX = e.clientX;
  bar.setPointerCapture(e.pointerId);
}
function onBarMove(e: PointerEvent): void {
  if (!barDrag) return;
  rig.rotatePixels(e.clientX - barX);
  barX = e.clientX;
}
function onBarUp(): void {
  barDrag = false;
}

function onDown(e: PointerEvent): void {
  if (!gestos) return;
  pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  canvas.setPointerCapture(e.pointerId);
  if (pointers.size >= 2) {
    pinching = true;
    const [a, b] = [...pointers.values()];
    pinchStart = Math.hypot(a.x - b.x, a.y - b.y) || 1;
    pinchHeight = rig.height;
    gestos = new Gestos(gestosJson.limiares as never);
    tracoStarted = false;
    gestoPontosMundo = [];
    gestoIndice = 0;
    return;
  }
  gestoCorpoInicio = corpo ? { ...corpo.pos } : v2(0, 0);
  gestoPontosMundo = [];
  gestoIndice = 0;
  cameraAutoDelay = CAMERA_AUTO_DELAY;
  gestos.iniciar(e.pointerId, { x: e.clientX, y: e.clientY }, nowMs(), gestoCorpoInicio);
}

function onMove(e: PointerEvent): void {
  if (!gestos || !pointers.has(e.pointerId)) return;
  pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (pinching && pointers.size >= 2) {
    const [a, b] = [...pointers.values()];
    const d = Math.hypot(a.x - b.x, a.y - b.y) || 1;
    rig.setHeight(pinchHeight * (pinchStart / d));
    return;
  }
  if (gestos.ativo() && !gestos.desenhando() && gestos.segurando()) {
    const min = gestosJson.limiares.desenho_min_px;
    const p = { x: e.clientX, y: e.clientY };
    if (Math.hypot(p.x - gestos.inicio().x, p.y - gestos.inicio().y) > min) {
      gestoCorpoInicio = corpo ? { ...corpo.pos } : v2(0, 0);
      gestoPontosMundo = [];
      gestoIndice = 0;
      cameraAutoDelay = CAMERA_AUTO_DELAY;
      gestos.recomecar(p, nowMs());
      tracoStarted = false;
    }
  }
  gestos.mover(e.pointerId, { x: e.clientX, y: e.clientY }, nowMs());
  // Aqui NÃO se refaz a rota: o laço chama `livePath()` uma vez por quadro. Um
  // `livePath` por evento de ponteiro repetia Douglas-Peucker + limpeza +
  // marcas dezenas de vezes no mesmo quadro e deixava o arrasto pesado.
}

function onUp(e: PointerEvent): void {
  pointers.delete(e.pointerId);
  if (!gestos) return;
  if (pinching) {
    if (pointers.size < 2) pinching = false;
    return;
  }
  processar(gestos.soltar(e.pointerId, { x: e.clientX, y: e.clientY }, nowMs()));
  // Idem: o laço desenha a rota no próximo quadro; o gesto apenas termina aqui.
}

function ligarEntradas(): void {
  window.addEventListener('resize', resize);
  window.addEventListener('orientationchange', () => setTimeout(resize, 120));
  bar.addEventListener('pointerdown', onBarDown);
  bar.addEventListener('pointermove', onBarMove);
  bar.addEventListener('pointerup', onBarUp);
  bar.addEventListener('pointercancel', onBarUp);
  canvas.addEventListener('pointerdown', onDown);
  canvas.addEventListener('pointermove', onMove);
  canvas.addEventListener('pointerup', onUp);
  canvas.addEventListener('pointercancel', onUp);
}

/**
 * Sistemas que NÃO dependem da cena: clima, céu, partículas, vento, HUD, gestos,
 * overlays e o laço. Os dois caminhos (cena exportada e janela procedural)
 * entregam `world`, `mundo`, `corpo`, `adv`, `alvos` e `superficie`; daqui para
 * frente é o mesmo jogo.
 */
function iniciarSistemas(copas?: { x: number; z: number; raio: number; topo: number }[]): void {
  if (!world || !mundo || !corpo || !adv) return;
  gestos = new Gestos(gestosJson.limiares as never);
  advView = makeAdvView();
  overlays = new Overlays(scene);
  pathView = new PathView(scene);
  world.path.mesh.visible = false;

  // TERRENO (regra da C4 LIGADA): a superfície fala em unidades de MUNDO e o
  // corpo, em px da SIM. O adaptador lê `superficie` e `origemMundo` VIVOS, então
  // o streaming troca a janela sem recriar o corpo nem religar a regra.
  corpo.terreno = {
    fatorVelocidade: (x, y) =>
      superficie ? superficie.fatorVelocidade(origemMundo.x + x / PX, origemMundo.y + y / PX) : 1,
    ganhoEnergia: (x, y) =>
      superficie ? superficie.ganhoEnergia(origemMundo.x + x / PX, origemMundo.y + y / PX) : 0,
  };

  tempo = new Tempo(calendarioJson as never, { segundos: 9 * 3600 });
  tempo.definirVelocidade(velocidade);
  clima = new Clima(climaJson as never);
  opcoesClima = opcoesDeForcar(climaJson as never);
  ceu = new Ceu(scene, world, calendarioJson as never, world.nuvens);
  particulas = new Particulas(scene, particulasJson as never);
  if (copas) particulas.definirCopas(copas);
  particulas.definirModo(modoParticulas);
  vento = new Vento(ventoJson as never);

  hud.setHostil(adv.hostil);
  hud.setPuloAuto(corpo.puloAuto);
  hud.setCameraAuto(cameraAuto);
  hud.setVelocidade(velocidade);
  hud.setParticulas(modoParticulas);
  hud.setClimaForcado(null);
  const inicial = tempo.estado();
  hud.setRelogio(`${formatarHora(inicial.hora)} · ${inicial.nomeEstacao}`, inicial.nomeFaseLua);

  const local = localDe(corpo.pos);
  rig.focusOn(local.x, alturaChaoEm({ x: local.x, z: local.y }) + 0.55, local.y);

  iniciarPrefetch();
  (window as unknown as { __GALAPAGO__: unknown }).__GALAPAGO__ = {
    pipeline,
    corpo,
    world,
    rig,
    adv,
    pathView,
    tempo,
    clima,
    ceu,
    particulas,
    get mundo() {
      return mundo;
    },
    get alvos() {
      return alvos;
    },
    get superficie() {
      return superficie;
    },
    get agua() {
      return agua;
    },
    chao: world.chao,
    // Getter: a janela troca no streaming; um valor fixo apontaria para a
    // grama/relevo da janela antiga depois do primeiro shift.
    get grama() {
      return world?.grama ?? null;
    },
    get relevo() {
      return world?.relevo ?? null;
    },
    folhagem: world.folhagem,
    oclusao: world.oclusao,
    get cameraAuto() {
      return cameraAuto;
    },
    get velocidade() {
      return velocidade;
    },
    get gerente() {
      return gerente;
    },
    get janela() {
      return mapaJanela;
    },
    get cenaJanela() {
      return cenaJanela;
    },
    get vegetacao() {
      return cenaJanela?.vegetacao ?? null;
    },
    get origem() {
      return { x: origemMundo.x, y: origemMundo.y };
    },
    get semente() {
      return gerente?.semente ?? null;
    },
    get mundoModo() {
      return mundoAntigo ? 'antigo' : 'chunks';
    },
  };
  document.getElementById('loading')?.classList.add('off');
  console.log('GALAPAGO_PORT_READY', {
    modo: mundoAntigo ? 'antigo' : 'chunks',
    cena: cena ? 'detalhada' : 'chunks',
    start: corpo.pos,
    alvos: alvos.length,
    origem: origemMundo,
    semente: gerente?.semente ?? null,
  });
  requestAnimationFrame(loop);
}

/** Caminho ANTIGO (`?mundo=antigo`): cena exportada do Godot + `buildWorld`. */
async function bootCenaExportada(): Promise<void> {
  cena = await loadCena();
  world = await buildWorld(scene, cena);
  mundo = Mundo.criar(cena.mundo as unknown as MundoDados, TERRENOS);
  origemMundo = { x: X0, y: Z0 };
  // Superfície do chão (C4): as copas da cena dão a exposição estática da
  // neve (sob copa acumula menos) e a grade nasce na mesma resolução do
  // splat. O campo `copa` da cena está em px (46), então o raio em unidades
  // é (copa/32)/2, com 15% de folga na borda.
  const copas: CopaCenario[] = [];
  for (const o of mundo.objetos) {
    if (o.tipo !== 'arvore') continue;
    const copa = Number((o as { copa?: number }).copa ?? 0);
    if (!(copa > 0)) continue;
    copas.push({
      x: X0 + o.celula[0] + 0.5,
      z: Z0 + o.celula[1] + 0.5,
      raio: (copa / PX / 2) * 1.15,
    });
  }
  superficie = new Superficie(superficieJson as never, {
    largura: mundo.largura,
    altura: mundo.alturaGrade,
    celulas: mundo.celulas,
    copas,
  });
  corpo = new Corpo(acoesJson as unknown as Defs);
  const inicio = mundo.centro({ x: cena.mundo.inicio[0], y: cena.mundo.inicio[1] });
  corpo.pos = { ...inicio };
  adv = new Adversario(7, { x: 0, y: 0, w: 46 * PX, h: 62 * PX }, adversarioJson as never);
  const ac = cena.mundo.adversarios?.[0]?.celula ?? [20, 20];
  adv.pos = mundo.centro({ x: ac[0], y: ac[1] });
  alvos = montarAlvos(cena.mundo.objetos ?? [], [adv], mundo);
  agua = aguaMapa(aguaJson as never);
  waterView = new WaterView(scene, agua, X0, Z0);
  // A cena detalhada já traz o riacho desenhado; o campo de água fica só na sim.
  waterView.mesh.visible = false;
  iniciarSistemas();
}

/**
 * Caminho NOVO (padrão): mundo procedural em chunks. A semente e o canto vêm da
 * URL; o selo mundial escolhe o início e o resto é a janela + `Mundo` + cena.
 */
async function bootJanela(): Promise<void> {
  const semente = sementeDaBusca(location.search);
  const origemUrl = origemDaBusca(location.search);
  gerente = new GerenciadorJanela(...(origemUrl ?? origemDoSelo(semente)), semente);
  mapaJanela = gerente.mapa;
  origemMundo = { x: mapaJanela.origem[0], y: mapaJanela.origem[1] };

  const vegetacao = gerarVegetacaoDaJanela(mapaJanela);
  mundo = mundoDaJanela(mapaJanela, TERRENOS, vegetacao);
  superficie = superficieDaJanela(mapaJanela, vegetacao);
  corpo = new Corpo(acoesJson as unknown as Defs);
  const celula = celulaInicial(mapaJanela, mundo, semente);
  corpo.pos = { ...mundo.centro(celula) };

  adv = new Adversario(
    7,
    { x: 0, y: 0, w: mapaJanela.largura * PX, h: mapaJanela.altura * PX },
    adversarioJson as never
  );
  adv.pos = mundo.centro(celulaAdversario(mapaJanela, mundo, celula, vegetacao));
  alvos = montarAlvos(
    alvosDaJanela(mapaJanela.origem, vegetacao, mapaJanela.largura, mapaJanela.altura),
    [adv],
    mundo
  );

  world = await construirCenaJanela(scene, mapaJanela, mundo, { inicio: corpo.pos });
  cenaJanela = world as CenaJanela;
  agua = campoAguaDaJanela(mapaJanela, aguaJson);
  atualizarUrl();
  iniciarSistemas(copasParaParticulas(vegetacao));
}

async function boot(): Promise<void> {
  resize();
  ligarEntradas();
  criarPainelDebug();
  try {
    if (mundoAntigo) await bootCenaExportada();
    else await bootJanela();
  } catch (err) {
    console.error(err);
    const el = document.getElementById('loading');
    if (el) {
      el.classList.remove('off');
      el.classList.add('err');
      el.textContent = `ERRO NO PORT\n${err instanceof Error ? err.message : String(err)}`;
    }
  }
}

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`).catch(() => undefined);
  });
}

void boot();
